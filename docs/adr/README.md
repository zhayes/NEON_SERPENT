# 架构决策记录（ADR）

新增依赖、改变架构边界、替换核心技术时，必须先在此新增一条 ADR，说明：

1. **背景**：为什么现在需要做这个决定。
2. **决策**：具体选择什么。
3. **替代方案**：至少 1 个，以及为什么没选。
4. **影响**：包体、性能、维护、迁移成本。
5. **回滚方式**：如果决定错了，怎么退。

## 模板

```md
# ADR-0008 标题

- 状态：提议 / 已接受 / 已废弃
- 日期：YYYY-MM-DD

## 背景
...

## 决策
...

## 替代方案
...

## 影响
...

## 回滚方式
...
```

## 已接受决策索引

| 编号 | 决策 | 说明 |
| --- | --- | --- |
| ADR-0001 | Canvas 2D 渲染棋盘 | 见 `docs/02-tech-stack-and-architecture.md` |
| ADR-0002 | React 只做 UI 壳 | 同上 |
| ADR-0003 | 引擎纯 TS、可 headless | 同上 |
| ADR-0004 | 程序化 WebAudio | 见 `docs/08-audio.md` |
| ADR-0005 | 固定 tick + 渲染插值 | 见 `docs/02-tech-stack-and-architecture.md` |
| ADR-0006 | Zod 校验 + 版本迁移 | 见 `docs/09-progression-and-save.md` |
| ADR-0007 | ASCII 地图 + TS 关卡定义 | 见 `docs/04-levels-and-campaign.md` |

> 这 7 条为项目启动时的基线决策，详细理由已在对应专题文档中记录；后续决策单独成文。
