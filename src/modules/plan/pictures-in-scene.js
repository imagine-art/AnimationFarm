// Where the pictures and the character stand, and what happens to them when the person changes something.
const SIDES = ['left', 'right', 'center'];
const other = { left: 'right', right: 'left' };

// The character changes its side in every scene, so two neighbours never look the same.
export const sideFor = (turn) => SIDES[turn % 3];

// Each list has two ways to show the pictures. The third scene from now uses the other one.
const AIR = ['pop', 'float', 'slide'];
const GROUND = ['drop', 'grow', 'slide'];
const picture = (at, size, motions) => ({ at, size, motions });
const LAYOUTS = {
  // beside one or two pictures
  side: [
    [[picture('beside', 'l', AIR)], [picture('ground', 'l', GROUND)]],
    [
      [picture('beside', 'm', AIR), picture('ground', 'm', GROUND)],
      [picture('ground', 'm', GROUND), picture('beside', 'l', AIR)],
    ],
  ],
  // between two pictures, or under one
  center: [
    [[picture('top', 'm', ['pop', 'float'])], [picture('top', 'm', ['pop', 'float'])]],
    [
      [picture('left', 'm', AIR), picture('right', 'm', AIR)],
      [picture('ground', 'm', GROUND), picture('ground', 'm', GROUND)],
    ],
  ],
};

export function arrange({ icons, index, at = sideFor(index) }) {
  if (!icons.length) return { at, props: [] };
  const layouts = LAYOUTS[at === 'center' ? 'center' : 'side'][icons.length - 1];
  return {
    at,
    props: layouts[Math.floor(index / 3) % 2].map((spot, n) => ({
      icon: icons[n],
      at: spot.at === 'beside' ? other[at] : spot.at,
      size: spot.size,
      motion: spot.motions[(index + n) % spot.motions.length],
    })),
  };
}

// The same character in the same place, with these pictures around it.
const withPictures = (scene, icons, index) => ({
  ...scene,
  props: arrange({ icons, index, at: scene.actors[0].at }).props.map((p, n) =>
    scene.props[n]?.word == null ? p : { ...p, word: scene.props[n].word },
  ),
});

// Swaps one picture, or adds it. When one is added, the pictures move so that nothing covers the character.
// With `clip`, the person's own clip plays in place of the drawing, or with clip null the scene draws its pictures again.
export function putPicture({ scene, index, slot, icon, clip }) {
  if (clip !== undefined) return putClip(scene, clip);
  const icons = scene.props.map((p) => p.icon);
  if (slot === 1 && icon === null) return withPictures(scene, icons.slice(0, 1), index);
  if (slot < icons.length)
    return { ...scene, props: scene.props.map((p, n) => (n === slot ? { ...p, icon } : { ...p })) };
  return withPictures(scene, [...icons, icon].slice(0, 2), index);
}

// Scenes whose words stayed the same keep the pictures they had, in the places of their new scene.
export function carryPictures({ oldScenes, newScenes }) {
  const had = new Map();
  for (const s of oldScenes) had.set(s.line, [...(had.get(s.line) ?? []), s]);
  return newScenes.map((scene, index) => {
    const old = had.get(scene.line)?.shift();
    if (!old) return scene;
    const kept = withPictures(
      scene,
      old.props.map((p) => p.icon),
      index,
    );
    return old.clip ? { ...kept, clip: old.clip } : kept; // the person's own clip stays with its line too
  });
}

// Times are relative to the scene. Leave a little space for both pictures to arrive before the next cut.
export function cuePictures({ props, words, dur }) {
  const gap = Math.min(0.16, dur / 4);
  let earliest = 0;
  return props.map((p, i) => {
    const latest = dur - Math.min(0.4, dur / 2) - gap * (props.length - 1 - i);
    const cue = words[p.word]?.start ?? 0.25 + i * 0.35;
    const start = Math.max(earliest, Math.min(cue, latest));
    earliest = start + gap;
    return { ...p, start };
  });
}

function putClip(scene, name) {
  const { clip, ...rest } = scene;
  return name ? { ...rest, clip: name } : rest;
}
