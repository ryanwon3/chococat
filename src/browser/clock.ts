import { TICKS_PER_SECOND } from '../game/config';

const TICK_MS = 1000 / TICKS_PER_SECOND;
const MAX_STEPS = 5;

export interface FrameClock {
  frame(timestampMs: number, active: boolean): void;
  reset(): void;
}

export function createClock(step: () => void): FrameClock {
  let previous: number | null = null;
  let available = 0;
  const reset = () => {
    previous = null;
    available = 0;
  };
  return {
    reset,
    frame(timestamp, active) {
      if (!active) {
        reset();
        return;
      }
      if (previous !== null) {
        available = Math.min(MAX_STEPS * TICK_MS, available + Math.max(0, timestamp - previous));
      }
      previous = timestamp;
      while (available + 1e-8 >= TICK_MS) {
        available = Math.max(0, available - TICK_MS);
        step();
      }
    },
  };
}
