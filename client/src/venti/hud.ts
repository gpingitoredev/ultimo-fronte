/** Interfaccia in partita di Quattroventi: tempo, burrasca, classifica, minimappa, vita, punti. */
import { WIND_CENTER, getRunner, inside, islandHeight, windAt, type Arena, type ArenaDef, type Match, type Wind } from '@uf/shared';
import { tr } from '../i18n';
import { WIND_COLOR, WIND_NAME, css } from './palette';

const HALF = 56, PX = 2; // minimappa: 2 pixel per metro
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Classifica completa (tasto Tab e fine partita). */
export function tableHtml(match: Match, arena: Arena, me: number): string {
  return `<table class="tab"><thead><tr><th></th><th>${tr('Corridore')}</th><th>${tr('Punti')}</th><th>${tr('Eliminazioni')}</th><th>${tr('Cadute')}</th><th>${tr('Serie')}</th></tr></thead><tbody>${arena.table.map((t, i) => {
    const s = match.get(t.id)!;
    return `<tr class="${t.id === me ? 'io' : ''}"><td>${i + 1}</td><td><i style="--c:${css(WIND_COLOR[getRunner(s.faction).wind])}"></i>${esc(s.name)}</td><td>${t.score}</td><td>${t.kills}</td><td>${t.deaths}</td><td>${t.best}</td></tr>`;
  }).join('')}</tbody></table>`;
}

export class VentiHud {
  private readonly el: HTMLDivElement;
  private readonly q: (s: string) => HTMLElement;
  private readonly base: HTMLCanvasElement;
  private readonly arcs: { el: HTMLElement; angle: number; life: number }[] = [];
  private flash = 0;
  private slow = 0;
  private frames = 0;
  private fpsT = 0;
  private hp = -1;

  constructor(root: HTMLElement, private readonly def: ArenaDef) {
    root.insertAdjacentHTML('beforeend', `<div class="vh" hidden>
      <div class="hurt"></div>
      <canvas class="map" width="176" height="176"></canvas><div class="feed" role="log"></div>
      <div class="top"><div class="clock">4:00</div><div class="storm" role="status"></div></div>
      <div class="rank"></div>
      <div class="life"><strong>100</strong><span></span><div class="bar"><u></u></div></div>
      <div class="nade"><kbd>G</kbd><b></b> ${tr('Granate')}</div>
      <div class="pops" role="status"></div>
      <div class="out" hidden></div><div class="click" hidden>${tr('Clicca per entrare nel vento')}</div>
      <div class="board" hidden></div><div class="fps"></div></div>`);
    this.el = root.querySelector('.vh') as HTMLDivElement;
    this.q = (s) => this.el.querySelector(s) as HTMLElement;
    this.base = this.drawIsland();
  }

