# 02 技术栈与架构

> 状态：已定稿 ｜ 最后更新：2026-12-11

## 1. 技术选型

| 层 | 选择 | 版本基线 | 理由 |
| --- | --- | --- | --- |
| 构建 | Vite | 7.x | 冷启动快、原生 ESM、HMR 稳定 |
| 语言 | TypeScript | 5.9+，strict | 联合类型适合描述关卡/事件；重构安全 |
| UI 壳 | React | 19.x | 菜单、设置、结算等状态复杂，React 开发效率高 |
| 游戏画面 | Canvas 2D | 原生 API | 网格游戏不需要 WebGL；DPR 可控、测试友好 |
| 元状态 | Zustand | 5.x | 极简、无 Provider、可在 React 外读写 |
| 存档校验 | Zod | 4.x | schema + 迁移 + 容错，运行时可验证 |
| 字体 | @fontsource | Space Grotesk / JetBrains Mono | 本地打包，无 CDN |
| 音效 | WebAudio | 原生 API | 程序化合成，零音频资源 |
| 单元测试 | Vitest | 3.x | 与 Vite 同构，速度快，支持 Node 环境 |
| E2E | Playwright | 1.x | 多浏览器、截图、可靠的自动等待 |
| 规范 | ESLint 9 + Prettier 3 | flat config | 统一风格；禁止 `any` |

### 明确不引入

- 游戏引擎（Phaser / Pixi / Three / Babylon）：网格逻辑简单，引擎反而增加包体与抽象成本。
- Tailwind / CSS-in-JS：霓虹风需要精细的发光、渐变、层叠，用设计令牌 + 原生 CSS 更可控。
- 组件库（MUI / AntD / shadcn）：视觉风格完全自定义，组件库会带来覆盖成本。
- 状态管理大库（Redux）：Zustand 足够。
- 任何联网 SDK / 分析脚本 / 远程字体。

新增依赖的准入：写 `docs/adr/NNNN-*.md`，包含体积（gzip）、维护状态、替代方案、移除成本，并由人类确认。

## 2. 总体架构

```mermaid
flowchart TB
    subgraph Browser
        subgraph React["React 壳（src/app, src/ui）"]
            Screens[屏幕/菜单/结算]
            HUD[HUD]
            Settings[设置]
        end

        subgraph Engine["纯 TS 引擎（src/game）"]
            Loop[固定步循环]
            State[会话状态]
            Systems[系统: 食物/道具/障碍/敌人/目标]
            Events[类型化事件]
            Renderer[Canvas Renderer]
            Audio[WebAudio 合成]
        end

        subgraph Meta["元状态（src/state）"]
            Store[Zustand]
            Save[Zod + localStorage]
        end
    end

    Screens -->|创建/销毁| Engine
    HUD -->|订阅快照/事件| Engine
    Settings --> Store
    Engine -->|GameEvent| HUD
    Engine -->|GameEvent| Audio
    Engine -->|只读状态| Renderer
    Screens -->|读写| Store
    Store --> Save
```

**关键边界**

- React 壳可以 import 引擎；引擎不能 import React/壳。
- 渲染器读取引擎状态，但不写回。
- 音频/粒子/HUD 通过事件订阅，不轮询可变状态（HUD 例外：低频 10Hz 拉取快照）。
- 元状态（进度、设置）与运行态（本局蛇）分离，互不写入。

## 3. 目录结构

