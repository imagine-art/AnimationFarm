// A script in another language, from the board to a shared link.
import { expect } from '@playwright/test';
import { fromLink, toLink } from '../src/modules/share/index.js';
import { board, idea, noInstagram, test, useVoice } from './directory.js';

const URDU = 'کتا گھر بھاگا۔\nوہ باورچی خانے میں کافی پیتی ہے۔\nوہ اداس تھا۔';
const GERMAN = 'Die Sonne scheint.\nDer Hund läuft nach Hause.';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const scene = (page, n) => page.locator('#scenes li').nth(n);
const pictures = (page) =>
  page
    .locator('#scenes li')
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('.pic[aria-label]')].map((b) =>
          b.getAttribute('aria-label').replace(/^Change the | picture$/g, ''),
        ),
      ),
    );

async function make(page, script) {
  await page.goto(board('Cartoon'));
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await idea(page).fill(script);
  await page.locator('#make').click();
  await expect(button(page, 'Save video')).toBeVisible();
}
async function copyLink(page) {
  await button(page, 'Copy a link to this reel').click();
  await expect(button(page, 'Link copied')).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}
async function openIn(browser, link) {
  const context = await browser.newContext();
  await noInstagram(context);
  const page = await context.newPage();
  await page.goto(link);
  await button(page, 'Make your own').click();
  await useVoice(page, '');
  await page.locator('#make').click();
  await expect(button(page, 'Save video')).toBeVisible();
  return page;
}

test('an Urdu script gets its pictures, and a link keeps them with a change', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await make(page, URDU);
  expect(await pictures(page)).toEqual([['dog', 'home'], ['tools kitchen', 'coffee'], ['mood sad']]);

  // The search knows the word too.
  await button(scene(page, 2), 'Change the mood sad picture').click();
  await page.getByLabel('Search pictures').fill('بارش');
  await button(page, 'cloud rain').click();
  await expect(button(scene(page, 2), 'Change the cloud rain picture')).toBeVisible();

  const link = await copyLink(page);
  expect((await fromLink(new URL(link).hash)).words).toBe(2);
  const friend = await openIn(browser, link);
  expect(await pictures(friend)).toEqual([['dog', 'home'], ['tools kitchen', 'coffee'], ['cloud rain']]);
});

test('a link from before keeps the pictures it had, until the words change', async ({ browser, baseURL }) => {
  // This link holds a picture that somebody added to a scene that had none.
  const old = await toLink({ script: GERMAN, look: 'cartoon', swaps: [[0, 0, 'rocket']], cuts: 2 });
  const page = await openIn(browser, `${baseURL}/editor.html${old}`);
  expect(await pictures(page)).toEqual([['rocket'], []]);

  await button(page, 'Change the words').click();
  await idea(page).fill(`${GERMAN}\nSie trinkt Kaffee.`);
  await page.locator('#make').click();
  await expect(button(page, 'Save video')).toBeVisible();
  expect(await pictures(page)).toEqual([['rocket'], [], ['coffee']]);
});

test('a link in English has nothing extra', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await make(page, 'The dog ran home.\nThe cat slept.');
  const { hash } = new URL(await copyLink(page));
  expect(await fromLink(hash)).toEqual({ script: 'The dog ran home.\nThe cat slept.', look: 'cartoon', swaps: [] });
});

test('a German draft comes back with its pictures after a reload', async ({ page }) => {
  await make(page, GERMAN);
  expect(await pictures(page)).toEqual([['sun'], ['dog', 'home']]);
  await button(page, 'Change the words').click();
  await page.waitForTimeout(700); // the draft is saved after half a second
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue(GERMAN);
  await useVoice(page, '');
  await page.locator('#make').click();
  await expect(button(page, 'Save video')).toBeVisible();
  expect(await pictures(page)).toEqual([['sun'], ['dog', 'home']]);
});

test('only the words of the language in use are loaded, and a reel works without them', async ({ page }) => {
  const lists = [];
  page.on('request', (request) => {
    const name = /assets\/([a-z]+)-words/.exec(request.url())?.[1];
    if (name) lists.push(name);
  });
  await make(page, 'The dog ran home.');
  expect(lists).toEqual([]);
  await button(page, 'Change the words').click();
  await idea(page).fill(GERMAN);
  await page.locator('#make').click(); // at once, while the words are still on their way
  await expect(button(page, 'Save video')).toBeVisible();
  expect(await pictures(page)).toEqual([['sun'], ['dog', 'home']]);
  expect(lists).toEqual(['german']);

  await page.route('**/spanish-words*', (route) => route.abort());
  await button(page, 'Change the words').click();
  await idea(page).fill('El sol sale por la mañana.\nEl perro corre a casa.');
  await page.locator('#make').click();
  await expect(button(page, 'Save video')).toBeVisible();
  expect(await pictures(page)).toEqual([[], []]);
});
