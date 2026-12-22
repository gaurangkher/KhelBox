import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
export const validId = id => /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) &&
  !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id);

// Each trusted game is a self-contained module with one default export.
// A private scope lets authors reuse helper names without a module loader on TV.
export function bundleGame(id, source) {
  if (!validId(id)) throw Error(`Invalid game filename: ${id}.js (use lowercase words and hyphens)`);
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
  vm.runInContext('Math.random = () => 0.5;\n' + bundle, context, {timeout: 2000});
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
      vm.runInContext(`{
        let frame = arcade.start(id);
        checkFrame(frame);
        checkFrame(arcade.tick(.05, [], .7));
        // Simulate up to 90 seconds, including the final result for short games.
        for (let i = 0; frame.playing && i < 600; i++) {
          frame = arcade.tick(.15, [{x:.5, y:.5}], 16/9);
          checkFrame(frame);
        }
        checkFrame(arcade.start(id, 2));
        checkFrame(arcade.tick(.05, [], .8, [{x:.5, y:.5}]));
      }`, context, {timeout: 2000});
    } catch (error) {
      throw Error(`games/${game.id}.js: ${error.message}`);
    }
  }
}

export function runtimeSource() {
  const geometry = read('web/geometry.js') + read('web/spatial.js');
  const engine = read('web/engine.js').replace(/^import .* from '\.\/(geometry|spatial)\.js';$/gm, '');
  return (geometry + engine).replace(/^export /gm, '');
}

export function build() {
  const files = readdirSync(new URL('games/', root)).filter(name => name.endsWith('.js')).sort();
  // Preserve the original launch game regardless of new filenames.
  files.sort((a, b) => Number(b === 'star-garden.js') - Number(a === 'star-garden.js'));
  const entries = files.map(file => bundleGame(file.slice(0, -3), read('games/' + file)));
  const engine = runtimeSource();
  const bundle = `"use strict";\n${engine}\nvar arcade = createArcade([\n${entries.join(',\n')}\n]);\n`;
  validate(bundle);
  const script = (bundle + read('web/app.js')).replace(/<\/script/gi, '<\\/script');
  const html = read('web/template.html').replace('/*STYLE*/', () => read('web/style.css'))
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
