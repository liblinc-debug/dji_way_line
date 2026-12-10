<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { encodeResourceId, taskApiRequest } from '../utils/taskApi.js'

const organizations = ref([])
const loading = ref(false)
const saving = ref(false)
const errorText = ref('')
const editingId = ref('')
const form = reactive({ name: '', parentId: '', sort: 0, description: '' })

const treeRows = computed(() => {
  const byParent = {}
  organizations.value.forEach((item) => {
    const key = item.parentId || ''
    if (!byParent[key]) byParent[key] = []
    byParent[key].push(item)
  })
  Object.values(byParent).forEach((list) => list.sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.name).localeCompare(String(b.name))))
  const rows = []
  const seen = new Set()
  const walk = (parent, depth) => {
    ;(byParent[parent] || []).forEach((item) => {
      if (seen.has(item.id)) return
      seen.add(item.id)
      rows.push({ ...item, depth })
      walk(item.id, depth + 1)
    })
  }
  walk('', 0)
  // Orphan nodes (their parent was removed out of band) still need to be visible.
  organizations.value.forEach((item) => {
    if (!seen.has(item.id)) rows.push({ ...item, depth: 0 })
  })
  return rows
})

const parentOptions = computed(() => {
  const blocked = new Set()
  if (editingId.value) {
    const collect = (id) => {
      blocked.add(id)
      organizations.value.filter((item) => item.parentId === id).forEach((child) => collect(child.id))
    }
    collect(editingId.value)
  }
  return [
    { value: '', label: '（顶级机构）' },
    ...organizations.value.filter((item) => !blocked.has(item.id)).map((item) => ({ value: item.id, label: item.name }))
  ]
})

function orgName(id) {
  return organizations.value.find((item) => item.id === id)?.name || (id ? id : '-')
}

async function loadData() {
  loading.value = true
  errorText.value = ''
  try {
    const data = await taskApiRequest('/orgs')
    organizations.value = data.items || []
  } catch (error) {
    errorText.value = error.message
  } finally {
    loading.value = false
  }
}

function resetForm() {
  editingId.value = ''
  Object.assign(form, { name: '', parentId: '', sort: 0, description: '' })
}

function editOrg(item) {
  editingId.value = item.id
  Object.assign(form, {
    name: item.name || '',
    parentId: item.parentId || '',
    sort: item.sort || 0,
    description: item.description || ''
  })
}

async function saveOrg() {
  if (!form.name.trim()) return message.warning('请填写组织机构名称')
  saving.value = true
  errorText.value = ''
  try {
    const body = JSON.stringify({
      name: form.name.trim(),
      parentId: form.parentId || '',
      sort: Number(form.sort) || 0,
      description: form.description.trim()
    })
    if (editingId.value) {
      await taskApiRequest(`/orgs/${encodeResourceId(editingId.value)}`, { method: 'PUT', body })
    } else {
      await taskApiRequest('/orgs', { method: 'POST', body })
    }
    message.success(editingId.value ? '组织机构已更新' : '组织机构已创建')
    resetForm()
    await loadData()
  } catch (error) {
    errorText.value = error.message
  } finally {
    saving.value = false
  }
}

async function removeOrg() {
  if (!editingId.value) return
  saving.value = true
  errorText.value = ''
  try {
    await taskApiRequest(`/orgs/${encodeResourceId(editingId.value)}`, { method: 'DELETE' })
    message.success('组织机构已删除')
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
        <div class="summary-card"><span>机构总数</span><strong>{{ organizations.length }}</strong><small>已登记的组织机构</small></div>
        <div class="summary-card accent"><span>顶级机构</span><strong>{{ organizations.filter((item) => !item.parentId).length }}</strong><small>无上级的根节点</small></div>
        <div class="summary-card success"><span>层级深度</span><strong>{{ treeRows.reduce((max, item) => Math.max(max, item.depth + 1), 0) }}</strong><small>当前树的最大层数</small></div>
      </section>

      <a-alert v-if="errorText" class="mb-4" type="error" show-icon :message="errorText" />

      <div class="management-layout">
        <section class="management-panel list-panel">
          <div class="management-toolbar">
            <div><h2>组织机构管理</h2><p>树形层级维护上下级关系，删除前需先移除下级机构</p></div>
            <div class="toolbar-actions"><a-button :loading="loading" @click="loadData">刷新</a-button></div>
          </div>
          <div class="resource-table-wrap">
            <table class="resource-table">
              <thead><tr><th>机构名称</th><th>上级机构</th><th>排序</th><th>说明</th><th class="action-cell">操作</th></tr></thead>
              <tbody>
                <tr v-for="item in treeRows" :key="item.id">
                  <td><strong><span class="tree-indent" :style="{ paddingLeft: `${item.depth * 16}px` }">{{ item.depth ? '└ ' : '' }}{{ item.name }}</span></strong><small>{{ item.id }}</small></td>
                  <td>{{ orgName(item.parentId) }}</td>
                  <td>{{ item.sort || 0 }}</td>
                  <td class="description-cell" :title="item.description || ''">{{ item.description || '-' }}</td>
                  <td class="action-cell"><a-button type="link" @click="editOrg(item)">编辑</a-button></td>
                </tr>
                <tr v-if="!treeRows.length"><td colspan="5"><a-empty description="暂无组织机构" /></td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <aside class="management-panel form-panel">
          <div class="form-heading"><span class="form-icon">{{ editingId ? '✎' : '＋' }}</span><div><h2>{{ editingId ? '编辑机构' : '新增机构' }}</h2><p>{{ editingId ? `正在编辑 ${editingId}` : '创建层级组织机构节点' }}</p></div></div>
          <div class="form-body">
            <label>机构名称 <b>*</b></label><a-input v-model:value="form.name" placeholder="请输入组织机构名称" />
            <label>上级机构</label>
            <a-select v-model:value="form.parentId" class="w-full" :options="parentOptions" placeholder="留空表示顶级机构" />
            <label>排序</label><a-input-number v-model:value="form.sort" class="w-full" :min="0" :max="9999" />
            <label>说明</label><a-textarea v-model:value="form.description" :maxlength="500" :rows="3" show-count placeholder="填写机构职责或备注" />
            <small class="form-hint">上级机构包含其下级机构的层级关系；人员归属若同时选中上下级，平台将只保留上级机构。默认根机构不可删除。</small>
            <a-button block type="primary" size="large" :loading="saving" @click="saveOrg">{{ editingId ? '保存修改' : '创建机构' }}</a-button>
            <a-popconfirm v-if="editingId" title="确认删除该机构？" ok-text="删除" cancel-text="取消" @confirm="removeOrg">
              <a-button block danger :disabled="saving">删除机构</a-button>
            </a-popconfirm>
            <a-button block @click="resetForm">{{ editingId ? '取消编辑' : '清空表单' }}</a-button>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './management.css';
.tree-indent { display: inline-block; color: #26354d; }
.form-hint { color: #7b8798; line-height: 1.6; }
.w-full { width: 100%; }
</style>
