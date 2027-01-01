import * as THREE from 'three';

const { sin, cos, max, min, pow, PI } = Math;

/* --------------------------------------------------------------------------
 * Hull Skins & Liveries (5 legacy IDs preserved + 7 rich textured liveries)
 * Applied seamlessly across every boat via semantic material slots:
 *   primary   -> main hull topsides & superstructure
 *   secondary -> accent band / pontoons / trim deckhouse
 *   accent    -> racing stripe / upholstery piping / cowling stripe
 * -------------------------------------------------------------------------- */
export const SKIN_DEFS = [
  {
    id: 'white', n: 'Riviera White', c: 0, tag: 'Classic Gelcoat',
    w: '#F4F1EA', nv: '#121821', ac: '#FF4D1C',
    tex: 'none', rough: 0.18, metal: 0.05, clearcoat: 1.0,
    sw: 'linear-gradient(135deg,#F4F1EA 52%,#121821 52%,#121821 78%,#FF4D1C 78%)',
  },
  {
    id: 'coral', n: 'Vermilion Sport', c: 350, tag: 'Gloss Racing',
    w: '#FF4D1C', nv: '#141413', ac: '#F4F1EA',
    tex: 'none', rough: 0.16, metal: 0.12, clearcoat: 1.0,
    sw: 'linear-gradient(135deg,#FF4D1C 55%,#141413 55%,#141413 80%,#F4F1EA 80%)',
  },
  {
    id: 'carbon', n: 'Midnight Carbon', c: 500, tag: 'Twill Weave',
    w: '#262b33', nv: '#0B0C0E', ac: '#FF4D1C',
    tex: 'carbon', rough: 0.28, metal: 0.42, clearcoat: 0.92,
    sw: 'repeating-linear-gradient(45deg,#1e2228 0 4px,#2d333c 4px 8px)',
  },
  {
    id: 'lagoon', n: 'Teal Lago', c: 650, tag: 'Metallic Pearl',
    w: '#186A6E', nv: '#0F2329', ac: '#F4D06F',
    tex: 'metallic', rough: 0.17, metal: 0.48, clearcoat: 1.0,
    sw: 'linear-gradient(135deg,#186A6E 55%,#0F2329 55%,#0F2329 80%,#F4D06F 80%)',
  },
  {
    id: 'gold', n: 'Sunburst Gold', c: 900, tag: 'Yacht Metallic',
    w: '#D8A13E', nv: '#1E1A16', ac: '#F4F1EA',
    tex: 'metallic', rough: 0.15, metal: 0.62, clearcoat: 1.0,
    sw: 'linear-gradient(135deg,#E6B655 50%,#B87F24 72%,#1E1A16 72%)',
  },
  {
    id: 'riviera_gt', n: 'Riviera GT', c: 750, tag: 'Twin Stripes',
    w: '#ECE7DC', nv: '#142238', ac: '#D93829',
    tex: 'stripes', rough: 0.15, metal: 0.14, clearcoat: 1.0,
    sw: 'linear-gradient(90deg,#ECE7DC 28%,#142238 28% 42%,#ECE7DC 42% 48%,#D93829 48% 58%,#ECE7DC 58% 64%,#142238 64% 78%,#ECE7DC 78%)',
  },
  {
    id: 'coast_guard', n: 'Search & Rescue', c: 850, tag: 'Rescue Chevron',
    w: '#F26419', nv: '#1B232B', ac: '#F4F1EA',
    tex: 'rescue', rough: 0.22, metal: 0.08, clearcoat: 0.85,
    sw: 'linear-gradient(115deg,#F26419 42%,#F4F1EA 42% 58%,#1B232B 58% 68%,#F26419 68%)',
  },
  {
    id: 'pacific_wave', n: 'Pacific Fade', c: 1100, tag: 'Ocean Gradient',
    w: '#0D5C75', nv: '#082032', ac: '#56E3E0',
    tex: 'wave', rough: 0.15, metal: 0.36, clearcoat: 1.0,
    sw: 'linear-gradient(160deg,#082032 0%,#0D5C75 48%,#22A6B3 82%,#56E3E0 100%)',
  },
  {
    id: 'miami_sunset', n: 'Miami Sunset', c: 1250, tag: 'Horizon Fade',
    w: '#FF6B4A', nv: '#2B193D', ac: '#2CF5E8',
    tex: 'sunset', rough: 0.14, metal: 0.32, clearcoat: 1.0,
    sw: 'linear-gradient(160deg,#2B193D 0%,#B53471 45%,#FF6B4A 78%,#FFC312 100%)',
  },
  {
    id: 'royal_mahogany', n: 'Riva Mahogany', c: 1500, tag: 'Varnished Wood',
    w: '#7A3E24', nv: '#2A1810', ac: '#EED6A1',
    tex: 'mahogany', rough: 0.14, metal: 0.06, clearcoat: 1.0,
    sw: 'repeating-linear-gradient(90deg,#6E351D 0 10px,#8E4D2F 10px 20px,#EED6A1 20px 22px)',
  },
  {
    id: 'arctic_camo', n: 'Naval Splinter', c: 1650, tag: 'Geometric Camo',
    w: '#8F9AA6', nv: '#2A333D', ac: '#E03C28',
    tex: 'camo', rough: 0.36, metal: 0.12, clearcoat: 0.55,
    sw: 'conic-gradient(from 35deg,#B8C2CC 0 90deg,#4E5D6C 90deg 175deg,#2A333D 175deg 255deg,#8F9AA6 255deg)',
  },
  {
    id: 'emerald_regatta', n: 'Emerald Regatta', c: 1900, tag: 'Gold Pinstripe',
    w: '#0E4D3B', nv: '#0A241C', ac: '#E8C56E',
    tex: 'regatta', rough: 0.13, metal: 0.52, clearcoat: 1.0,
    sw: 'linear-gradient(135deg,#0E4D3B 60%,#E8C56E 60% 67%,#0A241C 67% 84%,#E8C56E 84%)',
  },
];

/* --------------------------------------------------------------------------
 * Fleet Catalog & Real-Life Hydrodynamic Physics Profiles
 * All dimensions in meters (+Z forward, +Y up, +X port/left).
 * -------------------------------------------------------------------------- */
