// describe.js — say how to make a new one.
// A style is what `publish` writes and `route` reads: no names, no footage, no logo, only the
// numbers of a category plus the words a caller supplies for them.
import { centreOf, distance } from './fingerprint.js';

const round = (value) => Math.round(value * 1000) / 1000;

// One line per label: which side of the middle this category sits on, and by how much.
export function traits(category, labels = []) {
  const centre = category.centre ?? centreOf(category.vectors ?? []);
  return labels.map((label, index) => {
    const value = centre[index] ?? 0;
    const side = value >= label?.middle ? 'high' : 'low';
    const word = side === 'high' ? label.high : label.low;
    return {
      label: label?.name ?? `dimension ${index}`,
      side,
      value: round(value),
      phrase: word ?? null,
    };
  });
}

// The name is derived, never stored: a rename changes only `name` on the category, not links.
export function nameFor(category, labels = []) {
  const said = traits(category, labels)
    .filter((trait) => trait.phrase)
    .map((trait) => trait.phrase);
  return said.length ? said.join(', ') : `${category.space} ${category.id}`;
}

export function describe(category, { labels = [], name = null } = {}) {
  if (!category) throw new Error('a style needs a category');
  const vectors = category.vectors ?? [];
  const centre = category.centre ?? centreOf(vectors);
  const distances = vectors.map((vector) => distance(vector, centre));
  return {
    id: category.id,
    space: category.space,
    name: name ?? category.name ?? nameFor(category, labels),
    status: category.status,
    size: category.members?.length ?? 0,
    creators: [...(category.creators ?? [])],
    centre: centre.map(round),
    spread: round(distances.length ? Math.max(...distances) : 0),
    reach: round(category.reach ?? 0),
    traits: traits(category, labels),
    text: summarise(category, labels),
  };
}

// One sentence for a person. Numbers only; the words come from the caller's labels.
export function summarise(category, labels = []) {
  const said = traits(category, labels).filter((trait) => trait.phrase);
  const count = category.members?.length ?? 0;
  const makers = category.creators?.length ?? 0;
  const who = makers === 1 ? 'one creator' : `${makers} creators`;
  if (!said.length) return `${count} videos from ${who}, ${category.space}`;
  return `${count} videos from ${who}: ${said.map((trait) => trait.phrase).join(', ')}`;
}
