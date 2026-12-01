import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Input } from '../core/Input';
import { Loop } from '../core/Loop';
import { createRenderer } from '../core/Renderer';
import type { Enemy, EnemyType } from '../entities/Enemy';
import { Npc, QuestItem } from '../entities/Npc';
import { PlayerAvatar } from '../entities/PlayerAvatar';
import { EYE_HEIGHT, PlayerController } from '../entities/PlayerController';
import { WandView } from '../entities/WandView';
import { EnemyManager } from '../systems/EnemyManager';
import { Particles } from '../systems/Particles';
import { Sfx } from '../systems/Sfx';
import { LightPool, PLAYER_SPELLS, ProjectileSystem, type ImpactInfo, type SpellDef } from '../systems/Spells';
import { Hud, type SlotState } from '../ui/Hud';
import { WorldMap } from '../ui/WorldMap';
import { createSeededRandom } from '../utils/random';
import { CLEARING, FOREST, FOREST_EDGE, GRAVEYARD, OBELISK_SITES, inSchool } from '../world/terrain';
import { World } from '../world/World';
import { QuestLine, type Line, type QuestApi } from './Quests';

type GameState = 'title' | 'playing' | 'paused' | 'dialogue' | 'dead' | 'victory';

const HEAL_CD = 14;
const HEAL_MANA = 25;
const SHIELD_DRAIN = 14;
const PARRY_WINDOW = 0.3;

interface AmbientZone {
  x: number;
  z: number;
  r: number;
  types: EnemyType[];
  max: number;
  timer: number;
  tag: string;
}

