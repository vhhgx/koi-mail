<script setup lang="ts">
import { KeyRound, Loader2, Shield } from 'lucide-vue-next'
import { getErrorMessage } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'

const props = defineProps<{
  user: {
    id?: string
    email?: string
    displayName?: string | null
    role?: string
  } | null
}>()

const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const isSubmitting = ref(false)

async function submitPasswordChange() {
  if (!currentPassword.value) {
    showToast('请输入当前密码', { type: 'error' })
    return
  }
  if (!newPassword.value) {
    showToast('请输入新密码', { type: 'error' })
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    showToast('两次输入的新密码不一致', { type: 'error' })
    return
  }

  isSubmitting.value = true
  try {
    await $fetch('/api/auth/change-password', {
      method: 'POST',
      body: {
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
      },
    })
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    showToast('登录密码已修改', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '修改密码失败', { type: 'error' })
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <section class="flex flex-col gap-5">
    <div class="lumina-inset-group flex items-center justify-between gap-3 rounded-[13px] px-4 py-3.5">
      <div class="flex min-w-0 items-center gap-3">
        <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] text-foreground dark:bg-white/[0.08]">
          <Shield class="size-4" />
        </div>
        <div class="min-w-0">
          <div class="truncate text-[13px] font-medium text-foreground">
            {{ props.user?.displayName || props.user?.email || '当前账号' }}
          </div>
          <div class="truncate text-xs text-muted-foreground">
            {{ props.user?.email || '-' }} · {{ props.user?.role === 'admin' ? '管理员' : '普通用户' }}
          </div>
        </div>
      </div>
    </div>

    <form class="grid gap-2" autocomplete="off" @submit.prevent="submitPasswordChange">
      <div class="px-1 text-xs font-medium text-muted-foreground">修改登录密码</div>
      <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">当前密码</span>
          <Input
            v-model="currentPassword"
            type="password"
            autocomplete="current-password"
            class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
            placeholder="输入当前登录密码"
            required
          />
        </label>

        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">新密码</span>
            <Input
              v-model="newPassword"
              type="password"
              autocomplete="new-password"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="至少 12 位，含大小写/数字/符号中 3 类"
              required
            />
          </label>
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">确认新密码</span>
            <Input
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="再次输入新密码"
              required
            />
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
          <span class="text-[11.5px] text-muted-foreground">
            新密码至少 12 位，需包含大写字母、小写字母、数字、符号中的至少 3 类
          </span>
          <button
            type="submit"
            class="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            :disabled="isSubmitting"
          >
            <Loader2 v-if="isSubmitting" class="size-3.5 animate-spin" />
            <KeyRound v-else class="size-3.5" />
            <span>{{ isSubmitting ? '保存中...' : '更新密码' }}</span>
          </button>
        </div>
      </div>
    </form>
  </section>
</template>
