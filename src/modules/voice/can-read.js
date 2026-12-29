// Whether a voice can read these words. The built-in voice knows English only, so it needs an English script.
// english says whether the planner read the text as English. The conductor works it out; this module stays on its own.
export function canRead({ text, voice, english = true }) {
  if (voice.kind !== 'builtin') return true;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  if (latin < letters * 0.7) return false; // mostly another script, such as Cyrillic or Arabic
  return english; // Latin letters, but another language such as Spanish still reads wrong
}
