# 霓虹蛇行 / NEON SERPENT

霓虹街机风网页贪吃蛇。本仓库当前处于 **M1 核心无尽可玩** 阶段：M0 工程骨架与设计系统已建立，纯逻辑引擎内核（固定 tick、确定性 RNG、蛇/食物/碰撞/连击/计分）已完成。

完整设计文档见 [`AGENTS.md`](./AGENTS.md) 与 [`docs/README.md`](./docs/README.md)。

## 环境要求

- Node.js ≥ 20.19
- npm（唯一包管理器）

## 常用命令

```bash
npm install       # 安装依赖
npm run dev       # 本地开发
npm run build     # 类型检查 + 生产构建
npm run preview   # 预览生产构建
npm run typecheck # tsc --noEmit
npm run lint      # ESLint 9 flat config
npm run format    # Prettier 写入
npm run test      # Vitest 单元/集成测试
npm run test:e2e  # Playwright 冒烟测试（首次需 npx playwright install chromium）
npm run verify    # typecheck + lint + test + build
```

## 目录

```txt
src/
├── main.tsx              # 入口：字体、设计令牌、全局样式、挂载 React
├── app/                  # React 壳
│   ├── App.tsx           # 屏幕路由（menu / campaign / game / result / settings / stats）
│   ├── shell/            # AppShell 状态机、Canvas 装饰背景
│   └── screens/          # 主菜单、设置与各屏幕占位页
├── game/core/            # 纯 TS 引擎内核（无 DOM / React）
├── game/systems/         # 食物、连击、计分等无副作用规则
└── styles/               # 设计令牌与全局样式
tests/
├── unit/                 # Vitest 单元测试
└── e2e/                  # Playwright 冒烟测试
```

`@/` 映射到 `src/`。引擎层禁止 import React、访问 DOM 或使用 `Math.random()`。
