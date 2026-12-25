import * as THREE from 'three';

const { sin, cos, PI } = Math;

export const CAFE_DRINKS = [
  { id: 'coconut',  n: 'Fresh King Coconut',    d: '+40% boost refill & chill aura (120s)', c: 45, dur: 120, spdMul: 1.08, boostAdd: 40, sips: 4, sw: '#7fa846' },
  { id: 'mango',    n: 'Mango Breeze Smoothie', d: '+12% speed & springier jump (90s)',     c: 55, dur: 90,  spdMul: 1.12, boostAdd: 25, sips: 4, sw: '#f29f24' },
  { id: 'espresso', n: 'Iced Island Espresso',  d: '+18% sprint speed & crisp focus (90s)', c: 60, dur: 90,  spdMul: 1.18, boostAdd: 20, sips: 3, sw: '#5c3824' },
  { id: 'coldbrew', n: 'Sea Salt Cold Brew',    d: '+20% sprint & steady calm (120s)',      c: 70, dur: 120, spdMul: 1.20, boostAdd: 30, sips: 4, sw: '#c9a682' },
];

export function createLoungeKit({ T, M, PM, lin, pierWoodM, woodIntM, timberDarkM, stoneM, brassM, creamM, fabricNormal, fireNoiseTex, U }) {
  const teakM = M('#9c6e42', 0.62, 0.04, { map: woodIntM.map, normalMap: woodIntM.normalMap, normalScale: new T.Vector2(0.75, 0.75) });
  const oakM = M('#4f351e', 0.78, 0.04, { map: pierWoodM.map, normalMap: pierWoodM.normalMap, normalScale: new T.Vector2(0.8, 0.8) });
  const towelCreamM = M('#efe8d8', 0.90, 0.0, { normalMap: fabricNormal, normalScale: new T.Vector2(0.55, 0.55) });
  const towelCoralM = M('#cc4b2f', 0.88, 0.0, { normalMap: fabricNormal, normalScale: new T.Vector2(0.55, 0.55) });
  const towelTealM = M('#1f6e6e', 0.88, 0.0, { normalMap: fabricNormal, normalScale: new T.Vector2(0.55, 0.55) });
  const canvasM = M('#f0eadc', 0.86, 0.0, { side: T.DoubleSide, normalMap: fabricNormal, normalScale: new T.Vector2(0.45, 0.45) });
  const sandalM = M('#2d4b5a', 0.82, 0.0);
  const strapM = M('#e3c89a', 0.85, 0.0);
  const copperM = M('#8a5436', 0.34, 0.78);
  const darkIronM = M('#22262c', 0.44, 0.82);

  // Ultra-light shared 8-triangle crossed volumetric tiki-torch flame (controlled by a single uOp uniform!)
  const tikiFlameGeo = (() => {
    const pos = [], uv = [], idx = [];
    let vb = 0;
    for (let k = 0; k < 2; k++) {
      const a = k * (PI * 0.5) + 0.35;
      const ca = cos(a), sa = sin(a);
      const hw = 0.145, h = 0.42;
      for (let j = 0; j <= 2; j++) {
        const vt = j / 2;
        const w = hw * (1 - vt * 0.25);
        pos.push(-ca * w, vt * h, -sa * w, ca * w, vt * h, sa * w);
        uv.push(0, vt, 1, vt);
      }
      idx.push(vb, vb + 1, vb + 2, vb + 1, vb + 3, vb + 2, vb + 2, vb + 3, vb + 4, vb + 3, vb + 5, vb + 4);
      vb += 6;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  })();

  const tikiFlameMat = new T.ShaderMaterial({
    uniforms: {
      uT: U.t,
      uW: U.windStr,
      uOp: { value: 0 },
      uNoise: { value: fireNoiseTex },
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    fog: false,
    vertexShader: `uniform float uT,uW;varying vec2 vUv;
      void main(){
        vUv=uv;vec3 p=position;float h=clamp(uv.y,0.,1.);
        float sw=sin(uT*11.5+h*6.+p.x*12.)*.038*h;
        p.x+=(.8*uW*.14+sw)*h*h;
        p.z+=(.6*uW*.14+cos(uT*9.2+h*5.)*.032*h)*h*h;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `uniform float uT,uOp;uniform sampler2D uNoise;varying vec2 vUv;
      void main(){
        if(uOp<.01)discard;
        float x=abs(vUv.x-.5)*2.,y=vUv.y;
        float n1=texture2D(uNoise,vec2(vUv.x*1.8,y*1.4-uT*2.2)).r;
        float n2=texture2D(uNoise,vec2(vUv.x*3.4+.3,y*2.6-uT*3.5)).g;
        float turb=n1*.62+n2*.38;
        float taper=mix(.88,.08,pow(y,.75));
        float dist=x/(taper+.001)+(turb-.5)*(.68+y*.55);
        float sh=(1.-smoothstep(.24,.98,dist))*smoothstep(0.,.14,y)*(1.-smoothstep(.76,1.,y));
        float core=(1.-smoothstep(0.,.60,dist+.1))*(1.-smoothstep(.15,.70,y));
        float heat=clamp(sh*1.15+core*.85,0.,1.);
        if(heat<.03)discard;
        vec3 col=mix(vec3(1.1,.22,.02),vec3(2.4,.95,.14),smoothstep(.18,.62,heat));
        col=mix(col,vec3(3.8,2.9,1.4),smoothstep(.70,1.,core*1.15));
        gl_FragColor=vec4(col*sh*uOp,sh*uOp*.94);
      }`,
  });

  const tikiGlowCoreMat = new T.MeshBasicMaterial({
    color: new T.Color('#ffb84d').convertSRGBToLinear().multiplyScalar(2.8),
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const tikiGlowCoreGeo = new T.SphereGeometry(0.068, 8, 6);

  // Glass & drink liquid materials (reusable, lightweight!)
  const glassM = PM('#e4f2f4', 0.05, 0.05, { transparent: true, opacity: 0.45 });
  const strawM = M('#d9c28c', 0.75, 0.0);
  const iceM = PM('#eaf7ff', 0.08, 0.02, { transparent: true, opacity: 0.72 });
  const cocoShellM = M('#869e3a', 0.62, 0.0);
  const cocoMeatM = M('#f2efe6', 0.85, 0.0);
  const coffeeM = M('#2c160c', 0.14, 0.04);
  const creamCapM = M('#ede2cd', 0.45, 0.0);
  const mangoM = M('#f29c1d', 0.22, 0.02);
  const limeM = M('#6aa82d', 0.52, 0.0);

  function pm(geo, mat, x, y, z, par, keep = false) {
    const o = new T.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    o.userData.own = true;
    if (keep) o.userData.keepSeparate = true;
    par.add(o);
    return o;
  }

  /**
   * 1. Realistic Slatted Teak Chaise Beach Lounger + Draped Striped Towel + Head Pillow!
   */
  function addLounger(par, x, y, z, ry, stripeMat = towelCoralM) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;

    // 4 sturdy square teak legs + cross stretchers + subtle bronze wheels on rear legs!
    for (const sx of [-0.36, 0.36]) {
      pm(new T.BoxGeometry(0.065, 0.34, 0.065), oakM, sx, 0.17, 0.72, g);
      pm(new T.BoxGeometry(0.065, 0.34, 0.065), oakM, sx, 0.17, -0.78, g);
      // Side longitudinal frame rails
      pm(new T.BoxGeometry(0.055, 0.075, 1.98), teakM, sx, 0.34, -0.05, g);
      // Sculpted teak armrests + front/back posts
      pm(new T.BoxGeometry(0.065, 0.036, 0.78), teakM, sx, 0.56, -0.22, g);
      pm(new T.BoxGeometry(0.045, 0.22, 0.045), oakM, sx, 0.45, 0.12, g);
      pm(new T.BoxGeometry(0.045, 0.22, 0.045), oakM, sx, 0.45, -0.56, g);
      // Rear wooden wheel with brass axle
      const wh = pm(new T.CylinderGeometry(0.085, 0.085, 0.042, 12), oakM, sx + (sx > 0 ? 0.05 : -0.05), 0.085, -0.78, g);
      wh.rotation.z = PI / 2;
      pm(new T.CylinderGeometry(0.02, 0.02, 0.055, 8), brassM, sx + (sx > 0 ? 0.05 : -0.05), 0.085, -0.78, g).rotation.z = PI / 2;
    }
    pm(new T.BoxGeometry(0.72, 0.05, 0.05), oakM, 0, 0.16, 0.72, g);
    pm(new T.BoxGeometry(0.72, 0.05, 0.05), oakM, 0, 0.16, -0.78, g);

    // Flat leg-deck slats (z from -0.25 to +0.92)
    for (let i = 0; i < 11; i++) {
      const sz = -0.20 + i * 0.108;
      pm(new T.BoxGeometry(0.66, 0.026, 0.082), teakM, 0, 0.375, sz, g);
    }

    // Hinged reclining backrest (tilted gracefully at 36 deg facing +Z toward ocean!)
    const backGrp = new T.Group();
    backGrp.position.set(0, 0.375, -0.26);
    backGrp.rotation.x = 0.62; // leans backward toward -Z so occupant faces +Z sea!
    for (const sx of [-0.33, 0.33]) {
      pm(new T.BoxGeometry(0.05, 0.06, 0.84), teakM, sx, 0, -0.42, backGrp);
    }
    for (let i = 0; i < 7; i++) {
      pm(new T.BoxGeometry(0.64, 0.026, 0.085), teakM, 0, 0.015, -0.08 - i * 0.115, backGrp);
    }
    // Adjustable ratchet support strut behind backrest
    const strut = pm(new T.BoxGeometry(0.04, 0.36, 0.04), oakM, 0, -0.18, -0.42, backGrp);
    strut.rotation.x = -0.52;
    g.add(backGrp);

    // Plush cream tufted pad + woven striped coastal beach towel draped over seat & backrest
    pm(new T.BoxGeometry(0.62, 0.065, 1.12), towelCreamM, 0, 0.42, 0.30, g);
    for (const tz of [-0.08, 0.18, 0.46, 0.72]) {
      pm(new T.BoxGeometry(0.63, 0.072, 0.09), stripeMat, 0, 0.422, tz, g);
    }
    const backPad = pm(new T.BoxGeometry(0.62, 0.065, 0.78), towelCreamM, 0, 0.06, -0.40, backGrp);
    backPad.rotation.x = 0;
    pm(new T.BoxGeometry(0.63, 0.072, 0.12), stripeMat, 0, 0.062, -0.36, backGrp);
    // Soft rolled coastal head bolster pillow
    const pillow = pm(new T.CylinderGeometry(0.082, 0.082, 0.48, 12), stripeMat, 0, 0.145, -0.68, backGrp);
    pillow.rotation.z = PI / 2;

    par.add(g);
    return g;
  }

  /**
   * 2. Low Slatted Driftwood / Teak Side Table + Flip-Flops Kicked Off on Sand + Angled Canvas Parasol!
   */
  /**
   * Carved Bamboo & Beaten-Copper Tiki Torch Lantern (static frame auto-batches; dynamic 8-tri flame lights at sunset/night!)
   */
  function addTikiTorch(par, x, y, z, ph = 0) {
    const g = new T.Group();
    g.position.set(x, y, z);
    // Embedded sand stone collar + tapered bamboo shaft with 5 carved node rings
    pm(new T.CylinderGeometry(0.095, 0.125, 0.10, 10), stoneM, 0, 0.04, 0, g);
    pm(new T.CylinderGeometry(0.036, 0.048, 1.72, 9), teakM, 0, 0.86, 0, g);
    for (const ny of [0.34, 0.68, 1.02, 1.36, 1.66]) {
      const nr = pm(new T.CylinderGeometry(0.046, 0.046, 0.026, 9), oakM, 0, ny, 0, g);
      nr.receiveShadow = true;
    }
    // Woven rattan wrap collar + hand-beaten copper fuel canister
    pm(new T.CylinderGeometry(0.062, 0.045, 0.18, 10), strapM, 0, 1.72, 0, g);
    pm(new T.CylinderGeometry(0.115, 0.068, 0.24, 12), copperM, 0, 1.90, 0, g);
    pm(new T.CylinderGeometry(0.122, 0.122, 0.028, 12), brassM, 0, 2.02, 0, g);
    // Openwork 4-rib lantern cage + vented copper rain cap
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4;
      pm(new T.CylinderGeometry(0.011, 0.011, 0.38, 6), darkIronM, cos(a) * 0.112, 2.21, sin(a) * 0.112, g);
    }
    pm(new T.CylinderGeometry(0.036, 0.046, 0.07, 8), brassM, 0, 2.06, 0, g); // wick collar
    const cap = pm(new T.ConeGeometry(0.165, 0.11, 8), copperM, 0, 2.43, 0, g);
    cap.rotation.y = PI / 8;
    pm(new T.SphereGeometry(0.024, 6, 5), brassM, 0, 2.50, 0, g);

    // Dynamic flame + inner warm glow (keepSeparate so island merger leaves them animatable!)
    const fl = new T.Mesh(tikiFlameGeo, tikiFlameMat);
    fl.position.set(0, 2.04, 0);
    fl.visible = false;
    fl.renderOrder = 4;
    fl.userData.keepSeparate = true;
    g.add(fl);

    const core = new T.Mesh(tikiGlowCoreGeo, tikiGlowCoreMat);
    core.position.set(0, 2.13, 0);
    core.visible = false;
    core.renderOrder = 3;
    core.userData.keepSeparate = true;
    g.add(core);

    par.add(g);
    return { g, fl, core, lx: x, ly: y + 2.16, lz: z, ph };
  }

  function addLoungeRestSet(par, x, y, z, yawFacingSea, themeIdx = 0, opts = {}) {
    const grp = new T.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = yawFacingSea;
    const stripeMat = themeIdx % 2 === 0 ? towelCoralM : towelTealM;
    const dy1 = opts.dy1 || 0;
    const dy2 = opts.dy2 || 0;
    const torchSides = opts.torchSides || 'both';

    // Pair of teak chaise loungers angled toward the ocean (+Z in local grp space), individually grounded to sand slope!
    addLounger(grp, -0.92, dy1, 0, 0.06, stripeMat);
    addLounger(grp, 0.92, dy2, 0, -0.10, themeIdx % 2 === 0 ? towelTealM : towelCoralM);

    // Low slatted teak side table between the loungers
    const tb = new T.Group();
    tb.position.set(0, 0, 0.18);
    for (const sx of [-0.21, 0.21]) for (const sz of [-0.21, 0.21]) {
      pm(new T.BoxGeometry(0.042, 0.44, 0.042), oakM, sx, 0.22, sz, tb);
    }
    for (let i = 0; i < 5; i++) {
      pm(new T.BoxGeometry(0.50, 0.025, 0.075), teakM, 0, 0.45, -0.18 + i * 0.09, tb);
    }
    // Decorative wicker coaster + mini sunglasses resting on side table
    pm(new T.CylinderGeometry(0.07, 0.075, 0.012, 12), strapM, -0.06, 0.468, 0.05, tb);
    const sg = pm(new T.BoxGeometry(0.14, 0.02, 0.05), timberDarkM, 0.10, 0.475, -0.08, tb);
    sg.rotation.y = 0.5;
    grp.add(tb);

    // Casual flip-flops kicked neatly onto the sand beside the main left lounger
    for (const [fx, fz, fyaw] of [[-1.45, 0.62, 0.22], [-1.32, 0.44, -0.35]]) {
      const ff = new T.Group();
      ff.position.set(fx, 0.015, fz);
      ff.rotation.y = fyaw;
      const sole = pm(new T.BoxGeometry(0.10, 0.018, 0.24), sandalM, 0, 0, 0, ff);
      sole.receiveShadow = true;
      pm(new T.BoxGeometry(0.08, 0.015, 0.025), strapM, 0, 0.025, 0.04, ff).rotation.y = 0.35;
      pm(new T.BoxGeometry(0.08, 0.015, 0.025), strapM, 0, 0.025, 0.04, ff).rotation.y = -0.35;
      grp.add(ff);
    }

    // Natural cream canvas sun parasol tilted gently back behind the side table
    const pGrp = new T.Group();
    pGrp.position.set(0, 0, -0.78);
    pGrp.rotation.x = 0.14;
    pm(new T.CylinderGeometry(0.18, 0.22, 0.08, 12), stoneM, 0, 0.04, 0, pGrp);
    pm(new T.CylinderGeometry(0.032, 0.038, 2.55, 10), teakM, 0, 1.28, 0, pGrp);
    pm(new T.CylinderGeometry(0.055, 0.055, 0.07, 8), brassM, 0, 2.15, 0, pGrp);
    const rad = 1.65, topY = 2.66, rimY = 2.26, segs = 8;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
      const rStart = new T.Vector3(0, topY - 0.035, 0);
      const rEnd = new T.Vector3(cos(a0) * rad * 0.96, rimY - 0.035, sin(a0) * rad * 0.96);
      const rDir = rEnd.clone().sub(rStart);
      const rib = pm(new T.BoxGeometry(0.020, rDir.length(), 0.020), oakM, (rStart.x + rEnd.x) * 0.5, (rStart.y + rEnd.y) * 0.5, (rStart.z + rEnd.z) * 0.5, pGrp);
      rib.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), rDir.normalize());
      const pg = new T.BufferGeometry();
      pg.setAttribute('position', new T.Float32BufferAttribute([
        0, topY, 0, cos(a0) * rad, rimY, sin(a0) * rad, cos(a1) * rad, rimY, sin(a1) * rad,
      ], 3));
      pg.computeVertexNormals();
      pm(pg, i % 2 === 0 ? canvasM : stripeMat, 0, 0, 0, pGrp);
    }
    pm(new T.SphereGeometry(0.05, 8, 6), brassM, 0, topY + 0.045, 0, pGrp);
    grp.add(pGrp);

    // Optional flanking bamboo & copper tiki torch lanterns (resort rows only place torches on outer ends!)
    const toLocal = (lx, lz) => [
      x + sin(yawFacingSea) * lz + cos(yawFacingSea) * lx,
      z + cos(yawFacingSea) * lz - sin(yawFacingSea) * lx,
    ];
    const torches = [];
    if (torchSides === 'both' || torchSides === 'left') {
      const tL = addTikiTorch(grp, -2.02, dy1, -0.32, themeIdx * 2.1 + 0.4);
      const [tlx, tlz] = toLocal(-2.02, -0.32);
      torches.push({ fl: tL.fl, core: tL.core, lx: tlx, ly: y + dy1 + 2.16, lz: tlz, ph: tL.ph });
    }
    if (torchSides === 'both' || torchSides === 'right') {
      const tR = addTikiTorch(grp, 2.02, dy2, -0.32, themeIdx * 2.1 + 2.8);
      const [trx, trz] = toLocal(2.02, -0.32);
      torches.push({ fl: tR.fl, core: tR.core, lx: trx, ly: y + dy2 + 2.16, lz: trz, ph: tR.ph });
    }

    par.add(grp);

    // Return exact world-local seat anchors for BOTH side-by-side beach loungers (Captain & Partner)!
    const seatLocalX = -0.92, seatLocalZ = 0.0;
    const sx = x + sin(yawFacingSea) * seatLocalZ + cos(yawFacingSea) * seatLocalX;
    const sz = z + cos(yawFacingSea) * seatLocalZ - sin(yawFacingSea) * seatLocalX;
    const seat2LocalX = 0.92, seat2LocalZ = 0.0;
    const sx2 = x + sin(yawFacingSea) * seat2LocalZ + cos(yawFacingSea) * seat2LocalX;
    const sz2 = z + cos(yawFacingSea) * seat2LocalZ - sin(yawFacingSea) * seat2LocalX;
    return {
      grp,
      seatLocalX: sx, seatLocalZ: sz, yaw: yawFacingSea + 0.06,
      seat2LocalX: sx2, seat2LocalZ: sz2, yaw2: yawFacingSea - 0.10,
      midLocalX: x, midLocalZ: z,
      torches,
    };
  }

  /**
   * 3. Real 3D Hand-Held Drinks (attached right inside the player's hand!)
   */
  function createDrinkMesh(id) {
    const g = new T.Group();
    if (id === 'coconut') {
      // Fresh golden-green tender King Coconut with shaved flat white top & striped bamboo straw!
      const body = new T.Mesh(new T.SphereGeometry(0.095, 14, 12), cocoShellM);
      body.scale.set(0.95, 1.12, 0.95);
      body.position.y = 0.02;
      g.add(body);
      const top = new T.Mesh(new T.CylinderGeometry(0.058, 0.072, 0.042, 12), cocoMeatM);
      top.position.y = 0.095;
      g.add(top);
      const hole = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 0.015, 8), coffeeM);
      hole.position.set(0, 0.118, 0.0);
      g.add(hole);
      const straw = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 0.21, 6), strawM);
      straw.position.set(0, 0.185, -0.016);
      straw.rotation.x = -0.22;
      g.add(straw);
      const lime = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 0.012, 8), limeM);
      lime.position.set(-0.048, 0.112, 0.02);
      lime.rotation.z = 0.6;
      g.add(lime);
    } else if (id === 'mango') {
      // Curved sunlit mango-orange smoothie glass + cream crown + lime garnish + straw
      const cup = new T.Mesh(new T.CylinderGeometry(0.052, 0.036, 0.16, 12), glassM);
      cup.position.y = 0.03;
      g.add(cup);
      const liq = new T.Mesh(new T.CylinderGeometry(0.048, 0.033, 0.125, 12), mangoM);
      liq.position.y = 0.02;
      g.add(liq);
      const foam = new T.Mesh(new T.CylinderGeometry(0.047, 0.048, 0.022, 12), creamCapM);
      foam.position.y = 0.092;
      g.add(foam);
      const straw = new T.Mesh(new T.CylinderGeometry(0.0055, 0.0055, 0.20, 6), strawM);
      straw.position.set(0, 0.125, -0.014);
      straw.rotation.x = -0.18;
      g.add(straw);
      const slice = new T.Mesh(new T.CylinderGeometry(0.026, 0.026, 0.01, 8), limeM);
      slice.position.set(-0.046, 0.105, 0);
      slice.rotation.z = 0.9;
      g.add(slice);
    } else if (id === 'coldbrew') {
      // Faceted rocks glass with dark brew, salted sweet-cream cap & big clear ice cube
      const cup = new T.Mesh(new T.CylinderGeometry(0.048, 0.042, 0.125, 10), glassM);
      cup.position.y = 0.015;
      g.add(cup);
      const liq = new T.Mesh(new T.CylinderGeometry(0.043, 0.039, 0.082, 10), coffeeM);
      liq.position.y = -0.002;
      g.add(liq);
      const cap = new T.Mesh(new T.CylinderGeometry(0.044, 0.043, 0.024, 10), creamCapM);
      cap.position.y = 0.05;
      g.add(cap);
      const ice = new T.Mesh(new T.BoxGeometry(0.038, 0.038, 0.038), iceM);
      ice.position.set(0, 0.032, 0);
      ice.rotation.set(0.4, 0.5, 0.2);
      g.add(ice);
    } else {
      // Iced Island Espresso (tall glass, dark coffee, cream swirl, ice & bamboo straw)
      const cup = new T.Mesh(new T.CylinderGeometry(0.046, 0.035, 0.155, 12), glassM);
      cup.position.y = 0.03;
      g.add(cup);
      const liq = new T.Mesh(new T.CylinderGeometry(0.042, 0.032, 0.115, 12), coffeeM);
      liq.position.y = 0.015;
      g.add(liq);
      const swirl = new T.Mesh(new T.CylinderGeometry(0.041, 0.040, 0.022, 12), creamCapM);
      swirl.position.y = 0.068;
      g.add(swirl);
      for (const [ix, iy, iz] of [[-0.012, 0.058, 0.01], [0.014, 0.072, -0.01]]) {
        const ic = new T.Mesh(new T.BoxGeometry(0.026, 0.026, 0.026), iceM);
        ic.position.set(ix, iy, iz);
        ic.rotation.set(0.3, 0.7, 0.1);
        g.add(ic);
      }
      const straw = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.20, 6), strawM);
      straw.position.set(0, 0.128, -0.012);
      straw.rotation.x = -0.16;
      g.add(straw);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  return {
    oakM,
    teakM,
    tikiFlameMat,
    tikiGlowCoreMat,
    addLoungeRestSet,
    createDrinkMesh,
  };
}
