import { createRun, stepRun } from '../../src/game/run';
import { chooseUpgrade } from '../../src/game/upgrades';
import type { CardId } from '../../src/game/arsenal';
import type { RunInput, RunState } from '../../src/game/types';

export const styles = {
  lanes: ['prism', 'comet:a', 'comet', 'prism:b', 'split', 'pact:compass', 'wick', 'filament', 'feet', 'heart'],
  frost: ['frost', 'starfall', 'starfall:a', 'frost:a', 'pact:winter', 'aperture', 'wick', 'filament', 'heart'],
  close: ['orbit', 'fork', 'orbit:a', 'fork:b', 'pact:afterimage', 'paws', 'heart', 'filament', 'feet'],
  mine: ['mine', 'fork', 'mine:a', 'fork:a', 'pact:pressure', 'aperture', 'fuse', 'feet', 'heart'],
  moth: ['moth','comet:b','comet','moth:a','pact:whistle','wick','heart','filament'],
};
const dist = (x: number, y: number) => Math.hypot(x, y);
const choices = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [0, 0]];
function pilot(run: RunState, style: keyof typeof styles): RunInput {
  const {player:p} = run;
  const major = run.expansion?.encounter;
  const enemies = [...run.enemies, ...major?.parts ?? [], ...(run.keeper ? [run.keeper] : [])]
    .filter(e => e.hp > 0 && dist(e.x-p.x,e.y-p.y) < 270);
  const shots = run.projectiles.filter(s => !s.friendly && dist(s.x-p.x,s.y-p.y)<190);
  const drops = run.pickups.filter(v=>dist(v.x-p.x,v.y-p.y)<300 && (v.kind==='xp' || p.hp<p.maxHp-13));
  const boss = run.keeper ?? major?.parts.find(e=>e.hp>0);
  const preferred = major?.kind==='crab' && style==='close' ? 68 : style==='close' ? 69 : style==='mine' ? 101 : style==='frost' ? 105 : 145;
  let highest = -Infinity, best = [0,0], urgent = 0;
  for (const [horizontal, vertical] of choices) {
    const scale = horizontal && vertical ? Math.SQRT1_2 : 1;
    const dx = horizontal * scale, dy = vertical * scale;
    const x = Math.max(12,Math.min(948,p.x + dx*49)), y = Math.max(12,Math.min(628,p.y + dy*49));
    const edge = Math.min(x-12,y-12,948-x,628-y);
    let hazard = 0;
    let value = edge < 85 ? (edge-85)*.09 : 0;
    for (const e of enemies) {
      const separation = dist(x-e.x,y-e.y)-e.radius;
      if(separation<90) hazard += 38*(1-Math.max(0,separation)/90)**2;
    }
    for (const shot of shots) {
      let nearest = Infinity;
      for (const t of [.10,.21,.32,.45]) nearest=Math.min(nearest,dist(p.x+dx*180*t-shot.x-shot.vx*t,p.y+dy*180*t-shot.y-shot.vy*t));
      if(nearest<45) hazard += 51*(1-nearest/45)**2;
    }
    for (const cue of major?.cues ?? []) {
      if(cue.kind==='volley'||run.tick+36<cue.starts||run.tick>=cue.ends) continue;
      const angle=cue.angle+(cue.kind==='beam'?1.6*Math.max(0,(run.tick+15-cue.starts)/(cue.ends-cue.starts)):0);
      const px=x-cue.from.x,py=y-cue.from.y,d=px*Math.cos(angle)+py*Math.sin(angle);
      const width=Math.abs(py*Math.cos(angle)-px*Math.sin(angle));
      if(d>0&&d<(cue.kind==='beam'?1100:300)&&width<40) hazard+=30*(1-width/40);
    }
    let draw=0;
    for (const item of drops) {
      const gap=dist(item.x-x,item.y-y);
      draw=Math.max(draw,(item.kind==='heart'?26:8+Math.min(7,item.value))/Math.max(1,gap/16));
    }
    value += draw - hazard;
    if (boss) value -= Math.abs(dist(x-boss.x,y-boss.y)-preferred) *.049;
    else value -= dist(x-480,y-320)*.011;
    if(!dx&&!dy)value-=.32;
    if(value>highest){highest=value;best=[horizontal, vertical];urgent=hazard;}
  }
    const approach = style === 'close' && enemies.some(enemy => {
    const x = enemy.x - p.x, y = enemy.y - p.y;
    return dist(x, y) < 110 && x * best[0] + y * best[1] > 35;
  });
  return { moveX: best[0], moveY: best[1], dashPressed: (urgent > 17 || approach) && run.tick >= p.dashReadyAt };
}

export type ReplayAction = { motion: RunInput; frames: number } | { pick: number };

export function pilotRun(seed: number, style: keyof typeof styles, capture = false) {
  const run = createRun(seed);
  const actions: ReplayAction[] = [];
  const goal = styles[style];
  let picks = 0;
  let firstPick = 0;
  while (run.status !== 'ended' && run.tick < 10 * 60 * 60) {
    if (run.status === 'draft') {
      const draft = run.draft!;
      if (draft.kind === 'level') {
        picks++;
        if (!firstPick) firstPick = run.tick;
      }
      const priorities = run.player.hp < 35 ? ['heart', 'supplies', ...goal] : [...goal, 'keep', 'supplies'];
      const priority = (id: CardId) => {
        const rank = priorities.indexOf(id);
        return rank < 0 ? Infinity : rank;
      };
      const choice = [...draft.options].sort((a, b) => priority(a) - priority(b))[0];
      if (capture) actions.push({ pick: draft.options.indexOf(choice) + 1 });
      chooseUpgrade(run, draft.id, choice);
    } else {
      const motion = pilot(run, style);
      let frames = 0;
      for (; frames < 8 && run.status === 'playing'; frames++) {
        stepRun(run, frames === 0 ? motion : { ...motion, dashPressed: false });
      }
      if (capture) actions.push({ motion, frames });
    }
  }
  return { run, actions, picks, firstPick };
}
