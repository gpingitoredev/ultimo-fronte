/**
 * Griglia di navigazione per i bot.
 *
 * La mappa viene divisa in celle quadrate (2 m). Una cella è percorribile se c'è terreno
 * abbastanza piatto, spazio per un soldato in piedi e non è in mare. Due celle vicine sono
 * collegate se il dislivello è superabile e niente (siepi, muri, filo spinato) sta in mezzo.
 * Si tiene solo la "zona" collegata più grande: tetti e cortili chiusi restano fuori.
 *
 * Il calcolo dei percorsi è un A* su 8 direzioni; poi il percorso viene "tirato": si saltano
 * i punti intermedi quando da un punto se ne vede uno più avanti in linea retta.
 *
 * La griglia non sa niente di Rapier: riceve delle funzioni che interrogano il mondo.
 */
export interface NavProbe {
  /** quota del suolo percorribile in (x, z), o null se lì non si può stare */
  ground(x: number, z: number): number | null;
  /** true se il passaggio diretto tra due punti (ai piedi) è libero */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
}

export interface NavPoint {
  x: number;
  y: number;
  z: number;
}

const NEI = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

export class NavGrid {
  readonly n: number;
  /** quota del suolo per cella (NaN = non percorribile) */
  readonly height: Float32Array;
  /** collegamenti: 8 bit per cella, uno per direzione di NEI */
  readonly links: Uint8Array;
  /** celle percorribili (indici), per scegliere mete a caso */
  readonly walkable: number[] = [];

