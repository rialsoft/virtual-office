# Panduan: Dari MCP Sculta ke Three.js di Browser

Dokumen ini menjelaskan alur lengkap pembuatan objek 3D **Pendopo Joglo** menggunakan **MCP Sculta**, mulai dari riset bentuk, pemodelan bertahap, validasi, ekspor GLB, hingga penyajian interaktif di browser dengan **Three.js**. Contoh nyata dan berkas yang dirujuk berada di folder:

```text
/home/rial/Documents/projects/sculta-3d/
```

## Ringkasan alur

```text
Ide / referensi bentuk
        │
        ▼
Dekomposisi arsitektur & pilih pola Sculta-Pipe
        │
        ▼
MCP Sculta: tx → inspect → eval (bertahap + pratinjau) → inspect(lint) → export
        │
        ├──► pendopo_joglo.sculta   (sumber parametrik)
        ├──► pendopo_joglo.glb      (model siap web)
        └──► pendopo_joglo.blend    (opsional untuk Blender)
        │
        ▼
Three.js: GLTFLoader + OrbitControls + RoomEnvironment + PMREM + lampu
        │
        ▼
index.html → HTTP server lokal → browser (desktop & mobile)
```

> **Inti praktisnya:** MCP Sculta dipakai untuk **membuat dan memvalidasi model** sampai menghasilkan `.glb`. Three.js hanya **menampilkan** `.glb` tersebut; tidak perlu mengonversi ulang atau memuat file `.sculta` di browser.

---

## 1. Prasyarat

| Kebutuhan | Keterangan |
| --- | --- |
| MCP Sculta | Server MCP dengan tool `sculta.tx`, `sculta.eval`, `sculta.inspect`, `sculta.export` (nama persis mengikuti klien MCP masing-masing, misalnya `mcp__sculta__eval`) |
| Browser modern | WebGL 2 (Chrome, Edge, Firefox, Safari terbaru) |
| Python 3 atau Node.js | Untuk menjalankan server HTTP lokal (`python3 -m http.server` atau `npx serve`) |
| Three.js | Sudah tersedia lokal di `vendor/three/` (r188) pada proyek ini; bisa juga lewat CDN/npm |
| (Opsional) Blender | Untuk render hero Cycles atau pemeriksaan `.blend` |

Output MCP Sculta (pratinjau `.png`, `.glb`, `.blend`, dll.) dapat ditulis ke direktori mana pun yang dapat diakses oleh server MCP — tidak wajib berada di folder `sculta-3d`. Path absolut seperti `/home/rial/Documents/projects/sculta-3d/` pada contoh di dokumen ini hanyalah lokasi proyek contoh; sesuaikan `out`/`path` dengan direktori kerja Anda.

---

## 2. Mengenal tool MCP Sculta

| Tool | Fungsi | Argumen penting |
| --- | --- | --- |
| `sculta.tx` | Snapshot/rollback sesi | `action`: `checkpoint`, `rollback`, `undo`, `reset`; `tag` opsional |
| `sculta.inspect` | Melihat spesifikasi, pola, batas, atau lint | `topic`: `patterns`, `curves`, `deform`, `scene`, `stdlib`, `limits`; `lint: true`; `part` |
| `sculta.eval` | Menjalankan kode Sculta-Pipe, membangun part, merender pratinjau | `code`, `strict`, `scene`, `inline`, `out`, `view`: `iso`/`quad`/`front`/`right`/`back`/`top`/`left`, `size`, `mode` |
| `sculta.export` | Mengekspor scene ke `.glb`, `.blend`, `.step`, `.stl`, `.obj`, `.png`, dll. | `path` atau `paths`, `scene: true`, `view`, `size`, `mode`, `inline` |

Contoh pemanggilan konseptual dari agen/klien MCP:

```js
// 1) Mulai dari scene bersih
sculta.tx({ action: "reset" })

// 2) Baca pola dan batas pemodelan
sculta.inspect({ topic: "patterns" })
sculta.inspect({ topic: "limits" })

// 3) Bangun + pratinjau (isi `code` berupa skrip Sculta-Pipe)
sculta.eval({
  code: `units("m")\nplinth = box(10.44,10.44,0.22,z0=0.0) | ...`,
  strict: false,
  scene: true,
  inline: false,
  out: ["/home/rial/Documents/projects/sculta-3d/_preview.png"],
  view: "iso",
  size: 1200
})

// 4) Cek kesehatan model
sculta.inspect({ lint: true })

// 5) Ekspor akhir
sculta.export({ path: "/home/rial/Documents/projects/sculta-3d/pendopo_joglo.glb", scene: true })
sculta.export({ path: "/home/rial/Documents/projects/sculta-3d/pendopo_joglo.blend", scene: true })
```

Di bawah ini, isi `code` ditulis sebagai blok Sculta-Pipe biasa agar mudah dibaca dan disalin.

### Aturan persisten yang wajib dipahami

| Hal | Perilaku |
| --- | --- |
| `FLOOR = 1.04`, `RING = 3.70`, dll. | Skalar non-`_` bertahan antar panggilan `eval` |
| Part bernama (`plinth = ...`) | Bertahan dan otomatis diekspor bila `scene: true` |
| Instance (`inst(..., name="...")`) | Bertahan; nama instance **harus unik secara global** |
| Nama berawalan `_` | **Lokal untuk satu panggilan eval saja** — variabel maupun part hilang setelah eval selesai |
| `def` / makro | Tidak persisten antar eval; definisikan ulang di eval yang membutuhkannya |
| Boolean/union | `union([...])` menggabungkan banyak mesh; `add`, `cut`, `intersect` untuk operasi boolean |

Jebakan nyata selama pengerjaan:

