# 09 进度、解锁与存档

> 状态：已定稿 ｜ 最后更新：2026-12-16
> 所有数据仅保存在本地浏览器；没有账号、没有云同步、没有遥测。

## 1. 进度结构

```mermaid
flowchart TD
    L[关卡 ★≥1] --> N[下一关解锁]
    C[章节 6 关全部 ★≥1] --> CN[下一章解锁]
    S[总星数] --> SK[皮肤解锁]
    S --> AC[成就]
    D[每日挑战] --> ST[连续天数]
```

- 关卡解锁：前一关至少 ★。
- 章节解锁：上一章 6 关全部至少 ★。
- 星级不影响继续游玩；只影响皮肤与成就。
- 最佳分、最佳时间、无伤标记按关卡记录。
- 解锁规则只存在于 `src/state/progression.ts` 的纯函数（`isLevelUnlocked` / `isChapterUnlocked` / `mergeLevelProgress` / `applyLevelResult`）；战役地图、结算页与存档写入都从这里派生，不各自复制规则。
- 重复通关或更低星级只更新尝试次数，不回退已有星级、最佳分、最佳时间、无伤标记或解锁状态；0 星失败不解锁下一关。

## 2. 皮肤与外观

| 皮肤 | id | 解锁条件 | 外观 |
| --- | --- | --- | --- |
| 霓虹青 | `neon` | 默认 | 青→深蓝渐变，白眼睛 |
| 余烬 | `ember` | 总星数 ≥ 10 | 橙红→暗红，火星拖尾 |
| 冰川 | `glacier` | 总星数 ≥ 20 | 冰白→浅蓝，霜雾 |
| 毒素 | `toxic` | 总星数 ≥ 30 | 青柠→墨绿，滴落粒子 |
| 虚空 | `void` | 总星数 ≥ 40 | 紫黑→透明，星点 |
| 黄金 | `gold` | 总星数 ≥ 50 | 金色渐变，金属高光 |
| 全息 | `holo` | 总星数 = 90 | 彩虹扫描 + 噪点（受减少动态影响时静止） |

- 皮肤只改变蛇身/头部/拖尾，不改变碰撞与可读性。
- 选中皮肤存 `activeSkin`；未解锁的皮肤在 UI 中显示条件。
- 拖尾样式为 P2，暂不实现。

## 3. 成就

| id | 名称 | 条件 | 奖励 |
| --- | --- | --- | --- |
| `first-link` | 初次连接 | 完成 1-1 | — |
| `chapter-one` | 出站 | 完成第 1 章全部关卡（★≥1） | — |
| `combo-master` | 过载 | 单局达到 ×8 连击 | — |
| `flawless-ten` | 完美主义 | 累计 10 关获得 ★★★ | — |
| `hunter-slayer` | 猎手终结者 | 累计摧毁 10 个猎手 | — |
| `speed-demon` | 速度狂 | 无尽模式达到 12 tps | — |
| `gourmand` | 大胃王 | 累计吃 500 个食物 | — |
| `quantum` | 量子跃迁 | 完成 3-6 | — |
| `singularity` | 奇点终结 | 击败最终 Boss | — |
| `daily-seven` | 每日仪式 | 连续 7 天参与每日挑战 | — |
| `collector` | 收藏家 | 总星数 ≥ 24 | — |
| `full-constellation` | 全星座 | 总星数 = 90 | 全息皮肤（与星数解锁重叠，作为荣誉） |

- 成就只作为荣誉与统计，不提供数值加成。
- 解锁时：金色 Toast + 音效 `record`；在统计页高亮。
- 成就状态存 ID 列表；新增成就时旧存档自动补空。

## 4. 统计

