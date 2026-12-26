import pictures from '../src/modules/pictures/pictures.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';

import { searchPictures } from '../src/modules/pictures/search.js';

const names = ['dog-bowl', 'dog', 'bone', 'paw', 'puppy', 'fox', 'wolf', 'movie', 'class', 'house', 'glass'];

const vocabulary = {
  'dog-bowl': ['pet-feeder'],
  dog: ['puppy', 'pet'],
  bone: ['dog'],
  paw: ['dog'],
  puppy: ['dog'],
  fox: ['animal'],
  wolf: ['animal'],
  movie: ['film'],
  class: ['school'],
  house: ['home'],
  glass: ['cup'],
};

const starters = ['bulb', 'rocket'];

function search(text, limit = 16) {
  return searchPictures({
    text,
    names,
    vocabulary,
    starters,
    limit,
  });
}

test('plural dogs returns the same pictures as dog', () => {
  assert.deepEqual(search('dogs'), search('dog'));
});

test('common plural forms find their singular pictures', () => {
  assert.ok(search('puppies').includes('puppy'));
  assert.ok(search('foxes').includes('fox'));
  assert.ok(search('wolves').includes('wolf'));
  assert.ok(search('movies').includes('movie'));
  assert.ok(search('classes').includes('class'));
  assert.ok(search('houses').includes('house'));
  assert.ok(search('glasses').includes('glass'));
});

test('direct matches take priority over plural fallback', () => {
  const result = searchPictures({
    text: 'dogs',
    names: ['dogs', 'dog'],
    vocabulary: {
      dogs: [],
      dog: [],
    },
    starters,
  });

  assert.deepEqual(result, ['dogs']);
});

test('unknown plural words do not create random results', () => {
  assert.deepEqual(search('news'), []);
});

test('search limit is respected', () => {
  assert.equal(search('dogs', 1).length, 1);
});

test('empty search returns the starter pictures', () => {
  assert.deepEqual(search(''), starters);
});

test('singular names and tags in the real catalogue beat incidental substrings', () => {
  const names = Object.keys(pictures);
  const vocabulary = Object.fromEntries(names.map((name) => [name, pictures[name].tags]));
  const find = (text) => searchPictures({ text, names, vocabulary, starters });
  for (const [plural, expected] of [
    ['roses', 'flower'],
    ['houses', 'building-cottage'],
    ['movies', 'movie'],
    ['bikes', 'helmet'],
    ['horses', 'horse'],
    ['phones', 'phone'],
    ['buses', 'bus'],
  ])
    assert.ok(find(plural).includes(expected), plural);
  assert.deepEqual(find('roses'), find('rose'));
  assert.deepEqual(find('kites'), []);
  assert.equal(find('phones')[0], 'headphones');
  assert.equal(find('houses')[0], 'building-community');
  assert.equal(new Set(find('horses')).size, find('horses').length);
});

test('a plural does not turn into another word', () => {
  const names = Object.keys(pictures);
  const vocabulary = Object.fromEntries(names.map((name) => [name, pictures[name].tags]));
  const find = (text) => searchPictures({ text, names, vocabulary, starters });
  assert.deepEqual(find('toes'), []);
  assert.deepEqual(find('pies'), []);
  assert.deepEqual(find('caves'), []);
  assert.deepEqual(find('knives'), find('knife'));
});
