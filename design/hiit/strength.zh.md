# 阿扣的力量动作

[工作台](README.md) · [造型与配色](drawing.zh.md) · [器械绘图源](../../scripts/hiit/strength/) · [注册表](../../app/illustration-registry.js)

打开 [阿扣母版目录](../../art/hiit/kou/) 可直接取用分层 SVG。要延续同一套画法，在 `scripts/hiit/strength/` 改动作与器械参数，再由绘图程序导出。模型全高 744 个单位，眼睛、铰链、提手、三道排气缝和低位检修盖沿用 [characters.mjs](../../scripts/hiit/characters.mjs)。每张图以角色的一次发力为主。图形内不用数字、文字、标志或贴纸。

## 先复现，再改一处

在仓库根目录用 Node.js 24 运行以下命令。先检查母版是否可复现，然后从生产图生成可编辑的姿势 JSON。命令只在本机工作。

~~~sh
node scripts/hiit/export.mjs --check
node design/hiit/build.mjs
node design/hiit/studio/renderer.mjs --init kou dumbbell-neutral-shoulder-press > design/hiit/out/start.json
node design/hiit/studio/renderer.mjs --points design/hiit/out/start.json > design/hiit/out/contacts.json
node design/hiit/studio/renderer.mjs design/hiit/out/start.json > design/hiit/out/check.svg
~~~

1. 在 `design/hiit/out/Pose.html` 打开 `start.json`。完整场景里先移肘和膝，握点和鞋底保持固定。打开「单独角色」可移走器材、移动手脚，试一组新的支点。
2. 在 `contacts.json` 用 `limbs` 对照绘制顺序。手臂编号取决于哪只先画。用 `points.*.raw` 回写握点和关节，`pos` 已含画幅变换。更换器械时在绘图函数内重排遮挡。
3. 试作使用[练习表](studio/studies.mjs)和独立键。定稿后把新函数放入匹配的模块并加入其 `drawings`。新建模块还须在 [library.mjs](../../scripts/hiit/library.mjs) 导入、展开。保留原有键与母版。
4. 在 [framing.mjs](../../scripts/hiit/framing.mjs) 增加 `{ kou: [x, y, s] }`，在注册表的 `kouOnly` 追加 `[永久键, 显示名]`。从练习表移除同键试作。双版本都读 `art/hiit/kou/hiit-<key>.svg`，构建没有第二份副本。
5. 执行本页末尾的重绘、核对和验收。提交绘图源、构图、注册项与正式 SVG。工作台输出目录、试读记录和页面截图留在本机。

## 握姿与承重点

| 绘图源 | 可复用的结构 |
| --- | --- |
| [iron.mjs](../../scripts/hiit/strength/iron.mjs) | 六角哑铃、指节、钢轴、曲杆、橡胶杠铃片与套筒。 |
| [platform.mjs](../../scripts/hiit/strength/platform.mjs) | 从坐垫上缘定位。凳脚与铰链留在地面坐标中，只有靠背和支架改变。 |
| [press.mjs](../../scripts/hiit/strength/press.mjs) | 背垫倾角与躯干联动，近、远侧肘腕在固定镜头中单独确定。 |
| [arms.mjs](../../scripts/hiit/strength/arms.mjs) | 从同一副脚位出发。先画远臂，再画胸和头，最后让近臂压过躯干。 |
| [barbell.mjs](../../scripts/hiit/strength/barbell.mjs) | 直杆、曲杆和肩扛。握点随轴一起转动，手套在杠上合拢。 |
| [load.mjs](../../scripts/hiit/strength/load.mjs) | 凳上后脚、沙包织带、六角杠的前后框与高把。 |
| [body.mjs](../../scripts/hiit/strength/body.mjs) | 手掌接地、罗马椅的髋垫与脚挡、单杠的悬挂点。 |
| [fly.mjs](../../scripts/hiit/strength/fly.mjs) | 两臂微曲展开，近远侧哑铃随凳背改变轴向。 |
| [rows.mjs](../../scripts/hiit/strength/rows.mjs) | 掌膝支撑、胸托、自由杠铃三种支撑和握点。 |
| [smith.mjs](../../scripts/hiit/strength/smith.mjs) | 两侧导轨、止挡、滑座、共轴杠铃和握点投影。 |
| [guided.mjs](../../scripts/hiit/strength/guided.mjs) | 坐姿推肩、三种卧推角度、俯身划船和背杠深蹲的组装顺序。 |

`iron(st).dumbbell(grip, axis, options)` 将哑铃、手套画在同一个握点。用 `hideHand: true` 省去通用手掌，在 `beforeHand` 调用一次哑铃画法。握点和袖口的方向由前臂确定。以下片段摘自站姿动作的装配方式，`b` 是 [actor](../../scripts/hiit/actor.mjs) 返回的角色。

