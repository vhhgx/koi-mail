<script setup lang="ts">
import {
  Calendar,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  ExternalLink,
  ListTodo,
  Loader2,
  MapPin,
  Menu,
  Plus,
  Trash2,
  Video,
} from 'lucide-vue-next'
import { formatEmailDate, getErrorMessage } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'

type MailTaskItem = {
  id: string
  title: string
  status: 'pending' | 'done'
  dueAt?: string | null
  priority: 'high' | 'normal' | 'low'
  sourceEmailId?: string | null
  senderEmail?: string | null
  notes?: string | null
  createdAt: string
}

type MailEventItem = {
  id: string
  title: string
  startAt: string
  endAt?: string | null
  location?: string | null
  meetingUrl?: string | null
  attendees: string[]
  sourceEmailId?: string | null
  senderEmail?: string | null
  notes?: string | null
}

const emit = defineEmits<{
  openNavigation: []
  openEmail: [payload: { emailId: string; accountId: string }]
}>()

const activeTab = ref<'tasks' | 'events'>('tasks')
const tasks = ref<MailTaskItem[]>([])
const events = ref<MailEventItem[]>([])
const isLoading = ref(true)

const newTaskTitle = ref('')
const newTaskDue = ref('')
const newTaskPriority = ref<'high' | 'normal' | 'low'>('normal')

const newEventTitle = ref('')
const newEventStart = ref('')
const newEventLocation = ref('')
const newEventUrl = ref('')

async function loadData() {
  isLoading.value = true
  try {
    const res = await $fetch<{ tasks: MailTaskItem[]; events: MailEventItem[] }>('/api/tasks-events')
    tasks.value = res.tasks
    events.value = res.events
  } finally {
    isLoading.value = false
  }
}

async function addTask() {
  if (!newTaskTitle.value.trim()) return
  try {
    await $fetch('/api/tasks', {
      method: 'POST',
      body: {
        title: newTaskTitle.value.trim(),
        dueAt: newTaskDue.value ? new Date(newTaskDue.value).toISOString() : undefined,
        priority: newTaskPriority.value,
      },
    })
    newTaskTitle.value = ''
    newTaskDue.value = ''
    showToast('待办已添加', { type: 'success' })
    await loadData()
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  }
}

async function toggleTask(task: MailTaskItem) {
  const nextStatus = task.status === 'done' ? 'pending' : 'done'
  try {
    await $fetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      body: { status: nextStatus },
    })
    task.status = nextStatus
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  }
}

