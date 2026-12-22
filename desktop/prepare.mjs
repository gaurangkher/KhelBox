import { execFileSync } from 'node:child_process';
import {models, prepareModels} from '../scripts/models.mjs';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';

execFileSync(process.execPath, ['../scripts/build.mjs'], { stdio: 'inherit' });

const game = 'build/game';
const vision = 'node_modules/@mediapipe/tasks-vision';
const { version } = JSON.parse(await readFile(vision + '/package.json', 'utf8'));
const cdn = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + version;
let html = await readFile('../web/index.html', 'utf8');
if (!html.includes(cdn) || models.some(model => !html.includes(model.url))) {
  throw new Error('Update the desktop assets to match the MediaPipe URLs in web/app.js');
}

await mkdir(game, { recursive: true });
for (const file of ['icon.png', 'manifest.webmanifest']) {
  await copyFile('../web/' + file, game + '/' + file);
}
await copyFile(vision + '/vision_bundle.mjs', game + '/vision_bundle.mjs');
await cp(vision + '/wasm', game + '/wasm', { recursive: true });

await prepareModels(game);
for (const model of models) html = html.replace(model.url, './' + model.file);
await writeFile(game + '/index.html', html.replace(cdn, '.'));
