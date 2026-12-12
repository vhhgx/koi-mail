<script setup lang="ts">
const visible = defineModel<boolean>({ default: false })
</script>

<template>
  <label class="koi-inset-group flex cursor-pointer items-center justify-between gap-4 rounded-[13px] px-4 py-3.5">
    <span class="grid gap-1">
      <span class="text-[13px] font-medium">允许管理员查看此邮箱</span>
      <span class="text-xs leading-5 text-muted-foreground">
        {{ visible ? '管理员可以查看邮件和附件。关闭后，管理员将无法再从应用中访问此邮箱。' : '仅自己可见。管理员在应用中看不到此邮箱和邮件。' }}
      </span>
    </span>
    <input v-model="visible" class="peer sr-only" type="checkbox" role="switch" aria-label="允许管理员查看此邮箱" />
    <span class="inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-muted-foreground/30 transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
      <span class="size-4 rounded-full bg-white shadow-sm transition-transform" :class="visible ? 'translate-x-[18px]' : 'translate-x-0.5'" />
    </span>
  </label>
</template>
