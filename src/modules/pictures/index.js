// Job: know every picture and find them by word.
// Out: plain data only. Names, search words and outline paths.

import pictures from './pictures.json';
import { searchPictures } from './search.js';

export { addOwnPicture, isOwnName, ownPicture, ownPictureFile, ownPictures, restoreOwnPicture } from './own.js';

const STARTERS = ['bulb', 'rocket', 'heart', 'dog', 'tree', 'coin', 'clock', 'trophy'];
const names = Object.keys(pictures);

// { coffee: ['drink', 'mug', ...], ... }
export const vocabulary = Object.fromEntries(names.map((name) => [name, pictures[name].tags]));

// ['M3 14c.83 ...', ...] SVG paths on a 24 by 24 grid.
export const pathsOf = (name) => pictures[name].d;

export const hasPicture = (name) => Object.hasOwn(pictures, name);

export function search({ text, limit = 16 }) {
  return searchPictures({
    text,
    limit,
    names,
    vocabulary,
    starters: STARTERS,
  });
}
