<script setup lang="ts">
import DOMPurify from 'dompurify'
import { ChevronLeft, Plus, Trash2 } from 'lucide-vue-next'
import RichTextEditor from '~/components/compose/RichTextEditor.vue'
import type { AccountSummary, MailSignatureItem, MailTemplateItem } from '~/types/mail'

function sanitizePreviewHtml(html?: string | null) {
  return html ? DOMPurify.sanitize(html) : ''
}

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
  subviewChange: [active: boolean]
}>()

const activeTab = ref<'signatures' | 'templates'>('signatures')
const createMode = ref<'none' | 'signature' | 'template'>('none')

watch(createMode, (mode) => {
  emit('subviewChange', mode !== 'none')
})

function accountLabel(accountId?: string | null) {
  if (!accountId) return '全部邮箱默认'
  return props.accounts.find((account) => account.id === accountId)?.email ?? '指定邮箱'
}

function submitSignature() {
  emit('createSignature')
  createMode.value = 'none'
  activeTab.value = 'signatures'
}

function submitTemplate() {
  emit('createTemplate')
  createMode.value = 'none'
  activeTab.value = 'templates'
}
</script>

<template>
  <section class="flex flex-col gap-5">
    <div v-if="props.notice" class="rounded-xl border border-blue-500/20 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300">
      {{ props.notice }}
    </div>

    <!-- 1. Full-Width Create Signature View -->
    <template v-if="createMode === 'signature'">
      <div>
        <button
          type="button"
          class="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          @click="createMode = 'none'"
        >
          <ChevronLeft class="size-4" />
          返回签名列表
        </button>
        <h2 class="text-[18px] font-semibold tracking-tight text-foreground">新建邮箱签名</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">为全部邮箱或指定邮箱配置落款签名</p>
      </div>

      <form class="flex flex-col gap-4" @submit.prevent="submitSignature">
        <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
          <div class="grid gap-3.5 sm:grid-cols-2">
            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">签名名称</span>
              <Input v-model="props.signatureForm.name" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="例如：工作正式落款" required />
            </label>
            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">适用邮箱</span>
              <select v-model="props.signatureForm.accountId" class="h-9 rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-2.5 text-[13px] text-foreground">
                <option value="">全局默认（全部邮箱）</option>
                <option v-for="account in props.accounts" :key="account.id" :value="account.id">{{ account.email }}</option>
              </select>
            </label>
          </div>

          <div class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">签名内容</span>
            <div class="overflow-hidden rounded-[10px] bg-[var(--lumina-sheet)]">
              <RichTextEditor
                v-model:body-html="props.signatureForm.contentHtml"
                v-model:body-text="props.signatureForm.contentText"
                min-height-class="min-h-[180px]"
              />
            </div>
          </div>

          <div class="flex items-center justify-between border-t border-border/60 pt-3">
            <div>
              <div class="text-[13px] font-medium text-foreground">设为默认签名</div>
              <div class="text-xs text-muted-foreground">写信与回复时自动附带此签名</div>
            </div>
            <button
              type="button"
              role="switch"
              :aria-checked="props.signatureForm.isDefault"
              class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
              :class="props.signatureForm.isDefault ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
              @click="props.signatureForm.isDefault = !props.signatureForm.isDefault"
            >
              <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.signatureForm.isDefault ? 'translate-x-[18px]' : 'translate-x-0.5'" />
            </button>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2">
          <button type="button" class="h-9 rounded-[9px] px-3.5 text-xs font-medium text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="createMode = 'none'">
            取消
          </button>
          <button type="submit" class="inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90">
            保存签名
          </button>
        </div>
      </form>
    </template>

    <!-- 2. Full-Width Create Template View -->
    <template v-else-if="createMode === 'template'">
      <div>
        <button
          type="button"
          class="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          @click="createMode = 'none'"
        >
          <ChevronLeft class="size-4" />
          返回模板列表
        </button>
        <h2 class="text-[18px] font-semibold tracking-tight text-foreground">新建常用模板</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">沉淀高频回复与标准邮件正文，写信时一键插入</p>
      </div>

      <form class="flex flex-col gap-4" @submit.prevent="submitTemplate">
        <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
          <div class="grid gap-3.5 sm:grid-cols-2">
            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">模板名称</span>
              <Input v-model="props.templateForm.name" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="例如：客户报价跟进" required />
            </label>
            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">分类</span>
              <Input v-model="props.templateForm.category" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="例如：客户支持 / 商务" />
            </label>
          </div>

          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">默认主题</span>
            <Input v-model="props.templateForm.subject" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="插入模板时自动带入的主题（可选）" />
          </label>

          <div class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">正文内容</span>
            <div class="overflow-hidden rounded-[10px] bg-[var(--lumina-sheet)]">
              <RichTextEditor
                v-model:body-html="props.templateForm.bodyHtml"
                v-model:body-text="props.templateForm.bodyText"
                min-height-class="min-h-[220px]"
              />
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2">
          <button type="button" class="h-9 rounded-[9px] px-3.5 text-xs font-medium text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="createMode = 'none'">
            取消
          </button>
          <button type="submit" class="inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90">
            保存模板
          </button>
        </div>
      </form>
    </template>

    <!-- 3. Main Tabbed Overview -->
    <template v-else>
      <div class="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
        <div class="flex items-center gap-5">
          <button
            type="button"
            class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
            :class="activeTab === 'signatures' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="activeTab = 'signatures'"
          >
            邮箱签名
            <span class="ml-1 tabular-nums text-muted-foreground">{{ props.signatures.length }}</span>
          </button>
          <button
            type="button"
            class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
            :class="activeTab === 'templates' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="activeTab = 'templates'"
          >
            常用模板
            <span class="ml-1 tabular-nums text-muted-foreground">{{ props.templates.length }}</span>
          </button>
        </div>

        <button
          type="button"
          class="mb-2 inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
          @click="createMode = activeTab === 'signatures' ? 'signature' : 'template'"
        >
          <Plus class="size-3.5" />
          {{ activeTab === 'signatures' ? '新建签名' : '新建模板' }}
        </button>
      </div>

      <!-- Signatures List -->
      <template v-if="activeTab === 'signatures'">
        <div v-if="props.signatures.length" class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
          <div v-for="signature in props.signatures" :key="signature.id" class="flex items-start justify-between gap-4 px-4 py-3.5">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[13.5px] font-medium text-foreground">{{ signature.name }}</span>
                <span v-if="signature.isDefault" class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] font-medium text-foreground dark:bg-white/[0.1]">
                  默认
                </span>
                <span class="text-xs text-muted-foreground">{{ accountLabel(signature.accountId) }}</span>
              </div>
              <div v-if="signature.contentHtml" class="prose prose-sm mt-2 max-w-none text-xs text-muted-foreground dark:prose-invert" v-html="sanitizePreviewHtml(signature.contentHtml)" />
              <pre v-else class="mt-2 whitespace-pre-wrap font-sans text-xs text-muted-foreground">{{ signature.contentText }}</pre>
            </div>
            <button
              type="button"
              class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600"
              title="删除签名"
              @click="emit('deleteSignature', signature)"
            >
              <Trash2 class="size-3.5" />
            </button>
          </div>
        </div>

        <div v-else class="lumina-inset-group rounded-[13px] px-6 py-12 text-center">
          <div class="text-sm font-medium text-foreground">暂无邮箱签名</div>
          <p class="mt-1 text-xs text-muted-foreground">配置专属落款，发信时自动附带</p>
          <button
            type="button"
            class="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground"
            @click="createMode = 'signature'"
          >
            <Plus class="size-3.5" />
            新建第一个签名
          </button>
        </div>
      </template>

      <!-- Templates List -->
      <template v-else>
        <div v-if="props.templates.length" class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
          <div v-for="template in props.templates" :key="template.id" class="flex items-start justify-between gap-4 px-4 py-3.5">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[13.5px] font-medium text-foreground">{{ template.name }}</span>
                <span v-if="template.category" class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">
                  {{ template.category }}
                </span>
              </div>
              <div v-if="template.subject" class="mt-1 text-xs text-muted-foreground">主题：{{ template.subject }}</div>
              <div v-if="template.bodyHtml" class="prose prose-sm mt-2 line-clamp-3 max-w-none text-xs text-muted-foreground dark:prose-invert" v-html="sanitizePreviewHtml(template.bodyHtml)" />
              <pre v-else class="mt-2 line-clamp-3 whitespace-pre-wrap font-sans text-xs text-muted-foreground">{{ template.bodyText }}</pre>
            </div>
            <button
              type="button"
              class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600"
              title="删除模板"
              @click="emit('deleteTemplate', template)"
            >
              <Trash2 class="size-3.5" />
            </button>
          </div>
        </div>

        <div v-else class="lumina-inset-group rounded-[13px] px-6 py-12 text-center">
          <div class="text-sm font-medium text-foreground">暂无常用模板</div>
          <p class="mt-1 text-xs text-muted-foreground">将高频回复沉淀为模板，支持变量替换与富文本排版</p>
          <button
            type="button"
            class="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground"
            @click="createMode = 'template'"
          >
            <Plus class="size-3.5" />
            新建第一个模板
          </button>
        </div>
      </template>
    </template>
  </section>
</template>