  /** L'isola vista dall'alto, una volta sola. */
  private drawIsland(): HTMLCanvasElement {
    const c = document.createElement('canvas'), W = (c.width = c.height = HALF * 2 * PX), g = c.getContext('2d')!, img = g.createImageData(W, W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = i / PX - HALF, z = j / PX - HALF, k = (j * W + i) * 4;
      if (!inside(x, z)) continue;
      const w = windAt(x, z), hex = w ? { tramontana: 0xe6f4fb, scirocco: 0xeec07c, ponente: 0x79b94c, levante: 0x5a5262 }[w] : 0xe4d7ba;
      const h = islandHeight(x, z), light = Math.max(0.62, Math.min(1.25, 0.9 + (h - islandHeight(x - 1, z - 1)) * -0.28 + h * 0.016));
      img.data[k] = ((hex >> 16) & 255) * light; img.data[k + 1] = ((hex >> 8) & 255) * light; img.data[k + 2] = (hex & 255) * light; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const p = (v: number) => (v + HALF) * PX;
    g.lineCap = 'round';
    g.strokeStyle = '#ff6a24';
    for (const l of this.def.lava) { g.lineWidth = l.r * 2 * PX; g.beginPath(); g.moveTo(p(l.a.x), p(l.a.z)); g.lineTo(p(l.b.x) + 0.01, p(l.b.z)); g.stroke(); }
    g.fillStyle = '#35b3a8';
    for (const w of this.def.water) { g.beginPath(); g.arc(p(w.x), p(w.z), w.r * PX, 0, 7); g.fill(); }
    g.fillStyle = '#1b4fa0';
    g.beginPath(); g.arc(p(0), p(0), 5 * PX, 0, 7); g.fill();
    g.lineWidth = 2;
    for (const j of this.def.jets) { g.strokeStyle = '#fff'; g.fillStyle = '#13294b'; g.beginPath(); g.arc(p(j.pos.x), p(j.pos.z), 1.5 * PX, 0, 7); g.fill(); g.stroke(); }
    return c;
  }

  show(v: boolean): void { this.el.hidden = !v; }

  begin(runner: string): void {
    const r = getRunner(runner);
    this.el.style.setProperty('--mine', css(WIND_COLOR[r.wind]));
    this.q('.life span').textContent = r.name;
    for (const s of ['.feed', '.pops', '.out']) this.q(s).replaceChildren();
    this.q('.out').hidden = true;
  }

  feed(html: string): void {
    const d = document.createElement('div');
    d.innerHTML = html;
    this.q('.feed').prepend(d);
    while (this.q('.feed').childElementCount > 5) this.q('.feed').lastElementChild!.remove();
    setTimeout(() => (d.style.opacity = '0'), 4200);
    setTimeout(() => d.remove(), 4800);
  }

  pop(text: string, note = '', kind = ''): void {
    const d = document.createElement('div');
    d.className = kind;
    d.textContent = text;
    if (note) d.append(Object.assign(document.createElement('small'), { textContent: note }));
    this.q('.pops').prepend(d);
    while (this.q('.pops').childElementCount > 3) this.q('.pops').lastElementChild!.remove();
    setTimeout(() => d.remove(), 1700);
  }

  hurt(angle: number | null, dmg: number): void {
    this.flash = Math.min(0.85, this.flash + 0.2 + dmg / 70);
    if (angle === null) return;
    const el = document.createElement('div');
    el.className = 'arc';
    this.el.append(el);
    this.arcs.push({ el, angle, life: 1.1 });
  }

  /** Eliminati: da chi, e quanto manca. */
  out(by: string | null, left: number): void {
    const o = this.q('.out');
    o.hidden = false;
    o.innerHTML = `<b>${by ? tr('Ti ha soffiato via {nome}', { nome: esc(by) }) : tr('Caduto nel vento')}</b>${tr('Rinasci tra {n}', { n: Math.max(1, Math.ceil(left)) })}`;
  }
  backIn(): void { this.q('.out').hidden = true; }

  update(dt: number, s: { match: Match; arena: Arena; me: number; x: number; z: number; yaw: number; click: boolean; board: boolean; fps: boolean }): void {
    const { match, arena, me } = s, p = match.get(me)!;
    const hp = p.alive ? Math.max(1, Math.ceil(p.health)) : 0;
    if (hp !== this.hp) {
      this.hp = hp;
      this.q('.life strong').textContent = String(hp);
      this.q('.life u').style.width = `${hp}%`;
      this.q('.life').classList.toggle('low', hp <= 30);
    }
    this.q('.click').hidden = !s.click;
    this.flash = Math.max(0, this.flash - dt * 1.5);
    this.q('.hurt').style.opacity = String(Math.min(1, this.flash + (hp > 0 && hp < 30 ? 0.35 : 0)));
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i]!;
      a.life -= dt;
      a.el.style.rotate = `${a.angle}rad`;
      a.el.style.opacity = String(Math.max(0, a.life));
      if (a.life <= 0) { a.el.remove(); this.arcs.splice(i, 1); }
    }
    this.minimap(s);
    this.frames++;
    this.fpsT += dt;
    if (this.fpsT > 0.5) { this.q('.fps').textContent = s.fps ? `${Math.round(this.frames / this.fpsT)} FPS` : ''; this.frames = this.fpsT = 0; }

