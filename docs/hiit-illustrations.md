# Repfolio exercise illustrations

Repfolio has 51 registered illustrations. The original 17 scenes have two independent masters each. **Kou** (阿扣) is the default build. **Dang** (小铛) is the alternative. The [34 strength scenes](../design/hiit/strength.zh.md) have one Kou master each, used by both builds. Each build ships one SVG per key at the same URL. All 68 masters are editable in the offline studio.

A registry entry makes art available in the picker for strength and HIIT. It neither creates a catalog record nor matches by name. For instance, the sandbag uses `sandbag-lunge` while the permanent HIIT preset keeps `weighted-lunge`. A local photo takes priority over the explicit binding.

[中文创作手册与离线工作台](../design/hiit/README.md) · [造型与配色](../design/hiit/drawing.zh.md) · [角色部件与连接点](../design/hiit/parts/README.md)

## Model sheets

### A · Kou

<img src="../art/hiit/kou.svg" width="880" alt="Kou from the front, at three quarters, in profile, from behind, thinking and greeting">

Kou listens with one hinge tilted down. Keep the wide tin lid, folded handle, two round side hinges and slightly off-centre smile. The front model is 744 units high, about **3.34 head heights**. The head including the hinges and tab measures about 379 × 223. Preserve the gap between a raised glove and the nearest hinge. Keep the cream service hatch low on the blue-grey body. Round boots have a separate cuff.

### C · Dang

<img src="../art/hiit/dang.svg" width="880" alt="Dang from the front, at three quarters, in profile, from behind, shy and saluting">

Dang wears the expression in the eyes and the tilt of the bell. The round face sits inside the rim. Keep the face free of a mouth and brows. One lever pivots at the crown. Let it lag the head turn. The front model is 697 units high, about **2.45 head heights**. The head including the lever measures about 327 × 284. Preserve the concertina neck, short shins and domed boots. Open up the knee angle where the cuff would hide the joint.

These measurements describe the standing turnarounds. In a pose, foreshorten individual limb segments and set the contacts again for each build. Never stretch the finished drawing to fit the tile. The two six-view sheets are editable SVGs. The [character source](../scripts/hiit/characters.mjs) also produces a single view through `studio('dang', { model: true }).modelSheet('greet')`. Choose `front`, `turn`, `profile`, `back`, `think` or `greet`. Create a fresh studio for each file.

## Paint and scale

| Surface | Base | Light | Shadow |
| --- | --- | --- | --- |
| Kou · mist blue | `#86949D` | `#ABB6BC` | `#606C74` |
| Kou · tin face | `#D1D1CF` | `#DDDDDA` | `#A2A3A4` |
| Dang · fired clay | `#A48A80` | `#C3ABA0` | `#765F59` |
| Dang · oat collar | `#CCBFB1` | `#DED5CA` | `#A99A8D` |
| Limbs · putty | `#D2C7BB` | `#E0D7CB` | `#A79B91` |
| Cast iron · jade | `#548982` | `#91B4AA` | `#345E5A` |
| Medicine ball · leather | `#B67F54` | `#D7AC7D` | `#865942` |

- Draw rounded, closed forms against transparency. Give each shell a small upper-left highlight and one lower shadow. Use warm carbon `#292727` for the contour and `#201F1F` for the eyes. Reserve dark solids for the eyes, joints, grips and soles.
- The three offset chest vents echo Repfolio's [silver mark](../scripts/icons.py). Repeat them once on a cast bell, wooden box or stitched ball. Keep the handle aperture open. Use broad leather panels and short stitches on a medicine ball. Omit lettering and brands.
- Give each motion one dominant direction. Use a short pair of tapered strokes for speed. When direction changes the reading, use a curved arrow in muted teal `#527F82`. Keep earlier phases in the quiet blue-grey range reserved for the burpee. Use shallow contact ellipses. Leave an airborne foot visibly clear of its shadow.
- The 1000-unit square maps to **48 × 48 CSS px**, with a 15 px corner radius in the list. The corner radius in drawing space is 312.5. Allow about 20 units or more to the *curved* edge at the closest extremity, including speed marks and cast shadows. Keep the long side around 830–960 units. Give the large fan more air and let a long plank use the full width.
- At DPR 3 the drawing spans **144 × 144 device pixels**. The main stroke grows from 3.25 model units on the reference sheet to 8.15 on the exercise, before the scene scale. Enlarge the eye ovals for the list. Hide fine screw slots. Keep the existing tile, rim, text, chevron and hit target in the app.

