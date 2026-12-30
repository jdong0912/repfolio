var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};

// app/cable-catalog.js
var original, builtins, cableOriginalBuiltins, promoted, cableBuiltins, genericCableStation;
var init_cable_catalog = __esm({
  "app/cable-catalog.js"() {
    original = [
      ["lat-wide-overhand", "\u6B63\u63E1\u5BBD\u8DDD\u9AD8\u4F4D\u4E0B\u62C9", "back"],
      ["lat-narrow-underhand", "\u53CD\u624B\u7A84\u8DDD\u9AD8\u4F4D\u4E0B\u62C9", "back"],
      ["lat-narrow-neutral", "\u5BF9\u63E1\u7A84\u8DDD\u9AD8\u4F4D\u4E0B\u62C9", "back"],
      ["lat-wide-neutral", "\u5BF9\u63E1\u5BBD\u8DDD\u9AD8\u4F4D\u4E0B\u62C9", "back"],
      ["row-narrow-neutral", "\u7A84\u8DDD\u5BF9\u63E1\u5750\u59FF\u5212\u8239", "back"],
      ["row-wide-neutral", "\u5BBD\u8DDD\u5BF9\u63E1\u5750\u59FF\u5212\u8239", "back"],
      ["row-narrow-overhand", "\u7A84\u8DDD\u6B63\u63E1\u5750\u59FF\u5212\u8239", "back"],
      ["row-wide-overhand", "\u5BBD\u8DDD\u6B63\u63E1\u5750\u59FF\u5212\u8239", "back"],
      ["row-single-arm", "\u5355\u81C2\u5750\u59FF\u5212\u8239", "back"],
      ["lateral-raise", "\u4FA7\u5E73\u4E3E", "shoulders"],
      ["rear-delt-fly", "\u540E\u675F\u98DE\u9E1F", "shoulders"],
      ["face-pull", "\u9762\u62C9", "shoulders"],
      ["fly-mid", "\u5939\u80F8\xB7\u4E2D", "chest"],
      ["fly-high", "\u5939\u80F8\xB7\u4E0A", "chest"],
      ["fly-low", "\u5939\u80F8\xB7\u4E0B", "chest"]
    ];
    builtins = (definitions) => definitions.map(([id, name, part2]) => Object.freeze({ id: "cable-" + id, name, part: part2, isPreset: true }));
    cableOriginalBuiltins = Object.freeze(builtins(original));
    promoted = builtins([
      ["custom-triceps-extension", "\u81C2\u5C48\u4F38", "triceps"],
      ["custom-single-arm-triceps-extension", "\u5355\u81C2\u81C2\u5C48\u4F38", "triceps"],
      ["custom-straight-bar-curl", "\u76F4\u6746\u5F2F\u4E3E", "biceps"],
      ["custom-bayesian-curl", "Bayesian Curl", "biceps"],
      ["custom-overhead-triceps-extension", "\u8FC7\u5934\u81C2\u5C48\u4F38", "triceps"],
      ["custom-between-legs-front-raise", "\u80EF\u4E0B\u524D\u5E73\u4E3E", "shoulders"]
    ]);
    cableBuiltins = Object.freeze([...cableOriginalBuiltins, ...promoted]);
    genericCableStation = Object.freeze({
      id: "equipment-cable-station-unbranded",
      name: "Generic Cable Station",
      type: "cable"
    });
  }
});

// app/workout-model.js
var calendarPalette;
var init_workout_model = __esm({
  "app/workout-model.js"() {
    init_cable_catalog();
    init_model();
    calendarPalette = Object.freeze({
      blue: "\u9ED8\u8BA4\u84DD",
      violet: "\u85E4\u7D2B",
      rose: "\u73AB\u7470\u7C89",
      orange: "\u674F\u6A59",
      gold: "\u9EA6\u9EC4",
      aqua: "\u6E56\u9752"
    });
  }
});

// app/moment-model.js
var momentTypes;
var init_moment_model = __esm({
  "app/moment-model.js"() {
    init_workout_model();
    momentTypes = Object.freeze({
      jpg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      heic: "image/heic",
      heif: "image/heif",
      avif: "image/avif",
      mp4: "video/mp4",
      mov: "video/quicktime",
      webm: "video/webm"
    });
  }
});

// app/plan-model.js
var planParts, timedPlanKinds;
var init_plan_model = __esm({
  "app/plan-model.js"() {
    planParts = Object.freeze({
      chest: "\u80F8",
      shoulders: "\u80A9",
      side_delts: "\u80A9\u4E2D\u675F",
      rear_delts: "\u80A9\u540E\u675F",
      rotator_cuff: "\u80A9\u8896",
      back: "\u80CC",
      biceps: "\u4E8C\u5934",
      triceps: "\u4E09\u5934",
      lower_body: "\u4E0B\u80A2",
      quads: "\u80A1\u56DB",
      hamstrings: "\u80A1\u4E8C",
      glutes: "\u81C0",
      lower_back: "\u4E0B\u80CC",
      core: "\u6838\u5FC3"
    });
    timedPlanKinds = Object.freeze({ cardio: "\u6709\u6C27", conditioning: "\u5FC3\u80BA\u8BAD\u7EC3" });
  }
});

