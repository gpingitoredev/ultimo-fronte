/**
 * Granate, casse mediche e casse di granate, durata della partita.
 * Le regole stanno in `shared/`: qui si controlla che il server le applichi bene.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { NavGrid } from '../src/br/navgrid.js';
import { buildNormandy } from '../src/maps/normandia/index.js';
import { PhysicsWorld, initPhysics } from '../src/physics/world.js';
import { GRENADE, GRENADE_NAME, blastDamage, stepGrenade, throwVelocity } from '../src/weapons/grenade.js';
import { GRENADES, GRENADE_CRATE, MEDKIT, MEDKIT_HEAL, grantFor } from '../src/supplies.js';
import { MATCH_PACE, matchLength } from '../src/net/protocol.js';

beforeAll(async () => {
  await initPhysics();
});

describe('granata da sola', () => {
  it('il danno cala con la distanza e finisce al bordo del raggio', () => {
    expect(blastDamage(0)).toBe(GRENADE.damage);
    expect(blastDamage(2)).toBeGreaterThan(blastDamage(4));
    expect(blastDamage(GRENADE.radius)).toBe(0);
    expect(blastDamage(GRENADE.radius + 5)).toBe(0);
  });

  it('il lancio va dove si guarda, un po’ verso l’alto', () => {
    // yaw 0 = verso -Z
    const v = throwVelocity(0, 0);
    expect(v.z).toBeLessThan(-GRENADE.speed * 0.9);
    expect(Math.abs(v.x)).toBeLessThan(1e-9);
    expect(v.y).toBeCloseTo(GRENADE.lift);
  });

  it('cade, rimbalza sul pavimento, si ferma e la miccia arriva a zero', () => {
    // mondo finto: solo un pavimento a y = 0
    const floor = (o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, maxT: number) => {
      if (d.y >= 0) return null;
      const t = -o.y / d.y;
      return t >= 0 && t <= maxT ? { t, surface: 'terra', normal: { x: 0, y: 1, z: 0 }, point: { x: o.x + d.x * t, y: 0, z: o.z + d.z * t } } : null;
    };
    const g = { id: 1, owner: 1, pos: { x: 0, y: 1.6, z: 0 }, vel: throwVelocity(0, 0.3), fuse: GRENADE.fuse, rest: false };
    let minY = Infinity;
    for (let i = 0; i < GRENADE.fuse * 60; i++) {
      stepGrenade(g, 1 / 60, floor);
      minY = Math.min(minY, g.pos.y);
    }
    expect(minY).toBeGreaterThan(-0.05); // non passa attraverso il pavimento
    expect(g.pos.z).toBeLessThan(-5); // è andata avanti
    expect(g.fuse).toBeLessThanOrEqual(1e-9);
  });
});

describe('casse', () => {
  it('la cassa medica cura fino a 100, ma non se si sta già bene', () => {
    expect(grantFor(MEDKIT, [], 0, { health: 20, grenades: 0 })?.heal).toBe(MEDKIT_HEAL);
    expect(grantFor(MEDKIT, [], 0, { health: 85, grenades: 0 })?.heal).toBe(15);
    expect(grantFor(MEDKIT, [], 0, { health: 100, grenades: 0 })).toBeNull();
  });

  it('la cassa di granate ne dà qualcuna, senza superare il massimo', () => {
    expect(grantFor(GRENADES, [], 0, { health: 100, grenades: 0 })?.grenades).toBe(GRENADE_CRATE);
    expect(grantFor(GRENADES, [], 0, { health: 100, grenades: GRENADE.max - 1 })?.grenades).toBe(1);
    expect(grantFor(GRENADES, [], 0, { health: 100, grenades: GRENADE.max })).toBeNull();
  });
});

describe('durata della partita', () => {
  it('dalla rete passano solo le durate previste', () => {
    expect(matchLength('lunghissima')).toBe('lunghissima');
    expect(matchLength('infinita')).toBe('lunga');
    expect(matchLength(42)).toBe('lunga');
    expect(MATCH_PACE.lunga).toBeGreaterThan(MATCH_PACE.normale);
  });
});

describe('granate in partita', () => {
  it('si lancia, esplode, ferisce chi è vicino; il server rifiuta i lanci impossibili', async () => {
    const { Match, spreadSpawns, randomLoadout } = await import('../src/br/match.js');
    const { RapierMotor } = await import('../src/physics/world.js');
    const { createMovementParams } = await import('../src/config/movement.js');
    const { Rng } = await import('../src/maps/borgo/rng.js');
    const map = buildNormandy();
    const phys = new PhysicsWorld(map);
    const probe = phys.navProbe(map.terrain!.seaLevel);
    const nav = new NavGrid(map.terrain!.half, 2, probe);
    const movement = createMovementParams();
    const rng = new Rng(5);
    const circle = { x: 0, z: -5, r: 78 };
    const [p, q] = spreadSpawns(nav, 2, rng, circle, 32, (a, b) => phys.segmentClear(a, b));
    const world = { raycast: phys.raycast.bind(phys), clear: probe.clear, nav, makeMotor: () => new RapierMotor(phys, movement), movement };
    // due giocatori (non bot) a un metro e mezzo uno dall'altro, e un terzo lontano
    // (con due soli, se chi lancia si elimina da solo la partita finisce subito)
    const inits = [p!, { x: p!.x + 1.5, y: p!.y, z: p!.z }, q!].map((pos, i) => ({ id: i + 1, name: `G${i}`, faction: 'us', bot: null, loadout: randomLoadout(rng, 'veterano'), pos, yaw: 0 }));
    const normal = new Match(world, inits, circle, 5);
    const long = new Match(world, inits.map((s) => ({ ...s, id: s.id + 10 })), circle, 5, undefined, 'br', MATCH_PACE.lunghissima);
    // la durata scelta allunga davvero la zona
    expect(long.zone.totalTime).toBeCloseTo(normal.zone.totalTime * MATCH_PACE.lunghissima, 3);
    long.dispose();

    const match = normal;
    for (let i = 0; i < 30; i++) match.step(1 / 60); // i soldati si appoggiano a terra
    const a = match.get(1)!;
    const b = match.get(2)!;
    expect(a.grenades).toBe(GRENADE.start);
    const eye = { x: a.move.pos.x, y: a.move.pos.y + 1.6, z: a.move.pos.z };

    // lanci impossibili: da lontano, troppo forte, numeri rotti
    expect(match.throwGrenade(1, { x: eye.x + 20, y: eye.y, z: eye.z }, { x: 0, y: 0, z: 0 })).toBe(false);
    expect(match.throwGrenade(1, eye, { x: 0, y: 0, z: -500 })).toBe(false);
    expect(match.throwGrenade(1, eye, { x: Number.NaN, y: 0, z: 0 })).toBe(false);
    expect(a.grenades).toBe(GRENADE.start);

    // lasciata cadere ai piedi
    expect(match.throwGrenade(1, eye, { x: 0, y: 0, z: 0 })).toBe(true);
    expect(a.grenades).toBe(GRENADE.start - 1);
    // subito dopo no: c'è un attimo d'attesa tra un lancio e l'altro
    expect(match.throwGrenade(1, eye, { x: 0, y: 0, z: 0 })).toBe(false);

    let blasts = 0;
    let hitByNade = false;
    for (let i = 0; i < (GRENADE.fuse + 0.5) * 60; i++) {
      match.step(1 / 60);
      for (const e of match.events) {
        if (e.type === 'blast') blasts++;
        if ((e.type === 'kill' && e.weapon === GRENADE_NAME) || (e.type === 'hit' && e.victim === 2)) hitByNade = true;
      }
      match.events.length = 0;
    }
    expect(blasts).toBe(1);
    expect(hitByNade).toBe(true);
    expect(!b.alive || b.health < 100).toBe(true);
    expect(match.grenades.length).toBe(0);
    match.dispose();
  }, 60000);
});