## Pose index

| Kou | Dang | Stable key | Decisive instant |
| --- | --- | --- | --- |
| <img src="../art/hiit/kou/hiit-rower.svg" width="64" alt="划船机"> | <img src="../art/hiit/dang/hiit-rower.svg" width="64" alt="划船机"> | `rower` | Keep the low seat on a long rail. Run a taut handle cable into the closed drum and brace the boots against the footplate. |
| <img src="../art/hiit/kou/hiit-ski-erg.svg" width="64" alt="滑雪机"> | <img src="../art/hiit/dang/hiit-ski-erg.svg" width="64" alt="滑雪机"> | `ski-erg` | Hinge forward beneath two high pulleys. Separate the grips, keep the cables taut and show the flywheel housing attached to the upright. |
| <img src="../art/hiit/kou/hiit-bike.svg" width="64" alt="单车"> | <img src="../art/hiit/dang/hiit-bike.svg" width="64" alt="单车"> | `bike` | Lean low over a fixed loop handlebar. Show a small solid flywheel and feet on opposite pedals. |
| <img src="../art/hiit/kou/hiit-assault-bike.svg" width="64" alt="Assault Bike"> | <img src="../art/hiit/dang/hiit-assault-bike.svg" width="64" alt="Assault Bike"> | `assault-bike` | Sit taller. Stagger both push–pull handles, expose the large bladed fan and leave air above the wheel. |
| <img src="../art/hiit/kou/hiit-sprint.svg" width="64" alt="冲刺"> | <img src="../art/hiit/dang/hiit-sprint.svg" width="64" alt="冲刺"> | `sprint` | Lift the driving knee, swing the opposite arm forward and leave daylight under both boots. |
| <img src="../art/hiit/kou/hiit-kettlebell-swing.svg" width="64" alt="壶铃摇摆"> | <img src="../art/hiit/dang/hiit-kettlebell-swing.svg" width="64" alt="壶铃摇摆"> | `kettlebell-swing` | At the top of the swing the hips extend and both hands hold one bell out at chest height. |
| <img src="../art/hiit/kou/hiit-burpee-broad-jump.svg" width="64" alt="Burpee 跳远"> | <img src="../art/hiit/dang/hiit-burpee-broad-jump.svg" width="64" alt="Burpee 跳远"> | `burpee-broad-jump` | An earlier push-up in muted ink precedes the two-foot jump. Carry the feet forward across open ground. |
| <img src="../art/hiit/kou/hiit-ladder-drill.svg" width="64" alt="Ladder Drill"> | <img src="../art/hiit/dang/hiit-ladder-drill.svg" width="64" alt="Ladder Drill"> | `ladder-drill` | Place the near foot between rungs. Lift the other knee above the receding flat ladder. |
| <img src="../art/hiit/kou/hiit-wall-ball.svg" width="64" alt="药球投掷"> | <img src="../art/hiit/dang/hiit-wall-ball.svg" width="64" alt="药球投掷"> | `wall-ball` | The stitched ball has just left both hands and is still climbing toward a high target. |
| <img src="../art/hiit/kou/hiit-single-arm-kettlebell-sit-up.svg" width="64" alt="壶铃单手仰卧起坐"> | <img src="../art/hiit/dang/hiit-single-arm-kettlebell-sit-up.svg" width="64" alt="壶铃单手仰卧起坐"> | `single-arm-kettlebell-sit-up` | Anchor both boots, roll the trunk up and stack the bell over one shoulder. Extend the free arm. |
| <img src="../art/hiit/kou/hiit-kettlebell-plank-pull-through.svg" width="64" alt="壶铃 Plank Pull-through"> | <img src="../art/hiit/dang/hiit-kettlebell-plank-pull-through.svg" width="64" alt="壶铃 Plank Pull-through"> | `kettlebell-plank-pull-through` | Support on a palm and two separated toes. Reach below the chest and drag the bell across the floor. |
| <img src="../art/hiit/kou/hiit-kettlebell-russian-twist.svg" width="64" alt="壶铃俄罗斯转体"> | <img src="../art/hiit/dang/hiit-kettlebell-russian-twist.svg" width="64" alt="壶铃俄罗斯转体"> | `kettlebell-russian-twist` | Balance on the seat with both heels up. Rotate away from the knees and bring the bell low beside one hip. |
| <img src="../art/hiit/kou/hiit-skater-jump.svg" width="64" alt="Skater Jump"> | <img src="../art/hiit/dang/hiit-skater-jump.svg" width="64" alt="Skater Jump"> | `skater-jump` | Land on one bent leg, cross the free leg behind and sweep the arms across the body. |
| <img src="../art/hiit/kou/hiit-farmers-walk.svg" width="64" alt="农夫行走"> | <img src="../art/hiit/dang/hiit-farmers-walk.svg" width="64" alt="农夫行走"> | `farmers-walk` | Keep one dumbbell down by each side, arms long and shoulders level. Show a stride and the lifted trailing foot. |
| <img src="../art/hiit/kou/hiit-box-jump.svg" width="64" alt="Box Jump"> | <img src="../art/hiit/dang/hiit-box-jump.svg" width="64" alt="Box Jump"> | `box-jump` | Tuck both knees. Leave room between the soles and the top plane of the slotted wooden box. |
| <img src="../art/hiit/kou/hiit-weighted-lunge.svg" width="64" alt="负重箭步蹲"> | <img src="../art/hiit/dang/hiit-weighted-lunge.svg" width="64" alt="负重箭步蹲"> | `weighted-lunge` | Rest the bar across the upper back. Keep the front shin upright and the back knee just off the floor. |
| <img src="../art/hiit/kou/hiit-medicine-ball-slam.svg" width="64" alt="药球砸地"> | <img src="../art/hiit/dang/hiit-medicine-ball-slam.svg" width="64" alt="药球砸地"> | `medicine-ball-slam` | Hinge at the hip and drive the ball down with both arms. Set the bottom seam on the impact shadow. |

