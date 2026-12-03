import { ARENA_HEIGHT, ARENA_WIDTH, TAU } from '../game/config';
import type { WeaponId } from '../game/arsenal';
import type { MajorKind } from '../game/expansion';
import type { Projectile, RegularKind } from '../game/types';

type Canvas = CanvasRenderingContext2D;
type Paper = readonly [light: string, shade: string, edge: string];

const ink = '#222131';
const cream = '#ffebbc';
const copper: Paper = ['#ebaa77', '#924d4d', '#ffdbc2'];
const rose: Paper = ['#e7a5b5', '#87475f', '#ffdfda'];
const lilac: Paper = ['#c6afe6', '#655583', '#f4deff'];
const teal: Paper = ['#91cec0', '#3e746e', '#d4fae4'];
const vellum: Paper = ['#edca89', '#a27756', cream];
const blue: Paper = ['#acd6ea', '#57768d', '#e3f7ff'];

function path(ctx: Canvas, points: number[]) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
}

function fill(ctx: Canvas, points: number[], color: string) {
  path(ctx, points);
  ctx.fillStyle = color;
  ctx.fill();
}

function line(ctx: Canvas, points: number[], color: string, width = 1.1) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function dot(ctx: Canvas, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}

function cutout(ctx: Canvas, outline: number[], fold: number[], [light, shade, edge]: Paper) {
  ctx.save();
  ctx.translate(1.3, 2);
  fill(ctx, outline, '#101622ae');
  ctx.restore();
  fill(ctx, outline, light);
  fill(ctx, fold, shade);
  path(ctx, outline);
  ctx.strokeStyle = edge;
  ctx.lineWidth = .95;
  ctx.stroke();
}

function star(ctx: Canvas, x: number, y: number, radius: number, color: string) {
  fill(ctx, [x, y - radius, x + radius * .23, y - radius * .22, x + radius, y,
    x + radius * .23, y + radius * .22, x, y + radius, x - radius * .23, y + radius * .22,
    x - radius, y, x - radius * .23, y - radius * .22], color);
}

function face(ctx: Canvas, y = 0, separation = 3.8) {
  for (const x of [-separation, separation]) {
    dot(ctx, x, y, 2.25, ink);
    dot(ctx, x - .6, y - .7, .61, cream);
  }
}

export function drawPaperStage(ctx: Canvas) {
  const width = ARENA_WIDTH;
  const height = ARENA_HEIGHT;
  const wash = ctx.createRadialGradient(width / 2, height * .47, 24, width / 2, height * .47, width * .57);
  wash.addColorStop(0, '#37444e');
  wash.addColorStop(.7, '#2a3442');
  wash.addColorStop(1, '#1d2735');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);

  // The speckles are fixed so the cached stage reads like printed paper.
  for (let i = 0; i < 1700; i++) {
    const x = (i * 233 + i * i * 29) % width;
    const y = (i * 149 + i * i * 7) % height;
    ctx.fillStyle = i % 3 === 0 ? '#ead8b222' : '#10192342';
    ctx.fillRect(x, y, i % 7 === 0 ? 2 : 1, 1);
  }

  fill(ctx, [0, 0, width, 0, width, 49, 855, 24, 699, 33, 565, 19, 395, 19, 261, 33, 105, 24, 0, 49], '#473543');
  fill(ctx, [0, 0, width, 0, width, 21, 846, 9, 700, 22, 560, 10, 400, 10, 260, 22, 114, 9, 0, 21], '#694552');
  fill(ctx, [0, 580, 94, 598, 169, 593, 307, 626, 389, 613, 516, 629, 658, 605, 775, 609, 882, 585, width, 597, width, height, 0, height], '#24313e');
  fill(ctx, [0, 609, 113, 624, 215, 620, 370, 637, 493, 629, 629, 636, 727, 620, 827, 625, width, 610, width, height, 0, height], '#1f2936');

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.beginPath();
  ctx.arc(0, 0, 117, .55, 5.63);
  ctx.bezierCurveTo(24, -97, 16, 67, 99, 61);
  ctx.closePath();
  ctx.fillStyle = '#ddbe8c12';
  ctx.fill();
  ctx.strokeStyle = '#e0ba7f2b';
  ctx.lineWidth = 1;
  ctx.stroke();
  for (const r of [146, 169]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.setLineDash(r === 169 ? [2, 9] : []);
    ctx.strokeStyle = '#dfbc8b25';
    ctx.stroke();
  }
  ctx.restore();

  for (const [x, y, size] of [[71, 124, 5], [155, 197, 3], [263, 112, 6], [370, 152, 3],
    [648, 104, 5], [812, 142, 4], [906, 188, 5], [80, 502, 4], [239, 517, 5],
    [700, 509, 5], [850, 473, 4]]) {
    star(ctx, x, y, size, '#e8c8985f');
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#a783689b';
  ctx.strokeRect(7.5, 7.5, width - 15, height - 15);
  ctx.strokeStyle = '#d9ac794b';
  ctx.strokeRect(13.5, 13.5, width - 27, height - 27);
}

