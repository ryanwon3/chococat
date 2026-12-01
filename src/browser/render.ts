import type { RunFrame } from '../shared/saved-solo';
import {
  ARENA_HEIGHT, ARENA_WIDTH, KEEPER_GAP_SIZE, KEEPER_SLOTS, KEEPER_TICK,
  TAU, TICKS_PER_SECOND,
} from '../game/config';
import { expandedOrbitPosition } from '../game/expanded-weapons';
import { MAJOR_NAMES } from '../game/expansion';
import { orbitPosition } from '../game/combat';
import type { Enemy, Keeper, Projectile } from '../game/types';
import { combatStats } from '../game/upgrades';
import { arenaAvatarPose, drawAvatar, PLAYER_AVATAR, reducedMotion } from './avatar';

type Canvas = CanvasRenderingContext2D;
let backdrop: HTMLCanvasElement | undefined;

function circle(ctx: Canvas, x: number, y: number, radius: number, fill: string, stroke?: string) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function polygon(ctx: Canvas, points: number[], fill: string, stroke?: string) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawBackdrop(ctx: Canvas) {
  const gradient = ctx.createRadialGradient(480, 295, 36, 480, 320, 555);
  gradient.addColorStop(0, '#303452');
  gradient.addColorStop(1, '#1a1e37');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
  for (let y = 0; y < ARENA_HEIGHT; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? '#a9b6fa06' : '#03050b15';
    ctx.fillRect(0, y, ARENA_WIDTH, 32);
    ctx.fillStyle = '#14172b55';
    ctx.fillRect(0, y, ARENA_WIDTH, 1);
    for (let x = (y * 3) % 132; x < ARENA_WIDTH; x += 132) ctx.fillRect(x, y, 1, 32);
  }
  const constellations = [
    [72, 164, 128, 124, 188, 147, 228, 111, 245, 155],
    [705, 192, 783, 159, 848, 178, 894, 120],
    [70, 455, 123, 494, 192, 479, 239, 517],
    [727, 498, 776, 479, 826, 516, 884, 465],
  ];
  for (const stars of constellations) {
    ctx.strokeStyle = '#a9b6fa32';
    ctx.beginPath();
    ctx.moveTo(stars[0], stars[1]);
    for (let i = 2; i < stars.length; i += 2) ctx.lineTo(stars[i], stars[i + 1]);
    ctx.stroke();
    for (let i = 0; i < stars.length; i += 2) circle(ctx, stars[i], stars[i + 1], 2, '#c2cbff68');
  }

  ctx.save();
  ctx.translate(480, 320);
  for (const radius of [88, 113, 136, 185]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.strokeStyle = radius === 136 ? '#cfa97158' : '#cfa97132';
    ctx.stroke();
  }
  for (let slot = 0; slot < 32; slot++) {
    ctx.rotate(TAU / 32);
    ctx.fillStyle = '#cfa97155';
    ctx.fillRect(135, -0.5, slot % 4 === 0 ? 13 : 5, 1);
  }
  for (let direction = 0; direction < 4; direction++) {
    polygon(ctx, [0, -104, 13, -15, 0, 0], '#efc17b32');
    polygon(ctx, [0, -104, -13, -15, 0, 0], '#efc17b18');
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();

  ctx.strokeStyle = '#d0a56b7a';
  ctx.lineWidth = 2;
  ctx.strokeRect(7, 7, ARENA_WIDTH - 14, ARENA_HEIGHT - 14);
  ctx.strokeStyle = '#d0a56b26';
  ctx.lineWidth = 1;
  ctx.strokeRect(13, 13, ARENA_WIDTH - 26, ARENA_HEIGHT - 26);
  for (const x of [30, ARENA_WIDTH - 30]) {
    for (const y of [30, ARENA_HEIGHT - 30]) {
      polygon(ctx, [x, y - 8, x + 8, y, x, y + 8, x - 8, y], '#dabb7e88');
    }
  }
}

function beetleWarning(ctx: Canvas, enemy: Enemy) {
  const { x, y, attack } = enemy;
  if (attack?.kind !== 'beetleWindup') return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(attack.dy, attack.dx));
  ctx.fillStyle = '#ff657744';
  ctx.fillRect(0, -15, 260, 30);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ff97a1';
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(0, -15, 260, 30);
  ctx.setLineDash([]);
  for (let pos = 38; pos <= 240; pos += 38) {
    ctx.beginPath();
    ctx.moveTo(pos - 6, -5);
    ctx.lineTo(pos, 0);
    ctx.lineTo(pos - 6, 5);
    ctx.stroke();
  }
  ctx.restore();
}

