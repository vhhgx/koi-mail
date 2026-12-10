<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import {
  Ban,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Contact,
  Download,
  ExternalLink,
  GitMerge,
  Loader2,
  Mail,
  Menu,
  Plus,
  Search,
  Sparkles,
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

const showExportMenu = ref(false)
const exportMenuRef = ref<HTMLElement | null>(null)
onClickOutside(exportMenuRef, () => { showExportMenu.value = false })

const showAvatarPopover = ref(false)
const avatarPopoverRef = ref<HTMLElement | null>(null)
onClickOutside(avatarPopoverRef, () => { showAvatarPopover.value = false })

const showLangMenu = ref(false)
const langMenuRef = ref<HTMLElement | null>(null)
onClickOutside(langMenuRef, () => { showLangMenu.value = false })

const QUICK_AVATAR_EMOJIS = ['🧑‍💼', '👩‍💻', '👨‍💻', '🤝', '🏢', '⭐', '📌', '🛡️']

const AVATAR_TONES = [
  'bg-blue-600 text-white',
  'bg-emerald-600 text-white',
  'bg-amber-600 text-white',
  'bg-rose-600 text-white',
  'bg-violet-600 text-white',
  'bg-teal-600 text-white',
  'bg-orange-600 text-white',
  'bg-indigo-600 text-white',
]

function avatarToneClass(seed: string) {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length]
}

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

const currentLangLabel = computed(() => {
  const found = LANGUAGE_OPTIONS.find((opt) => opt.value === form.preferredLanguage)
  return found ? found.label : (form.preferredLanguage || LANGUAGE_OPTIONS[0].label)
})

function selectPreferredLanguage(val: string) {
  form.preferredLanguage = val
  showLangMenu.value = false
}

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
  showAvatarPopover.value = false
  showLangMenu.value = false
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

