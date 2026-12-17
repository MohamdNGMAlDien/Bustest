// Traffic light timing. A pure function of time, so every client (and the future server)
// sees exactly the same light colour at the same moment.

/** @returns 'green' | 'yellow' | 'red' */
export function lightState(sign, t) {
  const { green, yellow, red, offset = 0 } = sign.cycle;
  const total = green + yellow + red;
  const p = (((t + offset) % total) + total) % total;
  if (p < green) return 'green';
  if (p < green + yellow) return 'yellow';
  return 'red';
}
