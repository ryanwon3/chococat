import { GENERAL_IDS, GENERALS, PACTS, WEAPONS, type Loadout } from '../game/arsenal';
import { describeCard } from '../game/expanded-drafts';
import { MAJOR_NAMES } from '../game/expansion';
import { TICKS_PER_SECOND, waveNumber } from '../game/config';
import { MODE_NAMES, type OnlineMode } from '../shared/online';
import type { RunFrame } from '../shared/saved-solo';
import type { Draft, Ranks, RunSummary, UpgradeId } from '../game/types';
import { UPGRADE_IDS, UPGRADES, xpForLevel } from '../game/upgrades';
import { drawAvatar, outcomeAvatarPose, PLAYER_AVATAR, type AvatarPose } from './avatar';

export interface UiActions {
  onStartSolo(): void;
  onModes(): void;
  onSaved(): void;
  onOnline(mode: OnlineMode): void;
  onSignIn(): void;
  onSignOut(): void;
  onWorkshop(): void;
  onHistory(): void;
  onRetry(): void;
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
  showRun(saved?: boolean): void;
  setAccount(username: string | null): void;
  setConnection(message: string, terminal?: boolean): void;
  setAward(state: 'saving' | 'pending' | 'ready', amount?: number, balance?: number): void;
  focusArena(): void;
  arenaFocused(): boolean;
  canvas(): HTMLCanvasElement | undefined;
  updateHud(run: RunFrame): void;
  showPause(): void;
  showDraft(draft: Draft, ranks: Ranks, loadout?: Loadout): void;
  showSummary(summary: RunSummary, saved?: boolean): void;
  renderSummaryAvatar(timestamp: number): void;
}

