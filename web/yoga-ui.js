// Uses the same camera lifecycle and 33-slot frame protocol as Star Garden.
let yogaOpen=false,yogaSession=YOGA_SESSIONS[0],yogaRun=null,yogaPracticeMode=false,yogaPrev=0,yogaKey='',yogaLastCue='',yogaCandidate='',yogaCueSince=0,yogaSpokenAt=0;
const yogaCards=['yogaResetSession','yogaMorningSession','yogaStrengthSession'];
function yogaSpeak(message){
 if(!$('yogaVoice').checked||!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
 try{window.speechSynthesis.cancel();const u=new window.SpeechSynthesisUtterance(message);u.rate=.88;window.speechSynthesis.speak(u)}catch{}
}
function yogaSyncVoice(){const enabled=!!$('yogaVoice').checked;$('yogaToggleVoice').textContent=enabled?'Voice on':'Voice off';$('yogaToggleVoice').setAttribute('aria-pressed',String(enabled))}
function yogaQuiet(){try{window.speechSynthesis?.cancel()}catch{}}
function yogaSelect(i){yogaSession=YOGA_SESSIONS[i];yogaCards.forEach((id,j)=>$(id).setAttribute('aria-pressed',String(i===j)));$('yogaSelected').textContent=yogaSession.name+' selected'}
function yogaSetup(){
 yogaQuiet();yogaRun=null;yogaKey='';$('yogaSetup').hidden=false;$('yogaActive').hidden=true;$('yogaDone').hidden=true;$('yogaError').textContent='';
 if(mode==='camera'||mode==='hub')stop();
}
// Category navigation owns visibility; yoga owns the practice lifecycle.
function yogaEnter(){
 yogaOpen=true;yogaSetup();$('yogaStart').textContent=receiver?'Start with motion hub':'Start with camera';
}
function yogaLeave(){yogaOpen=false;yogaSetup()}
function yogaBegin(practice){
 guideAnimations.delete($('yogaGuide'));
 yogaPracticeMode=practice;yogaRun=yogaStart(yogaSession);yogaPrev=performance.now();yogaKey='';yogaLastCue='';yogaCandidate='';yogaSpokenAt=0;
 $('yogaSetup').hidden=true;$('yogaActive').hidden=false;$('yogaDone').hidden=true;$('yogaPause').textContent='Pause';
 $('yogaGame').classList.toggle('yoga-practice',practice);yogaSyncVoice();const info=YOGA_POSES[yogaSession.steps[0][0]];yogaSpeak(info.name+'. '+info.cue+' '+info.breath);yogaKey='0:intro';yogaSpokenAt=performance.now();
 if(practice){if(mode==='camera'||mode==='hub')stop()}else if(receiver){connectReceiver()}else{startCamera()}
}
function drawYogaPlayer(canvas,points,aspect,video){
 const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,2),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
 if(w<1||h<1)return;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const c=canvas.getContext('2d');c.fillStyle='#0e2824';c.fillRect(0,0,w,h);
 const ar=aspect,iw=Math.min(w,h*ar),ih=iw/ar,ox=(w-iw)/2,oy=(h-ih)/2;
 if(video?.readyState>=2){c.save();c.translate(ox+iw,oy);c.scale(-1,1);c.drawImage(video,0,0,iw,ih);c.restore();c.fillStyle='#081f1c35';c.fillRect(ox,oy,iw,ih)}
 else{c.strokeStyle='#65876c44';c.lineWidth=1;for(let a=.1;a<1;a+=.2){c.beginPath();c.moveTo(ox+iw*.07,oy+ih*a);c.lineTo(ox+iw*.93,oy+ih*a);c.stroke()}c.fillStyle='#b7ef9222';c.fillRect(ox+iw*.08,oy+ih*.94,iw*.84,ih*.03)}
 const get=i=>{const a=points?.[i];if(!valid(a))return null;return {x:ox+iw*a.x,y:oy+ih*a.y}};
 c.strokeStyle='#beffb0';c.lineCap='round';c.lineWidth=Math.max(3,ih*.025);
 for(const [a,b] of YOGA_LINKS){const p=get(a),q=get(b);if(p&&q){c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);c.stroke()}}
 c.fillStyle='#f9eab0';for(const i of YOGA_JOINTS){const p=get(i);if(p){c.beginPath();c.arc(p.x,p.y,Math.max(2,ih*.015),0,Math.PI*2);c.fill()}}
 const head=get(0);if(head){c.beginPath();c.arc(head.x,head.y,ih*.055,0,Math.PI*2);c.stroke()}
}
function yogaFinish(){
 yogaQuiet();$('yogaActive').hidden=true;$('yogaDone').hidden=false;
 const completed=yogaRun.results.filter(r=>!r.skipped).length;
 $('yogaSummary').textContent=completed+' of '+yogaRun.session.steps.length+' poses completed. '+(yogaRun.results.length-completed)+' skipped.';
 const visible=yogaRun.results.reduce((n,r)=>n+r.visible,0),matched=yogaRun.results.reduce((n,r)=>n+r.matched,0);
 $('yogaFormSummary').textContent=yogaPracticeMode?'Follow-along mode — no form assessment recorded.':visible>0?'Approximate alignment matched for '+Math.round(matched)+' seconds of '+Math.round(visible)+' tracked seconds. This is not a measure of yoga ability.':'No reliable tracking was recorded.';
 if(mode==='camera'||mode==='hub')stop();
 wellnessRecordPractice('yoga',yogaRun.session.name,completed,yogaRun.session.steps.length);
 yogaSpeak('Practice complete. Take a moment to relax.');
}
function yogaRender(now){
 const dt=(now-yogaPrev)/1000;yogaPrev=now;
 if(!yogaOpen){return}
 const fresh=mode!=='none'&&frame&&Number.isFinite(frame.ageMs)&&frame.ageMs+(now-lastFrame)<650;
 const aspect=Number.isFinite(frame?.imageAspect)&&frame.imageAspect>0?frame.imageAspect:4/3;
 $('yogaTracking').textContent=yogaPracticeMode&&yogaRun?'Follow-along':fresh?'Tracking available':mode==='camera'||mode==='hub'?'Waiting for tracking':'Camera off';
 if(yogaRun&&yogaRun.phase!=='done'){
  if(!yogaPracticeMode&&!receiver&&mode==='none'){const detail=$('instruction').textContent;yogaSetup();$('yogaError').textContent='Camera stopped: '+detail+' You can retry or follow along without camera.';return}
  const [pose,duration]=yogaRun.session.steps[yogaRun.index],info=YOGA_POSES[pose];
  const assessment=yogaAssess(fresh?frame.points:null,pose,aspect);
  const key=yogaRun.index+':'+yogaRun.phase;
  if(key!==yogaKey){
   const newPose=yogaKey.split(':')[0]!==String(yogaRun.index);
   yogaKey=key;yogaCandidate='';yogaLastCue='';yogaCueSince=now;
   if(newPose){yogaSpeak(info.name+'. '+info.cue+' '+info.breath);yogaSpokenAt=now}
  }
  if(!document.hidden)yogaRun=yogaStep(yogaRun,dt,assessment,yogaPracticeMode);
  if(yogaRun.phase==='done'){yogaFinish();return}
  // On transition render the next step on the next animation frame.
  if(yogaRun.index+':'+yogaRun.phase!==key){return}
  $('yogaPose').textContent=info.name;$('yogaSanskrit').textContent=info.sanskrit;$('yogaInstruction').textContent=info.cue;$('yogaBreath').textContent=info.breath;
  $('yogaProgress').textContent=yogaRun.session.name+' · Pose '+(yogaRun.index+1)+' of '+yogaRun.session.steps.length;
  $('yogaPhase').textContent=yogaRun.paused?'Paused':(!yogaPracticeMode&&!assessment.visible)?'Find your frame':yogaRun.phase==='intro'?'Get ready':'Hold gently';
  $('yogaTime').textContent=Math.max(0,Math.ceil((yogaRun.phase==='intro'?4:duration)-yogaRun.elapsed));
  const progress=(yogaRun.index+(yogaRun.phase==='hold'?yogaRun.elapsed/duration:0))/yogaRun.session.steps.length;
  $('yogaBar').value=progress;$('yogaMatch').textContent=assessment.visible?(assessment.matched?'Approximate match':'Adjust if comfortable'):'Not assessed';
  const cue=yogaRun.paused?'Practice paused. Resume when you are ready.':yogaPracticeMode?'Follow the teacher guide at your own pace.':!assessment.visible?assessment.cue:yogaRun.phase==='intro'?'Move into position when you are ready.':assessment.cue;
  if(cue!==yogaCandidate){yogaCandidate=cue;yogaCueSince=now}
  if(cue!==yogaLastCue&&(now-yogaCueSince>650||!assessment.visible||yogaRun.paused)){
   $('yogaFeedback').textContent=cue;yogaLastCue=cue;
   if(!yogaPracticeMode&&!yogaRun.paused&&yogaRun.phase==='hold'&&now-yogaSpokenAt>6500){yogaSpeak(cue);yogaSpokenAt=now}
  }
  drawYogaGuide($('yogaGuide'),pose,false,now,yogaRun.paused);
  if(!yogaPracticeMode)drawYogaPlayer($('yogaPlayer'),fresh?frame.points:null,aspect,mode==='camera'&&!native?$('preview'):null);
 }
}
yogaCards.forEach((id,i)=>$(id).onclick=()=>yogaSelect(i));yogaSelect(0);
$('yogaStart').onclick=()=>yogaBegin(false);$('yogaPractice').onclick=()=>yogaBegin(true);
$('yogaToggleVoice').onclick=()=>{$('yogaVoice').checked=!$('yogaVoice').checked;yogaSyncVoice();if(!$('yogaVoice').checked)yogaQuiet();else if(yogaRun&&yogaRun.phase!=='done')yogaSpeak(YOGA_POSES[yogaRun.session.steps[yogaRun.index][0]].cue)};
$('yogaPause').onclick=()=>{if(!yogaRun)return;yogaRun={...yogaRun,paused:!yogaRun.paused};$('yogaPause').textContent=yogaRun.paused?'Resume':'Pause';if(yogaRun.paused)yogaQuiet()};
$('yogaSkip').onclick=()=>{if(!yogaRun)return;yogaQuiet();yogaRun=yogaSkip(yogaRun);if(yogaRun.phase==='done')yogaFinish()};
$('yogaEnd').onclick=yogaSetup;$('yogaAgain').onclick=yogaSetup;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&yogaRun&&yogaRun.phase!=='done'){yogaQuiet();yogaRun={...yogaRun,paused:true};$('yogaPause').textContent='Resume'}});