1. **Part bernama `_fin_base` menghilang** karena diawali `_`. Solusinya: part yang harus bertahan diberi nama tanpa awalan `_` (`fin_base`, `fin_spire`), sedangkan prototipe sementara tetap boleh `_nama` asalkan langsung dipakai `inst()` pada eval yang sama.
2. **Instance dengan `name` sama saling menimpa.** Awalnya kolom luar dan dalam sama-sama memakai `name="umpak"`/`"wood"`, sehingga instance luar hilang tertimpa. Nama akhirnya dibuat unik: `penanggap_umpak`, `penanggap_wood`, `soko_umpak`, `soko_wood`, `dudur_rosette`, `rail_rosette`, `post_lamp_frame`, `hanging_frame`, dan seterusnya.
3. **Urutan transformasi penting.** `box(..., at=(...)) | rot(...)` memutar kotak yang sudah dipindahkan mengelilingi origin. Pola yang benar: rotasi lokal dulu, baru `move`:

   ```sculta
   # Salah — kancing emas terlempar jauh dari panel
   box(0.05,0.03,0.05, at=(0,-0.156,1.58)) | rot(0,45,0)

   # Benar — rotasi di origin, lalu dipindahkan ke panel
   box(0.05,0.03,0.05) | rot(0,45,0) | move(0,-0.156,1.58)
   ```

4. **Tidak ada list repetition `[...] * n`.** Gunakan comprehension: `[(0,0,0) for i in range(5)]`.
5. **Tidak ada blok `for` statement.** Gunakan list comprehension, mis. `[(cx,cy,5.52,r) for (cx,cy) in INNER for r in [0,90,180,-90]]`.
6. **`mirror(x)` tidak selalu sekadar memindahkan cermin.** Pada kasus dinding pipi tangga, `mirror(x)` menghasilkan salinan cermin tambahan dalam part yang sama. Untuk pasangan kiri/kanan dipakai rentang extrude negatif: `extrude2d(profile, -1.80, -1.47, plane="yz")`.

---

## 3. Langkah 1 — Dekomposisi bentuk

Sebelum menulis kode, pecah objek menjadi modul yang punya peran jelas. Untuk Pendopo Joglo:

| Modul | Isi | Material utama |
| --- | --- | --- |
| `pendopo/base` | Plinth, batur, slab atas, relief pita & belah ketupat | `stone_dark`, `stone`, `stone_light` |
| `pendopo/floor` | Subfloor, 15 papan teak 3 warna, bingkai, inlay kuningan | `teak_dark`, `deck_a/b/c`, `brass` |
| `pendopo/stairs` | 6 anak tangga, pipi tangga volute, tiang lampu | `stone_light`, `stone`, `stone_dark`, `brass` |
| `pendopo/columns/penanggap` | 12 kolom tepi: umpak, badan kayu, rangka ukir, kancing emas | `stone_light`, `teak`, `teak_light`, `gold` |
| `pendopo/columns/soko_guru` | 4 kolom utama dengan tumpang bertingkat hingga menembus atap | `stone_light`, `teak`, `teak_light`, `gold` |
| `pendopo/beams` | Blandar, kili, bracket lengkung, dudur ring, rosette | `teak`, `teak_dark`, `teak_light`, `gold` |
| `pendopo/railings` | Railing rendah 5 teluk + 47 baluster bubut | `teak`, `teak_light`, `gold` |
| `pendopo/lighting` | 4 lentera gantung + 2 lentera tiang | `brass`, `lantern_glow` (emissive) |
| `pendopo/roof/lower` | Atap penanggap: bidang melengkung, 29 rusuk, 6 garis, kaso, purlin, fascia, kancing, 4 hip, 4 gajah mungkur | `roof_tile`, `roof_rib`, `roof_course`, `roof_ridge`, `roof_rafter`, `teak_dark`, `teak_light`, `gold` |
| `pendopo/roof/upper` | Atap brunjung: 17 rusuk, 7 garis, kaso, 4 tanduk | idem |
| `pendopo/roof/crown` | Atap mahkota tingkat ketiga: 15 rusuk, 6 garis, 4 tanduk emas | `roof_tile_crown`, `roof_rib`, `roof_course`, `gold` |
| `pendopo/roof/finial` | Drum mustaka, cincin, kelopak lotus, spire, permata | `teak_dark`, `gold`, `brass` |

Panggil spesifikasi pola bawaan Sculta agar kode sesuai gaya yang didukung:

```js
sculta.inspect({ topic: "patterns" })   // decomposed parts, profil, conformal detail
sculta.inspect({ topic: "curves" })     // fillet2d, extrude2d, sweep, sheet, circle2d
sculta.inspect({ topic: "deform" })     // deform, solidify, map_surface, smooth_add/cut
sculta.inspect({ topic: "scene" })      // group, inst, assert, pivot
sculta.inspect({ topic: "limits" })     // batas statement, face, array, macro
```

Pilih pola utama:

- **Silhouette dulu**, detail kemudian: tentukan proporsi atap 3 tingkat, tinggi kolom, dan lebar batur sebelum ornamen.
- **Profil 2D + extrude/fillet** untuk tangga, bracket lengkung, dan panel.
- **`sheet` + grid titik** untuk bidang atap melengkung cekung (bukan `loft` padat) agar bagian bawah atap tetap terbuka.
- **`sweep` + `scales` + `cap="round_tip"`** untuk gajah mungkur dan ridge.
- **`revolve`** untuk umpak, baluster, dan mustaka.
- **`inst`** untuk semua elemen berulang: kolom, papan, baluster, rusuk atap, kancing, rosette, bracket.

---

## 4. Langkah 2 — Satuan, material, dan konvensi

Mulai setiap sesi Sculta dengan satuan yang eksplisit:

