import { DatabaseSync, backup } from 'node:sqlite'
import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync, chmodSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const digest = value => createHash('sha256').update(String(value)).digest('hex')
const secret = () => randomBytes(32).toString('base64url')
function passwordHash(password) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}
function matches(password, stored) {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'))
}
const dummyHash = passwordHash('local-auth-timing-placeholder')

export function createLocalStore({ path = resolve('.data/aposenta.sqlite'), now = () => Date.now() } = {}) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  if (path !== ':memory:') chmodSync(path, 0o600)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, recovery TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (access TEXT PRIMARY KEY, refresh TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id), access_expires INTEGER NOT NULL, refresh_expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS plans (user_id TEXT PRIMARY KEY REFERENCES users(id), payload TEXT NOT NULL, updated_at TEXT NOT NULL, consent_version TEXT NOT NULL);
    PRAGMA user_version=1;`)
  const publicUser = user => ({ id: user.id, email: user.email })
  const userFor = (token, refresh = false) => {
    const row = db.prepare(`SELECT users.* FROM users JOIN sessions ON users.id=sessions.user_id WHERE sessions.${refresh ? 'refresh' : 'access'}=? AND sessions.${refresh ? 'refresh_expires' : 'access_expires'}>?`).get(digest(token), now())
    if (!row) throw new Error('Sessão inválida.')
    return row
  }
  const session = user => {
    db.prepare('DELETE FROM sessions WHERE refresh_expires<=?').run(now())
    const access_token = `local_${secret()}`, refresh_token = `local_${secret()}`
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(digest(access_token), digest(refresh_token), user.id, now() + 3600000, now() + 30 * 86400000)
    return { user: publicUser(user), access_token, refresh_token, expires_in: 3600 }
  }
  const authorize = (userId, token) => { if (userFor(token).id !== userId) throw new Error('Conta incorreta.') }
  const auth = {
    needsRegistration() { return db.prepare('SELECT count(*) AS count FROM users').get().count === 0 },
    async signUp(email, password) {
      const recoveryCode = secret()
      db.prepare('INSERT INTO users VALUES (?,?,?,?)').run(`local-${randomUUID()}`, email, passwordHash(password), digest(recoveryCode))
      return { message: `Conta local criada. Entre com seu e-mail e senha. Guarde este código de recuperação em local seguro: ${recoveryCode}. Ele não será exibido novamente.` }
    },
    async signIn(email, password) {
      const user = db.prepare('SELECT * FROM users WHERE email=?').get(email)
      const valid = matches(password, user?.password || dummyHash)
      if (!user || !valid) throw new Error('Credenciais inválidas.')
      return session(user)
    },
    async getUser(token) { return publicUser(userFor(token)) },
    async refresh(token) {
      const user = userFor(token, true)
      db.prepare('DELETE FROM sessions WHERE refresh=?').run(digest(token))
      return session(user)
    },
    async signOut(token, scope) {
      const user = userFor(token)
      if (scope === 'global') db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id)
      else db.prepare('DELETE FROM sessions WHERE access=?').run(digest(token))
    },
    async updatePassword(token, password) { db.prepare('UPDATE users SET password=? WHERE id=?').run(passwordHash(password), userFor(token).id) },
    async resetPassword(email, recoveryCode, password) {
      const user = db.prepare('SELECT * FROM users WHERE email=? AND recovery=?').get(email, digest(recoveryCode))
      if (!user) throw new Error('Dados de recuperação inválidos.')
      const nextCode = secret()
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare('UPDATE users SET password=?, recovery=? WHERE id=?').run(passwordHash(password), digest(nextCode), user.id)
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id)
        db.exec('COMMIT')
      } catch (error) { db.exec('ROLLBACK'); throw error }
      return { message: `Senha atualizada. Entre novamente. Seu novo código de recuperação é: ${nextCode}. Guarde-o e descarte o código anterior.` }
    }
  }
  const data = {
    async getPlan(userId, token) {
      authorize(userId, token)
      const row = db.prepare('SELECT * FROM plans WHERE user_id=?').get(userId)
      return row ? { ...row, payload: JSON.parse(row.payload) } : null
    },
    async upsertPlan(userId, payload, consentVersion, token, expectedUpdatedAt) {
      authorize(userId, token)
      db.exec('BEGIN IMMEDIATE')
      try {
        const current = db.prepare('SELECT updated_at FROM plans WHERE user_id=?').get(userId)
        if ((current?.updated_at || null) !== expectedUpdatedAt) throw Object.assign(new Error('Versão alterada.'), { code: 'sync_conflict' })
        const updated_at = new Date(Math.max(now(), current ? Date.parse(current.updated_at) + 1 : 0)).toISOString()
        db.prepare('INSERT INTO plans VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at,consent_version=excluded.consent_version').run(userId, JSON.stringify(payload), updated_at, consentVersion)
        db.exec('COMMIT')
        return { updated_at, consent_version: consentVersion }
      } catch (error) { db.exec('ROLLBACK'); throw error }
    },
    async deletePlan(userId, token) { authorize(userId, token); db.prepare('DELETE FROM plans WHERE user_id=?').run(userId) }
  }
  // For whoever can already read this file, when the code of an account was lost.
  function issueRecoveryCodes(email) {
    const users = db.prepare('SELECT id,email FROM users').all().filter(user => !email || user.email === email.trim().toLowerCase())
    if (!users.length) throw new Error('Nenhuma conta encontrada neste banco.')
    return users.map(user => {
      const recoveryCode = secret()
      db.prepare('UPDATE users SET recovery=? WHERE id=?').run(digest(recoveryCode), user.id)
      return { email: user.email, recoveryCode }
    })
  }
  return { auth, data, issueRecoveryCodes, path, close: () => db.close(), backup: destination => backup(db, destination) }
}
