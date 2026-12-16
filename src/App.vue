<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import AdminConsole from './components/AdminConsole.vue'
import AircraftManagement from './components/AircraftManagement.vue'
import HomePage from './components/HomePage.vue'
import LogManagement from './components/LogManagement.vue'
import ModelManagement from './components/ModelManagement.vue'
import RoleManagement from './components/RoleManagement.vue'
import OrganizationManagement from './components/OrganizationManagement.vue'
import SystemManagement from './components/SystemManagement.vue'
import UserManagement from './components/UserManagement.vue'
import WaypointGenerator from './components/WaypointGenerator/index.vue'
import { getAuthToken, getCurrentOrgId, setAuthToken, setCurrentOrgId, setCurrentOrgName, taskApiRequest } from './utils/taskApi.js'

const isEmbedded = window.parent && window.parent !== window
const initialView = readViewFromUrl()
const currentView = ref(isEmbedded && initialView === 'home' ? 'planner' : initialView)
const sidebarCollapsed = ref(localStorage.getItem('uav-platform-sidebar-collapsed') === 'true')
const session = ref(null)
const loginOpen = ref(false)
const loginLoading = ref(false)
const loginError = ref('')
const pendingView = ref('')
const loginForm = reactive({ username: '', password: '' })
const currentOrgId = ref(getCurrentOrgId())

const viewMetaMap = {
  home: {
    eyebrow: 'PLATFORM OVERVIEW',
    title: '平台首页',
    description: '无人机航点任务规划与执行一体化平台'
  },
  admin: {
    eyebrow: 'MISSION OPERATIONS',
    title: '任务运营中心',
    description: '完成任务校验、发布、ACK 追踪与状态回放'
  },
  aircraft: {
    eyebrow: 'AIRCRAFT ASSETS',
    title: '飞机管理',
    description: '维护飞机身份、机型绑定、网络地址与运行状态'
  },
  models: {
    eyebrow: 'MODEL PROFILES',
    title: '机型管理',
    description: '维护机型档案及可复用的任务能力模板'
  },
  system: {
    eyebrow: 'SYSTEM SETTINGS',
    title: '系统管理',
    description: '配置平台 API、MQTT 与 Redpanda 连接'
  },
  orgs: {
    eyebrow: 'ORGANIZATION',
    title: '组织机构管理',
    description: '维护层级组织机构与上下级关系'
  },
  users: {
    eyebrow: 'USER ACCESS',
    title: '人员管理',
    description: '维护平台账号、名称、密码与所属角色'
  },
  roles: {
    eyebrow: 'ROLE ACCESS',
    title: '角色管理',
    description: '定义角色类别、菜单资源与只读权限'
  },
  logs: {
    eyebrow: 'AUDIT LOGS',
    title: '日志管理',
    description: '按分类、时间、人员与飞机查询平台操作记录'
  },
  planner: {
    eyebrow: 'ROUTE PLANNING',
    title: '航线规划',
    description: '创建、编辑并导出可执行的无人机航点任务'
  }
}

const viewMeta = computed(() => viewMetaMap[currentView.value] || viewMetaMap.planner)
const isReadOnly = computed(() => session.value?.readOnly === true)
const allowedResources = computed(() => new Set(session.value?.resources || []))
const orgOptions = computed(() => session.value?.organizations || [])
const currentOrgName = computed(() => orgOptions.value.find((org) => org.id === currentOrgId.value)?.name || orgOptions.value[0]?.name || '')
const canSwitchOrg = computed(() => orgOptions.value.length > 1)
watch(currentOrgName, (name) => setCurrentOrgName(name), { immediate: true })

// The server validates X-Org-Id against the user's memberships; keep the
// client selection in sync with the session so a stale value never sticks.
function syncCurrentOrg(payload) {
  const list = payload?.organizations || []
  const preferred = getCurrentOrgId()
  const fallback = payload?.defaultOrgId || list[0]?.id || ''
  const next = list.some((org) => org.id === preferred) ? preferred : fallback
  currentOrgId.value = next
  setCurrentOrgId(next)
}

