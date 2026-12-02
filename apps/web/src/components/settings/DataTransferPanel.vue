<script setup lang="ts">
import { AlertCircle, Check, CheckCircle2, Download, FileJson, Lock, ShieldCheck, Upload } from 'lucide-vue-next'
import { getErrorMessage } from '~/composables/useMailFormatters'

type DataModuleId =
  | 'accounts'
  | 'contacts'
  | 'signatures'
  | 'templates'
  | 'rules'
  | 'notifications'
  | 'remoteImagePreferences'
  | 'systemSettings'
  | 'userGroups'

type ModuleImportStats = {
  created: number
  updated: number
  skipped: number
}

type ImportSummary = {
  dryRun: boolean
  conflictMode: 'skip' | 'overwrite'
  hasEncryptedCredentials: boolean
  decryptedCredentialsCount: number
  modules: Partial<Record<DataModuleId, ModuleImportStats>>
  warnings: string[]
}

const props = defineProps<{
  isAdmin: boolean
}>()

const emit = defineEmits<{
  imported: []
}>()

const activeTab = ref<'export' | 'import'>('export')
const notice = ref('')
const errorMessage = ref('')

const moduleCatalog: Array<{ id: DataModuleId; label: string; description: string; adminOnly?: boolean }> = [
  { id: 'accounts', label: '邮箱账号配置', description: 'IMAP / SMTP 主机、端口、同步策略与文件夹配置' },
  { id: 'contacts', label: '联系人', description: '个人地址簿与（管理员）共享联系人' },
  { id: 'signatures', label: '邮箱签名', description: '全局默认及按邮箱绑定的落款签名' },
  { id: 'templates', label: '常用模板', description: '高频回复模板与默认主题' },
  { id: 'rules', label: '标签与规则', description: '自动打标、归档、已读、星标与分派规则' },
  { id: 'notifications', label: '通知策略', description: '浏览器提醒与 Webhook 规则配置' },
  { id: 'remoteImagePreferences', label: '远程图片白名单', description: '已信任的发件人/邮箱图片加载偏好' },
  { id: 'systemSettings', label: '系统设置', description: '同步间隔、附件上限、默认安全策略', adminOnly: true },
  { id: 'userGroups', label: '用户组与授权', description: '用户组定义与邮箱权限模板', adminOnly: true },
]

const visibleModules = computed(() =>
  moduleCatalog.filter((item) => !item.adminOnly || props.isAdmin),
)

// Export state
const selectedExportModules = ref<DataModuleId[]>([
  'accounts',
  'contacts',
  'signatures',
  'templates',
  'rules',
  'notifications',
  'remoteImagePreferences',
  'systemSettings',
  'userGroups',
])
const includeCredentials = ref(false)
const exportPassphrase = ref('')
const isExporting = ref(false)

function toggleExportModule(id: DataModuleId) {
  if (selectedExportModules.value.includes(id)) {
    selectedExportModules.value = selectedExportModules.value.filter((item) => item !== id)
  } else {
    selectedExportModules.value = [...selectedExportModules.value, id]
  }
}

const allVisibleSelected = computed(() =>
  visibleModules.value.length > 0
  && visibleModules.value.every((item) => selectedExportModules.value.includes(item.id)),
)

function toggleSelectAllModules() {
  if (allVisibleSelected.value) {
    selectedExportModules.value = []
  } else {
    selectedExportModules.value = visibleModules.value.map((item) => item.id)
  }
}

