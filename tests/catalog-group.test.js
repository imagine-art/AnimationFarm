// group and describe: which videos are made the same way, and how to say it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { centreOf, check, distance, sameSpace, spreadOf } from '../src/modules/catalog/fingerprint.js';
import { emptyTree, group, membership, merge, split } from '../src/modules/catalog/group.js';
import { describe, nameFor, traits } from '../src/modules/catalog/describe.js';

const finger = (id, creator, vector, space = 'v1') => ({ id, creator, space, vector });
const tree = (reach) => emptyTree({ space: 'v1', reach });
const LABELS = [
  { name: 'cutout', middle: 0.5, low: 'photographic', high: 'paper cutouts' },
  { name: 'talk', middle: 0.5, low: 'silent', high: 'talking head' },
];

test('a fingerprint must carry an id, a creator, a space and finite numbers', () => {
  assert.throws(() => check({ creator: 'a', space: 'v1', vector: [1] }), /needs an id/);
  assert.throws(() => check(finger('a', 'a', 'v1')), /needs a vector/);
  assert.throws(() => check(finger('a', 'a', [1, NaN])), /finite numbers/);
  assert.equal(check(finger('a', 'a', [1, 2])).creator, 'a');
});

test('distance and centre are the maths the rest is built on', () => {
  assert.equal(distance([0, 0], [3, 4]), 5);
  assert.deepEqual(
    centreOf([
      [1, 2],
      [3, 4],
    ]),
    [2, 3],
  );
  assert.equal(spreadOf([[0], [2]], [1]), 1);
  assert.equal(sameSpace([1, 2], [1, 2]), true);
  assert.equal(sameSpace([1, 2], [1, 2, 3]), false);
  assert.throws(() => distance([1], [1, 2]), /different spaces/);
});

test('videos made the same way join one category, and it settles with a second creator', () => {
  const t = group(tree(0.3), [
    finger('b', 'ana', [0.9, 0.1]),
    finger('a', 'ana', [0.95, 0.05]),
    finger('c', 'bed', [0.92, 0.08]),
  ]);
  assert.equal(t.categories.length, 1);
  assert.equal(t.categories[0].members.length, 3);
  assert.equal(t.categories[0].status, 'settled');
  assert.deepEqual(t.categories[0].creators, ['ana', 'bed']);
});

test('a video that is not close enough starts its own category, and one creator keeps it new', () => {
  const t = group(tree(0.2), [finger('a', 'ana', [0.9, 0.1]), finger('b', 'bed', [0.1, 0.9])]);
  assert.equal(t.categories.length, 2);
  assert.equal(
    t.categories.every((category) => category.status === 'new'),
    true,
  );
});

test('the biggest share names the main category for each creator', () => {
  const t = group(tree(0.2), [
    finger('a', 'ana', [0.9, 0.1]),
    finger('b', 'ana', [0.9, 0.1]),
    finger('c', 'ana', [0.9, 0.1]),
    finger('d', 'ana', [0.1, 0.9]),
  ]);
  const rows = membership(t);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].total, 4);
  assert.equal(rows[0].main, rows[0].categories[0].id);
  assert.equal(rows[0].categories[0].count, 3);
  assert.equal(Math.round(rows[0].categories[0].share * 100), 75);
  assert.equal(Math.round(rows[0].categories[1].share * 100), 25);
});

test('a merge keeps the old record, points at the other, and moves the members', () => {
  const t = group(tree(0.05), [finger('a', 'ana', [0.9, 0.1]), finger('b', 'bed', [0.2, 0.8])]);
  const [first, second] = t.categories.map((category) => category.id);
  merge(t, second, first);
  const gone = t.categories.find((category) => category.id === second);
  assert.equal(gone.status, 'merged');
  assert.equal(gone.mergedInto, first);
  assert.equal(gone.members.length, 0);
  assert.equal(t.categories.find((category) => category.id === first).members.length, 2);
});

test('a split gives a category two children and keeps it as their parent', () => {
  const t = group(tree(0.9), [
    finger('a', 'ana', [0.9, 0.1]),
    finger('b', 'bed', [0.88, 0.12]),
    finger('c', 'cid', [0.86, 0.14]),
    finger('d', 'dee', [0.84, 0.16]),
  ]);
  const one = t.categories[0];
  assert.equal(one.members.length, 4);
  const byId = Object.fromEntries(one.members.map((member) => [member.id, member]));
  const children = split(t, one.id, [
    [byId.a, byId.b],
    [byId.c, byId.d],
  ]);
  assert.equal(children.length, 2);
  assert.deepEqual(
    one.splitInto,
    children.map((child) => child.id),
  );
  assert.equal(one.members.length, 0);
  assert.equal(
    children.every((child) => child.parent === one.id),
    true,
  );
});

test('the tree does not depend on the order the fingerprints arrive in', () => {
  const records = [finger('c', 'cid', [0.2, 0.8]), finger('a', 'ana', [0.9, 0.1]), finger('b', 'bed', [0.5, 0.5])];
  const shape = (t) => t.categories.map((category) => category.members.map((member) => member.id).join(' '));
  assert.deepEqual(shape(group(tree(0.3), [...records].reverse())), shape(group(tree(0.3), records)));
});

test("a style says how the category is made, in the caller's words", () => {
  const t = group(tree(0.3), [finger('a', 'ana', [0.9, 0.1]), finger('b', 'bed', [0.95, 0.05])]);
  const style = describe(t.categories[0], { labels: LABELS });
  assert.equal(style.id, t.categories[0].id);
  assert.equal(style.size, 2);
  assert.equal(style.name, 'paper cutouts, silent');
  assert.equal(style.text, '2 videos from 2 creators: paper cutouts, silent');
  assert.equal(traits(t.categories[0], LABELS)[1].side, 'low');
  assert.equal(nameFor({ ...t.categories[0], name: 'renamed' }, LABELS), 'paper cutouts, silent');
});
