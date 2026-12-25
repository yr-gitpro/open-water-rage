import fs from 'node:fs';
import path from 'node:path';

const TEXTURES = [
  'rock_boulder_dry', 'palm_bark', 'coast_sand_02', 'leafy_grass',
  'weathered_planks', 'rough_wood', 'plastered_wall', 'roof_tiles', 'stone_wall',
];

async function download(url, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  fs.writeFileSync(outPath, Buffer.from(await res.arrayBuffer()));
}

async function main() {
  console.log('Downloading 8 CC0 1K photogrammetry PBR texture sets from Poly Haven...');
  for (const slug of TEXTURES) {
    const meta = await (await fetch(`https://api.polyhaven.com/files/${slug}`, { headers: { 'User-Agent': 'OpenWaterRAGE/2.3 (browser game asset cache)' } })).json();
    const pick = (keys) => {
      for (const k of keys) {
        const t = meta[k]?.['1k'] || meta[k]?.['2k'];
        const u = t?.jpg?.url || t?.png?.url;
        if (u) return u;
      }
      return null;
    };
    const diff = pick(['Diffuse', 'diffuse', 'col']);
    const nor = pick(['nor_gl', 'Normal']);
    const rough = pick(['Rough', 'rough']);
    if (diff) await download(diff, `public/polyhaven/textures/${slug}_diff.jpg`);
    if (nor) await download(nor, `public/polyhaven/textures/${slug}_nor.jpg`);
    if (rough) await download(rough, `public/polyhaven/textures/${slug}_rough.jpg`);
    if (slug === 'coast_sand_02') { const disp = pick(['Displacement', 'disp', 'Height']); if (disp) await download(disp, `public/polyhaven/textures/${slug}_disp.png`); }
    console.log(`  ✓ ${slug}`);
  }
  console.log('Done! Cached locally in public/polyhaven/textures/.');
}

main().catch((err) => { console.error(err); process.exit(1); });
