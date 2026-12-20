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
  page.on('pageerror', error => console.error(error.message));
  page.on('console', message => {
    if (message.type() === 'error') console.error(message.text());
  });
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
  await page.locator('#stop').click();
  await page.locator('#camera').click();
  await page.waitForFunction(() =>
    document.querySelector('#metrics').textContent.includes('inference') ||
    ['Camera unavailable', 'Tracking stopped'].includes(document.querySelector('#heading').textContent)
  );
  assert.match(await page.locator('#metrics').textContent(), /inference/,
    await page.locator('#instruction').textContent());
  await page.locator('#stop').click();
  assert.equal(await page.locator('#preview').evaluate(video => video.srcObject), null);
  console.log('Packaged game passed mouse, synthetic camera inference and camera stop checks.');
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true });
}
