import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const models = [
  {
    file:'pose.task',
    url:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    digest:'59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'
  },
  {
    file:'hand.task',
    url:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    digest:'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
  }
];

export async function prepareModels(directory) {
  await mkdir(directory, {recursive:true});
  for (const {file,url,digest} of models) {
    const path = resolve(directory,file);
    const valid = bytes => createHash('sha256').update(bytes).digest('hex') === digest;
    if (valid(await readFile(path).catch(() => Buffer.alloc(0)))) continue;
    const response = await fetch(url, {signal:AbortSignal.timeout(60000)});
    if (!response.ok) throw Error(file + ' download failed: ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!valid(bytes)) throw Error('Unexpected model checksum for ' + file);
    await writeFile(path, bytes);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepareModels(fileURLToPath(new URL('../ios/Models/', import.meta.url)));
}
