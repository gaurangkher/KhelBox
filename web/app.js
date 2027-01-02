const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
const touchOnly=window.khelboxTouchOnly===true, native=!!window.webkit?.messageHandlers?.khelbox, receiver=/^\/[a-f0-9]{12,32}\/$/.test(location.pathname);
if(native)document.body.classList.add('native');
let mode='none',frame=null,lastFrame=0,lanes=[],calPending=false,round=null,prev=performance.now(),pointer=[],epoch=0,stream=null,cameraSession=null,best=0;
let motionEnabled=receiver, source=null, navigationFrame=null, navigationTime=0;
let game, flight, stroke = 0;
let workoutPaused=false;
// Decode only when an interval session starts. The same buffer loops offline
// in the browser, native web views and the packaged desktop app.
function workoutMusic(){
  const toggle=$('beatToggle'),slider=$('beatLevel');
  let ac,gain,source,buffer,loading,playing=false,enabled=true,offset=0,started=0,rest=false,ducked=false;
  function level(){
    if(gain)gain.gain.setTargetAtTime(Number(slider.value)/100*(rest ? .43 : 1)*(ducked ? .23 : 1),ac.currentTime,.16);
  }
  function stop(reset=false){
    playing=false;
    if(source){
      offset=(offset+ac.currentTime-started)%buffer.duration;
      source.stop();source.disconnect();source=null;
      toggle.dataset.playing='false';
    }
    if(reset)offset=0;
  }
  function play(){
    if(!enabled||playing||!round?.playing||!game.courses||workoutPaused||document.hidden)return;
    playing=true;
    try{
      if(!ac){
        ac=new AudioContext();
        gain=ac.createGain();gain.gain.value=0;gain.connect(ac.destination);
      }
      ac.resume().catch(failed);
      if(buffer)start();
      else if(!loading){
        const bytes=Uint8Array.from(atob('/*BEAT*/'),v=>v.charCodeAt(0));
        loading=ac.decodeAudioData(bytes.buffer).then(data=>{buffer=data;start()}).catch(failed);
      }
    }catch{failed()}
  }
  function start(){
    if(!playing||source)return;
    source=ac.createBufferSource();source.buffer=buffer;source.loop=true;
    source.connect(gain);level();started=ac.currentTime;source.start(0,offset);
    toggle.dataset.playing='true';
  }
  function failed(){
    stop();loading=null;enabled=false;toggle.textContent='Retry music';toggle.setAttribute('aria-pressed','false');
  }
  function setEnabled(value){
    enabled=value;toggle.textContent=enabled?'♫ Music on':'♫ Music off';
    toggle.setAttribute('aria-pressed',String(enabled));
    if(enabled)play();else stop();
  }
  toggle.onclick=()=>{if(!enabled&&!Number(slider.value))slider.value=35;setEnabled(!enabled);level()};
  slider.oninput=()=>{setEnabled(Number(slider.value)>0);level()};
  return {play,stop,duck(value){ducked=value;level()},sync(active,recovery){
    if(rest!==recovery){rest=recovery;level()}
    if(!active)stop();else play();
  }};
}
let soundtrack;
function voiceCoach(){
  const button=$('voiceToggle'),speech=window.speechSynthesis;
  const bridge=window.TempoSpeech;
  const supported=native||bridge||speech&&window.SpeechSynthesisUtterance;
  let enabled=!!supported,current=null,timeout;
  function status(){
    button.textContent=enabled?'Voice on':supported?'Voice off':'No voice';
    button.disabled=!supported;
    button.setAttribute('aria-pressed',String(enabled));
  }
  function finish(){
    clearTimeout(timeout);current=null;soundtrack.duck(false);
  }
  function stop(){
    if(!current)return;
    finish();
    if(native)send('voice:');
    else if(bridge)bridge.speak('');
    else speech.cancel();
  }
  function failed(){
    finish();enabled=false;status();
    button.textContent='Retry voice';
    button.title='Check for an installed English speech voice';
  }
  function speak(line){
    if(!enabled||!line||document.hidden)return;
    stop();
    const token=current={};
    soundtrack.duck(true);
    const done=()=>{if(token===current)finish()};
    timeout=setTimeout(done,Math.max(2000,450+line.split(' ').length*420));
    try{
      if(native)return send('voice:'+line);
      if(bridge)return bridge.speak(line);
      const msg=new SpeechSynthesisUtterance(line);
      msg.lang='en-US';msg.rate=1.02;
      const local=speech.getVoices().find(v=>v.localService&&/^en[-_]/i.test(v.lang));
      if(local)msg.voice=local;
      msg.onend=done;
      msg.onerror=()=>{if(token===current)failed()};
      token.msg=msg;
      speech.speak(msg);
    }catch{failed()}
  }
  window.tempoSpeechError=failed;
  button.onclick=()=>{
    enabled=!enabled;status();
    if(enabled)speak('Voice coach on.');else stop();
  };
  status();
  return {speak,stop};
}
let speaker;


