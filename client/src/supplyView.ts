import * as T from 'three';
import { GRENADES, MEDKIT, claimSupply, grantFor, reachable, type Carrier, type Grant, type PhysicsWorld, type MoveState, type Supply } from '@uf/shared';
import { Parts } from './render/coast';
import { loadWeaponModel } from './weapons/models';
import type { WeaponController } from './weapons/controller';
import { tr } from './i18n';

/**
 * Colore dell'alone di ogni tipo di cassa: si riconosce da lontano che cosa contiene.
 *  ambra = armi e munizioni, verde = cassa medica, arancio = granate
 */
const GLOW: Record<string, number> = { [MEDKIT]: 0x58f08a, [GRENADES]: 0xff7a32 };
const AMBER = 0xffc24a;
const glowOf = (item: string) => GLOW[item] ?? AMBER;

/** Sfumatura verticale (piena in basso, trasparente in alto) per la colonna di luce. */
function beamTexture(): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 64);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/** Alone di una cassa: cerchio a terra, colonna di luce e un guscio luminoso attorno alla cassa. */
interface Glow {
  ring: T.MeshBasicMaterial;
  beam: T.MeshBasicMaterial;
  shell: T.MeshBasicMaterial;
}

function makeGlow(group: T.Group, color: number, beamTex: T.Texture): Glow {
  const common = { color, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false } as const;
  const ring = new T.MeshBasicMaterial({ ...common, side: T.DoubleSide });
  const ringMesh = new T.Mesh(new T.RingGeometry(0.78, 0.98, 40), ring);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.03;
  const beam = new T.MeshBasicMaterial({ ...common, map: beamTex, side: T.DoubleSide });
  const beamMesh = new T.Mesh(new T.CylinderGeometry(0.42, 0.6, 2.6, 20, 1, true), beam);
  beamMesh.position.y = 1.3;
  // guscio: una scatola appena più grande della cassa, vista "da dentro": ne disegna il contorno
  const shell = new T.MeshBasicMaterial({ ...common, side: T.BackSide });
  const shellMesh = new T.Mesh(new T.BoxGeometry(1.26, 0.78, 0.76), shell);
  shellMesh.position.y = 0.36;
  // valori di partenza (poi pulsano in `Supplies.update`)
  ring.opacity = 0.7;
  beam.opacity = 0.3;
  shell.opacity = 0.25;
  for (const m of [ringMesh, beamMesh, shellMesh]) {
    m.renderOrder = 5;
    m.name = 'Alone';
    group.add(m);
  }
  return { ring, beam, shell };
}

/** La cassa resta nello scenario. Il contenuto, il contrassegno e l'alone spariscono alla raccolta. */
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
  // cassa medica: valigetta chiara con una croce verde sul coperchio
  b.block(0xd8d2c0, [0, 0.5, 0], [0.62, 0.24, 0.4]);
  b.block(0x6a5a40, [0, 0.64, 0], [0.16, 0.035, 0.04]);
  b.block(0x2f8f4a, [0, 0.623, 0], [0.24, 0.008, 0.07]);
  b.block(0x2f8f4a, [0, 0.623, 0], [0.07, 0.008, 0.24]);
  const medkit = b.finish('Cassa medica');
  // cassa di granate: tre granate verde oliva in fila
  for (const x of [-0.2, 0, 0.2]) {
    b.cylinder(0x4b5434, [x, 0.47, 0], 0.055, 0.055, 0.13, 10);
    b.cylinder(0x6d6d66, [x, 0.55, 0], 0.02, 0.024, 0.04, 8);
    b.block(0x6d6d66, [x + 0.05, 0.5, 0], [0.012, 0.09, 0.02]);
  }
  const nades = b.finish('Granate');
  const beamTex = beamTexture();
  return points.map((p) => {
    const group = new T.Group();
    group.position.copy(p.pos);
    group.rotation.y = p.yaw;
    group.name = 'Rifornimento';
    scene.add(group);
    // il coperchio resta anche dopo la raccolta: è il contenuto che sparisce
    const content = new T.Group();
    content.name = 'Contenuto';
    group.add(new T.Mesh(cover.geometry, cover.material), content);
    const glow = makeGlow(content, glowOf(p.item), beamTex);
    if (p.item === 'ammo' || p.item === 'store') {
      const boxes = new T.Mesh(ammo.geometry, ammo.material);
      boxes.scale.x = p.item === 'store' ? 1 : 0.71;
      content.add(boxes);
    } else if (p.item === MEDKIT) content.add(new T.Mesh(medkit.geometry, medkit.material));
    else if (p.item === GRENADES) content.add(new T.Mesh(nades.geometry, nades.material));
    else {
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
          content.add(wrapper);
        })
        .catch(() => console.warn('Modello di raccolta non disponibile', p.item));
    }
    return { group, content, glow };
  });
}

