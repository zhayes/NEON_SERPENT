const SCORE_FORMAT = new Intl.NumberFormat('en-US');

export function formatScore(score: number): string {
  return SCORE_FORMAT.format(Math.max(0, Math.floor(score)));
}

/** Settlement rows can be negative (damage penalty inside EXTRA). */
export function formatSignedScore(score: number): string {
  const value = Number.isFinite(score) ? Math.floor(score) : 0;
  return value < 0 ? `-${SCORE_FORMAT.format(Math.abs(value))}` : SCORE_FORMAT.format(value);
}

export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return `${minutes.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
}

export function formatSpeed(speedTps: number): string {
  return `${speedTps.toFixed(1)} TPS`;
}