// app/cardio-model.js
var maxDuration, cardioZoneFields, metrics, cardioTypes;
var init_cardio_model = __esm({
  "app/cardio-model.js"() {
    init_model();
    init_workout_model();
    maxDuration = 599999;
    cardioZoneFields = Object.freeze(["zone5_s", "zone4_s", "zone3_s"]);
    metrics = Object.freeze({
      distance_km: Object.freeze({ label: "\u8DDD\u79BB", unit: "km", max: 9999, decimals: 3 }),
      slope_pct: Object.freeze({ label: "\u5761\u5EA6", unit: "%", max: 100, decimals: 3, negative: true }),
      speed_level: Object.freeze({ label: "\u901F\u5EA6\u6863\u4F4D", unit: "", max: 999, decimals: 3 }),
      floors: Object.freeze({ label: "\u697C\u5C42", unit: "\u5C42", max: 99999, decimals: 0 }),
      steps: Object.freeze({ label: "\u6B65\u6570", unit: "\u6B65", max: 999999, decimals: 0 }),
      elevation_m: Object.freeze({ label: "\u722C\u5347", unit: "m", max: 99999, decimals: 1 }),
      power_w: Object.freeze({ label: "\u5E73\u5747\u529F\u7387", unit: "W", max: 9999, decimals: 1 }),
      avg_hr_bpm: Object.freeze({ label: "\u5E73\u5747\u5FC3\u7387", unit: "bpm", max: 300, min: 1, decimals: 0 }),
      zone5_s: Object.freeze({ label: "Zone 5 \u65F6\u957F", unit: "", max: maxDuration, decimals: 0 }),
      zone4_s: Object.freeze({ label: "Zone 4 \u65F6\u957F", unit: "", max: maxDuration, decimals: 0 }),
      zone3_s: Object.freeze({ label: "Zone 3 \u65F6\u957F", unit: "", max: maxDuration, decimals: 0 })
    });
    cardioTypes = Object.freeze(Object.fromEntries([
      ["incline", "\u722C\u5761", ["slope_pct", "distance_km"]],
      ["stairs", "\u722C\u697C\u673A", ["speed_level", "floors", "steps"]],
      ["run", "\u8DD1\u6B65", ["distance_km", "slope_pct"]],
      ["row", "\u5212\u8239", ["distance_km"]],
      ["hike", "\u5F92\u6B65", ["distance_km", "elevation_m"]],
      ["ride", "\u9A91\u884C", ["distance_km", "power_w"]],
      ["hiit", "HIIT", []],
      ["hyrox", "HYROX", []],
      ["kickboxing", "\u8E22\u62F3", []]
    ].map(([id, label2, fields]) => [id, Object.freeze({
      label: label2,
      fields: Object.freeze([...fields, "avg_hr_bpm", ...id === "hiit" ? cardioZoneFields : []])
    })])));
  }
});

// app/illustration-registry.js
var kouOnly, registry, illustrations, byKey;
var init_illustration_registry = __esm({
  "app/illustration-registry.js"() {
    kouOnly = [
      ["dumbbell-bench-press", "\u54D1\u94C3\u5E73\u677F\u5367\u63A8"],
      ["dumbbell-incline-press", "\u54D1\u94C3\u4E0A\u659C\u5367\u63A8"],
      ["dumbbell-low-incline-press", "\u54D1\u94C3\u4E0A\u659C\u5367\u63A8\xB715\xB0"],
      ["dumbbell-neutral-bench-press", "\u54D1\u94C3\u5BF9\u63E1\u5367\u63A8"],
      ["dumbbell-shoulder-press", "\u54D1\u94C3\u63A8\u80A9"],
      ["dumbbell-neutral-shoulder-press", "\u54D1\u94C3\u5BF9\u63E1\u63A8\u80A9"],
      ["dumbbell-lateral-raise", "\u54D1\u94C3\u4FA7\u5E73\u4E3E"],
      ["dumbbell-front-raise", "\u54D1\u94C3\u524D\u5E73\u4E3E"],
      ["dumbbell-alternating-curl", "\u54D1\u94C3\u4EA4\u66FF\u5F2F\u4E3E"],
      ["dumbbell-alternating-hammer-curl", "\u54D1\u94C3\u4EA4\u66FF\u9524\u5F0F\u5F2F\u4E3E"],
      ["dumbbell-hammer-curl", "\u54D1\u94C3\u9524\u5F0F\u5F2F\u4E3E"],
      ["dumbbell-single-arm-triceps-extension", "\u54D1\u94C3\u5355\u81C2\u8FC7\u5934\u81C2\u5C48\u4F38"],
      ["dumbbell-bulgarian-split-squat", "\u54D1\u94C3\u4FDD\u52A0\u5229\u4E9A\u5206\u817F\u8E72"],
      ["barbell-bench-press", "\u6760\u94C3\u5367\u63A8"],
      ["barbell-curl", "\u6760\u94C3\u5F2F\u4E3E"],
      ["ez-bar-curl", "EZ \u6746\u4E8C\u5934\u5F2F\u4E3E"],
      ["barbell-squat", "\u6760\u94C3\u6DF1\u8E72"],
      ["barbell-lunge", "\u6760\u94C3\u7BAD\u6B65\u8E72"],
      ["push-up", "\u4FEF\u5367\u6491"],
      ["back-extension", "\u5C71\u7F8A\u633A\u8EAB"],
      ["hanging-leg-raise", "\u60AC\u5782\u4E3E\u817F"],
      ["sandbag-lunge", "\u6C99\u5305\u8D1F\u91CD\u7BAD\u6B65\u8E72"],
      ["hex-bar-deadlift", "\u516D\u89D2\u6760\u786C\u62C9"],
      ["dumbbell-flat-fly", "\u5E73\u677F\u54D1\u94C3\u98DE\u9E1F"],
      ["dumbbell-incline-fly", "\u4E0A\u659C\u54D1\u94C3\u98DE\u9E1F"],
      ["dumbbell-single-arm-row", "\u5355\u81C2\u54D1\u94C3\u5212\u8239"],
      ["dumbbell-incline-row", "\u53CC\u81C2\u4E0A\u659C\u54D1\u94C3\u5212\u8239"],
      ["barbell-overhand-row", "\u4FEF\u8EAB\u6B63\u624B\u6760\u94C3\u5212\u8239"],
      ["smith-seated-shoulder-press", "\u53F2\u5BC6\u65AF\u5750\u59FF\u63A8\u80A9"],
      ["smith-bench-press", "\u53F2\u5BC6\u65AF\u5E73\u677F\u5367\u63A8"],
      ["smith-incline-press", "\u53F2\u5BC6\u65AF\u4E0A\u659C\u5367\u63A8"],
      ["smith-low-incline-press", "\u53F2\u5BC6\u65AF\u4E0A\u659C\u5367\u63A8\xB715\xB0"],
      ["smith-bent-over-row", "\u53F2\u5BC6\u65AF\u4FEF\u8EAB\u5212\u8239"],
      ["smith-squat", "\u53F2\u5BC6\u65AF\u6760\u94C3\u6DF1\u8E72"]
    ];
    registry = [
      ["rower", "\u5212\u8239\u673A"],
      ["ski-erg", "\u6ED1\u96EA\u673A"],
      ["bike", "\u5355\u8F66"],
      ["assault-bike", "Assault Bike"],
      ["sprint", "\u51B2\u523A"],
      ["kettlebell-swing", "\u58F6\u94C3\u6447\u6446"],
      ["burpee-broad-jump", "Burpee \u8DF3\u8FDC"],
      ["ladder-drill", "Ladder Drill"],
      ["wall-ball", "\u836F\u7403\u6295\u63B7"],
      ["single-arm-kettlebell-sit-up", "\u58F6\u94C3\u5355\u624B\u4EF0\u5367\u8D77\u5750"],
      ["kettlebell-plank-pull-through", "\u58F6\u94C3 Plank Pull-through"],
      ["kettlebell-russian-twist", "\u58F6\u94C3\u4FC4\u7F57\u65AF\u8F6C\u4F53"],
      ["skater-jump", "Skater Jump"],
      ["farmers-walk", "\u519C\u592B\u884C\u8D70"],
      ["box-jump", "Box Jump"],
      ["weighted-lunge", "\u8D1F\u91CD\u7BAD\u6B65\u8E72"],
      ["medicine-ball-slam", "\u836F\u7403\u7838\u5730"],
      ...kouOnly.map(([key, name]) => [key, name, "kou"])
    ];
    illustrations = Object.freeze(registry.map(
      ([key, name, character]) => Object.freeze({ key, name, character, src: `/hiit-${key}.svg` })
    ));
    byKey = new Map(illustrations.map((art) => [art.key, art]));
  }
});

