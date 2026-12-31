// Use the development server for access to the drawing API, without adding any test hooks to the app.
// After reviewing a deliberate change, renew the four strips with RENEW_FRAMES=1 npm run test:browser -- tests/frames.spec.js
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

const FLAT = ['stickman', 'chalk', 'pixel', 'cartoon', 'paper'];
const LOOKS = [...FLAT, 'toy', 'clay'];
let server;
test.describe.configure({ mode: 'default' });
test.beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
  await server.listen();
});
test.afterAll(async () => server?.close());

test.beforeEach(async ({ page }) => {
  await page.goto(server.resolvedUrls.local[0] + 'looks-sheet.html');
  await page.evaluate(async (looks) => {
    const { makeBoard, prepare, drawFrame } = await import('/src/conductor.js');
    const { board } = makeBoard(
      'Why does coffee work? Here is a key. The car drives through town. My dog ran home. The moon is up.',
    );
    await Promise.all(
      ['90px "Patrick Hand"', '800 90px Gabarito', '70px Silkscreen'].map((f) => document.fonts.load(f)),
    );
    // The second person needs art too.
    await prepare(
      { ...board, speakers: ['Anna', 'Ben'], scenes: board.scenes.flatMap((s) => [s, { ...s, speaker: 1 }]) },
      looks,
    );
    const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
    window.frame = (look, i = 0, scene = board.scenes[i]) => {
      const scenes = board.scenes.with(i, scene);
      drawFrame(ctx, { ...board, scenes }, look, scene.start + scene.dur * 0.74);
      return ctx;
    };
    window.drawSmall = (ctx, reel, look, t) => drawFrame(ctx, reel, look, t, { small: true });
    window.board = board;
    window.scene = board.scenes[0];
  }, LOOKS);
});

test('turning off captions leaves the picture and closing credit intact in every look and film', async ({ page }) => {
  for (const look of [...LOOKS, 'film']) {
    const changes = await page.evaluate(async (look) => {
      const { drawFrame, drawFilm } = await import('/src/conductor.js');
      const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
      const still = new OffscreenCanvas(1080, 1920);
      still.getContext('2d').fillRect(0, 0, 1080, 1920);
      const film = { shots: [{ start: 0 }], frame: () => still };
      const t = board.duration - 0.5;
      const sample = async (options) => {
        ctx.clearRect(0, 0, 1080, 1920);
        if (look === 'film') await drawFilm(ctx, board, film, t, options);
        else drawFrame(ctx, board, look, t, options);
        return new Uint32Array(ctx.getImageData(0, 0, 1080, 1920).data.buffer);
      };
      const normal = await sample({ endLine: true });
      const clean = await sample({ endLine: true, captions: false });
      const plain = await sample({ endLine: false, captions: false });
      const split = 1080 * 600;
      return {
        captionsRemoved: normal.subarray(0, split).some((p, i) => p !== clean[i]),
        pictureRetained: normal.subarray(split).every((p, i) => p === clean[i + split]),
        creditIndependent: clean.subarray(split).some((p, i) => p !== plain[i + split]),
      };
    }, look);
    expect(changes, look).toEqual({ captionsRemoved: true, pictureRetained: true, creditIndependent: true });
  }
});

test('redrawing the same moment after another scene gives the very same pixels in every look', async ({ page }) => {
  for (const look of LOOKS) {
    const changed = await page.evaluate((look) => {
      const sample = (i) => new Uint32Array(frame(look, i).getImageData(0, 0, 1080, 1920).data.buffer);
      const first = sample(0);
      const other = sample(2);
      const again = sample(0);
      return [first.some((v, i) => v !== other[i]), first.some((v, i) => v !== again[i])];
    }, look);
    expect(changed, look).toEqual([true, false]);
  }
});