function switchOrg(id) {
  if (!id || id === currentOrgId.value) return
  currentOrgId.value = id
  setCurrentOrgId(id)
}

function readViewFromUrl() {
  const view = new URLSearchParams(window.location.search).get('view')
  return ['planner', 'admin', 'aircraft', 'models', 'system', 'orgs', 'users', 'roles', 'logs'].includes(view) ? view : 'home'
}

function switchView(view) {
  if (view !== 'home' && !session.value) {
    pendingView.value = view
    loginOpen.value = true
    loginError.value = ''
    return
  }
  if (view !== 'home' && !allowedResources.value.has(view)) {
    message.warning('当前角色没有该模块的访问权限')
    return
  }
  if (view === currentView.value) return
  currentView.value = view
  const url = new URL(window.location.href)
  if (view === 'home') {
    url.searchParams.delete('view')
  } else {
    url.searchParams.set('view', view)
  }
  window.history.pushState({ view }, '', url)
}

function syncViewFromHistory() {
  const view = readViewFromUrl()
  if (view === 'home' || (session.value && allowedResources.value.has(view))) currentView.value = view
  else switchView(view)
}

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  localStorage.setItem('uav-platform-sidebar-collapsed', String(sidebarCollapsed.value))
}

function handleAuthRequired() {
  if (currentView.value !== 'home') pendingView.value = currentView.value
  session.value = null
  currentView.value = 'home'
  loginOpen.value = true
}

async function restoreSession() {
  if (!getAuthToken()) {
    if (currentView.value !== 'home') handleAuthRequired()
    return
  }
  try {
    session.value = await taskApiRequest('/auth/me')
    syncCurrentOrg(session.value)
    if (currentView.value !== 'home' && !allowedResources.value.has(currentView.value)) currentView.value = 'home'
  } catch {
    setAuthToken('')
    if (currentView.value !== 'home') handleAuthRequired()
  }
}

