<script setup lang="ts">
import {
  AlertTriangle,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  ListTodo,
  Loader2,
  MailOpen,
  MapPin,
  Menu,
  Paperclip,
  PenLine,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Star,
  Sunrise,
  Trash2,
  Video,
  X,
} from 'lucide-vue-next'
import { formatEmailDate, getErrorMessage } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'
import { createMailTask, deleteMailTask, updateMailTask, useTaskRefresh, type MailTaskItem } from '~/lib/mail-tasks'
import { getAccountCardLabel, resolveAccountColor } from '~/lib/account-appearance'

type TodayEmailRow = {
  id: string
  accountId: string
  subject: string
  fromName?: string | null
  fromAddress: string
  date: string
  isRead: boolean
  isNew: boolean
  isFlagged: boolean
  hasAttachment: boolean
  snippet?: string | null
  account: {
    id: string
    email: string
    alias?: string | null
    color?: string | null
    provider: string
    host?: string | null
  }
}

type VerificationCodeItem = {
  emailId: string
  accountId: string
  code: string
  subject: string
  fromName?: string | null
  fromAddress: string
  date: string
  isRead: boolean
  account: TodayEmailRow['account']
}

type MailEventItem = {
  id: string
  title: string
  startAt: string
  endAt?: string | null
  location?: string | null
  meetingUrl?: string | null
  sourceEmailId?: string | null
  senderEmail?: string | null
  notes?: string | null
}

type TodayResponse = {
  verificationCodes: VerificationCodeItem[]
  newEmails: TodayEmailRow[]
  todayEmails: TodayEmailRow[]
  starredEmails: TodayEmailRow[]
  dueSnoozedEmails?: TodayEmailRow[]
  pendingFollowUps?: Array<{ id: string; to: string; subject: string; sentAt: string; followUpAt: string }>
  stats: {
    newCount: number
    todayCount: number
    unreadTodayCount: number
    starredCount: number
    codeCount: number
  }
}

const emit = defineEmits<{
  openNavigation: []
  openEmail: [payload: { emailId: string; accountId: string }]
  draftFromMarkdown: [payload: { subject: string; bodyText: string }]
}>()

// ── Persistent Workbench AI Review Briefing ──
type WorkbenchBriefingResult = {
  title: string
  emailCount: number
  overview: string
  keyPoints: Array<{ topic: string; summary: string }>
  checklist: Array<{ text: string; owner?: string; due?: string }>
  keyFacts: string[]
  openRisks: string[]
  markdown: string
}

type StoredBriefing = {
  range: 'today' | 'week' | 'month'
  generatedAt: string
  result: WorkbenchBriefingResult
}

const BRIEFING_STORAGE_KEY = 'koi:workbench-ai-briefing'

function loadStoredBriefing(): StoredBriefing | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(BRIEFING_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredBriefing
    return parsed?.result ? parsed : null
  } catch {
    return null
  }
}

const storedBriefing = ref<StoredBriefing | null>(loadStoredBriefing())
const showBriefingPanel = ref(Boolean(storedBriefing.value))
const briefingCollapsed = ref(false)
const briefingRange = ref<'today' | 'week' | 'month'>(storedBriefing.value?.range ?? 'week')
const briefingFocus = ref('')
const briefingLoading = ref(false)
const briefingError = ref('')
const briefingCopied = ref(false)
const importedChecklistIndexes = ref<Set<number>>(new Set())

