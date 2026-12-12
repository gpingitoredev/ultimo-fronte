import { beforeAll, describe, expect, it } from 'vitest';
import {
  Director, Match, MISSIONS, NavGrid, PhysicsWorld, RapierMotor, buildNormandy, DEFAULT_MOVEMENT, initPhysics,
  WEAPONS_BY_ID, parseSave, emptySave, validateMission, withCheckpoint, withCompleted,
  type DirectorEvent, type Mission,
} from '../src/index.js';

const M: Mission = {
  id: 'x', title: 'X', map: 'normandia', loadout: ['uf_bocage', 'uf_orne'],
  stages: [
    { id: 'a', start: { x: 0, z: 50, yaw: 0 }, objective: 'Vai', goal: { type: 'reach', area: { x: 0, z: 40, r: 3 } } },
    { id: 'b', checkpoint: 'Muro', start: { x: 0, z: 40, yaw: 0 }, objective: 'Elimina', goal: { type: 'eliminate', group: 'g' }, enemies: [{ group: 'g', x: 0, z: 20, loadout: ['uf_vire'] }] },
    { id: 'c', start: { x: 0, z: 30, yaw: 0 }, objective: 'Tieni', goal: { type: 'hold', area: { x: 0, z: 30, r: 5 }, seconds: 2 } },
  ],
};
const types = (e: DirectorEvent[]) => e.map((x) => x.type);

describe('regia della missione', () => {
  it('passa di tratto in tratto e finisce una volta sola', () => {
    const d = new Director(M);
    let alive = 1;
    const at = (x: number, z: number) => ({ pos: { x, z }, alive: () => alive });
    expect(types(d.begin())).toEqual(['stage']);
    expect(d.step(0.1, at(0, 50))).toEqual([]);
    // raggiunta l'area: nuovo tratto, che è anche un checkpoint
    expect(types(d.step(0.1, at(1, 41)))).toEqual(['checkpoint', 'stage']);
    expect(d.step(0.1, at(0, 40))).toEqual([]);
    alive = 0;
    expect(types(d.step(0.1, at(0, 40)))).toEqual(['stage']);
    // fuori dall'area il tempo non scorre
    for (let i = 0; i < 50; i++) d.step(0.1, at(0, 60));
    expect(d.done).toBe(false);
    const ev: DirectorEvent[] = [];
    for (let i = 0; i < 30; i++) ev.push(...d.step(0.1, at(0, 30)));
    expect(types(ev)).toEqual(['done']);
  });

  it('il ferito si prende con un tasto e si porta al riparo', () => {
    const m: Mission = { ...M, stages: [{ ...M.stages[0]!, goal: { type: 'carry', from: { x: 0, z: 0, r: 2 }, to: { x: 10, z: 0, r: 2 } }, cues: [{ at: 0, lines: ['m1_16'] }] }] };
    const d = new Director(m);
    const at = (x: number, use = false) => ({ pos: { x, z: 0 }, alive: () => 0, use });
    // arrivare senza averlo preso non vale, e nemmeno premere da lontano
    expect(d.step(0.1, at(10))).toEqual([]);
    expect(d.step(0.1, at(5, true))).toEqual([]);
    expect(d.target!.x).toBe(0);
    expect(types(d.step(0.1, at(1, true)))).toEqual(['cue']);
    expect(d.target!.x).toBe(10);
    expect(d.step(0.1, at(5))).toEqual([]);
    expect(types(d.step(0.1, at(9)))).toEqual(['done']);
  });

  it('le battute a metà di un obiettivo arrivano una volta sola', () => {
    const d = new Director({ ...M, stages: [{ ...M.stages[2]!, cues: [{ at: 1, lines: ['m1_18'] }] }] });
    const ev: DirectorEvent[] = [];
    for (let i = 0; i < 30; i++) ev.push(...d.step(0.1, { pos: { x: 0, z: 30 }, alive: () => 0 }));
    expect(types(ev)).toEqual(['cue', 'done']);
  });

  it('riparte dal tratto di un checkpoint senza ripetere quelli prima', () => {
    const d = new Director(M, 1);
    const e = d.begin();
    expect(types(e)).toEqual(['stage']);
    expect(d.stage.id).toBe('b');
  });

  it('trova gli errori nelle schede', () => {
    expect(validateMission(M)).toEqual([]);
    const bad: Mission = { ...M, stages: [{ ...M.stages[1]!, enemies: [] }, { ...M.stages[0]!, id: 'b' }] };
    const errors = validateMission(bad).join(' ');
    expect(errors).toContain('gruppo');
    expect(errors).toContain('ripetuto');
    for (const m of MISSIONS) expect(validateMission(m, (id) => WEAPONS_BY_ID.has(id)), m.id).toEqual([]);
  });
});

