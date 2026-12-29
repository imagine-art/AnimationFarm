// Phone apps cover the edges of a reel with buttons. Pictures stay between these two, in points of 1080.
export const LEFT = 60;
export const RIGHT = 960;

// Where a picture of `half` its width goes, so that all of it shows. `view` is half of what the camera sees there.
export function inside(x, half, view) {
  const low = (LEFT / 540 - 1) * view + half;
  const high = (RIGHT / 540 - 1) * view - half;
  return low > high ? (low + high) / 2 : Math.min(high, Math.max(low, x));
}
