import { createHash } from 'node:crypto'

import { clearSessionCookies, parseCookies, sessionCookies, authCookieNames } from './cookies.mjs'
import { readAuthConfig } from './config.mjs'
import { createRateLimiter } from './rate-limiter.mjs'
import { createExportableState } from '../../app/state-storage.js'
import { financialPayload, syncConsentVersion } from '../../shared/sync-contract.js'

const loginMessage = 'Não foi possível entrar com essas credenciais.'
const jsonLimit = 16 * 1024
// A plan with years of statements takes a few MB.
const planLimit = 16 * 1024 * 1024

function json(response, status, payload, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  response.end(JSON.stringify(payload))
}

async function readJson(request, limit = jsonLimit) {
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) throw new RangeError('payload_too_large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function validPassword(value) {
  return typeof value === 'string' && value.length >= 12 && value.length <= 128
}

function requestOrigin(request) {
  return String(request.headers.origin || '').replace(/\/$/, '')
}

function clientAddress(request) {
  return request.socket?.remoteAddress || 'unknown'
}

function accountKey(email, pathname) {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : 'invalid'
  const fingerprint = createHash('sha256').update(normalized).digest('hex')
  return `${fingerprint}:${pathname}`
}

function consumeLimit(response, limiter, key) {
  const rate = limiter.consume(key)
  response.setHeader('RateLimit-Remaining', String(rate.remaining))
  if (!rate.allowed) {
    json(response, 429, { error: 'Muitas tentativas. Aguarde antes de tentar novamente.' }, { 'Retry-After': String(rate.retryAfter) })
    return false
  }
  return true
}

function sessionPayload(user) {
  return { authenticated: true, user: { id: user.id, email: user.email || '' } }
}