async function runExport() {
  notice.value = ''
  errorMessage.value = ''
  const modules = selectedExportModules.value.filter((id) => visibleModules.value.some((m) => m.id === id))
  if (!modules.length) {
    errorMessage.value = '请至少选择一个要导出的模块'
    return
  }
  if (includeCredentials.value && exportPassphrase.value.trim().length < 6) {
    errorMessage.value = '包含邮箱密码/授权码导出时，请设置至少 6 位加密口令'
    return
  }

  isExporting.value = true
  try {
    const response = await $fetch<{ backup: Record<string, unknown> }>('/api/data/export', {
      method: 'POST',
      body: {
        modules,
        includeCredentials: props.isAdmin && includeCredentials.value,
        passphrase: exportPassphrase.value.trim() || undefined,
      },
    })

    const json = `${JSON.stringify(response.backup, null, 2)}\n`
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const link = document.createElement('a')
    link.href = url
    link.download = `lumina-mail-backup-${stamp}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)

    exportPassphrase.value = ''
    notice.value = `已导出 ${modules.length} 个模块的配置备份文件`
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isExporting.value = false
  }
}

// Import state
const importFileName = ref('')
const importPayload = ref<Record<string, unknown> | null>(null)
const importHasEncryptedCredentials = computed(() => Boolean(importPayload.value?.hasEncryptedCredentials))
const importConflictMode = ref<'skip' | 'overwrite'>('skip')
const importPassphrase = ref('')
const isPreviewing = ref(false)
const isImporting = ref(false)
const importPreview = ref<ImportSummary | null>(null)

async function onSelectImportFile(event: Event) {
  notice.value = ''
  errorMessage.value = ''
  importPreview.value = null
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const parsed = JSON.parse(text) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || parsed.app !== 'lumina-mail') {
      throw new Error('不是有效的 Lumina Mail 备份文件')
    }
    importFileName.value = file.name
    importPayload.value = parsed
  } catch (error) {
    importFileName.value = ''
    importPayload.value = null
    errorMessage.value = error instanceof Error ? error.message : 'JSON 解析失败'
  } finally {
    input.value = ''
  }
}

async function runImport(dryRun: boolean) {
  if (!importPayload.value) {
    errorMessage.value = '请先选择备份 JSON 文件'
    return
  }
  notice.value = ''
  errorMessage.value = ''
  if (dryRun) isPreviewing.value = true
  else isImporting.value = true

  try {
    const response = await $fetch<{ summary: ImportSummary }>('/api/data/import', {
      method: 'POST',
      body: {
        backup: importPayload.value,
        dryRun,
        conflictMode: importConflictMode.value,
        passphrase: importPassphrase.value.trim() || undefined,
      },
    })
    importPreview.value = response.summary
    if (!dryRun) {
      importPassphrase.value = ''
      notice.value = '数据导入完成，相关配置已刷新'
      emit('imported')
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isPreviewing.value = false
    isImporting.value = false
  }
}

function moduleLabel(id: string) {
  return moduleCatalog.find((item) => item.id === id)?.label ?? id
}
</script>

<template>
  <section class="flex flex-col gap-5">
    <div v-if="notice" class="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
      <CheckCircle2 class="size-4 shrink-0" />
      <span>{{ notice }}</span>
    </div>
    <div v-if="errorMessage" class="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
      <AlertCircle class="size-4 shrink-0" />
      <span>{{ errorMessage }}</span>
    </div>

    <!-- Flush Tabs -->
    <div class="flex items-end gap-5 border-b border-border/70">
      <button
        type="button"
        class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
        :class="activeTab === 'export' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="activeTab = 'export'"
      >
        导出数据
      </button>
      <button
        type="button"
        class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
        :class="activeTab === 'import' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="activeTab = 'import'"
      >
        导入数据
      </button>
    </div>

    <!-- Export Tab -->
    <div v-if="activeTab === 'export'" class="flex flex-col gap-4">
      <div class="grid gap-2">
        <div class="flex items-center justify-between px-1">
          <span class="text-xs font-medium text-muted-foreground">选择要导出的配置模块</span>
          <button
            type="button"
            class="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            @click="toggleSelectAllModules"
          >
            {{ allVisibleSelected ? '取消全选' : '全选' }}
          </button>
        </div>
        <div class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
          <button
            v-for="item in visibleModules"
            :key="item.id"
            type="button"
            role="checkbox"
            :aria-checked="selectedExportModules.includes(item.id)"
            class="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
            @click="toggleExportModule(item.id)"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2 text-[13px] font-medium text-foreground">
                <span>{{ item.label }}</span>
                <span v-if="item.adminOnly" class="rounded bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground dark:bg-white/[0.08]">管理员</span>
              </div>
              <div class="mt-0.5 text-xs text-muted-foreground">{{ item.description }}</div>
            </div>
            <span
              class="flex size-[18px] shrink-0 items-center justify-center rounded-[6px] border transition-all"
              :class="selectedExportModules.includes(item.id)
                ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                : 'border-border/90 bg-[var(--lumina-sheet)] text-transparent'"
            >
              <Check class="size-3 stroke-[2.75]" />
            </span>
          </button>
        </div>
      </div>

      <!-- Optional Encrypted Credentials (Admin Only) -->
      <div v-if="props.isAdmin" class="lumina-inset-group grid gap-3 rounded-[13px] p-4">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
              <Lock class="size-3.5 text-muted-foreground" />
              <span>包含邮箱密码 / 授权码（口令加密）</span>
            </div>
            <p class="mt-0.5 text-xs text-muted-foreground">
              默认脱敏不导出凭据；开启后将使用下方临时口令做 AES-256-GCM 加密，支持跨机器无痛迁移。
            </p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="includeCredentials"
            aria-label="包含邮箱密码或授权码"
            class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors"
            :class="includeCredentials ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
            @click="includeCredentials = !includeCredentials"
          >
            <span
              class="inline-block size-4 rounded-full bg-white shadow-sm transition-transform"
              :class="includeCredentials ? 'translate-x-[18px]' : 'translate-x-0.5'"
            />
          </button>
        </div>

        <label v-if="includeCredentials" class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">设置导出加密口令（至少 6 位）</span>
          <Input
            v-model="exportPassphrase"
            type="password"
            autocomplete="new-password"
            class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
            placeholder="导入时需输入同一口令解密邮箱授权码"
          />
        </label>
      </div>

      <div class="flex items-center justify-between gap-3">
        <span class="text-xs text-muted-foreground">单封邮件可在邮件详情页顶部工具栏直接导出为 .eml 文件</span>
        <button
          type="button"
          class="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="isExporting"
          @click="runExport"
        >
          <Download class="size-3.5" />
          <span>{{ isExporting ? '正在导出...' : '导出 JSON 备份' }}</span>
        </button>
      </div>
    </div>

    <!-- Import Tab -->
    <div v-else class="flex flex-col gap-4">
      <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]">
              <FileJson class="size-4" />
            </div>
            <div class="min-w-0">
              <div class="truncate text-[13px] font-medium text-foreground">
                {{ importFileName || '选择 Lumina Mail 备份文件 (.json)' }}
              </div>
              <div class="text-xs text-muted-foreground">
                {{ importPayload ? `已加载备份 · ${importHasEncryptedCredentials ? '包含加密凭据' : '仅配置参数'}` : '导入前可先执行预览，不会直接覆盖现有数据' }}
              </div>
            </div>
          </div>
          <label class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
            <Upload class="size-3.5" />
            <span>{{ importFileName ? '重新选择' : '选择文件' }}</span>
            <input type="file" accept=".json,application/json" class="hidden" @change="onSelectImportFile">
          </label>
        </div>

        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">遇到同名 / 同邮箱记录时</span>
            <select v-model="importConflictMode" class="h-9 rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-2.5 text-[13px] text-foreground">
              <option value="skip">跳过已存在项（安全合并）</option>
              <option value="overwrite">覆盖更新已存在项</option>
            </select>
          </label>

          <label v-if="importHasEncryptedCredentials" class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">解密口令（可选）</span>
            <Input
              v-model="importPassphrase"
              type="password"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="输入导出时设置的口令以恢复授权码"
            />
          </label>
        </div>
      </div>

      <!-- Dry-Run Preview Summary -->
      <div v-if="importPreview" class="lumina-inset-group grid gap-3 rounded-[13px] p-4">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
            <ShieldCheck class="size-4 text-emerald-600 dark:text-emerald-400" />
            <span>{{ importPreview.dryRun ? '导入预览（尚未写入）' : '导入结果摘要' }}</span>
          </div>
          <span v-if="importPreview.decryptedCredentialsCount > 0" class="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
            已解密 {{ importPreview.decryptedCredentialsCount }} 个邮箱凭据
          </span>
        </div>

        <div class="divide-y divide-border/60 rounded-xl bg-[var(--lumina-sheet)]">
          <div
            v-for="(stats, modId) in importPreview.modules"
            :key="modId"
            class="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
          >
            <span class="font-medium text-foreground">{{ moduleLabel(String(modId)) }}</span>
            <div class="flex items-center gap-3 tabular-nums text-muted-foreground">
              <span class="text-emerald-700 dark:text-emerald-300">新增 {{ stats?.created ?? 0 }}</span>
              <span class="text-blue-700 dark:text-blue-300">更新 {{ stats?.updated ?? 0 }}</span>
              <span>跳过 {{ stats?.skipped ?? 0 }}</span>
            </div>
          </div>
        </div>

        <div v-if="importPreview.warnings.length" class="grid gap-1 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          <div v-for="(warning, idx) in importPreview.warnings" :key="idx">· {{ warning }}</div>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          class="inline-flex h-9 items-center rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-50"
          :disabled="!importPayload || isPreviewing || isImporting"
          @click="runImport(true)"
        >
          {{ isPreviewing ? '预览中...' : '预览导入影响' }}
        </button>
        <button
          type="button"
          class="inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="!importPayload || isImporting || isPreviewing"
          @click="runImport(false)"
        >
          {{ isImporting ? '正在导入...' : '确认导入' }}
        </button>
      </div>
    </div>
  </section>
</template>
