<script setup lang="ts">
import {
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  Contact,
  Download,
  ExternalLink,
  GitMerge,
  Loader2,
  Menu,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-vue-next'
import { confirmDialog } from '~/composables/useConfirmDialog'
import { formatEmailDate, getErrorMessage } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'

type HubContact = {
  id: string
  email: string
  displayName?: string | null
  alias?: string | null
  avatar?: string | null
  company?: string | null
  notes?: string | null
  aliases: string[]
  isBlocked: boolean
  preferredLanguage?: string | null
  autoTranslateIncoming?: boolean
  autoTranslateReply?: boolean
  autoExtractTasks?: boolean
  preSendGuard?: boolean
  saved: boolean
  receivedCount: number
  sentCount: number
  emailCount: number
  lastEmailAt?: string | null
}

type UndoEntry = {
  label: string
  payload: Record<string, unknown>
}

const emit = defineEmits<{
  openNavigation: []
  filterBySender: [email: string]
}>()

const contacts = ref<HubContact[]>([])
const isLoading = ref(true)
const isSaving = ref(false)
const searchInput = ref('')
const filterTab = ref<'all' | 'saved' | 'discovered' | 'blocked'>('all')
const selectedId = ref<string | null>(null)
const isCreatingNew = ref(false)
const mergeTargetId = ref('')
const showMergeBox = ref(false)
const undoStack = ref<UndoEntry[]>([])
const isUndoing = ref(false)

const LANGUAGE_OPTIONS = [
  { value: '', label: '自动识别（首次翻译时记录）' },
  { value: '简体中文', label: '简体中文' },
  { value: '繁體中文', label: '繁體中文' },
  { value: 'English', label: 'English' },
  { value: '日本語', label: '日本語' },
  { value: '한국어', label: '한국어' },
  { value: 'Français', label: 'Français' },
  { value: 'Deutsch', label: 'Deutsch' },
  { value: 'Español', label: 'Español' },
]
const showLangMenu = ref(false)
const currentLangLabel = computed(() => {
  const found = LANGUAGE_OPTIONS.find((opt) => opt.value === form.preferredLanguage)
  return found ? found.label : (form.preferredLanguage || LANGUAGE_OPTIONS[0].label)
})

function selectPreferredLanguage(val: string) {
  form.preferredLanguage = val
  showLangMenu.value = false
}

const form = reactive({
  id: '',
  email: '',
  displayName: '',
  alias: '',
  avatar: '',
  company: '',
  notes: '',
  aliases: [] as string[],
  isBlocked: false,
  preferredLanguage: '',
  autoTranslateIncoming: false,
  autoTranslateReply: false,
  autoExtractTasks: false,
  preSendGuard: false,
})

const selectedContact = computed(() => contacts.value.find((item) => item.id === selectedId.value) ?? null)

const filteredContacts = computed(() => {
  const q = searchInput.value.trim().toLowerCase()
  return contacts.value.filter((item) => {
    if (filterTab.value === 'saved' && !item.saved) return false
    if (filterTab.value === 'discovered' && item.saved) return false
    if (filterTab.value === 'blocked' && !item.isBlocked) return false
    if (!q) return true
    const hay = `${item.alias || ''} ${item.displayName || ''} ${item.email} ${item.company || ''} ${item.notes || ''} ${item.aliases.join(' ')}`.toLowerCase()
    return hay.includes(q)
  })
})

const mergeCandidates = computed(() =>
  contacts.value.filter((item) => item.saved && item.id !== selectedContact.value?.id),
)

function syncFormFromContact(contact: HubContact | null) {
  showMergeBox.value = false
  mergeTargetId.value = ''
  if (!contact) {
    Object.assign(form, {
      id: '',
      email: '',
      displayName: '',
      alias: '',
      avatar: '',
      company: '',
      notes: '',
      aliases: [],
      isBlocked: false,
      preferredLanguage: '',
      autoTranslateIncoming: false,
      autoTranslateReply: false,
      autoExtractTasks: false,
      preSendGuard: false,
    })
    return
  }
  Object.assign(form, {
    id: contact.saved ? contact.id : '',
    email: contact.email,
    displayName: contact.displayName ?? '',
    alias: contact.alias ?? '',
    avatar: contact.avatar ?? '',
    company: contact.company ?? '',
    notes: contact.notes ?? '',
    aliases: [...(contact.aliases ?? [])],
    isBlocked: Boolean(contact.isBlocked),
    preferredLanguage: contact.preferredLanguage ?? '',
    autoTranslateIncoming: Boolean(contact.autoTranslateIncoming),
    autoTranslateReply: Boolean(contact.autoTranslateReply),
    autoExtractTasks: Boolean(contact.autoExtractTasks),
    preSendGuard: Boolean(contact.preSendGuard),
  })
}

watch(selectedContact, (contact) => {
  if (!isCreatingNew.value) {
    syncFormFromContact(contact)
  }
}, { immediate: true })

async function loadContacts(preserveEmail?: string) {
  isLoading.value = true
  try {
    const res = await $fetch<{ contacts: HubContact[] }>('/api/contacts/hub')
    contacts.value = res.contacts
    if (preserveEmail) {
      const matched = res.contacts.find((item) => item.email.toLowerCase() === preserveEmail.toLowerCase())
      if (matched) selectedId.value = matched.id
    } else if (!selectedId.value && res.contacts.length) {
      selectedId.value = res.contacts[0].id
    }
  } finally {
    isLoading.value = false
  }
}

function startCreateContact() {
  isCreatingNew.value = true
  selectedId.value = null
  syncFormFromContact(null)
}

function selectContactItem(item: HubContact) {
  isCreatingNew.value = false
  selectedId.value = item.id
  syncFormFromContact(item)
}

async function saveContact() {
  if (!form.email.trim()) {
    showToast('请输入联系人邮箱', { type: 'error' })
    return
  }
  isSaving.value = true
  try {
    const res = await $fetch<{ contact: HubContact; previous: HubContact | null; created: boolean }>('/api/contacts/hub/save', {
      method: 'POST',
      body: {
        id: form.id || undefined,
        email: form.email,
        displayName: form.displayName,
        alias: form.alias,
        avatar: form.avatar,
        company: form.company,
        notes: form.notes,
        aliases: form.aliases,
        isBlocked: form.isBlocked,
        preferredLanguage: form.preferredLanguage,
        autoTranslateIncoming: form.autoTranslateIncoming,
        autoTranslateReply: form.autoTranslateReply,
        autoExtractTasks: form.autoExtractTasks,
        preSendGuard: form.preSendGuard,
      },
    })
    undoStack.value.push({
      label: res.created ? `新增 ${res.contact.email}` : `修改 ${res.contact.email}`,
      payload: res.created
        ? { action: 'create', contactId: res.contact.id }
        : { action: 'update', before: res.previous },
    })
    isCreatingNew.value = false
    showToast('联系人已保存', { type: 'success' })
    await loadContacts(res.contact.email)
  } catch (error) {
    showToast(getErrorMessage(error) || '保存失败', { type: 'error' })
  } finally {
    isSaving.value = false
  }
}

async function toggleBlockContact() {
  form.isBlocked = !form.isBlocked
  await saveContact()
}

async function deleteSelectedContact() {
  const contact = selectedContact.value
  if (!contact || !contact.saved) return
  const confirmed = await confirmDialog({
    title: '删除联系人',
    description: `确定删除「${contact.alias || contact.displayName || contact.email}」吗？删除后也可通过撤销恢复。`,
    confirmText: '确认删除',
    cancelText: '取消',
    variant: 'destructive',
  })
  if (!confirmed) return
  try {
    await $fetch(`/api/contacts/${contact.id}`, { method: 'DELETE' })
    undoStack.value.push({
      label: `删除 ${contact.email}`,
      payload: { action: 'delete', before: contact },
    })
    selectedId.value = null
    showToast('联系人已删除', { type: 'success' })
    await loadContacts()
  } catch (error) {
    showToast(getErrorMessage(error) || '删除失败', { type: 'error' })
  }
}

async function mergeIntoTarget() {
  const source = selectedContact.value
  if (!source || !mergeTargetId.value) return
  try {
    const res = await $fetch<{ contact: HubContact; undoSnapshot: Record<string, unknown> }>('/api/contacts/hub/merge', {
      method: 'POST',
      body: {
        targetId: mergeTargetId.value,
        sourceId: source.id,
        sourceEmail: source.email,
      },
    })
    undoStack.value.push({
      label: `合并 ${source.email}`,
      payload: res.undoSnapshot,
    })
    showMergeBox.value = false
    showToast('联系人已合并', { type: 'success' })
    await loadContacts(res.contact.email)
  } catch (error) {
    showToast(getErrorMessage(error) || '合并失败', { type: 'error' })
  }
}

async function undoLastAction() {
  const entry = undoStack.value.pop()
  if (!entry || isUndoing.value) return
  isUndoing.value = true
  try {
    await $fetch('/api/contacts/hub/restore', {
      method: 'POST',
      body: entry.payload,
    })
    showToast(`已撤销：${entry.label}`, { type: 'success' })
    await loadContacts()
  } catch (error) {
    showToast(getErrorMessage(error) || '撤销失败', { type: 'error' })
  } finally {
    isUndoing.value = false
  }
}

function contactDisplayLabel(item: HubContact) {
  return item.alias || item.displayName || item.email
}

function isUrlAvatar(avatar?: string | null) {
  return Boolean(avatar && /^https?:\/\//i.test(avatar.trim()))
}

function initialChar(item: HubContact) {
  const label = contactDisplayLabel(item).trim()
  return (label[0] || '?').toUpperCase()
}

function handleKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && undoStack.value.length) {
    const tag = (event.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    event.preventDefault()
    void undoLastAction()
  }
}

onMounted(() => {
  void loadContacts()
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <section class="lumina-sheet flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:rounded-2xl">
    <!-- Header -->
    <header class="shrink-0 border-b border-border/60 px-4 py-3 lg:px-6">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:hidden"
            aria-label="打开导航"
            @click="emit('openNavigation')"
          >
            <Menu class="size-[18px]" />
          </button>
          <Contact class="size-4 shrink-0 text-muted-foreground" />
          <h2 class="truncate text-[15px] font-semibold tracking-tight text-foreground">联系人</h2>
          <span class="rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground dark:bg-white/[0.08]">
            {{ filteredContacts.length }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-if="undoStack.length"
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-amber-500/35 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
            :disabled="isUndoing"
            @click="undoLastAction"
          >
            <Undo2 class="size-3.5" />
            <span>撤销 ({{ undoStack.length }})</span>
          </button>
          <a
            href="/api/contacts/export?format=csv"
            class="inline-flex h-8 items-center gap-1 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <Download class="size-3.5" />
            <span>CSV</span>
          </a>
          <a
            href="/api/contacts/export?format=vcf"
            class="inline-flex h-8 items-center gap-1 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <Download class="size-3.5" />
            <span>VCF</span>
          </a>
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            @click="startCreateContact"
          >
            <Plus class="size-3.5" />
            <span>新建</span>
          </button>
        </div>
      </div>

      <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <button
            v-for="tab in [
              { id: 'all', label: '全部' },
              { id: 'saved', label: '已保存' },
              { id: 'discovered', label: '来往自动发现' },
              { id: 'blocked', label: '已屏蔽' },
            ] as const"
            :key="tab.id"
            type="button"
            class="rounded-full px-3 py-1 text-xs font-medium transition-colors"
            :class="filterTab === tab.id
              ? 'bg-primary text-primary-foreground'
              : 'bg-black/[0.045] text-muted-foreground hover:text-foreground dark:bg-white/[0.06]'"
            @click="filterTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="relative flex w-56 items-center">
          <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
          <input
            v-model="searchInput"
            type="text"
            class="h-8 w-full rounded-[9px] border border-border/70 bg-[var(--lumina-sheet-subtle)] pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="搜索姓名、别名、邮箱..."
          >
          <button v-if="searchInput" type="button" class="absolute right-2 text-muted-foreground hover:text-foreground" @click="searchInput = ''">
            <X class="size-3.5" />
          </button>
        </div>
      </div>
    </header>

    <!-- Main Split -->
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      <!-- Left List -->
      <div class="flex min-h-0 w-full flex-col overflow-y-auto border-b border-border/60 p-3 lg:w-[340px] lg:shrink-0 lg:border-b-0 lg:border-r">
        <div v-if="isLoading" class="flex h-40 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 class="size-4 animate-spin" />
          <span>正在加载联系人与来往统计...</span>
        </div>

        <div v-else-if="!filteredContacts.length" class="flex h-40 items-center justify-center text-xs text-muted-foreground">
          暂无匹配的联系人
        </div>

        <div v-else class="flex flex-col gap-1">
          <button
            v-for="item in filteredContacts"
            :key="item.id"
            type="button"
            class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors"
            :class="!isCreatingNew && selectedId === item.id
              ? 'lumina-row-selected'
              : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.045]'"
            @click="selectContactItem(item)"
          >
            <div class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/[0.06] text-xs font-semibold text-foreground dark:bg-white/[0.1]">
              <img v-if="isUrlAvatar(item.avatar)" :src="item.avatar!" :alt="contactDisplayLabel(item)" class="size-full object-cover">
              <span v-else-if="item.avatar">{{ item.avatar }}</span>
              <span v-else>{{ initialChar(item) }}</span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span class="truncate text-[13px] font-medium text-foreground">{{ contactDisplayLabel(item) }}</span>
                <span v-if="item.isBlocked" class="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-600 dark:text-red-400">已屏蔽</span>
                <span v-if="item.aliases.length" class="rounded bg-black/[0.06] px-1.5 py-0.5 text-[10px] text-muted-foreground dark:bg-white/[0.08]">+{{ item.aliases.length }}</span>
              </div>
              <div class="truncate text-[11.5px] text-muted-foreground">{{ item.email }}</div>
            </div>
            <div class="shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
              <div>{{ item.emailCount }} 封</div>
              <div v-if="item.lastEmailAt" class="opacity-75">{{ formatEmailDate(item.lastEmailAt) }}</div>
            </div>
          </button>
        </div>
      </div>

      <!-- Right Editor -->
      <div class="min-h-0 flex-1 overflow-y-auto p-4 lg:p-6">
        <div v-if="!selectedContact && !isCreatingNew" class="flex h-full items-center justify-center text-xs text-muted-foreground">
          选择左侧联系人查看来往统计与编辑信息
        </div>

        <form v-else class="mx-auto flex max-w-xl flex-col gap-4" @submit.prevent="saveContact">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <div class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/[0.06] text-base font-semibold text-foreground dark:bg-white/[0.1]">
                <img v-if="isUrlAvatar(form.avatar)" :src="form.avatar" alt="" class="size-full object-cover">
                <span v-else-if="form.avatar">{{ form.avatar }}</span>
                <span v-else>{{ (form.alias || form.displayName || form.email || '?')[0].toUpperCase() }}</span>
              </div>
              <div>
                <h3 class="text-base font-semibold text-foreground">
                  {{ isCreatingNew ? '新建联系人' : (form.alias || form.displayName || form.email) }}
                </h3>
                <p v-if="selectedContact" class="text-xs text-muted-foreground">
                  共往来 {{ selectedContact.emailCount }} 封（收到 {{ selectedContact.receivedCount }} · 发送 {{ selectedContact.sentCount }}）
                </p>
              </div>
            </div>

            <div v-if="selectedContact" class="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs text-foreground transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.05]"
                @click="emit('filterBySender', selectedContact.email)"
              >
                <ExternalLink class="size-3.5" />
                <span>往来邮件</span>
              </button>
              <button
                type="button"
                class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs transition-colors"
                :class="form.isBlocked ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400'"
                @click="toggleBlockContact"
              >
                <CheckCircle2 v-if="form.isBlocked" class="size-3.5" />
                <Ban v-else class="size-3.5" />
                <span>{{ form.isBlocked ? '取消屏蔽' : '屏蔽' }}</span>
              </button>
            </div>
          </div>

          <div class="lumina-inset-group grid gap-3.5 rounded-2xl p-4">
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">主邮箱地址</span>
                <Input v-model="form.email" type="email" :disabled="Boolean(form.id)" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="name@example.com" required />
              </label>
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">别名（优先展示）</span>
                <Input v-model="form.alias" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="如：张总 / 财务小李" />
              </label>
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">姓名 / 显示名称</span>
                <Input v-model="form.displayName" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="联系人姓名" />
              </label>
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">公司 / 组织</span>
                <Input v-model="form.company" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="可选" />
              </label>
            </div>

            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">头像（输入 Emoji 或图片 URL）</span>
              <Input v-model="form.avatar" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="例如：🧑‍💻 或 https://..." />
            </label>

            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">备注</span>
              <textarea
                v-model="form.notes"
                rows="3"
                class="w-full rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
                placeholder="记录沟通背景、偏好或重要信息..."
              />
            </label>

            <div v-if="form.aliases.length" class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">已合并的关联邮箱</span>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="addr in form.aliases"
                  :key="addr"
                  class="inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-2.5 py-0.5 text-xs text-foreground dark:bg-white/[0.08]"
                >
                  <span>{{ addr }}</span>
                  <button type="button" class="text-muted-foreground hover:text-foreground" @click="form.aliases = form.aliases.filter((a) => a !== addr)">
                    <X class="size-3" />
                  </button>
                </span>
              </div>
            </div>
          </div>

          <!-- Contact-level AI Automation Policies -->
          <div class="lumina-inset-group grid gap-3 rounded-2xl p-4">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-foreground">该联系人的 AI 协作策略</span>
              <span class="text-[11px] text-muted-foreground">仅对该客户生效，精准可控</span>
            </div>

            <div class="relative grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">客户常用语言</span>
              <button
                type="button"
                class="flex h-8 w-full items-center justify-between rounded-[9px] border border-border/75 bg-[var(--lumina-sheet)] px-2.5 text-left text-xs text-foreground transition-colors hover:border-border"
                @click="showLangMenu = !showLangMenu"
              >
                <span class="truncate">{{ currentLangLabel }}</span>
                <ChevronDown class="size-3.5 shrink-0 text-muted-foreground transition-transform" :class="showLangMenu ? 'rotate-180' : ''" />
              </button>
              <div
                v-if="showLangMenu"
                class="absolute left-0 top-full z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-border bg-[var(--lumina-sheet)] p-1 shadow-[var(--lumina-shadow-float)]"
              >
                <button
                  v-for="opt in LANGUAGE_OPTIONS"
                  :key="opt.value || '__auto'"
                  type="button"
                  class="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                  :class="form.preferredLanguage === opt.value ? 'bg-black/[0.05] font-medium text-foreground dark:bg-white/[0.08]' : 'text-foreground/85'"
                  @click="selectPreferredLanguage(opt.value)"
                >
                  <span>{{ opt.label }}</span>
                  <Check v-if="form.preferredLanguage === opt.value" class="size-3 text-foreground" />
                </button>
              </div>
            </div>

            <div class="grid gap-2.5 sm:grid-cols-2">
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border/60 bg-[var(--lumina-sheet)] px-3 py-2 text-xs">
                <span>来信自动翻译</span>
                <input v-model="form.autoTranslateIncoming" type="checkbox" class="size-4 accent-zinc-900 dark:accent-zinc-100">
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border/60 bg-[var(--lumina-sheet)] px-3 py-2 text-xs">
                <span>回复自动回译客户语言</span>
                <input v-model="form.autoTranslateReply" type="checkbox" class="size-4 accent-zinc-900 dark:accent-zinc-100">
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border/60 bg-[var(--lumina-sheet)] px-3 py-2 text-xs">
                <span>来信自动提取待办与日程</span>
                <input v-model="form.autoExtractTasks" type="checkbox" class="size-4 accent-zinc-900 dark:accent-zinc-100">
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border/60 bg-[var(--lumina-sheet)] px-3 py-2 text-xs">
                <span>发前 AI 润色与泄密检查</span>
                <input v-model="form.preSendGuard" type="checkbox" class="size-4 accent-zinc-900 dark:accent-zinc-100">
              </label>
            </div>
          </div>

          <!-- Merge Section -->
          <div v-if="selectedContact && mergeCandidates.length" class="lumina-inset-group rounded-2xl p-3.5">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                <GitMerge class="size-3.5 text-muted-foreground" />
                <span>合并联系人</span>
              </span>
              <button
                type="button"
                class="text-xs text-muted-foreground hover:text-foreground"
                @click="showMergeBox = !showMergeBox"
              >
                {{ showMergeBox ? '收起' : '展开合并' }}
              </button>
            </div>
            <div v-if="showMergeBox" class="mt-2.5 flex flex-wrap items-center gap-2">
              <select
                v-model="mergeTargetId"
                class="h-8 min-w-[200px] flex-1 rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-2.5 text-xs text-foreground"
              >
                <option value="">选择要合并到的目标联系人...</option>
                <option v-for="cand in mergeCandidates" :key="cand.id" :value="cand.id">
                  {{ contactDisplayLabel(cand) }} ({{ cand.email }})
                </option>
              </select>
              <button
                type="button"
                class="inline-flex h-8 items-center rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
                :disabled="!mergeTargetId"
                @click="mergeIntoTarget"
              >
                确认合并
              </button>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2">
            <button
              v-if="selectedContact?.saved"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-[9px] px-3 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
              @click="deleteSelectedContact"
            >
              <Trash2 class="size-3.5" />
              <span>删除联系人</span>
            </button>
            <div v-else />

            <button
              type="submit"
              class="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              :disabled="isSaving"
            >
              <Loader2 v-if="isSaving" class="size-3.5 animate-spin" />
              <span>{{ isSaving ? '保存中...' : '保存联系人' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>
