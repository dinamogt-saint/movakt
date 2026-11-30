// Builds responsive copies of photos/*.jpg into public/img (webp + jpg per width, metadata stripped).
// Run after adding or replacing a photo: `node scripts/photos.mjs`. Outputs are committed.
// shortcut: uses sharp that Astro already installs; add it to devDependencies if Astro ever drops it.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const widths = {
  hero: [480, 800, 1200],
  about: [400, 853],
  'lesson-1': [640, 1206],
  'lesson-2': [640, 1206],
  'lesson-3': [640, 1206],
};

mkdirSync('public/img', { recursive: true });
for (const [name, list] of Object.entries(widths)) {
  for (const w of list) {
    const img = sharp(`photos/${name}.jpg`).rotate().resize({ width: w, withoutEnlargement: true });
    await img.clone().webp({ quality: 80 }).toFile(`public/img/${name}-${w}.webp`);
    await img.clone().jpeg({ quality: 82, mozjpeg: true }).toFile(`public/img/${name}-${w}.jpg`);
  }
  console.log(name, list.join(', '));
}
