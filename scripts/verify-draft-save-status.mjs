import { readFileSync } from 'node:fs'

const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
  + readFileSync('apps/web/src/composables/compose-utils.ts', 'utf8')
const page = readFileSync('apps/web/src/pages/compose.vue', 'utf8')

assertIncludes(compose, "const draftSaveStatus = ref<'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'blocked'>('idle')", 'draft save status state')
assertIncludes(compose, "const draftSaveError = ref('')", 'draft save error state')
assertIncludes(compose, 'const lastDraftSavedAt = ref<string | null>(null)', 'last draft saved time state')
assertIncludes(compose, 'const draftSaveLabel = computed(() => {', 'draft save label computed')
assertIncludes(compose, "if (draftSaveStatus.value === 'saving') return '正在保存'", 'saving label')
assertIncludes(compose, "if (draftSaveStatus.value === 'pending') return '等待自动保存'", 'pending label')
assertIncludes(compose, "if (draftSaveStatus.value === 'saved') return lastDraftSavedAt.value", 'saved label with timestamp')
assertIncludes(compose, "if (draftSaveStatus.value === 'error') return draftSaveError.value", 'error label')
assertIncludes(compose, "draftSaveStatus.value = 'blocked'", 'blocked state for pending attachments')
assertIncludes(compose, "draftSaveError.value = '附件仍在上传或扫描，稍后自动保存'", 'blocked attachment message')
assertIncludes(compose, "draftSaveStatus.value = 'saving'", 'saving state before save')
assertIncludes(compose, "draftSaveStatus.value = 'saved'", 'saved state after save')
assertIncludes(compose, "draftSaveStatus.value = 'error'", 'error state after save failure')
assertIncludes(compose, "lastDraftSavedAt.value = new Date().toISOString()", 'save timestamp update')
assertIncludes(compose, 'lastDraftSavedAt.value = message.updatedAt', 'loaded draft saved timestamp')
assertIncludes(compose, 'draftSaveStatus.value !== \'saving\'', 'watch does not overwrite active save')
assertIncludes(compose, "draftSaveStatus.value = hasPendingAttachments() ? 'blocked' : 'pending'", 'compose changes mark draft pending')
assertIncludes(compose, 'draftSaveStatus,', 'status returned from composable')
assertIncludes(compose, 'draftSaveLabel,', 'label returned from composable')
assertIncludes(compose, 'function formatTime(value: string)', 'draft save timestamp formatter')

assertIncludes(page, 'draftSaveStatus,', 'page receives draft save status')
assertIncludes(page, 'draftSaveLabel,', 'page receives draft save label')
assertIncludes(page, 'function draftStatusClass(status: string)', 'page status class helper')
assertIncludes(page, "v-if=\"draftSaveStatus !== 'idle'\"", 'status hidden when idle')
assertIncludes(page, ':class="draftStatusClass(draftSaveStatus)"', 'status visual class binding')
assertIncludes(page, "draftSaveStatus === 'saving'", 'saving icon binding')
assertIncludes(page, "draftSaveStatus === 'saved'", 'saved icon binding')
assertIncludes(page, "draftSaveStatus === 'error' || draftSaveStatus === 'blocked'", 'error or blocked icon binding')
assertIncludes(page, '{{ draftSaveLabel }}', 'status label rendered')

console.log('draft save status verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
