// A printable sheet has its own pictures and needs neither the editor nor a network connection.
const escapeText = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const stamp = (seconds) => new Date(Math.round(seconds * 1000)).toISOString().slice(14, 23);

// Pick a settled moment, allowing time for pictures that enter on a spoken word.
function moment(scene, end) {
  const length = end - scene.start;
  const entrance = Math.max(0, ...scene.props.map((p) => p.start ?? 0));
  return scene.start + Math.min(length * 0.98, Math.max(length * 0.75, entrance + 0.35));
}

function sheet(title, rows) {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>Storyboard · ${escapeText(title)}</title>
<style>
  body { margin: 2rem auto; padding: 0 1rem; max-width: 46rem; color: #18232c; font: 1rem/1.5 system-ui, sans-serif; }
  h1 { font-size: 1.6rem; line-height: 1.2; }
  h1, p { overflow-wrap: anywhere; }
  article { display: flex; gap: 1.25rem; padding: 1rem 0; border-top: 1px solid #bbc3cb; break-inside: avoid; }
  img { width: 25%; max-width: 9rem; height: auto; align-self: flex-start; }
  section { flex: 1; min-width: 0; }
  h2 { margin: 0; font-size: 1rem; font-variant-numeric: tabular-nums; }
  p { margin: .5rem 0 0; white-space: pre-wrap; }
  @media print {
    @page { margin: 14mm; }
    body { margin: 0; padding: 0; font-size: 11pt; }
    h1 { break-after: avoid; }
    article { padding: 4mm 0; }
    img { width: 32mm; }
  }
</style>
<main>
  <h1 dir="auto">${escapeText(title)}</h1>
  ${rows.join('\n  ')}
</main>
</html>`;
}

// The caller supplies the renderer. Keep just one frame and one thumbnail in memory at a time.
export async function storyboard({ board, width, height, drawFrame, signal, onProgress }) {
  const frame = document.createElement('canvas');
  frame.width = width;
  frame.height = height;
  const ctx = frame.getContext('2d', { alpha: false });
  const thumb = document.createElement('canvas');
  thumb.width = 360;
  thumb.height = Math.round((thumb.width * height) / width);
  const preview = thumb.getContext('2d', { alpha: false });
  const scenes = board.scenes.filter((scene) => scene.start < board.duration);
  const rows = [];
  for (const [i, scene] of scenes.entries()) {
    signal.throwIfAborted();
    const end = Math.min(scene.start + scene.dur, board.duration);
    await drawFrame(ctx, moment(scene, end));
    signal.throwIfAborted();
    preview.drawImage(frame, 0, 0, thumb.width, thumb.height);
    const picture = thumb.toDataURL('image/jpeg', 0.88);
    if (picture === 'data:,') throw new Error('Could not make a picture for the storyboard.');
    const who = board.speakers ? `<b>${escapeText(board.speakers[scene.speaker])}:</b> ` : '';
    rows.push(`<article>
    <img src="${picture}" alt="Scene ${i + 1}" width="${thumb.width}" height="${thumb.height}">
    <section><h2>Scene ${i + 1} · ${stamp(scene.start)} – ${stamp(end)}</h2>
    <p dir="auto">${who}${escapeText(scene.line)}</p></section>
  </article>`);
    onProgress((i + 1) / scenes.length);
    // Give the editor time to paint and handle a change of reel between pictures.
    await new Promise((done) => setTimeout(done, 0));
  }
  signal.throwIfAborted();
  return new Blob([sheet(board.title, rows)], { type: 'text/html;charset=utf-8' });
}
