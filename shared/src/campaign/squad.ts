/**
 * La squadra: decide dove va ogni compagno; a camminare, mirare e sparare pensa il cervello dei bot.
 *
 * - "con me": si dispongono attorno a chi gioca, un po' avanti verso l'obiettivo, ognuno dietro un riparo;
 * - "avanti lì": si spostano attorno al punto indicato e ci restano;
 * - sotto il fuoco si muovono a balzi: pochi alla volta, gli altri restano bassi;
 * - chi cade ferito viene rialzato dall'infermiere.
 */
import type { BotBrain } from '../br/bot.js';
import type { Match } from '../br/match.js';
import type { NavGrid, NavProbe } from '../br/navgrid.js';
import type { MapDef } from '../maps/mapDef.js';
import type { Vec3 } from '../math.js';

export interface MateDef {
  id: number;
  name: string;
  loadout: string[];
  medic?: boolean;
}

/** I cinque compagni della missione 1 (docs/campagna/PROGETTO.md). */
export const SQUAD: readonly MateDef[] = [
  { id: 11, name: 'Brandt', loadout: ['uf_ecume', 'uf_orne'] },
  { id: 12, name: 'Ferrara', loadout: ['uf_orage', 'uf_orne'] },
  { id: 13, name: 'Carter', loadout: ['uf_ronce', 'uf_orne'] },
  { id: 14, name: 'Whitlock', loadout: ['uf_vire', 'uf_orne'], medic: true },
  { id: 15, name: 'Doyle', loadout: ['uf_vire', 'uf_orne'] },
];

export interface CoverSpot {
  x: number;
  z: number;
}

/** Pezzi dietro cui ci si ripara, con la distanza dal centro a cui mettersi. */
const COVER: Record<string, number> = {
  hedgehog: 1.5, element_c: 1.6, sherman: 3.2, sherman_burnt: 2.8, villa_a: 5.2, villa_b: 5, casemate: 4.8, sandbags: 1.1, rock: 1.6,
  granite: 1.7, tank_wreck: 2.6, landing_craft: 2.6, lorry: 2.4, lorry_wreck: 2.4, low_wall: 0.9,
};

/**
 * Punti al riparo da tutte le bocche da fuoco `threats` (stando accovacciati).
 * `clear(a, b)` dice se tra due punti non c'è niente.
 */
export function coverSpots(map: MapDef, nav: NavGrid, threats: readonly Vec3[], probe: NavProbe, clear: (a: Vec3, b: Vec3) => boolean): CoverSpot[] {
  const out: CoverSpot[] = [];
  const main = threats.reduce((m, t) => ({ x: m.x + t.x / threats.length, z: m.z + t.z / threats.length }), { x: 0, z: 0 });
  const tryAt = (x: number, z: number) => {
    const cell = nav.nearestWalkable(x, z, 1);
    if (cell < 0) return;
    const p = nav.point(cell);
    if (Math.hypot(p.x - x, p.z - z) > 2.1) return;
    // ci deve stare un uomo, e ci si deve arrivare dalla cella vicina
    if (probe.ground(x, z) === null || !probe.clear(p.x, p.y, p.z, x, map.terrain!.height(x, z), z)) return;
    const y = map.terrain!.height(x, z);
    if (threats.some((t) => clear(t, { x, y: y + 0.7, z }) || clear(t, { x, y: y + 0.4, z }))) return;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 1.5)) return;
    out.push({ x, z });
  };
  for (const p of map.placements ?? []) {
    // ai piedi del muro, dalla parte del mare (i muri non sono girati: vanno lungo x)
    if (p.m === 'masonry_wall' || p.m === 'timber_wall') for (const dx of [1, 3]) tryAt(p.x + dx, p.z - 1.8);
    const d = COVER[p.m];
    if (!d) continue;
    const a = Math.atan2(p.z - main.z, p.x - main.x);
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8]) tryAt(p.x + Math.cos(a + turn) * d, p.z + Math.sin(a + turn) * d);
  }
  return out;
}

export type Order = { type: 'follow' } | { type: 'go'; x: number; z: number };

/** disposizione attorno al punto guida: [di lato, in avanti] */
const SLOTS: [number, number][] = [[-3.5, 4], [4, 3], [-7, 0.5], [3, -4.5], [7.5, -0.5]];
const REVIVE_TIME = 2.2;
/** se l'infermiere non arriva, un compagno si rialza da solo dopo un po' */
const SELF_REVIVE = 16;

interface Member {
  id: number;
  medic: boolean;
  brain: BotBrain;
  waited: number;
}

export class Squad {
  order: Order = { type: 'follow' };
  /** compagni mandati in un punto preciso dalla missione */
  readonly pins = new Map<number, { x: number; z: number }>();
  /** nessuno va oltre questa z (muro ancora chiuso) */
  limitZ = Infinity;
  private readonly members: Member[] = [];
  private tick = 0;
  private reviving = 0;

  constructor(private readonly match: Match, private readonly nav: NavGrid, private readonly covers: readonly CoverSpot[], private readonly leader: number) {}

  add(id: number, brain: BotBrain, medic = false): void {
    this.members.push({ id, brain, medic, waited: 0 });
  }