function planOptions(){
  return {course:Number($('course').value),rounds:Number($('rounds').value),guided:mode==='demo'};
}
function workClock(seconds){return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}
function updatePlan(defaults=false){
  const c=game.courses[Number($('course').value)];
  if(defaults)$('rounds').value=String(c.rounds);
  const seconds=c.seconds*Number($('rounds').value)+6;
  $('workTimes').textContent=Math.floor(seconds/60)+'m '+seconds%60+'s   ·   '+c.work+'s work   /   '+c.rest+'s recovery';
  $('moveList').textContent=c.moves.join('   •   ');
  $('time').textContent=workClock(seconds);
}
function setupWorkout(){
  const active=!!game.courses;
  $('stop').textContent=active?'Change mode':'Stop camera / change mode';
  document.body.classList.toggle?.('tempo',active);
  $('workout').hidden=!active;
  $('beatPanel').hidden=!active;
  if(active){soundtrack??=workoutMusic();speaker??=voiceCoach()}
  if(!active){
    if(!flight?.active){$('demo').textContent='Touch / mouse';$('camera').textContent='Start camera'}
    return;
  }
  $('course').replaceChildren(...game.courses.map((c,i)=>new Option(c.name,String(i))));
  $('rounds').replaceChildren(...Array.from({length:8},(_,i)=>new Option(String(i+1),String(i+1))));
  $('course').onchange=()=>updatePlan(true);
  $('rounds').onchange=()=>updatePlan();
  updatePlan(true);
}
function pauseWorkout(value){
  workoutPaused=value;
  if(value)arcade.clearInput();
  $('workPause').textContent=value?'Resume':'Pause';
  if(game?.courses && round?.playing){
    if(value){soundtrack.stop();speaker.stop()}else soundtrack.play();
    if(value)show('Circuit paused','Resume when you are ready.');
    else $('overlay').hidden=true;
    prev=performance.now();
  }
}
$('workPause').onclick=()=>pauseWorkout(!workoutPaused);

