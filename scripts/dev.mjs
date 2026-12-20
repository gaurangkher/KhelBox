import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {build} from './build.mjs';

createServer((request, response) => {
  const path = request.url.split('?')[0];
  response.setHeader('Cache-Control', 'no-store');
  try {
    if (path === '/' || path === '/index.html') {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(build()['web/index.html'].replace('<script>', '<script>window.khelboxDev=true;'));
    } else if (path === '/icon.png' || path === '/manifest.webmanifest') {
      response.setHeader('Content-Type', path === '/icon.png' ? 'image/png' : 'application/manifest+json');
      response.end(readFileSync(new URL('../web' + path, import.meta.url)));
    } else {
      response.writeHead(404).end();
    }
  } catch (error) {
    response.writeHead(500, {'Content-Type': 'text/plain; charset=utf-8'}).end(error.stack);
  }
}).listen(8080, '127.0.0.1', () => console.log('Open http://127.0.0.1:8080/ and refresh after edits.'));
