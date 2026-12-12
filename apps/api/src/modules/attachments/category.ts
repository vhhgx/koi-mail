export function classifyAttachmentCategory(contentType: string, filename: string): 'pdf' | 'image' | 'doc' | 'archive' | 'other' {
  const mime = (contentType || '').toLowerCase()
  const ext = (filename || '').toLowerCase()
  if (mime === 'application/pdf' || ext.endsWith('.pdf')) return 'pdf'
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp|heic|ico)$/i.test(ext)) return 'image'
  if (
    mime.includes('zip') || mime.includes('tar') || mime.includes('gzip') || mime.includes('rar') || mime.includes('7z')
    || /\.(zip|rar|7z|tar|gz|bz2|xz)$/i.test(ext)
  ) return 'archive'
  if (
    mime.includes('word') || mime.includes('excel') || mime.includes('spreadsheet') || mime.includes('powerpoint') || mime.includes('presentation')
    || mime.startsWith('text/') || mime === 'application/rtf' || mime === 'application/json'
    || /\.(docx?|xlsx?|pptx?|csv|txt|md|rtf|pages|numbers|key)$/i.test(ext)
  ) return 'doc'
  return 'other'
}

// 与 classifyAttachmentCategory 等价的 SQL 谓词。分类器按 pdf→image→archive→doc 优先级
// 短路，所以每一类都必须排除更高优先级的匹配，否则同一附件会被重复计入多个分类。
function attachmentCategoryPredicates() {
  const endsWithAny = (extensions: string[]) => extensions.map((extension) => ({ filename: { endsWith: extension } }))
  const containsAny = (needles: string[]) => needles.map((needle) => ({ contentType: { contains: needle } }))
  const pdf = { OR: [{ contentType: 'application/pdf' }, { filename: { endsWith: '.pdf' } }] }
  const image = { OR: [{ contentType: { startsWith: 'image/' } }, ...endsWithAny(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.heic', '.ico'])] }
  const archive = { OR: [...containsAny(['zip', 'tar', 'gzip', 'rar', '7z']), ...endsWithAny(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz'])] }
  const doc = {
    OR: [
      ...containsAny(['word', 'excel', 'spreadsheet', 'powerpoint', 'presentation']),
      { contentType: { startsWith: 'text/' } },
      { contentType: 'application/rtf' },
      { contentType: 'application/json' },
      ...endsWithAny(['.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.csv', '.txt', '.md', '.rtf', '.pages', '.numbers', '.key']),
    ],
  }
  return { pdf, image, archive, doc }
}

export function attachmentCategoryWhere(category: string) {
  const { pdf, image, archive, doc } = attachmentCategoryPredicates()
  if (category === 'pdf') return pdf
  if (category === 'image') return { AND: [image, { NOT: pdf }] }
  if (category === 'archive') return { AND: [archive, { NOT: pdf }, { NOT: image }] }
  if (category === 'doc') return { AND: [doc, { NOT: pdf }, { NOT: image }, { NOT: archive }] }
  return { NOT: { OR: [pdf, image, archive, doc] } }
}
