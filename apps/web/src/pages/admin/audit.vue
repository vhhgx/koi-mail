<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-7xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">审计日志</h1>
          <p class="text-sm text-muted-foreground">查看用户、邮箱和 Agent 的关键操作记录。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as="a" href="/admin/agents" variant="outline" class="h-9 rounded-lg">Agent 管理</Button>
          <Button as="a" href="/admin/users" variant="outline" class="h-9 rounded-lg">用户管理</Button>
          <Button as="a" href="/" variant="outline" class="h-9 rounded-lg">返回邮件</Button>
        </div>
      </div>

      <AuditLogsPanel />
    </main>
  </div>
</template>
