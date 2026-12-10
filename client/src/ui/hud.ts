/** HUD minimo della tappa 1: mirino, contatori e schermata "clicca per giocare". */
export class Hud {
  private readonly stats: HTMLDivElement;
  private readonly speed: HTMLDivElement;
  private readonly crosshair: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private frames = 0;
  private fpsTime = 0;
  private fps = 0;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="crosshair"></div>
      <div class="stats"></div>
      <div class="speed"></div>
      <div class="overlay">
        <div class="panel">
          <h1>Ultimo Fronte</h1>
          <p class="sub">Normandia, giugno 1944</p>
          <table>
            <tr><td>W A S D</td><td>muoversi</td></tr>
            <tr><td>Mouse</td><td>guardarsi intorno</td></tr>
            <tr><td>Spazio</td><td>salto (tienilo premuto per il bunny hop)</td></tr>
            <tr><td>Shift / C</td><td>accovacciarsi · correndo: scivolata</td></tr>
            <tr><td>Scivolata + Spazio</td><td>slide-hop (conserva la velocità)</td></tr>
            <tr><td>Tasto sinistro</td><td>sparare</td></tr>
            <tr><td>Tasto destro</td><td>mirare</td></tr>
            <tr><td>R</td><td>ricaricare</td></tr>
            <tr><td>1 / 2 · rotellina · Q</td><td>cambiare arma</td></tr>
            <tr><td>B</td><td>arsenale (tutte le 40 armi)</td></tr>
            <tr><td>F1 o P</td><td>pannello dei parametri</td></tr>
            <tr><td>K</td><td>torna al punto di partenza</td></tr>
            <tr><td>Esc</td><td>libera il mouse</td></tr>
          </table>
          <p class="start">Clicca per giocare</p>
        </div>
      </div>`;
    this.stats = root.querySelector('.stats')!;
    this.speed = root.querySelector('.speed')!;
    this.crosshair = root.querySelector('.crosshair')!;
    this.overlay = root.querySelector('.overlay')!;
  }

  setLocked(locked: boolean): void {
    this.overlay.classList.toggle('hidden', locked);
  }

  update(dt: number, info: { speed: number; state: string; pos: { x: number; y: number; z: number }; aiming: boolean }): void {
    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsTime);
      this.frames = 0;
      this.fpsTime = 0;
    }
    const p = info.pos;
    this.stats.textContent =
      `FPS ${this.fps}\n` +
      `stato ${info.state}\n` +
      `pos ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`;
    this.speed.textContent = `${info.speed.toFixed(1)} m/s`;
    this.crosshair.classList.toggle('aim', info.aiming);
  }
}