```sculta
units("m")
```

Konvensi model Pendopo Joglo:

- **1 unit = 1 meter**, Z-up di Sculta, pusat denah di `(0, 0)`, tanah di `z = 0`.
- Tangga depan berada di sisi **−Y**; setelah ekspor GLB, Sculta mengonversinya ke Y-up sehingga **depan menjadi +Z**.
- Material didefinisikan langsung saat membuat mesh:

```sculta
plinth = box(10.44,10.44,0.22,z0=0.0) | bevel(all,0.045,2) | mat("stone_dark", color=(0.16,0.155,0.145), roughness=0.85) | intent("seated") | group("pendopo/base/plinth")
```

Palet material final (20 entri GLB, 18 nama unik; beberapa varian `gold`/`brass` untuk nilai berbeda):

| Material | Peran |
| --- | --- |
| `stone_dark`, `stone`, `stone_light` | Batur, tangga, umpak, tiang lampu |
| `teak`, `teak_light`, `teak_dark` | Kolom, balok, bracket, railing, rangka atap, drum mustaka |
| `deck_a`, `deck_b`, `deck_c` | Tiga warna papan lantai |
| `roof_tile`, `roof_tile_crown` | Bidang dasar genteng |
| `roof_rib`, `roof_course` | Rusuk vertikal dan garis horizontal genteng |
| `roof_ridge` | Hip ridge dan punggungan atap |
| `roof_rafter` | Kaso dan purlin di bawah atap |
| `gold`, `brass` | Mustaka, rosette, kancing, ujung gajah mungkur, inlay |
| `lantern_glow` | Kaca lentera emissive (`emissive=(1.0, 0.55, 0.18)`) |

Material metalik (`metallic: 0.8`) akan terlihat gelap di Three.js tanpa environment map — ini ditangani di sisi web pada Langkah 8.

---

## 5. Langkah 3 — Membangun bertahap dengan `sculta.eval`

Jangan menulis seluruh bangunan dalam satu eval raksasa. Bangun per modul, pratinjau, perbaiki, lanjut. Berikut potongan kode nyata dari proyek ini.

### 5.1 Reset dan fondasi

```js
sculta.tx({ action: "reset" })
```

```sculta
# Batur tiga lapis
plinth = box(10.44,10.44,0.22,z0=0.0) | bevel(all,0.045,2) | mat("stone_dark", color=(0.16,0.155,0.145), roughness=0.85) | intent("seated") | group("pendopo/base/plinth")
batur = box(9.72,9.72,0.62,z0=0.20) | bevel(all,0.035,2) | mat("stone", color=(0.34,0.32,0.29), roughness=0.82) | intent("seated") | group("pendopo/base/batur")
cap = box(10.02,10.02,0.21,z0=0.81) | bevel(all,0.04,2) | mat("stone_light", color=(0.50,0.47,0.41), roughness=0.78) | intent("seated") | group("pendopo/base/cap")

# Dek papan teak: 15 papan, 3 prototipe warna, 5 instance masing-masing
_pw = 0.576
_pg = 0.016
_px = [-4.432 + _pw/2 + i*(_pw+_pg) for i in range(15)]
_plank = box(_pw,8.864,0.058) | bevel(all,0.012,1)
plank_a = inst(_plank | mat("deck_a", color=(0.35,0.165,0.062), roughness=0.55), at=[(_px[i],0,1.016) for i in range(15) if i % 3 == 0], group="pendopo/floor/planks", name="plank_a")
plank_b = inst(_plank | mat("deck_b", color=(0.43,0.215,0.088), roughness=0.52), at=[(_px[i],0,1.016) for i in range(15) if i % 3 == 1], group="pendopo/floor/planks", name="plank_b")
plank_c = inst(_plank | mat("deck_c", color=(0.285,0.13,0.05), roughness=0.58), at=[(_px[i],0,1.016) for i in range(15) if i % 3 == 2], group="pendopo/floor/planks", name="plank_c")
```

Di eval yang sama, lanjutkan dengan tangga, pipi tangga, dan tiang lampu. Setelah itu render pratinjau:

```js
sculta.eval({
  code: "show = 1",            // tidak mengubah scene; memicu render scene yang ada
  strict: false,
  scene: true,
  inline: false,
  out: ["/home/rial/Documents/projects/sculta-3d/_phase1_iso.png"],
  view: "iso",
  size: 900
})
```

Hasil pratinjau dibaca langsung sebagai gambar, lalu proporsi diperbaiki sebelum lanjut.

### 5.2 Kolom, balok, bracket, railing

Kolom memakai prototipe lokal + `inst` agar 12 kolom tepi cukup menjadi beberapa instance set:

```sculta
# Prototipe kayu kolom penanggap (lokal untuk eval ini)
_ocol_wood_m = union([
  box(0.38,0.38,0.20,z0=0.29) | bevel(all,0.030,1),
  box(0.43,0.43,0.06,z0=0.48) | bevel(all,0.018,1),
  box(0.28,0.28,2.10,z0=0.54) | bevel(vertical,0.026,1),
  box(0.35,0.35,0.08,z0=2.60) | bevel(all,0.018,1),
  box(0.42,0.42,0.16,z0=2.68) | bevel(all,0.020,1),
  box(0.52,0.52,0.14,z0=2.84) | bevel(all,0.020,1)
]) | mat("teak", color=(0.31,0.145,0.055), roughness=0.52) | intent("seated")

# Posisi kolom luar; nama instance harus unik
OUT = [(-3.7,-3.7),(-1.45,-3.7),(1.45,-3.7),(3.7,-3.7),(-3.7,-1.45),(-3.7,1.45),(-3.7,3.7),(-1.45,3.7),(1.45,3.7),(3.7,3.7),(3.7,1.45),(3.7,-1.45)]
penanggap_wood = inst(_ocol_wood_m, at=[(x,y,1.04) for (x,y) in OUT], group="pendopo/columns/penanggap", name="penanggap_wood")
```

