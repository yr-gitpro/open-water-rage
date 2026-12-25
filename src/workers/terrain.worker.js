const { sin, cos, atan2, hypot, min, max, abs, floor, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hsh = (a, b) => {
  const s = sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - floor(s);
};

const noise = (x, z) => {
  const i = floor(x), j = floor(z), f = x - i, h = z - j;
  const u = f * f * (3 - 2 * f), v = h * h * (3 - 2 * h);
  return (hsh(i, j) * (1 - u) + hsh(i + 1, j) * u) * (1 - v) +
         (hsh(i, j + 1) * (1 - u) + hsh(i + 1, j + 1) * u) * v;
};

const edge = (o, a) => o.r * (1 + 0.16 * sin(3 * a + o.s) + 0.09 * sin(5 * a + o.s * 2.3));

function rawGround(o, x, z) {
  const dx = x - o.x, dz = z - o.z;
  const k = hypot(dx, dz) / edge(o, atan2(dz, dx));
  if (k > 1) return -(k - 1) * 16;
  if (k > 0.76) return ((1 - k) / 0.24) * 1.85;
  const q = 1 - k / 0.76;
  return 1.85 + o.peak * q * q * (3 - 2 * q) * (0.5 + noise(x * 0.045, z * 0.045)) +
         noise(x * 0.18, z * 0.18) * 1.7 * min(1, q * 2.6);
}

function ground(o, x, z) {
  let y = rawGround(o, x, z);
  const dx = x - o.x, dz = z - o.z;
  const k = hypot(dx, dz) / edge(o, atan2(dz, dx));
  if (k < 0.94) {
    const dv = hypot(x - o.vx, z - o.vz);
    if (dv < 30) {
      const t = 1 - clamp((dv - 21) / 9, 0, 1);
      const sm = t * t * (3 - 2 * t) * clamp((0.94 - k) / 0.12, 0, 1);
      y = y + (2.06 - y) * sm;
    }
    if (o.lx !== undefined) {
      const dl = hypot(x - o.lx, z - o.lz);
      if (dl < 13) {
        if (o.ly === undefined) o.ly = max(6.5, rawGround(o, o.lx, o.lz));
        const t = 1 - clamp((dl - 6.5) / 6.5, 0, 1);
        y = y + (o.ly - y) * t * t * (3 - 2 * t);
      }
    }
  }
  return y;
}

function hexToLin(hex) {
  const n = parseInt(hex.slice(1), 16);
  const conv = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [conv(((n >> 16) & 255) / 255), conv(((n >> 8) & 255) / 255), conv((n & 255) / 255)];
}

const C_SAND = hexToLin('#e8d29d');
const C_WET = hexToLin('#917a55');
const C_GRASS = hexToLin('#4f782e');
const C_JUNGLE = hexToLin('#1b451a');
const C_STONE = hexToLin('#756f66');
const C_CLIFF = hexToLin('#5c5750');

function lerp3(out, a, b, t) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

self.onmessage = (e) => {
  const { id, o } = e.data;
  const A = 128, N = 40;
  const vCount = (A + 1) * (N + 1);
  const positions = new Float32Array(vCount * 3);
  const colors = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const gridY = new Float32Array(vCount);
  const indices = new Uint32Array(A * N * 6);
  const normals = new Float32Array(vCount * 3);
  const col = [0, 0, 0];

  let vi = 0;
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * 2 * PI;
      const rr = (j / N) * 1.38 * edge(o, a);
      const x = o.x + cos(a) * rr;
      const z = o.z + sin(a) * rr;
      const y = ground(o, x, z);
      const slp = (abs(ground(o, x + 1.8, z) - y) + abs(ground(o, x, z + 1.8) - y)) / 1.8;

      if (y < 1.35) {
        lerp3(col, C_WET, C_SAND, clamp((y - 0.05) * 1.5, 0, 1));
      } else if (y < 2.75) {
        lerp3(col, C_SAND, C_GRASS, clamp((y - 2.25) * 1.8, 0, 1));
      } else {
        lerp3(col, C_GRASS, C_JUNGLE, clamp(noise(x * 0.09, z * 0.09) * 2 - 0.45, 0, 1));
        if (slp > 0.48 || y > o.peak * 0.55) {
          const rockT = clamp(max((slp - 0.42) * 2.4, (y - o.peak * 0.55) / 7), 0, 1);
          lerp3(col, col, slp > 0.62 ? C_CLIFF : C_STONE, rockT);
        }
      }
      const shade = 0.86 + 0.26 * noise(x * 0.38, z * 0.38);
      positions[vi * 3] = x - o.x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z - o.z;
      colors[vi * 3] = col[0] * shade;
      colors[vi * 3 + 1] = col[1] * shade;
      colors[vi * 3 + 2] = col[2] * shade;
      uvs[vi * 2] = x / 4.5;
      uvs[vi * 2 + 1] = z / 4.5;
      gridY[vi] = y;
      vi++;
    }
  }

  let ii = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < A; i++) {
      const q = j * (A + 1) + i;
      const r = q + A + 1;
      indices[ii++] = q; indices[ii++] = q + 1; indices[ii++] = r;
      indices[ii++] = r; indices[ii++] = q + 1; indices[ii++] = r + 1;
    }
  }

  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t] * 3, i1 = indices[t + 1] * 3, i2 = indices[t + 2] * 3;
    const ax = positions[i1] - positions[i0], ay = positions[i1 + 1] - positions[i0 + 1], az = positions[i1 + 2] - positions[i0 + 2];
    const bx = positions[i2] - positions[i0], by = positions[i2 + 1] - positions[i0 + 1], bz = positions[i2 + 2] - positions[i0 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    normals[i0] += nx; normals[i0 + 1] += ny; normals[i0 + 2] += nz;
    normals[i1] += nx; normals[i1 + 1] += ny; normals[i1 + 2] += nz;
    normals[i2] += nx; normals[i2 + 1] += ny; normals[i2 + 2] += nz;
  }
  for (let i = 0; i < vCount; i++) {
    const k = i * 3;
    const len = Math.hypot(normals[k], normals[k + 1], normals[k + 2]) || 1;
    normals[k] /= len; normals[k + 1] /= len; normals[k + 2] /= len;
  }

  const rand = mulberry32(((o.x * 73856093) ^ (o.z * 19349663)) >>> 0);
  // Keep both beach lounge rest spots & their ocean-facing beachfront view completely clear of palms/rocks/bushes!
  const loungeZones = [-0.44, 1.05].map((off) => {
    const a = o.da + off;
    const r = edge(o, a) * 0.83;
    const lx = o.x + cos(a) * r, lz = o.z + sin(a) * r;
    // Also clear a zone 5m toward the ocean right in front of the loungers
    const fx = o.x + cos(a) * (r + 5.5), fz = o.z + sin(a) * (r + 5.5);
    return { lx, lz, fx, fz };
  });
  const clearSpot = (wx, wz, minD) => {
    if (hypot(wx - o.vx, wz - o.vz) <= minD) return false;
    if (o.lx !== undefined && hypot(wx - o.lx, wz - o.lz) <= 11) return false;
    for (const lz of loungeZones) {
      if (hypot(wx - lz.lx, wz - lz.lz) < 9.5) return false;
      if (hypot(wx - lz.fx, wz - lz.fz) < 7.5) return false;
    }
    return true;
  };

  const scatter = (n, k0, k1, s0, s1, sq = 1, dy = 0, vClear = 24, yMin = -99, yMax = 99, maxSlp = 9) => {
    const out = [];
    for (let t = 0; t < n * 3 && out.length < n * 6; t++) {
      const a = rand() * 6.283;
      const rr = (k0 + rand() * (k1 - k0)) * edge(o, a);
      const x = cos(a) * rr, z = sin(a) * rr;
      const wx = o.x + x, wz = o.z + z;
      if (!clearSpot(wx, wz, vClear)) continue;
      const gy = ground(o, wx, wz);
      if (gy < yMin || gy > yMax) continue;
      if (maxSlp < 8) {
        const slp = (abs(ground(o, wx + 1.5, wz) - gy) + abs(ground(o, wx, wz + 1.5) - gy)) / 1.5;
        if (slp > maxSlp) continue;
      }
      const s = s0 + rand() * (s1 - s0);
      out.push(x, gy + dy * s, z, s, s * sq, rand() * 6.283);
    }
    return new Float32Array(out);
  };

  // Coconut palms along beaches & coastal mid-slopes
  const palms = scatter(min(48, (o.r * 0.48) | 0), 0.34, 0.85, 0.92, 1.65, 1, 0, 26, 1.1, 14, 0.8);
  // Coastal Banyan / Sea-Grape hardwood trees on lush inland hills
  const hardwoods = scatter(min(15, (o.r * 0.16) | 0), 0.14, 0.62, 1.00, 1.55, 1, 0, 28, 2.6, 16, 0.65);
  // Lush 3D tropical fern bushes (strictly inland on grass/earth)
  const bushes = scatter(min(72, (o.r * 0.78) | 0), 0.12, 0.74, 0.90, 1.85, 0.88, -0.04, 25, 2.25, 16, 0.78);
  // True 3D curved grass blade clumps (strictly on grassy meadow terrain y >= 2.42)
  const grassTufts = scatter(min(220, (o.r * 2.4) | 0), 0.10, 0.76, 0.95, 1.75, 1.0, 0.0, 23, 2.42, 15, 0.68);
  // Sculpted fractured coastal granite boulders along shorelines & rocky ridges (clear of boat landing beach!)
  const rocks = scatter(min(32, (o.r * 0.32) | 0), 0.80, 1.03, 0.65, 2.05, 0.74, -0.08, 28, -0.8, 18, 9);

  self.postMessage(
    { id, positions, normals, colors, uvs, indices, gridY, palms, hardwoods, bushes, grassTufts, rocks, ly: o.ly },
    [
      positions.buffer,
      normals.buffer,
      colors.buffer,
      uvs.buffer,
      indices.buffer,
      gridY.buffer,
      palms.buffer,
      hardwoods.buffer,
      bushes.buffer,
      grassTufts.buffer,
      rocks.buffer,
    ]
  );
};
