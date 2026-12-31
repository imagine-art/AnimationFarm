// The scenes of a reel as pictures to swipe through, for a post with several pictures.
import { pdfOf } from './pdf.js';
import { moment } from './storyboard.js';
import { zipOf } from './zip.js';

// top: where the slide is cut out of the frame. The words and the feet of the characters stay inside.
export const SHAPES = { post: { top: 170, height: 1350 }, full: { top: 0, height: 1920 } };
const QUALITY = 0.92;

// scenes: the numbers of the scenes to show. drawFrame draws one moment of the reel, and drawWords writes over it.
// Answers a list of JPEG files. onSlide gets each one as soon as it is ready.
export async function slides({ board, scenes, shape, width, height, drawFrame, drawWords, signal, onSlide }) {
  const canvas = (tall) => Object.assign(document.createElement('canvas'), { width, height: tall });
  const frame = canvas(height).getContext('2d', { alpha: false });
  const cut = SHAPES[shape];
  const slide = canvas(cut.height).getContext('2d', { alpha: false });
  const made = [];
  for (const [i, number] of scenes.entries()) {
    signal.throwIfAborted();
    const scene = board.scenes[number];
    await drawFrame(frame, moment(scene, Math.min(scene.start + scene.dur, board.duration)));
    drawWords(frame, { scene, number: i + 1, of: scenes.length });
    slide.drawImage(frame.canvas, 0, -cut.top);
    const blob = await new Promise((done) => slide.canvas.toBlob(done, 'image/jpeg', QUALITY));
    signal.throwIfAborted();
    if (!blob?.size) throw new Error('Could not make a slide.');
    made.push(blob);
    onSlide(blob, number);
    await new Promise((done) => setTimeout(done, 0)); // so that the page can answer a click in between
  }
  return made;
}

export const slideName = (name, i) => `${name}-${String(i + 1).padStart(2, '0')}.jpg`;
export const slidesZip = (pictures, name) => zipOf(pictures.map((blob, i) => ({ name: slideName(name, i), blob })));
export const slidesPdf = (pictures, { shape, title }) =>
  pdfOf({ pictures, width: 1080, height: SHAPES[shape].height, title });
