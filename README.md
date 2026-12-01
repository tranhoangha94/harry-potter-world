# Hậu Duệ Đũa Phép

Fan game góc nhìn thứ nhất, phi thương mại. Năm 2048, học sinh hậu duệ nhà Potter cầm đũa phá nghi lễ của **Hội Tro Tàn** quanh lâu đài. Thế giới, nhân vật và quái vật được dựng mới (code + model Blender riêng), không dùng tài sản của Hogwarts Legacy.

## Chơi

Cần trình duyệt desktop, chuột và bàn phím.

| Phím | Việc |
|---|---|
| `W A S D` | Di chuyển |
| Chuột | Ngắm |
| Chuột trái | Niệm phép |
| Chuột phải | Protego (giơ đúng lúc để phản đòn) |
| `1–4` / lăn chuột | Đổi phép |
| `F` | Episkey hồi máu |
| `R` | Expecto Patronum khi đầy thanh |
| `Q` / `Shift` / `Space` | Lướt né / chạy / nhảy |
| `E` | Tương tác |
| `Esc` | Tạm dừng |

Năm nhiệm vụ: nói chuyện với giáo sư, diệt Âm Binh, vào Rừng Cấm, phá ba cột đá, đánh trùm ở Nghĩa Địa Cổ.

## Chạy local

```bash
cd wand-fps
npm ci
npm run dev
```

Mở http://127.0.0.1:5188

```bash
npm run build    # tsc + vite build → dist/
npm run preview  # http://127.0.0.1:4188
npm test         # Playwright
```

Node.js 22 trở lên.

## Cấu trúc

```
wand-fps/
  index.html              HUD và các màn hình (tiêu đề, tạm dừng, chết, thắng)
  src/main.ts             Điểm vào
  src/game/               Vòng chơi và chuỗi nhiệm vụ
  src/entities/           Người chơi, đũa, quái, NPC
  src/systems/            Phép, đạn, hạt, âm thanh Web Audio, quản lý quái
  src/world/              Địa hình và texture procedural
  src/ui/                 HUD
  public/models/*.glb     Model Blender (thiếu file thì game dùng mesh code)
  scripts/blender/        Script xuất model
  art/characters.blend    Nguồn model
render.yaml               Static site trên Render (publish wand-fps/dist)
```

## Deploy

Render đọc `render.yaml`: build `npm ci --include=dev && npm run build` trong `wand-fps`, publish thư mục `dist`.
