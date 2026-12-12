<script setup lang="ts">
import { Loader2, PlugZap, RefreshCw, Sparkles } from 'lucide-vue-next'
import { getErrorMessage } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'

type AiSummary = { email: string; enabled: boolean; model: string; origin: string }
const shared = ref<AiSummary[]>([])
const savedBaseUrl = ref('')
const clearApiKey = ref(false)

type AiConfig = {
  adminVisible?: boolean
  enabled: boolean
  configured: boolean
  baseUrl: string
  hasApiKey: boolean
  model: string
  defaultTranslateLang: string
  defaultReplyTone: string
  personalContext: string
  dailyAutoLimit: number
  todayAutoCount: number
}

const form = reactive({
  adminVisible: undefined as boolean | undefined,
  enabled: true,
  baseUrl: '',
  apiKey: '',
  model: '',
  defaultTranslateLang: '简体中文',
  defaultReplyTone: '专业简洁',
  personalContext: '',
  dailyAutoLimit: 50,
})
const hasSavedApiKey = ref(false)
const todayAutoCount = ref(0)
const availableModels = ref<string[]>([])
const isLoading = ref(true)
const isFetchingModels = ref(false)
const isTesting = ref(false)
const isSaving = ref(false)

async function loadConfig() {
  isLoading.value = true
  try {
    const response = await $fetch<{ config: AiConfig, shared?: AiSummary[] }>('/api/ai/config')
    shared.value = response.shared ?? []
    form.adminVisible = response.config.adminVisible
    savedBaseUrl.value = response.config.baseUrl
    form.enabled = response.config.enabled
    form.baseUrl = response.config.baseUrl
    form.model = response.config.model
    form.defaultTranslateLang = response.config.defaultTranslateLang || '简体中文'
    form.defaultReplyTone = response.config.defaultReplyTone || '专业简洁'
    form.personalContext = response.config.personalContext || ''
    form.dailyAutoLimit = response.config.dailyAutoLimit ?? 50
    todayAutoCount.value = response.config.todayAutoCount ?? 0
    hasSavedApiKey.value = response.config.hasApiKey
    if (response.config.model && !availableModels.value.includes(response.config.model)) {
      availableModels.value = [response.config.model, ...availableModels.value]
    }
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  } finally {
    isLoading.value = false
  }
}

async function fetchModels() {
  if (!form.baseUrl.trim()) {
    showToast('请先填写 API Base URL', { type: 'error' })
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
    showToast(
      response.models.length
        ? `已获取 ${response.models.length} 个可用模型`
        : '连接成功，但接口未返回模型列表，可手动输入模型名',
      { type: 'success' },
    )
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  } finally {
    isFetchingModels.value = false
  }
}

