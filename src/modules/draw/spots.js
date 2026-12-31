// Where things stand in a scene. The flat looks and the 3D looks share this.
const SIDES = { left: -1, center: 0, right: 1 };
export const sideOf = (at) => SIDES[at] ?? 0;

// One { side, level } for each picture. side: -1, 0 or 1. level: 'air' beside the head, 'ground', or 'top' above the head.
// A picture never stands on the character's side or in the spot of another picture, whatever the storyboard says.
export function spotsOf(scene) {
  const hero = sideOf(scene.actors[0]?.at);
  const taken = [];
  for (const { at } of scene.props) {
    const top = at === 'top' || (at === 'center' && !hero);
    const level = at === 'ground' ? 'ground' : 'air';
    const side = -hero || sideOf(at) || (scene.props.filter((p) => p.at === 'ground').length > 1 ? -1 : 1);
    const wanted = [
      ...(top ? [[0, 'top']] : []),
      [side, level],
      [hero ? side : -side, hero ? (level === 'air' ? 'ground' : 'air') : level],
    ];
    const free = wanted.find(([s, l]) => !taken.some((t) => t.side === s && t.level === l));
    taken.push({ side: free[0], level: free[1] });
  }
  return taken;
}

// How near the camera is: 'wide', 'middle', 'near' or 'close'.
export function frameOf(scene) {
  if (spotsOf(scene).some((s) => s.level === 'top')) return 'wide';
  if (scene.actors[0]?.emotion === 'surprised' && scene.props.length < 2) return 'close';
  return scene.props.length ? 'middle' : 'near';
}

// A picture comes in on its word. Speed up the entrance when there is little time before the next shot.
export function ageOf(scene, slot, local) {
  const at = scene.props[slot].start ?? 0.25 + slot * 0.35;
  return (local - at) * Math.max(1, 1.25 / Math.max(0.2, scene.dur - at));
}
// The scene before this one, when the same person is in it. In a conversation somebody else may have been there, and
// then nobody walks over from that place.
export function beforeOf({ scenes }, i) {
  const before = scenes[i - 1];
  return before && before.speaker === scenes[i].speaker ? before : undefined;
}
