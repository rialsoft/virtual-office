# Ruang Kerja — Virtual Office (Vue 3 + Three.js + WebXR)

Ruang kantor minimalis bergaya Japandi yang bisa dijelajahi langsung di peramban. Dibangun dengan **Vue 3 + Vite + TypeScript**, **Three.js r188**, **WebXR**, aset arsitektur/furnitur dari **MCP Sculta**, dan properti fotoreal **Poly Haven (CC0)**. Semua berjalan statis tanpa backend dan siap dideploy ke **Vercel**.

| Desktop — preset Sore | Mobile 390 × 844 |
| --- | --- |
| ![Tampilan desktop](docs/screenshots/desktop-sore.png) | ![Tampilan mobile](docs/screenshots/mobile-sore.png) |

## Fitur

- **Ruang 3D orang pertama** berukuran 8 × 5,6 × 3,05 m: area kerja, lounge, rak, kredenza, jendela besar, plafon cove LED, dan pintu.
- **Bergerak maju–mundur** dengan `W/S` atau `↑/↓`, menyamping dengan `A/D` atau `←/→`, joystick virtual di kiri bawah, atau thumbstick kiri controller VR.
- **Melihat sekeliling** dengan drag mouse/sentuh di kanvas, atau kepala & thumbstick kanan di VR (snap turn 30°).
- **Tombol Mode VR default OFF** (`OFF` → `AKTIF`) di kanan atas. Sesi `immersive-vr` hanya diminta setelah klik, dengan fallback reference space `local-floor` → `local`.
- **Tiga preset cahaya** — Pagi, Siang, Sore — yang mengubah HDRI/PMREM, arah & warna matahari, CSM, lampu praktis, kabut volumetrik, dan latar luar jendela.
- **Layar Start + audio** — setelah aset siap, muncul layar Start editorial dengan tombol **Mulai Menjelajah** (bisa juga dengan `Enter`). Klik tersebut menjadi gesture pengguna yang sah sehingga video dinding dapat diputar dari awal **dengan audio aktif** (volume 0,85). Toggle **Suara video** di layar Start (default aktif), panel **Pengaturan**, atau tombol `M` membisukan/mengaktifkan audio kapan saja; preferensi disimpan di `localStorage`.
- **Frame video di dinding** — frame lanskap 16:9 di dinding depan memutar `public/videos/frame-video.mp4` (H.264, 1276×718, 178 detik) secara loop lewat `VideoTexture`; frame potret di sebelahnya tetap karya seni. Sebelum Start, video hanya di-preload (paused, bisu) dan poster prosedural ditampilkan. Bila browser menolak audio, video tetap berjalan bisu dan UI memberi tahu untuk mengaktifkannya lewat Pengaturan/`M`.
- **Jam dinding & layar komputer hidup** — keduanya mengikuti waktu lokal perangkat dari satu sumber yang sama: jarum jam/menit/detik jam dinding bergerak kontinu, layar menampilkan `HH:mm:ss`, tanggal Indonesia, sapaan waktu, dan kartu **CAHAYA** yang mengikuti preset.
- **Pipeline HDR desktop**: target linear HalfFloat + MSAA, SSAO multi-radius + cavity, refleksi planar, selective bloom + halation, satu tone-map ACES, sRGB, dan dither.
- **Jalur VR stereo-safe**: tanpa composer layar penuh; memakai WebXR, IBL PMREM, CSM, material fisik, halo mesh, decal kontak, dan ray-marched volumetric beams yang tetap bekerja di kedua mata.
- **Kualitas otomatis / tinggi / seimbang / hemat** dengan adaptasi resolusi berbasis frame time. Ponsel otomatis memakai mode **Hemat** (tanpa pasca-proses, 1 cascade bayangan 512, tanpa berkas cahaya volumetrik, tekstur ringan, 30 fps) agar tidak panas/berat.
- **UI aksesibel & responsif**: bahasa Indonesia, dukungan `prefers-reduced-motion`, tombol ≥ 40 px, panel pengaturan, dialog bantuan & kredit, toast status.

> **Catatan ray tracing:** WebXR/WebGL di peramban tidak menyediakan akses hardware ray tracing. Efek “ray-traced” di proyek ini adalah **ray-marched volumetric light** dengan oklusi depth map matahari, **refleksi planar** dari kamera cermin, serta **reflection probe PMREM** — semuanya real-time.

