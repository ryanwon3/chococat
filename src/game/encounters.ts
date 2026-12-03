import { ARENA_HEIGHT, TAU, TICKS_PER_SECOND, scaledHp } from './config';
import { arenaWidth, liveClosest } from './arena';
import { clamp, emitProjectile, hitPlayers, overlaps, unit } from './combat';
import { MAJOR_NAMES, type MajorCue, type MajorEncounter, type MajorKind, type MajorPart } from './expansion';
import { creditWeaponKill } from './expanded-weapons';
import { enterKeeper, updateKeeper } from './keeper';
import type { Point, RunState } from './types';

export const ENCOUNTERS: readonly { at: number; kind: MajorKind }[] = [
  { at: 4500, kind: 'crab' }, { at: 9000, kind: 'keeper' }, { at: 13200, kind: 'astronomer' },
  { at: 18000, kind: 'telescope' }, { at: 22200, kind: 'twins' }, { at: 27000, kind: 'moon' },
];
const cycleLength = ENCOUNTERS.at(-1)!.at;
function part(run: RunState, encounter: MajorEncounter, role: MajorPart['role'], x: number, y: number,
  hp: number, radius: number, nextAttack: number) {
  const target: MajorPart = { id: run.nextEnemyId++, role, index: encounter.parts.length, x, y, hp, maxHp: hp,
    radius, orbitHitAt: [-Infinity, -Infinity], exposedUntil: 0, nextAttack };
  encounter.parts.push(target);
  return target;
}

function stagePosition(run: RunState) {
  const width = arenaWidth(run);
  if (run.mode === 'duel') return { x: width / 2, y: ARENA_HEIGHT / 2 - 145 };
  const center = { x: width / 2, y: ARENA_HEIGHT / 2 };
  const player = liveClosest(run, center);
  return { x: clamp(player.x + (player.x < center.x ? 200 : -200), 100, width - 100),
    y: clamp(player.y + (player.y < center.y ? 75 : -75), 100, ARENA_HEIGHT - 100) };
}

export function enterEncounter(run: RunState, kind: MajorKind) {
  const expansion = run.expansion!;
  run.enemies = [];
  run.projectiles = run.projectiles.filter(shot => shot.friendly);
  run.hostileCount = 0;
  expansion.areas = expansion.areas.filter(area => area.kind !== 'web');
  const encounter: MajorEncounter = { kind, start: run.tick, parts: [], cues: [], recoveryUntil: 0, split: false, cycle: 0 };
  expansion.encounter = encounter;
  expansion.farthestEncounter = MAJOR_NAMES[kind];
  if (kind === 'keeper') { enterKeeper(run); return; }
  const pos = stagePosition(run);
  const hp = (base: number) => scaledHp(base, run.tick, run.mode === 'duo' ? 1.35 : 1);
  switch (kind) {
    case 'crab': part(run, encounter, 'body', pos.x, pos.y, hp(210), 23, run.tick + 45); break;
    case 'astronomer': part(run, encounter, 'body', pos.x, pos.y, hp(255), 22, run.tick + 45); break;
    case 'telescope': part(run, encounter, 'body', pos.x, pos.y, hp(500), 34, run.tick + 50); break;
    case 'twins':
      part(run, encounter, 'half', pos.x - 57, pos.y, hp(155), 20, run.tick + 35);
      part(run, encounter, 'half', pos.x + 57, pos.y, hp(155), 20, run.tick + 103);
      break;
    case 'moon': part(run, encounter, 'body', pos.x, pos.y, hp(665), 42, run.tick + 55); break;
  }
}

export function scheduleEncounter(run: RunState) {
  const expansion = run.expansion!;
  const slot = expansion.nextMajor;
  const next = ENCOUNTERS[run.mode ? slot % ENCOUNTERS.length : slot];
  const offset = run.mode ? Math.floor(slot / ENCOUNTERS.length) * cycleLength : 0;
  if (!next || run.tick < next.at + offset || (expansion.encounter && run.mode !== 'duel')) return;
  if (run.mode === 'duel') run.keeper = null;
  expansion.nextMajor++;
  enterEncounter(run, next.kind);
}

function direction(from: Point, to: Point) {
  const aim = unit(to.x - from.x, to.y - from.y);
  return aim.x || aim.y ? aim : { x: 1, y: 0 };
}

function moveBody(run: RunState, body: MajorPart, vector: Point, speed: number) {
  const step = speed / TICKS_PER_SECOND;
  body.x = clamp(body.x + vector.x * step, body.radius, arenaWidth(run) - body.radius);
  body.y = clamp(body.y + vector.y * step, body.radius, ARENA_HEIGHT - body.radius);
}