Bracket lengkung dibuat dari profil 2D ber-`fillet2d` lalu di-extrude pada bidang `xz`; satu prototipe dipakai ulang untuk 24 bracket penanggap dan 16 bracket soko guru (instance kedua memakai `scale=[(1.28,1.28,1.28) for i in range(len(_ibrs))]`).

```sculta
_brace_prof = [(0.10,0.0),(0.76,0.0),(0.72,-0.07),(0.58,-0.12),(0.42,-0.20),(0.28,-0.31),(0.16,-0.38),(0.10,-0.44)] | fillet2d(0.028, segs=3)
_brace_m = extrude2d(_brace_prof, -0.05, 0.05, plane="xz") | mat("teak_light", color=(0.52,0.30,0.125), roughness=0.48) | intent("seated")
_ibrs = [(cx,cy,5.52,r) for (cx,cy) in [(-1.9,-1.9),(-1.9,1.9),(1.9,-1.9),(1.9,1.9)] for r in [0,90,180,-90]]
inner_braces = inst(_brace_m, at=[(x,y,z) for (x,y,z,r) in _ibrs], rot=[(0,0,r) for (x,y,z,r) in _ibrs], scale=[(1.28,1.28,1.28) for i in range(len(_ibrs))], group="pendopo/beams/brackets", name="soko_brace")
```

### 5.3 Atap melengkung dengan `sheet`

Atap Joglo dibuat dari **bidang tipis melengkung** (bukan piramida padat) supaya bagian dalam pendopo tetap terbuka. Setiap tingkat didefinisikan sebagai daftar `(z, setengah_lebar)`:

```sculta
LOWER_P = [(4.02,5.60),(4.24,5.16),(4.55,4.62),(4.92,4.02),(5.30,3.42),(5.64,2.86),(5.92,2.46),(6.06,2.26)]

def fbase(prof, t, n) = sheet([[( -hw + 2*hw*j/n, -hw, z) for j in range(n+1)] for (z,hw) in prof], t=t)
def frot4(proto, group, name) = inst(proto, at=[(0,0,0),(0,0,0),(0,0,0),(0,0,0)], rot=[(0,0,0),(0,0,90),(0,0,180),(0,0,270)], group=group, name=name)

_lo_base = fbase(LOWER_P, 0.085, 8) | mat("roof_tile", color=(0.44,0.165,0.075), roughness=0.78) | smooth(32) | intent("seated")
lower_base = frot4(_lo_base, "pendopo/roof/lower", "lower_base")
```

Bidang depan dibuat di `y = -hw`, lalu `frot4` memutar prototipe 0°, 90°, 180°, 270° mengelilingi sumbu Z sehingga terbentuk empat sisi atap. Pola yang sama dipakai untuk:

- **Rusuk genteng** (`fribs`): 29 strip vertikal untuk atap bawah, 17 untuk brunjung, 15 untuk mahkota; masing-masing strip adalah `sheet` sempit yang mengikuti profil.
- **Garis pertemuan genteng** (`fcourses`): tabung tipis melintang pada setiap level antara.
- **Kaso & purlin** (`frafters`, `fpurlins`): strip teak di bawah permukaan atap, terlihat dari dalam pendopo.
- **Fascia & kancing emas**: balok kayu gelap di tepi eave dengan belah ketupat emas.

### 5.4 Gajah mungkur dan mustaka

Tanduk sudut memakai `sweep` dengan pengecilan bertahap dan ujung membulat:

```sculta
_lo_horn_path = [(5.53,-5.53,4.12),(5.96,-5.96,4.15),(6.28,-6.28,4.31),(6.47,-6.47,4.65),(6.55,-6.55,5.04)]
_lo_horn = sweep(circle2d(0.115,segs=14), _lo_horn_path, scales=[1.12,1.06,0.90,0.62,0.24], cap="round_tip") | mat("teak_light", color=(0.52,0.30,0.125), roughness=0.48) | smooth(38) | intent("seated")
lower_horns = frot4(_lo_horn, "pendopo/roof/lower", "lower_horns")
```

Mustaka di puncak adalah gabungan `revolve` (drum kayu, cincin, spire emas), torus, kelopak `ellipsoid`, dan bola puncak:

```sculta
fin_spire = union([
  revolve([(0,10.38),(0.28,10.38),(0.34,10.44),(0.36,10.56),(0.32,10.66),(0.30,10.72),(0.38,10.78),(0.42,10.88),(0.40,10.99),(0.33,11.08),(0.25,11.15),(0.19,11.22),(0.16,11.30),(0.13,11.40),(0.095,11.52),(0.065,11.64),(0.035,11.76),(0,11.86)], segs=64),
  torus(0.405,0.024,segs=48,rings=10) | move(0,0,10.885),
  torus(0.325,0.022,segs=48,rings=10) | move(0,0,11.085)
] + _petals) | mat("gold", color=(0.90,0.66,0.25), metallic=0.85, roughness=0.26) | smooth(36) | intent("seated") | group("pendopo/roof/finial/spire")
```

Urutan pembangunan lengkap yang dipakai:

1. Batur, dek, tangga, tiang lampu → pratinjau iso.
2. Kolom, balok, bracket, railing, lentera → perbaiki tabrakan nama instance → pratinjau.
3. Atap penanggap → pratinjau.
4. Atap brunjung, mahkota, mustaka → pratinjau.
5. Perbesar mahkota (basis 2,04 m) → pratinjau ulang.
6. Rapikan lint, tambah `intent`, ekspor.