async function login() {
  if (!loginForm.username.trim() || !loginForm.password) {
    loginError.value = '请输入用户名和密码'
    return
  }
  loginLoading.value = true
  loginError.value = ''
  try {
    const data = await taskApiRequest('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) })
    setAuthToken(data.token)
    session.value = data.session
    syncCurrentOrg(data.session)
    loginOpen.value = false
    loginForm.password = ''
    const next = pendingView.value
    pendingView.value = ''
    if (next && allowedResources.value.has(next)) switchView(next)
    else if (next) message.warning('当前角色没有该模块的访问权限')
  } catch (error) {
    loginError.value = error.message
  } finally {
    loginLoading.value = false
  }
}

async function logout() {
  try {
    await taskApiRequest('/auth/logout', { method: 'POST' })
  } catch {}
  setAuthToken('')
  session.value = null
  currentView.value = 'home'
  const url = new URL(window.location.href)
  url.searchParams.delete('view')
  window.history.pushState({ view: 'home' }, '', url)
}

onMounted(() => {
  window.addEventListener('popstate', syncViewFromHistory)
  window.addEventListener('uav-auth-required', handleAuthRequired)
  restoreSession()
})
onBeforeUnmount(() => {
  window.removeEventListener('popstate', syncViewFromHistory)
  window.removeEventListener('uav-auth-required', handleAuthRequired)
})
</script>

<template>
  <component :is="currentView === 'admin' ? AdminConsole : WaypointGenerator" v-if="isEmbedded && session" :key="currentOrgId || 'none'" :read-only="isReadOnly" />
  <div v-else-if="isEmbedded" class="embedded-login-backdrop"></div>

  <div v-else class="platform-shell">
    <aside :class="['platform-sidebar', { 'is-collapsed': sidebarCollapsed }]">
      <div class="brand-block">
        <div class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none">
            <path d="M6 10.5 16 5l10 5.5v11L16 27 6 21.5v-11Z" stroke="currentColor" stroke-width="2" />
            <path d="m10 18 6-9 6 9-6 5-6-5Z" fill="currentColor" />
          </svg>
        </div>
        <div>
          <div class="brand-name">UAV TASK</div>
          <div class="brand-subtitle">无人机任务平台</div>
        </div>
      </div>

      <div class="sidebar-scroll">
        <div class="nav-section-label">核心工作台</div>
        <nav class="platform-nav" aria-label="平台主导航">
          <button :class="['platform-nav-item', { active: currentView === 'home' }]" title="平台首页" @click="switchView('home')">
            <span class="nav-icon">
              <svg viewBox="0 0 24 24" fill="none"><path d="m4 10 8-6 8 6v9.5H4V10Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 19.5v-6h6v6" stroke="currentColor" stroke-width="1.7"/></svg>
            </span>
            <span class="nav-copy">
              <strong>平台首页</strong>
              <small>平台能力与任务流程</small>
            </span>
            <span class="nav-arrow">›</span>
          </button>

          <button v-if="allowedResources.has('planner')" :class="['platform-nav-item', { active: currentView === 'planner' }]" title="航线规划" @click="switchView('planner')">
            <span class="nav-icon">
              <svg viewBox="0 0 24 24" fill="none"><path d="M4 6.5 9 4l6 2.5L20 4v14l-5 2.5L9 18l-5 2V6.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 4v14m6-11.5v14" stroke="currentColor" stroke-width="1.7"/></svg>
            </span>
            <span class="nav-copy">
              <strong>航线规划</strong>
              <small>设计与管理航点任务</small>
            </span>
            <span class="nav-arrow">›</span>
          </button>

          <button v-if="allowedResources.has('admin')" :class="['platform-nav-item', { active: currentView === 'admin' }]" title="任务运营中心" @click="switchView('admin')">
            <span class="nav-icon">
              <svg viewBox="0 0 24 24" fill="none"><path d="M5 19V9m7 10V5m7 14v-7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M3.5 19.5h17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
            </span>
            <span class="nav-copy">
              <strong>任务运营中心</strong>
              <small>发布、执行与状态回放</small>
            </span>
            <span class="nav-arrow">›</span>
          </button>
        </nav>

        <div class="nav-section-label resource-label">资源管理</div>
        <nav class="platform-nav" aria-label="资源管理导航">
          <button v-if="allowedResources.has('aircraft')" :class="['platform-nav-item', { active: currentView === 'aircraft' }]" title="飞机管理" @click="switchView('aircraft')">
            <span class="nav-icon">
              <svg viewBox="0 0 24 24" fill="none"><path d="m3.5 13 6-2 2.5-6.5 2.5 6.5 6 2-6 2.2L12 20l-2.5-4.8-6-2.2Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 8 5.5 6.5M16 8l2.5-1.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
            </span>
            <span class="nav-copy">
              <strong>飞机管理</strong>
              <small>资产、机型与运行状态</small>
            </span>
            <span class="nav-arrow">›</span>
          </button>

          <button v-if="allowedResources.has('models')" :class="['platform-nav-item', { active: currentView === 'models' }]" title="机型管理" @click="switchView('models')">
            <span class="nav-icon">
              <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5 20 8v8l-8 4.5L4 16V8l8-4.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m4.5 8.2 7.5 4.3 7.5-4.3M12 12.5v8" stroke="currentColor" stroke-width="1.7"/></svg>
            </span>
            <span class="nav-copy">
              <strong>机型管理</strong>
              <small>机型档案与能力模板</small>
            </span>
            <span class="nav-arrow">›</span>
          </button>
        </nav>

        <div class="nav-section-label system-label">平台设置</div>
        <nav class="platform-nav" aria-label="系统管理导航">
          <button v-if="allowedResources.has('system')" :class="['platform-nav-item', { active: currentView === 'system' }]" title="系统管理" @click="switchView('system')">
            <span class="nav-icon">
              <svg viewBox="0 0 24 24" fill="none"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" stroke="currentColor" stroke-width="1.7"/><path d="m19 13.5 1.5 1.2-1.7 3-1.9-.7a7.5 7.5 0 0 1-2.1 1.2l-.3 2h-3.4l-.4-2a7 7 0 0 1-2-1.2l-1.9.7-1.7-3 1.5-1.2a7 7 0 0 1 0-2.5L5.1 9.8l1.7-3 1.9.7a7 7 0 0 1 2-1.2l.4-2h3.4l.3 2a7.5 7.5 0 0 1 2.1 1.2l1.9-.7 1.7 3L19 11a7 7 0 0 1 0 2.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
            </span>
            <span class="nav-copy">
              <strong>系统管理</strong>
              <small>服务连接与中间件配置</small>
            </span>
            <span class="nav-arrow">›</span>
          </button>

          <button v-if="allowedResources.has('orgs')" :class="['platform-nav-item', { active: currentView === 'orgs' }]" title="组织机构管理" @click="switchView('orgs')">
            <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="9" y="3" width="6" height="5" rx="1" stroke="currentColor" stroke-width="1.6"/><rect x="3" y="16" width="6" height="5" rx="1" stroke="currentColor" stroke-width="1.6"/><rect x="15" y="16" width="6" height="5" rx="1" stroke="currentColor" stroke-width="1.6"/><path d="M12 8v4M6 16v-4h12v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></span>
            <span class="nav-copy"><strong>组织机构管理</strong><small>层级机构与上下级关系</small></span><span class="nav-arrow">›</span>
          </button>

          <button v-if="allowedResources.has('users')" :class="['platform-nav-item', { active: currentView === 'users' }]" title="人员管理" @click="switchView('users')">
            <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 19c.5-4 2.2-6 5.5-6s5 2 5.5 6M16 9h5m-2.5-2.5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></span>
            <span class="nav-copy"><strong>人员管理</strong><small>账号、密码与角色分配</small></span><span class="nav-arrow">›</span>
          </button>

          <button v-if="allowedResources.has('roles')" :class="['platform-nav-item', { active: currentView === 'roles' }]" title="角色管理" @click="switchView('roles')">
            <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5 19 6v5c0 4.3-2.4 7.5-7 9.5C7.4 18.5 5 15.3 5 11V6l7-2.5Z" stroke="currentColor" stroke-width="1.7"/><path d="m9 12 2 2 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            <span class="nav-copy"><strong>角色管理</strong><small>类别与菜单资源权限</small></span><span class="nav-arrow">›</span>
          </button>

          <button v-if="allowedResources.has('logs')" :class="['platform-nav-item', { active: currentView === 'logs' }]" title="日志管理" @click="switchView('logs')">
            <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M6 3.5h9l3 3V20H6V3.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 3.5V7h3M9 11h6m-6 3h6m-6 3h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></span>
            <span class="nav-copy"><strong>日志管理</strong><small>登录、权限与业务审计</small></span><span class="nav-arrow">›</span>
          </button>
        </nav>

        <div class="workflow-card">
          <div class="workflow-title">任务闭环</div>
          <div class="workflow-flow">
            <span>规划</span><i></i><span>发布</span><i></i><span>执行</span><i></i><span>回放</span>
          </div>
          <p>Server 与机载 Client 通过 MQTT / Redpanda 协同。</p>
        </div>
      </div>

      <div class="sidebar-footer">
        <span class="version-dot"></span>
        <div><strong>Platform 1.9</strong><small>Server + Client 架构</small></div>
        <button
          class="sidebar-toggle"
          type="button"
          :aria-label="sidebarCollapsed ? '展开导航栏' : '收起导航栏'"
          :aria-expanded="!sidebarCollapsed"
          :title="sidebarCollapsed ? '展开导航栏' : '收起导航栏'"
          @click="toggleSidebar"
        >
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="m12 5-5 5 5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </aside>

    <section class="platform-workspace">
      <header class="platform-header">
        <div class="header-copy">
          <div class="header-eyebrow">{{ viewMeta.eyebrow }}</div>
          <div class="header-title-row">
            <h1>{{ viewMeta.title }}</h1>
            <span class="header-divider"></span>
            <p>{{ viewMeta.description }}</p>
          </div>
        </div>
        <div class="header-stack">
          <span><i class="stack-dot mqtt"></i>MQTT</span>
          <span><i class="stack-dot stream"></i>Redpanda</span>
          <button v-if="session" class="account-button" type="button" title="退出登录" @click="logout"><b>{{ session.user.name }}</b><small>{{ session.role.name }}{{ isReadOnly ? ' · 只读' : '' }}</small></button>
          <a-dropdown v-if="session && canSwitchOrg" :trigger="['click']">
            <button class="org-button" type="button" title="点击切换所属机构">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 17V6l7-3 7 3v11M7 17v-5h6v5M3 17h14" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
              <span>{{ currentOrgName }}</span><i class="org-caret">▾</i>
            </button>
            <template #overlay>
              <a-menu :selected-keys="[currentOrgId]" @click="({ key }) => switchOrg(key)">
                <a-menu-item v-for="org in orgOptions" :key="org.id">{{ org.name }}</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
          <span v-else-if="session" class="org-button is-static" title="当前所属机构">{{ currentOrgName }}</span>
          <button v-else class="login-button" type="button" @click="loginOpen = true">登录</button>
        </div>
      </header>

      <main class="platform-content" :key="currentOrgId || 'none'">
        <HomePage v-if="currentView === 'home'" @navigate="switchView" />
        <AdminConsole v-else-if="currentView === 'admin'" :read-only="isReadOnly" />
        <AircraftManagement v-else-if="currentView === 'aircraft'" :read-only="isReadOnly" />
        <ModelManagement v-else-if="currentView === 'models'" :read-only="isReadOnly" />
        <SystemManagement v-else-if="currentView === 'system'" :read-only="isReadOnly" />
        <OrganizationManagement v-else-if="currentView === 'orgs'" />
        <UserManagement v-else-if="currentView === 'users'" />
        <RoleManagement v-else-if="currentView === 'roles'" />
        <LogManagement v-else-if="currentView === 'logs'" />
        <WaypointGenerator v-else :read-only="isReadOnly" />
      </main>
    </section>
  </div>

  <a-modal v-model:open="loginOpen" :footer="null" :closable="currentView === 'home'" :mask-closable="currentView === 'home'" centered width="420px" wrap-class-name="platform-login-modal">
    <div class="login-panel">
      <div class="login-brand"><span class="brand-mark"><svg viewBox="0 0 32 32" fill="none"><path d="M6 10.5 16 5l10 5.5v11L16 27 6 21.5v-11Z" stroke="currentColor" stroke-width="2"/><path d="m10 18 6-9 6 9-6 5-6-5Z" fill="currentColor"/></svg></span><div><strong>UAV TASK</strong><small>无人机任务平台</small></div></div>
      <div class="login-copy"><span>SECURE ACCESS</span><h2>登录平台</h2><p>首页可公开浏览，进入业务模块需要验证账号权限。</p></div>
      <a-alert v-if="loginError" type="error" show-icon :message="loginError" />
      <div class="login-form">
        <label>用户名</label><a-input v-model:value="loginForm.username" size="large" autocomplete="username" placeholder="请输入用户名" @press-enter="login" />
        <label>密码</label><a-input-password v-model:value="loginForm.password" size="large" autocomplete="current-password" placeholder="请输入密码" @press-enter="login" />
        <a-button type="primary" size="large" block :loading="loginLoading" @click="login">登录并继续</a-button>
      </div>
    </div>
  </a-modal>
</template>
