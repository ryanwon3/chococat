import { TICKS_PER_SECOND, waveNumber } from '../game/config';
import type { Draft, Ranks, RunState, RunSummary, UpgradeId } from '../game/types';
import { UPGRADE_IDS, UPGRADES, xpForLevel } from '../game/upgrades';
import { drawAvatar, outcomeAvatarPose, PLAYER_AVATAR, type AvatarPose } from './avatar';

export interface UiActions {
  onStartSolo(): void;
  onPause(): void;
  onResume(): void;
  onPick(draftId: number, upgradeId: UpgradeId): void;
  onAbandon(): void;
  onPlayAgain(): void;
  onMainMenu(): void;
  onArenaBlur(): void;
}

export interface UiView {
  showTitle(focus?: boolean): void;
  showModeSelect(): void;
  showRun(): void;
  focusArena(): void;
  arenaFocused(): boolean;
  canvas(): HTMLCanvasElement | undefined;
  updateHud(run: RunState): void;
  showPause(): void;
  showDraft(draft: Draft, ranks: Ranks): void;
  showSummary(summary: RunSummary): void;
  renderSummaryAvatar(timestamp: number): void;
}

function formatTime(tick: number): string {
  const seconds = Math.floor(tick / TICKS_PER_SECOND);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const sky = `<div class="sky" aria-hidden="true">
  <div class="star-chart"><i></i><i></i><b class="star-spark"></b><em class="star-spark"></em></div>
  <span class="sky-star one">·</span><span class="sky-star two">+</span><span class="sky-star three star-spark"></span>
  <span class="sky-star four">·</span><span class="sky-star five star-spark"></span>
</div>`;

const controls = `<span><kbd>WASD</kbd> or <kbd>↑ ↓ ← →</kbd> Move</span>
  <span><kbd>Space</kbd> Dash</span><span><kbd>Esc</kbd> Pause</span>`;

function buildLine(ranks: Readonly<Ranks>, initial: boolean): string {
  return UPGRADE_IDS.filter(id => ranks[id] > 0 || (initial && id === 'comet'))
    .map(id => `<span><b class="upgrade-icon" data-icon="${id}" aria-hidden="true"></b> ${UPGRADES[id].name}
      ${ranks[id] ? `<small>R${ranks[id]}</small>` : ''}</span>`).join('');
}

function setText(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export function mountUi(root: HTMLElement, actions: UiActions): UiView {
  let runView: ReturnType<typeof bindRun> | null = null;
  let renderSummaryAvatar: (timestamp: number) => void = () => {};

  function query<T extends HTMLElement>(selector: string): T {
    return root.querySelector<T>(selector)!;
  }

  function button(selector: string, callback: () => void) {
    const element = query<HTMLButtonElement>(selector);
    element.onclick = callback;
    return element;
  }

  function showTitle(focus = false) {
    runView = null;
    renderSummaryAvatar = () => {};
    root.innerHTML = `<section class="menu title-screen">
      ${sky}
      <div class="menu-content">
        <p class="series">Chococat’s Adventure</p>
        <h1>Midnight<br>Observatory</h1>
        <p class="intro">The observatory comes alive at midnight.<br>Keep its lights burning.</p>
        <button class="primary" data-play>Play <span aria-hidden="true">→</span></button>
      </div>
      <div class="control-guide">${controls}</div>
    </section>`;
    const play = button('[data-play]', showModeSelect);
    if (focus) play.focus();
  }

  function showModeSelect() {
    root.innerHTML = `<section class="menu mode-screen">
      ${sky}
      <div class="menu-content">
        <p class="series">Midnight Observatory</p>
        <h1>Choose a mode</h1>
        <div class="mode-card">
          <div class="mode-art" aria-hidden="true"><span class="star-spark"></span></div>
          <div>
            <h2>Solo Practice</h2>
            <p>Play as Chococat. Survive the waves and defeat the Orrery Keeper.</p>
            <button class="primary" data-solo>Solo Practice</button>
          </div>
        </div>
        <button class="quiet back" data-back>Back</button>
      </div>
    </section>`;
    button('[data-back]', () => showTitle(true));
    button('[data-solo]', actions.onStartSolo).focus();
  }

  function bindRun() {
    return {
      arena: query<HTMLElement>('.arena'), canvas: query<HTMLCanvasElement>('canvas'),
      clock: query<HTMLElement>('[data-clock]'), wave: query<HTMLElement>('[data-wave]'),
      health: query<HTMLMeterElement>('[data-health]'), hp: query<HTMLElement>('[data-hp]'),
      dash: query<HTMLElement>('[data-dash]'), level: query<HTMLElement>('[data-level]'),
      xp: query<HTMLMeterElement>('[data-xp]'), build: query<HTMLElement>('[data-build]'),
      boss: query<HTMLElement>('[data-boss]'), bossHealth: query<HTMLMeterElement>('[data-boss-health]'),
      dialog: query<HTMLDialogElement>('dialog'), lastBuild: '',
    };
  }

  function focusArena() {
    if (runView?.dialog.open) runView.dialog.close();
    runView?.arena.focus({ preventScroll: true });
  }

  function showRun() {
    renderSummaryAvatar = () => {};
    root.innerHTML = `<div class="game">
      <header class="hud">
        <div class="vitals">
          <span data-hp>100 / 100 HP</span>
          <meter aria-label="Health" data-health min="0" max="100" value="100"></meter>
          <span class="small" data-dash>Dash ready</span>
        </div>
        <div class="clock">
          <span aria-label="Run clock" data-clock>0:00</span>
          <span class="small" data-wave>Wave 1</span>
        </div>
        <button class="quiet" data-pause>Pause</button>
        <div class="boss-hud" data-boss hidden>
          <span>Orrery Keeper</span>
          <meter aria-label="Orrery Keeper health" data-boss-health min="0" max="1" value="1"></meter>
        </div>
      </header>
      <section class="arena" aria-label="Observatory arena" tabindex="0">
        <canvas width="960" height="640" aria-hidden="true"></canvas>
      </section>
      <footer class="game-footer">
        <div class="xp-block"><span data-level>Level 1</span><meter aria-label="Stardust XP"
          data-xp min="0" max="6" value="0"></meter></div>
        <div class="build" data-build aria-label="Current upgrades"></div>
      </footer>
      <dialog class="overlay" aria-labelledby="overlay-title"></dialog>
    </div>`;
    runView = bindRun();
    runView.arena.addEventListener('blur', actions.onArenaBlur);
    button('[data-pause]', actions.onPause);
    focusArena();
  }

  function updateHud(run: RunState) {
    const view = runView;
    if (!view) return;
    view.health.max = run.player.maxHp;
    view.health.value = run.player.hp;
    setText(view.hp, `${run.player.hp} / ${run.player.maxHp} HP`);
    const dashTicks = run.player.dashReadyAt - run.tick;
    setText(view.dash, dashTicks <= 0 ? 'Dash ready' : `Dash ${(Math.ceil(10 * dashTicks / TICKS_PER_SECOND) / 10).toFixed(1)}s`);
    setText(view.clock, formatTime(run.tick));
    setText(view.wave, `Wave ${waveNumber(run.tick)}`);
    setText(view.level, `Level ${run.level}`);
    view.xp.max = xpForLevel(run.level);
    view.xp.value = run.xp;
    view.boss.hidden = run.keeper === null;
    if (run.keeper) {
      view.bossHealth.max = run.keeper.maxHp;
      view.bossHealth.value = run.keeper.hp;
    }
    const build = buildLine(run.ranks, true);
    if (build !== view.lastBuild) {
      view.lastBuild = build;
      view.build.innerHTML = build;
    }
  }

  function openOverlay(html: string, className = '', dismiss?: () => void) {
    const dialog = runView!.dialog;
    dialog.className = `overlay ${className}`;
    dialog.innerHTML = html;
    dialog.oncancel = event => {
      event.preventDefault();
      dismiss?.();
    };
    if (!dialog.open) dialog.showModal();
    return dialog;
  }

  function showLeaveConfirmation() {
    openOverlay(`<h2 id="overlay-title">Leave this run?</h2>
      <p>This attempt will end and open its run summary.</p>
      <div class="actions"><button class="primary" data-keep>Keep Playing</button>
      <button class="quiet" data-confirm>Confirm Leave</button></div>`, '', showPause);
    button('[data-keep]', showPause).focus();
    button('[data-confirm]', actions.onAbandon);
  }

  function showPause() {
    openOverlay(`<p class="series">Solo Practice</p><h2 id="overlay-title">Paused</h2>
      <div class="control-guide">${controls}</div>
      <div class="actions"><button class="primary" data-resume>Resume</button>
      <button class="quiet" data-leave>Leave Run</button></div>`, '', actions.onResume);
    button('[data-resume]', actions.onResume).focus();
    button('[data-leave]', showLeaveConfirmation);
  }

  function showDraft(draft: Draft, ranks: Ranks) {
    const dialog = openOverlay(`<p class="series">Stardust upgrade</p>
      <h2 id="overlay-title">Choose an upgrade</h2>
      <div class="draft-cards">${draft.options.map((id, index) => `
        <button class="upgrade-card" data-option="${index}">
          <kbd>${index + 1}</kbd>
          <span class="upgrade-symbol upgrade-icon" data-icon="${id}" aria-hidden="true"></span>
          <strong>${UPGRADES[id].name}</strong>
          <span>${UPGRADES[id].description}</span>
          <small>Rank ${ranks[id]} → ${ranks[id] + 1}</small>
        </button>`).join('')}</div>`, 'draft');
    draft.options.forEach((id, index) => {
      button(`[data-option="${index}"]`, () => actions.onPick(draft.id, id));
    });
    dialog.querySelector('button')!.focus();
  }

  function showSummary(summary: RunSummary) {
    runView = null;
    const title = { victory: 'Victory', defeat: 'Defeat', abandoned: 'Abandoned' }[summary.outcome];
    root.innerHTML = `<section class="menu summary-screen">
      ${sky}
      <div class="menu-content">
        <p class="series">Solo Practice</p>
        <div class="summary-heading">
          <h1>${title}</h1>
          <canvas class="summary-avatar" width="160" height="160" aria-hidden="true"></canvas>
        </div>
        <dl class="summary-stats">
          <div><dt>Time survived</dt><dd>${formatTime(summary.tick)}</dd></div>
          <div><dt>Enemies defeated</dt><dd>${summary.regularKills}</dd></div>
          <div><dt>Bosses defeated</dt><dd>${summary.bossKills}</dd></div>
          <div><dt>Damage dealt</dt><dd>${summary.damageDealt}</dd></div>
        </dl>
        <div class="final-build"><h2>Final build · Level ${summary.level}</h2>
          <div class="build">${buildLine(summary.ranks, true)}</div></div>
        <div class="actions"><button class="primary" data-again>Play Again</button>
        <button class="quiet" data-menu>Main Menu</button></div>
      </div>
    </section>`;
    const context = query<HTMLCanvasElement>('.summary-avatar').getContext('2d');
    if (context) {
      const size = context.canvas.width;
      let startedAt: number | undefined;
      let lastPose: AvatarPose | undefined;
      renderSummaryAvatar = timestamp => {
        startedAt ??= timestamp;
        const pose = outcomeAvatarPose(summary.outcome, timestamp - startedAt);
        if (pose === lastPose) return;
        context.clearRect(0, 0, size, size);
        if (drawAvatar(context, PLAYER_AVATAR[1], pose, size / 2, size / 2, size)) lastPose = pose;
      };
    }
    button('[data-again]', actions.onPlayAgain).focus();
    button('[data-menu]', actions.onMainMenu);
  }

  return {
    showTitle, showModeSelect, showRun, focusArena, updateHud, showPause, showDraft, showSummary,
    renderSummaryAvatar: timestamp => renderSummaryAvatar(timestamp),
    canvas: () => runView?.canvas,
    arenaFocused: () => Boolean(runView && document.activeElement === runView.arena),
  };
}
