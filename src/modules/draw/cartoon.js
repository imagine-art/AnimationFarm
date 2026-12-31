// The Cartoon look: our own character in our own places.
import { drawCharacter } from './cartoon-character.js';
import { stageAt } from './cartoon-poses.js';
export { drawPlace as cartoonBg } from './cartoon-places.js';

export function cartoonActor(ctx, actor, { ground, t, talk, speaker, ...move }) {
  drawCharacter(ctx, { ...stageAt(actor.pose, { t, ...move }), ground, emotion: actor.emotion, t, talk, speaker });
}
