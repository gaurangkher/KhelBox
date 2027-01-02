// Mobility & Stretch and Balance Practice share one guided-sequence
// controller; Breathing & Relax has its own pacer. All three follow the
// Yoga Coach lifecycle: explicit camera start, camera-free follow-along,
// pause/skip/end, voice cues, and minimal local history.
let mobilityRun=null,balanceRun=null,breathingRun=null;

function wellnessSpeak(voiceId,message){
 if(!$(voiceId).checked||!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
 try{window.speechSynthesis.cancel();const u=new window.SpeechSynthesisUtterance(message);u.rate=.88;window.speechSynthesis.speak(u)}catch{}
}
function wellnessQuiet(){try{window.speechSynthesis?.cancel()}catch{}}
function sessionMinutes(session,movements){
 const seconds=session.steps.reduce((n,[id,target])=>
  n+(movements[id].kind==='reps'?target*WELLNESS_REP_SECONDS:target)+WELLNESS_INTRO_SECONDS,0);
 return '~ '+(Math.round(seconds/30)/2)+' min · '+session.steps.length+' movements';
}

function createGuidedActivity(id,movements,sessions,activityId){
 const el=name=>$(id+name);
 let open=false,session=sessions[0],run=null,practiceMode=false,prev=0,key='',lastCue='',candidate='',cueSince=0,spokenAt=0;
 const cards=[];
 function syncVoice(){
  const enabled=!!el('Voice').checked;
  el('ToggleVoice').textContent=enabled?'Voice on':'Voice off';
  el('ToggleVoice').setAttribute('aria-pressed',String(enabled));
 }
 function select(i){
  session=sessions[i];
  cards.forEach((cardId,j)=>$(cardId).setAttribute('aria-pressed',String(i===j)));
  el('Selected').textContent=session.name+' selected';
 }
 function buildCards(){
  const grid=el('SessionGrid');
  if(!grid||cards.length)return;
  sessions.forEach((entry,i)=>{
   const card=document.createElement('button');
   card.className='session-card';card.id=id+'Session-'+entry.id;
   const name=document.createElement('strong');name.textContent=entry.name;
   const meta=document.createElement('small');meta.textContent=sessionMinutes(entry,movements);
   const desc=document.createElement('span');desc.textContent=entry.description;
   card.append(name,meta,desc);
   card.onclick=()=>select(i);
   grid.appendChild(card);cards.push(card.id);
  });
 }
 function setRun(next){
  run=next;
  if(id==='mobility')mobilityRun=next;else balanceRun=next;
 }
 function setup(){
  wellnessQuiet();setRun(null);key='';
  el('Setup').hidden=false;el('Active').hidden=true;el('Done').hidden=true;
  el('Error').textContent='';el('Tracking').textContent='Camera off';
  if(mode==='camera'||mode==='hub')stop();
 }
 function enter(){
  open=true;buildCards();select(sessions.indexOf(session));setup();
  el('Start').textContent=receiver?'Start with motion hub':'Start with camera';
 }
 function leave(){open=false;setup()}
 function begin(practice){
  guideAnimations.delete(el('Guide'));
  practiceMode=practice;setRun(wellnessStart(session,movements));
  prev=performance.now();key='';lastCue='';candidate='';spokenAt=0;
  el('Setup').hidden=true;el('Active').hidden=false;el('Done').hidden=true;
  el('Pause').textContent='Pause';
  $(id+'Game').classList.toggle('yoga-practice',practice);
  syncVoice();
  const info=movements[session.steps[0][0]];
  wellnessSpeak(id+'Voice',info.name+'. '+info.cue+' '+info.breath);
  key='0:intro';spokenAt=performance.now();
  if(practice){if(mode==='camera'||mode==='hub')stop()}
  else if(receiver)connectReceiver();else startCamera();
 }
 function finish(){
  wellnessQuiet();el('Active').hidden=true;el('Done').hidden=false;
  const completed=run.results.filter(r=>!r.skipped).length;
  el('Summary').textContent=completed+' of '+run.session.steps.length+' movements completed. '+
   (run.results.length-completed)+' skipped.';
  const visible=run.results.reduce((n,r)=>n+r.visible,0),
        matched=run.results.reduce((n,r)=>n+r.matched,0);
  el('FormSummary').textContent=practiceMode
   ?'Follow-along mode — no form assessment recorded.'
   :visible>0?'Approximate alignment matched for '+Math.round(matched)+' seconds of '+
     Math.round(visible)+' tracked seconds. This is not a measure of ability.'
   :'No reliable tracking was recorded.';
  if(mode==='camera'||mode==='hub')stop();
  el('Tracking').textContent='Camera off';
  wellnessRecordPractice(activityId,run.session.name,completed,run.session.steps.length,'movements');
  wellnessSpeak(id+'Voice','Practice complete. Take a moment to relax.');
 }
 function render(now){
  const dt=(now-prev)/1000;prev=now;
  if(!open)return;
  const fresh=mode!=='none'&&frame&&Number.isFinite(frame.ageMs)&&frame.ageMs+(now-lastFrame)<650;
  const aspect=Number.isFinite(frame?.imageAspect)&&frame.imageAspect>0?frame.imageAspect:4/3;
  el('Tracking').textContent=practiceMode&&run?'Follow-along':fresh?'Tracking available':
   mode==='camera'||mode==='hub'?'Waiting for tracking':'Camera off';
  if(!run||run.phase==='done')return;
  if(!practiceMode&&!receiver&&mode==='none'){
   const detail=$('instruction').textContent;setup();
   el('Error').textContent='Camera stopped: '+detail+' You can retry or follow along without camera.';
   return;
  }
  const [movementId,target]=run.session.steps[run.index],info=movements[movementId];
  const assessment=info.assess?info.assess(fresh?frame.points:null,aspect):{visible:true,matched:true,cue:''};
  const stepKey=run.index+':'+run.phase;
  if(stepKey!==key){
   const newMovement=key.split(':')[0]!==String(run.index);
   key=stepKey;candidate='';lastCue='';cueSince=now;
   if(newMovement){wellnessSpeak(id+'Voice',info.name+'. '+info.cue+' '+info.breath);spokenAt=now}
  }
  if(!document.hidden)setRun(wellnessStep(run,dt,assessment,practiceMode));
  if(run.phase==='done'){finish();return}
  if(run.index+':'+run.phase!==stepKey)return;
  el('Pose').textContent=info.name;
  el('Instruction').textContent=info.cue;
  el('Breath').textContent=info.breath;
  el('Progress').textContent=run.session.name+' · Movement '+(run.index+1)+' of '+run.session.steps.length;
  const reps=info.kind==='reps';
  el('Phase').textContent=run.paused?'Paused':
   (!practiceMode&&!assessment.visible)?'Find your frame':
   run.phase==='intro'?'Get ready':reps?'Move gently':'Hold gently';
  el('Time').textContent=run.phase==='intro'
   ?Math.max(0,Math.ceil(WELLNESS_INTRO_SECONDS-run.elapsed))
   :reps?run.reps+' / '+target:Math.max(0,Math.ceil(target-run.elapsed));
  el('TimeUnit').textContent=run.phase==='intro'?'seconds':reps?'repetitions':'seconds';
  const stepProgress=run.phase==='intro'?0:
   reps?run.reps/target:Math.min(1,run.elapsed/target);
  el('Bar').value=(run.index+stepProgress)/run.session.steps.length;
  el('Match').textContent=practiceMode?'Follow along':
   assessment.visible?(reps?'Counting gently':assessment.matched?'Approximate match':'Adjust if comfortable'):'Not assessed';
  const cue=run.paused?'Practice paused. Resume when you are ready.':
   practiceMode?'Follow the guide at your own pace. Support and skipping are always fine.':
   !assessment.visible?assessment.cue:
   run.phase==='intro'?'Move into position when you are ready. Use support if you like.':
   reps?(assessment.cue||info.cue):assessment.cue;
  if(cue!==candidate){candidate=cue;cueSince=now}
  if(cue!==lastCue&&(now-cueSince>650||!assessment.visible||run.paused)){
   el('Feedback').textContent=cue;lastCue=cue;
   if(!practiceMode&&!run.paused&&run.phase==='active'&&now-spokenAt>6500){
    wellnessSpeak(id+'Voice',cue);spokenAt=now;
   }
  }
  drawGuide(el('Guide'),info.guide,now,run.paused);
  if(!practiceMode)drawYogaPlayer(el('Player'),fresh?frame.points:null,aspect,
   mode==='camera'&&!native?$('preview'):null);
 }
 el('Start').onclick=()=>begin(false);
 el('Practice').onclick=()=>begin(true);
 el('ToggleVoice').onclick=()=>{
  el('Voice').checked=!el('Voice').checked;syncVoice();
  if(!el('Voice').checked)wellnessQuiet();
  else if(run&&run.phase!=='done')wellnessSpeak(id+'Voice',movements[run.session.steps[run.index][0]].cue);
 };
 el('Pause').onclick=()=>{
  if(!run)return;
  setRun({...run,paused:!run.paused});
  el('Pause').textContent=run.paused?'Resume':'Pause';
  if(run.paused)wellnessQuiet();
 };
 el('Skip').onclick=()=>{
  if(!run)return;
  wellnessQuiet();setRun(wellnessSkip(run));
  if(run.phase==='done')finish();
 };
 el('End').onclick=setup;
 el('Again').onclick=setup;
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&run&&run.phase!=='done'){
   wellnessQuiet();setRun({...run,paused:true});el('Pause').textContent='Resume';
  }
 });
 return {enter,leave,render,get open(){return open}};
}

