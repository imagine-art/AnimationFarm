// Chooses the colours of a GIF, which can hold 256. Median cut: the box with the widest mix of colours is cut in two
// until there are enough.
// In:  { count, sums, most }   for each of 65,536 rough colours how often it is there, and the sums of its exact red, green and blue
// Out: { palette, numberOf }   red, green and blue of each chosen colour in a row, and the number of the best one for each rough colour
export function chooseColours({ count, sums, most }) {
  const used = [];
  for (let cell = 0; cell < count.length; cell++) if (count[cell]) used.push(cell);
  const mean = sums.map((sum) => Float32Array.from(sum, (value, cell) => (count[cell] ? value / count[cell] : 0)));
  const boxes = [boxOf(used)];
  while (boxes.length < most) {
    const widest = boxes.reduce((best, box) => (box.spread > best.spread ? box : best));
    if (!widest.spread) break; // every colour has its own place
    boxes.splice(boxes.indexOf(widest), 1, ...cut(widest));
  }

  function boxOf(cells) {
    let weight = 0;
    const total = [0, 0, 0];
    for (const cell of cells) {
      weight += count[cell];
      for (let c = 0; c < 3; c++) total[c] += sums[c][cell];
    }
    const centre = total.map((value) => value / weight);
    // How much all of the pixels differ from the middle, for each of the three. Green counts most, as it does for the eye.
    const off = [0, 0, 0];
    for (const cell of cells)
      for (let c = 0; c < 3; c++) off[c] += count[cell] * (mean[c][cell] - centre[c]) ** 2 * [0.3, 0.59, 0.11][c];
    const axis = off.indexOf(Math.max(...off));
    return { cells, centre, axis, spread: cells.length > 1 ? off[axis] : 0 };
  }
  function cut({ cells, centre, axis }) {
    const low = cells.filter((cell) => mean[axis][cell] <= centre[axis]);
    const high = cells.filter((cell) => mean[axis][cell] > centre[axis]);
    return low.length && high.length ? [boxOf(low), boxOf(high)] : [{ cells, centre, axis, spread: 0 }];
  }

  const palette = Uint8Array.from(boxes.flatMap(({ centre }) => centre.map(Math.round)));
  const numberOf = new Uint8Array(count.length);
  for (const cell of used) {
    let nearest = Infinity;
    for (let n = 0; n < boxes.length; n++) {
      const [r, g, b] = [0, 1, 2].map((c) => mean[c][cell] - palette[n * 3 + c]);
      const far = 0.3 * r * r + 0.59 * g * g + 0.11 * b * b;
      if (far < nearest) [nearest, numberOf[cell]] = [far, n];
    }
  }
  return { palette, numberOf };
}
