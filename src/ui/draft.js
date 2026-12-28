// Keep the active reel in this browser. Opening somebody else's link never replaces it.
import * as reel from '../conductor.js';
import { $ } from './page.js';

const uploadUses = (board) =>
  board.scenes.flatMap((scene, index) =>
    scene.props.flatMap(({ icon }, slot) =>
      typeof icon === 'string' && icon.startsWith('own-') ? [[index, slot, icon]] : [],
    ),
  );

export async function startDraft({ box, music, voice, captions, resume }) {
  const note = $('#draft-note');
  const guest = () => document.body.classList.contains('guest') || location.hash.startsWith('#r=');
  const work = resume && (await reel.draft());
  // Firefox may have already filled the same words before IndexedDB opens. Restore their settings too.
  if (work && !guest() && (!box.script || box.script === work.script)) {
    const media = work.media && typeof work.media === 'object' ? work.media : {};
    let picturesRestored = false;
    for (const picture of Array.isArray(media.pictures) ? media.pictures : []) {
      try {
        if (typeof picture.name === 'string' && picture.file instanceof Blob)
          await reel.restoreOwnPicture(picture.name, picture.file);
      } catch {
        // Keep the rest of the draft usable when one stored picture is unreadable.
      }
    }
    const uses = Array.isArray(media.pictureUses)
      ? media.pictureUses.filter(
          (use) =>
            Array.isArray(use) &&
            use.length === 3 &&
            Number.isInteger(use[0]) &&
            use[0] >= 0 &&
            [0, 1].includes(use[1]) &&
            typeof use[2] === 'string' &&
            /^own-[1-9]\d*$/.test(use[2]),
        )
      : [];
    picturesRestored = uses.length > 0 && uses.every(([, , name]) => Boolean(reel.ownPicture(name)));
    const board = reel.draftBoard(work);
    for (const [index, slot, name] of uses) {
      const scene = board.scenes[index];
      if (scene?.props[slot] && reel.ownPicture(name)) scene.props[slot] = { ...scene.props[slot], icon: name };
    }
    box.board = board;
    box.setScript(work.script, work.recording);
    if (work.asIs) box.asIs = true;
    if (work.look) box.pick(work.look, work.from);
    const musicFile =
      media.music instanceof Blob
        ? media.music
        : media.music instanceof ArrayBuffer
          ? new Blob([media.music], { type: media.musicType })
          : undefined;
    const musicRestored = Boolean(musicFile && (await music.restoreFile(musicFile, media.musicName)));
    music.restore(work.mood);
    if (work.captions !== undefined) captions.restore(work.captions);
    $('#endline').checked = work.endLine;
    voice.restore(work.recording || work.voice === 'own' ? '' : work.voice);
    const voiceRestored = Boolean(media.voice instanceof Blob && (await voice.restoreFile(media.voice)));
    const files = [
      work.pictures && !picturesRestored && 'pictures',
      (work.voice === 'own' || work.recording) && !voiceRestored && 'narration',
      work.mood === 'own' && !musicRestored && 'music',
    ].filter(Boolean);
    if (files.length) {
      note.textContent =
        'Draft restored. Choose your own ' + new Intl.ListFormat('en').format(files) + ' again to include them.';
      note.hidden = false;
    }
  }

  let timer;
  let revision = 0;
  let savedMedia;
  let dirty = false;
  let hadScript = Boolean(box.script);
  let completed = false;
  let ignoreFirstDoneChange = false;
  async function save() {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    const mine = ++revision;
    if (!box.script) {
      if (hadScript) reel.keepDraft(null);
      hadScript = false;
      note.hidden = true;
      return;
    }
    hadScript = true;
    const board = box.board;
    const work = {
      script: box.script,
      look: box.look,
      mood: completed && music.mood === 'own' ? 'auto' : music.mood,
      voice: completed && voice.picked === 'own' ? '' : voice.picked,
      from: box.from,
      asIs: box.asIs,
      captions: captions.picked,
      endLine: $('#endline').checked,
      recording: box.filming ? (box.clips?.map(({ audio }) => audio.duration) ?? box.recording) : undefined,
      pictures: !completed && reel.hasUploads(board),
      swaps: reel.swapsOf(box.script, board),
      cuts: board.legacyScript === box.script ? undefined : 2,
    };
    const uses = uploadUses(board);
    const names = [...new Set(uses.map(([, , name]) => name))];
    const media = completed
      ? null
      : {
          pictureUses: uses,
          pictures: names.flatMap((name) => {
            const file = reel.ownPictureFile(name);
            return file ? [{ name, file }] : [];
          }),
          voice: voice.draftFile(),
          music: music.draftFile(),
          musicName: music.draftName(),
          musicType: music.draftType(),
        };
    if (mine !== revision) return;
    const unchanged =
      !completed &&
      savedMedia &&
      JSON.stringify(savedMedia.pictureUses) === JSON.stringify(media.pictureUses) &&
      savedMedia.pictures.length === media.pictures.length &&
      savedMedia.pictures.every(
        (picture, index) => picture.name === media.pictures[index].name && picture.file === media.pictures[index].file,
      ) &&
      savedMedia.voice === media.voice &&
      savedMedia.music === media.music &&
      savedMedia.musicName === media.musicName &&
      savedMedia.musicType === media.musicType;
    const saved = await reel.keepDraft(work, completed ? null : unchanged ? undefined : media);
    if (mine !== revision) return;
    if (saved) savedMedia = media;
    if (saved) return;
    const needsMedia = media.pictures.length || media.voice || media.music;
    if (needsMedia) {
      note.textContent =
        'Draft settings are saved for this tab, but browser storage could not keep your uploaded media. Choose the files again before closing.';
      note.hidden = false;
    }
  }
  let look = box.look;
  let source = box.from?.id;
  function changed(event) {
    if (completed && document.body.dataset.state === 'done') {
      if (ignoreFirstDoneChange) ignoreFirstDoneChange = false;
      else completed = false;
    }
    if (guest()) return;
    revision++;
    if (event?.type === 'stylechosen') {
      if (look === box.look && source === box.from?.id) return;
      look = box.look;
      source = box.from?.id;
    }
    dirty = true;
    clearTimeout(timer);
    if (box.script && ['musicchanged', 'voiceopened'].includes(event?.type)) save();
    else if (box.script) timer = setTimeout(save, 500);
    else save();
  }
  for (const type of ['draftchange', 'stylechosen', 'musicchanged', 'voiceopened'])
    document.addEventListener(type, changed);
  document.addEventListener('reelscreen', () => {
    const done = document.body.dataset.state === 'done';
    if (done === completed) return;
    completed = done;
    ignoreFirstDoneChange = done;
    if (!guest() && box.script) {
      dirty = true;
      save();
    }
  });
  $('#script').addEventListener('input', changed);
  document.addEventListener('visibilitychange', () => document.hidden && save());
  addEventListener('pagehide', save);
  // A pasted link in this tab can replace the words before the save timer fires. Save before openLink runs.
  addEventListener('hashchange', save);
  if (!resume && box.script) changed();
}
