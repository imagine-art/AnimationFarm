// Keeps what somebody was writing when they look around in the directory, and brings it back when they return.
import * as reel from '../conductor.js';

export function startDraft({ box, music, voice, resume }) {
  const work = resume && reel.draft();
  if (work) {
    box.setScript(work.script);
    if (work.look) box.pick(work.look, work.from);
    music.restore(work.mood);
    voice.restore(work.voice);
  }
  addEventListener('pagehide', () => {
    if (document.body.classList.contains('guest')) return; // somebody else's reel
    reel.keepDraft({ script: box.script, look: box.look, mood: music.mood, voice: voice.picked, from: box.from });
  });
}