```
src/
├── main.tsx
├── app/
│   ├── App.tsx                 # 屏幕状态机
│   ├── router.ts               # 屏幕枚举 + 转场（不依赖 URL，可选 hash）
│   ├── screens/
│   │   ├── MenuScreen.tsx
│   │   ├── CampaignScreen.tsx
│   │   ├── GameScreen.tsx      # 挂载 Canvas + HUD
│   │   ├── ResultScreen.tsx
│   │   ├── SettingsScreen.tsx
│   │   └── StatsScreen.tsx
│   └── shell/
│       ├── AppShell.tsx
│       ├── useGame.ts          # 引擎生命周期 + 订阅
│       └── keybindings.ts
├── game/
│   ├── core/
│   │   ├── engine.ts           # GameEngine：tick、状态、事件
│   │   ├── config.ts           # 全部可调数值
│   │   ├── types.ts            # 核心类型
│   │   ├── grid.ts             # 坐标、边界、占用
│   │   ├── snake.ts            # 蛇移动/增长/碰撞
│   │   ├── rng.ts              # seed RNG（xmur3 + mulberry32）
│   │   ├── events.ts           # GameEvent 联合类型
│   │   ├── input-buffer.ts
│   │   └── collision.ts
│   ├── systems/
│   │   ├── food-system.ts
│   │   ├── combo-system.ts
│   │   ├── power-up-system.ts
│   │   ├── hazard-system.ts
│   │   ├── enemy-system.ts
│   │   ├── boss-system.ts
│   │   ├── objective-system.ts
│   │   ├── spawner.ts
│   │   └── scoring.ts
│   ├── levels/
│   │   ├── schema.ts           # LevelDef + Zod
│   │   ├── registry.ts
│   │   ├── validate.ts
│   │   └── definitions/
│   │       ├── chapter1.ts ... chapter5.ts
│   ├── render/
│   │   ├── renderer.ts
│   │   ├── theme.ts
│   │   ├── layers/
│   │   │   ├── background.ts
│   │   │   ├── entities.ts
│   │   │   ├── fx.ts
│   │   │   └── overlay.ts
│   │   └── fx-pool.ts
│   ├── audio/
│   │   ├── audio-engine.ts
│   │   ├── synth.ts
│   │   ├── music.ts
│   │   └── sound-map.ts
│   └── input/
│       ├── keyboard.ts
│       └── touch.ts
├── state/
│   ├── meta-store.ts
│   ├── save-schema.ts
│   ├── persistence.ts
│   ├── migrations.ts
│   └── defaults.ts
├── ui/
│   ├── hud/
│   ├── components/
│   └── styles/
│       ├── tokens.css
│       └── global.css
└── shared/
    ├── math.ts
    ├── event-bus.ts
    └── types.ts
```

## 4. 主循环

### 4.1 固定时间步

```ts
// 伪代码
let accumulator = 0;
let last = performance.now();

function frame(now: number) {
  const dt = Math.min(now - last, 100); // 防切后台跳帧
  last = now;
  accumulator += dt;

  while (accumulator >= tickMs) {
    engine.tick();          // 逻辑：蛇移动、碰撞、计时、生成
    accumulator -= tickMs;
    if (engine.shouldStop) break;
  }

  const alpha = accumulator / tickMs;
  renderer.render(engine.state, alpha, dt); // 渲染插值
  requestAnimationFrame(frame);
}
```

规则：

- `tickMs = 1000 / speedTps`，速度变化在下一个 tick 生效，避免半帧抖动。
- `dt` 上限 100ms；页面隐藏时暂停循环，恢复时清空 accumulator。
- 逻辑 tick 内不读 `performance.now()`，所有计时用 tick/秒累计，保证确定性。
- rAF 只做渲染和插值；输入、生成、碰撞全部在 tick 内。

### 4.2 渲染插值

蛇按格移动，渲染时用 `alpha` 在“上一格 → 当前格”之间线性插值：

```ts
renderX = lerp(prevX, currX, alpha);
```

食物、道具、敌人同样保存 `prevPos`。突发的删除（被吃）不做插值，直接消失并由粒子补偿。

### 4.3 事件

引擎每 tick 收集事件，帧末批量派发：

```ts
type GameEvent =
  | { type: 'food:eaten'; kind: FoodKind; cell: Vec; score: number; combo: number }
  | { type: 'snake:damaged'; cause: DamageCause; heartsLeft: number }
  | { type: 'snake:died'; cause: DamageCause }
  | { type: 'powerup:spawned'; id: PowerUpId; cell: Vec }
  | { type: 'powerup:collected'; id: PowerUpId; cell: Vec }
  | { type: 'powerup:expired'; id: PowerUpId }
  | { type: 'powerup:ended'; id: PowerUpId }
  | { type: 'powerup:blast'; center: Vec; removed: number }
  | { type: 'powerup:lucky'; cells: Vec[] }
  | { type: 'combo:tier'; combo: number }
  | { type: 'level:objective-progress'; current: number; target: number }
  | { type: 'level:complete'; stars: number; score: number; timeSec: number }
  | { type: 'level:failed'; reason: FailReason }
  | { type: 'boss:phase'; phase: number }
  | { type: 'hazard:warning'; kind: HazardKind; cells: Vec[] }
  | { type: 'sfx'; id: SfxId };
```