| 字段 | 说明 |
| --- | --- |
| `totalPlaySec` | 累计游玩时间（仅游戏中，不含菜单） |
| `games` | 完成的局数（结算/死亡均计） |
| `foods` | 累计吃到的食物数（含金/棱镜） |
| `goldenFoods` | 金色果实数 |
| `deaths` | 累计死亡次数 |
| `bestCombo` | 历史最高连击 |
| `longestSnake` | 历史最长长度 |
| `huntersDestroyed` | 摧毁猎手数 |
| `bossesDefeated` | 击败 Boss 次数 |
| `totalStars` | 当前总星数（派生，读档时重算） |
| `endlessBest` | 无尽最高分 |
| `dailyBest` | 每日最高分 |

- 统计只增不减，除“清除进度”外不重置。
- `totalStars` 不直接信任存档，读档时由 `levels` 重算，防止不一致。

## 5. 本地排行榜

### 5.1 无尽

- 本地前 5 名；排序：分数降序 → 存活时间降序 → 日期升序。
- 每条记录：`score`、`foods`、`bestCombo`、`durationSec`、`maxSpeed`、`dateISO`。

### 5.2 每日

- 每个 UTC 日期保留前 3 次成绩；只保留最近 30 天，避免存档膨胀。
- 当天 3 次机会，取最高分。
- 无全球榜、无昵称输入、无作弊防护（单机接受作弊）。

### 5.3 战役

- 每关记录 `bestScore`、`bestTimeSec`、`flawless`。
- 关卡选择页显示最佳星级与分数。

## 6. 每日挑战规则

- **日期**：以 UTC `YYYY-MM-DD` 为准；跨零点不切换当日种子。
- **种子**：`xmur3("NEON_SERPENT:" + date)` → `mulberry32`。
- **规则池**（抽 2 条，不重复）：

| id | 名称 | 效果 |
| --- | --- | --- |
| `doubleSpeed` | 超频 | 基础速度 ×1.3 |
| `noPowerUps` | 断供 | 不生成道具 |
| `darkness` | 暗区 | 视野半径 4 |
| `wrap` | 环绕 | 边界可穿越 |
| `mirrorControls` | 镜像 | 左右输入互换 |
| `oneHeart` | 一命 | 生命 = 1 |
| `goldRush` | 淘金 | 金色果实每 3 个食物出现，分数 ×2 |
| `minefield` | 雷区 | 每 10s 生成 1 颗地雷 |

- **互斥**：`oneHeart` 不与 `doubleSpeed`、`minefield` 同时出现；`mirrorControls` 不与 `oneHeart` 同时出现；`noPowerUps` 不与 `goldRush` 同时出现。抽取时先随机第一项，再在兼容项中抽第二项。
- **局时长**：90s；生命默认 3（`oneHeart` 则 1）。
- **机会**：每天 3 次；取最高分；重试不改变规则。
- **连续天数**：当天至少完成 1 次挑战（无论分数）即算参与；连续 UTC 日期累加，中断重置。存 `streak` 与 `lastStreakDate`。

## 7. 存档 Schema（v1）

```ts
interface SaveV1 {
  version: 1;
  createdAt: string;          // ISO
  updatedAt: string;          // ISO
  settings: Settings;
  levels: Record<string, LevelProgress>;
  activeSkin: SkinId;
  achievements: string[];
  stats: Stats;
  daily: DailyState;
  leaderboards: Leaderboards;
}

interface Settings {
  masterVolume: number;       // 0..1，默认 0.8
  musicVolume: number;        // 0..1，默认 0.6
  sfxVolume: number;          // 0..1，默认 0.8
  muted: boolean;             // 默认 false
  reducedMotion: boolean;     // 默认跟随系统
  screenShake: boolean;       // 默认 true
  colorBlind: 'off' | 'deuteranopia' | 'protanopia';
  scanlines: boolean;         // 默认 false
  controlScheme: 'swipe' | 'dpad' | 'both'; // 默认 both
  swipeSensitivity: number;   // 0.5..2，默认 1
  language: 'zh-CN' | 'en-US';// 默认 zh-CN
}

interface LevelProgress {
  stars: 0 | 1 | 2 | 3;
  completed: boolean;
  bestScore: number;
  bestTimeSec: number | null;
  flawless: boolean;
  attempts: number;
  lastPlayedAt: string | null;
}

interface Stats {
  totalPlaySec: number;
  games: number;
  foods: number;
  goldenFoods: number;
  deaths: number;
  bestCombo: number;
  longestSnake: number;
  huntersDestroyed: number;
  bossesDefeated: number;
  endlessBest: number;
  dailyBest: number;
}

interface DailyState {
  lastAttemptDate: string | null;   // UTC date
  attemptsToday: number;            // 0..3
  streak: number;
  lastStreakDate: string | null;
  results: Record<string, DailyResult>; // 最多 30 天
}

interface DailyResult {
  date: string;
  seed: string;
  modifiers: string[];
  bestScore: number;
  runs: number;
  completed: boolean;
}

interface Leaderboards {
  endless: ScoreEntry[];            // 最多 5
  daily: Record<string, ScoreEntry[]>; // 每日期最多 3，保留 30 天
}

interface ScoreEntry {
  score: number;
  foods: number;
  bestCombo: number;
  durationSec: number;
  maxSpeed: number;
  dateISO: string;
}
```

