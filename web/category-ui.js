// A category is navigation, not a game. Activities own their own session lifecycle.
// Register additional implemented activities here with their panel and enter/leave hooks.
const WELLNESS_ACTIVITIES=Object.freeze({
 yoga:Object.freeze({
  panel:'yogaGame',heading:'yogaTitle',title:'Yoga Coach',openButton:'openYoga',
  enter:yogaEnter,leave:yogaLeave
 }),
 tempo:Object.freeze({panel:'arcadeGame',heading:'tempoWellnessTitle',title:'Tempo Circuit',openButton:'openTempo',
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
 }),
 sun:Object.freeze({panel:'sunGame',heading:'sunTitle',title:'Surya Namaskar',openButton:'openSun',enter:sunEnter,leave:sunLeave})
});
const WELLNESS_HISTORY_KEY='khelbox-wellness-last-practice-v1';
let lastArcadeGame;
let currentCategory='arcade',currentWellnessActivity=null,wellnessLastPractice=null;
try{
 const saved=JSON.parse(localStorage.getItem(WELLNESS_HISTORY_KEY)||'null');
 if(saved&&Object.hasOwn(WELLNESS_ACTIVITIES,saved.activity)&&typeof saved.session==='string'&&
 Number.isInteger(saved.completed)&&Number.isInteger(saved.total)&&saved.completed>0&&
 saved.total>=saved.completed&&Number.isFinite(saved.at)&&Number.isFinite(new Date(saved.at).getTime()))wellnessLastPractice=saved;
}catch{}
function wellnessRenderRecent(){
 $('wellnessRecent').hidden=!wellnessLastPractice;
 if(!wellnessLastPractice){$('wellnessRecentName').textContent='';$('wellnessRecentDetails').textContent='';return}
 const p=wellnessLastPractice;
 $('wellnessRecentName').textContent=WELLNESS_ACTIVITIES[p.activity].title+' · '+p.session;
 $('wellnessRecentDetails').textContent=p.completed+' of '+p.total+(p.activity==='sun'?' steps completed · ':' poses completed · ')+new Date(p.at).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
}
function wellnessRecordPractice(activity,session,completed,total){
 // Skipping every pose or abandoning a practice doesn't create an entry.
 if(!Object.hasOwn(WELLNESS_ACTIVITIES,activity)||!Number.isInteger(completed)||!Number.isInteger(total)||completed<=0||total<completed)return;
 wellnessLastPractice={activity,session,completed,total,at:Date.now()};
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
function wellnessShowCatalog(){
 wellnessCloseActivity();$('wellnessCategory').hidden=false;wellnessRenderRecent();
 drawYogaGuide($('wellnessYogaGuide'),'warriorLeft',false);
 drawYogaGuide($('wellnessSunGuide'),'dog',true);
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
$('categoryArcade').onclick=()=>selectCategory('arcade');
$('categoryWellness').onclick=()=>selectCategory('wellness');
for(const [id,activity] of Object.entries(WELLNESS_ACTIVITIES))$(activity.openButton).onclick=()=>wellnessOpenActivity(id);
$('wellnessBack').onclick=$('sunBack').onclick=$('tempoBack').onclick=()=>{if(currentCategory==='wellness')wellnessShowCatalog()};
$('wellnessClearHistory').onclick=wellnessClear;
$('wellnessYogaSessions').textContent=YOGA_SESSIONS.length+' guided sessions';
$('yogaStart').hidden=$('sunStart').hidden=touchOnly;
wellnessRenderRecent();
window.addEventListener?.('resize',()=>{if(currentCategory==='wellness'&&currentWellnessActivity===null){drawYogaGuide($('wellnessYogaGuide'),'warriorLeft',false);drawYogaGuide($('wellnessSunGuide'),'dog',true)}});