// app/hiit-model.js
var wallBallName, initialPresets, additionsV2, asPreset, newPresets, presets, collation;
var init_hiit_model = __esm({
  "app/hiit-model.js"() {
    init_illustration_registry();
    wallBallName = "\u836F\u7403\u6295\u63B7";
    initialPresets = [
      ["rower", "\u5212\u8239\u673A"],
      ["ski-erg", "\u6ED1\u96EA\u673A"],
      ["bike", "\u5355\u8F66"],
      ["assault-bike", "Assault Bike"],
      ["sprint", "\u51B2\u523A"],
      ["kettlebell-swing", "\u58F6\u94C3\u6447\u6446"],
      ["burpee-broad-jump", "Burpee \u8DF3\u8FDC"],
      ["ladder-drill", "Ladder Drill"],
      ["wall-ball", wallBallName],
      ["single-arm-kettlebell-sit-up", "\u58F6\u94C3\u5355\u624B\u4EF0\u5367\u8D77\u5750"],
      ["kettlebell-plank-pull-through", "\u58F6\u94C3 Plank Pull-through"],
      ["kettlebell-russian-twist", "\u58F6\u94C3\u4FC4\u7F57\u65AF\u8F6C\u4F53"],
      ["skater-jump", "Skater Jump"]
    ];
    additionsV2 = [
      ["farmers-walk", "\u519C\u592B\u884C\u8D70"],
      ["box-jump", "Box Jump"],
      ["weighted-lunge", "\u8D1F\u91CD\u7BAD\u6B65\u8E72"],
      ["medicine-ball-slam", "\u836F\u7403\u7838\u5730"]
    ];
    asPreset = ([key, name]) => Object.freeze({ id: "hiit-" + key, name, icon_key: key, image: null });
    newPresets = Object.freeze(additionsV2.map(asPreset));
    presets = Object.freeze([...initialPresets.map(asPreset), ...newPresets]);
    collation = new Intl.Collator("zh-Hans-u-co-pinyin", { sensitivity: "base" });
  }
});

// app/wod-model.js
var init_wod_model = __esm({
  "app/wod-model.js"() {
    init_hiit_model();
  }
});

// app/model.js
function check(condition, message = "\u6570\u636E\u683C\u5F0F\u6216\u5173\u8054\u4E0D\u6B63\u786E\uFF0C\u672A\u5199\u5165") {
  if (!condition) throw new Error(message);
}
var parts, catalogTypes, catalogTypeOrder, equipmentTypes, standaloneTypes, isRecord, maxBytes, maxMetadataBytes;
var init_model = __esm({
  "app/model.js"() {
    init_moment_model();
    init_plan_model();
    init_cable_catalog();
    init_cardio_model();
    init_hiit_model();
    init_wod_model();
    init_workout_model();
    parts = Object.freeze({
      chest: "\u80F8",
      shoulders: "\u80A9",
      back: "\u80CC",
      biceps: "\u4E8C\u5934",
      triceps: "\u4E09\u5934",
      core: "\u6838\u5FC3",
      lower_body: "\u4E0B\u80A2"
    });
    catalogTypes = Object.freeze({
      dumbbell: "\u54D1\u94C3",
      barbell: "\u6760\u94C3",
      smith: "\u53F2\u5BC6\u65AF",
      cable: "\u7EF3\u7D22",
      equipment: "\u5668\u68B0",
      other: "\u5176\u4ED6"
    });
    catalogTypeOrder = Object.freeze(["equipment", "cable", "dumbbell", "barbell", "smith", "other"]);
    equipmentTypes = Object.freeze(["cable", "equipment"]);
    standaloneTypes = Object.freeze(Object.keys(catalogTypes).filter((type) => !equipmentTypes.includes(type)));
    isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
    maxBytes = 512 * 1024 * 1024;
    maxMetadataBytes = 64 * 1024 * 1024;
  }
});

