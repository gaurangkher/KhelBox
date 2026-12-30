import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {validId} from './build.mjs';

const id = process.argv[2];
const threeD = process.argv[3] === '--3d';
if (!id || !validId(id) || process.argv.length !== (threeD ? 4 : 3)) {
  console.error('Use npm run create-game -- my-game [--3d] (lowercase words separated by hyphens)');
  process.exit(1);
}
if (existsSync(new URL(`../games/${id}.kbox`,import.meta.url))) {
  console.error(`games/${id}.kbox already exists. Choose another name.`);
  process.exit(1);
}
const title = id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
const starter = readFileSync(new URL(threeD ? 'starter-3d.js' : 'starter.js', import.meta.url), 'utf8');
try {
  writeFileSync(new URL(`../games/${id}.js`, import.meta.url), starter.replace('My Game', title), {flag: 'wx'});
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.error(`games/${id}.js already exists. Choose another name.`);
  process.exit(1);
}
console.log(`Created games/${id}.js. Run npm run dev, then select "${title}".`);
