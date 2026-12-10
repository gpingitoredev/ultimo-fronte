/**
 * Arsenale (tasto B): tutte le armi divise per famiglia, con anteprima 3D e statistiche.
 * Cliccando un'arma la si equipaggia nello slot attivo (primaria o secondaria).
 */
import * as THREE from 'three';
import { WEAPONS, type WeaponDef } from '@uf/shared';
import { loadWeaponModel } from '../weapons/models';

const GROUPS: { title: string; families: string[] }[] = [
  { title: 'Fucili d’assalto e carabine', families: ['fucile_assalto', 'carabina', 'bullpup'] },
  { title: 'Semiautomatici', families: ['semiautomatico'] },
  { title: 'Mitra', families: ['mitra'] },
  { title: 'Fucili a pompa', families: ['fucile_pompa', 'doppietta'] },
  { title: 'Fucili di precisione', families: ['precisione'] },
  { title: 'Pistole e revolver', families: ['pistola', 'revolver'] },
];

const maxOf = (f: (w: WeaponDef) => number) => Math.max(...WEAPONS.map(f));
const STATS: { label: string; f: (w: WeaponDef) => number }[] = [
  { label: 'Danno', f: (w) => Math.min(100, w.damage * w.pellets) },
  { label: 'Cadenza', f: (w) => w.rpm },
  { label: 'Gittata', f: (w) => w.range.full },
  { label: 'Precisione', f: (w) => 1 / (0.4 + w.spread.ads + w.recoil.pitch * 0.3) },
  { label: 'Mobilità', f: (w) => w.moveMul - 0.8 },
];
const MAX = STATS.map((s) => maxOf(s.f));

/** Disegna l'anteprima di un'arma in un'immagine (una volta sola). */
async function renderThumbs(ids: string[]): Promise<Map<string, string>> {
  const W = 300, H = 130;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff2dc, 0x3a3226, 2.2));
  const key = new THREE.DirectionalLight(0xffe0b0, 2.5);
  key.position.set(-1, 2, 2);
  scene.add(key);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  const out = new Map<string, string>();
  for (const id of ids) {
    const model = await loadWeaponModel(id);
    // di lato, canna verso destra
    model.rotation.y = -Math.PI / 2;
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const half = Math.max(size.x / 2, (size.y / 2) * (W / H)) * 1.1;
    cam.left = -half;
    cam.right = half;
    cam.top = half * (H / W);
    cam.bottom = -half * (H / W);
    cam.position.set(c.x, c.y, c.z + 3);
    cam.lookAt(c);
    cam.updateProjectionMatrix();
    renderer.render(scene, cam);
    out.set(id, renderer.domElement.toDataURL('image/png'));
    scene.remove(model);
  }
  renderer.dispose();
  return out;
}

export class Arsenal {
  private readonly el: HTMLDivElement;
  private thumbs: Map<string, string> | null = null;
  isOpen = false;

  constructor(
    root: HTMLElement,
    private readonly onPick: (id: string) => void,
    private readonly current: () => string[],
  ) {
    this.el = document.createElement('div');
    this.el.className = 'arsenal';
    root.appendChild(this.el);
  }

  async open(): Promise<void> {
    this.isOpen = true;
    this.el.classList.add('open');
    document.exitPointerLock();
    this.render();
    if (!this.thumbs) {
      this.thumbs = await renderThumbs(WEAPONS.map((w) => w.id));
      if (this.isOpen) this.render();
    }
  }

  close(): void {
    this.isOpen = false;
    this.el.classList.remove('open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else void this.open();
  }

  private render(): void {
    const equipped = new Set(this.current());
    const card = (w: WeaponDef) => `
      <div class="wcard${equipped.has(w.id) ? ' on' : ''}" data-id="${w.id}">
        ${this.thumbs?.get(w.id) ? `<img src="${this.thumbs.get(w.id)}" alt="">` : '<img alt="">'}
        <div class="n">${w.name}</div>
        <div class="m">${w.slot === 'primaria' ? 'Primaria' : 'Secondaria'} · ${w.magazine} colpi · ${Math.round(w.damage * w.pellets)} danno</div>
        ${STATS.map((s, i) => `<div class="stat">${s.label}<span><i style="width:${Math.round((s.f(w) / MAX[i]!) * 100)}%"></i></span></div>`).join('')}
      </div>`;
    this.el.innerHTML = `
      <h2>Arsenale</h2>
      <p class="sub">Clicca un'arma per equipaggiarla · B o Esc per chiudere · 1 / 2 o rotellina per cambiare arma</p>
      ${GROUPS.map((g) => `<h3>${g.title}</h3><div class="grid">${WEAPONS.filter((w) => g.families.includes(w.family)).map(card).join('')}</div>`).join('')}`;
    this.el.querySelectorAll<HTMLDivElement>('.wcard').forEach((c) => {
      c.onclick = () => {
        this.onPick(c.dataset.id!);
        this.render();
      };
    });
  }
}
