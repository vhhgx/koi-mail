export function serializeAgentAccountLocal(account: {
  id: string
  email: string
  provider: string
  displayName: string | null
  status: string
  isAgentDedicated?: boolean
  defaultAgentAppId?: string | null
}) {
  return {
    id: account.id,
    email: account.email,
    provider: account.provider,
    displayName: account.displayName,
    status: account.status,
    isAgentDedicated: Boolean(account.isAgentDedicated),
    defaultAgentAppId: account.defaultAgentAppId ?? null,
  }
}

export function buildAgentSenderSelectionHint(mailboxes: Array<{
  account: { id: string, email: string }
  isDefaultSender: boolean
  permission: { canSend: boolean }
}>) {
  const sendableMailboxes = mailboxes.filter((mailbox) => mailbox.permission.canSend)
  const defaultSenders = sendableMailboxes.filter((mailbox) => mailbox.isDefaultSender)
  if (defaultSenders.length > 1) {
    return {
      required: true,
      reason: 'default_sender_ambiguous',
      message: 'Agent 默认发件邮箱配置不唯一，请在设置中心修正，或在发信工具参数中显式指定 accountId。',
      accountIds: defaultSenders.map((mailbox) => mailbox.account.id),
    }
  }
  if (!defaultSenders.length && sendableMailboxes.length > 1) {
    return {
      required: true,
      reason: 'account_required',
      message: 'Agent 已授权多个可发信邮箱，但未设置默认发件邮箱；调用 send_message、create_draft 或 reply_message 时请指定 accountId，或先设置默认发件邮箱。',
      accountIds: sendableMailboxes.map((mailbox) => mailbox.account.id),
    }
  }
  return null
}
