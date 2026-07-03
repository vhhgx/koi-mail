<script setup lang="ts">
type SystemSettings = {
  syncIntervalMs: number
  sessionTtlDays: number
  remoteImageDefaultPolicy: 'block' | 'allow'
  allowUserSend: boolean
  allowAgentAutoExecute: boolean
  maxBodyTextChars: number
  maxBodyHtmlChars: number
  largeAttachmentConfirmBytes: number
  maxAttachmentDownloadBytes: number
  orphanDraftAttachmentTtlDays: number
  oversizedAttachmentContentTtlDays: number
  agentRateLimitPerMinute: number
}

const notice = ref('')
const cleanupResult = ref<null | Record<string, unknown>>(null)

const { data, pending, refresh } = await useFetch<{ settings: SystemSettings, defaults: SystemSettings }>('/api/admin/system-settings', {
  default: () => ({
    settings: {
      syncIntervalMs: 300_000,
      sessionTtlDays: 7,
      remoteImageDefaultPolicy: 'block',
      allowUserSend: true,
      allowAgentAutoExecute: false,
      maxBodyTextChars: 200_000,
      maxBodyHtmlChars: 500_000,
      largeAttachmentConfirmBytes: 10 * 1024 * 1024,
      maxAttachmentDownloadBytes: 50 * 1024 * 1024,
      orphanDraftAttachmentTtlDays: 7,
      oversizedAttachmentContentTtlDays: 30,
      agentRateLimitPerMinute: 60,
    },
    defaults: {
      syncIntervalMs: 300_000,
      sessionTtlDays: 7,
      remoteImageDefaultPolicy: 'block',
      allowUserSend: true,
      allowAgentAutoExecute: false,
      maxBodyTextChars: 200_000,
      maxBodyHtmlChars: 500_000,
      largeAttachmentConfirmBytes: 10 * 1024 * 1024,
      maxAttachmentDownloadBytes: 50 * 1024 * 1024,
      orphanDraftAttachmentTtlDays: 7,
      oversizedAttachmentContentTtlDays: 30,
      agentRateLimitPerMinute: 60,
    },
  }),
})

const form = reactive<SystemSettings>({ ...data.value.settings })

watch(
  () => data.value.settings,
  (settings) => Object.assign(form, settings),
  { deep: true },
)

const syncIntervalMinutes = computed({
  get: () => Math.round(form.syncIntervalMs / 60_000),
  set: (value: number) => {
    form.syncIntervalMs = Math.max(1, Math.trunc(Number(value) || 0)) * 60_000
  },
})

const maxAttachmentDownloadMb = computed({
  get: () => Math.round(form.maxAttachmentDownloadBytes / 1024 / 1024),
  set: (value: number) => {
    form.maxAttachmentDownloadBytes = Math.max(1, Math.trunc(Number(value) || 0)) * 1024 * 1024
  },
})

const largeAttachmentConfirmMb = computed({
  get: () => Math.round(form.largeAttachmentConfirmBytes / 1024 / 1024),
  set: (value: number) => {
    form.largeAttachmentConfirmBytes = Math.max(1, Math.trunc(Number(value) || 0)) * 1024 * 1024
  },
})

async function saveSettings() {
  notice.value = ''
  try {
    const result = await $fetch<{ settings: SystemSettings }>('/api/admin/system-settings', {
      method: 'PATCH',
      body: form,
    })
    Object.assign(form, result.settings)
    notice.value = '系统设置已保存'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function resetToDefaults() {
  Object.assign(form, data.value.defaults)
}

async function runAttachmentCleanup(dryRun: boolean) {
  notice.value = ''
  cleanupResult.value = null
  try {
    const result = await $fetch<{ result: Record<string, unknown> }>('/api/admin/attachments/cleanup', {
      method: 'POST',
      body: { dryRun },
    })
    cleanupResult.value = result.result
    notice.value = dryRun ? '附件清理预览已生成' : '附件清理已执行'
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function formatBytes(value: number) {
  if (value >= 1024 * 1024) return `${Math.round(value / 1024 / 1024)} MB`
  return `${Math.round(value / 1024)} KB`
}

function getErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: { statusMessage?: string, message?: string } }).data
    return data?.statusMessage || data?.message || '保存失败'
  }
  if (error instanceof Error) return error.message
  return '保存失败'
}
</script>