订阅者：`AudioEngine`、`FxLayer`、`HudBridge`、`ResultScreen`。事件必须可 JSON 序列化（便于测试断言）。

## 5. 状态模型

### 5.1 会话状态（引擎内，可变）

```ts
interface GameState {
  tick: number;
  timeSec: number;
  phase: 'intro' | 'playing' | 'paused' | 'complete' | 'failed';
  level: LevelDef | null;       // null = endless
  mode: GameMode;
  board: Board;                 // 尺寸、静态地形
  snake: Snake;
  foods: Food[];
  powerUps: PowerUpPickup[];
  hazards: Hazard[];
  enemies: Enemy[];
  boss: BossState | null;
  effects: ActiveEffect[];      // 相位/磁铁/减速等计时
  combo: ComboState;
  score: number;
  hearts: number;
  objective: ObjectiveState;
  rng: RngState;                // 可序列化
  events: GameEvent[];          // 本 tick 缓冲
  stats: SessionStats;
}
```

不可变快照 `GameSnapshot` 只包含 HUD 需要的字段（分数、连击、生命、目标进度、道具计时），由 `engine.snapshot()` 生成，React 每 100ms 或事件触发时读取。

### 5.2 元状态（Zustand + localStorage）

设置、进度、星级、统计、成就、皮肤、每日记录。详见 [09 进度与存档](./09-progression-and-save.md)。

## 6. 碰撞与坐标

- 网格坐标整数，原点左上，`x ∈ [0, cols)`，`y ∈ [0, rows)`。
- 棋盘边界默认是实心墙（撞到受伤）；带 `wrap` 修正的关卡从另一侧出现。
- 蛇身体用 `Vec[]` 表示，`[0]` 为头；渲染时不做平滑拐角，保持方块拼接。
- 碰撞检测顺序（每 tick）：
  1. 计算新头位置（含传送门/传送带修正）。
  2. 边界/墙体检查。
  3. 自碰撞检查（若本 tick 不增长，允许进入当前尾格）。
  4. 障碍/敌人检查。
  5. 食物/道具拾取。
  6. 移动身体、更新计时、生成。
- 伤害来源统一走 `applyDamage(cause)`，集中处理护盾、无敌帧、生命、失败。

## 7. 性能预算

| 指标 | 预算 | 测量 |
| --- | --- | --- |
| 逻辑 tick | < 1ms（30 关最大实体数） | `bench` 脚本 |
| 渲染 | < 6ms @1080p，DPR 2 | Performance 面板 |
| 每帧分配 | < 40KB，热循环无新数组 | Chrome Memory |
| 粒子 | 池上限 300，超出复用最旧 | 代码审查 |
| 活动实体 | 蛇 ≤ 120 格、敌人 ≤ 4、生成物 ≤ 20 | 关卡校验 |
| 包体 | 首屏 JS < 250KB gzip（不含字体） | `vite build` 报告 |

实现要点：

- 背景网格画到离屏 canvas，尺寸变化才重绘。
- 实体绘制只遍历视口内的格子。
- 粒子/浮字用对象池；事件对象复用或短生命周期。
- DPR 上限 2；移动端可降到 1.5。
- 避免在 rAF 中 `filter`/`map` 创建新数组；HUD 快照 10Hz 节流。

## 8. 输入架构

```mermaid
flowchart LR
    K[Keyboard] --> B[InputBuffer 长度 2]
    T[Touch/Swipe] --> B
    B -->|tick 消费| E[Engine]
    E -->|状态| R[Renderer]
```