## Menjalankan

Prasyarat: Node.js ≥ 22 dan npm.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check (vue-tsc) + build produksi ke dist/
npm run assets:hemat # membuat ulang varian aset ringan (public/assets/hemat)
npm run preview    # menyajikan dist/ di http://localhost:4173
```

Jangan membuka `dist/index.html` lewat `file://` — modul ES, GLB, dan WebXR membutuhkan HTTP/HTTPS.

### Parameter URL yang berguna

| Parameter | Nilai | Fungsi |
| --- | --- | --- |
| `preset` | `pagi` / `siang` / `sore` (atau `morning`/`midday`/`golden`) | Memaksa preset cahaya awal |
| `quality` | `auto` / `tinggi` / `seimbang` / `hemat` | Memaksa profil kualitas |
| `fixed=1` | — | Mematikan adaptasi resolusi otomatis (untuk pengujian/screenshot) |
| `test=1` atau `debug=1` | — | Mengekspos `window.__ROOM_DEBUG__` untuk pengujian otomatis |

Preferensi preset & kualitas terakhir juga disimpan di `localStorage`.

## Kontrol

| Konteks | Bergerak | Melihat | Lain-lain |
| --- | --- | --- | --- |
| Keyboard | `W/S` atau `↑/↓` maju–mundur, `A/D` atau `←/→` geser | Drag mouse pada kanvas | `R` recenter, `M` suara video, `?` bantuan, `Esc` tutup panel |
| Joystick virtual (kiri bawah) | Seret ke atas/bawah & kiri/kanan | Drag di area kanvas lain | Multi-touch didukung |
| Controller VR | Thumbstick kiri | Thumbstick kanan (snap turn 30°) | Klik thumbstick kiri = recenter, `B`/`Y` = keluar sesi |

Pemain memiliki radius tabrakan 28 cm terhadap batas ruang dan furnitur (meja, kursi, kredenza, rak, bench, pot tanaman). Collision hanya berlaku untuk gerak joystick/thumbstick; gerak fisik *room-scale* di VR dibatasi oleh area aman headset masing-masing.

## Mode VR (WebXR)

1. Buka aplikasi melalui **HTTPS** (Vercel sudah HTTPS; untuk pengujian lokal gunakan `localhost` atau tunnel HTTPS) di peramban yang mendukung WebXR `immersive-vr` (Quest Browser, Chrome/Edge desktop + SteamVR/OpenXR, atau Chrome + WebXR Emulator).
2. Tombol **Mode VR** di kanan atas mulai dalam keadaan `OFF`.
3. Setelah diklik, aplikasi memeriksa `navigator.xr.isSessionSupported('immersive-vr')`, meminta sesi dengan `local-floor` (fallback `local` + offset tinggi mata), lalu menyerahkan rig pemain ke `renderer.xr`.
4. Saat sesi aktif, UI DOM disembunyikan. Halo emissif (layer 6), controller, dan panel indikator digambar di dalam dunia stereo.
5. Keluar melalui menu headset atau tombol `B`/`Y`; `sessionend` mengembalikan kamera, pipeline desktop, dan UI.

Jika tidak ada headset, tombol tetap `OFF` dan menampilkan toast penjelasan (bukan error senyap).

**Yang perlu diuji di headset nyata** (lihat checklist di bawah): kenyamanan, pemetaan tombol sesuai controller, dan performa 72 fps di Quest. Di lingkungan pengembangan ini tidak ada headset fisik, sehingga jalur sukses WebXR belum diuji terhadap perangkat nyata.

### Checklist uji manual headset

- [ ] Tombol Mode VR mulai `OFF`; klik membuka sesi dan UI DOM hilang.
- [ ] Dunia muncul di kedua mata tanpa efek layar datar (composer tidak aktif).
- [ ] Thumbstick kiri menggerakkan maju/mundur/geser relatif arah pandang; tabrakan menahan di furnitur & dinding.
- [ ] Thumbstick kanan memutar 30° per dorongan; ada umpan balik haptic.
- [ ] Klik thumbstick kiri / tombol recenter mengembalikan pemain ke titik awal menghadap meja.
- [ ] Halo lampu, cove LED, dan monitor terlihat wajar; bayangan CSM dan berkas cahaya volumetrik muncul di kedua mata.
- [ ] Tombol `B`/`Y` atau menu headset mengakhiri sesi; UI desktop, kamera, dan eksposur pulih.
- [ ] Controller Touch/Quest menampilkan model yang benar (profil di-host sendiri di `/webxr/profiles`).
- [ ] FPS stabil 72 (Quest 3) / profil Seimbang untuk perangkat lebih ringan.