async function testConnection() {
  isTesting.value = true
  try {
    const res = await $fetch<{ result: { ok: boolean; latencyMs: number; model: string; preview: string } }>('/api/admin/ai/test', {
      method: 'POST',
      body: {
        baseUrl: form.baseUrl.trim() || undefined,
        apiKey: form.apiKey.trim() || undefined,
        model: form.model.trim() || undefined,
      },
    })
    showToast(`AI 连接正常（${res.result.model} · ${res.result.latencyMs}ms）`, { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
  } finally {
    isTesting.value = false
  }
}

async function saveConfig() {
  isSaving.value = true
  try {
    const response = await $fetch<{ config: AiConfig }>('/api/admin/ai/config', {
      method: 'PUT',
      body: {
        adminVisible: form.adminVisible,
        clearApiKey: clearApiKey.value,
        enabled: form.enabled,
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim() || undefined,
        model: form.model.trim(),
        defaultTranslateLang: form.defaultTranslateLang.trim() || '简体中文',
        defaultReplyTone: form.defaultReplyTone.trim() || '专业简洁',
        personalContext: form.personalContext.trim(),
        dailyAutoLimit: Number(form.dailyAutoLimit) || 0,
      },
    })
    hasSavedApiKey.value = response.config.hasApiKey
    todayAutoCount.value = response.config.todayAutoCount ?? todayAutoCount.value
    form.apiKey = ''
    form.adminVisible = response.config.adminVisible
    savedBaseUrl.value = response.config.baseUrl
    clearApiKey.value = false
    showToast('AI 助手配置已保存', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error), { type: 'error' })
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
    <div v-if="isLoading" class="koi-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">
      加载 AI 配置...
    </div>

    <form v-else class="flex flex-col gap-4" @submit.prevent="saveConfig">
      <!-- Enable Switch -->
      <div class="koi-inset-group flex items-center justify-between gap-3 rounded-[13px] px-4 py-3.5">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 text-[13.5px] font-medium text-foreground">
            <Sparkles class="size-3.5 text-amber-600 dark:text-amber-400" />
            <span>启用 AI 邮件助手</span>
          </div>
          <p class="mt-0.5 text-xs text-muted-foreground">
            兼容 OpenAI 协议接口，配置与 API Key 仅对当前登录账号生效，与其他用户完全隔离。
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

      <label v-if="typeof form.adminVisible === 'boolean'" class="koi-inset-group flex cursor-pointer items-center justify-between gap-4 rounded-[13px] px-4 py-3.5">
        <span class="grid gap-1">
          <span class="text-[13px] font-medium">允许管理员查看 AI 配置摘要</span>
          <span class="text-xs leading-5 text-muted-foreground">仅分享服务地址的域名和端口、模型名称及启用状态。密钥和个人背景始终保密。</span>
        </span>
        <input v-model="form.adminVisible" type="checkbox" role="switch" aria-label="允许管理员查看 AI 配置摘要" class="peer sr-only" />
        <span class="inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-muted-foreground/30 peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
          <span class="size-4 rounded-full bg-white shadow-sm transition-transform" :class="form.adminVisible ? 'translate-x-[18px]' : 'translate-x-0.5'" />
        </span>
      </label>
      <section v-if="shared.length" class="koi-inset-group grid gap-3 rounded-[13px] p-4">
        <h3 class="text-[13px] font-medium">用户分享的 AI 配置摘要</h3>
        <div v-for="item in shared" :key="item.email" class="grid gap-1 break-all border-t border-border pt-2 text-xs">
          <span>{{ item.email }} · {{ item.enabled ? '已启用' : '已关闭' }}</span>
          <span class="text-muted-foreground">{{ item.origin || '未设置地址' }} · {{ item.model || '未设置模型' }}</span>
        </div>
      </section>

      <!-- URL & Key & Model -->
      <div class="koi-inset-group grid gap-4 rounded-[13px] p-4">
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">API Base URL</span>
          <Input
            v-model="form.baseUrl"
            class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]"
            placeholder="例如：https://api.openai.com/v1 或 https://api.deepseek.com"
          />
        </label>

        <label class="grid gap-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-foreground/85">API Key</span>
            <span v-if="hasSavedApiKey" class="text-[11px] text-emerald-700 dark:text-emerald-300">{{ savedBaseUrl === form.baseUrl.trim() ? '已加密保存，留空保留' : '地址已更换，请重新输入密钥' }}</span>
          </div>
          <Input
            v-model="form.apiKey"
            :disabled="clearApiKey"
            type="password"
            autocomplete="new-password"
            class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]"
            :placeholder="hasSavedApiKey ? '••••••••••••••••（如需更换请重新输入）' : 'sk-...（本地 Ollama 可留空）'"
          />
        </label>

        <label v-if="hasSavedApiKey" class="flex items-center gap-2 text-xs">
          <input v-model="clearApiKey" type="checkbox" /> 保存时移除当前密钥
        </label>

        <div class="grid gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-foreground/85">选择模型</span>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-50 dark:hover:bg-white/[0.05]"
                :disabled="isFetchingModels"
                @click="fetchModels"
              >
                <Loader2 v-if="isFetchingModels" class="size-3 animate-spin" />
                <RefreshCw v-else class="size-3" />
                <span>获取模型</span>
              </button>
              <button
                type="button"
                class="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-50 dark:hover:bg-white/[0.05]"
                :disabled="isTesting"
                @click="testConnection"
              >
                <Loader2 v-if="isTesting" class="size-3 animate-spin" />
                <PlugZap v-else class="size-3" />
                <span>测试连接</span>
              </button>
            </div>
          </div>

          <div class="grid gap-2 sm:grid-cols-2">
            <select
              v-if="availableModels.length"
              v-model="form.model"
              class="h-9 rounded-[9px] border border-input bg-[var(--koi-sheet)] px-2.5 text-[13px] text-foreground"
            >
              <option value="" disabled>从已获取列表中选择模型...</option>
              <option v-for="model in availableModels" :key="model" :value="model">{{ model }}</option>
            </select>
            <Input
              v-model="form.model"
              class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]"
              :class="availableModels.length ? '' : 'sm:col-span-2'"
              placeholder="或手动输入模型名称（例如 gpt-4o-mini / deepseek-chat）"
            />
          </div>
        </div>
      </div>

      <!-- AI Preferences & Personal Context Card -->
      <div class="koi-inset-group grid gap-4 rounded-[13px] p-4">
        <div class="text-xs font-semibold text-foreground">个人偏好与自动化保护</div>
        <div class="grid gap-3.5 sm:grid-cols-3">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">默认收件翻译语言</span>
            <select
              v-model="form.defaultTranslateLang"
              class="h-9 rounded-[9px] border border-input bg-[var(--koi-sheet)] px-2.5 text-[13px] text-foreground"
            >
              <option value="简体中文">简体中文</option>
              <option value="繁體中文">繁體中文</option>
              <option value="English">English</option>
              <option value="日本語">日本語</option>
              <option value="한국어">한국어</option>
            </select>
          </label>
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">默认回复语气</span>
            <select
              v-model="form.defaultReplyTone"
              class="h-9 rounded-[9px] border border-input bg-[var(--koi-sheet)] px-2.5 text-[13px] text-foreground"
            >
              <option value="专业简洁">专业简洁</option>
              <option value="友好亲切">友好亲切</option>
              <option value="正式商务">正式商务</option>
              <option value="直接干练">直接干练</option>
            </select>
          </label>
          <label class="grid gap-1.5">
            <span class="flex items-center justify-between text-xs font-medium text-foreground/85">
              <span>每日自动 AI 上限</span>
              <span class="text-[11px] font-normal text-muted-foreground">今日 {{ todayAutoCount }} 次</span>
            </span>
            <Input
              v-model.number="form.dailyAutoLimit"
              type="number"
              min="0"
              max="1000"
              class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px] tabular-nums"
              placeholder="50（0 为不限）"
            />
          </label>
        </div>

        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">AI 个人背景卡片（起草与润色时自动代入，避免假占位符）</span>
          <textarea
            v-model="form.personalContext"
            rows="3"
            class="w-full rounded-[9px] border border-input bg-[var(--koi-sheet)] px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="例如：我叫 Alex，某科技公司产品负责人；落款用「祝好，Alex」；常用会议链接 https://meet.example.com/alex"
          />
        </label>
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
