/** Formatting for on-screen readouts. Pure, so it is unit-tested. */

export function formatSeconds(seconds: number): string {
  return `${Math.max(0, seconds).toFixed(1)} s`;
}

export function formatHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${Math.round(hz)} Hz`;
}

export function formatCents(cents: number): string {
  if (cents === 0) return 'in tune';
  return `${cents > 0 ? '+' : '−'}${Math.abs(cents)} cents`;
}

/** Needle offset in px for a cents reading on a meter `width` px wide. */
export function centsToOffset(cents: number, width: number): number {
  const clamped = Math.max(-50, Math.min(50, cents));
  return (clamped / 50) * (width / 2);
}
