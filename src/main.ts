import './styles.css';
import { createClock } from './browser/clock';
import { bindInput, isEditable } from './browser/input';
import { renderRun } from './browser/render';
import { mountUi } from './browser/ui';
import { abandonRun, createRun, getSummary, setPaused, stepRun } from './game/run';
import type { RunState } from './game/types';
import { chooseUpgrade } from './game/upgrades';

let run: RunState | null = null;
let context: CanvasRenderingContext2D | null = null;
let previousStatus: RunState['status'] | undefined;
let shownDraft: number | undefined;
let walkStartedAt: number | null = null;

const ui = mountUi(document.querySelector<HTMLElement>('#app')!, {
  onStartSolo: startSolo,
  onPause() {
    if (run) setPaused(run, true);
    syncUi();
  },
  onResume() {
    if (run && !document.hidden) setPaused(run, false);
    syncUi();
  },
  onPick(draftId, upgradeId) {
    if (run && chooseUpgrade(run, draftId, upgradeId)) syncUi();
  },
  onAbandon() {
    if (run) abandonRun(run);
    syncUi();
  },
  onPlayAgain: startSolo,
  onMainMenu() {
    run = null;
    context = null;
    input.clear();
    clock.reset();
    ui.showTitle(true);
  },
  onArenaBlur: () => input.clear(),
});
const input = bindInput(window, () => run?.status === 'playing' && ui.arenaFocused());
const clock = createClock(() => {
  if (!run || run.status !== 'playing') return;
  const { x, y } = run.player;
  stepRun(run, input.consume());
  walkStartedAt = run.player.x !== x || run.player.y !== y
    ? walkStartedAt ?? run.tick
    : null;
});

function startSolo() {
  run = createRun(crypto.getRandomValues(new Uint32Array(1))[0]);
  input.clear();
  clock.reset();
  previousStatus = undefined;
  shownDraft = undefined;
  walkStartedAt = null;
  ui.showRun();
  context = ui.canvas()?.getContext('2d') ?? null;
  syncUi();
  if (context) renderRun(context, run, walkStartedAt);
}

function syncUi() {
  if (!run) return;
  ui.updateHud(run);
  if (previousStatus !== run.status) {
    previousStatus = run.status;
    input.clear();
    clock.reset();
    if (run.status === 'playing') ui.focusArena();
    if (run.status === 'paused') ui.showPause();
    if (run.status === 'ended') {
      const summary = getSummary(run);
      if (summary) ui.showSummary(summary);
      context = null;
    }
  }
  if (run.status === 'draft' && run.draft && shownDraft !== run.draft.id) {
    shownDraft = run.draft.id;
    ui.showDraft(run.draft, run.ranks);
  }
}

window.addEventListener('keydown', event => {
  if (!run || isEditable(event.target) || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape' && run.status === 'playing') {
    event.preventDefault();
    setPaused(run, true);
    syncUi();
  }
  const { draft } = run;
  if (run.status === 'draft' && draft && /^[1-3]$/.test(event.key)) {
    event.preventDefault();
    if (chooseUpgrade(run, draft.id, draft.options[Number(event.key) - 1])) syncUi();
  }
});

document.addEventListener('visibilitychange', () => {
  clock.reset();
  input.clear();
  if (run && document.hidden) {
    setPaused(run, true);
    syncUi();
  }
});

function frame(timestamp: number) {
  clock.frame(timestamp, run?.status === 'playing' && !document.hidden);
  if (run && context) {
    syncUi();
    if (context) renderRun(context, run, walkStartedAt);
  }
  ui.renderSummaryAvatar(timestamp);
  requestAnimationFrame(frame);
}

ui.showTitle();
requestAnimationFrame(frame);
