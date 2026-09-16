<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-7xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">用户组与角色模板</h1>
          <p class="text-sm text-muted-foreground">把邮箱权限分配给用户组，普通用户会继承所在组的授权。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as-child variant="outline" class="h-9 rounded-lg"><RouterLink :to="{ name: 'admin-users' }">用户管理</RouterLink></Button>
          <Button as-child variant="outline" class="h-9 rounded-lg"><RouterLink :to="{ name: 'admin-authorizations' }">授权视图</RouterLink></Button>
          <Button as-child variant="outline" class="h-9 rounded-lg"><RouterLink :to="{ name: 'mailbox' }">返回邮件</RouterLink></Button>
        </div>
      </div>

      <UserGroupsPanel />
    </main>
  </div>
</template>
