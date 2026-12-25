import * as THREE from 'three';

const loader = new THREE.TextureLoader();

function loadTex(file, { srgb = true, repeat = true, aniso = 8, rx = 1, ry = 1 } = {}) {
  const tex = loader.load(`./textures/${file}`);
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = aniso;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (rx !== 1 || ry !== 1) tex.repeat.set(rx, ry);
  return tex;
}

export function createCanvasTex(draw, w = 512, h = 512, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function loadPrebakedAssets() {
  const sandTex = loadTex('sand_albedo.webp', { srgb: true });
  const sandNormal = loadTex('sand_normal.webp', { srgb: false });
  const sandHeight = loadTex('sand_height.webp', { srgb: false });
  const woodTex = loadTex('wood_albedo.webp', { srgb: true });
  const woodNormal = loadTex('wood_normal.webp', { srgb: false });
  const rockTex = loadTex('rock_albedo.webp', { srgb: true });
  const rockNormal = loadTex('rock_normal.webp', { srgb: false });

  const teak = loadTex('teak_albedo.webp', { srgb: true });
  const teakNormal = loadTex('teak_normal.webp', { srgb: false });
  const stitch = loadTex('leather_albedo.webp', { srgb: true });
  const stitchNormal = loadTex('leather_normal.webp', { srgb: false });

  const plasterTex = loadTex('plaster_albedo.webp', { srgb: true });
  const plasterNormal = loadTex('plaster_normal.webp', { srgb: false });
  const terraTex = loadTex('terracotta_albedo.webp', { srgb: true });
  const terraNormal = loadTex('terracotta_normal.webp', { srgb: false });
  const stoneTex = loadTex('stone_albedo.webp', { srgb: true });
  const stoneNormal = loadTex('stone_normal.webp', { srgb: false });
  const barkTex = loadTex('bark_albedo.webp', { srgb: true, rx: 1, ry: 2.2 });
  const barkNormal = loadTex('bark_normal.webp', { srgb: false, rx: 1, ry: 2.2 });

  const ropeTex = loadTex('rope_albedo.webp', { srgb: true, rx: 1, ry: 34 });
  const ropeNormal = loadTex('rope_normal.webp', { srgb: false, rx: 1, ry: 34 });

  const grassD = loadTex('grass_detail.webp', { srgb: false });
  const rockD = loadTex('rock_detail.webp', { srgb: false });
  const thatchTex = loadTex('thatch_albedo.webp', { srgb: true });
  const thatchNormal = loadTex('thatch_normal.webp', { srgb: false });
  const awningTex = loadTex('awning_albedo.webp', { srgb: true });
  const terrazzoTex = loadTex('terrazzo_albedo.webp', { srgb: true });

  // Alpha-cutout botanical foliage PBR textures
  const palmFrondTex = loadTex('palm_frond_albedo.webp', { srgb: true, repeat: false });
  const palmFrondNormal = loadTex('palm_frond_normal.webp', { srgb: false, repeat: false });
  const bushTex = loadTex('bush_foliage_albedo.webp', { srgb: true, repeat: false });
  const bushNormal = loadTex('bush_foliage_normal.webp', { srgb: false, repeat: false });
  const canopyTex = loadTex('canopy_leaf_albedo.webp', { srgb: true, repeat: false });
  const canopyNormal = loadTex('canopy_leaf_normal.webp', { srgb: false, repeat: false });
  const grassTuftTex = loadTex('grass_tuft_albedo.webp', { srgb: true, repeat: false });

  // Bonfire charred logs & volumetric fire noise
  const charredWoodTex = loadTex('charred_wood_albedo.webp', { srgb: true });
  const charredWoodNormal = loadTex('charred_wood_normal.webp', { srgb: false });
  const fireNoiseTex = loadTex('fire_noise.webp', { srgb: false, repeat: true, aniso: 2 });

  const fpNorm = loadTex('footprint_normal.webp', { srgb: false, repeat: false });
  const fpMask = loadTex('footprint_mask.webp', { srgb: false, repeat: false });

  const flagT = loadTex('flag_albedo.webp', { srgb: true });
  const skinTex = loadTex('skin_albedo.webp', { srgb: true });
  const skinNormal = loadTex('skin_normal.webp', { srgb: false });
  const hairTex = loadTex('hair_albedo.webp', { srgb: true });
  const fabricNormal = loadTex('fabric_normal.webp', { srgb: false });
  const vestTex = loadTex('vest_albedo.webp', { srgb: true });

  const dashT = createCanvasTex((g, w, h) => {
    g.fillStyle = '#0d0f12';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(242,239,233,.16)';
    g.lineWidth = 2;
    g.strokeRect(8, 8, w - 16, h - 16);
    for (const [cx, lbl, val] of [[w * 0.28, 'KTS', '42'], [w * 0.72, 'RPM', '5.4']]) {
      g.beginPath();
      g.arc(cx, h * 0.54, h * 0.32, Math.PI * 0.75, Math.PI * 2.25);
      g.strokeStyle = '#333';
      g.lineWidth = 9;
      g.stroke();
      g.beginPath();
      g.arc(cx, h * 0.54, h * 0.32, Math.PI * 0.75, Math.PI * 1.75);
      g.strokeStyle = '#FF4D1C';
      g.lineWidth = 9;
      g.stroke();
      g.fillStyle = '#F2EFE9';
      g.font = '600 44px monospace';
      g.textAlign = 'center';
      g.fillText(val, cx, h * 0.56);
      g.fillStyle = '#8E8D88';
      g.font = '500 18px monospace';
      g.fillText(lbl, cx, h * 0.74);
    }
    g.fillStyle = '#18A957';
    g.beginPath();
    g.arc(w * 0.5, h * 0.28, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#8E8D88';
    g.font = '500 14px monospace';
    g.textAlign = 'center';
    g.fillText('OW.01 // RAGE SYS', w * 0.5, h * 0.16);
    g.fillStyle = '#FF4D1C';
    g.fillRect(w * 0.42, h * 0.8, w * 0.16, 8);
    g.strokeStyle = 'rgba(242,239,233,.22)';
    g.lineWidth = 2;
    g.strokeRect(w * 0.42, h * 0.8, w * 0.16, 8);
  }, 512, 256, true);

  const badgeT = createCanvasTex((g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#121821';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#FF4D1C';
    g.fillRect(0, 0, 18, h);
    g.fillStyle = '#F4F1EA';
    g.font = '600 62px monospace';
    g.textBaseline = 'middle';
    g.fillText('OW·01', 34, h * 0.54);
  }, 512, 128, true);

  return {
    sandTex, sandNormal, sandHeight,
    pierTex: woodTex, woodIntTex: woodTex, pierNormal: woodNormal,
    rockTex, rockNormal,
    teak, teakNormal,
    stitch, stitchNormal,
    plasterTex, plasterNormal,
    terraTex, terraNormal,
    stoneTex, stoneNormal,
    barkTex, barkNormal,
    ropeTex, ropeNormal,
    grassD, rockD,
    thatchTex, thatchNormal, awningTex, terrazzoTex,
    palmFrondTex, palmFrondNormal,
    bushTex, bushNormal,
    canopyTex, canopyNormal,
    grassTuftTex,
    charredWoodTex, charredWoodNormal, fireNoiseTex,
    fpMaps: { nTex: fpNorm, mTex: fpMask },
    flagT, skinTex, skinNormal, hairTex, fabricNormal, vestTex,
    dashT, badgeT,
  };
}
