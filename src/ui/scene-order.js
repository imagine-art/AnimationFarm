export async function editScene({ index, action, board, box, voice, say, make, makeBoard, focus }) {
  const plain = (text) => text.replace(/\s/g, '');
  if (plain(box.script) !== plain(board.scenes.map((s) => s.line).join('')))
    return say('The preview leaves out some words. Edit the full script first.');
  const ordered = [...board.scenes];
  if (action === 'Delete') {
    if (ordered.length === 1 || !confirm('Delete this scene and its pictures?')) return;
    ordered.splice(index, 1);
  } else if (action === 'Duplicate') {
    ordered.splice(index + 1, 0, structuredClone(ordered[index]));
  } else {
    const to = index + (action === 'Move up' ? -1 : 1);
    if (to < 0 || to >= ordered.length) return;
    ordered.splice(to, 0, ordered.splice(index, 1)[0]);
  }
  const script = ordered.map((scene) => scene.line).join('\n');
  const next = makeBoard(script, { scenes: ordered }).board;
  if (next.scenes.length !== ordered.length || next.scenes.some((s, i) => s.line !== ordered[i].line))
    return say('This edit would cut or combine scenes. Shorten the script first.');
  if (voice.chosen?.kind === 'own') {
    if (!confirm('This changes the timing. Switch to no voice for this edit? Your recording stays in the voice menu.'))
      return;
    voice.detachRecording();
  }
  box.board = next;
  box.setScript(script);
  box.asIs = true;
  await make({});
  focus(Math.min(index, ordered.length - 1));
}
