// The homepage, the search, the lists and the page of a creator.
import { expect } from '@playwright/test';
import { toLink } from '../src/modules/share/index.js';
import { addressOf, board, choose, copies, idea, open, test, useVoice, watch } from './directory.js';

const field = (page) => page.getByRole('combobox', { name: 'Search categories and creators' });
const title = (page) => page.getByRole('heading', { level: 1 });

const HOME = 'Copy any creator’s style';
const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme);

test('the homepage shows trending creators, top categories and videos in every browser', async ({ page }) => {
  const issues = watch(page);
  await open(page, '/');
  await expect(title(page)).toHaveText(HOME);
  await expect(page.locator('#categories .cover')).toHaveCount(6);
  await expect(page.locator('#rising .card')).toHaveCount(9);
  await expect(page.locator('#videos .card')).toHaveCount(8);
  // The real profile, from the platform itself. It loads when it is near.
  const frames = page.locator('#rising iframe');
  await expect(frames.first()).toHaveAttribute('src', /^https:\/\/www\.instagram\.com\/[\w.]+\/embed\/$/);
  await expect(page.locator('#videos iframe')).toHaveCount(0);
  await page.locator('#videos').scrollIntoViewIfNeeded();
  await expect(page.locator('#videos iframe').first()).toBeAttached();
  await expect(page.locator('#side-categories a')).toHaveCount(6);
  await expect(page.locator('#places [aria-current=page]')).toHaveText('Home');
  expect(await page.locator('body').innerText()).not.toMatch(/\b(API|model|render|token)s?\b/i);
  expect(issues).toEqual([]);
});

test('changing the theme twice in a moment keeps the last choice and breaks nothing', async ({ page }) => {
  const issues = watch(page);
  await open(page, '/');
  await page.locator('#theme').evaluate((button) => {
    button.click();
    button.click();
    button.click();
  });
  await expect.poll(() => theme(page)).toBe('dark');
  expect(issues).toEqual([]);
});

test('the chosen theme stays on every page, and after Back', async ({ page }) => {
  const issues = watch(page);
  await open(page, '/');
  expect(await theme(page)).toBe('light');
  await page.getByRole('button', { name: 'Switch to the dark design' }).click();
  await expect.poll(() => theme(page)).toBe('dark');
  const pages = ['/browse.html', '/browse.html?show=creators', '/browse.html?show=saved'];
  for (const address of [...pages, addressOf('Claymation'), addressOf('Clayrified'), '/editor.html', '/']) {
    await open(page, address);
    expect(await theme(page), address).toBe('dark');
  }
  await page.goBack();
  await page.waitForFunction(() => window.ready);
  await page.getByRole('button', { name: 'Switch to the light design' }).click();
  await expect.poll(() => theme(page)).toBe('light');
  await page.goForward();
  await page.waitForFunction(() => window.ready);
  await expect.poll(() => theme(page)).toBe('light');
  expect(issues).toEqual([]);
});

const pick = (page) => page.locator('#pick');
const picker = (page) => page.getByRole('dialog', { name: 'Whose style to copy' });