    // il resto cambia piano: dieci volte al secondo basta
    if ((this.slow -= dt) > 0) return;
    this.slow = 0.1;
    const clock = this.q('.clock');
    clock.textContent = mmss(Math.ceil(arena.left));
    clock.classList.toggle('last', arena.left <= 15);
    const w: Wind = arena.storm ?? arena.next, t = mmss(Math.max(0, arena.stormIn)), st = this.q('.storm');
    st.style.setProperty('--wind', css(WIND_COLOR[w]));
    st.classList.toggle('on', !!arena.storm);
    st.textContent = arena.storm ? tr('Burrasca di {vento}: punti doppi, {t}', { vento: WIND_NAME[w], t }) : tr('Prossima burrasca: {vento} tra {t}', { vento: WIND_NAME[w], t });
    this.q('.nade b').textContent = String(p.grenades);
    const table = arena.table, mine = table.findIndex((r) => r.id === me), rows = table.slice(0, 4).map((r, i) => [r, i] as const);
    if (mine > 3) rows.push([table[mine]!, mine]);
    this.q('.rank').innerHTML = rows.map(([r, i]) => { const o = match.get(r.id)!; return `<div class="${r.id === me ? 'io' : ''}"><b>${i + 1}</b><i style="--c:${css(WIND_COLOR[getRunner(o.faction).wind])}"></i><span>${esc(o.name)}</span><b>${r.score}</b></div>`; }).join('');
    const board = this.q('.board');
    board.hidden = !s.board;
    if (s.board) board.innerHTML = tableHtml(match, arena, me);
  }

  private minimap(s: { match: Match; arena: Arena; me: number; x: number; z: number; yaw: number }): void {
    const c = this.q('.map') as HTMLCanvasElement, g = c.getContext('2d')!, W = c.width, k = W / 62; // 31 m attorno
    g.fillStyle = '#7fc0ea';
    g.fillRect(0, 0, W, W);
    g.save();
    g.translate(W / 2, W / 2);
    g.rotate(s.yaw); // la direzione in cui si guarda è in alto
    g.scale(k, k);
    g.translate(-s.x, -s.z);
    g.drawImage(this.base, -HALF, -HALF, HALF * 2, HALF * 2);
    if (s.arena.storm) {
      const w = WIND_CENTER[s.arena.storm];
      g.lineWidth = 1.2; g.strokeStyle = css(WIND_COLOR[s.arena.storm]);
      g.beginPath(); g.arc(w.x, w.z, 10 + Math.sin(s.arena.time * 5), 0, 7); g.stroke();
    }
    this.def.pickups.forEach((p, i) => { if (!s.arena.gone[i]) { g.fillStyle = p.kind === 'vita' ? '#17a94a' : '#ff8a12'; g.fillRect(p.pos.x - 0.9, p.pos.z - 0.9, 1.8, 1.8); } });
    // chi ha appena sparato si vede per un attimo
    for (const o of s.match.soldiers) if (o.id !== s.me && o.alive && s.match.time - o.firedAt < 1.2) { g.fillStyle = '#e2331c'; g.beginPath(); g.arc(o.move.pos.x, o.move.pos.z, 1.25, 0, 7); g.fill(); }
    g.restore();
    g.fillStyle = '#13294b'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(W / 2, W / 2 - 9); g.lineTo(W / 2 + 7, W / 2 + 7); g.lineTo(W / 2, W / 2 + 3); g.lineTo(W / 2 - 7, W / 2 + 7); g.closePath(); g.stroke(); g.fill();
  }
}
