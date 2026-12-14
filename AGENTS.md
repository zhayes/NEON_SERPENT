# AGENTS.md — 《霓虹蛇行 / NEON SERPENT》开发手册

> 本文件是所有 AI / 人类开发者的唯一入口。开始任何任务前：先读本文件，再读 `docs/README.md`，最后按任务读对应专题文档。
>
> **冲突处理原则**：文档描述设计意图，测试描述行为事实。两者冲突时不要默默改代码，先在对齐结论后同时更新文档与测试。

---

## 1. 项目速览

| 项 | 内容 |
| --- | --- |
| 产品 | 网页贪吃蛇，霓虹街机风，单机，无后端 |
| 内容量 | 5 章 × 6 关 = 30 个战役关卡 + 无尽模式 + 每日挑战 |
| 平台 | 桌面浏览器（键盘）与移动浏览器（触控），横竖屏均可玩 |
| 性能目标 | 60fps；1080p 下渲染 < 6ms/帧；逻辑 tick < 1ms |
| 技术栈 | Vite 7 + TypeScript(strict) + React 19（UI 壳） + Canvas 2D（游戏画面） + Zustand（元状态） + Zod（存档校验） |
| 测试 | Vitest（单元/集成） + Playwright（端到端冒烟） |
| 语言 | UI 默认简体中文，预留英文文案键 |

**一句话体验目标**：像 80 年代街机厅里的霓虹灯牌活了过来——操作零延迟、吃到东西有爆炸般的反馈、每一关都有一个新花样。

---

## 2. 阅读顺序

1. `AGENTS.md`（本文件）
2. `docs/README.md` — 文档地图与术语
3. `docs/01-vision-and-scope.md` — 产品边界，先确认“不做什么”
4. `docs/02-tech-stack-and-architecture.md` — 架构与不变量
5. 与任务相关的专题文档（关卡 / 道具 / 敌人 / UI / 音频 / 存档 / 测试）
6. `docs/11-roadmap.md` — 当前里程碑，只做里程碑内的事

---

## 3. 常用命令

```bash
npm install          # 安装依赖
npm run dev          # 本地开发（Vite）
npm run build        # 类型检查 + 生产构建
npm run preview      # 预览生产构建
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint
npm run format       # Prettier 写入
npm run test         # Vitest 单次运行
npm run test:watch   # Vitest watch
npm run test:e2e     # Playwright 冒烟测试
npm run verify       # typecheck + lint + validate:levels + test + build（提交前必跑）
```

约定：Node ≥ 20；包管理器只用 `npm`，不要混用 pnpm/yarn；不要提交 `node_modules`、`dist`、`test-results`。

---

## 4. 技术选型（锁定）

| 领域 | 选择 | 说明 |
| --- | --- | --- |
| 构建 | Vite 7 | 启动快、原生 ESM、生态稳定 |
| 语言 | TypeScript strict | `noUncheckedIndexedAccess` 开启 |
| UI 壳 | React 19 | 菜单/关卡选择/结算/设置等复杂界面 |
| 游戏画面 | Canvas 2D | 网格游戏无需 WebGL；可控、轻量、测试友好 |
| 元状态 | Zustand 5 | 设置、进度、解锁；不承载逐帧游戏状态 |
| 存档校验 | Zod 4 | 版本迁移 + 容错 |
| 样式 | 原生 CSS + 设计令牌 | 不用 Tailwind，避免风格被工具类带偏 |
| 字体 | `@fontsource/space-grotesk`、`@fontsource/jetbrains-mono` | 本地打包，禁止 CDN |
| 音效 | WebAudio 程序化合成 | 零音频资源，详见 `docs/08-audio.md` |
| 测试 | Vitest + Playwright | 引擎 headless 可测 |

**不引入**：Phaser/Pixi/Three 等游戏引擎，Tailwind，组件库（MUI/AntD），联网 SDK。新增依赖必须先写 ADR（`docs/adr/`），说明体积、维护性、替代方案。

---

## 5. 目标目录结构

