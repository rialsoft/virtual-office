# Performa di Ponsel Android — Analisis & Solusi

Dokumen ini merangkum investigasi kasus **aplikasi sangat lambat, tidak terender sempurna, dan membuat seluruh HP Android hang (harus restart)** pada Chrome Android (RAM 8 GB), beserta solusi yang sudah diterapkan di kode.

---

## 1. Ringkasan Kasus

| Aspek | Keterangan |
| --- | --- |
| Perangkat | Ponsel Android, RAM 8 GB |
| Browser | Chrome Android |
| Gejala | Aplikasi sangat lambat, render tidak sempurna, seluruh perangkat hang dan perlu restart |
| Penyebab dominan | Beban GPU per frame (pasca-proses berlapis + ray-march volumetrik + CSM 3 cascade), memori GPU sangat besar (tekstur + render target HalfFloat), lonjakan startup/ANR, dan tidak adanya penanganan `webglcontextlost` |
| Solusi utama | Mode kualitas **Hemat** (otomatis untuk ponsel), aset ringan, pipeline pasca-proses di-bypass, PMREM/probe hemat memori, startup asinkron/ringan, dan penanganan context loss |

Gejala "seluruh HP hang" bukan sekadar FPS rendah. Kombinasi memori GPU yang sangat besar, shader berat, dan panas berlebih dapat memicu driver GPU melakukan reset (`webglcontextlost`) atau sistem melakukan *throttling*/kill. Karena sebelumnya tidak ada penanganan context loss, halaman membeku dan pengguna harus me-restart perangkat.

---

## 2. Akar Masalah (Kondisi Sebelum Perbaikan)

### 2.1 Pipeline render terlalu berat untuk GPU mobile

Setiap frame desktop menjalankan:

1. **Refleksi planar** — seluruh scene dirender ulang dari kamera cermin (setengah resolusi, dengan mipmap).
2. **Scene utama** — render target HDR `HalfFloatType` + MSAA (4× di Tinggi, 2× di Seimbang) + `DepthTexture`.
3. **AO + cavity** — 16 sampel per piksel di setengah resolusi, 2 pass blur, lalu composite.
4. **Bloom selektif + halation** — render scene lagi (layer glow), 2 iterasi blur 9-tap, mip chain 4 level turun-naik, lalu composite.
5. **Output** — tone-map ACES + sRGB + dither + vignette.

Ditambah:

- **CSM 3 cascade** merender shadow map seluruh scene tiap frame (2048 di Tinggi, 1024 di Seimbang).
- **Volumetric beams**: shader ray-march 16–26 langkah, tiap langkah memakai *depth lookup* + 2 oktava noise 3D (±256 hash/piksel), additive `DoubleSide` (dihitung dua kali).
- **Material berat**: banyak `MeshPhysicalMaterial` (clearcoat, sheen, transmission) dan 2 `RectAreaLight` (LTC) yang mahal di GPU tile-based.

Total: ±15 pass fullscreen + 2–3 render scene penuh per frame.

### 2.2 Risiko ketidakcocokan GPU

- Semua render target memakai `HalfFloatType` + MSAA + `DepthTexture`. Sebagian GPU Adreno/Mali tidak mendukung kombinasi multisample HalfFloat/depth resolve dengan andal → layar hitam/artefak.
- Tidak ada pengecekan dukungan ekstensi `EXT_color_buffer_half_float` / `EXT_color_buffer_float`.
- `antialias: true` pada canvas utama padahal output akhir hanya quad fullscreen (boros memori tanpa manfaat).

### 2.3 Memori GPU sangat besar (perkiraan orde besaran)

| Komponen | Perkiraan sebelum |
| --- | --- |
| Tekstur PBR (parket 2048² ×3 map + 3 set 1024² ×3) | ±115 MB |
| Tekstur GLB tertanam (24× 1024² + jam 512²) | ±140 MB |
| Tekstur canvas prosedural (luar jendela 1536×1024, karpet, karya seni, layar, dll.) | ±25 MB |
| PMREM 3 preset + HDR mentah | ±20 MB |
| Refleksi probe kubus + PMREM | ±4 MB |
| Render target pipeline (scene HDR MSAA + depth, post, bloom mip chain, planar, AO, dll.) | ±50 MB (ponsel kecil) hingga ±150 MB+ (tablet) |
| **Total perkiraan** | **±350–450 MB+** GPU |

