import assert from 'node:assert/strict';
import test from 'node:test';
import { find } from '../src/modules/find/index.js';

const categories = [
  { name: 'Cartoon street stories', about: 'Short, funny stories with a flat cartoon character.' },
  { name: 'Paper cutout explainers', about: 'Science answers acted out by torn-paper characters.' },
];
const creators = [
  { name: 'Origami Oracle', handle: 'origami', category: { name: 'Paper cutout explainers' } },
  { name: 'Newspaper Nora', handle: 'nora.news', category: { name: 'Cartoon street stories' } },
  { name: 'Paper Moon Lab', handle: 'papermoon', category: { name: 'Paper cutout explainers' } },
  { name: 'Café Été', handle: 'cafe_ete', category: { name: 'Cartoon street stories' } },
];
const names = (words, most = 5) => {
  const found = find({ words, categories, creators, most });
  return [found.categories, found.creators].map((list) => list.map((item) => item.name));
};

test('the start of a word in the name comes first, then the middle of one, then the rest', () => {
  assert.deepEqual(names('paper'), [
    ['Paper cutout explainers'],
    ['Paper Moon Lab', 'Newspaper Nora', 'Origami Oracle'],
  ]);
  assert.deepEqual(names('paper', 1)[1], ['Paper Moon Lab']);
});

test('a word that starts later in the name still counts as a start', () => {
  const people = ['Party Time', 'Smart Art'].map((name) => ({ name, handle: 'x', category: { name: 'y' } }));
  const found = find({ words: 'art', categories: [], creators: people, most: 5 });
  assert.deepEqual(
    found.creators.map(({ name }) => name),
    ['Smart Art', 'Party Time'],
  );
});

test('every word has to match, in any order and with or without accents', () => {
  assert.deepEqual(names('moon paper'), [[], ['Paper Moon Lab']]);
  assert.deepEqual(names('moon cartoon'), [[], []]);
  assert.deepEqual(names('CAFE ete')[1], ['Café Été']);
});

test('a handle and the address of a profile find the creator', () => {
  for (const words of [
    '@papermoon',
    'https://www.tiktok.com/@papermoon',
    'youtube.com/@papermoon/videos?x=1',
    'youtube.com/c/papermoon',
    'https://instagram.com/papermoon/',
  ])
    assert.deepEqual(names(words)[1], ['Paper Moon Lab'], words);
});

test('nothing typed finds nothing', () => {
  for (const words of ['', '   ', '@', '???']) assert.deepEqual(names(words), [[], []], words);
});

test('the address of a profile works with encoded letters too', () => {
  const people = [{ name: 'Tokyo Kitchen', handle: '東京キッチン', category: { name: 'Food' } }];
  const found = (words) => find({ words, categories: [], creators: people, most: 5 }).creators.length;
  assert.equal(found('https://www.youtube.com/@東京キッチン'), 1);
  assert.equal(found(encodeURI('https://www.youtube.com/@東京キッチン/videos')), 1);
  assert.equal(found('https://www.youtube.com/@50%'), 0); // not a valid code, and still no error
});
