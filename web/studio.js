// Studio is loaded lazily so gameplay and camera-only receivers stay lightweight.
function makeStudio() {
  const root=$('studio'), stage=$('stage'), dialog=$('studioDialog'), body=$('dialogBody');
  const icons={
    walk:'M12 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 13l3-4 4-1 4 5 4 1M12 8l-2 6 4 3 2 5M10 14l-2 5-4 2',
    camera:'M3 6h5l2-3h4l2 3h5v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    lean:'M6 20l6-11 7 4M12 9l-7 3M13 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M9 14l7 6',
    squat:'M12 2v7M8 6l4 4 4-4M4 14h16M7 14l3 4-3 3M17 14l-3 4 3 3',
    plus:'M12 5v14M5 12h14',minus:'M5 12h14',back:'M20 12H4m7-7-7 7 7 7',
    folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18',
    import:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',edit:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',
    undo:'M4 10h10a6 6 0 0 1 0 12h-2M9 5l-5 5 5 5',redo:'M20 10H10a6 6 0 0 0 0 12h2m3-17 5 5-5 5',
    play:'M6 4v16l14-8z',stop:'M5 5h14v14H5z',star:'m12 2 3 6.6 7 1-5 5 1.2 7L12 18l-6.2 3.6 1.2-7-5-5 7-1Z',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    drag:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
    settings:'M3 6h6m4 0h8M3 17h10m4 0h4M9 3h4v6H9zM13 14h4v6h-4z',
    box:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
    copy:'M8 8h13v13H8zM16 5V3H3v13h2',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    share:'M9 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 11l6-5M9 13l6 5',
    close:'M5 5l14 14M19 5 5 19',check:'M4 13l5 5L20 6',
    gamepad:'M8 6h8c4 0 5 6 6 11 0 3-3 4-5 1l-2-2H9l-2 2c-2 3-5 2-5-1C3 12 4 6 8 6ZM6 11h4M8 9v4m7-1h.2m2-2h.2',
    touch:'M9 10V6a2 2 0 0 1 4 0v6l2-1 5 3v4l-3 4h-6l-7-8q0-3 3-2l2 2zM5 8a6 6 0 1 1 12 0',
    swipe:'M3 12l6-6M3 12l6 6M3 12h18m-6-6 6 6-6 6',
    reach:'M7 3H3v4m14-4h4v4M7 21H3v-4m14 4h4v-4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    pinch:'M4 6l5 5M4 11h5V6m11 12-5-5m5 0h-5v5M13 5l1-3m4 5 2-2m-1 6 3-1'
  };
  function icon(name) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="'+icons[name]+'" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>';
    return svg;
  }
  for (const e of root.querySelectorAll('[data-icon]')) e.prepend(icon(e.dataset.icon));
  const element=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
  const button=(text,handler,style='')=>{
    const b=element('button',text);b.className=style;b.onclick=handler;return b;
  };
  const options=(id,labels)=>$(id).replaceChildren(...labels.map((s,i)=>new Option(s,i)));
  const press=(node,value)=>node.setAttribute('aria-pressed',String(value));
  const copy=p=>JSON.parse(JSON.stringify(p));
  const key='khelbox-studio-drafts-v1', drafts=new Map();
  const kinds=()=>project.three?[...(project.roam?world3D:stage3D).kinds,...(project.models??[]).map(m=>m.name)]:studioKinds;
  const drawModel=(view,m,data=project)=>(data.roam?world3D:stage3D).mesh(view,m,data.models);
  const hint=rule=>project.roam&&rule===0?'Walk up to glowing targets to collect them.':actionHints[rule];
  const androidHub=receiver&&/Android.*; wv\)/.test(navigator.userAgent||'');
  let settingStart=false;
  const limit=()=>project.roam?32:project.three?stage3D.limit:objectLimit;
  const actions=()=>project.roam?world3D.actions:project.three?stage3D.actions:studioActions;
  const moveNames=()=>project.three?stage3D.moves:studioMoves;
  const actionHints=['Move either hand over an object to collect it.','Sweep either hand through a target to score.','Aim at a target and reach toward the camera.','Pinch your thumb and index finger over a target.','Lean left or right, then return to the center.','Lower your shoulders in a squat, then stand up.'];
  let motionPreview, topView=false;
  let lastId, id, project, selected=-1, grid=false, drag, test, timer, previousTitle;
  let undo=[],redo=[];
  const templates = [
    ['Star Rush',0,0,1,[[0,12,20,9],[1,31,14,9],[0,25,35,10],[1,51,39,10],[0,41,27,8],[0,42,49,8],[1,11,45,8],[5,33,49,6]]],
    ['Bubble Drift',1,2,2,[[2,9,14,9],[2,23,34,11],[3,38,22,8],[2,55,11,7],[2,48,44,10],[5,13,49,6]]],
    ['Gem Dash',2,1,3,[[1,12,20,11],[1,31,32,10],[1,51,46,11],[4,15,48,7],[5,40,14,6]]],
    ['Blank game',0,0,0,[]]
  ];
  function template([title,scene,action,move,objects]) {
    return {title,scene,action,speed:4,duration:45,objects:objects.map(([kind,x,y,size])=>
      ({kind,x,y,size,move,points:kind===5?-10:kind===1?20:10}))};
  }
  function storeDraft() {
    drafts.set(id,copy(project));
    try {
      localStorage.setItem(key,JSON.stringify({last:id,items:[...drafts]}));
      $('saved').replaceChildren(icon('check'),'Saved locally');
    } catch { $('saved').textContent='Session only' }
  }
  // Drafts can be blank, unlike arcade entries. Check every field before drawing.
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    for (const [k,d] of saved.items.slice(0,100)) {
      if (!/^studio-[a-z0-9-]{1,48}$/.test(k) || typeof d.title!=='string' || d.title.length>36) continue;
      try {
        checkProject({...d,title:d.title.trim()||'Draft'},true);
        drafts.set(k,d);
      } catch {}
    }
    lastId=saved.last;
  } catch {}
  function toast(text) {
    clearTimeout(timer);$('studioToast').textContent=text;$('studioToast').hidden=false;
    timer=setTimeout(()=>$('studioToast').hidden=true,3400);
  }
  function modal(title,...children) {
    $('dialogHead').textContent=title;
    body.replaceChildren(...children);
    if(!dialog.open) dialog.showModal();
  }
  $('closeDialog').onclick=()=>dialog.close();
  function nameWidth() {
    const c=stage.getContext('2d');
    c.font=getComputedStyle($('projectTitle')).font || 'bold 32px system-ui';
    $('projectTitle').style.width=Math.ceil(c.measureText(project.title || 'Name your game').width+9)+'px';
  }
  function layout(target,aspect) {
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const w=Math.max(1,Math.round(target.clientWidth*dpr)),h=aspect?Math.round(w/aspect):Math.max(1,Math.round(target.clientHeight*dpr));
    if(target.width!==w || target.height!==h){target.width=w;target.height=h}
    return target.getContext('2d');
  }
  function paint(target,scene,shapes) {
    const c=target.getContext('2d'),w=target.width,h=target.height;
    c.clearRect(0,0,w,h);
    if(scene!=null) {
      const bg=c.createLinearGradient(0,0,w,h);
      bg.addColorStop(0,landscapes[scene][0]);bg.addColorStop(1,landscapes[scene][1]);
      c.fillStyle=bg;c.fillRect(0,0,w,h);
    }
    for (const shape of shapes) drawShape(shape,w,h,c);
  }
  function thumb(scene,data) {
    const c=element('canvas');c.width=240;c.height=144;
    const view=view3D(5/3), shapes=studioSky(scene,view.aspect);
    if(data?.roam) {
      const game=world3D.game('preview',data,[]);
      paint(c,scene,game.draw(game.create(),view));return c;
    }
    if(data?.three) data.objects.forEach((o,i)=>shapes.push(drawModel(view,stage3D.flight(data,o,i),data)));
    paint(c,scene,shapes);return c;
  }
  // In plan view the sides of the grid mark the camera's field of view.
  // A row's width is proportional to its distance from the camera.
  const rowWidth=d=>.65*(1+(d-5)*.105/1.6);
  const depthLabel=d=>d===5?'Center':(d<5?'Near':'Far')+' · '+Math.abs(d-5);
  const rowY=d=>.84-d*.068;
  const rowX=(x,d)=>.5+(x-.5)*rowWidth(d);
  function depthGrid(c,w,h) {
    const bg=c.createLinearGradient(0,0,0,h);
    bg.addColorStop(0,'#151427');bg.addColorStop(1,'#382868');
    c.fillStyle=bg;c.fillRect(0,0,w,h);
    c.save();
    const line=(x,y,u,v,color,width=1)=>{
      c.beginPath();c.strokeStyle=color;c.lineWidth=width;
      c.moveTo(x*w,y*h);c.lineTo(u*w,v*h);c.stroke();
    };
    const active=project.objects[selected];
    for(let d=0;d<=10;d++) {
      const highlight=active?.depth===d;
      line(rowX(0,d),rowY(d),rowX(1,d),rowY(d),highlight?'#bfa8ff':'#ad97fb55',highlight?2:1);
    }
    for(let i=0;i<=16;i++) line(rowX(i/16,0),rowY(0),rowX(i/16,10),rowY(10),
      i===0||i===16?'#bfa8ff':'#ad97fb55');
    c.fillStyle='#ddd2ff';c.textAlign='center';c.font='bold '+Math.round(h*.038)+'px system-ui';
    c.fillText('FAR',w*.5,h*.083);c.fillText('NEAR  ·  CAMERA',w*.5,h*.951);
    c.restore();
  }
  function worldMap(c,w,h) {
    const shades=[['#3d336c','#7561ae','#a18add'],['#155c64','#378f78','#bdd577'],['#844a64','#d87758','#ffc07d']][project.scene];
    c.save();
    c.fillStyle=shades[0];c.fillRect(0,0,w,h);
    for(let y=0;y<10;y++)for(let x=0;x<16;x++) {
      c.fillStyle=x===7||x===8?shades[2]:shades[1];
      c.globalAlpha=(x+y)%2 ? .8 : .88;
      c.fillRect(x*w/16,y*h/10,w/16+.5,h/10+.5);
    }
    for(let i=1;i<160;i++) {
      const x=(i*.618%1)*w,y=(i*.327%1)*h;
      c.globalAlpha=.22;c.fillStyle=shades[0];
      c.beginPath();c.ellipse(x,y,w*.006,h*.0025,0,0,Math.PI*2);c.fill();
    }
    const start=project.roam;
    c.translate(w*start.x/64,h*start.y/64);c.rotate(start.angle*Math.PI/12);
    c.globalAlpha=.25;c.fillStyle='#edfff5';
    c.beginPath();c.moveTo(0,0);c.lineTo(-h*.14,-h*.19);c.lineTo(h*.14,-h*.19);c.fill();
    c.globalAlpha=1;c.fillStyle='#1e2755';c.beginPath();c.arc(0,0,.041*h,0,Math.PI*2);c.fill();
    c.fillStyle='#95ffef';c.beginPath();c.moveTo(0,-h*.03);c.lineTo(h*.023,h*.022);c.lineTo(0,h*.013);c.lineTo(-h*.023,h*.022);c.fill();
    c.restore();
  }
  function positions() {
    const view=view3D(stage.width/stage.height);
    return project.objects.map((o,i)=>{
      if(project.roam) {
        const x=o.x/64,y=o.y/64,r=o.size*(o.role ? .006 : .0046);
        return {i,o,x,y,r,model:{kind:o.kind,x,y,radius:r,z:0,pitch:-.46,yaw:o.rotation*Math.PI/12+.18}};
      }
      const model=project.three?stage3D.flight(project,o,i):null;
      if(topView) {
        const x=rowX(o.x/64,o.depth),y=rowY(o.depth),r=o.size*.0065;
        return {i,o,x,y,r,model:{...model,x,y,radius:r,z:0,pitch:model.pitch+Math.PI/2}};
      }
      const r=model?view.project(model).radius:o.size/100;
      return {i,o,model,x:o.x/64,y:o.y/64,r};
    }).sort((a,b)=>(b.model?.z??0)-(a.model?.z??0));
  }
  function draw() {
    const c=layout(stage),w=stage.width,h=stage.height;
    if(test) {
      paint(stage,project.scene,test.frame.shapes);
      $('stageTime').textContent=Math.ceil(test.frame.remaining)+'s';
      $('stageScore').textContent=test.frame.score;
      return;
    }
    const view=view3D(w/h);
    if(project.roam) worldMap(c,w,h);
    else if(topView) depthGrid(c,w,h);
    else paint(stage,project.scene,studioSky(project.scene,view.aspect));
    if(grid&&!topView) {
      c.strokeStyle='#fff3';c.lineWidth=1;c.beginPath();
      for (let i=1;i<16;i++) {
        c.moveTo(w*i/16,0);c.lineTo(w*i/16,h);
        c.moveTo(0,h*i/16);c.lineTo(w,h*i/16);
      }
      c.stroke();
    }
    const models=positions();
    for(const {o,x,y,r,model} of models) {
      if(project.roam) drawShape({type:'ellipse',x,y:y+r*.64,width:r*1.9,height:r*.51,rotation:0,color:'#275063'},w,h,c);
      if(project.roam?!o.role:o.points<0) drawShape({type:'ring',x,y,radius:r*1.22,progress:1,color:o.points<0?'#ff597c':'#fff091',glow:.018},w,h,c);
      if(model) {
        if(!topView&&o===project.objects[selected]&&o.move) {
          c.save();c.fillStyle='#ffffff99';
          for(let j=-12;j<=12;j++) {
            const dot=view.project(stage3D.flight(project,o,selected,j*.065));
            c.beginPath();c.arc(dot.x*w,dot.y*h,2.3,0,Math.PI*2);c.fill();
          }
          c.restore();
        }
        drawShape(drawModel(view,model),w,h,c);
        const rule=stage3D.actionFor(project,o);
        if(!topView && (rule>=4 || rule!==project.action)) drawShape({type:'label',x,y:y-r-.032,height:.04,
          text:rule===4?(x<.5?'Lean left':'Lean right'):actions()[rule],color:'#ffffff'},w,h,c);
      } else for (const shape of studioPiece(o.kind,x,y,r,view)) drawShape(shape,w,h,c);
    }
    const active=models.find(m=>m.i===selected);
    if (active) {
      const x=active.x*w,y=active.y*h,r=active.r*h+8;
      c.save();c.strokeStyle='#fff';c.lineWidth=2;c.fillStyle='white';
      c.setLineDash([6,4]);c.strokeRect(x-r,y-r,r*2,r*2);
      for(const a of [-1,1])for(const b of [-1,1]) c.fillRect(x+a*r-4,y+b*r-4,8,8);
      c.restore();
    }
    $('stageTime').textContent=project.duration+'s';$('stageScore').textContent='0';
  }
  function refresh() {
    $('projectTitle').value=project.title;nameWidth();
    $('undoEdit').disabled=!undo.length;$('redoEdit').disabled=!redo.length;
    $('installBtn').replaceChildren(icon(studioLibrary.has(id)?'check':'plus'),studioLibrary.has(id)?'Update arcade':'Add to arcade');
    $('objectCount').textContent=project.objects.length+' / '+limit();
    const world=!!project.roam;
    $('importModel').hidden=!project.three;
    $('roamPanel').hidden=$('worldRole').hidden=$('rotationRow').hidden=$('rotation').hidden=!world;
    $('modelControls').hidden=!project.three;
    $('physics').hidden=$('depthView').hidden=!project.three||world;
    $('pieceMove').parentElement.hidden=$('moveAll').parentElement.hidden=world;
    root.querySelector('label[for="depth"]').textContent=world?'Lift':'Depth';
    root.querySelector('label[for="gameSpeed"]').textContent=world?'Walk speed':'Speed';
    press($('spawn'),settingStart);
    if(world) {
      $('headingAngle').value=project.roam.angle;
      $('angleText').textContent=(project.roam.angle*15)+'°';
    }
    press($('depthView'),topView);
    $('motionTest').hidden=!project.three||touchOnly;
    $('paletteTitle').textContent=project.three?'Add 3D objects':'Add objects';
    const o=project.objects[selected];
    press($('settingsTab'),!o);press($('pieceTab'),!!o);
    $('pieceTab').disabled=!project.objects.length;
    $('settingsPane').hidden=!!o;$('piecePane').hidden=!o;
    $('stageHelp').textContent=project.objects.length?'Drag objects to move them. Select one to edit its rules.':'Choose an object below to start your game.';
    if(project.three && project.objects.length) $('stageHelp').textContent=o?.move===1?'Drag to set the top of the toss.':'Drag to place. Select a model to edit depth and spin.';
    if(topView) $('stageHelp').textContent='Drag up for far, down for near.';
    if(world) $('stageHelp').textContent=settingStart?'Tap the map to set your starting position.':'Drag to arrange the map. The arrow marks your start.';
    for(const e of $('palette').children) e.disabled=project.objects.length>=limit();
    if(o) {
      options('chosenPiece',project.objects.map((t,i)=> (i+1)+' · '+kinds()[t.kind]));
      $('piecePoints').parentElement.hidden=$('pieceRule').parentElement.hidden=$('modelHint').hidden=!!(world&&o.role);
      if(world) {
        $('rotation').value=o.rotation;$('rotationText').textContent=o.rotation*15+'°';
        $('role').value=o.role;
      }
      $('chosenPiece').value=selected;$('pieceSize').value=o.size;
      $('sizeText').textContent=world?o.size+' / 13':o.size+'%';$('pieceKind').value=o.kind;
      $('piecePoints').value=studioScores.indexOf(o.points);$('pieceMove').value=o.move;
      if(project.three) {
        $('depth').value=o.depth;$('spin').value=o.spin;$('pieceRule').value=o.rule;
        $('depthText').textContent=project.roam?(o.depth*.14).toFixed(2)+' m':depthLabel(o.depth);
        $('spinText').textContent=o.spin?o.spin+' / 10':'Off';
        $('modelHint').textContent=hint(stage3D.actionFor(project,o));
      }
      $('pieceHint').textContent=o.points<0?'Red rings mark hazards. Hitting this costs '+(-o.points)+' points.':'Each hit earns '+o.points+' points. Choose negative points to make a hazard.';
      if(world&&o.role)$('pieceHint').textContent=o.role===1?'Solid objects block the player.':'The player can pass through scenery.';
      $('clonePiece').disabled=project.objects.length>=limit();
    } else {
      [...$('worlds').children].forEach((e,i)=>press(e,i===project.scene));
      [...$('gestures').children].forEach((e,i)=>press(e,i===project.action));
      $('actionHint').textContent=hint(project.action);
      if(project.three) {
        $('gravity').value=project.gravity;$('combo').value=project.combo;
        $('gravityText').textContent=project.gravity+' / 10';
      }
      $('gameLength').value=project.duration;
      $('timeDown').disabled=project.duration<=10;$('timeUp').disabled=project.duration>=180;
      const moves=new Set(project.objects.map(t=>t.move));
      $('moveAll').value=moves.size>1?moveNames().length:project.objects[0]?.move??0;
      $('moveAll').disabled=!project.objects.length;
      $('gameSpeed').disabled=!world&&!project.objects.some(o=>o.move!==0);
      $('gameSpeed').value=project.speed;
      $('speedText').textContent=['Slow','Relaxed','Steady','Fast','Rapid'][Math.floor((project.speed-1)/2)]+' · '+project.speed;
    }
    draw();
  }
  const snapshot=()=>({project:copy(project),selected});
  function change(fn,before=snapshot()) {
    if(test) return;
    fn();
    if(JSON.stringify(before.project)!==JSON.stringify(project)) {
      undo.push(before);if(undo.length>50) undo.shift();redo=[];storeDraft();
    }
    refresh();
  }
  function restore(from,to) {
    if(test||!from.length) return;
    to.push(snapshot());({project,selected}=from.pop());configureTools();storeDraft();refresh();
  }
  $('undoEdit').onclick=()=>restore(undo,redo);
  $('redoEdit').onclick=()=>restore(redo,undo);
  $('projectTitle').onfocus=()=>{previousTitle=snapshot();$('projectTitle').select()};
  $('projectTitle').oninput=e=>{project.title=e.target.value;nameWidth();storeDraft()};
  $('projectTitle').onchange=()=>change(()=>{project.title=project.title.trim()},previousTitle);
  $('projectTitle').onkeydown=e=>{if(e.key==='Enter') e.target.blur()};
  function load(data,existing) {
    if(dialog.open) dialog.close();
    if (!existing && drafts.size>=100) return toast('Remove a game from My games to make space.');
    id=existing || 'studio-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
    project=copy(data);selected=-1;settingStart=topView=false;undo=[];redo=[];configureTools();storeDraft();refresh();
  }
  function add(kind,from,asset) {
    if(test || project.objects.length>=limit()) return;
    const move=project.objects[0]?.move??(project.three?1:0);
    const o=from?{...from}:{kind,size:8,move:move<moveNames().length?move:1,points:kind===5&&!project.three?-10:10,
      ...(project.three?{depth:5,spin:5,rule:6}:{})};
    if(project.roam&&!from) {
      o.role=kind<3?1:0;o.rotation=0;o.spin=o.role?0:4;o.move=0;o.depth=0;
    }
    let best=-1;
    for (const x of [32,16,48,24,40,8,56]) for (const y of [32,16,48,24,40]) {
      const d=Math.min(64,...project.objects.map(t=>Math.hypot((x-t.x)*16/9,y-t.y)-t.size*.64));
      if (d>best) {best=d;o.x=x;o.y=y}
    }
    change(()=>{
      if(asset){(project.models??=[]).push(asset);configureTools()}
      project.objects.push(o);selected=project.objects.length-1;settingStart=false;
    });
  }
  $('importModel').onclick=()=>{
    if(androidHub) return modal('Import on Android',element('p','Open the offline touch game to choose a file. Your draft will also appear under My games in motion mode.'));
    const file=element('input'), preview=element('canvas'), detail=element('p'), tint=element('input');
    file.type='file';file.accept='.obj,.glb';file.setAttribute('aria-label','3D model file');
    preview.width=640;preview.height=310;preview.className='model-preview';preview.hidden=true;
    tint.type='color';tint.value='#5be6cf';tint.setAttribute('aria-label','Model color');
    const color=element('label','Default color  ');color.append(tint);
    const axis=element('select');axis.setAttribute('aria-label','Model up axis');
    axis.add(new Option('Y up','y'));axis.add(new Option('Z up','z'));
    const orientation=element('label','Orientation  ');orientation.append(axis);
    let model,bytes,source;
    const place=button('Add to scene',()=>{
      if(!model||place.disabled)return;
      dialog.close();
      add(6+(project.models?.length||0),null,model);
    },'primary');
    place.disabled=true;
    function showModel() {
      preview.hidden=place.disabled=true;
      try {
        model=importModel(source,bytes,parseInt(tint.value.slice(1),16));
        if(axis.value==='z') model.vertices=model.vertices.map(([x,y,z])=>[x,z,-y]);
        checkModels([...(project.models??[]),model]);
        const view=view3D(preview.width/preview.height);
        paint(preview,null,[view.mesh(model,{x:.5,y:.5,radius:.4,pitch:-.2,yaw:.38},true)]);
        detail.textContent=model.name+' · '+model.vertices.length+' vertices · '+model.faces.length+' triangles';
        preview.hidden=place.disabled=false;
      } catch(e) {detail.textContent=e instanceof SyntaxError?'Invalid GLB data.':e.message}
    }
    file.onchange=async()=>{
      const f=file.files[0];if(!f)return;
      preview.hidden=place.disabled=true;bytes=null;
      if(f.size>2097152){detail.textContent='Choose a file up to 2 MB.';return}
      try {
        const b=await f.arrayBuffer();if(f!==file.files[0])return;
        source=f.name;bytes=b;showModel();
      }catch {detail.textContent='Unable to read this model.'}
    };
    tint.oninput=axis.onchange=()=>{if(bytes)showModel()};
    modal('Import a 3D model',element('p','Choose your own static OBJ or GLB. Up to 2 MB and 1,024 triangles. Studio keeps geometry and solid colors. Textures and animations are omitted.'),file,color,orientation,preview,detail,place);
    for(const [i,m] of (project.models??[]).entries()) {
      const remove=button('Remove '+m.name,()=>{
        if(project.objects.some(o=>o.kind===i+6))return;
        change(()=>{
          project.models.splice(i,1);
          for(const o of project.objects)if(o.kind>i+6)o.kind--;
          configureTools();
        });
        dialog.close();
      });
      if(project.objects.some(o=>o.kind===i+6)){remove.disabled=true;remove.textContent=m.name+' · in use'}
      body.append(remove);
    }
    if((project.models?.length??0)>=4||project.objects.length>=limit()){
      file.disabled=true;
      detail.textContent='Remove an unused model or object to make space.';
    }
  };
  function configureTools() {
    $('worlds').replaceChildren();
    studioScenes.forEach((name,i)=>{
      const b=button(name,()=>change(()=>project.scene=i));
      b.prepend(thumb(i,project.roam?world3D.templates[0]:null));
      $('worlds').append(b);
    });
    $('palette').replaceChildren();
    kinds().forEach((name,i)=>{
      const b=button('',()=>add(i)),c=element('canvas'),view=view3D(148/96);
      c.width=148;c.height=96;
      const shapes=project.three?[drawModel(view,{kind:i,x:.5,y:.5,z:0,radius:.36,pitch:-.25,yaw:.5,roll:.2})]:studioPiece(i,.5,.5,.39,view);
      paint(c,null,shapes);
      b.append(c,element('span',name));b.setAttribute('aria-label','Add '+name);$('palette').append(b);
    });
    $('gestures').replaceChildren();
    actions().forEach((name,i)=>{
      const b=button(name,()=>change(()=>project.action=i));b.prepend(icon(name.toLowerCase()));$('gestures').append(b);
    });
    options('pieceRule',[...stage3D.actions,'Game default']);
    if(project.roam) {
      $('pieceRule').options[0].text='Walk';
      for(const i of [4,5])$('pieceRule').options[i].hidden=$('pieceRule').options[i].disabled=true;
    }
    options('pieceKind',kinds());options('pieceMove',moveNames());options('moveAll',[...moveNames(),'Mixed']);
    $('moveAll').options[moveNames().length].disabled=true;
  }
  options('piecePoints',studioScores.map(n=>(n>0?'+':'')+n));
  options('combo',['Off','+5 per hit','+10 per hit']);
  options('role',['Collectible','Solid','Scenery']);
  $('spawn').onclick=()=>{settingStart=!settingStart;refresh()};
  $('combo').onchange=e=>change(()=>project.combo=Number(e.target.value));
  $('settingsTab').onclick=()=>{selected=-1;refresh()};
  $('pieceTab').onclick=()=>{settingStart=false;if(selected<0) selected=0;refresh()};
  $('chosenPiece').onchange=e=>{selected=Number(e.target.value);refresh()};
  $('depthView').onclick=()=>{topView=!topView;refresh()};
  $('showGrid').onclick=()=>{grid=!grid;press($('showGrid'),grid);draw()};
  $('clonePiece').onclick=()=>add(null,project.objects[selected]);
  $('deletePiece').onclick=()=>change(()=>{project.objects.splice(selected,1);selected=-1});
  const duration=n=>change(()=>project.duration=clamp(Math.round(n),10,180));
  $('timeDown').onclick=()=>duration(project.duration-5);
  $('timeUp').onclick=()=>duration(project.duration+5);
  $('gameLength').onchange=e=>duration(Number(e.target.value));
  $('moveAll').onchange=e=>change(()=>project.objects.forEach(o=>o.move=Number(e.target.value)));
  for(const [key,field] of [['role','role'],['pieceKind','kind'],['pieceMove','move'],['pieceRule','rule'],['piecePoints','points']]) {
    $(key).onchange=e=>change(()=>project.objects[selected][field]=field==='points'?studioScores[e.target.value]:Number(e.target.value));
  }
  for (const key of ['pieceSize','gameSpeed','gravity','depth','spin','headingAngle','rotation']) {
    let start;
    $(key).oninput=e=>{
      start??=snapshot();
      if(key==='headingAngle') project.roam.angle=Number(e.target.value);
      else if(key==='pieceSize') project.objects[selected].size=Number(e.target.value);
      else if(key==='gameSpeed') project.speed=Number(e.target.value);
      else if(key==='gravity') project.gravity=Number(e.target.value);
      else project.objects[selected][key]=Number(e.target.value);
      refresh();
    };
    $(key).onchange=()=>{change(()=>{},start);start=null};
  }
  function coords(e) {
    const rect=stage.getBoundingClientRect();
    return {x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height};
  }
  function move(o,x,y) {
    const step=grid?4:1;
    const r=positions().find(m=>m.o===o).r;
    const mx=Math.max(2,Math.ceil(r*64*stage.height/stage.width)),my=Math.max(3,Math.ceil(r*64));
    o.x=clamp(Math.round(x/step)*step,mx,64-mx);
    o.y=clamp(Math.round(y/step)*step,my,64-my);
  }
  function pointTest(e) {
    const p={...coords(e),id:test.stroke};
    test.points=[p];test.path.push(p);if(test.path.length>64) test.path.shift();
  }
  stage.onpointerdown=e=>{
    if(!e.isPrimary) return;
    stage.focus({preventScroll:true});stage.setPointerCapture(e.pointerId);
    if(test){test.stroke++;pointTest(e);return}
    const p=coords(e);
    if(project.roam&&settingStart) {
      change(()=>{
        project.roam.x=clamp(Math.round(p.x*64),2,62);
        project.roam.y=clamp(Math.round(p.y*64),3,61);settingStart=false;
      });
      return;
    }
    selected=-1;
    for(const {i,x,y,r} of positions().reverse()) {
      if(Math.hypot((x-p.x)*stage.width/stage.height,y-p.y)<r+.02) {
        selected=i;break;
      }
    }
    const anchor=positions().find(m=>m.i===selected);
    if(anchor) drag={before:snapshot(),dx:anchor.x-p.x,dy:anchor.y-p.y};
    refresh();
  };
  stage.onpointermove=e=>{
    if(!e.isPrimary) return;
    if(test) {pointTest(e);return}
    if(!drag) return;
    const p=coords(e),o=project.objects[selected],x=p.x+drag.dx,y=p.y+drag.dy;
    if(topView) {
      o.depth=clamp(Math.round((.84-y)/.068),0,10);
      const step=grid?4:1;
      o.x=clamp(Math.round((.5+(x-.5)/rowWidth(o.depth))*64/step)*step,2,62);
      $('depth').value=o.depth;
      $('depthText').textContent=project.roam?(o.depth*.14).toFixed(2)+' m':depthLabel(o.depth);
    } else move(o,x*64,y*64);
    draw();
  };
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
    if(test) {if(e.pointerType!=='mouse') test.points=[];return}
    if(drag){change(()=>{},drag.before);drag=null}
  };
  stage.onpointerleave=()=>{if(test)test.points=[]};
  root.onkeydown=e=>{
    if(dialog.open || ['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
    if(test){if(e.key==='Escape')stopTest();return}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redoEdit'):$('undoEdit')).click();return}
    if(e.target!==stage || selected<0) return;
    const o=project.objects[selected],step=grid?4:1;
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();$('deletePiece').click()}
    const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(d){
      e.preventDefault();
      change(()=>{
        if(topView) {
          o.depth=clamp(o.depth-d[1],0,10);
          o.x=clamp(o.x+d[0]*step,2,62);
        } else move(o,o.x+d[0]*step,o.y+d[1]*step);
      });
    }
  };
  function validCode() {
    try {return projectCode(project)}
    catch(error) {toast(!project.title.trim()?'Give your game a name.':!project.objects.length?'Add a target from the object palette.':error.message)}
  }
  function playtest() {
    const code=validCode();
    if(!code)return;
    const engine=createArcade([projectGame(id,code)]);
    test={engine,frame:engine.start(id),points:[],path:[],stroke:0,last:performance.now()};
    root.classList.add('testing');
    if(project.roam) travelControls(stage.parentElement);
    for(const target of ['.inspector','.asset-box','.project-name','.undo-pair','.nav-links','#installBtn','#shareBtn','#showGrid','#motionTest','#depthView','#importModel']) root.querySelector(target).inert=true;
    $('testBtn').replaceChildren(icon('stop'),'Stop test');
    $('testEnd').hidden=true;
    $('stageHelp').textContent=(project.action===1?'Swipe across':'Touch or hover over')+' targets to test. Add to arcade for camera play.';
    if(project.three) {
      const controls=new Set(project.objects.map(o=>stage3D.actionFor(project,o)));
      $('stageHelp').textContent=controls.has(1)?'Swipe to slice.'+(controls.size>1?' Touch or hover for other actions.':''):'Touch or hover to practice. Stop the test to try motion controls.';
    }
    if(project.roam) $('stageHelp').textContent='WASD or arrows to walk and turn. Q / E to sidestep.';
    stage.focus({preventScroll:true});
    function run(time) {
      if(!test)return;
      test.frame=engine.tick(document.hidden?0:(time-test.last)/1000,test.points,stage.width/stage.height,[],test.path,drivePanel?.read());
      test.path=[];test.last=time;draw();
      if(test.frame.playing) test.raf=requestAnimationFrame(run);
      else { endTravel();$('testScore').textContent=project.roam?test.frame.message:'Score  '+test.frame.score;$('testEnd').hidden=false }
    }
    test.raf=requestAnimationFrame(run);
  }
  function stopTest() {
    endTravel();cancelAnimationFrame(test.raf);test=null;
    root.classList.remove('testing');
    for(const node of root.querySelectorAll('[inert]')) node.inert=false;
    $('testBtn').replaceChildren(icon('play'),'Playtest');$('testEnd').hidden=true;
    refresh();
  }
  $('testBtn').onclick=()=>test?stopTest():playtest();
  $('testAgain').onclick=playtest;
  function pickerEntry(data,detail,handler) {
    const b=button('',handler,'entry'),text=element('span',data.title||'Untitled');
    text.append(element('small',detail));b.append(thumb(data.scene,data),text);return b;
  }
  $('new3DBtn').onclick=()=>{
    modal('New 3D game',element('p','Pick a scene, place your models and choose how players move.'));
    world3D.templates.forEach((data,i)=>{
      body.append(pickerEntry(data,i?'Free roam · Build your own world':'Free roam · Explore and collect treasures',()=>load(data)));
    });
    stage3D.templates.forEach((data,i)=>{
      body.append(pickerEntry(data,['Slice flying fruit with both hands','Reach for spinning crystals','Lean and squat to hit targets','Build a scene from scratch'][i],()=>load(data)));
    });
    body.append(button('Browse 2D games',()=>$('newBtn').click()));
  };
  $('newBtn').onclick=()=>{
    modal('New game',element('p','Start with a template or build your own scene.'));
    body.append(button('Create a 3D game',()=>$('new3DBtn').click(),'primary'));
    templates.forEach((t,i)=>{
      const data=template(t);
      body.append(pickerEntry(data,['Collect drifting stars and gems','Reach for falling bubbles','Swipe through bouncing gems','Start with an empty stage'][i],()=>load(data)));
    });
  };
  function persistLibrary() {
    try {
      localStorage.setItem(studioKey,JSON.stringify([...studioLibrary].map(([id,code])=>({id,code}))));
      return true;
    } catch { return false }
  }
  function rebuildPicker() {
    $('game').replaceChildren(...arcade.catalog.map(entry=>new Option(entry.title,entry.id)));
    $('game').value=game.id;
  }
  function remove(k) {
    modal('Remove game?',element('p','This removes the draft and any arcade copy from this device.'),
      button('Remove game',()=>{
        drafts.delete(k);studioLibrary.delete(k);arcade.removeProject(k);persistLibrary();rebuildPicker();
        if(game.id===k)selectGame(arcade.catalog[0].id);
        if(k===id) {
          const first=drafts.keys().next().value;
          load(first?drafts.get(first):template(templates[0]),first);
        } else {storeDraft();dialog.close()}
        toast('Game removed');
      },'danger'),button('Cancel',()=>dialog.close()));
  }
  $('libraryBtn').onclick=()=>{
    modal('My games',element('p','Drafts and arcade games on this device.'));
    const all=new Map([...studioLibrary].map(([k,code])=>[k,readProject(code)]));
    for(const [k,data] of drafts) all.set(k,data);
    for(const [k,data] of [...all].reverse()) {
      const row=element('div');row.className='library-row';
      row.append(pickerEntry(data,(data.roam?'Free roam · ':data.three?'3D · ':'')+(studioLibrary.has(k)?'In arcade':'Draft')+' · '+data.objects.length+' objects · '+data.duration+'s',()=>load(data,k)));
      const del=button('',()=>remove(k),'danger');del.setAttribute('aria-label','Remove '+data.title);
      del.append(icon('trash'));row.append(del);body.append(row);
    }
  };
  $('shareBtn').onclick=()=>{
    const code=validCode();if(!code)return;
    const field=element('textarea');field.value=code;field.readOnly=true;field.setAttribute('aria-label','Game code');
    const copyBtn=button('Copy game code',async()=>{
      field.focus();field.select();
      try {await navigator.clipboard.writeText(code);copyBtn.textContent='Copied'}
      catch {copyBtn.textContent=document.execCommand?.('copy')?'Copied':'Select and copy the code above'}
    },'primary');
    modal('Share game',element('p','Paste this code into Studio → Import on another device, or Add game on Apple TV.'),field,copyBtn);
    if(!native&&!touchOnly&&!receiver) body.append(button('Download .kbox file',()=>{
      const a=element('a');
      a.href=URL.createObjectURL(new Blob([code],{type:'text/plain'}));
      a.download='studio-'+(project.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'game')+'.kbox';
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }));
  };
  $('importBtn').onclick=()=>{
    const field=element('textarea');field.placeholder='Paste a KhelBox game code';field.maxLength=maxProjectLength;
    field.setAttribute('aria-label','Game code');
    const message=element('p');message.setAttribute('role','alert');
    const read=()=>{
      try {load(readProject(field.value))}
      catch (error){message.textContent=error.message}
    };
    modal('Import game',element('p','Open a copy in Studio. You can edit it before adding it to your arcade.'),field);
    if(!androidHub) {
      const file=element('input');file.type='file';file.accept='.kbox';file.setAttribute('aria-label','Open game file');
      file.onchange=async()=>{
        const f=file.files[0];if(!f)return;
        try {if(f.size>maxProjectLength) throw Error();field.value=await f.text();read()}
        catch {message.textContent='Choose a valid .kbox file.'}
      };
      body.append(file);
    }
    body.append(message,button('Open in Studio',read,'primary'));
  };
  function setHash(hash) {
    try { history.replaceState(null,'',location.pathname+location.search+hash) } catch {}
  }
  function exit(target) {
    if(test) stopTest();
    root.hidden=true;document.body.classList.remove('editing');
    setHash('#'+target);selectGame(target);
    if(receiver)connectReceiver();
    window.scrollTo(0,0);
  }
  $('motionTest').onclick=()=>{
    const code=validCode();if(!code||test)return;
    const temp='studio-preview-'+Date.now().toString(36);
    arcade.addProject(temp,code);
    motionPreview={temp,previous:game.id};
    rebuildPicker();exit(temp);setHash('#studio');
    $('game').disabled=true;
    $('openStudio').textContent='Back to Studio';
    if(!receiver) startCamera();
  };
  $('exitStudio').onclick=()=>exit(game.id);
  $('installBtn').onclick=()=>{
    const code=validCode();if(!code)return;
    if(!studioLibrary.has(id) && studioLibrary.size>=100) return toast('Remove a game from My games to make space.');
    arcade.addProject(id,code);studioLibrary.set(id,code);
    const saved=persistLibrary();
    rebuildPicker();exit(id);
    if(!saved) $('instruction').textContent+=' Storage unavailable. This game will only last for this session.';
  };
  window.addEventListener('resize',()=>{if(!root.hidden){nameWidth();draw()}});
  return ()=>{
    stop();
    root.hidden=false;document.body.classList.add('editing');document.title='KhelBox Studio';
    setHash('#studio');window.scrollTo(0,0);
    if(motionPreview) {
      arcade.removeProject(motionPreview.temp);
      selectGame(motionPreview.previous);rebuildPicker();
      document.title='KhelBox Studio';
      $('game').disabled=false;$('openStudio').textContent='Studio';
      motionPreview=null;
      refresh();
      return;
    }
    const k=studioLibrary.has(game.id)?game.id:id||lastId;
    if(k&&drafts.has(k)) load(drafts.get(k),k);
    else if(k&&studioLibrary.has(k)) load(readProject(studioLibrary.get(k)),k);
    else load(template(templates[0]));
  };
}

let openStudio;
$('openStudio').onclick=()=>{
  openStudio??=makeStudio();
  openStudio();
};
if(location.hash==='#studio') $('openStudio').onclick();
