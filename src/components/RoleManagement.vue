<script setup>
import { onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { encodeResourceId, taskApiRequest } from '../utils/taskApi.js'

const resourceOptions = [
  { value: 'planner', label: '航线规划' },
  { value: 'admin', label: '任务运营中心' },
  { value: 'aircraft', label: '飞机管理' },
  { value: 'models', label: '机型管理' },
  { value: 'system', label: '系统管理' },
  { value: 'orgs', label: '组织机构管理' },
  { value: 'users', label: '人员管理' },
  { value: 'roles', label: '角色管理' },
  { value: 'logs', label: '日志查询' }
]

const roles = ref([])
const loading = ref(false)
const saving = ref(false)
const errorText = ref('')
const editingId = ref('')
const form = reactive({ name: '', category: 'user', resources: ['planner', 'admin', 'aircraft', 'models'], description: '' })

async function loadData() {
  loading.value = true
  errorText.value = ''
  try {
    roles.value = (await taskApiRequest('/roles')).items || []
  } catch (error) {
    errorText.value = error.message
  } finally {
    loading.value = false
  }
}

function resetForm() {
  editingId.value = ''
  Object.assign(form, { name: '', category: 'user', resources: ['planner', 'admin', 'aircraft', 'models'], description: '' })
}

function editRole(role) {
  editingId.value = role.id
  Object.assign(form, { name: role.name, category: role.category, resources: [...(role.resources || [])], description: role.description || '' })
}

function setCategory(category) {
  form.category = category
  if (category === 'user') form.resources = form.resources.filter((resource) => !['orgs', 'users', 'roles'].includes(resource))
}

function toggleResource(value, checked) {
  form.resources = checked ? [...new Set([...form.resources, value])] : form.resources.filter((item) => item !== value)
}

async function saveRole() {
  if (!form.name.trim()) return message.warning('请填写角色名称')
  if (form.category === 'admin' && !form.resources.length) return message.warning('管理员角色至少需要保留一个权限资源')
  saving.value = true
  errorText.value = ''
  try {
    await taskApiRequest(editingId.value ? `/roles/${encodeResourceId(editingId.value)}` : '/roles', {
      method: editingId.value ? 'PUT' : 'POST',
      body: JSON.stringify({ name: form.name.trim(), category: form.category, resources: form.resources, description: form.description.trim() })
    })
    message.success(editingId.value ? '角色已更新' : '角色已创建')
    resetForm()
    await loadData()
  } catch (error) {
    errorText.value = error.message
  } finally {
    saving.value = false
  }
}

onMounted(loadData)
</script>

<template>
  <div class="management-page">
    <div class="management-scroll">
      <section class="summary-grid">
        <div class="summary-card"><span>角色总数</span><strong>{{ roles.length }}</strong><small>已定义访问角色</small></div>
        <div class="summary-card accent"><span>管理员角色</span><strong>{{ roles.filter((role) => role.category === 'admin').length }}</strong><small>可写操作，菜单按资源授权</small></div>
        <div class="summary-card success"><span>普通用户角色</span><strong>{{ roles.filter((role) => role.category === 'user').length }}</strong><small>按资源只读访问</small></div>
      </section>

      <a-alert v-if="errorText" class="mb-4" type="error" show-icon :message="errorText" />

      <div class="management-layout">
        <section class="management-panel list-panel">
          <div class="management-toolbar"><div><h2>角色管理</h2><p>定义角色类别及可见菜单资源</p></div><div class="toolbar-actions"><a-button :loading="loading" @click="loadData">刷新</a-button></div></div>
          <div class="resource-table-wrap">
            <table class="resource-table">
              <thead><tr><th>角色名称</th><th>类别</th><th>权限资源</th><th>说明</th><th class="action-cell">操作</th></tr></thead>
              <tbody>
                <tr v-for="role in roles" :key="role.id">
                  <td><strong>{{ role.name }}</strong><small>{{ role.id }}</small></td>
                  <td><a-tag :color="role.category === 'admin' ? 'blue' : 'default'">{{ role.category === 'admin' ? '管理员' : '普通用户' }}</a-tag></td>
                  <td><div class="capability-tags"><a-tag v-for="resource in role.resources" :key="resource">{{ resourceOptions.find((item) => item.value === resource)?.label || resource }}</a-tag></div></td>
                  <td class="description-cell" :title="role.description || ''">{{ role.description || '-' }}</td>
                  <td class="action-cell"><a-button type="link" @click="editRole(role)">编辑</a-button></td>
                </tr>
                <tr v-if="!roles.length"><td colspan="5"><a-empty description="暂无角色" /></td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <aside class="management-panel form-panel">
          <div class="form-heading"><span class="form-icon">{{ editingId ? '✎' : '＋' }}</span><div><h2>{{ editingId ? '编辑角色' : '新增角色' }}</h2><p>类别决定读写能力，权限资源决定可见菜单</p></div></div>
          <div class="form-body">
            <label>角色名称 <b>*</b></label><a-input v-model:value="form.name" placeholder="请输入角色名称" />
            <label>类别 <b>*</b></label><a-segmented :value="form.category" block :options="[{ label: '管理员', value: 'admin' }, { label: '普通用户', value: 'user' }]" @update:value="setCategory" />
            <label>权限资源</label>
            <div class="resource-options">
              <a-checkbox v-for="resource in resourceOptions" :key="resource.value" :checked="form.resources.includes(resource.value)" :disabled="form.category === 'user' && ['orgs', 'users', 'roles'].includes(resource.value)" @update:checked="toggleResource(resource.value, $event)">{{ resource.label }}</a-checkbox>
            </div>
            <small class="form-hint">{{ form.category === 'admin' ? '管理员类别可执行写操作；权限资源决定可见菜单，可按需裁剪（至少保留一项）。' : '普通用户为只读访问，组织机构、人员与角色管理资源不可授予。' }}</small>
            <label>说明</label><a-textarea v-model:value="form.description" :maxlength="500" :rows="3" show-count placeholder="填写角色职责或适用范围" />
            <a-button block type="primary" size="large" :loading="saving" @click="saveRole">{{ editingId ? '保存修改' : '创建角色' }}</a-button>
            <a-button block @click="resetForm">{{ editingId ? '取消编辑' : '清空表单' }}</a-button>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './management.css';
.resource-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 10px; border: 1px solid #e3e9f1; border-radius: 8px; background: #f8fafc; }
.form-hint { color: #7b8798; line-height: 1.5; }
</style>