const mobilityActivity=createGuidedActivity('mobility',MOBILITY_MOVEMENTS,MOBILITY_SESSIONS,'mobility');
const balanceActivity=createGuidedActivity('balance',BALANCE_MOVEMENTS,BALANCE_SESSIONS,'balance');

// Breathing & Relax: a visual pacer synced to the instructor's breathing.
// No camera, no holds required, easy exit at any moment.
const breathingActivity=(()=>{
 const el=name=>$('breathing'+name);
 let open=false,pattern=BREATHING_PATTERNS[0],minutes=BREATHING_LENGTHS[1],run=null,prev=0,lastPhase=-1;
 const patternCards=[],lengthCards=[];
 function buildCards(){
  if(patternCards.length)return;
  BREATHING_PATTERNS.forEach((entry,i)=>{
   const card=document.createElement('button');
   card.className='session-card';card.id='breathingPattern-'+entry.id;
   const name=document.createElement('strong');name.textContent=entry.name;
   const meta=document.createElement('small');
   meta.textContent=entry.phases.map(([,s])=>s).join('-')+' · '+
    Math.round(600/entry.phases.reduce((n,[,s])=>n+s,0))/10+' breaths/min';
   const desc=document.createElement('span');desc.textContent=entry.description;
   card.append(name,meta,desc);
   card.onclick=()=>selectPattern(i);
   el('PatternGrid').appendChild(card);patternCards.push(card.id);
  });
  BREATHING_LENGTHS.forEach((length,i)=>{
   const card=document.createElement('button');
   card.className='session-card length-card';card.id='breathingLength-'+length;
   const name=document.createElement('strong');
   name.textContent=length+(length===1?' minute':' minutes');
   const desc=document.createElement('span');
   desc.textContent=i===0?'A brief reset':i===1?'A comfortable practice':'A longer unwind';
   card.append(name,desc);
   card.onclick=()=>selectLength(i);
   el('LengthGrid').appendChild(card);lengthCards.push(card.id);
  });
 }
 function selectPattern(i){
  pattern=BREATHING_PATTERNS[i];
  patternCards.forEach((cardId,j)=>$(cardId).setAttribute('aria-pressed',String(i===j)));
  el('Selected').textContent=pattern.name+' selected';
 }
 function selectLength(i){
  minutes=BREATHING_LENGTHS[i];
  lengthCards.forEach((cardId,j)=>$(cardId).setAttribute('aria-pressed',String(i===j)));
 }
 function syncVoice(){
  const enabled=!!el('Voice').checked;
  el('ToggleVoice').textContent=enabled?'Voice on':'Voice off';
  el('ToggleVoice').setAttribute('aria-pressed',String(enabled));
 }
 function setup(){
  wellnessQuiet();run=null;breathingRun=null;lastPhase=-1;
  el('Setup').hidden=false;el('Active').hidden=true;el('Done').hidden=true;
 }
 function enter(){open=true;buildCards();selectPattern(BREATHING_PATTERNS.indexOf(pattern));selectLength(BREATHING_LENGTHS.indexOf(minutes));setup()}
 function leave(){open=false;setup()}
 function begin(){
  guideAnimations.delete(el('Guide'));
  run=breathingStart(pattern,minutes,el('Holds').checked);
  breathingRun=run;prev=performance.now();lastPhase=-1;
  el('Setup').hidden=true;el('Active').hidden=false;el('Done').hidden=true;
  el('Pause').textContent='Pause';syncVoice();
  wellnessSpeak('breathingVoice','Find a comfortable position, sitting or standing. '+
   'Breathe with the circle. If a pause ever feels uncomfortable, breathe normally instead.');
 }
 function finish(){
  wellnessQuiet();el('Active').hidden=true;el('Done').hidden=false;
  const doneMinutes=Math.max(1,Math.round(run.elapsed/60));
  el('Summary').textContent=doneMinutes+(doneMinutes===1?' minute':' minutes')+' of '+
   pattern.name.toLowerCase()+' · '+run.cycles+' full breaths.';
  wellnessRecordPractice('breathing',pattern.name,Math.min(doneMinutes,minutes),minutes,'minutes');
  run=null;breathingRun=null;
 }
 function render(now){
  const dt=(now-prev)/1000;prev=now;
  if(!open||!run)return;
  if(!document.hidden){run=breathingStep(run,dt);breathingRun=run}
  if(run.done){finish();return}
  const [label,seconds]=run.phases[run.phaseIndex];
  if(run.phaseIndex!==lastPhase){
   lastPhase=run.phaseIndex;
   if(!run.paused)wellnessSpeak('breathingVoice',label);
  }
  const level=breathingLevel(run);
  el('Phase').textContent=run.paused?'Paused':label;
  el('Time').textContent=Math.max(1,Math.ceil(seconds-run.phaseElapsed));
  el('Progress').textContent=pattern.name+' · breath '+(run.cycles+1)+' · '+
   Math.max(0,Math.ceil((run.totalSeconds-run.elapsed)/60))+' min left';
  el('Pacer').style.setProperty('--breath',level.toFixed(3));
  el('Bar').value=run.elapsed/run.totalSeconds;
  drawGuide(el('Guide'),{pose:'prayer',breathLevel:level},now,run.paused);
 }
 el('Begin').onclick=begin;
 el('ToggleVoice').onclick=()=>{
  el('Voice').checked=!el('Voice').checked;syncVoice();
  if(!el('Voice').checked)wellnessQuiet();
 };
 el('Pause').onclick=()=>{
  if(!run)return;
  run={...run,paused:!run.paused};breathingRun=run;
  el('Pause').textContent=run.paused?'Resume':'Pause';
  if(run.paused)wellnessQuiet();
 };
 el('End').onclick=()=>{
  // Ending early still counts the minutes practiced, without pressure.
  if(run&&run.elapsed>=30)finish();else setup();
 };
 el('Again').onclick=setup;
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&run&&!run.done){
   wellnessQuiet();run={...run,paused:true};breathingRun=run;el('Pause').textContent='Resume';
  }
 });
 return {enter,leave,render,get open(){return open}};
})();