function foldedWings(ctx: Canvas, palette: Paper) {
  cutout(ctx, [-2, -3, -15, -11, -13, 0, -7, 9, 0, 4, 7, 9, 13, 0, 15, -11, 2, -3],
    [-15, -11, -7, 9, 0, 4, 7, 9, 15, -11, 0, 1], palette);
  line(ctx, [0, -2, 0, 6], ink, 2.4);
  dot(ctx, 0, -2, 1.6, cream);
}

function lantern(ctx: Canvas, palette: Paper) {
  cutout(ctx, [-10, -8, -6, -11, -2, -11, -2, -15, 2, -15, 2, -11, 6, -11, 10, -8,
    8, 8, 5, 12, -5, 12, -8, 8], [1, -11, 6, -11, 10, -8, 8, 8, 5, 12, 1, 12], palette);
  fill(ctx, [-5, -5, 5, -5, 4, 6, -4, 6], '#664655');
  star(ctx, 0, 0, 5, cream);
}

export function drawFoldedEnemy(ctx: Canvas, kind: RegularKind, x: number, y: number, radius: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius / 12, radius / 12);
  switch (kind) {
    case 'mite':
      cutout(ctx, [-12, 5, -9, -4, -10, -10, -3, -6, 3, -7, 9, -10, 8, -3, 12, 5, 6, 10, -6, 10],
        [-9, -4, 0, 2, 12, 5, 6, 10, -6, 10, -12, 5], lilac);
      face(ctx, 1);
      break;
    case 'beetle':
      cutout(ctx, [-11, -4, -6, -10, 6, -10, 11, -4, 11, 5, 5, 12, -5, 12, -11, 5],
        [0, -10, 6, -10, 11, -4, 11, 5, 5, 12, 0, 7], copper);
      line(ctx, [-7, -11, -5, -7, 0, -4, 5, -7, 7, -11], cream);
      face(ctx, -2);
      break;
    case 'moth':
      foldedWings(ctx, rose);
      break;
    case 'spider':
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          line(ctx, [side * 5, i * 3 - 5, side * 11, i * 4 - 9, side * 15, i * 6 - 7], lilac[2], 1.9);
        }
      }
      cutout(ctx, [0, -11, 8, -6, 8, 6, 0, 10, -8, 6, -8, -6], [0, -11, 8, -6, 8, 6, 0, 10], lilac);
      face(ctx, 1);
      break;
    case 'owl':
      cutout(ctx, [-12, -11, -5, -7, 5, -7, 12, -11, 10, 6, 0, 13, -10, 6],
        [-12, -11, -7, 2, 0, 13, -10, 6], blue);
      face(ctx, -1, 5);
      fill(ctx, [-2, 2, 2, 2, 0, 6], cream);
      break;
    case 'guard':
      cutout(ctx, [-11, -10, 11, -10, 10, 4, 0, 13, -10, 4], [0, -10, 11, -10, 10, 4, 0, 13], vellum);
      line(ctx, [-7, -7, 7, -7, 6, 1, 0, 8, -6, 1, -7, -7], '#583e46');
      face(ctx, -1);
      break;
    case 'warden':
      cutout(ctx, [0, -14, 11, -5, 7, 11, 0, 8, -7, 11, -11, -5], [0, -14, 0, 8, 7, 11, 11, -5], teal);
      cutout(ctx, [0, -8, 6, 0, 0, 7, -6, 0], [0, -8, 6, 0, 0, 7], blue);
      dot(ctx, 0, -.5, 2.3, ink);
      break;
    case 'bud':
      cutout(ctx, [-11, 3, -11, -5, -5, -9, 0, -6, 5, -11, 11, -7, 11, 3, 0, 12],
        [-11, 3, 0, 12, 11, 3, 5, -11, 0, 3], rose);
      line(ctx, [-6, 5, 0, 9, 7, 4], teal[2], 1.8);
      face(ctx, 1);
      break;
    case 'droplet':
      cutout(ctx, [0, -13, 8, -3, 11, 5, 5, 11, -5, 11, -11, 5, -8, -3],
        [0, -13, 8, -3, 11, 5, 5, 11, 0, 7], lilac);
      face(ctx, 3, 3.4);
      break;
    case 'skater':
      cutout(ctx, [-13, 4, -5, -8, 1, -11, 11, -5, 15, 4, 3, 7, -6, 10],
        [-13, 4, -6, 10, 3, 7, 15, 4, 4, 1], rose);
      line(ctx, [-9, 11, 4, 11, 12, 7], blue[2], 1.8);
      face(ctx, -1);
      break;
  }
  ctx.restore();
}