## Jam & detail dekorasi

- **Satu sumber waktu** (`src/three/clock.ts`): `getClockAngles()` memasok sudut tiga jarum (detik kontinu), sedangkan `getClockParts()` memasok teks `HH:mm`, `HH:mm:ss`, tanggal (`Jumat, 1 Januari`), dan sapaan (`pagi/siang/sore/malam`) untuk layar. Keduanya selalu dipanggil dengan `Date` yang sama di setiap frame.
- **Frame video**: frame A diubah dari potret menjadi lanskap **16:9 (kanvas 0,96 × 0,54 m, bingkai luar 1,044 × 0,624 m)** di `sculta/office.sculta`; material kanvas `art_video` diganti di runtime dengan `MeshBasicMaterial` + `VideoTexture` (`src/three/frameVideo.ts`). UV dibalik (`flipU`) agar video tidak ter-mirror saat dilihat dari dalam ruangan. Video di-preload dalam keadaan paused + bisu, lalu `start({ withAudio })` dipanggil langsung dari handler klik tombol Start agar audio diizinkan: video diputar dari awal (`currentTime = 0`), `volume = 0,85`, `playsInline`, `loop`. Jika `play()` dengan audio ditolak, video otomatis dilanjutkan dalam keadaan bisu (`audioBlocked`) dan App menampilkan toast serta menyinkronkan toggle audio. `setMuted()` menangani tombol `M`/Pengaturan; video dijeda saat tab tersembunyi lalu dilanjutkan.
- **Jam dinding** memakai model Poly Haven `wall_clock` yang diekspor ulang tanpa `join/flatten` agar node `wall_clock_hours_hand`, `wall_clock_minute_hand`, dan `wall_clock_second_hand` tetap terpisah. Saat runtime tiap jarum dipindahkan ke pivot di pusat dial, sudut istirahatnya diukur dari geometri, lalu diputar sesuai waktu. Posisi/rotasi diverifikasi lewat `engine.getClockSnapshot()`.
- **Layar monitor** adalah `CanvasTexture` dinamis (1024 × 576) yang digambar ulang tiap detik dan saat preset berubah; hanya ±1 unggahan tekstur per detik.
- **Lampu gantung**: bohlam `modern_ceiling_globe` (pusat y ≈ 2,36 m) menjadi satu-satunya sumber `PointLight`, proxy bloom, dan halo XR; globe kaca di sekitarnya dibuat tembus pandang hangat sehingga bohlam terlihat menyala dari dalam.
- **Lampu meja kustom**: karena aset scan `desk_lamp_arm_01` adalah lampu jepit tanpa kaki dan shade-nya mudah menabrak rak, lampu meja kini dimodelkan langsung di Three.js: **base silinder berbobot + cincin kuningan**, collar, dua lengan besi dengan engsel kuningan, shade keramik terakota berongga dengan reflektor dalam, dan **bohlam di dalam rongga shade**. Bola bohlam (radius 3,2 cm) diverifikasi berada di dalam kerucut shade; `PointLight` dan `SpotLight` ditempatkan tepat di pusat bohlam, dan target sorot dihitung dari sumbu shade ke permukaan meja.
- **Layar monitor**: tekstur kanvas didesain ulang dengan latar gelap hangat dan teks krem kontras tinggi; material `MeshBasicMaterial` dinaikkan ke HDR (×1,34) sehingga jam, tanggal, dan kartu tetap terbaca jelas di bawah paparan ACES tanpa bergantung pada lampu ruangan.
- **Aksesoris meja**: model scan `stationery_supplies` ternyata menyusun pensil/pulpen pada beberapa lapisan tinggi (0,78–0,97 m) sehingga tampak melayang dari sudut tertentu; aset itu diganti aksesoris kustom yang seluruhnya menempel permukaan: notebook A5 bersampul sage + pulpen kuningan di atasnya, gelas keramik berisi 4 pensil & 1 pulpen yang benar-benar masuk ke dalam gelas, serta mangkuk keramik kecil berisi penghapus pink. Keyboard, mouse, dan kaki monitor diturunkan hingga rata dengan meja (y = 0,770 m); inlay resin dibuat hampir rata (y = 0,771 m); sukulen di rak atas berada di y = 1,8625 m; contact shadow ditambahkan di bawah lampu, monitor, keyboard, mouse, notebook, gelas pensil, dan mangkuk.
- **Vas & dekorasi**: vas keramik `LatheGeometry` kini memiliki bibir, dinding dalam, dan rongga sehingga terlihat benar dari atas/VR; buku memiliki sampul, punggung buku, dan blok halaman terpisah; tiga vas dihiasi rangkaian rumput kering (*bunny tails*) yang digabung menjadi satu mesh per bahan; setiap vas, buku, dan mangkuk diberi *contact shadow* di permukaan rak/kredenza/bench. Semua aksen ini juga memakai material ber-clearcoat/sheen yang sama dengan pipeline utama.