export const BOAT_DEFS = [
  {
    id: 'ow01',
    n: 'OW·01 Sport Cruiser',
    cls: 'Sport V',
    c: 0,
    d: 'Balanced deep-V cruiser · dependable swell rider & easy harbor handling',
    stats: { spd: 62, hnd: 66, stab: 68, arm: 65 },
    sw: '#F4F1EA',
    len: 6.2, beam: 2.44, halfLen: 2.4, halfBeam: 1.1,
    draft: 0.45, mass: 1.0,
    thrust: 13.0, boostThrust: 27.0, revThrust: 7.0,
    dragK: 0.0095, boostDragK: 0.0072, linDrag: 0.12,
    latDamp: 3.0, turnRate: 1.25, speedTurnLoss: 0.35, bankK: 0.32,
    airTurnRate: 0.30, airPitchRate: 3.0,
    buoyK: 92, buoyKTsu: 130, vertDamp: 2.6, immDamp: 4.0,
    pitchK: 36, pitchDamp: 7.4, rollK: 30, rollDamp: 6.6,
    windHeelMul: 1.0, windDriftMul: 1.0,
    beachCut: 1.5, dryStuckCut: -1.5, groundClear: 0.14, sandDragMul: 1.0,
    hullArmor: 1.0,
    wakeW: 1.15, wakeOff: 4.2, scarHW: 1.05, scarHL: 0.74,
    engineHz: 1.0,
    camD: [8.4, 20, 0, 8.2], camH: [3.1, 8, 0, 2.2],
    helmEye: [-0.45, 1.5, -0.25],
    cutout: [1.12, -2.86, 3.1, -0.45], // [halfBeam, zMin, zMax, keelY]
    colOffs: [[2.8, 0.9], [0, 1.5]],
    capDiscs: [-2.05, 0, 2.05], capMinD: 2.36,
    bowAnchor: [0, 0.89, 3.41],
    crew: [
      { x: -0.46, y: 0, z: 0 },
      { x: 0.46, y: 0, z: 0 },
    ],
    scuff: true,
    lightPos: [0, 0.95, 0.1],
    motorPos: [0, 0.4, -3.05],
    hasRadome: true,
  },
  {
    id: 'jetski',
    n: 'Apex PWC-300',
    cls: 'Jet Ski',
    c: 650,
    d: 'Razor-sharp carving, huge wave jumps & ultra-shallow beach draft · lively in chop',
    stats: { spd: 76, hnd: 98, stab: 36, arm: 46 },
    sw: '#FF4D1C',
    len: 3.55, beam: 1.28, halfLen: 1.4, halfBeam: 0.62,
    draft: 0.18, mass: 0.44,
    thrust: 18.8, boostThrust: 34.0, revThrust: 8.5,
    dragK: 0.0112, boostDragK: 0.0080, linDrag: 0.18,
    latDamp: 4.9, turnRate: 2.15, speedTurnLoss: 0.18, bankK: 0.62,
    airTurnRate: 0.72, airPitchRate: 4.8,
    buoyK: 132, buoyKTsu: 168, vertDamp: 3.4, immDamp: 5.5,
    pitchK: 26, pitchDamp: 5.1, rollK: 20, rollDamp: 4.2,
    windHeelMul: 1.45, windDriftMul: 1.65,
    beachCut: 0.75, dryStuckCut: -2.6, groundClear: 0.06, sandDragMul: 0.58,
    hullArmor: 0.78,
    wakeW: 0.52, wakeOff: 2.2, scarHW: 0.54, scarHL: 0.45,
    engineHz: 1.62,
    camD: [6.0, 14.5, 0, 6.2], camH: [2.35, 6.4, 0, 1.75],
    helmEye: [0.0, 1.48, -0.05],
    cutout: [0.64, -1.78, 1.86, -0.25],
    colOffs: [[1.35, 0.58], [-0.45, 0.62]],
    capDiscs: [-1.15, 0, 1.15], capMinD: 1.32,
    bowAnchor: [0, 0.58, 1.86],
    crew: [
      { x: 0.0, y: 0.28, z: -0.22 },
      { x: 0.0, y: 0.34, z: -0.88 },
    ],
    scuff: false,
    lightPos: [0, 0.85, 0.4],
    motorPos: [0, 0.15, -1.72],
    hasRadome: false,
  },
  {
    id: 'rib',
    n: 'Valkyrie 720 RIB',
    cls: 'Rescue RIB',
    c: 1400,
    d: 'Inflatable Hypalon pontoons · unshakeable rough-wave & tsunami stability, armored hull',
    stats: { spd: 68, hnd: 82, stab: 94, arm: 90 },
    sw: '#F26419',
    len: 7.2, beam: 2.8, halfLen: 2.9, halfBeam: 1.32,
    draft: 0.34, mass: 0.92,
    thrust: 15.2, boostThrust: 29.5, revThrust: 8.2,
    dragK: 0.0098, boostDragK: 0.0074, linDrag: 0.14,
    latDamp: 4.35, turnRate: 1.48, speedTurnLoss: 0.22, bankK: 0.22,
    airTurnRate: 0.38, airPitchRate: 3.1,
    buoyK: 122, buoyKTsu: 165, vertDamp: 3.2, immDamp: 5.2,
    pitchK: 42, pitchDamp: 8.8, rollK: 48, rollDamp: 9.2,
    windHeelMul: 0.48, windDriftMul: 0.72,
    beachCut: 1.15, dryStuckCut: -1.9, groundClear: 0.10, sandDragMul: 0.74,
    hullArmor: 1.55,
    wakeW: 1.35, wakeOff: 4.6, scarHW: 1.24, scarHL: 0.85,
    engineHz: 0.96,
    camD: [9.4, 21.5, 0, 9.0], camH: [3.35, 8.6, 0, 2.4],
    helmEye: [-0.38, 1.56, -0.38],
    cutout: [1.34, -3.45, 3.55, -0.40],
    colOffs: [[3.25, 1.12], [0, 1.62], [-2.0, 1.38]],
    capDiscs: [-2.45, 0, 2.45], capMinD: 2.75,
    bowAnchor: [0, 0.84, 3.72],
    crew: [
      { x: -0.38, y: 0.06, z: -0.22 },
      { x: 0.38, y: 0.06, z: -0.22 },
    ],
    scuff: false,
    lightPos: [0, 1.2, -0.2],
    motorPos: [0, 0.42, -3.55],
    hasRadome: true,
  },
  {
    id: 'catamaran',
    n: 'Solis X-Cat 880',
    cls: 'Speed Cat',
    c: 2800,
    d: 'Twin air-tunnel sponsons · dead-flat cornering, huge top speed & twin rooster wake',
    stats: { spd: 90, hnd: 60, stab: 96, arm: 76 },
    sw: '#0D5C75',
    len: 8.8, beam: 3.84, halfLen: 3.55, halfBeam: 1.82,
    draft: 0.42, mass: 1.28,
    thrust: 16.5, boostThrust: 34.5, revThrust: 7.4,
    dragK: 0.0068, boostDragK: 0.0050, linDrag: 0.095,
    latDamp: 3.55, turnRate: 0.98, speedTurnLoss: 0.32, bankK: 0.08,
    airTurnRate: 0.24, airPitchRate: 2.4,
    buoyK: 108, buoyKTsu: 146, vertDamp: 2.8, immDamp: 4.5,
    pitchK: 44, pitchDamp: 8.2, rollK: 64, rollDamp: 11.4,
    windHeelMul: 0.28, windDriftMul: 0.82,
    beachCut: 1.55, dryStuckCut: -1.3, groundClear: 0.14, sandDragMul: 1.18,
    hullArmor: 1.18,
    wakeW: 1.98, wakeOff: 5.5, scarHW: 1.72, scarHL: 1.0,
    engineHz: 0.80,
    camD: [11.6, 25.0, 0, 11.2], camH: [3.95, 10.2, 0, 2.85],
    helmEye: [-0.62, 2.32, -0.40],
    cutout: [1.88, -4.15, 4.35, -0.46],
    colOffs: [[3.75, 1.28], [0, 2.02], [-2.5, 1.88]],
    capDiscs: [-2.85, 0, 2.85], capMinD: 3.65,
    bowAnchor: [0, 0.94, 4.52],
    crew: [
      { x: -0.62, y: 0.82, z: -0.10 },
      { x: 0.62, y: 0.82, z: -0.10 },
    ],
    scuff: false,
    lightPos: [0, 1.25, 0.0],
    motorPos: [0, 0.42, -4.28],
    hasRadome: true,
  },
  {
    id: 'cigarette',
    n: 'Corsair V12 Offshore',
    cls: 'Powerboat',
    c: 4500,
    d: 'Needle-nose triple-V12 racer · fastest boat alive, massive air & wide offshore arcs',
    stats: { spd: 100, hnd: 54, stab: 58, arm: 42 },
    sw: '#1E2228',
    len: 9.8, beam: 2.38, halfLen: 4.1, halfBeam: 1.12,
    draft: 0.56, mass: 1.48,
    thrust: 20.5, boostThrust: 41.0, revThrust: 6.4,
    dragK: 0.0056, boostDragK: 0.0041, linDrag: 0.085,
    latDamp: 2.55, turnRate: 0.84, speedTurnLoss: 0.44, bankK: 0.44,
    airTurnRate: 0.20, airPitchRate: 2.15,
    buoyK: 86, buoyKTsu: 122, vertDamp: 2.25, immDamp: 3.4,
    pitchK: 52, pitchDamp: 8.6, rollK: 28, rollDamp: 5.8,
    windHeelMul: 0.82, windDriftMul: 0.58,
    beachCut: 1.95, dryStuckCut: -1.1, groundClear: 0.16, sandDragMul: 1.32,
    hullArmor: 0.72,
    wakeW: 1.18, wakeOff: 6.0, scarHW: 1.02, scarHL: 1.15,
    engineHz: 0.66,
    camD: [12.4, 26.0, 0, 12.0], camH: [3.6, 10.4, 0, 2.55],
    helmEye: [-0.46, 1.56, -1.75],
    cutout: [1.14, -4.45, 5.15, -0.54],
    colOffs: [[4.3, 0.78], [1.4, 1.24], [-2.2, 1.24]],
    capDiscs: [-3.4, 0, 3.4], capMinD: 2.38,
    bowAnchor: [0, 0.90, 5.26],
    crew: [
      { x: -0.46, y: 0.06, z: -1.50 },
      { x: 0.46, y: 0.06, z: -1.50 },
    ],
    scuff: false,
    lightPos: [0, 1.0, -1.5],
    motorPos: [0, 0.42, -4.58],
    hasRadome: false,
  },
  {
    id: 'yacht',
    n: 'Vermeer 42 Flybridge',
    cls: 'Yacht',
    c: 7500,
    d: 'Heavyweight two-deck cruiser · crushes chop & wind, deep draft & massive armor',
    stats: { spd: 52, hnd: 38, stab: 98, arm: 100 },
    sw: '#7A3E24',
    len: 11.8, beam: 3.92, halfLen: 4.85, halfBeam: 1.88,
    draft: 0.98, mass: 2.75,
    thrust: 11.2, boostThrust: 22.0, revThrust: 6.2,
    dragK: 0.0110, boostDragK: 0.0086, linDrag: 0.145,
    latDamp: 3.35, turnRate: 0.62, speedTurnLoss: 0.25, bankK: 0.10,
    airTurnRate: 0.10, airPitchRate: 1.15,
    buoyK: 76, buoyKTsu: 118, vertDamp: 2.1, immDamp: 3.1,
    pitchK: 60, pitchDamp: 12.2, rollK: 66, rollDamp: 12.8,
    windHeelMul: 0.34, windDriftMul: 0.42,
    beachCut: 2.85, dryStuckCut: -0.4, groundClear: 0.26, sandDragMul: 1.65,
    hullArmor: 1.92,
    wakeW: 2.15, wakeOff: 7.4, scarHW: 1.84, scarHL: 1.38,
    engineHz: 0.50,
    camD: [15.4, 32.0, 0, 14.5], camH: [5.4, 13.5, 0, 4.1],
    helmEye: [-0.54, 4.01, -0.80],
    cutout: [1.94, -5.65, 5.95, -0.78],
    colOffs: [[5.1, 1.35], [1.6, 2.02], [-2.8, 2.02]],
    capDiscs: [-3.9, 0, 3.9], capMinD: 3.85,
    bowAnchor: [0, 1.56, 6.08],
    crew: [
      { x: -0.54, y: 2.51, z: -0.55 },
      { x: 0.54, y: 2.51, z: -0.55 },
    ],
    scuff: false,
    lightPos: [0, 2.2, 0.2],
    motorPos: [0, 0.15, -5.75],
    hasRadome: true,
  },
];