async function runWorkbenchBriefing() {
  briefingLoading.value = true
  briefingError.value = ''
  briefingCollapsed.value = false
  showBriefingPanel.value = true
  importedChecklistIndexes.value = new Set()
  try {
    const res = await $fetch<{ result: WorkbenchBriefingResult }>('/api/ai/digest', {
      method: 'POST',
      body: {
        range: briefingRange.value,
        focus: briefingFocus.value.trim() || undefined,
      },
    })
    const next: StoredBriefing = {
      range: briefingRange.value,
      generatedAt: new Date().toISOString(),
      result: res.result,
    }
    storedBriefing.value = next
    try {
      localStorage.setItem(BRIEFING_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore storage errors
    }
    showToast('AI 工作回顾已生成并保存至工作台', { type: 'success' })
  } catch (error) {
    briefingError.value = getErrorMessage(error) || '生成 AI 工作回顾失败'
  } finally {
    briefingLoading.value = false
  }
}

function clearStoredBriefing() {
  storedBriefing.value = null
  briefingError.value = ''
  showBriefingPanel.value = false
  try {
    localStorage.removeItem(BRIEFING_STORAGE_KEY)
  } catch {
    // ignore
  }
}

async function copyBriefingMarkdown() {
  const md = storedBriefing.value?.result?.markdown
  if (!md) return
  try {
    await navigator.clipboard.writeText(md)
    briefingCopied.value = true
    showToast('已复制 Markdown 回顾', { type: 'success' })
    setTimeout(() => { briefingCopied.value = false }, 1800)
  } catch {
    showToast('复制失败，请检查剪贴板权限', { type: 'error' })
  }
}

function sendBriefingAsDraft() {
  const res = storedBriefing.value?.result
  if (!res) return
  emit('draftFromMarkdown', {
    subject: res.title || 'AI 工作回顾',
    bodyText: res.markdown,
  })
}

async function importChecklistItemToTasks(item: { text: string; owner?: string; due?: string }, index: number) {
  const title = item.owner ? `${item.text}（${item.owner}）` : item.text
  try {
    const task = await createMailTask({
      title,
      dueAt: item.due && Number.isFinite(new Date(item.due).getTime()) ? new Date(item.due).toISOString() : undefined,
      notes: '来自工作台 AI 回顾',
    })
    allTasks.value = [task, ...allTasks.value]
    const next = new Set(importedChecklistIndexes.value)
    next.add(index)
    importedChecklistIndexes.value = next
    showToast('已转入工作台待办清单', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '转入待办失败', { type: 'error' })
  }
}

function briefingRangeLabel(r: 'today' | 'week' | 'month') {
  if (r === 'today') return '今日'
  if (r === 'month') return '近 30 天'
  return '近 7 天'
}

const data = ref<TodayResponse>({
  verificationCodes: [],
  newEmails: [],
  todayEmails: [],
  starredEmails: [],
  dueSnoozedEmails: [],
  pendingFollowUps: [],
  stats: { newCount: 0, todayCount: 0, unreadTodayCount: 0, starredCount: 0, codeCount: 0 },
})
const allTasks = ref<MailTaskItem[]>([])
useTaskRefresh(rows => { allTasks.value = rows })
const allEvents = ref<MailEventItem[]>([])
const isLoading = ref(true)
const copiedEmailId = ref<string | null>(null)
const activeTab = ref<'new' | 'today' | 'starred'>('new')
const todoScope = ref<'selected_day' | 'all_open' | 'done'>('selected_day')

// Calendar state
function toDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function isoToDateKey(iso?: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return null
  return toDateKey(d)
}

function isoToLocalInput(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const todayKey = toDateKey(new Date())
const calendarCursor = ref(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
const selectedDateKey = ref(todayKey)

const calendarMonthLabel = computed(() => {
  const y = calendarCursor.value.getFullYear()
  const m = calendarCursor.value.getMonth() + 1
  return `${y} 年 ${m} 月`
})

function prevMonth() {
  calendarCursor.value = new Date(calendarCursor.value.getFullYear(), calendarCursor.value.getMonth() - 1, 1)
}

function nextMonth() {
  calendarCursor.value = new Date(calendarCursor.value.getFullYear(), calendarCursor.value.getMonth() + 1, 1)
}

function jumpToToday() {
  const now = new Date()
  calendarCursor.value = new Date(now.getFullYear(), now.getMonth(), 1)
  selectedDateKey.value = toDateKey(now)
  todoScope.value = 'selected_day'
}

const eventCountByDay = computed(() => {
  const map = new Map<string, number>()
  for (const ev of allEvents.value) {
    const key = isoToDateKey(ev.startAt)
    if (key) map.set(key, (map.get(key) ?? 0) + 1)
  }
  return map
})

const pendingTaskCountByDay = computed(() => {
  const map = new Map<string, number>()
  for (const task of allTasks.value) {
    if (task.status === 'done') continue
    const key = isoToDateKey(task.dueAt)
    if (key) map.set(key, (map.get(key) ?? 0) + 1)
  }
  return map
})

const calendarDays = computed(() => {
  const year = calendarCursor.value.getFullYear()
  const month = calendarCursor.value.getMonth()
  const firstDay = new Date(year, month, 1)
  // Monday-first offset (0 = Mon ... 6 = Sun)
  const startOffset = (firstDay.getDay() + 6) % 7
  const startDate = new Date(year, month, 1 - startOffset)
  const cells: Array<{
    key: string
    dayNum: number
    inMonth: boolean
    isToday: boolean
    eventCount: number
    taskCount: number
  }> = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i)
    const key = toDateKey(d)
    cells.push({
      key,
      dayNum: d.getDate(),
      inMonth: d.getMonth() === month,
      isToday: key === todayKey,
      eventCount: eventCountByDay.value.get(key) ?? 0,
      taskCount: pendingTaskCountByDay.value.get(key) ?? 0,
    })
  }
  return cells
})

const selectedDayEvents = computed(() =>
  allEvents.value
    .filter((ev) => isoToDateKey(ev.startAt) === selectedDateKey.value)
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
)

const displayedTasks = computed(() => {
  if (todoScope.value === 'selected_day') {
    return allTasks.value.filter((t) => isoToDateKey(t.dueAt) === selectedDateKey.value)
  }
  if (todoScope.value === 'done') {
    return allTasks.value.filter((t) => t.status === 'done')
  }
  return allTasks.value.filter((t) => t.status !== 'done')
})

const pendingTaskTotal = computed(() => allTasks.value.filter((t) => t.status !== 'done').length)

const newTaskTitle = ref('')
const creatingTask = ref(false)

async function addTask() {
  const title = newTaskTitle.value.trim()
  if (!title || creatingTask.value) return
  creatingTask.value = true
  try {
    const task = await createMailTask({ title })
    allTasks.value.unshift(task)
    newTaskTitle.value = ''
    todoScope.value = 'all_open'
    showToast('已添加到全部待办', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '添加待办失败', { type: 'error' })
  } finally {
    creatingTask.value = false
  }
}

// Inline edit states for tasks & events
const editingTaskId = ref<string | null>(null)
const editTaskTitle = ref('')
const editTaskDueAt = ref('')

function startEditTask(task: MailTaskItem) {
  editingTaskId.value = task.id
  editTaskTitle.value = task.title
  editTaskDueAt.value = isoToLocalInput(task.dueAt)
}

async function saveEditTask(task: MailTaskItem) {
  const title = editTaskTitle.value.trim()
  if (!title) {
    showToast('待办标题不能为空', { type: 'error' })
    return
  }
  try {
    const updated = await updateMailTask(task.id, {
      title,
      dueAt: editTaskDueAt.value ? new Date(editTaskDueAt.value).toISOString() : null,
    })
    allTasks.value = allTasks.value.map((t) => (t.id === task.id ? updated : t))
    editingTaskId.value = null
    showToast('待办已更新', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '更新待办失败', { type: 'error' })
  }
}

async function toggleTaskStatus(task: MailTaskItem) {
  const nextStatus = task.status === 'done' ? 'pending' : 'done'
  try {
    await updateMailTask(task.id, { status: nextStatus })
    task.status = nextStatus
    showToast(nextStatus === 'done' ? '待办已完成' : '已重新打开待办', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '更新状态失败', { type: 'error' })
  }
}

async function deleteTask(id: string) {
  try {
    await deleteMailTask(id)
    allTasks.value = allTasks.value.filter((t) => t.id !== id)
    showToast('待办已删除', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '删除待办失败', { type: 'error' })
  }
}

const editingEventId = ref<string | null>(null)
const editEventTitle = ref('')
const editEventStartAt = ref('')
const editEventLocation = ref('')

function startEditEvent(ev: MailEventItem) {
  editingEventId.value = ev.id
  editEventTitle.value = ev.title
  editEventStartAt.value = isoToLocalInput(ev.startAt)
  editEventLocation.value = ev.location ?? ''
}

async function saveEditEvent(ev: MailEventItem) {
  const title = editEventTitle.value.trim()
  if (!title || !editEventStartAt.value) {
    showToast('日程标题与开始时间不能为空', { type: 'error' })
    return
  }
  try {
    const res = await $fetch<{ event: MailEventItem }>(`/api/events/${ev.id}`, {
      method: 'PATCH',
      body: {
        title,
        startAt: new Date(editEventStartAt.value).toISOString(),
        location: editEventLocation.value.trim(),
      },
    })
    allEvents.value = allEvents.value.map((e) => (e.id === ev.id ? { ...e, ...res.event } : e))
    editingEventId.value = null
    showToast('日程已更新', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '更新日程失败', { type: 'error' })
  }
}

async function deleteEvent(id: string) {
  try {
    await $fetch(`/api/events/${id}`, { method: 'DELETE' })
    allEvents.value = allEvents.value.filter((e) => e.id !== id)
    showToast('日程已删除', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '删除日程失败', { type: 'error' })
  }
}

async function dismissFollowUp(id: string) {
  await $fetch(`/api/follow-ups/${id}/dismiss`, { method: 'POST' }).catch(() => undefined)
  data.value.pendingFollowUps = (data.value.pendingFollowUps || []).filter((item) => item.id !== id)
  showToast('已忽略该跟进提醒')
}

async function loadToday() {
  isLoading.value = true
  try {
    const [todayRes, teRes] = await Promise.all([
      $fetch<TodayResponse>('/api/today'),
      $fetch<{ tasks: MailTaskItem[]; events: MailEventItem[] }>('/api/tasks-events').catch(() => ({ tasks: [], events: [] })),
    ])
    data.value = {
      verificationCodes: todayRes.verificationCodes || [],
      newEmails: todayRes.newEmails || [],
      todayEmails: todayRes.todayEmails || [],
      starredEmails: todayRes.starredEmails || [],
      dueSnoozedEmails: todayRes.dueSnoozedEmails || [],
      pendingFollowUps: todayRes.pendingFollowUps || [],
      stats: {
        newCount: 0,
        todayCount: 0,
        unreadTodayCount: 0,
        starredCount: 0,
        codeCount: 0,
        ...(todayRes.stats || {}),
      },
    }
    allTasks.value = teRes.tasks || []
    allEvents.value = teRes.events || []
  } finally {
    isLoading.value = false
  }
}

async function copyCode(item: VerificationCodeItem, deleteAfter = false) {
  try {
    await navigator.clipboard.writeText(item.code)
    copiedEmailId.value = item.emailId
    setTimeout(() => {
      if (copiedEmailId.value === item.emailId) copiedEmailId.value = null
    }, 1800)

    if (deleteAfter) {
      await $fetch(`/api/emails/${item.emailId}`, {
        method: 'PATCH',
        body: { isDeleted: true, isRead: true },
      })
      data.value.verificationCodes = data.value.verificationCodes.filter((c) => c.emailId !== item.emailId)
      data.value.newEmails = data.value.newEmails.filter((e) => e.id !== item.emailId)
      data.value.todayEmails = data.value.todayEmails.filter((e) => e.id !== item.emailId)
      data.value.stats.codeCount = data.value.verificationCodes.length
      data.value.stats.newCount = data.value.newEmails.length
      showToast(`已复制验证码 ${item.code} 并删除原邮件`, { type: 'success' })
    } else {
      showToast(`已复制验证码 ${item.code}`, { type: 'success' })
    }
  } catch {
    showToast('复制失败，请检查剪贴板权限', { type: 'error' })
  }
}

function formatEventTime(iso: string) {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return iso
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

const greetingText = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
})

