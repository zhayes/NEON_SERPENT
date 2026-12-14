# 霓虹蛇行 / NEON SERPENT

霓虹街机风网页贪吃蛇。本仓库当前处于 **M2 战役框架** 开发中：关卡数据层（`LevelDef` + Zod + ASCII 解析 + 注册表）与 `validate:levels` 校验器已完成，目标/星级/关卡选择/存档与第 1 章关卡仍在实现。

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
npm run validate:levels # 关卡数据校验（尺寸/出生点/重叠/可达性）
npm run test:e2e  # Playwright 冒烟测试（首次需 npx playwright install chromium）
npm run verify    # typecheck + lint + validate:levels + test + build
```

## 操作

- 方向键 / WASD：转向
- `P` / `Esc`：暂停 / 继续（窗口失焦、页面隐藏时自动暂停）
- `R`：重开本局
- `?debug=1`：显示调试覆盖层（FPS、tick 耗时、实体数、seed、phase）；开发模式下默认显示

## 目录

```txt
src/
├── main.tsx              # 入口：字体、设计令牌、全局样式、挂载 React
├── app/                  # React 壳
│   ├── App.tsx           # 屏幕路由（menu / campaign / game / result / settings / stats）
│   ├── game/             # 画布主题、HUD 数据与格式化
│   ├── shell/            # AppShell 状态机、useEndlessGame 固定步长循环
│   └── screens/          # 主菜单、无尽游戏、结算、设置与占位页
├── game/core/            # 纯 TS 引擎内核（无 DOM / React）
├── game/render/          # 只读快照的 Canvas 渲染器与粒子池
├── game/systems/         # 食物、连击、计分等无副作用规则
└── styles/               # 设计令牌与全局样式
tests/
├── unit/                 # Vitest 单元测试
└── e2e/                  # Playwright 冒烟测试
```

`@/` 映射到 `src/`。引擎层禁止 import React、访问 DOM 或使用 `Math.random()`。
