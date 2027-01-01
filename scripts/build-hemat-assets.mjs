/**
 * Membuat varian aset ringan untuk mode "hemat":
 *  - tekstur PBR: parket 2048 → 1024, set lain 1024 → 512 (WebP)
 *  - model GLB: tekstur tertanam diperkecil ke 512 (WebP) agar memori GPU ponsel kecil
 *
 * Jalankan: npm run assets:hemat
 */
import { mkdir, readdir, copyFile } from 'node:fs/promises';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const outRoot = join(pub, 'assets', 'hemat');

async function buildTextures() {
  const sets = [
    { name: 'herringbone_parquet', size: 1024 },
    { name: 'beige_wall_001', size: 512 },
    { name: 'white_oak_veneer', size: 512 },
    { name: 'rough_linen', size: 512 },
  ];
  for (const set of sets) {
    const srcDir = join(pub, 'assets', 'textures', set.name);
    const dstDir = join(outRoot, 'textures', set.name);
    await mkdir(dstDir, { recursive: true });
    const files = (await readdir(srcDir)).filter((f) => f.endsWith('.webp'));
    for (const file of files) {
      await sharp(join(srcDir, file))
        .resize(set.size, set.size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(join(dstDir, file));
    }
    console.log(`[hemat] tekstur ${set.name} → ${set.size}px (${files.length} file)`);
  }
}

async function buildModels() {
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    });
  const srcDir = join(pub, 'assets', 'models');
  const dstDir = join(outRoot, 'models');
  await mkdir(dstDir, { recursive: true });
  const files = (await readdir(srcDir)).filter((f) => f.endsWith('.glb'));
  for (const file of files) {
    const src = join(srcDir, file);
    const dst = join(dstDir, file);
    try {
      const doc = await io.read(src);
      const textures = doc.getRoot().listTextures();
      if (textures.length === 0) {
        await copyFile(src, dst);
        console.log(`[hemat] model ${file} tanpa tekstur → disalin`);
        continue;
      }
      await doc.transform(
        textureCompress({
          encoder: sharp,
          targetFormat: 'webp',
          resize: [512, 512],
          quality: 80,
        }),
      );
      await io.write(dst, doc);
      console.log(`[hemat] model ${file} → tekstur 512 (${textures.length} tekstur)`);
    } catch (err) {
      console.warn(`[hemat] gagal memproses ${file}, menyalin apa adanya:`, err?.message ?? err);
      await copyFile(src, dst);
    }
  }
}

await buildTextures();
await buildModels();
console.log(`[hemat] selesai → ${outRoot}`);