function addCue(run: RunState, encounter: MajorEncounter, kind: MajorCue['kind'], from: Point,
  angle: number, warning: number, duration: number, owner?: number) {
  const starts = run.tick + warning;
  const cue = { kind, from: { x: from.x, y: from.y }, angle, starts, ends: starts + duration, fired: false, owner };
  encounter.cues.push(cue);
  return cue;
}

function fan(run: RunState, at: Point, angle: number, count: number, speed: number, damage: number, spread = .23) {
  for (let index = 0; index < count; index++) {
    const offset = angle + (index - (count - 1) / 2) * spread;
    emitProjectile(run, false, at.x, at.y, Math.cos(offset) * speed, Math.sin(offset) * speed, 5, damage);
  }
}

function nearSegment(point: Point, start: Point, dx: number, dy: number, length: number, radius: number) {
  const x = point.x - start.x;
  const y = point.y - start.y;
  const along = x * dx + y * dy;
  return along >= -radius && along <= length + radius && Math.abs(x * dy - y * dx) < radius;
}

function crab(run: RunState, encounter: MajorEncounter, body: MajorPart) {
  const player = liveClosest(run, body);
  const cue = encounter.cues[0];
  if (cue) {
    if (run.tick >= cue.starts && run.tick < cue.ends) {
      moveBody(run, body, { x: Math.cos(cue.angle), y: Math.sin(cue.angle) }, 305);
      hitPlayers(run, target => overlaps(body, target, body.radius + 12), 17);
    }
    if (run.tick === cue.ends) {
      body.exposedUntil = run.tick + 84;
      body.nextAttack = body.exposedUntil + 24;
    }
    return;
  }
  if (run.tick >= body.nextAttack) {
    const aim = direction(body, player);
    addCue(run, encounter, 'charge', body, Math.atan2(aim.y, aim.x), 40, 60);
  } else if (run.tick >= body.exposedUntil && !overlaps(body, player, 185)) {
    moveBody(run, body, direction(body, player), 87);
  }
}

function astronomer(run: RunState, encounter: MajorEncounter, body: MajorPart) {
  const player = liveClosest(run, body);
  const anchors = encounter.parts.filter(target => target.role === 'anchor' && target.hp > 0);
  if (anchors.length && !encounter.cues.some(cue => cue.kind === 'thread')) {
    encounter.parts = [body];
    anchors.length = 0;
  }
  if (anchors.length === 2) {
    const [first, second] = anchors;
    const aim = direction(first, second);
    const length = Math.hypot(second.x - first.x, second.y - first.y);
    const hazard = encounter.cues.find(cue => cue.kind === 'thread');
    if (hazard && run.tick >= hazard.starts) hitPlayers(run, target => nearSegment(target, first, aim.x, aim.y, length, 18), 12);
  }
  if (run.tick >= encounter.recoveryUntil && run.tick >= body.nextAttack) {
    if (!anchors.length) {
      const y = clamp(player.y, 87, ARENA_HEIGHT - 87);
      const x = clamp(player.x, 178, arenaWidth(run) - 178);
      part(run, encounter, 'anchor', x - 142, y - 45, 40, 14, 0);
      part(run, encounter, 'anchor', x + 142, y + 45, 40, 14, 0);
      addCue(run, encounter, 'thread', { x: x - 142, y: y - 45 }, Math.atan2(90, 284), 45, 660);
    }
    const aim = direction(body, player);
    addCue(run, encounter, 'volley', body, Math.atan2(aim.y, aim.x), 27, 5, body.id);
    body.nextAttack = run.tick + 141;
  }
  if (run.tick >= encounter.recoveryUntil && !overlaps(body, player, 200)) {
    moveBody(run, body, direction(body, player), 54);
  }
}

function telescope(run: RunState, encounter: MajorEncounter, body: MajorPart) {
  const player = liveClosest(run, body);
  const cue = encounter.cues[0];
  if (cue) {
    if (run.tick >= cue.starts && run.tick < cue.ends) {
      const angle = cue.angle + 1.6 * (run.tick - cue.starts) / (cue.ends - cue.starts);
      hitPlayers(run, target => nearSegment(target, cue.from, Math.cos(angle), Math.sin(angle), 1100, 19), 22);
    }
    if (run.tick === cue.ends) {
      body.exposedUntil = run.tick + 120;
      body.nextAttack = body.exposedUntil;
      if (body.hp <= body.maxHp / 2) fan(run, body, cue.angle, 4, 112, 12, Math.PI / 2);
    }
    return;
  }
  if (run.tick >= body.nextAttack) {
    const aim = direction(body, player);
    addCue(run, encounter, 'beam', body, Math.atan2(aim.y, aim.x) - .8, 60, 84);
  } else if (run.tick >= body.exposedUntil && !overlaps(body, player, 253)) {
    moveBody(run, body, direction(body, player), 73);
  }
}