// app/inbox-candidate.js
init_model();
var maxImageBytes = 384 * 1024;
var maxImageEdge = 1600;
var maxCandidateBytes = 544 * 1024;
var candidateIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
var invalid = "\u5668\u68B0\u5019\u9009\u8D44\u6599\u683C\u5F0F\u65E0\u6548";
var badPhoto = "\u5019\u9009\u56FE\u7247\u683C\u5F0F\u65E0\u6548\u6216\u5C3A\u5BF8\u8FC7\u5927";
var allowedKeys = (record, keys, optional = []) => isRecord(record) && keys.every((key) => Object.hasOwn(record, key)) && Object.keys(record).every((key) => keys.includes(key) || optional.includes(key));
var label = (value, max) => typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
var normalized = (str) => String(str ?? "").normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
var imageTypes = ["image/jpeg", "image/png"];
function imageBytes(image) {
  check(allowedKeys(image, ["mime", "base64"]) && imageTypes.includes(image.mime), badPhoto);
  const b64 = image.base64;
  check(typeof b64 === "string" && b64.length > 0 && b64.length <= Math.ceil(maxImageBytes / 3) * 4 && b64.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(b64), badPhoto);
  const binary = atob(b64);
  check(binary.length <= maxImageBytes && btoa(binary) === b64, badPhoto);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function imageDimensions(bytes, mime) {
  check(bytes instanceof Uint8Array && bytes.length <= maxImageBytes, badPhoto);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width, height;
  const matches2 = (start, sequence) => sequence.every((byte, i) => bytes[start + i] === byte);
  if (mime === "image/png") {
    check(matches2(0, [137, 80, 78, 71, 13, 10, 26, 10]), badPhoto);
    let offset = 8, first = true, foundEnd = false, foundData = false;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset);
      const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
      const end = offset + 12 + length;
      check(end <= bytes.length && /^[A-Za-z]{4}$/.test(type), badPhoto);
      if (first) {
        check(type === "IHDR" && length === 13, badPhoto);
        width = view.getUint32(offset + 8);
        height = view.getUint32(offset + 12);
        first = false;
      } else {
        check(type !== "IHDR" && !["acTL", "fcTL", "fdAT"].includes(type), badPhoto);
      }
      if (type === "IDAT") foundData = true;
      if (type === "IEND") {
        check(length === 0 && end === bytes.length && foundData, badPhoto);
        foundEnd = true;
        break;
      }
      offset = end;
    }
    check(foundEnd, badPhoto);
  } else if (mime === "image/jpeg") {
    check(matches2(0, [255, 216]) && matches2(bytes.length - 2, [255, 217]), badPhoto);
    let offset = 2, foundScan = false, foundEnd = false, scanning = false;
    while (offset < bytes.length) {
      if (scanning) {
        while (offset < bytes.length && bytes[offset] !== 255) offset++;
      }
      check(bytes[offset++] === 255, badPhoto);
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (scanning && (marker === 0 || marker >= 208 && marker <= 215)) continue;
      scanning = false;
      if (marker === 217) {
        check(offset === bytes.length && foundScan, badPhoto);
        foundEnd = true;
        break;
      }
      check(marker !== 0 && marker !== 216 && !(marker >= 208 && marker <= 215) && offset + 2 <= bytes.length, badPhoto);
      const length = view.getUint16(offset), end = offset + length;
      check(length >= 2 && end <= bytes.length, badPhoto);
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) {
        check([192, 193, 194].includes(marker) && width === void 0 && !foundScan && length >= 8 && bytes[offset + 2] === 8, badPhoto);
        height = view.getUint16(offset + 3);
        width = view.getUint16(offset + 5);
      }
      if (marker === 218) {
        check(width !== void 0, badPhoto);
        foundScan = scanning = true;
      }
      offset = end;
    }
    check(foundScan && foundEnd, badPhoto);
  } else {
    throw new Error(badPhoto);
  }
  check(width > 0 && width <= maxImageEdge && height > 0 && height <= maxImageEdge, badPhoto);
  return { width, height };
}
function validateCandidate(raw) {
  const cable = raw?.version === 2 && raw.kind === "cable";
  check((cable || raw?.version === 1) && allowedKeys(raw, ["version", "id", "brand", "name", "model", cable ? "kind" : "actions", "image"], ["gym"]) && typeof raw.id === "string" && candidateIdPattern.test(raw.id) && label(raw.brand, 80) && label(raw.name, 120) && label(raw.model, 80) && (!Object.hasOwn(raw, "gym") || label(raw.gym, 120)) && (cable || Array.isArray(raw.actions) && raw.actions.length >= 1 && raw.actions.length <= 8), invalid);
  const names = /* @__PURE__ */ new Set();
  for (const [index, action] of (raw.actions ?? []).entries()) {
    check(allowedKeys(action, ["muscle"], index === 0 ? ["name"] : []) || allowedKeys(action, ["name", "muscle"]), invalid);
    check(typeof action.muscle === "string" && Object.hasOwn(parts, action.muscle), invalid);
    if (!Object.hasOwn(action, "name")) {
      check(index === 0, invalid);
      continue;
    }
    check(label(action.name, 96) && !names.has(normalized(action.name)), invalid);
    names.add(normalized(action.name));
  }
  imageDimensions(imageBytes(raw.image), raw.image.mime);
  const clean = {
    version: raw.version,
    id: raw.id,
    brand: raw.brand.trim(),
    name: raw.name.trim(),
    model: raw.model.trim(),
    ...cable ? { kind: "cable" } : { actions: raw.actions.map((action) => Object.hasOwn(action, "name") ? { name: action.name.trim(), muscle: action.muscle } : { muscle: action.muscle }) },
    image: { mime: raw.image.mime, base64: raw.image.base64 }
  };
  if (Object.hasOwn(raw, "gym")) clean.gym = raw.gym.trim();
  return clean;
}

// relay/png.js
var signature = [137, 80, 78, 71, 13, 10, 26, 10];
var table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = i & 1 ? 3988292384 ^ i >>> 1 : i >>> 1;
  return i >>> 0;
});
function crc(bytes) {
  let sum = 4294967295;
  for (const b of bytes) sum = table[(sum ^ b) & 255] ^ sum >>> 8;
  return (sum ^ 4294967295) >>> 0;
}
function check2(condition) {
  if (!condition) throw new Error("Invalid PNG");
}
async function validatePng(bytes) {
  check2(bytes.length <= 384 * 1024 && bytes.length >= 57 && signature.every((b, i) => bytes[i] === b));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8, count = 0, ended = false, width, height, channels;
  const parts2 = [];
  let compressedLength = 0;
  while (offset < bytes.length) {
    check2(++count <= 64 && offset + 12 <= bytes.length);
    const length2 = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const start = offset + 8, end = start + length2;
    check2(end + 4 <= bytes.length && crc(bytes.subarray(offset + 4, end)) === view.getUint32(end));
    if (count === 1) {
      check2(type === "IHDR" && length2 === 13);
      width = view.getUint32(start);
      height = view.getUint32(start + 4);
      channels = bytes[start + 9] === 2 ? 3 : bytes[start + 9] === 6 ? 4 : 0;
      check2(width > 0 && width <= 768 && height > 0 && height <= 768 && channels && bytes[start + 8] === 8 && bytes[start + 10] === 0 && bytes[start + 11] === 0 && bytes[start + 12] === 0);
    } else if (type === "IDAT") {
      check2(length2 > 0 && !ended);
      parts2.push(bytes.subarray(start, end));
      compressedLength += length2;
    } else if (type === "IEND") {
      check2(length2 === 0 && parts2.length && end + 4 === bytes.length);
      ended = true;
    } else check2(false);
    offset = end + 4;
  }
  check2(ended);
  const compressed = new Uint8Array(compressedLength);
  let pos = 0;
  for (const part2 of parts2) {
    compressed.set(part2, pos);
    pos += part2.length;
  }
  const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const rowBytes = width * channels + 1, expected = height * rowBytes;
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      check2(length + value.length <= expected);
      let rowStart = (rowBytes - length % rowBytes) % rowBytes;
      for (; rowStart < value.length; rowStart += rowBytes) check2(value[rowStart] <= 4);
      length += value.length;
    }
    check2(length === expected);
  } catch (error) {
    await reader.cancel().catch(() => {
    });
    throw error;
  } finally {
    reader.releaseLock();
  }
  return { width, height };
}

