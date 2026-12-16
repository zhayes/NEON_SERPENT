# 08 音频设计

> 状态：已定稿 ｜ 最后更新：2026-12-11
> 原则：**零音频资源、全部程序化合成、首次交互后解锁、可完全静音**。
>
> **实现状态（M3 音效占位）**：WebAudio 骨架已接入 `src/app/audio/`，`GameEvent` 经纯函数 `src/game/audio/sound-map.ts` 映射后由 shell 播放；已接吃/受伤/道具/关卡完成/关卡失败 5 类关键事件。音乐、duck 与全量 sound-map 配方留到 M6。

## 1. 目标

- 吃食物、连击、受伤、道具都有清晰且不刺耳的反馈。
- 音乐提供节奏感，但不抢注意力；玩家可以只开音效。
- 在低端设备上不产生爆音、不阻塞主线程。
- 所有声音可用视觉/震动（可选）替代，不依赖音频传达关键信息。

## 2. 技术约束

| 项 | 决定 |
| --- | --- |
| API | WebAudio（`AudioContext` + 节点图） |
| 资源 | 无 mp3/ogg；全部 `OscillatorNode` / `AudioBuffer` 噪声合成 |
| 解锁 | 首次 `pointerdown` / `keydown` 后创建并 `resume()` |
| 后台 | `visibilitychange → hidden` 时 `suspend()`，恢复时 `resume()` |
| 音量 | 主 80% / 音乐 60% / 音效 80%，持久化 |
| 静音 | 设置项 + 快捷键 `M`；静音时保留音乐状态 |
| 调度 | rAF 驱动的 lookahead 调度器；**不用于游戏逻辑** |
| 无音频资源 | 不请求网络、不使用 `<audio>`、不加载第三方音频库 |

> `setInterval` 禁止用于游戏逻辑；音频调度统一由渲染循环内的 `scheduleAudio()` 负责，避免后台漂移。

## 3. 节点图

```mermaid
flowchart LR
    SFX[SFX voices] --> SFXBus[sfx gain 0.8]
    MUS[Music voices] --> MUSBus[music gain 0.6]
    SFXBus --> Comp[Compressor]
    MUSBus --> Comp
    Comp --> Master[master gain 0.8]
    Master --> Dest[destination]
```

- `Compressor`：threshold -18dB，ratio 4，attack 0.003，release 0.25，防爆音。
- 所有一次性音效使用短包络，结束后自动 `stop()` 并断开节点。
- 同一音效 30ms 内重复触发时做去重/降幅，避免机关枪式爆音。

## 4. 音效目录

