<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Copy, KeyRound } from 'lucide-vue-next'
import { showToast } from '~/composables/useToast'

interface Key {
  id: string
  label: string
  autoCapture: boolean
  allowStatus: boolean
  allowEdit: boolean
  allowDelete: boolean
  expiresAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

const keys = ref<Key[]>([])
const label = ref('Orbit')
const autoCapture = ref(true)
const allowStatus = ref(true)
const allowEdit = ref(false)
const allowDelete = ref(false)
const secret = ref('')
const busy = ref(false)
const error = ref('')
const origin = window.location.origin

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (err) {
    error.value = getErrorMessage(err) || '操作失败，请稍后重试'
  } finally {
    busy.value = false
  }
}

onMounted(() => run(async () => {
  keys.value = (await $fetch<{ keys: Key[] }>('/api/connect/keys')).keys
}))

function issue() {
  void run(async () => {
    const { key, token } = await $fetch<{ key: Key; token: string }>('/api/connect/keys', {
      method: 'POST', body: {
        label: label.value, autoCapture: autoCapture.value, allowStatus: allowStatus.value,
        allowEdit: allowEdit.value, allowDelete: allowDelete.value,
      },
    })
    keys.value.unshift(key)
    secret.value = token
    allowStatus.value = true
    allowEdit.value = allowDelete.value = false
  })
}

async function copy() {
  try {
    await navigator.clipboard.writeText(secret.value)
    showToast('密钥已复制', { type: 'success' })
  } catch {
    error.value = '请选中密钥手动复制'
  }
}

function revoke(key: Key) {
  if (!window.confirm('撤销此密钥后，对应设备将无法继续同步。已导入的待办会保留。')) return
  void run(async () => {
    await $fetch('/api/connect/keys/' + key.id, { method: 'DELETE' })
    key.revokedAt = new Date().toISOString()
    secret.value = ''
  })
}
</script>

<template>
  <section class="space-y-5 text-sm">
    <header>
      <h2 class="text-base font-semibold">连接 Orbit</h2>
      <p class="mt-1 text-xs leading-5 text-muted-foreground">在 Orbit 的「设置 → 应用中心」填写服务地址和密钥。每台设备建议单独授权。</p>
    </header>
    <div class="space-y-4 rounded-xl border border-border bg-[var(--koi-sheet)] p-4">
      <div>
        <p class="mb-1 text-xs text-muted-foreground">服务地址</p>
        <code class="break-all select-all">{{ origin }}</code>
      </div>
      <p class="text-xs leading-5 text-muted-foreground">密钥有效期 90 天。允许读取当前账号的全部待办、截止时间、状态、优先级和来源链接，无法读取邮件正文或发送邮件。</p>
      <div v-if="secret" class="space-y-3">
        <strong>密钥仅显示一次，请立即复制</strong>
        <code class="block break-all rounded-lg bg-muted p-3 select-all">{{ secret }}</code>
        <div class="flex gap-3">
          <button class="inline-flex items-center gap-2 font-medium text-primary" @click="copy"><Copy :size="14" />复制密钥</button>
          <button @click="secret = ''">完成</button>
        </div>
      </div>
      <form v-else class="space-y-3" @submit.prevent="issue">
        <label class="block">连接名称
          <input v-model.trim="label" class="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-3" required maxlength="60">
        </label>
        <label class="flex items-start gap-2">
          <input v-model="autoCapture" class="mt-1" type="checkbox">
          <span>自动保存 AI 总结中的待办
            <small class="mt-1 block leading-5 text-muted-foreground">有此选项的密钥有效期间，单封邮件总结中的待办会加入「事项与日程」，所有获授权的设备都可同步。</small>
          </span>
        </label>
        <fieldset class="space-y-2" :disabled="busy">
          <legend class="mb-2 font-medium">允许 Orbit 回写</legend>
          <label class="flex items-center gap-2"><input type="checkbox" v-model="allowStatus">完成和重新打开待办</label>
          <label class="flex items-center gap-2"><input type="checkbox" v-model="allowEdit">修改标题、截止时间和优先级</label>
          <label class="flex items-center gap-2"><input type="checkbox" v-model="allowDelete">永久删除待办</label>
          <p class="text-xs text-muted-foreground">全部取消即为只读。修改内容和永久删除还需在 Orbit 中开启。</p>
        </fieldset>
        <button class="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" :disabled="busy || !label">
          <KeyRound :size="15" />生成密钥
        </button>
      </form>
    </div>
    <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
    <h3 class="font-medium">授权记录</h3>
    <p v-if="!keys.length" class="text-xs text-muted-foreground">{{ busy ? '正在读取…' : '还没有授权设备' }}</p>
    <div v-for="key in keys" :key="key.id" class="flex items-center justify-between gap-3 border-b border-border pb-3">
      <div class="min-w-0 space-y-1">
        <strong class="break-all">{{ key.label }}</strong>
        <p class="text-xs text-muted-foreground">读取待办{{ key.allowStatus ? ' · 更新状态' : '' }}{{ key.allowEdit ? ' · 编辑内容' : '' }}{{ key.allowDelete ? ' · 永久删除' : '' }}</p>
        <p class="text-xs text-muted-foreground">{{ key.autoCapture ? '自动保存总结待办 · ' : '' }}{{ new Date(key.expiresAt).toLocaleDateString() }} 到期</p>
        <p class="text-xs text-muted-foreground">{{ key.lastUsedAt ? '上次使用 ' + new Date(key.lastUsedAt).toLocaleString() : '尚未使用' }}</p>
      </div>
      <span v-if="key.revokedAt || Date.parse(key.expiresAt) <= Date.now()" class="shrink-0 text-xs text-muted-foreground">{{ key.revokedAt ? '已撤销' : '已过期' }}</span>
      <button v-else class="shrink-0 text-destructive" :disabled="busy" @click="revoke(key)">撤销</button>
    </div>
  </section>
</template>