// relay/access-auth.js
var issuerPattern = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/;
var audPattern = /^[a-f0-9]{64}$/;
var kidPattern = /^[a-zA-Z0-9_-]{1,128}$/;
var b64Pattern = /^[A-Za-z0-9_-]+$/;
var encoder = new TextEncoder();
var decoder = new TextDecoder("utf-8", { fatal: true });
var CACHE_MS = 6e4;
var MAX_CERTS = 64 * 1024;
var cached;
var b64url = (value) => {
  if (!b64Pattern.test(value) || value.length % 4 === 1) throw new Error("Invalid assertion");
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
};
var part = (value) => JSON.parse(decoder.decode(b64url(value)));
var emailPattern = /^[^\s@]+@[^\s@]+$/;
function validAccessConfig(env) {
  return typeof env.ACCESS_ISSUER === "string" && issuerPattern.test(env.ACCESS_ISSUER) && typeof env.ACCESS_AUD === "string" && audPattern.test(env.ACCESS_AUD) && typeof env.ACCESS_EMAIL === "string" && env.ACCESS_EMAIL.length <= 320 && emailPattern.test(env.ACCESS_EMAIL);
}
async function publicKeys(issuer, now, fetcher) {
  if (cached?.issuer === issuer && now >= cached.at && now - cached.at < CACHE_MS) return cached.keys;
  const response = await fetcher(issuer + "/cdn-cgi/access/certs", {
    // Existing Worker compatibility date predates redirect:error support.
    // manual never follows and the non-OK guard rejects all redirect statuses.
    redirect: "manual",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5e3)
  });
  if (!response.ok || !response.body) throw new Error("Key endpoint unavailable");
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CERTS) {
        await reader.cancel();
        throw new Error("Invalid key response");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const { keys } = JSON.parse(decoder.decode(bytes));
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > 8) throw new Error("Invalid key response");
  cached = { issuer, at: now, keys };
  return keys;
}
async function verifyAccess(request, env, now = Date.now(), fetcher = fetch) {
  if (!validAccessConfig(env)) return false;
  try {
    const token = request.headers.get("cf-access-jwt-assertion");
    if (!token || token.length > 8192) return false;
    const parts2 = token.split(".");
    if (parts2.length !== 3) return false;
    const [header, payload, signature2] = parts2;
    const h = part(header), p = part(payload), s = b64url(signature2), seconds = Math.floor(now / 1e3);
    if (h.alg !== "RS256" || h.typ !== "JWT" || typeof h.kid !== "string" || !kidPattern.test(h.kid) || "crit" in h || "b64" in h || p.iss !== env.ACCESS_ISSUER || p.type !== "app" || !Array.isArray(p.aud) || !p.aud.includes(env.ACCESS_AUD) || !p.aud.every((v) => typeof v === "string") || p.email !== env.ACCESS_EMAIL || typeof p.sub !== "string" || !p.sub || !Number.isSafeInteger(p.exp) || p.exp <= seconds || !Number.isSafeInteger(p.iat) || p.iat > seconds || p.exp <= p.iat || !Number.isSafeInteger(p.nbf) || p.nbf > seconds) return false;
    const keys = (await publicKeys(env.ACCESS_ISSUER, now, fetcher)).filter((k) => k?.kid === h.kid);
    if (keys.length !== 1) return false;
    const jwk = keys[0];
    if (jwk.kty !== "RSA" || jwk.alg !== "RS256" || jwk.use !== "sig" || typeof jwk.n !== "string" || typeof jwk.e !== "string" || jwk.n.length < 342 || jwk.n.length > 700 || jwk.e.length > 16) return false;
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    if (key.algorithm.modulusLength < 2048) return false;
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, s, encoder.encode(header + "." + payload));
  } catch {
    return false;
  }
}
async function classifyAccess(request, env, ctx, now = Date.now(), fetcher = fetch) {
  let native = "context_absent";
  try {
    if (ctx?.access) {
      if (ctx.access.aud !== env.ACCESS_AUD) native = "context_audience_mismatch";
      else {
        const identity = await ctx.access.getIdentity();
        native = !identity ? "context_identity_missing" : identity.service_token_status === true ? "context_service_identity" : identity.email === env.ACCESS_EMAIL ? "context_identity_match" : "context_identity_mismatch";
      }
    }
  } catch {
    native = "context_identity_error";
  }
  let state = "config_invalid";
  if (!validAccessConfig(env)) return { native, manual: state };
  try {
    const token = request.headers.get("cf-access-jwt-assertion");
    if (!token) return { native, manual: "assertion_missing" };
    if (token.length > 8192) return { native, manual: "assertion_oversize" };
    const parts2 = token.split(".");
    if (parts2.length !== 3) return { native, manual: "assertion_parts" };
    const [header, payload, signature2] = parts2;
    state = "assertion_decode";
    const h = part(header), p = part(payload), s = b64url(signature2), seconds = Math.floor(now / 1e3);
    if (h.alg !== "RS256") return { native, manual: "header_algorithm" };
    if (h.typ !== "JWT") return { native, manual: "header_type" };
    if (typeof h.kid !== "string" || !kidPattern.test(h.kid)) return { native, manual: "header_key_id" };
    if ("crit" in h || "b64" in h) return { native, manual: "header_extensions" };
    if (p.iss !== env.ACCESS_ISSUER) return { native, manual: "claim_issuer" };
    if (p.type !== "app") return { native, manual: "claim_type" };
    if (!Array.isArray(p.aud) || !p.aud.includes(env.ACCESS_AUD) || !p.aud.every((v) => typeof v === "string")) return { native, manual: "claim_audience" };
    if (p.email !== env.ACCESS_EMAIL) return { native, manual: "claim_identity" };
    if (typeof p.sub !== "string" || !p.sub) return { native, manual: "claim_subject" };
    if (!Number.isSafeInteger(p.exp) || p.exp <= seconds) return { native, manual: "claim_expiry" };
    if (!Number.isSafeInteger(p.iat) || p.iat > seconds || p.exp <= p.iat) return { native, manual: "claim_issued" };
    if (!Number.isSafeInteger(p.nbf)) return { native, manual: "claim_not_before_missing_or_invalid" };
    if (p.nbf > seconds) return { native, manual: "claim_not_before_future" };
    state = "key_endpoint_or_parse_error";
    const keys = (await publicKeys(env.ACCESS_ISSUER, now, fetcher)).filter((k) => k?.kid === h.kid);
    if (keys.length !== 1) return { native, manual: "key_id_no_unique_match" };
    const jwk = keys[0];
    if (jwk.kty !== "RSA" || jwk.alg !== "RS256" || jwk.use !== "sig" || typeof jwk.n !== "string" || typeof jwk.e !== "string" || jwk.n.length < 342 || jwk.n.length > 700 || jwk.e.length > 16)
      return { native, manual: "key_shape" };
    state = "key_import_error";
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    if (key.algorithm.modulusLength < 2048) return { native, manual: "key_strength" };
    state = "signature_error";
    return { native, manual: await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, s, encoder.encode(header + "." + payload)) ? "verified" : "signature_rejected" };
  } catch {
    return { native, manual: state };
  }
}

