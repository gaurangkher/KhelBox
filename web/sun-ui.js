// Shared motion lifecycle, separate flow state and voice controls.
let sunOpen=false,sunRounds=1,sunPace=SUN_FOLLOW_SECONDS,sunRun=null,sunPrev=0,sunLastIndex=-1,sunLastFeedback='',sunPendingFeedback='',sunFeedbackSince=0,sunLastSpoken=0;
const sunPaceCards=[];
function buildSunPaces(){
 const grid=$('sunPaceGrid');
 if(!grid||sunPaceCards.length)return;
 SUN_PACES.forEach(pace=>{
  const card=document.createElement('button');
  card.className='session-card pace-card';card.id='sunPace-'+pace.id;
  const name=document.createElement('strong');name.textContent=pace.name;
  const meta=document.createElement('small');meta.textContent=pace.seconds+' seconds per step';
  const desc=document.createElement('span');desc.textContent=pace.description;
  card.append(name,meta,desc);
  card.onclick=()=>sunSelectPace(pace.seconds);
  grid.appendChild(card);sunPaceCards.push([card.id,pace.seconds]);
 });
}
function sunSelectPace(seconds){sunPace=seconds;sunPaceCards.forEach(([id,value])=>$(id).setAttribute('aria-pressed',String(value===seconds)))}
function sunQuiet(){try{window.speechSynthesis?.cancel()}catch{}}
function sunSpeak(text){if(!$('sunVoice').checked||!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;try{sunQuiet();const u=new window.SpeechSynthesisUtterance(text);u.rate=.88;window.speechSynthesis.speak(u)}catch{}}
function sunSyncVoice(){const enabled=!!$('sunVoice').checked;$('sunToggleVoice').textContent=enabled?'Voice on':'Voice off';$('sunToggleVoice').setAttribute('aria-pressed',String(enabled))}
function sunSelect(rounds){sunRounds=rounds;$('sunOne').setAttribute('aria-pressed',String(rounds===1));$('sunTwo').setAttribute('aria-pressed',String(rounds===2));$('sunFour').setAttribute('aria-pressed',String(rounds===4))}
function sunSetup(){sunQuiet();sunRun=null;sunLastIndex=-1;$('sunSetup').hidden=false;$('sunActive').hidden=true;$('sunDone').hidden=true;$('sunError').textContent='';$('sunTracking').textContent='Camera off';if(mode==='camera'||mode==='hub')stop()}
function sunEnter(){sunOpen=true;buildSunPaces();sunSelectPace(sunPace);sunSetup();$('sunStart').textContent=receiver?'Start with motion hub':'Start with camera'}
function sunLeave(){sunOpen=false;sunSetup()}
function sunInstruction(step){const info=SUN_POSES[step.pose];if(step.pose!=='lunge')return info.cue;return step.step===4?'If comfortable, step your '+step.lead+' foot back into a gentle lunge. Use a stable support if needed.':'If comfortable, bring your '+step.lead+' foot forward, using a stable support if needed. A small step is fine.'}
function sunBegin(practice){
 guideAnimations.delete($('sunGuide'));
 sunRun=sunStart(sunRounds,practice,performance.now(),sunPace);sunPrev=performance.now();sunLastIndex=-1;sunLastFeedback='';sunPendingFeedback='';sunLastSpoken=0;
 $('sunSetup').hidden=true;$('sunDone').hidden=true;$('sunActive').hidden=false;$('sunPause').textContent='Pause';$('sunGame').classList.toggle('sun-practice',practice);sunSyncVoice();
 const step=sunRun.steps[0],info=SUN_POSES[step.pose];sunSpeak(info.name+'. '+sunInstruction(step)+' '+info.breath);sunLastSpoken=performance.now();sunLastIndex=0;
 if(practice){if(mode==='camera'||mode==='hub')stop()}else if(receiver){connectReceiver()}else{startCamera()}
}
function sunFinish(){
 sunQuiet();$('sunActive').hidden=true;$('sunDone').hidden=false;const count=kind=>sunRun.results.filter(r=>r.kind===kind).length;
 const completed=sunRun.results.length-count('skipped');
 $('sunSummary').textContent=completed+' of '+sunRun.steps.length+' steps completed · '+count('skipped')+' skipped.';
 $('sunAssessmentSummary').textContent=sunRun.practice?'Follow-along mode — no camera assessment.':count('detected')+' approximate pose matches · '+count('manual')+' manually continued. This is not a form or ability score.';
 if(mode==='camera'||mode==='hub')stop();$('sunTracking').textContent='Camera off';
 wellnessRecordPractice('sun',sunRounds===1?'One round':sunRounds+' rounds',completed,sunRun.steps.length,'steps');sunSpeak('Practice complete. Take a moment to relax.');
}
function sunRender(now){
 const dt=(now-sunPrev)/1000;sunPrev=now;
 if(!sunOpen||!sunRun||sunRun.done){return}
 if(!sunRun.practice&&!receiver&&mode==='none'){const detail=$('instruction').textContent;sunSetup();$('sunError').textContent='Camera stopped: '+detail+' Try again or follow along without camera.';return}
 const age=frame&&Number.isFinite(frame.ageMs)?Math.max(0,frame.ageMs):Infinity;
 const fresh=mode!=='none'&&frame&&age+now-lastFrame<500;
 const aspect=Number.isFinite(frame?.imageAspect)&&frame.imageAspect>0?frame.imageAspect:4/3;
 const sample=fresh?{points:frame.points,aspect,seq:frame.seq,at:lastFrame-age}:null;
 if(!document.hidden)sunRun=sunStep(sunRun,now,dt,sample);
 if(sunRun.done){sunFinish();return}
 const step=sunRun.steps[sunRun.index],info=SUN_POSES[step.pose],instruction=sunInstruction(step);
 if(sunLastIndex!==sunRun.index){sunLastIndex=sunRun.index;sunLastFeedback='';sunPendingFeedback='';sunFeedbackSince=now;if(!sunRun.paused){sunSpeak(info.name+'. '+instruction+' '+info.breath);sunLastSpoken=now}}
 $('sunTracking').textContent=sunRun.practice?'Follow-along':sunRun.assessment.visible?'Tracking available':'Waiting for tracking';
 $('sunPose').textContent=info.name;$('sunSanskrit').textContent=info.sanskrit;$('sunInstruction').textContent=instruction;$('sunBreath').textContent=info.breath;
 $('sunProgress').textContent='Round '+step.round+' of '+sunRounds+' · Step '+(sunRun.index+1)+' of '+sunRun.steps.length;
 $('sunNext').textContent=sunRun.index+1<sunRun.steps.length?SUN_POSES[sunRun.steps[sunRun.index+1].pose].name:'Finish & relax';
 $('sunPhase').textContent=sunRun.paused?'Paused':sunRun.practice?'Follow along':!sunRun.assessment.visible?'Find your frame':sunRun.stableSince!==null?'Hold gently':sunRun.assessment.matched&&!sunRun.leftPrevious?'Move to next pose':'Move at your pace';
 $('sunTime').textContent=sunRun.practice?Math.max(0,Math.ceil((sunRun.pace??SUN_FOLLOW_SECONDS)-sunRun.elapsed)):sunRun.stableSince!==null?'Matching':'—';
 $('sunTimeUnit').textContent=sunRun.practice?'seconds':'pose check';
 $('sunBar').value=(sunRun.index+(sunRun.practice?sunRun.elapsed/(sunRun.pace??SUN_FOLLOW_SECONDS):0))/sunRun.steps.length;
 $('sunMatch').textContent=sunRun.assessment.visible?(sunRun.assessment.matched?'Approximate match':'Adjust if comfortable'):'Not assessed';
 const cue=sunRun.paused?'Resume when ready.':sunRun.practice?'Take your time; pause or continue manually whenever needed.':sunRun.assessment.cue||'Move toward the next pose when comfortable.';
 if(cue!==sunPendingFeedback){sunPendingFeedback=cue;sunFeedbackSince=now}
 if(cue!==sunLastFeedback&&(now-sunFeedbackSince>650||sunRun.paused||!sunRun.assessment.visible)){
  $('sunFeedback').textContent=cue;sunLastFeedback=cue;
  if(!sunRun.practice&&!sunRun.paused&&!sunRun.assessment.matched&&now-sunLastSpoken>10000){sunSpeak(cue);sunLastSpoken=now}
 }
 drawYogaGuide($('sunGuide'),step.pose,true,now,sunRun.paused);
 if(!sunRun.practice)drawYogaPlayer($('sunPlayer'),fresh?frame.points:null,aspect,mode==='camera'&&!native?$('preview'):null);
}
function sunMove(kind){if(!sunRun||sunRun.done)return;sunQuiet();sunRun=sunManual(sunRun,kind,performance.now());if(sunRun.done)sunFinish()}
$('sunOne').onclick=()=>sunSelect(1);$('sunTwo').onclick=()=>sunSelect(2);$('sunFour').onclick=()=>sunSelect(4);
$('sunStart').onclick=()=>sunBegin(false);$('sunPractice').onclick=()=>sunBegin(true);
$('sunToggleVoice').onclick=()=>{$('sunVoice').checked=!$('sunVoice').checked;sunSyncVoice();if(!$('sunVoice').checked)sunQuiet();else if(sunRun&&!sunRun.done)sunSpeak(sunInstruction(sunRun.steps[sunRun.index]))};
$('sunPause').onclick=()=>{if(!sunRun||sunRun.done)return;sunRun=sunPause(sunRun,!sunRun.paused,performance.now());$('sunPause').textContent=sunRun.paused?'Resume':'Pause';if(sunRun.paused)sunQuiet();else if($('sunVoice').checked)sunSpeak(sunInstruction(sunRun.steps[sunRun.index]))};
$('sunManual').onclick=()=>sunMove('manual');$('sunSkip').onclick=()=>sunMove('skipped');$('sunEnd').onclick=sunSetup;$('sunAgain').onclick=sunSetup;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&sunRun&&!sunRun.done){sunQuiet();sunRun=sunPause(sunRun,true,performance.now());$('sunPause').textContent='Resume'}});
