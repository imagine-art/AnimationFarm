import * as reel from '../conductor.js';
import { LOOKS } from './box.js';
import { $ } from './page.js';
import { download } from './saving.js';
import { packProject, unpackProject } from './project-file.js';

export function startProject({ box, voice, music, captions }) {
  const save = $('#save-project'),
    picker = $('#project-file'),
    note = $('#project-note');
  $('#open-project').onclick = () => picker.click();
  save.onclick = async () => {
    const status = $('#download-status');
    if (box.filming) {
      status.textContent = 'Only illustrated reels can be saved as projects.';
      return;
    }
    const images = new Map();
    const scenes = box.board.scenes.map(({ line, props }) => ({
      line,
      icons: props.map(({ icon }) => {
        const own = reel.ownPicture(icon);
        if (own) images.set(icon, own);
        return icon;
      }),
    }));
    const narration = voice.chosen?.kind === 'own' ? voice.chosen : null;
    const track = music.chosen.track;
    const files = [...images.values()].map((p) => p.title);
    if (narration) files.push(narration.name);
    if (track) files.push(track.name);
    if (files.length && !confirm('Include these personal files in the project?\n' + files.join('\n'))) return;
    save.disabled = true;
    try {
      const blob = await packProject(
        {
          script: box.script,
          look: box.look,
          mood: music.mood,
          captions: captions.chosen,
          endLine: $('#endline').checked,
          voice: voice.projectId,
          scenes,
        },
        images,
        narration,
        track,
      );
      download(new File([blob], 'reel.afproject'));
      status.textContent = 'Project saved. Choose Open project in the editor to continue.';
    } catch {
      status.textContent = 'Could not save this project. Check its media and the 160 MB limit.';
    } finally {
      save.disabled = false;
    }
  };
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file || (box.script && !confirm('Replace the current draft with this project?'))) return;
    $('#open-project').disabled = true;
    try {
      const { work, images, narration, music: track } = await unpackProject(file, reel.hasPicture);
      if (!LOOKS.some((l) => l.id === work.look) || work.look === 'film') throw new Error();
      const names = new Map();
      for (const [id, picture] of images) names.set(id, await reel.addOwnPicture(picture));
      const scenes = work.scenes.map(({ line, icons }) => ({
        line,
        props: icons.map((icon) => ({ icon: names.get(icon) ?? icon })),
      }));
      const next = reel.makeBoard(work.script, { scenes }, narration?.audio).board;
      if (next.scenes.length !== scenes.length || next.scenes.some((s, i) => s.line !== scenes[i].line))
        throw new Error();
      await voice.loadProject(work.voice, narration);
      music.loadProject(work.mood, track);
      box.pick(work.look);
      box.board = next;
      box.setScript(work.script);
      box.asIs = true;
      captions.restore(work.captions);
      $('#endline').checked = work.endLine === true;
      document.dispatchEvent(new Event('draftchange'));
      note.textContent = 'Project opened. Choose Create video to preview it.';
    } catch {
      note.textContent = 'Could not open this project. Choose a complete AnimationFarm project file.';
    } finally {
      $('#open-project').disabled = false;
    }
  };
}