const router = useRouter()
function composeToContact(email: string) {
  void router.push({ name: 'compose', query: { to: email } })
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
  <section class="lumina-sheet flex h-full min-h-0 flex-1 overflow-hidden lg:rounded-2xl">
    <!-- Left Contact Stream Column (Matches MailList Structure) -->
    <aside class="flex h-full min-h-0 w-full flex-col border-r border-border/60 lg:w-[348px] lg:shrink-0">
      <div class="shrink-0 border-b border-border/60 px-3.5 pb-2.5 pt-3.5">
        <div class="mb-2.5 flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2">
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

          <div class="flex shrink-0 items-center gap-1">
            <AppTooltip v-if="undoStack.length" :content="`撤销 (${undoStack.length})`">
              <button
                type="button"
                class="inline-flex size-7 items-center justify-center rounded-lg bg-amber-500/12 text-amber-800 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                :disabled="isUndoing"
                @click="undoLastAction"
              >
                <Undo2 class="size-3.5" />
              </button>
            </AppTooltip>

            <div ref="exportMenuRef" class="relative">
              <AppTooltip content="导出通讯录">
                <button
                  type="button"
                  class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
                  aria-label="导出通讯录"
                  @click="showExportMenu = !showExportMenu"
                >
                  <Download class="size-3.5" />
                </button>
              </AppTooltip>
              <div
                v-if="showExportMenu"
                class="absolute right-0 top-full z-40 mt-1 w-36 rounded-xl border border-border bg-[var(--lumina-sheet)] p-1 shadow-[var(--lumina-shadow-float)]"
              >
                <a
                  href="/api/contacts/export?format=csv"
                  class="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-foreground hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                  @click="showExportMenu = false"
                >
                  <Download class="size-3 text-muted-foreground" />
                  <span>导出 CSV</span>
                </a>
                <a
                  href="/api/contacts/export?format=vcf"
                  class="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-foreground hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                  @click="showExportMenu = false"
                >
                  <Download class="size-3 text-muted-foreground" />
                  <span>导出 VCF</span>
                </a>
              </div>
            </div>

            <button
              type="button"
              class="inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              @click="startCreateContact"
            >
              <Plus class="size-3.5" />
              <span>新建</span>
            </button>
          </div>
        </div>

        <!-- Integrated Search Input inside Left Column -->
        <div class="relative mb-2.5 flex items-center">
          <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
          <input
            v-model="searchInput"
            type="text"
            class="h-[34px] w-full rounded-[10px] border border-transparent bg-black/[0.045] pl-8 pr-7 text-[12.5px] text-foreground placeholder:text-muted-foreground transition-all focus:border-border focus:bg-[var(--lumina-sheet)] focus:shadow-sm focus:outline-none dark:bg-white/[0.055]"
            placeholder="搜索姓名、别名、邮箱..."
          >
          <button
            v-if="searchInput"
            type="button"
            class="absolute right-2 inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            @click="searchInput = ''"
          >
            <X class="size-3" />
          </button>
        </div>

        <!-- Underline Filter Tabs -->
        <div class="no-scrollbar flex items-end gap-4 overflow-x-auto px-0.5">
          <button
            v-for="tab in [
              { id: 'all', label: '全部' },
              { id: 'saved', label: '已保存' },
              { id: 'discovered', label: '自动发现' },
              { id: 'blocked', label: '已屏蔽' },
            ] as const"
            :key="tab.id"
            type="button"
            class="-mb-[11px] shrink-0 border-b-2 pb-2 text-xs font-medium transition-colors"
            :class="filterTab === tab.id
              ? 'border-foreground font-semibold text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="filterTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>

      <!-- Contact Rows -->
      <div class="min-h-0 flex-1 overflow-y-auto p-2">
        <div v-if="isLoading" class="flex h-40 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 class="size-4 animate-spin" />
          <span>加载联系人...</span>
        </div>

        <div v-else-if="!filteredContacts.length" class="flex h-40 flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
          <span>暂无匹配的联系人</span>
        </div>

        <div v-else class="flex flex-col gap-0.5">
          <button
            v-for="item in filteredContacts"
            :key="item.id"
            type="button"
            class="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors"
            :class="[
              !isCreatingNew && selectedId === item.id
                ? 'lumina-row-selected'
                : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.045]',
              item.isBlocked ? 'opacity-65' : '',
            ]"
            @click="selectContactItem(item)"
          >
            <div
              class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-semibold"
              :class="item.isBlocked ? 'bg-black/[0.07] text-muted-foreground dark:bg-white/[0.08]' : avatarToneClass(item.email)"
            >
              <img v-if="isUrlAvatar(item.avatar)" :src="item.avatar!" :alt="contactDisplayLabel(item)" class="size-full object-cover">
              <span v-else-if="item.avatar" class="text-sm">{{ item.avatar }}</span>
              <span v-else>{{ initialChar(item) }}</span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span class="truncate text-[13px] font-medium text-foreground">{{ contactDisplayLabel(item) }}</span>
                <span v-if="item.isBlocked" class="shrink-0 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-600 dark:text-red-400">已屏蔽</span>
                <span v-else-if="item.autoTranslateIncoming || item.autoExtractTasks || item.preSendGuard" class="inline-flex shrink-0 items-center text-amber-600 dark:text-amber-400">
                  <Sparkles class="size-3" />
                </span>
              </div>
              <div class="truncate text-[11.5px] text-muted-foreground">{{ item.email }}</div>
            </div>
            <div class="shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
              <div>{{ item.emailCount }} 封</div>
              <div v-if="item.lastEmailAt" class="text-[10.5px] opacity-70">{{ formatEmailDate(item.lastEmailAt) }}</div>
            </div>
          </button>
        </div>
      </div>
    </aside>

    <!-- Right Contact Profile Detail (Flat, Airy 2-Column Editorial Layout) -->
    <div class="hidden min-h-0 flex-1 flex-col overflow-hidden bg-[var(--lumina-sheet)] lg:flex">
      <div v-if="!selectedContact && !isCreatingNew" class="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
        <Contact class="size-8 opacity-30" />
        <span>选择左侧联系人查看往来统计与 AI 协作策略</span>
      </div>

      <form v-else class="flex min-h-0 flex-1 flex-col overflow-hidden" @submit.prevent="saveContact">
        <!-- Clean Top Profile Header Bar -->
        <div class="shrink-0 border-b border-border/60 px-7 py-5">
          <div class="mx-auto flex max-w-[980px] flex-wrap items-center justify-between gap-4">
            <div class="flex min-w-0 items-center gap-3.5">
              <!-- Clickable Circular Avatar with Popover Editor -->
              <div ref="avatarPopoverRef" class="relative shrink-0">
                <button
                  type="button"
                  class="group relative flex size-12 items-center justify-center overflow-hidden rounded-full text-base font-semibold shadow-xs transition-transform hover:scale-[1.04]"
                  :class="form.isBlocked ? 'bg-zinc-400 text-white dark:bg-zinc-600' : avatarToneClass(form.email || 'new')"
                  @click="showAvatarPopover = !showAvatarPopover"
                >
                  <img v-if="isUrlAvatar(form.avatar)" :src="form.avatar" alt="" class="size-full object-cover">
                  <span v-else-if="form.avatar" class="text-xl">{{ form.avatar }}</span>
                  <span v-else>{{ (form.alias || form.displayName || form.email || '?')[0].toUpperCase() }}</span>
                  <span class="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
                    <Camera class="size-4" />
                  </span>
                </button>

                <div
                  v-if="showAvatarPopover"
                  class="absolute left-0 top-full z-40 mt-2 w-64 rounded-2xl border border-border bg-[var(--lumina-sheet)] p-3 shadow-[var(--lumina-shadow-float)]"
                >
                  <div class="mb-2 text-[11px] font-medium text-muted-foreground">选择头像 Emoji 或输入图片链接</div>
                  <div class="mb-2.5 flex flex-wrap gap-1.5">
                    <button
                      v-for="emoji in QUICK_AVATAR_EMOJIS"
                      :key="emoji"
                      type="button"
                      class="flex size-8 items-center justify-center rounded-lg border border-border/60 bg-[var(--lumina-sheet-subtle)] text-base transition-colors hover:border-foreground/30"
                      @click="form.avatar = emoji; showAvatarPopover = false"
                    >
                      {{ emoji }}
                    </button>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <input
                      v-model="form.avatar"
                      type="text"
                      placeholder="Emoji 或 https://..."
                      class="h-7 min-w-0 flex-1 rounded-lg border border-border/80 bg-[var(--lumina-sheet-subtle)] px-2 text-xs text-foreground outline-none focus:border-foreground/35"
                    >
                    <button
                      v-if="form.avatar"
                      type="button"
                      class="h-7 rounded-lg px-2 text-[11px] text-muted-foreground hover:text-foreground"
                      @click="form.avatar = ''"
                    >
                      重置
                    </button>
                  </div>
                </div>
              </div>

              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h3 class="truncate text-[17px] font-semibold tracking-tight text-foreground">
                    {{ isCreatingNew ? '新建联系人' : (form.alias || form.displayName || form.email) }}
                  </h3>
                  <span
                    v-if="form.isBlocked"
                    class="rounded-full bg-red-500/12 px-2 py-0.5 text-[10.5px] font-medium text-red-600 dark:text-red-400"
                  >
                    已屏蔽
                  </span>
                </div>
                <div class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span class="truncate">{{ form.email || '输入邮箱地址以创建联系人' }}</span>
                  <template v-if="selectedContact">
                    <span class="opacity-45">·</span>
                    <span class="tabular-nums">收到 {{ selectedContact.receivedCount }}</span>
                    <span class="opacity-45">·</span>
                    <span class="tabular-nums">发送 {{ selectedContact.sentCount }}</span>
                    <template v-if="selectedContact.lastEmailAt">
                      <span class="opacity-45">·</span>
                      <span class="tabular-nums">最近 {{ formatEmailDate(selectedContact.lastEmailAt) }}</span>
                    </template>
                  </template>
                </div>
              </div>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-1.5">
              <template v-if="selectedContact">
                <button
                  type="button"
                  class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/75 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                  @click="composeToContact(selectedContact.email)"
                >
                  <Mail class="size-3.5 text-muted-foreground" />
                  <span>写信</span>
                </button>
                <button
                  type="button"
                  class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/75 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                  @click="emit('filterBySender', selectedContact.email)"
                >
                  <ExternalLink class="size-3.5 text-muted-foreground" />
                  <span>往来邮件</span>
                </button>
                <button
                  type="button"
                  class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/75 bg-[var(--lumina-sheet)] px-2.5 text-xs transition-colors"
                  :class="form.isBlocked ? 'text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300' : 'text-red-600 hover:bg-red-500/10 dark:text-red-400'"
                  @click="toggleBlockContact"
                >
                  <CheckCircle2 v-if="form.isBlocked" class="size-3.5" />
                  <Ban v-else class="size-3.5" />
                  <span>{{ form.isBlocked ? '取消屏蔽' : '屏蔽' }}</span>
                </button>
              </template>
              <button
                type="submit"
                class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                :disabled="isSaving"
              >
                <Loader2 v-if="isSaving" class="size-3.5 animate-spin" />
                <span>{{ isSaving ? '保存中...' : '保存' }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 2-Column Flat Content Area -->
        <div class="min-h-0 flex-1 overflow-y-auto px-7 py-6">
          <div class="mx-auto grid max-w-[980px] gap-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:items-start">
            <!-- Left Column: Profile Fields -->
            <div class="flex flex-col gap-5">
              <div>
                <h4 class="text-xs font-semibold tracking-wide text-foreground">基本信息</h4>
                <p class="mt-0.5 text-[11.5px] text-muted-foreground">设置备注别名后，邮件列表与详情将优先展示别名</p>
              </div>

              <div class="grid gap-4">
                <div class="grid gap-3.5 sm:grid-cols-2">
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/80">主邮箱地址</span>
                    <Input v-model="form.email" type="email" :disabled="Boolean(form.id)" class="h-9 rounded-[9px] bg-[var(--lumina-sheet-subtle)]/70 text-[13px]" placeholder="name@example.com" required />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/80">别名（优先展示）</span>
                    <Input v-model="form.alias" class="h-9 rounded-[9px] bg-[var(--lumina-sheet-subtle)]/70 text-[13px]" placeholder="如：张总 / 财务小李" />
                  </label>
                </div>

                <div class="grid gap-3.5 sm:grid-cols-2">
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/80">姓名 / 显示名称</span>
                    <Input v-model="form.displayName" class="h-9 rounded-[9px] bg-[var(--lumina-sheet-subtle)]/70 text-[13px]" placeholder="联系人姓名" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/80">公司 / 组织</span>
                    <Input v-model="form.company" class="h-9 rounded-[9px] bg-[var(--lumina-sheet-subtle)]/70 text-[13px]" placeholder="可选" />
                  </label>
                </div>

                <label class="grid gap-1.5">
                  <span class="text-xs font-medium text-foreground/80">备注</span>
                  <textarea
                    v-model="form.notes"
                    rows="4"
                    class="w-full rounded-[9px] border border-input bg-[var(--lumina-sheet-subtle)]/70 px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:bg-[var(--lumina-sheet)] focus:outline-none"
                    placeholder="记录沟通背景、偏好或重要信息..."
                  />
                </label>

                <div v-if="form.aliases.length" class="grid gap-1.5">
                  <span class="text-xs font-medium text-foreground/80">已合并的关联邮箱</span>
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

              <!-- Secondary Maintenance Actions (Merge / Delete) -->
              <div v-if="selectedContact && (mergeCandidates.length || selectedContact.saved)" class="space-y-3 border-t border-border/60 pt-4">
                <div v-if="mergeCandidates.length">
                  <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <GitMerge class="size-3.5" />
                      <span>合并重复联系人</span>
                    </span>
                    <button
                      type="button"
                      class="text-xs text-foreground/80 hover:text-foreground hover:underline"
                      @click="showMergeBox = !showMergeBox"
                    >
                      {{ showMergeBox ? '收起' : '选择目标' }}
                    </button>
                  </div>
                  <div v-if="showMergeBox" class="mt-2.5 flex flex-wrap items-center gap-2">
                    <select
                      v-model="mergeTargetId"
                      class="h-8 min-w-[180px] flex-1 rounded-[9px] border border-input bg-[var(--lumina-sheet-subtle)] px-2.5 text-xs text-foreground"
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

                <div v-if="selectedContact.saved" class="flex items-center justify-between">
                  <span class="text-xs text-muted-foreground">移除此联系人记录（不影响历史邮件）</span>
                  <button
                    type="button"
                    class="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                    @click="deleteSelectedContact"
                  >
                    <Trash2 class="size-3.5" />
                    <span>删除联系人</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Right Column: AI Collaboration Policies -->
            <div class="flex flex-col gap-5 xl:border-l xl:border-border/60 xl:pl-8">
              <div>
                <h4 class="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-foreground">
                  <Sparkles class="size-3.5 text-amber-600 dark:text-amber-400" />
                  <span>AI 协作策略</span>
                </h4>
                <p class="mt-0.5 text-[11.5px] text-muted-foreground">按客户精细控制自动翻译、回译与发前检查</p>
              </div>

              <div ref="langMenuRef" class="relative grid gap-1.5">
                <span class="text-xs font-medium text-foreground/80">客户常用语言</span>
                <button
                  type="button"
                  class="flex h-9 w-full items-center justify-between rounded-[9px] border border-input bg-[var(--lumina-sheet-subtle)]/70 px-3 text-left text-xs text-foreground transition-colors hover:border-foreground/25"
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

              <!-- Crisp Tactile Switches (No Nested Box, Clean Hairline Dividers) -->
              <div class="divide-y divide-border/55 border-y border-border/55">
                <div class="flex items-center justify-between gap-4 py-3">
                  <div class="min-w-0">
                    <div class="text-[13px] font-medium text-foreground">来信自动翻译</div>
                    <div class="mt-0.5 text-[11.5px] text-muted-foreground">打开该客户邮件时自动展示双语对照</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="form.autoTranslateIncoming"
                    class="relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150"
                    :class="form.autoTranslateIncoming ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-black/15 dark:bg-white/20'"
                    @click="form.autoTranslateIncoming = !form.autoTranslateIncoming"
                  >
                    <span
                      class="pointer-events-none block size-[18px] rounded-full bg-white shadow-xs transition-transform duration-150 dark:bg-zinc-900"
                      :class="form.autoTranslateIncoming ? 'translate-x-4' : 'translate-x-0'"
                    />
                  </button>
                </div>

                <div class="flex items-center justify-between gap-4 py-3">
                  <div class="min-w-0">
                    <div class="text-[13px] font-medium text-foreground">回复自动回译客户语言</div>
                    <div class="mt-0.5 text-[11.5px] text-muted-foreground">写中文回复时提供一键回译对照预览</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="form.autoTranslateReply"
                    class="relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150"
                    :class="form.autoTranslateReply ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-black/15 dark:bg-white/20'"
                    @click="form.autoTranslateReply = !form.autoTranslateReply"
                  >
                    <span
                      class="pointer-events-none block size-[18px] rounded-full bg-white shadow-xs transition-transform duration-150 dark:bg-zinc-900"
                      :class="form.autoTranslateReply ? 'translate-x-4' : 'translate-x-0'"
                    />
                  </button>
                </div>

                <div class="flex items-center justify-between gap-4 py-3">
                  <div class="min-w-0">
                    <div class="text-[13px] font-medium text-foreground">来信自动提取待办与日程</div>
                    <div class="mt-0.5 text-[11.5px] text-muted-foreground">新来信自动抽取事项与会议至工作台</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="form.autoExtractTasks"
                    class="relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150"
                    :class="form.autoExtractTasks ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-black/15 dark:bg-white/20'"
                    @click="form.autoExtractTasks = !form.autoExtractTasks"
                  >
                    <span
                      class="pointer-events-none block size-[18px] rounded-full bg-white shadow-xs transition-transform duration-150 dark:bg-zinc-900"
                      :class="form.autoExtractTasks ? 'translate-x-4' : 'translate-x-0'"
                    />
                  </button>
                </div>

                <div class="flex items-center justify-between gap-4 py-3">
                  <div class="min-w-0">
                    <div class="text-[13px] font-medium text-foreground">发前 AI 润色与泄密检查</div>
                    <div class="mt-0.5 text-[11.5px] text-muted-foreground">发送前检测敏感信息、附件遗漏与语气</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="form.preSendGuard"
                    class="relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150"
                    :class="form.preSendGuard ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-black/15 dark:bg-white/20'"
                    @click="form.preSendGuard = !form.preSendGuard"
                  >
                    <span
                      class="pointer-events-none block size-[18px] rounded-full bg-white shadow-xs transition-transform duration-150 dark:bg-zinc-900"
                      :class="form.preSendGuard ? 'translate-x-4' : 'translate-x-0'"
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  </section>
</template>
