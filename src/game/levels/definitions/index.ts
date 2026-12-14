import type { LevelDef } from '../schema';

/**
 * Aggregate of every campaign chapter. Chapter modules are added by their own
 * tasks; the CLI validates this list so a definition cannot be shipped before
 * the shared registry consumes it.
 */
export const campaignLevels: readonly LevelDef[] = [];
