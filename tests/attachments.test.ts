import { describe, expect, it } from 'vitest'
import {
  MAX_ATTACHMENT_BYTES,
  MAX_INCOMING_ATTACHMENT_COUNT,
  MAX_INCOMING_TOTAL_BYTES,
  isBlockedAttachmentType,
  prepareIncomingAttachments,
} from '../server/utils/attachments.js'

function attachment(filename: string, bytes: number, declaredSize?: number) {
  return {
    filename,
    contentType: 'application/octet-stream',
    content: Buffer.alloc(bytes, 1),
    size: declaredSize ?? bytes,
    cid: null,
    contentDisposition: 'attachment',
  } as never
}

describe('prepareIncomingAttachments', () => {
  it('caps the number of attachments', () => {
    const many = Array.from({ length: MAX_INCOMING_ATTACHMENT_COUNT + 20 }, (_, i) => attachment(`f${i}.bin`, 8))
    expect(prepareIncomingAttachments(many)).toHaveLength(MAX_INCOMING_ATTACHMENT_COUNT)
  })

  it('uses actual byte length, not the declared size', () => {
    // 声明 1 字节但实际 200MB：此前会按声明值判定落盘，把大 buffer 塞进 SQLite。
    const [item] = prepareIncomingAttachments([attachment('big.bin', 200 * 1024 * 1024, 1)])
    expect(item!.size).toBe(200 * 1024 * 1024)
    expect(item!.content).toBeNull()
  })

  it('drops content for a single attachment over the per-file cap', () => {
    const [item] = prepareIncomingAttachments([attachment('huge.bin', MAX_ATTACHMENT_BYTES + 1)])
    expect(item!.content).toBeNull()
    expect(item!.size).toBe(MAX_ATTACHMENT_BYTES + 1)
  })

  it('keeps content at exactly the per-file cap', () => {
    const [item] = prepareIncomingAttachments([attachment('edge.bin', MAX_ATTACHMENT_BYTES)])
    expect(item!.content).not.toBeNull()
  })

  it('enforces a cumulative byte cap across attachments', () => {
    const chunk = 40 * 1024 * 1024
    const items = prepareIncomingAttachments(
      Array.from({ length: 10 }, (_, i) => attachment(`part${i}.bin`, chunk)),
    )
    const keptBytes = items.reduce((sum, item) => sum + (item.content?.length ?? 0), 0)
    expect(keptBytes).toBeLessThanOrEqual(MAX_INCOMING_TOTAL_BYTES)
    expect(items.filter((item) => item.content === null).length).toBeGreaterThan(0)
    // 被丢弃的附件仍保留元数据，用户能看到它存在但不可下载。
    expect(items).toHaveLength(10)
    expect(items.every((item) => item.filename.length > 0)).toBe(true)
  })

  it('treats empty content as unavailable', () => {
    const [item] = prepareIncomingAttachments([attachment('empty.bin', 0)])
    expect(item!.content).toBeNull()
  })
})

describe('isBlockedAttachmentType', () => {
  it('blocks executables, scripts and disk images', () => {
    for (const name of ['payload.exe', 'run.bat', 'run.cmd', 'shell.ps1', 'macro.docm', 'disk.iso', 'app.jar', 'hack.vbs', 'link.lnk']) {
      expect(isBlockedAttachmentType(name, 'application/octet-stream'), name).toBe(true)
    }
  })

  it('blocks by content type even with an innocuous extension', () => {
    expect(isBlockedAttachmentType('notes.txt', 'application/x-msdownload')).toBe(true)
    expect(isBlockedAttachmentType('notes.txt', 'application/x-powershell')).toBe(true)
    expect(isBlockedAttachmentType('report.docx', 'application/vnd.ms-word.document.macroEnabled.12')).toBe(true)
  })

  it('is case insensitive', () => {
    expect(isBlockedAttachmentType('PAYLOAD.EXE', 'APPLICATION/X-MSDOWNLOAD')).toBe(true)
  })

  it('allows ordinary documents and images', () => {
    for (const [name, type] of [['report.pdf', 'application/pdf'], ['photo.png', 'image/png'], ['sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['notes.txt', 'text/plain']] as const) {
      expect(isBlockedAttachmentType(name, type), name).toBe(false)
    }
  })
})