## Galeri

| Preset Siang | Panel pengaturan |
| --- | --- |
| ![Preset Siang](docs/screenshots/desktop-siang.png) | ![Pengaturan](docs/screenshots/settings.png) |

| Meja, lampu, layar, dan aksesoris | Bantuan & kredit |
| --- | --- |
| ![Meja dan lampu](docs/screenshots/meja-lampu.png) | ![Bantuan](docs/screenshots/help.png) |

| Detail meja resin + flake + monitor | Jam dinding analog |
| --- | --- |
| ![Detail meja](docs/screenshots/desk-resin.png) | ![Jam dinding](docs/screenshots/jam-dinding.png) |

Layar Start: [start-screen.png](docs/screenshots/start-screen.png).

Preset lengkap: [Sore](docs/screenshots/desktop-sore.png) · [Pagi](docs/screenshots/desktop-pagi.png) · [Siang](docs/screenshots/desktop-siang.png).

Detail lain: [frame video](docs/screenshots/frame-video.png) · [jam dinding](docs/screenshots/jam-dinding.png) · [vas & bunga kering](docs/screenshots/vas-bunga.png) · [rak & dekorasi](docs/screenshots/rak-dekorasi.png).

## Pipeline render

### Desktop (VR off)

1. **Refleksi planar** (0,5× resolusi pada Tinggi, 0,4× pada Seimbang): kamera dicerminkan terhadap bidang lantai, lantai & karpet disembunyikan, hasil disimpan di tekstur mip untuk blur berbasis roughness dan dikomposit di dalam material lantai.
2. **Adegan HDR** ke `WebGLRenderTarget` HalfFloat + MSAA (4× Tinggi / 2× Seimbang) dengan depth texture.
3. **SSAO multi-radius + cavity** setengah resolusi dari depth (16 sampel, radius 16 cm → 54 cm), bilateral blur, lalu dikomposit ke warna HDR dengan bobot lebih kecil pada area emissive.
4. **Selective bloom + halation**: sumber glow berada di layer 5; kamera bloom khusus merender layer tersebut ke target HalfFloat, lalu blur sempit 2 iterasi + piramida lebar 4 tingkat; bloom sempit dan halation lebar ditambahkan sebelum tone-map.
5. **Output pass**: eksposur → ACES Filmic → sRGB → vignette → dither interleaved-gradient + grain halus. Ini satu-satunya tone-map di desktop.
6. **Ray-marched volumetric beams**: shader volume aditif melakukan ray-march 16–26 langkah di dalam volume ruangan, sampling depth map ortografis matahari + noise 3D + fase forward-scattering. Partikel debu (`Points`) memakai depth map yang sama agar hanya terlihat di area tersinari.
7. **CSM**: `three/addons/csm/CSM.js`, 3 cascade, `PCFShadowMap` 2048 (Tinggi) / 1024 (Seimbang). Hook flake/refleksi dirangkai setelah hook `onBeforeCompile` milik CSM.

### Mode VR

