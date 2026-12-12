/**
 * Armeria (tasto B o voce del menu):
 *   sinistra: armi divise per categoria (con miniatura)
 *   centro:   l'arma selezionata in 3D che ruota (trascinabile)
 *   destra:   statistiche in numeri e barre, pulsante per equipaggiarla
 *   in alto:  i due slot equipaggiati (primaria, secondaria)
 */
import './arsenal.css';
import * as THREE from 'three';
import { WEAPONS, type WeaponDef } from '@uf/shared';
import { loadWeaponModel } from '../weapons/models';

const GROUPS: { title: string; families: string[] }[] = [
  { title: 'Fucili d’assalto', families: ['fucile_assalto', 'carabina', 'bullpup'] },
  { title: 'Semiautomatici', families: ['semiautomatico'] },
  { title: 'Mitra', families: ['mitra'] },
  { title: 'Fucili a pompa', families: ['fucile_pompa', 'doppietta'] },
  { title: 'Precisione', families: ['precisione'] },
  { title: 'Pistole', families: ['pistola', 'revolver'] },
];

const MODE: Record<string, string> = { auto: 'Automatica', semi: 'Semiautomatica', bolt: 'Otturatore', pump: 'A pompa', break: 'Doppia canna' };
const FAMILY: Record<string, string> = {
  pistola: 'Pistola', revolver: 'Revolver', mitra: 'Mitra', fucile_assalto: 'Fucile d’assalto', carabina: 'Carabina', bullpup: 'Bullpup',
  semiautomatico: 'Semiautomatico', fucile_pompa: 'Fucile a pompa', doppietta: 'Doppietta', precisione: 'Fucile di precisione',
};

interface Stat {
  label: string;
  value: (w: WeaponDef) => number;
  text: (w: WeaponDef) => string;
}
const STATS: Stat[] = [
  { label: 'Danno', value: (w) => Math.min(100, w.damage * w.pellets), text: (w) => (w.pellets > 1 ? `${w.pellets} × ${w.damage}` : `${w.damage}`) },
  { label: 'Cadenza', value: (w) => w.rpm, text: (w) => `${w.rpm} colpi/min` },
  { label: 'Gittata', value: (w) => w.range.full, text: (w) => `${w.range.full} m` },
  { label: 'Precisione', value: (w) => 1 / (0.35 + w.spread.ads + w.recoil.pitch * 0.25), text: (w) => `rinculo ${w.recoil.pitch.toFixed(1)}°` },
  { label: 'Maneggevolezza', value: (w) => 1 / w.ads.time, text: (w) => `mira in ${Math.round(w.ads.time * 1000)} ms` },
  { label: 'Mobilità', value: (w) => w.moveMul - 0.8, text: (w) => `${Math.round(w.moveMul * 100)}%` },
];
const MAX = STATS.map((s) => Math.max(...WEAPONS.map(s.value)));

/** Anteprima 3D condivisa: un piccolo renderer con luci da studio. */
class Preview {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(28, 1, 0.01, 20);
  private readonly holder = new THREE.Group();
  private yaw = -1.32;
  private spin = 0;
  private size = 1;
  private depth = 1;
  private revision = 0;
  private dragging = false;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.canvas = this.renderer.domElement;
    this.scene.add(new THREE.HemisphereLight(0xeef2f6, 0x2a2622, 1.6));
    const key = new THREE.DirectionalLight(0xffe2b8, 2.6);
    key.position.set(-2, 3, 3);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 2.0);
    rim.position.set(2, 1, -3);
    this.scene.add(key, rim, this.holder);
    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.dragging = true;
    });
    this.canvas.addEventListener('lostpointercapture', () => (this.dragging = false));
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.dragging) this.yaw += e.movementX * 0.01;
    });
  }

  private mount(model: THREE.Object3D): void {
    this.holder.clear();
    const box = new THREE.Box3().setFromObject(model);
    model.position.sub(box.getCenter(new THREE.Vector3()));
    this.holder.add(model);
    const dims = box.getSize(new THREE.Vector3());
    this.size = Math.hypot(dims.z, dims.x);
    this.depth = dims.y;
  }

  async show(id: string): Promise<void> {
    const revision = ++this.revision;
    const model = await loadWeaponModel(id);
    if (revision !== this.revision) return;
    this.mount(model);
    this.yaw = -1.32;
    this.spin = 0;
  }

  private paint(w: number, h: number, thumb: boolean): void {
    if (!w || !h) return;
    const ratio = this.renderer.getPixelRatio();
    if (this.canvas.width !== Math.floor(w * ratio) || this.canvas.height !== Math.floor(h * ratio))
      this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    const span = Math.max(this.depth * 1.52, this.size / this.cam.aspect, this.size * .49);
    const distance = span * (thumb ? 1.09 : 1.26) / (2 * Math.tan(THREE.MathUtils.degToRad(this.cam.fov * .5)));
    this.cam.position.set(0, thumb ? .018 * this.size : .19 * this.size, distance);
    this.cam.lookAt(0, 0, 0);
    this.cam.updateProjectionMatrix();
    this.renderer.render(this.scene, this.cam);
  }

  async thumb(id: string): Promise<string> {
    // Conserva l'anteprima scelta durante il caricamento delle miniature.
    const model = await loadWeaponModel(id);
    const old = this.holder.children[0], size = this.size, depth = this.depth;
    this.mount(model);
    this.holder.rotation.set(0, -Math.PI / 2, 0);
    this.paint(220, 90, true);
    const src = this.canvas.toDataURL('image/png');
    this.holder.clear();
    if (old) this.holder.add(old);
    this.size = size;
    this.depth = depth;
    return src;
  }

  frame(dt: number, w: number, h: number): void {
    if (!this.dragging) this.spin += Math.min(dt, .1) * .63;
    this.holder.rotation.set(.08, this.yaw + Math.sin(this.spin) * .24, -.032);
    this.paint(w, h, false);
  }
}

