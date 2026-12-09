<script setup lang="ts">
import { TooltipProvider } from 'reka-ui'
</script>

<template>
  <TooltipProvider :delay-duration="220" :skip-delay-duration="120">
    <RouterView v-slot="{ Component }">
      <component :is="Component" />
    </RouterView>
    <ConfirmDialog />
    <ToastContainer />
  </TooltipProvider>
</template>
