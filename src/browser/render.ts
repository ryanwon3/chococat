import type { RunFrame } from '../shared/saved-solo';
import {
  ARENA_HEIGHT, ARENA_WIDTH, KEEPER_GAP_SIZE, KEEPER_SLOTS, KEEPER_TICK,
  TAU, TICKS_PER_SECOND,
} from '../game/config';
import { expandedOrbitPosition } from '../game/expanded-weapons';
import { MAJOR_NAMES } from '../game/expansion';
import { orbitPosition } from '../game/combat';
import type { Enemy, Keeper } from '../game/types';
import { combatStats } from '../game/upgrades';
import { arenaAvatarPose, drawAvatar, PLAYER_AVATAR, reducedMotion } from './avatar';
import {
  drawFoldedBoss, drawFoldedEnemy, drawPaperLantern, drawPaperMine, drawPaperMoth,
  drawPaperShot, drawPaperStage, drawPaperStamp,
} from './paper-theatre';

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
  drawFoldedBoss(ctx, 'keeper', 'body', 0, x, y, keeper.radius);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(reducedMotion.matches ? 0 : tick * 0.015 * keeper.direction);
  for (let i = 0; i < 6; i++) {
    circle(ctx, keeper.radius + 3, 0, 2.6, '#ffe3a3', '#382c4d');
    ctx.rotate(TAU / 6);
  }
  ctx.restore();
}

function drawEnemy(ctx: Canvas, enemy: Enemy, tick: number) {
  const { x, y, radius } = enemy;
  ctx.save();
  if (enemy.kind === 'moth' && enemy.attack) {
    drawPaperStamp(ctx, x, y, 21, '#ff9e9c', undefined, false);
  }
  if (enemy.kind === 'guard' && enemy.front && (enemy.exposedUntil ?? 0) <= tick) {
    const angle = Math.atan2(enemy.front.y, enemy.front.x);
    ctx.beginPath();
    ctx.arc(x, y, radius + 6, angle - 1, angle + 1);
    ctx.strokeStyle = '#ffe8ab';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (enemy.kind === 'droplet' && tick < enemy.nextAction) ctx.globalAlpha = .52;
  drawFoldedEnemy(ctx, enemy.kind, x, y, radius);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1.25;
  if ((enemy.chilledUntil ?? 0) > tick || (enemy.rootedUntil ?? 0) > tick) {
    circle(ctx, x, y, radius + 3, '#72d8ff25', '#9de9ff');
  }
  if ((enemy.mark?.until ?? 0) > tick) {
    polygon(ctx, [x, y - radius - 11, x + 3.5, y - radius - 7,
      x, y - radius - 3, x - 3.5, y - radius - 7], '#ffdf91', '#392844');
  }
  ctx.restore();
}

interface ActorView { frame: RunFrame; seat: 0 | 1; walk: number | null; state?: 'alive' | 'down' | 'out'; downUntil?: number }
interface RenderOptions { seat?: 0 | 1; mirrored?: boolean; primary?: Omit<ActorView, 'frame' | 'seat' | 'walk'>; partner?: ActorView }

function stageText(ctx: Canvas, text: string, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  if (ctx.getTransform().a < 0) ctx.scale(-1, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawPlayer(ctx: Canvas, run: RunFrame, walkStartedAt: number | null, seat: 0 | 1,
  state?: ActorView['state'], downUntil?: number) {
  if (state === 'out') return;
  const { x, y, dashUntil, dashDirection, immuneUntil, ward } = run.player;
  if (ward && state !== 'down') {
    ctx.lineWidth = 2;
    polygon(ctx, [x, y - 28, x + 23, y - 20, x + 22, y + 9, x, y + 27, x - 22, y + 9, x - 23, y - 20],
      '#ffd89b28', '#ffd89b');
  }
  if (run.tick < dashUntil && !reducedMotion.matches) {
    circle(ctx, x - dashDirection.x * 16, y - dashDirection.y * 16, 14, '#82b7f056');
  }
  ctx.lineWidth = 2;
  if (seat === 0) circle(ctx, x, y, 15, '#182333', '#bae5d9');
  else polygon(ctx, [x, y - 18, x + 18, y, x, y + 18, x - 18, y], '#274640', '#cfed8b');
  if (run.tick < immuneUntil && !reducedMotion.matches) circle(ctx, x, y, 18, '#f8b5c922', '#ffc6cc');
  const pose = state === 'down' ? 'knockout' : arenaAvatarPose(run.tick, walkStartedAt, immuneUntil);
  if (!drawAvatar(ctx, (seat === 0 ? PLAYER_AVATAR[1] : PLAYER_AVATAR[2]), pose, x, y, 42)) {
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
  const name = 'P' + (seat + 1);
  const label = state === 'down' ? name + ' · ' + Math.max(0, Math.ceil(((downUntil ?? 0) - run.tick) / TICKS_PER_SECOND)) + 's' : name;
  stageText(ctx, label, x, y > ARENA_HEIGHT - 35 ? y - 21 : y + 29);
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
      drawPaperMine(ctx, area.x, area.y, live);
      continue;
    }
    const color = area.kind === 'web' ? '#fac0dc' : area.kind === 'ring' ? '#9de6f3'
      : area.kind === 'ink' ? '#ca96df' : '#ffd696';
    const radius = area.kind === 'ring'
      ? area.radius * Math.max(.03, (tick - area.start + 1) / (area.end - area.start))
      : area.radius;
    const motif = area.kind === 'impact' || area.kind === 'charge' ? 'impact'
      : area.kind === 'ring' ? 'ring' : 'pool';
    drawPaperStamp(ctx, area.x, area.y, radius, color, area.weapon, live, motif);
  }
  for (const effect of flashes) {
    const { x, y, radius, angle } = effect;
    if (effect.kind === 'fork' && angle !== undefined) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, -.9, .9);
      ctx.closePath();
      ctx.fillStyle = '#ffdb8f24';
      ctx.fill();
      ctx.strokeStyle = '#ffdb8fb8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      for (const fraction of [.4, .67, .91]) {
        ctx.beginPath();
        ctx.arc(0, 0, radius * fraction, -.79, .79);
        ctx.stroke();
      }
      ctx.restore();
    } else if (effect.kind === 'ward' || effect.kind === 'heal' || effect.kind === 'snare') {
      const weapon = effect.kind === 'heal' ? 'bell' : effect.kind;
      drawPaperStamp(ctx, x, y, radius, '#f0e6bc', weapon);
    } else if (effect.kind === 'moth') {
      drawPaperStamp(ctx, x, y, radius, '#c5a3ff', 'moth');
      drawPaperMoth(ctx, x, y - 4);
    } else {
      drawPaperStamp(ctx, x, y, radius, effect.kind === 'frost' ? '#b2ebf2' : '#ffdb8f',
        effect.kind === 'frost' ? 'frost' : undefined, true, effect.kind === 'blast' ? 'impact' : 'ring');
    }
  }
}