Pada RAM 8 GB pun, batas memori GPU per-tab di Chrome Android bisa jauh di bawah itu, sehingga tab/kompositor di-kill atau GPU reset.

### 2.4 Startup berat / ANR

- `makeOutsideTexture()` memakai `ctx.filter = 'blur(26px/5px/3px)'` di kanvas 1536×1024. Blur Canvas2D sangat lambat di Android dan mengalokasikan area besar.
- `makeRugTexture()` menggambar 24.000 `fillRect`, tekstur karya seni ribuan `fillRect`, semua sinkron di main thread.
- Semua aset dimuat paralel (8 GLB + 12 tekstur + 3 HDR).
- 3 HDR langsung diproses ke PMREM dan disimpan permanen.
- `refreshProbe()` saat init: render scene 6 kali (CubeCamera) + PMREM, termasuk saat `applyPreset` awal.
- `applySize()`/`setConfig()` membangun ulang ±20 render target berkali-kali saat init.

### 2.5 Sistem kualitas tidak efektif untuk ponsel

- Hanya ada `high` dan `balanced`; `balanced` masih setara profil desktop menengah (AO + planar + bloom + MSAA + CSM 1024).
- `resolveQuality()` hanya memeriksa `(pointer: coarse)`, ukuran layar kecil, `deviceMemory <= 4`, `hardwareConcurrency < 8` lalu memilih `balanced`, bukan profil ringan.
- Setting tersimpan/URL `?quality=high` memaksa profil berat di ponsel.
- Adaptive hanya menurunkan `renderScale` sampai 0,5 (lantai DPR 0,62), tidak mematikan efek mahal, menunggu 120 frame, dan `frameMs` dihitung dari `dt` yang di-clamp 50 ms sehingga frame drop berat tidak terdeteksi akurat.
- Resize tanpa debounce: address bar Chrome Android berubah saat scroll → seluruh render target dibangun ulang.
- Video di-`preload=auto` (9,4 MB, decode 1276×718 terus-menerus) walau belum Start.
- Layar monitor 1024×576 digambar ulang + mipmap tiap detik.
- Banyak `backdrop-filter: blur` di UI.

---

## 3. Solusi yang Diterapkan

### 3.1 Profil kualitas baru: `Hemat`

`QualityId = 'auto' | 'high' | 'balanced' | 'hemat'`  
`ResolvedQuality = 'high' | 'balanced' | 'hemat'`

| Aspek | Tinggi | Seimbang | Hemat |
| --- | --- | --- | --- |
| Pipeline pasca-proses | AO + planar + bloom + MSAA 4 | AO + planar + bloom + MSAA 2 | **Tidak ada** — render langsung + ACES |
| Render target HalfFloat | Ya | Ya | **Tidak dibuat** (di-dispose) |
| CSM cascade / ukuran bayangan | 3 / 2048 | 3 / 1024 | **1 / 512** |
| Berkas cahaya volumetrik | 26 langkah | 16 langkah | **Mati total** |
| Debu | 420 | 260 | **0** |
| DPR maks (`pixelCap`/`maxDpr`) | 2 | 1.5 | **1** |
| Batas FPS | bebas | bebas | **30 fps** |
| Material | Physical (clearcoat/sheen) | Physical | **Standard** (`surfaceMaterial`) |
| RectAreaLight (LTC) | Ya | Ya | **Tidak ditambahkan ke scene** |
| Anisotropy | 8 | 8 | **2** |
| Tekstur | Penuh | Penuh | **Varian hemat** (parket 1024, lainnya 512) |
| PMREM | 1 aktif | 1 aktif | 1 aktif, HDR lain on-demand |
| Local probe kubus | Ya (dijadwalkan) | Ya (dijadwalkan) | **Tidak** |
| Video | preload auto | preload auto | **Lazy — dimuat saat Start** |
| Skala adaptive minimum | 0.5 | 0.5 | **0.4** |

Diimplementasikan di `src/three/config.ts` (`QUALITY`, `HEMAT_ASSET_MANIFEST`, `QUALITY_LABELS`).

### 3.2 Deteksi otomatis & migrasi

`RoomEngine.resolveQuality()`:

- `hemat` → selalu `hemat`.
- `high` / `balanced` → dipakai bila didukung; dicek dukungan float render target, jika tidak ada → fallback `hemat`.
- `auto`:
  - `(pointer: coarse)` **atau** layar kecil `< 720px` **atau** UA mobile (`Android|iPhone|iPad|iPod|Mobile`) **atau** `deviceMemory <= 4` → **`hemat`**.
  - `hardwareConcurrency < 8` → `balanced`.
  - selain itu → `high`.

