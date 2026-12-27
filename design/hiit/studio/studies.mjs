// Staging area for new drawings. Do not register experiments in the app.
import { lateralRaise } from '../examples/lateral-raise.mjs';

export const studies = {
  'lateral-raise': {
    name: '哑铃侧平举',
    paint: lateralRaise,
    frame: { kou: [32, 55, 1.17], dang: [24, 136, 1.19] },
  },
};
