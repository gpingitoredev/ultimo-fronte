/**
 * La carta animata dei racconti: la costa della Normandia disegnata a inchiostro.
 *
 * Tutto è in chilometri, con l'origine sulla spiaggia davanti a Vierville (x verso est, y verso sud).
 * Città e linea di costa vengono da latitudine e longitudine; i settori di Omaha sono schematici.
 * `Vista` è l'inquadratura: centro e larghezza in km. La stessa carta va dalla Francia alla spiaggia.
 */
import { tr } from '../i18n';
export interface Vista {
  x: number;
  y: number;
  /** km visibili in larghezza */
  w: number;
}

type P = [number, number];
const geo = (lon: number, lat: number): P => [(lon + 0.905) * 72.6, (49.383 - lat) * 111.2];

/** Smussa una linea spezzata e le dà piccole insenature: i punti veri sono pochi, la costa no. */
function naturale(punti: P[]): P[] {
  let q = punti;
  let seme = 7;
  for (let giro = 0; giro < 4; giro++) {
    const n: P[] = [q[0]!];
    for (let i = 0; i < q.length - 1; i++) {
      const [a, b] = [q[i]!, q[i + 1]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // la spiaggia di Omaha resta com'è: lì si guarda da vicino
      const vicina = Math.abs(a[0]) < 5 && Math.abs(a[1]) < 5;
      seme = (seme * 16807) % 2147483647;
      const d = vicina ? 0 : (seme / 2147483647 - 0.5) * l * 0.13;
      n.push([(a[0] + b[0]) / 2 - ((b[1] - a[1]) / (l || 1)) * d, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / (l || 1)) * d], b);
    }
    // ammorbidisce gli spigoli
    q = n.map((c, i) => {
      const u = n[i - 1], v = n[i + 1];
      if (!u || !v || (Math.abs(c[0]) < 5 && Math.abs(c[1]) < 5)) return c;
      return [c[0] * 0.6 + (u[0] + v[0]) * 0.2, c[1] * 0.6 + (u[1] + v[1]) * 0.2];
    });
  }
  return q;
}

/** Costa da ovest a est, poi chiusa verso sud: la terra è tutto quello che c'è dentro. */
const COSTA: P[] = naturale([
  geo(-3.6, 48.65), geo(-2.7, 48.55), geo(-2.0, 48.66), geo(-1.6, 48.64), geo(-1.6, 48.84), geo(-1.58, 49.2), geo(-1.8, 49.37), geo(-1.88, 49.52),
  geo(-1.94, 49.72), geo(-1.62, 49.65), geo(-1.27, 49.69), geo(-1.26, 49.58), geo(-1.17, 49.42), geo(-1.16, 49.36), geo(-1.1, 49.36),
  geo(-1.045, 49.391), geo(-0.99, 49.397), geo(-0.94, 49.39),
  [-0.9, -0.42], [0, 0], [0.85, 0.3], [1.45, 0.5], [1.9, 0.68], [2.7, 1.05], [4.2, 1.8],
  geo(-0.755, 49.351), geo(-0.62, 49.341), geo(-0.455, 49.335), geo(-0.25, 49.29), geo(-0.1, 49.295), geo(0.08, 49.37),
  geo(0.25, 49.43), geo(0.1, 49.49), geo(0.2, 49.71), geo(0.7, 49.88), geo(1.1, 49.94), geo(1.6, 50.2), geo(1.6, 50.87), geo(2.5, 51.1),
]);
const INGHILTERRA: P[] = naturale([
  geo(-5.7, 50.05), geo(-5.0, 50.1), geo(-4.1, 50.33), geo(-3.65, 50.22), geo(-3.4, 50.6), geo(-2.45, 50.52), geo(-1.95, 50.6), geo(-1.3, 50.75),
  geo(-0.8, 50.73), geo(0.25, 50.74), geo(0.97, 50.92), geo(1.4, 51.15),
]);
const CITTA: { nome: string; p: P; da: number; sotto?: boolean }[] = [
  { nome: 'Cherbourg', p: geo(-1.62, 49.635), da: 60 }, { nome: 'Caen', p: geo(-0.37, 49.18), da: 40 }, { nome: 'Bayeux', p: geo(-0.7, 49.277), da: 12 },
  { nome: 'Saint-Lô', p: geo(-1.09, 49.115), da: 12 }, { nome: 'Isigny', p: geo(-1.1, 49.318), da: 9 }, { nome: 'Carentan', p: geo(-1.24, 49.305), da: 20 },
  { nome: 'Grandcamp', p: geo(-1.045, 49.386), da: 9, sotto: true }, { nome: 'Pointe du Hoc', p: geo(-0.99, 49.394), da: 9 },
];
/** inizio e fine di ogni settore lungo la costa */
const SETTORI: { nome: string; a: P; b: P }[] = [
  { nome: 'Charlie', a: [-0.9, -0.42], b: [0, 0] }, { nome: 'Dog Green', a: [0, 0], b: [0.85, 0.3] }, { nome: 'Dog White', a: [0.85, 0.3], b: [1.45, 0.5] },
  { nome: 'Dog Red', a: [1.45, 0.5], b: [1.9, 0.68] }, { nome: 'Easy Green', a: [1.9, 0.68], b: [2.7, 1.05] },
];
const VIERVILLE: P = [-0.12, 0.72];
/** strada: spiaggia, gola, paese, poi verso Isigny */
const STRADA: P[] = [[0.1, 0.06], [0.02, 0.22], [-0.08, 0.42], VIERVILLE, [-0.7, 0.95], [-3.2, 1.3], [-6.4, 1.9], [-10, 4.2], geo(-1.1, 49.318)];
/** postazioni tedesche attorno alla gola (schematiche) e direzione di tiro */
const POSTAZIONI: { p: P; dir: number }[] = [
  { p: [-0.1, 0.12], dir: -0.5 }, { p: [0.16, 0.2], dir: -1.1 }, { p: [0.42, 0.32], dir: -1.5 }, { p: [0.72, 0.42], dir: -2 }, { p: [-0.55, -0.13], dir: 0.1 }, { p: [1.15, 0.56], dir: -2.1 },
];

