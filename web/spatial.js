// Image coordinates are already mirrored by the camera adapter. World positions
// use the same X direction, Y down and Z away from the camera, in estimated meters.
const distance3 = (a,b) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
const usable = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.confidence >= .55;
function worldPoint(p) {
  return [p.wx,p.wy,p.wz].every(Number.isFinite) ? {x:p.wx, y:p.wy, z:p.wz} : null;
}

export function cameraJoints(result, mirror = true, isHand = false) {
  return (result?.landmarks ?? []).map((points, index) => points.map((p, i) => {
    const w = result.worldLandmarks?.[index]?.[i];
    const joint = {x:mirror ? 1-p.x : p.x, y:p.y, z:p.z,
      confidence:isHand ? 1 : Math.min(p.visibility ?? 1, p.presence ?? 1)};
    if (w) Object.assign(joint, {wx:mirror ? -w.x : w.x, wy:w.y, wz:w.z});
    return joint;
  }));
}

// Associate in the image plane before assigning bodies to calibrated lanes.
// A hand cannot be reused, even when two players cross their arms.
export function matchHands(bodies, handPoints, aspect) {
  if (!Array.isArray(handPoints)) return;
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 4/3;
  const distance = (a,b) => Math.hypot((a.x-b.x)*ratio, a.y-b.y);
  const candidates = [];
  for (const points of handPoints.slice(0,4)) {
    if (!Array.isArray(points) || points.length !== 21 || !usable(points[0])) continue;
    const matches = [];
    for (const body of bodies) {
      const reach = Math.min(.18, distance(body.points[11], body.points[12])*.65);
      for (const id of [15,16]) {
        const wrist = body.points[id];
        if (!usable(wrist)) continue;
        const error = distance(points[0], wrist);
        if (error <= reach) matches.push({body,id,points,error});
      }
    }
    matches.sort((a,b) => a.error-b.error);
    // An ambiguous match should temporarily lose finger control, not switch owners.
    if (matches.length && (!matches[1] || matches[1].error-matches[0].error > .012)) candidates.push(matches[0]);
  }
  for (const {body,id,points} of candidates.sort((a,b) => a.error-b.error)) {
    body.fingers ??= {};
    body.fingers[id] ??= points;
  }
}

// Midway between the wrist and the four knuckles. Curling the fingers should
// not drag the control point around, or make an open hand a requirement.
function palmCenter(id, joints) {
  const base = joints[0], knuckles = [5,9,13,17].map(i => joints[i]);
  if (!base || !knuckles.every(Boolean)) return null;
  const midpoint = key => base[key]/2 + knuckles.reduce((sum,p) => sum + p[key], 0)/8;
  const depth = base.z != null && knuckles.every(p => p.z != null);
  return {id, x:midpoint('x'), y:midpoint('y'), z:depth ? midpoint('z') : null};
}

export function playerPose({points, fingers}, bounds) {
  const a = worldPoint(points[11]), b = worldPoint(points[12]);
  const width = a && b ? distance3(a,b) : 0;
  const depth = width > .05;
  function joint(p, world) {
    if (!usable(p)) return null;
    return {
      x:(p.x-bounds.left)/(bounds.right-bounds.left),
      y:(p.y-bounds.top)/(bounds.bottom-bounds.top),
      z:depth && world ? (world.z - (a.z+b.z)/2)/width : null,
      image:{x:p.x, y:p.y, z:Number.isFinite(p.z) ? p.z : null},
      confidence:p.confidence, world
    };
  }
  const joints = Array.from({length:33}, (_,i) => {
    const p = points[i];
    return usable(p) ? joint(p, worldPoint(p)) : null;
  });
  const hands = [];
  for (const id of [15,16]) {
    const raw = fingers?.[id];
    if (!raw || !joints[id]) continue;
    const anchor = joints[id].world, root = worldPoint(raw[0]);
    const digits = raw.map(p => {
      if (!usable(p)) return null;
      const local = worldPoint(p);
      // Hand and pose models have different origins. Align their wrist landmarks.
      const world = anchor && root && local ? {
        x:anchor.x + local.x-root.x, y:anchor.y + local.y-root.y, z:anchor.z + local.z-root.z
      } : null;
      return joint(p,world);
    });
    const [thumb,index,inner,outer] = [4,8,5,17].map(i => digits[i]?.world);
    const palm = inner && outer ? distance3(inner,outer) : 0;
    const pinch = thumb && index && palm > .01 ? distance3(thumb,index)/palm : null;
    hands.push({id, joints:digits, palm:palmCenter(id,digits), pinch, pinching:pinch !== null && pinch < .38});
  }
  return {joints, hands, depth, shoulderWidth:depth ? width : null};
}
