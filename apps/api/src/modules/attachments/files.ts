export function formatBytes(value: number) {
  return value >= 1024 * 1024
    ? `${Math.round(value / 1024 / 1024)}MB`
    : `${Math.round(value / 1024)}KB`
}
