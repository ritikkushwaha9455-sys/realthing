// Downloads the decorative Stitch photos into public/images so the site no longer
// depends on Google Stitch links. Run once on your computer:  npm run images
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const IMAGES = {
  "stitch-cafe-table.jpg": "https://lh3.googleusercontent.com/aida/ALJJyrCPOibXQ04j1nPnmpw7dCucgvpQkNA4G5EVeJoShKJVz58lOpvx-MDSwAmXDSY0lf-HAx8mwfZ1O3v0mte3jgdlqr5l3RHgCgQ95ABHKiywLWeWGUoPnOy08RFM95SvayzoI70T5q-xkqO9Xc4LiH8xpN9cQzHtOUWpYb64yvC5fV01pwh7JEJmI2rXE_AP4rsJVYZXpvPraiwkBLb8wLM4b9P2G_7uwuR7zmYkwDKwwQVEeA",
  "stitch-studio-portrait.jpg": "https://lh3.googleusercontent.com/aida/ALJJyrBvwT2r09vjmI4FKl6Hz6j2MvIguOT9ofHOiIT89FlzZJR-T9ogpR4hm4Cfj9LY24PnHoi2JJAPlbFLeDCMAtdMtgZ1KQ66_Pd0MZvMexFtyxomY1ghloRZtkAXP8QnOXvpfoC0m6RsumIsUsreNiLyYnbpicg24b-Mka1qapxkzY2ZNRf_nn4XXlkd6Cm_f42hygNoTRoGyCu4cFbGqi-QTAbS-eQ07-OZuR5XjXn1L22SPUhnFQ"
};
const DIR = join('public', 'images');

await mkdir(DIR, { recursive: true });
let failures = 0;
for (const [file, url] of Object.entries(IMAGES)) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const type = response.headers.get('content-type') ?? '';
    if (!type.startsWith('image/')) throw new Error(`not an image (${type})`);
    await writeFile(join(DIR, file), Buffer.from(await response.arrayBuffer()));
    console.log(`✓ saved public/images/${file}`);
  } catch (error) {
    failures += 1;
    console.error(`✗ ${file}: ${error.message}. The Stitch link may have expired; add your own photo with this file name.`);
  }
}
if (failures === 0) console.log('\nDone. Commit the new files in public/images so the live site uses them.');
process.exitCode = failures ? 1 : 0;