describe('salvataggio della campagna', () => {
  const cp = { mission: 'x', stage: 1, difficulty: 'veterano' as const, weapons: [{ id: 'uf_bocage', ammo: 12, reserve: 90 }], kills: 3, time: 41 };
  it('conserva il checkpoint e lo cancella a missione finita', () => {
    let s = withCheckpoint(emptySave(), cp);
    s = parseSave(JSON.stringify(s));
    expect(s.checkpoint).toEqual(cp);
    s = withCompleted(s, 'x', { kills: 5, time: 90 });
    expect(s.checkpoint).toBeNull();
    expect(s.completed.x).toEqual({ kills: 5, time: 90 });
    // rifarla peggio non cancella il tempo migliore
    expect(withCompleted(s, 'x', { kills: 1, time: 200 }).completed.x!.time).toBe(90);
  });
  it('un salvataggio rovinato o di un’altra versione non blocca il gioco', () => {
    for (const t of [null, '', '{', '[]', '{"v":99}', '{"v":1,"checkpoint":{"mission":4}}', '{"v":1,"completed":null}']) expect(parseSave(t)).toEqual(emptySave());
    // armi sconosciute: il checkpoint non è più valido
    expect(parseSave(JSON.stringify({ ...emptySave(), checkpoint: { ...cp, weapons: [{ id: 'boh', ammo: 1, reserve: 1 }] } })).checkpoint).toBeNull();
  });
});

describe('partita della campagna', () => {
  let physics: PhysicsWorld, nav: NavGrid;
  const map = buildNormandy();
  beforeAll(async () => {
    await initPhysics();
    physics = new PhysicsWorld(map);
    nav = new NavGrid(75, 2, physics.navProbe(map.terrain!.seaLevel));
  });
  const make = () => {
    const probe = physics.navProbe(map.terrain!.seaLevel);
    const m = new Match(
      { raycast: (o, d, t) => physics.raycast(o, d, t), clear: probe.clear, nav, makeMotor: () => new RapierMotor(physics, DEFAULT_MOVEMENT), movement: DEFAULT_MOVEMENT },
      [{ id: 1, name: 'Tom', faction: 'us', bot: null, team: 1, loadout: ['uf_bocage'], pos: at(0, 50), yaw: 0 }],
      { x: 0, z: 0, r: 500 }, 5, undefined, 'campaign',
    );
    return m;
  };
  const at = (x: number, z: number) => { const p = nav.point(nav.nearestWalkable(x, z, 6)); return { x: p.x, y: p.y + 0.1, z: p.z }; };
  const enemy = (id: number, x: number, z: number) => ({ id, name: 'Keller', faction: 'de', bot: 'recluta' as const, team: 2, loadout: ['uf_vire'], pos: at(x, z), yaw: Math.PI, guard: { x, z, r: 5 } });

  it('eliminare tutti non fa finire la partita, e la zona non fa danno', () => {
    const m = make();
    m.addSoldier(enemy(100, 0, 0));
    m.damage(100, 999, 1, 'torso', at(0, 0));
    expect(m.winner).toBeNull();
    for (let i = 0; i < 60 * 30; i++) m.step(1 / 60);
    expect(m.get(1)!.health).toBe(100);
    m.dispose();
  });

  it('chi gioca recupera la vita solo dopo qualche secondo senza colpi', () => {
    const m = make();
    m.addSoldier(enemy(100, 0, -60));
    m.damage(1, 60, 100, 'torso', at(0, 50));
    for (let i = 0; i < 60 * 3; i++) m.step(1 / 60);
    expect(m.get(1)!.health).toBe(40);
    for (let i = 0; i < 60 * 8; i++) m.step(1 / 60);
    expect(m.get(1)!.health).toBe(100);
    m.dispose();
  });

  it('chi è di guardia resta vicino al suo posto', () => {
    const m = make();
    m.addSoldier(enemy(100, 0, 0));
    let far = 0;
    for (let i = 0; i < 60 * 40; i++) {
      m.step(1 / 60);
      const p = m.get(100)!.move.pos;
      far = Math.max(far, Math.hypot(p.x, p.z));
    }
    expect(far).toBeLessThan(9);
    m.dispose();
  });
});
