# 10 测试与质量

> 状态：已定稿 ｜ 最后更新：2026-12-11
> 原则：**规则先写测试，画面靠手测；确定性是底线。**

## 1. 测试金字塔

```mermaid
flowchart TB
    E2E[Playwright 冒烟 ~15 条] --> Int[Headless 集成 ~40 条]
    Int --> Unit[Vitest 单元 ~200 条]
    Unit --> Static[TypeScript + ESLint + Prettier]
```

| 层 | 工具 | 覆盖对象 | 运行时机 |
| --- | --- | --- | --- |
| 静态 | tsc / ESLint / Prettier | 类型、规范、格式 | 每次保存 + `verify` |
| 单元 | Vitest（Node） | 引擎规则、计分、存档、纯函数 | `npm run test` |
| 集成 | Vitest（Node） | 关卡完成性、确定性回放、系统交互 | `npm run test` |
| E2E | Playwright（Chromium） | 屏幕流程、输入、持久化、无 console error | `npm run test:e2e` |
| 手测 | 人 | 手感、视觉、移动端、音频 | 每个里程碑 |

**UI 组件不做像素级快照**；视觉靠手测与截图审查，避免脆弱的快照测试。

## 2. 单元测试

### 2.1 必测清单

| 模块 | 用例 |
| --- | --- |
| `rng` | 同 seed 同序列；不同 seed 不同；跨平台一致 |
| `grid` | 边界判定、wrap、坐标转换、邻居顺序 |
| `snake` | 前进、增长、反向输入、进入尾格、自撞、长度上限 |
| `collision` | 墙/相位墙/地雷/激光/敌人；相位与护盾优先级 |
| `combo` | 窗口内递增、超时清零、受伤清零、上限 8 |
| `scoring` | 食物分值、倍率、受伤扣分、结算奖励、下限 0 |
| `food` | 生成不在蛇身/墙/障碍上、最小距离、无空格回退 |
| `powerups` | 拾取、刷新、结束、同类不叠加、与相位/护盾交互 |
| `objective` | collect/golden/length/survive/score/race/boss 的完成与失败 |
| `star-rating` | par 边界（等于/超过）、受伤次数、超时、生存 secondary 条件 |
| `levels` | schema 校验、ASCII 解析、非法地图报错、可达性 |
| `save` | 默认值、Zod 校验、迁移、损坏回退、越界修正 |
| `daily` | 种子稳定、规则互斥、3 次机会、跨日重置、连续天数 |
| `sound-map` | 每种 GameEvent 映射到预期音效 id |
| `format` | 分数千分位、时间 mm:ss、UTC 日期 |

### 2.2 写法约定

```ts
// tests/unit/core/snake.test.ts
import { describe, expect, it } from 'vitest';
import { stepSnake } from '@/game/core/snake';
import { makeSnake } from '../fixtures/snake';

describe('snake', () => {
  it('ignores reverse input', () => {
    const snake = makeSnake({ dir: 'right' });
    const next = stepSnake(snake, 'left', { cols: 24, rows: 18 });
    expect(next.direction).toBe('right');
  });

  it('allows entering the tail cell when not growing', () => {
    // ...
  });
});
```

- 测试名用英文、行为导向；一个 `it` 只断言一个概念。
- 固定 seed；禁止依赖当前时间/时区。
- 每个失败路径至少一条用例（无空格、满长度、无路可走）。

### 2.3 覆盖率

- `src/game/**` 行覆盖 ≥ 80%，分支 ≥ 70%。
- `src/state/**` 行覆盖 ≥ 80%。
- React 组件不强制覆盖率。
- 覆盖率报告：`vitest run --coverage`；低于阈值不阻塞构建，但 PR 必须说明原因。

## 3. 集成测试（Headless）

### 3.1 构造

```ts
const engine = new GameEngine({
  mode: 'campaign',
  levelId: '1-1',
  seed: 'test-seed',
});

engine.start();
engine.pushInput('right');
advanceTicks(engine, 20); // 辅助函数：循环调用 tick

expect(engine.state.phase).toBe('playing');
expect(engine.state.snake.cells[0]).toEqual({ x: 6, y: 9 });
```

