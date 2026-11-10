<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { encodeResourceId, taskApiRequest } from '../utils/taskApi.js'

const users = ref([])
const roles = ref([])
const loading = ref(false)
const saving = ref(false)
const errorText = ref('')
const keyword = ref('')
const editingUsername = ref('')
const form = reactive({ username: '', name: '', password: '', roleId: '' })

const filteredUsers = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return users.value.filter((user) => !query || [user.username, user.name, roleName(user.roleId)].some((value) => String(value || '').toLowerCase().includes(query)))
})

function roleName(roleId) {
  return roles.value.find((role) => role.id === roleId)?.name || roleId
}

async function loadData() {
  loading.value = true
  errorText.value = ''
  try {
    const [userData, roleData] = await Promise.all([taskApiRequest('/users'), taskApiRequest('/roles')])
    users.value = userData.items || []
    roles.value = roleData.items || []
    if (!form.roleId && roles.value.length) form.roleId = roles.value[0].id
  } catch (error) {
    errorText.value = error.message
  } finally {
    loading.value = false
  }
}

function resetForm() {
  editingUsername.value = ''
  Object.assign(form, { username: '', name: '', password: '', roleId: roles.value[0]?.id || '' })
}

function editUser(user) {
  editingUsername.value = user.username
  Object.assign(form, { username: user.username, name: user.name, password: '', roleId: user.roleId })
}

async function saveUser() {
  if (!form.username.trim() || !form.name.trim() || !form.roleId || (!editingUsername.value && form.password.length < 8)) {
    message.warning('请填写用户名、名称、角色，新用户密码至少 8 位')
    return
  }
  saving.value = true
  errorText.value = ''
  try {
    await taskApiRequest(editingUsername.value ? `/users/${encodeResourceId(editingUsername.value)}` : '/users', {
      method: editingUsername.value ? 'PUT' : 'POST',
      body: JSON.stringify({ username: form.username.trim(), name: form.name.trim(), password: form.password, roleId: form.roleId })
    })
    message.success(editingUsername.value ? '用户信息已更新' : '用户已创建')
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
        <div class="summary-card"><span>用户总数</span><strong>{{ users.length }}</strong><small>已登记平台账号</small></div>
        <div class="summary-card accent"><span>管理员</span><strong>{{ users.filter((user) => roles.find((role) => role.id === user.roleId)?.category === 'admin').length }}</strong><small>拥有全部操作权限</small></div>
        <div class="summary-card success"><span>普通用户</span><strong>{{ users.filter((user) => roles.find((role) => role.id === user.roleId)?.category === 'user').length }}</strong><small>仅可查看授权资源</small></div>
      </section>

      <a-alert v-if="errorText" class="mb-4" type="error" show-icon :message="errorText" />

      <div class="management-layout">
        <section class="management-panel list-panel">
          <div class="management-toolbar">
            <div><h2>人员管理</h2><p>维护登录账号、展示名称与所属角色</p></div>
            <div class="toolbar-actions"><a-input-search v-model:value="keyword" allow-clear placeholder="搜索用户名、名称或角色" /><a-button :loading="loading" @click="loadData">刷新</a-button></div>
          </div>
          <div class="resource-table-wrap">
            <table class="resource-table">
              <thead><tr><th>用户名</th><th>名称</th><th>角色</th><th>类别</th><th>更新时间</th><th class="action-cell">操作</th></tr></thead>
              <tbody>
                <tr v-for="user in filteredUsers" :key="user.username">
                  <td><strong>{{ user.username }}</strong></td>
                  <td>{{ user.name }}</td>
                  <td>{{ roleName(user.roleId) }}</td>
                  <td><a-tag :color="roles.find((role) => role.id === user.roleId)?.category === 'admin' ? 'blue' : 'default'">{{ roles.find((role) => role.id === user.roleId)?.category === 'admin' ? '管理员' : '普通用户' }}</a-tag></td>
                  <td>{{ new Date(user.updatedAt).toLocaleString() }}</td>
                  <td class="action-cell"><a-button type="link" @click="editUser(user)">编辑</a-button></td>
                </tr>
                <tr v-if="!filteredUsers.length"><td colspan="6"><a-empty description="暂无匹配用户" /></td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <aside class="management-panel form-panel">
          <div class="form-heading"><span class="form-icon">{{ editingUsername ? '✎' : '＋' }}</span><div><h2>{{ editingUsername ? '编辑用户' : '新增用户' }}</h2><p>{{ editingUsername ? `正在编辑 ${editingUsername}` : '创建平台登录账号' }}</p></div></div>
          <div class="form-body">
            <label>用户名 <b>*</b></label><a-input v-model:value="form.username" :disabled="!!editingUsername" placeholder="字母、数字、._-" />
            <label>名称 <b>*</b></label><a-input v-model:value="form.name" placeholder="请输入展示名称" />
            <label>{{ editingUsername ? '新密码' : '密码' }} <b v-if="!editingUsername">*</b></label><a-input-password v-model:value="form.password" :placeholder="editingUsername ? '留空表示不修改' : '至少 8 位'" />
            <label>角色 <b>*</b></label><a-select v-model:value="form.roleId" class="w-full"><a-select-option v-for="role in roles" :key="role.id" :value="role.id">{{ role.name }} · {{ role.category === 'admin' ? '管理员' : '普通用户' }}</a-select-option></a-select>
            <a-button block type="primary" size="large" :loading="saving" @click="saveUser">{{ editingUsername ? '保存修改' : '创建用户' }}</a-button>
            <a-button block @click="resetForm">{{ editingUsername ? '取消编辑' : '清空表单' }}</a-button>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './management.css';
</style>
