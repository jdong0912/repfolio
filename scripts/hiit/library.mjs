import { studio } from './characters.mjs';
import { track } from './track.mjs';
import { bells } from './bells.mjs';
import { carryPlates } from './carry.mjs';
import { medicinePlates } from './medicine.mjs';
import { jumps } from './jumps.mjs';
import { ergs } from './erg.mjs';
import { cycles } from './cycles.mjs';
export const plates = { ...track, ...bells, ...carryPlates, ...medicinePlates, ...jumps, ...ergs, ...cycles };
export function draw(character, key, layout) {
  const st = studio(character);
  const [x, y, scale] = layout;
  st.group('scene', st.at(x, y, 0, scale), () => plates[key](st));
  return st.svg(1000, 1000);
}
