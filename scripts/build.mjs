import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import vm from 'node:vm';
import {projectCode,readProject} from '../web/projects.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
export const validId = id => /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) &&
  !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id);

// Each trusted game is a self-contained module with one default export.
// A private scope lets authors reuse helper names without a module loader on TV.
export function bundleGame(id, source) {
  if (!validId(id)) throw Error(`Invalid game filename: ${id}.js (use lowercase words and hyphens)`);
  source = source.replace("import {harvest3D} from '../web/harvest.js';", '');
  const declaration = /^export default\s+/m;
  if (!declaration.test(source)) throw Error(`${id}.js needs an export default object`);
  const entry = `{...(() => {\n${source.replace(declaration, 'return ')}\n})(), id: '${id}'}`;
  new vm.Script(`(${entry})`, {filename: `games/${id}.js`, lineOffset: -1});
  return entry;
}

const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const positive = value => Number.isFinite(value) && value > 0;

function validShape(shape) {
  if (shape?.type === 'mesh') {
    return Number.isFinite(shape.x) && Number.isFinite(shape.y) && Array.isArray(shape.faces) && shape.faces.every(face =>
      Array.isArray(face) && face.length >= 7 && face.length % 2 === 1 &&
      Number.isInteger(face[0]) && face[0] >= 0 && face[0] <= 0xffffff && face.every(Number.isFinite));
  }
  if (shape?.type === 'fruit') {
    return Number.isFinite(shape.x) && Number.isFinite(shape.y) && positive(shape.radius) &&
      Number.isInteger(shape.kind) && shape.kind >= 0 && shape.kind < 6 &&
      typeof shape.cut === 'boolean' && Number.isFinite(shape.rotation ?? 0);
  }
  if (shape?.type === 'camera') {
    return Number.isFinite(shape.x) && Number.isFinite(shape.y) &&
      positive(shape.width) && positive(shape.height) && Array.isArray(shape.joints) &&
      shape.joints.every(j => j === null ||
        (Array.isArray(j) && j.length === 2 && j.every(Number.isFinite)));
  }
  if (!shape || !Number.isFinite(shape.x) || !Number.isFinite(shape.y) || !color(shape.color)) return false;
  if (shape.glow != null && (!Number.isFinite(shape.glow) || shape.glow < 0)) return false;
  switch (shape.type) {
    case 'label': return typeof shape.text === 'string' && positive(shape.height);
    case 'circle': return positive(shape.radius);
    case 'ring': return positive(shape.radius) && Number.isFinite(shape.progress) &&
      shape.progress >= 0 && shape.progress <= 1;
    case 'ellipse': return positive(shape.width) && positive(shape.height) && Number.isFinite(shape.rotation ?? 0);
    default: return false;
  }
}

function checkFrame(frame) {
  if (!Number.isSafeInteger(frame.score) || !Array.isArray(frame.shapes) ||
      typeof frame.message !== 'string') throw Error('Expected integer score, array of shapes and string finish message');
  if (frame.second) checkFrame({...frame.second, message: frame.message});
  for (const shape of frame.shapes) {
    if (!validShape(shape)) throw Error('Invalid shape: ' + JSON.stringify(shape));
  }
}

// Exercise the exact shipped code without DOM, imports or Node globals.
export function validate(bundle) {
  const context = vm.createContext({checkFrame});
  vm.runInContext('Math.random = () => 0.5;\n' + bundle, context, {timeout: 4000});
  const {catalog} = context.arcade;
  if (!catalog.length) throw Error('Add a game to games/');
  for (const game of catalog) {
    try {
      if (![game.title, game.description, game.instructions].every(s => typeof s === 'string' && s.trim()) ||
          !Number.isSafeInteger(game.duration) || game.duration <= 0 ||
          !Array.isArray(game.background) || game.background.length !== 2 || !game.background.every(color)) {
        throw Error('Expected title, description, instructions, positive whole seconds and two #RRGGBB background colors');
      }
      context.id = game.id;
      // A user's high-detail static meshes can be expensive to project in a VM.
      context.samples = game.roaming || game.hasModels ? 16 : 600;
      vm.runInContext(`{
        let frame = arcade.start(id);
        checkFrame(frame);
        checkFrame(arcade.tick(.05, [], .7));
        // Simulate up to 90 seconds, including the final result for short games.
        for (let i = 0; frame.playing && i < samples; i++) {
          frame = arcade.tick(.15, [{x:.5, y:.5}], 16/9);
          checkFrame(frame);
        }
        checkFrame(arcade.start(id, 2));
        checkFrame(arcade.tick(.05, [], .8, [{x:.5, y:.5}]));
      }`, context, {timeout: 4000});
    } catch (error) {
      throw Error(`games/${game.id}.js: ${error.message}`);
    }
  }
}

