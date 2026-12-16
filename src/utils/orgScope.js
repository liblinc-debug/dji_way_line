import { taskApiRequest } from './taskApi.js'

export const ORG_ROOT_ID = 'root'

// The server is authoritative for the current organization scope. UI pages use
// it to filter browser-local drafts with exactly the same rule the backend
// applies to persisted records (current organization + all descendants).
export async function fetchOrgScope() {
  try {
    const data = await taskApiRequest('/org-scope')
    if (!data || !data.enabled || !Array.isArray(data.visibleOrgIds)) return null
    return {
      currentOrgId: data.currentOrgId || ORG_ROOT_ID,
      currentOrgName: data.currentOrgName || '',
      visibleOrgIds: data.visibleOrgIds
    }
  } catch (err) {
    console.warn('Failed to load organization scope', err)
    return null
  }
}

// Legacy drafts written before v_1.9 have no orgId and belong to root, matching
// the backend normalizeOrgID migration rule.
export function recordOrgId(record) {
  return String(record?.orgId || '').trim() || ORG_ROOT_ID
}

export function filterByOrgScope(items, scope, orgOf = recordOrgId) {
  if (!scope || !Array.isArray(items)) return items
  const visible = new Set(scope.visibleOrgIds)
  return items.filter((item) => visible.has(recordOrgId({ orgId: orgOf(item) })))
}

export const filterMissionsByOrgScope = (missions, scope) => filterByOrgScope(missions, scope)

// Stamp the current organization on a browser-local draft so it can be found
// again after switching organizations. An existing owner is never overwritten.
export function stampMissionOrg(mission, scope) {
  if (!mission || String(mission.orgId || '').trim()) return mission
  const orgId = scope?.currentOrgId || ORG_ROOT_ID
  mission.orgId = orgId
  if (!mission.orgName) mission.orgName = scope?.currentOrgName || orgId
  return mission
}
