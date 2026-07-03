<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-7xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">用户与邮箱授权</h1>
          <p class="text-sm text-muted-foreground">管理员创建用户，并按邮箱分配读写和发信权限。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as="a" href="/admin/authorizations" variant="outline" class="h-9 rounded-lg">授权视图</Button>
          <Button as="a" href="/admin/groups" variant="outline" class="h-9 rounded-lg">用户组</Button>
          <Button as="a" href="/" variant="outline" class="h-9 rounded-lg">返回邮件</Button>
        </div>
      </div>

      <UserManagementPanel />
    </main>
  </div>
</template>
