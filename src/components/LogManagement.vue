<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { taskApiRequest } from '../utils/taskApi.js'

const categoryOptions = [
  { value: 'login', label: '人员登录' },
  { value: 'permission', label: '人员权限' },
  { value: 'planning', label: '任务规划' },
  { value: 'aircraft', label: '飞机管理' },
  { value: 'system', label: '系统日志' }
]
const categoryLabels = Object.fromEntries(categoryOptions.map((item) => [item.value, item.label]))
const categoryColors = { login: 'blue', permission: 'purple', planning: 'cyan', aircraft: 'green', system: 'orange' }

const items = ref([])
const people = ref([])
const aircrafts = ref([])
const loading = ref(false)
const errorText = ref('')
const filters = reactive({ category: 'system', start: '', end: '', username: '', aircraftId: '' })

const activeCategoryLabel = computed(() => categoryLabels[filters.category] || '系统日志')

async function loadLogs() {
  if (filters.start && filters.end && new Date(filters.start) > new Date(filters.end)) {
    message.warning('开始时间不能晚于结束时间')
    return
  }
  loading.value = true
  errorText.value = ''
  try {
    const query = new URLSearchParams({ category: filters.category })
    if (filters.username) query.set('username', filters.username)
    if (filters.aircraftId) query.set('aircraftId', filters.aircraftId)
    if (filters.start) query.set('start', new Date(filters.start).toISOString())
    if (filters.end) query.set('end', new Date(filters.end).toISOString())
    const data = await taskApiRequest(`/logs?${query.toString()}`)
    items.value = data.items || []
    people.value = data.people || []
    aircrafts.value = data.aircrafts || []
  } catch (error) {
    errorText.value = error.message
  } finally {
    loading.value = false
  }
}

function selectCategory(category) {
  filters.category = category
  loadLogs()
}

function resetFilters() {
  Object.assign(filters, { start: '', end: '', username: '', aircraftId: '' })
  loadLogs()
}

function formatTime(value) {
  return value ? new Date(value).toLocaleString() : '-'
}

onMounted(loadLogs)
</script>

<template>
  <div class="log-page">
    <div class="log-scroll">
      <section class="summary-grid">
        <div class="summary-card"><span>当前结果</span><strong>{{ items.length }}</strong><small>最多展示最近 500 条匹配日志</small></div>
        <div class="summary-card accent"><span>操作人员</span><strong>{{ people.length }}</strong><small>日志中已识别人员</small></div>
        <div class="summary-card success"><span>关联飞机</span><strong>{{ aircrafts.length }}</strong><small>可按飞机编号筛选</small></div>
      </section>

      <section class="log-panel category-panel">
        <div><span class="panel-eyebrow">LOG CATEGORIES</span><h2>日志分类</h2><p>系统日志汇总全部分类，其余分类聚焦对应业务操作。</p></div>
        <div class="category-tabs">
          <button v-for="category in categoryOptions" :key="category.value" :class="{ active: filters.category === category.value }" type="button" @click="selectCategory(category.value)">{{ category.label }}</button>
        </div>
      </section>

      <a-alert v-if="errorText" class="mb-4" type="error" show-icon :message="errorText" />

      <section class="log-panel filter-panel">
        <div class="filter-field"><label>开始时间</label><a-input v-model:value="filters.start" type="datetime-local" /></div>
        <div class="filter-field"><label>结束时间</label><a-input v-model:value="filters.end" type="datetime-local" /></div>
        <div class="filter-field"><label>人员</label><a-select v-model:value="filters.username" allow-clear class="w-full" placeholder="全部人员"><a-select-option v-for="person in people" :key="person.username" :value="person.username">{{ person.name || person.username }} · {{ person.username }}</a-select-option></a-select></div>
        <div class="filter-field"><label>飞机</label><a-select v-model:value="filters.aircraftId" allow-clear class="w-full" placeholder="全部飞机"><a-select-option v-for="aircraft in aircrafts" :key="aircraft" :value="aircraft">{{ aircraft }}</a-select-option></a-select></div>
        <div class="filter-actions"><a-button @click="resetFilters">重置</a-button><a-button type="primary" :loading="loading" @click="loadLogs">查询</a-button></div>
      </section>

      <section class="log-panel list-panel">
        <div class="list-heading"><div><span class="panel-eyebrow">{{ filters.category.toUpperCase() }}</span><h2>{{ activeCategoryLabel }}</h2></div><a-button :loading="loading" @click="loadLogs">刷新</a-button></div>
        <div class="log-table-wrap">
          <table class="log-table">
            <thead><tr><th>时间</th><th>分类</th><th>人员</th><th>操作</th><th>对象</th><th>飞机</th><th>请求</th></tr></thead>
            <tbody>
              <tr v-for="entry in items" :key="entry.id">
                <td class="time-cell">{{ formatTime(entry.createdAt) }}</td>
                <td><a-tag :color="categoryColors[entry.category]">{{ categoryLabels[entry.category] || entry.category }}</a-tag></td>
                <td><strong>{{ entry.userName || entry.username || '-' }}</strong><small v-if="entry.username && entry.userName !== entry.username">{{ entry.username }}</small></td>
                <td><span class="action-text">{{ entry.action }}</span></td>
                <td>{{ entry.target || '-' }}</td>
                <td><span v-if="entry.aircraftId" class="aircraft-badge">{{ entry.aircraftId }}</span><span v-else>-</span></td>
                <td class="detail-cell" :title="entry.detail || ''">{{ entry.detail || '-' }}</td>
              </tr>
              <tr v-if="!items.length"><td colspan="7"><a-empty description="当前条件下暂无日志" /></td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
