/** La partita di Quattroventi nel browser: Battle di sempre, con le regole dell'arena e i corridori dei venti. */
import * as THREE from 'three';
import {
  ARENA_MOVEMENT, Arena, BotBrain, Match, RUNNERS, Rng, avoidLava, getRunner, spreadSpawns,
  type ArenaDef, type ArenaEvent, type Difficulty, type MapDef, type MoveState, type NavProbe, type PhysicsWorld, type Vec3, type Wind,
} from '@uf/shared';
import type { Sfx } from '../audio/sfx';
import { Battle, PLAYER_ID, type BattleCallbacks } from '../game/battle';
import type { Effects } from '../weapons/effects';
import { WIND_COLOR } from './palette';

/** I bot portano nomi di venti veri, da tutto il mondo. */
const NAMES = ['Bora', 'Zefiro', 'Mistral', 'Grecale', 'Libeccio', 'Ostro', 'Ghibli', 'Chinook', 'Buriana', 'Garbino', 'Föhn', 'Pampero', 'Harmattan', 'Khamsin', 'Meltemi', 'Levantino'];
export const LOOKS: Record<string, string> = Object.fromEntries(RUNNERS.map((r) => [r.id, `models/quattroventi/${r.id}.glb`]));

export class ArenaBattle extends Battle {
  arena: Arena | null = null;
  private readonly bubbles = new Map<number, THREE.Mesh>();
  private readonly bubbleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  private readonly bubbleGeo = new THREE.IcosahedronGeometry(1.15, 2);

  constructor(private readonly world3: THREE.Scene, physics: PhysicsWorld, private readonly def: MapDef & { arena: ArenaDef }, fx: Effects, private readonly sound: Sfx, cb: BattleCallbacks, private readonly onArena: (e: ArenaEvent) => void) {
    super(world3, physics, def, ARENA_MOVEMENT, fx, sound, cb, LOOKS);
  }

  protected override probe(): NavProbe {
    return avoidLava(super.probe(), this.def.arena.lava);
  }

  async startArena(o: { runner: string; name: string; difficulty: Difficulty; bots: number; time?: number; seed?: number }): Promise<{ pos: Vec3; yaw: number }> {
    this.stop();
    await this.view.load();
    const world = this.world(), seed = o.seed ?? Math.floor(Math.random() * 1e9), rng = new Rng(seed);
    const at = spreadSpawns(world.nav, o.bots + 1, rng, { x: 0, z: 0, r: 46 }, 14, (a, b) => this.physics.segmentClear(a, b));
    const names = [...NAMES].sort(() => rng.next() - 0.5);
    const me = getRunner(o.runner);
    this.match = new Match(world, at.map((pos, i) => {
      const r = i === 0 ? me : RUNNERS[(i + Math.floor(rng.next() * 2)) % 4]!;
      return {
        id: i === 0 ? PLAYER_ID : 100 + i, name: i === 0 ? o.name : names[i % names.length]!, faction: r.id, bot: i === 0 ? null : o.difficulty,
        loadout: [...r.loadout], pos, yaw: Math.atan2(pos.x, pos.z), armor: r.armor, speed: r.speed,
      };
    }), { x: 0, z: 0, r: 1e4 }, seed, undefined, 'arena');
    for (const s of this.match.soldiers) {
      if (!s.bot) continue;
      if (s.bot instanceof BotBrain) { s.bot.eager = true; s.bot.wake(); }
      this.view.add(s);
      this.view.label(s.id, s.name, 'enemy');
      const b = new THREE.Mesh(this.bubbleGeo, this.bubbleMat);
      b.visible = false;
      this.world3.add(b);
      this.bubbles.set(s.id, b);
    }
    this.arena = new Arena(this.match, world.nav, this.def.arena, seed, o.time);
    this.lastStage = 'wait';
    this.ended = false;
    const p = this.match.get(PLAYER_ID)!;
    return { pos: { ...p.move.pos }, yaw: p.yaw };
  }

  override stop(): void {
    for (const b of this.bubbles.values()) this.world3.remove(b);
    this.bubbles.clear();
    this.arena = null;
    super.stop();
  }

  override fixedStep(dt: number, move: MoveState, yaw: number, pitch: number, ear: THREE.Vector3): void {
    const m = this.match, a = this.arena;
    if (!m || !a) return;
    m.syncExternal(PLAYER_ID, move, yaw, pitch);
    if (!a.over) m.step(dt);
    a.step(dt);
    // chi cade scoppia nei colori del suo vento
    for (const e of m.events) if (e.type === 'kill') {
      const v = m.get(e.victim)!, p = v.move.pos;
      if (p.y > -5) this.fx.blast(new THREE.Vector3(p.x, p.y + 0.6, p.z), 0.42, WIND_COLOR[getRunner(v.faction).wind]);
    }
    const back: ArenaEvent[] = [];
    for (const e of a.events.splice(0)) {
      if (e.type === 'respawn' && e.id !== PLAYER_ID) back.push(e);
      if (e.type === 'jet') this.sound.gust(e.pos, e.id === PLAYER_ID ? 0.9 : 0.6);
      if (e.type === 'lava') this.sound.gust(m.get(e.id)!.move.pos, 0.7, true);
      this.onArena(e);
    }
    this.present(Object.assign(m, { me: PLAYER_ID }), dt, ear);
    // dopo `present`: chi cade e chi rinasce nello stesso passo non si confondono
    for (const e of back) if (e.type === 'respawn') this.view.respawn(m.get(e.id)!);
  }

  override frame(dt: number, alpha: number): void {
    super.frame(dt, alpha);
    for (const [id, b] of this.bubbles) {
      const s = this.match?.get(id), p = this.view.position(id);
      b.visible = !!s?.alive && s.guarded;
      if (b.visible && p) b.position.set(p.x, p.y + 0.95, p.z);
    }
  }

  get storm(): Wind | null {
    return this.arena?.storm ?? null;
  }
}
