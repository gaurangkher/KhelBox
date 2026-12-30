// Canvas presentation for Ion Drift. The simulation and projected world also run on TV.
function flightDeck() {
  const tau=2*Math.PI, unit=(x)=>Math.max(0,Math.min(1,x));
  const root=document.body;
  let active=false, paused=false, audioCtx, master, jet, motor, noise, lastStep=0, lastHull=100;
  const keys=new Set(), held=new Map();
  const clear=()=>{keys.clear();held.clear()};
  const sound=$('ionSound'),pause=$('ionPause');
  let audible=true;
  function soundInit(){
    if(!audible||!window.AudioContext)return;
    if(audioCtx){audioCtx.resume().catch(()=>{});return}
    try {
      const ac=audioCtx=new AudioContext();
      master=ac.createGain();master.gain.value=0;master.connect(ac.destination);
      const motorGain=ac.createGain();motorGain.gain.value=.036;motorGain.connect(master);
      motor=ac.createOscillator();motor.type='triangle';motor.frequency.value=48;motor.connect(motorGain);motor.start();
      noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);
      const data=noise.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      const wind=ac.createBufferSource();wind.buffer=noise;wind.loop=true;
      jet=ac.createBiquadFilter();jet.type='lowpass';jet.frequency.value=240;wind.connect(jet);
      const gain=ac.createGain();gain.gain.value=.23;
      jet.connect(gain);gain.connect(master);wind.start();
    } catch {audible=false;audioCtx=null}
  }
  function burst(hit) {
    const ac=audioCtx,time=ac.currentTime;
    const src=ac.createBufferSource();src.buffer=noise;
    const f=ac.createBiquadFilter();f.type='bandpass';f.Q.value=hit?1:8;
    f.frequency.setValueAtTime(hit?1200:170,time);
    f.frequency.exponentialRampToValueAtTime(hit?42:4200,time+.52);
    const g=ac.createGain();g.gain.setValueAtTime(.64,time);g.gain.exponentialRampToValueAtTime(.001,time+.8);
    src.connect(f);f.connect(g);g.connect(master);src.start();src.stop(time+.82);
  }
  function mute() {if(master)master.gain.setTargetAtTime(0,audioCtx.currentTime,.035)}
  function tickSound(f) {
    if(!master||!audible||paused||document.hidden||!round?.playing)return;
    const t=audioCtx.currentTime;
    master.gain.setTargetAtTime(.78,t,.05);
    motor.frequency.setTargetAtTime(42+f.speed*2.1+f.power*10,t,.05);
    jet.frequency.setTargetAtTime(160+f.speed*15+(f.boost?820:0),t,.09);
    if(f.step>lastStep||lastHull>f.hull)burst(lastHull>f.hull);
    lastHull=f.hull;lastStep=f.step;
  }
  sound.onclick=()=>{
    audible=!audible;sound.textContent=audible?'Sound on':'Sound off';
    sound.setAttribute('aria-pressed',String(audible));
    if(!audible)mute();else if(round?.playing)soundInit();
  };
  function setPause(value) {
    paused=value;clear();mute();arcade.clearInput();
    pause.textContent=paused?'Resume':'Pause';
    $('ionPaused').hidden=!paused;
    prev=performance.now();
  }
  pause.onclick=()=>setPause(!paused);
  $('ionResume').onclick=()=>setPause(false);
  $('ionAbort').onclick=()=>stop();
  const map={KeyW:'w',KeyS:'s',KeyA:'a',KeyD:'d',KeyQ:'q',KeyE:'e',Space:'boost',
    ArrowLeft:'a',ArrowRight:'d',ArrowUp:'up',ArrowDown:'down',KeyR:'up',KeyF:'down',
    ShiftLeft:'boost',ShiftRight:'boost'};
  for(const name of ['keydown','keyup']) window.addEventListener(name,e=>{
    if(!active||e.ctrlKey||e.altKey||e.metaKey||!$('studio').hidden)return;
    if(e.code==='Escape'&&round?.playing&&name==='keydown'&&!e.repeat){setPause(!paused);return}
    if(!round?.playing||mode!=='demo'||paused)return;
    const key=map[e.code];if(!key)return;
    e.preventDefault();
    if(name==='keydown')keys.add(e.code);else keys.delete(e.code);
  });
  for(const b of $('ionPad').querySelectorAll('button')) {
    b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);held.set(e.pointerId,b.dataset.key)};
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>held.delete(e.pointerId);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active||!round?.playing||paused||mode!=='demo'||!e.isPrimary)return;
    held.set(e.pointerId,'pilot');
  });
  for(const type of ['pointerup','lostpointercapture','pointercancel'])canvas.addEventListener(type,e=>held.delete(e.pointerId));
  window.addEventListener('blur',()=>{clear();if(active&&round?.playing)setPause(true)});
  window.addEventListener('pagehide',mute);
  function drive() {
    const inputs=new Set([...held.values(),...[...keys].map(c=>map[c])]);
    const down=k=>Number(inputs.has(k));
    const point=inputs.has('pilot')?pointer[0]:null;
    const steer=point?Math.max(-1,Math.min(1,(point.x-.5)*3.6)):0;
    const pitch=point?Math.sign(.5-point.y)*unit((Math.abs(point.y-.5)-.14)*4):0;
    return {turn:steer||down('d')-down('a'),walk:down('s')?-1:point||down('boost')?1:down('w'),
      climb:pitch||down('up')-down('down'),strafe:down('e')-down('q'),boost:!!down('boost')};
  }
  function select(value) {
    active=value;
    root.classList.toggle('ion',value);
    $('demo').textContent=value?'Launch mission':'Touch / mouse';
    $('camera').textContent=value?'Motion play':'Start camera';
    if(!value){mute();clear();paused=false;root.classList.remove('flying','ionMenu','ionDuo');sky=null;splash=null}
  }
  function menu() {
    mute();setPause(false);
    root.classList.remove('flying');
    $('ionPad').hidden=true;
    $('demo').textContent=mode==='none'?'Launch mission':'Keyboard / touch';
    $('camera').textContent=mode==='none'?'Motion play':'Start camera';
    if(mode==='none') {
      show('Ion Drift','Three relays stand between 312 survivors and the last gate off this moon. Get them home before the eclipse.');
      root.classList.add('ionMenu');
    }
  }
  function start() {
    clear();paused=false;lastHull=100;lastStep=0;prev=performance.now();
    root.classList.remove('ionMenu');root.classList.add('flying');
    root.classList.toggle('ionDuo',lanes.length===2);
    $('ionPad').hidden=mode!=='demo';
    $('ionTips').textContent=mode!=='demo'?game.instructions:touch()?
      'Thrust to take off. Use ↑ and ↓ to change altitude. Release to level out.':
      'W to take off, A and D to steer, S to brake. Use ↑ and ↓ to climb and descend. Release to level out.';
    $('ionPaused').hidden=true;pause.textContent='Pause';
    $('game').blur();document.activeElement?.blur();soundInit();
  }
  function finish(){
    clear();mute();root.classList.remove('flying','ionMenu');
    $('ionPad').hidden=true;$('play').textContent='Fly again';
    $('heading').textContent=round.message.includes('312')?'Convoy rescued':'Mission ended';
    $('instruction').textContent=round.message+'  •  '+round.score+' points';
  }

  // Paint the sky once at display density. Clouds and the planet surface use
  // interpolated noise at octave scales, without textures or network requests.
  let sky;
  function atmosphere(){
    const img=document.createElement('canvas'),W=img.width=2400,H=img.height=850,c=img.getContext('2d');
    let seed=67302;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const lattice=Float32Array.from({length:65536},random);
    const n=(x,y)=>{
      const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
      const l=u*u*(3-2*u),m=v*v*(3-2*v),p=(j&255)*256,q=((j+1)&255)*256;
      return (1-m)*((1-l)*lattice[p+(i&255)]+l*lattice[p+((i+1)&255)])+m*((1-l)*lattice[q+(i&255)]+l*lattice[q+((i+1)&255)]);
    };
    const fbm=(x,y)=>n(x,y)*.52+n(2*x,2*y)*.24+n(4*x,4*y)*.13+n(8*x,8*y)*.07+n(16*x,16*y)*.04;
    const tex=c.createImageData(W,H),data=tex.data;
    const colors=[[4,9,29],[11,22,59],[25,49,98],[68,77,142],[141,99,159],[240,130,125],[255,193,126]];
    for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
      const i=(y*W+x)*4,fx=x/W,fy=y/H,k=Math.min(5.999,fy*6);
      const t=k%1,a=colors[k|0],b=colors[(k|0)+1];
      const dust=fbm(x*.003,y*.005);
      const warp=fbm(x*.005+dust*2,y*.011+dust*3);
      const ribbon=Math.max(0,1-Math.abs(fy-.59+.55*fx+.24*(dust-.5))*5);
      const nebula=Math.max(0,(warp-.3)*ribbon+(.2-Math.abs(dust-.56))*.29);
      const noise=(random()-.5)*5;
      data[i]=a[0]+(b[0]-a[0])*t+nebula*78+noise;
      data[i+1]=a[1]+(b[1]-a[1])*t+nebula*66+noise;
      data[i+2]=a[2]+(b[2]-a[2])*t+nebula*166+noise;
      data[i+3]=255;
    }
    c.putImageData(tex,0,0);
    for(let i=0;i<3500;i++){
      const x=random()*W,y=random()*H,r=.36+random()**7*2;
      c.fillStyle='rgba(223,244,255,'+(random()*.94*(1-y/H))+')';c.fillRect(x,y,r,r);
      if(i%110===0){
        c.fillRect(x-4,y,9,1);c.fillRect(x,y-4,1,9);glow(c,x,y,15,'#93ceff',.45);
      }
    }
    for(let i=0;i<17;i++) {
      const x=random()*W,y=random()*H*.71,l=18+random()*112;
      const tail=c.createLinearGradient(x,y,x+l,y-l*.28);
      tail.addColorStop(0,'#c4e9ffbc');tail.addColorStop(1,'#84dbff00');
      c.strokeStyle=tail;c.lineWidth=1.4;c.beginPath();c.moveTo(x,y);c.lineTo(x+l,y-l*.28);c.stroke();
    }
    // Rings pass behind and in front of the same sphere.
    const x=1650,y=358,R=286;
    function rings(front) {
      c.save();c.translate(x,y);c.rotate(-.29);
      for(let j=0;j<215;j++) {
        if((j>50&&j<64)||(j>163&&j<189))continue;
        const radius=R*(1.24+j*.0068);
        c.strokeStyle='rgba(255,220,193,'+(.06+random()*.37)*(j>190?.34:1)+')';
        c.lineWidth=1+random()*1.2;c.beginPath();c.ellipse(0,0,radius,radius*.153,0,front?0:Math.PI,front?Math.PI:tau);c.stroke();
      }
      c.restore();
    }
    glow(c,x,y,R*1.34,'#8ccaff',.85);rings(false);
    const planet=c.getImageData(x-R,y-R,R*2,R*2),pixels=planet.data;
    for(let j=0;j<2*R;j++)for(let i=0;i<2*R;i++){
      const u=i/R-1,v=j/R-1,dist=u*u+v*v;if(dist>1)continue;
      const z=Math.sqrt(1-dist),p=(j*2*R+i)*4;
      const light=unit((-.84*u+.52*v-.2*z)*1.2+.16);
      const band=v+.29*u+.11*z;
      const cloud=fbm(5*u+3*z,band*14+fbm(u*3,v*4));
      const pat=.54*cloud+.46*fbm(u*8,band*76+cloud*5);
      const edge=(1-z)**3;
      pixels[p]=13+23*pat+light*(45+151*pat)+edge*(44+153*light)+v*9;
      pixels[p+1]=31+24*pat+light*(80+106*pat)+edge*139;
      pixels[p+2]=71+47*pat+light*(78+62*pat)+edge*172;
    }
    c.putImageData(planet,x-R,y-R);rings(true);
    const moon=c.createRadialGradient(2002,146,3,2040,119,68);
    moon.addColorStop(0,'#203056');moon.addColorStop(.71,'#6a79a6');moon.addColorStop(1,'#fff4ce');
    c.fillStyle=moon;c.beginPath();c.arc(2040,119,44,0,tau);c.fill();
    for(let i=0;i<210;i++) {
      const x=random()*W,y=590+random()*247;
      c.fillStyle='rgba(255,195,190,'+(.035+random()*.13)+')';
      c.beginPath();c.ellipse(x,y,random()*145+6,1+random()*3,-.022,0,tau);c.fill();
    }
    glow(c,1240,776,580,'#ff9e5e',.87);glow(c,1240,776,175,'#ffde85',.8);
    c.fillStyle='#fffad9';c.beginPath();c.arc(1240,776,48,0,tau);c.fill();
    for(let layer=0;layer<3;layer++) {
      const color=['#c37692','#935a81','#5b416e'][layer];
      for(let i=0;i<54;i++){
        const x=i*48,w=95+random()*220,y=655+layer*55+random()*90-95*Math.cos(x*.007)**2;
        c.fillStyle=color;c.beginPath();c.moveTo(x-w,H);c.lineTo(x-w*.27,y+23);c.lineTo(x,y);c.lineTo(x+w,H);c.fill();
        c.fillStyle=['#ffb490','#c07786','#9a6585'][layer];
        c.beginPath();c.moveTo(x,y);c.lineTo(x+(x<1240?1:-1)*w*.55,H);c.lineTo(x+(x<1240?1:-1)*w*.16,y+62);c.fill();
      }
    }
    // Wrap the horizon continuously when the craft turns.
    const seam=96,strip=c.getImageData(W-seam,0,seam,H),first=c.getImageData(0,0,1,H);
    for(let y=0;y<H;y++)for(let x=0;x<seam;x++){
      const p=(y*seam+x)*4,t=(x/(seam-1))**3;
      for(let i=0;i<3;i++)strip.data[p+i]+=t*(first.data[y*4+i]-strip.data[p+i]);
    }
    c.putImageData(strip,W-seam,0);
    return img;
  }
  function glow(c,x,y,r,color,opacity){
    if(r<=0)return;
    c.save();c.globalCompositeOperation='lighter';c.globalAlpha=opacity;
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(.32,color+'70');g.addColorStop(1,color+'00');
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();
  }
  function hud(c,w,h,f,remaining,duo,score) {
    const m=Math.min(h,w*(w<h ? 1.03 : .76)),u=m/650,margin=29*u;
    const text=(str,x,y,size,color='#fff',align='left',weight=700)=>{
      c.textAlign=align;c.font=weight+' '+size*u+'px system-ui, sans-serif';
      c.fillStyle=color;c.fillText(str,x,y);
    };
    c.save();c.shadowColor='#060824';c.shadowBlur=6*u;c.textBaseline='middle';
    const orange='#ffb46f',blue='#72f8ff';
    const panel=(x,y,width,height)=>{
      c.fillStyle='#081328bc';c.fillRect(x,y,width,height);
      c.fillStyle='#b7dafa66';c.fillRect(x,y,width,1.2*u);
    };
    const left=margin,top=margin;
    panel(left,top,231*u,66*u);
    text(f.step===3?'EXTRACTION':f.step===4?'RESCUED':'RELAY   0'+(f.step+1)+' / 03',left+14*u,top+19*u,13,blue);
    text(f.goal.name,left+14*u,top+43*u,22);
    text(Math.ceil(f.goal.distance)+' m',left+217*u,top+43*u,16,orange,'right');
    const seconds=Math.ceil(remaining);
    panel(w-left-136*u,top,136*u,66*u);
    text('ECLIPSE',w-left-68*u,top+18*u,12,orange,'center');
    text(Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'),w-left-68*u,top+44*u,28,seconds<20?'#ff6845':'#effaff','center');
    const dir=f.goal.angle,dx=Math.tan(dir)*f.focal*h;
    const axis=cosdir(dir,dx,w,left);
    function cosdir(angle,x,width,edge) {
      return Math.abs(angle)>1.35?width/2+Math.sign(angle)*(width/2-edge-22*u):Math.max(edge+22*u,Math.min(width-edge-22*u,width/2+x));
    }
    c.save();c.translate(axis,h*.246);c.rotate(Math.abs(dir)>.64?-Math.sign(dir)*Math.PI/2:0);
    c.fillStyle=f.step===3?orange:blue;c.beginPath();c.moveTo(0,10*u);c.lineTo(-16*u,-6*u);
    c.lineTo(0,0);c.lineTo(16*u,-6*u);c.closePath();c.fill();c.restore();
    if(f.notice>0&&!duo) {
      c.save();c.globalAlpha=unit(f.notice*2);
      const size=Math.min(16*u,w/Math.max(20,f.message.length)*1.42);
      c.font='600 '+size+'px system-ui';const width=c.measureText(f.message).width+40*u;
      panel((w-width)/2,h*.16,width,34*u);
      text(f.message,w/2,h*.16+17*u,size/u,'#ffffff','center',600);c.restore();
    }
    const bottom=h-margin-(touch()?Math.max(h*.117,50*Math.min(devicePixelRatio,2)):0);
    const center=Math.max(w*.5,margin+318*u);
    const offCourse=Math.abs(f.goal.dy)>(f.step===3?12:9);
    const action=f.agl<.15?'LANDED':f.altitude>=f.ceiling-.1?'CEILING':
      offCourse?(f.goal.dy>0?'CLIMB ↑':'DIVE ↓'):f.vertical>1?'CLIMBING':f.vertical< -1?'DESCENDING':'LEVEL';
    panel(center-83*u,bottom-64*u,166*u,64*u);
    text(action,center,bottom-48*u,13,offCourse?orange:blue,'center');
    text('ALT  '+Math.round(f.altitude)+' / '+f.goal.height+' m',center,bottom-21*u,18,'#fff','center');
    panel(margin,bottom-64*u,225*u,64*u);
    for(const [i,name,val,ink] of [[0,'HULL',f.hull,f.hull<40?'#ff664c':blue],[1,'BOOST',f.energy,orange]]) {
      const y=bottom-(44-i*24)*u;
      text(name,margin+13*u,y,13,ink);
      c.fillStyle='#566076';c.fillRect(margin+74*u,y-3*u,136*u,6*u);
      c.fillStyle=ink;c.fillRect(margin+74*u,y-3*u,136*u*.01*val,6*u);
    }
    const speed=Math.round(f.speed*3.6);
    text('KM/H',w-margin,bottom-12*u,14,blue,'right');
    text(String(speed).padStart(3,'0'),w-margin-51*u,bottom-18*u,40,'white','right',850);
    text('SCORE    '+score,w-margin,bottom-53*u,14,'#ffddaa','right');
    c.restore();
    if(f.hit>.46||f.flash>.46) {
      const v=c.createRadialGradient(w/2,h/2,h*.2,w/2,h/2,w*.62);
      v.addColorStop(0,'#00000000');v.addColorStop(1,f.hit>.46?'#ff492a':'#57fdfa');
      c.globalAlpha=unit((Math.max(f.hit,f.flash)-.46)*1.45);c.fillStyle=v;c.fillRect(0,0,w,h);c.globalAlpha=1;
    }
  }
  function touch(){return window.matchMedia('(pointer: coarse)').matches&&mode==='demo'}
  let splash,stamp=0,aspect;
  function paint(c,w,h,board,time,duo,second) {
    if(!board?.shapes?.length) {
      if(!splash||time-stamp>60||aspect!==w/h) {
        stamp=time;aspect=w/h;
        splash=arcade.preview('ion-drift',aspect,time*.001);
      }
    }
    const shapes=board?.shapes?.length?board.shapes:splash;
    const f=shapes?.[0]?.flight;
    if(!f)return;
    c.save();
    c.beginPath();c.rect(0,0,w,h);c.clip();
    sky??=atmosphere();
    const skyH=h*(f.menu?f.horizon:.48)+2,skyW=Math.max(w,skyH*sky.width/sky.height);
    const skyY=h*f.horizon+2-skyH;
    const shift=((f.yaw/tau*2)%1+1)%1;
    const origin=(w-skyW)*.5-shift*skyW;
    c.drawImage(sky,origin,skyY,skyW+1,skyH);
    c.drawImage(sky,origin+skyW,skyY,skyW+1,skyH);
    for(let i=f.start;i<f.end;i++) {
      const shape=shapes[i];
      if(shape.shadow) {
        c.save();c.globalAlpha=.78;c.shadowColor='#0b1028';c.shadowBlur=h*.018;
        c.fillStyle='#100e25';c.beginPath();c.ellipse(shape.x*w,shape.y*h,shape.width*h*.5,shape.height*h*.5,shape.rotation,0,tau);c.fill();c.restore();
      } else {
        drawShape(shape,w,h,c);
        if(shape.glow)glow(c,shape.x*w,shape.y*h,shape.glow*h,shape.color,.52);
      }
    }
    if(f.gate) {
      const g=f.gate,x=g.x*w,y=g.y*h;
      glow(c,x,y,Math.min(h*.58,g.r*h*.95),g.final?'#ff8733':'#0bcdff',.35);
      if(g.r<.65){
        c.save();c.globalCompositeOperation='lighter';
        const line=c.createLinearGradient(0,y-h*.29,0,y);
        line.addColorStop(0,'#92fffc00');line.addColorStop(1,g.final?'#ff9c52cc':'#64ffffcc');
        c.fillStyle=line;c.fillRect(x-h*.0018,y-h*.29,h*.0036,h*.29);c.restore();
      }
    }
    for(const engine of f.engines) {
      const {x,y,r,end}=engine,X=x*w,Y=y*h,ex=end[0]*w,ey=end[1]*h,R=r*h;
      c.save();c.globalCompositeOperation='lighter';
      const bright=f.boost?'#ff7a30':'#22ceff';
      glow(c,X,Y,R*3.7,bright,.72);
      const flame=c.createLinearGradient(X,Y,ex,ey);
      flame.addColorStop(0,'#d9ffff');flame.addColorStop(.16,bright+'ed');flame.addColorStop(1,bright+'00');
      c.fillStyle=flame;
      c.beginPath();c.moveTo(X-R,Y);c.lineTo(X,Y-R);c.lineTo(ex,ey);c.lineTo(X+R,Y+R*.3);c.lineTo(X,Y+R*.83);c.fill();
      const beam=c.createLinearGradient(X-R*7,Y,X+R*7,Y);
      beam.addColorStop(0,'#84deff00');beam.addColorStop(.5,'#93edffbe');beam.addColorStop(1,'#84deff00');
      c.fillStyle=beam;c.fillRect(X-R*7,Y-R*.058,R*14,R*.117);
      c.restore();
    }
    const vig=c.createRadialGradient(w*.5,h*.52,h*.25,w*.5,h*.52,Math.hypot(w,h)*.56);
    vig.addColorStop(0,'#08081900');vig.addColorStop(1,'#06081c93');
    c.fillStyle=vig;c.fillRect(0,0,w,h);
    if(!f.menu) {
      if(f.speed>14||f.hit>0) {
        c.save();c.lineWidth=Math.max(1,h*.0016);c.strokeStyle=f.hit>0?'#ffb86e':'#c9eeff';c.globalAlpha=f.hit>0 ? .75 : unit(f.speed/68);
        c.beginPath();
        for(let j=0;j<93;j++) {
          const angle=j*2.4,dist=(((f.t*1.17+j*.374)%1)**2)*.74+.2;
          const x=Math.cos(angle)*w,y=Math.sin(angle)*h;
          c.moveTo(.5*w+x*dist,.5*h+y*dist);c.lineTo(.5*w+x*(dist+.001*f.speed),.5*h+y*(dist+.001*f.speed));
        }
        c.stroke();c.restore();
      }
      hud(c,w,h,f,round.remaining,duo,board.score);
      if(!second){if(mode==='demo'||tracking())tickSound(f);else mute()}
    }
    c.restore();
  }
  return {select,menu,start,finish,paint,drive,get paused(){return paused},get active(){return active}};
}
