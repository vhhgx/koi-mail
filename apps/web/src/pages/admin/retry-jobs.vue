<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-7xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">重试队列</h1>
          <p class="text-sm text-muted-foreground">查看发信、Sent 追加、远端状态写回和同步失败后的待重试任务。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as="a" href="/admin/audit" variant="outline" class="h-9 rounded-lg">审计日志</Button>
          <Button as="a" href="/admin/sessions" variant="outline" class="h-9 rounded-lg">会话管理</Button>
          <Button as="a" href="/" variant="outline" class="h-9 rounded-lg">返回邮件</Button>
        </div>
      </div>

      <RetryJobsPanel />
    </main>
  </div>
</template>
