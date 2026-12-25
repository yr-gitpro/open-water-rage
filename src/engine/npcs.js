import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const { sin, cos, atan2, hypot, min, max, abs, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));

// Distinct MIT-licensed high-poly Ready Player Me human GLBs (completely different faces, hair & clothes from Captain & Michelle!)
// Verified CORS-safe high-poly rigged GLB human models (plus optional local drop-ins in public/models/)
const NPC_GLB_URLS = {
  female: [
    'https://cdn.jsdelivr.net/gh/readyplayerme/visage@0eafdd9c4c10db079de2656c3eb59212a2fb7f63/public/female.glb',
    'https://cdn.jsdelivr.net/gh/BabylonJS/Assets@master/meshes/HVGirl.glb',
  ],
  male: [
    'https://cdn.jsdelivr.net/gh/readyplayerme/visage@0eafdd9c4c10db079de2656c3eb59212a2fb7f63/public/male.glb',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/readyplayer.me.glb',
  ],
};

const ARCHETYPES = {
  boatyard: {
    glbKey: 'male',
    targetH: 1.81,
    build: [1.06, 1.00, 1.05],
    skinHex: '#c48d68',
    skinTint: '#f2dfd0',
    shirtHex: '#2f5d8c',
    apronHex: '#2d333b',
    pantsHex: '#2a323b',
    hairHex: '#221a14',
    hairTint: '#3b2e26',
    hat: 'none',
    hatHex: null,
    clothTint: '#2f6aa3',
    personality: 'mechanic',
  },
  cafe: {
    glbKey: 'female',
    targetH: 1.67,
    build: [0.92, 0.94, 0.92],
    skinHex: '#c98e64',
    skinTint: '#f8ede4',
    shirtHex: '#efe5d4',
    apronHex: '#bf4b30',
    pantsHex: '#3c352e',
    hairHex: '#1c1411',
    hairTint: null,
    hat: 'none',
    hatHex: null,
    clothTint: '#f0ccb0',
    personality: 'barista',
  },
  bike: {
    glbKey: 'male',
    targetH: 1.72,
    build: [0.94, 0.96, 0.94],
    skinHex: '#d49d76',
    skinTint: '#ffeedf',
    shirtHex: '#c24628',
    apronHex: null,
    pantsHex: '#353a42',
    hairHex: '#5a3b24',
    hairTint: '#8a5d3b',
    hat: 'none',
    hatHex: null,
    clothTint: '#d85532',
    personality: 'mechanic',
  },
  pier: {
    glbKey: 'male',
    targetH: 1.76,
    build: [0.97, 0.98, 0.96],
    skinHex: '#a87450',
    skinTint: '#dfc0a4',
    shirtHex: '#22736d',
    apronHex: null,
    pantsHex: '#8d7a58',
    hairHex: '#c5ccd2',
    hairTint: '#d8dee4',
    hat: 'straw',
    hatHex: '#c9a66b',
    clothTint: '#28857d',
    personality: 'fisher',
  },
};

function _bn(n) {
  return (n || '').toLowerCase().replace(/^.*[:|]/, '').replace(/^mixamorig\d*_?/, '').replace(/[^a-z0-9]/g, '');
}

function _findBone(root, aliases) {
  let hit = null;
  root.traverse((o) => {
    if (hit || !o.isBone) return;
    if (aliases.includes(_bn(o.name))) hit = o;
  });
  return hit;
}

