import multer from '@koa/multer'
import { MAX_ATTACHMENT_BYTES } from '../modules/attachments/limits.js'
import { createHttpError } from '../shared/errors.js'
import { isBlockedAttachmentType } from '../../../../server/utils/attachments.js'

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: 1,
    fields: 4,
    fieldSize: 1024 * 1024,
    parts: 8,
  },
  // 客户端 MIME 不可信，但危险扩展名可以在入口就拒掉，避免无谓的内存占用与扫描开销。
  fileFilter: (_req, file, callback) => {
    if (isBlockedAttachmentType(file.originalname, file.mimetype)) {
      callback(createHttpError(400, '该类型附件不允许上传', 'ATTACHMENT_TYPE_BLOCKED'), false)
      return
    }
    callback(null, true)
  },
})
