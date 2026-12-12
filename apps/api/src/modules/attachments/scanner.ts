import { getAttachmentFileExtension } from './files.js'
import { getClamAvConfig } from './clamav.js'
import { getUnknownErrorMessage } from '../../shared/errors.js'
import { scanAttachmentWithClamAv, type ScanResult } from '../../../../../server/utils/attachments.js'

export async function scanAttachmentContentLocal(filename: string, contentType: string, content: Buffer | null): Promise<ScanResult> {
  const localScan = scanAttachmentWithLocalPolicy(filename, contentType, content)
  if (localScan.scanStatus !== 'clean') return localScan

  const clamAvConfig = getClamAvConfig(process.env)
  if (!clamAvConfig || !content) return localScan

  try {
    return await scanAttachmentWithClamAv(content, clamAvConfig)
  } catch (error) {
    return {
      scanStatus: clamAvConfig.failClosed ? 'infected' : 'skipped',
      scanVerdict: 'external_scan_failed',
      scanDetail: `ClamAV 扫描失败：${getUnknownErrorMessage(error)}`,
      scannedAt: new Date(),
    }
  }
}

function scanAttachmentWithLocalPolicy(filename: string, contentType: string, content: Buffer | null): ScanResult {
  const scannedAt = new Date()
  if (!content) {
    return {
      scanStatus: 'skipped',
      scanVerdict: 'content_unavailable',
      scanDetail: '附件内容未保存，无法扫描',
      scannedAt,
    }
  }

  const extension = getAttachmentFileExtension(filename)
  const normalizedContentType = contentType.toLowerCase()
  const blockedExecutableExtensions = new Set(['com', 'cpl', 'dll', 'exe', 'hta', 'jse', 'lnk', 'msi', 'pif', 'scr', 'vbs', 'wsf'])
  if (
    blockedExecutableExtensions.has(extension)
    || normalizedContentType.startsWith('application/x-msdownload')
    || normalizedContentType.startsWith('application/x-msdos-program')
  ) {
    return {
      scanStatus: 'infected',
      scanVerdict: 'blocked_file_type',
      scanDetail: '附件属于高危可执行程序，已被安全策略拦截',
      scannedAt,
    }
  }

  if (content.includes(Buffer.from('EICAR-STANDARD-ANTIVIRUS-TEST-FILE'))) {
    return {
      scanStatus: 'infected',
      scanVerdict: 'eicar_test_signature',
      scanDetail: '检测到 EICAR 测试病毒签名',
      scannedAt,
    }
  }

  return {
    scanStatus: 'clean',
    scanVerdict: 'local_policy_clean',
    scanDetail: null,
    scannedAt,
  }
}
