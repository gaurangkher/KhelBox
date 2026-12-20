import {calibrate,hands,newRound,step} from './engine.js';
const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
let frame=null,lastFrame=0,cal=null,demo=false,mouse=[],round=null,prev=performance.now(),calPending=false;
const overlay=$('overlay'),heading=$('heading'),instruction=$('instruction');
function ready(){return demo||(cal&&tracking());}
function tracking(){return frame&&frame.ageMs<800&&performance.now()-lastFrame<800&&frame.points.length>=33;}
function show(title,body){heading.textContent=title;instruction.textContent=body;overlay.hidden=false;}
async function poll(){try{const response=await fetch('pose',{cache:'no-store',signal:AbortSignal.timeout(900)});if(!response.ok)throw Error('Offline');const f=await response.json();if(f.version!==1||!Array.isArray(f.points))throw Error('Bad protocol');frame=f;lastFrame=performance.now();$('connection').textContent=f.ageMs<800?'Motion hub connected':'Camera waiting';$('metrics').textContent=`${f.fps.toFixed(1)} FPS · ${f.inferenceMs} ms inference`; }catch{frame=null;$('connection').textContent='Motion hub disconnected';$('metrics').textContent='No camera data';}finally{setTimeout(poll,50)}}
poll();
$('calibrate').onclick=()=>{demo=false;calPending=true;show('Stretch both arms out','Hold your arms horizontally until calibration succeeds. Keep your entire upper body in view.');};
$('play').onclick=()=>{if(ready()){round=newRound();overlay.hidden=true;prev=performance.now();}};
$('demo').onclick=()=>{demo=true;calPending=false;round=newRound();overlay.hidden=true;$('calStatus').textContent='Mouse demo';prev=performance.now()};
$('reset').onclick=()=>{round=null;show('Ready to play?','Calibrate with both arms extended, or try a mouse demo.');$('score').textContent='0';$('time').textContent='45'};
$('fullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else document.documentElement.requestFullscreen().catch(()=>{})};
canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();mouse=[{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}]});canvas.addEventListener('pointerleave',()=>mouse=[]);
function render(now){
 const dt=(now-prev)/1000;prev=now;const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,2),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 if(calPending&&tracking()){const c=calibrate(frame.points);if(c){cal=c;calPending=false;$('calStatus').textContent='Calibrated';show('You’re ready!','Your hands are the controllers. Reach for the seeds and hold briefly.');}}
 $('play').disabled=!ready();const points=demo?mouse:tracking()?hands(frame.points,cal):[];
 const gradient=ctx.createLinearGradient(0,0,w,h);gradient.addColorStop(0,'#183b36');gradient.addColorStop(1,'#0b2526');ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
 for(let i=0;i<22;i++){let x=(i*137.5%100)/100*w,y=(i*37.1%100)/100*h;ctx.fillStyle='#96c9a01c';ctx.beginPath();ctx.ellipse(x,y,w*.03,h*.018,i,0,Math.PI*2);ctx.fill();}
 if(round?.playing){
   if(demo||tracking()){round=step(round,dt,points);$('score').textContent=round.score;$('time').textContent=Math.ceil(round.remaining);}
   if(!round.playing)show('Garden complete!',`You collected ${round.score/10} seeds. Play again to beat your score.`);
   else if(!demo&&!tracking()){ctx.fillStyle='#fff';ctx.font='bold '+Math.round(h*.04)+'px system-ui';ctx.textAlign='center';ctx.fillText('Tracking paused — step into view',w/2,h*.1);}
   const x=round.target.x*w,y=round.target.y*h,r=h*.085;ctx.shadowColor='#f8da6a';ctx.shadowBlur=r*.6;ctx.fillStyle='#f5ce60';ctx.beginPath();ctx.arc(x,y,r*.68,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#fff0b2';ctx.lineWidth=h*.009;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2*Math.min(round.hold/.12,1));ctx.stroke();
   ctx.fillStyle='#453d20';ctx.beginPath();ctx.ellipse(x,y,r*.22,r*.4,.55,0,Math.PI*2);ctx.fill();
 }
 for(const p of points){ctx.strokeStyle='#b2fff0';ctx.fillStyle='#52d9c777';ctx.lineWidth=h*.006;ctx.beginPath();ctx.arc(p.x*w,p.y*h,h*.035,0,Math.PI*2);ctx.fill();ctx.stroke();}
 requestAnimationFrame(render);
}requestAnimationFrame(render);
