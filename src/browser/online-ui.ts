import { GENERAL_IDS, GENERALS, PACTS, WEAPONS, type GeneralId, type WeaponId } from '../game/arsenal';
import { ARENA_HEIGHT, ARENA_WIDTH, TICKS_PER_SECOND } from '../game/config';
import { describeCard } from '../game/expanded-drafts';
import { combatStats, xpForLevel } from '../game/upgrades';
import { CHARACTERS, MODE_NAMES, SEATS, neutralInput, normalizeRoomCode, type OnlineMode,
  type Pair, type RoomSnapshot, type SeatIndex } from '../shared/online';
import type { RunResultView } from '../shared/saved-solo';
import { bindInput, isEditable } from './input';
import { openRoom, requestRoom } from './online-client';
import { renderRun } from './render';

function time(tick: number, precise = false) {
  const seconds = tick / TICKS_PER_SECOND;
  const clock = Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  return precise ? clock + '.' + String(Math.floor((seconds % 1) * 100)).padStart(2, '0') : clock;
}
function field<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  return root.querySelector<T>(selector)!;
}
function button(root: ParentNode, selector: string, callback: () => void) {
  const node = field<HTMLButtonElement>(root, selector);
  node.onclick = callback;
  return node;
}
function title(result: Extract<RunResultView, { status: 'ready' | 'saving' }>) {
  const online = result.summary.online!;
  return { win: 'Victory', loss: 'Defeat', draw: 'Draw', defeat: 'Team defeated', abandoned: 'Abandoned' }[online.result];
}