@import './management.css';
.log-page { width: 100%; height: 100%; overflow: hidden; color: #263247; background: #edf1f7; }
.log-scroll { height: 100%; overflow-y: auto; padding: 22px; }
.log-panel { margin-bottom: 16px; overflow: hidden; border: 1px solid #dfe6ef; border-radius: 12px; background: #fff; box-shadow: 0 6px 22px rgba(15, 23, 42, .05); }
.category-panel { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 17px 20px; }.category-panel h2, .list-heading h2 { margin: 2px 0 0; color: #182338; font-size: 15px; }.category-panel p { margin: 3px 0 0; color: #8a96a8; font-size: 10px; }.panel-eyebrow { color: #2970ff; font-size: 8px; font-weight: 800; letter-spacing: .16em; }
.category-tabs { display: flex; flex-wrap: wrap; gap: 6px; }.category-tabs button { height: 31px; padding: 0 13px; border: 1px solid #e0e6ef; border-radius: 8px; color: #667287; font-size: 10px; cursor: pointer; background: #f8fafc; }.category-tabs button.active { border-color: #7aa5ff; color: #1f61db; background: #edf4ff; }
.filter-panel { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)) auto; align-items: end; gap: 12px; padding: 15px 17px; }.filter-field { min-width: 0; }.filter-field label { display: block; margin-bottom: 6px; color: #68758a; font-size: 10px; font-weight: 650; }.filter-actions { display: flex; gap: 7px; }
.list-heading { min-height: 64px; display: flex; align-items: center; justify-content: space-between; padding: 12px 17px; border-bottom: 1px solid #e8edf3; background: #fafbfd; }
.log-table-wrap { overflow-x: auto; }.log-table { width: 100%; border-collapse: collapse; font-size: 11px; }.log-table th { height: 40px; padding: 0 12px; color: #7d899a; font-size: 10px; font-weight: 650; text-align: left; white-space: nowrap; background: #f7f9fc; }.log-table td { height: 58px; padding: 9px 12px; border-top: 1px solid #edf0f4; color: #4c596c; }.log-table tr:hover { background: #f8faff; }.log-table strong { display: block; color: #1d293d; }.log-table small { display: block; color: #98a3b3; font-size: 9px; }.time-cell { min-width: 142px; white-space: nowrap; }.action-text { color: #1e4f9b; font-weight: 650; }.aircraft-badge { padding: 3px 7px; border-radius: 6px; color: #087d5a; background: #e9f8f2; }.detail-cell { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 1050px) { .filter-panel { grid-template-columns: repeat(2, minmax(0, 1fr)); }.filter-actions { grid-column: 1 / -1; justify-content: flex-end; } }
@media (max-width: 700px) { .log-scroll { padding: 12px; }.category-panel { align-items: flex-start; flex-direction: column; }.filter-panel { grid-template-columns: 1fr; }.filter-actions { grid-column: auto; } }
</style>
