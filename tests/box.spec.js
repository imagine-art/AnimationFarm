// The complete box: every word, the limits, swapped pictures, links and the closing line.
import { deflateRawSync } from 'node:zlib';
import { expect } from '@playwright/test';
import { board, choose, copies, idea, noInstagram, openOptions, outsideOf, test, useVoice } from './directory.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
async function open(page, script = 'Coffee has a fake key. It jams the lock.', look = 'Stickman') {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  // The look comes first: the board opens on a 3D one, which hides its options on a computer without 3D.
  await choose(page, look);
  await useVoice(page, '');
  if (script) await idea(page).fill(script);
}
async function make(page) {
  await button(page, 'Create video').click();
  await expect(button(page, 'Save video')).toBeVisible();
}

for (const pause of [false, true]) {
  test(`changing the look during the first mix respects ${pause ? 'pause' : 'playback'}`, async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const render = OfflineAudioContext.prototype.startRendering;
      window.mixes = [];
      OfflineAudioContext.prototype.startRendering = function () {
        const ready = render.call(this);
        return new Promise((done) => window.mixes.push(() => done(ready)));
      };
    });
    await make(page);
    const count = () => page.evaluate(() => window.mixes.length);
    const finish = (index) => page.evaluate((i) => window.mixes[i](), index);
    await expect.poll(count).toBe(1);
    await button(page, 'Paper cutouts').click();
    await expect.poll(count).toBe(2);
    if (pause) await page.locator('#playback').click();
    // Finish the music and the final mix of the new look before the old one.
    await finish(1);
    await expect.poll(count).toBe(3);
    await finish(2);
    await finish(0);
    await expect.poll(count).toBe(4);
    await finish(3);
    const position = () => page.locator('#seek').evaluate((el) => el.valueAsNumber);
    if (pause) {
      await expect(page.locator('#playback')).toHaveAccessibleName('Play preview');
      await page.waitForFunction(() => !document.querySelector('#cover').disabled);
      expect(await position()).toBe(0);
    } else {
      await expect.poll(position).toBeGreaterThan(0);
    }
  });
}

test('screen 1 uses the exact words', async ({ page }) => {
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  await expect(page.locator('h1')).toHaveText('Copy the Toy worlds style');
  await expect(idea(page)).toHaveAttribute('placeholder', 'Why do cats purr?');
  await expect(page.locator('#idea-note')).toHaveText('An idea is enough. If you have a script, paste it.');
  await expect(page.locator('#count')).toHaveText('');
  await expect(page.getByRole('radiogroup', { name: 'Where should we make it?' }).getByRole('radio')).toHaveCount(2);
  await expect(button(page, 'Create video')).toBeVisible();
  await copies(page, 'Toy');
  await openOptions(page);
  await expect(button(page, 'Get more voices')).toBeVisible();
  await expect(page.locator('#voice option')).toHaveText([
    'No voice, music only',
    'Bella',
    'Fenrir',
    'Emma, British',
    'Use my own audio',
  ]);
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/imagine-art/AnimationFarm',
  );
});

test('screen 3 uses the exact words', async ({ page }) => {
  await open(page);
  await make(page);
  await expect(page.locator('#say')).toHaveText('Your reel is ready.');
  for (const name of ['Save video', 'Copy a link to this reel', 'Change the words'])
    await expect(button(page, name)).toBeVisible();
  await expect(page.locator('#swap button')).toHaveText([
    'Toy worlds',
    'Claymation',
    'Paper cutouts',
    'Cartoons',
    'Stickman',
    'Chalkboard',
    'Pixel art',
  ]);
  await expect(page.getByLabel('Show "Made free with AnimationFarm" at the end')).toBeChecked();
  await expect(page.locator('.right h2')).toHaveText('Want to change a picture?');
  await expect(page.locator('.right > p')).toHaveText("Click a line to jump to it. Swap any picture you don't like.");
  await expect(button(page, 'Make your own')).toBeHidden();
});