~~~js
const { dumbbell } = iron(st);
const grip = [129, 288];
b.arm(b.far, [248, 443], grip, {
  back: true,
  hideHand: true,
  beforeHand: () => dumbbell(grip, -3, { palm: true, thumb: -1, depth: 0.22, size: 1.03 }),
});
~~~

- `axis` 从画面向右起，顺时针为正。正端朝向镜头。`depth` 是轴在景深方向的分量，常用 0.22 到 0.79。投影长度按 `√(1 − depth²)` 缩短，端面随之变宽。侧面要留出手套，朝向镜头的端面可适当遮挡手指。
- `palm` 控制掌侧指节，`thumb` 取 1 或 −1 指定拇指端。屈臂时先看握杆方向，再看腕和肘。两手握同一根杠时用两个 `grip` 定位前臂，画完杠身再各画一次 `glove`。曲杆须沿斜段转动手掌。
- 铸铁使用暗青色 `#345E5A` 和灰绿 `#548982`，握杆为 `#A8B1AE`，软垫为 `#577B78`。沙包用鼠尾草绿 `#8DA59B` 与深灰绿 `#526C67` 区分布面和侧片，竖向织带用 `#393F3F`。暖炭黑轮廓、上缘高光、下缘投影沿用角色规范。
- 1000 方形画布映射到 48 CSS px。先等比缩放，再平移。边角净距按圆角半径 312.5 个单位计算，尽量保留 20 单位。检查手腕与脸、上臂与凳背、铃片与膝盖之间的空隙。对照板先用 48 px 盲看，再用 144 px 检查关节。

## 图鉴

名称仅供在插画选择器里检索。旧 HIIT 的 `weighted-lunge` 继续使用原有图。力量动作「负重箭步蹲」要呈现肩扛软沙包，请选择「沙包负重箭步蹲」。即使同名，程序也不会替已有动作更改绑定。

### 卧推与上斜角度

| 48 px | 母版与稳定键 | 需要看清的结构 |
| :---: | --- | --- |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-bench-press.svg" alt="哑铃平板卧推"> | 哑铃平板卧推<br>`dumbbell-bench-press` | 凳面、座垫齐平。肘向外，前臂向上，哑铃端面朝向镜头。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-incline-press.svg" alt="哑铃上斜卧推"> | 哑铃上斜卧推<br>`dumbbell-incline-press` | 靠背升至 38°，肩高于髋，下方露出高三角支撑。双脚仍踩地。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-low-incline-press.svg" alt="哑铃上斜卧推·15°"> | 哑铃上斜卧推·15°<br>`dumbbell-low-incline-press` | 靠背只上抬 15°，座垫保持水平。肩髋高差和短支撑都要能读出来。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-neutral-bench-press.svg" alt="哑铃对握卧推"> | 哑铃对握卧推<br>`dumbbell-neutral-bench-press` | 掌心相对，肘贴近身体，握杆顺着躯干。留出两个独立的长侧面。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-barbell-bench-press.svg" alt="杠铃卧推"> | 杠铃卧推<br>`barbell-bench-press` | 同一根直杆穿过双手，近侧套筒露出。杠铃、手腕和肩在胸部上方。 |

### 推肩、平举与臂屈伸

| 48 px | 母版与稳定键 | 需要看清的结构 |
| :---: | --- | --- |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-shoulder-press.svg" alt="哑铃推肩"> | 哑铃推肩<br>`dumbbell-shoulder-press` | 坐姿略朝左，双脚落地，双肘外展，掌心向前。两根握杆横排在头部两侧上方。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-neutral-shoulder-press.svg" alt="哑铃对握推肩"> | 哑铃对握推肩<br>`dumbbell-neutral-shoulder-press` | 坐姿略朝右，前臂向前收，掌心相对。两只近端六角面朝前，背垫接住躯干。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-lateral-raise.svg" alt="哑铃侧平举"> | 哑铃侧平举<br>`dumbbell-lateral-raise` | 从正面看，肘略高于手腕，双臂向左右展开。两条弧线在身体外侧。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-front-raise.svg" alt="哑铃前平举"> | 哑铃前平举<br>`dumbbell-front-raise` | 从斜侧看，双臂朝视线方向伸出，前后错开，手套和铃片不相连。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-single-arm-triceps-extension.svg" alt="哑铃单臂过头臂屈伸"> | 哑铃单臂过头臂屈伸<br>`dumbbell-single-arm-triceps-extension` | 一只哑铃落在脑后，上臂贴近头侧，肘高于头壳。另一手扶上臂。 |

### 弯举与握位

