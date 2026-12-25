import * as THREE from 'three';

const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');

/**
 * Curated CC0 (Public Domain) Real Photogrammetry PBR Textures from Poly Haven (polyhaven.com).
 * Sand loads at crisp 2K with a real Displacement/Height map for Parallax Occlusion Mapping (POM)!
 */
export const PH_TEXTURES = {
  // Custom-baked 1024x1024 fine granular sand, tilted shale rock & silver ringed palm bark stay crisp by default;
  // optional custom drop-ins in public/textures/sand_hr/ still override sand automatically!
  sand:    { slug: null,               repeat: [1, 1],     res: '2k', wantDisp: true, localOnly: true },
  grass:   { slug: 'leafy_grass',      repeat: [1, 1],     res: '1k' },
  wood:    { slug: 'weathered_planks', repeat: [1, 1],     res: '1k' },
  plaster: { slug: 'plastered_wall',   repeat: [1, 1],     res: '1k' },
  terra:   { slug: 'roof_tiles',       repeat: [1, 1],     res: '1k' },
  stone:   { slug: 'stone_wall',       repeat: [1, 1],     res: '1k' },
  timber:  { slug: 'rough_wood',       repeat: [1.5, 1.5], res: '1k' },
};

function loadImgTex(url, { srgb = true, rx = 1, ry = 1 } = {}) {
  return new Promise((resolve, reject) => {
    texLoader.load(
      url,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        if (rx !== 1 || ry !== 1) t.repeat.set(rx, ry);
        t.needsUpdate = true;
        resolve(t);
      },
      undefined,
      reject
    );
  });
}

async function headImage(url) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok && (r.headers.get('content-type') || '').startsWith('image/');
  } catch (_) {
    return false;
  }
}

async function fetchJson(url) {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function pickMapUrl(filesJson, keys, res = '1k') {
  for (const k of keys) {
    const entry = filesJson && filesJson[k];
    if (!entry) continue;
    const tier = entry[res] || entry['2k'] || entry['1k'];
    if (!tier) continue;
    const fmt = tier.jpg || tier.png;
    if (fmt && fmt.url) return fmt.url;
  }
  return null;
}

async function fetchPolyHavenTextureSet(key, cfg) {
  const { slug, repeat = [1, 1], res = '1k', wantDisp = false } = cfg;
  let diffUrl = null, norUrl = null, roughUrl = null, dispUrl = null;

  // 1. Optional custom drop-in high-res sand folder: public/textures/sand_hr/{color,normal,roughness,displacement}.{jpg,png,webp}
  if (key === 'sand') {
    for (const ext of ['jpg', 'png', 'webp']) {
      if (await headImage(`./textures/sand_hr/color.${ext}`)) {
        diffUrl = `./textures/sand_hr/color.${ext}`;
        if (await headImage(`./textures/sand_hr/normal.${ext}`)) norUrl = `./textures/sand_hr/normal.${ext}`;
        if (await headImage(`./textures/sand_hr/roughness.${ext}`)) roughUrl = `./textures/sand_hr/roughness.${ext}`;
        if (await headImage(`./textures/sand_hr/displacement.${ext}`)) dispUrl = `./textures/sand_hr/displacement.${ext}`;
        break;
      }
    }
  }

  if (cfg.localOnly && !diffUrl) return { slug, diff: null, nor: null, rough: null, disp: null };

  // 2. Local pre-downloaded cache (`npm run fetch-assets`)
  if (!diffUrl) {
    const localDiff = `./polyhaven/textures/${slug}_diff.jpg`;
    if (await headImage(localDiff)) {
      diffUrl = localDiff;
      norUrl = `./polyhaven/textures/${slug}_nor.jpg`;
      roughUrl = `./polyhaven/textures/${slug}_rough.jpg`;
      if (wantDisp && await headImage(`./polyhaven/textures/${slug}_disp.png`)) {
        dispUrl = `./polyhaven/textures/${slug}_disp.png`;
      }
    }
  }

  // 3. Live Poly Haven CC0 API
  if (!diffUrl) {
    const meta = await fetchJson(`https://api.polyhaven.com/files/${slug}`);
    diffUrl = pickMapUrl(meta, ['Diffuse', 'diffuse', 'col'], res);
    norUrl = pickMapUrl(meta, ['nor_gl', 'Normal'], res);
    roughUrl = pickMapUrl(meta, ['Rough', 'rough'], res);
    if (wantDisp) dispUrl = pickMapUrl(meta, ['Displacement', 'disp', 'Height'], '1k');
  }

  const [rx, ry] = repeat;
  const [diff, nor, rough, disp] = await Promise.all([
    diffUrl ? loadImgTex(diffUrl, { srgb: true, rx, ry }).catch(() => null) : null,
    norUrl ? loadImgTex(norUrl, { srgb: false, rx, ry }).catch(() => null) : null,
    roughUrl ? loadImgTex(roughUrl, { srgb: false, rx, ry }).catch(() => null) : null,
    dispUrl ? loadImgTex(dispUrl, { srgb: false, rx, ry }).catch(() => null) : null,
  ]);

  return { slug, diff, nor, rough, disp };
}

export function streamPolyHavenTextures(onApply, onComplete) {
  let loaded = 0;
  const entries = Object.entries(PH_TEXTURES);
  Promise.all(
    entries.map(async ([key, cfg]) => {
      try {
        const maps = await fetchPolyHavenTextureSet(key, cfg);
        if (maps.diff || maps.nor || maps.disp) {
          loaded++;
          onApply(key, maps);
        }
      } catch (err) {
        console.warn(`[PolyHaven] Texture ${cfg.slug} fallback to local WebP:`, err.message || err);
      }
    })
  ).then(() => {
    if (onComplete) onComplete(loaded);
  });
}
