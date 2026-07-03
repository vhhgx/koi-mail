<template>
  <RouterView v-slot="{ Component }">
    <Suspense>
      <component :is="Component" />
      <template #fallback>
        <div class="flex h-dvh items-center justify-center bg-[#f4f5f8] text-sm text-muted-foreground dark:bg-[#080808]">
          <div class="flex items-center gap-3">
            <span class="size-4 animate-spin rounded-full border-2 border-indigo-500/20 border-t-indigo-600" />
            正在启动 Lumina Mail
          </div>
        </div>
      </template>
    </Suspense>
  </RouterView>
</template>