function keeperWarning(ctx: Canvas, keeper: Keeper) {
  if (!keeper.cue) return;
  const { x, y } = keeper;
  ctx.save();
  ctx.lineWidth = 2;
  if (keeper.cue === 'gap') {
    const slot = TAU / KEEPER_SLOTS;
    const start = (keeper.gap - 0.5) * slot;
    const end = start + KEEPER_GAP_SIZE * slot;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, 152, start, end);
    ctx.closePath();
    ctx.fillStyle = '#9af5d34d';
    ctx.fill();
    ctx.strokeStyle = '#a9f9e1';
    ctx.setLineDash([6, 5]);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#ffbc81';
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(x, y, 62, 0, TAU);
    ctx.stroke();
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffddaf';
    ctx.fillText('ROTATION REVERSING', x, y - 73);
  }
  ctx.restore();
}

function drawKeeper(ctx: Canvas, keeper: Keeper, tick: number) {
  const { x, y } = keeper;
  circle(ctx, x, y, 38, '#171830', '#e2b676');
  circle(ctx, x, y, 31, '#725580', '#be93ae');
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(reducedMotion.matches ? 0 : tick * 0.015 * keeper.direction);
  for (let i = 0; i < 6; i++) {
    circle(ctx, 34, 0, 4, '#ffe3a3', '#382c4d');
    ctx.rotate(TAU / 6);
  }
  ctx.restore();
  circle(ctx, x, y, 19, '#29213f', '#ffd282');
  polygon(ctx, [x, y - 15, x + 6, y - 5, x + 15, y, x + 6, y + 5,
    x, y + 15, x - 6, y + 5, x - 15, y, x - 6, y - 5], '#fff0b3');
}