export function drawFoldedBoss(ctx: Canvas, kind: MajorKind, role: 'body' | 'anchor' | 'half', index: number,
  x: number, y: number, radius: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius / 15, radius / 15);
  if (role === 'anchor') {
    ctx.rotate(Math.PI / 4);
    lantern(ctx, teal);
  } else {
    switch (kind) {
      case 'crab':
        cutout(ctx, [-20, -10, -15, -15, -12, -9, -8, -10, -9, -15, -4, -13, -5, -4, -12, 2, -20, -2],
          [-20, -10, -15, -5, -8, -10, -5, -4, -12, 2, -20, -2], copper);
        ctx.scale(-1, 1);
        cutout(ctx, [-20, -10, -15, -15, -12, -9, -8, -10, -9, -15, -4, -13, -5, -4, -12, 2, -20, -2],
          [-20, -10, -15, -5, -8, -10, -5, -4, -12, 2, -20, -2], copper);
        ctx.scale(-1, 1);
        cutout(ctx, [-14, -2, -8, -10, 8, -10, 14, -2, 10, 11, -10, 11],
          [-14, -2, 0, 3, 14, -2, 10, 11, -10, 11], copper);
        face(ctx, -2);
        break;
      case 'keeper':
        cutout(ctx, [0, -15, 5, -12, 10, -13, 14, -7, 13, -3, 16, 1, 13, 8, 8, 8, 4, 14,
          -4, 14, -8, 8, -13, 8, -16, 1, -13, -3, -14, -7, -10, -13, -5, -12],
          [0, -15, 5, -12, 10, -13, 14, -7, 13, -3, 16, 1, 13, 8, 8, 8, 4, 14, 0, 14], vellum);
        dot(ctx, 0, 0, 8, ink);
        star(ctx, 0, 0, 7, cream);
        break;
      case 'astronomer':
        for (const side of [-1, 1]) {
          line(ctx, [side * 4, 4, side * 13, 0, side * 17, 5], lilac[2], 1.8);
          line(ctx, [side * 5, 6, side * 12, 7, side * 14, 12], lilac[2], 1.8);
        }
        cutout(ctx, [-15, 9, -9, 2, -7, -9, 3, -16, 6, -7, 9, 3, 15, 9, 4, 12, -7, 12],
          [3, -16, 6, -7, 9, 3, 15, 9, 4, 12, 0, 6], lilac);
        dot(ctx, 0, 5, 4, ink);
        star(ctx, 0, 4, 3.5, cream);
        break;
      case 'telescope':
        ctx.rotate(-.44);
        cutout(ctx, [-14, -5, 5, -9, 5, -12, 13, -12, 17, 0, 13, 12, 5, 12, 5, 9, -14, 5],
          [-14, 1, 5, 4, 5, 12, 13, 12, 17, 0, 5, 0, -14, -1], blue);
        line(ctx, [9, -8, 13, 0, 9, 8], cream, 1.4);
        break;
      case 'twins':
        lantern(ctx, index % 2 === 0 ? copper : rose);
        break;
      case 'moon':
        cutout(ctx, [8, -13, 1, -7, -2, -1, 1, 6, 9, 10, 15, 8, 9, 14, -1, 16, -11, 11, -16, 1, -12, -8, -3, -15],
          [8, -13, 1, -7, -2, -1, 1, 6, 9, 10, 15, 8, 9, 14, -1, 16, -7, 7, -9, -3], lilac);
        star(ctx, 8, -4, 4.8, cream);
        break;
    }
  }
  ctx.restore();
}

