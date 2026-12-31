// The name of a file comes from the first words of the reel, with plain letters only. A part of a series has its number.
export const nameOf = ({ scenes, part }) => fileName(scenes[0].line, part?.number);

function fileName(line, part) {
  const plain = line
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, '');
  const words = plain.match(/[a-z0-9]+/g)?.slice(0, 4) ?? [];
  return ['animationfarm', ...(part ? [`part-${part}`] : []), ...words].join('-');
}
