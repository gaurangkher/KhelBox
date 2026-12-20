#!/usr/bin/env python3
"""Local browser preview; no camera. Use mouse mode."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parent / 'android/app/src/main/assets/web'
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(ROOT),**kwargs)
    def do_GET(self):
        if self.path=='/pose':
            body=json.dumps(dict(version=1,seq=0,points=[],fps=0,inferenceMs=0,ageMs=999999)).encode()
            self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
        else: super().do_GET()
if __name__=='__main__':
    print('Open http://127.0.0.1:8080/ and click Try mouse demo.',flush=True)
    ThreadingHTTPServer(('127.0.0.1',8080),Handler).serve_forever()
