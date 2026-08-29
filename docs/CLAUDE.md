# Lumina Mail 项目规范

## 视觉标准 (UI-UX-PRO-MAX)
- **设计风格**：极致现代 SaaS 感 (参考 Linear, Vercel)。
- **核心组件**：必须使用 Radix Vue (Shadcn-Vue) + Tailwind CSS。
- **布局**：Bento Grid (便当盒布局)，容器圆角统一为 `rounded-xl` (12px) 或 `rounded-2xl`。
- **材质**：侧边栏和对话框必须使用 `backdrop-blur-md` + `bg-white/10` (或深色模式下的对应色)。
- **动效**：使用 Motion One 进行列表进入和状态切换动画。
- **色彩**：Zinc 为主色调，Indigo-500 为功能点缀色。

## 技术栈规范
- **框架**：Nuxt 4 (Stable) + Vue 3。
- **后端**：Nitro Server (server/ 目录)，使用 ImapFlow。
- **代码风格**：使用 Composition API (<script setup>)，严格 TypeScript。