function formatTime(tick: number): string {
  const seconds = Math.floor(tick / TICKS_PER_SECOND);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const sky = `<div class="sky" aria-hidden="true">
  <div class="stage-curtain"></div>
  <div class="star-chart">
    <i class="moon-cutout"></i>
    <i class="moon-crater"></i>
    <b class="star-spark"></b>
    <em class="star-spark"></em>
  </div>
  <span class="sky-star one star-spark"></span><span class="sky-star two star-spark"></span>
  <span class="sky-star three star-spark"></span><span class="sky-star four star-spark"></span>
  <span class="sky-star five star-spark"></span>
  <div class="stage-clouds"></div>
</div>`;

const controls = `<span><kbd>WASD</kbd> or <kbd>↑ ↓ ← →</kbd> Move</span>
  <span><kbd>Space</kbd> Dash</span><span><kbd>Esc</kbd> Pause</span>`;

function buildLine(ranks: Readonly<Ranks>, initial: boolean): string {
  return UPGRADE_IDS.filter(id => ranks[id] > 0 || (initial && id === 'comet'))
    .map(id => `<span><b class="upgrade-icon" data-icon="${id}" aria-hidden="true"></b> ${UPGRADES[id].name}
      ${ranks[id] ? `<small>R${ranks[id]}</small>` : ''}</span>`).join('');
}

function loadoutLine(loadout: Loadout, showEmpty = true): string {
  const weapons = loadout.weapons.map(({ id, rank, branch }) =>
    `<span class="weapon-slot"><b class="upgrade-icon" data-icon="${id}" aria-hidden="true"></b>${WEAPONS[id].name} <small>R${rank}${branch ? ' · ' + WEAPONS[id].branches[branch][0] : ''}</small></span>`);
  if (showEmpty) while (weapons.length < 3) weapons.push('<span class="empty-slot">Empty weapon slot</span>');
  const power = GENERAL_IDS.filter(id => loadout.general[id]).map(id => `<span>${GENERALS[id].name} <small>R${loadout.general[id]}</small></span>`);
  const pacts = loadout.pacts.map(id => `<span class="pact-chip" title="${PACTS[id].upside} · ${PACTS[id].downside}">${PACTS[id].name}</span>`);
  return [...weapons, ...power, ...pacts].join('');
}

function setText(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export function mountUi(root: HTMLElement, actions: UiActions): UiView {
  let username: string | null = null;
  let savedRun = false;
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
        <h1>Paper Moon<br>Theatre</h1>
        <p class="intro">The curtain rises at midnight.<br>Survive the waves and keep the stage lights burning.</p>
        <button class="primary" data-play>Play <span aria-hidden="true">→</span></button><div class="account-nav"></div>
      </div>
      <div class="control-guide">${controls}</div>
    </section>`;
    const play = button('[data-play]', actions.onModes);
    const nav = query<HTMLElement>('.account-nav');
    if (username) {
      nav.innerHTML = '<span data-user></span><button class="quiet" data-workshop>Workshop</button>' +
        '<button class="quiet" data-history>Run History</button><button class="quiet" data-sign-out>Sign Out</button>';
      setText(query('[data-user]'), username);
      button('[data-workshop]', actions.onWorkshop);
      button('[data-history]', actions.onHistory);
      button('[data-sign-out]', actions.onSignOut);
    } else {
      nav.innerHTML = '<button class="quiet" data-sign-in>Sign In</button>';
      button('[data-sign-in]', actions.onSignIn);
    }
    if (focus) play.focus();
  }

  function showModeSelect() {
    const practice = `<div class="mode-card">
      <div class="mode-art" aria-hidden="true"><span class="star-spark"></span></div>
      <div><h2>Solo Practice</h2><p>Practice against waves of enemies and bosses. Results are temporary.</p>
        <button class="primary" data-solo>Solo Practice</button></div>
    </div>`;
    const saved = `<div class="mode-card">
      <div class="mode-art saved-art" aria-hidden="true"><span class="star-spark"></span></div>
      <div><h2>Saved Solo</h2><p>Save results to Run History, earn Star Charms, and use Workshop upgrades.</p>
        <button class="primary" data-saved>Saved Solo</button></div>
    </div>`;
    const onlineCard = (mode: OnlineMode, description: string) => `<div class="mode-card">
      <div class="mode-art online-art ${mode}" aria-hidden="true"><span class="star-spark"></span></div>
      <div><h2>${MODE_NAMES[mode]}</h2><p>${description}</p><button class="primary" data-${mode}>${MODE_NAMES[mode]}</button></div>
    </div>`;
    const online = onlineCard('duel', 'Outlast a friend in mirrored arenas with the same upgrade offers.') +
      onlineCard('duo', 'Share a stage, build separately, and revive each other when downed.');
    root.innerHTML = `<section class="menu mode-screen">
      ${sky}
      <div class="menu-content">
        <p class="series">Paper Moon Theatre</p>
        <h1>Choose a mode</h1>
        <div class="mode-options">${(username ? saved + practice : practice + saved) + online}</div>
        <button class="quiet back" data-back>Back</button>
      </div>
    </section>`;
    const practiceButton = button('[data-solo]', actions.onStartSolo);
    const savedButton = button('[data-saved]', actions.onSaved);
    button('[data-duel]', () => actions.onOnline('duel'));
    button('[data-duo]', () => actions.onOnline('duo'));
    button('[data-back]', actions.onMainMenu);
    (username ? savedButton : practiceButton).focus();
  }

  function bindRun() {
    return {
      arena: query<HTMLElement>('.arena'), canvas: query<HTMLCanvasElement>('canvas'),
      clock: query<HTMLElement>('[data-clock]'), wave: query<HTMLElement>('[data-wave]'),
      health: query<HTMLMeterElement>('[data-health]'), hp: query<HTMLElement>('[data-hp]'),
      dash: query<HTMLElement>('[data-dash]'), level: query<HTMLElement>('[data-level]'),
      xp: query<HTMLMeterElement>('[data-xp]'), build: query<HTMLElement>('[data-build]'),
      boss: query<HTMLElement>('[data-boss]'), bossHealth: query<HTMLMeterElement>('[data-boss-health]'), bossName: query<HTMLElement>('[data-boss-name]'),
      dialog: query<HTMLDialogElement>('dialog'), lastBuild: '',
    };
  }

  function focusArena() {
    if (runView?.dialog.open) runView.dialog.close();
    runView?.arena.focus({ preventScroll: true });
  }

  function showRun(saved = false) {
    savedRun = saved;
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
        <div class="run-actions"><span class="small">${saved ? 'Saved Solo' : 'Solo Practice'}</span><button class="quiet" data-pause>Pause</button></div>
        <div class="boss-hud" data-boss hidden>
          <span data-boss-name>Orrery Keeper</span>
          <meter aria-label="Orrery Keeper health" data-boss-health min="0" max="1" value="1"></meter>
        </div>
      </header>
      <section class="arena" aria-label="Observatory arena" tabindex="0">
        <canvas width="960" height="640" aria-hidden="true"></canvas>
        <div class="connection-note" data-connection hidden><p role="status"></p><button class="quiet" data-connection-home hidden>Main Menu</button></div>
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
    button('[data-connection-home]', actions.onMainMenu);
    focusArena();
  }

  function updateHud(run: RunFrame) {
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
    view.xp.max = xpForLevel(run.level, Boolean(run.expansion));
    view.xp.value = run.xp;
    const encounter = run.expansion?.encounter;
    const health = run.keeper ? [run.keeper] : encounter?.parts.filter(body => body.role !== 'anchor');
    view.boss.hidden = !health?.length;
    if (health?.length) {
      const name = encounter ? MAJOR_NAMES[encounter.kind] : 'Orrery Keeper';
      setText(view.bossName, name);
      view.bossHealth.setAttribute('aria-label', name + ' health');
      view.bossHealth.max = health.reduce((total, target) => total + target.maxHp, 0);
      view.bossHealth.value = health.reduce((total, target) => total + target.hp, 0);
    }
    const build = run.expansion ? loadoutLine(run.expansion.loadout) : buildLine(run.ranks, true);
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
    openOverlay(`<p class="series">${savedRun ? 'Saved Solo' : 'Solo Practice'}</p><h2 id="overlay-title">Paused</h2>
      <div class="control-guide">${controls}</div>
      <div class="actions"><button class="primary" data-resume>Resume</button>
      <button class="quiet" data-leave>Leave Run</button></div>`, '', actions.onResume);
    button('[data-resume]', actions.onResume).focus();
    button('[data-leave]', showLeaveConfirmation);
  }

  function showDraft(draft: Draft, ranks: Ranks, loadout?: Loadout) {
    const special = draft.kind === 'pact' || draft.kind === 'replace';
    const title = draft.kind === 'replace' ? 'Choose a Pact to replace' : special ? 'Choose a Pact' : 'Choose an upgrade';
    const cards = draft.options.map((id, index) => {
      const old = id as keyof Ranks;
      const card = loadout ? describeCard(id, loadout, draft.replacing) : {
        name: UPGRADES[old].name, category: `Rank ${ranks[old]} → ${ranks[old] + 1}`, description: UPGRADES[old].description,
      };
      const icon = special ? (id === 'supplies' ? 'heart' : 'pact') : id.split(':')[0];
      return `<button class="upgrade-card${special ? ' pact-card' : ''}" data-option="${index}">
        <span class="upgrade-icon upgrade-symbol" data-icon="${icon}" aria-hidden="true"></span>
        <kbd>${index + 1}</kbd>
        <strong>${card.name}</strong>
        <small>${card.category}</small>
        <span>${card.description}</span>
        ${'drawback' in card && card.drawback ? `<span class="pact-drawback">${card.drawback}</span>` : ''}
      </button>`;
    }).join('');
    const grid = special || draft.options.length > 3 ? ' two-column-draft' : '';
    const dialog = openOverlay(`<p class="series">${special ? 'Miniboss reward' : 'Stardust upgrade'}</p>
      <h2 id="overlay-title">${title}</h2>
      <div class="draft-cards${grid}">${cards}</div>`, 'draft');
    draft.options.forEach((id, index) => {
      button(`[data-option="${index}"]`, () => actions.onPick(draft.id, id));
    });
    dialog.querySelector('button')!.focus();
  }

  function showSummary(summary: RunSummary, saved?: boolean) {
    runView = null;
    const title = { victory: 'Victory', defeat: 'Defeat', abandoned: 'Abandoned' }[summary.outcome];
    const build = summary.build;
    const damage = build?.weapons.map(({ id }) => {
      const stats = build.damageByWeapon[id] ?? { damage: 0, kills: 0 };
      const performance = id === 'bell' ? [`${stats.healed ?? 0} HP restored`] : [`${Math.round(stats.damage)} damage`, `${stats.kills} kills`];
      if (id === 'ward') performance.unshift(`${stats.absorbed ?? 0} damage blocked`);
      return `<li><span>${WEAPONS[id].name}</span><span>${performance.join(' · ')}</span></li>`;
    }).join('');
    root.innerHTML = `<section class="menu summary-screen">
      ${sky}
      <div class="menu-content">
        <p class="series">${saved ? 'Saved Solo' : 'Solo Practice'}</p>
        <div class="summary-heading">
          <h1>${title}</h1>
          <canvas class="summary-avatar" width="160" height="160" aria-hidden="true"></canvas>
        </div>
        <dl class="summary-stats">
          <div><dt>Time survived</dt><dd>${formatTime(summary.tick)}</dd></div>
          <div><dt>Enemies defeated</dt><dd>${summary.regularKills}</dd></div>
          <div><dt>Bosses defeated</dt><dd>${summary.bossKills}</dd></div>
          <div><dt>Damage dealt</dt><dd>${Math.round(summary.damageDealt)}</dd></div>
          ${build ? `<div><dt>Minibosses defeated</dt><dd>${build.minibossKills}</dd></div>
          ${build.farthestEncounter && Object.values(MAJOR_NAMES).includes(build.farthestEncounter) ?
            `<div><dt>Farthest encounter</dt><dd>${build.farthestEncounter}</dd></div>` : ''}` : ''}
        </dl>
        <div class="final-build"><h2>Final build · Level ${summary.level}</h2>
          <div class="build">${build ? loadoutLine(build, false) : buildLine(summary.ranks, true)}</div>
          ${damage ? `<ul class="weapon-damage" aria-label="Weapon performance">${damage}</ul>` : ''}</div>
        ${saved ? '<p class="account-balance" role="status" data-award>Saving result…</p><p data-balance-after></p>' :
          '<p class="small">This practice result is temporary. Choose Saved Solo to add runs to Run History.</p>'}
        <div class="actions"><button class="primary" data-again ${saved ? 'disabled' : ''}>Play Again</button>
        ${saved ? '<button class="quiet" data-summary-workshop>Workshop</button><button class="quiet" data-retry hidden>Retry result</button>' : ''}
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
    const replay = button('[data-again]', actions.onPlayAgain);
    if (saved) {
      button('[data-summary-workshop]', actions.onWorkshop);
      button('[data-retry]', actions.onRetry);
      query('h1').tabIndex = -1;
      query('h1').focus();
    } else replay.focus();
    button('[data-menu]', actions.onMainMenu);
  }

  return {
    setAccount(value) { username = value; },
    setConnection(message, terminal = false) {
      const notice = root.querySelector<HTMLElement>('[data-connection]');
      if (!notice) return;
      const dialog = runView?.dialog;
      if (terminal && dialog?.open) dialog.close();
      notice.hidden = !message;
      setText(notice.querySelector('p')!, message);
      notice.querySelector<HTMLButtonElement>('button')!.hidden = !terminal;
      const prior = dialog?.querySelector('[data-connection-dialog]');
      if (prior && !message) prior.remove();
      else if (dialog?.open && message) {
        const line = prior ?? document.createElement('p');
        line.setAttribute('data-connection-dialog', '');
        line.setAttribute('role', 'status');
        line.textContent = message;
        if (!prior) dialog.append(line);
      }
    },
    setAward(state, amount, balance) {
      const award = root.querySelector<HTMLElement>('[data-award]');
      if (!award) return;
      award.textContent = state === 'ready' ? '+' + amount + ' Star Charms' : state === 'pending' ? 'Result pending' : 'Saving result…';
      setText(query('[data-balance-after]'), state === 'ready' ? 'Balance after run · ' + balance + ' Star Charms' : '');
      query<HTMLButtonElement>('[data-again]').disabled = state !== 'ready';
      query<HTMLButtonElement>('[data-retry]').hidden = state !== 'pending';
    },
    showTitle, showModeSelect, showRun, focusArena, updateHud, showPause, showDraft, showSummary,
    renderSummaryAvatar: timestamp => renderSummaryAvatar(timestamp),
    canvas: () => runView?.canvas,
    arenaFocused: () => Boolean(runView && document.activeElement === runView.arena),
  };
}
