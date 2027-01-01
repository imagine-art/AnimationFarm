// fingerprint.js — the numbers `measure` hands to `group`, and the maths over them.
// A fingerprint is { id, creator, space, vector }: one sample, one creator, one measuring
// model (`space`), one vector of numbers. Vectors from different spaces are never compared.

const NUMBER = (value) => typeof value === 'number' && Number.isFinite(value);
export const EPSILON = 1e-9;

// Throws instead of returning partial data: a wrong fingerprint would poison a category.
export function check(fingerprint) {
  const { id, creator, space, vector } = fingerprint ?? {};
  if (typeof id !== 'string' || !id) throw new Error('fingerprint needs an id');
  if (typeof creator !== 'string' || !creator) throw new Error(`${id} needs a creator`);
  if (typeof space !== 'string' || !space) throw new Error(`${id} needs a space`);
  if (!Array.isArray(vector) || vector.length === 0 || !vector.every(NUMBER))
    throw new Error(`${id} needs a vector of finite numbers`);
  return fingerprint;
}

export const sameSpace = (a, b) => Boolean(a) && Boolean(b) && a.length === b.length;

// Euclidean distance. Callers compare only vectors from one space (see sameSpace).
export function distance(a, b) {
  if (!sameSpace(a, b)) throw new Error('vectors from different spaces cannot be compared');
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

// The middle of a group, which is what `group` places categories by.
export function centreOf(vectors) {
  if (!vectors.length) throw new Error('a centre needs at least one vector');
  const width = vectors[0].length;
  const centre = new Array(width).fill(0);
  for (const vector of vectors) {
    if (vector.length !== width) throw new Error('vectors from different spaces cannot be mixed');
    for (let i = 0; i < width; i += 1) centre[i] += vector[i];
  }
  return centre.map((total) => total / vectors.length);
}

// How far the members sit from the centre: the reach a category would cover.
export function spreadOf(vectors, centre = centreOf(vectors)) {
  if (!vectors.length) return 0;
  return Math.max(...vectors.map((vector) => distance(vector, centre)));
}

// Sorts by id so a run over the same records always builds the same tree.
export const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
