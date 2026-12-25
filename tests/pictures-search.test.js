import test from 'node:test';
import assert from 'node:assert/strict';

import { searchPictures } from '../src/modules/pictures/search.js';

const names = [
  'dog-bowl',
  'dog',
  'bone',
  'paw',
  'puppy',
  'fox',
  'wolf',
  'movie',
  'class',
  'house',
  'glass',
];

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