- 引擎不依赖 DOM/Canvas/WebAudio，可在 Node 直接运行。
- 通过 `engine.snapshot()` 断言状态；通过 `engine.drainEvents()` 断言事件序列。
- 测试中可注入食物位置（`engine.debug.placeFood(cell)`），避免依赖随机位置。
- 每个战役关卡至少 1 条“完成性测试”：使用固定脚本输入 + 调试放置食物，断言 `level:complete`。

### 3.2 确定性回放

```ts
const a = runScript('3-4', 'seed-42', script);
const b = runScript('3-4', 'seed-42', script);
expect(hashState(a)).toBe(hashState(b));
```

- 相同 seed + 相同输入 → 相同状态哈希（含蛇、食物、敌人、分数、tick）。
- 至少覆盖 3 个不同机制关卡（如 1-6、3-3、5-6）。
- 若哈希不同，先查是否误用 `Math.random`/`Date.now`。

### 3.3 平衡测试

- 脚本模拟“无道具通关”与“全道具通关”，目标时间差 < 35%。
- 每关 100 次随机输入（seed 固定）应至少有一次能在 60s 内存活（代表不是必死关）。
- 这些测试标记为 `slow`，`verify` 中运行简化版，完整版 `npm run test:balance`。

## 4. E2E（Playwright）

### 4.1 必备流程

1. 打开首页 → 主菜单可见 → 无 console error。
2. 进入战役 → 第 1 章 → 1-1 → 点击开始 → 倒计时 → 棋盘出现。
3. 键盘输入 → 蛇移动（通过调试快照断言）。
4. 暂停 → 恢复；失焦自动暂停。
5. 完成一局（调试强制完成）→ 结算星级 → 下一关解锁。
6. 刷新页面 → 进度与设置保留。
7. 设置：静音、减少动态、色盲模式切换后刷新仍生效。
8. 移动端视口（390×844）：滑动/方向键可操作，无横向滚动。触控路径见 `tests/e2e/touch.spec.ts`：12px（低于阈值）滑动不转向、48px 滑动转向、D-pad 与键盘在同一引擎上依次生效，并断言 canvas/棋盘/方向键 `touch-action: none`、viewport 禁止缩放、`gesturestart` 被拦截且 `scrollY` 保持 0。单元层由 `tests/unit/game/touch.test.ts` 覆盖阈值/主轴/单次手势。
9. 清除进度 → 二次确认 → 回到初始状态。
10. 损坏存档注入 → 页面正常启动，使用默认档。

### 4.2 调试钩子

仅在 `import.meta.env.DEV` 或 `?debug=1` 时挂载：

```ts
interface NeonDebug {
  snapshot(): GameSnapshot;
  step(ticks: number): void;
  setPhase(phase: GamePhase): void;
  placeFood(kind: FoodKind, cell: Vec): void;
  completeLevel(): void;
  grantPowerUp(id: PowerUpId): void;
  damage(): void;
  setSeed(seed: string): void;
}
```

- E2E 通过 `page.evaluate(() => window.__NEON__.debug.snapshot())` 断言。
- 生产构建移除调试钩子（`import.meta.env.DEV` 分支 + tree-shaking）。
- 不允许通过调试钩子绕过被测流程（例如直接写存档），除非测试目标就是存档。

### 4.3 稳定性约定

- 禁用 `waitForTimeout`（固定等待）；用可见性/状态断言或 `expect.poll`。
- 所有交互元素加 `data-testid`，不与文案耦合（便于中英文切换）。
- 动画在测试中通过 `?reduced-motion=1` 关闭。
- 每个测试独立上下文，不共享 localStorage；必要时显式清除。
- 失败时保留 trace/video（CI 上开启）。

## 5. 手测清单

### 5.1 桌面

- [ ] 方向键/WASD 各方向；快速连按不反向。
- [ ] 暂停/恢复；失焦自动暂停；回来有 READY。
- [ ] 所有危险预警可见；护盾/相位反馈正确。
- [ ] 连击音高、倍率、结算奖励正确。
- [ ] 刷新后进度、设置、星级保留。
- [ ] 缩放窗口到 1280×720、1920×1080、2560×1440 无布局破裂。

### 5.2 移动端

- [ ] 竖屏/横屏都能玩；无页面滚动、无缩放。
- [ ] 滑动阈值舒适；方向键不误触。
- [ ] 刘海/圆角/底部手势区不遮挡 UI。
- [ ] 接电话/切后台自动暂停。
- [ ] 低端机 45fps 以上；发热可接受。

