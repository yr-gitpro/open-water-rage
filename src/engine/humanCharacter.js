import * as THREE from 'three';

const T = THREE;
const { sin, cos, atan2, hypot, min, max, abs, sqrt, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / max(1e-5, b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Reusable scratch math objects (zero per-frame GC allocations)
const _vA = new T.Vector3();
const _vB = new T.Vector3();
const _vC = new T.Vector3();
const _vD = new T.Vector3();
const _vE = new T.Vector3();
const _vF = new T.Vector3();
const _vG = new T.Vector3();
const _qA = new T.Quaternion();
const _qB = new T.Quaternion();
const _qP = new T.Quaternion();
const _eu = new T.Euler(0, 0, 0, 'YXZ');
const _jqBuf = [];

/**
 * Ensures lightweight biomechanical locomotion, climb, step-up & water-exit state exists.
 * Zero extra hair/collar/cloth meshes or shader overrides — keeps original character visuals intact.
 */
export function ensureHumanRigState(m) {
  if (!m) return null;
  if (!m.humanRig) {
    m.humanRig = {
      // Weighted GTA IV / RDR2 locomotion & environmental awareness
      strollMode: false,
      prevSpd: 0,
      accelLean: 0,
      brakeRecoil: 0,
      gazeYaw: 0,
      gazePitch: 0,
      wallHandL: 0,
      wallHandR: 0,
      wallPosL: new T.Vector3(),
      wallPosR: new T.Vector3(),
      windShieldAmt: 0,
      pelvisDrop: 0,

      // Smooth auto step-up physics (shop thresholds, stone curbs, doorsteps, low rocks)
      stepUpAmt: 0,
      stepUpTimer: 0,
      stepUpLead: 1,

      // Jump feel (coyote time, input buffer, drop height tracking)
      coyoteT: 0,
      jumpBufT: 0,
      spWasDown: false,
      peakY: 0,

      // Interactive 3D ledge climbing / mantling state machine
      climb: {
        active: false,
        kind: 'mantle', // 'mantle' (0.42–0.96m) | 'climb' (0.96–1.82m)
        t: 0,
        dur: 0.56,
        stepFlag: 0,
        startX: 0, startY: 0, startZ: 0, startYaw: 0,
        ledgeX: 0, ledgeY: 0, ledgeZ: 0,
        endX: 0, endY: 0, endZ: 0,
        yaw: 0,
        surf: 'stone',
      },

      // Deep-water swimming & rising shoreline water-exit climb/scramble
      swimBlend: 0,
      waterExitAmt: 0,
      maxRecentWD: 0,
      prevWD: 0,
      swimPh: 0,
      scramblePh: 0,
    };
  }
  return m.humanRig;
}

/**
 * Resets transient climb/step/jump/water states cleanly (on enterFoot / exitFoot / crash).
 */
export function resetHumanMotionState(m) {
  const rig = ensureHumanRigState(m);
  if (!rig) return;
  rig.climb.active = false;
  rig.climb.t = 0;
  rig.climb.stepFlag = 0;
  rig.stepUpAmt = 0;
  rig.stepUpTimer = 0;
  rig.coyoteT = 0;
  rig.jumpBufT = 0;
  rig.spWasDown = false;
  rig.brakeRecoil = 0;
  rig.accelLean = 0;
  rig.swimBlend = 0;
  rig.waterExitAmt = 0;
  rig.maxRecentWD = 0;
  rig.prevWD = 0;
  rig.pelvisDrop = 0;
}

/**
 * Queries 3D height-aware support height at (x, z) including terrain, decks, and all standable objects
 * (stone benches/chairs, café chairs & tables, beach loungers, bar stools, crates, barrels, boulders,
 * counters, bonfire benches, lighthouse plinths, doorsteps).
 */
export function querySupportSurface(o, x, z, refY, maxStepUp, baseGroundFn, baseSurfFn, waterDepth = 0) {
  let bestY = baseGroundFn(o, x, z);
  let bestSurf = baseSurfFn ? baseSurfFn(o, x, z, waterDepth) : 'sand';
  let onObject = false;

  if (!o || !o.surfaces) {
    return { y: bestY, surf: bestSurf, onObject };
  }

  const ceiling = refY + maxStepUp;
  for (let i = 0; i < o.surfaces.length; i++) {
    const sf = o.surfaces[i];
    if (sf.topY > ceiling || sf.topY <= bestY - 0.01) continue;

    let inside = false;
    let effTop = sf.topY;
    if (sf.t === 'c') {
      const dx = x - sf.x;
      const dz = z - sf.z;
      const effR = sf.r + 0.14;
      if (dx * dx + dz * dz <= effR * effR) {
        inside = true;
        if (sf.dome) {
          const r2 = (dx * dx + dz * dz) / max(0.01, effR * effR);
          effTop = sf.baseY + (sf.topY - sf.baseY) * sqrt(max(0, 1 - min(1, r2) * 0.85));
        }
      }
    } else if (sf.t === 'obb') {
      const dx = x - sf.x;
      const dz = z - sf.z;
      const rx = sf.uz, rz = -sf.ux;
      const lx = dx * rx + dz * rz;
      const lz = dx * sf.ux + dz * sf.uz;
      if (abs(lx) <= sf.hw + 0.12 && abs(lz) <= sf.hd + 0.12) {
        inside = true;
        if (sf.dome) {
          const fx = lx / max(0.05, sf.hw + 0.12);
          const fz = lz / max(0.05, sf.hd + 0.12);
          const r2 = fx * fx + fz * fz;
          effTop = sf.baseY + (sf.topY - sf.baseY) * sqrt(max(0, 1 - min(1, r2) * 0.85));
        }
      }
    }

    if (inside && effTop > bestY) {
      bestY = effTop;
      bestSurf = sf.surf || 'stone';
      onObject = true;
    }
  }

  return { y: bestY, surf: bestSurf, onObject };
}

function isTopBlocked(o, px, pz, topY) {
  if (!o || !o.cols) return false;
  const rad = 0.32;
  for (let i = 0; i < o.cols.length; i++) {
    const c = o.cols[i];
    if (c.topY !== undefined && Number.isFinite(c.topY) && topY >= c.topY - 0.22) continue;
    if (c.t === 'obb') {
      const dx = px - c.x, dz = pz - c.z;
      const rx = c.uz, rz = -c.ux;
      const lx = dx * rx + dz * rz, lz = dx * c.ux + dz * c.uz;
      const cx = clamp(lx, -c.hw, c.hw), cz = clamp(lz, -c.hd, c.hd);
      const px2 = lx - cx, pz2 = lz - cz;
      if (px2 * px2 + pz2 * pz2 < rad * rad) return true;
    } else {
      const dx = px - c.x, dz = pz - c.z;
      const mr = (c.r || 0.5) + rad;
      if (dx * dx + dz * dz < mr * mr) return true;
    }
  }
  return false;
}

/**
 * 3D Ledge / Obstacle Climb & Mantle Detector.
 * Probes ahead for climbable props (stone chairs, café chairs/tables, loungers, crates, barrels,
 * boulders, counters, lighthouse plinths) as well as raised decks (pier edge from water, boardwalk edge).
 */
export function detectClimbableLedge(o, footPos, footYaw, dirX, dirZ, baseGroundFn, waveFn, minDelta = 0.42, maxDelta = 1.82) {
  if (!o) return null;
  const dLen = hypot(dirX, dirZ);
  const fx = dLen > 0.05 ? dirX / dLen : sin(footYaw);
  const fz = dLen > 0.05 ? dirZ / dLen : cos(footYaw);

  const curY = footPos.y;
  let best = null;
  let bestScore = 1e9;

  const consider = (dist, lx, lz, topY, endX, endZ, surf) => {
    const delta = topY - curY;
    if (delta < minDelta || delta > maxDelta) return;
    if (isTopBlocked(o, endX, endZ, topY)) return;
    const score = dist + abs(delta - 0.85) * 0.25;
    if (score < bestScore) {
      bestScore = score;
      const yaw = atan2(endX - footPos.x, endZ - footPos.z);
      const isHigh = delta > 0.96;
      best = {
        kind: isHigh ? 'climb' : 'mantle',
        dur: isHigh ? clamp(0.76 + (delta - 0.96) * 0.22, 0.76, 0.98) : clamp(0.46 + (delta - 0.42) * 0.22, 0.46, 0.62),
        ledgeX: lx, ledgeY: topY, ledgeZ: lz,
        endX, endY: topY, endZ,
        yaw, delta,
        surf: surf || 'stone',
      };
    }
  };

  if (o.surfaces) {
    for (let i = 0; i < o.surfaces.length; i++) {
      const sf = o.surfaces[i];
      if (sf.climbable === false) continue;
      const delta = sf.topY - curY;
      if (delta < minDelta || delta > maxDelta) continue;

      if (sf.t === 'c') {
        const dx = sf.x - footPos.x, dz = sf.z - footPos.z;
        const centerDist = hypot(dx, dz);
        const edgeDist = centerDist - sf.r;
        if (edgeDist < -0.15 || edgeDist > 1.08) continue;
        const dot = (dx * fx + dz * fz) / max(1e-4, centerDist);
        if (dot < 0.42) continue;
        const nx = dx / max(1e-4, centerDist), nz = dz / max(1e-4, centerDist);
        const lx = sf.x - nx * sf.r, lz = sf.z - nz * sf.r;
        const inset = min(sf.r * 0.85, 0.44);
        consider(max(0, edgeDist), lx, lz, sf.topY, sf.x - nx * max(0, sf.r - inset), sf.z - nz * max(0, sf.r - inset), sf.surf);
      } else if (sf.t === 'obb') {
        const dx = footPos.x - sf.x, dz = footPos.z - sf.z;
        const rx = sf.uz, rz = -sf.ux;
        const lxLocal = dx * rx + dz * rz, lzLocal = dx * sf.ux + dz * sf.uz;
        const cx = clamp(lxLocal, -sf.hw, sf.hw), cz = clamp(lzLocal, -sf.hd, sf.hd);
        const edgeDist = hypot(lxLocal - cx, lzLocal - cz);
        if (edgeDist < 0.02 || edgeDist > 1.08) continue;
        const wx = sf.x + cx * rx + cz * sf.ux, wz = sf.z + cx * rz + cz * sf.uz;
        const toX = wx - footPos.x, toZ = wz - footPos.z, toL = hypot(toX, toZ);
        if ((toX * fx + toZ * fz) / max(1e-4, toL) < 0.42) continue;
        const inX = toX / max(1e-4, toL), inZ = toZ / max(1e-4, toL);
        const stepIn = min(0.46, min(sf.hw, sf.hd) * 0.85 + 0.16);
        consider(edgeDist, wx, wz, sf.topY, wx + inX * stepIn, wz + inZ * stepIn, sf.surf);
      }
    }
  }

  // Probe elevated decks & terrain banks (climbing out of water onto pier, or beach onto boardwalk)
  for (const probeD of [0.46, 0.72, 0.98]) {
    const px = footPos.x + fx * probeD, pz = footPos.z + fz * probeD;
    const gAhead = baseGroundFn(o, px, pz);
    const delta = gAhead - curY;
    if (delta >= minDelta && delta <= maxDelta) {
      const gNear = baseGroundFn(o, footPos.x + fx * 0.18, footPos.z + fz * 0.18);
      if (gAhead - gNear >= 0.34) {
        const lx = footPos.x + fx * max(0.28, probeD - 0.16);
        const lz = footPos.z + fz * max(0.28, probeD - 0.16);
        const endX = footPos.x + fx * (probeD + 0.34);
        const endZ = footPos.z + fz * (probeD + 0.34);
        const gEnd = baseGroundFn(o, endX, endZ);
        if (abs(gEnd - gAhead) < 0.35) {
          let surf = 'stone';
          if (o.deckRects) {
            for (const r of o.deckRects) {
              const rdx = endX - r.ox, rdz = endZ - r.oz;
              const f = rdx * r.ux + rdz * r.uz, s = rdx * r.tx + rdz * r.tz;
              if (f >= r.f0 && f <= r.f1 && s >= r.s0 && s <= r.s1) { surf = r.surf || 'wood'; break; }
            }
          }
          consider(probeD, lx, lz, max(gAhead, gEnd), endX, endZ, surf);
        }
      }
    }
  }

  return best;
}

export function startClimbLedge(m, ledge, footPos, footYaw) {
  const rig = ensureHumanRigState(m);
  if (!rig || !ledge) return false;
  const c = rig.climb;
  c.active = true; c.kind = ledge.kind; c.t = 0; c.dur = ledge.dur; c.stepFlag = 0;
  c.startX = footPos.x; c.startY = footPos.y; c.startZ = footPos.z; c.startYaw = footYaw;
  c.ledgeX = ledge.ledgeX; c.ledgeY = ledge.ledgeY; c.ledgeZ = ledge.ledgeZ;
  c.endX = ledge.endX; c.endY = ledge.endY; c.endZ = ledge.endZ;
  c.yaw = ledge.yaw; c.surf = ledge.surf;
  return true;
}

/**
 * Advances active Climb / Mantle physics & full-body pose + 2-Bone Hand IK locked onto the exact lip.
 */
export function stepClimbMotion(m, dt, footPos, walker, procWalker, _wbRot, _ikArm, footstepSound) {
  const rig = ensureHumanRigState(m);
  const c = rig.climb;
  if (!c.active) return { done: true, yaw: walker.rotation.y };

  c.t = min(1, c.t + dt / max(0.25, c.dur));
  const t = c.t;
  const yawDiff = atan2(sin(c.yaw - c.startYaw), cos(c.yaw - c.startYaw));
  const curYaw = c.startYaw + yawDiff * smoothstep(0, 0.28, t);
  const fwX = sin(curYaw), fwZ = cos(curYaw);
  const lfX = cos(curYaw), lfZ = -sin(curYaw);

  let px, py, pz;
  if (c.kind === 'mantle') {
    const upU = smoothstep(0.08, 0.78, t);
    const fwdU = smoothstep(0.22, 0.94, t);
    px = c.startX + (c.endX - c.startX) * fwdU;
    pz = c.startZ + (c.endZ - c.startZ) * fwdU;
    py = c.startY + (c.endY - c.startY) * upU + sin(t * PI) * 0.05;
    if (c.stepFlag === 0 && t >= 0.14) { c.stepFlag = 1; if (footstepSound) footstepSound(c.surf, 0.65, false); }
    if (c.stepFlag === 1 && t >= 0.64) { c.stepFlag = 2; if (footstepSound) footstepSound(c.surf, 0.88, false); }
  } else {
    // Keep climber cleanly outside the vertical pier/wall face while grabbing & pulling up,
    // clearing deck height BEFORE stepping/vaulting forward so knees never clip into timber beams!
    const hangX = c.ledgeX - fwX * 0.56, hangZ = c.ledgeZ - fwZ * 0.56;
    const hangY = max(c.startY, c.ledgeY - 1.32);
    const clearY = c.ledgeY + 0.04;
    if (t < 0.28) {
      const u = smoothstep(0, 0.28, t);
      px = c.startX + (hangX - c.startX) * u;
      pz = c.startZ + (hangZ - c.startZ) * u;
      py = c.startY + (hangY - c.startY) * u;
    } else if (t < 0.64) {
      const u = smoothstep(0.28, 0.64, t);
      px = hangX;
      pz = hangZ;
      py = hangY + (clearY - hangY) * u;
    } else {
      const u = smoothstep(0.64, 0.98, t);
      px = hangX + (c.endX - hangX) * u;
      pz = hangZ + (c.endZ - hangZ) * u;
      py = clearY + (c.endY - clearY) * u;
    }
    if (c.stepFlag === 0 && t >= 0.16) { c.stepFlag = 1; if (footstepSound) footstepSound(c.surf, 0.72, false); }
    if (c.stepFlag === 1 && t >= 0.66) { c.stepFlag = 2; if (footstepSound) footstepSound(c.surf, 0.80, false); }
    if (c.stepFlag === 2 && t >= 0.90) { c.stepFlag = 3; if (footstepSound) footstepSound(c.surf, 0.92, false); }
  }

  footPos.set(px, py, pz);
  walker.position.copy(footPos);
  walker.rotation.set(0, curYaw, 0);

  if (m && m.isGLB && m.standBones && m.standParentInv) {
    const b = m.bones;
    if (m.tHipsRestLocal && b.hips) b.hips.position.copy(m.tHipsRestLocal);
    for (let i = 0; i < m.standBones.length; i++) m.standBones[i].quaternion.copy(m.standQuats[i]);
    m.g.position.set(0, 0, 0);
    m.g.rotation.set(0, 0, 0);

    let hipP = 0, spP = 0, spY = 0, hdP = 0;
    let upLP = 0, loLP = 0, ftLP = 0, upRP = 0, loRP = 0, ftRP = 0, handLock = 0;

    if (c.kind === 'mantle') {
      const peak = sin(t * PI);
      const liftR = sin(smoothstep(0.05, 0.78, t) * PI);
      const liftL = sin(smoothstep(0.32, 0.96, t) * PI);
      hipP = 0.24 * peak; spP = 0.42 * peak; spY = -0.14 * liftR + 0.08 * liftL; hdP = -0.26 * peak;
      upRP = -1.05 * liftR - 0.18 * peak; loRP = 1.48 * liftR + 0.24 * peak; ftRP = -0.22 * liftR;
      upLP = 0.18 * (1 - t) - 0.78 * liftL; loLP = 0.32 * (1 - t) + 1.18 * liftL; ftLP = 0.24 * (1 - t) - 0.18 * liftL;
      handLock = smoothstep(0.04, 0.18, t) * (1 - smoothstep(0.58, 0.84, t));
    } else {
      const kneeHook = sin(smoothstep(0.45, 0.92, t) * PI);
      const trailUp = sin(smoothstep(0.62, 0.98, t) * PI);
      const brace = smoothstep(0.05, 0.25, t) * (1 - smoothstep(0.42, 0.62, t));
      hipP = 0.12 * brace + 0.34 * kneeHook; spP = 0.18 * brace + 0.54 * kneeHook;
      spY = -0.16 * kneeHook; hdP = -0.34 * brace - 0.22 * kneeHook;
      upRP = -0.52 * brace - 1.22 * kneeHook; loRP = 0.85 * brace + 1.62 * kneeHook; ftRP = 0.28 * brace - 0.25 * kneeHook;
      upLP = -0.25 * brace - 0.86 * trailUp;  loLP = 0.55 * brace + 1.25 * trailUp;  ftLP = 0.34 * brace - 0.16 * trailUp;
      handLock = smoothstep(0.04, 0.18, t) * (1 - smoothstep(0.76, 0.94, t));
    }

    _wbRot(m, b.hips, hipP, 0, 0);
    if (b.sp0 && b.sp1 && b.sp2) {
      _wbRot(m, b.sp0, spP * 0.34, spY * 0.34, 0);
      _wbRot(m, b.sp1, spP * 0.36, spY * 0.36, 0);
      _wbRot(m, b.sp2, spP * 0.30, spY * 0.30, 0);
    } else if (b.sp) _wbRot(m, b.sp, spP, spY, 0);
    if (b.neck) _wbRot(m, b.neck, hdP * 0.42, 0, 0);
    if (b.hd) _wbRot(m, b.hd, hdP * 0.58, 0, 0);
    _wbRot(m, b.upL, upLP, 0, 0.05); _wbRot(m, b.upR, upRP, 0, -0.05);
    _wbRot(m, b.loL, loLP, 0, 0);    _wbRot(m, b.loR, loRP, 0, 0);
    _wbRot(m, b.ftL, ftLP, 0, 0);    _wbRot(m, b.ftR, ftRP, 0, 0);

    const armReach = c.kind === 'climb' ? -1.45 * (1 - smoothstep(0.55, 0.92, t)) : -0.75 * sin(t * PI);
    _wbRot(m, b.armL, armReach, 0, 0.18); _wbRot(m, b.armR, armReach, 0, -0.18);
    _wbRot(m, b.foreL, -0.45 * sin(t * PI), 0, 0); _wbRot(m, b.foreR, -0.45 * sin(t * PI), 0, 0);
    walker.updateMatrixWorld(true);

    if (handLock > 0.05 && b.armL && b.foreL && b.handL && b.armR && b.foreR && b.handR) {
      const lipDepth = c.kind === 'climb' ? 0.08 : 0.14;
      const lipY = c.ledgeY + 0.03;

      b.handL.getWorldPosition(_vA);
      _vB.set(c.ledgeX + fwX * lipDepth + lfX * 0.24, lipY, c.ledgeZ + fwZ * lipDepth + lfZ * 0.24);
      _vC.lerpVectors(_vA, _vB, handLock);
      _vD.set(lfX * 0.72 - fwX * 0.28, -0.58, lfZ * 0.72 - fwZ * 0.28);
      _ikArm(b.armL, b.foreL, b.handL, _vC, _vD);

      b.handR.getWorldPosition(_vA);
      _vB.set(c.ledgeX + fwX * lipDepth - lfX * 0.24, lipY, c.ledgeZ + fwZ * lipDepth - lfZ * 0.24);
      _vC.lerpVectors(_vA, _vB, handLock);
      _vD.set(-lfX * 0.72 - fwX * 0.28, -0.58, -lfZ * 0.72 - fwZ * 0.28);
      _ikArm(b.armR, b.foreR, b.handR, _vC, _vD);
      walker.updateMatrixWorld(true);
    }
  } else if (procWalker && procWalker.visible) {
    const u = procWalker.userData, p = sin(t * PI);
    procWalker.rotation.x = 0.35 * p;
    u.legR.rotation.x = -0.95 * p;
    u.legL.rotation.x = 0.25 * (1 - t) - 0.65 * sin(smoothstep(0.35, 0.95, t) * PI);
    u.armL.rotation.x = -1.35 * p; u.armR.rotation.x = -1.35 * p;
  }

  if (t >= 1) { c.active = false; c.t = 0; return { done: true, yaw: c.yaw }; }
  return { done: false, yaw: curYaw };
}

/**
 * Biomechanical 5-Phase Human Jump Solver (Standing Countermovement vs. Running Stride Leap).
 */
export function applyBiomechanicalJumpPose(m, dt, jump, footAir, footVy, procWalker, _wbRot, groundFeetCb) {
  if (jump.state === 'none' && !footAir) return 0;

  let blend = 0, pelvisY = 0, hipP = 0, hipY = 0, hipR = 0, spP = 0, spY = 0, hdP = 0;
  let upLP = 0, upLZ = 0.02, loLP = 0, ftLP = 0, upRP = 0, upRZ = -0.02, loRP = 0, ftRP = 0;
  let armLP = 0, armLZ = 0.06, foreLP = 0, armRP = 0, armRZ = -0.06, foreRP = 0, shLP = 0, shRP = 0;
  const ra = jump.runAmt, ls = jump.leadSign, standF = 1 - ra;

  if (jump.state === 'windup') {
    const dur = jump.windupDur || (ra > 0.25 ? 0.068 : 0.132);
    const u = clamp(jump.t / dur, 0, 1), w = sin(u * PI * 0.74);
    blend = clamp(u * 3.0, 0, 1);
    pelvisY = -(0.145 * standF + 0.075 * ra) * w;
    hipP = (0.20 * standF + 0.12 * ra) * w;
    spP = (0.34 * standF + 0.22 * ra) * w;
    hdP = -(0.28 * standF + 0.14 * ra) * w;
    const stag = 0.28 * ra * ls * w;
    upLP = -(0.64 * standF + 0.36 * ra) * w - stag;
    loLP = (0.98 * standF + 0.56 * ra) * w + max(0, stag * 1.1);
    ftLP = -(0.32 * standF + 0.18 * ra) * w;
    upRP = -(0.64 * standF + 0.36 * ra) * w + stag;
    loRP = (0.98 * standF + 0.56 * ra) * w + max(0, -stag * 1.1);
    ftRP = -(0.32 * standF + 0.18 * ra) * w;
    upLZ = 0.06 * w; upRZ = -0.06 * w;
    armLP = (0.82 * standF + (ls > 0 ? 0.42 : -0.46) * ra) * w;
    armRP = (0.82 * standF + (ls > 0 ? -0.46 : 0.42) * ra) * w;
    armLZ = (0.14 * standF + 0.10 * ra) * w; armRZ = -(0.14 * standF + 0.10 * ra) * w;
    foreLP = -(0.46 * standF + 0.65 * ra) * w; foreRP = -(0.46 * standF + 0.65 * ra) * w;
    shLP = 0.14 * standF * w; shRP = 0.14 * standF * w;
  } else if (jump.state === 'air' || footAir) {
    blend = 1;
    const vn = clamp(footVy / max(3.6, jump.peakVy || 5.8), -1.25, 1.15);
    const takeW = smoothstep(0.18, 0.84, vn);
    const descW = smoothstep(-0.10, -0.78, vn);
    const apexW = clamp(1 - takeW - descW, 0, 1);

    const tHipP = -0.06 * standF + 0.08 * ra, tSpP = -0.10 * standF + 0.14 * ra, tHdP = 0.04;
    const tHipY = ra * ls * -0.20, tSpY = ra * ls * 0.28;
    const tUpL = standF * -0.08 + ra * (ls > 0 ? -0.92 : 0.44), tLoL = standF * 0.12 + ra * (ls > 0 ? 1.15 : 0.18), tFtL = standF * 0.48 + ra * (ls > 0 ? -0.14 : 0.52);
    const tUpR = standF * -0.08 + ra * (ls > 0 ? 0.44 : -0.92), tLoR = standF * 0.12 + ra * (ls > 0 ? 0.18 : 1.15), tFtR = standF * 0.48 + ra * (ls > 0 ? 0.52 : -0.14);
    const tArmL = standF * -1.38 + ra * (ls > 0 ? 0.46 : -1.24), tArmR = standF * -1.38 + ra * (ls > 0 ? -1.24 : 0.46);
    const tForeL = standF * -0.36 + ra * (ls > 0 ? -0.62 : -0.88), tForeR = standF * -0.36 + ra * (ls > 0 ? -0.88 : -0.62);

    const aHipP = 0.08, aSpP = 0.14, aHdP = 0.18;
    const aUpL = -0.64 - ra * ls * 0.18, aLoL = 1.12 + ra * ls * 0.14, aFtL = 0.12;
    const aUpR = -0.58 + ra * ls * 0.18, aLoR = 1.04 - ra * ls * 0.14, aFtR = 0.12;
    const aArmL = -0.34, aArmR = -0.34, aForeL = -0.56, aForeR = -0.56;

    const dHipP = 0.05, dSpP = 0.16, dHdP = 0.22;
    const dUpL = -0.34 - ra * ls * 0.14, dLoL = 0.34, dFtL = 0.24;
    const dUpR = -0.24 + ra * ls * 0.14, dLoR = 0.28, dFtR = 0.24;
    const dArmL = 0.14, dArmR = 0.14, dForeL = -0.38, dForeR = -0.38;

    hipP = tHipP * takeW + aHipP * apexW + dHipP * descW; hipY = tHipY * takeW;
    spP = tSpP * takeW + aSpP * apexW + dSpP * descW; spY = tSpY * takeW;
    hdP = tHdP * takeW + aHdP * apexW + dHdP * descW;
    upLP = tUpL * takeW + aUpL * apexW + dUpL * descW; loLP = tLoL * takeW + aLoL * apexW + dLoL * descW; ftLP = tFtL * takeW + aFtL * apexW + dFtL * descW;
    upRP = tUpR * takeW + aUpR * apexW + dUpR * descW; loRP = tLoR * takeW + aLoR * apexW + dLoR * descW; ftRP = tFtR * takeW + aFtR * apexW + dFtR * descW;
    upLZ = 0.04 + 0.05 * apexW; upRZ = -(0.04 + 0.05 * apexW);
    armLP = tArmL * takeW + aArmL * apexW + dArmL * descW; armRP = tArmR * takeW + aArmR * apexW + dArmR * descW;
    armLZ = 0.14 * takeW + 0.36 * apexW + 0.48 * descW; armRZ = -(0.14 * takeW + 0.36 * apexW + 0.48 * descW);
    foreLP = tForeL * takeW + aForeL * apexW + dForeL * descW; foreRP = tForeR * takeW + aForeR * apexW + dForeR * descW;
    shLP = -0.20 * takeW; shRP = -0.20 * takeW;
  } else if (jump.state === 'land') {
    const landDur = jump.landDur || 0.25;
    const u = clamp(jump.landT / landDur, 0, 1);
    const cush = sin(min(1, u / 0.26) * PI * 0.5) * (1 - smoothstep(0.20, 1, u)) * jump.landAmt;
    blend = clamp(1 - smoothstep(0.32, 1, u), 0, 1);
    pelvisY = -0.16 * cush; hipP = 0.18 * cush; spP = 0.34 * cush; hdP = -0.24 * cush;
    const stag = 0.18 * ra * ls * cush;
    upLP = -0.68 * cush - stag; loLP = 1.04 * cush; ftLP = -0.32 * cush;
    upRP = -0.68 * cush + stag; loRP = 1.04 * cush; ftRP = -0.32 * cush;
    upLZ = 0.07 * cush; upRZ = -0.07 * cush;
    armLP = -0.52 * cush; armRP = -0.52 * cush; armLZ = 0.36 * cush; armRZ = -0.36 * cush;
    foreLP = -0.56 * cush; foreRP = -0.56 * cush;
  }

  if (blend <= 0.005) return 0;

  if (m && m.isGLB && m.standBones && m.standParentInv) {
    const b = m.bones, N = m.standBones.length;
    while (_jqBuf.length < N) _jqBuf.push(new T.Quaternion());
    for (let i = 0; i < N; i++) _jqBuf[i].copy(m.standBones[i].quaternion);
    if (m.tHipsRestLocal && b.hips) b.hips.position.copy(m.tHipsRestLocal);
    for (let i = 0; i < N; i++) m.standBones[i].quaternion.copy(m.standQuats[i]);

    _wbRot(m, b.hips, hipP, hipY, hipR);
    if (b.sp0 && b.sp1 && b.sp2) {
      _wbRot(m, b.sp0, spP * 0.34, spY * 0.34, 0);
      _wbRot(m, b.sp1, spP * 0.36, spY * 0.36, 0);
      _wbRot(m, b.sp2, spP * 0.30, spY * 0.30, 0);
    } else if (b.sp) _wbRot(m, b.sp, spP, spY, 0);
    if (b.neck) _wbRot(m, b.neck, hdP * 0.42, 0, 0);
    if (b.hd) _wbRot(m, b.hd, hdP * 0.58, 0, 0);
    if (b.shL) _wbRot(m, b.shL, shLP, 0, 0);
    if (b.shR) _wbRot(m, b.shR, shRP, 0, 0);
    _wbRot(m, b.upL, upLP, 0, upLZ); _wbRot(m, b.upR, upRP, 0, upRZ);
    _wbRot(m, b.loL, loLP, 0, 0);    _wbRot(m, b.loR, loRP, 0, 0);
    _wbRot(m, b.ftL, ftLP, 0, 0);    _wbRot(m, b.ftR, ftRP, 0, 0);
    _wbRot(m, b.armL, armLP, 0, armLZ); _wbRot(m, b.armR, armRP, 0, armRZ);
    _wbRot(m, b.foreL, foreLP, 0, 0);   _wbRot(m, b.foreR, foreRP, 0, 0);

    if (blend < 0.995) {
      for (let i = 0; i < N; i++) {
        _qB.copy(m.standBones[i].quaternion);
        m.standBones[i].quaternion.copy(_jqBuf[i]).slerp(_qB, blend);
      }
    }
    if (!footAir && groundFeetCb) groundFeetCb();
    else { m.footLift = 0; m.g.position.y = 0; }
  } else if (procWalker && procWalker.visible) {
    const u = procWalker.userData;
    procWalker.position.set(0, pelvisY, 0);
    procWalker.rotation.x = spP * 0.75;
    u.legL.rotation.x = upLP; u.legR.rotation.x = upRP;
    u.armL.rotation.x = armLP; u.armR.rotation.x = armRP;
  }
  return blend;
}

/**
 * True 2-Bone Analytical Leg IK + Downhill Pelvis Drop + Ankle Slope/Step Alignment.
 */
export function solveBipedFootIK(m, dt, walker, footIsle, footPos, footYaw, supportFn, waveFn, _aimBoneFn) {
  if (!m || !m.isGLB || !m.bones) return;
  const b = m.bones;
  if (!b.upL || !b.loL || !b.ftL || !b.upR || !b.loR || !b.ftR) return;

  m.g.position.y = 0;
  walker.updateMatrixWorld(true);

  const soleH = m.soleH || 0.105;
  const fwX = sin(footYaw), fwZ = cos(footYaw);
  const lfX = cos(footYaw), lfZ = -sin(footYaw);

  const sampleSurf = (x, z) => {
    if (!footIsle) return { y: footPos.y, surf: 'sand' };
    const sup = supportFn(footIsle, x, z, footPos.y, 0.36);
    const raw = max(sup.y, waveFn(x, z) - 1.12);
    return { y: clamp(raw, footPos.y - 0.44, footPos.y + 0.36), surf: sup.surf };
  };

  b.ftL.getWorldPosition(_vA);
  b.ftR.getWorldPosition(_vB);
  const sL = sampleSurf(_vA.x, _vA.z), sR = sampleSurf(_vB.x, _vB.z);
  const targetL = sL.y + soleH + (sL.surf === 'sand' ? -0.018 : 0.004);
  const targetR = sR.y + soleH + (sR.surf === 'sand' ? -0.018 : 0.004);

  const wantPelvisY = clamp(min(targetL - _vA.y, targetR - _vB.y), -0.25, 0.25);
  const rig = ensureHumanRigState(m);
  const prevDrop = rig.pelvisDrop || 0;
  const newDrop = prevDrop + (wantPelvisY - prevDrop) * min(1, (dt || 0.016) * (wantPelvisY > prevDrop ? 24 : 15));
  rig.pelvisDrop = newDrop;
  m.footLift = newDrop;
  m.g.position.y = newDrop;
  walker.updateMatrixWorld(true);

  const legs = [[b.upL, b.loL, b.ftL, targetL, 1], [b.upR, b.loR, b.ftR, targetR, -1]];
  for (let i = 0; i < 2; i++) {
    const [hip, knee, foot, tgtY, leftSign] = legs[i];
    hip.getWorldPosition(_vC); knee.getWorldPosition(_vD); foot.getWorldPosition(_vE);
    const pen = tgtY - _vE.y;
    if (pen <= -0.10) continue;

    const blend = clamp((pen + 0.10) / 0.12, 0, 1);
    const L1 = _vC.distanceTo(_vD), L2 = _vD.distanceTo(_vE);
    if (L1 < 0.05 || L2 < 0.05) continue;

    _vF.set(_vE.x, _vE.y + max(0, pen) * blend, _vE.z);
    _vG.subVectors(_vF, _vC);
    const rawD = _vG.length();
    if (rawD < 1e-4) continue;
    const d = clamp(rawD, abs(L1 - L2) + 0.025, L1 + L2 - 0.008);
    _vG.divideScalar(rawD);

    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = sqrt(max(0, L1 * L1 - a * a));
    const pole = _vA.set(fwX + lfX * leftSign * 0.14, 0.08, fwZ + lfZ * leftSign * 0.14);
    pole.addScaledVector(_vG, -pole.dot(_vG));
    if (pole.lengthSq() < 1e-5) pole.set(fwX, 0, fwZ);
    pole.normalize();

    const newKnee = _vB.copy(_vC).addScaledVector(_vG, a).addScaledVector(pole, h);
    if (pen > 0.002) {
      _aimBoneFn(hip, knee, _vD.subVectors(newKnee, _vC));
      _aimBoneFn(knee, foot, _vE.subVectors(_vF, newKnee));
    }

    const eps = 0.16;
    const hFwd = sampleSurf(_vF.x + fwX * eps, _vF.z + fwZ * eps).y;
    const hBck = sampleSurf(_vF.x - fwX * eps, _vF.z - fwZ * eps).y;
    const hLft = sampleSurf(_vF.x + lfX * eps, _vF.z + lfZ * eps).y;
    const hRgt = sampleSurf(_vF.x - lfX * eps, _vF.z - lfZ * eps).y;
    const slopePitch = clamp(atan2(hFwd - hBck, eps * 2), -0.44, 0.44) * blend;
    const slopeRoll = clamp(atan2(hRgt - hLft, eps * 2), -0.34, 0.34) * blend;
    if (foot.parent && (abs(slopePitch) > 0.015 || abs(slopeRoll) > 0.015)) {
      foot.parent.getWorldQuaternion(_qP);
      _qA.setFromEuler(_eu.set(-slopePitch, 0, slopeRoll, 'YXZ'));
      foot.quaternion.premultiply(_qP.clone().invert().multiply(_qA).multiply(_qP));
      foot.updateMatrixWorld(true);
    }
  }
  walker.updateMatrixWorld(true);
}

/**
 * GTA IV / RDR2 Environmental Awareness, High-Knee Step-Up, Deep-Water Swim & Shoreline Climb-Out!
 */
export function applyHumanEnvAwareness(opts) {
  const {
    m, dt, time, walker, footIsle, footPos, footYaw, footCamYaw,
    actSpd, sprinting, turnLean, slopeLean, slpAhead, waterDepth,
    windStr, windG, WX, WZ, helper, heldDrink, crewWetAmt,
    supportFn, _applyWbAdditive, _ikArm,
  } = opts;

  if (!m || !m.isGLB || !m.bones) return;
  const b = m.bones, rig = ensureHumanRigState(m);
  const cdt = min(dt, 0.05);
  const fwX = sin(footYaw), fwZ = cos(footYaw), lfX = cos(footYaw), lfZ = -sin(footYaw);
  const idleF = clamp(1 - actSpd / 0.95, 0, 1);

  // 1. Momentum & braking recoil
  const accel = (actSpd - rig.prevSpd) / max(cdt, 1e-3);
  rig.prevSpd = actSpd;
  rig.accelLean += (clamp(accel * 0.022, -0.14, 0.16) - rig.accelLean) * min(1, cdt * 7.5);
  if (accel < -4.2 && actSpd < 2.6) rig.brakeRecoil = min(1, rig.brakeRecoil + 0.55);
  rig.brakeRecoil = max(0, rig.brakeRecoil - cdt * 3.2);

  // 2. Deep-water swim & rising shoreline climb-out scramble
  if (waterDepth > rig.maxRecentWD) rig.maxRecentWD = waterDepth;
  else rig.maxRecentWD = max(waterDepth, rig.maxRecentWD - cdt * (waterDepth < 0.04 ? 0.55 : 0.14));
  const exitingWater = (waterDepth < rig.prevWD - 0.0008) || (slpAhead > 0.06 && waterDepth > 0.05);
  rig.prevWD = waterDepth;

  rig.swimBlend += (clamp((waterDepth - 0.84) / 0.42, 0, 1) - rig.swimBlend) * min(1, cdt * 4.5);
  const cameFromDeep = smoothstep(0.32, 0.88, rig.maxRecentWD);
  const inExitZone = smoothstep(0.03, 0.18, waterDepth) * (1 - smoothstep(0.92, 1.25, waterDepth));
  const climbingSlope = smoothstep(0.04, 0.24, slpAhead);
  const movingOut = smoothstep(0.15, 0.95, actSpd) * (exitingWater ? 1 : 0.35);
  const wantExitClimb = clamp(inExitZone * max(cameFromDeep * 0.92, climbingSlope * 0.85) * movingOut, 0, 1);
  rig.waterExitAmt += (wantExitClimb - rig.waterExitAmt) * min(1, cdt * 4.2);

  rig.swimPh = (rig.swimPh + cdt * (2.6 + clamp(actSpd, 0, 2.2) * 1.45)) % (PI * 2);
  rig.scramblePh = (rig.scramblePh + cdt * (3.6 + clamp(actSpd, 0, 3.0) * 1.65)) % (PI * 2);

  // 3. Organic wind bracing + step-up curve
  const windForce = windStr * windStr * windG;
  const headWind = -(WX * fwX + WZ * fwZ) * windForce;
  const crossWind = (WX * lfX + WZ * lfZ) * windForce;
  const windPitch = clamp(headWind * 0.23, -0.09, 0.25);
  const windRoll = clamp(crossWind * 0.14, -0.15, 0.15);
  const gustShiver = sin(time * 7.4) * 0.015 * windForce;

  if (rig.stepUpTimer > 0) rig.stepUpTimer = max(0, rig.stepUpTimer - cdt);
  else rig.stepUpAmt = max(0, rig.stepUpAmt - cdt * 5.5);
  const stepBell = rig.stepUpTimer > 0 ? sin(clamp(rig.stepUpTimer / 0.28, 0, 1) * PI) * rig.stepUpAmt : 0;

  const swayPh = time * (0.9 + idleF * 0.22);
  const breathExp = sin(swayPh * 1.9) * 0.017;
  const contra = (0.026 + sin(swayPh * 0.58) * 0.024) * idleF * (1 - rig.swimBlend);
  const strollSwagger = rig.strollMode && actSpd > 0.3 && !sprinting ? sin(time * 5.2) * 0.032 : 0;
  const exitClimbLean = rig.waterExitAmt * (0.28 + clamp(slpAhead * 0.55, 0, 0.24));
  const swimPitch = rig.swimBlend * (0.24 + clamp(actSpd * 0.14, 0, 0.22));
  const exitRoll = rig.waterExitAmt * sin(rig.scramblePh) * 0.09;

  if (b.hips) {
    _applyWbAdditive(m, b.hips, rig.brakeRecoil * 0.08 + exitClimbLean * 0.35 + swimPitch * 0.45, -0.035 * idleF + strollSwagger + rig.waterExitAmt * sin(rig.scramblePh) * 0.10, contra + exitRoll);
  }

  const sprintLean = sprinting && actSpd > 2.4 ? clamp((actSpd - 2.4) / 4.4, 0, 1) * 0.12 : 0;
  const totalPitch = slopeLean + sprintLean + rig.accelLean - rig.brakeRecoil * 0.14 + windPitch + breathExp + stepBell * 0.16 + exitClimbLean + swimPitch;
  const totalRoll = turnLean * 1.18 + windRoll + gustShiver - contra * 0.68 - exitRoll * 0.55;

  if (b.sp0 && b.sp1 && b.sp2) {
    _applyWbAdditive(m, b.sp0, totalPitch * 0.34, -strollSwagger * 0.4, totalRoll * 0.34);
    _applyWbAdditive(m, b.sp1, totalPitch * 0.38, -turnLean * 0.45 + 0.03 * idleF, totalRoll * 0.38);
    _applyWbAdditive(m, b.sp2, totalPitch * 0.28, -turnLean * 0.55 - strollSwagger * 0.5, totalRoll * 0.28);
  } else if (b.sp) _applyWbAdditive(m, b.sp, totalPitch, -turnLean * 0.85 + 0.04 * idleF, totalRoll);

  if (windForce > 0.22) {
    const hunch = (windForce - 0.22) * 0.22;
    if (b.shL) _applyWbAdditive(m, b.shL, hunch, 0, hunch * 0.45);
    if (b.shR) _applyWbAdditive(m, b.shR, hunch, 0, -hunch * 0.45);
  }

  // 4. High-knee step-up lift over risers
  if (stepBell > 0.02) {
    const leadL = rig.stepUpLead > 0;
    const upLead = leadL ? b.upL : b.upR, loLead = leadL ? b.loL : b.loR, ftLead = leadL ? b.ftL : b.ftR;
    if (upLead) _applyWbAdditive(m, upLead, -0.58 * stepBell, 0, (leadL ? 0.04 : -0.04) * stepBell);
    if (loLead) _applyWbAdditive(m, loLead, 0.88 * stepBell, 0, 0);
    if (ftLead) _applyWbAdditive(m, ftLead, -0.22 * stepBell, 0, 0);
    if (b.armL) _applyWbAdditive(m, b.armL, -0.14 * stepBell, 0, 0.14 * stepBell);
    if (b.armR && !heldDrink) _applyWbAdditive(m, b.armR, -0.14 * stepBell, 0, -0.14 * stepBell);
  }

  // 5. Water-exit shoreline climb-out high-knee stride & reaching arms
  if (rig.waterExitAmt > 0.04) {
    const ew = rig.waterExitAmt, sL = max(0, sin(rig.scramblePh)), sR = max(0, sin(rig.scramblePh + PI));
    if (b.upL) _applyWbAdditive(m, b.upL, -0.54 * sL * ew, 0, 0.07 * ew);
    if (b.loL) _applyWbAdditive(m, b.loL, 0.78 * sL * ew, 0, 0);
    if (b.upR) _applyWbAdditive(m, b.upR, -0.54 * sR * ew, 0, -0.07 * ew);
    if (b.loR) _applyWbAdditive(m, b.loR, 0.78 * sR * ew, 0, 0);
    if (b.armL) _applyWbAdditive(m, b.armL, -(0.52 + 0.34 * sR) * ew, 0, (0.28 + 0.12 * sR) * ew);
    if (b.foreL) _applyWbAdditive(m, b.foreL, -(0.42 + 0.25 * sR) * ew, 0, 0);
    if (b.armR && !heldDrink) _applyWbAdditive(m, b.armR, -(0.52 + 0.34 * sL) * ew, 0, -(0.28 + 0.12 * sL) * ew);
    if (b.foreR && !heldDrink) _applyWbAdditive(m, b.foreR, -(0.42 + 0.25 * sL) * ew, 0, 0);

    if (slpAhead > 0.24 && footIsle && supportFn && b.armL && b.foreL && b.handL) {
      const bankIk = clamp((slpAhead - 0.24) / 0.26, 0, 1) * ew * 0.65;
      if (bankIk > 0.08) {
        walker.updateMatrixWorld(true);
        const bx = footPos.x + fwX * 0.68 + lfX * 0.24, bz = footPos.z + fwZ * 0.68 + lfZ * 0.24;
        const by = supportFn(footIsle, bx, bz, footPos.y, 0.9).y + 0.16;
        b.handL.getWorldPosition(_vA);
        _vC.lerpVectors(_vA, _vB.set(bx, by, bz), bankIk);
        _ikArm(b.armL, b.foreL, b.handL, _vC, _vD.set(lfX * 0.65 - fwX * 0.2, -0.65, lfZ * 0.65 - fwZ * 0.2));
      }
    }
  }

  // 6. Deep-water breaststroke / treading
  if (rig.swimBlend > 0.05) {
    const sw = rig.swimBlend, stroke = sin(rig.swimPh), sweep = cos(rig.swimPh), kick = sin(rig.swimPh * 2.0);
    if (b.armL) _applyWbAdditive(m, b.armL, (-0.78 - 0.28 * stroke) * sw, (0.35 * sweep) * sw, (0.58 + 0.26 * sweep) * sw);
    if (b.foreL) _applyWbAdditive(m, b.foreL, (-0.58 - 0.22 * stroke) * sw, 0, 0);
    if (b.armR && !heldDrink) _applyWbAdditive(m, b.armR, (-0.78 - 0.28 * stroke) * sw, (-0.35 * sweep) * sw, -(0.58 + 0.26 * sweep) * sw);
    if (b.foreR && !heldDrink) _applyWbAdditive(m, b.foreR, (-0.58 - 0.22 * stroke) * sw, 0, 0);
    if (b.upL) _applyWbAdditive(m, b.upL, 0.28 * kick * sw, 0, 0.06 * sw);
    if (b.loL) _applyWbAdditive(m, b.loL, max(0, -kick) * 0.45 * sw, 0, 0);
    if (b.upR) _applyWbAdditive(m, b.upR, -0.28 * kick * sw, 0, -0.06 * sw);
    if (b.loR) _applyWbAdditive(m, b.loR, max(0, kick) * 0.45 * sw, 0, 0);
  }

  // 7. Idle elbow relaxation, wading balance & braking knee flex
  const wadeF = clamp((waterDepth - 0.14) / 0.45, 0, 1) * (1 - rig.swimBlend) * (1 - rig.waterExitAmt * 0.7);
  if (b.armL && (idleF > 0.22 || wadeF > 0.05)) _applyWbAdditive(m, b.armL, 0.05 * idleF - 0.18 * wadeF, 0, 0.04 * idleF + 0.34 * wadeF);
  if (b.foreL && (idleF > 0.22 || wadeF > 0.05)) _applyWbAdditive(m, b.foreL, -0.14 * idleF - 0.34 * wadeF, 0, 0);
  if (b.armR && !heldDrink && (idleF > 0.22 || wadeF > 0.05)) _applyWbAdditive(m, b.armR, 0.07 * idleF - 0.18 * wadeF, 0, -0.04 * idleF - 0.34 * wadeF);
  if (b.foreR && !heldDrink && (idleF > 0.22 || wadeF > 0.05)) _applyWbAdditive(m, b.foreR, -0.16 * idleF - 0.34 * wadeF, 0, 0);
  if (rig.brakeRecoil > 0.04) {
    if (b.loL) _applyWbAdditive(m, b.loL, rig.brakeRecoil * 0.22, 0, 0);
    if (b.loR) _applyWbAdditive(m, b.loR, rig.brakeRecoil * 0.18, 0, 0);
  }

  // 8. Head-first gaze tracking
  const camRelYaw = atan2(sin(footCamYaw - footYaw), cos(footCamYaw - footYaw));
  let wantYaw = camRelYaw * (idleF > 0.4 ? 0.56 : 0.30) + sin(swayPh * 0.45) * 0.12 * idleF;
  let wantPitch = -(totalPitch * 0.52) + headWind * 0.18 + (crewWetAmt > 0.45 && idleF > 0.5 ? 0.14 : 0) - rig.swimBlend * 0.18;
  if (helper && helper.active && helper.pos) {
    const dx = helper.pos.x - footPos.x, dz = helper.pos.z - footPos.z, dist = hypot(dx, dz);
    if (dist > 0.65 && dist < 5.8) {
      const rel = atan2(sin(atan2(dx, dz) - footYaw), cos(atan2(dx, dz) - footYaw));
      if (abs(rel) < 1.38) { wantYaw = rel * 0.74; wantPitch = -0.04; }
    }
  }
  rig.gazeYaw += (clamp(wantYaw, -0.85, 0.85) - rig.gazeYaw) * min(1, cdt * 5.2);
  rig.gazePitch += (wantPitch - rig.gazePitch) * min(1, cdt * 5.2);
  if (b.neck) _applyWbAdditive(m, b.neck, rig.gazePitch * 0.42, rig.gazeYaw * 0.42, -totalRoll * 0.22);
  if (b.hd) _applyWbAdditive(m, b.hd, rig.gazePitch * 0.58, rig.gazeYaw * 0.58, -totalRoll * 0.34);

  // 9. Proximity wall hand-bracing & gale brow-shield
  let hitL = false, hitR = false;
  if (footIsle && footIsle.cols && actSpd < 4.0 && rig.swimBlend < 0.2 && rig.waterExitAmt < 0.25) {
    const chestY = footPos.y + 1.16;
    for (let i = 0; i < footIsle.cols.length; i++) {
      const c = footIsle.cols[i];
      if (c.topY !== undefined && Number.isFinite(c.topY) && c.topY < chestY + 0.15) continue;
      if (c.t === 'obb') {
        const dx = footPos.x - c.x, dz = footPos.z - c.z, rx = c.uz, rz = -c.ux;
        const lx = dx * rx + dz * rz, lz = dx * c.ux + dz * c.uz;
        const cx = clamp(lx, -c.hw, c.hw), cz = clamp(lz, -c.hd, c.hd);
        const d = hypot(lx - cx, lz - cz);
        if (d > 0.14 && d < 0.80) {
          const wx = c.x + cx * rx + cz * c.ux, wz = c.z + cx * rz + cz * c.uz;
          const leftDot = (wx - footPos.x) * lfX + (wz - footPos.z) * lfZ;
          const fwdDot = (wx - footPos.x) * fwX + (wz - footPos.z) * fwZ;
          if (fwdDot > -0.15 && fwdDot < 0.65) {
            if (leftDot > 0.12 && !hitL) { hitL = true; rig.wallPosL.set(wx, chestY, wz); }
            else if (leftDot < -0.12 && !hitR && !heldDrink) { hitR = true; rig.wallPosR.set(wx, chestY, wz); }
          }
        }
      } else {
        const cr = c.r || 0.45;
        const dx = footPos.x - c.x, dz = footPos.z - c.z;
        const cd = hypot(dx, dz);
        const edgeD = cd - cr;
        if (edgeD > 0.10 && edgeD < 0.80 && cd > 1e-4) {
          const nx = dx / cd, nz = dz / cd;
          const wx = c.x + nx * cr, wz = c.z + nz * cr;
          const leftDot = (wx - footPos.x) * lfX + (wz - footPos.z) * lfZ;
          const fwdDot = (wx - footPos.x) * fwX + (wz - footPos.z) * fwZ;
          if (fwdDot > -0.10 && fwdDot < 0.65) {
            if (leftDot > 0.12 && !hitL) { hitL = true; rig.wallPosL.set(wx, chestY, wz); }
            else if (leftDot < -0.12 && !hitR && !heldDrink) { hitR = true; rig.wallPosR.set(wx, chestY, wz); }
          }
        }
      }
    }
  }
  rig.wallHandL += ((hitL ? 1 : 0) - rig.wallHandL) * min(1, cdt * 7.0);
  rig.wallHandR += ((hitR ? 1 : 0) - rig.wallHandR) * min(1, cdt * 7.0);
  if (rig.wallHandL > 0.06 && b.armL && b.foreL && b.handL) {
    walker.updateMatrixWorld(true);
    b.handL.getWorldPosition(_vA);
    _ikArm(b.armL, b.foreL, b.handL, _vB.lerpVectors(_vA, rig.wallPosL, rig.wallHandL * 0.88), _vC.set(lfX * 0.55 - fwX * 0.25, -0.82, lfZ * 0.55 - fwZ * 0.25));
  }
  if (rig.wallHandR > 0.06 && !heldDrink && b.armR && b.foreR && b.handR) {
    walker.updateMatrixWorld(true);
    b.handR.getWorldPosition(_vA);
    _ikArm(b.armR, b.foreR, b.handR, _vB.lerpVectors(_vA, rig.wallPosR, rig.wallHandR * 0.88), _vC.set(-lfX * 0.55 - fwX * 0.25, -0.82, -lfZ * 0.55 - fwZ * 0.25));
  }

  const wantShield = headWind > 0.58 && !hitL && !sprinting && actSpd < 3.6 && rig.swimBlend < 0.2 && rig.waterExitAmt < 0.25
    ? clamp((headWind - 0.58) / 0.35, 0, 1) : 0;
  rig.windShieldAmt += (wantShield - rig.windShieldAmt) * min(1, cdt * 3.8);
  if (rig.windShieldAmt > 0.06 && b.armL && b.foreL && b.handL && b.hd) {
    walker.updateMatrixWorld(true);
    b.handL.getWorldPosition(_vA); b.hd.getWorldPosition(_vD);
    _vE.set(_vD.x + fwX * 0.24 + lfX * 0.14, _vD.y + 0.07, _vD.z + fwZ * 0.24 + lfZ * 0.14);
    _ikArm(b.armL, b.foreL, b.handL, _vB.lerpVectors(_vA, _vE, rig.windShieldAmt * 0.82), _vC.set(lfX * 0.72 + fwX * 0.22, -0.55, lfZ * 0.72 + fwZ * 0.22));
  }
}
