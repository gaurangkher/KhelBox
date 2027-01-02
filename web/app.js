const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
const touchOnly=window.khelboxTouchOnly===true, native=!!window.webkit?.messageHandlers?.khelbox, receiver=/^\/[a-f0-9]{12,32}\/$/.test(location.pathname);
if(native)document.body.classList.add('native');
let mode='none',frame=null,lastFrame=0,lanes=[],calPending=false,round=null,prev=performance.now(),pointer=[],epoch=0,stream=null,cameraSession=null,best=0;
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
// What the camera pipeline should run right now. Calibration always looks
// for two players and never needs fingers; a round locks capacity to the
// calibrated players and runs the hand model only if the game reads it.
function trackingConfig() {
  const playing = !!round?.playing;
  return {
    players: playing ? Math.min(2, Math.max(1, lanes.length || 1)) : 2,
    handMode: playing ? (game.handTracking || 'pinch') : 'none',
    benchmark: !playing,
    flow: playing
  };
}
let sentConfig = '', hubSource = null;
function syncTrackingConfig() {
  const config = trackingConfig();
  const key = `config:${config.players}:${config.handMode}:${config.benchmark?1:0}`;
  if (key === sentConfig) return;
  if (native && mode === 'camera') { sentConfig = key; send(key) }
  else if (mode === 'hub') {
    sentConfig = key;
    // Older hubs have no config endpoint; their poll path carries it instead.
    fetch(`config?players=${config.players}&hands=${config.handMode}&bench=${config.benchmark?1:0}`,
      {cache:'no-store'}).catch(() => {});
  }
}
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
  const detail = frame.handPoints?.length ? count + (count === 1 ? ' hand' : ' hands') : 'pose only';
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
  if (mode === 'hub' && f.seq != null && f.seq === frame?.seq) return;
  frame = f;
  lastFrame = performance.now();
  if (fresh()) updatePlayers(sampleMs);
  else arcade.clearInput();
  syncTrackingConfig();
  const split = f.poseMs != null
    ? ` (${Math.round(f.poseMs)} pose${f.handMs ? ' + ' + Math.round(f.handMs) + ' hand' : ''})` : '';
  $('metrics').textContent = `${Number(f.fps||0).toFixed(1)} FPS · ${f.inferenceMs||0} ms inference${split}` +
    (f.delegate ? ' · ' + f.delegate : '');
}
window.khelboxFrame=f=>{if(mode==='camera')accept(f)};
window.khelboxStatus=s=>{$('metrics').textContent=s};
window.khelboxFailure=s=>{if(mode==='camera'){stop();show('Camera unavailable',s)}};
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
  syncTrackingConfig();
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
  syncTrackingConfig();
}
function stop(){sentConfig='';hubSource?.close();hubSource=null;epoch++;cameraSession?.close();cameraSession=null;stream?.getTracks().forEach(t=>t.stop());stream=null;$('preview').srcObject=null;if(native&&mode==='camera')send('stop');mode='none';frame=null;clearPlayers();pointer=[];round=null;$('cameraPanel').hidden=true;$('hubPanel').hidden=true;$('preview').hidden=false;$('connection').textContent='Choose a controller';$('calStatus').textContent='Calibration required';resetRound()}
// The same detectors run inside a worker or directly on older browsers.
// GPU first, with CPU fallback: for models this small the GPU sync overhead
// can lose, so before the first round we time 24 frames and, if the GPU
// median is slow, trial the CPU for 24 frames and keep the faster delegate.
async function loadDetector({base, poseURL, handURL}) {
  const {FilesetResolver, PoseLandmarker, HandLandmarker} = await import(base+'/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(base+'/wasm');
  let body, hands, delegate = 'GPU', capacity = 2, lastHands, frame = 0;
  let prevGray = null, flowSeeds = [];
  const bench = {phase:'gpu', samples:[], gpuMedian:null};
  async function build(nextDelegate, players = capacity) {
    const options = modelAssetPath => ({baseOptions:{modelAssetPath,delegate:nextDelegate},runningMode:'VIDEO',
      ...(nextDelegate === 'GPU' && typeof OffscreenCanvas === 'function'
        ? {canvas:new OffscreenCanvas(1,1)} : {})});
    const nextBody = await PoseLandmarker.createFromOptions(files,{...options(poseURL),numPoses:players});
    let nextHands = null;
    try { nextHands = await HandLandmarker.createFromOptions(files,{...options(handURL),numHands:2*players}) }
    catch (error) { console.warn('Hand model unavailable, using body landmarks', error) }
    body?.close(); hands?.close();
    body = nextBody; hands = nextHands; delegate = nextDelegate;
    capacity = players; lastHands = undefined; frame = 0;
  }
  try { await build('GPU') }
  catch (error) {
    console.warn('GPU tracking unavailable, using CPU', error);
    bench.phase = 'done';
    await build('CPU');
  }
  const median = values => values.slice().sort((a,b) => a-b)[values.length >> 1];
  return {
    async detect(image,time,players,handMode = 'none',benchmark = false,onPose = null,flow = false) {
      const started = performance.now();
      // Searching for a missing second player forces extra detection passes.
      // Restore full capacity between rounds so another player can calibrate.
      if (capacity !== players) {
        await body.setOptions({numPoses:players});
        await hands?.setOptions({numHands:2*players});
        capacity = players;
        lastHands = undefined;
      }
      let result;
      try { result = body.detectForVideo(image,time) }
      catch (error) {
        // A GPU delegate that fails at inference time falls back to CPU
        // once, then tracking continues on this frame.
        if (delegate !== 'GPU') throw error;
        bench.phase = 'done';
        await build('CPU', players);
        result = body.detectForVideo(image,time);
      }
      const [points = [],secondPoints] = cameraJoints(result);
      const poseMs = performance.now() - started;
      // Seed optical flow from the model's wrists; flow frames between
      // inferences then move them at camera rate. Points are mirrored for
      // display, the gray frame is raw, hence 1-x.
      if (flow) {
        try {
          prevGray = toGray(image);
          flowSeeds = [points, secondPoints].flatMap((pose, player) =>
            [15,16].filter(id => pose?.[id]?.confidence >= .55)
              .map(id => ({player, id, x:(1 - pose[id].x) * prevGray.width,
                           y:pose[id].y * prevGray.height})));
        } catch { prevGray = null; flowSeeds = [] }
      } else { prevGray = null; flowSeeds = [] }
      let handPoints, handMs = 0;
      frame++;
      // Pinch only needs finger state, so run it on alternate frames and
      // reuse the last result between; palm swipes need every frame.
      const runHands = hands && handMode !== 'none' &&
        (handMode !== 'pinch' || frame % 2 === 1 || !lastHands);
      if (runHands) {
        // Publish the pose now; fingers refine it when they land instead of
        // holding the whole frame hostage to the second model.
        onPose?.({points,secondPoints,delegate,poseMs});
        const handStarted = performance.now();
        try { handPoints = cameraJoints(hands.detectForVideo(image,time),true,true); lastHands = handPoints }
        catch (error) {
          console.warn('Hand tracking stopped, keeping body tracking', error);
          hands.close();
          hands = null;
          lastHands = undefined;
        }
        handMs = performance.now() - handStarted;
      } else if (hands && handMode === 'pinch') handPoints = lastHands;
      if (benchmark && bench.phase !== 'done') {
        bench.samples.push(performance.now() - started);
        if (bench.samples.length >= 24) {
          const med = median(bench.samples);
          bench.samples = [];
          if (bench.phase === 'gpu') {
            bench.gpuMedian = med;
            if (med <= 28) bench.phase = 'done';
            else {
              bench.phase = 'cpu';
              try { await build('CPU', players) } catch { bench.phase = 'done' }
            }
          } else {
            bench.phase = 'done';
            if (med >= bench.gpuMedian) {
              try { await build('GPU', players) } catch { /* keep the CPU detector */ }
            }
          }
        }
      }
      return {points,secondPoints,handPoints:handPoints ?? [],delegate,poseMs,handMs};
    },
    flow(image) {
      const gray = toGray(image);
      if (!prevGray || !flowSeeds.length || gray.width !== prevGray.width) {
        prevGray = gray;
        return null;
      }
      const tracked = lkTrack(prevGray, gray, flowSeeds);
      prevGray = gray;
      flowSeeds = flowSeeds.map((seed, i) => tracked[i].ok
        ? {...seed, x:tracked[i].x, y:tracked[i].y} : seed);
      return flowSeeds.map((seed, i) => ({player:seed.player, id:seed.id,
        x:1 - seed.x / gray.width, y:seed.y / gray.height, ok:tracked[i].ok}));
    },
    close() { hands?.close(); body?.close() }
  };
}

function cameraWorker() {
  let detector, chain = Promise.resolve();
  // Serialize: a flow frame captured during inference must track from the
  // inference frame, in capture order, not race it.
  self.onmessage = ({data}) => { chain = chain.then(() => handle(data)) };
  async function handle(data) {
    try {
      if (data.config) {
        detector = await loadDetector(data.config);
        self.postMessage({ready:true});
      } else if (data.flowImage) {
        self.postMessage({flow:detector.flow(data.flowImage)});
      } else {
        self.postMessage(await detector.detect(data.image,data.time,data.players,data.handMode,data.benchmark,
          pose => self.postMessage({pose}),data.flow));
      }
    } catch (error) {
      self.postMessage({error:String(error)});
    } finally {
      data.image?.close();
      data.flowImage?.close();
    }
  }
}

function runTracking(video) {
  const absolute = path => new URL(path,location.href).href;
  const config = {
    base:absolute('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/').slice(0,-1),
    poseURL:absolute('https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'),
    handURL:absolute('https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task')
  };
  let worker, detector, timer, callback, closed = false;
  let lastVideo = -1, started = 0, seq = 0, fps = 0, busy = false, pending = false, flowBusy = false;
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
    if (busy) {
      pending = true;
      // Between inferences, track the wrists optically at camera rate.
      if (worker && round?.playing && !flowBusy) flowSample();
    } else sample();
  }
  async function flowSample() {
    flowBusy = true;
    try {
      const image = await createImageBitmap(video,{resizeWidth:256,
        resizeHeight:Math.max(1,Math.round(256*video.videoHeight/video.videoWidth))});
      if (closed || !worker) { image.close(); flowBusy = false; return }
      worker.postMessage({flowImage:image},[image]);
    } catch { flowBusy = false }
  }
  function flowResult(flowPoints) {
    flowBusy = false;
    if (closed || !flowPoints?.length || !frame) return;
    const merge = (points, player) => points?.map((point, id) => {
      const flow = flowPoints.find(f => f.player === player && f.id === id && f.ok);
      return flow && point ? {...point, x:flow.x, y:flow.y} : point;
    });
    accept({...frame, points:merge(frame.points,0), secondPoints:merge(frame.secondPoints,1),
      seq:++seq, ageMs:0, flow:true}, performance.now());
  }
  function ready() {
    if (!round?.playing) show('Stretch both arms out','Stand alone or side by side, then select Calibrate arms.');
    schedule();
  }
  function finish(result) {
    if (closed) return;
    const inferenceMs = Math.round(performance.now()-started);
    accept({...result, version:1, seq:++seq, ageMs:inferenceMs, fps, inferenceMs,
      imageAspect:video.videoWidth/video.videoHeight},started);
    busy = false;
    if (pending) sample();
  }
  function poseFirst(pose) {
    if (closed) return;
    accept({...pose, version:1, seq, ageMs:Math.round(performance.now()-started), fps,
      inferenceMs:Math.round(pose.poseMs), handPoints:frame?.handPoints,
      imageAspect:video.videoWidth/video.videoHeight},started);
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
    const config = trackingConfig();
    try {
      if (!worker) return finish(await detector.detect(video,time,config.players,config.handMode,config.benchmark,poseFirst,config.flow));
      // The models work on 224/256px crops; feeding them more pixels only
      // costs copy and preprocess time.
      const image = video.videoWidth > 512
        ? await createImageBitmap(video,{resizeWidth:512,
            resizeHeight:Math.max(1,Math.round(512*video.videoHeight/video.videoWidth))})
        : await createImageBitmap(video);
      if (closed || !worker) { image.close(); return }
      worker.postMessage({image,time,...config},[image]);
    } catch (error) {
      if (closed) return;
      if (worker) fallback(error);
      else { stop(); show('Tracking stopped',String(error)) }
    }
  }
  async function fallback(error) {
    if (closed) return;
    clearTimeout(timer);
    cancel();
    busy = pending = flowBusy = false;
    worker?.terminate();
    worker = null;
    if (error) console.warn('Using main-thread tracking',error);
    try {
      const local = await loadDetector(config);
      if (closed) { local.close(); return }
      detector = local;
      ready();
    } catch (error) {
      if (!closed) { stop(); show('Camera unavailable',String(error)) }
    }
  }
  if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function') {
    // Keep the standalone web page self-contained. Only bundled code runs here.
    const source = [cameraJoints.toString(),downsampleGray.toString(),sampleGray.toString(),lkTrack.toString(),toGray.toString(),loadDetector.toString(),'('+cameraWorker.toString()+')()'];
    let url;
    try {
      url = URL.createObjectURL(new Blob(source,{type:'text/javascript'}));
      worker = new Worker(url);
      worker.onmessage = ({data}) => {
        if (closed || !worker) return;
        if (data.error) fallback(data.error);
        else if (data.ready) { clearTimeout(timer); ready() }
        else if (data.pose) poseFirst(data.pose);
        else if ('flow' in data) flowResult(data.flow);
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
async function startCamera(){
 stop();mode='camera';const id=epoch;$('cameraPanel').hidden=false;$('preview').hidden=native;buttons();show('Getting the camera ready','Allow camera access, then step back so your shoulders and wrists are visible.');
 if(native){sentConfig='';send('start');syncTrackingConfig();show('Stretch both arms out','Stand alone or side by side, then select Calibrate arms.');return}
 if(!navigator.mediaDevices?.getUserMedia){stop();show('Camera needs HTTPS','Open KhelBox using HTTPS or localhost, or use touch / mouse.');return}
 try{
  const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:512},height:{ideal:384},frameRate:{ideal:60},facingMode:'user'}});if(id!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;$('preview').srcObject=s;await $('preview').play();if(id!==epoch)return;
  $('metrics').textContent='Loading motion model…';
  cameraSession = runTracking($('preview'));
 }catch(e){if(id===epoch){stop();show('Camera unavailable',e.name==='NotAllowedError'?'Allow camera access in browser settings, then retry.':String(e.message||e))}}
}
async function pollHub() {
  const id = epoch;
  while (mode === 'hub' && id === epoch) {
    const start = performance.now(), controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),900);
    try {
      const config = trackingConfig();
      const response = await fetch(`pose?players=${config.players}&hands=${config.handMode}&bench=${config.benchmark?1:0}`,
        {cache:'no-store',signal:controller.signal});
      if (!response.ok) throw Error('Disconnected');
      const data = await response.json();
      if (id === epoch) accept(data);
    } catch {
      if (id === epoch) {
        frame = null;
        arcade.clearInput();
        $('connection').textContent = 'Motion hub disconnected';
      }
    } finally { clearTimeout(timeout) }
    const delay = frame ? Math.max(0,1000/30 - (performance.now()-start)) : 250;
    await new Promise(resolve => setTimeout(resolve,delay));
  }
}
// Push transport: the hub sends each landmark frame as it is produced
// instead of the receiver polling at 30 Hz and waiting out the interval.
// Falls back to polling if the hub predates the events endpoint.
function connectHub() {
  const id = epoch;
  if (typeof EventSource !== 'function') { pollHub(); return }
  const config = trackingConfig();
  const source = new EventSource(
    `events?players=${config.players}&hands=${config.handMode}&bench=${config.benchmark?1:0}`);
  hubSource = source;
  sentConfig = `config:${config.players}:${config.handMode}:${config.benchmark?1:0}`;
  let opened = false;
  source.onopen = () => { opened = true };
  source.onmessage = event => {
    if (id !== epoch) return;
    try { accept(JSON.parse(event.data)) } catch { /* keep the stream */ }
  };
  source.onerror = () => {
    if (id !== epoch) return;
    if (!opened) { source.close(); if (hubSource === source) hubSource = null; pollHub() }
    else $('connection').textContent = 'Motion hub disconnected';
  };
}
$('camera').onclick=startCamera;$('demo').onclick=()=>{stop();mode='demo';$('connection').textContent='Touch / mouse mode';buttons();begin()};$('play').onclick=begin;$('reset').onclick=()=>mode==='none'?stop():resetRound();$('stop').onclick=()=>{stop();if(receiver)connectReceiver()};$('calibrate').onclick=()=>{clearPlayers();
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
// Realistic fruit, painted once per kind into high-resolution sprites and
// blitted rotated. Gradients, texture and gloss replace the old flat-shaded
// mesh facets, which read as pixelated at game size.
const fruitSprites = new Map();
function fruitSprite(kind, cut) {
  const key = kind + ':' + (cut ? 1 : 0);
  if (fruitSprites.has(key)) return fruitSprites.get(key);
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2, cy = S / 2, R = S * .42;
  // Deterministic texture placement per kind.
  let seed = 1234 + kind * 777 + (cut ? 31 : 0);
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const palettes = [
    {light:'#7ed957', base:'#3d9b35', dark:'#1e5c2e', flesh:'#ff4d6d', fleshLight:'#ff8fa3', pith:'#eaf7c9'},
    {light:'#ffb347', base:'#f07d0a', dark:'#b35402', flesh:'#ffa51f', fleshLight:'#ffc95e', pith:'#fff0c0'},
    {light:'#ff6b81', base:'#d92344', dark:'#8f1230', flesh:'#ff8fa3', fleshLight:'#ffd9d2', pith:'#ffb3a0'},
    {light:'#ff7a59', base:'#c22430', dark:'#70101c', flesh:'#fff3d6', fleshLight:'#fffaf0', pith:'#f7e3ac'},
    {light:'#ffe873', base:'#f2c618', dark:'#b98a04', flesh:'#ffe873', fleshLight:'#fff3a6', pith:'#fff6c8'},
    {light:'#ffc46b', base:'#ff9e5e', dark:'#d95d43', flesh:'#ffc46b', fleshLight:'#ffe0b3', pith:'#ffe0b3'}
  ];
  const pal = palettes[kind] || palettes[0];
  function bodyPath() {
    g.beginPath();
    if (kind === 2) { // strawberry: broad shoulders, pointed tip
      g.moveTo(cx, cy - R * .78);
      g.bezierCurveTo(cx + R * 1.02, cy - R * .95, cx + R * .92, cy + R * .25, cx, cy + R * 1.08);
      g.bezierCurveTo(cx - R * .92, cy + R * .25, cx - R * 1.02, cy - R * .95, cx, cy - R * .78);
    } else if (kind === 4) { // lemon: pointed ends
      g.moveTo(cx - R * 1.12, cy);
      g.bezierCurveTo(cx - R * .55, cy - R * .95, cx + R * .55, cy - R * .95, cx + R * 1.12, cy);
      g.bezierCurveTo(cx + R * .55, cy + R * .95, cx - R * .55, cy + R * .95, cx - R * 1.12, cy);
    } else if (kind === 3) { // apple: dimpled top, lobed shoulders
      g.moveTo(cx, cy - R * .72);
      g.bezierCurveTo(cx + R * .35, cy - R * 1.02, cx + R * 1.02, cy - R * .72, cx + R * .98, cy - R * .1);
      g.bezierCurveTo(cx + R * .94, cy + R * .72, cx + R * .45, cy + R * 1.02, cx, cy + R * .92);
      g.bezierCurveTo(cx - R * .45, cy + R * 1.02, cx - R * .94, cy + R * .72, cx - R * .98, cy - R * .1);
      g.bezierCurveTo(cx - R * 1.02, cy - R * .72, cx - R * .35, cy - R * 1.02, cx, cy - R * .72);
    } else {
      const ry = kind === 0 ? R * 1.08 : R * .96, rx = kind === 0 ? R * .92 : R;
      g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    }
  }
  function speckle(count, color, alpha, rMin, rMax, region = 1) {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * R * region;
      g.globalAlpha = alpha * (.4 + rand() * .6);
      g.beginPath();
      g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rMin + rand() * (rMax - rMin), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  function gloss(x, y, rx, ry, alpha) {
    const grad = g.createRadialGradient(x, y, 0, x, y, rx);
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y);
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function stemAndLeaf() {
    if (kind === 2) { // strawberry calyx
      g.fillStyle = '#2f9e44';
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.08 + i * .14);
        g.save(); g.translate(cx, cy - R * .8); g.rotate(a - Math.PI / 2);
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(R * .16, -R * .22, 0, -R * .42);
        g.quadraticCurveTo(-R * .16, -R * .22, 0, 0);
        g.fill(); g.restore();
      }
      return;
    }
    if (kind === 0) { // watermelon stem + tendril
      g.strokeStyle = '#4a7c2f'; g.lineWidth = R * .07; g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx, cy - R * 1.05);
      g.quadraticCurveTo(cx + R * .12, cy - R * 1.28, cx + R * .3, cy - R * 1.3);
      g.stroke();
      g.lineWidth = R * .035;
      g.beginPath();
      g.arc(cx + R * .42, cy - R * 1.22, R * .12, Math.PI * .6, Math.PI * 2.4);
      g.stroke();
      return;
    }
    // Woody stem and a veined leaf.
    g.strokeStyle = '#5b3a1e'; g.lineWidth = R * .08; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx, cy - R * .8);
    g.quadraticCurveTo(cx + R * .06, cy - R * 1.08, cx + R * .2, cy - R * 1.22);
    g.stroke();
    const leafGrad = g.createLinearGradient(cx, cy - R * 1.2, cx + R * .9, cy - R * .7);
    leafGrad.addColorStop(0, '#69db7c'); leafGrad.addColorStop(1, '#2f9e44');
    g.fillStyle = leafGrad;
    g.beginPath();
    g.moveTo(cx + R * .08, cy - R * 1.05);
    g.bezierCurveTo(cx + R * .5, cy - R * 1.38, cx + R * .95, cy - R * 1.25, cx + R * 1.02, cy - R * .92);
    g.bezierCurveTo(cx + R * .6, cy - R * .72, cx + R * .25, cy - R * .8, cx + R * .08, cy - R * 1.05);
    g.fill();
    g.strokeStyle = 'rgba(20,90,40,.55)'; g.lineWidth = R * .025;
    g.beginPath();
    g.moveTo(cx + R * .1, cy - R * 1.04);
    g.quadraticCurveTo(cx + R * .55, cy - R * 1.08, cx + R * .98, cy - R * .94);
    g.stroke();
  }
  if (!cut) {
    bodyPath();
    const grad = g.createRadialGradient(cx - R * .38, cy - R * .42, R * .1, cx, cy, R * 1.25);
    grad.addColorStop(0, pal.light);
    grad.addColorStop(.45, pal.base);
    grad.addColorStop(1, pal.dark);
    g.fillStyle = grad; g.fill();
    g.save(); bodyPath(); g.clip();
    if (kind === 0) { // curved watermelon stripes
      g.fillStyle = 'rgba(18,84,44,.75)';
      for (let i = -3; i <= 3; i++) {
        g.beginPath();
        const x = cx + i * R * .3;
        g.moveTo(x - R * .07, cy - R * 1.15);
        g.bezierCurveTo(x + R * .16, cy - R * .4, x - R * .16, cy + R * .4, x - R * .05, cy + R * 1.15);
        g.lineTo(x + R * .09, cy + R * 1.15);
        g.bezierCurveTo(x - R * .02, cy + R * .4, x + R * .3, cy - R * .4, x + R * .07, cy - R * 1.15);
        g.closePath(); g.fill();
      }
      speckle(240, '#d8f7b0', .10, 1, 3);
    } else if (kind === 1 || kind === 4) { // citrus pores
      speckle(900, pal.dark, .16, 1.2, 3.2);
      speckle(500, '#ffffff', .10, 1, 2.4);
    } else if (kind === 2) { // strawberry seeds in rows
      for (let row = 0; row < 9; row++) {
        const y = cy - R * .62 + row * R * .19;
        const width = R * .82 * Math.sin(Math.PI * (.18 + row * .09));
        for (let i = 0; i < 7; i++) {
          const x = cx - width + (2 * width) * (i + (row % 2) * .5) / 6.5;
          g.fillStyle = 'rgba(120,10,40,.45)';
          g.beginPath(); g.ellipse(x, y + 3, R * .035, R * .055, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#ffe9a8';
          g.beginPath(); g.ellipse(x, y, R * .03, R * .05, 0, 0, Math.PI * 2); g.fill();
        }
      }
    } else if (kind === 3) { // apple blush + lenticels
      const blush = g.createRadialGradient(cx + R * .45, cy - R * .3, 0, cx + R * .45, cy - R * .3, R * 1.1);
      blush.addColorStop(0, 'rgba(255,140,80,.5)');
      blush.addColorStop(1, 'rgba(255,140,80,0)');
      g.fillStyle = blush; g.fillRect(0, 0, S, S);
      speckle(420, '#ffd9c9', .22, 1, 2.6);
    } else if (kind === 5) { // peach blush, fuzz, crease
      const blush = g.createRadialGradient(cx - R * .4, cy - R * .35, 0, cx - R * .4, cy - R * .35, R * 1.15);
      blush.addColorStop(0, 'rgba(249,80,90,.55)');
      blush.addColorStop(1, 'rgba(249,80,90,0)');
      g.fillStyle = blush; g.fillRect(0, 0, S, S);
      speckle(700, '#ffffff', .07, 1, 2.6);
      g.strokeStyle = 'rgba(160,60,40,.5)'; g.lineWidth = R * .045; g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx + R * .08, cy - R * .88);
      g.bezierCurveTo(cx - R * .16, cy - R * .3, cx - R * .16, cy + R * .35, cx + R * .05, cy + R * .9);
      g.stroke();
    }
    // Shading: dark terminator lower right, bounce light at the base.
    const shade = g.createRadialGradient(cx - R * .5, cy - R * .55, R * .2, cx, cy, R * 1.45);
    shade.addColorStop(.55, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,.38)');
    g.fillStyle = shade; g.fillRect(0, 0, S, S);
    gloss(cx - R * .36, cy - R * .44, R * .52, R * .34, kind === 5 ? .28 : .5);
    g.restore();
    stemAndLeaf();
  } else {
    // A cut half: peel dome below, exposed flesh face above.
    const faceY = cy - R * .18, faceRy = R * .62;
    g.beginPath();
    g.ellipse(cx, faceY, R, R * 1.02, 0, 0, Math.PI);
    g.closePath();
    const peelGrad = g.createLinearGradient(cx - R, faceY, cx + R, cy + R);
    peelGrad.addColorStop(0, pal.light);
    peelGrad.addColorStop(.5, pal.base);
    peelGrad.addColorStop(1, pal.dark);
    g.fillStyle = peelGrad; g.fill();
    g.save();
    g.beginPath(); g.ellipse(cx, faceY, R, R * 1.02, 0, 0, Math.PI); g.closePath(); g.clip();
    if (kind === 0) {
      g.fillStyle = 'rgba(18,84,44,.7)';
      for (let i = -3; i <= 3; i++) {
        g.fillRect(cx + i * R * .3 - R * .06, faceY, R * .12, R * 1.05);
      }
    }
    speckle(300, '#000000', .08, 1, 3);
    gloss(cx - R * .4, cy + R * .25, R * .5, R * .3, .3);
    g.restore();
    // Flesh face: pith ring, then flesh.
    g.beginPath(); g.ellipse(cx, faceY, R, faceRy, 0, 0, Math.PI * 2);
    g.fillStyle = pal.pith; g.fill();
    g.beginPath(); g.ellipse(cx, faceY, R * .93, faceRy * .9, 0, 0, Math.PI * 2);
    const fleshGrad = g.createRadialGradient(cx - R * .3, faceY - faceRy * .4, R * .08, cx, faceY, R * 1.05);
    fleshGrad.addColorStop(0, pal.fleshLight);
    fleshGrad.addColorStop(.55, pal.flesh);
    fleshGrad.addColorStop(1, pal.flesh);
    g.fillStyle = fleshGrad; g.fill();
    g.save();
    g.beginPath(); g.ellipse(cx, faceY, R * .93, faceRy * .9, 0, 0, Math.PI * 2); g.clip();
    if (kind === 1 || kind === 4) { // citrus segments
      for (let i = 0; i < 9; i++) {
        const a = i * Math.PI * 2 / 9;
        g.strokeStyle = 'rgba(255,246,200,.9)'; g.lineWidth = R * .035;
        g.beginPath();
        g.moveTo(cx, faceY);
        g.lineTo(cx + Math.cos(a) * R * .93, faceY + Math.sin(a) * faceRy * .9);
        g.stroke();
      }
      speckle(650, '#ffffff', .16, 1.2, 3, .88);
      g.beginPath(); g.ellipse(cx, faceY, R * .09, faceRy * .09, 0, 0, Math.PI * 2);
      g.fillStyle = pal.pith; g.fill();
    } else if (kind === 0) { // watermelon seeds + fibres
      for (let i = 0; i < 26; i++) {
        const a = rand() * Math.PI * 2, d = (.25 + rand() * .65);
        const x = cx + Math.cos(a) * R * .85 * d, y = faceY + Math.sin(a) * faceRy * .8 * d;
        g.save(); g.translate(x, y); g.rotate(a + Math.PI / 2);
        g.fillStyle = '#2b1a22';
        g.beginPath(); g.ellipse(0, 0, R * .032, R * .055, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      speckle(500, '#ffffff', .12, 1, 2.6, .9);
    } else if (kind === 2) { // strawberry core + seeds
      g.beginPath(); g.ellipse(cx, faceY, R * .3, faceRy * .42, 0, 0, Math.PI * 2);
      g.fillStyle = '#ffe3da'; g.fill();
      for (let i = 0; i < 22; i++) {
        const a = i * Math.PI * 2 / 22;
        g.fillStyle = '#ffe9a8';
        g.beginPath();
        g.ellipse(cx + Math.cos(a) * R * .72, faceY + Math.sin(a) * faceRy * .68, R * .03, R * .045, a, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 3) { // apple core + seeds
      g.beginPath(); g.ellipse(cx, faceY, R * .34, faceRy * .5, 0, 0, Math.PI * 2);
      g.fillStyle = 'rgba(247,227,172,.75)'; g.fill();
      for (const dx of [-.11, .11]) {
        g.save(); g.translate(cx + dx * R, faceY); g.rotate(dx * 2.4);
        g.fillStyle = '#5b3418';
        g.beginPath(); g.ellipse(0, 0, R * .045, R * .09, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      speckle(350, '#e8c98f', .18, 1, 2.4, .9);
    } else if (kind === 5) { // peach pit
      const pitGrad = g.createRadialGradient(cx - R * .08, faceY - faceRy * .2, 0, cx, faceY, R * .42);
      pitGrad.addColorStop(0, '#b06a3b'); pitGrad.addColorStop(1, '#6e3a1c');
      g.beginPath(); g.ellipse(cx, faceY, R * .3, faceRy * .52, 0, 0, Math.PI * 2);
      g.fillStyle = pitGrad; g.fill();
      speckle(160, '#4a2612', .3, 1.4, 3.4, .3);
      speckle(300, '#ffffff', .1, 1, 2.4, .9);
    }
    // Juice gloss across the cut face.
    gloss(cx - R * .34, faceY - faceRy * .42, R * .62, faceRy * .5, .38);
    g.restore();
    g.beginPath(); g.ellipse(cx, faceY, R, faceRy, 0, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 3; g.stroke();
  }
  fruitSprites.set(key, c);
  return c;
}
function drawFruit(shape, w, h, ctx) {
  if (typeof document.createElement !== 'function') {
    ctx.beginPath();
    ctx.arc(shape.x * w, shape.y * h, shape.radius * h, 0, Math.PI * 2);
    ctx.fillStyle = '#f43f5e'; ctx.fill();
    return;
  }
  const sprite = fruitSprite(shape.kind || 0, shape.cut);
  const size = shape.radius * h * 2.55;
  ctx.save();
  ctx.translate(shape.x * w, shape.y * h);
  ctx.rotate(shape.rotation || 0);
  ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function drawShape(shape, w, h, ctx = canvas.getContext('2d')) {
  const {type, x, y, radius, color, glow = 0} = shape;
  if (type === 'fruit') { drawFruit(shape, w, h, ctx); return }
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
  if (type === 'camera') {
    const pw = shape.width * w, ph = shape.height * h;
    const px = x * w - pw / 2, py = y * h - ph / 2;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(px, py, pw, ph, 18) : ctx.rect(px, py, pw, ph);
    ctx.clip();
    const video = $('preview');
    if (stream && video.readyState >= 2 && video.videoWidth) {
      // Mirrored cover-fit, like looking in a mirror.
      const scale = Math.max(pw / video.videoWidth, ph / video.videoHeight);
      const dw = video.videoWidth * scale, dh = video.videoHeight * scale;
      ctx.translate(px + pw, py);
      ctx.scale(-1, 1);
      ctx.drawImage(video, (pw - dw) / 2, (ph - dh) / 2, dw, dh);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      ctx.fillStyle = '#0d2036';
      ctx.fillRect(px, py, pw, ph);
      const joints = shape.joints || [];
      ctx.strokeStyle = '#7cc7ff';
      ctx.lineWidth = Math.max(3, h * .008);
      ctx.lineCap = 'round';
      for (const [i, k] of [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]]) {
        if (!joints[i] || !joints[k]) continue;
        ctx.beginPath();
        ctx.moveTo(px + joints[i][0] * pw, py + joints[i][1] * ph);
        ctx.lineTo(px + joints[k][0] * pw, py + joints[k][1] * ph);
        ctx.stroke();
      }
      ctx.fillStyle = '#bfe6ff';
      for (const joint of joints) {
        if (!joint) continue;
        ctx.beginPath();
        ctx.arc(px + joint[0] * pw, py + joint[1] * ph, Math.max(3, h * .007), 0, Math.PI * 2);
        ctx.fill();
      }
      if (!joints.some(Boolean)) {
        ctx.fillStyle = '#9fc6e8';
        ctx.font = '700 ' + h * .032 + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Step into view', px + pw / 2, py + ph / 2);
      }
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = '#7cc7ff88';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(px, py, pw, ph, 18) : ctx.rect(px, py, pw, ph);
    ctx.stroke();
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

// Motion navigation: the tracked wrist drives a dwell cursor over every
// control, so the whole arcade works without touching anything once the
// camera is on. Mouse, touch and remote controls keep working as before.
// Selects open a dwell-friendly picker instead of the native dropdown,
// which a hand cursor cannot operate.
const motionNav = (() => {
  let x = -100, y = -100, target = null, since = 0, armed = true, pickerFor = null;
  const cursor = () => $('motionCursor');
  function visible(el) {
    if (!el || el.disabled || el.hidden) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return false;
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    return !style || (style.display !== 'none' && style.visibility !== 'hidden');
  }
  function targets() {
    if (typeof document.querySelectorAll !== 'function') return [];
    const picker = $('motionPicker');
    const scope = picker && !picker.hidden ? picker : document;
    return [...scope.querySelectorAll('button, select, input[type="range"], a[href]')]
      .filter(visible);
  }
  function openPicker(select) {
    pickerFor = select;
    $('pickerTitle').textContent =
      select.getAttribute?.('aria-label') || select.id || 'Choose';
    const box = $('pickerOptions');
    box.innerHTML = '';
    for (const option of select.options) {
      const button = document.createElement('button');
      button.textContent = option.text;
      if (option.value === select.value) button.className = 'current';
      button.onclick = () => {
        select.value = option.value;
        closePicker();
        select.dispatchEvent?.(new Event('change', {bubbles: true}));
      };
      box.appendChild(button);
    }
    $('motionPicker').hidden = false;
  }
  function closePicker() {
    $('motionPicker').hidden = true;
    pickerFor = null;
    target = null;
    armed = false;
  }
  function activate(el) {
    if (el.tagName === 'SELECT') { openPicker(el); return }
    if (el.type === 'range') {
      const min = Number(el.min || 0), max = Number(el.max || 100);
      const step = Math.max(1, Math.round((max - min) / 10));
      let value = Number(el.value) + step;
      if (value > max) value = min;
      el.value = value;
      el.dispatchEvent?.(new Event('input', {bubbles: true}));
      return;
    }
    el.click?.();
  }
  function update(now) {
    const el = cursor();
    const wrist = frame?.points?.[16]?.confidence >= .55 ? frame.points[16]
      : frame?.points?.[15]?.confidence >= .55 ? frame.points[15] : null;
    const active = wrist && ['camera', 'hub'].includes(mode) &&
      performance.now() - lastFrame < 1000;
    if (!active) {
      el.hidden = true;
      target?.classList?.remove?.('motionTarget');
      target = null;
      return;
    }
    const width = window.innerWidth || document.documentElement.clientWidth || 800;
    const height = window.innerHeight || document.documentElement.clientHeight || 600;
    // Expand the reachable area so edge controls do not need a full stretch.
    const goalX = clamp((wrist.x - .07) / .86, 0, 1) * width;
    const goalY = clamp((wrist.y - .04) / .92, 0, 1) * height;
    x = x < 0 ? goalX : x + (goalX - x) * .4;
    y = y < 0 ? goalY : y + (goalY - y) * .4;
    el.hidden = false;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    const hit = targets()
      .filter(t => {
        const r = t.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      })
      .sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return ra.width * ra.height - rb.width * rb.height;
      })[0] || null;
    if (hit !== target) {
      target?.classList?.remove?.('motionTarget');
      target = hit;
      since = now;
      armed = true;
      target?.classList?.add?.('motionTarget');
    }
    // Longer dwell mid-round so gameplay sweeps cannot trigger controls.
    const dwell = round?.playing && !pickerFor ? 1400 : 900;
    const progress = target && armed ? clamp((now - since) / dwell, 0, 1) : 0;
    el.style.setProperty?.('--dwell', progress);
    if (target && armed && progress >= 1) {
      armed = false;
      const chosen = target;
      target.classList?.remove?.('motionTarget');
      target = null;
      activate(chosen);
    }
  }
  return {update, closePicker};
})();
$('pickerClose').onclick = () => motionNav.closePicker();

function render(now){
 motionNav.update(now);
 if (!$('studio').hidden && document.body.classList.contains?.("editing")) { prev=now; requestAnimationFrame(render); return }
 const dt=document.hidden?0:(now-prev)/1000;prev=now;const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,2),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);if(w<1||h<1){requestAnimationFrame(render);return}if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 $('play').disabled = mode !== 'demo' && !tracking();
 const duo = lanes.length === 2;
 const inputs = mode === 'demo' ? [pointer] : fresh() ? arcade.tracker.predict(now) : [];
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
function connectReceiver(){mode='hub';$('connection').textContent='Connecting to motion hub';show('Connect your motion hub','One or two players can stand side by side and calibrate.');buttons();connectHub()}
const initialGame = arcade.catalog.find(entry => entry.id === location.hash?.slice(1));
selectGame((initialGame || arcade.catalog[0]).id);
if(receiver)connectReceiver();
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&mode==='camera')stop();
  else if(document.hidden&&game.courses&&round?.playing)pauseWorkout(true);
});
window.addEventListener?.('pagehide',()=>{speaker?.stop();soundtrack?.stop()});
if(!window.khelboxDev&&!native&&!receiver&&!touchOnly&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
