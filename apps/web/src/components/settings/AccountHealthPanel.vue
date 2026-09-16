<script setup lang="ts">
defineProps<{
  summary: { total: number; healthy: number; warning: number; blocked: number }
  accounts: Array<{ id: string; email: string; issues: string[] }>
}>()
</script>

<template>
  <section class="grid gap-4">
    <div class="grid gap-3 sm:grid-cols-4">
      <div class="rounded-lg border border-border bg-background p-4"><div class="text-xs text-muted-foreground">账号总数</div><div class="mt-2 text-2xl font-semibold tabular-nums">{{ summary.total }}</div></div>
      <div class="rounded-lg border border-border bg-background p-4"><div class="text-xs text-muted-foreground">健康</div><div class="mt-2 text-2xl font-semibold text-emerald-600 tabular-nums">{{ summary.healthy }}</div></div>
      <div class="rounded-lg border border-border bg-background p-4"><div class="text-xs text-muted-foreground">需关注</div><div class="mt-2 text-2xl font-semibold text-amber-600 tabular-nums">{{ summary.warning }}</div></div>
      <div class="rounded-lg border border-border bg-background p-4"><div class="text-xs text-muted-foreground">受阻</div><div class="mt-2 text-2xl font-semibold text-red-600 tabular-nums">{{ summary.blocked }}</div></div>
    </div>
    <div class="rounded-lg border border-border bg-background p-4">
      <h3 class="text-sm font-semibold">需处理账号</h3>
      <div v-if="!accounts.length" class="mt-4 text-sm text-muted-foreground">当前没有需处理账号。</div>
      <div v-for="account in accounts" :key="account.id" class="mt-3 rounded-md border border-border/70 p-3">
        <div class="font-medium">{{ account.email }}</div>
        <div class="mt-1 text-xs text-muted-foreground">{{ account.issues.join('；') || '状态需关注' }}</div>
      </div>
    </div>
  </section>
</template>
