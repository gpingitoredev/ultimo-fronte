/**
 * Musica di sottofondo: un brano per il menu, una lista per la battaglia.
 * I file stanno in assets/audio/music/ (serviti come /audio/music/...).
 * Se un file manca o il browser blocca l'audio, il gioco continua in silenzio.
 */
import { asset } from '../asset';

export type MusicMood = 'lobby' | 'battle' | 'none';

const TRACKS: Record<Exclude<MusicMood, 'none'>, string[]> = {
  lobby: [asset('audio/music/lobby.mp3')],
  battle: [asset('audio/music/battle_1.mp3'), asset('audio/music/battle_2.mp3')],
};

/** Durata della dissolvenza tra un brano e l'altro (secondi). */
const FADE = 1.5;

class Channel {
  readonly el = new Audio();
  gain = 0;
  target = 0;
  failed = false;
  private index = 0;

  constructor(private readonly list: string[], loop: boolean) {
    // niente download all'avvio: il brano si scarica (a flusso) solo quando deve suonare
    this.el.preload = 'none';
    this.el.loop = loop && list.length === 1;
    this.el.volume = 0;
    this.el.addEventListener('error', () => {
      this.failed = true;
    });
    // con più brani, a fine traccia passa alla successiva
    this.el.addEventListener('ended', () => this.next());
  }

  private next(): void {
    this.index = (this.index + 1) % this.list.length;
    this.el.src = this.list[this.index]!;
    void this.el.play().catch(() => undefined);
  }

  play(): void {
    if (this.failed || !this.el.paused) return;
    if (!this.el.getAttribute('src')) this.el.src = this.list[this.index] ?? '';
    void this.el.play().catch(() => undefined);
  }
}

export class Music {
  readonly channels: Record<Exclude<MusicMood, 'none'>, Channel>;
  private mood: MusicMood = 'none';
  /** 0..1: abbassa la musica mentre qualcuno parla */
  sotto = 1;
  private livello = 1;
  private unlocked = false;

  /** volume: 0..1 (modificabile dal pannello delle impostazioni). */
  constructor(private readonly settings: { musicVolume: number }) {
    this.channels = {
      lobby: new Channel(TRACKS.lobby, true),
      battle: new Channel(TRACKS.battle, false),
    };
    // I browser permettono l'audio solo dopo un'azione dell'utente.
    const unlock = () => {
      this.unlocked = true;
      this.apply();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.apply();
  }

  private apply(): void {
    for (const [name, ch] of Object.entries(this.channels)) {
      ch.target = name === this.mood ? 1 : 0;
      if (ch.target > 0 && this.unlocked) ch.play();
    }
  }

  /** Da chiamare a ogni fotogramma: gestisce le dissolvenze. */
  update(dt: number): void {
    this.livello += (this.sotto - this.livello) * Math.min(1, dt * 2.5);
    const vol = Math.max(0, Math.min(1, this.settings.musicVolume)) * this.livello;
    for (const ch of Object.values(this.channels)) {
      const step = dt / FADE;
      ch.gain += Math.sign(ch.target - ch.gain) * Math.min(step, Math.abs(ch.target - ch.gain));
      ch.gain = Math.max(0, Math.min(1, ch.gain));
      ch.el.volume = ch.gain * vol;
      // in pausa quando è completamente sfumato, così riprende da dove era rimasto
      if (ch.gain === 0 && ch.target === 0 && !ch.el.paused) ch.el.pause();
    }
  }
}
