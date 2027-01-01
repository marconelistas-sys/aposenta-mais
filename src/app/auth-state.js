import { withRequestProgress } from './request-progress.js'
// Accounts live only in the SQLite database of the computer that runs the app.
export const authState = {
  configured: null,
  provider: null,
  registrationRequired: false,
  authenticated: false,
  user: null
}

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  return withRequestProgress(async () => {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.error || 'Não foi possível concluir a operação.')
    return payload
  }, method === 'GET' ? 'Verificando acesso...' : 'Processando solicitação...')
}

export async function loadAuthState() {
  try {
    const payload = await request('/api/auth/status')
    Object.assign(authState, payload, { provider: payload.provider || null, registrationRequired: payload.registrationRequired === true })
  } catch {
    Object.assign(authState, { configured: false, provider: null, registrationRequired: false, authenticated: false, user: null })
  }
  return authState
}

export async function registerAccount(data) {
  const result = await request('/api/auth/register', { method: 'POST', body: data })
  authState.registrationRequired = false
  return result
}

export async function login(data) {
  const payload = await request('/api/auth/login', { method: 'POST', body: data })
  Object.assign(authState, payload, { configured: true })
  return payload
}

export async function recoverAccount(data) {
  return request('/api/auth/recover', { method: 'POST', body: data })
}

export async function logout() {
  await request('/api/auth/logout', { method: 'POST' })
  Object.assign(authState, { authenticated: false, user: null })
}