---

## 6. Langkah 4 — Pratinjau, kritik visual, dan iterasi

### Pratinjau dari MCP

`sculta.eval` dan `sculta.export` dapat merender langsung PNG:

```js
sculta.eval({
  code: "show = 1",
  strict: false,
  scene: true,
  inline: false,
  out: ["/home/rial/Documents/projects/sculta-3d/_quad.png"],
  view: "quad",     // depan, kanan, atas, iso dalam satu lembar
  size: 1600
})
```

Gunakan `inline: false` lalu buka berkas PNG hasilnya agar tidak memenuhi konteks dengan data gambar berulang.

### Kritik visual yang dilakukan pada Pendopo Joglo

- **Batur terlalu polos** → tambah pita dan relief belah ketupat.
- **Atap tingkat ketiga terlalu kecil** → perlebar mahkota dari 1,76 m menjadi 2,04 m dan turunkan eave-nya agar menempel di brunjung.
- **Kancing emas tersebar di lantai** → ternyata `at=... | rot(...)` memutar terhadap origin; diperbaiki menjadi `rot | move`.
- **Dinding pipi tangga ganda** → ganti `mirror(x)` dengan extrude rentang x negatif.
- **Atap tampak seperti piramida padat** → gunakan `sheet` sehingga ruang dalam dan kaso terlihat.

### Kamera kustom via CLI

Untuk sudut pandang khusus, CLI `sculta render` menerima berkas kamera JSON:

```json
{
  "eye": [25.8, -38.2, 17.3],
  "target": [0.0, -0.45, 5.05],
  "up": [0, 0, 1],
  "width": 1400,
  "height": 1400,
  "fov_y_degrees": 34
}
```

```bash
sculta render --scene --camera kamera.json --out kustom.png pendopo_joglo.sculta
```

Catatan: `--camera` sudah membawa `width`/`height`; jangan gabungkan dengan `--size`/`--view` karena CLI akan menolak kombinasi tersebut.

---

## 7. Langkah 5 — Validasi, lint, dan ekspor

### 7.1 Lint dan kesehatan mesh

```js
sculta.inspect({ lint: true })
```

Yang diperiksa antara lain:

- **Watertight** (`WT=ok`), normal manufaktur (`NM=0`), dan boundary (`B=0`) untuk setiap part.
- **Part intersection**: kontak yang disengaja ditandai `intent("seated")` agar menjadi `INFO`, bukan `WARN`.
- **Thin wall / extreme aspect**: elemen tipis yang disengaja ditandai `intent("display")` (menutup temuan thin wall sekaligus extreme aspect) atau `intent("sheet")` (hanya thin wall).
- **Grazing gap**: celah mikro yang disengaja dapat ditandai `intent("reveal")`, atau lebih baik diatasi dengan membuat geometri benar-benar overlap.
- **Floating shell**: beberapa shell terpisah dalam satu part/prototipe. Ini tidak bisa ditekan oleh `intent`; solusinya memisahkan shell menjadi part/instance terpisah bila ingin nol warning.

Hasil akhir proyek ini dari sumber `pendopo_joglo.sculta`:

```text
5  INFO  EXTREME_ASPECT
1097 INFO PART_INTERSECTION
13 INFO  THIN_WALL
20 WARN  FLOATING_SHELL   (prototipe gabungan multi-detail yang disengaja)
0 error
```

Seluruh 18 part utama `WT=ok`, `NM=0`, `B=0`.

### 7.2 Ekspor GLB dan BLEND

```js
sculta.export({ path: "/home/rial/Documents/projects/sculta-3d/pendopo_joglo.glb", scene: true })
sculta.export({ path: "/home/rial/Documents/projects/sculta-3d/pendopo_joglo.blend", scene: true })
sculta.export({ path: "/home/rial/Documents/projects/sculta-3d/pendopo_joglo_sculta.png", scene: true, view: "iso", size: 1500, mode: "shaded", inline: false })
sculta.export({ path: "/home/rial/Documents/projects/sculta-3d/pendopo_joglo_quad.png", scene: true, view: "quad", size: 1600, mode: "shaded", inline: false })
```

**Wajib `scene: true`.** Tanpa itu, Sculta hanya mengekspor part terakhir yang diubah.

### 7.3 Simpan sumber dan verifikasi ulang via CLI

Simpan seluruh kode ke `pendopo_joglo.sculta`, lalu verifikasi bahwa sumber tersebut mereproduksi model yang sama:

```bash
cd /home/rial/Documents/projects/sculta-3d
sculta eval --scene --critique --out _cek.glb pendopo_joglo.sculta
```

Angka yang diperoleh dari ekspor final:

| Metrik | Nilai |
| --- | --- |
| Part utama | 18 |
| Instance | 415 dari 65 prototipe |
| Mesh unik di GLB | 73 |
| Node mesh (setelah instancing) | 433 |
| Total segitiga (dengan instance) | 414.996 |
| Segitiga unik | 39.060 |
| Material GLB | 20 entri (18 nama unik) |
| Ukuran GLB | ± 1,6 MB |
| Bounding box | x ±6,67 m; y 0–12,18 m; z −6,67…7,14 m (Y-up) |

---

## 8. Langkah 6 — Memahami GLB sebelum masuk ke Three.js

Sculta sudah menulis konversi sumbu dan metadata di GLB:

```json
{
  "asset": {
    "version": "2.0",
    "generator": "sculta-core 0.6.0",
    "extras": { "sculta_unit": "m", "sculta_version": "0.6.0", "sculta_yup": true }
  }
}
```

Konsekuensi untuk Three.js:

