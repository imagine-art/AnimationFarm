// Names have dashes, and people type spaces: "ice cream" finds ice-cream.
const dashed = (text) =>
  String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');

function singularCandidates(word) {
  if (word.length < 4 || !word.endsWith('s') || word.endsWith('ss')) return [];
  const candidates = [];
  if (word.endsWith('ies')) candidates.push(word.slice(0, -3) + 'y');
  if (word.endsWith('ves')) candidates.push(word.slice(0, -3) + 'f');
  // Only these take -fe. "caves" must not find "cafe".
  if (/(?:kni|li|wi)ves$/.test(word)) candidates.push(word.slice(0, -3) + 'fe');
  // Only these endings normally take -es. Stripping it from "kites" would find "kit".
  if (/(?:s|x|z|ch|sh|o)es$/.test(word)) candidates.push(word.slice(0, -2));
  candidates.push(word.slice(0, -1));
  // Two letters are part of too many names: "toes" is not "to", and "pies" is not "py".
  return candidates.filter((candidate) => candidate.length > 2);
}

export function searchPictures({ text, names, vocabulary, starters, limit = 16 }) {
  const query = dashed(text);
  if (!query) return starters;

  function matchesFor(word) {
    const starts = [];
    const contains = [];
    let exact = false;
    for (const name of names) {
      const tagged = (vocabulary[name] ?? []).some((tag) => dashed(tag) === word);
      if (name === word || tagged) exact = true;
      if (name.startsWith(word)) starts.push(name);
      else if (name.includes(word) || tagged) contains.push(name);
    }
    return { matches: [...starts, ...contains], exact };
  }

  const direct = matchesFor(query);
  if (names.includes(query) || direct.matches.length >= limit) return direct.matches.slice(0, limit);

  // "phones" finds "headphones" directly. Keep it first, then include pictures for "phone".
  // Prefer a whole name or tag ("rose") over an incidental substring ("ros" in "cross").
  let fallback;
  for (const candidate of singularCandidates(query)) {
    const { matches, exact } = matchesFor(candidate);
    if (exact) return [...new Set([...direct.matches, ...matches])].slice(0, limit);
    if (matches.length) fallback ??= matches;
  }
  return (direct.matches.length ? direct.matches : (fallback ?? [])).slice(0, limit);
}
