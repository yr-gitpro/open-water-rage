import * as THREE from 'three';

const { sin, cos, abs, max, min, PI } = Math;

function clamp(v, a, b) {
  return min(b, max(a, v));
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 1. Sweeping Coastal Leaning Coconut Palm Trunk (~440 tris, outward normals verified!)
 *    Matches real beach palms: fibrous dark root-ball flare -> graceful sweeping silver-grey arc -> slender crown!
 */
export function createPalmTrunkGeo() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, -0.55, 0),
    new THREE.Vector3(0.18, 0.75, 0.03),
    new THREE.Vector3(0.74, 2.25, -0.02),
    new THREE.Vector3(1.28, 3.85, 0.02),
    new THREE.Vector3(1.62, 5.15, 0.01),
    new THREE.Vector3(1.75, 6.18, 0),
  ]);
  const rings = 22;
  const radSegs = 10;
  const frames = curve.computeFrenetFrames(rings, false);
  const pos = [], uv = [], col = [], idx = [];

  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const c = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Pronounced dark fibrous root-ball flare at sand base, slender graceful middle waist, natural crown swell
    const buttress = Math.exp(-t * 9.5) * 0.22;
    const crownSwell = Math.exp(-Math.pow((t - 0.96) / 0.065, 2)) * 0.055;
    const ringRidge = Math.sin(t * 22.0 * Math.PI * 2.0) * 0.012 * (1 - t * 0.25);
    const rBase = 0.205 * (1.0 - t * 0.42) + buttress + crownSwell + ringRidge;
    // Darker fibrous root collar right at ground -> sunlit silver-grey trunk -> shadowed crown heart
    const rootDark = Math.exp(-t * 14.0) * 0.48;
    const ao = clamp(0.84 + 0.16 * min(1, t * 2.2) - rootDark - crownSwell * 1.6, 0.34, 1.0);

    for (let j = 0; j <= radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      const flute = buttress * 0.32 * Math.sin(a * 5.0 + 0.4);
      const r = rBase + flute;
      const ca = cos(a), sa = sin(a);
      const nx = N.x * ca + B.x * sa;
      const ny = N.y * ca + B.y * sa;
      const nz = N.z * ca + B.z * sa;
      pos.push(c.x + nx * r, c.y + ny * r, c.z + nz * r);
      uv.push(j / radSegs, t * 3.4);
      col.push(ao, ao * 0.99, ao * 0.97);
    }
  }
  // Right-handed Frenet frame: (q, q+1, w) produces verified OUTWARD normals!
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radSegs; j++) {
      const q = i * (radSegs + 1) + j;
      const w = q + radSegs + 1;
      idx.push(q, q + 1, w, w, q + 1, w + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 2. Lush Feathery 16-Frond Coastal Coconut Crown (3 tiers: emerald shoots, wide canopy, sun-bleached golden lower fronds!)
 */
export function createPalmFrondGeo() {
  const pos = [], nrm = [], uv = [], col = [], idx = [];
  const rand = mulberry32(777);

  // [count, angleOffset, lenMin, lenMax, lift, droop, width, tintRGB]
  const tiers = [
    [4, 0.25, 2.55, 3.05, 1.85, 0.78, 0.86, [0.96, 1.06, 0.86]], // upright fresh emerald shoots
    [6, 0.62, 3.35, 4.05, 1.25, 1.75, 1.05, [1.02, 1.02, 0.82]], // wide sweeping sunlit canopy
    [6, 0.08, 3.15, 3.85, 0.48, 2.55, 1.02, [1.24, 1.02, 0.56]], // mature sun-bleached golden-amber drooping fronds!
  ];

  const segs = 6;
  let vBase = 0;

  for (const [count, aOff, lMin, lMax, liftBase, droopBase, wBase, tint] of tiers) {
    for (let f = 0; f < count; f++) {
      const a = (f / count) * Math.PI * 2 + aOff + (rand() - 0.5) * 0.34;
      const ca = cos(a), sa = sin(a);
      const tx = -sa, tz = ca;
      const len = lMin + rand() * (lMax - lMin);
      const lift = liftBase + (rand() - 0.5) * 0.24;
      const droop = droopBase + (rand() - 0.5) * 0.30;
      const wHalf = wBase * (0.9 + rand() * 0.22);
      const roll = (rand() - 0.5) * 0.36;
      const goldShift = droopBase > 2.0 ? (0.88 + rand() * 0.24) : (rand() < 0.22 ? 1.15 : 1.0);
      const tr = tint[0] * goldShift;
      const tg = tint[1] * (goldShift > 1.08 ? 0.96 : 1.0);
      const tb = tint[2] * (goldShift > 1.08 ? 0.76 : 1.0);

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const r = t * len;
        const yCenter = Math.sin(t * 2.1) * lift - Math.pow(t, 2.15) * droop;
        // Natural hanging V-drape so feathery pinnate leaflets hang downward like real coconut fronds!
        const vDrop = 0.22 * Math.sin(t * Math.PI) + 0.14 * t;
        const tw = roll * t;
        const cw = cos(tw), sw = sin(tw);
        const ao = 0.58 + 0.46 * Math.pow(t, 0.62);

        const cx = ca * r;
        const cz = sa * r;
        const vCoord = 1.0 - t;

        for (const [side, uCoord] of [[-1, 0.0], [0, 0.5], [1, 1.0]]) {
          const sx = side * wHalf;
          const sy = side === 0 ? 0.05 * Math.sin(t * Math.PI) : -vDrop;
          const rx = sx * cw - sy * sw;
          const ry = sx * sw + sy * cw;
          pos.push(cx + tx * rx, yCenter + ry, cz + tz * rx);
          const nx = ca * 0.35 + tx * side * 0.38;
          const ny = 0.84 - t * 0.38;
          const nz = sa * 0.35 + tz * side * 0.38;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nrm.push(nx / nl, ny / nl, nz / nl);
          uv.push(uCoord, vCoord);
          col.push(tr * ao, tg * ao, tb * ao);
        }
      }
      for (let i = 0; i < segs; i++) {
        const r0 = vBase + i * 3;
        const r1 = r0 + 3;
        idx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
        idx.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
      }
      vBase += (segs + 1) * 3;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.translate(1.75, 6.15, 0);
  return g;
}

export function createCoconutGeo() {
  const g = new THREE.SphereGeometry(0.145, 7, 5);
  g.scale(0.92, 1.18, 0.92);
  return g;
}

/**
 * 3. Lean 3D Arching Tropical Fern / Palmetto Rosette
 */
export function createBushGeo() {
  const pos = [], nrm = [], uv = [], col = [], idx = [];
  const rand = mulberry32(911);
  let vBase = 0;

  const tiers = [
    [4, 0.2, 0.62, 0.84, 0.78, 0.36, 0.27],
    [6, 0.5, 0.85, 1.18, 0.54, 0.68, 0.34],
  ];
  const segs = 3;

  for (const [count, aOff, lMin, lMax, liftBase, droopBase, wBase] of tiers) {
    for (let f = 0; f < count; f++) {
      const a = (f / count) * Math.PI * 2 + aOff + (rand() - 0.5) * 0.28;
      const ca = cos(a), sa = sin(a);
      const tx = -sa, tz = ca;
      const len = lMin + rand() * (lMax - lMin);
      const lift = liftBase + (rand() - 0.5) * 0.15;
      const droop = droopBase + (rand() - 0.5) * 0.16;
      const wHalf = wBase * (0.9 + rand() * 0.2);
      const shade = 0.88 + rand() * 0.22;

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const r = t * len;
        const yCenter = Math.max(-0.04, -0.04 + Math.sin(t * 2.05) * lift - t * t * droop);
        const vDrop = 0.05 * Math.sin(t * Math.PI);
        const ao = (0.64 + 0.42 * Math.pow(t, 0.6)) * shade;

        const cx = ca * r;
        const cz = sa * r;
        const vCoord = 1.0 - t;

        for (const [side, uCoord] of [[-1, 0.0], [0, 0.5], [1, 1.0]]) {
          const sx = side * wHalf;
          const sy = side === 0 ? 0.025 : -vDrop;
          pos.push(cx + tx * sx, yCenter + sy, cz + tz * sx);
          const nx = ca * 0.4 + tx * side * 0.25;
          const ny = 0.88 - t * 0.28;
          const nz = sa * 0.4 + tz * side * 0.25;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nrm.push(nx / nl, ny / nl, nz / nl);
          uv.push(uCoord, vCoord);
          col.push(ao * 0.92, ao * 1.02, ao * 0.84);
        }
      }
      for (let i = 0; i < segs; i++) {
        const r0 = vBase + i * 3;
        const r1 = r0 + 3;
        idx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
        idx.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
      }
      vBase += (segs + 1) * 3;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/**
 * 4. Windswept Coastal Hardwood Trunk (outward normals verified!)
 */
export function createHardwoodTrunkGeo() {
  const pos = [], nrm = [], uv = [], col = [], idx = [];
  let vBase = 0;

  function addBranch(pts, r0, r1, segs = 5, radSegs = 6) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const frames = curve.computeFrenetFrames(segs, false);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = curve.getPointAt(t);
      const N = frames.normals[i], B = frames.binormals[i];
      const r = r0 + (r1 - r0) * t + (i === 0 ? r0 * 0.25 : 0);
      const ao = 0.72 + 0.28 * t;
      for (let j = 0; j <= radSegs; j++) {
        const a = (j / radSegs) * Math.PI * 2;
        const ca = cos(a), sa = sin(a);
        const nx = N.x * ca + B.x * sa, ny = N.y * ca + B.y * sa, nz = N.z * ca + B.z * sa;
        pos.push(c.x + nx * r, c.y + ny * r, c.z + nz * r);
        nrm.push(nx, ny, nz);
        uv.push(j / radSegs, t * 1.5);
        col.push(ao, ao, ao);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radSegs; j++) {
        const q = vBase + i * (radSegs + 1) + j, w = q + radSegs + 1;
        idx.push(q, q + 1, w, w, q + 1, w + 1);
      }
    }
    vBase += (segs + 1) * (radSegs + 1);
  }

  addBranch([
    new THREE.Vector3(0, -0.5, 0),
    new THREE.Vector3(0.08, 0.9, 0.05),
    new THREE.Vector3(-0.04, 2.0, -0.02),
  ], 0.34, 0.19, 6, 7);

  const limbs = [
    [[-0.04, 1.85, -0.02], [0.72, 2.65, 0.45], [1.35, 3.25, 0.82]],
    [[-0.04, 1.90, -0.02], [-0.78, 2.75, 0.38], [-1.42, 3.35, 0.65]],
    [[-0.04, 1.88, -0.02], [0.25, 2.70, -0.82], [0.55, 3.40, -1.45]],
    [[-0.04, 1.95, -0.02], [-0.45, 2.95, -0.65], [-0.85, 3.85, -0.95]],
  ];
  for (const pts of limbs) {
    addBranch(pts.map((p) => new THREE.Vector3(...p)), 0.16, 0.05, 4, 5);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createHardwoodCanopyGeo() {
  const pos = [], nrm = [], uv = [], col = [], idx = [];
  const rand = mulberry32(505);
  let vBase = 0;

  const centers = [
    [1.3, 3.35, 0.8], [-1.35, 3.45, 0.6], [0.55, 3.5, -1.35], [-0.8, 3.9, -0.9],
    [0.0, 4.15, 0.0], [0.85, 3.85, -0.3], [-0.75, 3.75, 0.9], [0.25, 3.55, 1.25],
    [-1.1, 3.15, -0.4], [1.45, 3.05, -0.35], [0.0, 3.35, -1.1], [0.4, 4.2, 0.4],
  ];

  for (const [cx, cy, cz] of centers) {
    const sz = 1.25 + rand() * 0.42;
    const out = new THREE.Vector3(cx, cy - 3.0, cz).normalize();
    const upHint = abs(out.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const right = new THREE.Vector3().crossVectors(upHint, out).normalize();
    const up = new THREE.Vector3().crossVectors(out, right).normalize();
    const spin = rand() * Math.PI * 2;
    const cs = cos(spin), sn = sin(spin);
    const R1 = right.clone().multiplyScalar(cs).addScaledVector(up, sn);
    const U1 = right.clone().multiplyScalar(-sn).addScaledVector(up, cs);

    for (const [lx, ly, u0, v0] of [[-sz, -sz, 0, 0], [sz, -sz, 1, 0], [-sz, sz, 0, 1], [sz, sz, 1, 1]]) {
      const px = cx + R1.x * lx + U1.x * ly;
      const py = cy + R1.y * lx + U1.y * ly;
      const pz = cz + R1.z * lx + U1.z * ly;
      pos.push(px, py, pz);
      const snx = px, sny = py - 2.75, snz = pz;
      const sl = Math.hypot(snx, sny, snz) || 1;
      nrm.push(snx / sl, sny / sl, snz / sl);
      uv.push(u0, v0);
      const ao = Math.min(1.06, 0.62 + Math.max(0, (py - 2.6) / 1.8) * 0.46);
      col.push(ao, ao, ao);
    }
    idx.push(vBase, vBase + 1, vBase + 2, vBase + 1, vBase + 3, vBase + 2);
    vBase += 4;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/**
 * 5. TRUE 3D INDIVIDUAL CURVED GRASS BLADES
 */
export function createGrassTuftGeo() {
  const pos = [], nrm = [], uv = [], col = [], idx = [];
  const rand = mulberry32(4040);
  let vBase = 0;

  const bladeCount = 12;
  const segs = 3;

  for (let b = 0; b < bladeCount; b++) {
    const rad = Math.sqrt(rand()) * 0.42;
    const posA = (b / bladeCount) * PI * 2 + (rand() - 0.5) * 0.4;
    const bx = cos(posA) * rad;
    const bz = sin(posA) * rad;

    const dirA = posA + (rand() - 0.5) * 1.25;
    const dx = cos(dirA), dz = sin(dirA);
    const sx = -dz, sz = dx;

    const h = 0.24 + rand() * 0.42;
    const bend = (0.16 + rand() * 0.34) * h;
    const baseW = 0.022 + rand() * 0.015;
    const dry = rand() < 0.24;

    const r0 = dry ? 0.14 : 0.07, g0 = dry ? 0.15 : 0.15, b0 = dry ? 0.04 : 0.03;
    const r1 = dry ? 0.44 : 0.18, g1 = dry ? 0.36 : 0.36, b1 = dry ? 0.11 : 0.06;

    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const curveOut = bend * t * t;
      const y = -0.07 + h * t - curveOut * 0.22;
      const w = baseW * Math.pow(1.0 - t, 0.72);
      const cx = bx + dx * curveOut;
      const cz = bz + dz * curveOut;
      const nx = dx * (0.28 + t * 0.25), ny = 0.92 - t * 0.22, nz = dz * (0.28 + t * 0.25);
      const nl = Math.hypot(nx, ny, nz) || 1;
      const cr = r0 + (r1 - r0) * Math.pow(t, 0.85);
      const cg = g0 + (g1 - g0) * Math.pow(t, 0.85);
      const cb = b0 + (b1 - b0) * Math.pow(t, 0.85);

      pos.push(cx - sx * w, y, cz - sz * w);
      nrm.push(nx / nl, ny / nl, nz / nl);
      uv.push(0, t);
      col.push(cr, cg, cb);

      pos.push(cx + sx * w, y, cz + sz * w);
      nrm.push(nx / nl, ny / nl, nz / nl);
      uv.push(1, t);
      col.push(cr, cg, cb);
    }
    const tipOut = bend;
    const tipY = -0.07 + h - tipOut * 0.26;
    pos.push(bx + dx * tipOut, tipY, bz + dz * tipOut);
    nrm.push(dx * 0.45, 0.78, dz * 0.45);
    uv.push(0.5, 1.0);
    col.push(r1 * 1.12, g1 * 1.12, b1 * 1.12);

    for (let i = 0; i < segs - 1; i++) {
      const q = vBase + i * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    const lastRow = vBase + (segs - 1) * 2;
    const tipIdx = vBase + segs * 2;
    idx.push(lastRow, lastRow + 1, tipIdx);
    vBase += segs * 2 + 1;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/**
 * 6. DRAMATIC TILTED STRATIFIED COASTAL SHALE / SLATE OUTCROP (Matches real coastal rock reference!)
 *    Sharp diagonal ~48 deg sedimentary rock slabs, sheared fracture cliffs, jagged layered crest & crevice AO!
 */
export function createCoastalRockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const v = new THREE.Vector3();
  const colors = new Float32Array(p.count * 3);

  // Diagonal tilted strata axis (~48 deg incline, like real uplifted coastal shale formations!)
  const stN = new THREE.Vector3(0.74, -0.64, 0.20).normalize();
  const stT = new THREE.Vector3(0.64, 0.74, 0.18).normalize();
  const stB = new THREE.Vector3().crossVectors(stN, stT).normalize();

  // Sharp sheared quarry/cliff cleavage planes to carve angular jagged slabs (NOT a round potato!)
  const planes = [
    [ 0.78, -0.58,  0.22, 0.62], // steep undercut face
    [-0.62,  0.76, -0.18, 0.68], // sloping diagonal slab back
    [ 0.16,  0.34,  0.92, 0.74], // sheared front cliff wall
    [-0.18,  0.28, -0.94, 0.70], // sheared rear cliff wall
    [ 0.45,  0.84,  0.28, 0.76], // jagged ridge shoulder
  ];

  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const dir = v.clone().normalize();

    // Elongated asymmetric coastal outcrop silhouette leaning diagonally upward
    let rx = dir.x * 1.48;
    let ry = dir.y * (dir.y < 0 ? 0.58 : 1.05);
    let rz = dir.z * 0.96;

    // Skew upper ridge along the 48 deg geological dip direction!
    if (ry > 0) rx += ry * 0.52;
    v.set(rx, ry, rz);

    // Carve flat sheared cleavage planes
    for (const [px, py, pz, lim] of planes) {
      const d = v.x * px + v.y * py + v.z * pz;
      if (d > lim) {
        const cut = (d - lim) * 0.62;
        v.x -= px * cut;
        v.y -= py * cut;
        v.z -= pz * cut;
      }
    }

    // Layered tilted sedimentary shale fins (sharp stepped sawtooth strata + deep recessed grooves!)
    const sCoord = v.dot(stN);
    const tCoord = v.dot(stT);
    const bCoord = v.dot(stB);
    const slabPh = (sCoord * 3.4 + sin(tCoord * 2.2 + bCoord * 1.7) * 0.22) % 1.0;
    const phPos = slabPh < 0 ? slabPh + 1.0 : slabPh;
    // Asymmetric stepped rock fin profile + secondary micro-bedding
    const fin = Math.pow(phPos, 0.42) * 0.18 - (phPos < 0.14 ? (0.14 - phPos) * 0.95 : 0);
    const microFin = sin(sCoord * 22.0 + bCoord * 3.0) * 0.028;
    const jaggedCrest = (1.0 - abs(sin(tCoord * 4.8 + bCoord * 3.6))) * 0.09;

    const disp = fin + microFin + jaggedCrest;
    const len = v.length() || 1;
    v.addScaledVector(v.clone().divideScalar(len), disp);

    // Ground the rock cleanly slightly below y=0 so outcrops emerge solidly out of wet sand!
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.3;
    p.setXYZ(i, v.x, v.y, v.z);

    // Align UVs cleanly along the tilted geological strata so rock_albedo & rock_normal laminations match geometry!
    if (uv) {
      uv.setXY(i, (tCoord + bCoord) * 0.48 + 0.5, sCoord * 0.58 + 0.5);
    }

    // Natural sandstone/shale crevice AO (keeps dry sunlit rock readable, not crushed mud-brown!)
    const creviceAO = clamp(0.74 + (phPos > 0.14 ? 0.28 * Math.pow(phPos, 0.55) : -0.06), 0.68, 1.04);
    const topLight = clamp(0.86 + dir.y * 0.18, 0.78, 1.05);
    const shade = creviceAO * topLight;
    colors[i * 3]     = shade * 1.01;
    colors[i * 3 + 1] = shade * 0.99;
    colors[i * 3 + 2] = shade * 0.96;
  }

  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // IcosahedronGeometry is non-indexed: accumulate position-welded normals so rock faces shade smoothly
  // instead of harsh faceted triangles while keeping strata UVs and vertex colors intact!
  g.computeVertexNormals();
  const nAttr = g.attributes.normal;
  const nMap = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
    let acc = nMap.get(key);
    if (!acc) { acc = [0, 0, 0]; nMap.set(key, acc); }
    acc[0] += nAttr.getX(i); acc[1] += nAttr.getY(i); acc[2] += nAttr.getZ(i);
  }
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
    const acc = nMap.get(key);
    const l = Math.hypot(acc[0], acc[1], acc[2]) || 1;
    nAttr.setXYZ(i, acc[0] / l, acc[1] / l, acc[2] / l);
  }
  nAttr.needsUpdate = true;
  g.computeBoundingBox();
  return g;
}