- **1 unit = 1 meter**; tidak perlu scaling.
- **+Y = atas**.
- **Tangga depan menghadap +Z**; `+X` = kanan.
- Root node bernama `pendopo` dengan 8 child grup (`base`, `stairs`, `beams`, `roof`, `floor`, `railings`, `columns`, `lighting`).
- GLB sudah membawa material PBR, emissive `lantern_glow`, dan deduplikasi mesh; tidak ada animasi.
- Node yang tidak terlihat di render (halaman bundar, lampu, kamera) **tidak ada di GLB** — itu hanya dekorasi sisi web/render.

---

## 9. Langkah 7 — Menyiapkan Three.js

### Opsi A — Viewer siap pakai di proyek ini

Berkas `index.html` sudah lengkap dan memakai Three.js lokal di `vendor/three/`. Jalankan:

```bash
cd /home/rial/Documents/projects/sculta-3d
python3 -m http.server 8080
# buka http://localhost:8080
```

Fitur di `index.html`:

- Memuat `./pendopo_joglo.glb` via `GLTFLoader`.
- `OrbitControls` dengan damping, batas polar angle, zoom, dan pan.
- `RoomEnvironment` + `PMREMGenerator` untuk pencahayaan IBL material logam.
- Bayangan statis: `shadowMap.autoUpdate = false` lalu `needsUpdate = true` sekali setelah model siap (hemat karena objek tidak bergerak).
- Auto-fit kamera dari `Box3` dengan ruang aman untuk toolbar bawah; responsif di desktop dan ponsel.
- UI: judul, ringkasan dimensi, tombol **Putar otomatis** (`R`), **Reset kamera** (`0`/`Home`), **Layar penuh** (`F`), overlay loading/error.
- Halaman bundar, cincin kuningan, rumput, lampu, dan bayangan adalah **render-only**; tidak mengubah isi GLB.

### Opsi B — Menyiapkan Three.js lokal dari nol

Jika ingin merakit viewer sendiri, Three.js r188 dapat diunduh ke folder `vendor/` tanpa CDN saat runtime:

```bash
cd /home/rial/Documents/projects/sculta-3d
mkdir -p vendor/three/addons/{controls,loaders,utils,environments}
base="https://cdn.jsdelivr.net/npm/three@0.188.0"

curl -fsSL "$base/build/three.module.min.js"              -o vendor/three/three.module.min.js
curl -fsSL "$base/build/three.core.js"                    -o vendor/three/three.core.js
curl -fsSL "$base/examples/jsm/controls/OrbitControls.js" -o vendor/three/addons/controls/OrbitControls.js
curl -fsSL "$base/examples/jsm/loaders/GLTFLoader.js"     -o vendor/three/addons/loaders/GLTFLoader.js
curl -fsSL "$base/examples/jsm/utils/BufferGeometryUtils.js" -o vendor/three/addons/utils/BufferGeometryUtils.js
curl -fsSL "$base/examples/jsm/utils/SkeletonUtils.js"    -o vendor/three/addons/utils/SkeletonUtils.js
curl -fsSL "$base/examples/jsm/environments/RoomEnvironment.js" -o vendor/three/addons/environments/RoomEnvironment.js
curl -fsSL "$base/LICENSE"                                -o vendor/three/LICENSE
```

Mengapa file-file itu penting di r188:

- `three.module.min.js` mengimpor `./three.core.js`; jika `three.core.js` tidak ada, halaman blank dengan 404.
- `GLTFLoader.js` mengimpor `../utils/BufferGeometryUtils.js` **dan** `../utils/SkeletonUtils.js`.
- `RoomEnvironment.js` dibutuhkan untuk environment map.

Import map di `index.html`:

```html
<script type="importmap">
{
  "imports": {
    "three": "./vendor/three/three.module.min.js",
    "three/addons/": "./vendor/three/addons/"
  }
}
</script>
```

Jika memakai CDN atau npm, ganti import map dengan CDN versi yang sama, atau `npm install three` dan pakai bundler (Vite/React/Vue/Next.js).

---

## 10. Langkah 8 — Kode inti viewer Three.js

Berikut versi ringkas yang bisa dijadikan titik awal. Viewer produksi lengkap ada di `index.html`.

