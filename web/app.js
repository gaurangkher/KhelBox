const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
const touchOnly=window.khelboxTouchOnly===true, native=!!window.webkit?.messageHandlers?.khelbox, receiver=/^\/[a-f0-9]{12,32}\/$/.test(location.pathname);
if(native)document.body.classList.add('native');
let mode='none',frame=null,lastFrame=0,cal=null,calPending=false,round=null,prev=performance.now(),pointer=[],epoch=0,stream=null,model=null,raf=0,best=0;
try{best=Number(localStorage.getItem('khelbox-best'))||0}catch{} $('best').textContent=best;
function send(action){window.webkit.messageHandlers.khelbox.postMessage(action)}
function tracking(){return frame?.ageMs<800&&performance.now()-lastFrame<800&&frame.points?.length>=33&&[15,16].some(i=>valid(frame.points[i]));}
function show(title,body){$('heading').textContent=title;$('instruction').textContent=body;$('overlay').hidden=false}
function buttons(){ $('camera').hidden=mode!=='none'||receiver||touchOnly; $('demo').hidden=mode!=='none'; $('calibrate').hidden=!['camera','hub'].includes(mode);$('play').hidden=mode==='none';$('play').disabled=mode!=='demo'&&!(cal&&tracking());$('stop').hidden=mode==='none'||(receiver&&mode==='hub'); }
function accept(f){if(f.version!==1||!Array.isArray(f.points))return;frame=f;lastFrame=performance.now();$('connection').textContent=tracking()?'Tracking player':'Waiting for player';$('metrics').textContent=`${Number(f.fps||0).toFixed(1)} FPS · ${f.inferenceMs||0} ms inference`;}
window.khelboxFrame=f=>{if(mode==='camera')accept(f)};
window.khelboxStatus=s=>{$('metrics').textContent=s};
window.khelboxFailure=s=>{if(mode==='camera'){stop();show('Camera unavailable',s)}};
window.khelboxHub=url=>{if(mode!=='camera')return;$('hubAddress').value=url||'';$('hubPanel').hidden=!url};
function resetRound(){round=null;pointer=[];$('score').textContent=0;$('time').textContent=45;$('pause').hidden=true;show(mode==='demo'?'Ready to play?':cal?'You’re ready!':'Stretch both arms out',mode==='demo'?'Move your finger or mouse to a seed and hold.':cal?'Reach for the glowing seeds with either hand.':'Calibrate with both arms extended.');buttons()}
function begin(){if(mode!=='demo'&&!(cal&&tracking()))return;round=newRound();pointer=[];$('score').textContent=0;$('time').textContent=45;$('overlay').hidden=true;prev=performance.now();}
function stop(){epoch++;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());stream=null;$('preview').srcObject=null;model?.close();model=null;if(native&&mode==='camera')send('stop');mode='none';frame=null;cal=null;calPending=false;pointer=[];round=null;$('cameraPanel').hidden=true;$('hubPanel').hidden=true;$('preview').hidden=false;$('connection').textContent='Choose a controller';$('score').textContent=0;$('time').textContent=45;$('pause').hidden=true;show(touchOnly?'Ready to play?':'How will you play?',touchOnly?'Touch and hold the glowing seeds to collect them.':'Use your body with a camera, or try the game with your mouse or finger.');buttons()}
async function startCamera(){
 stop();mode='camera';const id=epoch;$('cameraPanel').hidden=false;$('preview').hidden=native;buttons();show('Getting the camera ready','Allow camera access, then step back so your shoulders and wrists are visible.');
 if(native){send('start');show('Stretch both arms out','Once tracking is ready, select Calibrate arms.');return}
 if(!navigator.mediaDevices?.getUserMedia){stop();show('Camera needs HTTPS','Open KhelBox using HTTPS or localhost, or use touch / mouse.');return}
 try{
  const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}});if(id!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;$('preview').srcObject=s;await $('preview').play();
  $('metrics').textContent='Loading motion model…';
  const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
  const {FilesetResolver,PoseLandmarker}=await import(base+'/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks(base+'/wasm');
  const m=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',delegate:'CPU'},runningMode:'VIDEO',numPoses:1});
  if(id!==epoch){m.close();return}model=m;show('Stretch both arms out','Select Calibrate arms and hold your pose.');let lastVideo=-1,lastInference=0,seq=0,fps=0;
  const loop=now=>{if(id!==epoch)return;try{const video=$('preview');if(video.readyState>=2&&video.currentTime!==lastVideo&&now-lastInference>=50){lastVideo=video.currentTime;const t=performance.now(),r=m.detectForVideo(video,t),p=r.landmarks[0]||[],ms=performance.now()-t;fps=lastInference?0.85*fps+0.15*1000/(now-lastInference):0;lastInference=now;accept({version:1,seq:++seq,ageMs:0,fps,inferenceMs:Math.round(ms),points:p.map(j=>({x:1-j.x,y:j.y,confidence:Math.min(j.visibility??1,j.presence??1)}))})}raf=requestAnimationFrame(loop)}catch(e){if(id===epoch){stop();show('Tracking stopped',String(e.message||e))}}};raf=requestAnimationFrame(loop);
 }catch(e){if(id===epoch){stop();show('Camera unavailable',e.name==='NotAllowedError'?'Allow camera access in browser settings, then retry.':String(e.message||e))}}
}
async function pollHub(){const id=epoch;while(mode==='hub'&&id===epoch){const c=new AbortController(),t=setTimeout(()=>c.abort(),900);try{const r=await fetch('pose',{cache:'no-store',signal:c.signal});if(!r.ok)throw Error('Disconnected');const f=await r.json();if(id===epoch)accept(f)}catch{if(id===epoch){frame=null;$('connection').textContent='Motion hub disconnected'}}finally{clearTimeout(t)}await new Promise(r=>setTimeout(r,50))}}
$('camera').onclick=startCamera;$('demo').onclick=()=>{stop();mode='demo';$('connection').textContent='Touch / mouse mode';buttons();begin()};$('play').onclick=begin;$('reset').onclick=()=>mode==='none'?stop():resetRound();$('stop').onclick=()=>{stop();if(receiver)connectReceiver()};$('calibrate').onclick=()=>{cal=null;calPending=true;round=null;show('Stretch both arms out','Hold both arms horizontally until calibration succeeds.');buttons()};
$('copy').onclick=()=>{$('hubAddress').focus();$('hubAddress').select();try{$('hubAddress').setSelectionRange(0,999)}catch{}};
if(touchOnly)$('full').hidden=true; $('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}};if(!document.documentElement.requestFullscreen)$('full').hidden=true;
function point(e){if(mode!=='demo'||!round?.playing)return;const r=canvas.getBoundingClientRect();pointer=[{x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)}]}
canvas.addEventListener('pointermove',point);canvas.addEventListener('pointerdown',e=>{point(e);try{canvas.setPointerCapture(e.pointerId)}catch{}});for(const event of ['pointerup','pointercancel','pointerleave','lostpointercapture'])canvas.addEventListener(event,e=>{if(event!=='pointerup'||e.pointerType!=='mouse')pointer=[]});
function render(now){
 const dt=document.hidden?0:(now-prev)/1000;prev=now;const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,2),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);if(w<1||h<1){requestAnimationFrame(render);return}if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 if(calPending&&tracking()){const c=calibrate(frame.points);if(c){cal=c;calPending=false;$('calStatus').textContent='Calibrated';show('You’re ready!','Reach for the glowing seeds with either hand.');buttons()}}
 $('play').disabled=mode!=='demo'&&!(cal&&tracking());const points=mode==='demo'?pointer:tracking()?hands(frame.points,cal):[];
 const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#32634c');g.addColorStop(.52,'#183d34');g.addColorStop(1,'#102b2a');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 for(let i=0;i<34;i++){let x=(i*137.5%100)/100*w,y=(i*37.1%100)/100*h;ctx.fillStyle=i%3?'#8cbd771f':'#f4d98e28';ctx.beginPath();ctx.ellipse(x,y,w*.018,h*.012,i,0,Math.PI*2);ctx.fill()}
 for(let i=0;i<7;i++){const x=i*w/6,y=h*(.96+.025*Math.sin(i*2));ctx.strokeStyle='#7eb78240';ctx.lineWidth=h*.006;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x-w*.04,y-h*.16,x+w*.02,y-h*.22);ctx.stroke()}
 $('pause').hidden=!(round?.playing&&mode!=='demo'&&!tracking());
 if(round?.playing){
  if(mode==='demo'||tracking()){round=step(round,dt,points,Math.random,w/h);$('score').textContent=round.score;$('time').textContent=Math.ceil(round.remaining)}
  if(!round.playing){best=Math.max(best,round.score);$('best').textContent=best;try{localStorage.setItem('khelbox-best',best)}catch{}show('Garden complete!',`You collected ${round.score/10} seeds. Play again to beat your score.`)}
  const x=round.target.x*w,y=round.target.y*h,r=h*.085;ctx.shadowColor='#fce17a';ctx.shadowBlur=r;ctx.fillStyle='#ffdc7e';ctx.beginPath();ctx.arc(x,y,r*.67,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#fff2ba';ctx.lineWidth=h*.008;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2*Math.min(round.hold/.12,1));ctx.stroke();ctx.fillStyle='#685a32';ctx.beginPath();ctx.ellipse(x,y,r*.18,r*.39,.55,0,Math.PI*2);ctx.fill();
 }
 for(const p of points){ctx.strokeStyle='#d7ffee';ctx.fillStyle='#7be0c877';ctx.lineWidth=h*.004;ctx.beginPath();ctx.arc(p.x*w,p.y*h,h*.035,0,Math.PI*2);ctx.fill();ctx.stroke()}
 requestAnimationFrame(render)
} requestAnimationFrame(render);
function connectReceiver(){mode='hub';$('connection').textContent='Connecting to motion hub';show('Connect your motion hub','Step into view and calibrate your arms.');buttons();pollHub()}
if(receiver)connectReceiver();else if(touchOnly){show('Ready to play?','Touch and hold the glowing seeds to collect them.');buttons()}else buttons();
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='camera')stop()});
if(!native&&!receiver&&!touchOnly&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
