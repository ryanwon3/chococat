import './styles.css';
import { AccountError, accounts, type Account } from './browser/account-api';
import { accountScreens, errorMessage } from './browser/account-ui';
import { createClock } from './browser/clock';
import { onlineScreen } from './browser/online-ui';
import { normalizeRoomCode, type OnlineMode } from './shared/online';
import { bindInput, isEditable } from './browser/input';
import { renderRun } from './browser/render';
import { savedConnection } from './browser/saved-client';
import { mountUi } from './browser/ui';
import { abandonRun, createRun, getSummary, setPaused, stepRun } from './game/run';
import type { RunState, RunSummary } from './game/types';
import { chooseUpgrade } from './game/upgrades';
import type { RunFrame, RunResultView } from './shared/saved-solo';
import { isUuid } from './shared/workshop';

const root = document.querySelector<HTMLElement>('#app')!;
let screen: 'title' | 'modes' | 'account' | 'run' | 'summary' | 'online' = 'title';
let user: Account | null = null;
let run: RunState | null = null;
let frame: RunFrame | null = null;
let remote: ReturnType<typeof savedConnection> | null = null;
let context: CanvasRenderingContext2D | null = null;
let id: string | undefined;
let previousStatus: RunFrame['status'] | null = null;
let shownDraft: number | undefined;
let walkStartedAt: number | null = null;
let lastSend = -Infinity;
let generation = 0;
let polling = false;
let retry: ReturnType<typeof setTimeout> | undefined;
const neutral = { moveX: 0, moveY: 0, dashPressed: false };

const screens = accountScreens(root, home);
const online = onlineScreen(root, {
  back() { reset(); setUrl(); screen = 'modes'; ui.showModeSelect(); },
  home,
  joined(code) { setUrl(undefined, code); },
  saved(runId) { setUrl(runId); },
  openMode: startOnline,
});
const ui = mountUi(root, {
  onModes() { screen = 'modes'; ui.showModeSelect(); },
  onStartSolo: startPractice,
  onSaved() { requireAccount(startSaved); },
  onOnline(mode) { startOnline(mode); },
  onSignIn() { requireAccount(home); },
  onSignOut() { void logout(); },
  onWorkshop() { requireAccount(() => {
    if (!user) return;
    reset();
    setUrl();
    screen = 'account';
    screens.workshop(user.username);
  }); },
  onHistory() { requireAccount(() => {
    reset();
    setUrl();
    screen = 'account';
    screens.history(present);
  }); },
  onRetry() { if (id) poll(id); },
  onPause() {
    if (remote) remote.send({ kind: 'pause' });
    else if (run) { setPaused(run, true); sync(run); }
  },
  onResume() {
    if (document.hidden) return;
    if (remote) remote.send({ kind: 'resume' });
    else if (run) { setPaused(run, false); sync(run); }
  },
  onPick(draftId, upgradeId) {
    if (remote) remote.send({ kind: 'pick', draftId, upgradeId });
    else if (run && chooseUpgrade(run, draftId, upgradeId)) sync(run);
  },
  onAbandon() {
    if (remote) remote.send({ kind: 'abandon' });
    else if (run) { abandonRun(run); sync(run); }
  },
  onPlayAgain() { if (id) void startSaved(); else startPractice(); },
  onMainMenu: home,
  onArenaBlur: clearInput,
});

