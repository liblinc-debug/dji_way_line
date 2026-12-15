// 默认由 Web 静态服务反向代理，避免 HTTPS 页面请求 HTTP Server API 被拦截。
export function getDefaultTaskApiBase() {
  return '/api'
}

export function getTaskApiBase() {
  return localStorage.getItem('uav_task_api_base') || getDefaultTaskApiBase()
}

export function getAuthToken() {
  return localStorage.getItem('uav_task_auth_token') || ''
}

export function setAuthToken(token) {
  if (token) localStorage.setItem('uav_task_auth_token', token)
  else localStorage.removeItem('uav_task_auth_token')
}

export function getCurrentOrgId() {
  return localStorage.getItem('uav_task_current_org') || ''
}

export function setCurrentOrgId(id) {
  if (id) localStorage.setItem('uav_task_current_org', id)
  else localStorage.removeItem('uav_task_current_org')
}

// The current organization name is kept locally so data pages can show which
// scope newly created records will belong to without extra API calls.
export function getCurrentOrgName() {
  return localStorage.getItem('uav_task_current_org_name') || ''
}

export function setCurrentOrgName(name) {
  if (name) localStorage.setItem('uav_task_current_org_name', name)
  else localStorage.removeItem('uav_task_current_org_name')
}

export async function authFetch(url, options = {}) {
  const token = getAuthToken()
  const headers = { ...options.headers }
  if (token) headers.Authorization = `Bearer ${token}`
  const orgId = getCurrentOrgId()
  if (orgId) headers['X-Org-Id'] = orgId
  const response = await fetch(url, { ...options, headers })
  if (response.status === 401) {
    setAuthToken('')
    window.dispatchEvent(new CustomEvent('uav-auth-required'))
  }
  return response
}

export async function taskApiRequest(path, options = {}) {
  const response = await authFetch(`${getTaskApiBase()}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers }
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || `HTTP ${response.status}`)
  }
  return data
}

export function encodeResourceId(value) {
  return encodeURIComponent(String(value || ''))
}
