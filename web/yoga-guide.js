const instructorBounds=/*INSTRUCTOR_BOUNDS*/;
const instructorPosters=/*INSTRUCTOR_POSTERS*/;
const guideAnimations=new WeakMap();
const guideReducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
const guideImages=new Map();
let liveInstructor, instructorLoading, lastGuideCanvas;

function loadInstructor(){
  if(!instructorLoading){
    instructorLoading=Promise.resolve().then(()=>{
      /*INSTRUCTOR_PLAYER*/
      const bytes=Uint8Array.from(atob('/*INSTRUCTOR_MODEL*/'),c=>c.charCodeAt(0));
      return InstructorPlayer.createPlayer(bytes.buffer,instructorBounds);
    }).then(player=>{liveInstructor=player}).catch(()=>{});
  }
}

// Constrained devices and reduced-motion use stills rendered from the same
// Blender rig; everywhere else the live instructor demonstrates, breathing
// and moving through each exercise.
function paintGuidePoster(canvas,pose){
  if(typeof Image==='undefined')return;
  let image=guideImages.get(pose);
  if(!image){
    image=new Image();image.src=instructorPosters[pose];guideImages.set(pose,image);
  }
  const paint=()=>{
    if(canvas.dataset.guidePose!==pose||canvas.dataset.guideView==='animated')return;
    const c=canvas.getContext('2d');
    const scale=Math.min(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight);
    const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
    const g=c.createRadialGradient(canvas.width/2,canvas.height*.34,10,canvas.width/2,canvas.height*.55,canvas.width*.85);
    g.addColorStop(0,'#e6ead9');g.addColorStop(.55,'#b7c6b2');g.addColorStop(1,'#8ba58f');
    c.fillStyle=g;c.fillRect(0,0,canvas.width,canvas.height);
    c.drawImage(image,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
  };
  if(image.complete && image.naturalWidth)paint();
  else image.addEventListener('load',paint,{once:true});
}

// spec: {pose, profile, virtual, breathLevel}. Virtual poses are procedural
// demonstrations for movements without a rig pose; the poster fallback shows
// the nearest rig pose.
function drawGuide(canvas,spec,now,paused=false){
  const pose=spec.pose,profile=!!spec.profile;
  const rect=canvas.getBoundingClientRect(), scale=Math.min(devicePixelRatio,2,1024/Math.max(rect.width,rect.height,1));
  const w=Math.round(rect.width*scale),h=Math.round(rect.height*scale);
  if(!w||!h||!canvas.dataset)return;
  let state=guideAnimations.get(canvas);
  const still=now===undefined||guideReducedMotion?.matches;
  const resized=canvas.width!==w||canvas.height!==h;
  if(resized){canvas.width=w;canvas.height=h}
  if(!state){
    state={last:now,pose:null,virtual:null};guideAnimations.set(canvas,state);
  }
  const changed=state.pose!==pose||state.virtual!==(spec.virtual||null);
  const first=state.pose===null||lastGuideCanvas!==canvas;
  const dt=paused||state.last===undefined?0:Math.max(0,Math.min(.1,(now-state.last)/1000));
  state.pose=pose;state.virtual=spec.virtual||null;state.last=now;canvas.dataset.guidePose=pose;
  if(!still && !liveInstructor)loadInstructor();
  if(!still && liveInstructor){
    try{
      liveInstructor.render(canvas,pose,profile,dt,first,
        {virtual:spec.virtual,breathLevel:spec.breathLevel});
      lastGuideCanvas=canvas;canvas.dataset.guideView='animated';
      return;
    }catch{liveInstructor=null}
  }
  if(changed||resized||canvas.dataset.guideView!=='poster'){
    canvas.dataset.guideView='poster';paintGuidePoster(canvas,pose);
  }
}
function drawYogaGuide(canvas,pose,profile,now,paused=false){
  drawGuide(canvas,{pose,profile},now,paused);
}