```html
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pendopo Joglo — Three.js</title>
  <style>
    html, body { margin: 0; height: 100%; overflow: hidden; background: #dbe2df; }
    canvas { display: block; }
  </style>
  <script type="importmap">
  {
    "imports": {
      "three": "./vendor/three/three.module.min.js",
      "three/addons/": "./vendor/three/addons/"
    }
  }
  </script>
</head>
<body>
  <script type="module">
    import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;       // r188: PCFSoftShadowMap sudah dihapus
    renderer.shadowMap.autoUpdate = false;               // bayangan statis, hemat frame
    renderer.shadowMap.needsUpdate = true;
    document.body.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbe2df);
    scene.fog = new THREE.Fog(0xdbe2df, 62, 210);

    // IBL untuk material metalik (gold/brass)
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 600);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.488;           // jangan menembus lantai
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.85;

    // Lampu
    scene.add(new THREE.HemisphereLight(0xdce9ff, 0x6f5a43, 0.9));
    const sun = new THREE.DirectionalLight(0xffdfbc, 3.35);
    sun.position.set(-14, 25, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -11.5, right: 11.5, top: 12.5, bottom: -12.5, near: 1, far: 70 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.035;
    scene.add(sun, sun.target);

    const fill = new THREE.DirectionalLight(0xbcd3ff, 0.65);
    fill.position.set(14, 9, -10);
    scene.add(fill);

    // Halaman bundar render-only
    const court = new THREE.Mesh(
      new THREE.CylinderGeometry(11.4, 11.4, 0.06, 128),
      new THREE.MeshStandardMaterial({ color: 0x958b7b, roughness: 0.86 })
    );
    court.position.y = -0.032;
    court.receiveShadow = true;
    scene.add(court);

    // Muat GLB
    const loader = new GLTFLoader();
    loader.load('./pendopo_joglo.glb', (gltf) => {
      const model = gltf.scene;
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m && m.name && m.name.startsWith('lantern_glow')) {
            m.emissiveIntensity = 3.2;
            m.toneMapped = false;
          }
        }
      });
      scene.add(model);
      fitModel(model);
      renderer.shadowMap.needsUpdate = true;
    }, undefined, console.error);

    // Auto-fit kamera (Box3) — arah kamera dari kanan-depan-atas
    function fitModel(model) {
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxSize = Math.max(size.x, size.y, size.z);

      const halfFov = THREE.MathUtils.degToRad(camera.fov * 0.5);
      const fitV = maxSize / (2 * Math.tan(halfFov));
      const fitH = fitV / camera.aspect;
      const distance = 1.5 * Math.max(fitV, fitH);

      const dir = new THREE.Vector3(1, 0.55, 1.15).normalize();  // +Z = depan
      const look = center.clone().add(new THREE.Vector3(0, -0.45, 0));

      controls.target.copy(look);
      camera.position.copy(look).addScaledVector(dir, distance);
      camera.near = Math.max(0.05, distance / 200);
      camera.far = distance * 60;
      camera.updateProjectionMatrix();
      controls.minDistance = 2.5;
      controls.maxDistance = distance * 3.2;
      controls.update();

      sun.target.position.copy(center);
      sun.position.copy(center).add(new THREE.Vector3(-14, 25, 13));
      sun.target.updateMatrixWorld();
    }

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });
  </script>
</body>
</html>
```

Poin penting yang sudah teruji di proyek ini:

| Topik | Detail |
| --- | --- |
| Orientasi | `+Y` atas, `+Z` depan tangga, `+X` kanan |
| Fit kamera | `Box3.setFromObject` → ukuran & pusat → `distance = faktor × max(fitV, fitH)`; faktor 1,5 memberi ruang untuk toolbar bawah. Untuk pengalaman produksi, `lookAt` sedikit di bawah pusat (`-0.45 m`) agar bangunan naik di layar |
| Deprecated r188 | `THREE.Clock` → gunakan `THREE.Timer` atau `performance.now()`; `PCFSoftShadowMap` dihapus → gunakan `THREE.PCFShadowMap` |
| Emissive | `material.name.startsWith('lantern_glow')` → `emissiveIntensity = 3.2`, `toneMapped = false` |
| Bayangan | Karena model diam, `shadowMap.autoUpdate = false` dan set `needsUpdate = true` setelah model siap. Jika kamera/objek bergerak, set `needsUpdate` lagi atau aktifkan `autoUpdate` |
| Warna | `outputColorSpace` default `SRGBColorSpace`; `ACESFilmicToneMapping` dengan exposure ±1.0 memberi tampilan hangat |

---

## 11. Langkah 9 — Menjalankan dan menguji di browser

### Menjalankan server

```bash
cd /home/rial/Documents/projects/sculta-3d
python3 -m http.server 8080
```

Buka `http://localhost:8080`.

> **Jangan buka `index.html` lewat `file://`.** Modul ES dan fetch GLB diblokir oleh kebijakan CORS browser. `index.html` sudah menyisipkan skrip peringatan yang menampilkan petunjuk server lokal bila dibuka lewat `file://`.

Alternatif server:

```bash
npx serve . -l 8080
# atau
php -S localhost:8080
```

### Checklist pengujian manual

- [ ] Overlay loading hilang dan model tampil utuh (finial hingga tangga).
- [ ] Drag memutar kamera; scroll/pinch zoom; drag kanan menggeser.
- [ ] Tombol **Putar otomatis**, **Reset kamera**, dan **Layar penuh** bekerja.
- [ ] Shortcut `R`, `0`/`Home`, `F` bekerja.
- [ ] Resize jendela tidak memotong model atau membuat kanvas buram.
- [ ] Tidak ada error di console; tidak ada request 404 (cek `vendor/three/...`).
- [ ] Emas/brass tampak mengkilap (environment map aktif), lentera menyala.
- [ ] Tampilan mobile 390×844: judul tidak menutupi model, dock ikon tetap di bawah.

Pengujian otomatis yang dipakai untuk viewer ini: Playwright (Chromium headless, WebGL SwiftShader) pada viewport 1440×900, 1920×1080, dan 390×844. Hasil: overlay hilang, kanvas WebGL 2 aktif, tombol/shortcut merespons, tidak ada error console.

---

## 12. Langkah 10 — Optimasi dan deploy

### Performa

- **Jumlah draw call**: 433 node mesh setelah instancing. Di desktop lancar; untuk ponsel kelas bawah pertimbangkan versi GLB yang lebih ringan (kurangi jumlah rusuk atap/baluster atau gunakan `decimate` di Sculta/Blender).
- **Ukuran unduhan** sudah kecil (±1,6 MB) karena Sculta menduplikasi mesh yang identik. Aktifkan **gzip/brotli** di server untuk hasil lebih kecil lagi.
- **Pixel ratio** dibatasi `Math.min(window.devicePixelRatio, 2)`; bisa diturunkan ke 1,5 untuk mobile.
- **Shadow map**: 2048 untuk desktop, 1024 atau matikan bayangan untuk mobile.
- **Bayangan statis**: `autoUpdate = false` sangat membantu karena 433 mesh tidak perlu dirender ulang ke shadow map setiap frame.
- **Kompresi geometri** (opsional): `gltf-transform` dengan Draco/Meshopt jika ingin file lebih kecil, tetapi dengan 1,6 MB biasanya belum perlu.

### Deploy statis