| id | 触发 | 合成配方 | 时长 | 音量 |
| --- | --- | --- | --- | --- |
| `ui:hover` | 按钮悬停 | sine 600Hz，极短 | 20ms | 0.03 |
| `ui:click` | 按钮点击 | sine 1200Hz + 短衰减 | 30ms | 0.08 |
| `ui:back` | 返回 | sine 500→350Hz | 60ms | 0.07 |
| `countdown` | 3/2/1 | square 660Hz | 100ms | 0.10 |
| `countdown:go` | 开始 | square 990Hz + 五度 | 180ms | 0.12 |
| `eat` | 吃普通食物 | sine 660→880Hz，指数衰减 | 90ms | 0.22 |
| `eat:golden` | 金色果实 | triangle 880/1174/1568Hz 三连音 | 180ms | 0.24 |
| `eat:prism` | 棱镜果实 | triangle 784/988/1318Hz 上行 | 200ms | 0.22 |
| `combo:up` | 连击升级 | square 440 × 1.06^combo | 70ms | 0.12 |
| `combo:max` | 达到 ×8 | 明亮和弦（523/659/784/1047） | 300ms | 0.16 |
| `powerup:spawn` | 道具出现 | sine 520→660→780Hz 轻三音 | 180ms | 0.06 |
| `powerup:pickup` | 拾取道具 | triangle 660→990Hz | 120ms | 0.14 |
| `powerup:surge` | 加速 | saw 200→900Hz，短 | 220ms | 0.14 |
| `powerup:slow` | 减速 | sine 900→200Hz | 260ms | 0.12 |
| `powerup:phase` | 相位 | 两个 detune sine + 高频 shimmer | 300ms | 0.12 |
| `powerup:shield` | 获得护盾 | triangle 523+784Hz 和弦 | 200ms | 0.14 |
| `powerup:shield-break` | 护盾吸收 | 噪声 burst + triangle 1200→300Hz | 260ms | 0.18 |
| `powerup:blast` | 爆破 | 低通噪声 800→80Hz + sine 120→40Hz | 420ms | 0.26 |
| `powerup:trim` | 剪断 | 高通噪声短促 + square 900Hz | 100ms | 0.12 |
| `powerup:multi` | 倍率 | 大三和弦上行 | 240ms | 0.14 |
| `powerup:ending` | 道具将结束 | sine 880Hz 单声 | 80ms | 0.05 |
| `powerup:lucky` | 幸运 | 五声快速上行 | 300ms | 0.14 |
| `hit` | 受伤 | 噪声 burst 400Hz 低通 + sine 180→60Hz | 240ms | 0.30 |
| `death` | 失败 | saw 300→50Hz + 噪声尾 | 600ms | 0.28 |
| `portal:in` | 进入传送门 | sine 300→1200Hz | 120ms | 0.12 |
| `portal:out` | 离开传送门 | sine 1200→300Hz | 120ms | 0.12 |
| `laser:warn` | 激光预警 | square 880Hz 短哔 | 80ms | 0.08 |
| `laser:on` | 激光激活 | saw 110Hz + 噪声，低音量持续 | 1.5s | 0.06 |
| `conveyor:on` | 踩上传送带 | 滤波噪声 200ms | 200ms | 0.06 |
| `mine:close` | 接近地雷 | sine 55Hz 低频嗡鸣，随距离增强 | 循环 | 0.03–0.08 |
| `hunter:close` | 猎手接近 | 上行 sine 200→400Hz，随距离 | 循环 | 0.04–0.10 |
| `rival:spawn` | 竞争者出现 | 低音 saw 80Hz + 噪声 | 300ms | 0.10 |
| `echo:pass` | 回响经过 | 反向短混响 ping | 200ms | 0.06 |
| `level:complete` | 关卡完成 | 大调琶音 523/659/784/1047Hz | 800ms | 0.20 |
| `level:failed` | 关卡失败 | 下行 392/330/262Hz | 700ms | 0.18 |
| `star` | 星星弹出 | 每颗递进 784/988/1318Hz | 120ms | 0.12 |
| `record` | 新纪录 | 金色铃音 1568Hz + 泛音 | 400ms | 0.14 |
| `boss:hit` | Boss 受伤 | 低频冲击 + 金属噪声 | 500ms | 0.30 |
| `boss:phase` | Boss 阶段切换 | 警报 + 低频上升 | 800ms | 0.22 |
| `boss:defeat` | Boss 击破 | 长音 60Hz → 静默 → 和弦 | 1600ms | 0.30 |

### 4.1 包络通用参数

- Attack：0.003–0.01s；Decay：时长 × 0.7；Sustain：0；Release：时长 × 0.3。
- 音量包络用 `exponentialRampToValueAtTime`，避免爆音。
- 频率滑动用 `exponentialRampToValueAtTime`（不能到 0，最低 20Hz）。

## 5. 音乐

### 5.1 曲目

| id | 场景 | BPM | 调式 | 结构 |
| --- | --- | --- | --- | --- |
| `menu` | 主菜单 / 关卡选择 | 96 | A 小调 | Pad + 慢速琶音，无鼓 |
| `campaign` | 战役 | 112 | A 小调 | 贝斯 8 分 + 琶音 16 分 + 轻鼓 |
| `boss` | Boss 战 | 128 | D 小调 | 失真 saw 贝斯 + 双踩 + 警报 |
| `daily` | 每日挑战 | 100 | C 大调 | 明亮琶音 + 轻鼓 |

### 5.2 分层

每首曲目由 4 层构成，按游戏状态淡入淡出：

| 层 | 内容 | 触发 |
| --- | --- | --- |
| `base` | 贝斯 + Pad | 始终 |
| `pulse` | 16 分琶音 | 连击 ≥ 3 |
| `tension` | 高频颤音 + 低音鼓 | 生命 = 1 / Boss 阶段 2+ |
| `overdrive` | 额外八度琶音 | 连击 = 8 / Boss 阶段 3 |

- 层切换用 1.5s 交叉淡化，不突然切轨。
- Boss 战进入时 0.5s 内切换曲目；退出时淡出 1s。

### 5.3 和声进行

- 战役：`Am – F – C – G` 循环，每和弦 2 小节。
- Boss：`Dm – Bb – Gm – A`，每和弦 1 小节。
- 每日：`C – G – Am – F`。
- 只用合成器（saw/square/triangle/sine）+ 噪声鼓，无采样。

