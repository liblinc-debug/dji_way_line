<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { authFetch, getTaskApiBase } from '../utils/taskApi.js'

const props = defineProps({ readOnly: { type: Boolean, default: false } })

const apiBase = ref(getTaskApiBase())
const loading = ref(false)
const saving = ref(false)
const errorText = ref('')
const defaultDatabase = () => ({
  type: 'json',
  sqlite: { path: 'data/uav-task.db', busyTimeoutMs: 5000 },
  mysql: {
    host: '', port: 3306, user: '', password: '', database: '', charset: 'utf8mb4',
    maxOpenConns: 10, maxIdleConns: 5, connMaxLifetimeSeconds: 3600
  },
  autoInit: true
})

const normalizeDatabase = (source) => {
  const defaults = defaultDatabase()
  if (!source) return defaults
  return {
    type: source.type || 'json',
    sqlite: { ...defaults.sqlite, ...(source.sqlite || {}) },
    mysql: { ...defaults.mysql, ...(source.mysql || {}) },
    autoInit: source.autoInit !== false
  }
}

const config = reactive({
  server: {},
  client: {},
  storage: {},
  database: defaultDatabase(),
  mqtt: { broker: '', clientId: '', username: '', password: '', topicPrefix: 'uav', topicComm: '' },
  mavlink: {},
  redpanda: { brokers: '', topicTelemetry: '', topicComm: '', topicState: '' },
  web: {},
  logging: {}
})
const testing = reactive({ api: false, mqtt: false, redpanda: false })
const results = reactive({ api: null, mqtt: null, redpanda: null })
const databaseStatus = ref(null)
const databaseTesting = ref(false)
const databaseInitializing = ref(false)
const importJsonData = ref(true)
const databaseResult = reactive({ ok: null, detail: '', testedAt: '' })
const kindLabels = {
  models: '机型', aircrafts: '飞机', dispatches: '派发', dispatch_events: '派发事件',
  waylines: '航线', roles: '角色', users: '用户', audit_logs: '审计日志', conversations: 'AI 会话'
}

const allConnected = computed(() => ['api', 'mqtt', 'redpanda'].every((type) => results[type]?.ok))
const databaseState = computed(() => {
  const active = databaseStatus.value?.active
  if (!active?.type) return { label: '未知', className: 'idle' }
  if (databaseStatus.value?.activeError) return { label: '运行异常', className: 'failed' }
  if (active.type !== config.database.type) return { label: `待重启（当前 ${active.type}）`, className: 'idle' }
  return { label: `${active.type} 运行中`, className: 'success' }
})
const kindLabel = (kind) => kindLabels[kind] || kind
const databaseMismatch = computed(() => {
  const activeType = databaseStatus.value?.active?.type
  return !!activeType && activeType !== config.database.type
})

async function parseResponse(response) {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}

async function loadSettings() {
  loading.value = true
  errorText.value = ''
  try {
    const response = await authFetch(`${getTaskApiBase()}/system/settings`)
    const data = await parseResponse(response)
    Object.assign(config, data)
    config.database = normalizeDatabase(config.database)
  } catch (error) {
    errorText.value = `配置读取失败：${error.message}`
  } finally {
    loading.value = false
  }
}

async function saveSettings() {
  saving.value = true
  errorText.value = ''
  try {
    const currentApiBase = getTaskApiBase()
    const response = await authFetch(`${currentApiBase}/system/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    })
    const data = await parseResponse(response)
    localStorage.setItem('uav_task_api_base', apiBase.value.trim().replace(/\/$/, ''))
    message.success(data.restartRequired ? '配置已保存，数据库与中间件配置将在重启 Server 后生效' : '配置已保存')
    await loadDatabaseStatus()
  } catch (error) {
    errorText.value = `配置保存失败：${error.message}`
  } finally {
    saving.value = false
  }
}

function setResult(type, ok, detail) {
  results[type] = { ok, detail, testedAt: new Date().toLocaleTimeString() }
}

async function testAPI() {
  testing.api = true
  try {
    const started = performance.now()
    const response = await fetch(`${apiBase.value.trim().replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(5000) })
    await parseResponse(response)
    setResult('api', true, `健康检查通过 · ${Math.round(performance.now() - started)} ms`)
  } catch (error) {
    setResult('api', false, error.message)
  } finally {
    testing.api = false
  }
}

