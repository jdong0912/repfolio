# Repfolio HIIT illustrations

The HIIT directory has one ceramic robot with a bright blue shell. The drawing carries the exercise cue. The silver tile, rim, label, chevron and hit area belong to the existing catalog row.

<img src="../app/hiit-sprint.svg" width="150" alt="Sprint"> <img src="../app/hiit-ski-erg.svg" width="150" alt="SkiErg"> <img src="../app/hiit-kettlebell-russian-twist.svg" width="150" alt="Kettlebell Russian twist"> <img src="../app/hiit-wall-ball.svg" width="150" alt="Wall ball throw">

## Draw for the list

- Compose on a transparent 240 × 240 canvas. Five drawing units equal one CSS pixel in the 48 × 48 tile. The 15 px corner radius maps to a 75-unit radius on the canvas. Leave about 4 units or more between all paint and the curved edge, including toes, rails and the ends of shadows.
- Let the long dimension span roughly 190–220 units. Use the silhouette and its centre of mass to balance the square. A horizontal plank needs open space above the back. A machine needs clear gaps in its frame.
- Pick the instant that distinguishes this exercise from its closest neighbour. Block the head, hips, contact points and prop first. Check how the grip bears the load. Match the soles to the ground, pedals or footplates. Keep the load or landing surface clear of the face.
- Prefer a three-quarter view with profile equipment. Most poses face right. Turn the helmet independently to follow the effort. A full figure is about four to five helmet heights tall. At unit scale the helmet spans about 63 units, the torso spans 68 units from shoulders to hips, and the upper and lower limbs use 41/38 and 56/54 units before foreshortening.
- Paint the far side first, then the shell, then the near action. Change the order for a hand crossing a handle or a foot behind a wheel. The two mint eyes, single visible ear disc and white boot treads are the recognition cues. The ear disc repeats the three asymmetric faces of Repfolio's [Silver Ink mark](../scripts/icons.py). When the head faces left, counter the reflection on the ear disc so the mark still reads in the original direction. Keep the surface free of text, facial features beyond the visor and third-party branding.
- Keep the kettlebell handle open around the hand. Use a broad orange panel, dark grip panels and four short stitches for a medicine ball. Rotate the complete ball with its seams and mark. Narrow crossing seams can read as a basketball.
- Use one pair of tapered strokes for speed, a curve for a swing and an arrow only where direction matters. Reserve the smaller, lower-contrast earlier pose for the two phases of the burpee. Use shallow, nested blue-grey ellipses under contacts. Omit extra scenes, labels, blurred glows and borders around the artwork.

## Light and colour

Use rounded, overlapping shells with the main highlight near the upper left of each part. The near-side forearms, helmet and shins stay light. Keep the strong dark values on the visor and the equipment. The [editable palettes](../scripts/hiit_icons.py) define the exact stops. Character gradients use a local radial centre of 32% × 19% and radius of 92%. Equipment uses a linear gradient to 65% × 100%.

| Paint | Role | Selected stops |
| --- | --- | --- |
| `ceramic` · `mist` | Near white armour and cooler far armour | `#FFFFFF` · `#E3F4FF` · `#96C7F4` |
| `coat` · `lower` | Chest, upper arms, legs and shoes | `#89EFFF` · `#47C6FF` · `#1771DF` |
| `glass` · `signal` | Curved inset visor and two vertical light capsules | `#0C2C5D` · `#091D43` · `#65FFF1` |
| `port` · mint | Connectors, wrist and ankle bands | `#1664F9` · `#52EDD8` |
| Ink · `alloy` | Handles, machine structure and fan blades | `#101F3F` · `#94B5D7` · `#294263` |
| `lake` · `ball` | Kettlebells and medicine balls respectively | `#08C7C2` · `#FF7025` |
| Sky · azure | Direction and secondary trails | `#408DFF` · `#72CCFF` |

## Pose index