### 5.4 调度

```ts
// rAF 中调用；只调度音频，不推进游戏逻辑
function scheduleAudio(now: number) {
  while (nextNoteTime < audioCtx.currentTime + LOOKAHEAD_SEC) {
    scheduleStep(stepIndex, nextNoteTime);
    nextNoteTime += STEP_SEC;
    stepIndex = (stepIndex + 1) % TOTAL_STEPS;
  }
}
```

- `LOOKAHEAD_SEC = 0.2`；每帧检查一次。
- 暂停时停止调度并淡出；恢复时重置 `nextNoteTime`，不补播。
- 切后台 `suspend()`；回前台不自动播放，等玩家继续。

## 6. 事件到声音的映射

| GameEvent | 声音 |
| --- | --- |
| `food:eaten` (apple) | `eat` + `combo:up`（若升级） |
| `food:eaten` (golden) | `eat:golden` + `record`（若新纪录） |
| `food:eaten` (prism) | `eat:prism` |
| `combo:tier` | `combo:up`；8 时 `combo:max` |
| `snake:damaged` | `hit` + 音乐 duck -6dB 0.4s |
| `snake:died` | `death` + 音乐淡出 |
| `powerup:collected` | 对应 `powerup:*` |
| `hazard:warning` | `laser:warn` / 低频脉冲 |
| `level:complete` | `level:complete` + 逐星 `star` |
| `level:failed` | `level:failed` |
| `boss:phase` | `boss:phase` |
| `boss:hit` | `boss:hit` |
| `boss:defeat` | `boss:defeat` |

映射表放在 `src/game/audio/sound-map.ts`，纯函数：`(event) => SfxId[]`，可单元测试。

## 7. 混音与动态

- 音乐在受伤/结算时自动 duck（-6dB，0.4s 恢复），避免盖住反馈。
- 同时最多 8 个一次性音效；超出时丢弃音量最小的。
- 低频（< 60Hz）总音量限制，防手机扬声器失真。
- 静音时保留节点图但不输出；不销毁 `AudioContext`。
- 页面隐藏时 suspend，恢复时 resume（需用户手势已发生过）。

## 8. 性能

- 所有音效按需创建节点，结束即断开；不常驻大量振荡器。
- 鼓点噪声复用 1 个 1s 的 `AudioBuffer`，通过不同滤波与包络变化。
- 音乐调度每帧最多 8 个音符；单帧调度耗时 < 0.3ms。
- 不使用 `ScriptProcessorNode`；不使用卷积混响（用短延迟/反馈延迟替代）。

## 9. 无障碍与礼貌

- 默认音量不刺耳；首次进入有“音频已启用”提示。
- 所有关键信息都有视觉对应，不依赖声音。
- 提供“仅音效”模式：音乐 0，音效保留。
- 不自动播放音乐；必须用户交互后。
- 耳机/扬声器都测试，避免低频轰头。

## 10. 代码结构

```
src/game/audio/
└── sound-map.ts       # GameEvent → SfxId[]（纯函数，Node 可测）

src/app/audio/
├── audio-engine.ts    # AudioContext、总线、音量、unlock/suspend/resume
├── synth.ts           # 振荡器/包络与 M3 关键音效配方
└── use-audio.ts       # 首次交互解锁、可见性暂停、设置同步
```

- 浏览器实现放在 `src/app/audio/`，因为 `src/game/**` 的硬规则禁止访问 `window` / `AudioContext`；引擎只发事件，不直接播声音。
- `AudioEngine` 只在浏览器侧实例化；不进入纯引擎状态。
- `sound-map.ts` 是纯函数，可在 Node 测试。
- 所有音量变更走设置存档（`masterVolume` / `musicVolume` / `sfxVolume` / `muted`）并持久化；M3 只应用主音量与音效增益，音乐增益留给 M6。

## 11. 验收清单

- [x] 首次点击后音频解锁；刷新后静音状态保留（M3 骨架已覆盖）。
- [ ] 连续吃 20 个食物无爆音、无明显延迟。
- [ ] 受伤/死亡/结算的音乐 duck 正确。
- [ ] 切后台音乐暂停，回前台不补播。
- [ ] 音乐三轨 + 音效可独立调节。
- [ ] 手机扬声器下低频不破音。
- [ ] 静音后无残留声音，取消静音可恢复。
- [x] `sound-map` 单测覆盖当前全部 `GameEvent`。
