import { expect, test } from 'vitest';
import { createClock } from '../../src/browser/clock';
import { bindInput } from '../../src/browser/input';
import { idle } from './fixture';

test('clock_caps_hitches_and_discards_inactive_debt', () => {
  let ticks = 0;
  const clock = createClock(() => { ticks++; });
  clock.frame(0, true);
  clock.frame(1000, true);
  expect(ticks).toBe(5);
  clock.frame(2000, false);
  clock.frame(9000, true);
  expect(ticks).toBe(5);
  clock.frame(9017, true);
  expect(ticks).toBe(6);
  clock.reset();
  clock.frame(20000, true);
  expect(ticks).toBe(6);
});

function key(target: EventTarget, type: string, code: string, repeat = false) {
  target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat }));
}

test('blur_drops_movement_and_dash_edges', () => {
  const target = new EventTarget();
  const input = bindInput(target);
  key(target, 'keydown', 'KeyD');
  key(target, 'keydown', 'Space');
  target.dispatchEvent(new Event('blur'));
  expect(input.consume()).toEqual(idle);
  input.dispose();
});

test('a dash key edge is consumed once and repeat is ignored', () => {
  const target = new EventTarget();
  const input = bindInput(target);
  key(target, 'keydown', 'Space');
  expect(input.consume().dashPressed).toBe(true);
  key(target, 'keydown', 'Space', true);
  expect(input.consume().dashPressed).toBe(false);
  key(target, 'keydown', 'KeyD');
  key(target, 'keydown', 'ArrowLeft');
  expect(input.consume().moveX).toBe(0);
  input.dispose();
});

test('movement requires a fresh press after blur, even if a key is still held', () => {
  const target = new EventTarget();
  const input = bindInput(target);
  key(target, 'keydown', 'KeyD');
  expect(input.consume().moveX).toBe(1);
  target.dispatchEvent(new Event('blur'));
  key(target, 'keydown', 'KeyD', true);
  expect(input.consume().moveX).toBe(0);
  key(target, 'keyup', 'KeyD');
  key(target, 'keydown', 'KeyD');
  expect(input.consume().moveX).toBe(1);
  input.dispose();
});
