// Whether a voice can read these words. The built-in voice knows English only, so it needs Latin letters.
// In a conversation both voices have to.
export function canRead({ text, voice }) {
  if (voice.partner && !canRead({ text, voice: voice.partner })) return false;
  if (voice.kind !== 'builtin') return true;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return latin >= letters * 0.7;
}