| 48 px | 母版与稳定键 | 需要看清的结构 |
| :---: | --- | --- |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-alternating-curl.svg" alt="哑铃交替弯举"> | 哑铃交替弯举<br>`dumbbell-alternating-curl` | 举起侧掌心翻向上，两只铃的握杆近水平。另一侧手低于髋。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-alternating-hammer-curl.svg" alt="哑铃交替锤式弯举"> | 哑铃交替锤式弯举<br>`dumbbell-alternating-hammer-curl` | 一高一低。屈肘侧拇指朝上，上下铃片分开。下垂侧的端面转向镜头。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-hammer-curl.svg" alt="哑铃锤式弯举"> | 哑铃锤式弯举<br>`dumbbell-hammer-curl` | 双手同时对握上提，肘靠近身体。双侧器械等高，竖向并列。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-barbell-curl.svg" alt="杠铃弯举"> | 杠铃弯举<br>`barbell-curl` | 双手反握，左右抓在同一直线上。大臂向下，直杆上提到胸前。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-ez-bar-curl.svg" alt="EZ 杆二头弯举"> | EZ 杆二头弯举<br>`ez-bar-curl` | 缩短杆身，半旋后握住对称斜段。保留中央连续折线和两端直套筒。 |

### 下肢与负重

| 48 px | 母版与稳定键 | 需要看清的结构 |
| :---: | --- | --- |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-bulgarian-split-squat.svg" alt="哑铃保加利亚分腿蹲"> | 哑铃保加利亚分腿蹲<br>`dumbbell-bulgarian-split-squat` | 前脚踩地，后脚背搭在短凳上。后膝离地，双手持铃垂在腿侧。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-barbell-squat.svg" alt="杠铃深蹲"> | 杠铃深蹲<br>`barbell-squat` | 上背承杠，双膝朝脚尖方向展开，髋落在两膝之间，脚掌都踩实。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-barbell-lunge.svg" alt="杠铃箭步蹲"> | 杠铃箭步蹲<br>`barbell-lunge` | 上背承杠，前膝屈曲，后脚跟抬起。画迈步下沉的一拍，留出两腿间隙。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-sandbag-lunge.svg" alt="沙包负重箭步蹲"> | 沙包负重箭步蹲<br>`sandbag-lunge` | 近长方体软沙包横跨上背，双手抓竖向织带。压出包角皱褶，后膝接近地面。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-hex-bar-deadlift.svg" alt="六角杠硬拉"> | 六角杠硬拉<br>`hex-bar-deadlift` | 双脚在六边形内，屈髋、直臂，对握抬高的把手。前框横过胫骨，后框被腿遮挡。 |

### 自重与固定支撑

| 48 px | 母版与稳定键 | 需要看清的结构 |
| :---: | --- | --- |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-push-up.svg" alt="俯卧撑"> | 俯卧撑<br>`push-up` | 从脚尖到肩保持直线。两只打开的手掌和前脚掌落地，肘朝后。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-back-extension.svg" alt="山羊挺身"> | 山羊挺身<br>`back-extension` | 脚底抵斜板，滚筒压在小腿后，髋垫托住大腿。抱臂折髋，肩向上回伸。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-hanging-leg-raise.svg" alt="悬垂举腿"> | 悬垂举腿<br>`hanging-leg-raise` | 双手悬挂，靴底前伸，腿接近水平。没有地面投影，动势留在足下。 |

### 飞鸟与划船

| 48 px | 母版与稳定键 | 需要看清的结构 |
| :---: | --- | --- |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-flat-fly.svg" alt="平板哑铃飞鸟"> | 平板哑铃飞鸟<br>`dumbbell-flat-fly` | 凳面水平，前臂向外打开，两根短柄沿躯干方向。近侧手套在耳轴下方。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-incline-fly.svg" alt="上斜哑铃飞鸟"> | 上斜哑铃飞鸟<br>`dumbbell-incline-fly` | 躯干随背垫抬起。肘略低于手，向心收拢的弧线留在头顶两侧。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-single-arm-row.svg" alt="单臂哑铃划船"> | 单臂哑铃划船<br>`dumbbell-single-arm-row` | 远侧手掌和同侧膝压住平凳。近侧脚着地，单只哑铃被拉向腰侧。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-dumbbell-incline-row.svg" alt="双臂上斜哑铃划船"> | 双臂上斜哑铃划船<br>`dumbbell-incline-row` | 胸口贴斜垫，两脚分立。两肘向侧后方抬起，前臂下垂，两只哑铃分列凳外。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-barbell-overhand-row.svg" alt="俯身正手杠铃划船"> | 俯身正手杠铃划船<br>`barbell-overhand-row` | 屈髋、背部前倾，双手正握同一根自由直杆，拉向下胸与上腹之间。 |

### 史密斯机

