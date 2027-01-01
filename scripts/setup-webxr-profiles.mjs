// Salin profil controller WebXR terpilih ke public/webxr/profiles agar tidak bergantung CDN.
import { cp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'node_modules', '@webxr-input-profiles', 'assets', 'dist', 'profiles');
const DEST = path.join(ROOT, 'public', 'webxr', 'profiles');
const KEEP = [
  'generic-trigger',
  'generic-trigger-thumbstick',
  'generic-trigger-squeeze-thumbstick',
  'meta-quest-touch-plus',
  'meta-quest-touch-plus-v2',
  'meta-quest-touch-pro',
  'oculus-touch',
  'oculus-touch-v3',
];

const list = JSON.parse(await readFile(path.join(SRC, 'profilesList.json'), 'utf8'));
const selected = {};
for (const id of KEEP) if (list[id]) selected[id] = list[id];
// Sertakan fallback yang dirujuk oleh profil terpilih.
let changed = true;
while (changed) {
  changed = false;
  for (const id of Object.keys(selected)) {
    const dir = path.posix.dirname(selected[id].path);
    try {
      const profile = JSON.parse(await readFile(path.join(SRC, dir, 'profile.json'), 'utf8'));
      for (const fb of profile.fallbackProfileIds ?? []) {
        if (list[fb] && !selected[fb]) { selected[fb] = list[fb]; changed = true; }
      }
    } catch { /* abaikan */ }
  }
}
await rm(DEST, { recursive: true, force: true });
await mkdir(DEST, { recursive: true });
const dirs = new Set(Object.values(selected).map((v) => path.posix.dirname(v.path).split('/')[0]));
for (const dir of dirs) await cp(path.join(SRC, dir), path.join(DEST, dir), { recursive: true });
await writeFile(path.join(DEST, 'profilesList.json'), JSON.stringify(selected, null, 2) + '\n');
console.log('Profil WebXR disalin:', [...dirs].sort().join(', '));