### 7.1 示例

```json
{
  "version": 1,
  "createdAt": "2026-12-11T08:00:00.000Z",
  "updatedAt": "2026-12-11T09:30:00.000Z",
  "settings": {
    "masterVolume": 0.8,
    "musicVolume": 0.6,
    "sfxVolume": 0.8,
    "muted": false,
    "reducedMotion": false,
    "screenShake": true,
    "colorBlind": "off",
    "scanlines": false,
    "controlScheme": "both",
    "swipeSensitivity": 1,
    "language": "zh-CN"
  },
  "levels": {
    "1-1": {
      "stars": 3,
      "completed": true,
      "bestScore": 1840,
      "bestTimeSec": 32,
      "flawless": true,
      "attempts": 2,
      "lastPlayedAt": "2026-12-11T08:10:00.000Z"
    }
  },
  "activeSkin": "neon",
  "achievements": ["first-link", "combo-master"],
  "stats": {
    "totalPlaySec": 540,
    "games": 4,
    "foods": 42,
    "goldenFoods": 3,
    "deaths": 1,
    "bestCombo": 8,
    "longestSnake": 18,
    "huntersDestroyed": 0,
    "bossesDefeated": 0,
    "endlessBest": 2400,
    "dailyBest": 0
  },
  "daily": {
    "lastAttemptDate": null,
    "attemptsToday": 0,
    "streak": 0,
    "lastStreakDate": null,
    "results": {}
  },
  "leaderboards": {
    "endless": [],
    "daily": {}
  }
}
```

## 8. 校验与迁移

### 8.1 Zod 校验

- 读档时 `SaveV1Schema.safeParse(raw)`。
- 成功：合并默认值（新增字段）后使用。
- 失败：把原始字符串写入 `neon-snake.save.corrupt`（覆盖旧备份），使用默认档，并记录一次 `console.error`。
- 任何字段越界（如 stars=9）按默认值修正，不直接崩。

### 8.2 迁移

```ts
const migrations: Record<number, (old: unknown) => unknown> = {
  // 1: (old) => ... 未来 v1 → v2
};
```

规则：

- 从 `version` 开始逐版本升级，直到当前版本；**禁止跳版**。
- 每次迁移只做一件事，并有对应测试（输入旧档 → 断言新档）。
- 删除字段必须在迁移中显式处理（迁移到新字段或丢弃）。
- 新增字段必须可选且有默认值。
- 版本高于当前（用户降级）：保留原档到 `neon-snake.save.future`，使用默认档，提示“存档来自更新版本”。

### 8.3 写入策略

- 变更后 500ms 防抖写入。
- `visibilitychange → hidden` 与 `beforeunload` 强制 flush。
- `localStorage` 不可用（隐私模式/配额满）时：切换为内存存储，运行不受影响，设置页提示“本次进度不会保存”。
- 写入失败：保留上一次成功的内存快照，下次重试；不弹阻塞对话框。
- 存档大小超过 256KB：清理 30 天前的每日记录；仍超限则只保留必要字段。