Salin struktur berikut ke hosting statis (Netlify, Vercel, GitHub Pages, Nginx, S3 + CloudFront):

```text
index.html
pendopo_joglo.glb
vendor/three/...
```

Tidak ada backend, database, atau build step. Untuk Nginx, pastikan `.glb` dilayani sebagai `model/gltf-binary`:

```nginx
types { model/gltf-binary glb; }
gzip on;
gzip_types model/gltf-binary application/javascript text/css;
```

Jika hosting mendukung CDN, letakkan `pendopo_joglo.glb` di path yang mudah di-cache; `index.html` bisa memakai URL absolut ke model tersebut.

### Integrasi ke framework

Untuk React/Vue/Next.js/Vite:

1. `npm install three`
2. Letakkan GLB di `public/models/pendopo_joglo.glb`.
3. Impor `three`, `OrbitControls`, `GLTFLoader`, `RoomEnvironment` dari paket `three` dan `three/addons/...` (tanpa import map).
4. Pindahkan logika `init`, `loadModel`, `fitModel`, dan `animate` ke dalam lifecycle komponen (`useEffect` di React), lalu bersihkan renderer, kontrol, dan event listener saat unmount.

---

## 13. Troubleshooting

| Gejala | Penyebab umum | Solusi |
| --- | --- | --- |
| Halaman blank, overlay tidak hilang | `three.core.js` atau addon tidak ditemukan (404) | Periksa import map dan struktur `vendor/three/`; lihat tab Network |
| `Gagal memuat GLB` / CORS | Dibuka via `file://` atau path GLB salah | Jalankan HTTP server; pastikan `pendopo_joglo.glb` satu folder dengan `index.html` |
| Emas/kuningan terlihat gelap | Tidak ada environment map | Pastikan `scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture` |
| Model terpotong di bawah | Faktor fit terlalu kecil atau tertutup toolbar | Perbesar faktor fit (1,5) dan geser `lookAt` sedikit ke bawah |
| Model terlihat sangat kecil di portrait | Fit hanya memakai FOV vertikal | Sertakan `fitH = fitV / camera.aspect` |
| Peringatan `THREE.Clock deprecated` | Three.js r188 | Gunakan `THREE.Timer` atau `performance.now()` |
| Peringatan `PCFSoftShadowMap has been removed` | Three.js r188 | Gunakan `THREE.PCFShadowMap` |
| Kancing/ornamen tersebar di lantai | `at=...` sebelum `rot(...)` | Lakukan `rot` di origin lalu `move` |
| Instance kolom hilang | Dua `inst()` memakai `name` sama | Buat nama instance unik |
| Part hilang setelah eval | Nama part diawali `_` | Ganti nama part utama tanpa awalan `_` |
| Lint `GRAZING_GAP` | Celah mikro antar-part | Overlap-kan geometri atau tandai `intent("reveal")` |
| Lint `FLOATING_SHELL` | Prototipe gabungan banyak detail terpisah | Pisahkan menjadi instance terpisah bila ingin nol warning, atau terima sebagai bagian desain |

---

## 14. Peta berkas proyek

| Berkas | Fungsi |
| --- | --- |
| `pendopo_joglo.sculta` | Sumber parametrik utama (dibuat dengan MCP Sculta) |
| `pendopo_joglo.glb` | Hasil ekspor untuk Three.js |
| `pendopo_joglo.blend` | Ekspor Blender (hierarki + material) |
| `index.html` | Viewer Three.js produksi (lengkap dengan UI dan loading) |
| `vendor/three/` | Three.js r188 lokal + addon |
| `pendopo_joglo.png` | Render hero Blender Cycles (dari GLB) |
| `pendopo_joglo_sculta.png` | Render iso Sculta |
| `pendopo_joglo_quad.png` | Lembar 4 tampilan Sculta |
| `pendopo_joglo_render.py` | Skrip render hero Blender |
| `README.md` | Ringkasan proyek |
| `PANDUAN_MCP_SCULTA_KE_THREEJS.md` | Dokumen panduan ini |

---

## 15. Perintah reproduksi cepat

```bash
cd /home/rial/Documents/projects/sculta-3d

# 1. Verifikasi sumber Sculta (opsional, butuh CLI sculta)
sculta eval --scene --critique --out _cek.glb pendopo_joglo.sculta

# 2. Jalankan viewer web
python3 -m http.server 8080
# buka http://localhost:8080

# 3. Render ulang hero Blender (opsional)
blender -b -P pendopo_joglo_render.py
```

Untuk membuat ulang model dari nol dengan MCP Sculta: mulai dari `sculta.tx({ action: "reset" })`, panggil `sculta.inspect({ topic: "patterns" })`, lalu jalankan blok-blok dari `pendopo_joglo.sculta` secara bertahap menggunakan `sculta.eval` (dengan `out` pratinjau ke direktori mana pun yang Anda inginkan), akhiri dengan `sculta.inspect({ lint: true })` dan `sculta.export({ path: ".../pendopo_joglo.glb", scene: true })`.

---

## 16. Referensi

- Spesifikasi Sculta-Pipe langsung dari MCP: `sculta.inspect({ topic: "patterns" | "curves" | "deform" | "scene" | "stdlib" | "limits" })`, atau CLI `sculta spec --topic patterns`.
- Three.js documentation: <https://threejs.org/docs/>
- GLTFLoader: <https://threejs.org/docs/#examples/en/loaders/GLTFLoader>
- OrbitControls: <https://threejs.org/docs/#examples/en/controls/OrbitControls>
- RoomEnvironment: <https://threejs.org/docs/#examples/en/environments/RoomEnvironment>
- PMREMGenerator: <https://threejs.org/docs/#api/en/extras/PMREMGenerator>