async function deleteTask(task: MailTaskItem) {
  try {
    await $fetch(`/api/tasks/${task.id}`, { method: 'DELETE' })
    tasks.value = tasks.value.filter((item) => item.id !== task.id)
    showToast('待办已删除', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  }
}

async function addEvent() {
  if (!newEventTitle.value.trim() || !newEventStart.value) {
    showToast('请填写日程标题与开始时间', { type: 'error' })
    return
  }
  try {
    await $fetch('/api/events', {
      method: 'POST',
      body: {
        title: newEventTitle.value.trim(),
        startAt: new Date(newEventStart.value).toISOString(),
        location: newEventLocation.value.trim() || undefined,
        meetingUrl: newEventUrl.value.trim() || undefined,
      },
    })
    newEventTitle.value = ''
    newEventStart.value = ''
    newEventLocation.value = ''
    newEventUrl.value = ''
    showToast('日程已添加', { type: 'success' })
    await loadData()
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  }
}

async function deleteEvent(ev: MailEventItem) {
  try {
    await $fetch(`/api/events/${ev.id}`, { method: 'DELETE' })
    events.value = events.value.filter((item) => item.id !== ev.id)
    showToast('日程已删除', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  }
}

async function copyUrl(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    showToast('已复制会议链接', { type: 'success' })
  } catch {
    showToast('复制失败', { type: 'error' })
  }
}

const pendingTasksCount = computed(() => tasks.value.filter((t) => t.status === 'pending').length)

onMounted(() => {
  void loadData()
})
</script>

<template>
  <section class="lumina-sheet flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:rounded-2xl">
    <header class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3.5 lg:px-6">
      <div class="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:hidden"
          aria-label="打开导航"
          @click="emit('openNavigation')"
        >
          <Menu class="size-[18px]" />
        </button>
        <Calendar class="size-4 shrink-0 text-muted-foreground" />
        <h2 class="truncate text-[15px] font-semibold tracking-tight text-foreground">事项与日程</h2>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors"
          :class="activeTab === 'tasks' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]'"
          @click="activeTab = 'tasks'"
        >
          <ListTodo class="size-3.5" />
          <span>待办清单 ({{ pendingTasksCount }})</span>
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors"
          :class="activeTab === 'events' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]'"
          @click="activeTab = 'events'"
        >
          <Calendar class="size-3.5" />
          <span>日程安排 ({{ events.length }})</span>
        </button>
      </div>
    </header>

    <div class="flex-1 overflow-y-auto px-4 py-4 lg:px-6">
      <div v-if="isLoading" class="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="size-4 animate-spin" />
        <span>正在加载事项与日程...</span>
      </div>

      <!-- Tasks Tab -->
      <div v-else-if="activeTab === 'tasks'" class="mx-auto flex max-w-3xl flex-col gap-4">
        <form class="lumina-inset-group flex flex-wrap items-center gap-2 rounded-2xl p-3" @submit.prevent="addTask">
          <input
            v-model="newTaskTitle"
            type="text"
            class="h-8 min-w-[200px] flex-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="新建待办事项..."
          >
          <input
            v-model="newTaskDue"
            type="datetime-local"
            class="h-8 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground"
          >
          <select v-model="newTaskPriority" class="h-8 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground">
            <option value="high">高优先</option>
            <option value="normal">普通</option>
            <option value="low">低优先</option>
          </select>
          <button
            type="submit"
            class="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground"
          >
            <Plus class="size-3.5" />
            <span>添加</span>
          </button>
        </form>

        <div v-if="!tasks.length" class="flex h-44 items-center justify-center rounded-2xl border border-dashed border-border/70 text-xs text-muted-foreground">
          暂无待办事项，可在邮件详情页点击「提取待办/日程」或直接上方新建
        </div>

        <div v-else class="grid gap-2">
          <div
            v-for="task in tasks"
            :key="task.id"
            class="flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-[var(--lumina-sheet-subtle)]/70 px-3.5 py-3"
          >
            <div class="flex min-w-0 flex-1 items-start gap-2.5">
              <button
                type="button"
                class="mt-0.5 shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                @click="toggleTask(task)"
              >
                <CheckCircle2 v-if="task.status === 'done'" class="size-4 text-emerald-600 dark:text-emerald-400" />
                <Circle v-else class="size-4" />
              </button>
              <div class="min-w-0 flex-1">
                <div class="text-[13px] font-medium" :class="task.status === 'done' ? 'line-through text-muted-foreground' : 'text-foreground'">
                  {{ task.title }}
                </div>
                <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span v-if="task.priority === 'high'" class="rounded bg-red-500/15 px-1.5 py-0.5 font-medium text-red-600 dark:text-red-400">高优先</span>
                  <span v-if="task.dueAt">截止：{{ formatEmailDate(task.dueAt) }}</span>
                  <span v-if="task.senderEmail">来自：{{ task.senderEmail }}</span>
                </div>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <AppTooltip v-if="task.sourceEmailId" content="查看来源邮件">
                <button
                  type="button"
                  class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  @click="emit('openEmail', { emailId: task.sourceEmailId!, accountId: '' })"
                >
                  <ExternalLink class="size-3.5" />
                </button>
              </AppTooltip>
              <button
                type="button"
                class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-destructive"
                @click="deleteTask(task)"
              >
                <Trash2 class="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Events Tab -->
      <div v-else class="mx-auto flex max-w-3xl flex-col gap-4">
        <form class="lumina-inset-group grid gap-2.5 rounded-2xl p-3 sm:grid-cols-2" @submit.prevent="addEvent">
          <input
            v-model="newEventTitle"
            type="text"
            class="h-8 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="日程 / 会议标题"
          >
          <input
            v-model="newEventStart"
            type="datetime-local"
            class="h-8 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground"
          >
          <input
            v-model="newEventLocation"
            type="text"
            class="h-8 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="地点（可选）"
          >
          <div class="flex items-center gap-2">
            <input
              v-model="newEventUrl"
              type="url"
              class="h-8 min-w-0 flex-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
              placeholder="会议链接（可选）"
            >
            <button
              type="submit"
              class="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground"
            >
              <Plus class="size-3.5" />
              <span>添加</span>
            </button>
          </div>
        </form>

        <div v-if="!events.length" class="flex h-44 items-center justify-center rounded-2xl border border-dashed border-border/70 text-xs text-muted-foreground">
          暂无日程安排，支持从邮件自动/手动提取并导出 .ics 导入系统日历
        </div>

        <div v-else class="grid gap-2.5">
          <div
            v-for="ev in events"
            :key="ev.id"
            class="flex flex-col gap-2 rounded-xl border border-border/60 bg-[var(--lumina-sheet-subtle)]/70 p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="min-w-0 flex-1">
              <div class="text-[13.5px] font-semibold text-foreground">{{ ev.title }}</div>
              <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{{ formatEmailDate(ev.startAt) }}</span>
                <span v-if="ev.location" class="inline-flex items-center gap-1">
                  <MapPin class="size-3" />
                  {{ ev.location }}
                </span>
                <span v-if="ev.senderEmail">来自：{{ ev.senderEmail }}</span>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <button
                v-if="ev.meetingUrl"
                type="button"
                class="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground hover:bg-black/[0.03] dark:hover:bg-white/[0.05]"
                @click="copyUrl(ev.meetingUrl!)"
              >
                <Video class="size-3" />
                <Copy class="size-3" />
                <span>会议链接</span>
              </button>
              <a
                :href="`/api/events/${ev.id}/ics`"
                class="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground hover:bg-black/[0.03] dark:hover:bg-white/[0.05]"
              >
                <Download class="size-3" />
                <span>.ics</span>
              </a>
              <AppTooltip v-if="ev.sourceEmailId" content="查看来源邮件">
                <button
                  type="button"
                  class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  @click="emit('openEmail', { emailId: ev.sourceEmailId!, accountId: '' })"
                >
                  <ExternalLink class="size-3.5" />
                </button>
              </AppTooltip>
              <button
                type="button"
                class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-destructive"
                @click="deleteEvent(ev)"
              >
                <Trash2 class="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