`src/App.vue`:

- `readInitialSettings()` menerima nilai tersimpan `hemat`.
- **Migrasi sekali** via `QUALITY_POLICY_KEY` (`ruang-kerja:quality-policy`): ponsel yang sebelumnya tersimpan `balanced`/`high` dari versi lama otomatis diubah ke `auto` (yang resolve ke `hemat`) dan nilai simpanannya ditulis ulang menjadi `auto`. Setelah itu pilihan manual pengguna tetap dihormati.

### 3.3 Mode hemat melewati pipeline pasca-proses

- `DesktopPipeline` mendapat `setActive(active)`:
  - Saat nonaktif, seluruh render target (`sceneRT`, `postRT`, `post2RT`, AO, planar, bloom mip chain, dll.) di-dispose sehingga memori GPU langsung turun.
  - `setSize()` / `setConfig()` tidak membangun target saat pipeline nonaktif.
- `RoomEngine.frame()` mode hemat merender langsung:
  - `renderer.toneMapping = ACESFilmicToneMapping`, exposure mengikuti preset.
  - `renderer.render(scene, camera)` ke kanvas.
  - Refleksi lantai dimatikan (`uReflStrength = 0`, `tRefl = null`).
  - Shadow map `autoUpdate = true`, CSM 1 cascade.
- `antialias: false` di renderer karena post-processing tidak lagi memakai MSAA backbuffer.

### 3.4 Material & pencahayaan ringan

- `src/three/lite.ts`:
  - `setLiteMode()` / `isLiteMode()` — flag global yang diterapkan sebelum material/tekstur dibuat.
  - `surfaceMaterial(params)` — di mode hemat membuat `MeshStandardMaterial` dan membuang properti fisik (`clearcoat*`, `sheen*`, `transmission*`, `ior`, `specularIntensity`, `iridescence*`, `anisotropy*`, dll.) agar shader PBR jauh lebih ringan.
- `materials.ts` & `sceneBuilder.ts` memakai `surfaceMaterial()`.
- `RectAreaLight` (`windowLight`, `ceilingFill`) tidak ditambahkan ke scene di mode hemat; kecerahan dikompensasi lewat `HemisphereLight` + `AmbientLight` yang sedikit diperkuat.
- Anisotropy diturunkan ke 2 untuk tekstur PBR dan tekstur GLB.

### 3.5 Aset ringan (build-time)

Script: `scripts/build-hemat-assets.mjs` → `npm run assets:hemat`

- Tekstur PBR:
  - `herringbone_parquet`: 2048 → **1024**
  - `beige_wall_001`, `white_oak_veneer`, `rough_linen`: 1024 → **512**
  - Output WebP kualitas 82 di `public/assets/hemat/textures/...`.
- Model GLB: tekstur tertanam diperkecil ke **512** dan dikonversi ke WebP via `@gltf-transform` + `sharp`, tetap mempertahankan kompresi meshopt. Output di `public/assets/hemat/models/`.
- `assetLoader.ts` menerima `{ lite, initialPreset }` dan memilih `HEMAT_ASSET_MANIFEST` saat hemat.
- Di mode hemat hanya HDR preset awal yang dimuat saat startup; HDR preset lain dimuat on-demand saat pengguna berpindah preset (`loadEnvMapAsync`), lalu di-dispose kembali (hanya 1 environment map aktif).
- HDR mentah dibuang setelah PMREM dibuat di mode hemat.
- Hasil: total aset hemat ±1,7 MB (sebelumnya ±9,4 MB untuk aset dasar).

### 3.6 Tekstur prosedural & startup

`src/three/procedural.ts`:

- Semua `ctx.filter = blur(...)` dihapus (awan, kota, pepohonan diganti gradien radial/ellipse lembut).
- Saat mode hemat, kanvas diperkecil dan jumlah loop dikurangi:
  - `makeOutsideTexture`: 1536×1024 → 768×512, pepohonan 18 → 12.
  - `makeRugTexture`: 1024×768 → 512×384, grain 24.000 → 6.000.
  - `makeArtTexture`: setengah resolusi, bintik 5.200/3.600 → 1.400/1.000.
  - `makeStainTexture`, `makeSmudgeTexture`: setengah resolusi, jumlah coretan/bercak dikurangi.
  - `createDynamicScreen` (layar monitor): 1024×576 → 512×288, tanpa mipmap, anisotropy 2.
  - Poster video, glow, contact shadow diperkecil.