test('the buttons under the reel line up, are easy to press and stay on one line', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // so that nothing is still on its way
  await open(page);
  await make(page);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    const save = await button(page, 'Save video').boundingBox();
    for (const name of ['Copy a link to this reel', 'Change the words']) {
      const box = await button(page, name).boundingBox();
      expect([box.x, box.width], `${name} at ${width}`).toEqual([save.x, save.width]);
      expect(box.height, `${name} at ${width}`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${name} at ${width}`).toBeLessThan(60);
    }
    for (const look of await page.locator('#swap button').all())
      expect((await look.boundingBox()).height).toBeGreaterThanOrEqual(40);
  }
  const link = button(page, 'Copy a link to this reel');
  await expect(link.locator('svg')).toBeVisible();
  await link.click();
  await expect(button(page, 'Link copied').locator('svg')).toBeVisible();
});

test('layout in every browser: even the selected look has space on both sides of its name', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'An octopus has three hearts.', 'Paper');
  await make(page);
  const looks = page.locator('#swap');
  await expect(button(looks, 'Paper cutouts')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 390, 816, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    const labels = await looks.locator('button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const text = range.getBoundingClientRect();
        const pill = button.getBoundingClientRect();
        return {
          name: button.textContent,
          lines: range.getClientRects().length,
          gap: Math.min(text.left - pill.left, pill.right - text.right),
        };
      }),
    );
    for (const { name, lines, gap } of labels) {
      expect(lines, `${name} at ${width}px`).toBe(1);
      expect(gap, `${name} at ${width}px`).toBeGreaterThanOrEqual(8);
    }
  }
});

test('new words can bring in the other 3D character, and the reel still plays', async ({ page }) => {
  const broken = [];
  page.on('pageerror', (error) => broken.push(error.message));
  const heroes = new Set();
  page.on('response', (r) => /hero-/.test(r.url()) && heroes.add(r.url().match(/hero-\w+/)[0]));
  await open(page, '', 'Toy');
  for (const words of [
    'The moon pulls the sea.',
    'Bees dance to talk.',
    'A cat sleeps all day.',
    'Gold never rusts.',
  ]) {
    await idea(page).fill(words);
    await make(page);
    await button(page, 'Change the words').click();
  }
  expect(heroes.size).toBeGreaterThan(1);
  expect(broken).toEqual([]);
});

test('a script of eight lines is a reel of eight scenes, within 10 seconds', async ({ page }) => {
  const lines = ['Bees dance.', 'Cats sleep.', 'Dogs run.', 'Fish swim.', 'Birds sing.', 'Cows eat.', 'Owls look.'];
  await open(page, [...lines, 'Ants work.'].join(' '), 'Paper');
  const began = Date.now();
  await make(page);
  expect(Date.now() - began).toBeLessThan(10_000);
  await expect(page.locator('#scenes li')).toHaveCount(8);
  await expect(page.locator('#scenes li').first()).toContainText('Bees dance.');
});

test('the counter counts, and says so when a script is too long', async ({ page }) => {
  await open(page, 'Hello.');
  await expect(page.locator('#count')).toHaveText('1 word, about 2 seconds');
  await idea(page).fill('The dog ran all the way home because it was very hungry. '.repeat(50));
  await expect(page.locator('#count')).toHaveText('This is about 4 minutes. The reel will stop at 3 minutes.');
});

test('a swapped picture stays when another line changes', async ({ page }) => {
  await open(page, 'Coffee has a fake key. The dog ran home. The cat slept.');
  await make(page);
  const second = page.locator('#scenes li').nth(1);
  await second
    .getByRole('button', { name: /^Change the/ })
    .first()
    .click();
  await page.getByLabel('Search pictures').fill('rocket');
  await button(page, 'rocket').click();
  await expect(button(second, 'Change the rocket picture')).toBeVisible();
  await button(page, 'Change the words').click();
  await idea(page).fill('Tea has a real key. The dog ran home. The cat slept.');
  await make(page);
  await expect(page.locator('#scenes li').first()).toContainText('Tea has a real key.');
  await expect(button(second, 'Change the rocket picture')).toBeVisible();
});

test('a copied link opens the same reel somewhere else', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const script = 'Coffee has a fake key on Apr. 15. <b>The dog</b> ran home.';
  await open(page, script, 'Paper');
  await make(page);
  await page
    .locator('#scenes li')
    .nth(1)
    .getByRole('button', { name: /^Change the/ })
    .first()
    .click();
  await page.getByLabel('Search pictures').fill('rocket');
  await button(page, 'rocket').click();
  await expect(button(page, 'Change the rocket picture')).toBeVisible();
  await button(page, 'Copy a link to this reel').click();
  await expect(button(page, 'Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#r=[\w-]+$/);

  const other = await browser.newContext();
  await noInstagram(other);
  const friend = await other.newPage();
  const outside = outsideOf(friend, new URL('/', link).href);
  await friend.goto(link);
  await expect(button(friend, 'Make your own')).toBeVisible();
  await expect(button(friend, 'Save video')).toBeVisible();
  await expect(button(friend, 'Make your own')).toBeFocused();
  await expect(button(friend, 'Save video')).toHaveClass(/soft/);
  for (const name of ['Change the words', 'Copy a link to this reel']) await expect(button(friend, name)).toBeHidden();
  await button(friend, 'Make your own').click();
  await expect(idea(friend)).toHaveValue(script);
  await copies(friend, 'Paper');
  expect(friend.url()).not.toContain('#');
  await useVoice(friend, '');
  await make(friend);
  await expect(friend.locator('#scenes li')).toHaveCount(2);
  await expect(button(friend.locator('#scenes li').nth(1), 'Change the rocket picture')).toBeVisible();
  await expect(friend.locator('#scenes b')).toHaveCount(0);
  expect(outside).toEqual([]);
});

test('a damaged link opens the normal board', async ({ page }) => {
  for (const hash of ['#r=AAAA', '#r=', '#r=%3Cscript%3E']) {
    await page.goto('about:blank');
    await page.goto(`/editor.html${hash}`);
    await expect(page.locator('h1')).toHaveText('Whose style do you want to copy?');
    await expect(page.locator('#picker')).toBeVisible();
  }
});

test('the closing line shows at the end when it is on, and never otherwise', async ({ page }) => {
  // The test moves the clock of the reel by hand, so a slow computer gives the same answer.
  await page.addInitScript(() => {
    const real = performance.now.bind(performance);
    performance.now = () => window.heldAt ?? real();
  });
  await open(page, 'Coffee has a fake key. It jams the lock.', 'Pixel');
  await make(page);
  const strip = () =>
    page.evaluate(async () => {
      await new Promise((done) => setTimeout(done, 150));
      const { data } = document.querySelector('#reel').getContext('2d').getImageData(200, 1465, 680, 45);
      return data.reduce((sum, v, i) => (sum * 31 + v * (i % 7)) % 1_000_003, 7);
    });
  const tick = page.locator('#endline');
  const at = async (line, later) => {
    await page.evaluate(() => (window.heldAt = performance.now()));
    await page.locator('.line').nth(line).click();
    await page.evaluate((ms) => (window.heldAt += ms), later);
    await button(page, 'Pause the reel').click();
    const on = await strip();
    await tick.uncheck();
    const off = await strip();
    await tick.check();
    await button(page, 'Play the reel').click();
    return on !== off;
  };
  expect(await at(0, 600)).toBe(false);
  expect(await at(1, 1400)).toBe(true);
});

test('when the 3D look cannot load, there is still a reel and a reason', async ({ page }) => {
  await page.route(/hero-|places/, (route) => route.abort());
  await open(page, 'The dog ran home.', 'Toy');
  await make(page);
  await expect(page.locator('#say')).toHaveText('The 3D look did not load. Check your connection and pick it again.');
  await expect(page.locator('#swap').getByRole('button', { name: 'Paper cutouts' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.unroute(/hero-|places/);
  await page.locator('#swap').getByRole('button', { name: 'Toy worlds' }).click();
  await expect(page.locator('#swap').getByRole('button', { name: 'Toy worlds' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('leaving while a video is being saved stops the save and gives a clean box', async ({ page }) => {
  await open(page);
  await make(page);
  await button(page, 'Save video').click();
  await expect(page.getByRole('button', { name: /^Saving/ })).toBeVisible();
  await button(page, 'Change the words').click();
  await expect(button(page, 'Create video')).toBeVisible();
  await make(page);
  const download = page.waitForEvent('download');
  await button(page, 'Save video').click();
  await download;
  await expect(page.locator('#say')).toHaveText('Saved to your downloads.');
});

test('layout: no sideways scrolling at any width', async ({ page }) => {
  for (const width of [360, 390, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await over(), `the box at ${width}`).toBeLessThanOrEqual(0);
    await make(page);
    expect(await over(), `the reel at ${width}`).toBeLessThanOrEqual(0);
  }
});

test('Get more voices explains Voicebox and copies the command', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await openOptions(page);
  await button(page, 'Get more voices').click();
  await expect(page.getByRole('dialog', { name: 'Get more voices' })).toBeVisible();
  await button(page, 'Copy the command').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('node local/server.mjs');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Get more voices')).toBeFocused();
});

test('a picture is found by the name that the page shows, also with a space in it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'The dog runs. A cat sleeps.');
  await make(page);
  const first = page.locator('#scenes li').first();
  await button(first, 'Change the dog picture').click();
  for (const name of ['ice cream', 'credit card', 'utility trailer']) {
    await page.getByLabel('Search pictures').fill(name);
    await expect(page.locator('.hits button').first()).toBeVisible();
  }
  await page.getByLabel('Search pictures').fill('Ice Cream ');
  await button(page, 'ice cream').click();
  await expect(button(first, 'Change the ice cream picture')).toBeVisible();
});

test('undo goes back one real change when a picture is chosen twice before it has loaded', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'The dog runs. A cat sleeps.');
  await make(page);
  const first = page.locator('#scenes li').first();
  await button(first, 'Change the dog picture').click();
  await page.getByLabel('Search pictures').fill('rocket');
  await button(page, 'rocket').evaluate((hit) => (hit.click(), hit.click()));
  const undo = button(first, 'Undo picture change in scene 1');
  await undo.click();
  await expect(button(first, 'Change the dog picture')).toBeVisible();
  await expect(undo).toHaveCount(0);
});

test('undo and redo change only the selected scene, including an added picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'The dog runs. A cat sleeps.');
  await make(page);
  const first = page.locator('#scenes li').first();
  const second = page.locator('#scenes li').last();
  const picture = (scope, name) => button(scope, 'Change the ' + name + ' picture');
  const undo = button(first, 'Undo picture change in scene 1');
  const redo = button(first, 'Redo picture change in scene 1');
  const choose = async (target, name) => {
    await target.click();
    await page.getByLabel('Search pictures').fill(name);
    await button(page, name).click();
  };
  await choose(picture(first, 'dog'), 'rocket');
  await choose(button(first, 'Add a picture'), 'heart');
  await choose(picture(second, 'cat'), 'clock');
  await undo.click();
  await expect(button(first, 'Add a picture')).toBeFocused();
  await expect(picture(first, 'rocket')).toBeVisible();
  await undo.click();
  await expect(picture(first, 'dog')).toBeFocused();
  await expect(undo).toHaveCount(0);
  await redo.click();
  await expect(picture(first, 'rocket')).toBeVisible();
  await redo.click();
  await expect(picture(first, 'heart')).toBeVisible();
  await undo.click();
  await choose(button(first, 'Add a picture'), 'clock');
  await expect(redo).toHaveCount(0);
  await expect(picture(second, 'clock')).toBeVisible();
});

test('a picture in an old remix link stays on its own words after the planner changes', async ({ page }) => {
  const script = 'The Titanic sank on Apr. 15, 1912. Cats purr. It was cold.';
  // An old copy has two scenes before the cat. The new planner has one.
  const old = JSON.stringify({ v: 1, t: script, l: 'stickman', s: [[2, 0, 'rocket']] });
  await page.goto('/editor.html#r=' + deflateRawSync(old).toString('base64url'));
  await button(page, 'Make your own').click();
  await useVoice(page, '');
  await make(page);
  const cat = page.locator('#scenes li').filter({ hasText: 'Cats purr.' });
  await expect(button(cat, 'Change the rocket picture')).toBeVisible();
  await button(page, 'Change the words').click();
  await idea(page).fill(script + ' Then it warmed up.');
  await make(page);
  await expect(page.locator('#scenes li')).toHaveCount(4);
  await expect(button(cat, 'Change the rocket picture')).toBeVisible();
});