// relay/sender-page.js
function client() {
  const form = document.getElementById("sender"), metadata = document.getElementById("metadata");
  const image = document.getElementById("image"), button = document.getElementById("submit");
  const status = document.getElementById("status");
  const allowed = ["version", "id", "brand", "name", "model", "actions", "kind", "gym"];
  const idPattern2 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
  function invalid2(field, message) {
    field.setCustomValidity(message);
    field.reportValidity();
  }
  for (const field of [metadata, image]) {
    field.addEventListener("input", () => field.setCustomValidity(""));
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    let meta;
    try {
      if (new TextEncoder().encode(metadata.value).length > 16 * 1024) throw Error();
      meta = JSON.parse(metadata.value);
      if (!meta || typeof meta !== "object" || Array.isArray(meta) || Object.keys(meta).some((key) => !allowed.includes(key)) || !idPattern2.test(meta.id) || ![1, 2].includes(meta.version)) throw Error();
    } catch {
      invalid2(metadata, "\u8BF7\u8F93\u5165\u6709\u6548\u7684\u5668\u68B0 JSON\uFF08\u542B UUIDv4\u3001\u7248\u672C\uFF1B\u4E0D\u542B image \u5B57\u6BB5\uFF09");
      return;
    }
    const file = image.files[0];
    if (!file || file.size === 0 || file.size > 384 * 1024) {
      invalid2(image, "\u8BF7\u9009\u62E9\u7ECF\u8FC7\u672C\u5730\u89C4\u8303\u5316\u3001\u5927\u5C0F\u4E0D\u8D85\u8FC7 384 KiB \u7684 PNG");
      return;
    }
    button.disabled = true;
    metadata.readOnly = true;
    image.disabled = true;
    status.textContent = "\u6B63\u5728\u6295\u9001\u2026";
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => v === bytes[i])) throw Error("\u9009\u62E9\u7684\u6587\u4EF6\u4E0D\u662F PNG");
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const candidate = { ...meta, image: { mime: "image/png", base64: btoa(binary) } };
      const response = await fetch("/sender", {
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        signal: AbortSignal.timeout(3e4),
        headers: { "Content-Type": "application/json", "X-Repfolio-Sender": "1", ...meta.version === 2 ? { "X-Repfolio-Candidate-Version": "2" } : {} },
        body: JSON.stringify(candidate)
      });
      if (![200, 201].includes(response.status)) {
        const errors = {
          400: "\u5019\u9009\u8D44\u6599\u6216\u56FE\u7247\u683C\u5F0F\u65E0\u6548",
          401: "\u767B\u5F55\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u9875\u9762\u8BA4\u8BC1",
          403: "\u672A\u83B7\u6388\u6743\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u9875\u9762\u8BA4\u8BC1",
          409: "\u76F8\u540C UUID \u5DF2\u7528\u4E8E\u4E0D\u540C\u5185\u5BB9\uFF0C\u8BF7\u52FF\u81EA\u52A8\u6362\u53F7\u91CD\u8BD5",
          413: "\u8D44\u6599\u6216\u56FE\u7247\u8D85\u8FC7\u5927\u5C0F\u9650\u5236",
          415: "\u8BF7\u6C42\u683C\u5F0F\u65E0\u6548",
          429: "\u6295\u9001\u9891\u7387\u6216\u6536\u4EF6\u7BB1\u5BB9\u91CF\u5DF2\u8FBE\u4E0A\u9650"
        };
        throw Error(errors[response.status] || "\u6295\u9001\u672A\u786E\u8BA4\uFF08HTTP " + response.status + "\uFF09");
      }
      const receipt = await response.json();
      if (receipt.id !== meta.id || !Number.isSafeInteger(receipt.expiresAt) || typeof receipt.acknowledged !== "boolean") {
        throw Error("\u672A\u80FD\u6838\u9A8C\u56DE\u6267");
      }
      status.textContent = "\u6295\u9001\u6210\u529F" + (receipt.acknowledged ? "\uFF08\u5DF2\u786E\u8BA4\u5BFC\u5165\uFF09" : "\uFF08\u5F85\u624B\u673A\u786E\u8BA4\uFF09") + "\n" + JSON.stringify(receipt);
    } catch (error) {
      status.textContent = (error instanceof Error ? error.message : "\u6295\u9001\u672A\u786E\u8BA4") + "\uFF1B\u5982\u9700\u91CD\u8BD5\uFF0C\u8BF7\u4FDD\u7559\u539F UUID \u548C\u539F\u56FE\u7247";
    } finally {
      button.disabled = false;
      metadata.readOnly = false;
      image.disabled = false;
    }
  });
}
var css = `
*{box-sizing:border-box}html{color-scheme:light}body{margin:0;padding:2rem 1rem;font:1rem/1.5 system-ui,sans-serif;background:#f4f6fa;color:#17243a}
main{max-width:42rem;margin:auto;background:white;padding:clamp(1rem,4vw,2rem);border:1px solid #c9d2df;border-radius:1rem}
h1{font-size:1.6rem;margin:0 0 .75rem}label{display:block;font-weight:650;margin-top:1.5rem}p{margin:.25rem 0 .75rem}
textarea,input,button{font:inherit;font-size:max(1rem,1em);min-block-size:48px;max-inline-size:100%;margin-block:.25rem;padding:.6rem;border:1px solid #72829a;border-radius:.5rem}
textarea{display:block;width:100%;font-family:ui-monospace,monospace;resize:vertical}
button{width:100%;margin-top:1rem;background:#2451d4;color:white;border:none;font-weight:650;cursor:pointer}
button:disabled{opacity:.6;cursor:default}:focus-visible{outline:3px solid #2451d4;outline-offset:3px}
#status{white-space:pre-wrap;overflow-wrap:anywhere;margin:1rem 0 0}
`;
function senderPage(headers) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`);
  headers.set("X-Frame-Options", "DENY");
  return new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>\u79C1\u4EBA\u5668\u68B0\u6295\u9001 | Repfolio</title><style nonce="${nonce}">${css}</style></head>
<body><main><h1>Repfolio \xB7 \u79C1\u4EBA\u5668\u68B0\u6295\u9001</h1><p>\u4EC5\u6295\u9001\u5019\u9009\u5668\u68B0\uFF0C\u4E0D\u8BFB\u53D6\u6536\u4EF6\u7BB1\u6216\u8BAD\u7EC3\u8BB0\u5F55\u3002\u8BF7\u5728\u624B\u673A\u5185\u786E\u8BA4\u5BFC\u5165\u3002</p>
<form id="sender" method="post" action="/sender">
<label for="metadata">\u5668\u68B0\u8D44\u6599 JSON\uFF08\u5FC5\u586B\uFF09</label><p id="metadata-help">\u7C98\u8D34\u73B0\u6709\u6295\u9001\u7528 JSON\uFF0C\u786E\u4FDD UUIDv4 \u552F\u4E00\uFF0C\u542B version\u3001brand\u3001name\u3001model \u7B49\uFF1B\u65E0\u9700 image \u5B57\u6BB5\u3002</p>
<textarea name="metadata" id="metadata" rows="9" maxlength="16384" spellcheck="false" autocapitalize="none" required aria-describedby="metadata-help"></textarea>
<label for="image">\u5DF2\u89C4\u8303\u5316\u7684 PNG\uFF08\u5FC5\u586B\uFF09</label><p id="image-help">\u4F7F\u7528\u539F\u6709\u672C\u5730\u56FE\u7247\u89C4\u8303\u5316\u5DE5\u5177\u5904\u7406\uFF0C\u6700\u957F\u8FB9 768 px\u3001\u6700\u5927 384 KiB\uFF1B\u4E0D\u4E0A\u4F20\u539F\u59CB\u7167\u7247\u3002</p>
<input name="image" id="image" type="file" accept="image/png,.png" required aria-describedby="image-help">
<button type="submit" id="submit">\u6295\u9001\u5230\u5668\u68B0\u6536\u4EF6\u7BB1</button>
<p id="status" role="status" aria-live="polite"></p></form>
<noscript><p>\u6B64\u9875\u9762\u9700\u8981 JavaScript \u4EE5\u53D1\u9001\u7ECF\u9A8C\u8BC1\u7684 JSON\u3002\u7981\u7528 JavaScript \u65F6\u65E0\u6CD5\u6295\u9001\u3002</p></noscript>
</main><script nonce="${nonce}">(${client.toString()})();<\/script></body></html>`, { headers });
}

