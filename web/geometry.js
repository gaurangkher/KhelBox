// Camera faces +Z. Positions use board coordinates, local mesh units use board height.
export function view3D(aspect) {
  const focal = 1.6;
  function project({x, y, z = 0, radius = 0}) {
    const scale = focal / (focal + z);
    return {x: .5 + (x - .5) * scale, y: .5 + (y - .5) * scale, radius: radius * scale};
  }

  // Models contain [x,y,z] vertices and [0xRRGGBB, ...indices] faces.
  // Outward winding lets us skip the back of each closed solid.
  function mesh({vertices, faces}, pose, twoSided=false) {
    const {x, y, z = 0, radius, pitch = 0, yaw = 0, roll = 0} = pose;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const transformed = vertices.map(([u, v, w]) => {
      const a = u*cy + w*sy, b = w*cy - u*sy;
      const c = v*cp - b*sp, d = v*sp + b*cp;
      const X = (x - .5)*aspect + (a*cr - c*sr)*radius;
      const Y = y - .5 + (a*sr + c*cr)*radius;
      const Z = focal + z + d*radius;
      return {X, Y, Z, px: .5 + X*focal/(Z*aspect), py: .5 + Y*focal/Z};
    });
    const visible = [];
    for (const [rgb, ...indices] of faces) {
      const a = transformed[indices[0]], b = transformed[indices[1]], c = transformed[indices[2]];
      const ux = b.X-a.X, uy = b.Y-a.Y, uz = b.Z-a.Z;
      const vx = c.X-a.X, vy = c.Y-a.Y, vz = c.Z-a.Z;
      const nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
      const back = nx*a.X + ny*a.Y + nz*a.Z >= 0;
      if (back && !twoSided) continue;
      const norm = Math.hypot(nx, ny, nz)*(back?-1:1);
      if(!norm) continue;
      const light = Math.max(0, (-.46*nx - .71*ny - .53*nz)/norm);
      const gloss = Math.max(0, (-.26*nx - .42*ny - .87*nz)/norm) ** 28;
      const channel = (value, ambient) =>
        Math.min(255, Math.round(value*(.56 + .57*light) + ambient*(1-light) + 105*gloss));
      const color = channel(rgb>>16, 8)*65536 + channel((rgb>>8)&255, 3)*256 + channel(rgb&255, 23);
      const polygon = [color];
      let depth = 0;
      for (const index of indices) {
        const p = transformed[index];
        if (p.Z <= .01) break;
        depth += p.Z;
        polygon.push(Math.round(p.px*10000)/10000, Math.round(p.py*10000)/10000);
      }
      if (polygon.length === 1 + 2*indices.length) visible.push({depth: depth/indices.length, polygon});
    }
    visible.sort((a, b) => b.depth - a.depth);
    return {type: 'mesh', ...project(pose), faces: visible.map(item => item.polygon)};
  }

  return {aspect, project, mesh};
}

// Measure the entire sweep, even when a fast wrist skips over a target between poses.
export function sweep(from, to, aspect) {
  const dx = (to.x - from.x)*aspect, dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return {
    from, to, length, angle: Math.atan2(dy, dx),
    crosses({x, y}, radius) {
      if (!length) return false;
      const u = (x - from.x)*aspect, v = y - from.y;
      const t = Math.min(1, Math.max(0, (u*dx + v*dy)/(length*length)));
      return Math.hypot(u - dx*t, v - dy*t) <= radius;
    }
  };
}
