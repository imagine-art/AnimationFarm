// Keep the full illustrated stage visible. Fill extra space with the scene colours
// sampled before captions and credits, so words never repeat behind the subject.
const portrait = { width: 1080, height: 1920 };
export function frameSize(format) {
  if (format === 'square') return { width: 1080, height: 1080 };
  if (format === 'landscape') return { width: 1920, height: 1080 };
  return portrait;
}

const buffers = new WeakMap();
export function fitFrame(ctx, format, drawScene, drawText) {
  const size = frameSize(format);
  if (size === portrait) {
    drawScene(ctx);
    drawText(ctx);
    return;
  }
  let pair = buffers.get(ctx);
  if (!pair) {
    const pen = (w, h) => new OffscreenCanvas(w, h).getContext('2d', { alpha: false });
    pair = { stage: pen(portrait.width, portrait.height), wash: pen(12, 12) };
    buffers.set(ctx, pair);
  }
  const { stage, wash } = pair;
  drawScene(stage);
  const { width, height } = size;
  const strip = (portrait.width * height) / width;
  wash.drawImage(stage.canvas, 0, (portrait.height - strip) / 2, portrait.width, strip, 0, 0, 12, 12);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(wash.canvas, 0, 0, width, height);
  const w = (portrait.width * height) / portrait.height;
  ctx.drawImage(stage.canvas, (width - w) / 2, 0, w, height);
  ctx.translate(width / 2, height / 2);
  ctx.scale(height / portrait.height, height / portrait.height);
  ctx.translate(-portrait.width / 2, -portrait.height / 2);
  drawText(ctx);
  ctx.restore();
}