```
game_demo/
├── AGENTS.md
├── docs/                      # 设计文档（本项目的源真相之一）
├── public/                    # favicon 等静态资源
├── src/
│   ├── main.tsx               # 入口
│   ├── app/                   # React 壳：路由、屏幕、错误边界
│   │   ├── App.tsx
│   │   ├── screens/           # Menu / Campaign / LevelIntro / Result / Settings / Stats ...
│   │   └── shell/             # 布局、转场、全局快捷键
│   ├── game/                  # 纯 TS 游戏引擎（禁止 DOM / React）
│   │   ├── core/              # engine, grid, snake, rng, events, config, types
│   │   ├── systems/           # food, combo, powerup, hazard, enemy, boss, objective, spawner
│   │   ├── levels/            # schema, registry, definitions/chapter1..5, validate
│   │   ├── render/            # canvas renderer, layers, fx, theme
│   │   ├── audio/             # WebAudio engine, synth, music
│   │   └── input/             # keyboard, touch, (gamepad P2)
│   ├── state/                 # metaStore, saveSchema, persistence, migrations
│   ├── ui/                    # 可复用 UI 组件、HUD、设计系统
│   └── shared/                # 事件总线、数学、通用类型
├── tests/
│   ├── unit/
│   ├── integration/           # headless 引擎脚本回放
│   └── e2e/
└── scripts/                   # 关卡校验、性能基准等
```

**路径别名**：`@/` → `src/`。跨层引用只允许：`app → ui/game/state`，`ui → state/shared`，`game → shared`。`game` 不得依赖 `app/ui/state`。

---

## 6. 架构不变量（硬规则，评审必查）

1. **引擎纯净**：`src/game/**` 不 import React、不访问 `window`、`document`、`localStorage`、`Audio`。可在 Node 中直接 `new GameEngine()` 跑模拟。
2. **单一状态源**：运行中的蛇、食物、道具、敌人、分数只在引擎实例内。React 只通过快照/事件读取，禁止复制可变游戏状态。
3. **确定性**：所有随机数走 `Rng`（seed 注入），**禁止 `Math.random()`**。相同 seed + 相同输入序列 = 相同结果。每日挑战依赖此规则。
4. **固定时间步**：逻辑由固定 tick 驱动（速度 = 每秒格数），渲染用 rAF 插值。**禁止用 `setInterval` / `setTimeout` 驱动游戏逻辑**。
5. **配置集中**：所有可调数值在 `src/game/core/config.ts` 或关卡定义中；代码里不出现魔法数字（0/1/±1 等结构性常量除外）。
6. **事件驱动表现**：引擎只发类型化 `GameEvent`（吃食物、受伤、道具、关卡完成等）。音频、粒子、HUD 订阅事件；引擎不直接播声音、不碰 DOM。
7. **渲染只读**：renderer 只读状态，不修改状态；副作用仅限 Canvas 绘制与本地 FX 池。
8. **输入先缓冲**：按键/滑动写入长度 2 的输入队列，由 tick 消费。禁止直接改写蛇方向。
9. **存档版本化**：存档带 `version`，Zod 校验，必须提供迁移函数；未知字段丢弃，缺失字段补默认值。
10. **资源本地化**：无 CDN、无运行时下载、无第三方统计脚本。
11. **触控等价**：任何键盘可完成的操作必须有触控路径；反之亦然。
12. **可测试**：新增规则必须能用 headless 引擎 + 脚本输入复现。

---

## 7. 编码规范

- TypeScript strict；禁止 `any`（用 `unknown` + 类型收窄）；导出类型优先 `interface`，联合类型用 `type`。
- 命名：类型/组件 `PascalCase`，函数/变量 `camelCase`，常量 `UPPER_SNAKE_CASE`，文件 `kebab-case.ts`（React 组件文件 `PascalCase.tsx`）。
- 文件职责单一：单文件超过 ~300 行时考虑拆分；单函数超过 ~50 行时考虑拆分。
- 纯函数优先；系统函数签名统一为 `update(state, ctx, dt)` 形态，便于测试。
- 事件与存档结构必须导出类型，禁止字符串魔法值。
- 注释只写“为什么”，不写“是什么”；数值调参必须在 `config.ts` 留一行来源说明。
- 错误处理：关卡定义非法时在开发期直接 throw（fail fast）；生产期回退到安全默认并记录 `console.error`。
- 不写 `console.log` 进提交；调试用 `debug()` 且受 `import.meta.env.DEV` 控制。
- 提交信息用 Conventional Commits：`feat(level): add 3-4 conveyor level`。