  constructor(
    readonly half: number,
    readonly cell: number,
    probe: NavProbe,
    /** dislivello massimo tra due celle vicine (m) */
    maxStep = 1.0,
  ) {
    this.n = Math.floor((2 * half) / cell);
    const N = this.n * this.n;
    this.height = new Float32Array(N).fill(NaN);
    this.links = new Uint8Array(N);
    for (let iz = 0; iz < this.n; iz++) {
      for (let ix = 0; ix < this.n; ix++) {
        const { x, z } = this.center(ix, iz);
        const h = probe.ground(x, z);
        if (h !== null) this.height[iz * this.n + ix] = h;
      }
    }
    for (let iz = 0; iz < this.n; iz++) {
      for (let ix = 0; ix < this.n; ix++) {
        const i = iz * this.n + ix;
        const h = this.height[i]!;
        if (Number.isNaN(h)) continue;
        NEI.forEach(([dx, dz], k) => {
          const jx = ix + dx, jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= this.n || jz >= this.n) return;
          const j = jz * this.n + jx;
          const h2 = this.height[j]!;
          if (Number.isNaN(h2) || Math.abs(h2 - h) > maxStep * (dx && dz ? 1.41 : 1)) return;
          // in diagonale servono libere anche le due celle a fianco (niente "tagli" sugli spigoli)
          if (dx && dz && (Number.isNaN(this.height[iz * this.n + jx]!) || Number.isNaN(this.height[jz * this.n + ix]!))) return;
          const a = this.center(ix, iz), b = this.center(jx, jz);
          if (probe.clear(a.x, h, a.z, b.x, h2, b.z)) this.links[i]! |= 1 << k;
        });
      }
    }
    // collegamenti simmetrici: se A→B non passa, nemmeno B→A
    for (let i = 0; i < N; i++) {
      const ix = i % this.n, iz = Math.floor(i / this.n);
      NEI.forEach(([dx, dz], k) => {
        if (!(this.links[i]! & (1 << k))) return;
        const j = (iz + dz) * this.n + (ix + dx);
        const back = NEI.findIndex(([ex, ez]) => ex === -dx && ez === -dz);
        if (!(this.links[j]! & (1 << back))) this.links[i]! &= ~(1 << k);
      });
    }
    this.keepLargestRegion();
  }

  center(ix: number, iz: number): { x: number; z: number } {
    return { x: -this.half + (ix + 0.5) * this.cell, z: -this.half + (iz + 0.5) * this.cell };
  }

  /** Cella che contiene (x, z), o -1 se fuori dalla griglia. */
  cellAt(x: number, z: number): number {
    const ix = Math.floor((x + this.half) / this.cell);
    const iz = Math.floor((z + this.half) / this.cell);
    if (ix < 0 || iz < 0 || ix >= this.n || iz >= this.n) return -1;
    return iz * this.n + ix;
  }

  isWalkable(i: number): boolean {
    return i >= 0 && this.links[i]! !== 0;
  }

  point(i: number): NavPoint {
    const c = this.center(i % this.n, Math.floor(i / this.n));
    return { x: c.x, y: this.height[i]!, z: c.z };
  }

  /** Cella percorribile più vicina a (x, z) entro `radius` celle. */
  nearestWalkable(x: number, z: number, radius = 6): number {
    const c = this.cellAt(x, z);
    if (this.isWalkable(c)) return c;
    const ix = Math.floor((x + this.half) / this.cell);
    const iz = Math.floor((z + this.half) / this.cell);
    let best = -1, bestD = Infinity;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= this.n || jz >= this.n) continue;
        const j = jz * this.n + jx;
        if (!this.isWalkable(j)) continue;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      }
    }
    return best;
  }

  /** Tiene solo la regione collegata più grande. */
  private keepLargestRegion(): void {
    const N = this.n * this.n;
    const region = new Int32Array(N).fill(-1);
    const sizes: number[] = [];
    for (let s = 0; s < N; s++) {
      if (region[s] !== -1 || this.links[s] === 0) continue;
      const id = sizes.length;
      let size = 0;
      const stack = [s];
      region[s] = id;
      while (stack.length) {
        const i = stack.pop()!;
        size++;
        this.forLinks(i, (j) => {
          if (region[j] === -1) {
            region[j] = id;
            stack.push(j);
          }
        });
      }
      sizes.push(size);
    }
    const main = sizes.indexOf(Math.max(...sizes));
    for (let i = 0; i < N; i++) {
      if (region[i] === main) this.walkable.push(i);
      else this.links[i] = 0;
    }
  }

  private forLinks(i: number, fn: (j: number, cost: number) => void): void {
    const ix = i % this.n, iz = Math.floor(i / this.n);
    const l = this.links[i]!;
    for (let k = 0; k < 8; k++) {
      if (l & (1 << k)) {
        const [dx, dz] = NEI[k]!;
        fn((iz + dz) * this.n + (ix + dx), k < 4 ? 1 : Math.SQRT2);
      }
    }
  }

  /** Percorso A* tra due celle (indici delle celle, partenza esclusa). null se non c'è. */
  findPath(start: number, goal: number, maxNodes = 6000): number[] | null {
    if (!this.isWalkable(start) || !this.isWalkable(goal)) return null;
    if (start === goal) return [goal];
    const n = this.n;
    const gx = goal % n, gz = Math.floor(goal / n);
    const h = (i: number) => {
      const dx = Math.abs((i % n) - gx), dz = Math.abs(Math.floor(i / n) - gz);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    const g = new Map<number, number>([[start, 0]]);
    const came = new Map<number, number>();
    const open = new MinHeap();
    open.push(start, h(start));
    const closed = new Set<number>();
    while (open.size) {
      const cur = open.pop();
      if (cur === goal) {
        const path = [cur];
        let c = cur;
        while (came.has(c) && came.get(c) !== start) {
          c = came.get(c)!;
          path.push(c);
        }
        return path.reverse();
      }
      if (closed.has(cur)) continue;
      closed.add(cur);
      if (closed.size > maxNodes) return null;
      const gc = g.get(cur)!;
      this.forLinks(cur, (j, cost) => {
        if (closed.has(j)) return;
        const ng = gc + cost;
        if (ng < (g.get(j) ?? Infinity)) {
          g.set(j, ng);
          came.set(j, cur);
          open.push(j, ng + h(j));
        }
      });
    }
    return null;
  }

  /**
   * Percorso in punti del mondo da `from` alla cella `goal`, accorciato saltando i
   * punti intermedi quando il tratto diretto è libero (`clear`).
   */
  route(from: NavPoint, goal: number, clear: NavProbe['clear']): NavPoint[] | null {
    const start = this.nearestWalkable(from.x, from.z);
    const cells = this.findPath(start, goal);
    if (!cells) return null;
    const pts = cells.map((c) => this.point(c));
    const out: NavPoint[] = [];
    let anchor = from;
    let i = 0;
    while (i < pts.length) {
      // il punto più lontano visibile in linea retta dall'ultimo punto tenuto (al massimo 12 avanti)
      let j = Math.min(pts.length - 1, i + 12);
      while (j > i && !clear(anchor.x, anchor.y, anchor.z, pts[j]!.x, pts[j]!.y, pts[j]!.z)) j--;
      out.push(pts[j]!);
      anchor = pts[j]!;
      i = j + 1;
    }
    return out;
  }
}

/** Coda con priorità minima (per A*). */
class MinHeap {
  private readonly items: number[] = [];
  private readonly prio: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: number, p: number): void {
    this.items.push(item);
    this.prio.push(p);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.prio[parent]! <= this.prio[i]!) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): number {
    const top = this.items[0]!;
    const lastI = this.items.pop()!;
    const lastP = this.prio.pop()!;
    if (this.items.length) {
      this.items[0] = lastI;
      this.prio[0] = lastP;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.items.length && this.prio[l]! < this.prio[m]!) m = l;
        if (r < this.items.length && this.prio[r]! < this.prio[m]!) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b]!, this.items[a]!];
    [this.prio[a], this.prio[b]] = [this.prio[b]!, this.prio[a]!];
  }
}