test('the two people in a conversation look different in every look, and nobody walks over from the place of the other', async ({
  page,
}) => {
  for (const look of LOOKS) {
    const [people, arrival] = await page.evaluate((look) => {
      const pixels = (ctx) => new Uint32Array(ctx.getImageData(0, 600, 1080, 900).data.buffer);
      const differs = (a, b) => a.some((p, i) => p !== b[i]);
      const says = (speaker) => pixels(frame(look, 1, { ...board.scenes[1], speaker }));
      // the start of a scene, after somebody else stood on the other side, and after the same person already stood here
      const arrives = (speaker, at) => {
        const scenes = board.scenes.slice(0, 2).map((s) => ({ ...s, props: [], speaker: 1 }));
        scenes[0] = { ...scenes[0], speaker, actors: [{ ...scenes[0].actors[0], pose: 'stand', at }] };
        scenes[1] = { ...scenes[1], actors: [{ ...scenes[1].actors[0], at: 'right' }] };
        const ctx = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
        drawSmall(ctx, { ...board, scenes }, look, scenes[1].start + 0.2);
        return pixels(ctx);
      };
      return [differs(says(0), says(1)), differs(arrives(0, 'left'), arrives(1, 'right'))];
    }, look);
    expect.soft(people, look + ' has two people').toBe(true);
    expect.soft(arrival, look + ' starts in its own place').toBe(false);
  }
});

test('all looks follow the voice and wait for the word before showing its picture', async ({ page }) => {
  for (const look of LOOKS) {
    const [mouth, before, after] = await page.evaluate((look) => {
      const sample = (open, start) => {
        const props = scene.props.map((p) => ({ ...p, start }));
        const mouth = [{ start: 0, end: 10, open }];
        return new Uint32Array(frame(look, 0, { ...scene, props, mouth }).getImageData(0, 0, 1080, 1920).data.buffer);
      };
      const original = sample(0, 0);
      const differs = (v) => original.some((p, i) => p !== v[i]);
      return [differs(sample(1, 0)), differs(sample(0, scene.dur * 0.9)), differs(sample(0, 0))];
    }, look);
    expect.soft(mouth, look + ' responds to speech').toBe(true);
    expect.soft(before, look + ' holds the picture back').toBe(true);
    expect.soft(after, look + ' shows it').toBe(false);
  }
});

// conversation.png has the second person of a conversation, in one frame of each flat look.
test('five frames of each flat look match the saved drawings', async ({ page }) => {
  for (const look of [...FLAT, 'conversation']) {
    const file = new URL('./frames/' + look + '.png', import.meta.url);
    const renew = process.env.RENEW_FRAMES === '1';
    const result = await page.evaluate(
      async ({ look, expected, FLAT }) => {
        const shot = (i) =>
          look === 'conversation' ? frame(FLAT[i], i, { ...board.scenes[i], speaker: 1 }) : frame(look, i);
        const strip = Object.assign(document.createElement('canvas'), { width: 900, height: 320 });
        const ctx = strip.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        for (let i = 0; i < 5; i++) ctx.drawImage(shot(i).canvas, 180 * i, 0, 180, 320);
        if (!expected) return strip.toDataURL().split(',')[1];
        const image = new Image();
        image.src = 'data:image/png;base64,' + expected;
        await image.decode();
        const pixels = () => ctx.getImageData(0, 0, 900, 320).data;
        const actual = pixels();
        ctx.drawImage(image, 0, 0);
        const saved = pixels();
        // Leave room for differences in text and edge antialiasing. Check each picture individually.
        const changed = [0, 0, 0, 0, 0];
        for (let i = 0; i < saved.length; i += 4) {
          if ([0, 1, 2].some((c) => Math.abs(actual[i + c] - saved[i + c]) > 32))
            changed[Math.floor(((i / 4) % 900) / 180)]++;
        }
        return changed.map((n) => n / (180 * 320));
      },
      { look, FLAT, expected: renew ? null : fs.readFileSync(file, 'base64') },
    );
    if (renew) {
      fs.mkdirSync(new URL('./frames/', import.meta.url), { recursive: true });
      fs.writeFileSync(file, Buffer.from(result, 'base64'));
    } else expect.soft(Math.max(...result), look + ' changed too much: ' + result).toBeLessThan(0.02);
  }
});