export function runtimeSource() {
  const geometry = read('web/geometry.js') + read('web/spatial.js');
  const assets = read('web/harvest.js') + read('web/stage3d.js') + read('web/world.js') + read('web/projects.js');
  const shared = assets.replace(/^import .* from '\.\/(harvest|stage3d|world)\.js';$/gm, '');
  const engine = read('web/engine.js').replace(/^import .* from '\.\/(geometry|spatial|projects)\.js';$/gm, '');
  return (geometry + shared + engine).replace(/^export /gm, '');
}

export function build() {
  const files = readdirSync(new URL('games/', root)).filter(name => name.endsWith('.js')).sort();
  // Preserve the original launch game regardless of new filenames.
  files.sort((a, b) => Number(b === 'star-garden.js') - Number(a === 'star-garden.js'));
  const entries = files.map(file => bundleGame(file.slice(0, -3), read('games/' + file)));
  for (const file of readdirSync(new URL('games/',root)).sort().filter(name => name.endsWith('.kbox'))) {
    const id = file.slice(0,-5);
    if (!validId(id) || files.includes(id+'.js')) throw Error('Invalid or duplicate game name: '+file);
    const code = projectCode(readProject(read('games/'+file)));
    entries.push('projectGame('+JSON.stringify(id)+','+JSON.stringify(code)+')');
  }
  const engine = runtimeSource();
  const bundle = `"use strict";\n${engine}\nvar arcade = createArcade([\n${entries.join(',\n')}\n]);\n`;
  validate(bundle);
  const asset = name => new URL('web/assets/instructor/'+name,root);
  const bounds = JSON.parse(readFileSync(asset('poses.json'),'utf8'));
  const posters = Object.fromEntries(Object.keys(bounds).map(pose => [
    pose, 'data:image/jpeg;base64,'+readFileSync(asset(pose+'.jpg')).toString('base64')
  ]));
  // The instructor GLB ships as a separate asset (web file, iOS bundle
  // resource, Android generated asset, hub route) so the generated HTML
  // stays small; fail the build if the rig is missing.
  if (readFileSync(asset('instructor.glb')).length < 1024) throw Error('web/assets/instructor/instructor.glb missing or truncated');
  const guide = read('web/yoga-guide.js')
    .replace('/*INSTRUCTOR_BOUNDS*/', () => JSON.stringify(bounds))
    .replace('/*INSTRUCTOR_POSTERS*/', () => JSON.stringify(posters))
    .replace('/*INSTRUCTOR_PLAYER*/', () =>
      '/* '+readFileSync(asset('THREE-LICENSE.txt'),'utf8')+' */\n'+readFileSync(asset('player.min.js'),'utf8'));
  // Wellness modules share one scope in the bundle: strip ES module
  // import/export lines (Node tests import the real modules directly).
  const wellness = ['yoga-engine','sun-engine','wellness-engine','yoga-guide','yoga-ui','sun-ui','wellness-ui','category-ui']
    .map(name => name==='yoga-guide' ? guide
      : read('web/'+name+'.js').replace(/^export /gm,'').replace(/^import .*$/gm,'')).join('\n');
  const script = (bundle + read('web/models.js').replace(/^export /gm,'') + read('web/flow.js').replace(/^export /gm,'') + read('web/flight.js') + read('web/app.js').replace('/*BEAT*/',readFileSync(new URL('web/tempo.mp3',root)).toString('base64')) + '\n' + read('web/motion-nav.js') + '\n' + read('web/studio.js') + '\n' + wellness).replace(/<\/script/gi, '<\\/script');
  const html = read('web/template.html').replace('/*STYLE*/', () => read('web/style.css') + read('web/studio.css') + read('web/flight.css') + read('web/wellness.css'))
    .replace('<!--WELLNESS-->', () => read('web/wellness.html'))
    .replace('<!--STUDIO-->', () => read('web/studio.html'))
    .replace('/*SCRIPT*/', () => script);
  return {
    'web/index.html': html,
    'ios/Resources/index.html': html,
    'android/app/src/main/assets/arcade/index.html': html,
    'android/app/src/main/assets/arcade/touch.html': html.replace('<script>', '<script>window.khelboxTouchOnly=true;'),
    'tvos/arcade.js': bundle
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [path, contents] of Object.entries(build())) {
    writeFileSync(new URL(path, root), contents);
    console.log(path);
  }
}
