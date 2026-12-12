import * as T from 'three';
import { claimSupply, grantFor, reachable, type Grant, type PhysicsWorld, type MoveState, type Supply } from '@uf/shared';
import { Parts } from './render/coast';
import { loadWeaponModel } from './weapons/models';
import type { WeaponController } from './weapons/controller';
import { tr } from './i18n';

/** La cassa resta nello scenario. Il contenuto e il contrassegno spariscono alla raccolta. */
export function supplyModels(scene: T.Scene, points: readonly Supply[]) {
  const b = new Parts();
  for (let i = 0; i < 5; i++) b.block(i % 2 ? 0x927752 : 0x88704c, [0, 0.36, (i - 2) * 0.119], [1.14, 0.043, 0.115]);
  for (const s of [-1, 1]) {
    b.block(0xc39548, [s * 0.421, 0.389, 0], [0.073, 0.022, 0.607]);
    b.block(0xdfb363, [s * 0.421, 0.218, 0.314], [0.073, 0.34, 0.023]);
    b.block(0x463c2d, [s * 0.421, 0.287, 0.326], [0.104, 0.094, 0.035]);
  }
  const cover = b.finish('Coperchio');
  for (const s of [-1, 1]) {
    b.block(0x4c543a, [s * 0.216, 0.507, 0], [0.408, 0.238, 0.357]);
    b.block(0x8e8652, [s * 0.216, 0.619, 0], [0.442, 0.052, 0.377]);
    b.block(0xe4c984, [s * 0.216, 0.536, 0.184], [0.198, 0.073, 0.018]);
  }
  const ammo = b.finish('Scorte');
  return points.map((p) => {
    const group = new T.Group();
    group.position.copy(p.pos);
    group.rotation.y = p.yaw;
    group.name = 'Rifornimento';
    scene.add(group);
    group.add(new T.Mesh(cover.geometry, cover.material));
    if (p.item === 'ammo' || p.item === 'store') {
      const boxes = new T.Mesh(ammo.geometry, ammo.material);
      boxes.scale.x = p.item === 'store' ? 1 : 0.71;
      group.add(boxes);
    } else {
      void loadWeaponModel(p.item)
        .then((model) => {
          const wrapper = new T.Group();
          wrapper.add(model);
          model.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YXZ');
          const bb = new T.Box3().setFromObject(model);
          const mid = bb.getCenter(new T.Vector3());
          model.position.set(-mid.x, -bb.min.y, -mid.z);
          wrapper.position.y = 0.414;
          wrapper.rotation.y = 0.118;
          group.add(wrapper);
        })
        .catch(() => console.warn('Modello di raccolta non disponibile', p.item));
    }
    return group;
  });
}

/** Che cosa si prende: il nome dell'arma o quante munizioni. */
const what = (g: Grant): string => {
  const n = /^\+(\d+) munizioni$/.exec(g.label)?.[1];
  return n ? tr('+{n} munizioni', { n }) : tr(g.label);
};

export class Supplies {
  readonly taken = new Set<number>();
  private readonly models: T.Group[];
  private readonly prompt = document.createElement('div');
  private readonly key = document.createElement('kbd');
  private readonly label = document.createElement('span');
  private readonly clear;
  private notice = '';
  private until = 0;
  private pending = 0;
  constructor(
    scene: T.Scene,
    root: HTMLElement,
    private points: readonly Supply[],
    private inventory: WeaponController,
    private physics: PhysicsWorld,
    private sound: () => void,
  ) {
    this.models = supplyModels(scene, points);
    this.clear = physics.segmentClear.bind(physics);
    this.prompt.className = 'supply-action';
    this.prompt.setAttribute('role', 'status');
    this.key.className = 'kbd';
    this.prompt.append(this.key, this.label);
    root.appendChild(this.prompt);
    this.reset();
  }

  reset() {
    this.taken.clear();
    this.until = this.pending = 0;
    this.prompt.hidden = true;
    for (const obj of this.models) obj.visible = true;
  }

  collected(id: number, grant?: Grant) {
    if (!this.models[id]) return;
    this.taken.add(id);
    this.models[id]!.visible = false;
    this.pending = 0;
    if (!grant) return;
    if (grant.equip) this.inventory.equip(grant.equip);
    this.inventory.slots.forEach((s, i) => (s.reserve = grant.reserves[i] ?? s.reserve));
    this.notice = grant.equip ? `${tr('Raccolto')} · ${what(grant)}` : what(grant);
    this.until = performance.now() + 1450;
    this.sound();
  }

  update(state: MoveState, yaw: number, enabled: boolean, pressed: boolean, request?: (id: number) => void) {
    const time = performance.now();
    const feet = state.pos,
      eye = state.crouching ? 0.95 : 1.62;
    let best = -1,
      score = Infinity;
    for (let i = 0; i < this.points.length; i++) {
      if (this.taken.has(i)) continue;
      const p = this.points[i]!;
      const dx = p.pos.x - feet.x,
        dz = p.pos.z - feet.z;
      const d2 = dx * dx + dz * dz;
      this.models[i]!.visible = d2 < 53 * 53;
      if (!enabled || state.vault || d2 > 5.53) continue;
      const forward = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
      if (forward < -0.52) continue;
      const rank = d2 - 0.72 * forward;
      if (rank < score && reachable(p, feet, eye, this.clear)) {
        best = i;
        score = rank;
      }
    }
    let text = '',
      key = '';
    if (best >= 0) {
      const p = this.points[best]!;
      const inv = this.inventory;
      const proposal = grantFor(p.item, inv.slots, inv.active);
      if (proposal) {
        text = proposal.equip
          ? `${tr('Raccogli')} · ${what(proposal)}`
          : `${p.item === 'ammo' ? tr('Munizioni') : tr('Apri cassa')} · ${what(proposal)}`;
        key = 'E';
        if (pressed && this.pending <= time) {
          if (request) {
            request(best);
            this.pending = time + 440;
          } else {
            const grant = claimSupply(this.points, this.taken, best, feet, eye, this.clear, inv.slots, inv.active);
            if (grant) this.collected(best, grant);
          }
        }
      } else
        text =
          p.item === 'ammo'
            ? tr('Riserva piena · cambia equipaggiamento')
            : p.item === 'store'
              ? tr('Riserve piene')
              : tr('Già in dotazione');
    }
    if (enabled && !text && state.grounded && !state.vault) {
      for (const w of this.physics.windows) {
        const dx = feet.x - w.x,
          dz = feet.z - w.z;
        if (Math.abs(w.y - feet.y) > 0.37 || dx * dx + dz * dz > 2.42) continue;
        if (
          Math.abs(dx * w.nz - dz * w.nx) < 0.61 &&
          Math.sign(dx * w.nx + dz * w.nz) * (Math.sin(yaw) * w.nx + Math.cos(yaw) * w.nz) > 0.65
        ) {
          text = tr('Scavalca');
          key = tr('W + Spazio');
          break;
        }
      }
    }
    if (time < this.until) {
      text = this.notice;
      key = '';
    }
    this.prompt.hidden = !enabled || !text;
    this.key.hidden = !key;
    if (this.key.textContent !== key) this.key.textContent = key;
    if (this.label.textContent !== text) this.label.textContent = text;
  }
}
