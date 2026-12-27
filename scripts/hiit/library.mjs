import { studio } from './characters.mjs';
import { track } from './track.mjs';
import { bells } from './bells.mjs';
import { carryPlates } from './carry.mjs';
import { medicinePlates } from './medicine.mjs';
import { jumps } from './jumps.mjs';
import { ergs } from './erg.mjs';
import { cycles } from './cycles.mjs';
import { drawings as presses } from './strength/press.mjs';
import { drawings as arms } from './strength/arms.mjs';
import { drawings as barbells } from './strength/barbell.mjs';
import { drawings as loaded } from './strength/load.mjs';
import { drawings as bodyweight } from './strength/body.mjs';
import { drawings as fly } from './strength/fly.mjs';
import { drawings as rows } from './strength/rows.mjs';
import { drawings as guided } from './strength/guided.mjs';

export const plates = {
  ...track, ...bells, ...carryPlates, ...medicinePlates, ...jumps, ...ergs, ...cycles,
  ...presses, ...arms, ...barbells, ...loaded, ...bodyweight, ...fly, ...rows, ...guided,
};
export function draw(character, key, layout) {
  const st = studio(character);
  const [x, y, scale] = layout;
  st.group('scene', st.at(x, y, 0, scale), () => plates[key](st));
  return st.svg(1000, 1000);
}
