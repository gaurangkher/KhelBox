const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
const touchOnly=window.khelboxTouchOnly===true, native=!!window.webkit?.messageHandlers?.khelbox, receiver=/^\/[a-f0-9]{12,32}\/$/.test(location.pathname);
if(native)document.body.classList.add('native');
let mode='none',frame=null,lastFrame=0,lanes=[],calPending=false,round=null,prev=performance.now(),pointer=[],epoch=0,stream=null,model=null,raf=0,best=0;
let game;
for (const entry of arcade.catalog) $('game').add(new Option(entry.title, entry.id));
function selectGame(id) {
  game = arcade.catalog.find(entry => entry.id === id);
  $('game').value = game.id;
  document.title = 'KhelBox | ' + game.title;
  $('description').textContent = game.description;
  best = 0;
  try { best = Number(localStorage.getItem(bestKey())) || 0 } catch {}
  $('best').textContent = best;
  resetRound();
}
function bestKey() {
  return game.id === 'star-garden' ? 'khelbox-best' : 'khelbox-best-' + game.id;
}
$('game').onchange = () => selectGame($('game').value);
function send(action){window.webkit.messageHandlers.khelbox.postMessage(action)}
function fresh() {
  return frame && frame.ageMs + performance.now() - lastFrame < 800;
}
function tracking() {
  return fresh() && lanes.some(points => points.length);
}
function updatePlayers() {
  const {detected, lanes: next} = arcade.tracker.observe(frame.points, frame.secondPoints, calPending);
  const changed = next.length !== lanes.length;
  lanes = next;
  $('connection').textContent = detected === 2 ? '2 players in view' : detected ? '1 player in view' : 'Waiting for player';
  if (changed) resetRound();
}
function clearPlayers() {
  arcade.tracker.clear();
  lanes = [];
  calPending = false;
  $('calStatus').textContent = 'Calibration required';
}
function show(title,body){$('heading').textContent=title;$('instruction').textContent=body;$('overlay').hidden=false}
function buttons(){ $('camera').hidden=mode!=='none'||receiver||touchOnly; $('demo').hidden=mode!=='none'; $('calibrate').hidden=!['camera','hub'].includes(mode);$('play').hidden=mode==='none';$('play').disabled=mode!=='demo'&&!tracking();$('stop').hidden=mode==='none'||(receiver&&mode==='hub'); }
function accept(f){if(f.version!==1||!Array.isArray(f.points))return;frame=f;lastFrame=performance.now();if(fresh())updatePlayers();$('metrics').textContent=`${Number(f.fps||0).toFixed(1)} FPS · ${f.inferenceMs||0} ms inference`;}
window.khelboxFrame=f=>{if(mode==='camera')accept(f)};
window.khelboxStatus=s=>{$('metrics').textContent=s};
window.khelboxFailure=s=>{if(mode==='camera'){stop();show('Camera unavailable',s)}};
window.khelboxHub=url=>{if(mode!=='camera')return;$('hubAddress').value=url||'';$('hubPanel').hidden=!url};
function resetRound() {
  round = null;
  const duo = lanes.length === 2;
  $('secondScore').hidden = !duo;
  $('personalBest').hidden = duo;
  $('scoreLabel').textContent = duo ? 'P1 · Left' : 'Score';
  $('play').textContent = duo ? 'Play together' : 'Play';
  pointer = [];
  $('score').textContent = 0;
  $('score2').textContent = 0;
  $('time').textContent = game.duration;
  $('pause').hidden = true;
  if (mode === 'demo' || touchOnly) show('Ready to play?', game.instructions);
  else if (mode === 'none') show('How will you play?', game.instructions);
  else if (duo) {
    $('calStatus').textContent = 'P1 on the left · P2 on the right';
    show('Two players ready', 'Stay on your sides. Play the same challenge and race for the higher score.');
  } else if (lanes.length) {
    $('calStatus').textContent = '1 player ready';
    show('Ready to play?', calPending ? 'Play solo now, or have a second player stand beside you and stretch both arms out.' : game.instructions);
  } else show('Stretch both arms out', calPending ? 'Hold both arms horizontally. For two players, stand side by side.' : 'One or two players can calibrate side by side.');
  buttons();
}
function begin() {
  if (mode !== 'demo' && !tracking()) return;
  calPending = false;
  round = arcade.start(game.id, lanes.length || 1);
  pointer = [];
  $('score').textContent = 0;
  $('score2').textContent = 0;
  $('time').textContent = game.duration;
  $('overlay').hidden = true;
  prev = performance.now();
}
function stop(){epoch++;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());stream=null;$('preview').srcObject=null;model?.close();model=null;if(native&&mode==='camera')send('stop');mode='none';frame=null;clearPlayers();pointer=[];round=null;$('cameraPanel').hidden=true;$('hubPanel').hidden=true;$('preview').hidden=false;$('connection').textContent='Choose a controller';$('calStatus').textContent='Calibration required';resetRound()}
async function startCamera(){
 stop();mode='camera';const id=epoch;$('cameraPanel').hidden=false;$('preview').hidden=native;buttons();show('Getting the camera ready','Allow camera access, then step back so your shoulders and wrists are visible.');
 if(native){send('start');show('Stretch both arms out','Stand alone or side by side, then select Calibrate arms.');return}
 if(!navigator.mediaDevices?.getUserMedia){stop();show('Camera needs HTTPS','Open KhelBox using HTTPS or localhost, or use touch / mouse.');return}
 try{
  const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}});if(id!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;$('preview').srcObject=s;await $('preview').play();
  $('metrics').textContent='Loading motion model…';
  const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
  const {FilesetResolver,PoseLandmarker}=await import(base+'/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks(base+'/wasm');
  const m=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',delegate:'CPU'},runningMode:'VIDEO',numPoses:2});
  if(id!==epoch){m.close();return}model=m;show('Stretch both arms out','Stand alone or side by side, then select Calibrate arms.');let lastVideo=-1,lastInference=0,seq=0,fps=0;
  const loop=now=>{if(id!==epoch)return;try{const video=$('preview');if(video.readyState>=2&&video.currentTime!==lastVideo&&now-lastInference>=50){lastVideo=video.currentTime;const t=performance.now(),r=m.detectForVideo(video,t),ms=performance.now()-t;fps=lastInference?0.85*fps+0.15*1000/(now-lastInference):0;lastInference=now;const [points = [], secondPoints] = r.landmarks.map(body => body.map(j => ({
      x: 1 - j.x, y: j.y, confidence: Math.min(j.visibility ?? 1, j.presence ?? 1)
    })));
    accept({version:1, seq:++seq, ageMs:0, fps, inferenceMs:Math.round(ms), points, secondPoints})}raf=requestAnimationFrame(loop)}catch(e){if(id===epoch){stop();show('Tracking stopped',String(e.message||e))}}};raf=requestAnimationFrame(loop);
 }catch(e){if(id===epoch){stop();show('Camera unavailable',e.name==='NotAllowedError'?'Allow camera access in browser settings, then retry.':String(e.message||e))}}
}
async function pollHub(){const id=epoch;while(mode==='hub'&&id===epoch){const c=new AbortController(),t=setTimeout(()=>c.abort(),900);try{const r=await fetch('pose',{cache:'no-store',signal:c.signal});if(!r.ok)throw Error('Disconnected');const f=await r.json();if(id===epoch)accept(f)}catch{if(id===epoch){frame=null;$('connection').textContent='Motion hub disconnected'}}finally{clearTimeout(t)}await new Promise(r=>setTimeout(r,50))}}
$('camera').onclick=startCamera;$('demo').onclick=()=>{stop();mode='demo';$('connection').textContent='Touch / mouse mode';buttons();begin()};$('play').onclick=begin;$('reset').onclick=()=>mode==='none'?stop():resetRound();$('stop').onclick=()=>{stop();if(receiver)connectReceiver()};$('calibrate').onclick=()=>{clearPlayers();
  calPending = true;
  resetRound();
  if (fresh()) updatePlayers()};