- `renderer.toneMapping = ACESFilmicToneMapping`, `outputColorSpace = sRGB`; material built-in memakai `dithering = true`.
- Tidak ada composer, SSAO, refleksi planar, atau selective bloom pasca-proses.
- Pengganti: **halo sprite/bidang aditif** di layer 6, **env map PMREM** + probe lokal, **AO map material** + decal kontak, dan volumetric beams/dust yang dirender langsung ke target stereo.
- CSM memakai peta 1024 dan tetap diperbarui tiap frame; foveation 1.0, framebuffer scale 1.0.
- Fallback `local` menambahkan tinggi mata 1,64 m pada rig.

### Pemetaan fitur yang diminta

| Permintaan | Implementasi aktual |
| --- | --- |
| Photoscanned assets | 7 model fotoreal Poly Haven CC0 (kursi, lampu gantung, monstera, sukulen, jam, kredenza, rak) + 4 set tekstur PBR scan (parket herringbone, plester, veneer oak, linen) + 3 HDRI; lampu meja & aksesoris meja dimodelkan procedural agar penempatan dan sumber cahayanya presisi. |
| Dynamic IBL / PMREM | Tiga HDRI 1K diproses `PMREMGenerator.fromEquirectangular`; preset mengganti environment + rotasi + intensitas; `CubeCamera` lokal 128 px dirender ulang menjadi probe PMREM untuk material hero saat preset berubah (bukan tiap frame). |
| Cascaded Shadow Maps | CSM 3 cascade, 2048/1024 px, `PCFShadowMap`, cascade mengikuti kamera. |
| Ambient Occlusion | Desktop: SSAO multi-radius + cavity + blur. VR: AO map dari material + contact shadow. |
| Contact Shadow | Decal gradien lembut di bawah meja, kursi, kredenza, rak, bench, tanaman, lampu, dan karpet (layer 4). |
| Cavity & Weathering Mask | Sampel radius kecil di pass SSAO; decal keausan lantai (jalur kursi, pintu, lounge), scuff dinding, sidik jari di kaca, variasi roughness material. |
| Clearcoat + Flake + Layered Physical Material | `MeshPhysicalMaterial` (clearcoat, IOR, sheen) + injeksi `onBeforeCompile` untuk flake prosedural berbasis sel 3D dan `fwidth` anti-alias pada meja resin; permukaan kayu memakai clearcoat bertingkat; kaca memakai clearcoat/IOR. |
| Optic Ray Tracing | Refleksi planar kamera cermin + Fresnel + roughness mip; probe PMREM lokal; dijelaskan terbuka sebagai ray-traced look, bukan hardware RT. |
| Ray-traced Volumetric Beams | Volume shader ray-march dengan oklusi depth map matahari (jendela, mullion, furnitur) + noise + fase HG + debu. Aktif di desktop & VR. |
| Linear HDR Pipeline | Target HalfFloat linear, komposit sebelum tone-map. |
| Selective Bloom / Halation | Layer emissive khusus (LED cove, bohlam, layar), bloom sempit + halation lebar; VR memakai halo mesh. |
| Tone-map Tunggal + Dither | Desktop: satu output pass ACES + sRGB + dither. VR: tone-map renderer + dither material. |

### Batasan yang diketahui

- Tidak ada hardware ray tracing di WebGL/WebXR; tidak ada path tracing.
- Post-processing layar penuh tidak kompatibel dengan frame stereo WebXR, sehingga kualitas efek desktop dan VR memang berbeda (dijelaskan di UI).
- Belum ada hand tracking; controller fisik dengan thumbstick diasumsikan.
- Collision tidak membatasi gerak fisik room-scale; pengguna bertanggung jawab atas area aman headset.
- Model scan dioptimasi dengan WebP + Meshopt (bukan KTX2/Basis) demi kesederhanaan pipeline; GPU memori tekstur bisa lebih besar dari varian KTX2.
- Belum diuji pada headset VR fisik di lingkungan pengembangan ini.

## Aset & reproduksi

### MCP Sculta

Sumber parametrik: [`sculta/office.sculta`](sculta/office.sculta) — 32 part + 33 instance (slat wall 27 buah, kaki meja, groove pintu) dalam satuan meter; dinding, jendela, cove, pintu, skirting, rak, bench, frame seni, karpet, meja, monitor, keyboard, mouse. Ekspor GLB sudah Y-up (X kanan, Y atas, Z depan) dengan material bernama.

```bash
npm run assets:sculta
# setara:
sculta eval --scene --no-strict --out public/assets/models/sculta/office_sculta.glb sculta/office.sculta
```