const todayDateText = computed(() => new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'long',
}).format(new Date()))

const activeList = computed(() => {
  if (activeTab.value === 'new') return data.value.newEmails
  if (activeTab.value === 'today') return data.value.todayEmails
  return data.value.starredEmails
})

onMounted(() => {
  void loadToday()
})
</script>

<template>
  <section class="koi-sheet flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:rounded-2xl">
    <header class="flex shrink-0 items-center justify-between gap-3 border-b border-border/60 px-4 py-3.5 lg:px-6">
      <div class="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:hidden"
          aria-label="打开导航"
          @click="emit('openNavigation')"
        >
          <Menu class="size-[18px]" />
        </button>
        <Sunrise class="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div class="min-w-0">
          <h2 class="truncate text-[15px] font-semibold tracking-tight text-foreground">{{ greetingText }}</h2>
          <p class="truncate text-[11.5px] text-muted-foreground">{{ todayDateText }}</p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
          @click="showBriefingPanel = !showBriefingPanel; if (showBriefingPanel) briefingCollapsed = false"
        >
          <Sparkles class="size-3.5" />
          <span>AI 回顾</span>
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/70 bg-[var(--koi-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          :disabled="isLoading"
          @click="loadToday"
        >
          <RefreshCw class="size-3.5" :class="isLoading ? 'animate-spin' : ''" />
          <span>刷新</span>
        </button>
      </div>
    </header>

    <div class="flex-1 overflow-y-auto px-4 py-4 lg:px-6">
      <div v-if="isLoading" class="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="size-4 animate-spin" />
        <span>正在汇总工作台动态...</span>
      </div>

      <div v-else class="mx-auto flex max-w-5xl flex-col gap-5">
        <!-- Quick Stats -->
        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div class="koi-inset-group rounded-xl p-3">
            <div class="text-[11px] text-muted-foreground">新邮件</div>
            <div class="mt-1 text-xl font-semibold tabular-nums text-foreground">{{ data.stats.newCount }}</div>
          </div>
          <div class="koi-inset-group rounded-xl p-3">
            <div class="text-[11px] text-muted-foreground">未完成待办</div>
            <div class="mt-1 text-xl font-semibold tabular-nums text-foreground">{{ pendingTaskTotal }}</div>
          </div>
          <div class="koi-inset-group rounded-xl p-3">
            <div class="text-[11px] text-muted-foreground">邮件日程</div>
            <div class="mt-1 text-xl font-semibold tabular-nums text-foreground">{{ allEvents.length }}</div>
          </div>
          <div class="koi-inset-group rounded-xl p-3">
            <div class="text-[11px] text-muted-foreground">近 1 小时验证码</div>
            <div class="mt-1 text-xl font-semibold tabular-nums text-foreground">{{ data.stats.codeCount }}</div>
          </div>
        </div>

        <!-- Persistent AI Work Review Briefing Card -->
        <div
          v-if="showBriefingPanel"
          class="koi-inset-group overflow-hidden rounded-2xl border border-amber-500/20"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-amber-500/[0.04] px-3.5 py-2.5">
            <div class="flex min-w-0 items-center gap-2">
              <Sparkles class="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span class="truncate text-xs font-semibold text-foreground">
                AI 工作回顾
                <span v-if="storedBriefing" class="ml-1 font-normal text-muted-foreground">
                  · {{ briefingRangeLabel(storedBriefing.range) }}（{{ storedBriefing.result.emailCount }} 封 · {{ formatEmailDate(storedBriefing.generatedAt) }}）
                </span>
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <template v-if="storedBriefing">
                <button
                  type="button"
                  class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  @click="copyBriefingMarkdown"
                >
                  <Check v-if="briefingCopied" class="size-3 text-emerald-600" />
                  <Copy v-else class="size-3" />
                  <span class="hidden sm:inline">复制</span>
                </button>
                <button
                  type="button"
                  class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  @click="sendBriefingAsDraft"
                >
                  <PenLine class="size-3" />
                  <span class="hidden sm:inline">转草稿</span>
                </button>
              </template>
              <button
                type="button"
                class="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                @click="briefingCollapsed = !briefingCollapsed"
              >
                <ChevronDown class="size-3.5 transition-transform" :class="briefingCollapsed ? '' : 'rotate-180'" />
              </button>
              <button
                type="button"
                class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                aria-label="关闭回顾卡片"
                @click="storedBriefing ? (showBriefingPanel = false) : clearStoredBriefing()"
              >
                <X class="size-3.5" />
              </button>
            </div>
          </div>

          <div v-if="!briefingCollapsed" class="space-y-3 p-3.5">
            <!-- Controls -->
            <div class="flex flex-wrap items-center gap-2">
              <div class="flex items-center gap-0.5 rounded-lg border border-border/70 bg-[var(--koi-sheet)] p-0.5">
                <button
                  v-for="opt in [{ id: 'today', label: '今日' }, { id: 'week', label: '近 7 天' }, { id: 'month', label: '近 30 天' }] as const"
                  :key="opt.id"
                  type="button"
                  class="h-6 rounded-md px-2 text-[11px] font-medium transition-colors"
                  :class="briefingRange === opt.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
                  @click="briefingRange = opt.id"
                >
                  {{ opt.label }}
                </button>
              </div>
              <input
                v-model="briefingFocus"
                type="text"
                placeholder="可选：聚焦某主题或客户（如：报价、上线）..."
                class="h-7 min-w-[160px] flex-1 rounded-lg border border-border/75 bg-[var(--koi-sheet)] px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/35 focus:outline-none"
                @keydown.enter.prevent="runWorkbenchBriefing"
              >
              <button
                type="button"
                class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                :disabled="briefingLoading"
                @click="runWorkbenchBriefing"
              >
                <Loader2 v-if="briefingLoading" class="size-3.5 animate-spin" />
                <Sparkles v-else class="size-3.5" />
                <span>{{ briefingLoading ? '生成中...' : storedBriefing ? '重新生成' : '生成回顾' }}</span>
              </button>
              <button
                v-if="storedBriefing"
                type="button"
                class="text-[11px] text-muted-foreground hover:text-destructive"
                @click="clearStoredBriefing"
              >
                清空
              </button>
            </div>

            <div v-if="briefingError" class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {{ briefingError }}
            </div>

            <div v-else-if="storedBriefing" class="space-y-3 text-xs">
              <div class="rounded-xl bg-[var(--koi-sheet)] p-3 leading-relaxed text-foreground/95">
                {{ storedBriefing.result.overview }}
              </div>

              <div v-if="storedBriefing.result.openRisks?.length" class="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3">
                <div class="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
                  <AlertTriangle class="size-3.5" />
                  <span>风险与待跟进</span>
                </div>
                <ul class="space-y-1 text-foreground/90">
                  <li v-for="(risk, idx) in storedBriefing.result.openRisks" :key="idx">• {{ risk }}</li>
                </ul>
              </div>

              <div class="grid gap-3 md:grid-cols-2">
                <div v-if="storedBriefing.result.keyPoints?.length" class="rounded-xl bg-[var(--koi-sheet)] p-3">
                  <div class="mb-1.5 font-semibold text-foreground">关键进展</div>
                  <div class="space-y-2">
                    <div v-for="(pt, idx) in storedBriefing.result.keyPoints" :key="idx">
                      <div class="font-medium text-foreground">{{ pt.topic }}</div>
                      <div class="text-[11.5px] leading-relaxed text-muted-foreground">{{ pt.summary }}</div>
                    </div>
                  </div>
                </div>

                <div v-if="storedBriefing.result.checklist?.length" class="rounded-xl bg-[var(--koi-sheet)] p-3">
                  <div class="mb-1.5 font-semibold text-foreground">建议跟进事项</div>
                  <div class="space-y-1.5">
                    <div
                      v-for="(item, idx) in storedBriefing.result.checklist"
                      :key="idx"
                      class="flex items-start justify-between gap-2 rounded-lg bg-[var(--koi-sheet-subtle)] px-2.5 py-1.5"
                    >
                      <div class="min-w-0 flex-1">
                        <div class="text-foreground">{{ item.text }}</div>
                        <div v-if="item.owner || item.due" class="mt-0.5 text-[10.5px] text-muted-foreground">
                          <span v-if="item.owner">{{ item.owner }}</span>
                          <span v-if="item.owner && item.due"> · </span>
                          <span v-if="item.due">{{ item.due }}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border/75 bg-[var(--koi-sheet)] px-2 text-[10.5px] font-medium text-foreground transition-colors hover:bg-black/[0.05] disabled:opacity-50 dark:hover:bg-white/[0.08]"
                        :disabled="importedChecklistIndexes.has(idx)"
                        @click="importChecklistItemToTasks(item, idx)"
                      >
                        <Check v-if="importedChecklistIndexes.has(idx)" class="size-3 text-emerald-600" />
                        <Plus v-else class="size-3" />
                        <span>{{ importedChecklistIndexes.has(idx) ? '已转入' : '转入待办' }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Verification Codes Strip -->
        <div v-if="data.verificationCodes.length" class="grid gap-2.5">
          <div class="flex items-center gap-1.5 px-1 text-xs font-semibold text-foreground">
            <KeyRound class="size-3.5 text-amber-600 dark:text-amber-400" />
            <span>刚刚收到的验证码</span>
          </div>
          <div class="grid gap-2.5 sm:grid-cols-2">
            <div
              v-for="item in data.verificationCodes"
              :key="item.emailId"
              class="flex flex-col justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="truncate text-xs font-medium text-foreground">
                    {{ item.fromName || item.fromAddress }}
                  </div>
                  <div class="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {{ item.subject }}
                  </div>
                </div>
                <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {{ formatEmailDate(item.date) }}
                </span>
              </div>

              <div class="flex items-center justify-between gap-2">
                <span class="select-all font-mono text-2xl font-bold tracking-[0.18em] text-foreground">
                  {{ item.code }}
                </span>
                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    class="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                    @click="copyCode(item, false)"
                  >
                    <Check v-if="copiedEmailId === item.emailId" class="size-3.5" />
                    <Copy v-else class="size-3.5" />
                    <span>复制</span>
                  </button>
                  <AppTooltip content="复制后删除此验证码邮件">
                    <button
                      type="button"
                      class="inline-flex h-8 items-center gap-1 rounded-lg border border-border/80 bg-[var(--koi-sheet)] px-2 text-xs text-muted-foreground transition-colors hover:text-destructive"
                      @click="copyCode(item, true)"
                    >
                      <Trash2 class="size-3.5" />
                      <span class="hidden sm:inline">并删除</span>
                    </button>
                  </AppTooltip>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Calendar + Email-Sourced Tasks & Events Panel -->
        <div class="grid gap-3.5 lg:grid-cols-[296px_minmax(0,1fr)]">
          <!-- Interactive Month Calendar -->
          <div class="koi-inset-group flex flex-col gap-3 rounded-2xl p-3.5">
            <div class="flex items-center justify-between">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Calendar class="size-3.5 text-amber-600 dark:text-amber-400" />
                <span>{{ calendarMonthLabel }}</span>
              </span>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  class="rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  @click="jumpToToday"
                >
                  今天
                </button>
                <button
                  type="button"
                  class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  aria-label="上个月"
                  @click="prevMonth"
                >
                  <ChevronLeft class="size-3.5" />
                </button>
                <button
                  type="button"
                  class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  aria-label="下个月"
                  @click="nextMonth"
                >
                  <ChevronRight class="size-3.5" />
                </button>
              </div>
            </div>

            <div class="grid grid-cols-7 gap-1 text-center text-[10.5px] font-medium text-muted-foreground">
              <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
            </div>

            <div class="grid grid-cols-7 gap-1">
              <button
                v-for="cell in calendarDays"
                :key="cell.key"
                type="button"
                class="relative flex h-9 flex-col items-center justify-center rounded-lg text-xs transition-colors"
                :class="[
                  selectedDateKey === cell.key
                    ? 'bg-zinc-900 font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : cell.isToday
                      ? 'border border-foreground/30 bg-[var(--koi-sheet)] font-semibold text-foreground'
                      : cell.inMonth
                        ? 'text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                        : 'text-muted-foreground/45 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]',
                ]"
                @click="selectedDateKey = cell.key; todoScope = 'selected_day'"
              >
                <span class="tabular-nums leading-none">{{ cell.dayNum }}</span>
                <span v-if="cell.eventCount || cell.taskCount" class="mt-1 flex items-center gap-0.5">
                  <span
                    v-if="cell.eventCount"
                    class="size-1 rounded-full"
                    :class="selectedDateKey === cell.key ? 'bg-amber-300 dark:bg-amber-600' : 'bg-amber-500'"
                  />
                  <span
                    v-if="cell.taskCount"
                    class="size-1 rounded-full"
                    :class="selectedDateKey === cell.key ? 'bg-white/80 dark:bg-zinc-900/70' : 'bg-zinc-500 dark:bg-zinc-400'"
                  />
                </span>
              </button>
            </div>

            <div class="flex items-center justify-between border-t border-border/60 pt-2 text-[10.5px] text-muted-foreground">
              <span class="inline-flex items-center gap-1"><span class="size-1.5 rounded-full bg-amber-500" /> 日程</span>
              <span class="inline-flex items-center gap-1"><span class="size-1.5 rounded-full bg-zinc-500" /> 到期待办</span>
              <span>仅来自邮件提取</span>
            </div>
          </div>

          <!-- Selected Day Events + Tasks (Read/Edit/Delete/Complete, No Manual Create) -->
          <div class="koi-inset-group flex min-w-0 flex-col gap-3 rounded-2xl p-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
              <div class="flex items-center gap-2 text-xs font-semibold text-foreground">
                <ListTodo class="size-3.5 text-muted-foreground" />
                <span>{{ selectedDateKey }} 日程与待办</span>
              </div>
              <div class="flex items-center gap-1 rounded-lg bg-black/[0.04] p-0.5 text-[11px] dark:bg-white/[0.06]">
                <button
                  type="button"
                  class="rounded-md px-2 py-0.5 transition-colors"
                  :class="todoScope === 'selected_day' ? 'bg-[var(--koi-sheet)] font-medium text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                  @click="todoScope = 'selected_day'"
                >
                  当日
                </button>
                <button
                  type="button"
                  class="rounded-md px-2 py-0.5 transition-colors"
                  :class="todoScope === 'all_open' ? 'bg-[var(--koi-sheet)] font-medium text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                  @click="todoScope = 'all_open'"
                >
                  全部待办 ({{ pendingTaskTotal }})
                </button>
                <button
                  type="button"
                  class="rounded-md px-2 py-0.5 transition-colors"
                  :class="todoScope === 'done' ? 'bg-[var(--koi-sheet)] font-medium text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                  @click="todoScope = 'done'"
                >
                  已完成
                </button>
              </div>
            </div>

            <!-- Selected Day Events -->
            <div v-if="selectedDayEvents.length" class="space-y-1.5">
              <div class="text-[11px] font-medium text-muted-foreground">当日日程 ({{ selectedDayEvents.length }})</div>
              <div
                v-for="ev in selectedDayEvents"
                :key="ev.id"
                class="rounded-xl border border-amber-500/20 bg-[var(--koi-sheet)] p-2.5 text-xs"
              >
                <div v-if="editingEventId === ev.id" class="space-y-2">
                  <input
                    v-model="editEventTitle"
                    type="text"
                    class="h-7 w-full rounded-lg border border-border/80 bg-[var(--koi-sheet-subtle)] px-2 text-xs text-foreground"
                    placeholder="日程标题"
                  >
                  <div class="grid grid-cols-2 gap-1.5">
                    <input
                      v-model="editEventStartAt"
                      type="datetime-local"
                      class="h-7 rounded-lg border border-border/80 bg-[var(--koi-sheet-subtle)] px-2 text-[11px] text-foreground"
                    >
                    <input
                      v-model="editEventLocation"
                      type="text"
                      class="h-7 rounded-lg border border-border/80 bg-[var(--koi-sheet-subtle)] px-2 text-[11px] text-foreground"
                      placeholder="地点（可选）"
                    >
                  </div>
                  <div class="flex justify-end gap-1.5">
                    <button type="button" class="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground" @click="editingEventId = null">取消</button>
                    <button type="button" class="rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-900" @click="saveEditEvent(ev)">保存</button>
                  </div>
                </div>
                <div v-else class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 font-medium text-foreground">
                      <Calendar class="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span class="truncate">{{ ev.title }}</span>
                      <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">{{ formatEventTime(ev.startAt) }}</span>
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span v-if="ev.location" class="inline-flex items-center gap-1">
                        <MapPin class="size-3" />{{ ev.location }}
                      </span>
                      <a
                        v-if="ev.meetingUrl"
                        :href="ev.meetingUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-1 text-foreground underline"
                      >
                        <Video class="size-3" />会议链接
                      </a>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <AppTooltip v-if="ev.sourceEmailId" content="查看来源邮件">
                      <button
                        type="button"
                        class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                        @click="emit('openEmail', { emailId: ev.sourceEmailId!, accountId: '' })"
                      >
                        <ExternalLink class="size-3" />
                      </button>
                    </AppTooltip>
                    <AppTooltip content="导出 .ics 日历文件">
                      <a
                        :href="`/api/events/${ev.id}/ics`"
                        download
                        class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                      >
                        <Download class="size-3" />
                      </a>
                    </AppTooltip>
                    <AppTooltip content="编辑日程">
                      <button
                        type="button"
                        class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                        @click="startEditEvent(ev)"
                      >
                        <Pencil class="size-3" />
                      </button>
                    </AppTooltip>
                    <AppTooltip content="删除日程">
                      <button
                        type="button"
                        class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-destructive dark:hover:bg-white/[0.08]"
                        @click="deleteEvent(ev.id)"
                      >
                        <Trash2 class="size-3" />
                      </button>
                    </AppTooltip>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tasks List -->
            <div class="space-y-1.5">
              <div class="text-[11px] font-medium text-muted-foreground">
                {{ todoScope === 'selected_day' ? '当日截止待办' : todoScope === 'done' ? '已完成待办' : '全部未完成待办' }} ({{ displayedTasks.length }})
              </div>

              <form v-if="todoScope !== 'done'" class="flex items-center gap-1.5" @submit.prevent="addTask">
                <input
                  v-model="newTaskTitle"
                  :disabled="creatingTask"
                  maxlength="300"
                  aria-label="新建待办"
                  placeholder="添加到全部待办，回车保存"
                  class="h-8 min-w-0 flex-1 rounded-lg border border-border/80 bg-[var(--koi-sheet-subtle)] px-2 text-xs text-foreground"
                >
                <button type="submit" aria-label="添加待办" :disabled="creatingTask || !newTaskTitle.trim()" class="inline-flex size-8 items-center justify-center rounded-lg bg-zinc-900 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
                  <Loader2 v-if="creatingTask" class="size-4 animate-spin" />
                  <Plus v-else class="size-4" />
                </button>
              </form>

              <div v-if="!displayedTasks.length && !selectedDayEvents.length" class="flex h-28 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border/70 px-4 text-center text-xs text-muted-foreground">
                <span>{{ todoScope === 'selected_day' ? `${selectedDateKey} 暂无来自邮件的日程或待办` : '暂无邮件待办' }}</span>
                <span class="text-[11px] opacity-75">可在任意邮件详情页点击「提取事项」或开启客户自动提取</span>
              </div>

              <div
                v-for="task in displayedTasks"
                :key="task.id"
                class="rounded-xl border border-border/65 bg-[var(--koi-sheet)] px-2.5 py-2 text-xs"
              >
                <div v-if="editingTaskId === task.id" class="space-y-2">
                  <input
                    v-model="editTaskTitle"
                    type="text"
                    class="h-7 w-full rounded-lg border border-border/80 bg-[var(--koi-sheet-subtle)] px-2 text-xs text-foreground"
                    placeholder="待办内容"
                  >
                  <div class="flex items-center justify-between gap-2">
                    <input
                      v-model="editTaskDueAt"
                      type="datetime-local"
                      class="h-7 flex-1 rounded-lg border border-border/80 bg-[var(--koi-sheet-subtle)] px-2 text-[11px] text-foreground"
                    >
                    <div class="flex items-center gap-1">
                      <button type="button" class="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground" @click="editingTaskId = null">取消</button>
                      <button type="button" class="rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-900" @click="saveEditTask(task)">保存</button>
                    </div>
                  </div>
                </div>
                <div v-else class="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    class="flex min-w-0 flex-1 items-center gap-2 text-left"
                    @click="toggleTaskStatus(task)"
                  >
                    <CheckCircle2 v-if="task.status === 'done'" class="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <Circle v-else class="size-3.5 shrink-0 text-muted-foreground" />
                    <span
                      class="truncate"
                      :class="task.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground'"
                    >
                      {{ task.title }}
                    </span>
                  </button>
                  <div class="flex shrink-0 items-center gap-1">
                    <span v-if="task.dueAt" class="mr-1 text-[10.5px] tabular-nums text-muted-foreground">
                      {{ formatEmailDate(task.dueAt) }}
                    </span>
                    <AppTooltip v-if="task.sourceEmailId" content="查看来源邮件">
                      <button
                        type="button"
                        class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                        @click="emit('openEmail', { emailId: task.sourceEmailId!, accountId: '' })"
                      >
                        <ExternalLink class="size-3" />
                      </button>
                    </AppTooltip>
                    <AppTooltip content="编辑待办">
                      <button
                        type="button"
                        class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                        aria-label="编辑待办"
                        @click="startEditTask(task)"
                      >
                        <Pencil class="size-3" />
                      </button>
                    </AppTooltip>
                    <AppTooltip content="删除待办">
                      <button
                        type="button"
                        class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-destructive dark:hover:bg-white/[0.08]"
                        aria-label="删除待办"
                        @click="deleteTask(task.id)"
                      >
                        <Trash2 class="size-3" />
                      </button>
                    </AppTooltip>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Due Snoozed & Follow-up Reminders -->
        <div
          v-if="data.dueSnoozedEmails?.length || data.pendingFollowUps?.length"
          class="koi-inset-group flex flex-col gap-2.5 rounded-2xl p-3.5"
        >
          <div class="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <BellRing class="size-3.5 text-amber-600 dark:text-amber-400" />
            <span>到期提醒与等待回复</span>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <button
              v-for="item in (data.dueSnoozedEmails || []).slice(0, 6)"
              :key="item.id"
              type="button"
              class="flex w-full items-center justify-between gap-2 rounded-lg bg-[var(--koi-sheet)] px-2.5 py-2 text-left text-xs hover:opacity-85"
              @click="emit('openEmail', { emailId: item.id, accountId: item.accountId })"
            >
              <span class="inline-flex min-w-0 items-center gap-1.5 text-foreground">
                <Clock class="size-3.5 shrink-0 text-muted-foreground" />
                <span class="truncate">{{ item.subject || '(无主题)' }}</span>
              </span>
              <span class="shrink-0 text-[10.5px] text-muted-foreground">稍后提醒</span>
            </button>
            <div
              v-for="fu in (data.pendingFollowUps || []).slice(0, 6)"
              :key="fu.id"
              class="flex items-center justify-between gap-2 rounded-lg bg-[var(--koi-sheet)] px-2.5 py-2 text-xs"
            >
              <div class="min-w-0 flex-1">
                <div class="truncate font-medium text-foreground">{{ fu.subject || '(无主题)' }}</div>
                <div class="truncate text-[10.5px] text-muted-foreground">等待回复：{{ fu.to }}</div>
              </div>
              <button type="button" class="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.05] hover:text-foreground" aria-label="忽略" @click="dismissFollowUp(fu.id)">
                <X class="size-3" />
              </button>
            </div>
          </div>
        </div>

        <!-- Tabs: New Mail vs Today vs Starred -->
        <div>
          <div class="mb-3 flex flex-wrap items-center gap-2 border-b border-border/60 pb-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
              :class="activeTab === 'new' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]'"
              @click="activeTab = 'new'"
            >
              <MailOpen class="size-3.5" />
              <span>新邮件 ({{ data.newEmails.length }})</span>
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
              :class="activeTab === 'today' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]'"
              @click="activeTab = 'today'"
            >
              <Sunrise class="size-3.5" />
              <span>今日全部 ({{ data.todayEmails.length }})</span>
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
              :class="activeTab === 'starred' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]'"
              @click="activeTab = 'starred'"
            >
              <Star class="size-3.5" />
              <span>星标待关注 ({{ data.starredEmails.length }})</span>
            </button>
          </div>

          <div v-if="!activeList.length" class="flex h-40 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border/70 text-xs text-muted-foreground">
            <span>{{ activeTab === 'new' ? '暂无新邮件' : activeTab === 'today' ? '今天暂时没有邮件' : '暂无星标邮件' }}</span>
          </div>

          <div v-else class="grid gap-1.5">
            <button
              v-for="email in activeList"
              :key="email.id"
              type="button"
              class="flex w-full items-start justify-between gap-3 rounded-xl border border-border/60 bg-[var(--koi-sheet-subtle)]/60 px-3.5 py-3 text-left transition-colors hover:border-foreground/20 hover:bg-[var(--koi-sheet-subtle)]"
              @click="emit('openEmail', { emailId: email.id, accountId: email.accountId })"
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span v-if="!email.isRead" class="size-2 shrink-0 rounded-full bg-foreground" />
                  <span class="truncate text-[13px]" :class="email.isRead ? 'text-muted-foreground' : 'font-semibold text-foreground'">
                    {{ email.fromName || email.fromAddress }}
                  </span>
                  <span class="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                    <span class="size-1.5 rounded-full" :style="{ backgroundColor: resolveAccountColor(email.account) }" />
                    <span>{{ getAccountCardLabel(email.account) }}</span>
                  </span>
                </div>
                <div class="mt-0.5 truncate text-[13px]" :class="email.isRead ? 'text-muted-foreground' : 'font-medium text-foreground'">
                  {{ email.subject || '(无主题)' }}
                </div>
                <p v-if="email.snippet" class="mt-0.5 line-clamp-1 text-xs text-muted-foreground/80">
                  {{ email.snippet }}
                </p>
              </div>
              <div class="flex shrink-0 flex-col items-end gap-1 text-[11px] text-muted-foreground">
                <span class="tabular-nums">{{ formatEmailDate(email.date) }}</span>
                <div class="flex items-center gap-1">
                  <Paperclip v-if="email.hasAttachment" class="size-3" />
                  <Star v-if="email.isFlagged" class="size-3 fill-amber-500 text-amber-500" />
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
