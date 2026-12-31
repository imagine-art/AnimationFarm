// Encode an already-rendered AudioBuffer without changing the rendering or touching the source.
export function audioWav(audio) {
  const channels = audio.numberOfChannels;
  const rate = audio.sampleRate;
  const frames = audio.length;
  const block = 2 * channels;
  const size = frames * block;
  const view = new DataView(new ArrayBuffer(44 + size));
  const tag = (offset, name) => {
    for (let i = 0; i < name.length; i++) view.setUint8(offset + i, name.charCodeAt(i));
  };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * block, true);
  view.setUint16(32, block, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, size, true);
  const data = Array.from({ length: channels }, (_, c) => audio.getChannelData(c));
  let peak = 1;
  for (const samples of data)
    for (const value of samples) if (Number.isFinite(value)) peak = Math.max(peak, Math.abs(value));
  for (let frame = 0; frame < frames; frame++) {
    for (let c = 0; c < channels; c++) {
      const value = data[c][frame];
      view.setInt16(44 + frame * block + c * 2, Number.isFinite(value) ? Math.round((value / peak) * 32767) : 0, true);
    }
  }
  return new Blob([view], { type: 'audio/wav' });
}