---

## 8. 内容扩展手册

### 8.1 新增一个关卡

1. 在 `src/game/levels/definitions/chapterN.ts` 增加 `LevelDef`，使用 ASCII 地图（见 `docs/04-levels-and-campaign.md` 的字符表）。
2. 在 `registry.ts` 注册；确保 id 唯一、章节/序号连续。
3. 跑 `npm run validate:levels`（脚本）确认：出生点合法、目标可达、道具/障碍不重叠、地图尺寸正确。
4. 增加一条 headless 集成测试：模拟最少操作完成目标，断言 `levelComplete`。
5. 更新 `docs/04-levels-and-campaign.md` 的关卡表（名称、目标、星级条件）。
6. 手动试玩：键盘与触控各一遍，记录手感问题。

### 8.2 新增一个道具

1. `PowerUpId` 联合类型 + 配置表（持续时间、权重、图标、颜色、可叠加规则）。
2. 在 `powerUpSystem` 实现效果；涉及碰撞的规则同步更新 `docs/06-hazards-enemies-boss.md` 的碰撞矩阵。
3. 渲染图标（形状 + 颜色双编码，色盲可辨）；加入音效事件。
4. 单元测试：拾取、计时、结束、与护盾/相位/受伤的交互。
5. 更新 `docs/05-powerups.md` 与关卡可用道具列表。

### 8.3 新增一种障碍 / 敌人

1. 先写规则：移动、碰撞、可摧毁性、反制手段、生成约束（见文档模板）。
2. 在 `types.ts` 增加联合类型与配置；实现 update + collision。
3. 渲染必须有“预警/读秒”状态；危险物不得瞬杀。
4. 测试：正碰、侧碰、相位穿越、护盾吸收、Blast 清除。
5. 更新专题文档与关卡使用表。

### 8.4 调数值

只改 `config.ts` / 关卡定义，不改系统逻辑；同步更新 `docs/03-core-gameplay.md` 的数值表；跑平衡测试（见 `docs/10-testing-and-quality.md`）。

---

## 9. 存档与兼容

- 键名：`neon-snake.save.v1`；当前 `version: 1`。
- 写入：变更后 500ms 防抖；`visibilitychange → hidden` 与 `beforeunload` 强制落盘。
- 读取：Zod 校验失败 → 备份原串到 `neon-snake.save.corrupt` → 使用默认档，不崩溃。
- 迁移：`migrations[from]` 逐版本升级；禁止跳过版本。
- 禁止把运行中的游戏状态写入存档。
- 新增字段必须可选并有默认值；删除字段必须在迁移中显式处理。

---

## 10. 测试与验收

提交前必须通过：

```bash
npm run verify
```

最低测试要求：

- 新增/修改引擎规则：至少 1 条单元测试（边界、反向输入、碰撞、计时）。
- 新增关卡：1 条 headless 完成性测试。
- 新 UI 屏幕：1 条 Playwright 冒烟（能进入、能返回、无 console error）。
- 涉及存档：迁移测试 + 损坏存档容错测试。
- 涉及性能：`npm run bench` 记录 tick/render 均值，不得回退 >20%。

**手测清单**：桌面键盘、手机触控、暂停/恢复、失焦自动暂停、刷新后进度保留、减少动态效果模式、色盲模式。

---

## 11. 完成定义（DoD）

一个任务只有同时满足以下条件才算完成：

- [ ] `npm run verify` 全绿。
- [ ] 逻辑有测试；测试覆盖失败路径。
- [ ] 键盘与触控都可操作；移动端无页面滚动/缩放干扰。
- [ ] 60fps（低端机 ≥ 45fps）；热循环无明显对象分配。
- [ ] 无 console error/warning；无内存泄漏（事件/监听器有清理）。
- [ ] 受 `prefers-reduced-motion` 与游戏内“减少动态效果”控制。
- [ ] 文档与数值表同步更新。
- [ ] 手动试玩通过，PR/提交说明包含复现步骤与验收结果。
- [ ] 未引入未经批准的依赖。

---

## 12. AI 协作流程

每次任务按此顺序：