// Accounts, sessions and plan copies live only in the SQLite file of this computer.
export function createAuthHandler({
  localStore,
  env = process.env,
  limiter = createRateLimiter(),
  accountLimiter = createRateLimiter(),
  dataLimiter = createRateLimiter({ limit: 30 })
}) {
  const config = readAuthConfig(env)
  const { auth, data } = localStore

  async function requireUser(request, response) {
    const cookies = parseCookies(request.headers.cookie)
    const cookieNames = authCookieNames(config.secureCookies)
    const accessToken = cookies[cookieNames.accessCookie]
    const refreshToken = cookies[cookieNames.refreshCookie]

    if (accessToken) {
      try {
        return { user: await auth.getUser(accessToken), accessToken }
      } catch {
        // Tenta renovar abaixo.
      }
    }

    if (refreshToken) {
      try {
        const session = await auth.refresh(refreshToken)
        response.setHeader('Set-Cookie', sessionCookies(session, config.secureCookies))
        return { user: session.user, accessToken: session.access_token }
      } catch {
        response.setHeader('Set-Cookie', clearSessionCookies(config.secureCookies))
      }
    }
    return null
  }

  return async function handleAuth(request, response, url) {
    const isAuthPath = url.pathname.startsWith('/api/auth/')
    const isSyncPath = url.pathname.startsWith('/api/sync/')
    if (!isAuthPath && !isSyncPath) return false

    if (request.method === 'GET' && url.pathname === '/api/auth/status') {
      if (!config.configured) {
        json(response, 200, { configured: false, authenticated: false })
        return true
      }
      const session = await requireUser(request, response)
      json(response, 200, { provider: 'local', configured: true, registrationRequired: auth.needsRegistration(), ...(session ? sessionPayload(session.user) : { authenticated: false }) })
      return true
    }

    if (!config.configured) {
      json(response, 503, { error: 'As contas estão desativadas nesta instalação.' })
      return true
    }

    if (request.method !== 'GET' && !config.allowedOrigins.includes(requestOrigin(request))) {
      json(response, 403, { error: 'Origem da requisição não permitida.' })
      return true
    }

    const sensitiveRoutes = new Set(['/api/auth/register', '/api/auth/login', '/api/auth/recover'])
    if (sensitiveRoutes.has(url.pathname)) {
      if (!consumeLimit(response, limiter, `${clientAddress(request)}:${url.pathname}`)) return true
    }

    try {
      if (isSyncPath) {
        const session = await requireUser(request, response)
        if (!session) {
          json(response, 401, { error: 'Entre na sua conta para usar a sincronização.' })
          return true
        }

        if (request.method !== 'GET' && !consumeLimit(response, dataLimiter, `${session.user.id}:${url.pathname}`)) {
          return true
        }

        if (!request.headers['x-plan-owner']) {
          json(response, 428, { error: 'Recarregue a página para confirmar a conta deste plano antes de sincronizar.' })
          return true
        }
        if (request.headers['x-plan-owner'] !== session.user.id) {
          json(response, 409, { error: 'A conta conectada mudou. Recarregue a página antes de sincronizar.' })
          return true
        }

        if (request.method === 'GET' && url.pathname === '/api/sync/status') {
          const saved = await data.getPlan(session.user.id, session.accessToken)
          json(response, 200, {
            available: true,
            exists: Boolean(saved),
            updatedAt: saved?.updated_at || null,
            consentVersion: saved?.consent_version || null
          })
          return true
        }

        if (request.method === 'GET' && url.pathname === '/api/sync/data') {
          const saved = await data.getPlan(session.user.id, session.accessToken)
          if (!saved) {
            json(response, 404, { error: 'Nenhuma cópia salva foi encontrada.' })
            return true
          }
          json(response, 200, {
            state: saved.payload,
            updatedAt: saved.updated_at,
            consentVersion: saved.consent_version
          })
          return true
        }

        if (request.method === 'POST' && url.pathname === '/api/sync/data') {
          const body = await readJson(request, planLimit)
          if (body.acceptedSyncConsent !== true || body.consentVersion !== syncConsentVersion) {
            json(response, 400, { error: 'Confirme o consentimento para salvar a cópia.' })
            return true
          }
          const safeState = financialPayload(createExportableState(body.state))
          if (body.expectedUpdatedAt !== null && (typeof body.expectedUpdatedAt !== 'string'
            || !Number.isFinite(Date.parse(body.expectedUpdatedAt)))) {
            json(response, 428, { error: 'Consulte a cópia salva antes de enviar.' })
            return true
          }
          const saved = await data.upsertPlan(
            session.user.id,
            safeState,
            syncConsentVersion,
            session.accessToken,
            body.expectedUpdatedAt
          )
          json(response, 200, {
            exists: true,
            updatedAt: saved?.updated_at || null,
            consentVersion: syncConsentVersion
          })
          return true
        }

        if (request.method === 'DELETE' && url.pathname === '/api/sync/data') {
          await data.deletePlan(session.user.id, session.accessToken)
          json(response, 200, { exists: false, deleted: true })
          return true
        }

        json(response, 404, { error: 'Rota de sincronização não encontrada.' })
        return true
      }

      if (request.method === 'POST' && url.pathname === '/api/auth/register') {
        const { email, password, acceptedTerms } = await readJson(request)
        if (!consumeLimit(response, accountLimiter, accountKey(email, url.pathname))) return true
        if (!validEmail(email) || !validPassword(password) || acceptedTerms !== true) {
          json(response, 400, { error: 'Revise o e-mail, a senha e a aceitação dos termos.' })
          return true
        }
        const registration = await auth.signUp(email.trim().toLowerCase(), password)
        json(response, 202, { message: registration.message })
        return true
      }

      if (request.method === 'POST' && url.pathname === '/api/auth/login') {
        const { email, password } = await readJson(request)
        if (!consumeLimit(response, accountLimiter, accountKey(email, url.pathname))) return true
        if (!validEmail(email) || typeof password !== 'string') {
          json(response, 401, { error: loginMessage })
          return true
        }
        const session = await auth.signIn(email.trim().toLowerCase(), password)
        response.setHeader('Set-Cookie', sessionCookies(session, config.secureCookies))
        json(response, 200, { ...sessionPayload(session.user), provider: 'local' })
        return true
      }

      if (request.method === 'POST' && url.pathname === '/api/auth/recover') {
        const { email, recoveryCode, password } = await readJson(request)
        if (!consumeLimit(response, accountLimiter, accountKey(email, url.pathname))) return true
        if (!validEmail(email) || !validPassword(password) || typeof recoveryCode !== 'string' || recoveryCode.length > 128) {
          json(response, 400, { error: 'Revise e-mail, código de recuperação e senha (12 a 128 caracteres).' })
          return true
        }
        const result = await auth.resetPassword(email.trim().toLowerCase(), recoveryCode.trim(), password)
        response.setHeader('Set-Cookie', clearSessionCookies(config.secureCookies))
        json(response, 200, result)
        return true
      }

      if (request.method === 'POST' && url.pathname === '/api/auth/logout') {
        const session = await requireUser(request, response)
        if (session) await auth.signOut(session.accessToken, 'local').catch(() => {})
        response.setHeader('Set-Cookie', clearSessionCookies(config.secureCookies))
        json(response, 200, { authenticated: false })
        return true
      }

      if (request.method === 'POST' && url.pathname === '/api/auth/password') {
        const session = await requireUser(request, response)
        if (!session) {
          json(response, 401, { error: 'Sua sessão expirou.' })
          return true
        }
        const { password } = await readJson(request)
        if (!validPassword(password)) {
          json(response, 400, { error: 'Use uma senha com 12 a 128 caracteres.' })
          return true
        }
        await auth.updatePassword(session.accessToken, password)
        await auth.signOut(session.accessToken, 'global')
        response.setHeader('Set-Cookie', clearSessionCookies(config.secureCookies))
        json(response, 200, { message: 'Senha atualizada. Entre novamente.', authenticated: false })
        return true
      }

      json(response, 404, { error: 'Rota de autenticação não encontrada.' })
      return true
    } catch (error) {
      if (isSyncPath && error.code === 'sync_conflict') {
        json(response, 409, { error: 'A cópia salva mudou. Consulte a versão atual e escolha qual manter.' })
      } else if (isSyncPath && error.message === 'payload_too_large') {
        json(response, 413, { error: 'O plano ficou grande demais para a cópia no banco. Nenhum dado foi alterado. Os dados continuam salvos neste navegador.' })
      } else if (error instanceof SyntaxError || error instanceof RangeError) {
        json(response, 400, { error: 'Requisição inválida.' })
      } else if (url.pathname === '/api/auth/login') {
        json(response, 401, { error: auth.needsRegistration() ? 'Nenhuma conta foi criada neste computador. Abra Criar conta.' : loginMessage })
      } else if (sensitiveRoutes.has(url.pathname)) {
        json(response, 400, { error: 'Não foi possível concluir. Confira os dados da conta e o código de recuperação.' })
      } else if (isSyncPath) {
        json(response, 500, { error: 'Não foi possível acessar o banco deste computador.' })
      } else {
        json(response, 500, { error: 'Não foi possível concluir a operação da conta.' })
      }
      return true
    }
  }
}