## Draw the next pose

1. Block in the supports, endpoints of the load and direction of travel. Check the pose at 48 px next to its closest neighbour. Use three-quarter faces and profile machines so the action stays clear.
2. Start from a related scene such as [sprint](../scripts/hiit/track.mjs) or [the swing](../scripts/hiit/bells.mjs). The [actor](../scripts/hiit/actor.mjs) takes a collar centre `top`, clockwise torso angle `lean`, shoulder and hip projection factors `spread` and `hipSpread`, a head centre `headAt` and an independent head angle `angle`. Positive x points right and positive y points down. Set `face.look` to shift both eyes together. Adjust the lever with `face.lever`.
3. Paint the far arm and leg, chest, head, then the near action. Reorder these layers where limbs pass behind props. Each leg runs from hip through knee to `[soleX, soleY, rotation, facing, scale]`. Each arm runs from shoulder through elbow to the grip centre. Draw through the palm with `beforeHand` or use `hideHand` and close the glove after drawing a shared handle. Use [shared props](../scripts/hiit/props.mjs) for direction, shadows, weights and colour.
4. Register the plate in the relevant drawing module and include it in [the library](../scripts/hiit/library.mjs). Tune each available role's `[x, y, scale]` in [framing](../scripts/hiit/framing.mjs). The transform scales first, then translates the whole composition. Keep paths, ellipses, named groups and solid local paint only. Copy vector-editor changes back into the authoring module before regenerating.
5. Register the stable key and display name once in the [shared illustration registry](../app/illustration-registry.js). Use `kouOnly` for a single Kou master or `registry` for both roles. The picker and offline allowlist derive from these declarations. The [Chinese integration guide](../design/hiit/README.md) separates authoring new illustrations from adding HIIT presets. Preserve asset keys, existing photos, preset IDs and historic data; never bind by name.

## Rebuild and verify

The drawing tools use Node's standard library. The app build reads committed SVGs, hashes their bytes into the worker revision and precaches all 51 URLs. The existing zero-inset rules apply in [the HIIT view](../app/hiit.css) and [the strength catalog](../app/style.css). No studio code or studies enter the build.

```sh
node scripts/hiit/export.mjs
node scripts/hiit/export.mjs --check
REPFOLIO_HIIT_CHARACTER=dang npm run build
npm test
npm run build
npm test
```

Use the [browser gates](ci-performance.md#local-reproduction-and-changes-to-the-roster) and a clean synthetic library at 440 × 956 CSS px, DPR 3. Compare WebKit top, end and search views with main at identical scroll positions. Inspect the actual 48 px render before zooming. Check 66 px rows, photo priority, unknown-key fallback and a cold offline restart in both engines.

For recognition checks, take the unobstructed 144 × 144 device pixels directly from list screenshots. Shuffle the crops and hide names, keys, filenames and neighbours. Allow repeated answers. Record the prompt, choices, misses and any resampling. Keep automated results separate from human observations. Exclude personal data, photos and backups from reviews and logs.
