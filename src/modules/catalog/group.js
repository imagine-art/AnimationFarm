// group.js — decide which videos are made the same way.
// Rules from docs/architecture.md ("Categories"): follow the closest categories from the top
// down, join the first category whose centre is within its reach, otherwise start a new one.
import { byId, centreOf, check, distance } from './fingerprint.js';

export const REACH = 0.25;

const live = (category) => category.status !== 'merged';

// The nearest category that is close enough, or undefined when none is.
function closest(categories, vector, fallback) {
  let best;
  let bestDistance = Infinity;
  for (const category of categories) {
    if (!live(category) || category.space !== fallback) continue;
    const apart = distance(vector, category.centre);
    if (apart <= category.reach && apart < bestDistance) {
      best = category;
      bestDistance = apart;
    }
  }
  return best;
}

function centre(category) {
  return category.vectors.length ? centreOf(category.vectors) : category.centre;
}

function refresh(category) {
  category.centre = centre(category);
  category.creators = [...new Set(category.members.map((member) => member.creator))].sort();
  category.status = category.creators.length >= 2 ? 'settled' : 'new';
}

export function emptyTree({ space, reach = REACH } = {}) {
  if (!space) throw new Error('a tree needs a space');
  return { space, reach, categories: [], count: 0 };
}

export function join(tree, category, fingerprint) {
  category.members.push(fingerprint);
  category.vectors.push(fingerprint.vector);
  refresh(category);
  return category;
}

export function start(tree, fingerprint, parent = null) {
  const category = {
    id: `${tree.space}:c${++tree.count}`,
    space: tree.space,
    parent: parent?.id ?? null,
    children: [],
    name: null,
    status: 'new',
    reach: parent?.reach ?? tree.reach,
    centre: [...fingerprint.vector],
    vectors: [fingerprint.vector],
    members: [fingerprint],
    creators: [fingerprint.creator],
  };
  tree.categories.push(category);
  parent?.children.push(category);
  return category;
}

// Fills a tree from fingerprints. The same records in the same order always give the same tree.
export function group(tree, fingerprints) {
  const wanted = tree.space;
  for (const fingerprint of [...fingerprints].sort(byId)) {
    if (fingerprint.space !== wanted) throw new Error(`${fingerprint.id} is in ${fingerprint.space}, not ${wanted}`);
    check(fingerprint);
    let level = tree.categories.filter((category) => category.parent === null);
    let target;
    for (;;) {
      const near = closest(level, fingerprint.vector, wanted);
      if (!near) break;
      target = near;
      if (!near.children.length) break;
      level = near.children;
    }
    if (target) join(tree, target, fingerprint);
    else start(tree, fingerprint);
  }
  return tree;
}

// The biggest share is the main category; the rest are reported as they are.
export function membership(tree) {
  const shares = new Map();
  for (const category of tree.categories) {
    if (!live(category)) continue;
    for (const member of category.members) {
      const row = shares.get(member.creator) ?? { creator: member.creator, total: 0, categories: [] };
      row.total += 1;
      const known = row.categories.find((entry) => entry.id === category.id);
      if (known) known.count += 1;
      else row.categories.push({ id: category.id, name: category.name, count: 1 });
      shares.set(member.creator, row);
    }
  }
  return [...shares.values()]
    .map((row) => ({
      ...row,
      main: [...row.categories].sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1))[0].id,
      categories: row.categories
        .map((entry) => ({ ...entry, share: entry.count / row.total }))
        .sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1)),
    }))
    .sort((a, b) => (a.creator < b.creator ? -1 : 1));
}

// A later category turns out to be the same one: it keeps its record and points at the other.
export function merge(tree, fromId, intoId) {
  const from = tree.categories.find((category) => category.id === fromId);
  const into = tree.categories.find((category) => category.id === intoId);
  if (!from || !into) throw new Error('both categories must exist');
  if (from === into) throw new Error('a category cannot merge into itself');
  from.status = 'merged';
  from.mergedInto = into.id;
  for (const member of from.members) into.members.push(member);
  into.vectors.push(...from.vectors);
  from.members = [];
  from.vectors = [];
  for (const child of from.children) child.parent = into.id;
  into.children.push(...from.children);
  from.children = [];
  refresh(into);
  return into;
}

// One category holds two ways of making videos: it gets two children and stays their parent.
export function split(tree, id, partitions) {
  const parent = tree.categories.find((category) => category.id === id);
  if (!parent) throw new Error('that category does not exist');
  if (partitions.length < 2) throw new Error('a split needs at least two groups');
  const children = partitions.map((members) => start(tree, members[0], parent));
  partitions.forEach((members, index) => {
    for (const member of members.slice(1)) join(tree, children[index], member);
  });
  parent.members = [];
  parent.vectors = [];
  parent.centre = centreOf(children.flatMap((child) => child.vectors));
  parent.splitInto = children.map((child) => child.id);
  return children;
}