- `InputBuffer.push(dir)`：忽略与队尾相同或与队尾相反的方向；满 2 时丢弃最旧。
- tick 开始消费一个方向；若与当前方向相反则丢弃（不允许 180°）。
- 触控滑动阈值 24 CSS px，取主轴；棋盘 `touch-action: none`。
- 键盘与触控共享同一套方向枚举，保证行为一致。
- 暂停/继续/重开走 `engine.pause()/resume()/restart()`，不经过输入缓冲。

**M3 触控实现**：`src/game/input/touch.ts` 的 `TouchSwipe` 是纯 TS 手势识别器（无 DOM），一次手势最多产生一个方向；主轴判定，45° 平局取横向，滑动距离恰好 24px 即触发。`src/app/shell/useGame.ts` 用 Pointer Events 把识别结果与键盘回调统一到 `pushDirection` → `engine.pushInput`，`src/app/game/VirtualDpad.tsx` 的十字方向键（56px 目标、3×3 网格）调用同一回调。页面层：viewport 禁止缩放，`gesturestart/gesturechange` 与多指 `touchmove` 在 AppShell 中 `preventDefault`，`app-shell` 的 `--safe-*` 内边距处理刘海/底部手势区；横屏且高度 < 520px 时隐藏方向键，保留全屏滑动。

## 9. 关卡数据流

```mermaid
flowchart LR
    Def[LevelDef + ASCII map] --> Validate[validateLevel]
    Validate -->|throw in dev| Registry
    Validate -->|fallback in prod| Registry
    Registry --> Engine[GameEngine.loadLevel]
    Engine --> State[GameState]
    State --> Renderer
    State --> Snapshot[HUD Snapshot]
    State --> Events
```

- 关卡定义是纯数据，不包含函数。
- ASCII 地图在加载时解析为 `Board`；校验器检查出生点、目标可达性、实体重叠、地图尺寸。
- 生产环境非法关卡回退到 `fallback` 并 `console.error`，不白屏。
- 每日挑战用 seed 生成修正与布局，不使用独立关卡文件。

## 10. 错误处理与调试

- 开发期：非法关卡/未知事件直接 `throw`，让问题早暴露。
- 生产期：错误边界捕获 React 崩溃，显示“信号中断”并提供重载；引擎错误记录到内存环形日志。
- 调试钩子（仅 `DEV` 或 `?debug=1`）：
  - `window.__NEON.__game`：引擎实例。
  - `window.__NEON__.step(n)`：手动推进 n 个 tick。
  - `window.__NEON__.setPhase('playing')`、`grantPowerUp(id)`、`spawnFood(kind)`。
  - `window.__NEON__.snapshot()`：导出当前状态（用于 E2E 断言）。
- 不接入任何远端日志；不上传用户数据。

## 11. 构建与部署

- 纯静态站点：`npm run build` 产物 `dist/`，可部署到任意静态托管（GitHub Pages、Netlify、Vercel、对象存储）。
- `base` 默认 `/`；部署子路径时通过 `VITE_BASE` 覆盖。
- 无 SSR、无服务端；所有资源相对路径。
- 缓存策略：`index.html` 不缓存或短缓存；`assets/*` 带 hash 长缓存。
- PWA 不列为 P1；如果要做，必须离线可玩且不注册后台同步（P2）。

## 12. 架构决策记录（ADR）

| 编号 | 决策 | 状态 |
| --- | --- | --- |
| ADR-0001 | 使用 Canvas 2D 而非 DOM/CSS 渲染棋盘 | 已接受 |
| ADR-0002 | 使用 React 只做 UI 壳 | 已接受 |
| ADR-0003 | 引擎纯 TS、可 headless 运行 | 已接受 |
| ADR-0004 | 程序化 WebAudio，零音频资源 | 已接受 |
| ADR-0005 | 固定 tick + 渲染插值 | 已接受 |
| ADR-0006 | 存档 Zod 校验 + 版本迁移 | 已接受 |
| ADR-0007 | 关卡用 ASCII 地图 + TS 定义 | 已接受 |

新增 ADR 模板：背景、决策、替代方案、影响、回滚方式。
