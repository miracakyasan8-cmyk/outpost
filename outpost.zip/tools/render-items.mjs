// Optional asset bake for the 5 default weapon inventory thumbnails.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

let server;
let baseUrl = process.env.BASE_URL;
if (!baseUrl) {
  server = await createServer({ server: { host: '127.0.0.1', port: 5196, hmr: false }, logLevel: 'error' });
  await server.listen();
  baseUrl = server.resolvedUrls.local[0];
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  await page.route('**/src/main.tsx*', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.goto(baseUrl);
  const items = await page.evaluate(async () => {
    const { WeaponViewModel } = await import('/src/game/weapons/WeaponViewModel.ts');
    const { SkinGenerator } = await import('/src/game/weapons/SkinGenerator.ts');
    const { WEAPON_ORDER } = await import('/src/game/weapons/weaponData.ts');
    const THREE = await import('/node_modules/three/build/three.module.js');
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 12);
    camera.position.z = 4;
    scene.add(new THREE.HemisphereLight(0xe8f5ff, 0x746568, 2.2));
    for (const [x, y, z, color, intensity] of [
      [-2, 3, 4, 0xfff5ec, 3.0],
      [0, 3, -4, 0xa2c9ff, 4.2],
      [2, -2, 2, 0x99c3fc, 0.95],
    ]) {
      const key = new THREE.DirectionalLight(color, intensity);
      key.position.set(x, y, z);
      scene.add(key);
    }
    const generator = new SkinGenerator();
    const files = {};
    for (const id of WEAPON_ORDER) {
      const group = new THREE.Group();
      group.add(WeaponViewModel.displayItem(id, generator.getMaterialSet(id, 'default'), 'default'));
      group.rotation.set(0.2, -0.22, 0.07);
      const bounds = new THREE.Box3().setFromObject(group, true);
      const size = bounds.getSize(new THREE.Vector3()).multiplyScalar(1.06);
      group.position.sub(bounds.getCenter(new THREE.Vector3()));
      camera.left = -size.x / 2;
      camera.right = size.x / 2;
      camera.top = size.y / 2;
      camera.bottom = -size.y / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(640, Math.max(120, Math.round((640 * size.y) / size.x)));
      scene.add(group);
      renderer.render(scene, camera);
      files[`${id}-default`] = renderer.domElement.toDataURL('image/webp', 0.94).split(',')[1];
      scene.remove(group);
      group.traverse(m => m.geometry?.dispose());
    }
    generator.dispose();
    renderer.dispose();
    return files;
  });
  await mkdir('public/art/items', { recursive: true });
  for (const [key, data] of Object.entries(items)) {
    await writeFile(`public/art/items/${key}.webp`, Buffer.from(data, 'base64'));
  }
  console.log(`Baked ${Object.keys(items).length} default inventory previews`);
} finally {
  await browser.close();
  await server?.close();
}