$('copy').onclick=()=>{$('hubAddress').focus();$('hubAddress').select();try{$('hubAddress').setSelectionRange(0,999)}catch{}};
if(touchOnly)$('full').hidden=true; $('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}};if(!document.documentElement.requestFullscreen)$('full').hidden=true;
function point(e){if(mode!=='demo'||!round?.playing)return;const r=canvas.getBoundingClientRect();pointer=[{x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)}]}
canvas.addEventListener('pointermove',point);canvas.addEventListener('pointerdown',e=>{point(e);try{canvas.setPointerCapture(e.pointerId)}catch{}});for(const event of ['pointerup','pointercancel','pointerleave','lostpointercapture'])canvas.addEventListener(event,e=>{if(event!=='pointerup'||e.pointerType!=='mouse')pointer=[]});
function drawShape(shape, w, h) {
  const {type, x, y, radius, color, glow = 0} = shape;
  ctx.beginPath();
  if (type === 'ellipse') {
    ctx.ellipse(x*w, y*h, shape.width*h/2, shape.height*h/2, shape.rotation || 0, 0, Math.PI*2);
  } else {
    ctx.arc(x*w, y*h, radius*h, 0, Math.PI*2*(shape.progress ?? 1));
  }
  ctx.shadowColor = color;
  ctx.shadowBlur = glow*h;
  if (type === 'ring') {
    ctx.lineWidth = h*.008;
    ctx.strokeStyle = color;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}
function render(now){
 const dt=document.hidden?0:(now-prev)/1000;prev=now;const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,2),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);if(w<1||h<1){requestAnimationFrame(render);return}if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 $('play').disabled = mode !== 'demo' && !tracking();
 const duo = lanes.length === 2;
 const inputs = mode === 'demo' ? [pointer] : fresh() ? lanes : [];
 const boardWidth = duo ? w / 2 : w;
 const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,game.background[0]);g.addColorStop(1,game.background[1]);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 for(let i=0;i<34;i++){let x=(i*137.5%100)/100*w,y=(i*37.1%100)/100*h;ctx.fillStyle=i%3?'#8cbd771f':'#f4d98e28';ctx.beginPath();ctx.ellipse(x,y,w*.018,h*.012,i,0,Math.PI*2);ctx.fill()}
 $('pause').hidden=!(round?.playing&&mode!=='demo'&&!tracking());
 if(round?.playing){
  if (mode === 'demo' || tracking()) {
    round = arcade.tick(dt, inputs[0] || [], boardWidth/h, inputs[1] || []);
    $('score').textContent = round.score;
    if (duo) $('score2').textContent = round.second.score;
    $('time').textContent = Math.ceil(round.remaining);
  }
  if (!round.playing) {
    if (!duo) {
      best = Math.max(best, round.score);
      $('best').textContent = best;
      try { localStorage.setItem(bestKey(), best) } catch {}
    }
    show('Round complete!', round.message);
  }
 }
 if (duo) {
   ctx.fillStyle = '#ffffff55';
   ctx.fillRect(boardWidth - 1, 0, 2, h);
 }
 for (let i = 0; i < (duo ? 2 : 1); i++) {
   const board = i === 0 ? round : round?.second;
   const tint = i === 0 ? '#61f0be' : '#ffa66e';
   if (duo) {
     ctx.save();
     ctx.translate(i * boardWidth, 0);
     ctx.beginPath();
     ctx.rect(0, 0, boardWidth, h);
     ctx.clip();
     ctx.fillStyle = tint;
     ctx.fillRect(0, 0, boardWidth, h * .01);
     if (round?.playing && tracking() && !inputs[i]?.length) {
       ctx.font = 'bold ' + Math.min(h * .045, boardWidth * .065) + 'px system-ui';
       ctx.textAlign = 'center';
       ctx.fillText('P' + (i + 1) + ' · Step into view', boardWidth / 2, h * .08);
     }
   }
   for (const shape of board?.shapes || []) drawShape(shape, boardWidth, h);
   for (const p of inputs[i] || []) {
     ctx.strokeStyle = tint;
     ctx.fillStyle = tint + '88';
     ctx.lineWidth = h * .004;
     ctx.beginPath();
     ctx.arc(p.x * boardWidth, p.y * h, h * .035, 0, Math.PI*2);
     ctx.fill();
     ctx.stroke();
   }
   if (duo) ctx.restore();
 }
 requestAnimationFrame(render)
} requestAnimationFrame(render);
function connectReceiver(){mode='hub';$('connection').textContent='Connecting to motion hub';show('Connect your motion hub','One or two players can stand side by side and calibrate.');buttons();pollHub()}
selectGame(arcade.catalog[0].id);
if(receiver)connectReceiver();
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='camera')stop()});
if(!window.khelboxDev&&!native&&!receiver&&!touchOnly&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
