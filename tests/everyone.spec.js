// The page for everyone: every browser, the keyboard, screen readers, less movement and devices without 3D.
import { expect } from '@playwright/test';
import { toLink } from '../src/modules/share/index.js';
import { board, choose, copies, idea, openOptions, test, useVoice } from './directory.js';

const SHORT = 'Coffee has a fake key. It jams the lock.';
const NO_SAVE = 'This browser cannot save video. Open this page in Chrome, Edge or Safari 26.';
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function open(page, { script = SHORT, look = 'Stickman', address = board('Paper') } = {}) {
  await page.goto(address);
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  if (script) await idea(page).fill(script);
  if (look) await choose(page, look);
}
async function make(page) {
  await page.locator('#make').click();
  await expect(button(page, 'Save video')).toBeVisible();
}
// Encoding in software can outlast the default 30s assertion timeout, especially beside other tests or on a shared runner.
const saveEnds = (page) => expect(page.locator('#save')).toHaveAttribute('aria-disabled', 'false', { timeout: 75_000 });
const picture = (page, selector = '#reel') =>
  page.locator(selector).evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return data.reduce((sum, v, i) => (i % 97 ? sum : (sum * 31 + v) % 1_000_003), 7);
  });

// ---------- every browser. Firefox and WebKit run these three ----------
test('every browser: the box opens with its looks and voices, and nothing breaks', async ({ page }) => {
  const broken = [];
  page.on('pageerror', (e) => broken.push(e.message));
  page.on('console', (m) => m.type() === 'error' && broken.push(m.text()));
  await open(page);
  await expect(page.locator('#voice option')).toHaveText([
    'No voice, music only',
    'Bella',
    'Fenrir',
    'Emma, British',
    'Use my own audio',
  ]);
  await copies(page, 'Stickman');
  await expect(button(page, 'Change')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(broken).toEqual([]);
});

test('every browser: a reel plays, and is saved or the page says why not', async ({ page }) => {
  await open(page);
  await make(page);
  const before = await picture(page);
  await expect.poll(() => picture(page)).not.toBe(before);
  const download = page.waitForEvent('download').catch(() => null);
  await button(page, 'Save video').click();
  await saveEnds(page);
  await expect(page.locator('#say')).toHaveText(
    new RegExp(`^(Saved to your downloads\\..*|Saved .* WebM.*|${NO_SAVE})$`),
  );
  if ((await page.locator('#say').textContent()) === NO_SAVE) return;
  expect((await download).suggestedFilename()).toMatch(/^animationfarm-coffee-has-a-fake\.(mp4|webm)$/);
});

test('every browser: a shared link plays the same reel', async ({ page }) => {
  const link = await toLink({ script: SHORT, look: 'cartoon', swaps: [] });
  await page.goto(`/editor.html${link}`);
  await expect(button(page, 'Make your own')).toBeVisible();
  const before = await picture(page);
  await expect.poll(() => picture(page)).not.toBe(before);
  await button(page, 'Make your own').click();
  await expect(idea(page)).toHaveValue(SHORT);
  await copies(page, 'Cartoon');
});

// ---------- the keyboard ----------
// Counts the pictures of the screen in which no control has the focus, once something has had it.
const watchFocus = (page) =>
  page.addInitScript(() => {
    window.lost = [];
    let had = false;
    const look = () => {
      const { activeElement: now, body } = document;
      if (now && now !== body) had = true;
      else if (had && lost.at(-1) !== body.dataset.state) lost.push(body.dataset.state);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

test('the whole flow works with the keyboard alone, and the focus is never lost', async ({ page }) => {
  await watchFocus(page);
  await page.goto(board());
  await page.waitForFunction(() => window.ready);
  const press = (...keys) =>
    keys.reduce((before, key) => before.then(() => page.keyboard.press(key)), Promise.resolve());
  const tabTo = async (target, key = 'Tab') => {
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) return;
      await press(key);
    }
    throw new Error(`the Tab key never reached ${target}`);
  };
  await tabTo(button(page, 'Change'));
  await press('Enter');
  const stickman = page.getByRole('option', { name: 'Stickman' });
  for (let i = 0; i < 8 && !(await stickman.evaluate((el) => el === document.activeElement)); i++)
    await press('ArrowDown');
  await expect(stickman).toBeFocused();
  await press('Enter');
  await copies(page, 'Stickman');
  await expect(idea(page)).toBeFocused(); // the next question
  await page.keyboard.type('The dog ran home. The cat slept.');
  await tabTo(page.getByRole('radio', { name: 'With online tools' }));
  await tabTo(page.locator('#options summary'));
  await press('Enter');
  await tabTo(button(page, 'Get more voices'));
  await press('Enter');
  await expect(page.getByRole('dialog', { name: 'Get more voices' })).toBeVisible();
  await press('Escape');
  await expect(button(page, 'Get more voices')).toBeFocused();
  await page.locator('#voice').selectOption('');
  await tabTo(button(page, 'Create video'), 'Shift+Tab'); // it stands above them
  await press('Enter');
  await expect(page.locator('#say')).toBeFocused(); // while the box is closed
  await expect(button(page, 'Save video')).toBeFocused();

  const change = page
    .locator('#scenes li')
    .nth(1)
    .getByRole('button', { name: /^Change the/ });
  await tabTo(change.first());
  await press('Enter');
  await expect(page.getByLabel('Search pictures')).toBeFocused();
  await press('Escape');
  await expect(change.first()).toBeFocused();
  await expect(page.getByLabel('Search pictures')).toHaveCount(0);
  await press('Enter');
  await page.keyboard.type('rocket');
  await tabTo(button(page, 'rocket'));
  await press('Enter');
  await expect(button(page, 'Change the rocket picture')).toBeFocused();

  await button(page, 'Save video').focus();
  await press('Enter');
  await expect(page.locator('#save')).toHaveText(/^Saving, [1-9]/);
  await expect(page.locator('#save')).toBeFocused();
  await press('Enter'); // a second press while it is busy does nothing
  await saveEnds(page);
  await expect(page.locator('#say')).toHaveText('Saved to your downloads.');
  await expect(button(page, 'Save video')).toBeFocused();
  await tabTo(button(page, 'Change the words'));
  await press('Enter');
  await expect(idea(page)).toBeFocused();
  expect(await page.evaluate(() => window.lost)).toEqual([]);
});

test('someone who moves on while a video is saved is not pulled back to the button', async ({ page }) => {
  await open(page);
  await make(page);
  await button(page, 'Save video').click();
  await button(page, 'Change the words').focus();
  await saveEnds(page);
  await expect(page.locator('#say')).toHaveText('Saved to your downloads.');
  await expect(button(page, 'Change the words')).toBeFocused();
});

// ---------- screen readers ----------
const NEEDS_NAME = /- (button|link|textbox|searchbox|combobox|radio|radiogroup|checkbox|switch|dialog|region)\b(?! ")/;
async function checkOutline(page, where) {
  expect(await page.locator('body').ariaSnapshot(), `every control has a name: ${where}`).not.toMatch(NEEDS_NAME);
  // The words of a <details> are its name for a person, even though the outline calls it a group without one.
  const groups = page.locator('[role=group]:not([aria-label], [aria-labelledby]):visible');
  await expect(groups, `every group has a name: ${where}`).toHaveCount(0);
  for (const role of ['banner', 'main', 'contentinfo']) await expect(page.getByRole(role), where).toHaveCount(1);
  const levels = await page
    .getByRole('heading')
    .evaluateAll((all) => all.filter((h) => h.checkVisibility()).map((h) => Number(h.ariaLevel || h.tagName[1])));
  expect(levels[0], `the first heading: ${where}`).toBe(1);
  levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0), `no level is skipped: ${where}`).toBeLessThan(2));
}