  /** Chi può rialzare chi gioca in questo momento, se è abbastanza vicino. */
  medicNear(p: { x: number; z: number }, radius: number): boolean {
    const m = this.members.find((k) => k.medic);
    const s = m && this.match.get(m.id);
    return !!s?.alive && !s.down && Math.hypot(s.move.pos.x - p.x, s.move.pos.z - p.z) < radius;
  }

  /**
   * @param toward verso dove si avanza (l'obiettivo)
   * @param danger sotto tiro: ci si muove a balzi e si sta bassi
   */
  step(dt: number, toward: { x: number; z: number } | null, danger: boolean): void {
    this.heal(dt);
    this.tick -= dt;
    if (this.tick > 0) return;
    const every = 0.3;
    this.tick = every;
    const lead = this.match.get(this.leader);
    if (!lead) return;
    const p = lead.move.pos;
    const base = this.order.type === 'go' ? this.order : p;
    // si guarda verso l'obiettivo; se si è arrivati, dove guarda chi gioca
    let fx = toward ? toward.x - base.x : 0, fz = toward ? toward.z - base.z : 0;
    const l = Math.hypot(fx, fz);
    if (l > 6) { fx /= l; fz /= l; } else { fx = -Math.sin(lead.yaw); fz = -Math.cos(lead.yaw); }
    const yaw = Math.atan2(-fx, -fz);

    const walking = this.members.filter((m) => this.far(m, 1.6)).length;
    let free = (danger ? 2 : 5) - walking;
    const taken = this.members.filter((m) => m.brain.post).map((m) => m.brain.post!);
    this.members.forEach((m, i) => {
      const s = this.match.get(m.id);
      if (!s?.alive || s.down || (m.medic && this.patient())) return;
      const pin = this.pins.get(m.id);
      if (pin) {
        m.brain.post = { ...pin, yaw, crouch: true };
        return;
      }
      const [side, ahead] = SLOTS[i % SLOTS.length]!;
      const want = { x: base.x - fz * side + fx * ahead, z: Math.min(this.limitZ, base.z + fx * side + fz * ahead) };
      const post = m.brain.post;
      const gone = Math.hypot(want.x - s.move.pos.x, want.z - s.move.pos.z);
      if (post && Math.hypot(post.x - want.x, post.z - want.z) < (danger ? 9 : 5)) {
        post.yaw = yaw;
        post.crouch = danger || lead.move.crouching;
        m.waited = 0;
        return;
      }
      m.waited += every;
      // a balzi: aspetta il suo turno, ma se è rimasto molto indietro parte comunque
      if (post && free <= 0 && m.waited < 2.5 && gone < 28) return;
      const spot = this.pick(want, taken.filter((t) => t !== post), danger);
      if (!spot) return;
      m.brain.post = { x: spot.x, z: spot.z, yaw, crouch: danger || lead.move.crouching };
      taken.push(m.brain.post);
      m.waited = 0;
      free--;
    });
  }

  private far(m: Member, d: number): boolean {
    const s = this.match.get(m.id), p = m.brain.post;
    return !!s?.alive && !s.down && !!p && Math.hypot(p.x - s.move.pos.x, p.z - s.move.pos.z) > d;
  }

  private pick(want: { x: number; z: number }, taken: { x: number; z: number }[], danger: boolean): CoverSpot | null {
    const free = (c: CoverSpot) => taken.every((t) => Math.hypot(t.x - c.x, t.z - c.z) > 1.4);
    let best: CoverSpot | null = null, d = danger ? 11 : 4;
    for (const c of this.covers) {
      const k = Math.hypot(c.x - want.x, c.z - want.z);
      if (k < d && c.z <= this.limitZ && free(c)) { d = k; best = c; }
    }
    if (best) return best;
    const cell = this.nav.nearestWalkable(want.x, want.z, 4);
    return cell < 0 ? null : this.nav.point(cell);
  }

  /** Ferito da soccorrere: prima chi gioca, poi i compagni. */
  private patient(): number | null {
    if (this.match.get(this.leader)?.down) return this.leader;
    return this.members.find((m) => !m.medic && this.match.get(m.id)?.down)?.id ?? null;
  }

  private heal(dt: number): void {
    for (const m of this.members) {
      const s = this.match.get(m.id);
      if (s?.down && s.downFor > (m.medic ? 7 : SELF_REVIVE)) this.match.revive(m.id);
    }
    const medic = this.members.find((m) => m.medic), who = this.patient();
    const s = medic && this.match.get(medic.id), q = who !== null ? this.match.get(who) : null;
    if (!medic || !s?.alive || s.down || !q) {
      this.reviving = 0;
      return;
    }
    const p = q.move.pos;
    medic.brain.post = { x: p.x, z: p.z, yaw: Math.atan2(-(p.x - s.move.pos.x), -(p.z - s.move.pos.z)), crouch: true };
    if (Math.hypot(p.x - s.move.pos.x, p.z - s.move.pos.z) > 1.9) return;
    this.reviving += dt;
    if (this.reviving < REVIVE_TIME) return;
    this.reviving = 0;
    this.match.revive(who!, who === this.leader ? 75 : 100);
    medic.brain.post = null;
  }
}
