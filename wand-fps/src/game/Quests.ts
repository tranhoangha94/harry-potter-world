import * as THREE from 'three';
import type { Enemy, EnemyType } from '../entities/Enemy';
import { CLEARING, FOREST, FOREST_EDGE, GRAVEYARD, OBELISK_SITES } from '../world/terrain';

export type Line = [speaker: string, text: string];
export type RelicKind = 'hp' | 'mana' | 'dmg';
export type LearnId = 'stupefy' | 'incendio' | 'glacius' | 'bombarda';

export interface QuestApi {
  readonly playerPos: THREE.Vector3;
  readonly npcPos: THREE.Vector3;
  spawn(type: EnemyType, x: number, z: number, tag: string, aggro?: boolean): Enemy;
  spawnNamed(type: EnemyType, x: number, z: number, tag: string, name: string, hp: number, xp: number): Enemy;
  count(tag: string): number;
  removeTag(tag: string): void;
  talk(lines: Line[], then?: () => void): void;
  bark(speaker: string, text: string, dur?: number): void;
  toast(title: string, sub?: string): void;
  spawnItem(id: string, label: string, pos: THREE.Vector3): void;
  removeItems(): void;
  setRitual(v: number): void;
  questSound(): void;
  victory(): void;
  rng(): number;
  grantXp(amount: number): void;
  learnSpell(id: LearnId): void;
  relic(label: string, kind: RelicKind, amount: number): void;
  openSchool(): void;
}

export interface Checkpoint {
  x: number;
  z: number;
  yaw: number;
}

const PROF = 'Giáo sư Aurelia Vance';
const MAI = 'Mai Trần';
const DANG = 'Đăng Vũ';
const HA = 'Hà My';

interface Stage {
  title: string;
  checkpoint: Checkpoint;
  begin(api: QuestApi): void;
  update(api: QuestApi, dt: number): void;
  objectives(): Array<{ text: string; done: boolean }>;
  marker(api: QuestApi): { at: THREE.Vector3; label: string } | null;
  onKill?(api: QuestApi, e: Enemy): void;
  onTalkNpc?(api: QuestApi): boolean;
  onPickup?(api: QuestApi, id: string): void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const W = (at: THREE.Vector3, label: string) => ({ at, label });

const CLUES = [
  { id: 'clue-page', label: 'trang nhật ký rách', x: 16, z: 90 },
  { id: 'clue-track', label: 'dấu giày bên đường', x: -22, z: 66 },
  { id: 'clue-ash', label: 'vệt tro bên hồ', x: 52, z: 30 },
];

const NESTS = [
  { x: 28, z: 118 },
  { x: -24, z: 128 },
  { x: 14, z: 142 },
];

function ring(api: QuestApi, type: EnemyType, n: number, x: number, z: number, r: number, tag: string): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + api.rng() * 0.35;
    api.spawn(type, x + Math.cos(a) * r, z + Math.sin(a) * r, tag, true);
  }
}

export class QuestLine {
  index = 0;
  private stages: Stage[] = [];
  private api!: QuestApi;
  readonly destroyedObelisks = new Set<number>();
  freeRoam = false;
  /** Set from the name the player typed on the title screen. */
  playerName = 'Bạn';

  constructor() {
    this.build();
  }

  get stage(): Stage {
    return this.stages[this.index];
  }

  /** Graveyard duel. Ambient spawns near the graves stay quiet. */
  get bossStage(): boolean {
    return this.index === 4;
  }

  /** Last chapter: the dead are allowed inside the school. */
  get siege(): boolean {
    return this.index === 6;
  }

  get count(): number {
    return this.stages.length;
  }

  attach(api: QuestApi): void {
    this.api = api;
  }

  start(index = 0): void {
    this.index = index;
    this.stage.begin(this.api);
  }

  advance(): void {
    this.api.questSound();
    this.index = Math.min(this.index + 1, this.stages.length - 1);
    this.api.toast(this.stage.title, 'Nhiệm vụ mới');
    this.stage.begin(this.api);
  }

  restart(): void {
    this.stage.begin(this.api);
  }

  update(dt: number): void {
    this.stage.update(this.api, dt);
  }

  onKill(e: Enemy): void {
    this.stage.onKill?.(this.api, e);
  }

  onTalkNpc(): boolean {
    return this.stage.onTalkNpc?.(this.api) ?? false;
  }

