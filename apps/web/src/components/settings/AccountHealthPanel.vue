<script setup lang="ts">
defineProps<{
  summary: { total: number; healthy: number; warning: number; blocked: number }
  accounts: Array<{ id: string; email: string; issues: string[] }>
}>()
</script>

<template>
  <section class="flex flex-col gap-5">
    <div class="lumina-inset-group grid grid-cols-2 divide-x divide-border/60 rounded-[13px] sm:grid-cols-4">
      <div class="p-4">
        <div class="text-[11px] text-muted-foreground">账号总数</div>
        <div class="mt-1 text-xl font-semibold tabular-nums text-foreground">{{ summary.total }}</div>
      </div>
      <div class="p-4">
        <div class="text-[11px] text-muted-foreground">健康</div>
        <div class="mt-1 text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{{ summary.healthy }}</div>
      </div>
      <div class="p-4">
        <div class="text-[11px] text-muted-foreground">需关注</div>
        <div class="mt-1 text-xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">{{ summary.warning }}</div>
      </div>
      <div class="p-4">
        <div class="text-[11px] text-muted-foreground">受阻</div>
        <div class="mt-1 text-xl font-semibold tabular-nums text-red-600 dark:text-red-400">{{ summary.blocked }}</div>
      </div>
    </div>

    <div class="grid gap-2">
      <div class="px-1 text-xs font-medium text-muted-foreground">需处理账号</div>
      <div v-if="!accounts.length" class="lumina-inset-group rounded-[13px] px-6 py-10 text-center text-xs text-muted-foreground">
        所有邮箱状态健康，当前没有需要处理的账号。
      </div>
      <div v-else class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
        <div v-for="account in accounts" :key="account.id" class="px-4 py-3.5">
          <div class="text-[13.5px] font-medium text-foreground">{{ account.email }}</div>
          <div class="mt-1 text-xs text-amber-700 dark:text-amber-300">{{ account.issues.join('；') || '状态需关注' }}</div>
        </div>
      </div>
    </div>
  </section>
</template>
