const UNIT_TO_MS: Record<string, number> = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Invalid duration format: ${duration}`);
  }
  const value = parseInt(match[1], 10);
  const unit = match[2];
  return value * UNIT_TO_MS[unit];
}

export function addDurationToNow(duration: string): Date {
  return new Date(Date.now() + parseDurationToMs(duration));
}

export function addMinutesToNow(minutes: number): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}
