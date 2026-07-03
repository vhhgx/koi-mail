import { readFileSync } from 'node:fs'

const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
const page = readFileSync('apps/web/src/pages/compose.vue', 'utf8')

assertIncludes(compose, 'type ComposeRecoveryConflict = {', 'recovery conflict type')
assertIncludes(compose, 'const pendingRecoverySnapshot = ref<ComposeRecoverySnapshot | null>(null)', 'pending local recovery snapshot')
assertIncludes(compose, 'const recoveryConflict = ref<ComposeRecoveryConflict | null>(null)', 'recovery conflict state')
assertIncludes(compose, 'pendingRecoverySnapshot.value = restoredRecoverySnapshot', 'local snapshot is deferred before conflict check')
assertIncludes(compose, 'resolvePendingRecoverySnapshot()', 'pending recovery is evaluated after draft data loads')
assertIncludes(compose, 'function resolvePendingRecoverySnapshot()', 'pending recovery resolver')
assertIncludes(compose, 'findRecoveryServerDraft(snapshot, drafts)', 'server draft matching during recovery')
assertIncludes(compose, 'isRecoveredComposeEquivalentToDraft(snapshot.compose, serverDraft)', 'equivalent local/server draft detection')
assertIncludes(compose, 'recoveryConflict.value = createRecoveryConflict(snapshot, serverDraft)', 'conflict state creation')
assertIncludes(compose, "function resolveRecoveryConflict(action: 'local' | 'server' | 'discard')", 'conflict action resolver')
assertIncludes(compose, "applyRecoverySnapshot(snapshot, '已恢复本地版本')", 'restore local action')
assertIncludes(compose, "loadDraft(serverDraft)", 'use server draft action')
assertIncludes(compose, "operationNotice.value = '已丢弃本地恢复内容'", 'discard local action')
assertIncludes(compose, 'if (pendingRecoverySnapshot.value || recoveryConflict.value) {', 'autosave/default signature guarded while conflict is unresolved')
assertIncludes(compose, 'function findRecoveryServerDraft', 'server draft finder')
assertIncludes(compose, 'function createRecoveryConflict', 'conflict summary helper')
assertIncludes(compose, 'recoveryConflict,', 'conflict returned from composable')
assertIncludes(compose, 'resolveRecoveryConflict,', 'conflict action returned from composable')

assertIncludes(page, 'recoveryConflict,', 'page receives recovery conflict')
assertIncludes(page, 'resolveRecoveryConflict,', 'page receives conflict resolver')
assertIncludes(page, 'v-if="recoveryConflict"', 'conflict prompt is rendered conditionally')
assertIncludes(page, '发现本地恢复内容与服务端草稿不一致', 'conflict prompt title')
assertIncludes(page, '恢复本地版本', 'restore local button')
assertIncludes(page, "resolveRecoveryConflict('local')", 'restore local click handler')
assertIncludes(page, '使用服务端草稿', 'use server button')
assertIncludes(page, "resolveRecoveryConflict('server')", 'use server click handler')
assertIncludes(page, '丢弃本地版本', 'discard local button')
assertIncludes(page, "resolveRecoveryConflict('discard')", 'discard click handler')
assertIncludes(page, 'recoveryConflict.localAttachmentCount', 'local attachment summary')
assertIncludes(page, 'recoveryConflict.serverAttachmentCount', 'server attachment summary')

console.log('draft recovery conflict verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
