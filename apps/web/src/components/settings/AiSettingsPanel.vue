<script setup lang="ts">
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Sparkles } from 'lucide-vue-next'
import { getErrorMessage } from '~/composables/useMailFormatters'

type AiConfig = {
  enabled: boolean
  configured: boolean
  baseUrl: string
  hasApiKey: boolean
  model: string
}

const form = reactive({
  enabled: true,
  baseUrl: '',
  apiKey: '',
  model: '',
})
const hasSavedApiKey = ref(false)
const availableModels = ref<string[]>([])
const isLoading = ref(true)
const isFetchingModels = ref(false)
const isSaving = ref(false)
const notice = ref('')
const errorMessage = ref('')

async function loadConfig() {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const response = await $fetch<{ config: AiConfig }>('/api/ai/config')
    form.enabled = response.config.enabled
    form.baseUrl = response.config.baseUrl
    form.model = response.config.model
    hasSavedApiKey.value = response.config.hasApiKey
    if (response.config.model && !availableModels.value.includes(response.config.model)) {
      availableModels.value = [response.config.model, ...availableModels.value]
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isLoading.value = false
  }
}

async function fetchModels() {
  notice.value = ''
  errorMessage.value = ''
  if (!form.baseUrl.trim()) {
    errorMessage.value = '请先填写 API Base URL'
    return
  }
  isFetchingModels.value = true
  try {
    const response = await $fetch<{ models: string[] }>('/api/admin/ai/models', {
      method: 'POST',
      body: {
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim() || undefined,
      },
    })
    availableModels.value = response.models
    if (response.models.length && !form.model) {
      form.model = response.models[0]
    }
    notice.value = response.models.length
      ? `已获取 ${response.models.length} 个可用模型`
      : '连接成功，但接口未返回模型列表，可直接在下方手动输入模型名'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isFetchingModels.value = false
  }
}

async function saveConfig() {
  notice.value = ''
  errorMessage.value = ''
  isSaving.value = true
  try {
    const response = await $fetch<{ config: AiConfig }>('/api/admin/ai/config', {
      method: 'PUT',
      body: {
        enabled: form.enabled,
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim() || undefined,
        model: form.model.trim(),
      },
    })
    hasSavedApiKey.value = response.config.hasApiKey
    form.apiKey = ''
    notice.value = 'AI 助手配置已保存'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSaving.value = false
  }
}

onMounted(() => {
  void loadConfig()
})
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

    <div v-if="isLoading" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">
      加载 AI 配置...
    </div>

    <form v-else class="flex flex-col gap-4" @submit.prevent="saveConfig">
      <!-- Enable Switch -->
      <div class="lumina-inset-group flex items-center justify-between gap-3 rounded-[13px] px-4 py-3.5">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 text-[13.5px] font-medium text-foreground">
            <Sparkles class="size-3.5 text-amber-600 dark:text-amber-400" />
            <span>启用 AI 邮件助手</span>
          </div>
          <p class="mt-0.5 text-xs text-muted-foreground">
            兼容 OpenAI 协议接口（OpenAI / DeepSeek / 通义 / 智谱 / Ollama / 中转站），开启后全局可用 AI 撰写、总结、翻译、多邮件整理与附件分析。
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="form.enabled"
          class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors"
          :class="form.enabled ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
          @click="form.enabled = !form.enabled"
        >
          <span
            class="inline-block size-4 rounded-full bg-white shadow-sm transition-transform"
            :class="form.enabled ? 'translate-x-[18px]' : 'translate-x-0.5'"
          />
        </button>
      </div>

      <!-- URL & Key & Model -->
      <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">API Base URL</span>
          <Input
            v-model="form.baseUrl"
            class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
            placeholder="例如：https://api.openai.com/v1 或 https://api.deepseek.com"
          />
        </label>

        <label class="grid gap-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-foreground/85">API Key</span>
            <span v-if="hasSavedApiKey" class="text-[11px] text-emerald-700 dark:text-emerald-300">已加密保存（留空则保持不变）</span>
          </div>
          <Input
            v-model="form.apiKey"
            type="password"
            autocomplete="new-password"
            class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
            :placeholder="hasSavedApiKey ? '••••••••••••••••（如需更换请重新输入）' : 'sk-...（本地 Ollama 可留空）'"
          />
        </label>

        <div class="grid gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-foreground/85">选择模型</span>
            <button
              type="button"
              class="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/80 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-50 dark:hover:bg-white/[0.05]"
              :disabled="isFetchingModels"
              @click="fetchModels"
            >
              <Loader2 v-if="isFetchingModels" class="size-3 animate-spin" />
              <RefreshCw v-else class="size-3" />
              <span>{{ isFetchingModels ? '获取中...' : '获取模型列表' }}</span>
            </button>
          </div>

          <div class="grid gap-2 sm:grid-cols-2">
            <select
              v-if="availableModels.length"
              v-model="form.model"
              class="h-9 rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-2.5 text-[13px] text-foreground"
            >
              <option value="" disabled>从已获取列表中选择模型...</option>
              <option v-for="model in availableModels" :key="model" :value="model">{{ model }}</option>
            </select>
            <Input
              v-model="form.model"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              :class="availableModels.length ? '' : 'sm:col-span-2'"
              placeholder="或手动输入模型名称（例如 gpt-4o-mini / deepseek-chat）"
            />
          </div>
        </div>
      </div>

      <div class="flex justify-end">
        <button
          type="submit"
          class="inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="isSaving"
        >
          {{ isSaving ? '保存中...' : '保存 AI 配置' }}
        </button>
      </div>
    </form>
  </section>
</template>