### 5.3 无障碍

- [ ] 仅键盘完成菜单 → 游戏 → 结算 → 返回。
- [ ] 色盲模式下道具/危险可区分。
- [ ] 减少动态：无震动、无闪白、无慢动作。
- [ ] 200% 文字缩放不截断关键信息。
- [ ] 屏幕阅读器能读出关卡开始/结算/按钮。

### 5.4 音频

- [ ] 首次交互后有声；静音持久化。
- [ ] 连续进食无爆音；受伤/结算 duck 正常。
- [ ] 切后台暂停，回前台不补播。

## 6. 性能验证

### 6.1 Tick 基准

```bash
npm run bench
```

- 构造最坏情况：蛇长 120、4 猎手、12 地雷、6 激光、6 移动墙。
- 连续 10,000 tick，输出 mean/p95/max。
- 目标：mean < 1ms，p95 < 2ms。
- 回退超过 20% 阻塞合并。

### 6.2 渲染

- Chrome Performance 录制 10s 游戏：平均帧 < 16.7ms，无 > 50ms 长任务。
- DPR 2 下 1080p；移动端模拟 4× CPU 仍 ≥ 45fps。
- 粒子满池 300 时无掉帧。

### 6.3 内存

- 连续玩 10 分钟，堆大小稳定（±10%），无持续增长。
- 暂停/退出后引擎实例、事件监听、AudioContext 节点被释放。
- 切换 20 次关卡无监听器泄漏。

## 7. 质量门槛（Quality Gates）

合并/交付前：

```bash
npm run verify   # typecheck + lint + validate:levels + test + build
npm run test:e2e # 冒烟
```

| 门槛 | 要求 |
| --- | --- |
| 类型 | 0 error；禁止 `any`（`@typescript-eslint/no-explicit-any`） |
| Lint | 0 error；warning 需说明 |
| 单元/集成 | 全绿；新增规则必须有测试 |
| E2E | 冒烟全绿；无 console error |
| 构建 | 成功；首屏 JS < 250KB gzip |
| 性能 | bench 不回退 > 20% |
| 手测 | 桌面 + 移动端各一遍 |
| 文档 | 数值/关卡表同步 |

## 8. CI（可选但推荐）

```yaml
# .github/workflows/ci.yml
name: ci
on: [push, pull_request]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run verify
  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npm run build
      - run: npm run test:e2e
```

- 无网络依赖的单元测试必须先跑；E2E 可并行。
- 缓存 npm 与 Playwright 浏览器，避免每次下载。

## 9. Bug 分级

| 级别 | 定义 | 处理 |
| --- | --- | --- |
| S0 | 白屏、存档丢失、无法开始游戏 | 立即修复，阻塞发布 |
| S1 | 关卡无法完成、碰撞判定错误、进度不保存 | 当前里程碑内修复 |
| S2 | 视觉错位、音效异常、移动端操作不便 | 下个里程碑修复 |
| S3 | 文案、轻微动画、非关键性能 | 有余力再修 |

- 每个 Bug 必须附：复现步骤、seed/关卡、期望/实际、截图或状态快照。
- 修复后补一条回归测试（能自动化的）。

## 10. 调试工具

- `?debug=1`（DEV 默认开启）：显示 FPS、tick 均值/峰值、实体数、seed、phase。
- 调试面板（DEV）：+1 食物、+1 道具、无敌、下一关、强制完成、显示碰撞格。
- `window.__NEON__.debug.snapshot()`：导出状态 JSON，便于粘贴到 Bug 报告。
- 控制台命令：`neon.grant('phase')`、`neon.teleport(x,y)`（仅 DEV）。
- 默认生产包不暴露调试钩子、seed 或存档内部结构；仅显式携带 `?debug=1` 的会话展示只读调试快照。

## 11. 验收定义（与 AGENTS.md 一致）

- [ ] `npm run verify` 全绿。
- [ ] 新增逻辑有单元测试；失败路径有覆盖。
- [ ] 新增关卡有 headless 完成性测试。
- [ ] 新屏幕有 E2E 冒烟。
- [ ] 桌面与移动端手测通过。
- [ ] 无 console error/warning。
- [ ] 性能不回退。
- [ ] 文档与数值同步。