export function createNPCManager({
  headGeo, smoothArm, makeHand, makeSneaker, tube, ball,
  skinTex, skinNormal, fabricNormal, lipsM, lensM, chrome, darkMetal, lin, emitFx,
}) {
  const npcs = [];
  const glbCache = { male: null, female: null };
  let glbLoadStarted = false;

  const _qTmp = new THREE.Quaternion();
  const _qTmp2 = new THREE.Quaternion();
  const _eTmp = new THREE.Euler(0, 0, 0, 'YXZ');
  const _vTmp = new THREE.Vector3();
  const _invQ = new THREE.Quaternion();
  const _ikA = new THREE.Vector3();
  const _ikB = new THREE.Vector3();
  const _ikC = new THREE.Vector3();
  const _ikD = new THREE.Vector3();
  const _ikE = new THREE.Vector3();
  const _ikF = new THREE.Vector3();
  const _ikG = new THREE.Vector3();
  const _ikP = new THREE.Vector3();
  const _ikQ = new THREE.Quaternion();
  const _ikPQ = new THREE.Quaternion();
  const _ikFwd = new THREE.Vector3();
  const _ikLf = new THREE.Vector3();
  const _ikTgt = new THREE.Vector3();

  function _solveAim(bone, child, desiredWorldDir) {
    if (!bone || !child || !bone.parent) return;
    bone.getWorldPosition(_ikA);
    child.getWorldPosition(_ikB);
    _ikC.subVectors(_ikB, _ikA);
    _ikD.copy(desiredWorldDir);
    if (_ikC.lengthSq() < 1e-6 || _ikD.lengthSq() < 1e-6) return;
    _ikC.normalize();
    _ikD.normalize();
    _ikQ.setFromUnitVectors(_ikC, _ikD);
    bone.parent.getWorldQuaternion(_ikPQ);
    bone.getWorldQuaternion(_qTmp2);
    _ikQ.multiply(_qTmp2);
    bone.quaternion.copy(_ikPQ.invert().multiply(_ikQ));
    bone.updateMatrixWorld(true);
  }

  function _ikArm(upper, fore, hand, targetW, poleDirW) {
    if (!upper || !fore || !hand || !upper.parent) return;
    upper.getWorldPosition(_ikE);
    fore.getWorldPosition(_ikF);
    hand.getWorldPosition(_ikG);
    const L1 = _ikE.distanceTo(_ikF);
    const L2 = _ikF.distanceTo(_ikG);
    if (L1 < 0.04 || L2 < 0.04) return;
    _ikP.subVectors(targetW, _ikE);
    const rawD = _ikP.length();
    if (rawD < 1e-4) return;
    const d = clamp(rawD, abs(L1 - L2) + 0.02, L1 + L2 - 0.01);
    _ikP.divideScalar(rawD);
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(max(0, L1 * L1 - a * a));
    _ikD.copy(poleDirW).addScaledVector(_ikP, -poleDirW.dot(_ikP));
    if (_ikD.lengthSq() < 1e-5) _ikD.set(0, -1, 0);
    _ikD.normalize();
    const elbowX = _ikE.x + _ikP.x * a + _ikD.x * h;
    const elbowY = _ikE.y + _ikP.y * a + _ikD.y * h;
    const elbowZ = _ikE.z + _ikP.z * a + _ikD.z * h;
    _ikD.set(elbowX - _ikE.x, elbowY - _ikE.y, elbowZ - _ikE.z);
    _solveAim(upper, fore, _ikD);
    _ikD.set(targetW.x - elbowX, targetW.y - elbowY, targetW.z - elbowZ);
    _solveAim(fore, hand, _ikD);
  }

  function matFabric(hex, r = 0.85, m = 0, extra = {}) {
    return new THREE.MeshStandardMaterial({
      color: lin(hex),
      roughness: r,
      metalness: m,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      ...extra,
    });
  }

  function matSkin(hex) {
    return new THREE.MeshPhysicalMaterial({
      color: lin(hex),
      map: skinTex,
      normalMap: skinNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.56,
      metalness: 0,
      clearcoat: 0.08,
      clearcoatRoughness: 0.55,
    });
  }

  const ceramicM = new THREE.MeshStandardMaterial({ color: lin('#f4f1ea'), roughness: 0.18, metalness: 0.05 });
  const coffeeM = new THREE.MeshStandardMaterial({ color: lin('#3d2212'), roughness: 0.14, metalness: 0.04 });
  const mangoM = new THREE.MeshStandardMaterial({ color: lin('#f29c1d'), roughness: 0.22, metalness: 0.02 });
  const limeM = new THREE.MeshStandardMaterial({ color: lin('#6aa82d'), roughness: 0.5, metalness: 0.0 });
  const woodTrayM = new THREE.MeshStandardMaterial({ color: lin('#6e4829'), roughness: 0.72, metalness: 0.04 });
  const brassPropM = new THREE.MeshStandardMaterial({ color: lin('#d8a83e'), roughness: 0.25, metalness: 0.9 });
  const pitcherMetalM = new THREE.MeshStandardMaterial({ color: lin('#e2e8ec'), roughness: 0.26, metalness: 0.62 });
  const eyeWhiteM = new THREE.MeshStandardMaterial({ color: lin('#f2efe9'), roughness: 0.2, metalness: 0 });
  const eyeIrisM = new THREE.MeshStandardMaterial({ color: lin('#261a12'), roughness: 0.15, metalness: 0.1 });

  // Shared zero-shadow-cost soft radial contact shadow decal for all NPCs
  const blobCv = document.createElement('canvas');
  blobCv.width = blobCv.height = 64;
  const blobCtx = blobCv.getContext('2d');
  const blobGrd = blobCtx.createRadialGradient(32, 32, 4, 32, 32, 31);
  blobGrd.addColorStop(0, 'rgba(8,10,14,0.46)');
  blobGrd.addColorStop(0.55, 'rgba(8,10,14,0.20)');
  blobGrd.addColorStop(1, 'rgba(8,10,14,0)');
  blobCtx.fillStyle = blobGrd;
  blobCtx.fillRect(0, 0, 64, 64);
  const npcBlobGeo = new THREE.PlaneGeometry(0.95, 0.95);
  npcBlobGeo.rotateX(-PI / 2);
  const npcBlobMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(blobCv),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  function addM(geo, mat, x, y, z, par) {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = false;
    o.receiveShadow = true;
    o.userData.keepSeparate = true;
    par.add(o);
    return o;
  }

  /**
   * Role-specific interactive workstation props (real espresso frothing pitcher, counter drink cup & wooden tray in Café,
   * brass marine gear on counter in Boatyard, fiberglass rod & line on Pier!)
   */
  function buildWorkstationProps(role, holder) {
    const props = {};
    if (role === 'cafe') {
      // Barista stands behind counter at x=-0.58, z=-1.32; counter top is at local y=1.07, z=+0.92; espresso steam wand is at local (-0.43, 1.30, +1.03)!
      const pitcher = new THREE.Group();
      addM(new THREE.CylinderGeometry(0.052, 0.064, 0.155, 14), pitcherMetalM, 0, 0.078, 0, pitcher);
      addM(new THREE.TorusGeometry(0.036, 0.008, 6, 12, PI), pitcherMetalM, 0.062, 0.084, 0, pitcher).rotation.z = -PI / 2;
      addM(new THREE.CylinderGeometry(0.046, 0.047, 0.016, 12), ceramicM, 0, 0.146, 0, pitcher); // steamed foam inside!
      pitcher.position.set(-0.28, 1.07, 0.72);
      holder.add(pitcher);

      // Fresh drink glass on a small wooden coaster tray on the counter (gets poured & slid to customer!)
      const drinkGrp = new THREE.Group();
      addM(new THREE.CylinderGeometry(0.075, 0.08, 0.014, 14), woodTrayM, 0, 0.007, 0, drinkGrp);
      const cup = addM(new THREE.CylinderGeometry(0.046, 0.035, 0.145, 14), ceramicM, 0, 0.085, 0, drinkGrp);
      const liq = addM(new THREE.CylinderGeometry(0.041, 0.033, 0.08, 12), mangoM, 0, 0.075, 0, drinkGrp);
      const foam = addM(new THREE.CylinderGeometry(0.041, 0.042, 0.022, 12), ceramicM, 0, 0.145, 0, drinkGrp);
      const straw = addM(new THREE.CylinderGeometry(0.005, 0.005, 0.18, 6), matFabric('#d9c28c', 0.7), 0.01, 0.17, 0, drinkGrp);
      straw.rotation.z = -0.18;
      const lime = addM(new THREE.CylinderGeometry(0.024, 0.024, 0.009, 8), limeM, -0.042, 0.155, 0, drinkGrp);
      lime.rotation.z = 0.7;
      drinkGrp.position.set(0.08, 1.07, 0.80);
      holder.add(drinkGrp);

      // Small bar towel resting on counter
      addM(new THREE.BoxGeometry(0.18, 0.016, 0.14), matFabric('#e8e0d0', 0.92), 0.36, 1.078, 0.76, holder);

      props.pitcher = pitcher;
      props.drinkGrp = drinkGrp;
      props.liq = liq;
      props.foam = foam;
      props.straw = straw;
      props.lime = lime;
      props.steamPos = new THREE.Vector3(-0.42, 1.24, 0.98);
    } else if (role === 'boatyard' || role === 'bike') {
      // Brass marine impeller / valve assembly being tightened right under the mechanic's wrench!
      const part = new THREE.Group();
      part.position.set(-0.04, 1.13, 0.60);
      addM(new THREE.CylinderGeometry(0.085, 0.095, 0.07, 14), brassPropM, 0, 0.035, 0, part);
      addM(new THREE.CylinderGeometry(0.038, 0.038, 0.12, 10), chrome, 0, 0.08, 0, part);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * PI * 2;
        addM(new THREE.BoxGeometry(0.028, 0.03, 0.028), darkMetal, cos(a) * 0.068, 0.078, sin(a) * 0.068, part);
      }
      holder.add(part);

      const wrench = new THREE.Group();
      addM(new THREE.BoxGeometry(0.024, 0.25, 0.012), chrome, 0, 0.08, 0, wrench);
      addM(new THREE.TorusGeometry(0.030, 0.009, 6, 12, PI * 1.45), chrome, 0, 0.21, 0, wrench).rotation.z = PI * 0.78;
      wrench.position.set(-0.08, 1.18, 0.68);
      holder.add(wrench);

      props.part = part;
      props.wrench = wrench;
    } else if (role === 'pier') {
      const rodMat = new THREE.MeshStandardMaterial({ color: lin('#1f262e'), roughness: 0.35, metalness: 0.45 });
      const rodGrp = new THREE.Group();
      rodGrp.position.set(-0.18, 1.04, 0.28);
      const rod = addM(new THREE.CylinderGeometry(0.006, 0.016, 2.75, 8), rodMat, 0, 0.50, 1.15, rodGrp);
      rod.rotation.x = 1.18;
      addM(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 12), chrome, 0, 0.08, 0.18, rodGrp).rotation.z = PI / 2;
      const lineM = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.40 });
      const fline = addM(new THREE.CylinderGeometry(0.0024, 0.0024, 2.25, 4), lineM, 0, -0.10, 2.38, rodGrp);
      fline.castShadow = false;
      holder.add(rodGrp);
      props.rodGrp = rodGrp;
    }
    return props;
  }

  /**
   * Upgraded anatomical fallback character (shown instantly until Ready Player Me high-poly GLBs finish streaming!)
   */
  function buildFallbackCharacter(role) {
    const ar = ARCHETYPES[role] || ARCHETYPES.boatyard;
    const sm = matSkin(ar.skinHex);
    const shirtM = matFabric(ar.shirtHex, 0.82);
    const pantsM = matFabric(ar.pantsHex, 0.88);
    const hairM = matFabric(ar.hairHex, 0.65);

    const root = new THREE.Group();
    root.scale.set(...ar.build);

    const waistW = role === 'boatyard' ? 0.175 : role === 'cafe' ? 0.132 : 0.148;
    const chestW = role === 'boatyard' ? 0.228 : role === 'cafe' ? 0.176 : 0.198;
    const torsoPts = [
      [0, 0], [waistW * 0.96, 0.01], [waistW, 0.14], [chestW * 0.92, 0.29],
      [chestW, 0.42], [chestW * 0.9, 0.50], [0.12, 0.545], [0.055, 0.57], [0, 0.57],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const torso = addM(new THREE.LatheGeometry(torsoPts, 20), shirtM, 0, 0.88, 0, root);
    torso.scale.z = 0.68;

    addM(new THREE.TorusGeometry(0.068, 0.017, 7, 18), shirtM, 0, 1.43, 0.01, root).rotation.x = PI / 2 + 0.14;
    if (ar.apronHex) {
      const aprM = matFabric(ar.apronHex, role === 'boatyard' ? 0.62 : 0.88, 0, { side: THREE.DoubleSide });
      const apr = addM(new THREE.CylinderGeometry(chestW * 0.92, waistW * 1.18, role === 'cafe' ? 0.52 : 0.66, 16, 1, true, -0.95, 1.9), aprM, 0, role === 'cafe' ? 0.84 : 0.94, 0.02, root);
      apr.scale.z = 0.72;
      addM(new THREE.BoxGeometry(0.18, 0.25, 0.024), aprM, 0, 1.25, 0.145, root);
    }

    const spineGrp = new THREE.Group();
    spineGrp.position.set(0, 1.41, 0);
    root.add(spineGrp);

    smoothArm([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.08, 0.005), new THREE.Vector3(0, 0.14, 0.008)], 0.052, 0.046, sm, spineGrp, 7);

    const hd = new THREE.Group();
    hd.position.set(0, 0.11, 0.008);
    spineGrp.add(hd);
    addM(headGeo, sm, 0, 0.135, 0, hd);
    smoothArm([new THREE.Vector3(0, 0.158, 0.094), new THREE.Vector3(0, 0.122, 0.116), new THREE.Vector3(0, 0.11, 0.108)], 0.011, 0.015, sm, hd, 6);
    tube([new THREE.Vector3(-0.024, 0.076, 0.086), new THREE.Vector3(0, 0.074, 0.097), new THREE.Vector3(0.024, 0.076, 0.086)], 0.007, lipsM, hd, 7);
    // Realistic sculpted eyes + irises + brows!
    for (const s of [-1, 1]) {
      addM(new THREE.SphereGeometry(0.015, 8, 6), eyeWhiteM, s * 0.036, 0.144, 0.088, hd);
      addM(new THREE.SphereGeometry(0.0085, 7, 5), eyeIrisM, s * 0.036, 0.144, 0.099, hd);
      tube([new THREE.Vector3(s * 0.018, 0.168, 0.094), new THREE.Vector3(s * 0.042, 0.174, 0.09), new THREE.Vector3(s * 0.062, 0.166, 0.076)], 0.005, hairM, hd, 6);
    }
    addM(new THREE.SphereGeometry(0.112, 20, 12, 0, 2 * PI, 0, PI * 0.56), hairM, 0, 0.15, -0.014, hd).rotation.x = -0.35;
    if (role === 'cafe') addM(new THREE.SphereGeometry(0.066, 14, 12), hairM, 0, 0.165, -0.118, hd);

    const armPivots = [];
    for (const s of [1, -1]) {
      const shPos = new THREE.Vector3(s * (chestW + 0.01), -0.04, 0);
      const piv = new THREE.Group();
      piv.position.copy(shPos);
      spineGrp.add(piv);
      const mid = new THREE.Vector3(s * 0.03, -0.14, 0.06);
      const el = new THREE.Vector3(s * 0.05, -0.25, 0.12);
      const hn = new THREE.Vector3(s * -0.03, -0.34, 0.34);
      ball(0.072, shirtM, 0, 0, 0, piv);
      smoothArm([new THREE.Vector3(0, 0, 0), mid], 0.066, 0.056, shirtM, piv, 7);
      smoothArm([mid, el, hn], 0.048, 0.032, sm, piv, 10);
      makeHand(sm, piv, hn, [0.3, s * -0.15, 0], 0.45);
      armPivots.push(piv);
    }

    for (const s of [1, -1]) {
      smoothArm([new THREE.Vector3(s * 0.105, 0.90, 0), new THREE.Vector3(s * 0.11, 0.48, 0.02)], 0.094, 0.068, pantsM, root, 9);
      smoothArm([new THREE.Vector3(s * 0.11, 0.48, 0.02), new THREE.Vector3(s * 0.115, 0.09, 0.01)], 0.065, 0.042, pantsM, root, 9);
      makeSneaker(root, s * 0.115, 0.03, s * -0.06);
    }

    root.traverse((o) => { if (o.isMesh) o.userData.keepSeparate = true; });
    return { root, spineGrp, hd, armL: armPivots[0], armR: armPivots[1] };
  }

  /**
   * Computes clean standing arm-down rest pose for Ready Player Me GLBs (converts A/T-pose into relaxed standing pose!)
   */
  function attachHighPolyGLB(npc) {
    if (npc.glbAttached || npc.disposed) return;
    const ar = ARCHETYPES[npc.role] || ARCHETYPES.boatyard;
    const src = glbCache[ar.glbKey];
    if (!src) return;

    try {
      const clone = SkeletonUtils.clone(src.scene);
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, 0, 0);
      clone.scale.setScalar(ar.targetH / src.srcH);
      clone.updateMatrixWorld(true);

      // Ground feet cleanly at y=0
      const box = new THREE.Box3().setFromObject(clone);
      clone.position.y = -box.min.y;

      // Distinct role outfit recolor (luminance-preserving so folds/stitching stay crisp while navy/crimson/teal uniforms read completely distinct!)
      const tint = lin(ar.clothTint);
      const hv = npc.variant || 0;
      tint.offsetHSL((hv - 0.5) * 0.04, (hv - 0.5) * 0.06, (hv - 0.5) * 0.06);
      const skinTintC = ar.skinTint ? lin(ar.skinTint) : null;
      const hairTintC = ar.hairTint ? lin(ar.hairTint) : null;
      const glbMeshes = [];
      clone.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = true;
        o.frustumCulled = false;
        o.userData.keepSeparate = true;
        glbMeshes.push(o);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const clonedMats = mats.map((m) => {
          if (!m) return m;
          const cm = m.clone();
          const nm = ((m.name || '') + ' ' + (o.name || '')).toLowerCase();
          if (/eye|teeth|tongue|lash/.test(nm)) {
            return cm;
          } else if (/hair|beard|brow/.test(nm)) {
            if (hairTintC) {
              cm.color.setRGB(1, 1, 1);
              cm.onBeforeCompile = (sh) => {
                sh.uniforms.uHrC = { value: hairTintC };
                sh.fragmentShader = 'uniform vec3 uHrC;\n' + sh.fragmentShader.replace(
                  '#include <color_fragment>',
                  '#include <color_fragment>\nfloat hL=max(.18,dot(diffuseColor.rgb,vec3(.299,.587,.114)));diffuseColor.rgb=mix(diffuseColor.rgb,uHrC*hL*2.2,.78);'
                );
              };
              cm.customProgramCacheKey = () => `npc_hair_${npc.role}`;
            }
          } else if (/skin|head|face/.test(nm)) {
            cm.roughness = Math.max(cm.roughness || 0.55, 0.52);
            if (skinTintC) cm.color.multiply(skinTintC);
          } else if (/outfit_top|top|shirt|jacket|sweater|coat|torso/.test(nm) || (!/bottom|pant|shoe|boot|glass/.test(nm) && npc.role !== 'cafe')) {
            // Desaturate base olive/dark texture before tinting so navy, crimson & sea-teal uniforms read crisp & distinct!
            const reCol = lin(ar.shirtHex);
            cm.color.setRGB(1, 1, 1);
            cm.onBeforeCompile = (sh) => {
              sh.uniforms.uUniC = { value: reCol };
              sh.fragmentShader = 'uniform vec3 uUniC;\n' + sh.fragmentShader.replace(
                '#include <color_fragment>',
                '#include <color_fragment>\nfloat cL=clamp(dot(diffuseColor.rgb,vec3(.299,.587,.114))*2.05,.24,1.25);diffuseColor.rgb=mix(diffuseColor.rgb,uUniC*cL,.88);'
              );
            };
            cm.customProgramCacheKey = () => `npc_uni_${npc.role}`;
          } else {
            cm.color.multiply(tint);
          }
          return cm;
        });
        o.material = Array.isArray(o.material) ? clonedMats : clonedMats[0];
      });

      const bones = {
        hips: _findBone(clone, ['hips', 'pelvis']),
        sp: _findBone(clone, ['spine1', 'spine2', 'spine']),
        hd: _findBone(clone, ['head']),
        armL: _findBone(clone, ['leftarm', 'leftupperarm']),
        foreL: _findBone(clone, ['leftforearm', 'leftlowerarm']),
        handL: _findBone(clone, ['lefthand']),
        armR: _findBone(clone, ['rightarm', 'rightupperarm']),
        foreR: _findBone(clone, ['rightforearm', 'rightlowerarm']),
        handR: _findBone(clone, ['righthand']),
        upL: _findBone(clone, ['leftupleg', 'leftthigh']),
        upR: _findBone(clone, ['rightupleg', 'rightthigh']),
        loL: _findBone(clone, ['leftleg', 'leftshin']),
        loR: _findBone(clone, ['rightleg', 'rightshin']),
      };

      // Snapshot bind/rest quaternions (including neutral wrist/hand orientation)
      const baseQ = {};
      for (const [k, bn] of Object.entries(bones)) {
        if (bn) baseQ[k] = bn.quaternion.clone();
      }

      // Gently curl fingers so hands look naturally relaxed/gripping instead of stiff flat paddles!
      clone.traverse((o) => {
        if (!o.isBone) return;
        const k = _bn(o.name);
        if (/^(right|left)hand(index|middle|ring|pinky)[123]$/.test(k)) {
          const isR = k.startsWith('right');
          const amt = (isR ? 0.52 : 0.28) * (k.endsWith('3') ? 0.65 : 1.0);
          _qTmp.setFromAxisAngle(_vTmp.set(1, 0, 0), amt);
          o.quaternion.multiply(_qTmp);
        }
      });

      // Elevated wide straw hat for pier fisherman ("Gus") — cleared well above hair curls (zero clipping cap on mechanics!)
      if (bones.hd && ar.hat === 'straw') {
        const hatG = new THREE.Group();
        hatG.position.set(0, 0.172, -0.015);
        hatG.rotation.x = -0.08;
        const strawM = matFabric(ar.hatHex, 0.92);
        addM(new THREE.CylinderGeometry(0.112, 0.132, 0.095, 18), strawM, 0, 0.055, 0, hatG);
        addM(new THREE.CylinderGeometry(0.255, 0.265, 0.014, 22), strawM, 0, 0.012, 0, hatG);
        addM(new THREE.TorusGeometry(0.133, 0.011, 6, 18), matFabric('#b83c24', 0.8), 0, 0.024, 0, hatG).rotation.x = PI / 2;
        bones.hd.add(hatG);
      }

      // Attach tailored role apron onto spine bone for Café Barista & Boatyard Mechanic!
      if (bones.sp && ar.apronHex) {
        const aprM = matFabric(ar.apronHex, 0.84, 0, { side: THREE.DoubleSide });
        const apr = addM(new THREE.CylinderGeometry(0.165, 0.195, 0.54, 14, 1, true, -0.85, 1.7), aprM, 0, -0.14, 0.03, bones.sp);
        apr.scale.z = 0.72;
      }

      npc.glbHolder.add(clone);
      npc.glbModel = clone;
      npc.glbMeshes = glbMeshes;
      npc._castS = false;
      npc.glbBones = bones;
      npc.glbBaseQ = baseQ;
      npc.glbAttached = true;
      npc.fallback.root.visible = false;
    } catch (e) {
      console.warn('[NPC] High-poly GLB attach failed, using fallback:', e);
    }
  }

  function loadGLBWithFallback(key, urls, idx = 0) {
    if (idx >= urls.length) return;
    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      urls[idx],
      (gltf) => {
        const sc = gltf.scene || gltf.scenes[0];
        if (!sc) return;
        sc.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(sc);
        const srcH = max(0.5, box.max.y - box.min.y);
        glbCache[key] = { scene: sc, srcH };
        for (const npc of npcs) attachHighPolyGLB(npc);
      },
      undefined,
      () => loadGLBWithFallback(key, urls, idx + 1)
    );
  }

  function applyBoneRot(bones, baseQ, key, rx, ry, rz) {
    const bn = bones[key], bq = baseQ[key];
    if (!bn || !bq) return;
    _qTmp.setFromEuler(_eTmp.set(rx, ry, rz, 'YXZ'));
    bn.quaternion.copy(bq).multiply(_qTmp);
  }

  return {
    startLoadingGLBs() {
      if (glbLoadStarted) return;
      glbLoadStarted = true;
      loadGLBWithFallback('female', NPC_GLB_URLS.female, 0);
      setTimeout(() => loadGLBWithFallback('male', NPC_GLB_URLS.male, 0), 350);
    },

    spawn(par, x, y, z, role = 'boatyard', ry = 0) {
      const holder = new THREE.Group();
      holder.position.set(x, y, z);
      holder.rotation.y = ry;
      par.add(holder);

      const shadowBlob = new THREE.Mesh(npcBlobGeo, npcBlobMat);
      shadowBlob.position.y = 0.022;
      shadowBlob.userData.keepSeparate = true;
      holder.add(shadowBlob);

      const fallback = buildFallbackCharacter(role);
      holder.add(fallback.root);
      const glbHolder = new THREE.Group();
      holder.add(glbHolder);
      const workProps = buildWorkstationProps(role, holder);

      const seed = sin(x * 12.9898 + z * 78.233) * 43758.5453;
      const variant = seed - Math.floor(seed);

      const npc = {
        holder,
        glbHolder,
        fallback,
        workProps,
        role,
        variant,
        phase: Math.random() * 6.283,
        headYaw: 0,
        _pose: { spX: 0.04, spY: 0, hdX: 0.1, aLx: 0.55, aLz: 0.12, fLx: 0.45, aRx: 0.55, aRz: -0.12, fRx: 0.45 },
        _tgtL: new THREE.Vector3(0.20, 1.08, 0.40),
        _tgtR: new THREE.Vector3(-0.20, 1.08, 0.40),
        _curL: new THREE.Vector3(0.20, 1.08, 0.40),
        _curR: new THREE.Vector3(-0.20, 1.08, 0.40),
        _holdPitcher: 0,
        _holdWrench: 0,
        _holdDrink: 0,
        _ikReady: false,
        glbAttached: false,
        glbModel: null,
        glbBones: null,
        glbBaseQ: null,
        disposed: false,
      };
      npcs.push(npc);
      attachHighPolyGLB(npc);
      return npc;
    },

    removeList(list) {
      if (!list) return;
      for (const npc of list) {
        npc.disposed = true;
        if (npc.glbModel) {
          npc.glbModel.traverse((o) => {
            if (o.isMesh && o.material) {
              const ms = Array.isArray(o.material) ? o.material : [o.material];
              ms.forEach((m) => m && m.dispose && m.dispose());
            }
          });
        }
        const i = npcs.indexOf(npc);
        if (i >= 0) npcs.splice(i, 1);
      }
    },

    setMirrorHidden(hidden) {
      for (const npc of npcs) {
        if (npc.disposed || !npc.holder.parent) continue;
        if (hidden) {
          npc._preMirrorVis = npc.holder.visible;
          npc.holder.visible = false;
        } else if (npc._preMirrorVis !== undefined) {
          npc.holder.visible = npc._preMirrorVis;
        }
      }
    },

    update(dt, time, playerX, playerZ) {
      for (const npc of npcs) {
        if (npc.disposed || !npc.holder.parent) continue;
        npc.holder.getWorldPosition(_vTmp);
        const dx = playerX - _vTmp.x, dz = playerZ - _vTmp.z;
        const dist = hypot(dx, dz);
        const show = dist < 68;
        if (npc.holder.visible !== show) npc.holder.visible = show;
        if (npc.glbMeshes) {
          const castS = show && dist < 22;
          if (npc._castS !== castS) {
            npc._castS = castS;
            for (let mi = 0; mi < npc.glbMeshes.length; mi++) npc.glbMeshes[mi].castShadow = castS;
          }
        }
        if (!show) continue;

        let playerRelYaw = 0, nearPlayer = false;
        if (dist < 11) {
          npc.holder.getWorldQuaternion(_invQ);
          const worldYaw = atan2(dx, dz);
          const npcFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(_invQ);
          const npcYaw = atan2(npcFwd.x, npcFwd.z);
          const rel = atan2(sin(worldYaw - npcYaw), cos(worldYaw - npcYaw));
          if (abs(rel) < 1.35) {
            playerRelYaw = clamp(rel, -0.85, 0.85);
            nearPlayer = dist < 6.5;
          }
        }

        const ph = npc.phase;
        const br = sin(time * 1.9 + ph) * 0.015;
        let spY = 0, spX = 0.04, hdY = 0, hdX = 0.10;
        let aLx = 0.55, aLz = 0.12, fLx = 0.45;
        let aRx = 0.55, aRz = -0.12, fRx = 0.45;

        // ======================================================================
        // REAL ROLE-BASED CHOREOGRAPHY WITH LOCAL-SPACE HAND TARGETS & PROP LOCK
        // ======================================================================
        let holdPitcher = 0, holdWrench = 0, holdDrink = 0;
        let pitcherTilt = 0, drinkZ = 0.78;
        let tgtLx = 0.26, tgtLy = 1.04, tgtLz = 0.30;
        let tgtRx = -0.26, tgtRy = 1.04, tgtRz = 0.30;

        if (npc.role === 'cafe') {
          // 11-second authentic Barista Drink-Making Routine!
          // Keeps non-working hand casually at side/counter edge (zero cross-chest zombie reach!).
          const cyc = (time + ph * 2.0) % 11.0;
          const wp = npc.workProps;

          if (cyc < 3.8) {
            const u = cyc / 3.8;
            const steamF = sin(clamp(u * PI, 0, PI));
            spY = 0.14 * steamF;
            spX = 0.10 + br;
            hdY = -0.16 * steamF;
            hdX = 0.20;
            aRx = 0.62 + steamF * 0.18; aRz = -0.10; fRx = 0.52;
            aLx = 0.26; aLz = 0.08; fLx = 0.32;
            // Right hand froths pitcher comfortably in front of right shoulder; left rests casually!
            tgtRx = -0.30; tgtRy = 1.20 + steamF * 0.05 + sin(time * 9) * 0.012; tgtRz = 0.50 + steamF * 0.06;
            tgtLx = 0.26;  tgtLy = 1.06; tgtLz = 0.34;
            holdPitcher = clamp(u * 4.0, 0, 1);
            pitcherTilt = sin(time * 9) * 0.06 * steamF;
            drinkZ = 0.72;
            if (wp.drinkGrp) {
              wp.drinkGrp.position.set(0.06, 1.07, drinkZ);
              wp.liq.scale.y = 0.18;
              wp.foam.visible = false;
              wp.straw.visible = wp.lime.visible = false;
            }
            if (emitFx && dist < 24 && steamF > 0.45 && Math.random() < dt * 10) {
              const spW = wp.steamPos.clone().applyMatrix4(npc.holder.matrixWorld);
              emitFx(spW.x, spW.y, spW.z, (Math.random() - 0.5) * 0.12, 0.42 + Math.random() * 0.25, (Math.random() - 0.5) * 0.12, 0.65, 0.11, 0.92, 0.94, 0.96, -0.25);
            }
          } else if (cyc < 7.0) {
            const u = (cyc - 3.8) / 3.2;
            const pour = sin(clamp(u * PI, 0, PI));
            spY = 0.04;
            spX = 0.10 + br;
            hdY = 0.04;
            hdX = 0.26;
            aRx = 0.64 + pour * 0.16; aRz = -0.06; fRx = 0.50;
            aLx = 0.26; aLz = 0.08; fLx = 0.32;
            // Right hand tilts pitcher neatly right beside/over the cup; left stays calm at edge!
            tgtRx = -0.08; tgtRy = 1.24 + pour * 0.08; tgtRz = 0.52;
            tgtLx = 0.24;  tgtLy = 1.08; tgtLz = 0.38;
            holdPitcher = 1;
            pitcherTilt = -pour * 0.85;
            drinkZ = 0.72;
            if (wp.drinkGrp) {
              wp.drinkGrp.position.set(0.06, 1.07, drinkZ);
              wp.liq.scale.y = 0.18 + clamp(u * 1.15, 0, 1) * 0.95;
              wp.foam.visible = u > 0.55;
              wp.straw.visible = wp.lime.visible = u > 0.82;
            }
          } else if (cyc < 9.2) {
            const u = (cyc - 7.0) / 2.2;
            const slide = clamp((u - 0.18) * 1.35, 0, 1);
            const sm = slide * slide * (3 - 2 * slide);
            spY = 0.04;
            spX = 0.08 + sin(u * PI) * 0.04;
            hdY = nearPlayer ? playerRelYaw * 0.72 : 0.04;
            hdX = nearPlayer ? 0.04 : 0.14;
            aRx = 0.26; aRz = -0.06; fRx = 0.30;
            aLx = 0.44 + sin(u * PI) * 0.12; aLz = 0.06; fLx = 0.34;
            holdPitcher = clamp(1 - u * 3.4, 0, 1);
            pitcherTilt = 0;
            tgtRx = -0.26;
            tgtRy = holdPitcher > 0.15 ? 1.13 : 1.04;
            tgtRz = holdPitcher > 0.15 ? 0.56 : 0.30;
            drinkZ = 0.72 + sm * 0.30;
            tgtLx = 0.16; tgtLy = 1.10; tgtLz = 0.44 + sm * 0.12;
            holdDrink = u < 0.85 ? 1 : 0;
            if (wp.drinkGrp) {
              wp.drinkGrp.position.set(0.06, 1.07, drinkZ);
              wp.liq.scale.y = 1.12;
              wp.foam.visible = wp.straw.visible = wp.lime.visible = true;
            }
          } else {
            // Task finished: relaxed shoulder-width stance with elbows tucked beside ribs!
            const u = (cyc - 9.2) / 1.8;
            spY = sin(u * PI) * 0.04;
            spX = 0.04 + br;
            hdY = nearPlayer ? playerRelYaw * 0.85 : sin(time * 0.8 + ph) * 0.20;
            hdX = nearPlayer ? -0.02 + sin(u * PI) * 0.05 : 0.06;
            aRx = 0.24; aRz = -0.06; fRx = 0.28;
            aLx = 0.24; aLz = 0.06;  fLx = 0.28;
            holdPitcher = 0; holdDrink = 0; pitcherTilt = 0;
            tgtLx = 0.26; tgtLy = 1.04; tgtLz = 0.30;
            tgtRx = -0.26; tgtRy = 1.04; tgtRz = 0.30;
            if (wp.drinkGrp) {
              wp.drinkGrp.position.set(0.06, 1.07, 1.02);
              wp.liq.scale.y = 1.12;
              wp.foam.visible = wp.straw.visible = wp.lime.visible = true;
            }
          }
        } else if (npc.role === 'boatyard' || npc.role === 'bike') {
          // Mechanic ("Sal"): real RPM male human gripping wrench cleanly at counter!
          const turn = sin(time * 3.4 + ph);
          const pauseCheck = sin(time * 0.55 + ph) > 0.52;
          spX = (pauseCheck ? 0.04 : 0.10) + br;
          spY = pauseCheck && nearPlayer ? playerRelYaw * 0.22 : 0.06;
          hdY = nearPlayer ? playerRelYaw * 0.80 : sin(time * 0.7 + ph) * 0.16;
          hdX = nearPlayer && pauseCheck ? -0.02 : 0.22;
          if (pauseCheck) {
            aRx = 0.24; aRz = -0.06; fRx = 0.28;
            aLx = 0.24; aLz = 0.06;  fLx = 0.28;
            holdWrench = 0;
            tgtLx = 0.26; tgtLy = 1.05; tgtLz = 0.32;
            tgtRx = -0.26; tgtRy = 1.05; tgtRz = 0.32;
          } else {
            aRx = 0.62 + turn * 0.06; aRz = -0.08; fRx = 0.48;
            aLx = 0.48; aLz = 0.08; fLx = 0.42;
            holdWrench = 1;
            tgtRx = -0.10 + turn * 0.05; tgtRy = 1.20 + cos(time * 3.4 + ph) * 0.02; tgtRz = 0.52;
            tgtLx = 0.18; tgtLy = 1.12; tgtLz = 0.46;
          }
          if (npc.workProps.part) {
            npc.workProps.part.rotation.y += dt * (pauseCheck ? 0 : 0.35);
          }
        } else {
          // Pier Fisherman ("Gus"): right hand firmly grips rod handle, left cranks spinning reel smoothly!
          const jig = Math.pow(max(0, sin(time * 0.52 + ph)), 10) * 0.22;
          const crank = time * 3.2 + ph;
          spX = 0.05 + br;
          spY = sin(time * 0.45 + ph) * 0.04;
          hdY = nearPlayer ? playerRelYaw * 0.78 : sin(time * 0.42 + ph) * 0.28;
          hdX = -0.04 + sin(time * 0.7 + ph) * 0.04;
          aRx = 0.52 + jig; aRz = -0.06; fRx = 0.52;
          aLx = 0.50; aLz = 0.06; fLx = 0.54;
          tgtRx = -0.18; tgtRy = 1.06 + jig * 0.18; tgtRz = 0.38;
          tgtLx = 0.08;  tgtLy = 1.10 + sin(crank) * 0.04; tgtLz = 0.46 + cos(crank) * 0.04;
          if (npc.workProps.rodGrp) {
            npc.workProps.rodGrp.rotation.x = -jig * 0.72 + sin(time * 1.4 + ph) * 0.025;
          }
        }

        npc.headYaw += (hdY - npc.headYaw) * min(1, dt * 5.0);
        // Smoothly damp arm/torso pose & local-space hand targets (zero snaps between phases!)
        const pS = npc._pose;
        const pK = min(1, dt * 6.5);
        pS.spX += (spX - pS.spX) * pK;
        pS.spY += (spY - pS.spY) * pK;
        pS.hdX += (hdX - pS.hdX) * pK;
        pS.aLx += (aLx - pS.aLx) * pK;
        pS.aLz += (aLz - pS.aLz) * pK;
        pS.fLx += (fLx - pS.fLx) * pK;
        pS.aRx += (aRx - pS.aRx) * pK;
        pS.aRz += (aRz - pS.aRz) * pK;
        pS.fRx += (fRx - pS.fRx) * pK;

        npc._tgtL.set(tgtLx, tgtLy, tgtLz);
        npc._tgtR.set(tgtRx, tgtRy, tgtRz);
        npc._curL.lerp(npc._tgtL, min(1, dt * 7.0));
        npc._curR.lerp(npc._tgtR, min(1, dt * 7.0));
        npc._holdPitcher += (holdPitcher - npc._holdPitcher) * min(1, dt * 8.0);
        npc._holdWrench += (holdWrench - npc._holdWrench) * min(1, dt * 8.0);
        npc._holdDrink += (holdDrink - npc._holdDrink) * min(1, dt * 8.0);

        if (npc.glbAttached && npc.glbBones && npc.glbBaseQ) {
          const b = npc.glbBones, q0 = npc.glbBaseQ;
          const wShift = sin(time * 0.78 + ph) * 0.026;
          const kneeF = 0.03 + max(0, sin(time * 0.78 + ph)) * 0.025;
          const kneeR = 0.03 + max(0, -sin(time * 0.78 + ph)) * 0.025;
          applyBoneRot(b, q0, 'hips', 0, wShift * 0.55, wShift);
          applyBoneRot(b, q0, 'upL', -kneeF * 0.6, 0, -wShift * 0.45);
          applyBoneRot(b, q0, 'loL', kneeF, 0, 0);
          applyBoneRot(b, q0, 'upR', -kneeR * 0.6, 0, -wShift * 0.45);
          applyBoneRot(b, q0, 'loR', kneeR, 0, 0);
          applyBoneRot(b, q0, 'sp', pS.spX, pS.spY, sin(time * 0.85 + ph) * 0.016 - wShift * 0.4);
          applyBoneRot(b, q0, 'hd', pS.hdX, npc.headYaw, 0);
          // Reset arms & wrists cleanly to bind rest before always-on world-space 2-bone IK!
          if (b.armL && q0.armL) b.armL.quaternion.copy(q0.armL);
          if (b.foreL && q0.foreL) b.foreL.quaternion.copy(q0.foreL);
          if (b.handL && q0.handL) b.handL.quaternion.copy(q0.handL);
          if (b.armR && q0.armR) b.armR.quaternion.copy(q0.armR);
          if (b.foreR && q0.foreR) b.foreR.quaternion.copy(q0.foreR);
          if (b.handR && q0.handR) b.handR.quaternion.copy(q0.handR);

          if (b.handR && b.handL && (!npc._ikReady || dist < 34)) {
            npc._ikReady = true;
            npc.holder.updateMatrixWorld(true);
            npc.holder.getWorldQuaternion(_invQ);
            _ikFwd.set(0, 0, 1).applyQuaternion(_invQ);
            _ikLf.set(1, 0, 0).applyQuaternion(_invQ);

            // Convert damped local-space targets into world space (100% GLB-axis independent!)
            _ikTgt.copy(npc._curL).applyMatrix4(npc.holder.matrixWorld);
            _ikD.set(_ikLf.x * 0.42 - _ikFwd.x * 0.35, -0.82, _ikLf.z * 0.42 - _ikFwd.z * 0.35);
            _ikArm(b.armL, b.foreL, b.handL, _ikTgt, _ikD);

            _ikTgt.copy(npc._curR).applyMatrix4(npc.holder.matrixWorld);
            _ikD.set(-_ikLf.x * 0.42 - _ikFwd.x * 0.35, -0.82, -_ikLf.z * 0.42 - _ikFwd.z * 0.35);
            _ikArm(b.armR, b.foreR, b.handR, _ikTgt, _ikD);

            // Lock held props DIRECTLY onto live handR palm (zero air gap when holding!)
            const wp = npc.workProps;
            b.handR.getWorldPosition(_ikG);
            npc.holder.worldToLocal(_ikG);
            if (npc.role === 'cafe' && wp.pitcher) {
              const hp = npc._holdPitcher;
              wp.pitcher.position.set(
                -0.28 + (_ikG.x - 0.01 - (-0.28)) * hp,
                1.07 + (_ikG.y - 0.06 - 1.07) * hp,
                0.74 + (_ikG.z + 0.05 - 0.74) * hp
              );
              wp.pitcher.rotation.set(0, 0, pitcherTilt * hp);
            } else if ((npc.role === 'boatyard' || npc.role === 'bike') && wp.wrench) {
              const hw = npc._holdWrench;
              const turn = sin(time * 3.4 + ph);
              // Seat wrench shaft cleanly inside curled fist center & align jaw right over the brass nut!
              wp.wrench.position.set(
                -0.16 + (_ikG.x - 0.015 - (-0.16)) * hw,
                1.12 + (_ikG.y - 0.042 - 1.12) * hw,
                0.64 + (_ikG.z + 0.068 - 0.64) * hw
              );
              wp.wrench.rotation.set(PI * 0.48 + (1 - hw) * 1.09, turn * 0.35 * hw, 0.08 * hw);
            } else if (npc.role === 'pier' && wp.rodGrp) {
              wp.rodGrp.position.set(_ikG.x, _ikG.y - 0.02, _ikG.z + 0.02);
            }
          }
        } else {
          const ch = npc.fallback;
          ch.spineGrp.rotation.set(pS.spX, pS.spY, sin(time * 0.85 + ph) * 0.016);
          ch.hd.rotation.set(pS.hdX, npc.headYaw, 0);
          ch.armL.rotation.set(-pS.aLx * 0.70, 0, pS.aLz * 0.45);
          ch.armR.rotation.set(-pS.aRx * 0.70, 0, pS.aRz * 0.45);
          ch.root.position.y = br * 0.45;
        }
      }
    },
  };
}
