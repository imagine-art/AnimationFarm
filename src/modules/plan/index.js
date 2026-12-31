// Job: turn a script into scenes, with word matching only. No AI and no network.
// planScenes      In: { script, vocabulary: { coffee: ['drink', ...] } }, or { lines, vocabulary } when it is already cut
//                 Out: { version, title, scenes: [{ line, setting, actors, props }] }   no timing yet
//                 With speakers: ['Anna', 'Ben'] and owners: [0, 1, ...] for the lines, the storyboard has the same speakers
//                 and each scene a speaker, 0 or 1. The first one stands on the left and the other one on the right
// linesOf, fitLines        a script to lines, and lines to at most 40. fitTurns does the same for a conversation
// speakersOf, conversationOf   the two people in a script, and who says which line. See speakers.js
// putPicture, carryPictures   changing a picture, and keeping it when other words change
// checkBoard               makes sure that a storyboard from outside is safe to draw
import { choosePictures } from './choose.js';
import { fitLines, linesOf } from './lines.js';
import { arrange, sideFor } from './pictures-in-scene.js';
export { checkBoard, LIMITS } from './check.js';
export { fitLines, linesOf };
export { fitTurns } from './lines.js';
export { conversationOf, saidIn, speakersOf } from './speakers.js';
export { carryPictures, cuePictures, putPicture } from './pictures-in-scene.js';

const POS = /\b(win|won|great|best|love|happy|finally|success|easy|better|works|free|grow|smart)\b/i,
  NEG =
    /\b(fail(s|ed|ing|ure|ures)?|lost|never|worse|worst|hard|tired|sleepy|sad|broken?|crash(es|ed|ing)?|dead|wrong|problems?|debts?|ouch|alone|hurts?|pain|painful|dies?|died|dying|loses?|losing)\b/i,
  WOW = /\b(suddenly|secret|shock|wow|million|billion|huge|insane|crazy|actually|surprising|smashed|shattered)\b|!/i;
const ANGRY = /\b(angry|furious|rage|outraged)\b/i;
const PUSH = /\b(push(es|ed|ing)?|shove[sd]?|throw(s|ing)?|threw|knock(s|ed|ing)?)\b/i;
const WALK = /\b(walk(s|ed|ing)?|march(es|ed|ing)?|stroll(s|ed|ing)?)\b/i;

function reaction(line, last) {
  if (ANGRY.test(line)) return 'angry';
  if (NEG.test(line)) return 'sad';
  if (WOW.test(line)) return 'surprised';
  return POS.test(line) || last ? 'happy' : 'neutral';
}

function gesture(line, i, last, props, emotion) {
  if (line.endsWith('?')) return i ? 'shrug' : 'think';
  if (emotion === 'sad') return 'tired';
  if (PUSH.test(line)) return 'push';
  if (WALK.test(line)) return 'walk';
  if (emotion === 'surprised') return 'shrug';
  if (last && emotion === 'happy') return 'celebrate';
  if (!props.length || props[0].at === 'top') return 'present';
  return ['point', 'present', 'think'][i % 3];
}

const SEATS = ['left', 'right']; // of the two people in a conversation

export function planScenes({ script, lines = fitLines(linesOf(script).slice(0, 40)), speakers, owners, vocabulary }) {
  return {
    version: 1,
    title: lines[0].slice(0, 60),
    ...(speakers && { speakers }),
    scenes: lines.map((line, i) => {
      const hits = choosePictures({ line, vocabulary });
      const last = i === lines.length - 1;
      const emotion = reaction(line, last);
      const side = speakers ? SEATS[owners[i]] : sideFor(i + lines[0].length);
      const { at, props } = arrange({ icons: hits.map((hit) => hit.icon), index: i, at: side });
      const pose = gesture(line, i, last, props, emotion);
      const setting = /\b(night|sleep|dark|moon|moonlight|star|stars)\b/i.test(line)
        ? 'night'
        : /\b(city|street|office|building)\b/i.test(line)
          ? 'city'
          : /\b(home|room|desk|bed|kitchen|coffee|brain|work)\b/i.test(line)
            ? 'room'
            : 'outside';
      return {
        line,
        ...(speakers && { speaker: owners[i] }),
        setting,
        actors: [{ id: 'hero', pose, emotion, at }],
        props: props.map((p, n) => ({ ...p, word: hits[n].word })),
      };
    }),
  };
}
