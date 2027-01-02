// The cursor reads the same mirrored frames as gameplay, without requiring calibration.
function updateMotionButton() {
  $('motionTools').hidden=touchOnly;
  $('motionHubBack').hidden=!receiver||!window.TempoSpeech?.backToHub;
  $('motionToggle').setAttribute('aria-pressed',String(motionEnabled));
  $('motionToggle').textContent=motionEnabled?'Motion navigation on':'Motion navigation';
  $('motionMessage').textContent=motionEnabled?'Point with a wrist and hold to select.':'';
}

const motionNav=(()=>{
  const cursor=$('motionCursor'), picker=$('motionPicker');
  let x=null,y=null,target=null,since=0,activated=false,pickerFor=null;
  let lastTime=0,lastWrist=null,releasePoint=null;
  function clearTarget() {
    target?.classList.remove('motionTarget');
    target=null;
    cursor.style.setProperty?.('--dwell',0);
  }
  function closePicker() {
    picker.hidden=true;
    pickerFor?.focus();
    pickerFor=null;
    clearTarget();
  }
  function openPicker(select) {
    pickerFor=select;
    $('pickerTitle').textContent=select.getAttribute('aria-label')||select.labels?.[0]?.textContent||'Choose an option';
    const options=$('pickerOptions');
    options.replaceChildren();
    for(const option of select.options){
      const button=document.createElement('button');
      button.textContent=option.text;
      button.disabled=option.disabled||option.parentElement.disabled;
      if(option.selected)button.className='current';
      button.onclick=()=>{
        select.value=option.value;
        closePicker();
        select.dispatchEvent(new Event('change',{bubbles:true}));
      };
      options.appendChild(button);
    }
    picker.hidden=false;
    (options.querySelector('.current')||$('pickerClose')).focus();
  }
  $('pickerClose').onclick=closePicker;
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && pickerFor){event.preventDefault();closePicker()}
  });
  function activate(control) {
    if(control.tagName==='SELECT'){openPicker(control);return}
    if(control.type==='range'){
      const rect=control.getBoundingClientRect();
      const min=Number(control.min||0),max=Number(control.max||100);
      control.value=min+(max-min)*clamp((x-rect.left)/rect.width,0,1);
      for(const name of ['input','change'])control.dispatchEvent(new Event(name,{bubbles:true}));
      return;
    }
    control.focus?.({preventScroll:true});
    control.click();
  }
  function scrollAtEdge(node,dt) {
    // Scroll the nearest panel first (Studio, picker, or the page).
    for(let el=node;el;el=el.parentElement){
      if(el.scrollHeight<=el.clientHeight+1)continue;
      if(el!==document.scrollingElement && !/auto|scroll/.test(getComputedStyle(el).overflowY))continue;
      const rect=el===document.scrollingElement?{top:0,bottom:window.innerHeight}:el.getBoundingClientRect();
      const direction=y<rect.top+28?-1:y>rect.bottom-28?1:0;
      if(direction)el.scrollTop+=direction*dt*.48;
      return;
    }
  }
  function update(now) {
    const dt=Math.min(70,now-lastTime);lastTime=now;
    const fresh=motionEnabled&&!document.hidden&&navigationFrame &&
      now-navigationTime+navigationFrame.ageMs<500;
    const points=fresh?navigationFrame.points:[];
    const index=valid(points[16])?16:valid(points[15])?15:null;
    if(index===null){
      clearTarget();cursor.hidden=true;x=null;lastWrist=null;releasePoint=null;return;
    }
    const modal=document.querySelector('dialog[open]');
    const layer=modal||document.body;
    if(cursor.parentElement!==layer){layer.append(cursor,picker)}
    const wrist=points[index];
    const goalX=clamp((wrist.x-.08)/.84,0,1)*(window.innerWidth-1);
    const goalY=clamp((wrist.y-.08)/.82,0,1)*(window.innerHeight-1);
    if(index!==lastWrist){clearTarget();x=goalX;y=goalY}
    lastWrist=index;
    const gain=1-Math.exp(-dt/65);
    x+=(goalX-x)*gain;y+=(goalY-y)*gain;
    cursor.hidden=false;cursor.style.left=x+'px';cursor.style.top=y+'px';
    if(releasePoint){
      if(Math.hypot(x-releasePoint.x,y-releasePoint.y)<18)return;
      releasePoint=null;
    }
    const node=document.elementFromPoint(x,y);
    let hit=node?.closest('button,select,input:not([type=hidden]),label,a[href],[role=button]');
    if(hit?.tagName==='LABEL')hit=hit.control;
    if(hit?.disabled || (pickerFor && !picker.contains(hit)))hit=null;
    if(hit!==target){
      clearTarget();target=hit;since=now;activated=false;
      hit?.classList.add('motionTarget');
    }
    if(!target){scrollAtEdge(node,dt);return}
    if(activated)return;
    const progress=clamp((now-since)/(round?.playing||(typeof wellnessRunActive==='function'&&wellnessRunActive())?1400:900),0,1);
    cursor.style.setProperty('--dwell',progress);
    if(progress===1){
      activated=true;
      releasePoint={x,y};
      activate(target);
    }
  }
  return {update,closePicker};
})();

$('motionToggle').onclick=()=>{
  motionEnabled=!motionEnabled;
  updateMotionButton();
  if(motionEnabled){
    if(receiver)connectReceiver(true);
    else if(!source)startCamera(true);
  }else{
    motionNav.closePicker();
    if(mode!=='camera'&&mode!=='hub')releaseSource();
  }
};
updateMotionButton();

$('motionHubBack').onclick=()=>window.TempoSpeech?.backToHub?.();