<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-5xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">系统设置</h1>
          <p class="text-sm text-muted-foreground">配置同步、安全、邮件内容保存、附件下载和 Agent 调用策略。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as="a" href="/admin/account-health" variant="outline" class="h-9 rounded-xl">账号健康</Button>
          <Button as="a" href="/admin/audit" variant="outline" class="h-9 rounded-xl">审计日志</Button>
          <Button as="a" href="/" variant="outline" class="h-9 rounded-xl">返回邮件</Button>
        </div>
      </div>

      <div v-if="notice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
        {{ notice }}
      </div>

      <section v-if="pending" class="rounded-xl border border-border/60 bg-white p-6 text-sm text-muted-foreground dark:bg-zinc-950">
        加载中...
      </section>

      <section v-else class="grid gap-4">
        <div class="rounded-xl border border-border/60 bg-white p-4 dark:bg-zinc-950">
          <h2 class="text-sm font-semibold">同步与会话</h2>
          <div class="mt-4 grid gap-3 md:grid-cols-2">
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">同步间隔（分钟）</span>
              <Input v-model.number="syncIntervalMinutes" type="number" min="1" max="1440" class="h-10" />
            </label>
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">会话有效期（天）</span>
              <Input v-model.number="form.sessionTtlDays" type="number" min="1" max="90" class="h-10" />
            </label>
          </div>
        </div>

        <div class="rounded-xl border border-border/60 bg-white p-4 dark:bg-zinc-950">
          <h2 class="text-sm font-semibold">邮件内容</h2>
          <div class="mt-4 grid gap-3 md:grid-cols-2">
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">远程图片默认策略</span>
              <select v-model="form.remoteImageDefaultPolicy" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="block">默认阻止</option>
                <option value="allow">默认通过代理加载</option>
              </select>
            </label>
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">Agent 大附件确认阈值（MB）</span>
              <Input v-model.number="largeAttachmentConfirmMb" type="number" min="1" max="100" class="h-10" />
              <span class="text-xs text-muted-foreground">当前：{{ formatBytes(form.largeAttachmentConfirmBytes) }}</span>
            </label>
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">附件下载上限（MB）</span>
              <Input v-model.number="maxAttachmentDownloadMb" type="number" min="1" max="100" class="h-10" />
              <span class="text-xs text-muted-foreground">当前：{{ formatBytes(form.maxAttachmentDownloadBytes) }}</span>
            </label>
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">未绑定草稿附件保留（天）</span>
              <Input v-model.number="form.orphanDraftAttachmentTtlDays" type="number" min="0" max="3650" class="h-10" />
              <span class="text-xs text-muted-foreground">0 表示不自动删除未绑定草稿附件。</span>
            </label>
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">超下载上限附件内容保留（天）</span>
              <Input v-model.number="form.oversizedAttachmentContentTtlDays" type="number" min="0" max="3650" class="h-10" />
              <span class="text-xs text-muted-foreground">只清空内容，保留附件元数据。</span>
            </label>
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">纯文本正文保存上限（字符）</span>
              <Input v-model.number="form.maxBodyTextChars" type="number" min="10000" max="2000000" step="10000" class="h-10" />
            </label>
            <label class="grid gap-1 text-sm">
              <span class="text-muted-foreground">HTML 正文保存上限（字符）</span>
              <Input v-model.number="form.maxBodyHtmlChars" type="number" min="10000" max="5000000" step="10000" class="h-10" />
            </label>
          </div>
        </div>

        <div class="rounded-xl border border-border/60 bg-white p-4 dark:bg-zinc-950">
          <h2 class="text-sm font-semibold">附件保留与清理</h2>
          <p class="mt-1 text-xs text-muted-foreground">清理过期未绑定草稿附件，并释放超过下载上限的旧收信附件内容。</p>
          <div class="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" class="h-9 rounded-xl" @click="runAttachmentCleanup(true)">预览清理</Button>
            <Button class="h-9 rounded-xl" @click="runAttachmentCleanup(false)">执行清理</Button>
          </div>
          <pre v-if="cleanupResult" class="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">{{ JSON.stringify(cleanupResult, null, 2) }}</pre>
        </div>

        <div class="rounded-xl border border-border/60 bg-white p-4 dark:bg-zinc-950">
          <h2 class="text-sm font-semibold">权限与 Agent</h2>
          <div class="mt-4 grid gap-3">
            <label class="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3 text-sm">
              <span>
                <span class="block font-medium">允许普通用户发信</span>
                <span class="text-xs text-muted-foreground">关闭后，只有管理员能使用发信、草稿和发送重试能力。</span>
              </span>
              <input v-model="form.allowUserSend" type="checkbox">
            </label>
            <label class="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3 text-sm">
              <span>
                <span class="block font-medium">允许 Agent 自动执行写操作</span>
                <span class="text-xs text-muted-foreground">关闭后，即使某个 Agent 开启免确认，发信和回复仍会进入待确认操作。</span>
              </span>
              <input v-model="form.allowAgentAutoExecute" type="checkbox">
            </label>
            <label class="grid gap-1 text-sm md:max-w-xs">
              <span class="text-muted-foreground">Agent API 速率限制（每分钟）</span>
              <Input v-model.number="form.agentRateLimitPerMinute" type="number" min="1" max="600" class="h-10" />
            </label>
          </div>
        </div>

        <div class="flex flex-wrap justify-end gap-2">
          <Button variant="outline" class="h-10 rounded-xl" @click="resetToDefaults">恢复默认值</Button>
          <Button class="h-10 rounded-xl" @click="saveSettings">保存设置</Button>
        </div>
      </section>
    </main>
  </div>
</template>