1. **确认范围**：明确属于哪个里程碑（`docs/11-roadmap.md`），不做范围外功能。
2. **读文档**：读对应专题，列出将要触碰的不变量。
3. **先写测试/验收条件**，再实现。
4. **小步提交**：一个提交只做一件事；消息写清 `feat/fix/refactor/docs/test`。
5. **自检**：跑 `verify` + 手测路径；更新文档。
6. **汇报**：改了什么、验证了什么、遗留什么、下一步建议。

遇到设计空白时：选择与现有文档最一致、实现最简单、可逆的方案，并在 PR 说明中记录决策；不要引入新玩法世界观。

---

## 13. 禁止事项

- ❌ 用 `setInterval` / `setTimeout` / `requestAnimationFrame` 驱动游戏逻辑（rAF 只做渲染）。
- ❌ 在引擎里访问 DOM/存储/音频；在 React 组件里推进 tick。
- ❌ `Math.random()`、时间相关的隐式随机、非确定性 AI。
- ❌ 在渲染循环中创建大量临时对象/闭包（使用对象池）。
- ❌ 使用外部 CDN、远程字体、远程音频、遥测。
- ❌ 未经 ADR 新增框架/引擎/UI 库。
- ❌ 只改代码不改文档数值表；或只改文档不写测试。
- ❌ 把关卡数值硬编码进系统逻辑，导致无法数据驱动。
- ❌ 破坏存档兼容性且不写迁移。

---

## 14. 文档索引

| 文档 | 内容 | 负责人/状态 |
| --- | --- | --- |
| `docs/01-vision-and-scope.md` | 产品定位、设计支柱、P0/P1/P2 范围 | 已定稿 |
| `docs/02-tech-stack-and-architecture.md` | 技术选型、模块、循环、数据流、性能预算 | 已定稿 |
| `docs/03-core-gameplay.md` | 移动、碰撞、食物、连击、计分、模式、数值 | 已定稿 |
| `docs/04-levels-and-campaign.md` | 30 关完整设定、星级、关卡格式、Boss | 已定稿 |
| `docs/05-powerups.md` | 道具目录、权重、交互矩阵 | 已定稿 |
| `docs/06-hazards-enemies-boss.md` | 障碍、敌人 AI、Boss 分阶段 | 已定稿 |
| `docs/07-art-ui-ux.md` | 美术风格、色板、排版、屏幕、动效、无障碍 | 已定稿 |
| `docs/08-audio.md` | 程序化音效、音乐层、混音 | 已定稿 |
| `docs/09-progression-and-save.md` | 星级、解锁、成就、每日、存档 schema | 已定稿 |
| `docs/10-testing-and-quality.md` | 测试策略、验收、性能、调试钩子 | 已定稿 |
| `docs/11-roadmap.md` | M0–M6 里程碑与验收 | 已定稿 |

状态含义：`草案` 可改；`已定稿` 改动需同步影响面；`废弃` 仅留档。

---

## 15. 已知风险与对策

| 风险 | 对策 |
| --- | --- |
| 机制过多导致 AI 实现发散 | 严格按里程碑；P1/P2 功能不得提前实现 |
| 关卡“无伤”过难 | 每关 3 星为精通目标，不影响通关与解锁；提供护盾/减速道具 |
| 移动端手势与页面滚动冲突 | 棋盘 `touch-action: none`；滑动阈值 24px；禁止双指缩放页面 |
| Canvas 高 DPI 性能 | DPR 上限 2；静态背景离屏缓存；粒子池上限 300 |
| 每日挑战作弊/刷分 | 无后端，仅本地记录；接受单机作弊，不做反作弊 |
| 存档损坏 | Zod + 迁移 + 损坏备份 + 默认回退 |
| 音效打扰 | 首次交互后才解锁音频；默认音乐 60%、音效 80%；持久化静音 |

---

## 16. 快速启动清单（M0）

如果你是接手的第一个 AI：

1. 按 `docs/02` 建立 Vite + React + TS 工程与路径别名。
2. 按 `docs/07` 落地设计令牌与主菜单静态壳。
3. 按 `docs/03` 实现引擎核心 + 无尽模式（M1 范围）。
4. 每完成一项跑 `npm run verify`，更新本文件与路线图状态。
