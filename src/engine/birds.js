import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const { sin, cos, atan2, hypot, min, max, abs, PI, random } = Math;
const clamp = (v, a, b) => min(b, max(a, v));

const BIRD_URLS = {
  gull: [
    './models/seagull.glb',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Stork.glb',
    'https://cdn.jsdelivr.net/gh/BabylonJS/MeshesLibrary@master/seagulf.glb',
  ],
  wader: [
    './models/pelican.glb',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Flamingo.glb',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Stork.glb',
  ],
};

export function createBirdManager({ T, M, lin, V3, scene, edge, sandSurfaceY, gullCry, sandGrain }) {
  const skyBirds = [];
  const shoreBirds = [];
  const glbCache = { gull: null, wader: null };
  let loadStarted = false;

  // Clean high-contrast sculpted fallback seagull (shown briefly only while 75KB GLB downloads)
  const bodyM = M('#f4f4f0', 0.68, 0.0);
  const slateM = M('#8693a0', 0.70, 0.0, { side: T.DoubleSide });
  const tipM = M('#1d2126', 0.62, 0.0, { side: T.DoubleSide });
  const beakM = M('#e8a628', 0.42, 0.0);

  // Shared zero-shadow-cost soft contact shadow blob for shorebirds (scales down smoothly with altitude)
  const blobCv = document.createElement('canvas');
  blobCv.width = blobCv.height = 64;
  const blobCtx = blobCv.getContext('2d');
  const blobGrd = blobCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
  blobGrd.addColorStop(0, 'rgba(8,10,14,0.44)');
  blobGrd.addColorStop(0.55, 'rgba(8,10,14,0.18)');
  blobGrd.addColorStop(1, 'rgba(8,10,14,0)');
  blobCtx.fillStyle = blobGrd;
  blobCtx.fillRect(0, 0, 64, 64);
  const birdBlobGeo = new T.PlaneGeometry(1, 1);
  birdBlobGeo.rotateX(-PI / 2);
  const birdBlobMat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(blobCv),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const innerWingG = new T.BufferGeometry();
  innerWingG.setAttribute('position', new T.Float32BufferAttribute([
    0, 0.02, 0.16, 0, 0, -0.14, 0.62, 0.06, 0.06,
    0.62, 0.06, 0.06, 0, 0, -0.14, 0.60, 0.04, -0.16,
  ], 3));
  innerWingG.computeVertexNormals();
  const outerWingG = new T.BufferGeometry();
  outerWingG.setAttribute('position', new T.Float32BufferAttribute([
    0.62, 0.06, 0.06, 0.60, 0.04, -0.16, 1.24, -0.04, -0.18,
    1.24, -0.04, -0.18, 0.60, 0.04, -0.16, 1.05, -0.02, -0.26,
  ], 3));
  outerWingG.computeVertexNormals();

  function buildFallbackBird() {
    const g = new T.Group();
    const body = new T.Mesh(new T.SphereGeometry(0.14, 10, 8), bodyM);
    body.scale.set(0.95, 0.78, 2.55);
    const head = new T.Mesh(new T.SphereGeometry(0.095, 10, 8), bodyM);
    head.position.set(0, 0.055, 0.34);
    const beak = new T.Mesh(new T.ConeGeometry(0.026, 0.13, 6), beakM);
    beak.rotation.x = PI / 2 + 0.12;
    beak.position.set(0, 0.035, 0.46);
    const tail = new T.Mesh(new T.BoxGeometry(0.24, 0.018, 0.24), bodyM);
    tail.position.set(0, 0.01, -0.36);
    g.add(body, head, beak, tail);
    const makeW = (mir) => {
      const wg = new T.Group();
      wg.add(new T.Mesh(innerWingG, slateM), new T.Mesh(outerWingG, tipM));
      if (mir) wg.scale.x = -1;
      return wg;
    };
    const l = makeW(false), r = makeW(true);
    g.add(l, r);
    return { g, l, r };
  }

  function attachGLBToBird(bird) {
    if (bird.glbAttached || bird.disposed) return;
    const src = glbCache[bird.kind] || glbCache.gull;
    if (!src) return;
    try {
      // Stork.glb & Flamingo.glb use morphTargets (non-skinned), clone(true) preserves morphTargetInfluences cleanly!
      const clone = src.hasSkin ? SkeletonUtils.clone(src.scene) : src.scene.clone(true);
      clone.scale.setScalar(bird.targetSpan / src.span);
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, src.rotY, 0);

      // Subtle natural coastal seabird tinting so Flamingo/Stork blends seamlessly as coastal shorebirds & gulls!
      const tint = bird.kind === 'wader' ? lin('#f5e8de') : lin('#f7f9fb');
      clone.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = true;
        o.userData.keepSeparate = true;
        if (o.material) {
          const m = o.material.clone();
          if (m.color) m.color.multiply(tint);
          m.roughness = max(m.roughness || 0.6, 0.58);
          o.material = m;
        }
      });

      bird.glbHolder.add(clone);
      bird.glbModel = clone;
      if (src.clip) {
        const mixer = new T.AnimationMixer(clone);
        const action = mixer.clipAction(src.clip);
        action.play();
        action.time = random() * src.clip.duration;
        bird.mixer = mixer;
        bird.action = action;
      }
      bird.fallback.g.visible = false;
      bird.glbAttached = true;
    } catch (e) {
      console.warn('[Birds] GLB attach failed:', e);
    }
  }

  function loadBirdGLB(key, urls, idx = 0) {
    if (idx >= urls.length) return;
    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      urls[idx],
      (gltf) => {
        const sc = gltf.scene || gltf.scenes[0];
        if (!sc) return;
        sc.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(sc);
        const sz = box.getSize(V3(0, 0, 0));
        const span = max(0.5, max(sz.x, sz.z));
        let hasSkin = false;
        sc.traverse((o) => { if (o.isSkinnedMesh) hasSkin = true; });
        const clip = gltf.animations && gltf.animations.length ? gltf.animations[0] : null;
        // Three.js Stork.glb & Flamingo.glb already face +Z cleanly!
        glbCache[key] = { scene: sc, span, hasSkin, clip, rotY: 0 };
        for (const b of skyBirds) attachGLBToBird(b);
        for (const b of shoreBirds) attachGLBToBird(b);
      },
      undefined,
      () => loadBirdGLB(key, urls, idx + 1)
    );
  }

  // Create 7 soaring coastal sky gulls that circle harbor islands & glide over the waves!
  for (let i = 0; i < 7; i++) {
    const root = new T.Group();
    const fallback = buildFallbackBird();
    const glbHolder = new T.Group();
    root.add(fallback.g, glbHolder);
    scene.add(root);
    skyBirds.push({
      root, fallback, glbHolder,
      kind: 'gull', targetSpan: 1.55 + (i % 3) * 0.22,
      i, ph: i * 1.73, glbAttached: false, mixer: null, action: null, disposed: false,
    });
  }

  const _wPos = V3(0, 0, 0);

  return {
    startLoadingGLBs() {
      if (loadStarted) return;
      loadStarted = true;
      loadBirdGLB('gull', BIRD_URLS.gull, 0);
      setTimeout(() => loadBirdGLB('wader', BIRD_URLS.wader, 0), 300);
    },

    populateIsland(o, plazaG, pierLen) {
      o.birds = [];
      // 6 reactive foraging coastal shorebirds along the sandy beach (near harbor, beach chairs & bonfire!)
      const beachAngles = [-0.52, -0.34, -0.18, 0.20, 0.42, 0.66];
      for (let i = 0; i < beachAngles.length; i++) {
        const a = o.da + beachAngles[i] + (random() - 0.5) * 0.06;
        const r = edge(o, a) * (0.91 + random() * 0.045);
        const wx = o.x + cos(a) * r, wz = o.z + sin(a) * r;
        const wy = sandSurfaceY(o, wx, wz) + 0.22;

        const root = new T.Group();
        root.position.set(wx, wy, wz);
        root.rotation.order = 'YXZ';
        const fallback = buildFallbackBird();
        const glbHolder = new T.Group();
        root.add(fallback.g, glbHolder);
        scene.add(root);

        const shadowBlob = new T.Mesh(birdBlobGeo, birdBlobMat);
        shadowBlob.position.set(wx, wy - 0.195, wz);
        shadowBlob.scale.setScalar(i % 3 === 0 ? 0.72 : 0.58);
        scene.add(shadowBlob);

        const bird = {
          o, root, fallback, glbHolder, shadowBlob,
          kind: i % 3 === 0 ? 'wader' : 'gull',
          targetSpan: i % 3 === 0 ? 1.38 : 1.15,
          homeX: wx, homeY: wy, homeZ: wz,
          x: wx, y: wy, z: wz,
          vx: 0, vy: 0, vz: 0,
          yaw: random() * PI * 2, bank: 0, pitch: 0,
          state: 'perched', // 'perched' | 'alert' | 'flee' | 'circle' | 'return'
          stateT: 0, peckT: random() * 3, circAng: random() * PI * 2,
          circR: 16 + random() * 14, circH: 9 + random() * 8,
          isPier: false, ph: random() * 6.28,
          hopT: 0, hopSX: wx, hopSZ: wz, hopEX: wx, hopEZ: wz,
          prevYaw: 0, animRate: 0.1,
          glbAttached: false, mixer: null, action: null, disposed: false,
        };
        shoreBirds.push(bird);
        o.birds.push(bird);
        attachGLBToBird(bird);
      }

      // 2 reactive birds perched right on open pier pilings (startle & launch into flight if you run down the pier!)
      const plazaToWorld = (lx, lz) => [o.vx - o.tx * lx + o.ux * lz, o.vz - o.tz * lx + o.uz * lz];
      for (const [px, pz, pry] of [[-1.9, 15.0 + 5.0, PI * 0.35], [1.9, 30.0, -PI * 0.45]]) {
        if (pz > 5 + pierLen) continue;
        const [wx, wz] = plazaToWorld(px, pz);
        const wy = 2.08;
        const root = new T.Group();
        root.position.set(wx, wy, wz);
        root.rotation.order = 'YXZ';
        const fallback = buildFallbackBird();
        const glbHolder = new T.Group();
        root.add(fallback.g, glbHolder);
        scene.add(root);
        const shadowBlob = new T.Mesh(birdBlobGeo, birdBlobMat);
        shadowBlob.position.set(wx, wy - 0.195, wz);
        shadowBlob.scale.setScalar(0.56);
        scene.add(shadowBlob);
        const bird = {
          o, root, fallback, glbHolder, shadowBlob,
          kind: 'gull', targetSpan: 1.32,
          homeX: wx, homeY: wy, homeZ: wz,
          x: wx, y: wy, z: wz,
          vx: 0, vy: 0, vz: 0,
          yaw: atan2(o.ux, o.uz) + pry, bank: 0, pitch: 0,
          state: 'perched', stateT: 0, peckT: random() * 3,
          circAng: random() * PI * 2, circR: 18 + random() * 10, circH: 11 + random() * 6,
          isPier: true, ph: random() * 6.28,
          hopT: 0, hopSX: wx, hopSZ: wz, hopEX: wx, hopEZ: wz,
          prevYaw: atan2(o.ux, o.uz) + pry, animRate: 0.1,
          glbAttached: false, mixer: null, action: null, disposed: false,
        };
        shoreBirds.push(bird);
        o.birds.push(bird);
        attachGLBToBird(bird);
      }
    },

    removeIsland(o) {
      if (!o.birds) return;
      for (const b of o.birds) {
        b.disposed = true;
        if (b.root.parent) b.root.parent.remove(b.root);
        if (b.shadowBlob && b.shadowBlob.parent) b.shadowBlob.parent.remove(b.shadowBlob);
        const i = shoreBirds.indexOf(b);
        if (i >= 0) shoreBirds.splice(i, 1);
      }
      o.birds = null;
    },

    setMirrorHidden(hidden) {
      for (const b of shoreBirds) {
        if (hidden) {
          b._pre = b.root.visible; b.root.visible = false;
          if (b.shadowBlob) { b._preS = b.shadowBlob.visible; b.shadowBlob.visible = false; }
        } else {
          if (b._pre !== undefined) b.root.visible = b._pre;
          if (b.shadowBlob && b._preS !== undefined) b.shadowBlob.visible = b._preS;
        }
      }
    },

    /**
     * Startle all shorebirds within `radius` (e.g., when ringing bicycle bell [B] or jumping!)
     */
    spookNear(sx, sz, radius = 18) {
      let spooked = 0;
      for (const b of shoreBirds) {
        if (b.state !== 'perched' && b.state !== 'alert') continue;
        const d = hypot(b.x - sx, b.z - sz);
        if (d < radius) {
          this._launchBird(b, sx, sz, spooked === 0);
          spooked++;
        }
      }
    },

    _launchBird(b, threatX, threatZ, withCry = true) {
      const awayX = b.x - threatX, awayZ = b.z - threatZ;
      const al = max(0.01, hypot(awayX, awayZ));
      const ang = atan2(awayX / al, awayZ / al) + (random() - 0.5) * 0.55;
      b.state = 'flee';
      b.stateT = 0;
      b.yaw = ang;
      b.vx = sin(ang) * (8.5 + random() * 2.5);
      b.vz = cos(ang) * (8.5 + random() * 2.5);
      b.vy = 4.6 + random() * 1.8;
      if (withCry && gullCry) gullCry();
      if (!b.isPier && sandGrain) {
        for (let k = 0; k < 7; k++) {
          sandGrain(b.x + (random() - 0.5) * 0.3, b.y - 0.14, b.z + (random() - 0.5) * 0.3, (random() - 0.5) * 2.2, 0.8 + random() * 1.4, (random() - 0.5) * 2.2, b.y - 0.2, 0.025);
        }
      }
    },

    update(dt, time, refX, refZ, threats) {
      // 1. Update soaring animated GLB sky gulls
      const gx = threats.island ? threats.island.x : refX;
      const gz = threats.island ? threats.island.z : refZ;
      for (const b of skyBirds) {
        const a = time * (0.24 + b.i * 0.018) + b.ph;
        const rad = 24 + b.i * 7.5;
        const nx = gx + cos(a) * rad;
        const nz = gz + sin(a) * rad;
        const ny = 17 + b.i * 1.6 + sin(time * 0.9 + b.i) * 1.2;
        b.root.position.set(nx, ny, nz);
        b.root.rotation.set(sin(time * 0.9 + b.i) * 0.08, atan2(-sin(a), cos(a)), -0.22, 'YXZ');
        if (b.mixer && b.action) {
          // Alternate rhythmic flapping & thermal gliding!
          const glide = sin(time * 0.45 + b.ph) > 0.35;
          b.action.timeScale = glide ? 0.18 : 1.05;
          b.mixer.update(dt);
        } else {
          const fl = sin(time * 6.5 + b.i * 2) * 0.5;
          b.fallback.l.rotation.z = fl;
          b.fallback.r.rotation.z = -fl;
        }
      }

      // 2. Update reactive beach & pier shorebirds (Alert -> Startle Flight -> Soaring Circle -> Return Landing!)
      for (const b of shoreBirds) {
        const dPlayer = hypot(b.x - refX, b.z - refZ);
        if (dPlayer > 145) {
          b.root.visible = false;
          if (b.shadowBlob) b.shadowBlob.visible = false;
          continue;
        }
        b.root.visible = true;

        // Find nearest moving human/bicycle threat
        let minTD = 999, tx = refX, tz = refZ, tSpd = 0;
        for (const th of threats.list) {
          const d = hypot(b.x - th.x, b.z - th.z);
          if (d < minTD) { minTD = d; tx = th.x; tz = th.z; tSpd = th.spd || 0; }
        }
        // Fast runners & bicycles startle birds from slightly farther away!
        const fleeR = 6.8 + clamp(tSpd * 0.45, 0, 3.8);
        const alertR = fleeR + 4.5;

        if (b.state === 'perched' || b.state === 'alert') {
          if (minTD < fleeR) {
            this._launchBird(b, tx, tz, random() < 0.65);
          } else if (minTD < alertR) {
            b.state = 'alert';
            b.hopT = 0;
            if (!b.isPier) b.y = sandSurfaceY(b.o, b.x, b.z) + 0.22;
            const faceT = atan2(tx - b.x, tz - b.z);
            b.yaw += atan2(sin(faceT - b.yaw), cos(faceT - b.yaw)) * min(1, dt * 6);
            b.pitch = -0.18; // perked upright watching human!
            b.bank = 0;
          } else {
            b.state = 'perched';
            b.peckT -= dt;
            if (!b.isPier && b.peckT <= 0) {
              b.peckT = 1.6 + random() * 2.8;
              if (random() < 0.52 && b.hopT <= 0) {
                // Cute short foraging hop within ~1.25m of beach home spot!
                const hAng = random() * PI * 2;
                const hDist = 0.45 + random() * 0.72;
                const nx = b.homeX + cos(hAng) * hDist;
                const nz = b.homeZ + sin(hAng) * hDist;
                if (sandSurfaceY(b.o, nx, nz) > 0.16) {
                  b.hopSX = b.x; b.hopSZ = b.z;
                  b.hopEX = nx; b.hopEZ = nz;
                  b.hopT = 0.42;
                  b.yaw = atan2(nx - b.x, nz - b.z);
                }
              } else {
                b.yaw += (random() - 0.5) * 1.1;
              }
            }
            let hopArc = 0;
            if (b.hopT > 0) {
              b.hopT = max(0, b.hopT - dt);
              const u = 1 - b.hopT / 0.42;
              b.x = b.hopSX + (b.hopEX - b.hopSX) * u;
              b.z = b.hopSZ + (b.hopEZ - b.hopSZ) * u;
              hopArc = sin(u * PI) * 0.16;
            }
            const peck = !b.isPier && b.hopT <= 0 && b.peckT < 0.55 ? sin((b.peckT / 0.55) * PI) * 0.42 : 0;
            b.pitch = peck - hopArc * 1.1;
            b.bank = 0;
            if (!b.isPier) b.y = sandSurfaceY(b.o, b.x, b.z) + 0.22 + hopArc;
          }
          if (b.mixer && b.action) {
            // Settle wings smoothly when resting on ground/post
            b.animRate += ((b.hopT > 0 ? 0.55 : 0.08) - b.animRate) * min(1, dt * 6);
            b.action.timeScale = b.animRate;
            b.mixer.update(dt);
          } else {
            b.fallback.l.rotation.z = -0.35;
            b.fallback.r.rotation.z = 0.35;
          }
        } else if (b.state === 'flee') {
          b.stateT += dt;
          b.vy = max(0.6, b.vy - 1.4 * dt);
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          b.yaw = atan2(b.vx, b.vz);
          b.pitch = clamp(-b.vy * 0.07, -0.35, 0.2);
          b.bank = sin(b.stateT * 4) * 0.16;
          if (b.mixer && b.action) {
            b.animRate += (1.85 - b.animRate) * min(1, dt * 7);
            b.action.timeScale = b.animRate; // rapid panic wingbeats!
            b.mixer.update(dt);
          } else {
            const fl = sin(time * 16 + b.ph) * 0.72;
            b.fallback.l.rotation.z = fl;
            b.fallback.r.rotation.z = -fl;
          }
          if (b.stateT > 2.4 || b.y > b.homeY + b.circH) {
            b.state = 'circle';
            b.stateT = 0;
            b.circAng = atan2(b.z - b.homeZ, b.x - b.homeX);
          }
        } else if (b.state === 'circle') {
          b.stateT += dt;
          b.circAng += 0.42 * dt;
          const tgtX = b.homeX + cos(b.circAng) * b.circR;
          const tgtZ = b.homeZ + sin(b.circAng) * b.circR;
          const tgtY = b.homeY + b.circH + sin(time * 0.9 + b.ph) * 1.1;
          const dx = tgtX - b.x, dz = tgtZ - b.z, dy = tgtY - b.y;
          b.vx += (dx * 1.4 - b.vx) * min(1, dt * 3.0);
          b.vz += (dz * 1.4 - b.vz) * min(1, dt * 3.0);
          b.vy += (dy * 1.4 - b.vy) * min(1, dt * 2.5);
          b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
          const newYaw = atan2(b.vx, b.vz);
          const yawD = atan2(sin(newYaw - b.yaw), cos(newYaw - b.yaw));
          b.yaw = newYaw;
          b.pitch = clamp(-b.vy * 0.08, -0.25, 0.25);
          // Dynamic turn-rate bank angle instead of fixed roll!
          const wantBank = clamp(-yawD / max(0.01, dt) * 0.42, -0.52, 0.52);
          b.bank += (wantBank - b.bank) * min(1, dt * 5);
          if (b.mixer && b.action) {
            const tgtRate = sin(time * 0.6 + b.ph) > 0.3 ? 0.22 : 1.05;
            b.animRate += (tgtRate - b.animRate) * min(1, dt * 5);
            b.action.timeScale = b.animRate;
            b.mixer.update(dt);
          } else {
            const fl = sin(time * 7 + b.ph) * 0.45;
            b.fallback.l.rotation.z = fl; b.fallback.r.rotation.z = -fl;
          }
          // Return smoothly to land once the coast is clear!
          const homeThreatD = hypot(b.homeX - tx, b.homeZ - tz);
          if (b.stateT > 5.5 && homeThreatD > alertR + 3.5) {
            b.state = 'return';
            b.stateT = 0;
          }
        } else if (b.state === 'return') {
          const dx = b.homeX - b.x, dy = b.homeY - b.y, dz = b.homeZ - b.z;
          const dist = hypot(dx, dy, dz);
          if (dist < 0.45) {
            b.x = b.homeX; b.y = b.homeY; b.z = b.homeZ;
            b.vx = b.vy = b.vz = 0; b.pitch = 0; b.bank = 0;
            b.state = 'perched';
          } else {
            const sp = clamp(dist * 1.1, 2.5, 7.5);
            b.vx += ((dx / dist) * sp - b.vx) * min(1, dt * 3.5);
            b.vy += ((dy / dist) * sp - b.vy) * min(1, dt * 3.5);
            b.vz += ((dz / dist) * sp - b.vz) * min(1, dt * 3.5);
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
            b.yaw = atan2(b.vx, b.vz);
            b.pitch = clamp(-b.vy * 0.08, -0.2, 0.28);
            b.bank *= 0.92;
            if (b.mixer && b.action) {
              const tgtRate = dist < 3.5 ? 1.55 : 0.75; // braking wingbeats before touchdown!
              b.animRate += (tgtRate - b.animRate) * min(1, dt * 5);
              b.action.timeScale = b.animRate;
              b.mixer.update(dt);
            }
          }
        }

        b.root.position.set(b.x, b.y, b.z);
        b.root.rotation.set(b.pitch, b.yaw, b.bank, 'YXZ');
        if (b.shadowBlob) {
          const gY = b.isPier ? (b.homeY - 0.195) : sandSurfaceY(b.o, b.x, b.z) + 0.025;
          const alt = max(0, b.y - 0.20 - gY);
          const showS = alt < 7.5 && (!b.isPier || hypot(b.x - b.homeX, b.z - b.homeZ) < 0.7);
          b.shadowBlob.visible = showS;
          if (showS) {
            const baseS = b.kind === 'wader' ? 0.74 : 0.58;
            b.shadowBlob.position.set(b.x, gY, b.z);
            b.shadowBlob.scale.setScalar(baseS * (1 - alt / 8.5));
          }
        }
      }
    },
  };
}
