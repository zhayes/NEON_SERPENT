/**
 * Presentation strings for level objectives. The level data only stores the
 * objective type/target; the intro card and HUD ask this module for text so no
 * level-specific wording is hardcoded in screens.
 */
import { formatScore } from '@/app/game/format';
import type { LevelDef, Objective } from '@/game/levels/schema';

export function objectiveText(objective: Objective): string {
  switch (objective.type) {
    case 'collect':
      return `收集 ${objective.target} 个食物`;
    case 'golden':
      return `吃到 ${objective.target} 个金色果实`;
    case 'survive':
      return `存活 ${objective.target} 秒`;
    case 'length':
      return `蛇身长度达到 ${objective.target} 节`;
    case 'score':
      return `得到 ${formatScore(objective.target)} 分`;
  }
}

export function levelObjectiveTexts(level: Pick<LevelDef, 'objectives'>): string[] {
  return level.objectives.map(objectiveText);
}
