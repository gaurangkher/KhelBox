"""Preview the packaged arcade locally. Use npm run dev for live source edits."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

if __name__ == '__main__':
    handler = partial(SimpleHTTPRequestHandler, directory=str(Path(__file__).resolve().parent / 'web'))
    print('Open http://127.0.0.1:8080/ and choose Touch / mouse.', flush=True)
    ThreadingHTTPServer(('127.0.0.1', 8080), handler).serve_forever()
