#!/usr/bin/env tsx
import { stdin, stderr, stdout, exit } from 'node:process'
import { forwardRawEmail, readForwardOptions, readOptionMap } from './lumina-forward-common'

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    printHelp()
    exit(0)
  }

  const options = readForwardOptions(readOptionMap(args), process.env)
  const result = await forwardRawEmail(await readStdin(), options)
  stdout.write(`${result.text}\n`)
}

function printHelp() {
  stdout.write(`lumina-forward-gateway

从 stdin 读取 RFC822 原始邮件，解析后签名提交到 Lumina Mail 专属 Agent 邮箱转发 webhook。

Usage:
  lumina-forward-gateway --url http://localhost:3000/api/agent-dedicated/forwarded-messages/webhook --target-account-id <accountId> --secret <secret> < message.eml

Options:
  --url                 Lumina 转发 webhook URL，也可用 LUMINA_FORWARD_WEBHOOK_URL
  --target-account-id   目标专属 Agent 邮箱 Account ID，也可用 LUMINA_FORWARD_TARGET_ACCOUNT_ID
  --secret              webhook HMAC 密钥，也可用 LUMINA_FORWARD_WEBHOOK_SECRET
  --source-provider     来源标识，默认 service-provider-forward
  --source-mailbox      服务商侧来源邮箱
  --original-recipient  原始收件人，未传时尝试从 To / Delivered-To 推断
  --external-id         外部去重 ID，未传时优先使用 Message-ID
  --timeout-ms          HTTP 超时，默认 15000
`)
}

function readStdin() {
  const chunks: Buffer[] = []
  return new Promise<Buffer>((resolve, reject) => {
    stdin.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
    stdin.on('error', reject)
    stdin.on('end', () => resolve(Buffer.concat(chunks)))
  })
}

main().catch((error) => {
  stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  exit(1)
})
