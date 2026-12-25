/**
 * Optional asset-baking utility for custom crew/boat .glb files.
 * Run with: npx @gltf-transform/cli optimize input.glb public/models/captain.glb --compress meshopt --texture-compress webp
 * Or install @gltf-transform/cli to automate Draco/Meshopt + KTX2/WebP baking.
 */
import fs from 'node:fs';
import path from 'node:path';

const texDir = path.resolve('public/textures');
const files = fs.existsSync(texDir) ? fs.readdirSync(texDir) : [];
const totalKb = files.reduce((sum, f) => sum + fs.statSync(path.join(texDir, f)).size, 0) / 1024;
console.log(`[Asset Pipeline] ${files.length} pre-baked WebP PBR textures ready (${totalKb.toFixed(1)} KB).`);
console.log('To bake & compress custom .glb crew models into public/models/, run:');
console.log('  npx @gltf-transform/cli optimize captain.glb public/models/captain.glb --compress meshopt --texture-compress webp');
