<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-7xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">Agent 管理</h1>
          <p class="text-sm text-muted-foreground">创建 Agent 应用、分配邮箱权限，并生成 API key。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as-child variant="outline" class="h-9 rounded-lg"><RouterLink :to="{ name: 'admin-audit' }">审计日志</RouterLink></Button>
          <Button as-child variant="outline" class="h-9 rounded-lg"><RouterLink :to="{ name: 'admin-users' }">用户管理</RouterLink></Button>
          <Button as-child variant="outline" class="h-9 rounded-lg"><RouterLink :to="{ name: 'mailbox' }">返回邮件</RouterLink></Button>
        </div>
      </div>

      <AgentManagementPanel />
    </main>
  </div>
</template>
