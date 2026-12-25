import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges static meshes sharing the same material inside an island container into
 * batched draw calls, while preserving dynamic animated children (userData.keepSeparate).
 */
export function mergeStaticIslandMeshes(rootGroup) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = rootGroup.matrixWorld.clone().invert();
  const buckets = new Map();
  const toRemove = [];

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh) return;
    if (obj.userData && obj.userData.keepSeparate) return;
    if (Array.isArray(obj.material)) return;
    const mat = obj.material;
    if (!mat || mat.isShaderMaterial || mat.vertexColors) return;

    const geo = obj.geometry;
    if (!geo || !geo.attributes.position) return;

    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    // Ensure consistent UV attribute presence across geometries in the same material bucket
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Strip extra attributes like color/tangent that could mismatch within a static building bucket
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }

    const relMatrix = invRoot.clone().multiply(obj.matrixWorld);
    g.applyMatrix4(relMatrix);

    const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    if (!buckets.has(key)) {
      buckets.set(key, { mat, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, geos: [] });
    }
    buckets.get(key).geos.push(g);
    toRemove.push(obj);
  });

  // Only batch buckets with >= 2 meshes
  const removable = new Set();
  for (const bucket of buckets.values()) {
    if (bucket.geos.length < 2) {
      bucket.geos.forEach((g) => g.dispose());
      continue;
    }
    const merged = mergeGeometries(bucket.geos, false);
    bucket.geos.forEach((g) => g.dispose());
    if (!merged) continue;

    const mesh = new THREE.Mesh(merged, bucket.mat);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.userData.own = true;
    rootGroup.add(mesh);

    for (const obj of toRemove) {
      if (obj.material === bucket.mat && obj.castShadow === bucket.castShadow && obj.receiveShadow === bucket.receiveShadow) {
        removable.add(obj);
      }
    }
  }

  for (const obj of removable) {
    if (obj.parent) obj.parent.remove(obj);
    if (obj.userData && obj.userData.own && obj.geometry) obj.geometry.dispose();
  }
}
