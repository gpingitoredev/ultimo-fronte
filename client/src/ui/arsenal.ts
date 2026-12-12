/**
 * Armeria (tasto B o voce del menu):
 *   sinistra: armi divise per categoria (con miniatura)
 *   centro:   l'arma selezionata in 3D che ruota (trascinabile)
 *   destra:   statistiche in numeri e barre, pulsante per equipaggiarla
 *   in alto:  i due slot equipaggiati (primaria, secondaria)
 */
import './arsenal.css';
import * as THREE from 'three';
import { ATELIER44, WEAPONS, type WeaponDef } from '@uf/shared';
import { loadWeaponModel } from '../weapons/models';
import { tr } from '../i18n';

const series = new Map(ATELIER44.map((obj, index) => [obj.id, { ...obj, index: index + 1 }]));

const GROUPS: { title: string; families: string[] }[] = [
  { title: tr('Fucili d’assalto'), families: ['fucile_assalto', 'carabina', 'bullpup'] },
  { title: tr('Semiautomatici'), families: ['semiautomatico'] },
  { title: tr('Mitra|gruppo'), families: ['mitra'] },
  { title: tr('Fucili a pompa'), families: ['fucile_pompa', 'doppietta'] },
  { title: tr('Precisione|gruppo'), families: ['precisione'] },
  { title: tr('Pistole'), families: ['pistola', 'revolver'] },
];

const MODE: Record<string, string> = { auto: tr('Automatica'), semi: tr('Semiautomatica'), bolt: tr('Otturatore'), pump: tr('A pompa'), break: tr('Doppia canna') };
const FAMILY: Record<string, string> = {
  pistola: tr('Pistola'), revolver: tr('Revolver'), mitra: tr('Mitra'), fucile_assalto: tr('Fucile d’assalto'), carabina: tr('Carabina'), bullpup: tr('Bullpup'),
  semiautomatico: tr('Semiautomatico'), fucile_pompa: tr('Fucile a pompa'), doppietta: tr('Doppietta'), precisione: tr('Fucile di precisione'),
};

interface Stat {
  label: string;
  value: (w: WeaponDef) => number;
  text: (w: WeaponDef) => string;
}
const STATS: Stat[] = [
  { label: tr('Danno'), value: (w) => Math.min(100, w.damage * w.pellets), text: (w) => (w.pellets > 1 ? `${w.pellets} × ${w.damage}` : `${w.damage}`) },
  { label: tr('Cadenza'), value: (w) => w.rpm, text: (w) => tr('{n} colpi/min', { n: w.rpm }) },
  { label: tr('Gittata'), value: (w) => w.range.full, text: (w) => `${w.range.full} m` },
  { label: tr('Precisione'), value: (w) => 1 / (0.35 + w.spread.ads + w.recoil.pitch * 0.25), text: (w) => tr('rinculo {n}°', { n: w.recoil.pitch.toFixed(1) }) },
  { label: tr('Maneggevolezza'), value: (w) => 1 / w.ads.time, text: (w) => tr('mira in {n} ms', { n: Math.round(w.ads.time * 1000) }) },
  { label: tr('Mobilità'), value: (w) => w.moveMul - 0.8, text: (w) => `${Math.round(w.moveMul * 100)}%` },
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
  private tilt = .12;
  private manual = false;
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
      this.manual = true;
    });
    this.canvas.addEventListener('lostpointercapture', () => (this.dragging = false));
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw += e.movementX * 0.01;
      this.tilt = THREE.MathUtils.clamp(this.tilt + e.movementY * .01, -.8, .8);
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
    this.tilt = .12;
    this.manual = false;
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
    this.holder.rotation.set(0, -Math.PI / 2, 0, 'YXZ');
    this.paint(220, 90, true);
    const src = this.canvas.toDataURL('image/png');
    this.holder.clear();
    if (old) this.holder.add(old);
    this.size = size;
    this.depth = depth;
    return src;
  }

  frame(dt: number, w: number, h: number): void {
    if (!this.manual) this.spin += Math.min(dt, .1) * .63;
    this.holder.rotation.set(this.tilt, this.yaw + Math.sin(this.spin) * .2, -.032, 'YXZ');
    this.paint(w, h, false);
  }
}

export class Arsenal {
  private readonly el: HTMLDivElement;
  private readonly preview = new Preview();
  private thumbs = new Map<string, string>();
  private previews?: Promise<void>;
  private selected: WeaponDef;
  isOpen = false;
  private raf = 0;

  constructor(
    root: HTMLElement,
    private readonly onPick: (id: string) => void,
    private readonly current: () => string[],
    private readonly items: readonly WeaponDef[] = WEAPONS,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'armory';
    document.body.appendChild(this.el);
    void root;
    this.selected = this.items[0]!;
  }