`RoomEngine` startup:

- Menghitung tier kualitas sebelum memuat aset (agar aset yang tepat yang diunduh).
- PMREM hanya untuk preset aktif.
- Local probe dijadwalkan setelah halaman tenang (`scheduleProbe`, delay ±650 ms) dan dilewati total di mode hemat.
- CSM dibuat dengan jumlah cascade sesuai profil; dibuat ulang hanya saat jumlah cascade berubah.
- Render target pipeline tidak dibuat sama sekali di mode hemat.

### 3.7 Memori, resize, video, dan FPS

- **Resize**: `onResize` di-debounce 180 ms; `applySize()` melewati rebuild jika lebar, tinggi, dan pixel ratio tidak berubah. Mencegah rebuild berulang saat address bar Chrome Android muncul/hilang.
- **Video**: `createFrameVideo(source, { lazy })` — di mode hemat `preload = 'none'`, `src` baru dipasang saat `start()`/audio dinyalakan. `visibilitychange` tetap menjeda video saat tab tersembunyi.
- **FPS cap**: mode hemat dibatasi 30 fps di loop utama; `dt` tetap dihitung dari waktu frame terakhir yang dirender agar gerakan halus.
- **Adaptive akurat**: `frameMs` kini memakai durasi frame nyata (tidak di-clamp 50 ms), pemanasan lebih singkat di mode hemat (45 frame), budget `1000/maxFps + 8 ms`, dan `renderScale` bisa turun sampai 0,4.
- **CSS**: `backdrop-filter` dimatikan pada breakpoint `(pointer: coarse)` / `max-width: 720px`.

### 3.8 Stabilitas: context loss & dukungan GPU

- Listener `webglcontextlost` di canvas: `preventDefault()`, hentikan animation loop, lalu panggil `onContextLost` → `App.vue` menampilkan layar error dengan tombol **Coba Lagi** (reload) alih-alih halaman membeku.
- `webglcontextrestored` didaftarkan agar context dapat dikembalikan; pengguna memuat ulang lewat tombol.
- Pengecekan dukungan `EXT_color_buffer_half_float`/`EXT_color_buffer_float`: jika tidak ada, permintaan `high`/`balanced` jatuh ke `hemat`.
- Semua listener, timer resize/probe, CSM, beams, environment map, dan HDR dibersihkan di `dispose()`.

---

## 4. Alur Frame Sebelum vs Sesudah (Mode Hemat)

**Sebelum (balanced di ponsel):**

```
Update input
├─ CSM.update (3 cascade)
├─ Planar reflection: render scene penuh @0.4×
├─ Scene utama: HalfFloat + MSAA 2 + depth
├─ AO 16 sampel + blur ×2 + composite
├─ Bloom: render glow scene + blur ×2 + mip 4 level + upsample + composite
├─ Output: ACES + sRGB + dither
└─ Beams ray-march 16 langkah (additive double side) + 260 debu
```

**Sesudah (hemat):**

```
Update input (cap 30 fps)
├─ CSM.update (1 cascade, 512)
├─ Beams & debu: tidak ada
├─ Render langsung ke kanvas: IBL + lampu + ACES
└─ Selesai
```

---

## 5. Cara Menggunakan & Menguji

| Aksi | Cara |
| --- | --- |
| Hemat otomatis di ponsel | Buka aplikasi tanpa parameter `quality` (default `auto`) |
| Pilih Hemat di PC | Pengaturan → Kualitas grafis → **Hemat**, atau `?quality=hemat` |
| Paksa Tinggi/Seimbang | Pengaturan atau `?quality=high` / `?quality=balanced` |
| Matikan adaptasi resolusi | Tambahkan `?fixed=1` |
| Debug state | Tambahkan `?debug=1` atau `?test=1`, lalu cek `window.__ROOM_DEBUG__.state()` |
| Buat ulang aset hemat | `npm run assets:hemat` |

Yang perlu dipantau saat uji manual di Chrome Android:

