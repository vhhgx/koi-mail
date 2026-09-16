const ASCII_CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g

export function normalizeMailHost(value: string) {
  return value
    .replace(ASCII_CONTROL_CHARACTERS, '')
    .trim()
    .replace(/\.+$/, '')
    .toLowerCase()
}
