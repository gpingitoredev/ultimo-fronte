/**
 * La regia: segue chi gioca lungo i tratti della missione e dice quando succede qualcosa.
 * Logica pura, senza grafica né fisica: riceve posizione e nemici vivi, restituisce eventi.
 */
import type { Area, Mission, Stage } from './mission.js';

export type DirectorEvent =
  /** raggiunto un punto di ripartenza (arriva prima dell'evento del tratto) */
  | { type: 'checkpoint'; index: number; name: string }
  /** comincia un tratto: far comparire i nemici, dire le battute, mostrare l'obiettivo */
  | { type: 'stage'; index: number; stage: Stage }
  | { type: 'done' };

export interface DirectorSenses {
  pos: { x: number; z: number };
  /** nemici di un gruppo ancora vivi o in arrivo */
  alive(group: string): number;
}

const inside = (a: Area, p: { x: number; z: number }) => Math.hypot(p.x - a.x, p.z - a.z) <= a.r;

export class Director {
  index: number;
  done = false;
  /** secondi passati nell'area da tenere */
  held = 0;

  constructor(readonly mission: Mission, from = 0) {
    this.index = Math.max(0, Math.min(mission.stages.length - 1, from));
  }

  get stage(): Stage {
    return this.mission.stages[this.index]!;
  }

  /** Dove indirizzare chi gioca (null se l'obiettivo non è un luogo). */
  get target(): Area | null {
    const g = this.stage.goal;
    return g.type === 'eliminate' ? null : g.area;
  }

  /** Da chiamare una volta, prima dei passi. Il checkpoint di partenza è già salvato. */
  begin(): DirectorEvent[] {
    return [{ type: 'stage', index: this.index, stage: this.stage }];
  }

  step(dt: number, s: DirectorSenses): DirectorEvent[] {
    if (this.done) return [];
    const g = this.stage.goal;
    if (g.type === 'reach' && !inside(g.area, s.pos)) return [];
    if (g.type === 'eliminate' && s.alive(g.group) > 0) return [];
    if (g.type === 'hold') {
      if (inside(g.area, s.pos)) this.held += dt;
      if (this.held < g.seconds) return [];
    }
    this.held = 0;
    if (this.index === this.mission.stages.length - 1) {
      this.done = true;
      return [{ type: 'done' }];
    }
    this.index++;
    const ev: DirectorEvent[] = [];
    if (this.stage.checkpoint) ev.push({ type: 'checkpoint', index: this.index, name: this.stage.checkpoint });
    ev.push({ type: 'stage', index: this.index, stage: this.stage });
    return ev;
  }
}
