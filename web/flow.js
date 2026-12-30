// Lucas-Kanade optical flow for a handful of points (the wrists) on a small
// grayscale frame. The pose model says where the wrist is a few times a
// second; flow says where it just moved, every camera frame in between.
// Pure functions over {data:Uint8Array, width, height} so they run in the
// tracking worker and under node tests alike.

export function downsampleGray(gray) {
  const width = gray.width >> 1, height = gray.height >> 1;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (2 * y) * gray.width + 2 * x;
      data[y * width + x] = (gray.data[i] + gray.data[i + 1] +
        gray.data[i + gray.width] + gray.data[i + gray.width + 1]) >> 2;
    }
  }
  return {data, width, height};
}

function sampleGray(gray, x, y) {
  const x0 = Math.max(0, Math.min(gray.width - 2, Math.floor(x)));
  const y0 = Math.max(0, Math.min(gray.height - 2, Math.floor(y)));
  const fx = Math.max(0, Math.min(1, x - x0)), fy = Math.max(0, Math.min(1, y - y0));
  const i = y0 * gray.width + x0, d = gray.data, w = gray.width;
  return d[i] * (1 - fx) * (1 - fy) + d[i + 1] * fx * (1 - fy) +
    d[i + w] * (1 - fx) * fy + d[i + w + 1] * fx * fy;
}

// Track points (pixel coordinates in prev) into curr. Returns new points
// with ok=false where the patch has too little texture or the solve fails;
// callers keep the last model position for those.
export function lkTrack(prev, curr, points) {
  const levels = [[prev, curr]];
  for (let i = 0; i < 3; i++) {
    const [p, c] = levels[i];
    if (p.width < 32 || p.height < 24) break;
    levels.push([downsampleGray(p), downsampleGray(c)]);
  }
  const radius = 4;
  return points.map(point => {
    let gx = 0, gy = 0, ok = true;
    for (let level = levels.length - 1; level >= 0 && ok; level--) {
      const [p, c] = levels[level];
      const scale = 1 / (1 << level);
      const px = point.x * scale, py = point.y * scale;
      let dx = gx * scale, dy = gy * scale;
      for (let iteration = 0; iteration < 8; iteration++) {
        let sxx = 0, sxy = 0, syy = 0, sxt = 0, syt = 0;
        for (let wy = -radius; wy <= radius; wy++) {
          for (let wx = -radius; wx <= radius; wx++) {
            const x = px + wx, y = py + wy;
            if (x < 1 || y < 1 || x > p.width - 2 || y > p.height - 2) continue;
            const ix = (sampleGray(p, x + 1, y) - sampleGray(p, x - 1, y)) / 2;
            const iy = (sampleGray(p, x, y + 1) - sampleGray(p, x, y - 1)) / 2;
            const it = sampleGray(c, x + dx, y + dy) - sampleGray(p, x, y);
            sxx += ix * ix; sxy += ix * iy; syy += iy * iy;
            sxt += ix * it; syt += iy * it;
          }
        }
        const det = sxx * syy - sxy * sxy;
        // Reject flat patches: the smaller eigenvalue must carry signal.
        const trace = sxx + syy;
        const minEigen = trace / 2 - Math.sqrt(Math.max(0, trace * trace / 4 - det));
        if (!(det > 0) || minEigen < 40) { ok = false; break }
        const stepX = (-syy * sxt + sxy * syt) / det;
        const stepY = (sxy * sxt - sxx * syt) / det;
        dx += stepX; dy += stepY;
        if (Math.abs(stepX) < .01 && Math.abs(stepY) < .01) break;
      }
      gx = dx / scale; gy = dy / scale;
      // A jump this large in one frame is a lost patch, not a wrist.
      if (Math.hypot(gx, gy) > prev.width * .25) ok = false;
    }
    return ok
      ? {x: point.x + gx, y: point.y + gy, ok: true}
      : {x: point.x, y: point.y, ok: false};
  });
}

// Grayscale thumbnail of a bitmap/video/canvas at flow resolution.
export function toGray(image, width = 256) {
  const sourceWidth = image.width || image.videoWidth;
  const sourceHeight = image.height || image.videoHeight;
  const height = Math.max(1, Math.round(width * sourceHeight / sourceWidth));
  const canvas = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement('canvas'), {width, height});
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(image, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < data.length; i += 4, j++) {
    data[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  return {data, width, height};
}
