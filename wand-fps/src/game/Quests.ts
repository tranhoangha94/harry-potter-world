import * as THREE from 'three';
import type { Enemy, EnemyType } from '../entities/Enemy';
import { CLEARING, GRAVEYARD, OBELISK_SITES } from '../world/terrain';

export type Line = [speaker: string, text: string];

export interface QuestApi {
  readonly playerPos: THREE.Vector3;
  readonly npcPos: THREE.Vector3;
  spawn(type: EnemyType, x: number, z: number, tag: string, aggro?: boolean): Enemy;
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
}

export interface Checkpoint {
  x: number;
  z: number;
  yaw: number;
}

const PROF = 'Giáo sư Aurelia Vance';
const BOSS = 'Mordrake';
const YOU = 'Bạn';

interface Stage {
  title: string;
  checkpoint: Checkpoint;
  begin(api: QuestApi): void;
  update(api: QuestApi, dt: number): void;
  objectives(): Array<{ text: string; done: boolean }>;
  marker(api: QuestApi): THREE.Vector3 | null;
  onKill?(api: QuestApi, e: Enemy): void;
  onTalkNpc?(api: QuestApi): boolean;
  onPickup?(api: QuestApi, id: string): void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class QuestLine {
  index = 0;
  private stages: Stage[] = [];
  private api!: QuestApi;
  /** persists across deaths */
  readonly destroyedObelisks = new Set<number>();
  freeRoam = false;

  constructor() {
    this.build();
  }

  get stage(): Stage {
    return this.stages[this.index];
  }

  get bossStage(): boolean {
    return this.index === 4;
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

  marker(): THREE.Vector3 | null {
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

    // ── 0. Intro ────────────────────────────────────────────────
    let talked = false;
    this.stages.push({
      title: 'Tiếng Gọi Từ Lâu Đài',
      checkpoint: { x: 0, z: 30, yaw: 0 },
      begin() {
        talked = false;
      },
      update() {},
      objectives: () => [{ text: `Nói chuyện với ${PROF} trước Đại Sảnh`, done: talked }],
      marker: (api) => api.npcPos.clone().setY(2.4),
      onTalkNpc(api) {
        if (talked) return true;
        talked = true;
        api.talk(
          [
            [PROF, 'Cậu đến rồi. Tốt. Đêm nay đúng năm mươi năm kể từ trận chiến cuối cùng tại lâu đài này… và các bia mộ ngoài kia đang thì thầm.'],
            [PROF, 'Một giáo phái tự gọi là Hội Tro Tàn đã lẻn vào lãnh địa. Chúng tin rằng Chúa tể Hắc ám có thể trở lại nếu đủ máu và đủ tro.'],
            [YOU, 'Tại sao lại là em, thưa giáo sư?'],
            [PROF, 'Vì dòng máu nhà Potter từng một lần đánh bại hắn. Lời nguyền của hắn ghi nhớ điều đó — và nó sẽ tìm đến cậu dù cậu có muốn hay không.'],
            [PROF, 'Khoan… cậu có nghe thấy không? Có thứ gì đó đang bò qua cổng nam. Chuẩn bị đũa phép!'],
          ],
          () => self.advance(),
        );
        return true;
      },
    });

    // ── 1. Inferi in the courtyard ──────────────────────────────
    let kills1 = 0;
    let wave = 0;
    const need1 = 8;
    const spawnWave1 = (api: QuestApi, n: number) => {
      for (let i = 0; i < n; i++) {
        const fromGate = i % 2 === 0;
        const x = fromGate ? (api.rng() - 0.5) * 8 : (api.rng() < 0.5 ? -1 : 1) * (18 + api.rng() * 6);
        const z = fromGate ? 34 + api.rng() * 4 : 20 + api.rng() * 16;
        api.spawn('inferi', x, z, 'q1', true);
      }
    };
    this.stages.push({
      title: 'Bóng Tối Trong Sân Trường',
      checkpoint: { x: 0, z: 4, yaw: Math.PI },
      begin(api) {
        kills1 = 0;
        wave = 1;
        api.removeTag('q1');
        spawnWave1(api, 4);
        api.bark(PROF, 'Âm Binh — xác chết bị phù phép! Chúng sợ lửa: dùng Incendio (phím 2)!', 6);
      },
      update(api) {
        if (wave === 1 && api.count('q1') <= 1 && kills1 < need1) {
          wave = 2;
          spawnWave1(api, need1 - kills1 - api.count('q1'));
          api.bark(PROF, 'Còn nữa! Giơ Protego (chuột phải) nếu chúng áp sát!', 5);
        }
      },
      objectives: () => [{ text: `Tiêu diệt Âm Binh (${kills1}/${need1})`, done: kills1 >= need1 }],
      marker: () => null,
      onKill(api, e) {
        if (e.tag !== 'q1') return;
        kills1++;
        if (kills1 >= need1) {
          api.talk(
            [
              [PROF, 'Làm tốt lắm. Nhưng Âm Binh không tự thức dậy — phải có kẻ điều khiển chúng.'],
              [PROF, 'Lũ nhện trong Rừng Cấm đã trở nên hung dữ bất thường. Có trại của Hội Tro Tàn ở khoảng trống giữa rừng.'],
              [PROF, 'Đi theo con đường phía nam. Tìm bất cứ thứ gì cho ta biết kế hoạch của chúng.'],
            ],
            () => self.advance(),
          );
        }
      },
    });

    // ── 2. Forbidden forest ─────────────────────────────────────
    let reached2 = false;
    let kills2 = 0;
    let letter = false;
    let wardenDead = false;
    const need2 = 6;
    this.stages.push({
      title: 'Rừng Cấm',
      checkpoint: { x: 0, z: 48, yaw: 0 },
      begin(api) {
        reached2 = false;
        kills2 = 0;
        letter = false;
        wardenDead = false;
        api.removeTag('q2');
        api.removeItems();
      },
      update(api) {
        const d = Math.hypot(api.playerPos.x - CLEARING.x, api.playerPos.z - CLEARING.z);
        if (!reached2 && d < 34) {
          reached2 = true;
          for (let i = 0; i < need2; i++) {
            const a = (i / need2) * Math.PI * 2 + api.rng();
            api.spawn('spider', CLEARING.x + Math.cos(a) * 16, CLEARING.z + Math.sin(a) * 16, 'q2', true);
          }
          api.spawn('wizard', CLEARING.x, CLEARING.z - 4, 'q2warden', true);
          api.bark(YOU, 'Nhện khổng lồ! Glacius (phím 3) sẽ làm chúng chậm lại…', 5);
        }
      },
      objectives: () => [
        { text: 'Tới khoảng trống giữa Rừng Cấm', done: reached2 },
        { text: `Tiêu diệt Nhện Khổng Lồ (${kills2}/${need2})`, done: kills2 >= need2 },
        { text: 'Hạ kẻ canh trại của Hội Tro Tàn', done: wardenDead },
        { text: 'Nhặt bức thư của Hội', done: letter },
      ],
      marker: () => V(CLEARING.x, 2, CLEARING.z),
      onKill(api, e) {
        if (e.tag === 'q2') kills2++;
        if (e.tag === 'q2warden') {
          wardenDead = true;
          api.spawnItem('letter', 'bức thư niêm phong', e.pos.clone());
          api.bark(YOU, 'Hắn đánh rơi thứ gì đó…', 4);
        }
      },
      onPickup(api, id) {
        if (id !== 'letter') return;
        letter = true;
        api.talk(
          [
            [YOU, '(Đọc thư) “Ba cột đá đã được dựng: phía Đông rừng, đồi Tây Bắc, và lối mòn Tây Nam. Khi trăng lên đỉnh, chúng sẽ dẫn tro tàn về Nghĩa Địa Cổ.”'],
            [YOU, '“…và Chúa tể sẽ lại thở. — M.”'],
            [YOU, 'Mình phải phá những cột đá đó trước khi nghi lễ bắt đầu.'],
          ],
          () => self.advance(),
        );
      },
    });

    // ── 3. Three obelisks ───────────────────────────────────────
    const guardsSpawned = new Set<number>();
    const guardSets: EnemyType[][] = [
      ['wizard', 'wizard', 'spider', 'spider'],
      ['wizard', 'wizard', 'inferi', 'inferi', 'inferi'],
      ['wizard', 'wizard', 'wraith'],
    ];
    this.stages.push({
      title: 'Ba Cột Đá Hắc Ám',
      checkpoint: { x: 0, z: 48, yaw: 0 },
      begin(api) {
        guardsSpawned.clear();
        api.removeTag('q3');
        OBELISK_SITES.forEach((o, i) => {
          api.removeTag(`ob${i}`);
          if (!self.destroyedObelisks.has(i)) api.spawn('obelisk', o.x, o.z, `ob${i}`, false);
        });
        api.bark(PROF, '(Giọng nói vọng qua Thần Hộ Mệnh) Bombarda (phím 4) có thể làm nứt đá hắc ám. Cẩn thận lũ canh gác!', 6);
      },
      update(api) {
        OBELISK_SITES.forEach((o, i) => {
          if (self.destroyedObelisks.has(i) || guardsSpawned.has(i)) return;
          if (Math.hypot(api.playerPos.x - o.x, api.playerPos.z - o.z) < 42) {
            guardsSpawned.add(i);
            guardSets[i].forEach((t, k) => {
              const a = (k / guardSets[i].length) * Math.PI * 2;
              api.spawn(t, o.x + Math.cos(a) * 7, o.z + Math.sin(a) * 7, 'q3', true);
            });
            if (i === 2) api.bark(YOU, 'Một Giám Ngục… lạnh quá. Phải giữ khoảng cách!', 5);
          }
        });
      },
      objectives: () => [
        { text: `Phá các cột đá hắc ám (${self.destroyedObelisks.size}/3)`, done: self.destroyedObelisks.size >= 3 },
        ...OBELISK_SITES.map((o, i) => ({ text: o.name, done: self.destroyedObelisks.has(i) })),
      ],
      marker(api) {
        let best: THREE.Vector3 | null = null;
        let bd = Infinity;
        OBELISK_SITES.forEach((o, i) => {
          if (self.destroyedObelisks.has(i)) return;
          const d = Math.hypot(api.playerPos.x - o.x, api.playerPos.z - o.z);
          if (d < bd) {
            bd = d;
            best = V(o.x, 7, o.z);
          }
        });
        return best;
      },
      onKill(api, e) {
        if (e.type !== 'obelisk') return;
        const idx = Number(e.tag.replace('ob', ''));
        self.destroyedObelisks.add(idx);
        api.toast('Cột đá đã vỡ', `${self.destroyedObelisks.size}/3`);
        api.setRitual(1 - self.destroyedObelisks.size / 3 + 0.2);
        if (self.destroyedObelisks.size >= 3) {
          api.talk(
            [
              [PROF, 'Cả ba cột đá đã sụp đổ! Nhưng ta cảm nhận được nghi lễ vẫn đang diễn ra — kẻ cầm đầu đang cố hoàn tất nó bằng sức mạnh của chính hắn.'],
              [PROF, 'Hắn ở Nghĩa Địa Cổ, phía Tây. Đi đi — và nhớ: khi hắn dựng khiên, hãy hạ lũ tay sai trước.'],
            ],
            () => self.advance(),
          );
        }
      },
    });

    // ── 4. Boss ─────────────────────────────────────────────────
    let arrived = false;
    let bossDead = false;
    let bossSpawned = false;
    this.stages.push({
      title: 'Nghi Lễ Tại Nghĩa Địa Cổ',
      checkpoint: { x: -62, z: 50, yaw: Math.atan2(-(GRAVEYARD.x + 62), -(GRAVEYARD.z - 50)) },
      begin(api) {
        arrived = false;
        bossDead = false;
        bossSpawned = false;
        api.removeTag('boss');
        api.removeTag('bossMinion');
        api.removeTag('q4');
        api.setRitual(0.7);
      },
      update(api) {
        const d = Math.hypot(api.playerPos.x - GRAVEYARD.x, api.playerPos.z - GRAVEYARD.z);
        if (!arrived && d < GRAVEYARD.r + 6) {
          arrived = true;
          api.talk(
            [
              [BOSS, 'Ahh… hậu duệ nhà Potter. Đúng như lời tiên tri. Máu của ngươi sẽ là giọt cuối cùng ta cần.'],
              [YOU, 'Chúa tể của ngươi đã chết năm mươi năm rồi. Hãy để hắn yên nghỉ.'],
              [BOSS, 'Cái chết chỉ là một cánh cửa. Và đêm nay — ta sẽ mở nó!'],
            ],
            () => {
              bossSpawned = true;
              const boss = api.spawn('boss', GRAVEYARD.x, GRAVEYARD.z - 6, 'boss', true);
              boss.pos.y += 0.4;
              api.spawn('wizard', GRAVEYARD.x - 8, GRAVEYARD.z + 6, 'q4', true);
              api.spawn('wizard', GRAVEYARD.x + 8, GRAVEYARD.z + 6, 'q4', true);
              api.setRitual(1);
            },
          );
        }
      },
      objectives: () => [
        { text: 'Tới Nghĩa Địa Cổ', done: arrived },
        { text: 'Đánh bại Mordrake — Kẻ Gọi Hồn', done: bossDead },
      ],
      marker: () => (bossSpawned ? null : V(GRAVEYARD.x, 3, GRAVEYARD.z)),
      onKill(api, e) {
        if (e.type !== 'boss') return;
        bossDead = true;
        api.removeTag('bossMinion');
        api.setRitual(0);
        api.talk(
          [
            [BOSS, 'Không… ngọn lửa… đang tắt… Chúa tể…'],
            [YOU, 'Hết rồi. Ngọn lửa của hắn đã tắt từ năm mươi năm trước.'],
          ],
          () => {
            self.index = 5;
            self.freeRoam = true;
            api.victory();
          },
        );
      },
    });

    // ── 5. Free roam ────────────────────────────────────────────
    this.stages.push({
      title: 'Săn Quái Tự Do',
      checkpoint: { x: 0, z: 30, yaw: 0 },
      begin() {},
      update() {},
      objectives: () => [{ text: 'Tàn dư của Hội Tro Tàn vẫn còn lẩn khuất trong rừng và nghĩa địa', done: false }],
      marker: () => null,
    });
  }
}