Material slot Sculta dipetakan di runtime ke material PBR kustom; UV kayu/plester dihitung dengan proyeksi kotak dalam koordinat dunia (meter), bukan UV bawaan. Lint Sculta berakhir dengan **0 error** dan 12 peringatan kosmetik non-fatal (terutama `FLOATING_SHELL` pada part multi-shell seperti kaca/rak dan `THIN_WALL` pada panel dekorasi) — lihat `sculta/previews/lint.txt`.

### Poly Haven (CC0)

```bash
npm run assets:fetch      # unduh model glTF + tekstur + HDRI, optimasi gltf-transform, konversi WebP
npm run assets:profiles   # salin profil controller WebXR terpilih ke public/webxr/profiles
```

Skrip `scripts/fetch-assets.mjs`:

- mengunduh model glTF 1K beserta include-nya, lalu `gltf-transform optimize` (WebP, Meshopt, weld/dedup, simplify selektif); khusus `wall_clock` dipakai `--flatten false --join false --instance false` agar node jarum jam tetap terpisah dan dapat dianimasikan (filter satu model: `node scripts/fetch-assets.mjs models model=wall_clock`);
- mengunduh tekstur PBR lalu mengonversi ke WebP (mutu 86);
- mengunduh HDRI 1K (`morning.hdr`, `midday.hdr`, `golden.hdr`);
- menulis kredit ke `src/data/asset-credits.json`.

Daftar lengkap kreator & lisensi: [`CREDITS.md`](CREDITS.md).

## Struktur proyek

```text
├─ index.html
├─ sculta/
│  ├─ office.sculta            # sumber parametrik MCP Sculta
│  └─ previews/                # render pratinjau & lint
├─ public/
│  ├─ robots.txt
│  ├─ assets/images/banner.webp  # banner Open Graph / Twitter (1500×1125)
│  ├─ assets/models/           # office_sculta.glb + 9 GLB scan
│  ├─ assets/textures/         # 4 set PBR (WebP)
│  ├─ assets/hdr/              # 3 HDRI 1K
│  ├─ videos/frame-video.mp4   # video pada frame dinding (disediakan pengguna)
│  └─ webxr/profiles/          # profil controller WebXR (self-hosted)
├─ scripts/                    # fetch-assets, build-sculta, setup-webxr-profiles, dev-screenshot
├─ src/
│  ├─ App.vue                  # orkestrasi UI, input, loading, toast
│  ├─ components/              # StartScreen, TopBar, MoveJoystick, LoadingScreen, SettingsPanel, HelpDialog
│  ├─ data/asset-credits.json
│  └─ three/
│     ├─ RoomEngine.ts         # renderer, loop, input, preset, WebXR, statistik
│     ├─ config.ts             # layout, preset cahaya, kualitas, collider, manifest
│     ├─ assetLoader.ts        # pemuatan aset + progres
│     ├─ sceneBuilder.ts       # penyusunan ruang, scan, lampu, dekorasi, decal, halo XR
│     ├─ materials.ts          # pustaka material + hook flake/refleksi + CSM
│     ├─ procedural.ts         # kanvas: seni, layar, kain, luar jendela, noda
│     ├─ collision.ts          # gerak, deadzone, tabrakan, sudut
│     ├─ frameVideo.ts         # VideoTexture frame dinding + fallback poster
│     ├─ effects/VolumetricBeams.ts
│     └─ pipeline/DesktopPipeline.ts
├─ tests/unit + tests/e2e
├─ docs/screenshots/
├─ vercel.json
└─ vite.config.ts / playwright.config.ts
```

## Pengujian

```bash
npm run typecheck
npm test                               # 22 unit test (Vitest)
npm run test:e2e                       # build + 15 tes Playwright (Chromium/Chrome)
```

Catatan E2E:

