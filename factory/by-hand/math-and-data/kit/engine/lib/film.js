// What every style of this kit shares: it loads the project, the fonts and the times, and draws the captions.
import { ExplainerStage } from '/core/runtime/stage.js';
import { clamp, lerp } from '/core/runtime/motion.js';

export const outCubic = (x) => 1 - (1 - clamp(x)) ** 3;
export const outExpo = (x) => (x >= 1 ? 1 : 1 - 2 ** (-10 * clamp(x)));
export const inOut = (x) => ((x = clamp(x)) < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

// In: the fonts as [family, file, weight, style]   Out: the project, when its fonts are ready to draw
export async function openProject(fonts = []) {
  const name = new URLSearchParams(location.search).get('project');
  const read = async (file) => {
    const answer = await fetch(`/projects/${name}/${file}`);
    if (!answer.ok) throw new Error(`${file} is missing in the project`);
    return answer.json();
  };
  const film = await read('film.json');
  const timing = await read('timing.json');
  await Promise.all(
    fonts.map(async ([family, file, weight = '400', style = 'normal']) => {
      const face = new FontFace(family, `url(/fonts/${file})`, { weight, style });
      document.fonts.add(await face.load());
    }),
  );
  return { film, timing, read, folder: `/projects/${name}` };
}

export function openStage(film, timing, options = {}) {
  return new ExplainerStage({ id: film.style, title: film.title, duration: timing.duration, fps: 30, aspect: '9:16', ...options });
}

// Splits the words of a scene into cards: never more than `most` words, and a new card after every sentence.
// Two short sentences that fit together share one card, each on its own line
export function cards(scene, end, most = 8) {
  const made = [];
  let card = [];
  const close = () => {
    if (card.length) made.push(card);
    card = [];
  };
  scene.words.forEach((word, i) => {
    card.push(word);
    const left = scene.words.length - i - 1;
    if (/[.!?…]["”’]?$/.test(word.text)) close();
    else if (/[,;:]$/.test(word.text) && card.length >= 4 && left >= 3) close();
    else if (card.length >= most && left >= 2) close();
  });
  close();
  const stops = (c) => /[.!?…]["”’]?$/.test(c.at(-1).text);
  for (let i = 0; i + 1 < made.length;)
    if (stops(made[i]) && stops(made[i + 1]) && made[i].length <= 5 && made[i + 1].length <= 5 && made[i].length + made[i + 1].length <= most)
      made.splice(i, 2, [...made[i], ...made[i + 1]]);
    else i++;
  return made.map((words, i) => ({ words, start: words[0].start, end: made[i + 1]?.[0].start ?? end }));
}

// Lines that are close to the same length read better than one long and one short
export function breakLines(ctx, words, font, width, space) {
  ctx.font = font;
  const wide = words.map((w) => ctx.measureText(w.text).width);
  const lengthOf = (a, b) => wide.slice(a, b).reduce((x, y) => x + y, 0) + space * (b - a - 1);
  const two = words.slice(0, -1).some((w) => /[.!?…]$/.test(w.text)) && words.length > 4;
  // One word cannot be cut in two. When it is too wide, the letters get smaller
  if (words.length < 2 || (!two && lengthOf(0, words.length) <= width)) return [{ from: 0, to: words.length, width: lengthOf(0, words.length) }];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const [a, b] = [lengthOf(0, i), lengthOf(i, words.length)];
    // A key phrase stays on one line when it can
    const torn = words[i - 1].key && words[i].key ? 160 : 0;
    const stop = /[.!?…]$/.test(words[i - 1].text) ? -200 : 0;
    const cost = Math.max(a, b) + torn + stop + Math.max(0, a - width, b - width) * 9;
    if (!best || cost < best.cost)
      best = {
        cost,
        lines: [
          { from: 0, to: i, width: a },
          { from: i, to: words.length, width: b },
        ],
      };
  }
  return best.lines;
}

// One card of words. Each word arrives when it is said.
// kind: "glow" (key words in a second colour that shines), "block" (key words on a gold block), "select" (key words in a blue selection box)
export function drawCaption(stage, t, card, look) {
  const { ctx } = stage;
  const { y, width = 900, family, weight = 500, keyWeight = weight, keyStyle = 'normal', ink, key, kind = 'glow', align = 'center', leading = 1.24 } = look;
  let { size } = look;
  const fontOf = (w) => `${w.key ? keyStyle : 'normal'} ${w.key ? keyWeight : weight} ${size}px ${family}`;
  let space;
  let lines;
  for (;;) {
    space = size * 0.27;
    lines = breakLines(ctx, card.words, `${weight} ${size}px ${family}`, width, space);
    if (Math.max(...lines.map((l) => l.width)) <= width || size < 40) break;
    size -= 4;
  }
  const gone = clamp((card.end - t) / 0.12);
  const middle = stage.W / 2;
  lines.forEach((line, n) => {
    const row = card.words.slice(line.from, line.to);
    const wide = row.map((w) => {
      ctx.font = fontOf(w);
      return ctx.measureText(w.text).width;
    });
    // A box needs air on both sides
    const air = row.map((w, i) => (kind !== 'glow' && i && Boolean(w.key) !== Boolean(row[i - 1].key) ? size * 0.15 : 0));
    const total = wide.reduce((a, b) => a + b, 0) + space * (row.length - 1) + air.reduce((a, b) => a + b, 0);
    let x = align === 'center' ? middle - total / 2 : (look.x ?? 90);
    const base = y + (n - (align === 'center' && look.anchor === 'middle' ? (lines.length - 1) / 2 : 0)) * size * leading;
    const places = row.map((_, i) => {
      x += air[i];
      const at = x;
      x += wide[i] + space;
      return at;
    });
    // The box lies behind the whole phrase, so it is drawn before the words
    if (kind !== 'glow') {
      for (let i = 0; i < row.length; i++) {
        if (!row[i].key || row[i - 1]?.key) continue;
        let j = i;
        while (row[j + 1]?.key) j++;
        const open = outExpo((t - row[i].start + 0.05) / 0.35);
        if (open <= 0) continue;
        const pad = size * 0.16;
        const [a, b] = [places[i] - pad, places[j] + wide[j] + pad];
        ctx.save();
        ctx.globalAlpha = gone;
        ctx.fillStyle = look.box;
        const w = (b - a) * open;
        ctx.beginPath();
        ctx.roundRect(a, base - size * 0.86, w, size * 1.14, kind === 'block' ? 10 : 0);
        ctx.fill();
        if (kind === 'select') {
          ctx.strokeStyle = look.boxEdge;
          ctx.lineWidth = 5;
          ctx.stroke();
          for (const [cx, cy] of [
            [a, base - size * 0.86],
            [a + w, base + size * 0.28],
          ]) {
            ctx.beginPath();
            ctx.arc(cx, cy, 12, 0, Math.PI * 2);
            ctx.fillStyle = look.boxEdge;
            ctx.fill();
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#FFFFFF';
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
    row.forEach((word, i) => {
      const p = outCubic((t - word.start + 0.06) / 0.2);
      if (p <= 0) return;
      stage.drawText(word.text, places[i], base + lerp(size * 0.16, 0, p), {
        size,
        family,
        weight: word.key ? keyWeight : weight,
        style: word.key ? keyStyle : 'normal',
        color: word.key ? key : ink,
        alpha: p * gone,
        shadowBlur: look.shine ? (word.key ? look.shine * 1.5 : look.shine) : 0,
        shadowColor: word.key ? (look.keyShine ?? key) : (look.inkShine ?? 'rgba(255,255,255,.35)'),
        role: 'caption',
      });
    });
  });
}

// The page has to say what went wrong. make.mjs prints it
export function report(error) {
  console.error(error);
  window.FAILED = String(error.message ?? error);
  setTimeout(() => {
    throw error;
  });
}
