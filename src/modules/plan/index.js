// Job: turn a script into scenes, with word matching only. No AI and no network.
// planScenes      In: { script, vocabulary: { coffee: ['drink', ...] } }, or { lines, vocabulary } when it is already cut
//                 Out: { version, title, scenes: [{ line, setting, actors, props }] }   no timing yet
//                 english: true reads the script with the English words, whatever language it is in
// loadWords       In: a script   Out: a promise while the words of its language are on their way. Wait for it before planScenes
// languageOf      In: a script   Out: 'en', 'es', ... or 'other'. See language.js
// picturesFor     In: a word in a language that was loaded   Out: the names of its pictures
// linesOf, fitLines        a script to lines, and lines to at most 40
// putPicture, carryPictures   changing a picture, and keeping it when other words change
// checkBoard               makes sure that a storyboard from outside is safe to draw
import { choosePictures } from './choose.js';
import { languageOf } from './language.js';
import { fitLines, linesOf } from './lines.js';
import { listOf } from './lists.js';
import { arrange, sideFor } from './pictures-in-scene.js';
import { signsOf } from './signs.js';
export { checkBoard, LIMITS } from './check.js';
export { fitLines, languageOf, linesOf };
export { loadWords, picturesFor } from './lists.js';
export { carryPictures, cuePictures, putPicture } from './pictures-in-scene.js';

function gesture({ asks, i, last, props, emotion, act }) {
  if (asks) return i ? 'shrug' : 'think';
  if (emotion === 'sad') return 'tired';
  if (act) return act;
  if (emotion === 'surprised') return 'shrug';
  if (last && emotion === 'happy') return 'celebrate';
  if (!props.length || props[0].at === 'top') return 'present';
  return ['point', 'present', 'think'][i % 3];
}

export function planScenes({ script, lines = fitLines(linesOf(script).slice(0, 40)), vocabulary, english }) {
  const language = english ? 'en' : languageOf(lines.join('\n'));
  const list = language === 'en' ? undefined : listOf(language);
  return {
    version: 1,
    title: lines[0].slice(0, 60),
    scenes: lines.map((line, i) => {
      const hits = choosePictures({ line, vocabulary, list });
      const last = i === lines.length - 1;
      const { mood, act, place, asks } = signsOf(line, language);
      const emotion = mood ?? (last ? 'happy' : 'neutral');
      const { at, props } = arrange({ icons: hits.map((hit) => hit.icon), index: i, at: sideFor(i + lines[0].length) });
      const pose = gesture({ asks, i, last, props, emotion, act });
      return {
        line,
        setting: place ?? 'outside',
        actors: [{ id: 'hero', pose, emotion, at }],
        props: props.map((p, n) => ({ ...p, word: hits[n].word })),
      };
    }),
  };
}
