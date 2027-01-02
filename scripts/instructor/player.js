// Offline WebGL player for the poses authored in Instructor.blend.
//
// The model file is fixed, so all realism work happens here at runtime:
// physical materials per named material (skin sheen, fabric knit, hair
// sheen, clearcoat eyes), a procedural room environment for reflections,
// warm key/fill/rim lighting, a backdrop with depth, and small signs of
// life — breathing, weight sway, head micro-movement, blinking and
// staggered pose transitions. Movements without a rig pose (side bend,
// tree, calf raises, marching, weight shifts…) are procedural bone
// offsets ("virtual poses") applied after pose blending.
//
// Rebuild the shipped bundle after editing (pinned versions):
//   npm install --no-save three@0.188.0 esbuild@0.28.2
//   npx esbuild scripts/instructor/player.js --bundle --minify \
//     --format=iife --global-name=InstructorPlayer \
//     --outfile=web/assets/instructor/player.min.js
import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, CircleGeometry, Color,
  DirectionalLight, EquirectangularReflectionMapping, HemisphereLight, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping,
  SRGBColorSpace, Scene, Vector3, WebGLRenderer, AnimationMixer, LoopOnce
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Small procedural canvas textures: skin micro-detail, fabric knit, mat weave.
function canvasTexture(size, paint, repeat=1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d'), size);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  return texture;
}
function skinBump() {
  return canvasTexture(256, (c, s) => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, s, s);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 9000; i++) {
      const v = 108 + Math.floor(random() * 40);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.beginPath();
      c.ellipse(random() * s, random() * s, 1 + random() * 2.4, .6 + random() * 1.4, random() * 3, 0, 7);
      c.fill();
    }
    c.strokeStyle = 'rgba(96,96,96,.35)';
    for (let i = 0; i < 260; i++) {
      const x = random() * s, y = random() * s, a = random() * 3;
      c.beginPath(); c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); c.stroke();
    }
  }, 6);
}
function knitBump() {
  return canvasTexture(128, (c, s) => {
    c.fillStyle = '#7a7a7a'; c.fillRect(0, 0, s, s);
    const cell = 8;
    for (let y = 0; y < s / cell; y++) for (let x = 0; x < s / cell; x++) {
      const px = x * cell, py = y * cell;
      c.strokeStyle = (x + y) % 2 ? '#9a9a9a' : '#8c8c8c';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(px + 1, py + 1); c.lineTo(px + cell / 2, py + cell - 1); c.lineTo(px + cell - 1, py + 1);
      c.stroke();
      c.strokeStyle = 'rgba(70,70,70,.55)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(px, py + cell - .5); c.lineTo(px + cell, py + cell - .5); c.stroke();
    }
  }, 14);
}
function matTexture() {
  const texture = canvasTexture(256, (c, s) => {
    c.fillStyle = '#5d7a6e'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < s; i += 3) {
      c.fillStyle = i % 6 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.07)';
      c.fillRect(0, i, s, 1.4); c.fillRect(i, 0, 1.4, s);
    }
    c.strokeStyle = 'rgba(240,248,238,.5)'; c.lineWidth = 5;
    c.strokeRect(10, 10, s - 20, s - 20);
  });
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
function backdropTexture() {
  const texture = canvasTexture(512, (c, s) => {
    const g = c.createRadialGradient(s * .5, s * .34, s * .08, s * .5, s * .55, s * .95);
    g.addColorStop(0, '#eef0e4');
    g.addColorStop(.45, '#cfd8c8');
    g.addColorStop(.8, '#a9bda9');
    g.addColorStop(1, '#8ba58f');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    const w = c.createRadialGradient(s * .2, s * .18, 4, s * .2, s * .18, s * .42);
    w.addColorStop(0, 'rgba(255,246,220,.75)');
    w.addColorStop(1, 'rgba(255,246,220,0)');
    c.fillStyle = w; c.fillRect(0, 0, s, s);
  });
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
function environmentTexture() {
  // A tiny procedural room: warm ceiling, bright window, green-grey floor.
  const texture = canvasTexture(512, (c, s) => {
    const g = c.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#fff6e8');
    g.addColorStop(.42, '#d8e2d2');
    g.addColorStop(.55, '#b7c6b2');
    g.addColorStop(1, '#5f7263');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    const w = c.createRadialGradient(s * .3, s * .36, 4, s * .3, s * .36, s * .3);
    w.addColorStop(0, 'rgba(255,252,240,1)');
    w.addColorStop(.35, 'rgba(255,240,210,.85)');
    w.addColorStop(1, 'rgba(255,240,210,0)');
    c.fillStyle = w; c.fillRect(0, 0, s, s);
    const fill = c.createRadialGradient(s * .78, s * .4, 4, s * .78, s * .4, s * .22);
    fill.addColorStop(0, 'rgba(210,228,255,.55)');
    fill.addColorStop(1, 'rgba(210,228,255,0)');
    c.fillStyle = fill; c.fillRect(0, 0, s, s);
  });
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
function contactShadowTexture() {
  return canvasTexture(128, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(24,38,30,.5)');
    g.addColorStop(.62, 'rgba(24,38,30,.26)');
    g.addColorStop(1, 'rgba(24,38,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
  });
}

// Per-material physical shading. The GLB maps stay; only response changes.
function physicalMaterial(source, textures) {
  const base = {
    map: source.map || null,
    transparent: !!source.transparent,
    alphaTest: source.transparent ? .32 : 0,
    depthWrite: true,
    side: source.side
  };
  switch (source.name) {
    case 'Skin':
      return new MeshPhysicalMaterial({...base,
        color: new Color(0xfff1e6), roughness: .58,
        sheen: .45, sheenColor: new Color(0xffb98a), sheenRoughness: .55,
        specularIntensity: .5, clearcoat: .07, clearcoatRoughness: .7,
        bumpMap: textures.skin, bumpScale: .6, envMapIntensity: .5});
    case 'Training kit':
      // Matte fabric: high roughness and a knit bump kill the latex sheen.
      return new MeshPhysicalMaterial({...base,
        roughness: .9, sheen: .55, sheenColor: new Color(0xbfd4ff),
        sheenRoughness: .8, specularIntensity: .32,
        bumpMap: textures.knit, bumpScale: 1.4, envMapIntensity: .32});
    case 'Ponytail':
      return new MeshPhysicalMaterial({...base,
        color: new Color(0xb99f8d), roughness: .5,
        sheen: 1, sheenColor: new Color(0xd9a877), sheenRoughness: .42,
        specularIntensity: .6, envMapIntensity: .65});
    case 'Eyes':
      return new MeshPhysicalMaterial({...base,
        roughness: .1, clearcoat: 1, clearcoatRoughness: .08,
        specularIntensity: 1, envMapIntensity: 1.35});
    case 'Eyebrows':
      return new MeshPhysicalMaterial({...base,
        color: new Color(0x8a7466), roughness: .85,
        sheen: .3, sheenColor: new Color(0xc9a17e), envMapIntensity: .3});
    default:
      return new MeshPhysicalMaterial({...base, roughness: .75, envMapIntensity: .4});
  }
}

// Virtual poses: parent-space bone offsets [bone, axis, radians at full
// amount]. Signs were verified against the rig (arm abduction/overhead is
// parent-space X, hip flexion +Y, spine side-bend Z, knee bend +X).
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const VIRTUAL = {
  sideBendLeft: {offsets: [
    ['spine04', Z, .10], ['spine03', Z, .09], ['spine02', Z, .08], ['spine01', Z, .06],
    ['neck01', Z, -.12], ['head', Z, -.06],
    ['upperarm01.L', X, -2.85], ['lowerarm01.L', X, -.08], ['upperarm01.R', X, .18]]},
  sideBendRight: {offsets: [
    ['spine04', Z, -.10], ['spine03', Z, -.09], ['spine02', Z, -.08], ['spine01', Z, -.06],
    ['neck01', Z, .12], ['head', Z, .06],
    ['upperarm01.R', X, -2.85], ['lowerarm01.R', X, -.08], ['upperarm01.L', X, .18]]},
  treeLeft: {root: [-.035, .01, 0], offsets: [
    ['upperleg01.L', Z, 1.15], ['upperleg01.L', Y, -.55],
    ['lowerleg01.L', Z, -1.95], ['lowerleg01.L', X, .3], ['foot.L', X, .5],
    ['spine03', Z, -.04]]},
  treeRight: {root: [.035, .01, 0], offsets: [
    ['upperleg01.R', Z, -1.15], ['upperleg01.R', Y, -.55],
    ['lowerleg01.R', Z, 1.95], ['lowerleg01.R', X, .3], ['foot.R', X, .5],
    ['spine03', Z, .04]]},
  singleLegLeft: {root: [-.03, .005, 0], offsets: [
    ['upperleg01.L', Y, .5], ['lowerleg01.L', X, .7], ['foot.L', X, -.1],
    ['upperarm01.L', X, .45], ['upperarm01.R', X, .45]]},
  singleLegRight: {root: [.03, .005, 0], offsets: [
    ['upperleg01.R', Y, .5], ['lowerleg01.R', X, .7], ['foot.R', X, -.1],
    ['upperarm01.L', X, .45], ['upperarm01.R', X, .45]]},
  heelToToe: {offsets: [
    ['upperleg01.L', Y, .16], ['upperleg01.L', Z, -.08],
    ['upperleg01.R', Y, -.16], ['upperleg01.R', Z, .08],
    ['upperarm01.L', X, .4], ['upperarm01.R', X, .4]]},
  calfRaise: {animated: 'calf'},
  march: {animated: 'march'},
  weightShift: {animated: 'shift'}
};
const VIRTUAL_BOUNDS = {
  sideBendLeft: 'cactus', sideBendRight: 'cactus', treeLeft: 'mountain',
  treeRight: 'mountain', singleLegLeft: 'mountain', singleLegRight: 'mountain',
  heelToToe: 'mountain', calfRaise: 'mountain', march: 'mountain',
  weightShift: 'mountain'
};

export async function createPlayer(bytes, bounds) {
  const renderer = new WebGLRenderer({antialias: true, alpha: false, powerPreference: 'low-power'});
  let file;
  try {
    file = await new GLTFLoader().parseAsync(bytes, '');
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  scene.background = new Color(0xc3d2c2);
  scene.environment = environmentTexture();
  scene.add(file.scene, new HemisphereLight(0xfff2df, 0x8fa58f, .85));
  function light(color, power, xyz) {
    const lamp = new DirectionalLight(color, power);
    lamp.position.set(...xyz);
    scene.add(lamp);
    return lamp;
  }
  const key = light(0xffe7c4, 2.6, [-2.2, 4.2, 3.2]);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {left: -1.7, right: 1.7, top: 2.2, bottom: -1.5, near: .1, far: 12});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .008;
  key.shadow.radius = 6;
  light(0xdceaff, .8, [2.4, 1.4, 2.4]);       // cool fill
  light(0xffd9ae, 1.5, [1.2, 2.6, -2.6]);      // warm rim from behind

  // Backdrop with depth: a soft cyclorama wall, floor, woven mat, and a
  // blurred contact shadow that grounds the feet.
  const wall = new Mesh(new PlaneGeometry(30, 14),
    new MeshBasicMaterial({map: backdropTexture()}));
  wall.position.set(0, 3.4, -3.4);
  const floor = new Mesh(new PlaneGeometry(40, 40),
    new MeshStandardMaterial({color: 0xb9c8b4, roughness: .96, envMapIntensity: .25}));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.016;
  floor.receiveShadow = true;
  const mat = new Mesh(new BoxGeometry(1.98, .012, .72),
    new MeshStandardMaterial({map: matTexture(), roughness: .94, envMapIntensity: .3}));
  mat.position.y = -.008;
  mat.receiveShadow = true;
  const contact = new Mesh(new CircleGeometry(.62, 32),
    new MeshBasicMaterial({map: contactShadowTexture(), transparent: true, depthWrite: false}));
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = -.001;
  scene.add(wall, floor, mat, contact);

  const textures = {skin: skinBump(), knit: knitBump()};
  const bones = [], boneByName = new Map();
  file.scene.traverse(node => {
    if (node.isBone) { bones.push(node); boneByName.set(node.name, node); }
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      const replaced = materials.map(m => physicalMaterial(m, textures));
      node.material = Array.isArray(node.material) ? replaced : replaced[0];
    }
  });
  // Sample the Blender timeline once. Blending begins at the current displayed
  // pose even if someone skips twice during the same transition.
  const mixer = new AnimationMixer(file.scene);
  const clip = file.animations[0];
  const action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1); action.clampWhenFinished = true; action.play();
  const first = Math.min(...clip.tracks.map(track => track.times[0]));
  const snapshot = () => bones.map(b => ({q: b.quaternion.clone(), p: b.position.clone()}));
  const poses = {};
  Object.keys(bounds).forEach((name, index) => {
    mixer.setTime(first + index);
    poses[name] = snapshot();
  });
  mixer.stopAllAction();
  const chest = boneByName.get('spine01');
  const clavicles = [boneByName.get('clavicle.L'), boneByName.get('clavicle.R')];
  const neck = boneByName.get('neck01'), head = boneByName.get('head');
  const eyes = [boneByName.get('eye.L'), boneByName.get('eye.R')];
  const root = boneByName.get('root');
  // Transition stagger: hips and spine lead, arms and head follow.
  const delayOf = name =>
    /^(root|spine|pelvis)/.test(name) ? 0 :
    /(upperleg|lowerleg|foot|toe)/.test(name) ? .06 :
    /(clavicle|shoulder|upperarm|lowerarm|wrist|finger|metacarpal)/.test(name) ? .2 :
    /(neck|head|eye|jaw|oris|levator|special|temporalis|risorius|oculi|orbicularis|tongue)/.test(name) ? .3 : .12;
  const delays = bones.map(b => delayOf(b.name));
  const camera = new PerspectiveCamera(32, 1, .05, 60);
  const center = new Vector3(), destination = new Vector3(), offset = new Vector3();
  const tmpQ = new Quaternion(), axisV = new Vector3();
  let current = null, from = null, blend = 1, clock = 0, height = 2;
  let lastWidth = 0, lastHeight = 0;
  let virtualName = null, virtualAmount = 0;
  let nextBlink = 2.4, blinkPhase = 1;
  function applyOffset(name, axis, angle) {
    const bone = boneByName.get(name);
    if (!bone || !angle) return;
    tmpQ.setFromAxisAngle(axisV.set(axis[0], axis[1], axis[2]), angle);
    bone.quaternion.premultiply(tmpQ);
  }
  function applyVirtual(name, amount, now) {
    const spec = VIRTUAL[name];
    if (!spec || amount <= 0) return;
    if (spec.root && root) {
      root.position.x += spec.root[0] * amount;
      root.position.y += spec.root[1] * amount;
      root.position.z += spec.root[2] * amount;
    }
    if (spec.offsets) for (const [bone, axis, angle] of spec.offsets)
      applyOffset(bone, axis, angle * amount);
    if (spec.animated === 'calf') {
      const a = (.5 - .5 * Math.cos(now * Math.PI * 2 / 2.4)) * amount;
      if (root) root.position.y += .075 * a;
      applyOffset('foot.L', X, 1.05 * a);
      applyOffset('foot.R', X, 1.05 * a);
      applyOffset('upperarm01.L', X, .18 * a);
      applyOffset('upperarm01.R', X, .18 * a);
    } else if (spec.animated === 'march') {
      const phase = now * Math.PI * 2 / 2.4;
      const liftL = Math.max(0, Math.sin(phase)) ** 1.3 * amount;
      const liftR = Math.max(0, -Math.sin(phase)) ** 1.3 * amount;
      applyOffset('upperleg01.L', Y, .85 * liftL);
      applyOffset('lowerleg01.L', X, .95 * liftL);
      applyOffset('upperleg01.R', Y, .85 * liftR);
      applyOffset('lowerleg01.R', X, .95 * liftR);
      applyOffset('upperarm01.L', Y, -.5 * liftR);
      applyOffset('upperarm01.R', Y, -.5 * liftL);
      applyOffset('lowerarm01.L', X, -.55 * amount);
      applyOffset('lowerarm01.R', X, -.55 * amount);
      applyOffset('spine02', X, .04 * amount);
      if (root) root.position.y += .018 * Math.abs(Math.sin(phase)) * amount;
    } else if (spec.animated === 'shift') {
      const sway = Math.sin(now * Math.PI * 2 / 4.8) * amount;
      if (root) root.position.x += .07 * sway;
      applyOffset('spine04', Z, -.05 * sway);
      applyOffset('spine02', Z, -.04 * sway);
      applyOffset('neck01', Z, .06 * sway);
      applyOffset('upperarm01.L', X, .22 * amount);
      applyOffset('upperarm01.R', X, .22 * amount);
    }
  }
  function render(target, pose, profile, dt, snap, options = {}) {
    const w = target.width, h = target.height;
    if (w !== lastWidth || h !== lastHeight) {
      renderer.setSize(w, h, false);
      lastWidth = w; lastHeight = h;
    }
    const virtual = options.virtual && VIRTUAL[options.virtual] ? options.virtual : null;
    const boundPose = bounds[pose] ? pose : (VIRTUAL_BOUNDS[virtual] || 'mountain');
    const [lo, hi] = bounds[boundPose];
    destination.set((lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2, -(lo[1] + hi[1]) / 2);
    const aspect = w / h;
    const width = (profile ? hi[1] - lo[1] : hi[0] - lo[0]) + .16;
    const goalHeight = Math.max(.90, (hi[2] - lo[2]) * 1.13, width * 1.14 / aspect);
    if (current !== pose || snap) {
      from = snapshot();
      blend = current && !snap ? 0 : 1;
      if (!current || snap) { center.copy(destination); height = goalHeight; }
      current = pose;
    }
    if (virtual !== virtualName) virtualName = virtual;
    virtualAmount = snap ? (virtual ? 1 : 0)
      : Math.min(1, Math.max(0, virtualAmount + (virtual ? dt / .8 : -dt / .5)));
    blend = Math.min(1, blend + dt / 1.05);
    const state = poses[boundPose];
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      const local = Math.min(1, Math.max(0, (blend - delays[i]) / (1 - delays[i])));
      const t = local * local * local * (local * (local * 6 - 15) + 10);
      bone.position.lerpVectors(from[i].p, state[i].p, t);
      bone.quaternion.slerpQuaternions(from[i].q, state[i].q, t);
    }
    clock += dt;
    if (virtualAmount > 0) applyVirtual(virtualName, virtualAmount, clock);
    // Life: breathing through chest and shoulders (synced to the pacer when
    // a breath level is supplied), gentle weight sway, head micro-movement.
    const breath = Number.isFinite(options.breathLevel)
      ? options.breathLevel
      : .5 - .5 * Math.cos(clock * Math.PI * 2 / 4.6);
    if (chest) chest.scale.set(1 + .006 * breath, 1, 1 + .013 * breath);
    for (const clavicle of clavicles)
      if (clavicle) applyOffset(clavicle.name, Z, (clavicle.name.endsWith('.L') ? -1 : 1) * .018 * breath);
    if (root && !virtual) {
      root.position.x += .006 * Math.sin(clock * .45);
      root.position.y += .0035 * Math.sin(clock * Math.PI * 2 / 4.6 + .6);
    }
    if (neck) {
      applyOffset('neck01', Y, .03 * Math.sin(clock * .37) + .012 * Math.sin(clock * 1.13));
      applyOffset('neck01', X, .014 * Math.sin(clock * .53 + 1.2) - .01 * breath);
    }
    if (head) applyOffset('head', Z, .012 * Math.sin(clock * .29 + .5));
    // Blinking: a brief vertical squash of the eye bones.
    if (clock >= nextBlink) { blinkPhase = 0; nextBlink = clock + 2.6 + Math.random() * 3.2; }
    if (blinkPhase < 1) {
      blinkPhase = Math.min(1, blinkPhase + dt / .22);
      const squash = 1 - .88 * Math.sin(blinkPhase * Math.PI);
      for (const eye of eyes) if (eye) eye.scale.set(1, squash, 1);
    } else for (const eye of eyes) if (eye) eye.scale.set(1, 1, 1);
    const gain = snap ? 1 : 1 - Math.exp(-dt * 5);
    center.lerp(destination, gain);
    height += (goalHeight - height) * gain;
    // Slight perspective for depth; distance keeps the same framing height.
    const distance = (height / 2) / Math.tan(camera.fov * Math.PI / 360);
    offset.set(profile ? -4 : -.57, profile ? .42 : .27, profile ? .85 : 4)
      .normalize().multiplyScalar(distance);
    camera.aspect = aspect;
    camera.position.copy(center).add(offset);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    mat.rotation.y = profile ? Math.PI / 2 : 0;
    contact.position.x = center.x;
    contact.position.z = center.z;
    const contactScale = Math.max(.7, (hi[0] - lo[0]) * .95);
    contact.scale.set(contactScale, contactScale * .62, 1);
    wall.position.x = center.x;
    renderer.render(scene, camera);
    target.getContext('2d').drawImage(renderer.domElement, 0, 0);
  }
  return {render};
}
