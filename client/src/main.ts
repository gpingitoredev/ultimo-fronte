/**
 * Punto d'ingresso del client.
 *
 * Ciclo di gioco: la simulazione (movimento, armi, proiettili) avanza a passo fisso
 * (60 Hz, come farà il server); il rendering va alla velocità dello schermo e
 * interpola tra gli ultimi due passi.
 *
 * Mappe: Normandia (predefinita), il borgo italiano con ?map=borgo, la mappa di prova con ?map=test
 */
import './ui/theme.css';
import * as THREE from 'three';
import {
  villageItems, villageLoadout, getWeapon, getMission,
  FIXED_DT,
  PhysicsWorld,
  RapierMotor,
  TEST_MAP,
  buildBorgo,
  buildNormandy,
  AimAssist,
  buildOmaha,
  createMoveState,
  eyeHeight,
  horizontalSpeed,
  initPhysics,
  stepMovement,
  type MapDef,
  type MoveState,
  type Soldier,
  GRENADE,
  throwVelocity,
  lockTurn,
  pickLock,
  type Vec3,
} from '@uf/shared';
import { Supplies } from './supplyView';
import { PROLOGO, Racconto } from './campaign/racconto';
import { CampaignGame } from './campaign/game';
import { CampaignPanel } from './campaign/panel';
import { Music } from './audio/music';
import { Battle } from './game/battle';
import { NetGame } from './net/netGame';
import { LanLobby } from './ui/lanLobby';
import { Results, type ResultData } from './ui/results';
import { emblemSvg } from './ui/logo';
import { installUiSounds } from './ui/uiSounds';
import { Sfx } from './audio/sfx';
import { Footsteps } from './game/footsteps';
import { Targets } from './game/targets';
import { Input } from './input';
import { buildBorgoMeshes } from './render/borgo';
import { createEnvironment, type Environment } from './render/environment';
import { Surf } from './render/surf';
import { OmahaSea, buildOmahaMeshes, createOvercast } from './render/omaha';
import { Particles } from './render/particles';
import { PostFX } from './render/post';
import { buildMapMeshes, createRenderer, createScene } from './render/scene';
import { Arsenal } from './ui/arsenal';
import { GameHud } from './ui/gameHud';
import { HackerView } from './ui/hackerView';
import { Lobby, type Faction } from './ui/lobby';
import { Menu } from './ui/menu';
import { createTuningPanel, loadSettings, saveSettings } from './ui/tuning';
import { usePeriodArt } from './weapons/models';
import { WeaponHud } from './ui/weaponHud';
import { WeaponController } from './weapons/controller';
import { Effects } from './weapons/effects';
import { Viewmodel } from './weapons/viewmodel';
import { tr } from './i18n';

const DEG = Math.PI / 180;

type MapId = 'normandia' | 'borgo' | 'omaha' | 'test';

/** Dove mettere i bersagli di prova (guardano verso la prima partenza). */
function dummyPoints(map: MapDef, id: MapId): { pos: Vec3; yaw: number }[] {
  const ground = (x: number, z: number) => map.terrain?.height(x, z) ?? 0;
  if (id === 'omaha') return [];
  const pts =
    id === 'test'
      ? [[-3, -2], [3, -8], [-2, -16], [4, -28], [0, -40]].map(([x, z]) => ({ x: x!, z: z! + 20, yaw: Math.PI }))
      : id === 'borgo'
        ? [[-19, 1.8], [-31, -1.6], [-44, 1.2], [-57, -1.8], [-69, 0.6], [-4, -8], [6, -5]].map(([x, z]) => ({ x: x!, z: z!, yaw: -Math.PI / 2 }))
        : [[-6, 48], [9, 44], [-14, 34], [15, 28], [1, 22], [-31, 25], [27, 24]].map(([x, z]) => ({ x: x!, z: z!, yaw: Math.PI }));
  return pts.map((p) => ({ pos: { x: p.x, y: ground(p.x, p.z), z: p.z }, yaw: p.yaw }));
}

const TIPS = [
  tr('Avanza verso una finestra aperta e premi Spazio per scavalcare.'),
  tr('Cerca le casse segnate in ambra sulla minimappa e premi E per raccogliere.'),
  tr('Mirando, la sensibilità del mouse si riduce in proporzione allo zoom: il bersaglio scorre sempre alla stessa velocità.'),
  tr('Scivolata + salto: lo slide-hop conserva la velocità.'),
  tr('I proiettili hanno una velocità e cadono: con il fucile di precisione, oltre i 200 m mira un po’ più in alto.'),
  tr('Colpire alla testa vale molto di più: la X dorata te lo conferma.'),
  tr('Le siepi del bocage fermano i proiettili, il filo spinato si salta solo con la rincorsa.'),
  tr('Dal campanile si vede tutta la spiaggia, ma si viene visti da lontano.'),
];

/** Avanzamento della schermata di caricamento. */
function loading(frac: number, step: string): void {
  const el = document.getElementById('loading');
  if (!el) return;
  (el.querySelector('.ld-bar i') as HTMLElement).style.width = `${Math.round(frac * 100)}%`;
  (el.querySelector('.ld-step') as HTMLElement).textContent = step;
  const tip = el.querySelector('.ld-tip') as HTMLElement;
  if (!tip.textContent) tip.textContent = TIPS[Math.floor(Math.random() * TIPS.length)]!;
  if (frac >= 1) {
    el.classList.add('done');
    setTimeout(() => el.remove(), 700);
  }
}

