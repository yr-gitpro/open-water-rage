import * as THREE from 'three';

const { sin, cos, atan2, hypot, min, max, abs, pow, PI, random } = Math;

export function createWildlifeManager({
  T, M, PM, lin, V3,
  pierWoodM, oakDarkM, teakPropM, stoneM, ropeTex, ropeNormal,
  wave, edge, ground, sandSurfaceY, U, sandGrain,
}) {
  const skiffs = [];
  const pelicans = [];
  const crabs = [];
  const fishSchools = [];

  // ============================================================================
  // A. SHARED LOW-COST REALISTIC GEOMETRIES & PBR MATERIALS
  // ============================================================================
  // 1. Buoyant 5.2m Coastal Wooden Fishing Skiff (outward normals + raised interior floorboards!)
  function makeSkiffHullGeo(len = 5.2, beam = 1.78, depth = 0.78) {
    const segs = 12;
    const pos = [], uv = [], idx = [];
    const halfB = (u) => beam * 0.5 * (u < 0.28 ? 0.66 + u * 1.2 : Math.pow(max(0, 1 - Math.pow((u - 0.28) / 0.72, 2.0)), 0.72));
    const keelY = (u) => -0.14 + Math.pow(max(0, u - 0.62) / 0.38, 2.2) * 0.36;
    const sheerY = (u) => depth - 0.14 + 0.16 * Math.pow(abs(u - 0.45) / 0.55, 2.0);
    const rings = 5;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const z = (u - 0.48) * len;
      const wb = max(0.04, halfB(u));
      const wc = wb * 0.74;
      const ky = keelY(u);
      const sy = sheerY(u);
      const cy = ky + (sy - ky) * 0.26;
      const pts = [[-wb, sy], [-wc, cy], [0, ky], [wc, cy], [wb, sy]];
      for (let j = 0; j < rings; j++) {
        pos.push(pts[j][0], pts[j][1], z);
        uv.push(u * 2.5, j / (rings - 1));
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < rings - 1; j++) {
        const q = i * rings + j, w = q + rings;
        idx.push(q, q + 1, w, w, q + 1, w + 1);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const skiffHullG = makeSkiffHullGeo();
  const skiffTransomG = new T.ShapeGeometry(new T.Shape([
    new T.Vector2(-0.58, 0.64), new T.Vector2(-0.44, 0.04),
    new T.Vector2(0, -0.14), new T.Vector2(0.44, 0.04), new T.Vector2(0.58, 0.64),
  ]));
  const skiffMats = [
    M('#f2ece0', 0.48, 0.06, { map: pierWoodM.map, normalMap: pierWoodM.normalMap, normalScale: new T.Vector2(0.5, 0.5), side: T.DoubleSide }),
    M('#2a6368', 0.54, 0.08, { map: pierWoodM.map, normalMap: pierWoodM.normalMap, normalScale: new T.Vector2(0.55, 0.55), side: T.DoubleSide }),
    M('#b8452e', 0.56, 0.06, { map: pierWoodM.map, normalMap: pierWoodM.normalMap, normalScale: new T.Vector2(0.55, 0.55), side: T.DoubleSide }),
  ];
  const skiffAccentMats = [
    M('#1c3c5c', 0.52, 0.08),
    M('#ede6d6', 0.52, 0.05),
    M('#f0e6d2', 0.52, 0.05),
  ];
  const creamTrimM = M('#f0eadb', 0.54, 0.05);
  const oarWoodG = new T.CylinderGeometry(0.026, 0.028, 2.7, 7);
  oarWoodG.rotateX(PI / 2);
  const oarBladeG = new T.BoxGeometry(0.13, 0.022, 0.50);
  const netBundleG = new T.DodecahedronGeometry(0.28, 1);
  netBundleG.scale(1.35, 0.68, 1.0);
  const ropeMat = M('#ffffff', 0.86, 0.0, { map: ropeTex, normalMap: ropeNormal, normalScale: new T.Vector2(0.85, 0.85) });
  const netMat = M('#455942', 0.92, 0.0, { normalMap: pierWoodM.normalMap, normalScale: new T.Vector2(0.5, 0.5) });
  const rodMat = M('#222830', 0.35, 0.5);
  const mooringLineMat = new T.LineBasicMaterial({ color: lin('#c8b08a'), transparent: true, opacity: 0.9 });

  // 2. Crisp Lifelike Coastal Brown Pelican (1.38x scale, sunlit ivory head/neck + slate wings + bright amber bill!)
  const pelBodyM = M('#7c7368', 0.84, 0.0);
  const pelBellyM = M('#f2ede2', 0.80, 0.0);
  const pelCrownM = M('#f4dc86', 0.78, 0.0); // signature golden-cream pelican crown
  const pelWingDarkM = M('#3b3733', 0.82, 0.0);
  const pelBillM = M('#e69a2c', 0.44, 0.04);
  const pelPouchM = M('#5e4c40', 0.72, 0.0);
  const pelFeetM = M('#3c3730', 0.78, 0.0);
  const pelEyeM = M('#161412', 0.15, 0.2);

  const pelBodyG = new T.SphereGeometry(0.22, 10, 8);
  pelBodyG.scale(0.86, 0.82, 1.38);
  const pelWingG = new T.SphereGeometry(0.19, 9, 7);
  pelWingG.scale(0.45, 0.74, 1.48);
  const pelHeadG = new T.SphereGeometry(0.102, 9, 7);
  pelHeadG.scale(0.88, 0.92, 1.16);
  const pelBillG = new T.ConeGeometry(0.046, 0.40, 7);
  pelBillG.rotateX(PI / 2 + 0.14);
  const pelPouchG = new T.SphereGeometry(0.078, 8, 6);
  pelPouchG.scale(0.52, 0.68, 2.15);

  // 3. Coastal Coral/Sally-Lightfoot Beach Crab (clearly visible terracotta-coral shell + cream pincers!)
  const crabShellM = M('#c9522d', 0.38, 0.06);
  const crabLegM = M('#b86234', 0.48, 0.04);
  const crabClawM = M('#e8b27c', 0.36, 0.04);
  const crabEyeM = M('#141210', 0.12, 0.2);
  const crabBodyRoundG = new T.SphereGeometry(0.115, 10, 7);
  crabBodyRoundG.scale(1.22, 0.46, 0.94);
  const crabLegG = new T.CylinderGeometry(0.011, 0.007, 0.155, 5);
  crabLegG.rotateZ(PI / 2);
  const crabEyeG = new T.CylinderGeometry(0.009, 0.009, 0.056, 5);

  // 4. Instanced Tropical Reef Fish (larger, brighter, clearly visible through translucent turquoise shallows + playful leaping fish!)
  function makeFishGeo() {
    const pos = [
      0, 0.0, 0.22,   0.045, 0.075, 0.04,   -0.045, 0.075, 0.04,
      0, 0.0, 0.22,  -0.045, 0.075, 0.04,    0, -0.075, 0.04,
      0, 0.0, 0.22,   0, -0.075, 0.04,       0.045, 0.075, 0.04,
      0.045, 0.075, 0.04,  0, 0.0, -0.14,   -0.045, 0.075, 0.04,
      -0.045, 0.075, 0.04, 0, 0.0, -0.14,    0, -0.075, 0.04,
      0, -0.075, 0.04,     0, 0.0, -0.14,    0.045, 0.075, 0.04,
      // Dorsal fin
      0, 0.065, 0.08,  0, 0.125, -0.04,  0, 0.02, -0.09,
      // Forked caudal tail fin (waves strongly in vertex shader!)
      0, 0.0, -0.11,  0, 0.105, -0.26,  0, 0.0, -0.195,
      0, 0.0, -0.11,  0, 0.0, -0.195,   0, -0.105, -0.26,
    ];
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  const fishGeo = makeFishGeo();
  const fishMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.22,
    emissive: lin('#142830'),
    emissiveIntensity: 0.35,
    side: T.DoubleSide,
  });
  fishMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = U.t;
    sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
       float fPh = uT * 10.0 + float(gl_InstanceID) * 1.73;
       float tailW = smoothstep(0.10, -0.26, position.z);
       transformed.x += sin(fPh - position.z * 11.0) * tailW * 0.068;
       #endif`
    );
  };
  fishMat.customProgramCacheKey = () => 'reef_fish_v2';
  const fishPalette = [
    lin('#d8e6ef'), // silvery coastal snapper
    lin('#e0b942'), // golden-banded sergeant major
    lin('#4e98c8'), // deep-water blue tang
    lin('#c7d9de'), // harbor mullet
    lin('#d8893c'), // warm reef bream
    lin('#7ab8b2'), // lagoon chromis
  ];

  // ============================================================================
  // B. SPAWN HELPERS (CALLED PER ISLAND INSIDE finishBuild)
  // ============================================================================
  function buildSkiffGroup(hullIdx, withPole = true) {
    const g = new T.Group();
    g.rotation.order = 'YXZ';

    const hm = skiffMats[hullIdx % skiffMats.length];
    const am = skiffAccentMats[hullIdx % skiffAccentMats.length];
    const hull = new T.Mesh(skiffHullG, hm);
    hull.castShadow = hull.receiveShadow = true;
    g.add(hull);

    // Stern transom board
    const tr = new T.Mesh(skiffTransomG, hm);
    tr.position.set(0, 0, -2.50);
    tr.rotation.y = PI;
    tr.castShadow = true;
    g.add(tr);

    // Solid raised wooden interior floorboards (prevents water clipping inside hull!)
    const floorBoard = new T.Mesh(new T.BoxGeometry(1.12, 0.06, 3.65), oakDarkM);
    floorBoard.position.set(0, 0.22, -0.28);
    floorBoard.receiveShadow = true;
    g.add(floorBoard);

    // Contrasting painted sheer stripe & gunwale rub rails (trimmed flush inside hull bow/stern!)
    for (const s of [-1, 1]) {
      const rail = new T.Mesh(new T.BoxGeometry(0.085, 0.07, 3.92), am);
      rail.position.set(s * 0.77, 0.64, -0.32);
      rail.rotation.y = s * -0.05;
      g.add(rail);
    }
    const bowDeck = new T.Mesh(new T.BoxGeometry(0.95, 0.06, 1.05), teakPropM);
    bowDeck.position.set(0, 0.64, 1.75);
    g.add(bowDeck);

    // 3 slatted wooden bench thwarts
    for (const [tz, tw] of [[-1.95, 1.18], [-0.30, 1.56], [1.02, 1.32]]) {
      const bench = new T.Mesh(new T.BoxGeometry(tw, 0.06, 0.34), teakPropM);
      bench.position.set(0, 0.42, tz);
      bench.receiveShadow = true;
      g.add(bench);
    }

    // Pair of wooden oars resting cleanly across the benches
    for (const s of [-1, 1]) {
      const oar = new T.Mesh(oarWoodG, teakPropM);
      oar.position.set(s * 0.42, 0.48, -0.18);
      oar.rotation.y = s * -0.08;
      g.add(oar);
      const bl = new T.Mesh(oarBladeG, creamTrimM);
      bl.position.set(s * 0.52, 0.48, -1.52);
      bl.rotation.y = s * -0.08;
      g.add(bl);
    }

    // Coiled weathered fishing net bundle + wooden buoy float
    const net = new T.Mesh(netBundleG, netMat);
    net.position.set(-0.26, 0.36, 1.12);
    net.rotation.y = 0.6;
    g.add(net);

    // Coiled mooring painter rope on bow deck
    const coil = new T.Mesh(new T.TorusGeometry(0.17, 0.025, 6, 14), ropeMat);
    coil.rotation.x = PI / 2;
    coil.position.set(0.14, 0.69, 1.85);
    g.add(coil);

    // Angled fiberglass fishing rod mounted in stern holder (gives unmistakable silhouette from afar!)
    if (withPole) {
      const pole = new T.Mesh(new T.CylinderGeometry(0.008, 0.020, 2.35, 6), rodMat);
      pole.position.set(0.46, 1.38, -2.05);
      pole.rotation.x = -0.34;
      pole.rotation.z = -0.16;
      g.add(pole);
    }

    g.traverse((m) => { if (m.isMesh) m.userData.keepSeparate = true; });
    return g;
  }

  function spawnSkiff(o, lx, lz, yaw, hullIdx, beached = false, bollardFwd = null) {
    const g = buildSkiffGroup(hullIdx, !beached);
    const wx = o.x + lx, wz = o.z + lz;
    if (beached) {
      const gy = sandSurfaceY(o, wx, wz);
      g.position.set(lx, gy + 0.10, lz);
      g.rotation.set(-0.10, yaw, 0.14);
    } else {
      g.position.set(lx, 0.18, lz);
      g.rotation.y = yaw;
    }
    o.g.add(g);

    // Lightweight 10-segment catenary mooring line tying skiff bow to pier starboard iron bollard
    let ropeLine = null, ropeArr = null, bolX = 0, bolY = 0, bolZ = 0;
    if (!beached && bollardFwd !== null) {
      const segs = 10;
      ropeArr = new Float32Array((segs + 1) * 3);
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.BufferAttribute(ropeArr, 3));
      ropeLine = new T.Line(rg, mooringLineMat);
      ropeLine.frustumCulled = false;
      ropeLine.userData.keepSeparate = true;
      o.g.add(ropeLine);
      bolX = o.vx + o.ux * bollardFwd - o.tx * 1.71 - o.x;
      bolY = 1.87;
      bolZ = o.vz + o.uz * bollardFwd - o.tz * 1.71 - o.z;
    }

    const item = {
      g, lx, lz, wx, wz,
      baseYaw: yaw, phase: random() * 6.283, beached,
      wakeAmt: 0, wakePh: 0,
      bx: 0, bz: 0, bvx: 0, bvz: 0, hitCool: 0,
      ropeLine, ropeArr, bolX, bolY, bolZ,
    };
    skiffs.push(item);
    return item;
  }

  function spawnPelican(par, x, y, z, ry, wx, wz, scale = 1.38) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.scale.setScalar(scale);

    // Webbed feet firmly gripping pier piling cap or rock
    for (const sx of [-0.075, 0.075]) {
      const leg = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.16, 6), pelFeetM);
      leg.position.set(sx, 0.08, -0.01);
      g.add(leg);
      const foot = new T.Mesh(new T.BoxGeometry(0.08, 0.018, 0.12), pelFeetM);
      foot.position.set(sx, 0.009, 0.03);
      g.add(foot);
    }

    // Plump sitting feathered body + crisp ivory breast
    const body = new T.Mesh(pelBodyG, pelBodyM);
    body.position.set(0, 0.26, 0);
    body.rotation.x = -0.35;
    body.castShadow = true;
    g.add(body);
    const breast = new T.Mesh(new T.SphereGeometry(0.15, 8, 7), pelBellyM);
    breast.scale.set(0.88, 0.92, 0.96);
    breast.position.set(0, 0.27, 0.15);
    g.add(breast);

    // Folded arched wings with dark primaries
    const wL = new T.Mesh(pelWingG, pelWingDarkM);
    wL.position.set(0.16, 0.29, -0.03);
    wL.rotation.set(-0.32, 0.08, -0.18);
    const wR = wL.clone();
    wR.position.x = -0.16;
    wR.rotation.y = -0.08;
    wR.rotation.z = 0.18;
    g.add(wL, wR);

    // Tail wedge
    const tail = new T.Mesh(new T.BoxGeometry(0.15, 0.042, 0.24), pelWingDarkM);
    tail.position.set(0, 0.17, -0.32);
    tail.rotation.x = -0.35;
    g.add(tail);

    // Neck & head pivot (animated scanning!)
    const neckGrp = new T.Group();
    neckGrp.position.set(0, 0.37, 0.16);
    const neck = new T.Mesh(new T.CylinderGeometry(0.058, 0.076, 0.30, 8), pelBellyM);
    neck.position.set(0, 0.13, 0.02);
    neck.rotation.x = -0.22;
    neckGrp.add(neck);

    const head = new T.Mesh(pelHeadG, pelBellyM);
    head.position.set(0, 0.27, 0.0);
    head.castShadow = true;
    neckGrp.add(head);
    const crown = new T.Mesh(new T.SphereGeometry(0.085, 8, 6, 0, PI * 2, 0, PI * 0.55), pelCrownM);
    crown.position.set(0, 0.30, -0.005);
    neckGrp.add(crown);
    for (const s of [-1, 1]) {
      const eye = new T.Mesh(new T.SphereGeometry(0.015, 6, 5), pelEyeM);
      eye.position.set(s * 0.072, 0.285, 0.055);
      neckGrp.add(eye);
    }

    // Iconic long golden-amber bill + deep gular pouch underneath
    const bill = new T.Mesh(pelBillG, pelBillM);
    bill.position.set(0, 0.23, 0.24);
    neckGrp.add(bill);
    const pouch = new T.Mesh(pelPouchG, pelPouchM);
    pouch.position.set(0, 0.18, 0.20);
    pouch.rotation.x = 0.18;
    neckGrp.add(pouch);

    g.add(neckGrp);
    g.traverse((m) => { if (m.isMesh) m.userData.keepSeparate = true; });
    par.add(g);

    const item = { g, neckGrp, pouch, wL, wR, wx, wz, phase: random() * 6.283, baseYaw: ry };
    pelicans.push(item);
    return item;
  }

  function spawnCrabsForIsland(o) {
    const list = [];
    // Concentrate 12 lively crabs along the harbor beach, beach-chair cove & bonfire shoreline where player walks & rests!
    const offsets = [
      -0.54, -0.46, -0.36, -0.24, -0.15,
      0.16, 0.26, 0.40, 0.50, 0.64,
      0.96, 1.12,
    ];
    for (let i = 0; i < offsets.length; i++) {
      const a = o.da + offsets[i] + (random() - 0.5) * 0.05;
      const rShore = edge(o, a) * (0.91 + random() * 0.055);
      const wx = o.x + cos(a) * rShore;
      const wz = o.z + sin(a) * rShore;
      const sy = sandSurfaceY(o, wx, wz);

      const g = new T.Group();
      const shell = new T.Mesh(crabBodyRoundG, crabShellM);
      shell.position.y = 0.068;
      shell.castShadow = true;
      g.add(shell);

      for (const sx of [-0.044, 0.044]) {
        const ey = new T.Mesh(crabEyeG, crabShellM);
        ey.position.set(sx, 0.122, 0.078);
        const dot = new T.Mesh(new T.SphereGeometry(0.015, 6, 5), crabEyeM);
        dot.position.set(sx, 0.152, 0.078);
        g.add(ey, dot);
      }
      // Asymmetric crusher claw (right) & feeder claw (left)
      const bigC = new T.Mesh(new T.SphereGeometry(0.056, 7, 5), crabClawM);
      bigC.scale.set(1.28, 0.72, 0.86);
      bigC.position.set(0.152, 0.075, 0.090);
      bigC.castShadow = true;
      const smlC = new T.Mesh(new T.SphereGeometry(0.036, 6, 4), crabClawM);
      smlC.position.set(-0.128, 0.068, 0.085);
      g.add(bigC, smlC);

      const legRefs = [];
      for (const side of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const lg = new T.Mesh(crabLegG, crabLegM);
          const baseRy = side * (-0.35 + k * 0.22);
          lg.position.set(side * 0.142, 0.054, -0.06 + k * 0.042);
          lg.rotation.z = side * -0.42;
          lg.rotation.y = baseRy;
          g.add(lg);
          legRefs.push({ lg, side, idx: k, baseRy });
        }
      }

      g.position.set(wx - o.x, sy + 0.012, wz - o.z);
      g.traverse((m) => { if (m.isMesh) m.userData.keepSeparate = true; });
      o.g.add(g);
      const c = {
        g, o, wx, wz, homeAng: a, bigC, smlC, clawRaise: 0,
        vx: 0, vz: 0, stateT: 0.4 + random() * 1.4, moving: random() < 0.65,
        dirAng: random() * 6.283, ph: random() * 6.283, legRefs,
      };
      list.push(c);
      crabs.push(c);
    }
    return list;
  }

  function spawnFishSchool(o) {
    // 26 realistic harbor fish schooling DOWN IN THE DEEP WATER around & beneath the harbor dock/pier (NEVER on the sandy shore, NEVER jumping!)
    const count = 26;
    const mesh = new T.InstancedMesh(fishGeo, fishMat, count);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    mesh.boundingSphere = new T.Sphere(V3(0, 0, 0), o.r * 1.65);

    const fishes = [];
    // 3 deep-water dock orbits positioned cleanly off the deep pier end & alongside the dock berth (er + 8m to er + 23m!)
    const dockCenters = [
      { fwd: o.er + 11.5, side: -4.8, rx: 4.2, rz: 5.5, dir: 1 },  // deep water under/beside starboard pier & skiffs
      { fwd: o.er + 17.5, side:  3.6, rx: 4.8, rz: 5.2, dir: -1 }, // deep berth water beside player dock
      { fwd: o.er + 22.5, side: -0.5, rx: 5.5, rz: 4.4, dir: 1 },  // deep drop-off right off the pier tip
    ];
    for (let i = 0; i < count; i++) {
      const cl = dockCenters[i % dockCenters.length];
      const cx = o.x + o.ux * cl.fwd + o.tx * cl.side;
      const cz = o.z + o.uz * cl.fwd + o.tz * cl.side;
      const initAng = random() * PI * 2;
      const initX = cx + cos(initAng) * cl.rx * 0.55;
      const initZ = cz + sin(initAng) * cl.rz * 0.55;
      const initSpd = 0.95 + random() * 0.55;
      const tangA = initAng + cl.dir * PI * 0.5;
      fishes.push({
        cx, cz,
        px: initX, pz: initZ,
        vx: cos(tangA) * initSpd, vz: sin(tangA) * initSpd,
        maxR: max(cl.rx, cl.rz) * 1.15,
        spd: initSpd,
        depth: -0.52 - random() * 0.82, // swimming calmly 0.5m..1.35m down in the deep sea!
        bobPh: random() * 6.283,
        scale: 1.05 + random() * 0.72,
      });
      mesh.setColorAt(i, fishPalette[i % fishPalette.length]);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.userData.keepSeparate = true;
    o.g.add(mesh);

    const school = { o, mesh, fishes };
    fishSchools.push(school);
    return school;
  }

  const _dum = new T.Object3D();
  const _bowTmp = V3(0, 0, 0);
  const _crabUp = V3(0, 1, 0), _crabNorm = V3(0, 1, 0);
  const _crabQ1 = new T.Quaternion(), _crabQ2 = new T.Quaternion();

  return {
    populateIsland(o, plazaG, pierLen) {
      o.wildlife = { skiffs: [], pelicans: [], crabs: [], fish: null };

      // 1. TWO buoyant wooden fishing skiffs moored cleanly on the STARBOARD side of the harbor pier (opposite your dock berth!)
      const maxBol = Math.floor((5 + pierLen) / 5) * 5;
      const bol1 = max(10, min(maxBol, Math.round((o.er * 0.3 + 14.0) / 5) * 5));
      const bol2 = max(10, min(maxBol, Math.round((o.er * 0.3 + 4.5) / 5) * 5));
      const sx1 = o.vx + o.ux * (o.er * 0.3 + 12.0) - o.tx * 5.0 - o.x;
      const sz1 = o.vz + o.uz * (o.er * 0.3 + 12.0) - o.tz * 5.0 - o.z;
      const yaw1 = atan2(o.ux, o.uz) + 0.10;
      o.wildlife.skiffs.push(spawnSkiff(o, sx1, sz1, yaw1, Math.round(o.r) % 3, false, bol1));

      const sx2 = o.vx + o.ux * (o.er * 0.3 + 2.5) - o.tx * 6.2 - o.x;
      const sz2 = o.vz + o.uz * (o.er * 0.3 + 2.5) - o.tz * 6.2 - o.z;
      const yaw2 = atan2(o.ux, o.uz) - 0.38;
      o.wildlife.skiffs.push(spawnSkiff(o, sx2, sz2, yaw2, (Math.round(o.r) + 1) % 3, false, bol2));

      // 3rd wooden rowboat pulled half-up onto the warm sandy beach cove!
      const ba = o.da + 0.28, br = edge(o, ba) * 0.94;
      o.wildlife.skiffs.push(spawnSkiff(o, cos(ba) * br, sin(ba) * br, atan2(cos(ba), sin(ba)) + 0.25, (Math.round(o.r) + 2) % 3, true));

      // Perched & foraging coastal birds are now upgraded to real animated GLB models in birdMgr!

      // 3. TWELVE lively coastal crabs scuttling flush ON TOP of the beach sand!
      o.wildlife.crabs = spawnCrabsForIsland(o);

      // 4. THIRTY-TWO vibrant tropical reef fish swimming visibly in the crystal-clear turquoise shallows (+ occasional leaps!)
      o.wildlife.fish = spawnFishSchool(o);
    },

    removeIsland(o) {
      if (!o.wildlife) return;
      for (const s of o.wildlife.skiffs) {
        if (s.ropeLine && s.ropeLine.geometry) s.ropeLine.geometry.dispose();
        const i = skiffs.indexOf(s); if (i >= 0) skiffs.splice(i, 1);
      }
      for (const p of o.wildlife.pelicans) {
        const i = pelicans.indexOf(p); if (i >= 0) pelicans.splice(i, 1);
      }
      for (const c of o.wildlife.crabs) {
        const i = crabs.indexOf(c); if (i >= 0) crabs.splice(i, 1);
      }
      if (o.wildlife.fish) {
        const i = fishSchools.indexOf(o.wildlife.fish); if (i >= 0) fishSchools.splice(i, 1);
      }
      o.wildlife = null;
    },

    setMirrorHidden(hidden) {
      for (const p of pelicans) {
        if (hidden) { p._pre = p.g.visible; p.g.visible = false; }
        else if (p._pre !== undefined) p.g.visible = p._pre;
      }
      for (const c of crabs) {
        if (hidden) { c._pre = c.g.visible; c.g.visible = false; }
        else if (c._pre !== undefined) c.g.visible = c._pre;
      }
      for (const fs of fishSchools) {
        if (hidden) { fs._pre = fs.mesh.visible; fs.mesh.visible = false; }
        else if (fs._pre !== undefined) fs.mesh.visible = fs._pre;
      }
    },

    resolveSkiffCols(pos, rad = 0.46) {
      const hasY = pos.y !== undefined;
      for (let i = 0; i < skiffs.length; i++) {
        const s = skiffs[i];
        if (!s.g.visible) continue;
        if (hasY && pos.y >= s.g.position.y + 0.62) continue;
        const yaw = s.g.rotation.y;
        const ux = sin(yaw), uz = cos(yaw), rx = uz, rz = -ux;
        const dx = pos.x - s.wx, dz = pos.z - s.wz;
        const lx = dx * rx + dz * rz, lz = dx * ux + dz * uz;
        const hw = 0.86, hd = 2.48;
        const cx = max(-hw, min(hw, lx)), cz = max(-hd, min(hd, lz));
        let px = lx - cx, pz = lz - cz, d2 = px * px + pz * pz;
        if (d2 >= rad * rad) continue;
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2), push = rad - d;
          px = (px / d) * push; pz = (pz / d) * push;
        } else {
          const ox = hw + rad - abs(lx), oz = hd + rad - abs(lz);
          if (ox < oz) { px = (lx >= 0 ? 1 : -1) * ox; pz = 0; }
          else { px = 0; pz = (lz >= 0 ? 1 : -1) * oz; }
        }
        pos.x += px * rx + pz * ux;
        pos.z += px * rz + pz * uz;
      }
    },

    resolveSkiffBoatHit(S, wave, spray, thud, scrape) {
      const hOffs = [-2.05, 0, 2.05], sOffs = [-1.55, 0, 1.55];
      const fA = sin(S.h), gA = cos(S.h);
      for (let i = 0; i < skiffs.length; i++) {
        const sk = skiffs[i];
        if (!sk.g.visible) continue;
        const sx = sk.wx + sk.bx, sz = sk.wz + sk.bz;
        if (hypot(S.x - sx, S.z - sz) > 6.8) continue;
        const fB = sin(sk.baseYaw), gB = cos(sk.baseYaw);
        let bestPen = 0, bnx = 0, bnz = 0, bcx = 0, bcz = 0;
        for (let a = 0; a < 3; a++) {
          const ax = S.x + fA * hOffs[a], az = S.z + gA * hOffs[a];
          for (let b = 0; b < 3; b++) {
            const bx = sx + fB * sOffs[b], bz = sz + gB * sOffs[b];
            const dx = ax - bx, dz = az - bz, d = hypot(dx, dz), minD = 2.08;
            if (d < minD && d > 1e-4) {
              const pen = minD - d;
              if (pen > bestPen) {
                bestPen = pen; bnx = dx / d; bnz = dz / d;
                bcx = (ax + bx) * 0.5; bcz = (az + bz) * 0.5;
              }
            }
          }
        }
        if (bestPen <= 0) continue;
        const sep = sk.beached ? bestPen : bestPen * 0.45;
        S.x += bnx * sep; S.z += bnz * sep;
        if (!sk.beached) {
          sk.bx = max(-1.2, min(1.2, sk.bx - bnx * bestPen * 0.55));
          sk.bz = max(-1.2, min(1.2, sk.bz - bnz * bestPen * 0.55));
        }
        const relVn = S.vx * bnx + S.vz * bnz;
        if (relVn < 0) {
          const j = -1.35 * relVn * (sk.beached ? 0.85 : 0.35);
          S.vx += bnx * j; S.vz += bnz * j;
          if (!sk.beached) {
            sk.bvx -= bnx * (-relVn) * 0.65;
            sk.bvz -= bnz * (-relVn) * 0.65;
            sk.wakeAmt = min(0.45, sk.wakeAmt + min(0.32, -relVn * 0.04));
          }
          const imp = -relVn;
          if (sk.hitCool <= 0 && imp > 1.2) {
            sk.hitCool = 0.25;
            const wy = wave(bcx, bcz);
            if (imp > 2.6 && thud) thud(min(0.75, imp / 18));
            else if (scrape) scrape();
            if (spray) for (let k = 0; k < min(12, 4 + (imp | 0)); k++) {
              spray(bcx + (random() - 0.5) * 0.6, wy + 0.12, bcz + (random() - 0.5) * 0.6,
                bnx * (random() * 2 - 1) + (random() - 0.5) * 2.5, 1.0 + random() * 2.4,
                bnz * (random() * 2 - 1) + (random() - 0.5) * 2.5, 0.38 + random() * 0.25, 0.08 + random() * 0.10);
            }
          }
        }
      }
    },

    update(dt, time, refX, refZ, boatX, boatZ) {
      // 1. Floating & beached wooden fishing skiffs (4-corner wave sampling + wake sway + live mooring line!)
      for (const s of skiffs) {
        const d = hypot(s.wx - refX, s.wz - refZ);
        if (d > 340) {
          s.g.visible = false;
          if (s.ropeLine) s.ropeLine.visible = false;
          continue;
        }
        s.g.visible = true;
        if (s.hitCool > 0) s.hitCool = max(0, s.hitCool - dt);
        if (s.beached) continue;
        // Spring moored skiff smoothly back toward mooring bollard after a boat collision
        s.bvx += -s.bx * 5.2 * dt; s.bvz += -s.bz * 5.2 * dt;
        const sdamp = Math.exp(-3.4 * dt); s.bvx *= sdamp; s.bvz *= sdamp;
        s.bx = max(-1.2, min(1.2, s.bx + s.bvx * dt));
        s.bz = max(-1.2, min(1.2, s.bz + s.bvz * dt));
        s.g.position.x = s.lx + s.bx; s.g.position.z = s.lz + s.bz;

        // Wake impulse when player boat passes close by moored skiff
        const dBoat = hypot(s.wx + s.bx - boatX, s.wz + s.bz - boatZ);
        if (dBoat < 18) {
          const wantWake = (1 - dBoat / 18) * 0.14;
          if (wantWake > s.wakeAmt) s.wakeAmt = wantWake;
        }
        s.wakeAmt = max(0, s.wakeAmt - dt * 0.055);
        s.wakePh += dt * 3.1;
        const wkRoll = sin(s.wakePh) * s.wakeAmt;
        const wkHeave = cos(s.wakePh * 0.85) * s.wakeAmt * 0.55;

        const sy = sin(s.baseYaw), cy = cos(s.baseYaw);
        const wF = wave(s.wx + sy * 2.0, s.wz + cy * 2.0);
        const wB = wave(s.wx - sy * 2.0, s.wz - cy * 2.0);
        const wP = wave(s.wx + cy * 0.78, s.wz - sy * 0.78);
        const wS = wave(s.wx - cy * 0.78, s.wz + sy * 0.78);
        const avgW = (wF + wB + wP + wS) * 0.25;

        s.g.position.y = avgW + 0.16 + wkHeave;
        s.g.rotation.x = atan2(wF - wB, 4.0) * -0.58 + sin(time * 1.1 + s.phase) * 0.016;
        s.g.rotation.z = atan2(wP - wS, 1.56) * 0.52 + cos(time * 0.95 + s.phase) * 0.022 + wkRoll;
        s.g.rotation.y = s.baseYaw + sin(time * 0.32 + s.phase) * 0.045;

        if (s.ropeLine && s.ropeArr) {
          const showR = d < 95;
          s.ropeLine.visible = showR;
          if (showR) {
            _bowTmp.set(0, 0.70, 2.02).applyEuler(s.g.rotation).add(s.g.position);
            const arr = s.ropeArr;
            const segs = 10;
            const distR = hypot(s.bolX - _bowTmp.x, s.bolZ - _bowTmp.z);
            const sag = max(0.18, min(0.75, 0.12 + distR * 0.07)) - s.wakeAmt * 0.6;
            for (let k = 0; k <= segs; k++) {
              const u = k / segs;
              const arch = 4 * u * (1 - u);
              arr[k * 3] = _bowTmp.x + (s.bolX - _bowTmp.x) * u;
              arr[k * 3 + 1] = _bowTmp.y + (s.bolY - _bowTmp.y) * u - sag * arch;
              arr[k * 3 + 2] = _bowTmp.z + (s.bolZ - _bowTmp.z) * u;
            }
            s.ropeLine.geometry.attributes.position.needsUpdate = true;
          }
        }
      }

      // 2. Perched pelicans: natural head scan, throat pouch flex & periodic wing shrug!
      for (const p of pelicans) {
        const d = hypot(p.wx - refX, p.wz - refZ);
        if (d > 155) { p.g.visible = false; continue; }
        p.g.visible = true;
        p.neckGrp.rotation.y = sin(time * 0.65 + p.phase) * 0.52 + sin(time * 1.8 + p.phase) * 0.08;
        p.neckGrp.rotation.x = sin(time * 0.9 + p.phase) * 0.09;
        p.pouch.scale.y = 0.68 + max(0, sin(time * 2.1 + p.phase * 1.7)) * 0.16;
        const shrug = pow(max(0, sin(time * 0.45 + p.phase * 2.3)), 14) * 0.24;
        p.wL.rotation.z = -0.18 - shrug;
        p.wR.rotation.z = 0.18 + shrug;
      }

      // 3. Scuttling coastal crabs: ALWAYS sit flush ON TOP of visible sandMesh!
      for (const c of crabs) {
        const d = hypot(c.wx - refX, c.wz - refZ);
        if (d > 58) { c.g.visible = false; continue; }
        c.g.visible = true;

        const flee = d < 4.0;
        if (flee) {
          c.moving = true;
          c.dirAng = atan2(c.wx - refX, c.wz - refZ);
          c.stateT = 0.70;
        } else {
          c.stateT -= dt;
          if (c.stateT <= 0) {
            c.moving = !c.moving;
            c.stateT = c.moving ? (0.55 + random() * 1.05) : (0.8 + random() * 2.0);
            if (c.moving) {
              const curA = atan2(c.wz - c.o.z, c.wx - c.o.x);
              const tang = curA + (random() < 0.5 ? PI * 0.5 : -PI * 0.5);
              c.dirAng = tang + (random() - 0.5) * 0.55;
            }
          }
        }

        if (c.moving) {
          const sp = flee ? 1.95 : 0.78;
          const nx = c.wx + sin(c.dirAng) * sp * dt;
          const nz = c.wz + cos(c.dirAng) * sp * dt;
          const ngy = ground(c.o, nx, nz);
          if (ngy > 0.08 && ngy < 1.85) {
            c.wx = nx; c.wz = nz;
          } else {
            c.dirAng += PI * 0.75;
          }
          c.ph += dt * (flee ? 28 : 16);
          for (const lr of c.legRefs) {
            const stPh = c.ph + lr.idx * 1.45 + (lr.side > 0 ? 0 : PI);
            const lift = max(0, sin(stPh));
            lr.lg.position.y = 0.054 + lift * 0.018;
            lr.lg.rotation.z = lr.side * (-0.42 + (lift - 0.3) * 0.34);
            lr.lg.rotation.y = lr.baseRy + cos(stPh) * 0.18;
          }
          if (flee && sandGrain && random() < dt * 10) {
            const syP = sandSurfaceY(c.o, c.wx, c.wz);
            sandGrain(c.wx + (random() - 0.5) * 0.18, syP + 0.03, c.wz + (random() - 0.5) * 0.18, -sin(c.dirAng) * 0.9 + (random() - 0.5) * 0.5, 0.5 + random() * 0.5, -cos(c.dirAng) * 0.9 + (random() - 0.5) * 0.5, syP - 0.02, 0.022);
          }
        }
        // Defensive raised crusher claw when startled!
        c.clawRaise += ((flee ? 1 : 0) - c.clawRaise) * min(1, dt * 10);
        if (c.bigC && c.smlC) {
          c.bigC.position.y = 0.075 + c.clawRaise * 0.058;
          c.bigC.rotation.z = c.clawRaise * 0.48;
          c.smlC.position.y = 0.068 + c.clawRaise * 0.042;
          c.smlC.rotation.z = -c.clawRaise * 0.38;
        }
        // Align crab cleanly onto local beach slope normal & sync Y to exact rendered sand height
        const sy = sandSurfaceY(c.o, c.wx, c.wz);
        const eps = 0.25;
        const gX = (sandSurfaceY(c.o, c.wx + eps, c.wz) - sandSurfaceY(c.o, c.wx - eps, c.wz)) / (2 * eps);
        const gZ = (sandSurfaceY(c.o, c.wx, c.wz + eps) - sandSurfaceY(c.o, c.wx, c.wz - eps)) / (2 * eps);
        _crabNorm.set(-gX, 1, -gZ).normalize();
        _crabQ1.setFromUnitVectors(_crabUp, _crabNorm);
        _crabQ2.setFromAxisAngle(_crabUp, c.dirAng + PI * 0.5);
        c.g.quaternion.copy(_crabQ1).multiply(_crabQ2);
        c.g.position.set(c.wx - c.o.x, sy + 0.012, c.wz - c.o.z);
      }

      // 4. Lightweight 26-fish boids schooling beneath the harbor dock (separation + alignment + cohesion + boat/player evasion!)
      for (const fs of fishSchools) {
        const o = fs.o;
        const dDock = hypot(o.dockX - refX, o.dockZ - refZ);
        if (dDock > 95) { fs.mesh.visible = false; continue; }
        fs.mesh.visible = true;

        const list = fs.fishes;
        const nF = list.length;
        for (let i = 0; i < nF; i++) {
          const f = list[i];
          let sepX = 0, sepZ = 0, aliX = 0, aliZ = 0, cohX = 0, cohZ = 0, nei = 0;
          for (let j = 0; j < nF; j++) {
            if (i === j) continue;
            const fj = list[j];
            const dx = fj.px - f.px, dz = fj.pz - f.pz;
            const d2 = dx * dx + dz * dz;
            if (d2 > 14.0 || d2 < 1e-5) continue;
            nei++;
            aliX += fj.vx; aliZ += fj.vz;
            cohX += fj.px; cohZ += fj.pz;
            if (d2 < 1.35) {
              const inv = 1 / Math.sqrt(d2);
              sepX -= dx * inv;
              sepZ -= dz * inv;
            }
          }
          let ax = sepX * 1.45, az = sepZ * 1.45;
          if (nei > 0) {
            ax += (aliX / nei - f.vx) * 0.85 + (cohX / nei - f.px) * 0.36;
            az += (aliZ / nei - f.vz) * 0.85 + (cohZ / nei - f.pz) * 0.36;
          }
          // Soft gentle tether back to dock deep-water basin
          const hdx = f.cx - f.px, hdz = f.cz - f.pz;
          const hd = hypot(hdx, hdz);
          if (hd > f.maxR * 0.72) {
            const pull = (hd - f.maxR * 0.72) * 0.55;
            ax += (hdx / max(0.01, hd)) * pull;
            az += (hdz / max(0.01, hd)) * pull;
          }
          // Evade boat hull & nearby wading/swimming player
          let dart = 1.0;
          const bdx = f.px - boatX, bdz = f.pz - boatZ, bd = hypot(bdx, bdz);
          if (bd < 7.0 && bd > 0.05) {
            const push = (1 - bd / 7.0) * 5.5;
            ax += (bdx / bd) * push; az += (bdz / bd) * push; dart = 2.0;
          }
          const pdx = f.px - refX, pdz = f.pz - refZ, pd = hypot(pdx, pdz);
          if (pd < 4.5 && pd > 0.05) {
            const push = (1 - pd / 4.5) * 3.8;
            ax += (pdx / pd) * push; az += (pdz / pd) * push; dart = max(dart, 1.65);
          }
          // Tiny organic wander swirl so schools never stall
          const wAng = time * 0.7 + f.bobPh;
          ax += cos(wAng) * 0.28; az += sin(wAng) * 0.28;

          f.vx += ax * dt; f.vz += az * dt;
          const sp = hypot(f.vx, f.vz) || 0.01;
          const tgtSp = f.spd * dart;
          const blendSp = sp + (tgtSp - sp) * min(1, dt * 3.5);
          f.vx = (f.vx / sp) * blendSp;
          f.vz = (f.vz / sp) * blendSp;
          f.px += f.vx * dt;
          f.pz += f.vz * dt;

          const wy = wave(f.px, f.pz);
          const fy = min(wy - 0.36, wy + f.depth + sin(time * 1.1 + f.bobPh) * 0.07);
          _dum.position.set(f.px - o.x, fy, f.pz - o.z);
          _dum.rotation.set(0, atan2(f.vx, f.vz), 0, 'YXZ');
          _dum.scale.setScalar(f.scale);
          _dum.updateMatrix();
          fs.mesh.setMatrixAt(i, _dum.matrix);
        }
        fs.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
