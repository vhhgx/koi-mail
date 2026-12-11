// 裸机 `npm start` 此前不设 NODE_ENV，crypto 会静默回退到仓库里公开的开发密钥。
// 这里统一兜底为 production，跨平台且不引入额外依赖。
process.env.NODE_ENV ||= 'production'

await import('../dist/api/apps/api/src/index.js')