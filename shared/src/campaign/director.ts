/**
 * La regia: segue chi gioca lungo i tratti della missione e dice quando succede qualcosa.
 * Logica pura, senza grafica né fisica: riceve posizione e nemici vivi, restituisce eventi.
 */
import type { Area, Cue, Mission, Stage } from './mission.js';

export type DirectorEvent =
  /** raggiunto un punto di ripartenza (arriva prima dell'evento del tratto) */
  | { type: 'checkpoint'; index: number; name: string }
  /** comincia un tratto: far comparire i nemici, dire le battute, mostrare l'obiettivo */
  | { type: 'stage'; index: number; stage: Stage }
  /** a metà di un obiettivo: battute e spostamenti dei compagni */
  | { type: 'cue'; cue: Cue }
  | { type: 'done' };

export interface DirectorSenses {
  pos: { x: number; z: number };
  /** nemici di un gruppo ancora vivi o in arrivo */
  alive(group: string): number;
  /** in questo passo è stato premuto il tasto per agire */
  use?: boolean;
}

const inside = (a: Area, p: { x: number; z: number }) => Math.hypot(p.x - a.x, p.z - a.z) <= a.r;

export class Director {
  index: number;
  done = false;
  /** secondi passati nell'area da tenere */
  held = 0;
  /** sta portando il ferito */
  carrying = false;
  private cued = 0;

  constructor(readonly mission: Mission, from = 0) {
    this.index = Math.max(0, Math.min(mission.stages.length - 1, from));
  }

  get stage(): Stage {
    return this.mission.stages[this.index]!;
  }

  /** Dove indirizzare chi gioca (null se l'obiettivo non è un luogo). */
  get target(): Area | null {
    const g = this.stage.goal;
    if (g.type === 'carry') return this.carrying ? g.to : g.from;
    return g.type === 'eliminate' ? null : g.area;
  }

  /** Da chiamare una volta, prima dei passi. Il checkpoint di partenza è già salvato. */
  begin(): DirectorEvent[] {
    return [{ type: 'stage', index: this.index, stage: this.stage }];
  }

  private cues(t: number): DirectorEvent[] {
    const out: DirectorEvent[] = [], all = this.stage.cues ?? [];
    while (this.cued < all.length && all[this.cued]!.at <= t) out.push({ type: 'cue', cue: all[this.cued++]! });
    return out;
  }

  step(dt: number, s: DirectorSenses): DirectorEvent[] {
    if (this.done) return [];
    const g = this.stage.goal;
    if (g.type === 'reach' && !inside(g.area, s.pos)) return [];
    if (g.type === 'eliminate' && s.alive(g.group) > 0) return [];
    if (g.type === 'hold') {
      if (inside(g.area, s.pos)) this.held += dt;
      if (this.held < g.seconds) return this.cues(this.held);
    }
    if (g.type === 'carry') {
      if (!this.carrying) {
        if (!s.use || !inside(g.from, s.pos)) return [];
        this.carrying = true;
        return this.cues(0);
      }
      if (!inside(g.to, s.pos)) return [];
    }
    this.held = this.cued = 0;
    this.carrying = false;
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
