// What a line says about its scene: { mood, act, place, asks }. The first three are undefined when no word tells.
// asks is true for a question.
import { listOf, tokensOf } from './lists.js';
import { phrasesIn } from './phrases.js';

const ANGRY = /\b(angry|furious|rage|outraged)\b/i,
  NEG =
    /\b(fail(s|ed|ing|ure|ures)?|lost|never|worse|worst|hard|tired|sleepy|sad|broken?|crash(es|ed|ing)?|dead|wrong|problems?|debts?|ouch|alone|hurts?|pain|painful|dies?|died|dying|loses?|losing)\b/i,
  WOW = /\b(suddenly|secret|shock|wow|million|billion|huge|insane|crazy|actually|surprising|smashed|shattered)\b|!/i,
  POS = /\b(win|won|great|best|love|happy|finally|success|easy|better|works|free|grow|smart)\b/i;
const PUSH = /\b(push(es|ed|ing)?|shove[sd]?|throw(s|ing)?|threw|knock(s|ed|ing)?)\b/i,
  WALK = /\b(walk(s|ed|ing)?|march(es|ed|ing)?|stroll(s|ed|ing)?)\b/i;
const NIGHT = /\b(night|sleep|dark|moon|moonlight|star|stars)\b/i,
  CITY = /\b(city|street|office|building)\b/i,
  ROOM = /\b(home|room|desk|bed|kitchen|coffee|brain|work)\b/i;

// The first one that is in the line wins.
const first = (line, choices) => Object.keys(choices).find((name) => choices[name].test(line));
const english = (line) => ({
  mood: first(line, { angry: ANGRY, sad: NEG, surprised: WOW, happy: POS }),
  act: first(line, { push: PUSH, walk: WALK }),
  place: first(line, { night: NIGHT, city: CITY, room: ROOM }),
  asks: line.endsWith('?'),
});

export function signsOf(line, language) {
  if (language === 'en') return english(line);
  const { formsOf, moods, acts, places } = listOf(language);
  const words = tokensOf(line);
  const first = (table, order) => {
    const found = new Set(
      [...phrasesIn({ words, formsOf, lookup: (phrase) => table.get(phrase.join(' ')) })].map(({ means }) => means),
    );
    return order.find((name) => found.has(name));
  };
  const mood = first(moods, ['angry', 'sad', 'surprised', 'happy']);
  return {
    // An exclamation mark means the same in every language.
    mood: (!mood || mood === 'happy') && /[!！]/.test(line) ? 'surprised' : mood,
    act: first(acts, ['push', 'walk']),
    place: first(places, ['night', 'city', 'room']),
    asks: /[?؟]$/.test(line),
  };
}