const C_WHITE = new THREE.Color(2.2, 2.4, 2.8);
const C_HEAL = new THREE.Color(0.5, 2.4, 0.8);
const C_BLOCK = new THREE.Color(0.8, 1.4, 2.8);
const C_SOUL = new THREE.Color(0.9, 1.1, 1.4);

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1200);
  private readonly input: InputHolder;
  private readonly loop = new Loop(
    (dt, t) => this.update(dt, t),
    () => this.render(),
  );
  private rng = createSeededRandom(1);
  private readonly world: World;
  private readonly particles = new Particles(7000);
  private readonly lights: LightPool;
  private readonly projectiles: ProjectileSystem;
  private readonly enemies: EnemyManager;
  private readonly player = new PlayerController();
  private readonly wand = new WandView();
  private readonly avatar = new PlayerAvatar();
  private thirdPerson = false;
  private castPulse = 0;
  private readonly camGoal = new THREE.Vector3();
  private readonly lookPt = new THREE.Vector3();
  private readonly npc = new Npc(3.5, 58, Math.PI);
  private readonly map = new WorldMap();
  private readonly known = new Set<string>(['stupefy']);
  private mapOpen = false;
  private items: QuestItem[] = [];
  private readonly sfx = new Sfx();
  private readonly hud = new Hud();
  private readonly quest = new QuestLine();
  private readonly moon: THREE.DirectionalLight;

  private state: GameState = 'title';
  private frame = 0;
  private time = 0;
  private playTime = 0;
  private selected = 0;
  private readonly cooldowns = PLAYER_SPELLS.map(() => 0);
  private healCd = 0;
  private healLeft = 0;
  private ult = 0;
  private shieldOn = false;
  private shieldRaisedAt = -10;
  private trauma = 0;
  private hitstop = 0;
  private fovKick = 0;
  private frost = 0;
  private lastTarget: Enemy | null = null;
  private lastTargetT = 0;
  private dialogueQueue: Line[] = [];
  private dialogueDone: (() => void) | null = null;
  private lastDamageSource = '';
  private pausedForScreenshot = false;
  private reducedMotion = false;
  private zones: AmbientZone[] = [];
  private readonly impacts: ImpactInfo[] = [];
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly camFwd = new THREE.Vector3();
  private readonly screen = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.renderer.toneMappingExposure = 1.5;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.input = new InputHolder(new Input(canvas));

    this.scene.fog = new THREE.FogExp2('#1b2542', 0.0062);
    this.scene.background = new THREE.Color('#05070d');
    this.world = new World();
    this.scene.add(this.world.group);

    const hemi = new THREE.HemisphereLight('#8a9ccc', '#3a3630', 2.3);
    this.scene.add(hemi);
    this.moon = new THREE.DirectionalLight('#c4d2ff', 3.0);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const sc = this.moon.shadow.camera;
    sc.left = -45;
    sc.right = 45;
    sc.top = 45;
    sc.bottom = -45;
    sc.near = 1;
    sc.far = 220;
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.04;
    this.scene.add(this.moon, this.moon.target);

    this.scene.add(this.particles.points);
    this.lights = new LightPool(this.scene, 6);
    this.projectiles = new ProjectileSystem(this.scene, this.world, this.particles);
    this.enemies = new EnemyManager(this.scene, this.world, () => this.rng());
    this.npc.group.position.y = this.world.heightAt(this.npc.group.position.x, this.npc.group.position.z);
    this.scene.add(this.npc.group);
    this.scene.add(this.avatar.group);
    this.scene.add(this.camera);
    this.wand.attach(this.camera);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.75, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.hud.buildSpellbar(PLAYER_SPELLS);
    this.quest.attach(this.makeQuestApi());
    this.setupZones();
    this.bindUi();
    this.selectSpell(0);
    this.player.spawn(FOREST_EDGE.x, FOREST_EDGE.z, 0, this.world);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.installTestHooks();
    this.publishDiagnostics();
  }

  start(): void {
    this.loop.start();
  }

  dispose(): void {
    this.loop.stop();
    this.input.i.dispose();
    this.sfx.dispose();
    window.removeEventListener('resize', this.resize);
    this.renderer.dispose();
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }

  // ───────────────────────────── setup ─────────────────────────────

  private readonly resize = () => {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.particles.setViewportHeight(h * dpr);
  };

  private setupZones(): void {
    this.zones = [
      { x: FOREST.x + 20, z: FOREST.z + 15, r: 30, types: ['spider', 'spider', 'spider'], max: 4, timer: 0, tag: '' },
      { x: FOREST.x - 25, z: FOREST.z - 5, r: 25, types: ['spider', 'inferi'], max: 3, timer: 0, tag: '' },
      { x: GRAVEYARD.x + 10, z: GRAVEYARD.z + 40, r: 18, types: ['inferi', 'inferi', 'wizard'], max: 3, timer: 0, tag: '' },
      { x: -40, z: -80, r: 22, types: ['wizard', 'inferi', 'wraith'], max: 3, timer: 0, tag: '' },
      { x: 88, z: 78, r: 18, types: ['spider', 'wizard'], max: 3, timer: 0, tag: '' },
    ];
    this.zones.forEach((z, i) => (z.tag = `amb${i}`));
  }

  private bindUi(): void {
    const byId = (id: string) => document.getElementById(id) as HTMLElement;
    byId('start-button').addEventListener('click', () => {
      if (!this.commitName(true)) return;
      this.beginGame();
    });
    byId('player-name').addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') byId('start-button').click();
    });
    byId('resume-button').addEventListener('click', () => this.resume());
    byId('retry-button').addEventListener('click', () => this.respawn());
    byId('continue-button').addEventListener('click', () => {
      this.showScreen(null);
      this.state = 'playing';
      this.quest.restart();
      this.input.i.requestLock();
    });
    (byId('sens') as HTMLInputElement).addEventListener('input', (e) => {
      this.player.sensitivity = 0.0022 * Number((e.target as HTMLInputElement).value);
    });
    (byId('vol') as HTMLInputElement).addEventListener('input', (e) => {
      this.sfx.volume = Number((e.target as HTMLInputElement).value);
    });
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.input.i.locked) this.input.i.requestLock();
    });
    this.input.i.onLockChange = (locked) => {
      if (!locked && this.state === 'playing') this.pause();
    };
  }

  private showScreen(id: 'title' | 'pause' | 'death' | 'victory' | null): void {
    for (const s of ['title', 'pause', 'death', 'victory']) {
      document.getElementById(`screen-${s}`)?.classList.toggle('hidden', s !== id);
    }
    this.hud.setVisible(id === null || id === 'pause');
    if (id === 'title') this.map.setMode('title');
    else if (id === null || id === 'pause') this.map.setMode('mini');
    else this.map.setMode('hidden');
    this.mapOpen = false;
  }

  private beginGame(): void {
    this.sfx.unlock();
    this.showScreen(null);
    this.state = 'playing';
    this.player.level = 1;
    this.player.xp = 0;
    this.player.dmgMul = 1;
    this.player.maxHp = 100;
    this.player.maxMana = 100;
    this.player.hp = this.player.maxHp;
    this.player.mana = this.player.maxMana;
    this.known.clear();
    this.known.add('stupefy');
    this.world.schoolOpen = false;
    this.enemies.clear();
    this.projectiles.clear();
    this.particles.clear();
    for (const it of this.items) this.scene.remove(it.group);
    this.items = [];
    this.ult = 0;
    this.player.spawn(FOREST_EDGE.x, FOREST_EDGE.z, 0, this.world);
    this.quest.start(0);
    this.input.i.requestLock();
    this.hud.toast(this.quest.stage.title, 'Nhiệm vụ mới');
  }

  private pause(): void {
    this.state = 'paused';
    this.sfx.setShield(false);
    this.showScreen('pause');
  }

  private resume(): void {
    this.sfx.unlock();
    this.showScreen(null);
    this.state = 'playing';
    this.input.i.requestLock();
  }

  private respawn(): void {
    this.showScreen(null);
    this.enemies.removeWhere((e) => e.tag !== '' || !e.alive);
    this.projectiles.clear();
    this.particles.clear();
    const cp = this.quest.stage.checkpoint;
    this.player.spawn(cp.x, cp.z, cp.yaw, this.world);
    this.player.hp = this.player.maxHp;
    this.player.mana = this.player.maxMana;
    this.frost = 0;
    this.state = 'playing';
    this.quest.restart();
    this.input.i.requestLock();
  }

  private makeQuestApi(): QuestApi {
    const g = this;
    return {
      get playerPos() {
        return g.player.pos;
      },
      get npcPos() {
        return g.npc.group.position;
      },
      spawn: (type, x, z, tag, aggro = false) => g.placeEnemy(type, x, z, tag, aggro),
      spawnNamed: (type, x, z, tag, name, hp, xp) => {
        const e = g.placeEnemy(type, x, z, tag, true);
        e.retitle(name, hp, xp);
        return e;
      },
      count: (tag) => g.enemies.count(tag),
      removeTag: (tag) => g.enemies.removeWhere((e) => e.tag === tag),
      talk: (lines, then) => g.startDialogue(lines, then),
      bark: (s, t, d) => g.hud.subtitle(s, t, d),
      toast: (t, s) => g.hud.toast(t, s),
      spawnItem: (id, label, pos) => {
        const it = new QuestItem(id, label, pos);
        g.items.push(it);
        g.scene.add(it.group);
      },
      removeItems: () => {
        for (const it of g.items) g.scene.remove(it.group);
        g.items = [];
      },
      setRitual: (v) => g.world.setRitualIntensity(v),
      questSound: () => g.sfx.quest(),
      victory: () => g.victory(),
      rng: () => g.rng(),
      grantXp: (amount) => g.gainXp(amount),
      learnSpell: (id) => {
        if (g.known.has(id)) return;
        g.known.add(id);
        const spell = PLAYER_SPELLS.find((s) => s.id === id);
        g.hud.toast(`Học ${spell?.name ?? id}`, 'Phép mới trong thanh phép');
        const idx = PLAYER_SPELLS.findIndex((s) => s.id === id);
        if (idx >= 0) g.selectSpell(idx);
      },
      relic: (label, kind, amount) => {
        if (kind === 'hp') {
          g.player.maxHp += amount;
          g.player.hp = Math.min(g.player.maxHp, g.player.hp + amount);
          g.hud.toast(label, `+${amount} máu`);
        } else if (kind === 'mana') {
          g.player.maxMana += amount;
          g.player.mana = Math.min(g.player.maxMana, g.player.mana + amount);
          g.hud.toast(label, `+${amount} mana`);
        } else {
          g.player.dmgMul += amount;
          g.hud.toast(label, `+${Math.round(amount * 100)}% sát thương phép`);
        }
      },
      openSchool: () => {
        g.world.schoolOpen = true;
      },
    };
  }

  private commitName(required: boolean): boolean {
    const el = document.getElementById('player-name') as HTMLInputElement | null;
    const hint = document.getElementById('name-hint');
    const clean = (el?.value ?? '').replace(/[<>&]/g, '').trim().slice(0, 24);
    if (!clean) {
      if (required) {
        if (hint) hint.textContent = 'Hãy đặt tên trước khi bước vào rừng.';
        el?.focus();
        return false;
      }
      return true;
    }
    this.quest.playerName = clean;
    this.hud.setName(clean);
    if (hint) hint.textContent = '';
    return true;
  }

  /** Inferi stay outside the school until the last chapter opens the gate. */
  private placeEnemy(type: EnemyType, x: number, z: number, tag: string, aggro: boolean): Enemy {
    if (type === 'inferi' && !this.world.schoolOpen && inSchool(x, z)) {
      const side = this.rng() < 0.5 ? -1 : 1;
      x = side * (12 + this.rng() * 10);
      z = 88 + this.rng() * 18;
    }
    const e = this.enemies.spawn(type, x, z, tag, aggro);
    this.particles.burst(e.hitCenter, new THREE.Color(0.4, 1.6, 0.6), 30, 5, 0.5, 0.8, () => this.rng());
    return e;
  }

  private startDialogue(lines: Line[], then?: () => void): void {
    this.dialogueQueue = [...lines];
    this.dialogueDone = then ?? null;
    this.state = 'dialogue';
    this.shieldOn = false;
    this.sfx.setShield(false);
    this.nextDialogue();
  }

  private nextDialogue(): void {
    const line = this.dialogueQueue.shift();
    if (!line) {
      this.hud.hideDialogue();
      if (this.state === 'dialogue') this.state = 'playing';
      const cb = this.dialogueDone;
      this.dialogueDone = null;
      cb?.();
      return;
    }
    this.sfx.ui();
    this.hud.showDialogue(line[0], line[1]);
  }

  private victory(): void {
    this.state = 'victory';
    this.input.i.exitLock();
    this.sfx.levelUp();
    const t = document.getElementById('victory-text');
    if (t) {
      const m = Math.floor(this.playTime / 60);
      t.textContent = `Chúa tể Hắc ám gục giữa sân trường. Mai, Đăng và Hà còn sống, cổng đã im. Cấp ${this.player.level} · ${m} phút. Tàn dư của Hội Tro Tàn vẫn trong rừng — bạn có thể tiếp tục săn chúng.`;
    }
    this.showScreen('victory');
  }

  // ───────────────────────────── main loop ─────────────────────────────

  private update(rawDt: number, elapsed: number): void {
    this.frame++;
    if (this.pausedForScreenshot) {
      this.publishDiagnostics();
      return;
    }
    let dt = rawDt;
    if (this.hitstop > 0) {
      this.hitstop -= rawDt;
      dt *= 0.12;
    }
    this.time = elapsed;
    const input = this.input.i;
    const animDt = this.reducedMotion ? 0 : dt;

    this.world.update(animDt, this.reducedMotion ? 0 : elapsed);
    this.npc.update(animDt, this.player.pos);
    for (const it of this.items) it.update(animDt);
    this.lights.update(dt);

    if (this.state === 'title') {
      this.updateTitleCamera(elapsed);
      this.particles.update(animDt);
      input.endFrame();
      this.publishDiagnostics();
      return;
    }

    if ((this.state === 'playing' || this.state === 'dialogue') && input.wasPressed('KeyV')) this.toggleView();
    this.castPulse = Math.max(0, this.castPulse - dt * 2.2);

    if (this.state === 'dialogue') {
      if (input.wasPressed('KeyE') || input.wasPressed('Space') || input.wasPressed('Enter') || input.lmbPressed) this.nextDialogue();
      this.updateCamera(0);
      this.particles.update(animDt);
      this.hud.update(rawDt, this.player.hp / this.player.maxHp, this.frost);
      input.endFrame();
      this.publishDiagnostics();
      return;
    }

    if (this.state === 'playing') {
      this.playTime += dt;
      if (input.wasPressed('KeyM')) {
        this.mapOpen = !this.mapOpen;
        this.map.setOpen(this.mapOpen);
      }
      if (input.wasPressed('Escape')) {
        if (this.mapOpen) {
          this.mapOpen = false;
          this.map.setOpen(false);
        } else if (!input.locked) this.pause();
      }
      this.updatePlayer(dt);
      this.updateCombat(dt);
      this.updateEnemies(dt);
      this.updateInteraction();
      this.quest.update(dt);
      this.updateAmbient(dt);
      this.particles.update(dt);
      this.updateCamera(dt);
      this.updateHud(rawDt);
    } else {
      this.updateCamera(0);
    }

    input.endFrame();
    this.publishDiagnostics();
  }

  private toggleView(): void {
    this.thirdPerson = !this.thirdPerson;
    this.avatar.group.visible = this.thirdPerson;
    this.wand.root.visible = !this.thirdPerson;
    this.hud.toast(this.thirdPerson ? 'Nhìn toàn thân' : 'Góc nhìn thứ nhất', 'Phím V để đổi');
  }

  private updateTitleCamera(t: number): void {
    const y = this.world.heightAt(FOREST_EDGE.x, FOREST_EDGE.z);
    this.avatar.group.visible = true;
    this.avatar.group.position.set(FOREST_EDGE.x, y, FOREST_EDGE.z);
    this.avatar.group.rotation.y = -2.64;
    this.avatar.pose(t);
    const sway = Math.sin(t * 0.2) * 0.08;
    this.camera.position.set(0.85 + sway, y + 1.55, FOREST_EDGE.z + 1.55);
    this.camera.lookAt(FOREST_EDGE.x, y + 1.5, FOREST_EDGE.z);
    this.moon.position.set(this.camera.position.x * 0.3, 0, 0).addScaledVector(this.world.moonDir, 120);
    this.moon.target.position.set(0, 0, 0);
    this.wand.root.visible = false;
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const input = this.input.i;
    p.slowFactor = this.shieldOn ? 0.55 : 1;
    p.update(dt, input, this.world, true);
    if (p.stepEvent) this.sfx.footstep();
    if (p.dashEvent) {
      this.sfx.dash();
      this.fovKick += 8;
      p.forward(this.tmp);
      for (let i = 0; i < 18; i++) {
        this.particles.emit(
          p.pos.x + (this.rng() - 0.5),
          p.pos.y + 0.3 + this.rng() * 1.4,
          p.pos.z + (this.rng() - 0.5),
          -p.dashDir.x * 3,
          0.3,
          -p.dashDir.z * 3,
          C_BLOCK,
          0.25,
          0.4,
        );
      }
    }
    if (p.landEvent > 0) this.trauma = Math.min(1, this.trauma + p.landEvent * 0.02);

    // regen and heal-over-time
    p.regen(dt, this.shieldOn);
    if (this.healLeft > 0) {
      const amt = Math.min(this.healLeft, 22 * dt);
      this.healLeft -= amt;
      p.hp = Math.min(p.maxHp, p.hp + amt);
      if (this.rng() < dt * 25) {
        this.particles.emit(p.pos.x + (this.rng() - 0.5) * 1.2, p.pos.y + this.rng() * 1.6, p.pos.z + (this.rng() - 0.5) * 1.2, 0, 1.4, 0, C_HEAL, 0.2, 0.8);
      }
    }
    this.frost = Math.max(0, this.frost - dt * 0.6);
    // falling out of world safety
    if (p.pos.y < -20) p.spawn(this.quest.stage.checkpoint.x, this.quest.stage.checkpoint.z, 0, this.world);
  }

  private selectSpell(i: number): void {
    const n = PLAYER_SPELLS.length;
    let idx = ((i % n) + n) % n;
    if (!this.known.has(PLAYER_SPELLS[idx].id)) {
      const dir = i >= this.selected ? 1 : -1;
      for (let k = 0; k < n; k++) {
        idx = (idx + dir + n) % n;
        if (this.known.has(PLAYER_SPELLS[idx].id)) break;
      }
    }
    if (!this.known.has(PLAYER_SPELLS[idx].id)) return;
    this.selected = idx;
    this.wand.setSpellColor(PLAYER_SPELLS[this.selected].color);
  }

  private aimPoint(origin: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3): Enemy | null {
    let best = this.world.raycast(origin, dir, 160);
    let hit: Enemy | null = null;
    for (const e of this.enemies.list) {
      if (!e.alive) continue;
      this.tmp2.subVectors(e.hitCenter, origin);
      const t = this.tmp2.dot(dir);
      if (t < 0 || t > best) continue;
      const d2 = this.tmp2.lengthSq() - t * t;
      const r = e.hitRadius + 0.25;
      if (d2 < r * r) {
        best = t - Math.sqrt(r * r - d2);
        hit = e;
      }
    }
    out.copy(origin).addScaledVector(dir, best);
    return hit;
  }

  private updateCombat(dt: number): void {
    const input = this.input.i;
    const p = this.player;
    for (let i = 0; i < this.cooldowns.length; i++) this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt);
    this.healCd = Math.max(0, this.healCd - dt);

    for (let k = 0; k < PLAYER_SPELLS.length; k++) {
      if (!input.wasPressed(`Digit${k + 1}`)) continue;
      if (!this.known.has(PLAYER_SPELLS[k].id)) this.hud.subtitle('', `Chưa học ${PLAYER_SPELLS[k].name}.`, 1.4);
      else this.selectSpell(k);
    }
    if (input.wheel !== 0) this.selectSpell(this.selected + input.wheel);

    // Protego
    const wantShield = (input.rmb || input.down('KeyC')) && p.mana > 2;
    if (wantShield && !this.shieldOn) {
      this.shieldOn = true;
      this.shieldRaisedAt = this.time;
      this.sfx.setShield(true);
    } else if (!wantShield && this.shieldOn) {
      this.shieldOn = false;
      this.sfx.setShield(false);
    }
    if (this.shieldOn) p.mana = Math.max(0, p.mana - SHIELD_DRAIN * dt);

    // Cast
    const spell = PLAYER_SPELLS[this.selected];
    if (input.lmb && !this.shieldOn && this.cooldowns[this.selected] <= 0 && this.known.has(spell.id)) {
      if (p.mana >= spell.mana) this.cast(spell);
      else if (input.lmbPressed) this.hud.subtitle('', 'Không đủ mana!', 1.2);
    }

    // Episkey
    if (input.wasPressed('KeyF') && this.healCd <= 0 && p.mana >= HEAL_MANA && p.hp < p.maxHp) {
      p.mana -= HEAL_MANA;
      this.healCd = HEAL_CD;
      this.healLeft = 45;
      this.sfx.heal();
      this.particles.burst(this.tmp.set(p.pos.x, p.pos.y + 1, p.pos.z), C_HEAL, 40, 3, 0.3, 0.8, () => this.rng());
    }

    // Expecto Patronum
    if (input.wasPressed('KeyR') && this.ult >= 100) this.patronus();

    // Projectiles
    this.camera.getWorldDirection(this.camFwd);
    const shieldCenter = this.thirdPerson
      ? this.tmp.set(p.pos.x, p.pos.y + 1.15, p.pos.z).addScaledVector(this.player.forward(this.tmp2), 0.65)
      : this.tmp.copy(this.camera.position).addScaledVector(this.camFwd, 0.9);
    this.impacts.length = 0;
    this.projectiles.update(
      dt,
      this.enemies.list,
      {
        center: p.center,
        radius: 0.55,
        shield: { active: this.shieldOn, center: shieldCenter, radius: 1.35, parry: this.time - this.shieldRaisedAt < PARRY_WINDOW },
      },
      this.impacts,
      (proj) => {
        this.sfx.parry();
        this.wand.flashShield();
        this.hitstop = 0.08;
        this.particles.burst(proj.pos, C_WHITE, 40, 8, 0.3, 0.5, () => this.rng());
        this.lights.flash(proj.pos, C_BLOCK, 30, 0.3);
        this.project(proj.pos, (x, y) => this.hud.damageNumber(x, y, 'PHẢN ĐÒN!', 'reflect'));
        // steer the reflected bolt at the nearest enemy
        let best: Enemy | null = null;
        let bd = 60;
        for (const e of this.enemies.list) {
          if (!e.alive) continue;
          const d = e.hitCenter.distanceTo(proj.pos);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        if (best) proj.vel.subVectors(best.hitCenter, proj.pos).normalize().multiplyScalar(proj.spell.speed * 1.6);
      },
      this.camera,
      !this.reducedMotion,
    );
    for (const imp of this.impacts) this.resolveImpact(imp);
  }

  private cast(spell: SpellDef): void {
    const p = this.player;
    p.mana -= spell.mana;
    this.cooldowns[this.selected] = spell.cooldown;
    const origin = this.camera.getWorldPosition(this.tmp);
    this.camera.getWorldDirection(this.camFwd);
    const target = new THREE.Vector3();
    this.aimPoint(origin, this.camFwd, target);
    const tip = this.thirdPerson ? this.avatar.tipWorld(new THREE.Vector3()) : this.wand.tipWorld(new THREE.Vector3());
    this.castPulse = 1;
    const dir = target.sub(tip).normalize();
    if (dir.dot(this.camFwd) < 0.2) dir.copy(this.camFwd);
    this.projectiles.spawn('player', spell, tip, dir, p.dmgMul);
    this.wand.cast();
    this.sfx.cast(spell.id);
    this.hud.castPulse();
    this.lights.flash(tip, spell.color, spell.id === 'bombarda' ? 8 : 2.5, 0.08, 3);
    this.trauma = Math.min(1, this.trauma + (spell.id === 'bombarda' ? 0.25 : 0.04));
    if (spell.id === 'bombarda') this.fovKick += 4;
  }

  private damageEnemy(e: Enemy, amount: number, spell: SpellDef, dir: THREE.Vector3, direct: boolean, reflected = false): void {
    if (!e.alive) return;
    if (e.invulnerable) {
      this.project(e.hitCenter, (x, y) => this.hud.damageNumber(x, y, 'Khiên!', 'ice'));
      return;
    }
    const dealt = e.takeDamage(amount, spell.kind);
    if (dealt <= 0) return;
    const weak = (e.stats.weak[spell.kind] ?? 1) > 1;
    if (spell.stun > 0 && e.type !== 'boss' && e.type !== 'obelisk') e.stunT = Math.max(e.stunT, spell.stun);
    if (spell.slow > 0 && e.type !== 'obelisk') e.slowT = Math.max(e.slowT, spell.slow);
    if (spell.burn > 0 && e.type !== 'obelisk') {
      e.burnT = spell.burn;
      e.burnDps = 6 * this.player.dmgMul;
    }
    if (spell.knockback > 0 && e.type !== 'obelisk' && e.type !== 'boss') {
      e.knock.x += dir.x * spell.knockback;
      e.knock.z += dir.z * spell.knockback;
    }
    this.ult = Math.min(100, this.ult + dealt * 0.22);
    this.lastTarget = e;
    this.lastTargetT = 3;
    if (direct || dealt > 5) {
      this.project(e.hitCenter, (x, y) =>
        this.hud.damageNumber(x, y - 20, `${Math.round(dealt)}${weak ? '!' : ''}`, reflected ? 'reflect' : weak ? 'weak' : spell.kind === 'fire' ? 'fire' : spell.kind === 'ice' ? 'ice' : ''),
      );
    }
    if (direct) {
      this.hud.hit(!e.alive);
      this.sfx.hitEnemy(weak);
    }
    if (!e.alive) this.hitstop = Math.max(this.hitstop, e.type === 'boss' ? 0.5 : 0.05);
  }

  private resolveImpact(imp: ImpactInfo): void {
    const s = imp.spell;
    const rng = () => this.rng();
    if (imp.blocked) {
      this.sfx.block();
      this.wand.flashShield();
      this.player.mana = Math.max(0, this.player.mana - 4);
      this.particles.burst(imp.point, C_BLOCK, 24, 5, 0.25, 0.35, rng);
      return;
    }
    if (imp.hitPlayer) {
      this.damagePlayer(s.damage * imp.damageMul, s.name);
      this.particles.burst(imp.point, s.color, 14, 4, 0.25, 0.3, rng);
      return;
    }
    // world / enemy impact visuals
    const big = s.aoe > 4;
    this.particles.burst(imp.point, s.color, big ? 90 : s.aoe > 0 ? 45 : 18, big ? 14 : s.aoe > 0 ? 8 : 5, big ? 0.6 : 0.3, big ? 0.8 : 0.4, rng, s.kind === 'fire' ? 3 : -2);
    if (s.kind === 'fire') {
      for (let i = 0; i < 20; i++) {
        this.particles.emit(imp.point.x, imp.point.y, imp.point.z, (rng() - 0.5) * 5, 2 + rng() * 5, (rng() - 0.5) * 5, new THREE.Color(3, 1.2, 0.2), 0.1, 1 + rng(), 0.8, -6);
      }
    }
    if (s.kind === 'ice') {
      for (let i = 0; i < 14; i++) {
        this.particles.emit(imp.point.x, imp.point.y, imp.point.z, (rng() - 0.5) * 6, rng() * 4, (rng() - 0.5) * 6, new THREE.Color(1.6, 2.4, 3), 0.12, 0.8, 1, -12);
      }
    }
    if (big) {
      this.particles.ring(imp.point, s.color, 60, 14, 0.5, 0.5);
      this.particles.burst(imp.point, new THREE.Color(0.4, 0.4, 0.45), 30, 4, 1.2, 1.5, rng, 1, 1.5);
      const d = imp.point.distanceTo(this.player.pos);
      this.trauma = Math.min(1, this.trauma + Math.max(0, 0.7 - d / 40));
      this.sfx.impact(true);
    } else if (imp.owner === 'player') {
      this.sfx.impact(false);
    }
    this.lights.flash(imp.point, s.color, big ? 60 : s.aoe > 0 ? 25 : 8, big ? 0.5 : 0.2, big ? 22 : 12);

    if (imp.owner !== 'player') return;
    const mul = imp.damageMul;
    if (imp.target) this.damageEnemy(imp.target as Enemy, s.damage * mul, s, imp.dir, true, mul > 2);
    if (s.aoe > 0) {
      for (const e of this.enemies.list) {
        if (!e.alive) continue;
        const d = e.hitCenter.distanceTo(imp.point);
        if (d > s.aoe + e.hitRadius) continue;
        const fall = 1 - Math.max(0, d - e.hitRadius) / s.aoe;
        const away = this.tmp2.subVectors(e.pos, imp.point).setY(0).normalize();
        this.damageEnemy(e, s.aoeDamage * mul * (0.4 + 0.6 * fall), s, away, false);
      }
    }
  }

  private patronus(): void {
    this.ult = 0;
    const p = this.player;
    const c = this.tmp.set(p.pos.x, p.pos.y + 1.2, p.pos.z);
    this.sfx.patronus();
    this.hitstop = 0.15;
    this.trauma = Math.min(1, this.trauma + 0.5);
    this.fovKick += 10;
    for (let r = 0; r < 4; r++) this.particles.ring(c, C_WHITE, 90, 10 + r * 5, 0.8, 1.2);
    this.particles.burst(c, C_WHITE, 160, 16, 0.6, 1.4, () => this.rng(), 2);
    this.lights.flash(c, C_WHITE, 120, 1.2, 40);
    const spell: SpellDef = { ...PLAYER_SPELLS[0], name: 'Expecto Patronum', kind: 'light', knockback: 14, stun: 1.2, slow: 0, burn: 0 };
    for (const e of this.enemies.list) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(p.pos);
      if (d > 22) continue;
      const away = this.tmp2.subVectors(e.pos, p.pos).setY(0).normalize();
      this.damageEnemy(e, (e.type === 'boss' ? 80 : 110) * p.dmgMul, spell, away, true);
    }
    this.hud.toast('Expecto Patronum!');
  }

  private damagePlayer(amount: number, source: string): void {
    const p = this.player;
    if (p.invuln > 0 || this.state !== 'playing') return;
    p.hp -= amount;
    this.lastDamageSource = source;
    this.hud.hurtFlash(0.25 + amount / 40);
    this.sfx.hurt();
    this.trauma = Math.min(1, this.trauma + 0.12 + amount / 60);
    if (p.hp <= 0) {
      p.hp = 0;
      this.state = 'dead';
      this.shieldOn = false;
      this.sfx.setShield(false);
      this.input.i.exitLock();
      const cause = document.getElementById('death-cause');
      if (cause) cause.textContent = `Bị hạ bởi: ${source}. ${this.quest.playerName} sẽ trở lại đầu nhiệm vụ “${this.quest.stage.title}”.`;
      this.showScreen('death');
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    this.enemies.update({
      dt,
      time: this.time,
      playerPos: p.pos,
      playerVel: p.vel,
      world: this.world,
      projectiles: this.projectiles,
      particles: this.particles,
      rng: () => this.rng(),
      onMelee: (e, dmg) => {
        let d = dmg;
        if (this.shieldOn) {
          this.camera.getWorldDirection(this.camFwd);
          const to = this.tmp2.subVectors(e.pos, p.pos).setY(0).normalize();
          if (to.dot(this.camFwd.setY(0).normalize()) > 0.3) {
            d *= 0.2;
            p.mana = Math.max(0, p.mana - 6);
            this.sfx.block();
            this.wand.flashShield();
            e.stunT = 0.6;
            e.knock.addScaledVector(to, 6);
          }
        }
        this.damagePlayer(d, e.stats.name);
      },
      onDrain: (e, amt) => {
        if (p.invuln > 0) return;
        p.hp -= amt;
        p.mana = Math.max(0, p.mana - amt * 0.8);
        this.frost = Math.min(0.85, this.frost + amt * 0.12);
        this.lastDamageSource = e.stats.name;
        if (p.hp <= 0) this.damagePlayer(1, this.lastDamageSource);
        if (this.rng() < 0.3) {
          this.particles.emit(p.pos.x, p.pos.y + 1.3, p.pos.z, (e.pos.x - p.pos.x) * 0.8, 0.5, (e.pos.z - p.pos.z) * 0.8, C_SOUL, 0.2, 0.9, 0.2);
        }
      },
      onCast: (e) => this.sfx.enemyCast(e.type === 'boss'),
      onSummon: (boss, phase) => {
        this.hud.subtitle(boss.stats.name, phase === 1 ? 'Trỗi dậy, những kẻ đã chết! Bảo vệ ta!' : 'Bóng tối, hãy nuốt chửng nó!', 4);
        this.hud.toast('Mordrake dựng khiên', 'Hạ lũ tay sai để phá khiên', true);
        const types: EnemyType[] = phase === 1 ? ['inferi', 'inferi', 'inferi', 'wizard'] : ['wraith', 'wraith', 'inferi', 'wizard'];
        types.forEach((t, i) => {
          const a = (i / types.length) * Math.PI * 2;
          const e = this.enemies.spawn(t, boss.pos.x + Math.cos(a) * 6, boss.pos.z + Math.sin(a) * 6, 'bossMinion', true);
          this.particles.burst(e.hitCenter, new THREE.Color(1.4, 0.4, 2.2), 40, 6, 0.5, 0.8, () => this.rng());
        });
      },
      onTeleport: () => this.sfx.impact(false),
    });

    for (const e of this.enemies.died) {
      const rng = () => this.rng();
      const color = e.type === 'obelisk' ? new THREE.Color(0.4, 2.6, 1) : e.type === 'boss' ? new THREE.Color(2, 0.6, 3) : new THREE.Color(0.6, 0.8, 0.7);
      this.particles.burst(e.hitCenter, color, e.type === 'obelisk' || e.type === 'boss' ? 220 : 50, e.type === 'obelisk' ? 16 : 6, 0.5, 1.2, rng, 1, 1.5);
      if (e.type === 'obelisk' || e.type === 'boss') {
        this.particles.ring(e.pos.clone().setY(e.pos.y + 0.5), color, 80, 18, 0.7, 0.8);
        this.lights.flash(e.hitCenter, color, 120, 1.2, 40);
        this.trauma = Math.min(1, this.trauma + 0.6);
        this.sfx.impact(true);
      } else this.sfx.enemyDie();
      this.gainXp(e.stats.xp);
      this.quest.onKill(e);
    }
  }

  private gainXp(xp: number): void {
    const p = this.player;
    p.xp += xp;
    while (p.xp >= p.xpToNext()) {
      p.xp -= p.xpToNext();
      p.level++;
      p.maxHp += 12;
      p.maxMana += 8;
      p.dmgMul += 0.08;
      p.hp = p.maxHp;
      p.mana = p.maxMana;
      this.sfx.levelUp();
      this.hud.toast(`Lên cấp ${p.level}!`, '+12 máu · +8 mana · +8% sát thương phép');
      this.particles.burst(this.tmp.set(p.pos.x, p.pos.y + 1, p.pos.z), new THREE.Color(2.6, 2, 0.8), 70, 5, 0.3, 1, () => this.rng(), 2);
    }
  }

  private updateInteraction(): void {
    const p = this.player;
    const input = this.input.i;
    let prompt: string | null = null;
    // items
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      const d = Math.hypot(it.group.position.x - p.pos.x, it.group.position.z - p.pos.z);
      if (d < 2.6) {
        const verb = it.id.startsWith('rescue-') ? 'Giải cứu' : 'Nhặt';
        prompt = `<kbd>E</kbd> ${verb} ${it.label}`;
        if (input.wasPressed('KeyE')) {
          this.scene.remove(it.group);
          this.items.splice(i, 1);
          this.sfx.quest();
          this.quest.onPickup(it.id);
          return;
        }
      }
    }
    // professor
    const nd = Math.hypot(this.npc.group.position.x - p.pos.x, this.npc.group.position.z - p.pos.z);
    if (nd < 3.6 && this.quest.canTalkNpc()) {
      prompt = `<kbd>E</kbd> Nói chuyện với ${this.npc.name}`;
      if (input.wasPressed('KeyE')) this.quest.onTalkNpc();
    } else if (nd < 3.6 && !prompt) {
      prompt = null;
      if (input.wasPressed('KeyE')) {
        const hints = [
          'Phản đòn: giơ Protego ngay trước khi lời nguyền chạm tới cậu.',
          'Lửa đốt Âm Binh, băng làm chậm nhện, Bombarda dọn đám đông.',
          'Thanh Thần Hộ Mệnh nạp đầy khi cậu gây sát thương. Nhấn R để giải phóng.',
        ];
        this.hud.subtitle(this.npc.name, hints[Math.floor(this.rng() * hints.length)], 5);
      }
    }
    this.hud.setPrompt(prompt);
  }

  private updateAmbient(dt: number): void {
    const p = this.player.pos;
    for (const z of this.zones) {
      if (this.quest.bossStage && Math.hypot(z.x - GRAVEYARD.x, z.z - GRAVEYARD.z) < 60) continue;
      if (this.quest.index < 1) continue;
      z.timer -= dt;
      if (z.timer > 0) continue;
      z.timer = 8;
      const dist = Math.hypot(p.x - z.x, p.z - z.z);
      if (dist < z.r + 30 || dist > 140) continue;
      if (this.countZone(z.tag) >= z.max) continue;
      const t = z.types[Math.floor(this.rng() * z.types.length)];
      const a = this.rng() * Math.PI * 2;
      const r = this.rng() * z.r;
      const x = z.x + Math.cos(a) * r;
      const zz = z.z + Math.sin(a) * r;
      if (!this.world.isWalkable(x, zz)) continue;
      if (t === 'inferi' && !this.world.schoolOpen && inSchool(x, zz)) continue;
      const e = this.enemies.spawn(t, x, zz, '', false);
      e.zone = z.tag;
      z.timer = 45;
    }
  }

  private countZone(tag: string): number {
    let n = 0;
    for (const e of this.enemies.list) if (e.alive && e.zone === tag) n++;
    return n;
  }

  private updateCamera(dt: number): void {
    const p = this.player;
    const hSpeed = Math.hypot(p.vel.x, p.vel.z);
    const bob = p.onGround ? Math.sin(p.bobPhase * 2) * 0.035 * Math.min(1, hSpeed / 6) : 0;
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    const s = this.reducedMotion ? 0 : this.trauma * this.trauma;
    const shakeT = this.time * 30;
    this.camera.rotation.order = 'YXZ';
    if (this.thirdPerson) {
      this.wand.root.visible = false;
      this.avatar.group.visible = true;
      this.avatar.update(p, dt, hSpeed, this.shieldOn, this.castPulse);
      const dist = 4.7;
      const backX = Math.sin(p.yaw);
      const backZ = Math.cos(p.yaw);
      this.lookPt.set(
        p.pos.x - Math.sin(p.yaw) * Math.cos(p.pitch) * 1.1,
        p.pos.y + 1.15 + Math.sin(p.pitch) * 1.1,
        p.pos.z - Math.cos(p.yaw) * Math.cos(p.pitch) * 1.1,
      );
      this.camGoal.set(
        this.lookPt.x + backX * dist * Math.max(0.35, Math.cos(p.pitch)),
        this.lookPt.y + 0.85 - Math.sin(p.pitch) * 2.4,
        this.lookPt.z + backZ * dist * Math.max(0.35, Math.cos(p.pitch)),
      );
      const toCam = this.tmp.copy(this.camGoal).sub(this.lookPt);
      const maxDist = Math.max(0.4, toCam.length());
      toCam.multiplyScalar(1 / maxDist);
      const hit = this.world.raycast(this.lookPt, toCam, maxDist);
      const pulled = Math.max(1.2, Math.min(maxDist, hit - 0.28));
      this.camGoal.copy(this.lookPt).addScaledVector(toCam, pulled);
      const k = dt <= 0 ? 1 : 1 - Math.exp(-8 * dt);
      this.camera.position.lerp(this.camGoal, k);
      this.camera.lookAt(this.lookPt);
      this.camera.rotation.z += s * 0.04 * Math.sin(shakeT * 2.1);
      this.camera.rotation.x += s * 0.03 * Math.sin(shakeT * 1.3);
    } else {
      this.avatar.group.visible = false;
      this.wand.root.visible = true;
      this.camera.position.set(p.pos.x, p.pos.y + EYE_HEIGHT + bob, p.pos.z);
      this.camera.rotation.set(
        p.pitch + s * 0.05 * Math.sin(shakeT * 1.3),
        p.yaw + s * 0.05 * Math.sin(shakeT * 1.7 + 1),
        s * 0.04 * Math.sin(shakeT * 2.1 + 2),
      );
    }
    this.fovKick = Math.max(0, this.fovKick - dt * 30);
    const fov = 75 + (p.sprinting ? 6 : 0) + this.fovKick;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 10);
      this.camera.updateProjectionMatrix();
    }
    this.wand.update(dt, this.time, this.input.i.mouseDX, this.input.i.mouseDY, p.bobPhase, hSpeed, this.shieldOn, this.cooldowns[this.selected] > 0 ? 0 : 1);

    // keep moonlight shadows centred on the player
    this.moon.position.copy(p.pos).addScaledVector(this.world.moonDir, 110);
    this.moon.target.position.copy(p.pos);
  }

  /** Project a world point to CSS pixels; callback only if in front of camera. */
  private project(pos: THREE.Vector3, cb: (x: number, y: number) => void): boolean {
    this.screen.copy(pos).project(this.camera);
    if (this.screen.z > 1) return false;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const x = (this.screen.x * 0.5 + 0.5) * w;
    const y = (-this.screen.y * 0.5 + 0.5) * h;
    if (x < 0 || x > w || y < 0 || y > h) return false;
    cb(x, y);
    return true;
  }

  private updateHud(dt: number): void {
    const p = this.player;
    this.hud.setVitals(p.hp, p.maxHp, p.mana, p.maxMana, p.level, p.xp, p.xpToNext());
    const states: SlotState[] = PLAYER_SPELLS.map((s, i) => ({
      cdFrac: this.cooldowns[i] / s.cooldown,
      cdLeft: this.cooldowns[i],
      usable: p.mana >= s.mana && this.known.has(s.id),
      locked: !this.known.has(s.id),
    }));
    states.push({ cdFrac: 0, cdLeft: 0, usable: p.mana > 2 });
    states.push({ cdFrac: this.healCd / HEAL_CD, cdLeft: this.healCd, usable: p.mana >= HEAL_MANA });
    states.push({ cdFrac: 1 - this.ult / 100, cdLeft: 0, usable: this.ult >= 100 });
    const c = PLAYER_SPELLS[this.selected].color;
    const m = Math.max(c.r, c.g, c.b);
    this.hud.setSlots(this.selected, states, `rgb(${(c.r / m) * 255},${(c.g / m) * 255},${(c.b / m) * 255})`);
    this.hud.setUltimateReady(this.ult >= 100);
    this.hud.setQuest(this.quest.stage.title, this.quest.stage.objectives());
    this.map.setPlayer(p.pos.x, p.pos.z, p.yaw);

    // target / boss bar
    const boss = this.enemies.boss();
    this.lastTargetT -= dt;
    if (boss && boss.aggroed) {
      this.hud.setTarget(boss.stats.name, boss.hp / boss.maxHp, true, boss.invulnerable);
    } else if (this.lastTarget && this.lastTarget.alive && this.lastTargetT > 0) {
      this.hud.setTarget(this.lastTarget.stats.name, this.lastTarget.hp / this.lastTarget.maxHp);
    } else this.hud.setTarget(null);

    // quest marker: an arrow on the objective, or on the screen edge pointing at it
    const mk = this.quest.marker();
    if (mk) {
      const dist = Math.hypot(mk.x - p.pos.x, mk.z - p.pos.z);
      this.map.setGoal(mk.x, mk.z);
      this.screen.copy(mk).project(this.camera);
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      const behind = this.screen.z > 1;
      let sx = (this.screen.x * 0.5 + 0.5) * w;
      let sy = (-this.screen.y * 0.5 + 0.5) * h;
      if (behind) {
        sx = w - sx;
        sy = h - sy;
      }
      const cx = w * 0.5;
      const cy = h * 0.5;
      const dx = sx - cx;
      const dy = sy - cy;
      const padX = 86;
      const padTop = 78;
      const padBot = 128;
      const maxX = cx - padX;
      const maxUp = cy - padTop;
      const maxDown = h - padBot - cy;
      let t = Infinity;
      if (dx !== 0) t = Math.min(t, maxX / Math.abs(dx));
      if (dy < 0) t = Math.min(t, maxUp / -dy);
      else if (dy > 0) t = Math.min(t, maxDown / dy);
      const onScreen = !behind && t >= 1;
      let x: number;
      let y: number;
      let angle: number;
      if (onScreen) {
        x = sx;
        y = sy - 34;
        angle = Math.PI;
      } else if (!Number.isFinite(t)) {
        x = cx;
        y = h - padBot;
        angle = Math.PI;
      } else {
        x = cx + dx * t;
        y = cy + dy * t;
        angle = Math.atan2(dy, dx) + Math.PI / 2;
      }
      this.hud.setMarker(x, y, dist, !onScreen, angle, dist > 2.8);
    } else {
      this.map.setGoal(null);
      this.hud.setMarker(0, 0, 0, false, 0, false);
    }

    // enemy bars
    const bars: Array<{ x: number; y: number; frac: number; w: number }> = [];
    for (const e of this.enemies.list) {
      if (!e.alive || e.hp >= e.maxHp || e.type === 'boss') continue;
      const d = e.pos.distanceTo(p.pos);
      if (d > 40) continue;
      this.tmp.copy(e.hitCenter);
      this.tmp.y += e.type === 'obelisk' ? 3.6 : e.stats.height * 0.55;
      this.project(this.tmp, (x, y) => bars.push({ x, y, frac: e.hp / e.maxHp, w: Math.max(30, 70 - d) }));
    }
    this.hud.setEnemyBars(bars);

    // tension drives the drone
    let near = 0;
    for (const e of this.enemies.list) if (e.alive && e.aggroed && e.pos.distanceTo(p.pos) < 35) near++;
    this.sfx.setTension(Math.min(1, near / 5 + (boss ? 0.6 : 0)));

    this.hud.update(dt, p.hp / p.maxHp, this.frost);
  }

  private render(): void {
    this.composer.render();
  }

  // ───────────────────────────── test hooks ─────────────────────────────

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (value: number) => {
        this.rng = createSeededRandom(value);
      },
      setState: (name: string) => {
        switch (name) {
          case 'title':
            this.state = 'title';
            this.showScreen('title');
            break;
          case 'active-play':
            this.beginGame();
            this.hud.hideDialogue();
            break;
          case 'combat':
            this.beginGame();
            this.quest.start(1);
            break;
          case 'forest':
            this.beginGame();
            this.quest.start(2);
            this.player.spawn(CLEARING.x, CLEARING.z - 30, Math.PI, this.world);
            break;
          case 'obelisks':
            this.beginGame();
            this.quest.start(3);
            this.player.spawn(OBELISK_SITES[0].x - 30, OBELISK_SITES[0].z, -Math.PI / 2, this.world);
            break;
          case 'boss':
            this.beginGame();
            this.quest.start(4);
            this.player.spawn(GRAVEYARD.x + 26, GRAVEYARD.z + 6, Math.PI / 2, this.world);
            break;
          case 'complete':
            this.beginGame();
            this.victory();
            break;
          default:
            throw new Error(`Unknown test state: ${name}`);
        }
        this.render();
        this.publishDiagnostics();
        return { state: name };
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.pausedForScreenshot = paused;
      },
      setReducedMotion: (enabled: boolean) => {
        this.reducedMotion = enabled;
      },
      hideDebugUi: () => undefined,
    };
    if (import.meta.env.DEV) {
      // Bot-playtest helpers (dev server only).
      (window as unknown as { __WAND_DEBUG__: unknown }).__WAND_DEBUG__ = {
        aimNearest: () => {
          let best: Enemy | null = null;
          let bd = Infinity;
          for (const e of this.enemies.list) {
            if (!e.alive) continue;
            const d = e.pos.distanceTo(this.player.pos);
            if (d < bd) {
              bd = d;
              best = e;
            }
          }
          if (!best) return null;
          const eye = this.tmp.set(this.player.pos.x, this.player.pos.y + EYE_HEIGHT, this.player.pos.z);
          const dir = this.tmp2.subVectors(best.hitCenter, eye);
          this.player.yaw = Math.atan2(-dir.x, -dir.z);
          this.player.pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
          return { type: best.type, dist: bd, hp: best.hp };
        },
        teleport: (x: number, z: number) => this.player.spawn(x, z, this.player.yaw, this.world),
        look: (yaw: number, pitch = 0) => {
          this.player.yaw = yaw;
          this.player.pitch = pitch;
        },
        godMode: (on: boolean) => {
          this.player.invuln = on ? 1e9 : 0;
        },
        items: () => this.items.map((it) => ({ id: it.id, x: it.group.position.x, z: it.group.position.z })),
        enemies: () => this.enemies.list.filter((e) => e.alive).map((e) => ({ type: e.type, tag: e.tag, x: Math.round(e.pos.x), z: Math.round(e.pos.z), hp: Math.round(e.hp) })),
        setUlt: (v: number) => {
          this.ult = v;
        },
      };
    }
  }

  private publishDiagnostics(): void {
    const info = this.renderer.info;
    window.__THREE_GAME_DIAGNOSTICS__ = {
      frame: this.frame,
      elapsed: this.playTime,
      score: this.quest.index,
      targetScore: this.quest.count - 1,
      complete: this.state === 'victory' || this.quest.freeRoam,
      player: {
        position: { x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z },
        speed: Math.hypot(this.player.vel.x, this.player.vel.z),
      },
      renderer: {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      },
      canvas: {
        clientWidth: this.canvas.clientWidth,
        clientHeight: this.canvas.clientHeight,
        width: this.canvas.width,
        height: this.canvas.height,
        dpr: this.renderer.getPixelRatio(),
      },
      game: {
        state: this.state,
        hp: this.player.hp,
        mana: this.player.mana,
        level: this.player.level,
        quest: this.quest.stage.title,
        enemies: this.enemies.list.filter((e) => e.alive).length,
        ult: this.ult,
      },
    } as ThreeGameDiagnostics;
  }
}

/** Tiny wrapper so the Input instance can be swapped in tests if needed. */
class InputHolder {
  constructor(readonly i: Input) {}
}
