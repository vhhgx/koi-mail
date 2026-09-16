<script setup lang="ts">
import RichTextEditor from '~/components/compose/RichTextEditor.vue'
import type { AccountSummary, MailSignatureItem, MailTemplateItem } from '~/types/mail'

const props = defineProps<{
  signatureForm: { name: string; accountId: string; contentText: string; contentHtml: string; isDefault: boolean }
  templateForm: { name: string; category: string; subject: string; bodyText: string; bodyHtml: string }
  accounts: AccountSummary[]
  signatures: MailSignatureItem[]
  templates: MailTemplateItem[]
  notice: string
}>()

const emit = defineEmits<{
  createSignature: []
  deleteSignature: [signature: MailSignatureItem]
  createTemplate: []
  deleteTemplate: [template: MailTemplateItem]
}>()

function accountLabel(accountId?: string | null) {
  if (!accountId) return '全部邮箱'
  return props.accounts.find((account) => account.id === accountId)?.email ?? '指定邮箱'
}
</script>

<template>
  <section class="grid gap-4 xl:grid-cols-2">
    <div v-if="props.notice" class="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300 xl:col-span-2">{{ props.notice }}</div>
    <div class="rounded-lg border border-border bg-background p-4">
      <h3 class="mb-3 text-sm font-semibold">签名</h3>
      <form class="grid gap-3" @submit.prevent="emit('createSignature')">
        <Input v-model="props.signatureForm.name" class="h-10" placeholder="签名名称" />
        <select v-model="props.signatureForm.accountId" class="h-10 rounded-md border border-input bg-background px-3 text-sm"><option value="">全局默认</option><option v-for="account in props.accounts" :key="account.id" :value="account.id">{{ account.email }}</option></select>
        <RichTextEditor
          v-model:body-html="props.signatureForm.contentHtml"
          v-model:body-text="props.signatureForm.contentText"
          min-height-class="min-h-[180px]"
        />
        <label class="flex items-center gap-2 text-sm text-muted-foreground"><input v-model="props.signatureForm.isDefault" type="checkbox"><span>设为默认签名</span></label>
        <Button class="h-10 rounded-lg" type="submit">保存签名</Button>
      </form>
      <div class="mt-4 divide-y divide-border">
        <div v-if="!props.signatures.length" class="py-8 text-center text-sm text-muted-foreground">暂无签名</div>
        <div v-for="signature in props.signatures" :key="signature.id" class="flex items-start justify-between gap-3 py-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2"><span class="font-medium">{{ signature.name }}</span><Badge v-if="signature.isDefault" variant="secondary" class="text-[10px]">默认</Badge></div>
            <div class="mt-1 text-xs text-muted-foreground">{{ accountLabel(signature.accountId) }}</div>
            <div v-if="signature.contentHtml" class="prose prose-sm mt-2 max-w-none text-xs dark:prose-invert" v-html="signature.contentHtml" />
            <pre v-else class="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{{ signature.contentText }}</pre>
          </div>
          <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="emit('deleteSignature', signature)">删除</Button>
        </div>
      </div>
    </div>

    <div class="rounded-lg border border-border bg-background p-4">
      <h3 class="mb-3 text-sm font-semibold">常用模板</h3>
      <form class="grid gap-3" @submit.prevent="emit('createTemplate')">
        <Input v-model="props.templateForm.name" class="h-10" placeholder="模板名称" />
        <Input v-model="props.templateForm.category" class="h-10" placeholder="分类" />
        <Input v-model="props.templateForm.subject" class="h-10" placeholder="默认主题" />
        <RichTextEditor
          v-model:body-html="props.templateForm.bodyHtml"
          v-model:body-text="props.templateForm.bodyText"
          min-height-class="min-h-[220px]"
        />
        <Button class="h-10 rounded-lg" type="submit">保存模板</Button>
      </form>
      <div class="mt-4 divide-y divide-border">
        <div v-if="!props.templates.length" class="py-8 text-center text-sm text-muted-foreground">暂无模板</div>
        <div v-for="template in props.templates" :key="template.id" class="flex items-start justify-between gap-3 py-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2"><span class="font-medium">{{ template.name }}</span><Badge v-if="template.category" variant="secondary" class="text-[10px]">{{ template.category }}</Badge></div>
            <div v-if="template.subject" class="mt-1 text-xs text-muted-foreground">{{ template.subject }}</div>
            <div v-if="template.bodyHtml" class="prose prose-sm mt-2 max-w-none text-xs dark:prose-invert" v-html="template.bodyHtml" />
            <pre v-else class="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{{ template.bodyText }}</pre>
          </div>
          <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="emit('deleteTemplate', template)">删除</Button>
        </div>
      </div>
    </div>
  </section>
</template>
