export function nextRandom(state: number): { state: number; value: number } {
  let next = (state >>> 0) || 0x6d2b79f5;
  next ^= next << 13;
  next ^= next >>> 17;
  next ^= next << 5;
  next >>>= 0;
  return { state: next, value: next / 0x100000000 };
}