/** Che cosa si prende: il nome dell'arma, quante munizioni, quanta vita o quante granate. */
const what = (g: Grant): string => {
  if (g.heal) return tr('+{n} vita', { n: g.heal });
  if (g.grenades) return tr('+{n} granate', { n: g.grenades });
  const n = /^\+(\d+) munizioni$/.exec(g.label)?.[1];
  return n ? tr('+{n} munizioni', { n }) : tr(g.label);
};

/** Nome della cassa nella scritta «E · …». */
const crateName = (item: string): string =>
  item === 'ammo' ? tr('Munizioni') : item === MEDKIT ? tr('Cassa medica') : item === GRENADES ? tr('Granate') : tr('Apri cassa');

/** Scritta quando la cassa non serve. */
const fullText = (item: string): string =>
  item === 'ammo'
    ? tr('Riserva piena · cambia equipaggiamento')
    : item === 'store'
      ? tr('Riserve piene')
      : item === MEDKIT
        ? tr('Vita al massimo')
        : item === GRENADES
          ? tr('Granate al massimo')
          : tr('Già in dotazione');

export class Supplies {
  readonly taken = new Set<number>();
  private readonly models: ReturnType<typeof supplyModels>;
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
    /** vita e granate di chi gioca (servono per le casse mediche e di granate) */
    private who: () => Carrier = () => ({ health: 100, grenades: 0 }),
    /** vita e granate ricevute: le applica chi gestisce la partita */
    private onGrant: (g: Grant) => void = () => {},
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
    for (const m of this.models) m.content.visible = true;
  }

  collected(id: number, grant?: Grant) {
    if (!this.models[id]) return;
    this.taken.add(id);
    this.models[id]!.content.visible = false;
    this.pending = 0;
    if (!grant) return;
    if (grant.equip) this.inventory.equip(grant.equip);
    this.inventory.slots.forEach((s, i) => (s.reserve = grant.reserves[i] ?? s.reserve));
    if (grant.heal || grant.grenades) this.onGrant(grant);
    this.notice = grant.equip ? `${tr('Raccolto')} · ${what(grant)}` : what(grant);
    this.until = performance.now() + 1450;
    this.sound();
  }

  update(state: MoveState, yaw: number, enabled: boolean, pressed: boolean, request?: (id: number) => void) {
    const time = performance.now();
    // alone che "respira": si nota anche con la coda dell'occhio
    const pulse = 0.5 + 0.5 * Math.sin(time / 420);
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
      const m = this.models[i]!;
      m.group.visible = d2 < 53 * 53;
      if (m.group.visible) {
        // da vicino l'alone si attenua un po' (non deve accecare mentre si apre la cassa)
        const near = Math.min(1, Math.sqrt(d2) / 6);
        m.glow.ring.opacity = (0.45 + 0.45 * pulse) * (0.5 + 0.5 * near);
        m.glow.beam.opacity = (0.18 + 0.22 * pulse) * near;
        m.glow.shell.opacity = (0.12 + 0.2 * pulse) * (0.6 + 0.4 * near);
      }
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
      const who = this.who();
      const proposal = grantFor(p.item, inv.slots, inv.active, who);
      if (proposal) {
        text = proposal.equip ? `${tr('Raccogli')} · ${what(proposal)}` : `${crateName(p.item)} · ${what(proposal)}`;
        key = 'E';
        if (pressed && this.pending <= time) {
          if (request) {
            request(best);
            this.pending = time + 440;
          } else {
            const grant = claimSupply(this.points, this.taken, best, feet, eye, this.clear, inv.slots, inv.active, who);
            if (grant) this.collected(best, grant);
          }
        }
      } else text = fullText(p.item);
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
