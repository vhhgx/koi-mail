<script setup lang="ts">
import type { ContactItem } from '~/types/mail'

const notice = ref('')
const scopeFilter = ref<'all' | 'personal' | 'shared'>('shared')
const search = ref('')
const form = reactive({
  email: '',
  displayName: '',
  company: '',
  notes: '',
  labelsText: '',
  scope: 'shared' as 'personal' | 'shared',
})

const { data, pending, refresh } = useFetch<{ contacts: ContactItem[] }>('/api/admin/contacts', {
  query: computed(() => ({
    scope: scopeFilter.value,
    q: search.value || undefined,
    take: 100,
  })),
  watch: [scopeFilter, search],
  default: () => ({ contacts: [] }),
})

const contacts = computed(() => data.value?.contacts ?? [])

async function saveContact() {
  notice.value = ''
  try {
    await $fetch('/api/admin/contacts', {
      method: 'POST',
      body: {
        email: form.email,
        displayName: form.displayName,
        company: form.company,
        notes: form.notes,
        labels: splitLabels(form.labelsText),
        scope: form.scope,
      },
    })
    Object.assign(form, {
      email: '',
      displayName: '',
      company: '',
      notes: '',
      labelsText: '',
      scope: 'shared',
    })
    notice.value = '联系人已保存'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function deleteContact(contact: ContactItem) {
  notice.value = ''
  try {
    await $fetch(`/api/contacts/${contact.id}`, { method: 'DELETE' })
    notice.value = '联系人已删除'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function splitLabels(value: string) {
  return value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function scopeLabel(scope: string) {
  return scope === 'shared' ? '共享' : '个人'
}

function getErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: { statusMessage?: string, message?: string } }).data
    return data?.statusMessage || data?.message || '操作失败'
  }
  if (error instanceof Error) return error.message
  return '操作失败'
}
</script>

<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-6xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">联系人</h1>
          <p class="text-sm text-muted-foreground">维护共享联系人，查看用户从历史邮件导入的个人联系人。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as-child variant="outline" class="h-9 rounded-xl"><RouterLink :to="{ name: 'admin-users' }">用户管理</RouterLink></Button>
          <Button as-child variant="outline" class="h-9 rounded-xl"><RouterLink :to="{ name: 'mailbox' }">返回邮件</RouterLink></Button>
        </div>
      </div>

      <div v-if="notice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
        {{ notice }}
      </div>

      <section class="grid gap-4 lg:grid-cols-[360px_1fr]">
        <form class="rounded-xl border border-border bg-background/80 p-4 shadow-sm" @submit.prevent="saveContact">
          <h2 class="mb-3 text-base font-semibold">新增或更新联系人</h2>
          <div class="grid gap-3">
            <Input v-model="form.email" class="rounded-xl" placeholder="邮箱地址" />
            <Input v-model="form.displayName" class="rounded-xl" placeholder="姓名" />
            <Input v-model="form.company" class="rounded-xl" placeholder="公司" />
            <Input v-model="form.labelsText" class="rounded-xl" placeholder="标签，用逗号分隔" />
            <textarea v-model="form.notes" class="min-h-24 rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="备注" />
            <select v-model="form.scope" class="h-10 rounded-xl border border-input bg-background px-3 text-sm">
              <option value="shared">共享联系人</option>
              <option value="personal">管理员个人联系人</option>
            </select>
            <Button class="h-10 rounded-xl" type="submit">保存联系人</Button>
          </div>
        </form>

        <section class="rounded-xl border border-border bg-background/80 p-4 shadow-sm">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-base font-semibold">联系人列表</h2>
            <div class="flex flex-wrap gap-2">
              <Input v-model="search" class="h-9 w-56 rounded-xl" placeholder="搜索联系人" />
              <select v-model="scopeFilter" class="h-9 rounded-xl border border-input bg-background px-3 text-sm">
                <option value="shared">共享</option>
                <option value="personal">个人</option>
                <option value="all">全部</option>
              </select>
            </div>
          </div>

          <div v-if="pending" class="py-10 text-center text-sm text-muted-foreground">加载中</div>
          <div v-else-if="!contacts.length" class="py-10 text-center text-sm text-muted-foreground">暂无联系人</div>
          <div v-else class="divide-y divide-border">
            <div v-for="contact in contacts" :key="contact.id" class="flex flex-wrap items-center justify-between gap-3 py-3">
              <div class="min-w-0">
                <div class="flex min-w-0 flex-wrap items-center gap-2">
                  <span class="font-medium">{{ contact.displayName || contact.email }}</span>
                  <Badge variant="secondary" class="text-[10px]">{{ scopeLabel(contact.scope) }}</Badge>
                  <Badge v-if="contact.source === 'history'" variant="outline" class="text-[10px]">历史导入</Badge>
                </div>
                <div class="mt-1 truncate text-sm text-muted-foreground">{{ contact.email }}</div>
                <div v-if="contact.company || contact.labels.length" class="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
                  <span v-if="contact.company">{{ contact.company }}</span>
                  <span v-for="label in contact.labels" :key="label" class="rounded-full bg-muted px-1.5 py-0.5">{{ label }}</span>
                </div>
              </div>
              <Button variant="ghost" class="h-8 rounded-xl text-xs text-red-600 hover:text-red-700" @click="deleteContact(contact)">
                删除
              </Button>
            </div>
          </div>
        </section>
      </section>
    </main>
  </div>
</template>