export const getBoatDef = (id) => BOAT_DEFS.find((b) => b.id === id) || BOAT_DEFS[0];
export const getSkinDef = (id) => SKIN_DEFS.find((s) => s.id === id) || SKIN_DEFS[0];

/* --------------------------------------------------------------------------
 * Cached Procedural Skin Texture Generator (512x256 diffuse + optional bump)
 * Runs ONLY when a patterned skin is actually equipped — zero startup cost!
 * -------------------------------------------------------------------------- */
const _skinTexCache = new Map();
export function getSkinTextures(skinDef) {
  if (!skinDef || skinDef.tex === 'none') return { map: null, bumpMap: null, bumpScale: 0 };
  if (_skinTexCache.has(skinDef.id)) return _skinTexCache.get(skinDef.id);

  const W = 512, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  let bumpCv = null, bumpScale = 0;

  if (skinDef.tex === 'carbon') {
    g.fillStyle = '#1b1f25';
    g.fillRect(0, 0, W, H);
    bumpCv = document.createElement('canvas');
    bumpCv.width = 128; bumpCv.height = 128;
    const bg = bumpCv.getContext('2d');
    bg.fillStyle = '#555'; bg.fillRect(0, 0, 128, 128);
    const sz = 16;
    for (let y = 0; y < H; y += sz) {
      for (let x = 0; x < W; x += sz) {
        const alt = ((x / sz) + (y / sz)) & 1;
        g.fillStyle = alt ? '#2f3540' : '#181c22';
        g.fillRect(x, y, sz, sz);
        g.fillStyle = alt ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.22)';
        g.fillRect(x + 1, y + 1, sz - 2, sz * 0.45);
      }
    }
    for (let y = 0; y < 128; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        bg.fillStyle = (((x / 8) + (y / 8)) & 1) ? '#d8d8d8' : '#303030';
        bg.fillRect(x, y, 8, 8);
      }
    }
    bumpScale = 0.015;
  } else if (skinDef.tex === 'metallic') {
    g.fillStyle = skinDef.w;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 4200; i++) {
      const a = 0.05 + (i % 7) * 0.012;
      g.fillStyle = i % 2 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 0.7})`;
      g.fillRect((i * 73) % W, (i * 197) % H, 2, 2);
    }
  } else if (skinDef.tex === 'stripes') {
    g.fillStyle = skinDef.w; g.fillRect(0, 0, W, H);
    g.fillStyle = skinDef.nv;
    g.fillRect(W * 0.24, 0, W * 0.14, H);
    g.fillRect(W * 0.62, 0, W * 0.14, H);
    g.fillStyle = skinDef.ac;
    g.fillRect(W * 0.44, 0, W * 0.12, H);
    g.fillStyle = skinDef.nv;
    g.fillRect(0, H * 0.72, W, H * 0.08);
    g.fillStyle = skinDef.ac;
    g.fillRect(0, H * 0.80, W, H * 0.045);
  } else if (skinDef.tex === 'rescue') {
    g.fillStyle = skinDef.w; g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W * 0.5, H * 0.5);
    g.rotate(-0.48);
    g.fillStyle = '#F4F1EA'; g.fillRect(-130, -320, 95, 640);
    g.fillStyle = '#1B232B'; g.fillRect(-20, -320, 42, 640);
    g.fillStyle = '#F4F1EA'; g.fillRect(36, -320, 26, 640);
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(0, H * 0.12, W, H * 0.04);
  } else if (skinDef.tex === 'wave') {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#072236');
    gr.addColorStop(0.45, '#0D5C75');
    gr.addColorStop(0.78, '#1FA3AD');
    gr.addColorStop(1, '#6BF2E8');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 4; k++) {
      g.strokeStyle = `rgba(180,255,250,${0.26 + k * 0.14})`;
      g.lineWidth = 4 + k * 2;
      g.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = H * (0.34 + k * 0.14) + sin((x / W) * PI * 4 + k * 1.1) * 16;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  } else if (skinDef.tex === 'sunset') {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#2B193D');
    gr.addColorStop(0.32, '#8F2D76');
    gr.addColorStop(0.66, '#FF6B4A');
    gr.addColorStop(1, '#FFC82E');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2CF5E8';
    g.fillRect(0, H * 0.56, W, 10);
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.fillRect(0, H * 0.62, W, 4);
  } else if (skinDef.tex === 'mahogany') {
    g.fillStyle = '#6C351E'; g.fillRect(0, 0, W, H);
    for (let p = 0; p < 16; p++) {
      const y0 = p * (H / 16);
      const tone = 92 + ((p * 29) % 44);
      g.fillStyle = `rgb(${tone},${Math.round(tone * 0.50)},${Math.round(tone * 0.27)})`;
      g.fillRect(0, y0, W, H / 16 - 1.5);
      for (let s = 0; s < 5; s++) {
        g.strokeStyle = 'rgba(35,14,5,0.22)';
        g.lineWidth = 1.5;
        g.beginPath();
        const yy = y0 + 2 + s * 2.8;
        g.moveTo(0, yy);
        g.bezierCurveTo(W * 0.35, yy + sin(p + s) * 4, W * 0.68, yy - cos(p) * 3, W, yy);
        g.stroke();
      }
      g.fillStyle = '#EED6A1';
      g.fillRect(0, y0 + H / 16 - 1.5, W, 1.5);
    }
  } else if (skinDef.tex === 'camo') {
    g.fillStyle = '#97A3AF'; g.fillRect(0, 0, W, H);
    const polys = [
      ['#2A333D', [[0, 0], [180, 0], [120, 120], [0, 88]]],
      ['#4E5D6C', [[140, 20], [320, 0], [260, 160], [110, 145]]],
      ['#C8D1DA', [[290, 0], [450, 0], [390, 110], [255, 95]]],
      ['#2A333D', [[380, 90], [512, 40], [512, 220], [330, 195]]],
      ['#4E5D6C', [[0, 130], [160, 150], [220, 256], [0, 256]]],
      ['#C8D1DA', [[165, 165], [355, 145], [310, 256], [190, 256]]],
      ['#2A333D', [[200, 75], [290, 65], [240, 150]]],
    ];
    for (const [col, pts] of polys) {
      g.fillStyle = col; g.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.closePath(); g.fill();
    }
    g.fillStyle = '#E03C28'; g.fillRect(0, H * 0.84, W, 10);
  } else if (skinDef.tex === 'regatta') {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#093428');
    gr.addColorStop(0.5, '#0F5944');
    gr.addColorStop(1, '#093629');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#E8C56E';
    g.fillRect(0, H * 0.24, W, 9);
    g.fillRect(0, H * 0.30, W, 4);
    g.fillRect(0, H * 0.78, W, 6);
  }

  const map = new THREE.CanvasTexture(cv);
  const tileTex = skinDef.tex === 'carbon' || skinDef.tex === 'metallic' || skinDef.tex === 'mahogany' || skinDef.tex === 'camo';
  if (tileTex) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(skinDef.tex === 'carbon' ? 2.8 : skinDef.tex === 'mahogany' ? 0.42 : 0.48, skinDef.tex === 'carbon' ? 2.8 : skinDef.tex === 'mahogany' ? 0.42 : 0.48);
  } else {
    map.wrapS = THREE.MirroredRepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.repeat.set(0.30, 0.85);
    map.offset.set(0.5, 0);
  }
  map.anisotropy = 4;
  map.needsUpdate = true;

  let bumpMap = null;
  if (bumpCv) {
    bumpMap = new THREE.CanvasTexture(bumpCv);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(4.5, 4.5);
    bumpMap.needsUpdate = true;
  }

  const out = { map, bumpMap, bumpScale };
  _skinTexCache.set(skinDef.id, out);
  return out;
}

export function applySkinToMaterialSet(skinDef, { primary, secondary, accent }, lin) {
  const s = typeof skinDef === 'string' ? getSkinDef(skinDef) : (skinDef || SKIN_DEFS[0]);
  const tx = getSkinTextures(s);
  if (primary) {
    // When using patterned canvas texture, tint white so the pattern renders true color!
    primary.color.copy(lin(tx.map ? '#ffffff' : s.w));
    primary.map = tx.map || null;
    primary.bumpMap = tx.bumpMap || null;
    primary.bumpScale = tx.bumpScale || 0;
    primary.roughness = s.rough;
    primary.metalness = s.metal;
    if ('clearcoat' in primary) primary.clearcoat = s.clearcoat;
    primary.needsUpdate = true;
  }
  if (secondary) {
    secondary.color.copy(lin(s.nv));
    secondary.needsUpdate = true;
  }
  if (accent) {
    accent.color.copy(lin(s.ac));
    accent.needsUpdate = true;
  }
}

/* --------------------------------------------------------------------------
 * Variant Hull Geometry Builders (jetski, rib, catamaran, cigarette, yacht)
 * Reuses the caller's PBR materials (`white`, `navy`, `accentPaint`, `red`,
 * `wood`, `leather`, `chrome`, `darkMetal`, `black`, `glass`, `glow`, `flagT`).
 * Returns { group, mot, motUnits, props, wheel, throt, radome, bowKnotPos,
 *           deckLedM, underGlowM, headLedM, mastGlowM, flagMesh }.
 * -------------------------------------------------------------------------- */
export function buildBoatVariant(def, ctx) {
  const {
    T, lin, V3,
    white, navy, red, accentPaint, chrome, darkMetal, black,
    leather, wood, glass, winGlowM, flagT, glow,
  } = ctx;

  const group = new T.Group();
  group.name = `boat_${def.id}`;

  const mot = new T.Group();
  mot.position.set(...def.motorPos);
  group.add(mot);
  const motUnits = [];
  const props = [];
  let radome = null;

  const deckLedM = glow('#ffd9b0', 1.8);
  const underGlowM = glow('#7fd8ff', 1.4);
  const headLedM = glow('#fff6e0', 2.8);
  const mastGlowM = glow('#fff8e8', 3.2);
  const rescueAmberM = glow('#ff9b1a', 3.4);

  const add = (g, m, x = 0, y = 0, z = 0, par = group) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    par.add(o);
    return o;
  };
  const tube = (pts, r, m, par = group, seg = 28) =>
    add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), seg, r, 8), m, 0, 0, 0, par);

  function cush(a, b, c, m, x, y, z, par = group) {
    const s = new T.Shape(), r = min(a, b) * 0.28, h = a / 2, v = b / 2;
    s.moveTo(r - h, -v); s.lineTo(h - r, -v); s.quadraticCurveTo(h, -v, h, r - v);
    s.lineTo(h, v - r); s.quadraticCurveTo(h, v, h - r, v); s.lineTo(r - h, v);
    s.quadraticCurveTo(-h, v, -h, v - r); s.lineTo(-h, r - v); s.quadraticCurveTo(-h, -v, r - h, -v);
    const e = min(0.045, c * 0.30);
    const g = new T.ExtrudeGeometry(s, { depth: c - 2 * e, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 3, curveSegments: 8 });
    g.center();
    return add(g, m, x, y, z, par);
  }

  function loftHull(fnZ, fnW, fnK, fnC, fnG, u0, u1, mat, rows = 6, bulge = 0.04, uvs = 0.35, segs = 44, xOff = 0) {
    const p = [], uv = [], ix = [];
    for (const s of [1, -1]) {
      const o = p.length / 3;
      for (let i = 0; i <= segs; i++) {
        const u = u0 + (u1 - u0) * (i / segs);
        const A = fnK(u), B = fnC(u), z = fnZ(u), w = fnW(u);
        for (let j = 0; j <= rows; j++) {
          const k = j / rows;
          const x = xOff + s * max(0, A[0] + (B[0] - A[0]) * k + sin(PI * k) * bulge * min(1, w));
          const y = A[1] + (B[1] - A[1]) * k;
          p.push(x, y, z);
          uv.push(z * uvs, y * uvs + k * 0.45);
        }
      }
      for (let i = 0; i < segs; i++) {
        for (let j = 0; j < rows; j++) {
          const q = o + i * (rows + 1) + j, r = q + rows + 1;
          ix.push(q, q + 1, r, r, q + 1, r + 1);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return add(g, mat);
  }

  function addOutboard(mx, scale = 1.0, cowlingCol = black) {
    const u = new T.Group();
    u.position.x = mx;
    u.scale.setScalar(scale);
    mot.add(u);
    motUnits.push(u);
    cush(0.38, 0.46, 0.56, cowlingCol, 0, 0.28, -0.2, u);
    cush(0.33, 0.13, 0.48, darkMetal, 0, 0.49, -0.22, u);
    add(new T.BoxGeometry(0.39, 0.04, 0.48), chrome, 0, 0.24, -0.2, u);
    add(new T.BoxGeometry(0.40, 0.032, 0.46), accentPaint, 0, 0.32, -0.2, u);
    add(new T.BoxGeometry(0.10, 0.80, 0.22), darkMetal, 0, -0.32, -0.18, u);
    add(new T.BoxGeometry(0.24, 0.025, 0.34), darkMetal, 0, -0.44, -0.22, u);
    add(new T.CylinderGeometry(0.085, 0.06, 0.42, 12), darkMetal, 0, -0.70, -0.2, u).rotation.x = PI / 2;
    const pr = new T.Group(); pr.position.set(0, -0.70, -0.44); u.add(pr); props.push(pr);
    add(new T.CylinderGeometry(0.03, 0.022, 0.08, 10), chrome, 0, 0, -0.02, pr).rotation.x = PI / 2;
    for (let i = 0; i < 4; i++) {
      const h = new T.Group(); h.rotation.z = i * PI / 2; pr.add(h);
      add(new T.BoxGeometry(0.068, 0.16, 0.014), chrome, 0, 0.09, 0, h).rotation.y = 0.52;
    }
  }

  function makeWheel(x, y, z, r = 0.17, tilt = -0.45) {
    const wh = new T.Group(); wh.position.set(x, y, z); wh.rotation.x = tilt; group.add(wh);
    add(new T.TorusGeometry(r, 0.021, 10, 24), black, 0, 0, 0, wh);
    add(new T.CylinderGeometry(0.04, 0.04, 0.048, 12), chrome, 0, 0, 0, wh).rotation.x = PI / 2;
    for (let i = 0; i < 3; i++) {
      const sp = add(new T.BoxGeometry(0.022, r * 0.9, 0.014), chrome, 0, 0, 0, wh);
      const a = i * 2 * PI / 3 + PI / 2;
      sp.position.set(cos(a) * r * 0.46, sin(a) * r * 0.46, 0);
      sp.rotation.z = a - PI / 2;
    }
    return wh;
  }

  function makeThrottle(x, y, z) {
    const th = new T.Group(); th.position.set(x, y, z); group.add(th);
    add(new T.BoxGeometry(0.08, 0.07, 0.15), darkMetal, 0, 0, 0, th);
    add(new T.CylinderGeometry(0.013, 0.016, 0.21, 8), chrome, 0, 0.105, 0, th);
    const kn = add(new T.CylinderGeometry(0.024, 0.024, 0.078, 10), accentPaint, 0, 0.21, 0, th);
    kn.rotation.z = PI / 2;
    return th;
  }

  function makeCaptainChair(x, y, z, w = 0.56) {
    cush(w, 0.14, 0.52, leather, x, y + 0.34, z);
    cush(w - 0.02, 0.62, 0.12, leather, x, y + 0.68, z - 0.34).rotation.x = -0.18;
    add(new T.BoxGeometry(w + 0.01, 0.03, 0.04), accentPaint, x, y + 0.34, z - 0.27);
    add(new T.CylinderGeometry(0.07, 0.10, 0.28, 12), chrome, x, y + 0.14, z);
    add(new T.CylinderGeometry(0.16, 0.18, 0.04, 14), darkMetal, x, y + 0.02, z);
  }

  function makeFlag(x, y, z, h = 1.15) {
    add(new T.CylinderGeometry(0.015, 0.022, h, 8), chrome, x, y + h * 0.5, z);
    add(new T.SphereGeometry(0.026, 8, 6), chrome, x, y + h, z);
    const fg = new T.PlaneGeometry(0.72, 0.42, 12, 3);
    fg.translate(0.36, 0, 0);
    fg.rotateY(PI / 2);
    return add(fg, new T.MeshStandardMaterial({ map: flagT, side: T.DoubleSide, roughness: 0.75 }), x, y + h - 0.24, z);
  }

  function addNavLights(x, y, z) {
    for (const [s, col] of [[1, '#ff2820'], [-1, '#20ff68']]) {
      add(new T.BoxGeometry(0.08, 0.055, 0.11), darkMetal, s * x, y, z);
      add(new T.SphereGeometry(0.03, 8, 6), glow(col, 4.0), s * x, y, z + 0.045);
    }
  }

  // Curved deck slab following exact hull waterline width wd(u) — zero overhanging corners!
  function deckSlab(fnZ, fnW, u0, u1, inset, yBot, yTop, mat, segs = 32, uvS = 0.42) {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const u = u0 + (u1 - u0) * (i / segs);
      pts.push([max(0.02, fnW(u) - inset), fnZ(u)]);
    }
    for (let i = segs; i >= 0; i--) {
      const u = u0 + (u1 - u0) * (i / segs);
      pts.push([-max(0.02, fnW(u) - inset), fnZ(u)]);
    }
    const sh = new T.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    sh.closePath();
    const h = max(0.02, yTop - yBot);
    const geo = new T.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 8 });
    // Map Shape (x, z) -> World (x, y, z): rotateX(-PI/2) puts Shape +Y onto World -Z, so mirror Z via rotateX(+PI/2) + translate!
    geo.rotateX(PI / 2);
    geo.translate(0, yTop, 0);
    // Clean planar teak/deck UVs matching boat coordinates
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) * uvS, pos.getZ(i) * uvS);
    geo.computeVertexNormals();
    return add(geo, mat);
  }

  // Curved side ribbon strictly hugging the lofted hull topside contour (zero floating boxes!)
  function hullBand(fnZ, fnW, fnC, fnG, u0, u1, k0, k1, bulge, outOff, mat, segs = 32, xOff = 0) {
    const p = [], uv = [], ix = [];
    for (const s of [1, -1]) {
      const o = p.length / 3;
      for (let i = 0; i <= segs; i++) {
        const u = u0 + (u1 - u0) * (i / segs);
        const w = fnW(u), z = fnZ(u);
        const w0 = w * 0.90, yC = fnC(u), yG = fnG(u);
        for (let j = 0; j < 2; j++) {
          const k = j === 0 ? k0 : k1;
          const xBase = w0 + (w - w0) * k + sin(PI * k) * bulge * min(1, w);
          const x = xOff + s * max(0.01, xBase + outOff);
          const y = yC + (yG - yC) * k;
          p.push(x, y, z);
          uv.push(z * 0.3, k);
        }
      }
      for (let i = 0; i < segs; i++) {
        const q = o + i * 2, r = q + 2;
        ix.push(q, q + 1, r, r, q + 1, r + 1);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return add(g, mat);
  }

  let wheel = null, throt = null, flagMesh = null;

  if (def.id === 'jetski') {
    const Z = (u) => -1.78 + 3.64 * u;
    const wd = (u) => 0.64 * (u < 0.45 ? 0.96 : pow(max(0, 1 - pow((u - 0.45) / 0.55, 2.2)), 0.72));
    const ky = (u) => -0.26 + pow(max(0, u - 0.56) / 0.44, 2.3) * 0.62;
    const cy = (u) => -0.02 + pow(max(0, u - 0.55) / 0.45, 1.9) * 0.42;
    const gy = (u) => 0.34 + 0.22 * u * (1 - 0.25 * u);

    loftHull(Z, wd, (u) => [0, ky(u)], (u) => [wd(u) * 0.92, cy(u)], gy, 0, 1, red, 4, 0, 0.55, 32);
    loftHull(Z, wd, (u) => [wd(u) * 0.92, cy(u)], (u) => [wd(u), gy(u)], gy, 0, 1, white, 5, 0.045, 0.65, 32);
    loftHull(Z, wd, (u) => [wd(u), gy(u)], (u) => [0, gy(u) + 0.14], gy, 0.52, 1, white, 4, 0, 0.55, 26);
    // Heavy black bumper rub-rail & curved hull accent stripe
    for (const s of [1, -1]) {
      tube([0, 0.2, 0.45, 0.72, 0.9, 1].map((u) => V3(s * wd(u), gy(u), Z(u))), 0.052, black, group, 22);
    }
    hullBand(Z, wd, cy, gy, 0.04, 0.86, 0.52, 0.76, 0.045, 0.012, accentPaint, 24);
    // Contoured hull floor & stern step matching exact hull taper
    deckSlab(Z, wd, 0.01, 0.56, 0.06, 0.12, 0.30, darkMetal, 20, 0.6);
    add(new T.BoxGeometry(1.12, 0.34, 0.10), white, 0, 0.17, -1.73);
    add(new T.BoxGeometry(1.06, 0.04, 0.38), wood, 0, 0.29, -1.56);
    // Footwell grip strips (strictly within parallel mid-hull section!)
    for (const s of [-1, 1]) add(new T.BoxGeometry(0.18, 0.03, 1.32), black, s * 0.40, 0.31, -0.58);
    // Sculpted sporty nose cowl & tinted deflector (shifted forward for clean rider legroom!)
    cush(0.56, 0.20, 0.88, navy, 0, 0.60, 0.72).rotation.x = 0.22;
    cush(0.34, 0.05, 0.58, accentPaint, 0, 0.71, 0.74).rotation.x = 0.24;
    const shield = add(new T.BoxGeometry(0.40, 0.20, 0.04), glass, 0, 0.86, 0.46);
    shield.rotation.x = -0.78; shield.renderOrder = 3;
    // Two-up tandem straddle racing saddle on sculpted pedestal fairing (clean clearance for both riders!)
    cush(0.50, 0.22, 1.44, navy, 0, 0.42, -0.50);
    cush(0.44, 0.12, 1.36, leather, 0, 0.55, -0.52);
    cush(0.42, 0.06, 0.52, navy, 0, 0.63, -0.92);
    cush(0.46, 0.04, 0.12, accentPaint, 0, 0.61, -0.54);
    // Handlebars (mapped to `wheel` so steering visibly turns the bars!)
    wheel = new T.Group(); wheel.position.set(0, 1.00, 0.24); group.add(wheel);
    add(new T.CylinderGeometry(0.036, 0.045, 0.26, 10), black, 0, -0.11, 0.04, wheel);
    tube([V3(-0.38, 0.02, -0.06), V3(-0.18, 0.05, 0.03), V3(0, 0.03, 0.04), V3(0.18, 0.05, 0.03), V3(0.38, 0.02, -0.06)], 0.022, black, wheel, 14);
    for (const s of [-1, 1]) add(new T.CylinderGeometry(0.027, 0.027, 0.14, 8), accentPaint, s * 0.34, 0.022, -0.045, wheel).rotation.z = PI / 2;
    throt = new T.Group(); throt.position.set(-0.32, 1.00, 0.18); group.add(throt);
    add(new T.BoxGeometry(0.04, 0.02, 0.06), chrome, 0, 0, 0, throt);
    // Internal jet pump tunnel + steering nozzle (steers with `motUnits`!)
    const jp = new T.Group(); mot.add(jp); motUnits.push(jp);
    add(new T.CylinderGeometry(0.10, 0.13, 0.36, 14), darkMetal, 0, 0.0, -0.14, jp).rotation.x = PI / 2;
    add(new T.CylinderGeometry(0.06, 0.09, 0.16, 10), chrome, 0, 0.0, -0.34, jp).rotation.x = PI / 2;
    const pr = new T.Group(); pr.position.set(0, 0, -0.22); jp.add(pr); props.push(pr);
    add(new T.BoxGeometry(0.12, 0.02, 0.02), chrome, 0, 0, 0, pr);
    addNavLights(0.36, 0.60, 1.24);
    add(new T.BoxGeometry(0.12, 0.04, 0.04), headLedM, 0, 0.62, 1.48);
    add(new T.SphereGeometry(0.024, 8, 6), underGlowM, 0, -0.05, -1.78);
    tube([V3(-0.22, 0.60, -1.16), V3(-0.20, 0.72, -1.30), V3(0.20, 0.72, -1.30), V3(0.22, 0.60, -1.16)], 0.016, chrome, group, 14);
  } else if (def.id === 'rib') {
    const Z = (u) => -3.5 + 7.2 * u;
    const wd = (u) => 1.02 * (u < 0.55 ? 1.0 : pow(max(0, 1 - pow((u - 0.55) / 0.45, 2.2)), 0.72));
    const ky = (u) => -0.42 + pow(max(0, u - 0.58) / 0.42, 2.3) * 0.86;
    const cy = (u) => -0.08 + pow(max(0, u - 0.58) / 0.42, 2.0) * 0.48;
    const gy = (u) => 0.46 + 0.14 * u * u;

    // Rigid deep-V lower hull + curved contoured teak deck (never pokes through bow!)
    loftHull(Z, wd, (u) => [0, ky(u)], (u) => [wd(u) * 0.92, cy(u)], gy, 0, 1, red, 4, 0, 0.4, 34);
    loftHull(Z, wd, (u) => [wd(u) * 0.92, cy(u)], (u) => [wd(u), gy(u)], gy, 0, 1, white, 5, 0.02, 0.45, 34);
    deckSlab(Z, wd, 0.01, 0.94, 0.04, -0.04, 0.08, wood, 28, 0.50);
    add(new T.BoxGeometry(2.04, 0.56, 0.16), white, 0, 0.25, -3.44);
    // Signature HUGE segmented Hypalon inflatable side & bow pontoons hugging hull snugly!
    const tubePts = [];
    for (let i = 0; i <= 10; i++) { const u = i / 10; tubePts.push(V3(wd(u) + 0.20, gy(u) - 0.02, Z(u))); }
    tubePts.push(V3(0, gy(1) + 0.05, Z(1) + 0.10));
    for (let i = 10; i >= 0; i--) { const u = i / 10; tubePts.push(V3(-(wd(u) + 0.20), gy(u) - 0.02, Z(u))); }
    tube(tubePts, 0.34, navy, group, 52);
    // Tapered stern end-cones, collar straps & curved pontoon rub-bands
    for (const s of [1, -1]) {
      const sternEndX = s * (wd(0) + 0.20);
      const cone = add(new T.ConeGeometry(0.34, 0.64, 16), navy, sternEndX, gy(0) - 0.02, Z(0) - 0.30);
      cone.rotation.x = -PI / 2;
      for (const zp of [-2.4, -0.8, 0.6]) {
        const uu = (zp + 3.5) / 7.2;
        const px = s * (wd(uu) + 0.20);
        add(new T.TorusGeometry(0.345, 0.026, 8, 18), black, px, gy(uu) - 0.02, zp);
      }
      // Side rescue collar band wrapped around straight mid-pontoon cylinder
      for (const zp of [-1.6, -0.1]) {
        const uu = (zp + 3.5) / 7.2;
        const band = add(new T.CylinderGeometry(0.352, 0.352, 0.65, 16, 1, true), accentPaint, s * (wd(uu) + 0.20), gy(uu) - 0.02, zp);
        band.rotation.x = PI / 2;
      }
      tube([V3(s * 1.18, 0.88, -2.5), V3(s * 1.22, 0.92, -0.6), V3(s * 1.10, 0.94, 0.6)], 0.016, white, group, 14);
    }
    // Center jockey console + grab rail + smoked screen
    cush(0.96, 0.76, 0.72, white, 0, 0.46, 0.72);
    cush(0.88, 0.10, 0.68, navy, 0, 0.86, 0.72);
    const ws = add(new T.BoxGeometry(0.86, 0.48, 0.04), glass, 0, 1.14, 0.88);
    ws.rotation.x = -0.35; ws.renderOrder = 3;
    tube([V3(-0.46, 0.84, 0.94), V3(-0.46, 1.42, 0.74), V3(0.46, 1.42, 0.74), V3(0.46, 0.84, 0.94)], 0.022, chrome, group, 16);
    makeCaptainChair(-0.38, 0.06, -0.26, 0.50);
    makeCaptainChair(0.38, 0.06, -0.26, 0.50);
    cush(1.42, 0.22, 0.64, leather, 0, 0.34, -1.9);
    // Heavy aft rescue A-frame rollbar + rotating amber/white strobe dome
    for (const s of [1, -1]) {
      tube([V3(s * 0.98, 0.52, -2.8), V3(s * 0.88, 1.65, -2.65), V3(s * 0.68, 2.38, -2.35)], 0.048, darkMetal, group, 14);
      tube([V3(s * 0.98, 0.52, -2.1), V3(s * 0.76, 1.65, -2.25), V3(s * 0.68, 2.38, -2.35)], 0.032, darkMetal, group, 14);
    }
    tube([V3(-0.68, 2.38, -2.35), V3(0, 2.46, -2.35), V3(0.68, 2.38, -2.35)], 0.052, accentPaint, group, 12);
    radome = new T.Group(); radome.position.set(0, 2.58, -2.35); group.add(radome);
    add(new T.CylinderGeometry(0.28, 0.30, 0.12, 18), white, 0, 0, 0, radome);
    add(new T.CylinderGeometry(0.08, 0.10, 0.12, 12), rescueAmberM, 0, 0.12, 0, radome);
    wheel = makeWheel(-0.38, 0.82, 0.44);
    throt = makeThrottle(-0.08, 0.68, 0.42);
    addOutboard(-0.42, 1.06, darkMetal);
    addOutboard(0.42, 1.06, darkMetal);
    flagMesh = makeFlag(0.88, 0.62, -3.28);
    addNavLights(1.06, 0.78, 1.80);
    for (const s of [-1, 1]) {
      add(new T.SphereGeometry(0.03, 8, 6), deckLedM, s * 0.42, 2.34, -2.35);
      add(new T.BoxGeometry(0.14, 0.05, 0.04), headLedM, s * 0.30, 0.90, 1.08);
      add(new T.CircleGeometry(0.09, 12), underGlowM, s * 0.56, -0.05, -3.50).rotation.y = PI;
    }
  } else if (def.id === 'catamaran') {
    const Z = (u) => -4.3 + 8.8 * u;
    const spW = (u) => 0.62 * (u < 0.6 ? 1.0 : pow(max(0, 1 - pow((u - 0.6) / 0.4, 2.0)), 0.68));
    const ky = (u) => -0.46 + pow(max(0, u - 0.62) / 0.38, 2.2) * 0.90;
    const cy = (u) => -0.08 + pow(max(0, u - 0.62) / 0.38, 2.0) * 0.52;
    const gy = (u) => 0.66 + 0.14 * sin(u * PI * 0.85);
    const outerW = (u) => 1.24 + spW(u) * 0.82;

    // TWO true sculpted catamaran sponson hulls with curved side bands!
    for (const xOff of [-1.24, 1.24]) {
      loftHull(Z, spW, (u) => [0, ky(u)], (u) => [spW(u) * 0.9, cy(u)], gy, 0, 1, red, 3, 0, 0.34, 34, xOff);
      loftHull(Z, spW, (u) => [spW(u) * 0.9, cy(u)], (u) => [spW(u), gy(u)], gy, 0, 1, white, 5, 0.04, 0.36, 34, xOff);
      loftHull(Z, spW, (u) => [spW(u), gy(u)], (u) => [0, gy(u) + 0.08], gy, 0, 1, white, 3, 0, 0.34, 28, xOff);
      // Curved outer accent bands hugging each sponson (no floating straight bars!)
      const sgn = Math.sign(xOff);
      const pN = [], ixN = [], pA = [], ixA = [];
      for (let i = 0; i <= 26; i++) {
        const u = 0.02 + 0.88 * (i / 26), z = Z(u), w = spW(u), yC = cy(u), yG = gy(u);
        for (const [k, p, ix] of [[0.38, pN, ixN], [0.56, pN, ixN], [0.60, pA, ixA], [0.70, pA, ixA]]) {
          const xb = xOff + sgn * (w * 0.9 + w * 0.1 * k + sin(PI * k) * 0.04 * min(1, w) + 0.015);
          p.push(xb, yC + (yG - yC) * k, z);
        }
        if (i < 26) { const q = i * 2; ixN.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); ixA.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
      }
      const gN = new T.BufferGeometry(); gN.setAttribute('position', new T.Float32BufferAttribute(pN, 3)); gN.setIndex(ixN); gN.computeVertexNormals(); add(gN, navy);
      const gA = new T.BufferGeometry(); gA.setAttribute('position', new T.Float32BufferAttribute(pA, 3)); gA.setIndex(ixA); gA.computeVertexNormals(); add(gA, accentPaint);
      // Swim step & closed sponson transom
      add(new T.BoxGeometry(0.92, 0.06, 0.52), wood, xOff, 0.12, -4.46);
      add(new T.BoxGeometry(1.18, 1.12, 0.16), white, xOff, 0.10, -4.28);
    }
    // Contoured central aerodynamic wing-bridge deck + teak deck inlay (zero overhanging corners!)
    deckSlab(Z, outerW, 0.02, 0.86, 0.16, 0.56, 0.80, white, 24, 0.30);
    deckSlab(Z, outerW, 0.04, 0.80, 0.32, 0.78, 0.83, wood, 24, 0.42);
    cush(2.12, 0.08, 1.72, leather, 0, 0.87, 1.50);
    cush(2.32, 0.04, 0.14, accentPaint, 0, 0.89, 0.62);
    // Raised cockpit bulkhead + wraparound smoked canopy (seats cleanly ON deck y=0.82!)
    add(new T.BoxGeometry(2.50, 0.52, 0.14), navy, 0, 1.09, 0.88);
    const canopy = add(new T.CylinderGeometry(1.18, 1.32, 0.50, 28, 1, true, -1.25, 2.50), glass, 0, 1.56, -0.05);
    canopy.scale.set(1.02, 1, 1.08); canopy.renderOrder = 3;
    tube([V3(-1.26, 1.34, 0.32), V3(-0.96, 1.82, 0.62), V3(0, 1.90, 0.80), V3(0.96, 1.82, 0.62), V3(1.26, 1.34, 0.32)], 0.028, darkMetal, group, 20);
    // Wide-spaced captain chairs cleanly ON top of teak bridge deck (y=0.82!) + aft lounge sofa
    makeCaptainChair(-0.62, 0.82, -0.15, 0.58);
    makeCaptainChair(0.62, 0.82, -0.15, 0.58);
    cush(2.32, 0.24, 0.70, leather, 0, 0.96, -2.95);
    cush(2.32, 0.48, 0.16, leather, 0, 1.28, -3.28).rotation.x = -0.16;
    // Sleek cat radar spoiler arch raised to clear seated crew!
    for (const s of [1, -1]) {
      tube([V3(s * 1.48, 0.82, -1.5), V3(s * 1.34, 2.18, -1.2), V3(s * 1.08, 2.74, -1.0)], 0.052, white, group, 14);
    }
    tube([V3(-1.10, 2.74, -1.0), V3(0, 2.80, -0.96), V3(1.10, 2.74, -1.0)], 0.056, navy, group, 14);
    radome = new T.Group(); radome.position.set(0, 2.92, -0.96); group.add(radome);
    add(new T.CylinderGeometry(0.32, 0.34, 0.13, 20), white, 0, 0, 0, radome);
    add(new T.TorusGeometry(0.33, 0.015, 6, 24), accentPaint, 0, 0.01, 0, radome).rotation.x = PI / 2;
    wheel = makeWheel(-0.62, 1.58, 0.47);
    throt = makeThrottle(-1.02, 1.44, 0.44);
    addOutboard(-1.24, 1.15);
    addOutboard(1.24, 1.15);
    flagMesh = makeFlag(1.42, 0.84, -3.95);
    addNavLights(1.56, 0.92, 2.6);
    for (const s of [-1, 1]) {
      add(new T.BoxGeometry(0.18, 0.05, 0.04), headLedM, s * 1.24, 0.76, 3.65);
      add(new T.CircleGeometry(0.12, 12), underGlowM, s * 1.24, -0.06, -4.32).rotation.y = PI;
      add(new T.SphereGeometry(0.032, 8, 6), deckLedM, s * 0.78, 2.70, -1.0);
    }
  } else if (def.id === 'cigarette') {
    const Z = (u) => -4.55 + 9.8 * u;
    const wd = (u) => 1.18 * (u < 0.42 ? 1.0 : pow(max(0, 1 - pow((u - 0.42) / 0.58, 1.85)), 0.86));
    const ky = (u) => -0.54 + pow(max(0, u - 0.50) / 0.50, 2.3) * 1.04;
    const cy = (u) => -0.14 + pow(max(0, u - 0.50) / 0.50, 2.0) * 0.56;
    const gy = (u) => 0.62 + 0.16 * u;

    // Razor-long needle-nose offshore racing hull + curved accent stripe
    loftHull(Z, wd, (u) => [0, ky(u)], (u) => [wd(u) * 0.86, cy(u)], gy, 0, 1, red, 4, 0, 0.28, 48);
    loftHull(Z, wd, (u) => [wd(u) * 0.86, cy(u)], (u) => [wd(u), gy(u)], gy, 0, 1, white, 7, 0.045, 0.30, 48);
    loftHull(Z, wd, (u) => [wd(u), gy(u)], (u) => [0, gy(u) + 0.20], gy, 0.38, 1, white, 6, 0, 0.32, 40);
    hullBand(Z, wd, cy, gy, 0.02, 0.88, 0.56, 0.70, 0.045, 0.015, accentPaint, 36);
    for (const s of [-1, 1]) {
      // Raised twin V12 scoops pitched to match upward bow slope
      cush(0.30, 0.12, 2.85, navy, s * 0.32, 0.90, 1.38).rotation.x = -0.016;
      tube([0, 0.22, 0.48, 0.72, 0.9, 1].map((u) => V3(s * wd(u), gy(u), Z(u))), 0.036, black, group, 26);
    }
    // Aft-set racing cockpit + contoured teak floor
    deckSlab(Z, wd, 0.02, 0.39, 0.16, 0.00, 0.07, wood, 16, 0.48);
    add(new T.BoxGeometry(2.26, 0.64, 0.18), white, 0, 0.28, -4.48);
    add(new T.BoxGeometry(2.12, 0.62, 0.16), navy, 0, 0.42, -0.78);
    const fairing = add(new T.CylinderGeometry(0.88, 1.06, 0.32, 24, 1, true, -1.25, 2.5), glass, 0, 0.94, -1.35);
    fairing.rotation.x = -0.18; fairing.renderOrder = 3;
    tube([V3(-1.02, 0.82, -1.25), V3(-0.74, 1.12, -0.88), V3(0, 1.18, -0.72), V3(0.74, 1.12, -0.88), V3(1.02, 0.82, -1.25)], 0.024, chrome, group, 18);
    // Side-by-side bolstered racing seats + padded engine sunpad
    makeCaptainChair(-0.46, 0.06, -1.55, 0.54);
    makeCaptainChair(0.46, 0.06, -1.55, 0.54);
    cush(1.88, 0.26, 1.38, leather, 0, 0.58, -3.55);
    cush(1.90, 0.05, 0.16, accentPaint, 0, 0.72, -2.92);
    for (const s of [-1, 1]) {
      add(new T.CylinderGeometry(0.075, 0.065, 0.32, 12), chrome, s * 0.78, 0.18, -4.60).rotation.x = PI / 2;
      add(new T.CircleGeometry(0.08, 12), underGlowM, s * 0.66, -0.08, -4.58).rotation.y = PI;
    }
    wheel = makeWheel(-0.46, 0.82, -0.93, 0.16);
    throt = makeThrottle(-0.84, 0.68, -0.96);
    addOutboard(-0.58, 1.05, black);
    addOutboard(0.0, 1.10, navy);
    addOutboard(0.58, 1.05, black);
    flagMesh = makeFlag(0.96, 0.64, -4.25);
    addNavLights(0.84, 0.80, 3.0);
    add(new T.BoxGeometry(0.24, 0.04, 0.04), headLedM, 0, 0.81, 4.86);
  } else if (def.id === 'yacht') {
    const Z = (u) => -5.7 + 11.8 * u;
    const wd = (u) => 1.96 * (u < 0.58 ? 0.94 + 0.06 * u : pow(max(0, 1 - pow((u - 0.58) / 0.42, 2.2)), 0.78));
    const ky = (u) => -0.78 + pow(max(0, u - 0.62) / 0.38, 2.2) * 1.32;
    const cy = (u) => -0.22 + pow(max(0, u - 0.60) / 0.40, 2.0) * 0.80;
    const gy = (u) => 1.28 + 0.28 * u * u;
    const glassHullM = PMGlass(T, lin);
    // Clean yacht superstructure gelcoat so hull striping stays on the hull topsides instead of vertically streaking pillars!
    const cabinM = new T.MeshPhysicalMaterial({ color: lin('#F4F1EA'), roughness: 0.18, metalness: 0.04, clearcoat: 0.92, side: T.DoubleSide });

    // High-freeboard luxury yacht hull
    loftHull(Z, wd, (u) => [0, ky(u)], (u) => [wd(u) * 0.9, cy(u)], gy, 0, 1, red, 4, 0, 0.22, 48);
    loftHull(Z, wd, (u) => [wd(u) * 0.9, cy(u)], (u) => [wd(u), gy(u)], gy, 0, 1, white, 8, 0.06, 0.24, 48);
    // Exact curved main deck + teak deck inlay following wd(u) seamlessly (ZERO protruding rectangular corners!)
    deckSlab(Z, wd, 0.005, 0.975, 0.03, 1.18, 1.30, white, 34, 0.28);
    deckSlab(Z, wd, 0.015, 0.945, 0.12, 1.29, 1.33, wood, 34, 0.42);
    // Subtle curved foredeck camber cap hugging bow gunwale line
    loftHull(Z, wd, (u) => [wd(u), gy(u)], (u) => [0, gy(u) + 0.14], gy, 0.56, 1, cabinM, 5, 0, 0.26, 36);
    // Curved transom + wide aft swim platform
    add(new T.BoxGeometry(wd(0) * 1.98, 1.34, 0.20), white, 0, 0.65, -5.66);
    add(new T.BoxGeometry(wd(0) * 1.88, 0.12, 1.05), wood, 0, 0.16, -6.12);
    // Curved hull panoramic windows, accent pinstripe & navy strake (hug exact lofted curve!)
    hullBand(Z, wd, cy, gy, 0.18, 0.68, 0.46, 0.72, 0.06, 0.014, glassHullM, 26);
    hullBand(Z, wd, cy, gy, 0.22, 0.64, 0.52, 0.65, 0.06, 0.006, winGlowM, 20);
    hullBand(Z, wd, cy, gy, 0.02, 0.90, 0.80, 0.86, 0.06, 0.016, accentPaint, 34);
    hullBand(Z, wd, cy, gy, 0.02, 0.88, 0.24, 0.30, 0.06, 0.014, navy, 34);
    // Continuous gunwale rub rail & stainless bow pulpit stanchions seated EXACTLY on gy(u) / wd(u)!
    for (const s of [1, -1]) {
      tube([0, 0.2, 0.42, 0.62, 0.78, 0.9, 1].map((u) => V3(s * (wd(u) - 0.02), gy(u) + 0.02, Z(u))), 0.036, black, group, 28);
      const railUs = [0.30, 0.50, 0.68, 0.82, 0.92, 0.97];
      tube(railUs.map((u) => V3(s * max(0.08, wd(u) - 0.10), gy(u) + 0.50, Z(u))), 0.024, chrome, group, 24);
      for (const u of [0.30, 0.50, 0.68, 0.82, 0.92]) {
        const px = s * max(0.08, wd(u) - 0.10), py = gy(u);
        add(new T.CylinderGeometry(0.016, 0.016, 0.50, 6), chrome, px, py + 0.25, Z(u));
      }
    }
    // Foredeck twin luxury sun loungers — cleanly sized & seated ON top of curved foredeck slope!
    const lMidZ = 2.65, lU = (lMidZ + 5.7) / 11.8;
    const lDeckY = gy(lU) + 0.13;
    for (const s of [-0.52, 0.52]) {
      cush(0.84, 0.11, 1.92, leather, s, lDeckY + 0.05, lMidZ).rotation.x = -0.055;
      cush(0.86, 0.04, 0.10, accentPaint, s, lDeckY + 0.08, lMidZ - 0.90).rotation.x = -0.055;
    }
    // Main deckhouse salon superstructure (crisp cabin gelcoat + flush panoramic dark glass + mullions!)
    cush(2.96, 1.12, 5.2, cabinM, 0, 1.88, -0.95);
    for (const s of [1, -1]) {
      add(new T.BoxGeometry(0.03, 0.62, 4.10), glassHullM, s * 1.485, 1.92, -0.88);
      add(new T.BoxGeometry(0.02, 0.42, 3.60), winGlowM, s * 1.45, 1.92, -0.88);
      for (const mz of [-2.2, -0.88, 0.44]) add(new T.BoxGeometry(0.05, 0.66, 0.12), cabinM, s * 1.49, 1.92, mz);
    }
    // Front salon windshield flush on cabin bow face
    const sws = add(new T.BoxGeometry(2.54, 0.58, 0.06), glassHullM, 0, 1.98, 1.66);
    sws.rotation.x = -0.22;
    // Upper FLYBRIDGE roof slab (top at y=2.47) + raised non-overlapping teak deck (y=2.48..2.52!)
    cush(3.16, 0.18, 6.0, cabinM, 0, 2.38, -1.10);
    add(new T.BoxGeometry(2.68, 0.04, 4.55), wood, 0, 2.50, -1.35);
    // Aft deck dining sofa seated cleanly on main teak deck (y=1.33)
    cush(2.68, 0.28, 0.74, leather, 0, 1.49, -4.85);
    cush(2.68, 0.46, 0.16, leather, 0, 1.78, -5.18);
    // Flybridge continuous perimeter stainless safety rail + hardtop pillars anchored at y=2.52!
    for (const s of [-1, 1]) {
      tube([V3(s * 1.38, 3.04, 0.68), V3(s * 1.38, 3.04, -3.55), V3(0, 3.04, -3.55)], 0.022, chrome, group, 16);
      for (const zp of [0.60, -0.60, -1.80, -3.00, -3.55]) add(new T.CylinderGeometry(0.015, 0.015, 0.52, 6), chrome, s * 1.38, 2.78, zp);
      // Clean white hardtop pillars anchored firmly on flybridge deck y=2.52 up to roof y=4.26!
      add(new T.CylinderGeometry(0.045, 0.055, 1.74, 8), cabinM, s * 1.18, 3.39, -0.15);
      add(new T.CylinderGeometry(0.052, 0.068, 1.80, 8), cabinM, s * 1.24, 3.39, -2.45).rotation.x = 0.16;
    }
    cush(2.74, 0.14, 3.35, cabinM, 0, 4.26, -1.35);
    // Flybridge console & windshield
    const fws = add(new T.BoxGeometry(2.38, 0.46, 0.06), glass, 0, 2.90, 0.72);
    fws.rotation.x = -0.35; fws.renderOrder = 3;
    cush(1.48, 0.64, 0.60, navy, 0, 2.84, 0.30);
    // Flybridge seats ON exact teak deck y=2.51 (matches crew.y=2.51 — ZERO clipping legs!)
    makeCaptainChair(-0.54, 2.51, -0.60, 0.58);
    makeCaptainChair(0.54, 2.51, -0.60, 0.58);
    wheel = makeWheel(-0.54, 3.27, 0.02, 0.19);
    throt = makeThrottle(-0.98, 3.13, -0.02);
    // Rotating radar mast + twin satcom domes
    radome = new T.Group(); radome.position.set(0, 4.48, -1.2); group.add(radome);
    add(new T.CylinderGeometry(0.42, 0.45, 0.16, 20), cabinM, 0, 0, 0, radome);
    add(new T.TorusGeometry(0.43, 0.018, 6, 24), accentPaint, 0, 0.01, 0, radome).rotation.x = PI / 2;
    for (const s of [-0.72, 0.72]) add(new T.SphereGeometry(0.24, 12, 10), cabinM, s, 4.50, -1.65);
    add(new T.CylinderGeometry(0.018, 0.024, 0.65, 8), chrome, 0, 4.82, -1.2);
    add(new T.SphereGeometry(0.055, 10, 8), mastGlowM, 0, 5.18, -1.2);
    // Twin heavy stern-drive thruster pods (beneath swim platform)
    for (const mx of [-0.95, 0.95]) {
      const u = new T.Group(); u.position.x = mx; mot.add(u); motUnits.push(u);
      add(new T.CylinderGeometry(0.14, 0.10, 0.52, 12), darkMetal, 0, -0.24, 0, u).rotation.x = PI / 2;
      const pr = new T.Group(); pr.position.set(0, -0.24, -0.28); u.add(pr); props.push(pr);
      for (let i = 0; i < 4; i++) {
        const h = new T.Group(); h.rotation.z = i * PI / 2; pr.add(h);
        add(new T.BoxGeometry(0.10, 0.22, 0.018), chrome, 0, 0.12, 0, h).rotation.y = 0.52;
      }
      add(new T.CircleGeometry(0.16, 12), underGlowM, mx * 0.95, -0.02, -5.78).rotation.y = PI;
    }
    flagMesh = makeFlag(1.62, 1.38, -5.45, 1.5);
    addNavLights(1.56, 2.58, 0.62);
    for (const s of [-1, 1]) {
      add(new T.SphereGeometry(0.04, 8, 6), deckLedM, s * 0.92, 4.18, -1.3);
      add(new T.BoxGeometry(0.24, 0.06, 0.04), headLedM, s * 0.72, 1.50, 5.6);
    }
  }

  return {
    group,
    mot,
    motUnits,
    props,
    wheel,
    throt,
    radome,
    flagMesh,
    deckLedM,
    underGlowM,
    headLedM,
    mastGlowM,
  };
}

function PMGlass(T, lin) {
  return new T.MeshPhysicalMaterial({
    color: lin('#0e1d2a'),
    roughness: 0.04,
    metalness: 0.85,
    clearcoat: 1,
    side: T.DoubleSide,
  });
}