| Asset | Stable key | Keep visible at 48 px |
| --- | --- | --- |
| <img src="../app/hiit-rower.svg" width="64" alt="划船机"> | `rower` | Long horizontal rail, low sliding seat, feet braced, cable to the front drum. |
| <img src="../app/hiit-ski-erg.svg" width="64" alt="滑雪机"> | `ski-erg` | Tall tower, two high pulleys and two cables pulled down with a hip hinge. |
| <img src="../app/hiit-bike.svg" width="64" alt="单车"> | `bike` | Torso low over a fixed loop handlebar, small solid flywheel. |
| <img src="../app/hiit-assault-bike.svg" width="64" alt="Assault Bike"> | `assault-bike` | More upright, one arm pushing and one pulling, large exposed fan and wind curl. |
| <img src="../app/hiit-sprint.svg" width="64" alt="冲刺"> | `sprint` | Drive knee high, opposite arm forward, rear leg extended, straight speed marks. |
| <img src="../app/hiit-kettlebell-swing.svg" width="64" alt="壶铃摇摆"> | `kettlebell-swing` | Two hands reaching forward at chest height, bell travelling up from between the legs. |
| <img src="../app/hiit-burpee-broad-jump.svg" width="64" alt="Burpee 跳远"> | `burpee-broad-jump` | Low push-up silhouette, then both feet travelling forward together into clear space. |
| <img src="../app/hiit-ladder-drill.svg" width="64" alt="Ladder Drill"> | `ladder-drill` | Alternating foot heights inside a receding flat ladder. |
| <img src="../app/hiit-wall-ball.svg" width="64" alt="药球投掷"> | `wall-ball` | Orange ball leaving raised hands for a high target. |
| <img src="../app/hiit-single-arm-kettlebell-sit-up.svg" width="64" alt="壶铃单手仰卧起坐"> | `single-arm-kettlebell-sit-up` | Feet planted, trunk rising from the floor, one arm holding the bell high. |
| <img src="../app/hiit-kettlebell-plank-pull-through.svg" width="64" alt="壶铃 Plank Pull-through"> | `kettlebell-plank-pull-through` | One hand planted, straight legs spread, bell drawn diagonally across the body. |
| <img src="../app/hiit-kettlebell-russian-twist.svg" width="64" alt="壶铃俄罗斯转体"> | `kettlebell-russian-twist` | Both feet up, torso turned away from the knees, bell low beside one hip. |
| <img src="../app/hiit-skater-jump.svg" width="64" alt="Skater Jump"> | `skater-jump` | One bent support leg, the other crossing behind, long lateral sweep. |
| <img src="../app/hiit-farmers-walk.svg" width="64" alt="农夫行走"> | `farmers-walk` | Two dumbbells at the sides, heel strike with the trailing foot lifted. |
| <img src="../app/hiit-box-jump.svg" width="64" alt="Box Jump"> | `box-jump` | Tucked knees, daylight beneath both shoes, visible top face of the raised box. |
| <img src="../app/hiit-weighted-lunge.svg" width="64" alt="负重箭步蹲"> | `weighted-lunge` | Two shoulder-height dumbbells, front shin upright, rear knee near the ground. |
| <img src="../app/hiit-medicine-ball-slam.svg" width="64" alt="药球砸地"> | `medicine-ball-slam` | Hip hinge, both arms driving down, orange ball at ground contact with impact ticks. |

## Edit and ship

1. Edit [scripts/hiit_icons.py](../scripts/hiit_icons.py) with Python 3.8+ and the standard library. Each `draw_*` function is an independent, back-to-front composition. The SVG files also expose editable groups including `profile`, `shell`, `thigh` and `forearm`. Port vector-editor path changes back to the drawing function before regenerating.
2. Position `body(shoulders, hips, head, angle, scale)`, `leg(hip, knee, ankle, shoe_angle)` and `arm(shoulder, elbow, wrist)` using projected joints. Coordinates increase right and down. Angles are clockwise degrees. Set `far=True` to cool a limb, `extended=True` for open fingers or `grip=False` to paint a separate hand over a handle. A final `save(key, transform(...))` adjusts the optical fit of the entire scene.
3. For new artwork add a drawing function and call it from `main()`. Match the trusted preset key in [hiit-model.js](../app/hiit-model.js), explicitly list `hiit-<key>.svg` in [build.js](../scripts/build.js) and extend the key fixtures. Adding a new preset to existing directories is a separate [data contract](action-library.md). Artwork changes alone require no record edits or revision changes.
4. Use only local paths, basic shapes, groups and internal gradient references. Omit scripts, event handlers, external links, fonts, embedded images, filters and user content. Paths are constructed exclusively from bundled preset keys. A stored photo wins. An unmatched key retains `/icon-hiit.svg`.
5. Regenerate and check the versioned SVGs. The normal build ships them directly through the existing precache and cache versioning. Keep illustration-only padding in [hiit.css](../app/hiit.css).

```sh
python3 scripts/hiit_icons.py
python3 scripts/hiit_icons.py --check
npm run build
npm test
npm run test:browser
ENGINE=webkit npm run test:browser
```

## Review a change

Use an isolated synthetic library at 440 × 956 CSS px, DPR 3. Compare the same WebKit list positions and search state against the base revision. Inspect the 48 px render before zooming in. Confirm 66 px rows, undisturbed labels, photo priority, unknown-key fallback and decoded icons after a cold offline restart in both engines.

For recognition tests, crop the 144 × 144 device pixels directly from unobstructed list rows. Shuffle the crops, hide the name, key, filename and neighbours, and allow repeated answers. Record the exact prompt or choices, scorer, misses and any resampling. Keep automated scores separate from human observations. Never use personal photos, records or backups.
