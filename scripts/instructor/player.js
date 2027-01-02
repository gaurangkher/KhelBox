// Offline WebGL player for the poses authored in Instructor.blend.
import {
  ACESFilmicToneMapping, AmbientLight, BoxGeometry, Color, DirectionalLight,
  HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera, PCFSoftShadowMap,
  PlaneGeometry, Scene, Vector3, WebGLRenderer, AnimationMixer, LoopOnce
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function createPlayer(bytes, bounds) {
  const renderer = new WebGLRenderer({antialias:true, alpha:false, powerPreference:'low-power'});
  let file;
  try {
    file = await new GLTFLoader().parseAsync(bytes, '');
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  scene.background = new Color(0xd1dcd3);
  scene.add(file.scene, new HemisphereLight(0xfff4e6,0xa0acaa,1.7), new AmbientLight(0xffffff,.38));
  function light(color, power, xyz) {
    const lamp = new DirectionalLight(color,power);
    lamp.position.set(...xyz);
    scene.add(lamp);
    return lamp;
  }
  const windowLight = light(0xffebd5,2.5,[-2,4,3]);
  windowLight.castShadow = true;
  windowLight.shadow.mapSize.set(1024,1024);
  Object.assign(windowLight.shadow.camera,{left:-1.7,right:1.7,top:2.2,bottom:-1.5,near:.1,far:10});
  windowLight.shadow.camera.updateProjectionMatrix();
  windowLight.shadow.normalBias = .009;
  light(0xffe8d0,1.4,[1,2,-2]);
  light(0xc2ddff,.65,[2,1,2]);

  const floor = new Mesh(new PlaneGeometry(60,60),new MeshStandardMaterial({color:0xc6d2c7, roughness:.95}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.015;floor.receiveShadow=true;
  const mat = new Mesh(new BoxGeometry(1.98,.012,.72),new MeshStandardMaterial({color:0x718b83,roughness:.96}));
  mat.position.y=-.008;mat.receiveShadow=true;
  scene.add(floor,mat);

  const bones=[];
  file.scene.traverse(node=>{
    if(node.isBone)bones.push(node);
    if(node.isMesh){
      node.castShadow=true;node.receiveShadow=true;
      if(node.material.transparent){
        node.material.alphaTest=.32;
        node.material.depthWrite=true;
      }
    }
  });
  // Sample the Blender timeline once. Blending begins at the current displayed
  // pose even if someone skips twice during the same transition.
  const mixer=new AnimationMixer(file.scene);
  const clip=file.animations[0];
  const action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const first=Math.min(...clip.tracks.map(track=>track.times[0]));
  const snapshot=()=>bones.map(b=>({q:b.quaternion.clone(),p:b.position.clone()}));
  const poses={};
  Object.keys(bounds).forEach((name,index)=>{
    mixer.setTime(first+index);
    poses[name]=snapshot();
  });
  mixer.stopAllAction();
  const chest=file.scene.getObjectByName('spine01');
  const camera=new OrthographicCamera(-1,1,1,-1,.05,50);
  const center=new Vector3(), destination=new Vector3(), offset=new Vector3();
  let current=null,from=null,blend=1,clock=0,height=2,lastWidth=0,lastHeight=0;
  function render(target,pose,profile,dt,snap) {
    const w=target.width,h=target.height;
    if(w!==lastWidth||h!==lastHeight){
      renderer.setSize(w,h,false);lastWidth=w;lastHeight=h;
    }
    const [lo,hi]=bounds[pose];
    destination.set((lo[0]+hi[0])/2,(lo[2]+hi[2])/2,-(lo[1]+hi[1])/2);
    const aspect=w/h;
    const width=(profile?hi[1]-lo[1]:hi[0]-lo[0])+.16;
    const goalHeight=Math.max(.90,(hi[2]-lo[2])*1.13,width*1.14/aspect);
    if(current!==pose||snap){
      from=snapshot();blend=current && !snap?0:1;
      if(!current||snap){center.copy(destination);height=goalHeight}
      current=pose;
    }
    blend=Math.min(1,blend+dt/.95);
    const t=blend*blend*(3-2*blend), state=poses[pose];
    for(let i=0;i<bones.length;i++){
      const bone=bones[i];
      bone.position.lerpVectors(from[i].p,state[i].p,t);
      bone.quaternion.slerpQuaternions(from[i].q,state[i].q,t);
    }
    clock+=dt;
    if(chest)chest.scale.set(1+.004*Math.sin(clock*1.4),1,1+.009*Math.sin(clock*1.4));
    const gain=snap?1:1-Math.exp(-dt*5);
    center.lerp(destination,gain);height+=(goalHeight-height)*gain;
    camera.left=-height*aspect/2;camera.right=-camera.left;
    camera.top=height/2;camera.bottom=-camera.top;
    offset.set(profile?-4:-.57,profile?.42:.27,profile?.85:4);
    camera.position.copy(center).add(offset);camera.lookAt(center);camera.updateProjectionMatrix();
    mat.rotation.y=profile?Math.PI/2:0;
    renderer.render(scene,camera);
    target.getContext('2d').drawImage(renderer.domElement,0,0);
  }
  return {render};
}
