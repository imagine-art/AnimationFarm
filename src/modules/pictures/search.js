// Job: find pictures using direct words and common plural forms.
// Out: matching picture names only.

const dashed = (text) =>
  String(text ?? '').trim().toLowerCase().replace(/\s+/g, '-');

// Generate possible singular forms of common English plurals.
// These are candidates, not guaranteed English word conversions.
export function singularCandidates(word) {
  const candidates = [];
  const add = (candidate) => {
    if (candidate !== word && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  };

  // puppy -> puppies
  if (word.endsWith('ies') && word.length > 4) {
    add(`${word.slice(0, -3)}y`);
  }

  // wolf -> wolves; knife -> knives
  if (word.endsWith('ves') && word.length > 4) {
    add(`${word.slice(0, -3)}f`);
    add(`${word.slice(0, -3)}fe`);
  }

  // fox -> foxes; class -> classes
  if (word.endsWith('es') && word.length > 4) {
    add(word.slice(0, -2));
  }

  // dog -> dogs; cat -> cats
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) {
    add(word.slice(0, -1));
  }

  return candidates;
}

function matchesFor(query, names, vocabulary) {
  const starts = names.filter((name) => name.startsWith(query));

  const contains = names.filter(
    (name) =>
      !name.startsWith(query) &&
      (
        name.includes(query) ||
        (vocabulary[name] ?? []).some((tag) => dashed(tag) === query)
      ),
  );

  return [...starts, ...contains];
}

export function searchPictures({
  text,
  names,
  vocabulary,
  starters,
  limit = 16,
}) {
  const query = dashed(text);

  if (!query) return starters;

  // Preserve existing behaviour: direct matches always come first.
  const directMatches = matchesFor(query, names, vocabulary);

  if (directMatches.length > 0) {
    return directMatches.slice(0, limit);
  }

  // Only try singular forms when the original search finds nothing.
  for (const candidate of singularCandidates(query)) {
    const matches = matchesFor(candidate, names, vocabulary);

    // Only accept a singular form if it actually matches our picture data.
    if (matches.length > 0) {
      return matches.slice(0, limit);
    }
  }

  return [];
}