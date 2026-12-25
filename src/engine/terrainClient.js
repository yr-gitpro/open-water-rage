export function createTerrainWorkerClient() {
  const worker = new Worker(new URL('../workers/terrain.worker.js', import.meta.url), {
    type: 'module',
  });
  let nextId = 1;
  const pending = new Map();

  worker.onmessage = (e) => {
    const { id } = e.data;
    const resolve = pending.get(id);
    if (resolve) {
      pending.delete(id);
      resolve(e.data);
    }
  };

  worker.onerror = (err) => {
    console.error('[TerrainWorker] error:', err);
  };

  return {
    buildIsland(o) {
      const id = nextId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        worker.postMessage({
          id,
          o: {
            x: o.x,
            z: o.z,
            r: o.r,
            s: o.s,
            peak: o.peak,
            vx: o.vx,
            vz: o.vz,
            lx: o.lx,
            lz: o.lz,
          },
        });
      });
    },
    dispose() {
      worker.terminate();
      pending.clear();
    },
  };
}