const input = bindInput(window, () => frame?.status === 'playing' && ui.arenaFocused());
const clock = createClock(() => {
  if (!run || run.status !== 'playing') return;
  const { x, y } = run.player;
  stepRun(run, input.consume());
  walkStartedAt = run.player.x !== x || run.player.y !== y ? walkStartedAt ?? run.tick : null;
});
function clearInput() {
  input.clear();
  remote?.send({ kind: 'input', ...neutral });
}
function reset() {
  generation++;
  online.close();
  remote?.close();
  remote = null;
  run = null;
  frame = null;
  context = null;
  previousStatus = null;
  shownDraft = undefined;
  walkStartedAt = null;
  lastSend = -Infinity;
  id = undefined;
  polling = false;
  clearTimeout(retry);
  clock.reset();
  input.clear();
}
function setUrl(runId?: string, roomCode?: string) {
  const url = new URL(location.href);
  if (runId) url.searchParams.set('run', runId); else url.searchParams.delete('run');
  if (roomCode) url.searchParams.set('room', roomCode); else url.searchParams.delete('room');
  history.replaceState(null, '', url);
}
function setUser(account: Account | null) {
  user = account;
  ui.setAccount(account?.username ?? null);
}
function home() {
  reset();
  setUrl();
  screen = 'title';
  ui.showTitle(true);
}
function requireAccount(action: () => void | Promise<void>) {
  if (user) { void action(); return; }
  reset();
  setUrl();
  screen = 'account';
  screens.auth(false, account => { setUser(account); void action(); });
}
async function logout() {
  reset();
  screen = 'account';
  setUrl();
  const notice = screens.notice('Sign Out', 'Signing out…');
  const attempt = generation;
  try {
    await accounts.logout();
    setUser(null);
    if (generation === attempt) home();
  } catch (error) { if (generation === attempt) notice(errorMessage(error), true); }
}
function openRun(runId?: string) {
  reset();
  id = runId;
  setUrl(id);
  screen = 'run';
  ui.showRun(Boolean(id));
  context = ui.canvas()?.getContext('2d') ?? null;
}
function showSummary(summary: Readonly<RunSummary>, saved = false) {
  const current = id;
  reset();
  id = current;
  setUrl(id);
  screen = 'summary';
  ui.showSummary(summary, saved);
}
function sync(next: RunFrame) {
  if (screen !== 'run') return;
  if (remote && frame && frame.tick !== next.tick) {
    const moved = frame.player.x !== next.player.x || frame.player.y !== next.player.y;
    walkStartedAt = moved ? walkStartedAt ?? next.tick : null;
  }
  frame = next;
  ui.updateHud(next);
  if (next.status !== previousStatus) {
    previousStatus = next.status;
    input.clear();
    clock.reset();
    if (next.status === 'playing') ui.focusArena();
    if (next.status === 'paused') ui.showPause();
    if (next.status === 'ended' && run) {
      const summary = getSummary(run);
      if (summary) showSummary(summary);
    }
  }
  if (next.status === 'draft' && next.draft && next.draft.id !== shownDraft) {
    shownDraft = next.draft.id;
    ui.showDraft(next.draft, next.ranks, next.expansion?.loadout);
  }
}
function startPractice() {
  openRun();
  run = createRun(crypto.getRandomValues(new Uint32Array(1))[0]);
  sync(run);
  if (context) renderRun(context, run, walkStartedAt);
}
function startOnline(mode: OnlineMode, code?: string) {
  requireAccount(() => {
    reset();
    setUrl(undefined, code);
    screen = 'online';
    online.showConnect(mode, code);
  });
}
async function startSaved() {
  if (!user) { requireAccount(startSaved); return; }
  reset();
  screen = 'account';
  const notice = screens.notice('Saved Solo', 'Starting your run…');
  const attempt = generation;
  try {
    const { runId } = await accounts.start();
    if (attempt === generation) playSaved(runId);
  } catch (error) {
    if (attempt !== generation) return;
    if (error instanceof AccountError && error.status === 401) { setUser(null); requireAccount(startSaved); }
    else notice(errorMessage(error), true);
  }
}
function playSaved(runId: string) {
  openRun(runId);
  const attempt = generation;
  remote = savedConnection(runId, message => {
    if (attempt !== generation) return;
    if (message.result.status === 'active') sync(message.frame);
    else present(message.result);
  }, (message, check, terminal) => {
    if (attempt !== generation) return;
    if (message) input.clear();
    ui.setConnection(message, terminal);
    if (check) void accounts.result(runId).then(result => {
      if (attempt === generation && result.status !== 'active') present(result);
    }).catch(() => undefined);
  });
}
function present(result: RunResultView) {
  if (result.status === 'active') { playSaved(result.runId); return; }
  if (result.status === 'interrupted') {
    reset();
    id = result.runId;
    setUrl(id);
    screen = 'account';
    screens.notice('Run interrupted', 'The game server restarted before the run was saved.');
    return;
  }
  if (result.summary.online) {
    if (screen !== 'online' || id !== result.runId) {
      reset();
      id = result.runId;
      screen = 'online';
      setUrl(id);
    }
    online.showResult(result);
    return;
  }
  if (screen !== 'summary' || id !== result.runId) {
    id = result.runId;
    showSummary(result.summary, true);
  }
  if (result.status === 'ready') {
    clearTimeout(retry);
    ui.setAward('ready', result.award, result.balanceAfter);
  } else poll(result.runId);
}
function poll(runId: string) {
  if (polling) return;
  polling = true;
  const attempt = generation;
  const until = performance.now() + 10_000;
  ui.setAward('saving');
  async function check() {
    if (attempt !== generation) return;
    const result = await accounts.result(runId).catch(() => null);
    if (attempt !== generation) return;
    if (result?.status === 'ready' || result?.status === 'interrupted') {
      polling = false;
      present(result);
    } else if (performance.now() >= until) {
      polling = false;
      ui.setAward('pending');
    } else retry = setTimeout(check, 1000);
  }
  void check();
}