const pointerPath = [];
const studioKey = 'khelbox-studio-library-v1';
const studioLibrary = new Map();
try {
  const saved = JSON.parse(localStorage.getItem(studioKey) || '[]');
  for (const {id,code} of saved.slice(0,100)) {
    try { arcade.addProject(id,code); studioLibrary.set(id,code) } catch {}
  }
} catch {}
for (const entry of arcade.catalog) $('game').add(new Option(entry.title, entry.id));
function selectGame(id) {
  if((id==='ion-drift'||id==='tempo-circuit') && mode==='demo')stop();
  game = arcade.catalog.find(entry => entry.id === id);
  if(game.id==='ion-drift') flight??=flightDeck();
  flight?.select(game.id==='ion-drift');
  setupWorkout();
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
$('game').onchange = () => {
  selectGame($('game').value);
  try {history.replaceState(null,'',location.pathname+location.search+'#'+game.id)} catch {}
};
function send(action){window.webkit.messageHandlers.khelbox.postMessage(action)}
function fresh() {
  return frame && frame.ageMs + performance.now() - lastFrame < 800;
}
function tracking() {
  return fresh() && (game.bodyTracking ? arcade.tracker.poses.some(Boolean) : lanes.some(points => points.length));
}
function updatePlayers(sampleMs) {
  const {detected, lanes: next} = arcade.tracker.observe(
    frame.points, frame.secondPoints, calPending, frame.handPoints, frame.imageAspect, sampleMs);
  const changed = next.length !== lanes.length;
  lanes = next;
  const status = detected === 2 ? '2 players' : detected ? '1 player' : 'Waiting for player';
  const poses = arcade.tracker.poses.filter(Boolean);
  const count = poses.reduce((sum, pose) => sum + pose.hands.length, 0);
  const detail = frame.handPoints ? count + (count === 1 ? ' hand' : ' hands') : 'pose only';
  $('connection').textContent = poses.some(p => p.depth) ? status + ' · 3D · ' + detail : status;
  if (changed) resetRound();
}
function clearPlayers() {
  arcade.tracker.clear();
  lanes = [];
  calPending = false;
  $('calStatus').textContent = 'Calibration required';
}
function show(title,body){
  if(flight?.active)document.body.classList.remove('ionMenu');
  $('heading').textContent=title;$('instruction').textContent=body;$('overlay').hidden=false}
function buttons(){ $('camera').hidden=mode!=='none'||receiver||touchOnly; $('demo').hidden=mode!=='none'; $('calibrate').hidden=!['camera','hub'].includes(mode);$('play').hidden=mode==='none';$('play').disabled=mode!=='demo'&&!tracking();$('stop').hidden=mode==='none'||(receiver&&mode==='hub'); }
function accept(f,sampleMs=performance.now()) {
  if (f.version !== 1 || !Array.isArray(f.points)) return;
  if (source === 'hub' && f.seq != null && f.seq === navigationFrame?.seq) return;
  navigationFrame=f;
  navigationTime=performance.now();
  if(mode!=='hub' && mode!=='camera')return;
  frame = f;
  lastFrame = performance.now();
  if (fresh()) updatePlayers(sampleMs);
  else arcade.clearInput();
  $('metrics').textContent = `${Number(f.fps||0).toFixed(1)} FPS · ${f.inferenceMs||0} ms inference`;
}
window.khelboxFrame=f=>{if(source==='camera')accept(f)};
window.khelboxStatus=s=>{$('metrics').textContent=s};
window.khelboxFailure=s=>{if(source==='camera')cameraFailed(s)};
window.khelboxHub=url=>{if(mode!=='camera')return;$('hubAddress').value=url||'';$('hubPanel').hidden=!url};
// A single control surface follows the active game. Camera play uses the
// same movement axes, derived separately for each player's calibrated pose.
let drivePanel;
function travelControls(container) {
  if(!drivePanel) {
    const panel=document.createElement('div'), keys=new Set(), fingers=new Map();
    panel.className='travel';
    const codes={ArrowLeft:'a',ArrowRight:'d',ArrowDown:'s',ArrowUp:'w',KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',KeyQ:'q',KeyE:'e'};
    const reset=()=>{keys.clear();fingers.clear()};
    window.addEventListener('blur',reset);
    document.addEventListener('visibilitychange',reset);
    for(const type of ['keydown','keyup']) window.addEventListener(type,e=>{
      const key=codes[e.code];
      if(!key||!panel.isConnected||e.metaKey||e.ctrlKey||e.altKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
      e.preventDefault();
      if(type==='keydown')keys.add(key);else keys.delete(key);
    });
    for(const [key,text,name] of [['a','↶','Turn left'],['w','↑','Forward'],['s','↓','Back up'],['d','↷','Turn right']]) {
      const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',name);b.textContent=text;
      b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);fingers.set(e.pointerId,key)};
      b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>fingers.delete(e.pointerId);
      panel.append(b);
    }
    drivePanel={panel,reset,read(){
      const down=k=>Number(keys.has(k)||[...fingers.values()].includes(k));
      return {walk:down('w')-down('s'),turn:down('d')-down('a'),strafe:down('e')-down('q')};
    }};
  }
  drivePanel.reset();container.append(drivePanel.panel);
}
function endTravel() {if(drivePanel){drivePanel.reset();drivePanel.panel.remove()}}

function resetRound() {
  speaker?.stop();
  soundtrack?.stop(true);
  workoutPaused=false;
  $('workPause').hidden=true;
  document.body.classList.remove?.('working','guided');
  endTravel();
  round = null;
  const duo = lanes.length === 2;
  $('secondScore').hidden = !duo;
  $('personalBest').hidden = duo;
  $('scoreLabel').textContent = duo ? 'P1 · Left' : 'Score';
  $('play').textContent = duo ? 'Play together' : 'Play';
  pointer = [];
  pointerPath.length = 0;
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
  if(flight?.active)flight.menu();
  if(game.courses){
    updatePlan();
    $('demo').textContent='Follow along';
    $('camera').textContent='Train with camera';
    $('personalBest').hidden=true;
    $('scoreLabel').textContent=duo?'P1 · Left':'Reps';
    if(mode==='none')show('Choose your circuit',touchOnly?'Follow the timed coach without scoring.':'Camera counts reps for one or two. Follow along runs without scoring.');
    if(mode==='demo')show('Follow along','Animated coach and timer only. Change mode to enable camera feedback.');
    if(duo)show('Two players ready','Stay on your sides. Each player gets individual cues and reps count toward a team total.');
  }
}
function begin() {
  if (mode !== 'demo' && !tracking()) return;
  calPending = false;
  round = arcade.start(game.id, lanes.length || 1,game.courses?planOptions():undefined);
  if(game.courses){
    document.body.classList.add('working');
    document.body.classList.toggle('guided',mode==='demo');
    $('workPause').hidden=false;
    pauseWorkout(false);
    speaker.speak(round.voice);
    $('connection').textContent=mode==='demo'?'Guided session':$('connection').textContent;
  }
  if(flight?.active) flight.start();
  else if(game.roaming && mode==='demo') travelControls(canvas.parentElement);
  pointer = [];
  pointerPath.length = 0;
  $('score').textContent = 0;
  $('score2').textContent = 0;
  $('time').textContent = game.courses?workClock(round.remaining):round.remaining;
  $('overlay').hidden = true;
  prev = performance.now();
}
function releaseSource(){
 epoch++;cameraSession?.close();cameraSession=null;
 stream?.getTracks().forEach(t=>t.stop());stream=null;$('preview').srcObject=null;
 if(native&&source==='camera')send('stop');
 source=null;navigationFrame=null;
}
function cameraFailed(message){
 motionEnabled=false;stop();updateMotionButton();
 $('motionMessage').textContent=message;
 show('Camera unavailable',message);
}
function stop(){if(!motionEnabled)releaseSource();mode='none';frame=null;clearPlayers();pointer=[];round=null;$('cameraPanel').hidden=true;$('hubPanel').hidden=true;$('preview').hidden=false;$('connection').textContent='Choose a controller';$('calStatus').textContent='Calibration required';resetRound()}
// The same detectors run inside a worker or directly on older browsers.
async function loadDetector({base, poseURL, handURL}) {
  const {FilesetResolver, PoseLandmarker, HandLandmarker} = await import(base+'/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(base+'/wasm');
  const options = modelAssetPath => ({baseOptions:{modelAssetPath,delegate:'CPU'},runningMode:'VIDEO'});
  const body = await PoseLandmarker.createFromOptions(files,{...options(poseURL),numPoses:2});
  let hands, capacity = 2;
  try { hands = await HandLandmarker.createFromOptions(files,{...options(handURL),numHands:4}) }
  catch (error) { console.warn('Hand model unavailable, using body landmarks', error) }
  return {
    async detect(image,time,players) {
      // Searching for a missing second player forces extra detection passes.
      // Restore full capacity between rounds so another player can calibrate.
      if (capacity !== players) {
        await body.setOptions({numPoses:players});
        await hands?.setOptions({numHands:2*players});
        capacity = players;
      }
      const [points = [],secondPoints] = cameraJoints(body.detectForVideo(image,time));
      let handPoints;
      if (hands) {
        try { handPoints = cameraJoints(hands.detectForVideo(image,time),true,true) }
        catch (error) {
          console.warn('Hand tracking stopped, keeping body tracking', error);
          hands.close();
          hands = null;
        }
      }
      return {points,secondPoints,handPoints};
    },
    close() { hands?.close(); body.close() }
  };
}

function cameraWorker() {
  let detector;
  self.onmessage = async ({data}) => {
    try {
      if (data.config) {
        detector = await loadDetector(data.config);
        self.postMessage({ready:true});
      } else {
        self.postMessage(await detector.detect(data.image,data.time,data.players));
      }
    } catch (error) {
      self.postMessage({error:String(error)});
    } finally {
      data.image?.close();
    }
  };
}

function runTracking(video) {
  const absolute = path => new URL(path,location.href).href;
  const config = {
    base:absolute('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/').slice(0,-1),
    poseURL:absolute('https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'),
    handURL:absolute('https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task')
  };
  let worker, detector, timer, callback, closed = false;
  let lastVideo = -1, started = 0, seq = 0, fps = 0, busy = false, pending = false;
  const videoClock = typeof video.requestVideoFrameCallback === 'function';
  function schedule() {
    callback = videoClock ? video.requestVideoFrameCallback(onFrame) : requestAnimationFrame(onFrame);
  }
  function cancel() {
    if (callback == null) return;
    if (videoClock) video.cancelVideoFrameCallback(callback);
    else cancelAnimationFrame(callback);
    callback = null;
  }
  function onFrame() {
    if (closed) return;
    schedule();
    if (video.readyState < 2 || (!videoClock && video.currentTime === lastVideo)) return;
    lastVideo = video.currentTime;
    if (busy) pending = true;
    else sample();
  }
  function ready() {
    if (mode==='camera' && !round?.playing) show('Stretch both arms out','Stand alone or side by side, then select Calibrate arms.');
    schedule();
  }
  function finish(result) {
    if (closed) return;
    accept({...result, version:1, seq:++seq, ageMs:0, fps,
      inferenceMs:Math.round(performance.now()-started), imageAspect:video.videoWidth/video.videoHeight},started);
    busy = false;
    if (pending) sample();
  }
  // One in-flight frame at most. Always read the newest camera image instead
  // of building up an inference backlog on a slow device.
  async function sample() {
    pending = false;
    busy = true;
    const time = performance.now();
    if (started) {
      const current = 1000/Math.max(1,time-started);
      fps = fps ? .85*fps + .15*current : current;
    }
    started = time;
    const players = game.smoothSwipes && round?.playing && !round.second ? 1 : 2;
    try {
      if (!worker) return finish(await detector.detect(video,time,players));
      const image = await createImageBitmap(video);
      if (closed || !worker) { image.close(); return }
      worker.postMessage({image,time,players},[image]);
    } catch (error) {
      if (closed) return;
      if (worker) fallback(error);
      else cameraFailed(String(error))
    }
  }
  async function fallback(error) {
    if (closed) return;
    clearTimeout(timer);
    cancel();
    busy = pending = false;
    worker?.terminate();
    worker = null;
    if (error) console.warn('Using main-thread tracking',error);
    try {
      const local = await loadDetector(config);
      if (closed) { local.close(); return }
      detector = local;
      ready();
    } catch (error) {
      if (!closed) cameraFailed(String(error))
    }
  }
  if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function') {
    // Keep the standalone web page self-contained. Only bundled code runs here.
    const source = [cameraJoints.toString(),loadDetector.toString(),'('+cameraWorker.toString()+')()'];
    let url;
    try {
      url = URL.createObjectURL(new Blob(source,{type:'text/javascript'}));
      worker = new Worker(url);
      worker.onmessage = ({data}) => {
        if (closed || !worker) return;
        if (data.error) fallback(data.error);
        else if (data.ready) { clearTimeout(timer); ready() }
        else finish(data);
      };
      worker.onerror = event => { if (worker) fallback(event.message) };
      timer = setTimeout(() => fallback('Worker startup timed out'),30000);
      worker.postMessage({config});
    } catch (error) { fallback(error) }
    finally { if (url) URL.revokeObjectURL(url) }
  } else fallback();
  return {
    get background() { return !!worker },
    close() {
      closed = true;
      clearTimeout(timer);
      cancel();
      worker?.terminate();
      detector?.close();
    }
  };
}
async function startCamera(navigationOnly=false){
 if(navigationOnly!==true){
  stop();mode='camera';
 }
 if(source==='camera'){buttons();$('cameraPanel').hidden=mode!=='camera';return}
 source='camera';const id=epoch;$('cameraPanel').hidden=mode!=='camera';$('preview').hidden=native;buttons();if(mode==='camera')show('Getting the camera ready','Allow camera access, then step back so your shoulders and wrists are visible.');
 if(native){send('start');if(mode==='camera')show('Stretch both arms out','Stand alone or side by side, then select Calibrate arms.');return}
 if(!navigator.mediaDevices?.getUserMedia){cameraFailed('Open KhelBox using HTTPS or localhost to use the camera.');return}
 try{
  const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}});if(id!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;$('preview').srcObject=s;await $('preview').play();if(id!==epoch)return;
  $('metrics').textContent='Loading motion model…';
  cameraSession = runTracking($('preview'));
 }catch(e){if(id===epoch){cameraFailed(e.name==='NotAllowedError'?'Allow camera access in browser settings, then retry.':String(e.message||e))}}
}
async function pollHub() {
  const id = epoch;
  while (source === 'hub' && id === epoch) {
    const start = performance.now(), controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),900);
    try {
      const response = await fetch('pose',{cache:'no-store',signal:controller.signal});
      if (!response.ok) throw Error('Disconnected');
      const data = await response.json();
      if (id === epoch) accept(data);
    } catch {
      if (id === epoch) {
        frame = null;navigationFrame=null;
        arcade.clearInput();
        $('connection').textContent = 'Motion hub disconnected';
      }
    } finally { clearTimeout(timeout) }
    const delay = frame ? Math.max(0,1000/30 - (performance.now()-start)) : 250;
    await new Promise(resolve => setTimeout(resolve,delay));
  }
}
$('camera').onclick=startCamera;$('demo').onclick=()=>{stop();mode='demo';$('connection').textContent='Touch / mouse mode';buttons();begin()};$('play').onclick=begin;$('reset').onclick=()=>mode==='none'?stop():resetRound();$('stop').onclick=()=>{if(source==='camera'){motionEnabled=false;updateMotionButton()}stop();if(receiver)connectReceiver()};$('calibrate').onclick=()=>{clearPlayers();
  calPending = true;
  resetRound();
  if (fresh()) updatePlayers()};
