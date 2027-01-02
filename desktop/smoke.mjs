import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from 'playwright-core';

const profile = await mkdtemp(join(tmpdir(), 'khelbox-test-'));
let app;
try {
  app = await electron.launch({
    executablePath: resolve(process.argv[2]),
    args: ['--use-fake-device-for-media-stream', '--user-data-dir=' + profile],
    timeout: 30000
  });
  const page = await app.firstWindow();
  page.on('pageerror', error => console.log('::error::pageerror: ' + error.message));
  page.on('console', message => {
    if (message.type() === 'error') console.error(message.text());
  });
  await page.locator('#game').selectOption('tempo-circuit');
  await page.locator('#course').selectOption({label:'Arms only'});
  await page.locator('#rounds').selectOption('1');
  assert.equal(await page.locator('#time').innerText(),'1:36');
  await page.getByRole('button',{name:'Follow along'}).click();
  await page.waitForFunction(()=>round?.shapes.some(s=>s.text==='Overhead reaches'));
  const voice=page.locator('#voiceToggle');
  await page.waitForFunction(()=>window.speechSynthesis?.speaking,null,{timeout:5000});
  await voice.click();
  assert.equal(await voice.getAttribute('aria-pressed'),'false');
  await voice.click();
  assert.equal(await voice.getAttribute('aria-pressed'),'true');
  const music=page.locator('#beatToggle');
  await page.locator('#beatToggle[data-playing="true"]').waitFor({timeout:5000});
  await music.click();
  assert.equal(await music.getAttribute('data-playing'),'false');
  await music.click();
  assert.equal(await music.getAttribute('data-playing'),'true');
  await page.locator('#workPause').click();
  assert.equal(await music.getAttribute('data-playing'),'false');
  assert.equal(await page.locator('#heading').innerText(),'Circuit paused');
  await page.locator('#workPause').click();
  assert.equal(await music.getAttribute('data-playing'),'true');
  await page.locator('#stop').click();
  assert.equal(await music.getAttribute('data-playing'),'false');
  console.log('Tempo Circuit passed course selection, timing, guided workout and pause');
  await page.locator('#game').selectOption('ion-drift');
  await page.getByRole('button',{name:'Launch mission'}).click();
  await page.keyboard.down('Space');
  await page.waitForFunction(() => round?.score===250, null, {timeout:15000});
  await page.keyboard.up('Space');
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => round.shapes[0].flight.altitude>27);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => round.shapes[0].flight.agl<.1);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.press('Escape');
  await page.locator('#ionResume').waitFor({state:'visible'});
  const pausedAt = await page.evaluate(() => round.remaining);
  await page.locator('#ionSound').click();
  assert.equal(await page.evaluate(() => round.remaining),pausedAt);
  await page.locator('#ionResume').click();
  await page.waitForFunction(t => round.remaining<t, pausedAt);
  await page.locator('#ionPause').click();
  await page.locator('#ionAbort').click();
  await page.locator('#game').selectOption('star-garden');
  console.log('Ion Drift passed launch, boost, relay, climb, landing, pause, resume and exit');
  await page.locator('#demo').click();
  const target = await page.evaluate(() => {
    const rect = document.querySelector('#canvas').getBoundingClientRect();
    return { x: rect.left + round.shapes[0].x * rect.width, y: rect.top + round.shapes[0].y * rect.height };
  });
  await page.mouse.move(target.x, target.y);
  await page.waitForFunction(() => document.querySelector('#score').textContent === '10');
  await page.locator('#game').selectOption('meteor-catch');
  assert.equal(await page.locator('#time').textContent(), '30');
  await page.locator('#play').click();
  await page.waitForFunction(() => round?.shapes.length > 1);
  await page.locator('#game').selectOption('sky-harvest');
  await page.locator('#play').click();
  await page.waitForFunction(() => {
    if (round.score >= 10) return true;
    // Cross the current fruit center in one render interval, including on slow CI machines.
    const fruit = round.shapes.find(s => s.type === 'fruit' && s.radius && s.y > .22 && s.y < .58);
    if (!fruit) return false;
    const canvas = document.querySelector('#canvas');
    const rect = canvas.getBoundingClientRect();
    for (const x of [.02, .98]) {
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        isPrimary: true, clientX: rect.left + x*rect.width, clientY: rect.top + fruit.y*rect.height
      }));
    }
    return false;
  });
  assert.ok(Number(await page.locator('#score').textContent()) >= 10);
  await page.locator('#stop').click();
  await page.locator('#openStudio').click();
  await page.locator('#newBtn').click();
  await page.getByRole('button',{name:/Blank game/}).click();
  await page.locator('#projectTitle').fill('Moon Pop');
  await page.locator('#projectTitle').press('Enter');
  await page.getByRole('button',{name:'Add Star'}).click();
  await page.locator('#piecePoints').selectOption({label:'+25'});
  await page.locator('#testBtn').click();
  await page.locator('#stage').hover();
  await page.waitForFunction(() => document.querySelector('#stageScore').textContent==='25');
  await page.locator('#testBtn').click();
  await page.locator('#shareBtn').click();
  const code = await page.getByLabel('Game code').inputValue();
  assert.match(code,/^KB1\./);
  await page.locator('#closeDialog').click();
  await page.locator('#installBtn').click();
  await page.locator('#demo').click();
  await page.locator('#canvas').hover();
  await page.waitForFunction(() => document.querySelector('#score').textContent==='25');
  await page.locator('#stop').click();
  await page.locator('#camera').click();
  await page.waitForFunction(() =>
    document.querySelector('#metrics').textContent.includes('inference') ||
    ['Camera unavailable', 'Tracking stopped'].includes(document.querySelector('#heading').textContent)
  );
  assert.match(await page.locator('#metrics').textContent(), /inference/,
    await page.locator('#instruction').textContent());
  assert.ok(await page.evaluate(() => !!cameraSession && Array.isArray(frame.handPoints)));
  console.log('Background inference:', await page.evaluate(() => cameraSession.background));
  await page.locator('#stop').click();
  assert.ok(await page.evaluate(() => !cameraSession));
  assert.equal(await page.locator('#preview').evaluate(video => video.srcObject), null);
  await page.locator('#openStudio').click();
  await page.locator('#importBtn').click();
  await page.getByLabel('Game code').fill(code);
  await page.getByRole('button',{name:'Open in Studio'}).click();
  assert.equal(await page.locator('#projectTitle').inputValue(),'Moon Pop');
  await page.reload();
  await page.locator('#exitStudio').click();
  assert.ok((await page.locator('#game option').allTextContents()).includes('Moon Pop'));
  console.log('Studio passed blank project, playtest, scoring, import and persistence checks.');
  console.log('Packaged game passed mouse, 3D swipe, synthetic camera inference and camera stop checks.');
  await page.locator('#openStudio').click();
  await page.locator('#new3DBtn').click();
  await page.getByRole('button',{name:/Blank 3D/}).click();
  await page.getByRole('button',{name:'Add Melon'}).click();
  await page.locator('#pieceMove').selectOption({label:'Still'});
  await page.locator('#depthView').click();
  await page.locator('#stage').press('ArrowDown');
  await page.locator('#depthView').click();
  assert.equal(await page.locator('#depth').inputValue(),'4');
  await page.locator('#shareBtn').click();
  const scene = await page.getByLabel('Game code').inputValue();
  assert.match(scene,/^KB2\./);
  await page.locator('#closeDialog').click();
  await page.locator('#motionTest').click();
  await page.waitForFunction(() => document.querySelector('#metrics').textContent.includes('inference') && !!frame);
  assert.ok(await page.evaluate(() => !!cameraSession && !!game.smoothSwipes));
  await page.getByRole('button',{name:'Back to Studio'}).click();
  assert.ok(await page.evaluate(() => !cameraSession && !arcade.catalog.some(g=>g.id.startsWith('studio-preview-'))));
  assert.equal(await page.locator('#depth').inputValue(),'4');
  await page.locator('#importBtn').click();
  await page.getByLabel('Game code').fill(scene);
  await page.getByRole('button',{name:'Open in Studio'}).click();
  await page.locator('#installBtn').click();
  await page.locator('#demo').click();
  const rect = await page.locator('#canvas').boundingBox();
  for (const x of [.2,.8]) await page.mouse.move(rect.x+x*rect.width,rect.y+.5*rect.height);
  await page.waitForFunction(() => document.querySelector('#score').textContent==='10');
  console.log('3D Studio passed model, depth, draft camera, import and slicing checks.');
  await page.locator('#stop').click();
  await page.locator('#openStudio').click();
  await page.locator('#new3DBtn').click();
  await page.getByRole('button',{name:/Blank world/}).click();
  await page.locator('#importModel').click();
  await page.getByLabel('3D model file').setInputFiles(resolve('examples/Beacon.obj'));
  await page.getByRole('button',{name:'Add to scene'}).click({timeout:5000});
  assert.equal(await page.locator('#pieceKind').inputValue(),'6');
  await page.locator('#testBtn').click();
  await page.keyboard.down('w');
  await page.waitForFunction(()=>document.querySelector('#stageScore').textContent==='10',null,{timeout:8000});
  await page.keyboard.up('w');
  await page.locator('#testBtn').click();
  await page.locator('#shareBtn').click();
  const worldCode=await page.getByLabel('Game code').inputValue();
  assert.match(worldCode,/^KB3\./);
  await app.close();
  app=await electron.launch({
    executablePath:resolve(process.argv[2]),
    args:['--user-data-dir='+join(profile,'fresh')]
  });
  const fresh=await app.firstWindow();
  await fresh.locator('#openStudio').click();
  await fresh.locator('#importBtn').click();
  await fresh.getByLabel('Game code').fill(worldCode);
  await fresh.getByRole('button',{name:'Open in Studio'}).click();
  assert.ok(await fresh.getByRole('button',{name:'Add Beacon'}).isVisible());
  await fresh.locator('#installBtn').click();
  await fresh.reload();
  await fresh.locator('#demo').click();
  const forward = fresh.getByRole('button',{name:'Forward'});
  await forward.hover();
  await fresh.mouse.down();
  await fresh.waitForFunction(()=>document.querySelector('#score').textContent==='10',null,{timeout:8000});
  await fresh.mouse.up();
  console.log('World passed OBJ import, navigation, scoring, fresh profile transfer and arcade reload.');
} catch (error) {
  for (const line of String(error.stack || error).split('\n').slice(0, 12)) {
    console.log('::error::smoke: ' + line);
  }
  throw error;
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true });
}
