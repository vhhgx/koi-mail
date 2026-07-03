<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import RichTextEditor from '~/components/compose/RichTextEditor.vue'
import type { AccountsResponse, MailSignatureItem, MailTemplateItem, SignaturesResponse, TemplatesResponse } from '~/types/mail'

const notice = ref('')
const signatureForm = reactive({
  name: '',
  accountId: '',
  contentText: '',
  contentHtml: '',
  isDefault: true,
})
const templateForm = reactive({
  name: '',
  category: '',
  subject: '',
  bodyText: '',
  bodyHtml: '',
})

const [
  { data: accountsData },
  { data: signaturesData, refresh: refreshSignatures },
  { data: templatesData, refresh: refreshTemplates },
] = await Promise.all([
  useFetch<AccountsResponse>('/api/accounts', { default: () => ({ accounts: [] }) }),
  useFetch<SignaturesResponse>('/api/signatures', { default: () => ({ signatures: [] }) }),
  useFetch<TemplatesResponse>('/api/templates', { default: () => ({ templates: [] }) }),
])

const accounts = computed(() => accountsData.value?.accounts ?? [])
const signatures = computed(() => signaturesData.value?.signatures ?? [])
const templates = computed(() => templatesData.value?.templates ?? [])

async function createSignature() {
  notice.value = ''
  try {
    await $fetch('/api/signatures', {
      method: 'POST',
      body: {
        name: signatureForm.name,
        accountId: signatureForm.accountId || null,
        contentText: signatureForm.contentText,
        contentHtml: signatureForm.contentHtml,
        isDefault: signatureForm.isDefault,
      },
    })
    Object.assign(signatureForm, { name: '', accountId: '', contentText: '', contentHtml: '', isDefault: true })
    notice.value = '签名已保存'
    await refreshSignatures()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function deleteSignature(signature: MailSignatureItem) {
  notice.value = ''
  try {
    await $fetch(`/api/signatures/${signature.id}`, { method: 'DELETE' })
    notice.value = '签名已删除'
    await refreshSignatures()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function createTemplate() {
  notice.value = ''
  try {
    await $fetch('/api/templates', {
      method: 'POST',
      body: {
        name: templateForm.name,
        category: templateForm.category,
        subject: templateForm.subject,
        bodyText: templateForm.bodyText,
        bodyHtml: templateForm.bodyHtml,
      },
    })
    Object.assign(templateForm, { name: '', category: '', subject: '', bodyText: '', bodyHtml: '' })
    notice.value = '模板已保存'
    await refreshTemplates()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function deleteTemplate(template: MailTemplateItem) {
  notice.value = ''
  try {
    await $fetch(`/api/templates/${template.id}`, { method: 'DELETE' })
    notice.value = '模板已删除'
    await refreshTemplates()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function accountLabel(accountId?: string | null) {
  if (!accountId) return '全局'
  return accounts.value.find((account) => account.id === accountId)?.email ?? '指定邮箱'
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
  <div class="min-h-screen bg-slate-50 text-foreground transition-colors duration-300 dark:bg-[#080808]">
    <main class="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col gap-4 p-4 sm:p-6 lg:p-8">
      <header class="glass bento-card flex items-center justify-between gap-3 p-4">
        <div class="flex items-center gap-3">
          <Button as="a" href="/compose" variant="ghost" size="icon" class="h-9 w-9 rounded-xl">
            <ArrowLeft class="h-4 w-4" />
          </Button>
          <div>
            <h1 class="text-xl font-semibold tracking-tight">模板与签名</h1>
            <p class="text-xs text-muted-foreground">维护写邮件时可插入的个人签名和常用回复。</p>
          </div>
        </div>
        <Button as="a" href="/" variant="outline" class="h-9 rounded-xl">返回邮件</Button>
      </header>

      <div v-if="notice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
        {{ notice }}
      </div>

      <section class="grid gap-4 xl:grid-cols-2">
        <div class="glass bento-card p-4">
          <h2 class="mb-3 text-base font-semibold">签名</h2>
          <form class="grid gap-3" @submit.prevent="createSignature">
            <Input v-model="signatureForm.name" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="签名名称" />
            <select v-model="signatureForm.accountId" class="h-10 rounded-xl border border-input bg-background px-3 text-sm">
              <option value="">全局默认</option>
              <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.email }}</option>
            </select>
            <RichTextEditor v-model:body-html="signatureForm.contentHtml" v-model:body-text="signatureForm.contentText" min-height-class="min-h-[180px]" />
            <label class="flex items-center gap-2 text-sm text-muted-foreground">
              <input v-model="signatureForm.isDefault" type="checkbox">
              <span>设为默认签名</span>
            </label>
            <Button class="h-10 rounded-xl" type="submit">保存签名</Button>
          </form>

          <div class="mt-4 divide-y divide-border">
            <div v-if="!signatures.length" class="py-8 text-center text-sm text-muted-foreground">暂无签名</div>
            <div v-for="signature in signatures" :key="signature.id" class="flex items-start justify-between gap-3 py-3">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-medium">{{ signature.name }}</span>
                  <Badge v-if="signature.isDefault" variant="secondary" class="text-[10px]">默认</Badge>
                </div>
                <div class="mt-1 text-xs text-muted-foreground">{{ accountLabel(signature.accountId) }}</div>
                <div
                  v-if="signature.contentHtml"
                  class="prose prose-sm mt-2 max-w-none text-xs dark:prose-invert"
                  v-html="signature.contentHtml"
                />
                <pre v-else class="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{{ signature.contentText }}</pre>
              </div>
              <Button variant="ghost" class="h-8 rounded-xl text-xs text-red-600 hover:text-red-700" @click="deleteSignature(signature)">删除</Button>
            </div>
          </div>
        </div>

        <div class="glass bento-card p-4">
          <h2 class="mb-3 text-base font-semibold">常用模板</h2>
          <form class="grid gap-3" @submit.prevent="createTemplate">
            <Input v-model="templateForm.name" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="模板名称" />
            <Input v-model="templateForm.category" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="分类" />
            <Input v-model="templateForm.subject" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="默认主题" />
            <RichTextEditor v-model:body-html="templateForm.bodyHtml" v-model:body-text="templateForm.bodyText" min-height-class="min-h-[220px]" />
            <Button class="h-10 rounded-xl" type="submit">保存模板</Button>
          </form>

          <div class="mt-4 divide-y divide-border">
            <div v-if="!templates.length" class="py-8 text-center text-sm text-muted-foreground">暂无模板</div>
            <div v-for="template in templates" :key="template.id" class="flex items-start justify-between gap-3 py-3">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-medium">{{ template.name }}</span>
                  <Badge v-if="template.category" variant="secondary" class="text-[10px]">{{ template.category }}</Badge>
                </div>
                <div v-if="template.subject" class="mt-1 text-xs text-muted-foreground">{{ template.subject }}</div>
                <div
                  v-if="template.bodyHtml"
                  class="prose prose-sm mt-2 max-w-none text-xs dark:prose-invert"
                  v-html="template.bodyHtml"
                />
                <pre v-else class="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{{ template.bodyText }}</pre>
              </div>
              <Button variant="ghost" class="h-8 rounded-xl text-xs text-red-600 hover:text-red-700" @click="deleteTemplate(template)">删除</Button>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>
