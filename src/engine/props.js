import * as THREE from 'three';

const { sin, cos, PI, min, max, abs } = Math;

export function createPropKit({
  T, M, PM, glow, lin, V3, tex,
  pierWoodM, woodIntM, timberDarkM, plasterM, stoneM, terraM, thatchM, awningM,
  terrazzoM, brassM, chrome, darkMetal, black, coralM, creamM, white, crateM,
  winGlowM, dockLampM, ropeTex, ropeNormal,
}) {
  const ropeMat = M('#ffffff', 0.86, 0, { map: ropeTex, normalMap: ropeNormal, normalScale: new T.Vector2(0.9, 0.9) });
  // Dedicated PBR materials for high-craft coastal props (all batched cleanly per island!)
  const ironM = M('#22262c', 0.42, 0.82);
  const copperM = M('#6e4832', 0.36, 0.78);
  const oakDarkM = M('#4d331d', 0.78, 0.04, { map: pierWoodM.map, normalMap: pierWoodM.normalMap, normalScale: new T.Vector2(0.8, 0.8) });
  const teakPropM = M('#8f6239', 0.62, 0.04, { map: woodIntM.map, normalMap: woodIntM.normalMap, normalScale: new T.Vector2(0.7, 0.7) });
  const cushionRedM = M('#b83e26', 0.84, 0.0);
  const ceramicM = M('#f4f1ea', 0.18, 0.05);
  const goldM = M('#f2bd38', 0.18, 0.96);
  const rubyM = PM('#c91a32', 0.08, 0.1);
  const emeraldM = PM('#169650', 0.08, 0.1);
  const shutterM = M('#1b4f59', 0.72, 0.05);
  const canopyCreamM = M('#f0eadc', 0.84, 0.0, { side: T.DoubleSide });
  const canopyRedM = M('#c83e24', 0.84, 0.0, { side: T.DoubleSide });
  const signMats = [];
  const lampConeG = new T.ConeGeometry(0.95, 1.55, 12, 1, true);
  lampConeG.translate(0, -0.78, 0);
  const lampConeM = new T.MeshBasicMaterial({
    color: lin('#ffcb7a'),
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    fog: false,
  });

  // Bottle translucent glass materials
  const glassGrnM = PM('#185e32', 0.08, 0.05, { transparent: true, opacity: 0.86 });
  const glassAmbM = PM('#8c4212', 0.08, 0.05, { transparent: true, opacity: 0.86 });
  const glassClrM = PM('#c9e0e6', 0.06, 0.05, { transparent: true, opacity: 0.72 });
  const labelM = M('#f3e8d0', 0.75, 0.0);
  const fuelRedM = PM('#c9341d', 0.28, 0.25);

  // Backlit fuel pump price/gallon meter texture
  const fuelMeterTex = tex((g, w, h) => {
    g.fillStyle = '#0e1318';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#394652';
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#182421';
    g.fillRect(24, 24, w - 48, 72);
    g.fillRect(24, 112, w - 48, 56);
    g.fillStyle = '#ff9d3b';
    g.font = '700 44px monospace';
    g.textAlign = 'right';
    g.fillText('004.80', w - 36, 76);
    g.fillStyle = '#5ee8a0';
    g.font = '600 32px monospace';
    g.fillText('12.5 GAL', w - 36, 152);
    g.fillStyle = '#a0aab4';
    g.font = '600 18px monospace';
    g.textAlign = 'left';
    g.fillText('MARINE 93 · NITRO', 26, h - 22);
  }, 256, 224, true);
  const fuelMeterM = new T.MeshBasicMaterial({ map: fuelMeterTex });

  // Shared reusable prop geometries (built ONCE at startup — zero per-island allocation bloat!)
  // 1. Coopered bulged oak barrel (LatheGeometry)
  const barrelBodyG = new T.LatheGeometry(
    [
      [0.0, 0.0], [0.27, 0.0], [0.28, 0.04], [0.33, 0.22], [0.355, 0.43],
      [0.33, 0.64], [0.28, 0.82], [0.27, 0.86], [0.24, 0.86], [0.24, 0.82], [0.0, 0.82],
    ].map(([r, y]) => new T.Vector2(r, y)),
    16
  );
  const barrelHoopG = new T.TorusGeometry(0.34, 0.014, 6, 18);
  barrelHoopG.rotateX(PI / 2);

  // 2. Lathe-turned glass bottle with tapered neck & lip
  const bottleG = new T.LatheGeometry(
    [
      [0.0, 0.0], [0.044, 0.0], [0.046, 0.02], [0.045, 0.17],
      [0.038, 0.21], [0.018, 0.25], [0.016, 0.31], [0.020, 0.325], [0.015, 0.33], [0.0, 0.33],
    ].map(([r, y]) => new T.Vector2(r, y)),
    12
  );
  const bottleLabelG = new T.CylinderGeometry(0.0465, 0.0465, 0.095, 12, 1, true);

  // 3. Sculpted Surfboard (extruded classic coastal shortboard outline)
  const surfGeo = (() => {
    const s = new T.Shape();
    s.moveTo(0, 0.96); // pointed nose
    s.bezierCurveTo(0.18, 0.72, 0.27, 0.26, 0.25, -0.22);
    s.bezierCurveTo(0.23, -0.58, 0.16, -0.86, 0.10, -0.94);
    s.lineTo(-0.10, -0.94); // squash tail
    s.bezierCurveTo(-0.16, -0.86, -0.23, -0.58, -0.25, -0.22);
    s.bezierCurveTo(-0.27, 0.26, -0.18, 0.72, 0, 0.96);
    const g = new T.ExtrudeGeometry(s, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 2,
      curveSegments: 12,
    });
    g.center();
    return g;
  })();

  // 4. Sculpted Coffee Mug / Cup
  const mugG = new T.CylinderGeometry(0.042, 0.034, 0.085, 10);

  // 5. Arched barrel-vaulted Treasure Chest lid geometry (pivots cleanly at rear hinge y=0, z=0!)
  const chestLidShape = new T.Shape();
  chestLidShape.moveTo(-0.36, 0);
  chestLidShape.absarc(0, 0, 0.36, PI, 0, true);
  chestLidShape.lineTo(-0.36, 0);
  const chestLidWoodG = new T.ExtrudeGeometry(chestLidShape, {
    depth: 1.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 14,
  });
  // Rotate so length runs along X (-0.53..+0.53) and rear hinge edge sits right at z=0, y=0!
  chestLidWoodG.rotateY(PI / 2);
  chestLidWoodG.translate(-0.53, 0, 0.36);

  const chestBandArcG = new T.TorusGeometry(0.368, 0.022, 6, 16, PI);
  chestBandArcG.rotateY(PI / 2);
  chestBandArcG.translate(0, 0, 0.36);

  // 6. Gold coin mound inside chest
  const coinMoundG = (() => {
    const g = new T.SphereGeometry(0.42, 14, 8, 0, PI * 2, 0, PI * 0.5);
    g.scale(1.16, 0.42, 0.74);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setY(i, y + sin(x * 26) * cos(z * 26) * 0.018);
    }
    g.computeVertexNormals();
    return g;
  })();

  // Helper to attach static meshes cleanly
  function pm(geo, mat, x, y, z, par, own = false) {
    const o = new T.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    if (own) o.userData.own = true;
    par.add(o);
    return o;
  }

  /**
   * 1. Framed Timber Coastal Signboard (replaces flat floating rectangle!)
   */
  function addFramedSign(title, sub, ac, w, h, par, x, y, z, ry = 0, signTexFn) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    // Solid weathered oak backing board
    pm(new T.BoxGeometry(w + 0.16, h + 0.16, 0.08), oakDarkM, 0, 0, -0.045, g, true);
    // Beveled perimeter frame rails
    pm(new T.BoxGeometry(w + 0.22, 0.075, 0.13), timberDarkM, 0, h / 2 + 0.06, -0.02, g, true);
    pm(new T.BoxGeometry(w + 0.22, 0.075, 0.13), timberDarkM, 0, -h / 2 - 0.06, -0.02, g, true);
    for (const sx of [-1, 1]) {
      pm(new T.BoxGeometry(0.075, h + 0.12, 0.13), timberDarkM, sx * (w / 2 + 0.07), 0, -0.02, g, true);
      // Wrought-iron top mounting brackets
      pm(new T.BoxGeometry(0.05, 0.26, 0.05), ironM, sx * (w * 0.36), h / 2 + 0.18, -0.04, g, true);
      // Small brass sign-light goose-neck cowl above sign
      const hood = pm(new T.ConeGeometry(0.09, 0.08, 8, 1, true), brassM, sx * (w * 0.26), h / 2 + 0.14, 0.18, g, true);
      hood.rotation.x = 0.45;
    }
    // Printed sign face with warm backlit evening glow (stays crisp & readable at night!)
    const sTex = signTexFn(title, sub, ac);
    const mat = new T.MeshStandardMaterial({
      map: sTex,
      emissive: new T.Color('#fff0d8').convertSRGBToLinear(),
      emissiveMap: sTex,
      emissiveIntensity: 0.18,
      roughness: 0.42,
      metalness: 0.06,
    });
    signMats.push(mat);
    const face = new T.Mesh(new T.PlaneGeometry(w, h), mat);
    face.position.set(0, 0, 0.004);
    face.userData.own = true;
    face.userData.ownMat = mat;
    face.userData.keepSeparate = true;
    g.add(face);
    par.add(g);
    return g;
  }

  /**
   * 2. Commercial 2-Group Italian Espresso Machine (replaces plain gray box!)
   */
  function addEspressoMachine(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Lower base & stainless drip tray grate
    pm(new T.BoxGeometry(0.68, 0.07, 0.46), darkMetal, 0, 0.035, 0, g, true);
    pm(new T.BoxGeometry(0.62, 0.015, 0.18), chrome, 0, 0.075, 0.13, g, true);
    // Rear boiler tower + stepped upper brew head canopy
    pm(new T.BoxGeometry(0.66, 0.40, 0.26), chrome, 0, 0.27, -0.09, g, true);
    pm(new T.BoxGeometry(0.66, 0.15, 0.42), chrome, 0, 0.395, -0.01, g, true);
    // Brushed vermilion side cheeks (classic Italian café look!)
    for (const sx of [-0.335, 0.335]) {
      pm(new T.BoxGeometry(0.025, 0.42, 0.43), fuelRedM, sx, 0.26, -0.01, g, true);
    }
    // Twin brass brew group heads + angled black-handled portafilters
    for (const gx of [-0.15, 0.15]) {
      pm(new T.CylinderGeometry(0.048, 0.044, 0.06, 12), brassM, gx, 0.295, 0.11, g, true);
      pm(new T.CylinderGeometry(0.042, 0.036, 0.045, 10), chrome, gx, 0.255, 0.11, g, true);
      const handle = pm(new T.CylinderGeometry(0.012, 0.016, 0.15, 8), black, gx, 0.24, 0.21, g, true);
      handle.rotation.x = PI / 2 + 0.14;
      // Ceramic espresso cup sitting under brew spout!
      pm(mugG, ceramicM, gx, 0.12, 0.12, g, false);
    }
    // Chrome steam wand + pressure gauge dial
    const wand = pm(new T.CylinderGeometry(0.008, 0.008, 0.18, 6), chrome, 0.27, 0.23, 0.13, g, true);
    wand.rotation.z = -0.35;
    wand.rotation.x = 0.25;
    const gauge = pm(new T.CylinderGeometry(0.036, 0.036, 0.018, 12), ceramicM, 0, 0.39, 0.205, g, true);
    gauge.rotation.x = PI / 2;
    // Top cup-warmer gallery rail + stacked ceramic mugs
    for (const rx of [-0.28, 0.28]) pm(new T.BoxGeometry(0.016, 0.055, 0.36), chrome, rx, 0.495, -0.02, g, true);
    pm(new T.BoxGeometry(0.58, 0.016, 0.016), chrome, 0, 0.515, 0.15, g, true);
    for (const [mx, mz] of [[-0.18, -0.08], [-0.06, -0.09], [0.09, -0.06], [0.20, -0.08], [-0.12, 0.02]]) {
      pm(mugG, ceramicM, mx, 0.51, mz, g, false);
    }
    par.add(g);
    return g;
  }

  /**
   * 3. Real Coastal Bar Stool (splayed timber legs + steel footrest ring + tufted round cushion!)
   */
  function addBarStool(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // 4 splayed turned wooden legs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4;
      const leg = pm(new T.CylinderGeometry(0.022, 0.017, 0.72, 8), oakDarkM, cos(a) * 0.17, 0.35, sin(a) * 0.17, g, true);
      leg.rotation.z = cos(a) * 0.14;
      leg.rotation.x = -sin(a) * 0.14;
    }
    // Brushed steel circular footrest ring + cross stretchers
    const ring = pm(new T.TorusGeometry(0.18, 0.012, 6, 16), chrome, 0, 0.24, 0, g, true);
    ring.rotation.x = PI / 2;
    // Wooden seat base + padded leather/terracotta cushion
    pm(new T.CylinderGeometry(0.205, 0.19, 0.036, 14), teakPropM, 0, 0.71, 0, g, true);
    pm(new T.CylinderGeometry(0.195, 0.205, 0.065, 14), cushionRedM, 0, 0.755, 0, g, true);
    par.add(g);
    return g;
  }

  /**
   * 4. Real Back-Bar Floating Teak Shelves with Lathe Glass Bottles, Labels & Espresso Cups!
   */
  function addBackBarShelves(par, x, y, z, width = 4.2) {
    const g = new T.Group();
    g.position.set(x, y, z);
    const bottleMats = [glassGrnM, glassAmbM, glassClrM, glassAmbM, glassGrnM, glassAmbM, glassClrM, glassGrnM];
    for (const sy of [1.18, 1.62]) {
      // Thick floating teak shelf + wrought-iron L-brackets
      pm(new T.BoxGeometry(width, 0.055, 0.34), teakPropM, 0, sy, 0.14, g, true);
      for (const bx of [-width * 0.38, 0, width * 0.38]) {
        pm(new T.BoxGeometry(0.04, 0.20, 0.04), ironM, bx, sy - 0.12, 0.01, g, true);
        pm(new T.BoxGeometry(0.04, 0.04, 0.28), ironM, bx, sy - 0.045, 0.13, g, true);
      }
    }
    // Lower shelf: 8 lathe-turned glass spirit & syrup bottles with wrap labels & corks
    for (let i = 0; i < 8; i++) {
      const bx = -width * 0.42 + i * (width * 0.84 / 7);
      const sc = 0.92 + (i % 3) * 0.09;
      const b = pm(bottleG, bottleMats[i % bottleMats.length], bx, 1.21, 0.16, g, false);
      b.scale.set(sc, sc, sc);
      const lb = pm(bottleLabelG, labelM, bx, 1.21 + 0.11 * sc, 0.16, g, false);
      lb.scale.set(sc, sc, sc);
      pm(new T.CylinderGeometry(0.014, 0.014, 0.025, 6), teakPropM, bx, 1.21 + 0.335 * sc, 0.16, g, true);
    }
    // Upper shelf: stacked ceramic mugs + brass coffee canisters + small chalkboard menu
    for (let i = 0; i < 4; i++) {
      pm(mugG, ceramicM, -1.55 + i * 0.16, 1.69, 0.15, g, false);
    }
    for (let i = 0; i < 3; i++) {
      pm(new T.CylinderGeometry(0.075, 0.075, 0.22, 12), i === 1 ? brassM : copperM, -0.35 + i * 0.24, 1.76, 0.16, g, true);
      pm(new T.CylinderGeometry(0.08, 0.08, 0.025, 12), oakDarkM, -0.35 + i * 0.24, 1.88, 0.16, g, true);
    }
    for (let i = 0; i < 3; i++) {
      const b = pm(bottleG, bottleMats[(i + 2) % bottleMats.length], 0.85 + i * 0.32, 1.65, 0.15, g, false);
      b.scale.setScalar(0.96);
    }
    par.add(g);
    return g;
  }

  /**
   * 5. Real Outdoor Café Patio Table + 2 Bistro Chairs + High-Clearance Ribbed Parasol (NEVER blocks camera!)
   */
  function addPatioUmbrellaSet(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Heavy cast-stone parasol base
    pm(new T.CylinderGeometry(0.24, 0.30, 0.10, 12), stoneM, 0, 0.05, 0, g, true);
    // Round slatted teak bistro table (height = 0.76m)
    pm(new T.CylinderGeometry(0.56, 0.56, 0.055, 16), teakPropM, 0, 0.76, 0, g, true);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4;
      const leg = pm(new T.CylinderGeometry(0.024, 0.02, 0.74, 6), oakDarkM, cos(a) * 0.30, 0.37, sin(a) * 0.30, g, true);
      leg.rotation.z = cos(a) * 0.12;
      leg.rotation.x = -sin(a) * 0.12;
    }
    // Coffee mug on table!
    pm(mugG, ceramicM, 0.22, 0.83, 0.12, g, false);
    // 2 coastal bistro chairs tucked beside the table
    for (const ca of [-0.65, PI - 0.65]) {
      const ch = new T.Group();
      ch.position.set(cos(ca) * 0.78, 0, sin(ca) * 0.78);
      ch.rotation.y = -ca - PI / 2;
      pm(new T.BoxGeometry(0.42, 0.04, 0.40), teakPropM, 0, 0.45, 0, ch, true);
      pm(new T.BoxGeometry(0.38, 0.04, 0.36), cushionRedM, 0, 0.485, 0, ch, true);
      for (const sx of [-0.18, 0.18]) {
        pm(new T.BoxGeometry(0.036, 0.45, 0.036), oakDarkM, sx, 0.225, 0.17, ch, true);
        pm(new T.BoxGeometry(0.036, 0.86, 0.036), oakDarkM, sx, 0.43, -0.17, ch, true);
      }
      for (const by of [0.64, 0.78]) pm(new T.BoxGeometry(0.38, 0.075, 0.026), teakPropM, 0, by, -0.17, ch, true);
      g.add(ch);
    }
    // Tall teak umbrella mast (2.78m high so canopy clears walking camera completely!)
    pm(new T.CylinderGeometry(0.032, 0.038, 2.78, 10), teakPropM, 0, 1.39, 0, g, true);
    pm(new T.CylinderGeometry(0.06, 0.06, 0.08, 10), brassM, 0, 2.28, 0, g, true); // runner hub
    // 8-rib scalloped alternating-panel canvas canopy (1.42m radius, raised cleanly above head height!)
    const segs = 8, rad = 1.42, topY = 2.86, rimY = 2.48;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
      const am = (a0 + a1) * 0.5;
      // Exact point-to-point wooden radial strut rib tucked cleanly UNDERNEATH the canvas gore seam!
      const rStart = V3(0, topY - 0.035, 0);
      const rEnd = V3(cos(a0) * rad * 0.96, rimY - 0.035, sin(a0) * rad * 0.96);
      const rDir = rEnd.clone().sub(rStart);
      const rib = pm(new T.BoxGeometry(0.020, rDir.length(), 0.020), oakDarkM, (rStart.x + rEnd.x) * 0.5, (rStart.y + rEnd.y) * 0.5, (rStart.z + rEnd.z) * 0.5, g, true);
      rib.quaternion.setFromUnitVectors(V3(0, 1, 0), rDir.normalize());
      // Individual alternating canvas gore panel
      const panelG = new T.BufferGeometry();
      panelG.setAttribute('position', new T.Float32BufferAttribute([
        0, topY, 0,
        cos(a0) * rad, rimY, sin(a0) * rad,
        cos(a1) * rad, rimY, sin(a1) * rad,
      ], 3));
      panelG.computeVertexNormals();
      pm(panelG, i % 2 === 0 ? canopyRedM : canopyCreamM, 0, 0, 0, g, true);
      // Hanging scalloped valance flap along rim
      const val = pm(new T.BoxGeometry(rad * 0.77, 0.14, 0.012), i % 2 === 0 ? canopyRedM : canopyCreamM, cos(am) * (rad * 0.924), rimY - 0.07, sin(am) * (rad * 0.924), g, true);
      val.rotation.y = -am + PI / 2;
    }
    // Turned wooden finial cap
    pm(new T.SphereGeometry(0.055, 8, 6), brassM, 0, topY + 0.05, 0, g, true);
    par.add(g);
    return g;
  }

  /**
   * 6. Sculpted Surfboard Rack with 3 Curved Extruded Shortboards, Center Stringers & Tail Fins!
   */
  function addSurfboardRack(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Slatted cedar A-frame rack
    pm(new T.BoxGeometry(0.62, 0.06, 1.75), oakDarkM, 0, 0.03, 0, g, true);
    for (const sz of [-0.78, 0.78]) {
      pm(new T.BoxGeometry(0.07, 1.05, 0.07), oakDarkM, -0.22, 0.55, sz, g, true);
      pm(new T.BoxGeometry(0.55, 0.06, 0.06), oakDarkM, 0, 0.96, sz, g, true);
    }
    pm(new T.BoxGeometry(0.06, 0.06, 1.66), oakDarkM, -0.22, 0.96, 0, g, true);
    for (const dz of [-0.54, 0.0, 0.54]) {
      pm(new T.BoxGeometry(0.46, 0.04, 0.04), teakPropM, 0.02, 0.96, dz, g, true);
    }
    // 3 real sculpted surfboards with center stringer stripe & skeg fin
    const boardCols = ['#e64823', '#1c8a66', '#ebb94d'];
    boardCols.forEach((hex, i) => {
      const bg = new T.Group();
      bg.position.set(0.06, 0.98, -0.50 + i * 0.50);
      bg.rotation.y = PI / 2;
      bg.rotation.x = -0.17;
      pm(surfGeo, PM(hex, 0.22, 0.06), 0, 0, 0, bg, false);
      // Center racing stringer stripe + tail fin
      pm(new T.BoxGeometry(0.03, 1.78, 0.07), creamM, 0, 0, 0, bg, true);
      const fin = pm(new T.BoxGeometry(0.015, 0.16, 0.14), black, 0, -0.74, -0.08, bg, true);
      fin.rotation.x = 0.35;
      g.add(bg);
    });
    par.add(g);
    return g;
  }

  /**
   * 7. Slatted Maritime Cargo Crate (replaces plain brown cube!)
   */
  function addWoodenCrate(par, x, y, z, s = 0.76) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Recessed plank inner body
    pm(new T.BoxGeometry(s * 0.88, s * 0.88, s * 0.88), oakDarkM, 0, s * 0.5, 0, g, true);
    const r = s * 0.09, h = s * 0.5, e = s * 0.455;
    // 4 vertical corner posts + 8 horizontal perimeter rails
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pm(new T.BoxGeometry(r, s, r), teakPropM, sx * e, h, sz * e, g, true);
    }
    for (const sy of [r * 0.5, s - r * 0.5]) {
      for (const sz of [-1, 1]) pm(new T.BoxGeometry(s, r, r), teakPropM, 0, sy, sz * e, g, true);
      for (const sx of [-1, 1]) pm(new T.BoxGeometry(r, r, s), teakPropM, sx * e, sy, 0, g, true);
    }
    // Diagonal cross-braces on front & sides
    const diagLen = s * 1.06;
    for (const sz of [-1, 1]) {
      const db = pm(new T.BoxGeometry(diagLen, r * 0.85, r * 0.55), teakPropM, 0, h, sz * (e + 0.005), g, true);
      db.rotation.z = PI / 4;
    }
    par.add(g);
    return g;
  }

  /**
   * 8. Coopered Bulged Oak Barrel with 4 Riveted Iron Hoops (replaces plain cylinder!)
   */
  function addOakBarrel(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    pm(barrelBodyG, oakDarkM, 0, 0, 0, g, false);
    for (const [hy, sc] of [[0.10, 0.88], [0.28, 0.99], [0.58, 0.99], [0.76, 0.88]]) {
      const hp = pm(barrelHoopG, ironM, 0, hy, 0, g, false);
      hp.scale.set(sc, 1, sc);
    }
    par.add(g);
    return g;
  }

  /**
   * 9. SOLAS Maritime Lifering with 4 White Reflective Bands & Grab-Rope
   */
  function addLifering(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    pm(new T.TorusGeometry(0.36, 0.085, 10, 22), coralM, 0, 0, 0, g, true);
    pm(new T.TorusGeometry(0.45, 0.015, 6, 22), creamM, 0, 0, 0, g, true); // grab rope
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4;
      const band = pm(new T.TorusGeometry(0.092, 0.018, 6, 12), ceramicM, cos(a) * 0.36, sin(a) * 0.36, 0, g, true);
      band.rotation.y = PI / 2;
      band.rotation.x = a;
    }
    pm(new T.BoxGeometry(0.06, 0.14, 0.08), brassM, 0, 0.42, -0.05, g, true);
    par.add(g);
    return g;
  }

  /**
   * 10. Boatyard Shelving Props: Detailed Paint Cans, Marine Oil Jugs, POS Terminal & Brass Prop Trophy
   */
  function addPaintCan(par, x, y, z, hex) {
    const g = new T.Group();
    g.position.set(x, y, z);
    pm(new T.CylinderGeometry(0.14, 0.14, 0.30, 14), chrome, 0, 0.15, 0, g, true);
    pm(new T.CylinderGeometry(0.143, 0.143, 0.21, 14), PM(hex, 0.24, 0.15), 0, 0.15, 0, g, true);
    const rim = pm(new T.TorusGeometry(0.142, 0.012, 6, 14), chrome, 0, 0.30, 0, g, true);
    rim.rotation.x = PI / 2;
    const bail = pm(new T.TorusGeometry(0.15, 0.007, 5, 12, PI), chrome, 0, 0.26, 0.04, g, true);
    bail.rotation.x = 0.7;
    par.add(g);
  }

  function addOilJug(par, x, y, z, mat) {
    const g = new T.Group();
    g.position.set(x, y, z);
    pm(new T.BoxGeometry(0.24, 0.30, 0.14), mat, 0, 0.15, 0, g, true);
    pm(new T.CylinderGeometry(0.028, 0.036, 0.08, 8), mat, -0.06, 0.33, 0, g, true);
    pm(new T.CylinderGeometry(0.032, 0.032, 0.025, 8), black, -0.06, 0.38, 0, g, true);
    pm(new T.BoxGeometry(0.04, 0.16, 0.04), mat, 0.12, 0.22, 0, g, true);
    pm(new T.BoxGeometry(0.16, 0.14, 0.01), labelM, 0, 0.15, 0.072, g, true);
    par.add(g);
  }

  function addPropTrophy(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Stepped mahogany trophy base
    pm(new T.BoxGeometry(0.32, 0.06, 0.24), oakDarkM, 0, 0.03, 0, g, true);
    pm(new T.BoxGeometry(0.24, 0.04, 0.18), oakDarkM, 0, 0.08, 0, g, true);
    pm(new T.CylinderGeometry(0.018, 0.024, 0.16, 8), brassM, 0, 0.18, 0, g, true);
    // 3-blade sculpted brass marine propeller
    const hub = new T.Group();
    hub.position.set(0, 0.30, 0);
    pm(new T.CylinderGeometry(0.042, 0.034, 0.10, 12), brassM, 0, 0, 0, hub, true).rotation.x = PI / 2;
    for (let i = 0; i < 3; i++) {
      const bg = new T.Group();
      bg.rotation.z = (i * PI * 2) / 3;
      const bl = pm(new T.BoxGeometry(0.095, 0.18, 0.014), brassM, 0, 0.11, 0, bg, true);
      bl.rotation.y = 0.48;
      hub.add(bg);
    }
    g.add(hub);
    par.add(g);
  }

  function addPOSTerminal(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    pm(new T.BoxGeometry(0.46, 0.09, 0.38), darkMetal, 0, 0.045, 0, g, true); // cash drawer
    pm(new T.BoxGeometry(0.10, 0.02, 0.02), chrome, 0, 0.045, 0.195, g, true);
    pm(new T.CylinderGeometry(0.026, 0.034, 0.20, 8), chrome, 0, 0.18, -0.04, g, true);
    const scr = new T.Group();
    scr.position.set(0, 0.30, -0.02);
    scr.rotation.x = -0.35;
    pm(new T.BoxGeometry(0.42, 0.28, 0.035), black, 0, 0, 0, scr, true);
    pm(new T.BoxGeometry(0.36, 0.22, 0.01), winGlowM, 0, 0, 0.018, scr, true);
    g.add(scr);
    par.add(g);
  }

  /**
   * 11. Real Marina Fuel Dispenser Pump (replaces orange box + floating donut!)
   */
  function addFuelPump(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Concrete curb island plinth + brushed stainless base skirt
    pm(new T.BoxGeometry(0.84, 0.14, 0.72), stoneM, 0, 0.07, 0, g, true);
    pm(new T.BoxGeometry(0.72, 0.16, 0.56), darkMetal, 0, 0.22, 0, g, true);
    // Main enameled coral/steel body + recessed upper display hood
    pm(new T.BoxGeometry(0.68, 1.38, 0.52), fuelRedM, 0, 0.99, 0, g, true);
    pm(new T.BoxGeometry(0.74, 0.12, 0.58), chrome, 0, 1.72, 0, g, true);
    pm(new T.CylinderGeometry(0.18, 0.20, 0.08, 14), fuelRedM, 0, 1.82, 0, g, true); // vintage marina globe cap
    // Recessed backlit LCD price/gallon meter on front & back
    pm(new T.BoxGeometry(0.54, 0.46, 0.05), darkMetal, 0, 1.28, 0.255, g, true);
    const meter = new T.Mesh(new T.PlaneGeometry(0.46, 0.38), fuelMeterM);
    meter.position.set(0, 1.28, 0.284);
    meter.userData.own = true;
    meter.userData.keepSeparate = true;
    g.add(meter);
    // Chrome nozzle holster + realistic curved rubber hose + trigger nozzle
    pm(new T.BoxGeometry(0.08, 0.34, 0.16), chrome, 0.36, 1.15, 0.04, g, true);
    const hosePts = [
      V3(0.35, 1.50, 0.0), V3(0.50, 1.15, 0.05), V3(0.52, 0.55, 0.08),
      V3(0.45, 0.72, 0.06), V3(0.39, 1.05, 0.04),
    ];
    pm(new T.TubeGeometry(new T.CatmullRomCurve3(hosePts), 16, 0.022, 7), black, 0, 0, 0, g, true);
    // Chrome fuel nozzle grip & spout tucked in holster
    pm(new T.BoxGeometry(0.04, 0.14, 0.10), darkMetal, 0.39, 1.12, 0.04, g, true);
    const sp = pm(new T.CylinderGeometry(0.012, 0.014, 0.18, 6), chrome, 0.39, 1.24, 0.04, g, true);
    sp.rotation.x = -0.35;
    // Protective yellow/steel corner bollard
    pm(new T.CylinderGeometry(0.065, 0.065, 0.85, 10), brassM, -0.58, 0.425, 0.32, g, true);
    par.add(g);
    return g;
  }

  /**
   * 12. Real Maritime Pier Mooring Bollard (T-cleat) & Wrought-Iron Hooded Pier Lantern!
   */
  function addPierBollard(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    pm(new T.BoxGeometry(0.32, 0.04, 0.24), ironM, 0, 0.02, 0, g, true);
    pm(new T.CylinderGeometry(0.075, 0.10, 0.26, 10), ironM, 0, 0.16, 0, g, true);
    pm(new T.CylinderGeometry(0.042, 0.042, 0.34, 8), ironM, 0, 0.27, 0, g, true).rotation.z = PI / 2;
    pm(new T.CylinderGeometry(0.095, 0.095, 0.035, 10), brassM, 0, 0.30, 0, g, true);
    par.add(g);
  }

  function addPierLantern(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Tapered timber post with iron collar
    pm(new T.CylinderGeometry(0.085, 0.11, 1.65, 10), oakDarkM, 0, 0.825, 0, g, true);
    pm(new T.CylinderGeometry(0.115, 0.115, 0.06, 10), ironM, 0, 1.64, 0, g, true);
    // Wrought-iron square lantern cage (4 thin corner ribs + bottom base + copper pyramid hood + glowing bulb)
    pm(new T.BoxGeometry(0.28, 0.04, 0.28), ironM, 0, 1.68, 0, g, true);
    for (const sx of [-0.11, 0.11]) for (const sz of [-0.11, 0.11]) {
      pm(new T.BoxGeometry(0.022, 0.34, 0.022), ironM, sx, 1.86, sz, g, true);
    }
    const bulb = new T.Mesh(new T.SphereGeometry(0.085, 10, 8), dockLampM);
    bulb.position.set(0, 1.85, 0);
    bulb.userData.own = true;
    g.add(bulb);
    const hood = pm(new T.ConeGeometry(0.24, 0.18, 4), copperM, 0, 2.12, 0, g, true);
    hood.rotation.y = PI / 4;
    pm(new T.SphereGeometry(0.032, 8, 6), brassM, 0, 2.22, 0, g, true);
    par.add(g);
  }

  function addCoiledRope(par, x, y, z) {
    const g = new T.Group();
    g.position.set(x, y, z);
    for (let i = 0; i < 4; i++) {
      const t = pm(new T.TorusGeometry(0.16 + i * 0.048, 0.024, 6, 16), ropeMat, 0, 0.024 + (i % 2) * 0.012, 0, g, true);
      t.rotation.x = PI / 2;
    }
    par.add(g);
  }

  /**
   * 13. Framed Coastal Multi-Pane Window + Stone Sill + Dual Louvered Shutters (replaces flat yellow box!)
   */
  function addCoastalWindow(par, x, y, z, w = 1.18, h = 1.06, withShutters = true) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Outer timber frame + glowing glass pane + cross mullions
    pm(new T.BoxGeometry(w, h, 0.08), oakDarkM, 0, 0, 0, g, true);
    pm(new T.BoxGeometry(w - 0.16, h - 0.16, 0.04), winGlowM, 0, 0, 0.03, g, true);
    pm(new T.BoxGeometry(0.045, h - 0.12, 0.06), oakDarkM, 0, 0, 0.045, g, true);
    pm(new T.BoxGeometry(w - 0.12, 0.045, 0.06), oakDarkM, 0, 0, 0.045, g, true);
    // Projecting stone window sill
    pm(new T.BoxGeometry(w + 0.16, 0.09, 0.18), stoneM, 0, -h / 2 - 0.03, 0.05, g, true);
    if (withShutters) {
      for (const sx of [-1, 1]) {
        const sh = new T.Group();
        sh.position.set(sx * (w / 2 + 0.20), 0, 0.05);
        sh.rotation.y = sx * -0.18;
        pm(new T.BoxGeometry(0.34, h - 0.04, 0.045), shutterM, 0, 0, 0, sh, true);
        // Horizontal louver slats
        for (let ly = -0.36; ly <= 0.36; ly += 0.12) {
          pm(new T.BoxGeometry(0.28, 0.04, 0.058), shutterM, 0, ly, 0.008, sh, true);
        }
        g.add(sh);
      }
    }
    par.add(g);
  }

  /**
   * 14. Grand Maritime Lighthouse with Stone Steps, Entry Door, Gallery Handrail, Glazed Lantern Room & Copper Cupola!
   */
  function buildLighthouse({ par, x, y, z, lhWhiteM, lhRedM, lhDarkM, lhGlowM, lhBeamG, lhBeamM }) {
    const lh = new T.Group();
    lh.position.set(x, y, z);

    // Tiered octagonal stone plinth & entry landing
    pm(new T.CylinderGeometry(5.5, 6.2, 0.75, 16), stoneM, 0, 0.15, 0, lh, true);
    pm(new T.CylinderGeometry(3.35, 3.65, 0.65, 16), stoneM, 0, 0.78, 0, lh, true);
    // Stepped tapered masonry tower (white plaster + iconic vermilion maritime stripes)
    pm(new T.CylinderGeometry(1.52, 2.85, 13.4, 20), lhWhiteM, 0, 7.3, 0, lh, true);
    pm(new T.CylinderGeometry(2.14, 2.48, 3.3, 20), lhRedM, 0, 4.4, 0, lh, true);
    pm(new T.CylinderGeometry(1.66, 1.94, 2.8, 20), lhRedM, 0, 10.6, 0, lh, true);

    // Arched recessed oak entry door + stone threshold steps at base
    pm(new T.BoxGeometry(1.45, 0.24, 1.35), stoneM, 0, 0.62, 2.95, lh, true);
    pm(new T.BoxGeometry(1.30, 2.25, 0.45), stoneM, 0, 1.85, 2.62, lh, true);
    pm(new T.BoxGeometry(0.95, 1.95, 0.12), oakDarkM, 0, 1.72, 2.82, lh, true);
    pm(new T.SphereGeometry(0.05, 8, 6), brassM, 0.32, 1.68, 2.90, lh, true);

    // 3 staggered deep-set spiral-staircase porthole windows climbing the tower
    for (const [wy, wa, wr] of [[4.6, 0.6, 2.34], [7.8, 2.4, 2.04], [10.8, 4.3, 1.76]]) {
      const wg = new T.Group();
      wg.position.set(sin(wa) * wr, wy, cos(wa) * wr);
      wg.rotation.y = wa;
      pm(new T.BoxGeometry(0.66, 0.92, 0.22), ironM, 0, 0, 0, wg, true);
      pm(new T.BoxGeometry(0.48, 0.74, 0.08), winGlowM, 0, 0, 0.09, wg, true);
      pm(new T.BoxGeometry(0.05, 0.76, 0.12), ironM, 0, 0, 0.11, wg, true);
      pm(new T.BoxGeometry(0.50, 0.05, 0.12), ironM, 0, 0, 0.11, wg, true);
      lh.add(wg);
    }

    // Corbeled stone cornice + cantilevered circular gallery deck
    pm(new T.CylinderGeometry(2.35, 1.58, 0.72, 20), stoneM, 0, 13.85, 0, lh, true);
    pm(new T.CylinderGeometry(2.45, 2.45, 0.28, 20), lhDarkM, 0, 14.32, 0, lh, true);
    // Gallery safety railing: 16 iron balusters + double horizontal ring handrails
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2;
      pm(new T.CylinderGeometry(0.028, 0.028, 0.96, 6), ironM, cos(a) * 2.34, 14.92, sin(a) * 2.34, lh, true);
    }
    for (const ry of [14.95, 15.38]) {
      const hr = pm(new T.TorusGeometry(2.34, 0.032, 6, 24), ironM, 0, ry, 0, lh, true);
      hr.rotation.x = PI / 2;
    }

    // Lantern room parapet + glowing Fresnel lens drum + 8 vertical iron glazing mullions
    pm(new T.CylinderGeometry(1.42, 1.48, 0.85, 18), lhRedM, 0, 14.85, 0, lh, true);
    const gl = new T.Mesh(new T.CylinderGeometry(1.22, 1.22, 2.05, 18), lhGlowM);
    gl.position.y = 16.25;
    gl.userData.own = true;
    gl.userData.keepSeparate = true;
    lh.add(gl);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      pm(new T.BoxGeometry(0.06, 2.15, 0.06), ironM, cos(a) * 1.38, 16.25, sin(a) * 1.38, lh, true);
    }
    // Ribbed copper cupola dome + vent ball + lightning spire
    pm(new T.CylinderGeometry(1.55, 1.62, 0.22, 18), lhDarkM, 0, 17.35, 0, lh, true);
    pm(new T.SphereGeometry(1.42, 18, 10, 0, PI * 2, 0, PI * 0.52), copperM, 0, 17.42, 0, lh, true);
    pm(new T.SphereGeometry(0.24, 10, 8), brassM, 0, 18.92, 0, lh, true);
    pm(new T.CylinderGeometry(0.015, 0.035, 1.15, 6), brassM, 0, 19.55, 0, lh, true);

    // Rotating volumetric lighthouse beams
    const pivot = new T.Group();
    pivot.position.y = 16.25;
    const beam1 = new T.Mesh(lhBeamG, lhBeamM);
    const beam2 = new T.Mesh(lhBeamG, lhBeamM);
    beam2.rotation.y = PI;
    beam1.renderOrder = beam2.renderOrder = 3;
    beam1.userData.keepSeparate = beam2.userData.keepSeparate = true;
    pivot.add(beam1, beam2);
    lh.add(pivot);

    par.add(lh);
    return { lh, pivot };
  }

  /**
   * 15. High-Detail Pirate / Maritime Treasure Chest (arched hinged lid, iron/brass straps, lockplate, handles & gold coin hoard!)
   */
  function buildTreasureChest(par, x, y, z, ry, isLooted) {
    const ch = new T.Group();
    ch.position.set(x, y, z);
    ch.rotation.y = ry;

    // 4 short wooden feet + tapered oak chest walls (open top so interior gold coins sit inside!)
    for (const sx of [-0.48, 0.48]) for (const sz of [-0.28, 0.28]) {
      pm(new T.BoxGeometry(0.11, 0.07, 0.11), ironM, sx, 0.035, sz, ch, true);
    }
    // Floor + 4 thick oak side walls
    pm(new T.BoxGeometry(1.06, 0.07, 0.68), oakDarkM, 0, 0.10, 0, ch, true);
    pm(new T.BoxGeometry(1.08, 0.48, 0.07), oakDarkM, 0, 0.34, 0.33, ch, true);
    pm(new T.BoxGeometry(1.08, 0.48, 0.07), oakDarkM, 0, 0.34, -0.33, ch, true);
    pm(new T.BoxGeometry(0.07, 0.48, 0.68), oakDarkM, -0.52, 0.34, 0, ch, true);
    pm(new T.BoxGeometry(0.07, 0.48, 0.68), oakDarkM, 0.52, 0.34, 0, ch, true);

    // 3 heavy riveted brass/iron vertical binding straps + bottom/top trim moldings
    for (const sx of [-0.46, 0, 0.46]) {
      pm(new T.BoxGeometry(0.085, 0.52, 0.76), brassM, sx, 0.33, 0, ch, true);
    }
    pm(new T.BoxGeometry(1.14, 0.065, 0.76), ironM, 0, 0.10, 0, ch, true);
    pm(new T.BoxGeometry(1.14, 0.055, 0.76), ironM, 0, 0.55, 0, ch, true);
    // Ornate front brass escutcheon lockplate & recessed dark keyhole
    pm(new T.BoxGeometry(0.18, 0.20, 0.045), brassM, 0, 0.44, 0.37, ch, true);
    pm(new T.CylinderGeometry(0.022, 0.022, 0.05, 8), black, 0, 0.46, 0.375, ch, true).rotation.x = PI / 2;
    pm(new T.BoxGeometry(0.022, 0.06, 0.05), black, 0, 0.42, 0.375, ch, true);
    // Swinging iron/brass side carry ring handles
    for (const sx of [-0.57, 0.57]) {
      const hdl = pm(new T.TorusGeometry(0.085, 0.016, 6, 14), brassM, sx, 0.34, 0, ch, true);
      hdl.rotation.y = PI / 2;
    }

    // Overflowing gleaming gold coin hoard, gold bullion bars & ruby/emerald gems inside!
    const hoard = new T.Group();
    hoard.position.set(0, 0.38, 0);
    pm(coinMoundG, goldM, 0, 0, 0, hoard, false);
    for (const [gx, gy, gz, ry2] of [[-0.22, 0.14, 0.06, 0.4], [0.18, 0.15, -0.05, -0.5], [0.02, 0.18, 0.09, 1.1]]) {
      const bar = pm(new T.BoxGeometry(0.18, 0.06, 0.08), goldM, gx, gy, gz, hoard, true);
      bar.rotation.y = ry2;
      bar.rotation.z = 0.18;
    }
    pm(new T.OctahedronGeometry(0.06, 0), rubyM, -0.10, 0.20, -0.04, hoard, true);
    pm(new T.OctahedronGeometry(0.055, 0), emeraldM, 0.24, 0.16, 0.10, hoard, true);
    pm(new T.OctahedronGeometry(0.05, 0), rubyM, 0.06, 0.21, -0.10, hoard, true);
    ch.add(hoard);

    // Hinged arched barrel-vaulted lid group (pivots cleanly at rear hinge y=0.56, z=-0.36!)
    const lid = new T.Group();
    lid.position.set(0, 0.56, -0.36);
    const lidWood = new T.Mesh(chestLidWoodG, oakDarkM);
    lidWood.castShadow = lidWood.receiveShadow = true;
    lidWood.userData.keepSeparate = true;
    lid.add(lidWood);
    for (const sx of [-0.46, 0, 0.46]) {
      const arc = new T.Mesh(chestBandArcG, brassM);
      arc.position.x = sx;
      arc.castShadow = true;
      arc.userData.keepSeparate = true;
      lid.add(arc);
    }
    const clasp = new T.Mesh(new T.BoxGeometry(0.12, 0.14, 0.04), brassM);
    clasp.position.set(0, 0.02, 0.72);
    clasp.userData.keepSeparate = true;
    lid.add(clasp);
    ch.add(lid);

    // Subtle floating golden treasure glint marker
    const chGlow = new T.Mesh(new T.OctahedronGeometry(0.16, 0), glow('#ffd25a', 3.4));
    chGlow.position.set(0, 1.28, 0);
    chGlow.userData.keepSeparate = true;
    ch.add(chGlow);

    if (isLooted) {
      lid.rotation.x = -1.65;
      chGlow.visible = false;
    }
    par.add(ch);
    return { ch, lid, chGlow };
  }

  /**
   * 16. Real Maritime Coast Guard Channel Buoy (steel drum + 4-leg lattice tower + solar top + caged beacon!)
   */
  function buildChannelBuoy(redSide, buoyRedM, buoyGreenM, buoyLightR, buoyLightG) {
    const g = new T.Group();
    g.scale.setScalar(1.22);
    const bm = redSide ? buoyRedM : buoyGreenM;
    // Wide floating steel drum + lower ballast skirt + rub fender ring
    pm(new T.CylinderGeometry(0.86, 0.78, 0.78, 16), bm, 0, 0.12, 0, g, true);
    pm(new T.CylinderGeometry(0.70, 0.45, 0.45, 14), ironM, 0, -0.45, 0, g, true);
    const fender = pm(new T.TorusGeometry(0.86, 0.065, 6, 18), black, 0, 0.44, 0, g, true);
    fender.rotation.x = PI / 2;
    // 4-legged tapered steel lattice tower
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4;
      const leg = pm(new T.CylinderGeometry(0.032, 0.042, 1.72, 6), bm, cos(a) * 0.42, 1.32, sin(a) * 0.42, g, true);
      leg.rotation.z = cos(a) * 0.17;
      leg.rotation.x = -sin(a) * 0.17;
    }
    // Horizontal cross rings & daymark top plate
    for (const [ry, rr] of [[1.15, 0.44], [1.75, 0.34], [2.12, 0.28]]) {
      const cr = pm(new T.TorusGeometry(rr, 0.022, 5, 12), bm, 0, ry, 0, g, true);
      cr.rotation.x = PI / 2;
    }
    // Daymark sign board (triangular for red port/starboard nun, square for green can)
    pm(new T.BoxGeometry(0.46, 0.42, 0.04), bm, 0, 1.48, 0.36, g, true);
    pm(new T.BoxGeometry(0.46, 0.42, 0.04), bm, 0, 1.48, -0.36, g, true);
    // Solar panel cap + caged flashing marine lantern
    pm(new T.CylinderGeometry(0.30, 0.30, 0.06, 12), ironM, 0, 2.15, 0, g, true);
    const lm = (redSide ? buoyLightR : buoyLightG).clone();
    const bulb = new T.Mesh(new T.CylinderGeometry(0.10, 0.10, 0.22, 10), lm);
    bulb.position.y = 2.30;
    g.add(bulb);
    pm(new T.ConeGeometry(0.16, 0.10, 8), ironM, 0, 2.45, 0, g, true);
    return { g, bulb, lm };
  }

  /**
   * 17. Sculpted Coastal Seagull (streamlined body, head, yellow beak, fanned tail & arched 2-segment wings!)
   */
  function createSeagull(scene) {
    const g = new T.Group();
    const bodyM = M('#f4f4f0', 0.72, 0);
    const slateWingM = M('#8a96a3', 0.72, 0, { side: T.DoubleSide });
    const tipM = M('#1e2228', 0.65, 0, { side: T.DoubleSide });
    const beakM = M('#e8a628', 0.45, 0);

    // Streamlined fuselage + head + yellow beak + fanned tail
    const body = new T.Mesh(new T.SphereGeometry(0.14, 10, 8), bodyM);
    body.scale.set(0.95, 0.78, 2.55);
    const head = new T.Mesh(new T.SphereGeometry(0.095, 10, 8), bodyM);
    head.position.set(0, 0.055, 0.34);
    const beak = new T.Mesh(new T.ConeGeometry(0.026, 0.13, 6), beakM);
    beak.rotation.x = PI / 2 + 0.12;
    beak.position.set(0, 0.035, 0.46);
    const tail = new T.Mesh(new T.BoxGeometry(0.24, 0.018, 0.24), bodyM);
    tail.position.set(0, 0.01, -0.36);
    tail.rotation.x = 0.08;
    g.add(body, head, beak, tail);

    // Cambered 2-segment wing with iconic dark charcoal outer primaries
    const innerG = new T.BufferGeometry();
    innerG.setAttribute('position', new T.Float32BufferAttribute([
      0, 0.02, 0.16,  0, 0, -0.14,  0.62, 0.06, 0.06,
      0.62, 0.06, 0.06,  0, 0, -0.14,  0.60, 0.04, -0.16,
    ], 3));
    innerG.computeVertexNormals();
    const outerG = new T.BufferGeometry();
    outerG.setAttribute('position', new T.Float32BufferAttribute([
      0.62, 0.06, 0.06,  0.60, 0.04, -0.16,  1.24, -0.04, -0.18,
      1.24, -0.04, -0.18,  0.60, 0.04, -0.16,  1.05, -0.02, -0.26,
    ], 3));
    outerG.computeVertexNormals();

    const makeWing = (mirrorX) => {
      const wg = new T.Group();
      wg.add(new T.Mesh(innerG, slateWingM), new T.Mesh(outerG, tipM));
      if (mirrorX) wg.scale.x = -1;
      return wg;
    };
    const l = makeWing(false), r = makeWing(true);
    g.add(l, r);
    scene.add(g);
    return { g, l, r };
  }

  function addPendantLamp(par, x, y, z, cordLen = 0.55) {
    const g = new T.Group();
    g.position.set(x, y, z);
    pm(new T.CylinderGeometry(0.014, 0.014, cordLen, 6), ironM, 0, -cordLen * 0.5, 0, g, true);
    pm(new T.CylinderGeometry(0.036, 0.042, 0.07, 8), brassM, 0, -cordLen, 0, g, true);
    pm(new T.ConeGeometry(0.18, 0.13, 12, 1, true), copperM, 0, -cordLen - 0.06, 0, g, true);
    const b = new T.Mesh(new T.SphereGeometry(0.055, 8, 6), dockLampM);
    b.position.set(0, -cordLen - 0.11, 0);
    b.userData.own = true;
    g.add(b);
    const cone = new T.Mesh(lampConeG, lampConeM);
    cone.position.set(0, -cordLen - 0.10, 0);
    cone.renderOrder = 3;
    cone.userData.keepSeparate = true;
    g.add(cone);
    par.add(g);
  }

  function setNightGlow(nt, dsk) {
    const k = Math.min(1, nt * 1.15 + dsk * 1.6);
    lampConeM.opacity = k * 0.13;
    const em = 0.16 + k * 0.95;
    for (let i = 0; i < signMats.length; i++) signMats[i].emissiveIntensity = em;
  }

  return {
    oakDarkM,
    setNightGlow,
    teakPropM,
    addFramedSign,
    addPendantLamp,
    addEspressoMachine,
    addBarStool,
    addBackBarShelves,
    addPatioUmbrellaSet,
    addSurfboardRack,
    addWoodenCrate,
    addOakBarrel,
    addLifering,
    addPaintCan,
    addOilJug,
    addPropTrophy,
    addPOSTerminal,
    addFuelPump,
    addPierBollard,
    addPierLantern,
    addCoiledRope,
    addCoastalWindow,
    buildLighthouse,
    buildTreasureChest,
    buildChannelBuoy,
    createSeagull,
  };
}