// relay/worker-core.js
var TTL_MS = 3 * 864e5;
var MAX_PENDING = 8;
var MAX_TOTAL = 256;
var MAX_BODY = 540 * 1024;
var tokenPattern = /^[a-f0-9]{64}$/;
var idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
var encoder2 = new TextEncoder();
var digest = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder2.encode(text)));
function equalDigests(left, right) {
  if (typeof crypto.subtle.timingSafeEqual === "function") return crypto.subtle.timingSafeEqual(left, right);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
var verifierBytes = (value) => Uint8Array.from(value.match(/.{2}/g), (b) => Number.parseInt(b, 16));
async function matchesVerifier(token, verifier) {
  return equalDigests(await digest(token), verifierBytes(verifier));
}
async function matches(a, b) {
  const [left, right] = await Promise.all([digest(a), digest(b)]);
  return equalDigests(left, right);
}
function decodeBase64(encoded) {
  const binary = atob(encoded), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
var hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
var validOrigin = (value) => {
  try {
    const url = new URL(value);
    return url.origin === value && url.protocol === "https:";
  } catch {
    return false;
  }
};
var HttpError = class extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
};
function require2(condition, status, code) {
  if (!condition) throw new HttpError(status, code);
}
async function cappedBody(request) {
  const size = request.headers.get("content-length");
  require2(!size || /^\d+$/.test(size) && Number(size) <= MAX_BODY, 413, "too_large");
  require2(request.body, 400, "invalid_candidate");
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) {
        await reader.cancel();
        throw new HttpError(413, "too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new HttpError(400, "invalid_candidate");
  }
}
async function parse(request, supportsCable) {
  require2(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json", 415, "unsupported_type");
  try {
    const candidate = validateCandidate(await cappedBody(request));
    require2(idPattern.test(candidate.id) && candidate.image.mime === "image/png", 400, "invalid_candidate");
    const decoded = typeof Uint8Array.fromBase64 === "function" ? Uint8Array.fromBase64(candidate.image.base64) : decodeBase64(candidate.image.base64);
    require2(decoded.length <= 384 * 1024, 413, "too_large");
    await validatePng(decoded);
    require2(candidate.version === 1 || supportsCable, 400, "invalid_candidate");
    return candidate;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "invalid_candidate");
  }
}
var purge = (db, now) => db.prepare("DELETE FROM inbox WHERE expiresAt <= ?").bind(now);
async function handle(request, env, now = Date.now()) {
  const origin = request.headers.get("origin");
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin"
  });
  const reply = (status, body) => new Response(body === void 0 ? null : JSON.stringify(body), { status, headers });
  try {
    const url = new URL(request.url);
    const legacyDisabled = env.DISABLE_LEGACY_WRITER === "true";
    require2(validOrigin(env.APP_ORIGIN) && validOrigin(env.RELAY_ORIGIN) && env.APP_ORIGIN !== env.RELAY_ORIGIN && tokenPattern.test(env.READ_TOKEN || "") && (legacyDisabled && !env.WRITE_VERIFIER || tokenPattern.test(env.WRITE_VERIFIER || "") && !await matchesVerifier(env.READ_TOKEN, env.WRITE_VERIFIER)) && env.DB && env.RATE_LIMITER, 503, "unavailable");
    require2(!url.search && !url.hash, 404, "not_found");
    const sender = url.pathname === "/sender";
    const list = url.pathname === "/v1/items";
    const item = /^\/v1\/items\/([a-f0-9-]+)$/.exec(url.pathname)?.[1];
    require2(sender || list || item && idPattern.test(item), 404, "not_found");
    let write = false;
    if (sender) {
      require2(validOrigin(env.SENDER_ORIGIN) && env.SENDER_ORIGIN !== env.APP_ORIGIN && validAccessConfig(env), 404, "not_found");
      require2(url.origin === env.SENDER_ORIGIN, 403, "forbidden");
      require2(request.method === "GET" || request.method === "POST", 405, "method_not_allowed");
      write = request.method === "POST";
      require2(write ? origin === env.SENDER_ORIGIN && request.headers.get("X-Repfolio-Sender") === "1" && (!request.headers.has("Sec-Fetch-Site") || request.headers.get("Sec-Fetch-Site") === "same-origin") : !origin || origin === env.SENDER_ORIGIN, 403, "forbidden");
      require2(await verifyAccess(request, env, now), 401, "unauthorized");
      if (!write) return senderPage(headers);
    } else {
      write = request.method === "POST" && list;
      require2(write || request.method === "GET" || request.method === "DELETE" && !list, 405, "method_not_allowed");
      require2(write ? url.origin === env.RELAY_ORIGIN && !origin : url.origin === env.APP_ORIGIN && (!origin || origin === env.APP_ORIGIN), 403, "forbidden");
      require2(!write || !legacyDisabled, 401, "unauthorized");
      const supplied = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("authorization") || "")?.[1];
      require2(supplied && (write ? await matchesVerifier(supplied, env.WRITE_VERIFIER) : await matches(supplied, env.READ_TOKEN)), 401, "unauthorized");
    }
    const rate = await env.RATE_LIMITER.limit({ key: write ? "writer" : "reader" });
    if (!rate.success) {
      headers.set("Retry-After", "60");
      return reply(429, { error: "rate_limited" });
    }
    const capability = request.headers.get("X-Repfolio-Candidate-Version");
    require2(capability === null || capability === "2", 400, "invalid_version");
    const supportsCable = capability === "2";
    const visible = supportsCable ? "1" : "json_extract(payload,'$.version') = 1";
    const db = env.DB;
    if (write) {
      const candidate = await parse(request, supportsCable);
      const payload = JSON.stringify(candidate);
      const hash = hex(await digest(payload));
      const [, insert, existing] = await db.batch([
        purge(db, now),
        db.prepare(`INSERT INTO inbox(id,createdAt,expiresAt,name,brand,model,payload,hash)
          SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM inbox WHERE payload IS NOT NULL) < ?
          AND (SELECT COUNT(*) FROM inbox) < ? ON CONFLICT(id) DO NOTHING`).bind(candidate.id, now, now + TTL_MS, candidate.name, candidate.brand, candidate.model, payload, hash, MAX_PENDING, MAX_TOTAL),
        db.prepare("SELECT hash,expiresAt, payload IS NULL AS acknowledged FROM inbox WHERE id = ?").bind(candidate.id)
      ]);
      const row2 = existing.results?.[0];
      require2(row2, 429, "inbox_full");
      require2(row2.hash === hash, 409, "id_reused");
      return reply(insert.meta?.changes ? 201 : 200, { id: candidate.id, expiresAt: row2.expiresAt, acknowledged: Boolean(row2.acknowledged) });
    }
    if (list) {
      const { results } = await db.prepare(`SELECT id,name,brand,model,expiresAt FROM inbox WHERE payload IS NOT NULL AND ${visible} AND expiresAt > ? ORDER BY createdAt ASC,id ASC LIMIT ?`).bind(now, MAX_PENDING).all();
      return reply(200, { items: results });
    }
    if (request.method === "DELETE") {
      const ifMatch = request.headers.get("if-match");
      require2(ifMatch, 428, "receipt_required");
      const hash = /^"([0-9a-f]{64})"$/.exec(ifMatch)?.[1];
      require2(hash, 412, "receipt_mismatch");
      const [, existing] = await db.batch([
        db.prepare(`UPDATE inbox SET name='',brand='',model='',payload=NULL WHERE id=? AND expiresAt>? AND hash=? AND payload IS NOT NULL AND ${visible}`).bind(item, now, hash),
        db.prepare(`SELECT hash, (payload IS NULL OR ${visible}) AS visible FROM inbox WHERE id=? AND expiresAt>?`).bind(item, now)
      ]);
      require2(!existing.results.length || existing.results[0].visible, 404, "not_found");
      require2(!existing.results.length || existing.results[0].hash === hash, 412, "receipt_mismatch");
      return reply(204);
    }
    const row = await db.prepare(`SELECT payload,hash FROM inbox WHERE id=? AND expiresAt>? AND payload IS NOT NULL AND ${visible}`).bind(item, now).first();
    require2(row, 404, "not_found");
    headers.set("ETag", '"' + row.hash + '"');
    return reply(200, JSON.parse(row.payload));
  } catch (error) {
    return error instanceof HttpError ? reply(error.status, { error: error.code }) : reply(503, { error: "unavailable" });
  }
}
var worker_core_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.origin === env.SENDER_ORIGIN && url.pathname === "/sender" && url.search === "?access-diagnose=1" && !url.hash) {
      const result = await classifyAccess(request, env, ctx);
      return Response.json(result, { status: 401, headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'"
      } });
    }
    return handle(request, env);
  },
  async scheduled(_controller, env) {
    await purge(env.DB, Date.now()).run();
  }
};

// relay/worker.js
var worker_default = worker_core_default;
export {
  worker_default as default
};
