<script setup lang="ts">
const props = withDefaults(defineProps<{
  providerKey: string
  size?: 'xs' | 'sm' | 'md'
}>(), {
  size: 'md',
})

const sizeClass = computed(() => {
  if (props.size === 'xs') return 'size-3.5'
  if (props.size === 'sm') return 'size-4'
  return 'size-6'
})
</script>

<template>
  <span class="inline-flex shrink-0 items-center justify-center" :class="sizeClass" aria-hidden="true">
    <!-- Gmail: Official 4-color M -->
    <svg v-if="providerKey === 'gmail'" viewBox="0 0 24 24" class="size-full" fill="none">
      <path d="M2 6.8V18a2 2 0 0 0 2 2h2.6v-8.4L2 8.2V6.8Z" fill="#4285F4" />
      <path d="M17.4 20H20a2 2 0 0 0 2-2V6.8v1.4l-4.6 3.4V20Z" fill="#34A853" />
      <path d="M17.4 11.6 22 8.2V6.3a2.3 2.3 0 0 0-3.68-1.84L17.4 5.15v6.45Z" fill="#FBBC04" />
      <path d="M6.6 11.6V5.15l5.4 4.05 5.4-4.05v6.45L12 15.65 6.6 11.6Z" fill="#EA4335" />
      <path d="M2 6.3v1.9l4.6 3.4V5.15l-.92-.69A2.3 2.3 0 0 0 2 6.3Z" fill="#C5221F" />
    </svg>

    <!-- Outlook: Official Microsoft Blue Envelope + O Badge -->
    <svg v-else-if="providerKey === 'outlook'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="8" y="3.5" width="13.5" height="9" rx="1.5" fill="#0364B8" />
      <rect x="8" y="8" width="13.5" height="12" rx="1.8" fill="#0078D4" />
      <path d="M8.5 9.2 14.75 13.8 21 9.2V18.2A1.8 1.8 0 0 1 19.2 20H10.3A1.8 1.8 0 0 1 8.5 18.2V9.2Z" fill="#28A8EA" />
      <path d="M8.5 18.4 15.5 13.5 21.5 18.4A1.8 1.8 0 0 1 19.7 20H10.3A1.8 1.8 0 0 1 8.5 18.4Z" fill="#0078D4" />
      <rect x="2.2" y="6.8" width="10.4" height="10.4" rx="2" fill="#005A9E" />
      <ellipse cx="7.4" cy="12" rx="2.7" ry="3.2" stroke="#FFFFFF" stroke-width="1.7" />
    </svg>

    <!-- QQ Mail: Classic QQ Penguin / Yellow-Blue Envelope Brand -->
    <svg v-else-if="providerKey === 'qq'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="3.5" width="20" height="17" rx="4.2" fill="#1677FF" />
      <path d="M4.2 7.2 12 13.2l7.8-6" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="17.2" cy="16.2" r="4.4" fill="#FFD100" />
      <path d="M17.2 13.3c-1.5 0-2.5 1.15-2.5 2.75 0 1.45.95 2.45 2.5 2.45s2.5-1 2.5-2.45c0-1.6-1-2.75-2.5-2.75Z" fill="#1F2937" />
      <ellipse cx="17.2" cy="16.75" rx="1.4" ry="1.3" fill="#FFFFFF" />
      <path d="M15.15 16.35c.65.5 1.35.75 2.05.75s1.4-.25 2.05-.75" stroke="#E53935" stroke-width="1.05" stroke-linecap="round" />
      <ellipse cx="17.2" cy="15.35" rx=".75" ry=".42" fill="#FF9800" />
    </svg>

    <!-- Foxmail -->
    <svg v-else-if="providerKey === 'foxmail'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#1E88E5" />
      <path d="M5.5 7.5 12 12.2l6.5-4.7v8.8a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5V7.5Z" fill="#FFFFFF" fill-opacity="0.95" />
      <path d="M5.5 7.5 9.2 5.4l2.8 3.2 2.8-3.2 3.7 2.1-6.5 4.9-6.5-4.9Z" fill="#FF8F00" />
    </svg>

    <!-- NetEase 163 -->
    <svg v-else-if="providerKey === '163' || providerKey === 'netease-163'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#D81E06" />
      <text x="12" y="15.2" text-anchor="middle" fill="#FFFFFF" font-size="8.6" font-weight="800" font-family="system-ui, -apple-system, sans-serif" letter-spacing="-0.4">163</text>
    </svg>

    <!-- NetEase 126 -->
    <svg v-else-if="providerKey === '126' || providerKey === 'netease-126'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#009E49" />
      <text x="12" y="15.2" text-anchor="middle" fill="#FFFFFF" font-size="8.6" font-weight="800" font-family="system-ui, -apple-system, sans-serif" letter-spacing="-0.4">126</text>
    </svg>

    <!-- NetEase Yeah -->
    <svg v-else-if="providerKey === 'yeah' || providerKey === 'netease-yeah'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#00897B" />
      <text x="12" y="15" text-anchor="middle" fill="#FFFFFF" font-size="7.4" font-weight="800" font-family="system-ui, -apple-system, sans-serif">yeah</text>
    </svg>

    <!-- NetEase Enterprise (qiye.163) -->
    <svg v-else-if="providerKey === 'qiye-163'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#C62828" />
      <path d="M5.5 8.5 12 13l6.5-4.5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      <rect x="5.5" y="7.5" width="13" height="9.2" rx="1.6" stroke="#FFFFFF" stroke-width="1.6" />
    </svg>

    <!-- Tencent Exmail (腾讯企业邮 / 企业微信邮) -->
    <svg v-else-if="providerKey === 'exmail-qq'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#0052D9" />
      <path d="M5.5 8.2A1.7 1.7 0 0 1 7.2 6.5h9.6a1.7 1.7 0 0 1 1.7 1.7v7.6a1.7 1.7 0 0 1-1.7 1.7H7.2a1.7 1.7 0 0 1-1.7-1.7V8.2Z" fill="#FFFFFF" fill-opacity="0.16" stroke="#FFFFFF" stroke-width="1.5" />
      <path d="M6.2 7.8 12 12.6l5.8-4.8" stroke="#FFFFFF" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M16.5 14.5 18.8 16.8" stroke="#38BDF8" stroke-width="1.7" stroke-linecap="round" />
    </svg>

    <!-- Aliyun Mail (阿里企业邮: Iconic Orange [-]) -->
    <svg v-else-if="providerKey === 'aliyun' || providerKey === 'qiye-aliyun' || providerKey === 'aliyun-intl'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#FF6A00" />
      <path d="M7.6 8.6H6.2a1.4 1.4 0 0 0-1.4 1.4v4a1.4 1.4 0 0 0 1.4 1.4h1.4M16.4 8.6h1.4a1.4 1.4 0 0 1 1.4 1.4v4a1.4 1.4 0 0 1-1.4 1.4h-1.4M9.4 12h5.2" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>

    <!-- Huawei Cloud Mail -->
    <svg v-else-if="providerKey === 'huaweicloud'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#CF0A2C" />
      <path d="M12 16.5V7.5M12 16.5l-4.6-6.2M12 16.5l4.6-6.2M12 16.5l-6.2-2.4M12 16.5l6.2-2.4" stroke="#FFFFFF" stroke-width="1.65" stroke-linecap="round" />
    </svg>

    <!-- iCloud -->
    <svg v-else-if="providerKey === 'icloud'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#0EA5E9" />
      <path d="M8.5 16.2h7.6a2.7 2.7 0 0 0 .4-5.37 4.2 4.2 0 0 0-8.1-1.08A3.2 3.2 0 0 0 8.5 16.2Z" fill="#FFFFFF" />
    </svg>

    <!-- Sina Mail -->
    <svg v-else-if="providerKey === 'sina'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#E6162D" />
      <circle cx="11.5" cy="13.2" r="4.2" fill="#FFFFFF" />
      <circle cx="11.2" cy="13.5" r="1.8" fill="#1F2937" />
      <path d="M15.4 8.2a3.6 3.6 0 0 1 2.4 2.4M16.2 6.2a5.8 5.8 0 0 1 3.6 3.6" stroke="#FFD100" stroke-width="1.5" stroke-linecap="round" />
    </svg>

    <!-- Sohu Mail -->
    <svg v-else-if="providerKey === 'sohu'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="2.5" width="20" height="19" rx="4.5" fill="#F59E0B" />
      <path d="M6.2 8.5 12 13l5.8-4.5v7.2a1.2 1.2 0 0 1-1.2 1.2H7.4a1.2 1.2 0 0 1-1.2-1.2V8.5Z" fill="#FFFFFF" />
    </svg>

    <!-- Zoho -->
    <svg v-else-if="providerKey === 'zoho'" viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2.5" y="6.5" width="4.5" height="11" rx="1.2" fill="#E42527" />
      <rect x="7.5" y="6.5" width="4.5" height="11" rx="1.2" fill="#226DB4" />
      <rect x="12.5" y="6.5" width="4.5" height="11" rx="1.2" fill="#F9B21D" />
      <rect x="17.5" y="6.5" width="4" height="11" rx="1.2" fill="#089949" />
    </svg>

    <!-- Custom IMAP / SMTP -->
    <svg v-else viewBox="0 0 24 24" class="size-full" fill="none">
      <rect x="2" y="3" width="20" height="18" rx="4.2" fill="#64748B" />
      <rect x="5.5" y="7.5" width="13" height="9" rx="1.6" stroke="#FFFFFF" stroke-width="1.6" />
      <path d="M6.2 8.4 12 12.7l5.8-4.3" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </span>
</template>