async function testMiddleware(type) {
  testing[type] = true
  try {
    const response = await authFetch(`${getTaskApiBase()}/system/connections/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, broker: config.mqtt.broker, brokers: config.redpanda.brokers })
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`)
    setResult(type, true, `${data.target} 可连接 · ${data.latencyMs} ms`)
  } catch (error) {
    setResult(type, false, error.message)
  } finally {
    testing[type] = false
  }
}

function setDatabaseResult(ok, detail) {
  databaseResult.ok = ok
  databaseResult.detail = detail
  databaseResult.testedAt = new Date().toLocaleTimeString()
}

async function loadDatabaseStatus() {
  try {
    const response = await authFetch(`${getTaskApiBase()}/system/database`)
    databaseStatus.value = await parseResponse(response)
  } catch (error) {
    databaseStatus.value = { error: error.message, activeError: error.message }
  }
}

async function testDatabase() {
  databaseTesting.value = true
  try {
    const response = await authFetch(`${getTaskApiBase()}/system/database/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ database: config.database })
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`)
    const version = data.version ? ` · ${data.version}` : ''
    setDatabaseResult(true, `${data.target} 可连接 · ${data.latencyMs} ms${version}`)
  } catch (error) {
    setDatabaseResult(false, error.message)
  } finally {
    databaseTesting.value = false
  }
}