- Konfigurasi memakai Chrome sistem (`/usr/bin/google-chrome` atau `CHROME_PATH`) dengan flag GPU ANGLE GL di Linux (`DISPLAY=:0`). Untuk lingkungan tanpa GPU, jalankan `E2E_SOFTWARE=1` (SwiftShader, lebih lambat). Flag `--disable-accelerated-video-decode` dipakai khusus agar Chrome headless Linux tidak memicu `MediaError 3` saat mendekode video bersamaan dengan WebGL ANGLE GL.
- Cakupan: pemuatan ruang tanpa error/404, WebGL 2 aktif, Mode VR default `OFF`, gerak keyboard + batas ruang + recenter, drag pandang, joystick, panel pengaturan (preset/kualitas/recenter), dialog bantuan, **metadata SEO/Open Graph/Twitter/JSON-LD + banner OG**, **sinkronisasi jam dinding–layar + perubahan detik + label CAHAYA mengikuti preset**, **posisi titik cahaya lampu meja/gantung, penempatan aksesoris meja (tidak melayang), material layar monitor, layar Start + aktivasi audio (Mulai dengan suara aktif/nonaktif, tombol M, toggle Pengaturan), dan pemutaran frame video (audio, loop, waktu berjalan, rasio 16:9)**,   toast VR tanpa headset, stub WebXR yang menolak sesi, **simulasi transisi jalur XR** (layer 6, halo, CSM 1024, tone-map XR, lalu pemulihan pipeline desktop), dan tata letak mobile 390×844.
- Jalur sukses WebXR (masuk sesi, render stereo, controller) tidak dapat diuji penuh tanpa headset/emulator; gunakan checklist manual di atas.

## Metadata & SEO

`index.html` memuat metadata lengkap yang diproses saat build:

- **Dasar:** `title`, `description` (Bahasa Indonesia), `author: Rayl`, `creator`, `publisher`, `copyright`, `keywords`, `robots` (`index, follow, max-image-preview:large`), `canonical`, `theme-color`, `format-detection`, serta tag aplikasi mobile (`application-name`, `apple-mobile-web-app-*`, `mobile-web-app-capable`).
- **Open Graph:** `og:type`, `og:site_name`, `og:locale` (`id_ID`), `og:title`, `og:description`, `og:url`, `og:image`, `og:image:secure_url`, `og:image:type` (`image/webp`), `og:image:width` (`1500`), `og:image:height` (`1125`), dan `og:image:alt`.
- **Twitter / X:** `twitter:card` (`summary_large_image`), `twitter:title`, `twitter:description`, `twitter:image`, `twitter:image:alt`.
- **JSON-LD:** `WebApplication` dengan nama, deskripsi, URL, gambar banner, `author`/`creator`/`publisher` **Rayl**, kategori, persyaratan peramban, dan `inLanguage: id-ID`.
- **Aset:** banner OG di `public/assets/images/banner.webp` (1500×1125, WebP) dan `public/robots.txt`.

**URL absolut otomatis:** `vite.config.ts` mengganti placeholder `__SITE_URL__` dengan `VITE_SITE_URL`, atau `VERCEL_PROJECT_PRODUCTION_URL`/`VERCEL_URL` saat build di Vercel (fallback lokal: `http://localhost:5173`). Jadi di produksi `og:image` menjadi `https://<domain-anda>/assets/images/banner.webp`. Untuk domain kustom, atur environment variable `VITE_SITE_URL=https://domain-anda` di Vercel → Project Settings → Environment Variables lalu redeploy.

## Deploy ke Vercel

Proyek ini adalah situs statis Vite. `vercel.json` sudah berisi build command, output `dist`, header keamanan dasar, dan cache aset.

**Via Git (disarankan):**

1. Push repositori ke GitHub/GitLab.
2. Di Vercel, **Add New → Project**, impor repositori.
3. Framework terdeteksi Vite; pastikan Build Command `npm run build`, Output Directory `dist`, Node.js ≥ 22.
4. Deploy. Setiap push menghasilkan preview deployment; domain produksi otomatis HTTPS sehingga WebXR dapat diminta.

**Via CLI:**

```bash
npm i -g vercel
vercel login
vercel          # preview
vercel --prod   # produksi
```

Deploy aktual membutuhkan akun/kredensial Vercel Anda; dari lingkungan pengembangan ini hanya konfigurasi & build yang sudah diverifikasi.

## Kredit

Lihat [`CREDITS.md`](CREDITS.md) atau bagian **Bantuan → Kredit aset** di aplikasi. Dokumen referensi alur Sculta → Three.js tersedia di [`PANDUAN_MCP_SCULTA_KE_THREEJS.md`](PANDUAN_MCP_SCULTA_KE_THREEJS.md).