$('copy').onclick=()=>{$('hubAddress').focus();$('hubAddress').select();try{$('hubAddress').setSelectionRange(0,999)}catch{}};
if(touchOnly)$('full').hidden=true; $('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}};if(!document.documentElement.requestFullscreen)$('full').hidden=true;
function point(e) {
  if (mode !== 'demo' || !round?.playing || e.isPrimary === false) return;
  const rect = canvas.getBoundingClientRect();
  const p = {id: stroke, x: clamp((e.clientX-rect.left)/rect.width, 0, 1),
             y: clamp((e.clientY-rect.top)/rect.height, 0, 1)};
  pointer = [p];
  pointerPath.push(p);
  if (pointerPath.length > 64) pointerPath.shift();
}
canvas.addEventListener('pointermove', point);
canvas.addEventListener('pointerdown', e => {
  if (e.isPrimary === false) return;
  stroke++;
  point(e);
  try { canvas.setPointerCapture(e.pointerId) } catch {}
});
for (const event of ['pointerup','pointercancel','pointerleave','lostpointercapture']) {
  canvas.addEventListener(event, e => {
    if (e.isPrimary === false) return;
    if (event === 'pointerup') point(e);
    if (event !== 'pointerup' || e.pointerType !== 'mouse') {
      pointer = [];
      stroke++;
    }
  });
}
function drawShape(shape, w, h, ctx = canvas.getContext('2d')) {
  const {type, x, y, radius, color, glow = 0} = shape;
  if (type === 'mesh') {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = .85;
    for (const face of shape.faces) {
      ctx.fillStyle = ctx.strokeStyle = '#' + face[0].toString(16).padStart(6, '0');
      ctx.beginPath();
      ctx.moveTo(face[1]*w, face[2]*h);
      for (let i = 3; i < face.length; i += 2) ctx.lineTo(face[i]*w, face[i+1]*h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  if (type === 'label') {
    ctx.save();
    ctx.font = '900 ' + shape.height*h + 'px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.shadowColor = '#301534';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillText(shape.text, x*w, y*h);
    ctx.restore();
    return;
  }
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
 motionNav.update(now);
 if(currentCategory==='wellness' && currentWellnessActivity!=='tempo'){
   prev=now;
   if(yogaOpen)yogaRender(now);
   if(sunOpen)sunRender(now);
   requestAnimationFrame(render);
   return;
 }
 if (!$('studio').hidden && document.body.classList.contains?.("editing")) { prev=now; requestAnimationFrame(render); return }
 const dt=document.hidden?0:(now-prev)/1000;prev=now;const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,2),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);if(w<1||h<1){requestAnimationFrame(render);return}if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 $('play').disabled = mode !== 'demo' && !tracking();
 const duo = lanes.length === 2;
 const inputs = mode === 'demo' ? [pointer] : fresh() ? lanes : [];
 const boardWidth = duo ? w / 2 : w;
 const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,game.background[0]);g.addColorStop(1,game.background[1]);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 if (game.decorations !== false) for(let i=0;i<34;i++){let x=(i*137.5%100)/100*w,y=(i*37.1%100)/100*h;ctx.fillStyle=i%3?'#8cbd771f':'#f4d98e28';ctx.beginPath();ctx.ellipse(x,y,w*.018,h*.012,i,0,Math.PI*2);ctx.fill()}
 $('pause').hidden=!(round?.playing&&mode!=='demo'&&!tracking());
 if (round?.playing && (document.hidden || (mode !== 'demo' && !tracking()))) arcade.clearInput();
 if(game.courses&&round?.playing&&mode!=='demo'&&!tracking())speaker.stop();
 if(game.courses&&round?.playing)soundtrack.sync(!workoutPaused&&!document.hidden&&(mode==='demo'||tracking()),round.shapes[0]?.recovery===true);
 if(round?.playing&&!flight?.paused&&!workoutPaused){
  if (mode === 'demo' || tracking()) {
    round = arcade.tick(dt, inputs[0] || [], boardWidth/h, inputs[1] || [], pointerPath,flight?.active?flight.drive():drivePanel?.read());
    if(round.voice)speaker.speak(round.voice);
    pointerPath.length = 0;
    $('score').textContent = round.score;
    if (duo) $('score2').textContent = round.second.score;
    $('time').textContent = game.courses?workClock(Math.ceil(round.remaining)):Math.ceil(round.remaining);
  }
  if (!round.playing) {
    endTravel();
    if (!duo && !game.courses) {
      best = Math.max(best, round.score);
      $('best').textContent = best;
      if (!$('game').disabled) { try { localStorage.setItem(bestKey(), best) } catch {} }
    }
    if(game.courses){
      soundtrack.stop(true);
      $('workPause').hidden=true;
      document.body.classList.remove('working','guided');
    }
    show(game.courses?'Circuit complete':'Round complete!', round.message);
    if(flight?.active)flight.finish();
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
   }
   if(flight?.active)flight.paint(ctx,boardWidth,h,board,now,duo,i===1);
   if(duo){
     ctx.fillStyle = tint;
     ctx.fillRect(0, 0, boardWidth, h * .01);
     if (!game.courses && round?.playing && tracking() && (game.bodyTracking ? !arcade.tracker.poses[i] : !inputs[i]?.length)) {
       ctx.font = 'bold ' + Math.min(h * .045, boardWidth * .065) + 'px system-ui';
       ctx.textAlign = 'center';
       ctx.fillText('P' + (i + 1) + ' · Step into view', boardWidth / 2, h * .08);
     }
   }
   if(!flight?.active) for (const shape of board?.shapes || []) drawShape(shape, boardWidth, h, ctx);
   for (const p of flight?.active||game.courses?[]:inputs[i] || []) {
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
function connectReceiver(navigationOnly=false){if(!navigationOnly)mode='hub';if(source==='hub'){buttons();return}source='hub';$('connection').textContent='Connecting to motion hub';show('Connect your motion hub','One or two players can stand side by side and calibrate.');buttons();pollHub()}
const initialGame = arcade.catalog.find(entry => entry.id === location.hash?.slice(1));
selectGame((initialGame || arcade.catalog[0]).id);
if(receiver)connectReceiver();
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&source==='camera'){motionEnabled=false;stop();updateMotionButton()}
  else if(document.hidden&&game.courses&&round?.playing)pauseWorkout(true);
});
window.addEventListener?.('pagehide',()=>{motionEnabled=false;releaseSource();speaker?.stop();soundtrack?.stop()});
if(!window.khelboxDev&&!native&&!receiver&&!touchOnly&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
