import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';

execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-X', 'utf8', '../web/build.py'], { stdio: 'inherit' });

const game = 'build/game';
const vision = 'node_modules/@mediapipe/tasks-vision';
const { version } = JSON.parse(await readFile(vision + '/package.json', 'utf8'));
const cdn = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + version;
const model = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const digest = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a';
const html = await readFile('../web/index.html', 'utf8');
if (!html.includes(cdn) || !html.includes(model)) {
  throw new Error('Update the desktop assets to match the MediaPipe URLs in web/app.js');
}

await mkdir(game, { recursive: true });
for (const file of ['icon.png', 'manifest.webmanifest']) {
  await copyFile('../web/' + file, game + '/' + file);
}
await copyFile(vision + '/vision_bundle.mjs', game + '/vision_bundle.mjs');
await cp(vision + '/wasm', game + '/wasm', { recursive: true });

const modelFile = game + '/pose.task';
const valid = bytes => createHash('sha256').update(bytes).digest('hex') === digest;
if (!valid(await readFile(modelFile).catch(() => Buffer.alloc(0)))) {
  const response = await fetch(model, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error('Pose model download failed: ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!valid(bytes)) throw new Error('Unexpected pose model checksum');
  await writeFile(modelFile, bytes);
}

// Keep the PWA and mobile pages unchanged. Only desktop ships the runtime and model.
await writeFile(game + '/index.html', html.replace(cdn, '.').replace(model, './pose.task'));