export function drawPaperShot(ctx: Canvas, shot: Projectile) {
  ctx.save();
  ctx.translate(shot.x, shot.y);
  ctx.rotate(Math.atan2(shot.vy, shot.vx));
  if (!shot.friendly) {
    // Hostile shots keep a consistent vermilion silhouette and a black keyline.
    fill(ctx, [-7, -3, 2, -6, 7, 0, 2, 6, -7, 3], ink);
    fill(ctx, [-5, -2.8, 1, -4.8, 5, 0, 1, 4.8, -5, 2.8], '#ff838e');
    fill(ctx, [-1, -2, 4, 0, -1, 2], '#ffe1cc');
  } else if (shot.source === 'prism') {
    const size = Math.max(3, shot.radius);
    cutout(ctx, [-size, -size, size * 1.8, 0, -size, size, -size * .42, 0],
      [-size, size, size * 1.8, 0, -size * .42, 0], lilac);
  } else {
    const length = Math.min(24, Math.hypot(shot.vx, shot.vy) * .03);
    fill(ctx, [-length, 0, -5, -2.4, 3, 0, -5, 2.4], '#efb981a8');
    cutout(ctx, [-7, -2.8, 1, -3.6, 6, 0, 1, 3.6, -7, 2.8, -4, 0],
      [-7, 2.8, 1, 3.6, 6, 0, -4, 0], vellum);
  }
  ctx.restore();
}

export function drawPaperLantern(ctx: Canvas, x: number, y: number, branch?: 'a' | 'b') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(.68, .68);
  lantern(ctx, branch === 'b' ? copper : vellum);
  ctx.restore();
}

export function drawPaperMine(ctx: Canvas, x: number, y: number, armed: boolean) {
  ctx.save();
  ctx.translate(x, y);
  cutout(ctx, [-12, 2, -9, -5, -4, -7, -3, -12, 4, -12, 5, -7, 10, -4, 12, 4, 7, 9, -7, 9],
    [-12, 2, -4, 4, 5, -7, 10, -4, 12, 4, 7, 9, -7, 9], armed ? lilac : blue);
  star(ctx, 0, 1, 4, armed ? '#fff0ae' : '#adbed5');
  ctx.restore();
}

export function drawPaperMoth(ctx: Canvas, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(.7, .7);
  foldedWings(ctx, lilac);
  ctx.restore();
}

const weaponInk: Partial<Record<WeaponId, string>> = {
  frost: '#b2ebf2', starfall: '#ffd696', orbit: '#f9b98b', mine: '#d7acef', moth: '#e8c5ff', fork: '#f8d59e',
  ward: '#ffd89b', bell: '#b7ebaa', snare: '#c3bbf5',
};

export function drawPaperStamp(ctx: Canvas, x: number, y: number, radius: number, color: string, weapon?: WeaponId,
  live = true, motif: 'ring' | 'impact' | 'pool' = 'ring') {
  const tint = (weapon && weaponInk[weapon]) || color;
  ctx.save();
  ctx.translate(x, y);
  dot(ctx, 0, 0, radius, tint + (live ? '25' : '13'));
  ctx.strokeStyle = tint + (live ? 'dc' : 'b7');
  ctx.lineWidth = live ? 1.8 : 1.25;
  if (!live || motif === 'pool') ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (weapon === 'bell') {
    const size = Math.min(radius * .42, 12);
    line(ctx, [-size, 0, size, 0], tint, 3);
    line(ctx, [0, -size, 0, size], tint, 3);
  } else if (weapon === 'snare') {
    for (const offset of [-.4, 0, .4]) {
      const center = offset * radius;
      const span = Math.sqrt(1 - offset ** 2) * radius * .62;
      line(ctx, [center - span, -span, center + span, span], tint + '82');
      line(ctx, [center + span, -span, center - span, span], tint + '82');
    }
  } else if (motif === 'impact') {
    const offset = radius * .78;
    line(ctx, [-offset, 0, -offset * .6, 0], tint);
    line(ctx, [offset, 0, offset * .6, 0], tint);
    line(ctx, [0, -offset, 0, -offset * .6], tint);
    line(ctx, [0, offset, 0, offset * .6], tint);
    star(ctx, 0, 0, Math.min(radius * .32, 15), tint);
  } else if (motif === 'ring') {
    ctx.beginPath();
    ctx.arc(0, 0, radius * .82, 0, TAU);
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = tint + '80';
    ctx.stroke();
  }
  ctx.restore();
}