async function main(): Promise<void> {
  const ldEmblem = document.querySelector('.ld-emblem');
  if (ldEmblem) ldEmblem.innerHTML = emblemSvg(96, 'ld');
  loading(0.05, tr('Motore fisico'));
  await initPhysics();
  loading(0.15, tr('Generazione della mappa'));
  const param = new URLSearchParams(location.search).get('map');
  const mapId: MapId = param === 'test' || param === 'borgo' || param === 'omaha' ? param : 'normandia';
  usePeriodArt(mapId === 'normandia' || mapId === 'omaha');
  const useTestMap = mapId === 'test';
  const map: MapDef = mapId === 'test' ? TEST_MAP : mapId === 'borgo' ? buildBorgo() : mapId === 'omaha' ? buildOmaha() : buildNormandy();

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const renderer = createRenderer(canvas);
  const settings = loadSettings();
  const camera = new THREE.PerspectiveCamera(settings.view.fov, window.innerWidth / window.innerHeight, 0.05, 3000);
  camera.rotation.order = 'YXZ';

  let scene: THREE.Scene;
  let env: Environment | null = null;
  let particles: Particles | null = null;
  let surf: Surf | OmahaSea | null = null;
  if (useTestMap) {
    scene = createScene();
    scene.add(buildMapMeshes(map));
  } else if (mapId === 'omaha') {
    scene = new THREE.Scene();
    loading(0.3, tr('Cielo e luce'));
    env = createOvercast(scene, renderer);
    loading(0.45, tr('Spiaggia, ostacoli e difese'));
    scene.add(await buildOmahaMeshes(map, renderer));
    surf = new OmahaSea(map.terrain!);
    scene.add(surf.mesh);
    particles = new Particles(scene, map.smoke ?? []);
  } else {
    scene = new THREE.Scene();
    // in Normandia il sole del tardo pomeriggio sta a sud-ovest, alle spalle di chi sbarca
    loading(0.3, tr('Cielo e luce'));
    env = await createEnvironment(scene, renderer, mapId === 'normandia' ? Math.PI / 2 : 0);
    loading(0.45, tr('Edifici, difese e terreno'));
    scene.add(await buildBorgoMeshes(map, renderer));
    if (map.terrain?.seaLevel !== undefined) {
      surf = new Surf(map.terrain);
      scene.add(surf.mesh);
    }
    particles = new Particles(scene, map.smoke ?? []);
  }
  scene.add(camera);

  // arma in prima persona: scena separata disegnata sopra il mondo
  const viewmodel = new Viewmodel();
  viewmodel.setEnvironment(scene.environment);

  // effetti e preset grafici
  const post = new PostFX(renderer, scene, camera);
  post.overlay = { scene: viewmodel.scene, camera: viewmodel.camera };
  const applyGraphics = () => {
    const spec = post.apply(settings.graphics.preset);
    env?.setShadowQuality(spec.shadowMap, spec.shadowExtent);
    particles?.configure(spec.smoke, spec.dust);
  };
  applyGraphics();

  const physics = new PhysicsWorld(map);
  const motor = new RapierMotor(physics, settings.movement);
  const input = new Input(canvas, settings.input);
  const hudRoot = document.getElementById('hud')!;
  const gameHud = new GameHud(hudRoot, map);
  // Modalità nascosta: si apre scrivendo «ombra» (vedi ui/hackerView.ts). Le scelte restano salvate.
  const hacker = new HackerView(document.body);
  /** bersaglio agganciato (modalità nascosta) */
  let lockedId: number | null = null;
  const gui = createTuningPanel(settings, () => motor.applyParams(), applyGraphics);
  const music = new Music(settings.audio);
  const sfx = new Sfx(settings.audio);
  installUiSounds(sfx);
  const effects = new Effects(scene, (x, z) => map.terrain?.height(x, z) ?? 0);
  const targets = new Targets(scene);
  void targets.spawn(dummyPoints(map, mapId));
  const weaponHud = new WeaponHud(hudRoot);
  const weapons = new WeaponController(camera, viewmodel, effects, sfx, weaponHud, targets, physics);
  loading(0.8, tr('Armi'));
  await weapons.init(map.supplies?villageLoadout():undefined);
  const supplies = new Supplies(scene, hudRoot, map.supplies ?? [], weapons, physics, () => sfx.uiClick(),
    // vita e granate di chi gioca: in LAN le dice il server, nel battle royale la partita locale
    () => (mode === 'lan' ? { health: net.health, grenades: net.grenades }
      : isLocal() && battle.player ? { health: battle.player.health, grenades: battle.player.grenades }
      : { health: 100, grenades: GRENADE.max }),
    // in LAN vita e granate le aggiorna il server (arrivano con l'istantanea); qui solo per la partita locale
    (g) => {
      const p = isLocal() ? battle.player : null;
      if (!p) return;
      if (g.heal) p.health = Math.min(100, p.health + g.heal);
      if (g.grenades) p.grenades += g.grenades;
    });
  gameHud.taken=supplies.taken;
  // La dotazione scelta in armeria resta separata dai ritrovamenti della singola partita.
  const starting=weapons.ids;
  const resetInventory=(ids=starting)=>{
    supplies.reset();
    ids.forEach((id,i)=>{if(weapons.ids[i]!==id)weapons.equip(id);});
    weapons.refill();
  };
  effects.onShellLand = () => sfx.shellDrop();
  const footsteps = new Footsteps();
  if (surf) {
    const sea = surf;
    footsteps.onSplash = (x, z, intensity) => sea.splash(x, z, intensity);
  }
  // cambiando arma in armeria nella sala d'attesa LAN, il server deve saperlo
  let onEquip = (_ids: string[]) => {};
  const arsenal = new Arsenal(hudRoot, (id) => {
    weapons.equip(id);
    const slot=weapons.active;
    starting[slot]=id;
    onEquip(starting);
  }, () => weapons.ids, map.supplies?villageItems.map(getWeapon):undefined);

  // --- colore delle maniche e soldato della lobby secondo la fazione
  const SLEEVES: Record<Faction, number> = { us: 0x696446, de: 0x414f4b, ru: 0x7e6c45 };
  const lobby = new Lobby();
  lobby.setEnvironment(scene.environment);
  const setFaction = (f: Faction) => {
    viewmodel.setSleeveColor(SLEEVES[f]);
    void lobby.show(f, map.supplies ? starting[0] : undefined);
  };
  setFaction(settings.profile.faction);

  // --- stati: menu → partita ⇄ pausa; "over" = fine del battle royale (schermata dei risultati)
  type GameState = 'menu' | 'playing' | 'paused' | 'over';
  let gameState: GameState = 'menu';
  let mode: 'poligono' | 'br' | 'lan' | 'storia' = 'poligono';
  /** partita simulata qui nel browser: battle royale o missione della campagna */
  const isLocal = () => mode === 'br' || mode === 'storia';
  let kills = 0;
  let playTime = 0;
  /** attesa prima della prossima granata (secondi) */
  let nadeCool = 0;
  /** secondi dalla propria eliminazione (-1 = vivo) */
  let deadTime = -1;
  const battle = new Battle(scene, physics, map, settings.movement, effects, sfx, {
    playerHit: (dmg, from, zone) => {
      if (!zone) addShake(Math.min(0.6, 0.15 + dmg / 80));
      const yawTo = Math.atan2(-(from.x - state.pos.x), -(from.z - state.pos.z));
      let rel = (yawTo - input.yaw) % (Math.PI * 2);
      if (rel > Math.PI) rel -= Math.PI * 2;
      if (rel < -Math.PI) rel += Math.PI * 2;
      gameHud.hurt(zone ? null : -rel, dmg);
    },
    feed: (html) => gameHud.killFeed(html),
    playerKill: () => {
      kills++;
      if (mode === 'storia') campaign.kills++;
    },
    playerOut: (r: ResultData) => {
      if (mode === 'storia') {
        deadTime = 0;
        campaign.fallen();
        return;
      }
      // LAN: chi è eliminato resta a guardare la partita; i risultati arrivano quando finisce
      if (mode === 'lan' && !r.won) {
        if (deadTime < 0) deadTime = 0;
        pendingResult = r;
        if (spectating === null) spectating = '';
        return;
      }
      if (!r.won) deadTime = 0;
      setTimeout(() => {
        if (mode === 'br' ? !battle.active : mode === 'lan' ? !net.inMatch : true) return;
        gameState = 'over';
        input.allowLock = false;
        document.exitPointerLock();
        results.show(r);
      }, r.won ? 1500 : 2600);
    },
    zoneShrinking: () => sfx.zoneAlarm(),
    playerDown: () => {
      deadTime = 0;
      if (mode === 'storia') {
        campaign.fallen();
        return;
      }
      spectating = '';
    },
    killed: (victim, attacker, weapon, head) => {
      if (mode !== 'lan') return;
      if (victim === net.me) {
        // chi ci ha eliminato: scritto sotto «Sei stato eliminato», poi lo si segue
        killerId = attacker;
        const who = attacker !== null ? net.get(attacker) : undefined;
        gameHud.setKiller(who ? tr(who.name) : null, weapon, head);
      } else if (victim === watchId && attacker !== null && attacker !== net.me) {
        // chi stavamo seguendo è caduto: si passa a chi l'ha eliminato
        watchId = attacker;
        specSnap = true;
      }
    },
    matchEnd: () => {
      // c'è un vincitore: chi guardava vede ancora un attimo la scena, poi i risultati
      if (mode !== 'lan' || !pendingResult) return;
      setTimeout(() => showPendingResult(), 2500);
    },
  });
  /** risultato di chi è stato eliminato in LAN, mostrato a fine partita */
  let pendingResult: ResultData | null = null;
  /** in LAN, da eliminati: chi ci ha eliminato e chi si sta seguendo (id dei soldati) */
  let killerId: number | null = null;
  let watchId: number | null = null;
  /** posizione della telecamera da spettatore (ammorbidita) e se va spostata di colpo */
  const specCam = new THREE.Vector3();
  let specSnap = true;
  const resetSpectator = () => {
    pendingResult = null;
    killerId = null;
    watchId = null;
    specSnap = true;
    gameHud.setKiller(null);
  };
  const showPendingResult = () => {
    const r = pendingResult;
    if (!r || mode !== 'lan' || results.visible) return;
    pendingResult = null;
    spectating = null;
    gameState = 'over';
    input.allowLock = false;
    document.exitPointerLock();
    results.show(r);
  };
  const leaveBattle = () => {
    spectating = null;
    resetSpectator();
    campaign.stop();
    if (mode === 'storia') viewmodel.setSleeveColor(SLEEVES[settings.profile.faction]);
    battle.stop();
    if(weapons.ids.some((id,i)=>id!==starting[i]))resetInventory();
    if (mode === 'lan') {
      net.disconnect();
      battle.endExternal();
      lanLobby.hide();
    }
    results.hide();
    mode = 'poligono';
    deadTime = -1;
    targets.group.visible = true;
    weapons.targets = targets;
    gameHud.setZone(null);
    gameHud.clearFeed();
  };
  // --- campagna: la regia, i checkpoint e l'interfaccia della missione stanno in campaign/
  const toMenu = () => {
    // la campagna sta su altre mappe: al menu si torna ricaricando la pagina
    if (mapId === 'omaha') {
      location.assign(`${import.meta.env.BASE_URL}?campagna`);
      return;
    }
    leaveBattle();
    gameState = 'menu';
    input.allowLock = false;
    document.exitPointerLock();
    menu.showMenu('gioca');
  };
  const campaign = new CampaignGame(document.body, {
    battle,
    weapons,
    audio: settings.audio,
    difficulty: () => settings.profile.difficulty,
    playerName: () => 'Tom',
    groundHeight: (x, z) => map.terrain?.height(x, z) ?? 0,
    lookedAt: () => {
      const d = camera.getWorldDirection(new THREE.Vector3());
      return physics.raycast(camera.position, d, 110)?.point ?? null;
    },
    stage: {
      world: scene, battle, sfx, fx: effects,
      shake: (a) => addShake(a),
      ripple: (x, z, k) => surf?.splash(x, z, k),
      groundHeight: (x, z) => map.terrain?.height(x, z) ?? 0,
    },
    closeGate: () => {
      const wall = scene.getObjectByName('sbarramento');
      if (!map.actors || !wall) return null;
      const open = physics.place(map, map.actors.gate);
      wall.visible = true;
      return () => {
        open();
        wall.visible = false;
      };
    },
    gateAt: () => {
      const g = map.actors!.gate[0]!;
      return { x: g.x + 2, y: g.y + 0.8, z: g.z };
    },
    skipping: () => input.isDown('Space'),
    equip: (ids) => resetInventory(ids),
    place: (p) => {
      state = createMoveState(p.pos);
      input.yaw = p.yaw;
      input.pitch = 0;
      prevPos.set(p.pos.x, p.pos.y, p.pos.z);
      curPos.copy(prevPos);
      deadTime = -1;
    },
    finished: () => {
      gameState = 'over';
      input.allowLock = false;
      document.exitPointerLock();
    },
  });
  campaign.onMenu(() => {
    toMenu();
    if (mapId !== 'omaha') campaignPanel.show();
  });
  const startMission = async (id: string, resume: boolean) => {
    const mission = getMission(id);
    if (!mission) return;
    if (mission.map !== mapId) {
      location.assign(`${import.meta.env.BASE_URL}?map=${mission.map}&missione=${id}${resume ? '&riprendi' : ''}`);
      return;
    }
    results.hide();
    gameHud.clearFeed();
    gameHud.setZone(null);
    menu.hide();
    mode = 'storia';
    targets.group.visible = false;
    weapons.targets = battle;
    viewmodel.setSleeveColor(SLEEVES.us);
    kills = 0;
    playTime = 0;
    if (!(await campaign.start(mission, resume))) return;
    gameState = 'playing';
    input.allowLock = true;
    input.lock();
  };
  const startBattle = async () => {
    results.hide();
    gameHud.clearFeed();
    menu.hide();
    mode = 'br';
    targets.group.visible = false;
    weapons.targets = battle;
    resetInventory();
    const sp = await battle.start({
      difficulty: settings.profile.difficulty,
      faction: settings.profile.faction,
      name: settings.profile.name,
      loadout: weapons.ids,
    });
    state = createMoveState(sp.pos);
    input.yaw = sp.yaw;
    input.pitch = 0;
    prevPos.set(sp.pos.x, sp.pos.y, sp.pos.z);
    curPos.copy(prevPos);
    kills = 0;
    playTime = 0;
    deadTime = -1;
    gameState = 'playing';
    input.allowLock = true;
    input.lock();
  };
  // --- multiplayer in rete locale
  let lastLobby: Parameters<LanLobby['update']> | null = null;
  const net = new NetGame(physics, {
    lobby: (st, players, countdown, difficulty, teamMode, size, length) => {
      lastLobby = [st, players, countdown, difficulty, teamMode, size, length, net.address];
      lanLobby.me = net.me;
      // il server è tornato in sala d'attesa: la partita è finita per tutti
      if (st === 'lobby' && net.inMatch && mode === 'lan') {
        // eliminati che stavano guardando: se i risultati non sono ancora apparsi, è il momento
        showPendingResult();
        resetSpectator();
        net.leaveMatch();
        battle.endExternal();
        gameHud.setZone(null);
        spectating = null;
        if (!results.visible) {
          gameState = 'menu';
          input.allowLock = false;
          document.exitPointerLock();
        }
      }
      if (mode === 'lan' && gameState === 'menu' && !results.visible && !menu.visible) lanLobby.update(...lastLobby);
    },
    collected:(id,grant)=>supplies.collected(id,grant),
    start: (spawn,ids) => {
      void (async () => {
        resetInventory(ids);
        await battle.beginExternal(net.soldiers, net.me);
        battle.labelMates(net);
        spectating = null;
        resetSpectator();
        state = createMoveState(spawn.pos);
        input.yaw = spawn.yaw;
        input.pitch = 0;
        prevPos.set(spawn.pos.x, spawn.pos.y, spawn.pos.z);
        curPos.copy(prevPos);
        kills = 0;
        playTime = 0;
        deadTime = -1;
        lanLobby.hide();
        results.hide();
        gameHud.clearFeed();
        gameState = 'playing';
        input.allowLock = true;
        input.lock(); // se il browser lo impedisce (serve un clic), basta cliccare sul gioco
      })();
    },
    myHit: (zone, dmg, killed, point) => {
      const head = zone === 'head';
      weaponHud.hit(killed ? 'kill' : head ? 'head' : 'body');
      weaponHud.damageNumber(new THREE.Vector3(point.x, point.y, point.z), dmg, head);
      sfx.hit(head, killed);
      if (killed) weaponHud.elimination(head);
    },
    closed: () => {
      if (mode !== 'lan') return;
      battle.endExternal();
      results.hide();
      gameState = 'menu';
      input.allowLock = false;
      document.exitPointerLock();
      lanLobby.offline();
    },
  });
  // modalità nascosta: i colpi infiniti in LAN li deve sapere il server (è lui che conta le munizioni)
  net.setBottomless(hacker.opts.ammo);
  hacker.onChange = (o) => net.setBottomless(o.ammo);
  /** nome di chi si segue dopo essere stati eliminati ('' = ancora nessuno, null = non si guarda) */
  let spectating: string | null = null;
  /** accanto al nome: «ti ha eliminato» o «compagno» */
  let specNote = '';
  /**
   * Chi seguire da eliminati. Finché la propria squadra ha qualcuno in piedi si seguono solo
   * i compagni; poi chiunque, cominciando da chi ci ha eliminato. Spazio passa al successivo.
   */
  const pickWatched = (): Soldier | null => {
    const mine = net.get(net.me);
    const others = net.soldiers.filter((s) => s.alive && s.id !== net.me);
    const mates = others.filter((s) => !!mine && s.team === mine.team);
    const pool = mates.length ? mates : others;
    if (!pool.length) return null;
    const cam = camera.position;
    const nearest = () => pool.reduce((a, b) => (Math.hypot(b.move.pos.x - cam.x, b.move.pos.z - cam.z) < Math.hypot(a.move.pos.x - cam.x, a.move.pos.z - cam.z) ? b : a));
    let t = pool.find((s) => s.id === watchId) ?? pool.find((s) => s.id === killerId) ?? nearest();
    // la prima volta si scartano gli Spazio premuti mentre si giocava
    const next = input.consumePressed('Space');
    if (watchId !== null && next && pool.length > 1) t = pool[(pool.indexOf(t) + 1) % pool.length]!;
    // cambio di persona: la telecamera salta, non attraversa la mappa
    if (t.id !== watchId) specSnap = true;
    watchId = t.id;
    return t;
  };
  const showLan = async () => {
    results.hide();
    menu.hide();
    gameHud.clearFeed();
    gameHud.setZone(null);
    mode = 'lan';
    gameState = 'menu';
    targets.group.visible = false;
    weapons.targets = net;
    input.allowLock = false;
    document.exitPointerLock();
    battle.endExternal();
    if (net.connected) {
      if (lastLobby) lanLobby.update(...lastLobby);
      return;
    }
    lanLobby.connecting();
    try {
      await net.connect({ name: settings.profile.name, faction: settings.profile.faction, loadout: starting });
    } catch {
      lanLobby.offline();
    }
  };
  onEquip = (ids) => {
    if (map.supplies && weapons.active === 0) void lobby.show(settings.profile.faction, ids[0]);
    if (mode === 'lan' && !net.inMatch) net.setLoadout(ids);
  };
  const lanLobby = new LanLobby(document.body, {
    start: (d, teamMode, size, length) => net.requestStart(d, teamMode, size, length),
    arsenal: () => void arsenal.open(),
    leave: () => {
      leaveBattle();
      gameState = 'menu';
      menu.showMenu('gioca');
    },
    retry: () => void showLan(),
  });
  const results = new Results(document.body, {
    again: () => (mode === 'lan' ? void showLan() : void startBattle()),
    menu: () => {
      leaveBattle();
      gameState = 'menu';
      menu.showMenu('gioca');
    },
  });
  const racconto = new Racconto(document.body, settings.audio);
  const campaignPanel = new CampaignPanel(document.body, campaign, { mission: getMission('dog_green')!, trial: getMission('prova')! }, {
    play: (m, resume) => {
      if (resume || m.id !== 'dog_green') {
        void startMission(m.id, resume);
        return;
      }
      // prima il prologo; la musica della sala d'attesa resta sotto le voci
      music.sotto = 0.22;
      racconto.avvia(PROLOGO, () => {
        music.sotto = 1;
        void startMission(m.id, false);
      });
    },
  });
  const menu = new Menu(document.body, settings, {
    play: (m) => {
      if (m === 'storia') {
        campaignPanel.show();
        return;
      }
      if (m === 'lan') {
        void showLan();
        return;
      }
      if (m === 'br') {
        void startBattle();
        return;
      }
      leaveBattle();
      gameState = 'playing';
      menu.hide();
      kills = 0;
      playTime = 0;
      resetInventory();
      spawnIndex=0;
      respawn();
      input.allowLock = true;
      input.lock();
    },
    resume: () => {
      gameState = 'playing';
      menu.hide();
      input.allowLock = true;
      input.lock();
    },
    quitToMenu: () => toMenu(),
    canEquip:()=> gameState==='menu'||mode==='poligono',
    openArsenal: () => void arsenal.open(),
    faction: (f) => setFaction(f),
    changed: (kind) => {
      saveSettings(settings);
      if (kind === 'graphics') applyGraphics();
    },
  });
  input.allowLock = false;
  weapons.onFire = (def, eye) => {
    if (isLocal()) battle.playerFired(def, eye);
    if (mode === 'storia') campaign.fired(camera);
    // in rete gli spari li simula il server: qui solo effetti
    // ogni colpo dà una piccola scossa, più forte per le armi pesanti
    addShake(Math.min(0.35, 0.03 + def.recoil.pitch * 0.025 + (def.pellets > 1 ? 0.12 : 0)));
  };
  battle.onShake = (a) => addShake(a);
  weapons.onKill = (head, weaponName) => {
    if (mode !== 'poligono') return; // nelle partite il registro arriva dagli eventi della partita
    kills++;
    gameHud.killFeed(`${tr('{tu} hai abbattuto un bersaglio', { tu: `<b class="me">${tr('Tu')}</b>` })} · ${tr(weaponName)}${head ? ` · ${tr('alla testa')}` : ''}`);
  };
  const pauseGame = () => {
    gameState = 'paused';
    input.allowLock = false;
    menu.showPause();
  };
  // uscendo dal gioco con Esc si va in pausa (ma non se si apre l'arsenale)
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && gameState === 'playing' && !arsenal.isOpen) {
      pauseGame();
    }
  });
  // trascinando nel menu, il soldato della lobby ruota
  window.addEventListener('mousemove', (e) => {
    if (gameState === 'menu' && menu.screen === 'menu' && !arsenal.isOpen && e.buttons === 1 && e.clientX > window.innerWidth * 0.55) lobby.rotateBy(e.movementX);
  });
  let menuAngle = 0;
  // "sensazione" della telecamera: oscillazione del passo, inclinazioni, atterraggi
  const feel = { phase: 0, roll: 0, landY: 0, landV: 0, wasGrounded: true, fallV: 0, bobAmp: 0 };
  // scossoni della visuale ("trauma" 0..1 che si spegne; l'ampiezza cresce col quadrato)
  const shake = { trauma: 0, t: 0 };
  const addShake = (a: number) => (shake.trauma = Math.min(1, shake.trauma + a));

  // immagini delle schede delle modalità: tre inquadrature della mappa vera
  const capture = (pos: [number, number, number], target: [number, number, number]): string => {
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 3000);
    cam.position.set(...pos);
    cam.lookAt(...target);
    // Il fotogramma deve rientrare nel canvas anche su monitor ultrawide.
    const w = Math.min(renderer.domElement.width, Math.floor(renderer.domElement.height * (16 / 9)));
    const h = Math.round(w * (9 / 16));
    renderer.setViewport(0, 0, w / renderer.getPixelRatio(), h / renderer.getPixelRatio());
    renderer.render(scene, cam);
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 270;
    c.getContext('2d')!.drawImage(renderer.domElement, 0, renderer.domElement.height - h, w, h, 0, 0, 480, 270);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    return c.toDataURL('image/jpeg', 0.85);
  };
  if (mapId === 'normandia') {
    setTimeout(() => {
      menu.setTileImages({
        poligono: capture([-14, 3.5, 60], [2, 7, 18]),
        br: capture([48, 34, 4], [0, 6, -34]),
        lan: capture([-30, 12, 30], [0, 6, -20]),
        storia: capture([4, 2.5, 86], [-4, 2, 50]),
      });
    }, 1500);
  }

  const spawns = map.spawns ?? [{ pos: map.spawn, yaw: map.spawnYaw }];
  let spawnIndex = 0;
  let state: MoveState = createMoveState(map.spawn);
  const prevPos = new THREE.Vector3();
  const curPos = new THREE.Vector3();
  const respawn = () => {
    const sp = spawns[spawnIndex++ % spawns.length]!;
    state = createMoveState(sp.pos);
    input.yaw = sp.yaw;
    input.pitch = 0;
    prevPos.set(state.pos.x, state.pos.y, state.pos.z);
    curPos.copy(prevPos);
  };
  respawn();

  // Valori ammorbiditi per la telecamera
  let eye = settings.movement.standEyeHeight;
  let fov = settings.view.fov;
  const sunDir = env?.sunDir ?? new THREE.Vector3(-0.6, 0.5, 0.4).normalize();
  const eyePos = new THREE.Vector3();
  const vel = new THREE.Vector3();

  window.addEventListener('resize', () => {
    post.resize();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  // Solo in sviluppo: accesso dalla console del browser per il debug.
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __uf: { battle, startBattle, net, showLan, get state() { return state; }, input, settings, music, sfx, renderer, scene, camera, applyGraphics, map, respawn, post, weapons, targets, arsenal, viewmodel, menu, lobby, racconto, campaign, startMission, get mode() { return mode; }, get gameState() { return gameState; } },
    });
  }

  const assist = new AimAssist();
  let accumulator = 0;
  let last = performance.now();
  loading(1, tr('Pronto'));
  const query = new URLSearchParams(location.search);
  if (query.has('armeria')) void arsenal.open();
  if (query.has('campagna')) campaignPanel.show();
  const direct = query.get('missione');
  if (direct) {
    void startMission(direct, query.has('riprendi'));
    // ricaricando la pagina si riparte dal checkpoint, non da capo
    query.set('riprendi', '1');
    history.replaceState(null, '', `?${query}`);
  }

  const frame = (now: number) => {
    // limitato tra 0 e 0.25 s: il primo timestamp può essere prima di `last`, e dopo una pausa evitiamo la "spirale"
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;

    // Tasti "una volta"
    if (input.consumePressed('F1') || input.consumePressed('KeyP')) {
      if (gui._hidden) {
        gui.show();
        document.exitPointerLock();
      } else gui.hide();
    }
    // nel battle royale le armi sono quelle con cui si parte: niente armeria a metà partita
    if (input.consumePressed('KeyB') && gameState !== 'menu' && mode === 'poligono') {
      arsenal.toggle();
      if (!arsenal.isOpen && gameState === 'playing') input.lock();
    }
    if (input.consumePressed('Escape')) {
      if (arsenal.isOpen) {
        arsenal.close();
        if (gameState === 'playing') input.lock();
      } else if (gameState === 'playing' && !input.locked) {
        // Il browser può aver rifiutato la cattura del puntatore all'avvio.
        pauseGame();
      } else if (!menu.back() && gameState === 'paused') {
        menu.hide();
        gameState = 'playing';
        input.allowLock = true;
        input.lock();
      }
    }
    if (input.consumePressed('KeyK') && mode === 'poligono' && gameState==='playing' && !arsenal.isOpen) respawn();
    weapons.handleKeys(input);
    if (input.consumePressed('KeyF') && mode === 'storia' && gameState === 'playing') campaign.command();

    const alive = isLocal() ? !!battle.player?.alive && !battle.player.down : mode === 'lan' ? (net.inMatch && (net.get(net.me)?.alive ?? false)) : true;
    const scened = mode === 'storia' && campaign.inScene;
    const playing = gameState === 'playing' && input.locked && !arsenal.isOpen && alive && !scened;
    const usePressed = input.consumePressed('KeyE');
    if (usePressed && playing && mode === 'storia') campaign.use();
    const burdened = mode === 'storia' && campaign.carrying;
    supplies.update(state,input.yaw,playing,usePressed,mode==='lan'?id=>net.collect(id):undefined);
    const w = weapons.current.def;
    // modalità nascosta, colpi infiniti: caricatori sempre pieni e nessuna ricarica
    // (in LAN lo stesso lo fa il server, che decide gli spari)
    if (hacker.opts.ammo && (mode === 'br' || mode === 'lan')) {
      for (const s of weapons.slots) {
        s.ammo = s.def.magazine;
        s.reserve = s.def.reserve;
        s.reloading = 0;
      }
    }
    if (deadTime >= 0) deadTime += dt;
    if (playing) playTime += dt;

    // Granata (tasto G): parte poco davanti agli occhi, nella direzione dello sguardo.
    // Chi decide davvero è la partita (o il server in LAN): qui si controlla solo il minimo
    // per non mandare richieste inutili.
    nadeCool = Math.max(0, nadeCool - dt);
    const throwPressed = input.consumePressed('KeyG');
    const nadeMode = mode === 'br' || (mode === 'lan' && net.inMatch);
    if (throwPressed && playing && nadeMode && !burdened && nadeCool <= 0) {
      const c = Math.cos(input.pitch);
      const eyeY = state.pos.y + eye;
      const from = { x: state.pos.x - Math.sin(input.yaw) * c * 0.35, y: eyeY + Math.sin(input.pitch) * 0.35, z: state.pos.z - Math.cos(input.yaw) * c * 0.35 };
      const v = throwVelocity(input.yaw, input.pitch, state.vel);
      let thrown = false;
      if (mode === 'br') thrown = battle.throwGrenade(from, v);
      else if (net.grenades > 0) {
        net.throwGrenade(from, v);
        thrown = true;
      }
      if (thrown) {
        nadeCool = GRENADE.cooldown;
        sfx.charge();
      } else sfx.dryFire();
    }

    // --- Simulazione a passo fisso ---
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      prevPos.copy(curPos);
      const raw = input.moveInput();
      const cmd = playing
        ? { ...raw, aim: weapons.ads > 0.5, speedMul: w.moveMul * (burdened ? 0.42 : 1), ...(burdened ? { jump: false } : {}) }
        : { ...raw, forward: 0, right: 0, jump: false, speedMul: w.moveMul };
      const lanActive = mode === 'lan' && net.inMatch;
      // rete: prima ci si riallinea all'ultimo stato del server, poi si prevede il nuovo passo
      if (lanActive) net.reconcile(state, motor, settings.movement);
      stepMovement(state, cmd, FIXED_DT, settings.movement, motor);
      footsteps.update(state, map, sfx, settings.movement.runSpeed);
      if (state.pos.y < -30 && mode === 'poligono') respawn();
      curPos.set(state.pos.x, state.pos.y, state.pos.z);
      // battle royale: la partita va avanti solo mentre si gioca (in pausa si ferma tutto)
      // la missione comincia quando si clicca per entrare, non mentre si guarda lo schermo
      if (isLocal() && battle.active && ((gameState === 'playing' && (mode === 'br' || input.locked)) || (gameState === 'over' && mode === 'br'))) {
        if (mode === 'storia' && campaign.inScene) campaign.sceneStep(FIXED_DT);
        else {
          battle.fixedStep(FIXED_DT, state, input.yaw, input.pitch, camera.position);
          if (mode === 'storia') campaign.step(FIXED_DT, state.pos, input.yaw);
        }
      }

      eyePos.set(state.pos.x, state.pos.y + eye, state.pos.z);
      vel.set(state.vel.x, state.vel.y, state.vel.z);
      weapons.fixedUpdate(FIXED_DT, {
        eye: eyePos,
        yaw: input.yaw,
        pitch: input.pitch,
        trigger: playing && !burdened && input.firing,
        aiming: playing && !burdened && input.aiming,
        moveFrac: horizontalSpeed(state.vel) / settings.movement.runSpeed,
        grounded: state.grounded,
        velocity: vel,
      });
      if (lanActive) {
        net.sendCmd(cmd, input.yaw, input.pitch, playing && input.firing, weapons.lastReload, weapons.active);
        net.step(FIXED_DT, state, input.yaw);
        battle.externalStep(net, FIXED_DT, camera.position);
      }
      accumulator -= FIXED_DT;
    }
    const alpha = accumulator / FIXED_DT;
    // LAN: gli altri soldati nella posizione di questo istante (non dell'ultimo passo),
    // per la grafica e per la mira assistita
    if (mode === 'lan' && net.inMatch) net.interpolate();

    // --- Telecamera ---
    const k = 1 - Math.exp(-dt * 14);
    // feriti a terra: si guarda dal basso
    eye += ((mode === 'storia' && battle.player?.down ? 0.35 : eyeHeight(state, settings.movement)) - eye) * k;
    const speed = horizontalSpeed(state.vel);
    const v = settings.view;
    const kick = Math.max(0, Math.min(1, (speed - settings.movement.runSpeed) / 8)) * v.speedFovKick * (1 - weapons.ads);
    const hipFov = v.fov + kick;
    // zoom vero: il campo visivo si stringe del fattore d'ingrandimento dell'arma
    const adsFov = 2 * Math.atan(Math.tan((v.fov * DEG) / 2) / weapons.zoom) / DEG;
    const targetFov = hipFov + (adsFov - hipFov) * weapons.ads;
    fov += (targetFov - fov) * (1 - Math.exp(-dt * 30));
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    // sensibilità proporzionale allo zoom: mirando il bersaglio "scorre" sullo schermo alla stessa velocità
    input.sensScale = (Math.tan((fov * DEG) / 2) / Math.tan((v.fov * DEG) / 2)) * (weapons.ads > 0.01 ? settings.input.aimSensitivityMul : 1);
    // mira assistita: vale anche in LAN (la si regola da Impostazioni → Mira assistita)
    const lanPlaying = mode === 'lan' && net.inMatch;
    const assisted = mode !== 'lan' || lanPlaying ? settings.input.aimAssist : 0;
    weapons.steady = assisted;
    weapons.bend.yaw = weapons.bend.pitch = 0;
    // l'aggancio della modalità nascosta funziona anche con la mira assistita spenta
    if (playing && !burdened && (assisted > 0 || hacker.opts.lock)) {
      const r = weapons.recoil, mouse = input.peekLook();
      // occhi in questo istante (la telecamera si sposta più sotto: sarebbe ancora quella di prima)
      const assistEye = { x: prevPos.x + (curPos.x - prevPos.x) * alpha, y: prevPos.y + (curPos.y - prevPos.y) * alpha + eye, z: prevPos.z + (curPos.z - prevPos.z) * alpha };
      // modalità nascosta, tasto destro: aggancio dell'avversario più vicino al mirino (solo se si vede)
      const enemies = hacker.opts.lock && input.aiming && (mode === 'br' || lanPlaying)
        ? lanPlaying ? battle.enemiesOf(net.soldiers, net.me) : battle.match ? battle.enemiesOf(battle.match.soldiers, 1, alpha) : []
        : [];
      const lock = enemies.length
        ? pickLock(
            { eye: assistEye, yaw: input.yaw + r.yaw, pitch: input.pitch + r.pitch, bulletSpeed: w.bulletSpeed, gravity: w.gravity, maxAngle: 60 * DEG, maxDist: 250 },
            enemies.map((e) => ({
              id: e.id,
              // testa, poi petto (più bassi se accovacciato)
              points: e.crouching ? [{ x: e.pos.x, y: e.pos.y + 1.05, z: e.pos.z }, { x: e.pos.x, y: e.pos.y + 0.75, z: e.pos.z }] : [{ x: e.pos.x, y: e.pos.y + 1.6, z: e.pos.z }, { x: e.pos.x, y: e.pos.y + 1.25, z: e.pos.z }],
              vel: e.vel,
            })),
            (p) => battle.inSight(assistEye, p),
            lockedId,
          )
        : null;
      lockedId = lock?.id ?? null;
      if (lock) {
        // veloce: arriva in circa 50 ms; istantaneo: subito, nello stesso fotogramma
        const t = lockTurn(lock, input.yaw + r.yaw, input.pitch + r.pitch, hacker.opts.snap ? 1e6 : 60, dt);
        input.nudge(t.yaw, t.pitch);
        // il mouse quasi non conta finché si è agganciati: non si "lotta" con la mira
        input.sensScale *= 0.5;
        // i colpi partono già dritti sul bersaglio, anche mentre la visuale sta ancora arrivando
        weapons.bend.yaw = t.missYaw - t.yaw;
        weapons.bend.pitch = t.missPitch - t.pitch;
        weapons.steady = 1;
      }
      const help = lock || assisted <= 0 ? null : assist.step({
        eye: assistEye, yaw: input.yaw + r.yaw, pitch: input.pitch + r.pitch, mouseYaw: mouse.yaw, mousePitch: mouse.pitch,
        ads: input.aiming, firing: input.firing, bulletSpeed: w.bulletSpeed, gravity: w.gravity, vel: state.vel,
      }, mode === 'poligono' ? targets.assistTargets() : lanPlaying ? battle.assistTargetsOf(net.soldiers, net.me) : battle.assistTargets(alpha), assisted, dt, (p) => battle.inSight(assistEye, p));
      if (help) {
        input.nudge(help.yaw, help.pitch);
        input.sensScale *= help.slow;
        weapons.bend.yaw = help.bendYaw;
        weapons.bend.pitch = help.bendPitch;
      }
    } else lockedId = null;
    if (gameState === 'menu') {
      // menu: lenta ripresa aerea della mappa, il soldato della lobby in primo piano
      menuAngle += dt * 0.035;
      const r = 62;
      camera.position.set(Math.sin(menuAngle) * r, 26, Math.cos(menuAngle) * r * 0.8 + 10);
      camera.lookAt(0, 4, -10);
      camera.fov = 55;
      camera.updateProjectionMatrix();
      fov = 55;
      post.setOverlay(lobby.scene, lobby.camera);
      lobby.update(dt, camera.aspect);
    } else {
      post.setOverlay(viewmodel.scene, viewmodel.camera);
      camera.position.lerpVectors(prevPos, curPos, alpha);
      camera.position.y += eye;
      // --- sensazione del movimento (mirando si riduce quasi a zero: la mira resta ferma)
      const cm = settings.view.cameraMotion * (1 - 0.85 * weapons.ads);
      const onGround = state.grounded && !state.sliding;
      const runK = Math.min(1, speed / settings.movement.runSpeed);
      feel.bobAmp += ((onGround ? runK : 0) - feel.bobAmp) * (1 - Math.exp(-dt * 8));
      feel.phase += dt * speed * (state.crouching ? 2.6 : 1.55);
      const bobY = Math.abs(Math.sin(feel.phase)) * 0.035 * feel.bobAmp - 0.0175 * feel.bobAmp;
      const bobX = Math.cos(feel.phase) * 0.018 * feel.bobAmp;
      // atterraggio: la visuale "cede" e risale come una molla
      if (!state.grounded) feel.fallV = Math.max(feel.fallV, -state.vel.y);
      if (state.grounded && !feel.wasGrounded && feel.fallV > 3) {
        feel.landV -= Math.min(2.4, feel.fallV * 0.14);
        if (feel.fallV > 9) addShake(Math.min(0.4, (feel.fallV - 9) * 0.05));
      }
      if (state.grounded) feel.fallV = 0;
      feel.wasGrounded = state.grounded;
      const k1 = 180, c1 = 18;
      // a passi piccoli: con fotogrammi lenti un passo unico fa divergere la molla (e lo schermo diventa nero)
      const steps = Math.ceil(dt / (1 / 120)), h = dt / Math.max(1, steps);
      for (let i = 0; i < steps; i++) {
        feel.landV += (-k1 * feel.landY - c1 * feel.landV) * h;
        feel.landY += feel.landV * h;
      }
      // inclinazione: passo laterale e scivolata
      const moveIn = input.moveInput();
      const targetRoll = (state.vault ? -.055*Math.sin(Math.PI*state.vault.time/.455) : 0) + (playing ? -moveIn.right * 0.018 * runK : 0) + (state.sliding ? 0.045 : 0);
      feel.roll += (targetRoll - feel.roll) * (1 - Math.exp(-dt * 7));
      const right = new THREE.Vector3(Math.cos(input.yaw), 0, -Math.sin(input.yaw));
      camera.position.addScaledVector(right, bobX * cm);
      camera.position.y += (bobY + feel.landY * 0.12) * cm;
      // eliminati: la visuale si solleva lentamente sopra il punto in cui si è caduti
      if (deadTime >= 0) {
        const k = Math.min(1, deadTime / 3);
        camera.position.y += k * k * (3 - 2 * k) * 6;
      }
      // scossa: rumore morbido (somma di sinusoidi), mirando molto più contenuta
      shake.t += dt;
      shake.trauma = Math.max(0, shake.trauma - dt * 1.4);
      const sh = shake.trauma * shake.trauma * settings.view.cameraMotion * (1 - 0.6 * weapons.ads);
      const n = (f: number, o: number) => Math.sin(shake.t * f + o) * 0.6 + Math.sin(shake.t * f * 2.3 + o * 1.7) * 0.4;
      const shPitch = n(31, 0.3) * 0.022 * sh;
      const shYaw = n(27, 2.1) * 0.022 * sh;
      const shRoll = n(23, 4.2) * 0.035 * sh;
      const recoil = weapons.recoil;
      camera.rotation.set(input.pitch + recoil.pitch + feel.landY * 0.04 * cm + shPitch, input.yaw + recoil.yaw + shYaw, feel.roll * cm + shRoll);
      // eliminati in LAN: dopo qualche secondo sul punto della caduta si segue un altro giocatore
      // (visuale alle sue spalle) fino alla fine della partita
      if (spectating !== null && mode === 'lan' && net.inMatch && deadTime > 2.5) {
        const target = pickWatched();
        spectating = target ? tr(target.name) : '';
        specNote = !target ? '' : target.id === killerId ? tr('ti ha eliminato') : target.team === net.get(net.me)?.team ? tr('compagno') : '';
        if (target) {
          const p = target.move.pos;
          const head = new THREE.Vector3(p.x, p.y + 1.6, p.z);
          // un po' dietro e sopra la testa; se c'è un muro la telecamera si avvicina
          const dir = new THREE.Vector3(Math.sin(target.yaw) * 3.4, 0.8, Math.cos(target.yaw) * 3.4);
          const len = dir.length();
          dir.divideScalar(len);
          const hit = physics.raycast(head, dir, len);
          const want = head.clone().addScaledVector(dir, hit ? Math.max(0.3, hit.t - 0.3) : len);
          if (specSnap) specCam.copy(want);
          else specCam.lerp(want, 1 - Math.exp(-dt * 9));
          specSnap = false;
          camera.position.copy(specCam);
          camera.lookAt(head.x, head.y - 0.1, head.z);
        }
      }
    }
    if (mode === 'storia') campaign.direct(camera);
    camera.updateMatrixWorld();
    // chi ascolta è la telecamera: i suoni arrivano dalla loro direzione
    {
      const e = camera.matrixWorld.elements;
      sfx.setListener(camera.position, { x: -e[8]!, y: -e[9]!, z: -e[10]! }, { x: e[4]!, y: e[5]!, z: e[6]! });
    }

    env?.update(camera.position);
    particles?.update(dt, camera.position);
    surf?.update(dt);
    targets.update(dt);
    battle.eye.copy(camera.position);
    // modalità nascosta: rettangoli sugli avversari (anche dietro i muri)
    if (hacker.opts.esp && (gameState === 'playing' || gameState === 'over') && (mode === 'br' || (mode === 'lan' && net.inMatch))) {
      const list = mode === 'lan' ? battle.enemiesOf(net.soldiers, net.me) : battle.match ? battle.enemiesOf(battle.match.soldiers, 1, alpha) : [];
      const eyeNow = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
      hacker.draw(camera, list.map((e) => ({
        ...e,
        visible: battle.inSight(eyeNow, { x: e.pos.x, y: e.pos.y + (e.crouching ? 1 : 1.5), z: e.pos.z }) || battle.inSight(eyeNow, { x: e.pos.x, y: e.pos.y + 0.6, z: e.pos.z }),
      })), lockedId);
    } else hacker.clear();
    if (mode === 'lan' && net.inMatch) {
      battle.externalFrame(dt, net.soldiers, net.zone.current);
      const z = net.zone;
      const out = Math.hypot(state.pos.x - z.current.x, state.pos.z - z.current.z) - z.current.r;
      gameHud.setZone({ current: z.current, next: z.next, stage: z.stage, timeLeft: z.timeLeft, outside: out });
    }
    // barra della vita del nemico inquadrato
    if (gameState === 'playing' && alive) {
      if (isLocal() && battle.match) battle.aimReveal(camera, battle.match.soldiers, 1);
      else if (mode === 'lan' && net.inMatch) battle.aimReveal(camera, net.soldiers, net.me);
    }
    if (isLocal()) battle.frame(dt, alpha);
    if (mode === 'storia') {
      campaign.pause(gameState === 'paused');
      if (gameState !== 'paused') campaign.frame(dt, camera);
    }
    if (mode === 'br') {
      const m = battle.match;
      gameHud.setZone(m ? { current: m.zone.current, next: m.zone.next, stage: m.zone.stage, timeLeft: m.zone.timeLeft, outside: m.zone.outside(state.pos.x, state.pos.z) } : null);
    }
    const look = input.consumeLook();
    weapons.frameUpdate(dt, {
      moving: speed / settings.movement.runSpeed,
      grounded: state.grounded,
      sliding: state.sliding,
      lookDX: look.dx,
      lookDY: look.dy,
      visible: gameState === 'playing' && !arsenal.isOpen && alive && !burdened && !(mode === 'storia' && campaign.inScene),
      sunDir,
    });
    effects.update(dt, camera);
    post.render();

    // musica solo nei menu e nella sala d'attesa: in partita si devono sentire passi e spari
    const letter = mode === 'storia' && campaign.music;
    if (letter) music.sotto = 0.35;
    music.setMood(gameState === 'menu' || letter ? 'lobby' : 'none');
    music.update(dt);
    // la risacca si sente vicino alla spiaggia
    const toSea = mapId === 'omaha' ? (-camera.position.z - 45) / 70 : (camera.position.z - 19) / 39;
    sfx.seaNear = map.terrain?.seaLevel !== undefined ? Math.max(0, Math.min(1, toSea)) : 0;
    sfx.updateAmbience(dt, gameState === 'playing' || gameState === 'over');
    gameHud.setVisible((gameState === 'playing' || gameState === 'over') && !arsenal.isOpen && !(mode === 'storia' && (campaign.inScene || gameState === 'over')));
    gameHud.setGrenades(mode === 'br' && battle.player ? battle.player.grenades : mode === 'lan' && net.inMatch ? net.grenades : null);
    gameHud.setPrompt(gameState === 'playing' && !input.locked && !arsenal.isOpen && alive);
    gameHud.update(dt, { spectating, specNote, specHint: mode === 'lan' && net.alive > 1, mates: mode === 'storia' ? campaign.mates : mode === 'lan' && net.inMatch ? net.soldiers.filter((s) => s.alive && s.id !== net.me && s.team === net.get(net.me)?.team).map((s) => ({ x: s.move.pos.x, z: s.move.pos.z, name: s.name })) : [], x: state.pos.x, z: state.pos.z, yaw: input.yaw, health: isLocal() ? Math.max(0, battle.player?.health ?? 0) : mode === 'lan' ? net.health : 100, shield: 0, kills: mode === 'lan' ? net.kills : mode === 'storia' ? campaign.kills : kills, alive: mode === 'br' ? battle.alive : mode === 'lan' ? net.alive : null, time: mode === 'storia' ? campaign.time : playTime, showFps: settings.graphics.showFps });

    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${String(err)}</pre>`);
});