export function onlineScreen(root: HTMLElement, actions: { back(): void; home(): void; saved(id: string): void;
  joined(code: string): void; openMode(mode: OnlineMode): void }) {
  let connection: ReturnType<typeof openRoom> | undefined;
  let request = 0;
  let frame: RoomSnapshot | undefined;
  let view: 'connect' | 'lobby' | 'arena' | 'result' | undefined;
  let arenas: Pair<CanvasRenderingContext2D | null> = [null, null];
  let walk: Pair<number | null> = [null, null];
  let lastInput = 0;
  let lastServerUpdate = 0;
  let draftShown = 0;
  let resultShown = '';
  let notice = '';
  let terminal = false;
  let leaving = false;
  const inArena = () => view === 'arena' && field(root, '[data-online-stage]') === document.activeElement;
  const input = bindInput(window, () => inArena() && frame?.phase === 'play' && frame.players[frame.seat]?.state === 'alive', true);
  function clearInput() {
    input.clear();
    if (frame?.phase === 'play') connection?.send({ kind: 'input', ...neutralInput });
  }
  function close() {
    request++;
    connection?.close();
    connection = undefined;
    frame = undefined;
    view = undefined;
    arenas = [null, null];
    walk = [null, null];
    lastInput = 0;
    draftShown = 0;
    resultShown = '';
    notice = '';
    terminal = false;
    leaving = false;
    input.clear();
  }
  function menu(heading: string, body: string) {
    root.innerHTML = `<section class="menu online-menu"><div class="menu-content">
      <p class="series">Paper Moon Theatre</p><h1>${heading}</h1>${body}
      <p data-online-notice class="online-notice" role="status"></p>
    </div></section>`;
  }
  function updateNotice() {
    const status = root.querySelector<HTMLElement>('[data-online-notice]');
    if (status && status.textContent !== notice) status.textContent = notice;
    const leave = root.querySelector<HTMLButtonElement>('[data-online-back]');
    if (terminal && leave) leave.hidden = false;
  }
  function showConnect(mode: OnlineMode, invite?: string) {
    close();
    view = 'connect';
    menu(MODE_NAMES[mode], `<button class="primary" data-create>Create private room</button>
      <form class="online-join"><label for="room-code">Room code</label><input id="room-code" name="code" maxlength="16"
      autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="quiet">Join room</button></form>
      <button class="quiet back" data-online-back>Back</button>`);
    button(root, '[data-online-back]', actions.back);
    const create = field<HTMLButtonElement>(root, '[data-create]');
    const form = field<HTMLFormElement>(root, 'form');
    const codeField = field<HTMLInputElement>(form, 'input');
    const join = field<HTMLButtonElement>(form, 'button');
    const submit = async (action: { mode: OnlineMode } | { code: string }) => {
      const attempt = ++request;
      create.disabled = join.disabled = true;
      notice = 'Opening room…';
      updateNotice();
      try {
        const code = await requestRoom(action);
        if (attempt !== request) return;
        actions.joined(code);
        connection = openRoom(code, receive, (message, end = false) => {
          notice = message;
          terminal = end;
          if (message) input.clear();
          updateNotice();
        });
      } catch (error) {
        if (attempt !== request) return;
        notice = error instanceof Error ? error.message : 'Could not open the room.';
        updateNotice();
      } finally { if (attempt === request) create.disabled = join.disabled = false; }
    };
    create.onclick = () => { void submit({ mode }); };
    form.onsubmit = event => {
      event.preventDefault();
      const code = normalizeRoomCode(codeField.value);
      if (code) void submit({ code });
      else { notice = 'Enter a six-character room code.'; updateNotice(); codeField.focus(); }
    };
    if (invite) { codeField.value = invite; void submit({ code: invite }); }
    else create.focus();
  }

  function exitRoom() {
    if (!connection || terminal) { actions.home(); return; }
    leaving = true;
    if (view === 'lobby' || view === 'result') {
      connection.send({ kind: 'leave' });
      actions.home();
    } else {
      connection.send({ kind: 'leave' });
      field<HTMLDialogElement>(root, '[data-online-leave]').close();
      clearInput();
    }
  }
  function showLobby(snapshot: RoomSnapshot) {
    view = 'lobby';
    resultShown = '';
    draftShown = 0;
    menu(MODE_NAMES[snapshot.mode], `<div class="online-invitation"><span>Room code <strong data-code></strong></span>
      <button class="quiet" data-copy>Copy invite</button></div>
      <div class="online-seats">${CHARACTERS.map((name, seat) => `<article class="mode-card">
        <h2>P${seat + 1} · ${name}</h2><p data-seat="${seat}"></p>
      </article>`).join('')}</div>
      <p data-countdown aria-live="polite"></p><div class="online-actions">
      <button class="primary" data-ready>Ready</button><button class="primary" data-start>Start match</button>
      <button class="quiet" data-online-back>Leave room</button></div>`);
    field(root, '[data-code]').textContent = snapshot.code;
    button(root, '[data-online-back]', exitRoom);
    button(root, '[data-copy]', () => {
      const invite = new URL(location.pathname, location.origin);
      invite.searchParams.set('room', snapshot.code);
      if (!navigator.clipboard) { notice = 'Share the room code ' + snapshot.code + '.'; updateNotice(); return; }
      void navigator.clipboard.writeText(invite.href).then(() => {
        notice = 'Invite copied.'; updateNotice();
      }, () => { notice = 'Share the room code ' + snapshot.code + '.'; updateNotice(); });
    });
    button(root, '[data-start]', () => connection?.send({ kind: 'start' }));
    button(root, '[data-ready]', () => {
      if (frame) connection?.send({ kind: 'ready', value: !frame.players[frame.seat]?.ready });
    }).focus();
  }

  function updateLobby(snapshot: RoomSnapshot) {
    for (const seat of SEATS) {
      const player = snapshot.players[seat];
      field(root, `[data-seat="${seat}"]`).textContent = player ?
        player.username + (seat === snapshot.seat ? ' (You)' : '') + ' · ' +
        (!player.connected ? 'Connecting' : player.ready ? 'Ready' : 'Not ready') : 'Waiting for a player';
    }
    const start = field<HTMLButtonElement>(root, '[data-start]');
    start.hidden = snapshot.seat !== 0;
    start.disabled = !snapshot.players.every(player => player?.ready && player.connected) || snapshot.phase !== 'lobby';
    const ready = field<HTMLButtonElement>(root, '[data-ready]');
    ready.textContent = snapshot.players[snapshot.seat]?.ready ? 'Unready' : 'Ready';
    ready.disabled = snapshot.phase === 'starting' || terminal;
  }

  function showArena(snapshot: RoomSnapshot) {
    view = 'arena';
    draftShown = 0;
    const duo = snapshot.mode === 'duo';
    const pane = (seat: SeatIndex) => `<div class="online-pane"><canvas data-canvas="${seat}" width="${duo ? ARENA_WIDTH : ARENA_WIDTH / 2}"
      height="${ARENA_HEIGHT}" aria-label="${duo ? 'Shared Duo arena' : CHARACTERS[seat] + ' arena'}"></canvas></div>`;
    root.innerHTML = `<main class="online-play ${duo ? 'shared-stage' : 'split-stage'}"><header class="online-hud">
      ${CHARACTERS.map((name, seat) => `<section class="online-player"><h2>P${seat + 1} · ${name}${seat === snapshot.seat ? ' <small>You</small>' : ''}</h2>
        <p data-fighter="${seat}"></p><meter data-health="${seat}" min="0" max="100" value="100" aria-label="${name} health"></meter>
        <meter data-dash="${seat}" min="0" max="1" value="1" aria-label="${name} dash ready"></meter></section>`).join('')}
      <div class="online-clock"><strong data-clock></strong><span>${MODE_NAMES[snapshot.mode]}</span></div>
      </header><div class="online-stage" data-online-stage tabindex="0" role="region" aria-label="Online arena">
      ${pane(0)}${duo ? '' : pane(1)}</div>
      <footer class="online-footer"><div data-build class="online-build"></div>
        ${duo ? '<div class="online-xp"><span data-xp-label></span><meter data-xp aria-label="Shared experience" value="0"></meter></div>' : ''}
        <button data-options class="quiet">Match menu</button></footer>
      <p class="online-controls">WASD or arrows to move · Space to dash${duo ? ' · Hold E near a downed teammate to revive' : ''}</p>
      <p data-online-notice role="status" class="online-notice"></p><button data-online-back class="quiet" hidden>Main Menu</button>
      <section data-draft class="online-draft" hidden aria-label="Upgrade draft"></section>
      <dialog data-online-leave class="online-leave"><h2>Match menu</h2><p>The match clock keeps running.</p>
        <button class="primary" data-return>Return to match</button> <button class="quiet" data-leave>Confirm leave</button></dialog>
      </main>`;
    arenas = [field<HTMLCanvasElement>(root, '[data-canvas="0"]').getContext('2d'),
      duo ? null : field<HTMLCanvasElement>(root, '[data-canvas="1"]').getContext('2d')];
    field(root, '[data-online-stage]').onblur = clearInput;
    button(root, '[data-online-back]', actions.home);
    button(root, '[data-options]', showLeave);
    button(root, '[data-leave]', exitRoom);
    button(root, '[data-return]', () => field<HTMLDialogElement>(root, '[data-online-leave]').close());
    field<HTMLDialogElement>(root, '[data-online-leave]').onclose = () => field(root, '[data-online-stage]').focus();
    field(root, '[data-online-stage]').focus();
  }

  function showLeave() {
    const dialog = field<HTMLDialogElement>(root, '[data-online-leave]');
    clearInput();
    if (!dialog.open) dialog.showModal();
  }

  function updateArena(snapshot: RoomSnapshot) {
    if (!snapshot.arenas) return;
    for (const seat of SEATS) {
      const player = snapshot.players[seat]!;
      const run = snapshot.arenas[seat];
      const health = field<HTMLMeterElement>(root, `[data-health="${seat}"]`);
      health.max = run.player.maxHp;
      health.value = run.player.hp;
      field<HTMLMeterElement>(root, `[data-dash="${seat}"]`).value = Math.max(0, Math.min(1,
        1 - (run.player.dashReadyAt - run.tick) / Math.max(1, combatStats(run).dashCooldown)));
      const state = player.state === 'out' ? ' · Spectating' : !player.connected ? ' · Reconnecting' : player.state === 'down' ?
        ' · Downed ' + Math.max(0, Math.ceil((player.downUntil - run.tick) / TICKS_PER_SECOND)) + 's' +
        (player.reviveTicks ? ' · Reviving ' + Math.floor(player.reviveTicks / 1.2) + '%' : '') : '';
      field(root, `[data-fighter="${seat}"]`).textContent = player.username + ' · ' + Math.ceil(run.player.hp) + '/' + run.player.maxHp + ' HP' + state;
    }
    const run = snapshot.arenas[snapshot.seat];
    field(root, '[data-clock]').textContent = time(run.tick);
    const build = run.expansion!.loadout;
    const weapons = build.weapons.map(weapon => `<span class="weapon-slot"><b aria-hidden="true" data-icon="${weapon.id}"
      class="upgrade-icon"></b>${WEAPONS[weapon.id].name} R${weapon.rank}</span>`);
    const generals = GENERAL_IDS.filter(id => build.general[id]).map(id => `<span>${GENERALS[id].name} R${build.general[id]}</span>`);
    const buildView = field(root, '[data-build]');
    const pacts = build.pacts.map(id => `<span class="pact-chip" title="${PACTS[id].downside}">${PACTS[id].name}</span>`);
    const signature = [...weapons, ...generals, ...pacts].join('');
    if (buildView.dataset.cards !== signature) { buildView.innerHTML = signature; buildView.dataset.cards = signature; }
    if (snapshot.mode === 'duo') {
      const xp = field<HTMLMeterElement>(root, '[data-xp]');
      xp.max = xpForLevel(run.level, true);
      xp.value = run.xp;
      field(root, '[data-xp-label]').textContent = 'Shared level ' + run.level;
    }
    updateDraft(snapshot);
  }

  function updateDraft(snapshot: RoomSnapshot) {
    const panel = field(root, '[data-draft]');
    const draft = snapshot.draft;
    if (!draft) {
      if (!panel.hidden) {
        panel.hidden = true;
        if (!field<HTMLDialogElement>(root, '[data-online-leave]').open) field(root, '[data-online-stage]').focus();
      }
      draftShown = 0;
      return;
    }
    panel.hidden = false;
    const offer = draft.offer;
    const offerId = offer?.id ?? -1;
    if (draftShown !== offerId) {
      draftShown = offerId;
      const build = snapshot.arenas![snapshot.seat].expansion!.loadout;
      const list = offer?.options.map((id, i) => {
        let card = describeCard(id, build, offer.replacing);
        const [weapon, branch] = id.split(':') as [WeaponId, 'a' | 'b' | undefined];
        if (snapshot.mode === 'duel') {
          if (id in GENERALS) {
            const general = GENERALS[id as GeneralId];
            card = { name: general.name, category: 'General', description: general.description };
          } else if (weapon in WEAPONS) {
            const info = WEAPONS[weapon];
            card = { name: branch ? info.branches[branch][0] : info.name, category: 'Weapon',
              description: branch ? info.branches[branch][1] : info.description };
          }
        }
        return `<button class="upgrade-card" data-pick="${i}"><kbd>${i + 1}</kbd><small>${card.category}</small>
          <strong>${card.name}</strong><span>${card.description}</span>
          ${'drawback' in card && card.drawback ? '<span class="pact-drawback">Cost · ' + card.drawback + '</span>' : ''}</button>`;
      }) ?? [];
      panel.innerHTML = `<h2>${!offer ? 'Waiting for your teammate' : offer.kind === 'pact' ? 'Choose a Pact' : 'Choose an upgrade'} <small data-draft-time></small></h2>
        <div class="online-draft-cards">${list.join('')}</div><p data-pick-status></p>`;
      const buttons = panel.querySelectorAll<HTMLButtonElement>('[data-pick]');
      buttons.forEach((node, i) => { node.onclick = () => pick(i); });
      if (!field<HTMLDialogElement>(root, '[data-online-leave]').open && !draft.selected) buttons[0]?.focus();
    }
    const locked = draft.selected;
    field(panel, '[data-pick-status]').textContent = locked ? 'Choice locked. Waiting for the other player.' : '';
    panel.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((node, i) => {
      node.disabled = Boolean(locked);
      node.classList.toggle('picked', Boolean(locked && offer?.options[i] === locked));
    });
  }

  function pick(index: number) {
    const draft = frame?.draft;
    const option = draft?.offer?.options[index];
    if (option && draft?.offer && !draft.selected) connection?.send({ kind: 'pick', draftId: draft.offer.id, upgradeId: option });
  }

  function showResult(result: RunResultView, live = false) {
    if (result.status !== 'ready' && result.status !== 'saving') return;
    const summary = result.summary;
    const online = summary.online;
    if (!online) return;
    const key = result.runId + ':' + result.status;
    if (key === resultShown && view === 'result') return;
    resultShown = key;
    view = 'result';
    clearInput();
    if (result.status === 'ready') actions.saved(result.runId);
    menu(title(result), `<p>${MODE_NAMES[online.mode]} · ${time(summary.tick, true)}${online.reason === 'forfeit' ? ' · Forfeit' : ''}</p>
      ${online.mode === 'duo' ? `<p>Team · ${online.team.regularKills} enemies · ${online.team.bossKills} bosses · ${online.team.damageDealt} damage${online.farthestEncounter ? ' · ' + online.farthestEncounter : ''}</p>` : ''}
      <div class="online-seats">${online.players.map((player, index) => `<article class="mode-card"><h2>P${index + 1} · ${player.character}</h2>
        <p data-summary-player="${index}"></p><p>${time(player.survived, true)}${player.stillStanding ? ' · Still standing' : ''}</p>
        <p>${player.stats.regularKills} enemies · ${player.stats.damageDealt} damage${online.mode === 'duo' ? ' · ' + player.revives + ' revives' : ''}</p>
        ${player.build?.damageByWeapon.bell ? `<p>${player.build.damageByWeapon.bell.healed ?? 0} HP restored</p>` : ''}
        ${player.build?.damageByWeapon.ward ? `<p>${player.build.damageByWeapon.ward.absorbed ?? 0} damage blocked</p>` : ''}
        <p>${player.build?.weapons.map(weapon => WEAPONS[weapon.id].name + ' R' + weapon.rank +
          (weapon.branch ? ' (' + WEAPONS[weapon.id].branches[weapon.branch][0] + ')' : '')).join(' · ') ?? ''}</p>
        <p>${player.build ? GENERAL_IDS.filter(id => player.build!.general[id]).map(id => GENERALS[id].name + ' R' +
          player.build!.general[id]).concat(player.build.pacts.map(id => PACTS[id].name)).join(' · ') : ''}</p></article>`).join('')}</div>
      <p role="status">${result.status === 'ready' ? '+' + result.award + ' Star Charms · ' + result.balanceAfter + ' balance' : 'Saving result…'}</p>
      <div class="online-actions"><button class="primary" data-again>Play again</button><button class="quiet" data-online-back>Main Menu</button></div>`);
    online.players.forEach((player, index) => { field(root, `[data-summary-player="${index}"]`).textContent = player.username; });
    const hostCanRematch = live && frame?.players.every(player => player?.connected);
    const host = frame?.seat === 0;
    const again = button(root, '[data-again]', () => {
      if (hostCanRematch && host) connection?.send({ kind: 'rematch' });
      else actions.openMode(online.mode);
    });
    again.disabled = Boolean(hostCanRematch && (!host || result.status !== 'ready'));
    if (hostCanRematch && !host) again.textContent = 'Host can start a rematch';
    button(root, '[data-online-back]', () => { if (live) exitRoom(); else actions.home(); }).focus();
  }

  function receive(snapshot: RoomSnapshot) {
    lastServerUpdate = performance.now();
    if (frame?.arenas && snapshot.arenas && frame.arenas[0].tick !== snapshot.arenas[0].tick) {
      for (const seat of SEATS) {
        const previous = frame.arenas[seat].player;
        const now = snapshot.arenas[seat];
        walk[seat] = previous.x !== now.player.x || previous.y !== now.player.y ? walk[seat] ?? now.tick : null;
      }
    }
    frame = snapshot;
    if (snapshot.phase === 'result' && snapshot.result) { showResult(snapshot.result, true); return; }
    if (snapshot.phase === 'lobby' || snapshot.phase === 'countdown' || snapshot.phase === 'starting') {
      if (view !== 'lobby') { actions.joined(snapshot.code); showLobby(snapshot); }
      updateLobby(snapshot);
    } else if (snapshot.arenas) {
      if (leaving && snapshot.players[snapshot.seat]?.state === 'out') { actions.home(); return; }
      if (view !== 'arena') showArena(snapshot);
      updateArena(snapshot);
    }
  }

  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', clearInput);
  window.addEventListener('keydown', event => {
    if (view !== 'arena' || !frame || isEditable(event.target) || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (field<HTMLDialogElement>(root, '[data-online-leave]').open) return;
    if (event.key === 'Escape') { event.preventDefault(); showLeave(); }
    if (frame.draft && /^[1-4]$/.test(event.key)) { event.preventDefault(); pick(Number(event.key) - 1); }
  });

  return {
    close, showConnect, showResult,
    animate(now: number) {
      if (!frame) return;
      const remaining = (end: number) => Math.max(0, Math.ceil((end - frame!.serverTime - now + lastServerUpdate) / 1000));
      if (view === 'lobby') {
        field(root, '[data-countdown]').textContent = frame.phase === 'starting' ? 'Opening the stage…' :
          frame.phase === 'countdown' ? 'Starting in ' + remaining(frame.countdownEndsAt) : 'Both players must be ready.';
      }
      if (view !== 'arena' || !frame.arenas) return;
      if (frame.draft) {
        const counter = root.querySelector('[data-draft-time]');
        if (counter) counter.textContent = remaining(frame.draft.endsAt) + 's';
      }
      if (!document.hidden && connection?.ready() && frame.phase === 'play' && now - lastInput >= 32) {
        lastInput = now;
        const controls = inArena() ? { ...input.consume(), revive: input.reviveHeld() } : neutralInput;
        connection.send({ kind: 'input', ...controls });
      }
      const [first, second] = frame.arenas;
      if (arenas[0]) renderRun(arenas[0], first, walk[0], { primary: frame.players[0] ?? undefined,
        partner: frame.mode === 'duo' ? { frame: second, seat: 1, walk: walk[1], ...frame.players[1] } : undefined });
      if (arenas[1]) renderRun(arenas[1], second, walk[1], { seat: 1, mirrored: true, primary: frame.players[1] ?? undefined });
    },
  };
}
