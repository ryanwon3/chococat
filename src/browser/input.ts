import type { RunInput } from '../game/types';

const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const MOVEMENT = new Set([...LEFT, ...RIGHT, ...UP, ...DOWN]);

export interface BrowserInput {
  consume(): RunInput;
  reviveHeld(): boolean;
  clear(): void;
  dispose(): void;
}

export function isEditable(target: EventTarget | null): boolean {
  return typeof HTMLElement !== 'undefined' && target instanceof HTMLElement
    && (target.isContentEditable || Boolean(target.closest('input, textarea, select')));
}

export function bindInput(target: EventTarget, enabled = () => true, online = false): BrowserInput {
  const held = new Set<string>();
  let pendingDash = false;

  function clear() {
    held.clear();
    pendingDash = false;
  }

  function keydown(event: Event) {
    const key = event as KeyboardEvent;
    if (!enabled() || isEditable(key.target) || key.ctrlKey || key.metaKey || key.altKey) return;
    if (MOVEMENT.has(key.code)) {
      key.preventDefault();
      if (!key.repeat) held.add(key.code);
    } else if (online && key.code === 'KeyE') {
      key.preventDefault();
      held.add(key.code);
    } else if (key.code === 'Space') {
      key.preventDefault();
      if (!key.repeat && !held.has(key.code)) pendingDash = true;
      held.add(key.code);
    }
  }

  function keyup(event: Event) {
    held.delete((event as KeyboardEvent).code);
  }

  target.addEventListener('keydown', keydown);
  target.addEventListener('keyup', keyup);
  target.addEventListener('blur', clear);

  return {
    clear,
    reviveHeld: () => held.has('KeyE'),
    consume() {
      const axis = (positive: string[], negative: string[]) =>
        Number(positive.some(key => held.has(key))) - Number(negative.some(key => held.has(key)));
      const input = { moveX: axis(RIGHT, LEFT), moveY: axis(DOWN, UP), dashPressed: pendingDash };
      pendingDash = false;
      return input;
    },
    dispose() {
      clear();
      target.removeEventListener('keydown', keydown);
      target.removeEventListener('keyup', keyup);
      target.removeEventListener('blur', clear);
    },
  };
}
