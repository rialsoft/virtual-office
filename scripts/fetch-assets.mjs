// Unduh aset Poly Haven (CC0), kompilasi ke GLB teroptimasi, dan simpan tekstur/HDRI.
// Jalankan: npm run assets:fetch
import { mkdir, writeFile, rm, stat, unlink } from 'node:fs/promises';
import sharp from 'sharp';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const exec = promisify(execFile);
const ROOT = process.cwd();
const TMP = path.join(ROOT, '.cache', 'polyhaven');
const OUT_MODELS = path.join(ROOT, 'public', 'assets', 'models');
const OUT_TEX = path.join(ROOT, 'public', 'assets', 'textures');
const OUT_HDR = path.join(ROOT, 'public', 'assets', 'hdr');
const UA = { 'User-Agent': 'ruang-kerja-virtual/1.0 (static demo asset fetch)' };

const MODELS = [
  { id: 'modern_arm_chair_01', out: 'armchair.glb', tex: 1024, simplify: true, error: 0.0015, ratio: 0.75 },
  { id: 'modern_ceiling_lamp_01', out: 'ceiling-lamp.glb', tex: 1024, simplify: false },
  { id: 'potted_plant_02', out: 'plant-monstera.glb', tex: 1024, simplify: true, error: 0.003, ratio: 0.42 },
  { id: 'potted_plant_04', out: 'plant-succulent.glb', tex: 1024, simplify: false },
  { id: 'wall_clock', out: 'wall-clock.glb', tex: 512, simplify: false, preserveNodes: true },
  { id: 'modern_wooden_cabinet', out: 'credenza.glb', tex: 1024, simplify: false },
  { id: 'steel_frame_shelves_01', out: 'shelves.glb', tex: 1024, simplify: false },
];

const TEXTURES = [
  { id: 'herringbone_parquet', res: '2k', maps: { diff: 'Diffuse', nor: 'nor_gl', arm: 'arm' } },
  { id: 'beige_wall_001', res: '1k', maps: { diff: 'Diffuse', nor: 'nor_gl', arm: 'arm' } },
  { id: 'white_oak_veneer', res: '1k', maps: { diff: 'Diffuse', nor: 'nor_gl', arm: 'arm' } },
  { id: 'rough_linen', res: '1k', maps: { diff: 'Diffuse', nor: 'nor_gl', arm: 'arm' } },
];

const HDRIS = [
  { id: 'small_empty_room_2', out: 'morning.hdr', res: '1k' },
  { id: 'unfinished_office', out: 'midday.hdr', res: '1k' },
  { id: 'small_empty_room_4', out: 'golden.hdr', res: '1k' },
];

async function getJSON(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

async function download(url, file) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buf);
  return buf.length;
}

async function fetchModel(def) {
  const info = await getJSON(`https://api.polyhaven.com/files/${def.id}`);
  const res = def.res || '1k';
  const entry = info.gltf[res].gltf;
  const dir = path.join(TMP, def.id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, 'textures'), { recursive: true });
  const gltfPath = path.join(dir, `${def.id}.gltf`);
  const gltf = await getJSON(entry.url);
  await writeFile(gltfPath, JSON.stringify(gltf));
  let bytes = 0;
  for (const [rel, val] of Object.entries(entry.include || {})) {
    bytes += await download(val.url, path.join(dir, rel));
  }
  await mkdir(OUT_MODELS, { recursive: true });
  const outPath = path.join(OUT_MODELS, def.out);
  const args = [
    'gltf-transform', 'optimize', gltfPath, outPath,
    '--texture-size', String(def.tex),
    '--texture-compress', 'webp',
    '--compress', 'meshopt',
    '--simplify', String(Boolean(def.simplify)),
    '--simplify-error', String(def.error ?? 0.001),
    '--palette', 'false',
    '--join', String(!def.preserveNodes),
    '--flatten', String(!def.preserveNodes),
    '--instance', String(!def.preserveNodes),
  ];
  if (def.ratio) args.push('--simplify-ratio', String(def.ratio));
  await exec('npx', args, { cwd: ROOT, maxBuffer: 32 * 1024 * 1024 });
  const st = await stat(outPath);
  console.log(`model ${def.id} -> ${def.out} (${(st.size / 1024).toFixed(0)} KB, src ${(bytes / 1024).toFixed(0)} KB)`);
}

async function fetchTexture(def) {
  const info = await getJSON(`https://api.polyhaven.com/files/${def.id}`);
  const dir = path.join(OUT_TEX, def.id);
  await mkdir(dir, { recursive: true });
  for (const [key, mapName] of Object.entries(def.maps)) {
    const node = info[mapName]?.[def.res]?.jpg || info[mapName]?.[def.res]?.png;
    if (!node) { console.warn(`  ! ${def.id} ${mapName} @ ${def.res} tidak tersedia`); continue; }
    const ext = node.url.endsWith('.png') ? 'png' : 'jpg';
    const rawFile = path.join(dir, `${key}.${ext}`);
    await download(node.url, rawFile);
    const webpFile = path.join(dir, `${key}.webp`);
    await sharp(rawFile).webp({ quality: 86 }).toFile(webpFile);
    await unlink(rawFile);
    const size = (await stat(webpFile)).size;
    console.log(`texture ${def.id}/${key}.webp (${(size / 1024).toFixed(0)} KB)`);
  }
}

async function fetchHdri(def) {
  const info = await getJSON(`https://api.polyhaven.com/files/${def.id}`);
  const node = info.hdri?.[def.res]?.hdr;
  if (!node) throw new Error(`HDRI ${def.id} ${def.res} tidak tersedia`);
  await mkdir(OUT_HDR, { recursive: true });
  const size = await download(node.url, path.join(OUT_HDR, def.out));
  console.log(`hdri ${def.id} -> ${def.out} (${(size / 1024).toFixed(0)} KB)`);
}

async function fetchCredits() {
  const ids = [...MODELS.map((m) => m.id), ...TEXTURES.map((t) => t.id), ...HDRIS.map((h) => h.id)];
  const credits = {};
  for (const id of ids) {
    try {
      const info = await getJSON(`https://api.polyhaven.com/info/${id}`);
      credits[id] = { name: info.name, authors: info.authors, licence: 'CC0', source: `https://polyhaven.com/a/${id}` };
    } catch { /* opsional */ }
  }
  await writeFile(path.join(ROOT, 'src', 'data', 'asset-credits.json'), JSON.stringify(credits, null, 2) + '\n');
}

const only = process.argv.slice(2);
const modelFilter = only.find((a) => a.startsWith('model='))?.slice('model='.length);
const run = (name) => !only.length || only.includes(name) || (name === 'models' && Boolean(modelFilter));
if (run('models')) {
  for (const m of MODELS) {
    if (modelFilter && m.id !== modelFilter) continue;
    try { await fetchModel(m); } catch (e) { console.error(`GAGAL model ${m.id}:`, e.message); }
  }
}
if (run('textures')) {
  for (const t of TEXTURES) {
    try { await fetchTexture(t); } catch (e) { console.error(`GAGAL texture ${t.id}:`, e.message); }
  }
}
if (run('hdris')) {
  for (const h of HDRIS) {
    try { await fetchHdri(h); } catch (e) { console.error(`GAGAL hdri ${h.id}:`, e.message); }
  }
}
if (run('credits')) {
  await mkdir(path.join(ROOT, 'src', 'data'), { recursive: true });
  await fetchCredits();
}
