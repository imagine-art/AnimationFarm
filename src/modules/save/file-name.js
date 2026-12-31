// The name of a file comes from the first words of the reel, with plain letters only.
export function fileName(line) {
  const plain = line
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, '');
  return ['animationfarm', ...(plain.match(/[a-z0-9]+/g)?.slice(0, 4) ?? [])].join('-');
}
