// What the tests of the directory share.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test as base } from '@playwright/test';

const front = path.resolve(import.meta.dirname, '../dist/catalog/front.json');

// The address of the page of a category or a creator. The build writes the file just before the tests start.
export function addressOf(name) {
  const { categories, creators } = JSON.parse(fs.readFileSync(front, 'utf8'));
  for (const [page, items] of Object.entries({ category: categories, creator: creators }))
    for (const item of items) if (item.name === name) return `/${page}.html?id=${item.id}`;
  throw new Error(`${name} is not in the directory`);
}

// The board with a category or creator already chosen. These are the short names of the looks.
const STYLES = {
  Toy: 'Toy worlds',
  Clay: 'Claymation',
  Paper: 'Paper cutouts',
  Cartoon: 'Cartoons',
  Pixel: 'Pixel art',
};
const styleOf = (name) => STYLES[name] ?? name;
export function board(name = 'Toy') {
  const { pathname, searchParams } = new URL(addressOf(styleOf(name)), 'http://localhost');
  return `/editor.html?${pathname.slice(1, -5)}=${searchParams.get('id')}`;
}
export async function choose(page, name) {
  if (await page.locator('#change').isVisible()) await page.locator('#change').click();
  await page.locator('#picker').getByRole('button', { name: 'Categories' }).click();
  await page.getByRole('option', { name: styleOf(name) }).click();
}
export const copies = (page, name) => expect(page.locator('#chosen .row b')).toHaveText(styleOf(name));

// Profiles and videos come from Instagram. The tests get an empty page instead, so they need no network.
const INSTAGRAM = 'https://www.instagram.com/';
export const noInstagram = (context) =>
  context.route(`${INSTAGRAM}**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Instagram</title>' }),
  );
// The editor listens to someone's own recording with a 41 MB model. Here it hears nothing, so a recording keeps its
// estimated captions, unless a test routes the listener itself, as tests/listen.spec.js does.
const NOTHING = "export const listen = () => Promise.reject(new Error('The tests do not listen'));";
export const deaf = (context) =>
  context.route(/\/listen[^/]*\.js/, (route) => route.fulfill({ contentType: 'text/javascript', body: NOTHING }));
export const test = base.extend({
  context: async ({ context }, use) => {
    await noInstagram(context);
    await deaf(context);
    await use(context);
  },
});
// Everything else that a page or a context asks other sites for. It has to stay empty.
export function outsideOf(target, home) {
  const seen = [];
  target.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith(home) && !url.startsWith(INSTAGRAM)) seen.push(url);
  });
  return seen;
}

// The board asks what the video is about. A voice is one of the things that nobody has to choose.
export const idea = (page) => page.getByLabel('What’s your video about?');
export async function useVoice(page, voice) {
  await openOptions(page);
  await page.locator('#voice').selectOption(voice);
}
export const openOptions = (page) => page.locator('#options').evaluate((options) => (options.open = true));

export async function open(page, address) {
  await page.goto(address);
  await page.waitForFunction(() => window.ready);
}
export function watch(page) {
  const issues = [];
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => message.type() === 'error' && issues.push(message.text()));
  return issues;
}
