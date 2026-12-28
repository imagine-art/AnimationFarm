// The scenes of a film and the things in them.
// Every thing keeps its name (id) through the whole film. A scene says only what changes. The rest stays where it is.
import { clamp, lerp } from '/core/runtime/motion.js';
import { cards, inOut, outCubic } from '/lib/film.js';

// Out: the scenes with their times and their captions. A scene ends where the next one starts, so nothing stops in between
export function planScenes(film, timing, most = film.most_words ?? 8) {
  const scenes = film.scenes.map((scene, i) => {
    const time = timing.scenes[i];
    const end = timing.scenes[i + 1]?.start ?? timing.duration;
    return { ...scene, ...time, end, spoken: time.end, cards: cards({ words: time.words }, end, most) };
  });
  // At the end the last words stay
  const last = scenes.at(-1).cards.at(-1);
  if (last) last.end = timing.duration + 1;
  return scenes;
}

const mix = (a, b, p) => (typeof a === 'number' && typeof b === 'number' ? lerp(a, b, p) : p > 0 ? b : a);

// In: the scenes and the first values of every shape   Out: a function that gives all things at one moment
export function planThings(scenes, SHAPES) {
  const things = new Map();
  scenes.forEach((scene, i) => {
    const said = new Map((scene.draw ?? []).map((d) => [d.id, d]));
    for (const id of new Set([...things.keys(), ...said.keys()])) {
      const before = things.get(id)?.at(-1);
      const now = said.get(id);
      const hidden = scene.clear === true || scene.hide?.includes(id);
      if (!before) {
        if (!SHAPES[now.shape]) throw new Error(`Scene ${i + 1}: there is no shape "${now.shape}" for "${id}"`);
        const first = { ...SHAPES[now.shape].start, ...now };
        things.set(id, [{ scene: i, from: { ...first, draw: 0, alpha: 0, ...now.from }, to: { draw: 1, alpha: 1, ...first } }]);
      } else {
        const { wait, over, even, from, ...rest } = before.to;
        // A scene that names a hidden thing shows it again
        const back = now && before.gone ? { alpha: 1 } : {};
        const gone = !now && (hidden || before.gone);
        things.get(id).push({ scene: i, gone, from: { ...rest, ...now?.from }, to: { ...rest, ...back, ...now, ...(hidden && !now ? { alpha: 0 } : {}) } });
      }
    }
  });

  return function at(t) {
    const index = Math.max(
      0,
      scenes.findLastIndex((scene) => t >= scene.start),
    );
    const seen = [];
    for (const [id, steps] of things) {
      const step = steps.find((s) => s.scene === index);
      if (!step) continue;
      const scene = scenes[index];
      const wait = step.to.wait ?? 0;
      // A change takes as long as the sentence, or the seconds it was given in "over"
      const long = step.to.over ?? Math.max(0.8, scene.spoken - scene.start - wait);
      const u = (t - scene.start - wait) / long;
      const p = step.to.even ? clamp(u) : inOut(u);
      const state = { id };
      for (const key of new Set([...Object.keys(step.from), ...Object.keys(step.to)]))
        state[key] = mix(step.from[key] ?? step.to[key], step.to[key] ?? step.from[key], key === 'alpha' ? outCubic((t - scene.start - wait) / 0.5) : p);
      state.age = t - scenes[steps[0].scene].start - (steps[0].to.wait ?? 0);
      if (state.alpha > 0.002) seen.push(state);
    }
    return { index, scene: scenes[index], card: scenes[index].cards.findLast((c) => t >= c.start - 0.06), things: seen };
  };
}

// The moments that make a sound: the first thing of a scene, or every thing that names its own sound
export function planSounds(scenes, usual) {
  return scenes.flatMap((scene) =>
    (scene.draw ?? []).flatMap((d, k) => (d.sound === false || (!d.sound && k) ? [] : [{ t: scene.start + (d.wait ?? 0), sfx: d.sound ?? usual, gain: 0.55 }])),
  );
}
