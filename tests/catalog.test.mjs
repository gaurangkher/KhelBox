import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,cpSync, mkdtempSync, readFileSync, mkdirSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {build, bundleGame, validate, runtimeSource} from '../scripts/build.mjs';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8').replaceAll('\r\n', '\n');

test('every checked-in platform package matches the current game sources', () => {
  for (const [path, expected] of Object.entries(build())) {
    assert.ok(read(path) === expected, `Run npm run build to refresh ${path}`);
  }
});

test('starter command creates a playable game in every package and never overwrites a file', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'khelbox-'));
  t.after(() => rmSync(cwd, {force: true, recursive: true}));
  for (const dir of ['scripts', 'web']) cpSync(new URL(dir, root), join(cwd, dir), {recursive: true});
  for (const dir of ['games', 'ios/Resources', 'android/app/src/main/assets/arcade', 'tvos']) {
    mkdirSync(join(cwd, dir), {recursive: true});
  }
  const run = (...args) => execFileSync(process.execPath, args, {cwd, stdio: 'pipe'});
  const create = id => run('scripts/create-game.mjs', id);
  assert.throws(() => create('../other'), /lowercase/);
  create('test-light');
  run('scripts/create-game.mjs', 'test-prism', '--3d');
  assert.throws(() => create('test-light'), /already exists/);
  writeFileSync(join(cwd,'games/pocket-star.kbox'),'KB1.30.0050WW960.Pocket%20Star');
  writeFileSync(join(cwd,'games/orchard.kbox'),'KB2.45.214510WWC60456.TV%20Slice');
  writeFileSync(join(cwd,'games/beacon-trail.kbox'),read('examples/beacon-trail.kbox'));
  assert.throws(() => create('pocket-star'), /already exists/);
  run('scripts/build.mjs');
  const bundle = readFileSync(join(cwd, 'tvos/arcade.js'), 'utf8');
  for (const path of ['web/index.html', 'ios/Resources/index.html',
    'android/app/src/main/assets/arcade/index.html', 'android/app/src/main/assets/arcade/touch.html']) {
    assert.ok(readFileSync(join(cwd, path), 'utf8').includes(bundle), path);
  }
  const context = vm.createContext({});
  vm.runInContext(bundle, context);
  const {arcade} = context;
  assert.equal(arcade.catalog[0].title, 'Test Light');
  assert.equal(arcade.catalog.find(g=>g.id==='pocket-star').title,'Pocket Star');
  assert.equal(arcade.catalog.find(g=>g.id==='orchard').smoothSwipes,true);
  assert.equal(arcade.catalog.find(g=>g.id==='beacon-trail').roaming,true);
  arcade.start('pocket-star');
  assert.equal(arcade.tick(.05,[{x:.5,y:.5}],1).score,10);
  const target = arcade.start('test-light').shapes[0];
  assert.equal(arcade.tick(.1, [target], 1).score, 1);
  const gem = arcade.start('test-prism').shapes[0];
  assert.ok(gem.type === 'mesh' && gem.faces.length > 0);
  arcade.tick(.1, [{x:0, y:.5}], 1);
  assert.equal(arcade.tick(.1, [{x:1, y:.5}], 1).score, 1);
});

test('build reports invalid games before packaging', () => {
  const starter = read('scripts/starter.js');
  const check = source => validate(runtimeSource() +
    '\nvar arcade = createArcade([' + bundleGame('broken', source) + ']);');
  assert.throws(() => check(starter.replace('duration: 30', 'duration: -1')), /broken.js:.*seconds/);
  assert.throws(() => check(starter.replace("'circle'", "'unsupported'")), /broken.js: Invalid shape/);
  assert.throws(() => check(starter.replace('if (hits', 'document.body; if (hits')), /broken.js: document/);
  assert.throws(() => check(starter.replace('draw({light})', 'finish() { return 1; }, draw({light})')), /finish message/);
  assert.throws(() => bundleGame('Bad ID', starter), /filename/);
});
