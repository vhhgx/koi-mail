export type StoredZipEntry = {
  name: string
  content: Buffer
  modifiedAt?: Date | null
}

type CentralDirectoryRecord = {
  header: Buffer
}

const crcTable = buildCrcTable()

export function buildStoredZip(entries: StoredZipEntry[]) {
  const chunks: Buffer[] = []
  const centralDirectory: CentralDirectoryRecord[] = []
  let offset = 0

  for (const entry of entries) {
    const filename = Buffer.from(entry.name, 'utf8')
    const content = entry.content
    const crc = crc32(content)
    const { time, date } = toDosDateTime(entry.modifiedAt ?? new Date())
    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0x0800, 6)
    localHeader.writeUInt16LE(0, 8)
    localHeader.writeUInt16LE(time, 10)
    localHeader.writeUInt16LE(date, 12)
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(content.length, 18)
    localHeader.writeUInt32LE(content.length, 22)
    localHeader.writeUInt16LE(filename.length, 26)
    localHeader.writeUInt16LE(0, 28)

    chunks.push(localHeader, filename, content)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0x0800, 8)
    centralHeader.writeUInt16LE(0, 10)
    centralHeader.writeUInt16LE(time, 12)
    centralHeader.writeUInt16LE(date, 14)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(content.length, 20)
    centralHeader.writeUInt32LE(content.length, 24)
    centralHeader.writeUInt16LE(filename.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)

    centralDirectory.push({
      header: Buffer.concat([centralHeader, filename]),
    })
    offset += localHeader.length + filename.length + content.length
  }

  const centralOffset = offset
  for (const record of centralDirectory) {
    chunks.push(record.header)
    offset += record.header.length
  }
  const centralSize = offset - centralOffset
  const endHeader = Buffer.alloc(22)
  endHeader.writeUInt32LE(0x06054b50, 0)
  endHeader.writeUInt16LE(0, 4)
  endHeader.writeUInt16LE(0, 6)
  endHeader.writeUInt16LE(entries.length, 8)
  endHeader.writeUInt16LE(entries.length, 10)
  endHeader.writeUInt32LE(centralSize, 12)
  endHeader.writeUInt32LE(centralOffset, 16)
  endHeader.writeUInt16LE(0, 20)
  chunks.push(endHeader)

  return Buffer.concat(chunks)
}

export function uniqueZipEntryName(filename: string, used = new Set<string>()) {
  const normalized = normalizeZipEntryName(filename)
  if (!used.has(normalized)) {
    used.add(normalized)
    return normalized
  }

  const dotIndex = normalized.lastIndexOf('.')
  const base = dotIndex > 0 ? normalized.slice(0, dotIndex) : normalized
  const extension = dotIndex > 0 ? normalized.slice(dotIndex) : ''
  let counter = 2
  while (used.has(`${base} (${counter})${extension}`)) {
    counter += 1
  }
  const value = `${base} (${counter})${extension}`
  used.add(value)
  return value
}

function normalizeZipEntryName(filename: string) {
  const cleaned = filename
    .replace(/[\\/]+/g, '_')
    .replace(/[\u0000-\u001f\u007f]+/g, '_')
    .trim()
  return cleaned || 'attachment'
}

function crc32(buffer: Buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]
  }
  return (crc ^ 0xffffffff) >>> 0
}

function buildCrcTable() {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let value = i
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[i] = value >>> 0
  }
  return table
}

function toDosDateTime(date: Date) {
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107)
  const month = date.getMonth() + 1
  const day = date.getDate()
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const seconds = Math.floor(date.getSeconds() / 2)
  return {
    time: (hours << 11) | (minutes << 5) | seconds,
    date: ((year - 1980) << 9) | (month << 5) | day,
  }
}