test('every control has a name, and headings and landmarks are in order on each screen', async ({ page }) => {
  await open(page);
  await checkOutline(page, 'the box');
  await page.route('https://api.imagine.art/**', (route) => route.abort());
  await openOptions(page);
  for (const [opener, title] of [
    ['#morevoices', 'Get more voices'],
    ['#make', 'One thing before we start'],
  ]) {
    if (opener === '#make') await idea(page).fill('Why do cats purr?');
    await page.locator(opener).click();
    const dialog = page.getByRole('dialog', { name: title });
    await dialog.locator('details').evaluateAll((all) => all.forEach((details) => (details.open = true)));
    expect(await dialog.ariaSnapshot(), title).not.toMatch(NEEDS_NAME);
    await page.keyboard.press('Escape');
  }
  await choose(page, 'Cinematic');
  await page.locator('#make').click();
  expect(await page.getByRole('dialog', { name: 'This style is made with AI video' }).ariaSnapshot()).not.toMatch(
    NEEDS_NAME,
  );
  await page.keyboard.press('Escape');
  await choose(page, 'Stickman');
  await idea(page).fill(SHORT);
  await make(page);
  await page.locator('.pic').first().click();
  await checkOutline(page, 'the reel');
  await page.goto('about:blank');
  await page.goto(`/editor.html${await toLink({ script: SHORT, look: 'cartoon', swaps: [] })}`);
  await expect(button(page, 'Make your own')).toBeVisible();
  await checkOutline(page, 'a shared reel');
  // Its words are there as text too, because the list beside the reel is not shown.
  expect(await page.getByRole('main').ariaSnapshot()).toContain(SHORT);
});