function drawMarquee(ctx: Canvas, title: string) {
  ctx.save();
  ctx.translate((ctx.canvas.width - ARENA_WIDTH) / 2, 0);
  ctx.lineWidth = 1;
  polygon(ctx, [320, 54, 336, 46, 624, 46, 640, 54, 631, 69, 640, 83, 320, 83, 329, 69],
    '#392a38f4', '#d0a17b');
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillStyle = '#ffe3ae';
  ctx.textAlign = 'center';
  stageText(ctx, title.toUpperCase(), 480, 70);
  ctx.restore();
}

function drawEncounter(ctx: Canvas, run: RunFrame) {
  const encounter = run.expansion?.encounter;
  if (!encounter) return;
  for (const part of encounter.parts) {
    const { x, y, radius } = part;
    if (part.exposedUntil > run.tick) drawPaperStamp(ctx, x, y, radius + 6, '#aefbdf');
    drawFoldedBoss(ctx, encounter.kind, part.role, part.index, x, y, radius);
  }
  if (run.tick - encounter.start < 120) drawMarquee(ctx, MAJOR_NAMES[encounter.kind]);
}

export function renderRun(ctx: Canvas, run: RunFrame, walkStartedAt: number | null, options: RenderOptions = {}) {
  ctx.save();
  if (options.mirrored) { ctx.translate(ctx.canvas.width, 0); ctx.scale(-1, 1); }
  if (!backdrop) {
    backdrop = document.createElement('canvas');
    backdrop.width = ARENA_WIDTH;
    backdrop.height = ARENA_HEIGHT;
    drawPaperStage(backdrop.getContext('2d')!);
  }
  ctx.drawImage(backdrop, 0, 0, ctx.canvas.width, ARENA_HEIGHT);
  if (run.keeper) keeperWarning(ctx, run.keeper);
  for (const enemy of run.enemies) beetleWarning(ctx, enemy);
  drawHazards(ctx, run);
  if (options.partner) drawHazards(ctx, options.partner.frame);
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
  for (const shot of run.projectiles) drawPaperShot(ctx, shot);
  drawOrbits(ctx, run);
  const partner = options.partner;
  if (partner && partner.state === 'alive') drawOrbits(ctx, partner.frame);
  drawPlayer(ctx, run, walkStartedAt, options.seat ?? 0, options.primary?.state, options.primary?.downUntil);
  if (partner) drawPlayer(ctx, partner.frame, partner.walk, partner.seat, partner.state, partner.downUntil);
  if (!run.expansion && run.keeper && run.tick < KEEPER_TICK + 2 * TICKS_PER_SECOND) {
    drawMarquee(ctx, 'The Orrery Keeper awakens');
  }
  ctx.restore();
}

function drawOrbits(ctx: Canvas, run: RunFrame) {
  if (run.player.hp <= 0) return;
  const { orbitCount } = combatStats(run);
  for (let index = 0; index < orbitCount; index++) {
    const lantern = run.expansion?.loadout.weapons.find(weapon => weapon.id === 'orbit');
    const { x, y } = lantern ? expandedOrbitPosition(run.player, run.tick, lantern.branch, index) : orbitPosition(run, index);
    drawPaperLantern(ctx, x, y, lantern?.branch);
  }
}
