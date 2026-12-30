// Cuts the silence before and after the words, and moves the times of the words and the mouth with it.
export function bounds(samples, rate) {
  const step = Math.round(rate * 0.02);
  const loud = (at) => {
    let power = 0;
    const end = Math.min(at + step, samples.length);
    for (let i = at; i < end; i++) power += samples[i] * samples[i];
    return power / (end - at) > 3e-5; // about -45 dBFS
  };
  let a = 0;
  let b = Math.ceil(samples.length / step) - 1;
  while (a < b && !loud(a * step)) a++;
  while (b > a && !loud(b * step)) b--;
  return [
    Math.max(0, a * step - Math.round(rate * 0.03)),
    Math.min(samples.length, (b + 1) * step + Math.round(rate * 0.06)),
  ];
}
export function trim({ audio, words, mouth = [] }) {
  const samples = audio.getChannelData(0);
  const [from, to] = bounds(samples, audio.sampleRate);
  if (to - from < 1) return { audio, words, mouth };
  const short = new AudioBuffer({ length: to - from, sampleRate: audio.sampleRate, numberOfChannels: 1 });
  short.copyToChannel(samples.subarray(from, to), 0);
  const shift = from / audio.sampleRate;
  const earlier = (part) => ({ ...part, start: Math.max(0, part.start - shift), end: part.end - shift });
  return { audio: short, words: words.map(earlier), mouth: mouth.map(earlier) };
}