test('progress is told politely and only at each quarter', async ({ page }) => {
  await page.addInitScript(() => {
    window.told = [];
    addEventListener('DOMContentLoaded', () =>
      new MutationObserver(() => told.push(document.querySelector('#heard').textContent)).observe(
        document.querySelector('#heard'),
        { childList: true, characterData: true, subtree: true },
      ),
    );
  });
  await open(page);
  await make(page);
  await button(page, 'Save video').click();
  await saveEnds(page);
  await expect(page.locator('#say')).toHaveText('Saved to your downloads.');
  expect(await page.evaluate(() => window.told)).toEqual([
    'Reading your script',
    'Choosing the pictures',
    'Drawing your reel',
    'Your reel is ready.',
    'Saving, 0%',
    'Saving, 25%',
    'Saving, 50%',
    'Saving, 75%',
    'Saved to your downloads.',
  ]);
  await expect(page.locator('#heard')).toHaveAttribute('role', 'status'); // waits for its turn, never interrupts
});

// ---------- less movement ----------
test('with less movement asked for, nothing moves by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, { look: 'Paper' });
  await page.evaluate(() => {
    window.moved = [];
    const look = () => {
      for (const a of document.getAnimations()) moved.push(a.animationName ?? a.transitionProperty);
      requestAnimationFrame(look);
    };
    look();
  });
  await make(page);
  expect(await page.evaluate(() => [...new Set(window.moved)])).toEqual([]);

  await page.goto('about:blank');
  await page.goto(`/editor.html${await toLink({ script: SHORT, look: 'cartoon', swaps: [] })}`);
  await button(page, 'Play the reel').waitFor(); // a link does not start by itself then
  await page.waitForTimeout(600);
  const held = await picture(page);
  await page.waitForTimeout(600);
  expect(await picture(page)).toBe(held);
  await button(page, 'Play the reel').click();
  await expect.poll(() => picture(page)).not.toBe(held);
});

// ---------- a device without 3D ----------
test('without 3D support the styles that need it are only there as files', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind.startsWith('webgl') ? null : real.call(this, kind, ...rest);
    };
  });
  await page.goto(board('Clay'));
  await page.waitForFunction(() => window.ready);
  await expect(page.locator('#chosen')).toBeHidden(); // the one in the address can't be made here
  await button(page, 'Categories').click();
  const names = page.locator('#picker').getByRole('option').locator('b');
  await expect(names).toHaveCount(8);
  expect((await names.allTextContents()).sort()).toEqual([
    '3D cartoons', // these three are made by a video tool
    'Anime',
    'Cartoons',
    'Cinematic',
    'Paper cutouts',
    'Pixel art',
    'Stickman',
    'Woodcut',
  ]);
  await expect(page.locator('#picker').getByRole('link', { name: 'Claymation' })).toBeVisible();
  await choose(page, 'Paper');
  await useVoice(page, '');
  await idea(page).fill(SHORT);
  await make(page);
});

test('making another reel gives the sound of the last one back', async ({ page }) => {
  await page.addInitScript(() => {
    window.players = [];
    const Real = AudioContext;
    window.AudioContext = class extends Real {
      constructor(...all) {
        super(...all);
        players.push(this);
      }
    };
  });
  await open(page);
  for (let i = 0; i < 3; i++) {
    await make(page);
    await button(page, 'Change the words').click();
  }
  await expect
    .poll(() => page.evaluate(() => window.players.map((p) => p.state)))
    .toEqual(['closed', 'closed', 'closed']);
});

test('unusual scripts stay on screen as text, even at phone width', async ({ page }) => {
  test.slow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const cases = [
    '...',
    'Sun',
    '<img src=x onerror=alert(1)>',
    '🐈 💡',
    'آپ کا دن کیسا ہے؟',
    'ما لون السماء؟',
    'सूरज चमक रहा है।',
    '3.5 miles in 30 minutes.',
    'Sun. '.repeat(400),
    'a line without punctuation',
    'w'.repeat(600),
    'First line.\r\nSecond line.',
  ];
  for (const words of cases) {
    await idea(page).fill(words);
    await button(page, 'Create video').click();
    // Something short could also be an idea. Then the page asks who writes the script.
    const asIs = button(page, 'Read my words as they are');
    await expect(asIs.or(button(page, 'Save video'))).toBeVisible();
    if (await asIs.isVisible()) await asIs.click();
    await expect(button(page, 'Save video')).toBeVisible();
    const scenes = page.locator('#scenes');
    await expect(scenes.locator('.line').first()).toBeVisible();
    await expect(scenes.locator('img')).toHaveCount(0);
    expect(await scenes.evaluate((list) => list.scrollWidth - list.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors, words).toEqual([]);
    await button(page, 'Change the words').click();
  }
});
