from pathlib import Path
root=Path(__file__).resolve().parent
html=(root/'template.html').read_text().replace('/*STYLE*/',(root/'style.css').read_text())
script=(root/'engine.js').read_text().replace('export ','')+'\n'+(root/'app.js').read_text()
html=html.replace('/*SCRIPT*/',script)
(root/'index.html').write_text(html)
(root.parent/'ios/Resources/index.html').write_text(html)

arcade=root.parent/'android/app/src/main/assets/arcade'
arcade.mkdir(parents=True,exist_ok=True)
(arcade/'index.html').write_text(html)
(arcade/'touch.html').write_text(html.replace('<script>','<script>window.khelboxTouchOnly=true;',1))