### 8.4 实现落点（M2 存档 v1）

| 文件 | 职责 |
| --- | --- |
| `src/state/save-schema.ts` | `SaveV1Schema`、字段默认值/越界修正、三个 storage key 与 500ms 常量 |
| `src/state/migrations.ts` | `migrations[from]` 逐版本执行；v0→v1 骨架；缺步/跳版直接抛 `MissingMigrationError` |
| `src/state/persistence.ts` | 读取、`.corrupt` / `.future` 备份、防抖写入、hidden/beforeunload flush、内存降级 |
| `src/state/progression.ts` | 纯函数解锁与进度合并规则；关卡元数据由调用方注入，不依赖 React/DOM/存储 |
| `src/state/meta-store.ts` | 面向 React 的框架无关元状态：设置、关卡进度、统计；`campaignProgressFromSave` 投影 |

- 键名固定为 `neon-snake.save.v1`、`neon-snake.save.corrupt`、`neon-snake.save.future`。
- 读档损坏时先备份原始串，再在内存中使用默认档；不自动覆盖原始键（未来版本尤其禁止覆盖）。
- `src/game/**` 不得 import `src/state/**`；该边界由 `tests/unit/state/boundaries.test.ts` 静态扫描。
- 防抖边界、损坏回退、v0 迁移与写入-读取往返见 `tests/unit/state/`。

## 9. 导入 / 导出（P2）

- 导出：下载 `neon-snake-save-YYYYMMDD.json`，包含当前 `SaveV1`。
- 导入：文件 ≤ 256KB，`JSON.parse` + Zod 校验 + 迁移；失败显示“存档无效”，不覆盖现有档。
- 不导入 `leaderboards` 之外的未知字段。
- 导入前提示将覆盖当前进度，需二次确认。

## 10. 清除进度

- 设置页“清除所有进度”：二次确认 + 输入/长按确认（防误触）。
- 清除范围：`levels`、`achievements`、`stats`、`daily`、`leaderboards`、皮肤选择（回到默认）。
- 保留：设置（音量、无障碍、语言）。
- 清除后写入默认档，不删除 `neon-snake.save.corrupt`。

## 11. 日期与时区

- 每日挑战与连续天数使用 UTC 日期，避免用户改时区刷挑战。
- UI 显示本地时间与“距离下次刷新”倒计时；文案注明“UTC 00:00 刷新”。
- 结算记录 `dateISO` 为完整 ISO 时间，便于排序。

## 12. 隐私

- 所有数据存储在 `localStorage`，键前缀 `neon-snake.`。
- 不发送网络请求、不加载分析脚本、不读取设备标识。
- 设置页提供一句说明：“全部数据仅保存在此浏览器；清除站点数据会丢失进度。”

## 13. 测试清单

- 新档初始化：字段齐全、版本 1、默认设置正确。
- 关卡结算：星级、最佳分、最佳时间、无伤标记正确写入。
- 解锁纯函数：首次通关解锁下一关；低星重打与 0 星失败不回退；6 关全通解锁下一章；未注册章节保持锁定。
- 刷新后解锁：写入存档后重新读取，`isLevelUnlocked` / 战役地图仍给出相同锁定状态。
- 章节解锁：前一章 6 关 ★≥1 才解锁下一章。
- 皮肤解锁：总星数阈值正确；未解锁不可选。
- 成就：条件达成只解锁一次；读档不重复弹 Toast。
- 每日：3 次机会、跨日重置、连续天数中断、互斥规则不冲突。
- 排行榜：排序、截断、每日 30 天清理。
- 迁移：v0/v1 旧档升级正确；未知字段丢弃；越界值修正。
- 损坏存档：随机字符串、截断 JSON、版本过高 → 不白屏，备份生成。
- 写入：防抖、隐藏页 flush、配额失败降级内存。
- 清除：范围正确，设置保留。