test('the homepage asks whose style to copy before it goes on to the board', async ({ page }) => {
  await open(page, '/');
  await expect(pick(page)).toHaveText('Choose a category or creator'); // nothing is chosen for anybody
  const field = page.getByLabel('What’s your video about?');
  await field.fill('Why do cats purr? It calms them.');
  await field.press('Enter');
  await expect(page.locator('#need')).toHaveText('Choose a category or a creator first.');
  await expect(picker(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');

  await picker(page).getByRole('button', { name: 'Categories' }).click();
  await expect(picker(page).getByRole('option')).toHaveCount(9); // the ones that can be made here
  await expect(picker(page).getByRole('link')).toHaveCount(4); // and the ones that are only files for now
  await picker(page).getByRole('option', { name: 'Paper cutouts' }).click();
  await expect(picker(page)).toBeHidden();
  await expect(page.locator('#need')).toBeHidden();
  await expect(pick(page)).toHaveAccessibleName('Copying Paper cutouts');
  await page.locator('#make').click();
  await page.waitForURL('**/editor.html?category=*');
  await page.waitForFunction(() => window.ready);
  await expect(page.locator('#script')).toHaveValue('Why do cats purr? It calms them.');
  await copies(page, 'Paper');
  await expect(page.locator('h1')).toHaveText('Copy the Paper cutouts style');
  expect(new URL(page.url()).hash).toBe(''); // loading the page again doesn't bring the old words back
});

test('the homepage finds a creator by name, and the words can wait for the board', async ({ page }) => {
  await open(page, '/');
  await pick(page).click();
  await picker(page).getByLabel('Find a category or creator').fill('clayr');
  await expect(picker(page).getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(pick(page)).toHaveAccessibleName('Copying Clayrified');
  await page.locator('#make').click();
  await page.waitForURL('**/editor.html?creator=*');
  await page.waitForFunction(() => window.ready);
  await copies(page, 'Clayrified');
  await expect(page.locator('#script')).toHaveValue('');
});

test('confirming a typed character does not choose a style or move focus', async ({ page }) => {
  await open(page, '/');
  await pick(page).click();
  const input = picker(page).getByLabel('Find a category or creator');
  await input.fill('clayr');
  await expect(picker(page).getByRole('option')).toHaveCount(1);
  for (const key of ['ArrowDown', 'Enter']) {
    await input.dispatchEvent('keydown', { key, isComposing: true, bubbles: true });
    await expect(input).toBeFocused();
  }
  // Some browsers report the last key of a composition as 229 after isComposing has cleared.
  await input.dispatchEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true });
  await expect(picker(page)).toBeVisible();
  await input.press('Enter');
  await expect(pick(page)).toHaveAccessibleName('Copying Clayrified');
});

test('composition keys stay in the directory search until the text is committed', async ({ page }) => {
  await open(page, '/');
  const search = field(page);
  await search.fill('clayr');
  await expect(page.locator('#found [role=option]').first()).toBeVisible();
  for (const key of ['ArrowDown', 'Escape', 'Enter']) {
    await search.dispatchEvent('keydown', { key, isComposing: true, bubbles: true });
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('clayr');
    await expect(search).not.toHaveAttribute('aria-activedescendant');
  }
  await search.press('ArrowDown');
  await expect(search).toHaveAttribute('aria-activedescendant', 'found-0');
});

test('a shared reel keeps its own style, and switching styles beside a reel keeps the creator', async ({ page }) => {
  const words = 'Coffee has a fake key. It jams the lock.';
  const creator = addressOf('Clayrified').split('id=')[1];
  await page.goto(`/editor.html?creator=${creator}${await toLink({ script: words, look: 'pixel', swaps: [] })}`);
  await page.waitForFunction(() => window.ready);
  await page.getByRole('button', { name: 'Make your own' }).click();
  await copies(page, 'Pixel');
  expect(new URL(page.url()).search).toMatch(/^\?category=ct_/);

  await page.goto('about:blank');
  await page.goto(`/editor.html?creator=${creator}`);
  await page.waitForFunction(() => window.ready);
  await useVoice(page, '');
  await page.locator('#script').fill(words);
  await page.locator('#make').click();
  await expect(page.getByRole('button', { name: 'Save video' })).toBeVisible();
  const swap = page.locator('#swap');
  await swap.getByRole('button', { name: 'Stickman' }).click();
  await expect.poll(() => new URL(page.url()).search).toMatch(/^\?category=ct_/);
  await swap.getByRole('button', { name: 'Claymation' }).click();
  await expect.poll(() => new URL(page.url()).search).toBe(`?creator=${creator}`);
});

test('the editor keeps the words while somebody looks around', async ({ page }) => {
  await open(page, board('Cartoon'));
  await idea(page).fill('Bees dance to give directions.');
  await choose(page, 'Paper');
  await page.locator('#places').getByRole('link', { name: 'Creators' }).click();
  await expect(title(page)).toHaveText('Creators');
  await page.locator('#new').click();
  await expect(idea(page)).toHaveValue('Bees dance to give directions.');
  await copies(page, 'Paper');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(idea(page)).toHaveValue('');
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(idea(page)).toHaveValue('');
});

test('the search finds a creator, and the arrow keys and Enter open the whole page', async ({ page }) => {
  const issues = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/');
  await page.keyboard.press('/');
  await expect(field(page)).toBeFocused();
  await expect(page.getByRole('option')).toHaveCount(4); // the top categories, before anything is typed
  await page.keyboard.type('clay');
  const options = page.getByRole('option');
  await expect(options.first()).toContainText('Claymation');
  await expect(options.nth(1)).toContainText('Clayrified');
  await expect(options.nth(1)).toContainText('@clayrified_');
  await expect(options.last()).toHaveText('See all results for “clay”');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(field(page)).toHaveAttribute('aria-activedescendant', await options.nth(1).getAttribute('id'));
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Clayrified');
  expect(new URL(page.url()).pathname).toBe('/creator.html');
  expect(issues).toEqual([]);
});

test('Enter opens all results, and Back returns to them', async ({ page }) => {
  await open(page, '/');
  await field(page).fill('paper');
  await field(page).press('Enter');
  await expect(title(page)).toHaveText('Results for “paper”');
  await expect(field(page)).toHaveValue('paper');
  await expect(page.locator('#sub')).toHaveText('1 category and 5 creators');
  await expect(page.locator('#categories .cover')).toHaveCount(1);
  await expect(page.locator('#people .card')).toHaveCount(5);
  await page.locator('#people .under').first().click();
  await page.getByRole('link', { name: 'Everything to make it' }).click();
  await expect(page.locator('#details')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(title(page)).toHaveText('Results for “paper”');
  // Nothing fits: the categories are a way on.
  await open(page, `/browse.html?show=results&find=${encodeURIComponent('<b>zebra')}`);
  await expect(title(page)).toHaveText('Results for “<b>zebra”');
  await expect(page.locator('#sub')).toContainText('Nothing found');
  await expect(page.locator('#categories .cover')).toHaveCount(13);
});

test('the search says when nothing fits, and Escape closes it', async ({ page }) => {
  await open(page, '/');
  await field(page).fill('<b>zebra');
  await expect(page.locator('#found')).toContainText('Nothing found for “<b>zebra”');
  await expect(page.locator('#found b')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#found')).toBeHidden();
  await expect(field(page)).toHaveValue('');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
});

test('the page of a creator has their numbers, their videos, the style and Create video', async ({ page }) => {
  const issues = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, addressOf('Clayrified')); // a 3D style, so the strictest case for the security policy
  const details = page.getByRole('complementary', { name: 'Details' });
  await expect(title(page)).toHaveText('Clayrified');
  await expect(details.locator('#gist')).toHaveText(/likes on the best video$/);
  await expect(page.locator('#profile iframe')).toHaveAttribute('src', 'https://www.instagram.com/clayrified_/embed/');
  await expect(details.locator('#in a').first()).toContainText('Claymation');
  await expect(details.getByRole('link', { name: '@clayrified_' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.instagram\.com\/clayrified_/,
  );
  await expect(page.getByRole('heading', { name: 'Best videos' })).toBeVisible();
  for (const video of await page.locator('#videos a').all()) {
    await expect(video).toHaveAttribute('href', /^\.\/creator\.html\?id=pr_/);
  }
  expect(issues).toEqual([]);

  await page.getByRole('link', { name: 'Create video' }).click();
  await page.waitForFunction(() => window.ready);
  await copies(page, 'Clayrified');
});

test('names go in as text, and an address that is not a web page never becomes a link', async ({ page }) => {
  await page.route('**/catalog/cards/**', async (route) => {
    const value = await (await route.fetch()).json();
    value.profile.name = '<img src=x onerror=alert(1)>';
    value.profile.url = 'javascript:alert(1)';
    value.videos = [
      { url: 'javascript:alert(1)', title: 'Bad' },
      { url: 'https://www.youtube.com/watch?v=1', title: '<b>Good</b>', likes: 1200, posted: '2026-12-01' },
    ];
    await route.fulfill({ json: value });
  });
  await open(page, addressOf('Clayrified'));
  await expect(title(page)).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#details a[target=_blank]')).toHaveCount(0);
  await expect(page.locator('#videos a')).toHaveCount(1);
  await expect(page.locator('#videos a')).toHaveText(/<b>Good<\/b>.*1\.2K likes · Dec 1, 2026/);
});

test('Save keeps a page, and the search remembers what was opened', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/');
  await page.locator('#rising').getByRole('link', { name: '8bitScience' }).click();
  await page.getByRole('link', { name: 'Everything to make it' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#saved-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(title(page)).toHaveText(HOME);
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await field(page).focus();
  await expect(page.getByRole('group', { name: 'Recently opened' })).toContainText('8bitScience');
  await page.keyboard.press('Escape');
  await page.locator('#places').getByRole('link', { name: 'Saved' }).click();
  await expect(title(page)).toHaveText('Saved');
  await page.locator('#people').getByRole('link', { name: '8bitScience' }).click();
  await page.getByRole('link', { name: 'Everything to make it' }).click();
  await page.getByRole('button', { name: 'Saved' }).click();
  await expect(page.locator('#saved-count')).toHaveText('');
  await open(page, '/browse.html?show=saved');
  await expect(page.locator('#none')).toContainText('Nothing saved yet');
  await page.getByRole('link', { name: 'Explore categories' }).click();
  await expect(title(page)).toHaveText('Categories');
});

test('the list of creators has its own search, categories and order, and the address keeps them', async ({ page }) => {
  await open(page, '/browse.html?show=creators');
  const cards = page.locator('#people .card:visible');
  const options = page.getByRole('group', { name: 'Category' });
  const search = page.getByRole('searchbox', { name: 'Search creators' });
  const order = page.getByLabel('Sort by');
  await expect(cards).toHaveCount(79);
  await expect(cards.first()).toContainText('Frames of Quran');
  await expect(page.locator('#sub')).toHaveText('79 creators');

  await options.getByRole('button', { name: 'Pixel art' }).click();
  await expect(options.getByRole('button', { name: 'Pixel art' })).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(5);
  await expect(page.locator('#sub')).toHaveText('5 of 79 creators');
  await search.fill('8bit');
  await expect(cards).toHaveCount(1);
  await cards.locator('.under').click();
  await page.getByRole('link', { name: 'Everything to make it' }).click();
  await expect(title(page)).toHaveText('8bitScience');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(search).toHaveValue('8bit');
  await expect(cards).toHaveCount(1);
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await expect(options.getByRole('button', { name: 'Pixel art' })).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(1);

  await search.fill('zzzz');
  await expect(page.locator('#none')).toContainText('No creators found');
  await page.getByRole('button', { name: 'Show all creators' }).click();
  await expect(cards).toHaveCount(79);
  await order.selectOption('Most followers');
  await expect(cards.first()).toContainText('Zack D. Films');
  await order.selectOption('Name');
  const names = await cards.locator('b').allTextContents();
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
});

test('a link to a reel from before the homepage existed still opens the editor', async ({ page }) => {
  await page.goto('/#m=nothing');
  await page.waitForURL('**/editor.html*');
  await expect(page.locator('h1')).toHaveText('Whose style do you want to copy?');
});

test('the directory layout fits every width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const lists = ['/', '/browse.html', '/browse.html?show=creators', '/browse.html?show=results&find=paper'];
  const pages = [...lists, addressOf('Paper cutouts'), '/editor.html'];
  for (const address of [...pages, addressOf('Math and data'), addressOf('Clayrified')]) {
    await open(page, address);
    for (const width of [320, 360, 390, 768, 860, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 840 });
      const outside = await page.evaluate(() =>
        [...document.querySelectorAll('a, button, input, textarea, canvas, pre, h1, h2')]
          .filter((el) => !el.closest('#tabs, .rail')) // these scroll sideways
          .filter((el) => {
            const box = el.getBoundingClientRect();
            return box.width && (box.left < -1 || box.right > innerWidth + 1);
          })
          .map((el) => el.id || el.textContent),
      );
      expect(outside, `${address} at ${width}`).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${address} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test('the side stays open and complete when somebody chooses a place in it', async ({ page }) => {
  await open(page, '/');
  await expect(page.locator('#side-categories a')).toHaveCount(6);
  const side = () => page.locator('#side').evaluate((el) => Math.round(el.getBoundingClientRect().width));
  expect(await side()).toBeLessThan(80);
  const link = page.locator('#places').getByRole('link', { name: 'Creators' });
  const { x, y, height } = await link.boundingBox();
  await page.mouse.move(x + 10, y + height / 2);
  await expect.poll(side).toBe(240);

  // The list of creators never comes, so this is what the frame looks like before anything else is there.
  await page.route('**/catalog/front.json', () => {});
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForURL(/show=creators/);
  expect(await side()).toBe(240);
  await expect(page.locator('#side-categories a')).toHaveCount(6);
  await expect(page.locator('#side [aria-current]')).toHaveText('Creators');
  await page.mouse.move(700, 400);
  await expect.poll(side).toBeLessThan(80);
});

test('the cards follow the theme, and what is in them always has the same place', async ({ page }) => {
  await open(page, '/browse.html?show=creators');
  const card = page.locator('.embed.profile').first();
  await expect(card).toHaveAttribute('data-live', '');
  const veil = () => card.locator('.veil').evaluate((el) => getComputedStyle(el, '::before').backdropFilter);
  expect(await veil()).toBe('none');
  await page.getByRole('button', { name: 'Switch to the dark design' }).click();
  await expect.poll(veil).toContain('invert');
  for (const width of [390, 800, 1035, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const [box, frame, inside] = await card.evaluate((el) => {
      const view = el.querySelector('iframe');
      return [el.getBoundingClientRect().width, view.getBoundingClientRect().width, view.clientWidth];
    });
    expect(Math.abs(box - frame), `the frame fills the card at ${width}`).toBeLessThan(1);
    expect(inside, `Instagram sees the same width at ${width}`).toBe(380);
  }
});