  marker(): { at: THREE.Vector3; label: string } | null {
    return this.stage.marker(this.api);
  }

  canTalkNpc(): boolean {
    return !!this.stage.onTalkNpc;
  }

  onPickup(id: string): void {
    this.stage.onPickup?.(this.api, id);
  }

  private build(): void {
    const self = this;

    // ── 1. Forest edge: explore, then the watcher ───────────────
    let talked = false;
    const found = new Set<string>();
    let cluesOut = false;
    let corvin = false;
    let corvinDead = false;
    this.stages.push({
      title: 'Chương 1 · Bìa Rừng',
      checkpoint: { x: FOREST_EDGE.x, z: FOREST_EDGE.z, yaw: 0 },
      begin(api) {
        talked = false;
        found.clear();
        cluesOut = false;
        corvin = false;
        corvinDead = false;
        api.removeItems();
      },
      update(api) {
        if (talked && !cluesOut) {
          cluesOut = true;
          for (const c of CLUES) api.spawnItem(c.id, c.label, V(c.x, 1.1, c.z));
        }
      },
      objectives: () => [
        { text: `Nói chuyện với ${PROF} trước cổng trường`, done: talked },
        { text: `Tìm dấu vết của Hội Tro Tàn (${found.size}/3)`, done: found.size >= 3 },
        { text: 'Hạ Corvin — Kẻ Rình', done: corvinDead },
      ],
      marker(api) {
        if (!talked) return W(api.npcPos.clone().setY(2.4), PROF);
        if (!corvin) {
          let best: (typeof CLUES)[number] | null = null;
          let bd = Infinity;
          for (const c of CLUES) {
            if (found.has(c.id)) continue;
            const d = Math.hypot(api.playerPos.x - c.x, api.playerPos.z - c.z);
            if (d < bd) {
              bd = d;
              best = c;
            }
          }
          return best ? W(V(best.x, 2, best.z), best.label) : W(V(-14, 2, 96), 'Corvin — Kẻ Rình');
        }
        return corvinDead ? null : W(V(-14, 2, 96), 'Corvin — Kẻ Rình');
      },
      onTalkNpc(api) {
        if (talked) return true;
        talked = true;
        api.learnSpell('incendio');
        api.talk([
          [PROF, 'Cậu đứng ở bìa rừng. Nhìn lên phía bắc: trường nằm trên mỏm đá, sân vẫn khóa. Âm binh không bước qua cổng ấy — chưa.'],
          [PROF, 'Hội Tro Tàn đã rải dấu khắp thung lũng. Ba mảnh: một trang nhật ký trong cây, dấu giày bên xóm, và tro bên hồ. Nhấn M để xem bản đồ.'],
          [self.playerName, 'Còn Mai, Đăng và Hà?'],
          [PROF, 'Ba đứa biến mất sau nửa đêm. Incendio — phím 2 — là lửa. Âm binh và tín đồ đều sợ nó. Giữ cho sân trường: chúng không ở trong đó.'],
        ]);
        return true;
      },
      onPickup(api, id) {
        if (!id.startsWith('clue-') || found.has(id)) return;
        found.add(id);
        api.grantXp(45);
        api.toast('Dấu vết', `${found.size}/3`);
        if (found.size < 3 || corvin) return;
        corvin = true;
        api.talk(
          [
            [self.playerName, 'Nhật ký của Mai. Cô ấy viết: “Chúng tách ba đứa. Mình vào rừng. Đăng bị kéo về hồ. Hà… nghĩa địa.”'],
            [PROF, 'Và có kẻ đã đứng nhìn cậu thu thập những trang ấy. Hắn ở ngay trong cây, phía nam. Corvin không để ai rời bìa rừng mang theo bí mật.'],
          ],
          () => {
            api.spawnNamed('wizard', -14, 96, 'ch1boss', 'Corvin — Kẻ Rình', 320, 180);
            api.bark(PROF, 'Đừng để hắn kéo cậu vào sâu. Stupefy giữ khoảng cách, Incendio khi hắn áp sát.', 5);
          },
        );
      },
      onKill(api, e) {
        if (e.tag !== 'ch1boss') return;
        corvinDead = true;
        api.grantXp(80);
        api.talk(
          [
            [PROF, 'Corvin gục rồi. Bí mật đã lộ: bạn của cậu bị tách làm ba ngả.'],
            [PROF, 'Mai ở khoảng trống giữa Rừng Cấm, trong một ổ nhện. Đó là chương kế. Rừng từ đây không còn là đường đi — đó là nơi cậu luyện sức mạnh.'],
          ],
          () => self.advance(),
        );
      },
    });

    // ── 2. Spider nest, rescue Mai, learn Glacius ───────────────
    let reached2 = false;
    let kills2 = 0;
    let motherDead = false;
    let hostageOut = false;
    let rescuedMai = false;
    const need2 = 6;
    this.stages.push({
      title: 'Chương 2 · Ổ Nhện',
      checkpoint: { x: 0, z: 86, yaw: Math.PI },
      begin(api) {
        reached2 = false;
        kills2 = 0;
        motherDead = false;
        hostageOut = false;
        rescuedMai = false;
        api.removeTag('ch2');
        api.removeTag('ch2boss');
        api.removeItems();
        api.learnSpell('glacius');
        api.bark(PROF, 'Glacius — phím 3 — làm nhện chậm lại. Triệt ổ trước, rồi mới cứu Mai.', 6);
      },
      update(api) {
        const d = Math.hypot(api.playerPos.x - CLEARING.x, api.playerPos.z - CLEARING.z);
        if (!reached2 && d < 34) {
          reached2 = true;
          ring(api, 'spider', need2, CLEARING.x, CLEARING.z, 15, 'ch2');
          api.spawnNamed('spider', CLEARING.x, CLEARING.z - 2, 'ch2boss', 'Mẹ Ổ Nhện', 520, 220);
          api.bark(self.playerName, 'Ổ ở giữa khoảng trống. Mai chắc bị giữ phía sau con mẹ.', 5);
        }
        if (motherDead && kills2 >= need2 && !hostageOut) {
          hostageOut = true;
          api.spawnItem('rescue-mai', MAI, V(CLEARING.x + 3, 1.2, CLEARING.z + 2));
          api.bark(self.playerName, 'Mai! Cô ấy bị trói sau ổ.', 4);
        }
      },
      objectives: () => [
        { text: 'Tới khoảng trống giữa Rừng Cấm', done: reached2 },
        { text: `Triệt phá ổ nhện (${Math.min(kills2, need2)}/${need2})`, done: kills2 >= need2 },
        { text: 'Hạ Mẹ Ổ Nhện', done: motherDead },
        { text: `Giải cứu ${MAI}`, done: rescuedMai },
      ],
      marker: () => (rescuedMai ? null : W(V(CLEARING.x, 2, CLEARING.z), MAI)),
      onKill(api, e) {
        if (e.tag === 'ch2') kills2++;
        if (e.tag === 'ch2boss') {
          motherDead = true;
          api.grantXp(60);
        }
      },
      onPickup(api, id) {
        if (id !== 'rescue-mai') return;
        rescuedMai = true;
        api.relic('Áo choàng Mai để lại', 'hp', 14);
        api.grantXp(70);
        api.talk(
          [
            [MAI, 'Cậu tới thật. Đăng không ở đây — chúng kéo cậu ấy xuống hồ. Hà thì bị đưa về phía nghĩa địa.'],
            [MAI, 'Trong rừng còn ba ổ nhỏ nữa. Đừng bỏ qua. Nọc và kinh nghiệm ở đó sẽ làm phép của cậu nặng hơn trước khi cậu gặp thứ dưới hồ.'],
          ],
          () => self.advance(),
        );
      },
    });

    // ── 3. Forest farm: three nests, then the hunter ────────────
    const nestsOn = new Set<number>();
    const fangs = new Set<number>();
    let hunter = false;
    let hunterDead = false;
    this.stages.push({
      title: 'Chương 3 · Rừng Luyện Phép',
      checkpoint: { x: FOREST.x, z: FOREST.z - 24, yaw: Math.PI },
      begin(api) {
        nestsOn.clear();
        fangs.clear();
        hunter = false;
        hunterDead = false;
        api.removeTag('ch3');
        api.removeTag('ch3boss');
        api.removeItems();
        api.bark(self.playerName, 'Ba ổ. Mỗi ổ một nanh. Farm cho xong rồi mới gọi thợ săn ra.', 5);
      },
      update(api) {
        NESTS.forEach((n, i) => {
          if (nestsOn.has(i) || fangs.has(i)) return;
          if (Math.hypot(api.playerPos.x - n.x, api.playerPos.z - n.z) < 28) {
            nestsOn.add(i);
            ring(api, 'spider', 4, n.x, n.z, 8, 'ch3');
            api.spawnNamed('wizard', n.x, n.z, `nest${i}`, 'Chủ Ổ', 160, 70);
            api.bark(self.playerName, `Ổ thứ ${i + 1}. Hạ chủ ổ để lấy nanh.`, 3);
          }
        });
      },
      objectives: () => [
        { text: `Triệt phá ổ trong rừng (${fangs.size}/3)`, done: fangs.size >= 3 },
        { text: 'Hạ Thợ Săn Rừng', done: hunterDead },
      ],
      marker(api) {
        if (fangs.size < 3) {
          let best = NESTS[0];
          let bd = Infinity;
          NESTS.forEach((n, i) => {
            if (fangs.has(i)) return;
            const d = Math.hypot(api.playerPos.x - n.x, api.playerPos.z - n.z);
            if (d < bd) {
              bd = d;
              best = n;
            }
          });
          return W(V(best.x, 2, best.z), 'Ổ nhện');
        }
        return hunterDead ? null : W(V(FOREST.x + 18, 2.4, FOREST.z + 8), 'Thợ Săn Rừng');
      },
      onKill(api, e) {
        if (!e.tag.startsWith('nest')) return;
        const i = Number(e.tag.slice(4));
        if (fangs.has(i)) return;
        fangs.add(i);
        api.grantXp(50);
        api.toast('Nanh ổ', `${fangs.size}/3`);
        if (fangs.size < 3 || hunter) return;
        hunter = true;
        api.learnSpell('bombarda');
        api.relic('Nanh mẹ ổ', 'dmg', 0.08);
        api.talk(
          [
            [self.playerName, 'Ba ổ sạch. Và trong túi chủ ổ cuối có một mẩu giấy: “Thợ săn sẽ nuốt kẻ nào dọn rừng.”'],
            [PROF, 'Bombarda — phím 4. Đắt mana, nhưng cả ổ vỡ trong một nhịp. Thợ săn đang đáp xuống phía đông rừng.'],
          ],
          () =>         api.spawnNamed('wraith', FOREST.x + 18, FOREST.z + 8, 'ch3boss', 'Thợ Săn Rừng', 640, 260),
        );
      },
    });

    // The hunter kill is a second onKill — merge into the stage by replacing onKill.
    // Done below by editing the object after push if needed. Attached properly here:
    const farm = this.stages[2];
    const farmKill = farm.onKill!.bind(farm);
    farm.onKill = (api, e) => {
      if (e.tag === 'ch3boss') {
        hunterDead = true;
        api.grantXp(90);
        api.talk(
          [
            [PROF, 'Rừng chịu cậu rồi. Sức mạnh vừa kiếm được sẽ cần ở hồ: Đăng đang bị giữ trên bờ tây, và thứ canh cậu ấy không đi trên mặt đất.'],
          ],
          () => self.advance(),
        );
        return;
      }
      farmKill(api, e);
    };

    // ── 4. Lake: rescue Đăng ────────────────────────────────────
    let reached4 = false;
    let lakeBoss = false;
    let dangOut = false;
    let rescuedDang = false;
    this.stages.push({
      title: 'Chương 4 · Hồ Đen',
      checkpoint: { x: 62, z: 48, yaw: -0.6 },
      begin(api) {
        reached4 = false;
        lakeBoss = false;
        dangOut = false;
        rescuedDang = false;
        api.removeTag('ch4');
        api.removeTag('ch4boss');
        api.removeItems();
      },
      update(api) {
        const shoreX = 64;
        const shoreZ = 36;
        if (!reached4 && Math.hypot(api.playerPos.x - shoreX, api.playerPos.z - shoreZ) < 26) {
          reached4 = true;
          ring(api, 'wizard', 3, shoreX, shoreZ, 9, 'ch4');
          api.spawnNamed('wraith', shoreX + 4, shoreZ - 2, 'ch4boss', 'Kẻ Giữ Hồ', 760, 280);
          api.bark(self.playerName, 'Đăng ở trên bờ. Cái bóng trên mặt nước mới là boss.', 5);
        }
        if (lakeBoss && !dangOut && api.count('ch4boss') === 0) {
          dangOut = true;
          api.spawnItem('rescue-dang', DANG, V(68, 1.2, 40));
        }
      },
      objectives: () => [
        { text: 'Tới bờ hồ', done: reached4 },
        { text: 'Hạ Kẻ Giữ Hồ', done: lakeBoss },
        { text: `Giải cứu ${DANG}`, done: rescuedDang },
      ],
      marker: () => (rescuedDang ? null : W(V(64, 2, 36), DANG)),
      onKill(_api, e) {
        if (e.tag === 'ch4boss') lakeBoss = true;
      },
      onPickup(api, id) {
        if (id !== 'rescue-dang') return;
        rescuedDang = true;
        api.relic('Ngọc hồ Đăng nhặt được', 'mana', 16);
        api.grantXp(80);
        api.talk(
          [
            [DANG, 'Cảm ơn. Hà vẫn ở nghĩa địa. Kẻ giữ cô ấy tự gọi là Mordrake — hắn không phải Chúa tể. Hắn là người mở cửa.'],
            [DANG, 'Đi phía tây. Đừng vào trường. Cổng vẫn khóa với âm binh, và Hà không ở trong sân.'],
          ],
          () => self.advance(),
        );
      },
    });

    // ── 5. Graveyard: rescue Hà, Mordrake ───────────────────────
    let arrived5 = false;
    let mordrakeDead = false;
    let wave5 = false;
    let kills5 = 0;
    const need5 = 6;
    this.stages.push({
      title: 'Chương 5 · Nghĩa Địa Cổ',
      checkpoint: { x: GRAVEYARD.x + 24, z: GRAVEYARD.z + 8, yaw: Math.PI / 2 },
      begin(api) {
        arrived5 = false;
        mordrakeDead = false;
        wave5 = false;
        kills5 = 0;
        api.removeTag('ch5');
        api.removeTag('boss');
        api.removeTag('bossMinion');
        api.setRitual(0.45);
      },
      update(api) {
        const d = Math.hypot(api.playerPos.x - GRAVEYARD.x, api.playerPos.z - GRAVEYARD.z);
        if (!wave5 && d < GRAVEYARD.r + 16) {
          wave5 = true;
          ring(api, 'inferi', need5, GRAVEYARD.x, GRAVEYARD.z + 6, 12, 'ch5');
          api.bark(self.playerName, 'Âm binh giữ vòng ngoài. Hà ở bên trong, cạnh bàn thờ.', 4);
        }
        if (!arrived5 && wave5 && kills5 >= need5 && d < GRAVEYARD.r + 4) {
          arrived5 = true;
          api.talk(
            [
              ['Mordrake', 'Hậu duệ nhà Potter. Máu của ngươi là giọt hắn đang đợi — nhưng ta chưa gọi hắn. Ta gọi Hà trước, để ngươi phải bước vào.'],
              [self.playerName, 'Thả cô ấy. Chúa tể của ngươi đã chết năm mươi năm rồi.'],
              ['Mordrake', 'Cái chết chỉ là một cánh cửa. Hạ ta, nếu ngươi muốn cô bạn còn đứng được.'],
            ],
            () => {
              const boss = api.spawnNamed('boss', GRAVEYARD.x, GRAVEYARD.z - 6, 'boss', 'Mordrake — Kẻ Gọi Hồn', 1100, 420);
              boss.pos.y += 0.4;
              api.spawn('wizard', GRAVEYARD.x - 8, GRAVEYARD.z + 6, 'ch5', true);
              api.spawn('wizard', GRAVEYARD.x + 8, GRAVEYARD.z + 6, 'ch5', true);
              api.setRitual(1);
            },
          );
        }
      },
      objectives: () => [
        { text: `Dọn vòng âm binh (${Math.min(kills5, need5)}/${need5})`, done: kills5 >= need5 },
        { text: 'Đánh bại Mordrake', done: mordrakeDead },
        { text: `Giải cứu ${HA}`, done: mordrakeDead },
      ],
      marker: () => (mordrakeDead ? null : W(V(GRAVEYARD.x, 3, GRAVEYARD.z), 'Mordrake — Kẻ Gọi Hồn')),
      onKill(api, e) {
        if (e.tag === 'ch5') kills5++;
        if (e.tag !== 'boss') return;
        mordrakeDead = true;
        api.removeTag('bossMinion');
        api.setRitual(0.25);
        api.relic('Tro nghĩa địa', 'dmg', 0.08);
        api.grantXp(100);
        api.talk(
          [
            [HA, 'Hắn tắt rồi. Nhưng trước khi tắt, hắn nói nghi lễ không cần hắn nữa. Ba cột đá sẽ tự dẫn tro về trường.'],
            [PROF, 'Phá ba cột đá. Bombarda làm nứt chúng. Khi cột cuối đổ, tư tế sẽ hiện ra — hắn mới là người đọc tên Chúa tể.'],
          ],
          () => self.advance(),
        );
      },
    });

    // ── 6. Three stones, then the priest ────────────────────────
    const guardsSpawned = new Set<number>();
    const guardSets: EnemyType[][] = [
      ['wizard', 'wizard', 'spider', 'spider'],
      ['wizard', 'inferi', 'inferi', 'inferi'],
      ['wizard', 'wizard', 'wraith'],
    ];
    let priest = false;
    let priestDead = false;
    this.stages.push({
      title: 'Chương 6 · Ba Cột Đá',
      checkpoint: { x: 20, z: 80, yaw: -0.8 },
      begin(api) {
        guardsSpawned.clear();
        priest = false;
        priestDead = false;
        api.removeTag('ch6');
        api.removeTag('ch6boss');
        OBELISK_SITES.forEach((o, i) => {
          api.removeTag(`ob${i}`);
          if (!self.destroyedObelisks.has(i)) api.spawn('obelisk', o.x, o.z, `ob${i}`, false);
        });
        api.bark(PROF, 'Ba cột. Mỗi cột một ổ canh. Tư tế chỉ lộ mặt khi cả ba đã vỡ.', 6);
      },
      update(api) {
        OBELISK_SITES.forEach((o, i) => {
          if (self.destroyedObelisks.has(i) || guardsSpawned.has(i)) return;
          if (Math.hypot(api.playerPos.x - o.x, api.playerPos.z - o.z) < 42) {
            guardsSpawned.add(i);
            guardSets[i].forEach((t, k) => {
              const a = (k / guardSets[i].length) * Math.PI * 2;
              api.spawn(t, o.x + Math.cos(a) * 7, o.z + Math.sin(a) * 7, 'ch6', true);
            });
          }
        });
      },
      objectives: () => [
        { text: `Phá cột đá (${self.destroyedObelisks.size}/3)`, done: self.destroyedObelisks.size >= 3 },
        { text: 'Hạ Tư Tế Hội Tro Tàn', done: priestDead },
      ],
      marker(api) {
        if (priest && !priestDead) {
          const last = OBELISK_SITES[OBELISK_SITES.length - 1];
          return W(V(last.x, 3, last.z), 'Tư Tế Hội Tro Tàn');
        }
        let bestI = -1;
        let bd = Infinity;
        for (let i = 0; i < OBELISK_SITES.length; i++) {
          if (self.destroyedObelisks.has(i)) continue;
          const o = OBELISK_SITES[i];
          const d = Math.hypot(api.playerPos.x - o.x, api.playerPos.z - o.z);
          if (d < bd) {
            bd = d;
            bestI = i;
          }
        }
        if (bestI < 0) return null;
        const site = OBELISK_SITES[bestI];
        return W(V(site.x, 7, site.z), site.name);
      },
      onKill(api, e) {
        if (e.tag === 'ch6boss') {
          priestDead = true;
          api.relic('Nhẫn tư tế', 'dmg', 0.1);
          api.grantXp(120);
          api.talk(
            [
              ['Tư tế', 'Tên… đã được đọc. Cổng trường không giữ được nữa.'],
              [PROF, 'Nghe ta. Chúa tể đang hồi sinh trong sân trường. Mai, Đăng, Hà sẽ giữ cổng cùng cậu. Đây là chương cuối, và là trận khó nhất.'],
            ],
            () => self.advance(),
          );
          return;
        }
        if (e.type !== 'obelisk') return;
        const idx = Number(e.tag.replace('ob', ''));
        self.destroyedObelisks.add(idx);
        api.toast('Cột đá đã vỡ', `${self.destroyedObelisks.size}/3`);
        api.setRitual(0.3 + self.destroyedObelisks.size * 0.2);
        if (self.destroyedObelisks.size >= 3 && !priest) {
          priest = true;
          const o = OBELISK_SITES[idx];
          api.spawnNamed('wizard', o.x + 3, o.z + 3, 'ch6boss', 'Tư Tế Hội Tro Tàn', 980, 360);
          api.bark(PROF, 'Hắn đó. Đừng để hắn đọc nốt câu thần chú.', 4);
        }
      },
    });

    // ── 7. The school falls. Dark Lord in the courtyard. ────────
    let entered = false;
    let wave7 = 0;
    let kills7 = 0;
    const need7 = 10;
    let lord = false;
    let lordDead = false;
    this.stages.push({
      title: 'Chương 7 · Trường Thất Thủ',
      checkpoint: { x: 0, z: 58, yaw: 0 },
      begin(api) {
        entered = false;
        wave7 = 0;
        kills7 = 0;
        lord = false;
        lordDead = false;
        api.removeTag('siege');
        api.removeTag('darklord');
        api.removeTag('bossMinion');
        api.openSchool();
        api.setRitual(1);
        api.bark(PROF, 'Cổng đã mở. Âm binh đang tràn vào sân. Vào trường — trận này diễn ra ở đó.', 6);
      },
      update(api) {
        const inCourt = Math.abs(api.playerPos.x) < 24 && api.playerPos.z < 38 && api.playerPos.z > -20;
        if (!entered && inCourt) {
          entered = true;
          api.talk(
            [
              [MAI, 'Bọn mình giữ cổng nam được một lúc. Bên trong sân đã đầy.'],
              [HA, 'Đừng đứng giữa quảng trường. Chúng kéo nhau quanh đài phun nước.'],
              [DANG, 'Khi hắn hiện, Protego đúng nhịp. Lũ tay sai là khiên của hắn — hạ chúng trước.'],
            ],
            () => {
              wave7 = 1;
              const spots: Array<[EnemyType, number, number]> = [
                ['inferi', -8, 28],
                ['inferi', 8, 26],
                ['inferi', 0, 34],
                ['inferi', -16, 16],
                ['inferi', 14, 14],
                ['inferi', -6, 8],
                ['inferi', 6, 18],
                ['wizard', -12, 22],
                ['wizard', 12, 20],
                ['wraith', 0, 22],
              ];
              for (const [t, x, z] of spots) api.spawn(t, x, z, 'siege', true);
            },
          );
        }
        if (wave7 === 1 && kills7 >= need7 && api.count('siege') === 0 && !lord) {
          wave7 = 2;
          lord = true;
          api.talk(
            [
              ['Chúa tể Hắc ám', 'Năm mươi năm. Ngôi trường này đã một lần hạ ta. Đêm nay sân của nó là mồ của dòng máu nhà ngươi.'],
              [self.playerName, 'Bạn của con đang đứng ở cổng. Con không trả trường này.'],
            ],
            () => {
              const boss = api.spawnNamed('boss', 0, 10, 'darklord', 'Chúa tể Hắc ám', 2400, 900);
              boss.pos.y += 0.4;
              api.bark(HA, 'Hắn ở trước Đại Sảnh. Đây là trận khó nhất — đừng hết mana.', 5);
            },
          );
        }
      },
      objectives: () => [
        { text: 'Bước vào sân trường', done: entered },
        { text: `Giữ sân (${Math.min(kills7, need7)}/${need7})`, done: kills7 >= need7 },
        { text: 'Đánh bại Chúa tể Hắc ám', done: lordDead },
      ],
      marker: () => (entered ? null : W(V(0, 3, 30), 'Cổng trường')),
      onKill(api, e) {
        if (e.tag === 'siege') kills7++;
        if (e.tag !== 'darklord') return;
        lordDead = true;
        api.removeTag('bossMinion');
        api.removeTag('siege');
        api.setRitual(0);
        api.talk(
          [
            ['Chúa tể Hắc ám', 'Lại… ngôi trường này…'],
            [MAI, 'Hắn gục giữa sân. Cổng im rồi.'],
            [PROF, 'Bạn của cậu còn sống. Trường còn đứng. Đêm nay xong.'],
          ],
          () => {
            self.index = 7;
            self.freeRoam = true;
            api.victory();
          },
        );
      },
    });

    // ── after ───────────────────────────────────────────────────
    this.stages.push({
      title: 'Sau Trận Chiến',
      checkpoint: { x: 0, z: 16, yaw: Math.PI },
      begin() {},
      update() {},
      objectives: () => [{ text: 'Tàn dư Hội Tro Tàn còn trong rừng và nghĩa địa. Nhấn M để xem bản đồ.', done: false }],
      marker: () => null,
    });
  }
}