function drawEnemy(ctx: Canvas, enemy: Enemy, tick: number) {
  const { x, y } = enemy;
  if (enemy.kind === 'mite') {
    polygon(ctx, [x - 9, y + 4, x - 8, y - 6, x - 1, y - 10, x + 6, y - 7,
      x + 10, y + 3, x + 4, y + 8, x - 5, y + 8], '#261b38', '#bc8eda');
    circle(ctx, x - 3, y - 1, 1.7, '#ffd6a2');
    circle(ctx, x + 3, y - 1, 1.7, '#ffd6a2');
  } else if (enemy.kind === 'beetle') {
    circle(ctx, x, y, 13, '#ad684f', '#ffe0ac');
    circle(ctx, x, y, 8, '#4c304b', '#e4a96a');
    polygon(ctx, [x - 4, y - 2, x + 5, y - 2, x + 1, y + 4], '#ffcb82');
  } else if (enemy.kind === 'moth') {
    if (enemy.attack) circle(ctx, x, y, 21, '#ff657744', '#ffa5a9');
    polygon(ctx, [x, y + 7, x - 15, y - 7, x - 11, y - 11, x, y - 3,
      x + 11, y - 11, x + 15, y - 7], '#a477ba', '#ffd3ff');
    circle(ctx, x, y + 2, 5, enemy.attack ? '#ffb7a2' : '#ffe2a9', '#3a2849');
  } else {
    const palette = { spider: '#a68be1', owl: '#c9c3ff', guard: '#d99d56', warden: '#62d8be',
      bud: '#a77bc4', droplet: '#a77bc4', skater: '#e68abf' };
    const color = palette[enemy.kind];
    const radius = enemy.radius;
    if (enemy.kind === 'guard' && enemy.front && (enemy.exposedUntil ?? 0) <= tick) {
      const angle = Math.atan2(enemy.front.y, enemy.front.x);
      ctx.beginPath();
      ctx.arc(x, y, radius + 6, angle - 1, angle + 1);
      ctx.strokeStyle = '#ffe8ab';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    const sides = enemy.kind === 'owl' || enemy.kind === 'skater' ? 4 : enemy.kind === 'spider' ? 8 : 6;
    const points: number[] = [];
    for (let i = 0; i < sides; i++) {
      const angle = -Math.PI / 2 + TAU * i / sides;
      points.push(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    }
    ctx.lineWidth = 2;
    ctx.globalAlpha = enemy.kind === 'droplet' && tick < enemy.nextAction ? .48 : 1;
    polygon(ctx, points, '#352644', color);
    circle(ctx, x, y, Math.max(2, radius * .28), color);
    ctx.globalAlpha = 1;
  }
  if ((enemy.chilledUntil ?? 0) > tick || (enemy.rootedUntil ?? 0) > tick) {
    circle(ctx, x, y, enemy.radius + 3, '#72d8ff25', '#9de9ff');
  }
  if ((enemy.mark?.until ?? 0) > tick) circle(ctx, x, y - enemy.radius - 7, 3, '#fff5a0');
}

function drawShot(ctx: Canvas, shot: Projectile) {
  const { x, y, vx, vy } = shot;
  if (!shot.friendly) {
    ctx.lineWidth = 2;
    circle(ctx, x, y, 5.5, '#ff6577', '#301622');
    circle(ctx, x, y, 2, '#ffe1d5');
    return;
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = shot.source === 'prism' ? '#dfa6ff' : '#ffc76a';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - vx * 0.023, y - vy * 0.023);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.lineCap = 'butt';
  circle(ctx, x, y, shot.source === 'prism' ? shot.radius : 2, '#fff2cc');
}

function drawPlayer(ctx: Canvas, run: RunFrame, walkStartedAt: number | null) {
  const { x, y, dashUntil, dashDirection, immuneUntil } = run.player;
  if (run.tick < dashUntil && !reducedMotion.matches) {
    circle(ctx, x - dashDirection.x * 16, y - dashDirection.y * 16, 14, '#82b7f056');
  }
  ctx.lineWidth = 2;
  circle(ctx, x, y, 15, '#182333', '#90c7ff');
  if (run.tick < immuneUntil && !reducedMotion.matches) circle(ctx, x, y, 18, '#f8b5c922', '#ffc6cc');
  const pose = arenaAvatarPose(run.tick, walkStartedAt, immuneUntil);
  if (!drawAvatar(ctx, PLAYER_AVATAR[1], pose, x, y, 42)) {
    ctx.lineWidth = 1;
    polygon(ctx, [x - 10, y - 3, x - 8, y - 12, x - 2, y - 6, x + 2, y - 6,
      x + 8, y - 12, x + 10, y - 3, x + 10, y + 5, x + 5, y + 9, x - 5, y + 9, x - 10, y + 5],
      '#201b2c', '#a0add0');
    circle(ctx, x - 4, y, 2.1, '#fff2d4');
    circle(ctx, x + 4, y, 2.1, '#fff2d4');
    circle(ctx, x, y + 3, 1.4, '#be8662');
    ctx.fillStyle = '#75b6f7';
    ctx.fillRect(x - 6, y + 7, 12, 2);
  }
  ctx.fillStyle = '#e7f1ff';
  ctx.font = 'bold 11px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('P1', x, y > ARENA_HEIGHT - 35 ? y - 21 : y + 29);
}

function warningLine(ctx: Canvas, x: number, y: number, angle: number, length: number, active: boolean, width: number) {
  ctx.save();
  ctx.strokeStyle = active ? '#ff778caa' : '#ff9b82bd';
  ctx.lineWidth = active ? width : 2;
  if (!active) ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
  ctx.stroke();
  ctx.restore();
}

function drawHazards(ctx: Canvas, run: RunFrame) {
  const expansion = run.expansion;
  if (!expansion) return;
  const { tick } = run;
  const { encounter, areas, flashes } = expansion;
  for (const cue of encounter?.cues ?? []) {
    const active = tick >= cue.starts;
    if (cue.kind === 'beam' && !active) {
      warningLine(ctx, cue.from.x, cue.from.y, cue.angle, 1100, false, 1);
      warningLine(ctx, cue.from.x, cue.from.y, cue.angle + 1.6, 1100, false, 1);
    }
    const angle = cue.angle + (cue.kind === 'beam' && active ? 1.6 * (tick - cue.starts) / (cue.ends - cue.starts) : 0);
    const length = cue.kind === 'thread' ? 298 : cue.kind === 'charge' ? 305 : cue.kind === 'beam' ? 1100 : 135;
    warningLine(ctx, cue.from.x, cue.from.y, angle, length, active && cue.kind !== 'volley', cue.kind === 'beam' ? 31 : 19);
  }
  for (const enemy of run.enemies) {
    const attack = enemy.attack;
    if (attack?.kind === 'webWindup' && attack.target) circle(ctx, attack.target.x, attack.target.y, 40, '#fa789348', '#ffa5a9');
    if (attack?.kind === 'guardWindup') circle(ctx, enemy.x, enemy.y, 58, '#fa789337', '#ffa5a9');
    if (attack?.kind === 'owlWindup' || attack?.kind === 'skaterWindup') {
      warningLine(ctx, enemy.x, enemy.y, Math.atan2(attack.dy, attack.dx), attack.kind === 'owlWindup' ? 360 : 108, false, 3);
    }
    if (enemy.wardTargets?.length) {
      ctx.strokeStyle = '#62d8be80';
      ctx.lineWidth = 2;
      for (const targetId of enemy.wardTargets) {
        const target = run.enemies.find(candidate => candidate.id === targetId);
        if (!target) continue;
        ctx.beginPath(); ctx.moveTo(enemy.x, enemy.y); ctx.lineTo(target.x, target.y); ctx.stroke();
      }
    }
  }
  for (const area of areas) {
    if (!area.radius) continue;
    const live = tick >= area.start;
    if (area.kind === 'mine') {
      circle(ctx, area.x, area.y, 13, live ? '#6c3f86' : '#352649', '#efabff');
      circle(ctx, area.x, area.y, 4, live ? '#f5b9ff' : '#8f71a9');
    } else {
      const color = area.kind === 'web' ? '#e8afd8' : area.kind === 'ring' ? '#83dbfa'
        : area.kind === 'ink' ? '#b780eb' : '#ffd483';
      const radius = area.kind === 'ring' ? area.radius * Math.max(.03, (tick - area.start + 1) / (area.end - area.start)) : area.radius;
      circle(ctx, area.x, area.y, radius, color + (live ? '23' : '12'), color + '92');
    }
  }
  for (const effect of flashes) {
    const color = effect.kind === 'frost' ? '#8ce3ff' : effect.kind === 'moth' ? '#c5a3ff' : '#ffdb8f';
    if (effect.kind === 'fork' && effect.angle !== undefined) {
      ctx.beginPath(); ctx.moveTo(effect.x, effect.y);
      ctx.arc(effect.x, effect.y, effect.radius, effect.angle - .9, effect.angle + .9); ctx.closePath();
      ctx.fillStyle = color + '26'; ctx.fill(); ctx.strokeStyle = color; ctx.stroke();
    } else circle(ctx, effect.x, effect.y, effect.radius, color + '26', color + 'a0');
  }
}

function drawEncounter(ctx: Canvas, run: RunFrame) {
  const encounter = run.expansion?.encounter;
  if (!encounter) return;
  const palette = { crab: '#ffbc7e', keeper: '#ffe1a7', astronomer: '#f6b4e9',
    telescope: '#a5e7ff', twins: '#fbb775', moon: '#d9bcff' };
  const color = palette[encounter.kind];
  for (const part of encounter.parts) {
    const { x, y, radius } = part;
    const active = part.exposedUntil > run.tick;
    const sides = part.role === 'anchor' ? 4 : encounter.kind === 'crab' ? 6 : encounter.kind === 'telescope' ? 4 : 12;
    const shape: number[] = [];
    for (let i = 0; i < sides; i++) {
      const angle = -Math.PI * .5 + TAU * i / sides;
      shape.push(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    }
    polygon(ctx, shape, active ? '#846281' : '#34284d', color);
    circle(ctx, x, y, radius * .42, color, '#392744');
    if (active) circle(ctx, x, y, radius + 6, '#50eac229', '#aefbdf');
  }
  if (run.tick - encounter.start < 120) {
    ctx.fillStyle = '#171930ed';
    ctx.fillRect(326, 51, 308, 32);
    ctx.fillStyle = color;
    ctx.font = 'bold 15px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(MAJOR_NAMES[encounter.kind].toUpperCase(), 480, 72);
  }
}

export function renderRun(ctx: Canvas, run: RunFrame, walkStartedAt: number | null) {
  if (!backdrop) {
    backdrop = document.createElement('canvas');
    backdrop.width = ARENA_WIDTH;
    backdrop.height = ARENA_HEIGHT;
    drawBackdrop(backdrop.getContext('2d')!);
  }
  ctx.drawImage(backdrop, 0, 0);
  if (run.keeper) keeperWarning(ctx, run.keeper);
  for (const enemy of run.enemies) beetleWarning(ctx, enemy);
  drawHazards(ctx, run);
  ctx.lineWidth = 1;
  for (const pickup of run.pickups) {
    const { x, y } = pickup;
    if (pickup.kind === 'xp') {
      polygon(ctx, [x, y - 6, x + 5, y, x, y + 6, x - 5, y], '#c29aff', '#38264f');
    } else {
      ctx.beginPath();
      ctx.moveTo(x, y + 6);
      ctx.bezierCurveTo(x - 16, y - 4, x - 5, y - 13, x, y - 5);
      ctx.bezierCurveTo(x + 5, y - 13, x + 16, y - 4, x, y + 6);
      ctx.fillStyle = '#9df0c4';
      ctx.fill();
      ctx.strokeStyle = '#244841';
      ctx.stroke();
    }
  }
  for (const enemy of run.enemies) drawEnemy(ctx, enemy, run.tick);
  if (run.keeper) drawKeeper(ctx, run.keeper, run.tick);
  drawEncounter(ctx, run);
  for (const shot of run.projectiles) drawShot(ctx, shot);
  const { orbitCount } = combatStats(run);
  for (let index = 0; index < orbitCount; index++) {
    const lantern = run.expansion?.loadout.weapons.find(weapon => weapon.id === 'orbit');
    const { x, y } = lantern ? expandedOrbitPosition(run.player, run.tick, lantern.branch, index) : orbitPosition(run, index);
    circle(ctx, x, y, 8, '#ffc76a', '#5c3d4a');
    circle(ctx, x, y, 4, '#fff2b2');
  }
  drawPlayer(ctx, run, walkStartedAt);
  if (!run.expansion && run.keeper && run.tick < KEEPER_TICK + 2 * TICKS_PER_SECOND) {
    ctx.fillStyle = '#171930ed';
    ctx.fillRect(333, 51, 294, 32);
    ctx.fillStyle = '#ffe2a4';
    ctx.font = 'bold 15px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('THE ORRERY KEEPER AWAKENS', 480, 72);
  }
}