export class Arsenal {
  private readonly el: HTMLDivElement;
  private readonly preview = new Preview();
  private thumbs = new Map<string, string>();
  private selected: WeaponDef;
  isOpen = false;
  private raf = 0;

  constructor(
    root: HTMLElement,
    private readonly onPick: (id: string) => void,
    private readonly current: () => string[],
    private readonly items:readonly WeaponDef[]=WEAPONS,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'armory';
    document.body.appendChild(this.el);
    void root;
    this.selected = this.items[0]!;
  }

  async open(): Promise<void> {
    this.isOpen = true;
    this.el.classList.add('open');
    document.exitPointerLock();
    const eq = this.current();
    this.selected = this.items.find((w) => w.id === eq[0]) ?? this.items[0]!;
    this.render();
    void this.preview.show(this.selected.model);
    let last = performance.now();
    const loop = (t: number) => {
      if (!this.isOpen) return;
      const host = this.el.querySelector('.a-stage') as HTMLElement | null;
      if (host) {
        if (this.preview.canvas.parentElement !== host) host.appendChild(this.preview.canvas);
        this.preview.frame((t - last) / 1000, host.clientWidth, host.clientHeight);
      }
      last = t;
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    if (this.thumbs.size === 0) {
      await Promise.all(this.items.map(async w => {
        this.thumbs.set(w.id, await this.preview.thumb(w.model));
      }));
      if (this.isOpen) this.render();
    }
  }

  close(): void {
    this.isOpen = false;
    cancelAnimationFrame(this.raf);
    this.el.classList.remove('open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else void this.open();
  }

  private select(id: string): void {
    this.selected = this.items.find((w) => w.id === id)!;
    void this.preview.show(this.selected.model);
    this.render();
  }

  private render(): void {
    const eq = this.current();
    const w = this.selected;
    const slotCard = (i: number) => {
      const def = this.items.find((x) => x.id === eq[i]);
      return `<div class="a-slot ${i === (w.slot === 'primaria' ? 0 : 1) ? 'target' : ''}">
        <small>${i === 0 ? 'Primaria' : 'Secondaria'}</small><b>${def?.name ?? '—'}</b>
        ${def && this.thumbs.get(def.id) ? `<img src="${this.thumbs.get(def.id)}" alt="">` : ''}</div>`;
    };
    const equipped = eq.includes(w.id);
    this.el.innerHTML = `
      <header class="a-top">
        <div class="a-title"><small>${this.items === WEAPONS ? 'Equipaggiamento' : 'Normandia · 1944'}</small>Armeria</div>
        <div class="a-slots">${slotCard(0)}${slotCard(1)}</div>
        <button class="a-close"><i class="kbd">Esc</i>Chiudi</button>
      </header>
      <aside class="a-list">
        ${GROUPS.filter(g=>this.items.some(w=>g.families.includes(w.family))).map(
          (g) => `<h4>${this.items!==WEAPONS && g.families.includes('carabina')?'Carabine':g.title}</h4>${this.items.filter((x) => g.families.includes(x.family))
            .map(
              (x) => `<button class="a-item ${x.id === w.id ? 'sel' : ''} ${eq.includes(x.id) ? 'eq' : ''}" data-id="${x.id}">
                ${this.thumbs.get(x.id) ? `<img src="${this.thumbs.get(x.id)}" alt="">` : '<span class="ph"></span>'}
                <span>${x.name}</span></button>`,
            )
            .join('')}`,
        ).join('')}
      </aside>
      <section class="a-stage">
        <div class="a-stage-hint">Trascina per ruotare</div>
      </section>
      <section class="a-info">
        <small class="a-fam">${FAMILY[w.family]} · ${MODE[w.mode]} · ${w.slot}</small>
        <h2>${w.name}</h2>
        <div class="a-ammo"><b>${w.magazine}</b><span>colpi</span><b>${w.reserve}</b><span>di riserva</span><b>${(w.reloadPerShell || w.reloadTime).toFixed(1)}s</b><span>${w.reloadPerShell ? 'per colpo' : 'ricarica'}</span></div>
        <div class="a-stats">
          ${STATS.map((s, i) => `<div class="a-stat"><label>${s.label}</label><div class="bar"><i style="width:${Math.max(4, Math.round((s.value(w) / MAX[i]!) * 100))}%"></i></div><output>${s.text(w)}</output></div>`).join('')}
        </div>
        <div class="a-extra">Testa ×${w.headMul} · gambe ×${w.limbMul} · ingrandimento ${w.ads.zoom}× ${w.ads.scope ? '(cannocchiale)' : ''} · proiettile ${w.bulletSpeed} m/s</div>
        <button class="a-equip ${equipped ? 'done' : ''}">${equipped ? 'Equipaggiata' : `Equipaggia come ${w.slot}`}</button>
      </section>`;
    this.el.querySelector<HTMLButtonElement>('.a-close')!.onclick = () => this.close();
    this.el.querySelectorAll<HTMLButtonElement>('.a-item').forEach((b) => (b.onclick = () => this.select(b.dataset.id!)));
    this.el.querySelector<HTMLButtonElement>('.a-equip')!.onclick = () => {
      this.onPick(w.id);
      this.render();
    };
  }
}
