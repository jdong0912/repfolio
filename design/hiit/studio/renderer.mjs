// Emit clean SVG, or JSON with the model coordinates and projected joints.
import { readFileSync, statSync } from 'node:fs';
import { initial, checked, render } from './engine.mjs';

const [arg, role, key, ...rest] = process.argv.slice(2);
const json = (value) => console.log(JSON.stringify(value, null, 2));
if (arg === '--init' && key && !rest.length) {
  json(checked(initial(role, key)));
} else if (arg && !key && (arg === '--points' ? role : !role && !arg.startsWith('--'))) {
  const file = role || arg;
  if (statSync(file).size > 16384) throw Error('Unrecognized file format');
  const { svg, ...data } = render(JSON.parse(readFileSync(file, 'utf8')));
  if (role) json(data);
  else process.stdout.write(svg);
} else {
  throw new Error(
    'Usage: node design/hiit/studio/renderer.mjs --init <role> <icon_key> | [--points] <pose.json>',
  );
}