1. Muat halaman → pastikan tidak ada lonjakan panas/berat; cek `chrome://gpu` untuk context loss.
2. Statistik di Pengaturan menampilkan `Hemat · xx fps`.
3. Pindah preset (Pagi/Siang/Sore) → HDR dimuat on-demand, tidak ada error konsol.
4. Tekan Start → video baru mulai diunduh/didekode setelah gesture pengguna.
5. Rotate/orientasi dan scroll (address bar berubah) → tidak ada rebuild berulang.
6. Pantau tab memory (Chrome Remote Debugging / Task Manager) — seharusnya jauh di bawah batas GPU.

Verifikasi otomatis yang tersedia:

- `npm run typecheck`
- `npm test` (unit, termasuk validasi profil hemat)
- `npm run build`
- `npx playwright test -g "hemat"` (regresi: ponsel otomatis hemat + memuat `/assets/hemat/`)
- Catatan: dua test gerak lama (keyboard/joystick) bisa timeout bila suite penuh dijalankan dengan SwiftShader software (±1 fps); gunakan GPU atau fokuskan test terkait saat verifikasi lingkungan tanpa GPU.

---

## 6. Estimasi Dampak

| Metrik | Sebelum (ponsel) | Sesudah (hemat) |
| --- | --- | --- |
| Pass render per frame | ±15 fullscreen + 2–3 scene | 1 pass langsung |
| Render target GPU | ±20 (HalfFloat/MSAA/mip) | 0 |
| Shadow cascade | 3 | 1 (512) |
| Beams/debu | 16 langkah + 260 titik | mati |
| RectAreaLight | 2 | 0 |
| Material | Physical | Standard |
| Tekstur | 2048/1024 penuh | 1024/512 |
| HDR saat startup | 3 + 3 PMREM | 1 + 1 PMREM |
| Video sebelum Start | preload 9,4 MB | tidak diunduh |
| FPS target | tak terbatas | 30 |
| Draw call (contoh desktop 1280×800) | ±893 | ±278 |
| Triangle (contoh) | ±568 ribu | ±187 ribu |

*(Angka draw call/triangle dari smoke test software renderer; nilainya bisa berbeda di perangkat nyata.)*

---

## 7. Batasan & Pengembangan Lanjutan

- Performa nyata tetap perlu dikonfirmasi di HP Android fisik; lingkungan pengembangan ini tidak memiliki GPU ponsel.
- Mode hemat masih merender ±278 draw call / ±187 ribu triangle. Bila perangkat kelas bawah masih berat, langkah berikutnya:
  - gabungkan geometri statis/dekorasi kecil,
  - turunkan jumlah partikel/triangle model (decimate monstera & credenza),
  - matikan bayangan (CSM) sepenuhnya di profil paling rendah,
  - tambahkan varian video lebih kecil (mis. 480p) dan batasi update layar monitor ke 2 detik.
- Bila pengguna ponsel memilih manual `Tinggi`/`Seimbang`, pipeline berat tetap dapat aktif (sesuai pilihan eksplisit); default `auto` selalu `Hemat`.

---

## 8. Peta File Terkait

| File | Peran |
| --- | --- |
| `src/three/config.ts` | `QualityId`/`QUALITY` (profil hemat), `HEMAT_ASSET_MANIFEST`, label kualitas |
| `src/three/lite.ts` | Flag mode hemat & helper `surfaceMaterial()` |
| `src/three/RoomEngine.ts` | Resolusi kualitas otomatis, applyQuality, bypass pipeline, PMREM lazy, probe terjadwal, debounce resize, FPS cap, adaptive, context loss |
| `src/three/pipeline/DesktopPipeline.ts` | Aktivasi/nonaktivasi pipeline & pembebasan render target |
| `src/three/assetLoader.ts` | Pemilihan manifest hemat & HDR on-demand |
| `src/three/materials.ts`, `src/three/sceneBuilder.ts` | Material ringan & penonaktifan RectAreaLight |
| `src/three/procedural.ts` | Penghapusan blur Canvas2D & pengurangan detail prosedural |
| `src/three/frameVideo.ts` | Pemuatan video lazy di mode hemat |
| `src/components/SettingsPanel.vue`, `src/App.vue` | Opsi "Hemat", label resolved, migrasi setting lama, penanganan context loss |
| `src/style.css` | Penonaktifan `backdrop-filter` di ponsel |
| `scripts/build-hemat-assets.mjs` | Generator aset ringan (`public/assets/hemat/`) |
| `tests/unit/collision.test.ts`, `tests/e2e/room.spec.ts` | Pengujian profil hemat & regresi mobile |