export const CARTA = { VIERVILLE, STRADA };

const limita = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const dolce = (t: number) => { const c = limita(t); return c * c * (3 - 2 * c); };
/** 0 sotto `a`, 1 sopra `b` */
const passa = (v: number, a: number, b: number) => limita((v - a) / (b - a));

/** Cosa è acceso sulla carta, ognuno da 0 a 1. */
export interface Strati {
  omaha: number;
  settori: number;
  dogGreen: number;
  strada: number;
  aerei: number;
  navi: number;
  nemici: number;
  ostacoli: number;
  percorso: number;
  ora: number;
  buio: number;
}
export const SPENTO: Strati = { omaha: 0, settori: 0, dogGreen: 0, strada: 0, aerei: 0, navi: 0, nemici: 0, ostacoli: 0, percorso: 0, ora: 0, buio: 0 };

const ORO = '#f0b64a', ROSSO = '#d8452f', INCHIOSTRO = '#2b2a24', CARTA_TERRA = '#cdbb92', CARTA_MARE = '#7f9a9b';
const FONT = "'DIN Condensed','Bahnschrift','Arial Narrow',sans-serif";

export class Carta {
  private readonly g: CanvasRenderingContext2D;
  private readonly grana: HTMLCanvasElement;
  private w = 1;
  private h = 1;
  private k = 1;
  private vista: Vista = { x: 0, y: 0, w: 100 };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
    // grana della carta, disegnata una volta sola
    this.grana = document.createElement('canvas');
    this.grana.width = this.grana.height = 256;
    const g = this.grana.getContext('2d')!;
    const d = g.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = 110 + Math.random() * 70;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 34;
    }
    g.putImageData(d, 0, 0);
  }

  private s(p: P): P {
    return [this.w / 2 + (p[0] - this.vista.x) * this.k, this.h * 0.41 + (p[1] - this.vista.y) * this.k];
  }

  private linea(punti: P[], fino = 1): void {
    const g = this.g;
    const q = punti.map((p) => this.s(p));
    const lung = q.slice(1).map((p, i) => Math.hypot(p[0] - q[i]![0], p[1] - q[i]![1]));
    let resta = lung.reduce((a, b) => a + b, 0) * fino;
    g.beginPath();
    g.moveTo(...q[0]!);
    for (let i = 0; i < lung.length && resta > 0; i++) {
      const t = Math.min(1, resta / (lung[i]! || 1));
      g.lineTo(q[i]![0] + (q[i + 1]![0] - q[i]![0]) * t, q[i]![1] + (q[i + 1]![1] - q[i]![1]) * t);
      resta -= lung[i]!;
    }
  }

  private lungo(punti: P[], t: number): P {
    const lung = punti.slice(1).map((p, i) => Math.hypot(p[0] - punti[i]![0], p[1] - punti[i]![1]));
    let resta = lung.reduce((a, b) => a + b, 0) * limita(t);
    for (let i = 0; i < lung.length; i++) {
      if (resta <= lung[i]!) {
        const f = resta / (lung[i]! || 1);
        return [punti[i]![0] + (punti[i + 1]![0] - punti[i]![0]) * f, punti[i]![1] + (punti[i + 1]![1] - punti[i]![1]) * f];
      }
      resta -= lung[i]!;
    }
    return punti[punti.length - 1]!;
  }

  private testo(t: string, p: P, px: number, colore: string, dx = 0, dy = 0, al: CanvasTextAlign = 'center'): void {
    const g = this.g;
    g.font = `700 ${px}px ${FONT}`;
    g.textAlign = al;
    g.textBaseline = 'middle';
    g.lineWidth = px * 0.22;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(235,222,188,.72)';
    g.strokeText(t, p[0] + dx, p[1] + dy);
    g.fillStyle = colore;
    g.fillText(t, p[0] + dx, p[1] + dy);
  }

  disegna(tempo: number, vista: Vista, st: Strati): void {
    const g = this.g;
    const dpr = Math.min(2, devicePixelRatio);
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (!cw || !ch) return;
    if (this.canvas.width !== Math.round(cw * dpr) || this.canvas.height !== Math.round(ch * dpr)) {
      this.canvas.width = Math.round(cw * dpr);
      this.canvas.height = Math.round(ch * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = cw;
    this.h = ch;
    this.vista = vista;
    // su schermi stretti si tiene visibile almeno l'altezza
    this.k = Math.min(cw / vista.w, ch / (vista.w * 0.5));
    const u = Math.min(cw, ch * 1.7) / 1000;

    // --- mare e terra
    g.fillStyle = CARTA_MARE;
    g.fillRect(0, 0, cw, ch);
    const giu: P[] = [[400, 400], [-400, 400]];
    const su: P[] = [[420, -420], [-420, -420]];
    for (const [riva, fondo] of [[COSTA, giu], [INGHILTERRA, su]] as const) {
      // righe d'acqua attorno alla costa, come nelle carte dell'epoca
      for (const [largo, a] of [[46, 0.07], [30, 0.1], [17, 0.13], [8, 0.2]] as const) {
        this.linea([...riva]);
        g.strokeStyle = `rgba(226,226,200,${a})`;
        g.lineWidth = largo * u;
        g.lineJoin = 'round';
        g.stroke();
      }
      this.linea([...riva, ...fondo]);
      g.closePath();
      g.fillStyle = CARTA_TERRA;
      g.fill();
      this.linea([...riva]);
      g.strokeStyle = INCHIOSTRO;
      g.lineWidth = 2 * u;
      g.stroke();
    }

    const vicino = 1 - passa(vista.w, 6, 14);
    if (vicino > 0) this.spiaggia(vicino, st, u);

    // --- città
    for (const c of CITTA) {
      // i paesi piccoli spariscono quando si guarda da lontano, altrimenti i nomi si accavallano
      const lontano = c.da < 12 || c.nome === 'Carentan' ? 1 - passa(vista.w, 55, 80) : 1 - passa(vista.w, 260, 420);
      const a = passa(vista.w, c.da * 0.8, c.da) * lontano;
      if (a <= 0) continue;
      g.globalAlpha = a;
      const p = this.s(c.p);
      g.fillStyle = INCHIOSTRO;
      g.beginPath();
      g.arc(p[0], p[1], 3.6 * u, 0, 7);
      g.fill();
      this.testo(c.nome, p, 19 * u, INCHIOSTRO, 9 * u, (c.sotto ? 15 : -13) * u, 'left');
      g.globalAlpha = 1;
    }
    if (vista.w > 90) {
      g.globalAlpha = passa(vista.w, 90, 160);
      this.testo(tr('LA MANICA'), this.s(geo(-0.9, 50.1)), 34 * u, 'rgba(38,56,60,.75)');
      this.testo(tr('INGHILTERRA'), this.s(geo(-1.4, 51.1)), 30 * u, INCHIOSTRO);
      this.testo(tr('NORMANDIA'), this.s(geo(-0.75, 48.95)), 36 * u, INCHIOSTRO);
      g.globalAlpha = 1;
    }

    // --- Omaha vista da lontano
    if (st.omaha > 0) {
      this.linea([[-0.9, -0.42], [0, 0], [0.85, 0.3], [2.7, 1.05], [4.2, 1.8], [6, 2.5]], dolce(st.omaha));
      g.strokeStyle = ORO;
      g.lineCap = 'round';
      g.lineWidth = (9 - 5 * vicino) * u;
      g.globalAlpha = 1 - 0.75 * vicino;
      g.stroke();
      g.lineCap = 'butt';
      const a = passa(vista.w, 8, 20) * st.omaha;
      if (a > 0) {
        g.globalAlpha = a;
        this.testo('OMAHA', this.s([2.4, 0.6]), 46 * u, '#7a4a08', 0, -44 * u);
      }
      g.globalAlpha = 1;
    }

    if (st.strada > 0) {
      this.linea(STRADA, st.strada);
      g.strokeStyle = '#f1e6c4';
      g.lineWidth = 7 * u;
      g.stroke();
      g.strokeStyle = '#7d6b45';
      g.lineWidth = 2 * u;
      g.stroke();
    }
    if (st.percorso > 0) this.freccia(st.percorso, u);
    if (st.navi > 0) this.navi(st.navi, tempo, u);
    if (st.aerei > 0) this.aerei(st.aerei, u);
    if (st.nemici > 0) this.nemici(st.nemici, tempo, u);

    // --- carta: grana, pieghe e bordi scuri
    g.fillStyle = g.createPattern(this.grana, 'repeat')!;
    g.fillRect(0, 0, cw, ch);
    for (const f of [0.25, 0.5, 0.75]) {
      const pz = g.createLinearGradient(cw * f - 14, 0, cw * f + 14, 0);
      pz.addColorStop(0, 'rgba(0,0,0,0)');
      pz.addColorStop(0.48, 'rgba(40,30,10,.15)');
      pz.addColorStop(0.52, 'rgba(255,245,210,.16)');
      pz.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = pz;
      g.fillRect(cw * f - 14, 0, 28, ch);
    }
    const v = g.createRadialGradient(cw / 2, ch * 0.46, ch * 0.2, cw / 2, ch / 2, Math.hypot(cw, ch) * 0.56);
    v.addColorStop(0, 'rgba(255,214,140,.12)');
    v.addColorStop(0.5, 'rgba(20,14,6,.12)');
    v.addColorStop(1, 'rgba(6,5,3,.88)');
    g.fillStyle = v;
    g.fillRect(0, 0, cw, ch);
    const sotto = g.createLinearGradient(0, ch * 0.62, 0, ch);
    sotto.addColorStop(0, 'rgba(8,9,9,0)');
    sotto.addColorStop(0.55, 'rgba(8,9,9,.72)');
    sotto.addColorStop(1, 'rgba(8,9,9,.92)');
    g.fillStyle = sotto;
    g.fillRect(0, ch * 0.62, cw, ch * 0.38);
    if (st.ora > 0) this.ora(st.ora, u);
    if (st.buio > 0) {
      g.fillStyle = `rgba(5,8,11,${st.buio})`;
      g.fillRect(0, 0, cw, ch);
    }
  }

  private spiaggia(a: number, st: Strati, u: number): void {
    const g = this.g;
    g.globalAlpha = a;
    // sabbia, poi la scarpata a trattini
    this.linea([[-0.9, -0.42], [0, 0], [0.85, 0.3], [1.45, 0.5], [1.9, 0.68], [2.7, 1.05], [4.2, 1.8]]);
    g.strokeStyle = '#e3d3a6';
    g.lineWidth = 0.34 * this.k;
    g.stroke();
    g.strokeStyle = 'rgba(80,62,32,.6)';
    g.lineWidth = 1.6 * u;
    const riva: P[] = [[-0.9, -0.2], [0.02, 0.22], [0.85, 0.52], [1.45, 0.72], [1.9, 0.9], [2.7, 1.28], [4.2, 2.02]];
    for (let t = 0; t < 1; t += 0.008) {
      const p = this.lungo(riva, t);
      if (Math.hypot(p[0] - 0.02, p[1] - 0.22) < 0.09) continue; // la gola
      const q = this.s(p);
      g.beginPath();
      g.moveTo(q[0], q[1]);
      g.lineTo(q[0] - 3 * u, q[1] + 13 * u);
      g.stroke();
    }
    // Vierville
    const v = this.s(VIERVILLE);
    g.fillStyle = '#6d4632';
    for (const [x, y, l, h] of [[-26, -8, 15, 10], [-6, -14, 11, 15], [10, -6, 17, 9], [-18, 8, 12, 9], [4, 9, 15, 10], [26, 4, 10, 12]] as const) g.fillRect(v[0] + x * u, v[1] + y * u, l * u, h * u);
    this.testo('VIERVILLE', v, 30 * u, INCHIOSTRO, 0, 42 * u);
    // settori
    SETTORI.forEach((z, i) => {
      const acceso = dolce(st.settori * SETTORI.length - i);
      if (acceso <= 0) return;
      const dg = z.nome === 'Dog Green' ? st.dogGreen : 0;
      const p0 = this.s(z.a), p1 = this.s(z.b);
      const n = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const nx = (p1[1] - p0[1]) / n, ny = -(p1[0] - p0[0]) / n;
      const alto = 92 * u * acceso;
      g.globalAlpha = a * acceso * (st.dogGreen > 0 && !dg ? 0.35 : 1);
      g.beginPath();
      g.moveTo(p0[0], p0[1]);
      g.lineTo(p0[0] + nx * alto, p0[1] + ny * alto);
      g.lineTo(p1[0] + nx * alto, p1[1] + ny * alto);
      g.lineTo(p1[0], p1[1]);
      g.closePath();
      g.fillStyle = dg ? `rgba(86,140,74,${0.35 + 0.4 * dg})` : 'rgba(240,226,184,.22)';
      g.fill();
      g.strokeStyle = dg ? '#2f5427' : 'rgba(43,42,36,.55)';
      g.lineWidth = (dg ? 3 : 1.4) * u;
      g.stroke();
      const c: P = [(p0[0] + p1[0]) / 2 + nx * alto * 0.55, (p0[1] + p1[1]) / 2 + ny * alto * 0.55];
      this.testo(z.nome.toUpperCase(), c, Math.min(n / 5.2, (dg ? 32 : 22) * u), dg ? '#1d3b17' : INCHIOSTRO);
    });
    g.globalAlpha = a;
    if (st.ostacoli > 0) {
      g.strokeStyle = INCHIOSTRO;
      g.lineWidth = 2.2 * u;
      for (let i = 0; i < 64; i++) {
        if (i / 64 > st.ostacoli) break;
        const fila = i % 3;
        const t = (i * 0.618) % 1;
        const p = this.s([-0.35 + t * 1.5, -0.16 + t * 0.52 - 0.05 - fila * 0.045]);
        const r = 5 * u;
        g.beginPath();
        g.moveTo(p[0] - r, p[1] - r);
        g.lineTo(p[0] + r, p[1] + r);
        g.moveTo(p[0] + r, p[1] - r);
        g.lineTo(p[0] - r, p[1] + r);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }

  private freccia(t: number, u: number): void {
    const g = this.g;
    const via: P[] = [[0.42, -0.95], [0.36, -0.2], ...STRADA];
    this.linea(via, t);
    g.setLineDash([20 * u, 11 * u]);
    g.strokeStyle = '#1f4f86';
    g.lineWidth = 8 * u;
    g.stroke();
    g.setLineDash([]);
    const a = this.s(this.lungo(via, t)), b = this.s(this.lungo(via, Math.max(0, t - 0.02)));
    const ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
    g.save();
    g.translate(...a);
    g.rotate(ang);
    g.fillStyle = '#1f4f86';
    g.beginPath();
    g.moveTo(22 * u, 0);
    g.lineTo(-10 * u, -15 * u);
    g.lineTo(-10 * u, 15 * u);
    g.fill();
    g.restore();
  }

  private aerei(t: number, u: number): void {
    const g = this.g;
    g.fillStyle = 'rgba(30,34,36,.85)';
    for (let i = 0; i < 15; i++) {
      const fila = i % 5, riga = Math.floor(i / 5);
      const p: P = [this.w * (0.2 + fila * 0.15 + riga * 0.035), this.h * (-0.15 - riga * 0.16 + t * 1.75 - Math.abs(fila - 2) * 0.05)];
      g.save();
      g.translate(...p);
      g.scale(u * 1.5, u * 1.5);
      g.beginPath(); // sagoma di quadrimotore, vista dall'alto, verso sud
      g.ellipse(0, 0, 3, 17, 0, 0, 7);
      g.rect(-27, -3, 54, 6);
      g.rect(-9, -16, 18, 4);
      for (const m of [-18, -10, 10, 18]) g.rect(m - 1.5, -1, 3, 8);
      g.fill();
      g.restore();
    }
  }

  private navi(t: number, tempo: number, u: number): void {
    const g = this.g;
    for (let i = 0; i < 4; i++) {
      const a = dolce(t * 2.5 - i * 0.3);
      if (a <= 0) continue;
      const p = this.s([-0.75 + i * 0.95, -1.2 + i * 0.28]);
      g.globalAlpha = a;
      g.fillStyle = '#22363f';
      g.beginPath();
      g.moveTo(p[0] - 40 * u, p[1]);
      g.lineTo(p[0] + 44 * u, p[1]);
      g.lineTo(p[0] + 30 * u, p[1] + 12 * u);
      g.lineTo(p[0] - 32 * u, p[1] + 12 * u);
      g.fill();
      g.fillRect(p[0] - 12 * u, p[1] - 12 * u, 24 * u, 12 * u);
      g.fillRect(p[0] - 2 * u, p[1] - 24 * u, 4 * u, 14 * u);
      // colpi: un arco verso la scarpata
      const f = (tempo * 0.6 + i * 0.37) % 1;
      const b = this.s([-0.2 + i * 0.55, 0.3 + i * 0.2]);
      const x = p[0] + (b[0] - p[0]) * f, y = p[1] + (b[1] - p[1]) * f - Math.sin(f * Math.PI) * 60 * u;
      g.fillStyle = f > 0.93 ? ORO : '#1b1b18';
      g.beginPath();
      g.arc(f > 0.93 ? b[0] : x, f > 0.93 ? b[1] : y, (f > 0.93 ? 20 : 4) * u, 0, 7);
      g.fill();
      g.globalAlpha = 1;
    }
  }

  private nemici(t: number, tempo: number, u: number): void {
    const g = this.g;
    POSTAZIONI.forEach((n, i) => {
      const a = dolce(t * POSTAZIONI.length - i);
      if (a <= 0) return;
      const p = this.s(n.p);
      const r = 0.62 * this.k * a, apre = 0.42;
      const gi = n.dir + Math.sin(tempo * 0.7 + i) * 0.22;
      const gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      gr.addColorStop(0, 'rgba(216,69,47,.62)');
      gr.addColorStop(1, 'rgba(216,69,47,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.arc(p[0], p[1], r, gi - apre, gi + apre);
      g.fill();
      g.fillStyle = ROSSO;
      g.strokeStyle = '#4d120a';
      g.lineWidth = 2 * u;
      g.beginPath();
      g.arc(p[0], p[1], 9 * u * (1 + 0.35 * (1 - a)), 0, 7);
      g.fill();
      g.stroke();
    });
  }

  private ora(a: number, u: number): void {
    const g = this.g;
    const x = this.w - 120 * u, y = 118 * u, r = 70 * u;
    g.globalAlpha = a;
    g.fillStyle = '#e9ddba';
    g.strokeStyle = INCHIOSTRO;
    g.lineWidth = 5 * u;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.stroke();
    const mano = (ang: number, l: number, w: number) => {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(ang) * l, y - Math.cos(ang) * l);
      g.lineWidth = w;
      g.stroke();
    };
    for (let i = 0; i < 12; i++) {
      const q = (i / 12) * Math.PI * 2;
      g.lineWidth = 3 * u;
      g.beginPath();
      g.moveTo(x + Math.sin(q) * r * 0.82, y - Math.cos(q) * r * 0.82);
      g.lineTo(x + Math.sin(q) * r * 0.93, y - Math.cos(q) * r * 0.93);
      g.stroke();
    }
    // le lancette arrivano alle 6:30
    const ore = 4 + 2.5 * dolce(a);
    mano((ore / 12) * Math.PI * 2, r * 0.48, 6 * u);
    mano((ore % 1) * Math.PI * 2, r * 0.74, 4 * u);
    g.globalAlpha = 1;
  }
}
