// Uses the same camera lifecycle and 33-slot frame protocol as Star Garden.
let yogaOpen=false,yogaSession=YOGA_SESSIONS[0],yogaRun=null,yogaPracticeMode=false,yogaPrev=0,yogaKey='',yogaLastCue='',yogaCandidate='',yogaCueSince=0,yogaSpokenAt=0;
const yogaCards=[];
// Session cards come from YOGA_SESSIONS data so new sessions appear without
// markup changes. Duration includes the get-ready time before each pose.
function yogaSessionMinutes(session){
 const seconds=session.steps.reduce((n,[,d])=>n+d+4,0);
 return '~ '+(Math.round(seconds/30)/2)+' min · '+session.steps.length+' poses';
}
function buildYogaCards(){
 const grid=$('yogaSessionGrid');
 if(!grid||yogaCards.length)return;
 YOGA_SESSIONS.forEach((session,i)=>{
  const card=document.createElement('button');
  card.className='session-card';card.id='yogaSession-'+session.id;
  const name=document.createElement('strong');name.textContent=session.name;
  const meta=document.createElement('small');meta.textContent=yogaSessionMinutes(session);
  const desc=document.createElement('span');desc.textContent=session.description;
  card.append(name,meta,desc);
  card.onclick=()=>yogaSelect(i);
  grid.appendChild(card);yogaCards.push(card.id);
 });
}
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
 const unit=ih*.01;
 // Tapered limb: a filled quad that narrows toward the far joint, with a
 // soft outline so it stays readable over the camera image.
 function limb(a,b,w0,w1,ink){
  if(!a||!b)return;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
  const nx=-dy/len,ny=dx/len;
  c.beginPath();
  c.moveTo(a.x+nx*w0,a.y+ny*w0);c.lineTo(b.x+nx*w1,b.y+ny*w1);
  c.lineTo(b.x-nx*w1,b.y-ny*w1);c.lineTo(a.x-nx*w0,a.y-ny*w0);
  c.closePath();c.fillStyle=ink;c.fill();
  c.strokeStyle='rgba(8,31,28,.45)';c.lineWidth=Math.max(1,unit*.22);c.stroke();
  c.beginPath();c.arc(a.x,a.y,w0,0,Math.PI*2);c.fillStyle=ink;c.fill();
 }
 const skin='rgba(217,139,96,.92)',top='rgba(64,116,199,.92)',leggings='rgba(52,58,66,.94)';
 const P=i=>get(i);
 // Legs in leggings, torso in a training top, arms and head as skin.
 for(const [hip,knee,ankle] of [[23,25,27],[24,26,28]]){
  limb(P(hip),P(knee),unit*2.5,unit*1.7,leggings);
  limb(P(knee),P(ankle),unit*1.7,unit*1.05,leggings);
  const a=P(ankle);if(a){c.beginPath();c.ellipse(a.x,a.y+unit*.5,unit*1.7,unit*.75,0,0,Math.PI*2);c.fillStyle=skin;c.fill()}
 }
 const shL=P(11),shR=P(12),hipL=P(23),hipR=P(24);
 if(shL&&shR&&hipL&&hipR){
  c.beginPath();
  c.moveTo(shL.x,shL.y-unit*.6);c.lineTo(shR.x,shR.y-unit*.6);
  c.lineTo(hipR.x,hipR.y+unit*1.2);c.lineTo(hipL.x,hipL.y+unit*1.2);
  c.closePath();c.fillStyle=top;c.fill();
  c.strokeStyle='rgba(8,31,28,.45)';c.lineWidth=Math.max(1,unit*.22);c.stroke();
 }
 for(const [sh,el,wr] of [[11,13,15],[12,14,16]]){
  limb(P(sh),P(el),unit*1.85,unit*1.3,top);
  limb(P(el),P(wr),unit*1.3,unit*.85,skin);
  const hand=P(wr);if(hand){c.beginPath();c.arc(hand.x,hand.y,unit*1.05,0,Math.PI*2);c.fillStyle=skin;c.fill()}
 }
 const head=P(0),neck=shL&&shR?{x:(shL.x+shR.x)/2,y:(shL.y+shR.y)/2}:null;
 if(head){
  if(neck)limb(neck,head,unit*1.25,unit*1.5,skin);
  const r=unit*4.4;
  c.beginPath();c.arc(head.x,head.y,r,0,Math.PI*2);c.fillStyle=skin;c.fill();
  // Hair cap and a small ponytail hint.
  c.beginPath();c.arc(head.x,head.y-r*.18,r*1.02,Math.PI*1.02,Math.PI*1.98);
  c.quadraticCurveTo(head.x,head.y-r*1.28,head.x-r*1.02,head.y-r*.18);
  c.closePath();c.fillStyle='rgba(43,32,28,.95)';c.fill();
  c.beginPath();c.ellipse(head.x+r*.92,head.y+r*.55,r*.3,r*.85,.35,0,Math.PI*2);
  c.fillStyle='rgba(43,32,28,.9)';c.fill();
  c.fillStyle='rgba(30,24,20,.9)';
  for(const dx of [-.34,.34]){c.beginPath();c.arc(head.x+dx*r,head.y+r*.08,r*.09,0,Math.PI*2);c.fill()}
 }
}
function yogaFinish(){
 yogaQuiet();$('yogaActive').hidden=true;$('yogaDone').hidden=false;
 const completed=yogaRun.results.filter(r=>!r.skipped).length;
 $('yogaSummary').textContent=completed+' of '+yogaRun.session.steps.length+' poses completed. '+(yogaRun.results.length-completed)+' skipped.';
 const visible=yogaRun.results.reduce((n,r)=>n+r.visible,0),matched=yogaRun.results.reduce((n,r)=>n+r.matched,0);
 $('yogaFormSummary').textContent=yogaPracticeMode?'Follow-along mode — no form assessment recorded.':visible>0?'Approximate alignment matched for '+Math.round(matched)+' seconds of '+Math.round(visible)+' tracked seconds. This is not a measure of yoga ability.':'No reliable tracking was recorded.';
 if(mode==='camera'||mode==='hub')stop();
 wellnessRecordPractice('yoga',yogaRun.session.name,completed,yogaRun.session.steps.length,'poses');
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
buildYogaCards();yogaSelect(0);
$('yogaStart').onclick=()=>yogaBegin(false);$('yogaPractice').onclick=()=>yogaBegin(true);
$('yogaToggleVoice').onclick=()=>{$('yogaVoice').checked=!$('yogaVoice').checked;yogaSyncVoice();if(!$('yogaVoice').checked)yogaQuiet();else if(yogaRun&&yogaRun.phase!=='done')yogaSpeak(YOGA_POSES[yogaRun.session.steps[yogaRun.index][0]].cue)};
$('yogaPause').onclick=()=>{if(!yogaRun)return;yogaRun={...yogaRun,paused:!yogaRun.paused};$('yogaPause').textContent=yogaRun.paused?'Resume':'Pause';if(yogaRun.paused)yogaQuiet()};
$('yogaSkip').onclick=()=>{if(!yogaRun)return;yogaQuiet();yogaRun=yogaSkip(yogaRun);if(yogaRun.phase==='done')yogaFinish()};
$('yogaEnd').onclick=yogaSetup;$('yogaAgain').onclick=yogaSetup;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&yogaRun&&yogaRun.phase!=='done'){yogaQuiet();yogaRun={...yogaRun,paused:true};$('yogaPause').textContent='Resume'}});
