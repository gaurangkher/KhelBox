// A category is navigation, not a game. Activities own their own session lifecycle.
// Register additional implemented activities here with their panel and enter/leave hooks.
const WELLNESS_ACTIVITIES=Object.freeze({
 yoga:Object.freeze({
  panel:'yogaGame',heading:'yogaTitle',title:'Yoga Coach',openButton:'openYoga',
  unit:'poses',enter:yogaEnter,leave:yogaLeave
 }),
 sun:Object.freeze({panel:'sunGame',heading:'sunTitle',title:'Surya Namaskar',openButton:'openSun',
  unit:'steps',enter:sunEnter,leave:sunLeave}),
 mobility:Object.freeze({panel:'mobilityGame',heading:'mobilityTitle',title:'Mobility & Stretch',
  openButton:'openMobility',unit:'movements',
  enter:()=>mobilityActivity.enter(),leave:()=>mobilityActivity.leave()}),
 balance:Object.freeze({panel:'balanceGame',heading:'balanceTitle',title:'Balance Practice',
  openButton:'openBalance',unit:'movements',
  enter:()=>balanceActivity.enter(),leave:()=>balanceActivity.leave()}),
 breathing:Object.freeze({panel:'breathingGame',heading:'breathingTitle',title:'Breathing & Relax',
  openButton:'openBreathing',unit:'minutes',
  enter:()=>breathingActivity.enter(),leave:()=>breathingActivity.leave()}),
 tempo:Object.freeze({panel:'arcadeGame',heading:'tempoWellnessTitle',title:'Tempo Circuit',openButton:'openTempo',
  unit:'reps',
  enter(){
   selectGame('tempo-circuit');
   $('tempoWellnessHeader').hidden=false;
   $('arcadeFooter').hidden=false;
   if(receiver)connectReceiver();
  },
  leave(){
   stop();
   $('tempoWellnessHeader').hidden=true;
   $('arcadeFooter').hidden=true;
   document.body.classList.remove('tempo');
   document.title='KhelBox | Wellness';
  }
 })
});
const WELLNESS_HISTORY_KEY='khelbox-wellness-last-practice-v1';
const WELLNESS_UNITS=['poses','steps','movements','minutes','reps'];
let lastArcadeGame;
let currentCategory='arcade',currentWellnessActivity=null,wellnessLastPractice=null;
try{
 const saved=JSON.parse(localStorage.getItem(WELLNESS_HISTORY_KEY)||'null');
 if(saved&&Object.hasOwn(WELLNESS_ACTIVITIES,saved.activity)&&typeof saved.session==='string'&&
 Number.isFinite(saved.completed)&&Number.isFinite(saved.total)&&saved.completed>0&&
 saved.total>=saved.completed&&Number.isFinite(saved.at)&&Number.isFinite(new Date(saved.at).getTime()))
  wellnessLastPractice={...saved,unit:WELLNESS_UNITS.includes(saved.unit)?saved.unit:WELLNESS_ACTIVITIES[saved.activity].unit};
}catch{}
function wellnessRenderRecent(){
 $('wellnessRecent').hidden=!wellnessLastPractice;
 if(!wellnessLastPractice){$('wellnessRecentName').textContent='';$('wellnessRecentDetails').textContent='';return}
 const p=wellnessLastPractice;
 $('wellnessRecentName').textContent=WELLNESS_ACTIVITIES[p.activity].title+' · '+p.session;
 $('wellnessRecentDetails').textContent=p.completed+' of '+p.total+' '+p.unit+' completed · '+
  new Date(p.at).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
}
function wellnessRecordPractice(activity,session,completed,total,unit){
 // Skipping everything or abandoning a practice doesn't create an entry.
 // History is activity/session/counts/timestamp only — never camera data.
 if(!Object.hasOwn(WELLNESS_ACTIVITIES,activity)||!Number.isFinite(completed)||
 !Number.isFinite(total)||completed<=0||total<completed)return;
 wellnessLastPractice={activity,session,completed,total,
  unit:WELLNESS_UNITS.includes(unit)?unit:WELLNESS_ACTIVITIES[activity].unit,at:Date.now()};
 try{localStorage.setItem(WELLNESS_HISTORY_KEY,JSON.stringify(wellnessLastPractice))}catch{}
 wellnessRenderRecent();
}
function wellnessClear(){
 wellnessLastPractice=null;
 try{localStorage.removeItem(WELLNESS_HISTORY_KEY)}catch{}
 wellnessRenderRecent();
}
function wellnessCloseActivity(){
 if(currentWellnessActivity===null)return;
 const activity=WELLNESS_ACTIVITIES[currentWellnessActivity];
 activity.leave();$(activity.panel).hidden=true;currentWellnessActivity=null;
}
// Catalog cards show the live instructor demonstrating each activity;
// the poster still is the reduced-motion / constrained-device fallback.
const WELLNESS_CATALOG_GUIDES=[
 ['wellnessYogaGuide',{pose:'warriorLeft'}],
 ['wellnessSunGuide',{pose:'dog',profile:true}],
 ['wellnessMobilityGuide',{pose:'mountain',virtual:'sideBendLeft'}],
 ['wellnessBalanceGuide',{pose:'prayer',virtual:'treeLeft'}],
 ['wellnessBreathingGuide',{pose:'prayer'}],
 ['wellnessTempoGuide',{pose:'star'}]
];
let catalogGuideAt=0;
function wellnessCatalogGuides(now){
 // One shared WebGL player: draw each visible card in turn, throttled so
 // the catalog stays light. Cards below the fold are skipped.
 if(now-catalogGuideAt<66)return;
 catalogGuideAt=now;
 for(const [id,spec] of WELLNESS_CATALOG_GUIDES){
  const canvas=$(id);
  if(!canvas||canvas.offsetParent===null&&canvas.getBoundingClientRect().height===0)continue;
  const rect=canvas.getBoundingClientRect();
  if(rect.bottom<0||rect.top>window.innerHeight)continue;
  drawGuide(canvas,spec,now);
 }
}
function wellnessShowCatalog(){
 wellnessCloseActivity();$('wellnessCategory').hidden=false;wellnessRenderRecent();
 catalogGuideAt=0;
 $('wellnessTitle').focus?.();
}
function wellnessOpenActivity(id){
 if(currentCategory!=='wellness'||!Object.hasOwn(WELLNESS_ACTIVITIES,id)||currentWellnessActivity===id)return;
 wellnessCloseActivity();$('wellnessCategory').hidden=true;
 const activity=WELLNESS_ACTIVITIES[id];currentWellnessActivity=id;
 $(activity.panel).hidden=false;activity.enter();$(activity.heading).focus?.();
}
function selectCategory(category){
 if(category!=='arcade'&&category!=='wellness')return;
 if(category===currentCategory){if(category==='wellness'&&currentWellnessActivity!==null)wellnessShowCatalog();return}
 wellnessCloseActivity();stop();currentCategory=category;
 const wellness=category==='wellness';
 $('arcadeGame').hidden=wellness;$('arcadeFooter').hidden=wellness;
 $('wellnessCategory').hidden=!wellness;
 $('categoryArcade').className=wellness?'subtle':'';$('categoryWellness').className=wellness?'':'subtle';
 $('categoryArcade').setAttribute('aria-pressed',String(!wellness));$('categoryWellness').setAttribute('aria-pressed',String(wellness));
 document.body.classList.toggle('wellness-mode',wellness);
 if(wellness){
  lastArcadeGame=game.id;
  flight?.select(false);
  document.body.classList.remove('tempo');
  document.title='KhelBox | Wellness';
  wellnessShowCatalog();
 }else{
  selectGame(lastArcadeGame);
  if(receiver)connectReceiver();
 }
}
function wellnessRunActive(){
 return !!(yogaRun||sunRun||mobilityRun||balanceRun||breathingRun);
}
// Called from the main render loop while the Wellness category is showing
// (Tempo Circuit renders through the arcade loop instead).
function wellnessRender(now){
 if(currentWellnessActivity===null){wellnessCatalogGuides(now);return}
 if(currentWellnessActivity==='yoga')yogaRender(now);
 else if(currentWellnessActivity==='sun')sunRender(now);
 else if(currentWellnessActivity==='mobility')mobilityActivity.render(now);
 else if(currentWellnessActivity==='balance')balanceActivity.render(now);
 else if(currentWellnessActivity==='breathing')breathingActivity.render(now);
}
$('categoryArcade').onclick=()=>selectCategory('arcade');
$('categoryWellness').onclick=()=>selectCategory('wellness');
for(const [id,activity] of Object.entries(WELLNESS_ACTIVITIES))$(activity.openButton).onclick=()=>wellnessOpenActivity(id);
$('wellnessBack').onclick=$('sunBack').onclick=$('tempoBack').onclick=
 $('mobilityBack').onclick=$('balanceBack').onclick=$('breathingBack').onclick=
 ()=>{if(currentCategory==='wellness')wellnessShowCatalog()};
$('wellnessClearHistory').onclick=wellnessClear;
$('wellnessYogaSessions').textContent=YOGA_SESSIONS.length+' guided sessions';
$('wellnessMobilitySessions').textContent=MOBILITY_SESSIONS.length+' guided sessions';
$('wellnessBalanceSessions').textContent=BALANCE_SESSIONS.length+' guided sessions';
$('yogaStart').hidden=$('sunStart').hidden=$('mobilityStart').hidden=$('balanceStart').hidden=touchOnly;
wellnessRenderRecent();