  async open(): Promise<void> {
    if (this.isOpen) return;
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
    if (this.thumbs.size < this.items.length) {
      this.previews ??= Promise.all(this.items.map(async w => {
        if (this.thumbs.has(w.id)) return;
        try {
          this.thumbs.set(w.id, await this.preview.thumb(w.model));
        } catch {
          console.warn('Miniatura non disponibile', w.name);
        }
      })).then(() => { this.previews = undefined; });
      await this.previews;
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
    const original = series.get(w.id);
    const oldList = this.el.querySelector('.a-list');
    const scroll = oldList?.scrollTop ?? 0;
    const atelier = this.items.filter(x => series.has(x.id));
    const classic = this.items.filter(x => !series.has(x.id));
    const item = (x: WeaponDef) => `<button type="button" class="a-item ${x.id === w.id ? 'sel' : ''} ${eq.includes(x.id) ? 'eq' : ''}"
      data-id="${x.id}" aria-pressed="${x.id === w.id}" aria-label="${tr(x.name)}">
        ${this.thumbs.get(x.id) ? `<img src="${this.thumbs.get(x.id)}" alt="">` : '<span class="ph"></span>'}
        <span>${tr(x.name)}</span>${original ? `<small>${FAMILY[x.family]}</small>` : ''}</button>`;
    const slotCard = (i: number) => {
      const def = this.items.find((x) => x.id === eq[i]);
      return `<div class="a-slot ${i === (w.slot === 'primaria' ? 0 : 1) ? 'target' : ''}">
        <small>${i === 0 ? tr('Primaria') : tr('Secondaria')}</small><b>${def ? tr(def.name) : '—'}</b>
        ${def && this.thumbs.get(def.id) ? `<img src="${this.thumbs.get(def.id)}" alt="">` : ''}</div>`;
    };
    const equipped = eq.includes(w.id);
    this.el.innerHTML = `
      <header class="a-top">
        <div class="a-title"><small>${this.items === WEAPONS ? tr('Equipaggiamento') : tr('Normandia · 1944')}</small>${tr('Armeria')}</div>
        <div class="a-slots">${slotCard(0)}${slotCard(1)}</div>
        <button class="a-close"><i class="kbd">Esc</i>${tr('Chiudi')}</button>
      </header>
      <aside class="a-list ${original ? 'a-series' : ''}">
        ${atelier.length ? `<div class="a-filter">
          <button data-set="atelier" aria-pressed="${!!original}">${tr('Serie 44')} <b>${atelier.length}</b></button>
          <button data-set="classic" aria-pressed="${!original}">${tr('Classici')} <b>${classic.length}</b></button>
        </div>` : ''}
        ${original ? atelier.map(item).join('') : GROUPS.map(g => {
          const group = classic.filter(x => g.families.includes(x.family));
          if (!group.length) return '';
          const label = atelier.length && g.families.includes('carabina') ? tr('Carabine') : g.title;
          return `<h4>${label}</h4>${group.map(item).join('')}`;
        }).join('')}
      </aside>
      <section class="a-stage">
        ${original ? `<div class="a-plate"><b>N° ${String(original.index).padStart(2, '0')}</b>
          <span>${tr(original.finish)}</span></div>` : ''}
        <div class="a-stage-hint">${tr('Trascina per ruotare')}</div>
      </section>
      <section class="a-info">
        <small class="a-fam">${FAMILY[w.family]} · ${MODE[w.mode]} · ${tr(w.slot)}</small>
        <h2>${tr(w.name)}</h2>
        <div class="a-ammo"><b>${w.magazine}</b><span>${tr('colpi')}</span><b>${w.reserve}</b><span>${tr('di riserva')}</span><b>${(w.reloadPerShell || w.reloadTime).toFixed(1)}s</b><span>${w.reloadPerShell ? tr('per colpo') : tr('ricarica')}</span></div>
        <div class="a-stats">
          ${STATS.map((s, i) => `<div class="a-stat"><label>${s.label}</label><div class="bar"><i style="width:${Math.max(4, Math.round((s.value(w) / MAX[i]!) * 100))}%"></i></div><output>${s.text(w)}</output></div>`).join('')}
        </div>
        <div class="a-extra">${tr('Testa')} ×${w.headMul} · ${tr('gambe')} ×${w.limbMul} · ${tr('ingrandimento')} ${w.ads.zoom}× ${w.ads.scope ? tr('(cannocchiale)') : ''} · ${tr('proiettile')} ${w.bulletSpeed} m/s</div>
        <button class="a-equip ${equipped ? 'done' : ''}">${equipped ? tr('Equipaggiata') : tr('Equipaggia come {slot}', { slot: tr(w.slot) })}</button>
      </section>`;
    const list = this.el.querySelector<HTMLElement>('.a-list')!;
    list.scrollTop = scroll;
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
    list.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((btn) => {
      btn.onclick = () => {
        if (btn.getAttribute('aria-pressed') === 'true') return;
        const choices = btn.dataset.set === 'atelier' ? atelier : classic;
        list.scrollTop = 0;
        this.select((choices.find(x => eq.includes(x.id)) ?? choices[0]!).id);
      };
    });
    this.el.querySelector<HTMLButtonElement>('.a-close')!.onclick = () => this.close();
    this.el.querySelectorAll<HTMLButtonElement>('.a-item').forEach((b) => (b.onclick = () => this.select(b.dataset.id!)));
    this.el.querySelector<HTMLButtonElement>('.a-equip')!.onclick = () => {
      if (equipped) return;
      this.onPick(w.id);
      this.render();
    };
  }
}