window.addEventListener('keydown', event => {
  if (!frame || isEditable(event.target) || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape' && frame.status === 'playing') {
    event.preventDefault();
    if (remote) remote.send({ kind: 'pause' });
    else if (run) { setPaused(run, true); sync(run); }
  }
  const { draft } = frame;
  if (frame.status === 'draft' && draft && /^[1-4]$/.test(event.key)) {
    event.preventDefault();
    const option = draft.options[Number(event.key) - 1];
    if (!option) return;
    if (remote) remote.send({ kind: 'pick', draftId: draft.id, upgradeId: option });
    else if (run && chooseUpgrade(run, draft.id, option)) sync(run);
  }
});
document.addEventListener('visibilitychange', () => {
  clock.reset();
  clearInput();
  if (document.hidden) {
    if (remote) remote.send({ kind: 'pause' });
    else if (run) { setPaused(run, true); sync(run); }
  }
});
function animate(timestamp: number) {
  if (run) {
    clock.frame(timestamp, run.status === 'playing' && !document.hidden);
    sync(run);
  } else if (remote?.ready() && !document.hidden && frame?.status === 'playing' && timestamp - lastSend >= 32) {
    lastSend = timestamp;
    const { moveX, moveY, dashPressed } = input.consume();
    remote.send({ kind: 'input', moveX, moveY, dashPressed });
  }
  if (frame && context) renderRun(context, frame, walkStartedAt);
  ui.renderSummaryAvatar(timestamp);
  online.animate(timestamp);
  requestAnimationFrame(animate);
}
ui.showTitle();
requestAnimationFrame(animate);
const opening = generation;
void accounts.me().then(async account => {
  if (generation !== opening || screen === 'account') return;
  setUser(account);
  if (screen !== 'title') return;
  const params = new URL(location.href).searchParams;
  const invited = normalizeRoomCode(params.get('room'));
  if (invited) { startOnline('duo', invited); return; }
  const wanted = params.get('run');
  if (isUuid(wanted)) {
    const result = await accounts.result(wanted).catch(() => null);
    if (generation !== opening || screen !== 'title') return;
    if (result) { present(result); return; }
  }
  const active = await accounts.active().catch(() => null);
  if (generation !== opening || screen !== 'title') return;
  if (active?.runId) playSaved(active.runId);
  else ui.showTitle();
}).catch(() => undefined);