function moonAndLanterns(run: RunState, encounter: MajorEncounter) {
  const lunar = encounter.kind === 'moon';
  const parts = encounter.parts.filter(body => body.hp > 0);
  for (const body of parts) {
    const player = liveClosest(run, body);
    const aim = direction(body, player);
    const distance = Math.hypot(body.x - player.x, body.y - player.y);
    const radial = distance > 213 ? 1 : distance < 150 ? -.85 : 0;
    const orbit = body.index % 2 ? -1 : 1;
    moveBody(run, body, unit(radial * aim.x - orbit * .64 * aim.y, radial * aim.y + orbit * .64 * aim.x), lunar ? 81 : 70);
    if (run.tick < body.nextAttack) continue;
    const faster = parts.length === 1 && !lunar;
    const delay = faster ? 25 : 32;
    const angle = Math.atan2(aim.y, aim.x) + (lunar && !encounter.split ? (encounter.cycle++ % 2 ? -.19 : .19) : 0);
    addCue(run, encounter, 'volley', body, angle, delay, 5, body.id);
    body.nextAttack = run.tick + (lunar ? encounter.split ? 144 : 108 : faster ? 96 : 134);
  }
}

export function updateEncounter(run: RunState) {
  const encounter = run.expansion!.encounter;
  if (!encounter) return;
  if (encounter.kind === 'keeper') { updateKeeper(run); return; }
  const body = encounter.parts[0];
  if (encounter.kind === 'crab' && body.hp > 0) crab(run, encounter, body);
  if (encounter.kind === 'astronomer' && body.hp > 0) astronomer(run, encounter, body);
  if (encounter.kind === 'telescope' && body.hp > 0) telescope(run, encounter, body);
  if (encounter.kind === 'twins' || encounter.kind === 'moon') moonAndLanterns(run, encounter);
  for (const cue of encounter.cues) {
    if (cue.owner !== undefined && !encounter.parts.some(part => part.id === cue.owner && part.hp > 0)) continue;
    if (cue.kind !== 'volley' || cue.fired || run.tick < cue.starts) continue;
    cue.fired = true;
    const moon = encounter.kind === 'moon';
    fan(run, cue.from, cue.angle, moon ? (encounter.split ? 4 : 5) : 3, moon ? 183 : 166, moon ? 16 : 10);
  }
  encounter.cues = encounter.cues.filter(cue => cue.ends > run.tick);
}

export function resolveEncounter(run: RunState): boolean {
  const expansion = run.expansion!;
  const encounter = expansion.encounter;
  if (!encounter) return false;
  const { kind, parts } = encounter;
  if (kind === 'keeper') {
    if (run.keeper) return false;
    expansion.encounter = null;
    return false;
  }
  const body = parts[0];
  if (kind === 'moon' && !encounter.split && body.hp <= body.maxHp / 2) {
    const remaining = Math.max(2, Math.ceil(body.hp));
    const first = Math.ceil(remaining / 2);
    const { x, y } = body;
    encounter.parts = [];
    part(run, encounter, 'half', clamp(x - 46, 25, arenaWidth(run) - 25), y, first, 25, run.tick + 30);
    part(run, encounter, 'half', clamp(x + 46, 25, arenaWidth(run) - 25), y, remaining - first, 25, run.tick + 102);
    encounter.split = true;
    encounter.cues = [];
    return false;
  }
  if (kind === 'astronomer' && parts.some(target => target.role === 'anchor' && target.hp <= 0)) {
    encounter.parts = [body];
    encounter.cues = [];
    encounter.recoveryUntil = body.exposedUntil = run.tick + 114;
    body.nextAttack = run.tick + 180;
  }
  if (kind === 'twins' || kind === 'moon') {
    for (const target of encounter.parts) if (target.hp <= 0) creditWeaponKill(run, target);
    encounter.parts = encounter.parts.filter(target => target.hp > 0);
    encounter.cues = encounter.cues.filter(cue => cue.owner === undefined || encounter.parts.some(part => part.id === cue.owner));
    if (encounter.parts.length) return false;
  } else {
    if (body.hp > 0) return false;
    creditWeaponKill(run, body);
  }
  expansion.encounter = null;
  if (kind === 'crab' || kind === 'astronomer' || kind === 'twins') {
    expansion.minibossKills++;
    if (run.mode !== 'duel') {
      expansion.pactDue = true;
      if (run.partner && run.partner.player.hp > 0) run.partner.expansion!.pactDue = true;
      const player = liveClosest(run, body);
      run.pickups.push({ kind: 'xp', x: player.x, y: player.y, value: 20, expiresAt: Infinity });
    }
  } else run.stats.bossKills++;
  return kind === 'moon';
}
