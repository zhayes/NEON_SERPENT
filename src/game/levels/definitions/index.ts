import type { LevelDef } from '../schema';
import { chapter1Levels } from './chapter1';
import { chapter2Levels } from './chapter2';
import { chapter3Levels } from './chapter3';

export { chapter1Levels, chapter2Levels, chapter3Levels };

/**
 * Aggregate of every campaign chapter. Chapter modules are added by their own
 * tasks; the CLI validates this list so a definition cannot be shipped before
 * the shared registry consumes it.
 */
export const campaignLevels: readonly LevelDef[] = [
  ...chapter1Levels,
  ...chapter2Levels,
  ...chapter3Levels,
];