async function initDatabase() {
  databaseInitializing.value = true
  try {
    const response = await authFetch(`${getTaskApiBase()}/system/database/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ database: config.database, importJson: importJsonData.value })
    })
    const data = await parseResponse(response)
    const report = data.report || {}
    const imported = Object.entries(report.imported || {})
      .filter(([, count]) => count > 0)
      .map(([kind, count]) => `${kindLabel(kind)} ${count}`)
      .join('，')
    const seedText = report.seeded ? '默认角色/管理员已写入' : '默认角色/管理员已存在'
    const importText = imported ? `；已导入 ${imported}` : ''
    message.success(data.message || '数据库初始化完成')
    setDatabaseResult(true, `${data.message || '初始化完成'} · ${seedText}${importText}`)
    // init now persists the connection settings; only re-read the saved config
    // when it actually changed, otherwise the form would lose unsaved edits.
    if (data.configSaved) await loadSettings()
    await loadDatabaseStatus()
  } catch (error) {
    const gatewayDown = /Server API unavailable|socket hang up|502/i.test(error.message || '')
    const detail = gatewayDown
      ? '连接在响应前被中断（后端可能仍在执行初始化）。已自动刷新状态，请确认表是否已建好后再决定是否重试。'
      : error.message
    setDatabaseResult(false, `初始化失败：${detail}`)
    errorText.value = `数据库初始化失败：${detail}`
    // The server may have finished the work after the client lost the
    // connection, so re-read the real state instead of leaving a stale view.
    if (gatewayDown) await loadDatabaseStatus()
  } finally {
    databaseInitializing.value = false
  }
}

onMounted(() => {
  loadSettings()
  loadDatabaseStatus()
})
</script>

<template>
  <div class="system-page">
    <div class="system-scroll">
      <div class="system-intro">
        <div><h2>连接与中间件</h2><p>集中维护平台服务地址和消息基础设施。建议保存前逐项测试连接。</p></div>
        <div :class="['overall-status', { ready: allConnected }]"><i></i>{{ allConnected ? '所有连接测试正常' : '等待完成连接测试' }}</div>
      </div>

      <a-alert v-if="errorText" class="mb-4" type="error" show-icon :message="errorText" />
      <a-alert v-if="props.readOnly" class="mb-4" type="info" show-icon message="当前角色为只读模式，连接测试与配置保存操作已隐藏，敏感密码不予显示。" />

      <div class="settings-grid" :class="{ 'is-loading': loading }">
        <section class="setting-card api-card">
          <div class="setting-head">
            <div class="setting-icon api">API</div>
            <div><h3>资源与连接</h3><p>任务平台 Server API 地址</p></div>
            <span :class="['test-state', results.api?.ok ? 'success' : results.api ? 'failed' : 'idle']">{{ results.api?.ok ? '连接正常' : results.api ? '连接失败' : '未测试' }}</span>
          </div>
          <div class="setting-body">
            <label>Server API 地址</label>
            <a-input v-model:value="apiBase" placeholder="http://127.0.0.1:8090" />
            <div class="connection-result" :class="{ error: results.api && !results.api.ok }"><span>{{ results.api?.detail || '测试时将请求 /health 健康检查接口' }}</span><small v-if="results.api">{{ results.api.testedAt }}</small></div>
          </div>
          <div v-if="!props.readOnly" class="setting-actions"><a-button :loading="testing.api" @click="testAPI">测试 API 连接</a-button></div>
        </section>

        <section class="setting-card">
          <div class="setting-head">
            <div class="setting-icon mqtt">MQ</div>
            <div><h3>MQTT 服务</h3><p>任务命令与飞机 ACK 消息通道</p></div>
            <span :class="['test-state', results.mqtt?.ok ? 'success' : results.mqtt ? 'failed' : 'idle']">{{ results.mqtt?.ok ? '端口可达' : results.mqtt ? '连接失败' : '未测试' }}</span>
          </div>
          <div class="setting-body two-column">
            <div class="wide"><label>Broker 地址</label><a-input v-model:value="config.mqtt.broker" placeholder="tcp://127.0.0.1:1883" /></div>
            <div><label>Client ID</label><a-input v-model:value="config.mqtt.clientId" placeholder="uav_task_server" /></div>
            <div><label>Topic 前缀</label><a-input v-model:value="config.mqtt.topicPrefix" placeholder="uav" /></div>
            <div><label>用户名</label><a-input v-model:value="config.mqtt.username" placeholder="可选" /></div>
            <div><label>密码</label><a-input-password v-model:value="config.mqtt.password" placeholder="可选" /></div>
            <div class="wide"><label>通信 Topic</label><a-input v-model:value="config.mqtt.topicComm" placeholder="uav/v1/*/comm/report" /></div>
            <div class="connection-result wide" :class="{ error: results.mqtt && !results.mqtt.ok }"><span>{{ results.mqtt?.detail || '由 Server 对 Broker 地址执行 TCP 联通测试' }}</span><small v-if="results.mqtt">{{ results.mqtt.testedAt }}</small></div>
          </div>
          <div v-if="!props.readOnly" class="setting-actions"><a-button :loading="testing.mqtt" @click="testMiddleware('mqtt')">测试 MQTT 连接</a-button></div>
        </section>

        <section class="setting-card">
          <div class="setting-head">
            <div class="setting-icon redpanda">RP</div>
            <div><h3>Redpanda 连接</h3><p>执行状态流、遥测与通信报告</p></div>
            <span :class="['test-state', results.redpanda?.ok ? 'success' : results.redpanda ? 'failed' : 'idle']">{{ results.redpanda?.ok ? '端口可达' : results.redpanda ? '连接失败' : '未测试' }}</span>
          </div>
          <div class="setting-body two-column">
            <div class="wide"><label>Brokers</label><a-input v-model:value="config.redpanda.brokers" placeholder="127.0.0.1:19092，多个地址用逗号分隔" /></div>
            <div><label>状态 Topic</label><a-input v-model:value="config.redpanda.topicState" placeholder="uav.aircraft.command_acks" /></div>
            <div><label>遥测 Topic</label><a-input v-model:value="config.redpanda.topicTelemetry" placeholder="mavlink.aircraft.telemetry" /></div>
            <div class="wide"><label>通信 Topic</label><a-input v-model:value="config.redpanda.topicComm" placeholder="uav.aircraft.reports" /></div>
            <div class="connection-result wide" :class="{ error: results.redpanda && !results.redpanda.ok }"><span>{{ results.redpanda?.detail || '由 Server 对首个 Broker 执行 TCP 联通测试' }}</span><small v-if="results.redpanda">{{ results.redpanda.testedAt }}</small></div>
          </div>
          <div v-if="!props.readOnly" class="setting-actions"><a-button :loading="testing.redpanda" @click="testMiddleware('redpanda')">测试 Redpanda 连接</a-button></div>
        </section>

        <section class="setting-card database-card">
          <div class="setting-head">
            <div class="setting-icon database">DB</div>
            <div><h3>数据库连接与持久化</h3><p>JSON 文件 / SQLite / MySQL · 切换后需重启 Server</p></div>
            <span :class="['test-state', databaseState.className]">{{ databaseState.label }}</span>
          </div>
          <div class="setting-body">
            <div class="database-form-row">
              <div class="field">
                <label>数据库类型</label>
                <a-select v-model:value="config.database.type">
                  <a-select-option value="json">JSON 文件（默认，沿用现有数据）</a-select-option>
                  <a-select-option value="sqlite">SQLite 文件数据库</a-select-option>
                  <a-select-option value="mysql">MySQL 数据库</a-select-option>
                </a-select>
              </div>
              <div class="field">
                <label>启动时自动初始化</label>
                <a-switch v-model:checked="config.database.autoInit" />
                <small>关系库首次启动时自动建表并创建默认角色与管理员账号</small>
              </div>
            </div>

            <div v-if="config.database.type === 'json'" class="database-hint">
              JSON 模式继续使用 <code>storage.catalogFile / dispatchFile / waylineFile / accessFile / auditFile</code>
              指定的快照文件，现有部署无需迁移。AI 会话仍由 <code>AI_STATE_FILE</code> 指定，默认 <code>data/ai-conversations.json</code>。
            </div>

            <div v-else-if="config.database.type === 'sqlite'" class="database-grid">
              <div class="field wide"><label>SQLite 文件路径</label><a-input v-model:value="config.database.sqlite.path" placeholder="data/uav-task.db" /></div>
              <div class="field"><label>Busy Timeout（毫秒）</label><a-input-number v-model:value="config.database.sqlite.busyTimeoutMs" :min="100" :step="100" class="w-full" /></div>
            </div>

            <div v-else-if="config.database.type === 'mysql'" class="database-grid">
              <div class="field"><label>主机</label><a-input v-model:value="config.database.mysql.host" placeholder="127.0.0.1" /></div>
              <div class="field"><label>端口</label><a-input-number v-model:value="config.database.mysql.port" :min="1" :max="65535" class="w-full" /></div>
              <div class="field"><label>用户名</label><a-input v-model:value="config.database.mysql.user" /></div>
              <div class="field"><label>密码</label><a-input-password v-model:value="config.database.mysql.password" :placeholder="databaseStatus?.passwordSet ? '留空表示保持已保存密码' : '请输入密码'" /></div>
              <div class="field"><label>数据库名</label><a-input v-model:value="config.database.mysql.database" placeholder="uav_task" /></div>
              <div class="field"><label>字符集</label><a-input v-model:value="config.database.mysql.charset" placeholder="utf8mb4" /></div>
              <div class="field"><label>最大连接数</label><a-input-number v-model:value="config.database.mysql.maxOpenConns" :min="1" class="w-full" /></div>
              <div class="field"><label>最大空闲连接</label><a-input-number v-model:value="config.database.mysql.maxIdleConns" :min="0" class="w-full" /></div>
              <div class="field wide"><label>连接最大存活（秒）</label><a-input-number v-model:value="config.database.mysql.connMaxLifetimeSeconds" :min="60" :step="60" class="w-full" /></div>
            </div>

            <div class="database-status-panel">
              <div v-if="databaseStatus?.active" class="database-active-line">
                <span>当前运行：<b>{{ databaseStatus.active.type }}</b></span>
                <span>目标：<code>{{ databaseStatus.active.target || databaseStatus.configuredTarget }}</code></span>
                <span v-if="databaseStatus.active.version">版本：{{ databaseStatus.active.version }}</span>
                <span v-if="databaseStatus.schemaVersion">Schema：v{{ databaseStatus.schemaVersion }}</span>
                <span v-if="databaseStatus.passwordSet">MySQL 密码：已设置</span>
                <span v-if="databaseStatus.saved">已保存配置：<b>{{ databaseStatus.saved.type }}</b> <code>{{ databaseStatus.saved.target }}</code></span>
              </div>
              <div v-if="databaseMismatch" class="database-mismatch">
                <b>数据源尚未切换：</b>当前进程仍从 <code>{{ databaseStatus.active.type }}</code> 读取业务数据，
                <code>{{ config.database.type }}</code> 表中的数据不会在界面上显示。测试连接与初始化只操作目标库，
                不会切换正在运行的数据源；请保存配置后<b>重启 Server</b> 生效。
              </div>
              <div v-if="databaseStatus?.active?.counts?.length" class="database-counts">
                <span v-for="item in databaseStatus.active.counts" :key="item.kind">{{ kindLabel(item.kind) }}: {{ item.count }}</span>
              </div>
              <div v-if="databaseStatus?.active && databaseStatus.active.type !== 'json'" class="database-tables">
                分表存储：用户 / 角色 / 机型 / 无人机 / 航线 / 航点 / 派发 / 派发事件 / 审计日志 / AI 会话
              </div>
              <div v-if="databaseStatus?.activeError" class="database-error">{{ databaseStatus.activeError }}</div>
              <div v-else-if="!databaseStatus" class="database-hint">正在读取数据库运行状态...</div>
            </div>

            <div class="connection-result" :class="{ error: databaseResult.ok === false }">
              <span>{{ databaseResult.detail || '修改参数后先保存配置，再测试/初始化；重启 Server 后生效。切换数据库类型不会自动搬运历史数据。' }}</span>
              <small v-if="databaseResult.testedAt">{{ databaseResult.testedAt }}</small>
            </div>
          </div>
          <div v-if="!props.readOnly" class="setting-actions database-actions">
            <a-checkbox v-model:checked="importJsonData">初始化时导入现有 JSON 数据</a-checkbox>
            <span class="action-spacer"></span>
            <a-button :loading="databaseTesting" @click="testDatabase">测试数据库连接</a-button>
            <a-button type="primary" :loading="databaseInitializing" @click="initDatabase">初始化数据库</a-button>
          </div>
          <div v-if="!props.readOnly" class="database-hint database-init-hint">
            初始化会建表、写入默认角色/管理员，并（可选）导入现有 JSON 数据；远端 MySQL 通常需要数秒到数十秒，请保持页面打开，不要重复点击。
          </div>
        </section>
      </div>

      <div v-if="!props.readOnly" class="save-bar">
        <div><strong>保存系统配置</strong><span>MQTT、Redpanda 与数据库配置保存后，需重启 Server 以生效。</span></div>
        <a-button :loading="loading" @click="loadSettings">恢复已保存配置</a-button>
        <a-button type="primary" size="large" :loading="saving" @click="saveSettings">保存全部配置</a-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.system-page { width: 100%; height: 100%; overflow: hidden; background: #edf1f7; }
.system-scroll { height: 100%; padding: 22px; overflow-y: auto; }
.system-intro { display: flex; align-items: center; justify-content: space-between; gap: 20px; margin-bottom: 18px; padding: 17px 20px; border: 1px solid #dfe6ef; border-radius: 12px; background: #fff; box-shadow: 0 5px 18px rgba(15,23,42,.045); }
.system-intro h2 { margin: 0; color: #172238; font-size: 16px; }.system-intro p { margin: 4px 0 0; color: #8793a5; font-size: 11px; }
.overall-status { display: flex; align-items: center; gap: 7px; color: #8792a3; font-size: 11px; }.overall-status i { width: 7px; height: 7px; border-radius: 50%; background: #aab3bf; }.overall-status.ready { color: #07835a; }.overall-status.ready i { background: #10b981; box-shadow: 0 0 8px rgba(16,185,129,.5); }
.settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; transition: opacity .2s; }.settings-grid.is-loading { opacity: .5; pointer-events: none; }.api-card { grid-column: 1 / -1; }
.setting-card { display: flex; flex-direction: column; overflow: hidden; border: 1px solid #dfe6ef; border-radius: 12px; background: #fff; box-shadow: 0 6px 22px rgba(15,23,42,.05); }
.setting-head { display: grid; grid-template-columns: 38px 1fr auto; align-items: center; gap: 11px; padding: 15px 17px; border-bottom: 1px solid #e7ecf2; background: #fafbfd; }.setting-head h3 { margin: 0; color: #1b273b; font-size: 14px; }.setting-head p { margin: 2px 0 0; color: #909bad; font-size: 10px; }
.setting-icon { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 10px; font-size: 10px; font-weight: 800; letter-spacing: .04em; }.setting-icon.api { color: #2866d2; background: #e9f1ff; }.setting-icon.mqtt { color: #7c4bc4; background: #f1eaff; }.setting-icon.redpanda { color: #d45a38; background: #fff0eb; }.setting-icon.database { color: #0f8a72; background: #e4f7f1; }
.database-card { grid-column: 1 / -1; }
.database-form-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.database-form-row .field, .database-grid .field { display: flex; flex-direction: column; gap: 6px; }
.database-form-row label, .database-grid label { margin: 0; }
.database-form-row small { color: #98a2b1; font-size: 10px; line-height: 1.6; }
.database-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.database-grid .wide { grid-column: 1 / -1; }
.database-hint { padding: 10px 12px; border-radius: 8px; color: #5f6e81; font-size: 11px; line-height: 1.75; background: #f5f8fc; }
.database-hint code { color: #3f5f7a; font-size: 10px; }
.database-status-panel { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid #e5ebf2; border-radius: 8px; background: #fafcfe; }
.database-active-line { display: flex; flex-wrap: wrap; gap: 5px 20px; color: #6d7b8e; font-size: 10px; }
.database-active-line b { color: #0f8a72; }
.database-active-line code { color: #3f5f7a; }
.database-counts { display: flex; flex-wrap: wrap; gap: 5px 14px; color: #7b8899; font-size: 10px; }
.database-tables { color: #97a2b1; font-size: 10px; }
.database-error { color: #c2413a; font-size: 10px; }
.database-mismatch { padding: 9px 11px; border: 1px solid #f0c98a; border-left: 3px solid #e39a2d; border-radius: 7px; color: #8a5a15; font-size: 11px; line-height: 1.7; background: #fff8ea; }
.database-mismatch b { color: #a05c09; }.database-mismatch code { color: #8a5a15; font-size: 10px; }
.database-actions { align-items: center; gap: 10px; }
.database-actions .action-spacer { flex: 1; }
.database-init-hint { margin-top: 8px; color: #7b8899; background: #fafcff; border: 1px dashed #dfe7f2; }
.test-state { padding: 4px 8px; border-radius: 999px; font-size: 9px; }.test-state.idle { color: #7e8999; background: #edf0f4; }.test-state.success { color: #067957; background: #e6f8f1; }.test-state.failed { color: #c2413a; background: #fff0ee; }
.setting-body { flex: 1; display: flex; flex-direction: column; gap: 8px; padding: 16px 17px; }.setting-body.two-column { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start; }.setting-body .wide { grid-column: 1 / -1; }.setting-body label { margin-top: 2px; color: #657287; font-size: 10px; font-weight: 650; }
.connection-result { min-height: 31px; display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 5px; padding: 6px 9px; border-radius: 7px; color: #657d70; font-size: 10px; background: #f0f8f5; }.connection-result.error { color: #b84a43; background: #fff2f0; }.connection-result small { flex: none; color: #9aa5b5; }
.setting-actions { display: flex; justify-content: flex-end; padding: 11px 17px; border-top: 1px solid #edf0f4; background: #fafbfd; }
.save-bar { position: sticky; bottom: -22px; z-index: 4; display: flex; align-items: center; gap: 10px; margin-top: 18px; padding: 14px 18px; border: 1px solid #dbe3ee; border-radius: 12px 12px 0 0; background: rgba(255,255,255,.95); box-shadow: 0 -7px 25px rgba(15,23,42,.08); backdrop-filter: blur(12px); }.save-bar div { min-width: 0; flex: 1; }.save-bar strong { display: block; color: #27344a; font-size: 12px; }.save-bar span { color: #8a96a8; font-size: 10px; }
:deep(.ant-input), :deep(.ant-input-affix-wrapper), :deep(.ant-btn) { border-radius: 8px; }
@media (max-width: 1000px) { .settings-grid { grid-template-columns: 1fr; }.api-card, .database-card { grid-column: auto; } }
@media (max-width: 700px) { .system-scroll { padding: 12px; }.system-intro, .save-bar { align-items: flex-start; flex-direction: column; }.setting-body.two-column { grid-template-columns: 1fr; }.setting-body .wide { grid-column: auto; }.database-form-row, .database-grid { grid-template-columns: 1fr; }.database-grid .wide { grid-column: auto; }.database-actions { flex-wrap: wrap; }.database-actions .action-spacer { display: none; }.save-bar { bottom: -12px; } }
</style>