| 48 px | 母版与稳定键 | 需要看清的结构 |
| :---: | --- | --- |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-smith-seated-shoulder-press.svg" alt="史密斯坐姿推肩"> | 史密斯坐姿推肩<br>`smith-seated-shoulder-press` | 短靠背近乎直立，臀部坐实，双足落地。两肘打开，杠在提手上方。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-smith-bench-press.svg" alt="史密斯平板卧推"> | 史密斯平板卧推<br>`smith-bench-press` | 长垫与座垫同高，肩髋齐平。直杆在胸部上方。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-smith-incline-press.svg" alt="史密斯上斜卧推"> | 史密斯上斜卧推<br>`smith-incline-press` | 背垫升至 38°。肩高于髋，长支撑下方留出三角形空隙。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-smith-low-incline-press.svg" alt="史密斯上斜卧推·15°"> | 史密斯上斜卧推·15°<br>`smith-low-incline-press` | 背垫只升 15°。用完整的浅斜边和短支架区别于平板。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-smith-bent-over-row.svg" alt="史密斯俯身划船"> | 史密斯俯身划船<br>`smith-bent-over-row` | 髋向后折，杠在腹前，两肘高于腕。滑座落在两根竖轨中段。 |
| <img width="48" height="48" src="../../art/hiit/kou/hiit-smith-squat.svg" alt="史密斯杠铃深蹲"> | 史密斯杠铃深蹲<br>`smith-squat` | 杠压在上背，靠近后颈。髋下沉，两膝向外打开，鞋底踩实。 |

## 复用胸托和双导轨

画俯卧划船时，先放 `platform(st).chestSupport([285, 540], 42)`。原点是斜垫低端，正角度向右上抬。支杆上铰点跟随垫底，脚架保持水平。绘制顺序见 [rows.mjs](../../scripts/hiit/strength/rows.mjs) 的 `supported`。先画远腿、胸托和远臂，再画机身、近腿、头、近臂。转到斜前方观察，检查两侧肘腕、胸垫和足底。两只哑铃必须都在垫外。

画史密斯机时从 [guided.mjs](../../scripts/hiit/strength/guided.mjs) 选择最接近的姿势。下面是坐姿推肩的装配顺序，`b` 为已经定位的角色。

~~~js
const rig = smith(st, {
  center: [420, 35], angle: -3,
  width: 408, guide: 314, grip: 203,
  size: 0.92, depth: 0.41, top: -93, floor: 760, stop: 425,
});
rig.frame();
// 此处画座椅和远腿
b.arm(b.far, [176, 224], rig.left, { back: true, hideHand: true });
// 此处画机身、头和近腿
b.arm(b.near, [666, 196], rig.right, { hideHand: true });
rig.shaft();
rig.hands();
~~~

- `center` 是画面中两片配重中心的中点。`angle` 控制杠轴，导轨始终竖直。沿杠轴从内到外，握点、导轨、配重片的半跨度满足 `0 < grip < guide < width`。
- `top` 与 `floor` 是机架顶、底的纵坐标。`stop` 从底座向上量。检查两侧安全挡块低于滑座，左右配重片与立柱之间能看见套筒。
- 斜看卧推时用 `perspective` 控制近大远小，正面用默认值 0。改参数后，滑座、手套、套筒和铃片会联动。直接用 `rig.left`、`rig.right` 作握点，按镜头判断哪只手在前。深蹲先画 `rig.shaft()` 再画机身，最后补手套和头。
- 三种卧推共用 `press`。在同一画布比较 `flat`、`incline`、`low` 三组参数。用 `inset` 让凳脚避开机架底座。`thick: true` 加深垫面并下移横梁，保留细缝，握点与背部接触面保持原位。检查靠背边缘、支架和前臂有没有遮住脸。不要用角度标记代替姿势变化。

## 重绘和验收

~~~sh
node scripts/hiit/export.mjs
node scripts/hiit/export.mjs --check
node design/hiit/build.mjs --check
node design/hiit/build.mjs
node design/hiit/test-browser.mjs
~~~

- 浏览器验证需要项目原有的 Playwright 和对应浏览器。按[两种构建的步骤](../../docs/hiit-illustrations.md#rebuild-and-verify)验证打包、缓存和数据兼容性。换了绘图源还应检查 [设计资产核对方法](README.md)。
- 从干净的合成动作库绑定插画，在 Chromium 与 WebKit 的 440 × 956 竖屏、DPR 3 列表检查 48 px 图块与 66 px 行高。与更新前相同状态对照，查看选择器、详情页、照片覆盖与移除、未知键回退、离线重开和备份往返。
- 无标签试读使用未被遮挡的列表原图，按实际边界截取 144 × 144 像素。打乱顺序，移除名称、键和前后条目。保留逐题原答、候选顺序、误判和放大方式。分别标注模型、真人与实机验证情况。
