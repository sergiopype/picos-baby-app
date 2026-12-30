// Puts the test page together in accounts/dist (not in git): node accounts/build.mjs
// It borrows the live app's styles, fonts and icon, so it looks the same and never changes them.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const here = path.dirname(fileURLToPath(import.meta.url)), app = path.join(here, '../app'), dist = path.join(here, 'dist');
fs.rmSync(dist, { recursive: true, force: true }); fs.mkdirSync(dist, { recursive: true });
await build({ entryPoints: [path.join(here, 'fb-entry.js')], bundle: true, format: 'esm', minify: true, outfile: path.join(dist, 'vendor/firebase.js') });
fs.cpSync(path.join(here, 'js'), path.join(dist, 'js'), { recursive: true });
for (const f of ['index.html', 'lab.css']) fs.copyFileSync(path.join(here, f), path.join(dist, f));
fs.copyFileSync(path.join(app, 'styles.css'), path.join(dist, 'styles.css'));
fs.cpSync(path.join(app, 'fonts'), path.join(dist, 'fonts'), { recursive: true });
fs.copyFileSync(path.join(app, 'icons/icon-192.png'), path.join(dist, 'icon-192.png'));
fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), JSON.stringify({ name: 'Picos accounts test', short_name: 'Picos test', start_url: './', display: 'standalone', background_color: '#f6f7f8', theme_color: '#f6f7f8', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] }));
// The demo (pretend people, no Firebase) is a second page in the same folder.
fs.copyFileSync(path.join(here, 'demo/index.html'), path.join(dist, 'demo.html'));
console.log('built accounts/dist');
