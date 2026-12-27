# Repfolio 动作插画工作室

<img src="examples/Partners.svg" width="560" alt="阿扣与站在跳箱上的小铛击掌">

**从新克隆的仓库开始**　用 Node.js 24 在仓库根目录执行以下命令。绘制、重绘核对、生成工具均可离线完成，无需安装依赖、字体或插件。

~~~sh
node scripts/hiit/export.mjs --check
node design/hiit/build.mjs --check
node design/hiit/build.mjs
~~~

用支持导入映射（import map）的现代浏览器直接打开 `design/hiit/out/` 下的文件。每个 HTML 可单独复制到离线环境。不需要启动 App 或本地服务器。系统文件预览器可能禁用脚本。

| 文件 | 最先试什么 |
| --- | --- |
| **Parts.html** | 选小铛，切到「拆分」，点钟帽或靴子。查看每个部件的连接点，下载单件或整张分层 SVG。 |
| **Pose.html** | 选「农夫行走」，切到「单独角色」，打开 [阿扣听令](examples/kou-listen.json) 或 [小铛准备](examples/dang-ready.json)。修改肘部，分别保存姿势 JSON 和 SVG。 |
| **Review.html** | 导入刚保存的 JSON，放在同一角色的母版旁。用 48 px 检查剪影，切换 144 px 查看握柄。按「打乱并隐藏名称」试读，按「显示答案」核对原编号。在地址末尾加 `#blind` 并重新载入即可从无标签页开始。 |

页面只在内存里保存改动。关页前保存 JSON。下载的 SVG 没有控制点，不能反向导入工作台。对照板显示的是本地矢量预览，包含下文的练习图。它不记录答题数据。实际验收还需查看 App 渲染。

## 设计资源

| 任务 | 入口 |
| --- | --- |
| 保持角色一致 | [中文绘制规范](drawing.zh.md) · [阿扣六视图](../../art/hiit/kou.svg) · [小铛六视图](../../art/hiit/dang.svg) · [12 张独立单图](characters/) |
| 找相近动作 | [力量动作与器械画法](strength.zh.md) · [HIIT 逐项图鉴](../../docs/hiit-illustrations.md#pose-index) · [阿扣 51 张](../../art/hiit/kou/) · [小铛 17 张](../../art/hiit/dang/) |
| 重新装配角色 | [部件说明与对齐公式](parts/README.md) · [60 个部件](parts/art/) · [4 张分层图](parts/layers/) · [127 个连接点、变换矩阵与文件摘要](parts/index.json) |
| 画新动作 | [角色和色板](../../scripts/hiit/characters.mjs) · [装配](../../scripts/hiit/actor.mjs) · [器械、投影与动势](../../scripts/hiit/props.mjs) · [构图](../../scripts/hiit/framing.mjs) |
| 理解工作台 | [姿势转换](studio/engine.mjs) · [命令行](studio/renderer.mjs) · [部件绘制](parts/design.mjs) · [装配范例](parts/assemble.mjs) · [导出清单](kit.mjs) · [离线页面打包](pages.mjs) |

`scripts/hiit/` 是正式绘图源。工作台直接调用同一套绘图函数。插画名称和稳定键来自[共享插画注册表](../../app/illustration-registry.js)。HIIT、力量动作共享插画，但不共享动作目录或 ID。角色设定稿、部件和动作稿的笔触有意区分。切勿把六视图缩成列表图标。

## 新动作演练 · 哑铃侧平举

下方 `lateral-raise` 是两个角色的练习稿。选择器里的正式版使用 `dumbbell-lateral-raise`，配有专门绘制的六角哑铃和手套。可在工作台里切换比较。标有「阿扣」的单角色母版会自动选中阿扣，换到双角色母版可继续编辑小铛。

| 阿扣 · 雾蓝灰 | 小铛 · 陶土色 | 先看缩略图 |
| :---: | :---: | :---: |
| <img src="examples/kou-lateral-raise.svg" width="190" alt="阿扣侧平举"> | <img src="examples/dang-lateral-raise.svg" width="190" alt="小铛侧平举"> | <img src="examples/kou-lateral-raise.svg" width="48" alt="阿扣侧平举"> <img src="examples/dang-lateral-raise.svg" width="48" alt="小铛侧平举"><br><img src="../../art/hiit/kou/hiit-farmers-walk.svg" width="48" alt="阿扣农夫行走"> <img src="../../art/hiit/dang/hiit-farmers-walk.svg" width="48" alt="小铛农夫行走"> |

上排举起，下排提行。两者都有两只哑铃。侧平举的识别点在肩高的肘、略低的手腕与两脚同时着地的正面站姿。两道短弧从髋侧向上收，停在配重片之前。小铛用更短的臂展，拨片上方留出空间。两人各有一组场景变换。

1. **先做设计练习。** 复制 [lateral-raise.mjs](examples/lateral-raise.mjs)，改函数名和姿势，在 [studies.mjs](studio/studies.mjs) 加一项独立的英文短横线键、中文名、绘图函数和两组 `frame`。此时不改 App 注册表、白名单或正式动作。运行 `node design/hiit/build.mjs`，重开页面即可从「练习」选到它。
2. **定支点，再画人物。** 用模型坐标分别标上握点、鞋底、椅面、踏板或目标。调用 `actor(st, pose)`，明确领口 `top`、躯干顺时针角度 `lean`、肩髋投影 `spread` 和 `hipSpread`、头心 `headAt`、独立头角 `angle`、视线 `face.look`。用 `st.isKou` 分开定位。远肢、机身、头、近肢按真实遮挡排序。
3. **让连接点有物理意义。** 每臂调用一次 `arm(肩, 肘, 握点, 选项)`。范例让哑铃和手共用同一个握点，在 `beforeHand` 画哑铃再合拢手套。每腿调用一次 `leg(髋, 膝, [鞋底横坐标, 纵坐标, 旋角, 朝向, 比例], 选项)`。检查前后脚分离、套筒露出与接地投影。工作台编辑第一次调用的角色，Burpee 的前一拍保持原样。
4. **回到小图迭代。** `frame: [x, y, s]` 先等比缩放再平移。用「适配画幅」作为起点，在 48 px 下复核光学中心、脸与手套间的负空间、圆角边界。开关关节点，检查变化前后的剪影。保存两个角色的草稿，把结果写回绘图函数和各自的构图参数。
5. **保留可再生的结果。** 用 `node design/hiit/build.mjs --write` 重绘受管理的设定稿、部件、装配图、练习稿与索引，核对 Git 差异，再用 `--check` 检查。单独修改导出的路径会在重绘时丢失。保留想继续编辑的 JSON，注明所依赖的母版提交。临时稿放在已忽略的 `out/`。

### 从已有姿势开始

无图形界面的 Agent 可将下面一段直接粘贴到仓库根目录的终端。先运行本页开头的生成命令。此例使阿扣视线向右，第一只手臂的肘向右下方移一点。只在 `out/` 写草稿。

~~~sh
node design/hiit/studio/renderer.mjs --init kou lateral-raise > design/hiit/out/start.json
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs'
const dir = 'design/hiit/out/'
const pose = JSON.parse(readFileSync(dir + 'start.json', 'utf8'))
pose.look = 8
pose.offsets.elbow1 = [4, 12]
writeFileSync(dir + 'draft.json', JSON.stringify(pose, null, 2) + '\n')
JS
node design/hiit/studio/renderer.mjs --points design/hiit/out/draft.json > design/hiit/out/points.json
node design/hiit/studio/renderer.mjs design/hiit/out/draft.json > design/hiit/out/draft.svg
~~~

`--points` 给出可用于改写母版的 `actor` 输入、按绘制顺序排列的 `limbs`、最终 `frame` 和 14 个点。模型原点在左上，向右、向下为正。上例 `elbow1.raw` 从 `[607,281]` 变为 `[611,293]`，画布上的 `pos` 为 `[32 + 611 × 1.17, 55 + 293 × 1.17]`。画板为 1000 方，除以 1000 再乘 48 得到 CSS 像素。回写场景坐标时使用 `raw`，只在最外层应用一次 `frame`。器械、轨迹与遮挡仍需在绘图函数中安排，`paintsBeforeHand` 标记了有绘图回调的手。

| 姿势字段 | 含义 |
| --- | --- |
| `version`、`role`、`key` | 使用 `--init` 生成完整 `repfolio-pose/1` 文件，角色为 `kou` 或 `dang`。键选正式动作或练习。 |
| `canvas`、`offsets` | `scene` 锁定设备、握点与脚位，可移头、两肘、两膝。`solo` 还可移动领口、握点与鞋底，移除原器械与投影。偏移均为二元数值。1、2 按该类肢体的绘制顺序编号，先看 `limbs` 确认左右。 |
| `face`、`mood`、`angle`、`look`、`lever`、`lean` | 视角与表情可沿用母版。角度为度数增量，视线是横向偏移。小铛可调拨片。惊讶限阿扣，害羞限小铛。 |
| `hand1/2`、`handTurn1/2`、`shoe1/2`、`prop`、`propTurn` | 单独角色可修改手势与手脚角度。器械选 `none`、`bell`、`dumbbell` 或 `pair`。单件在第二只手。 |
| `zoom`、`dx`、`dy` | 围绕画布中心缩放的百分数及最后的平移量。画幅调整不会改动原始关节。 |

字段枚举和数值边界见 [engine.mjs](studio/engine.mjs) 的 `entries` 和 `bounds`。导入只接受 16 KiB 以内、字段完整的姿势 JSON。禁止嵌入脚本、路径或外部资源。工作台不自动求解关节长度、碰撞或受力。

## 选择最近的参考场景

| 绘图源 | 主要区分线索 |
| --- | --- |
| [erg](../../scripts/hiit/erg.mjs) | 划船机沿低导轨水平拉索。滑雪机从双高滑轮向下拉。 |
| [cycles](../../scripts/hiit/cycles.mjs) | 单车俯身、固定把和小飞轮。Assault Bike 双活动把前后错位，大风扇留空。 |
| [track](../../scripts/hiit/track.mjs) | 冲刺两脚腾空，软梯要看见脚落在格内，滑冰跳的游离腿交叉到身后。 |
| [jumps](../../scripts/hiit/jumps.mjs) | 跳箱留出鞋底和箱面的间隙。Burpee 跳远保留低位俯卧撑的前一拍。 |
| [bells](../../scripts/hiit/bells.mjs) | 摇摆在胸前、单手起坐在肩上、平板拖铃在胸下、转体在髋侧。先读壶铃落点，再读躯干方向。 |
| [carry](../../scripts/hiit/carry.mjs) | 农夫行走双手垂直提重，负重箭步蹲杠在上背、后膝接近地面。 |
| [medicine](../../scripts/hiit/medicine.mjs) | 上投看靶、球离手。下砸折髋、球触地。遮住箭头再检查。 |

## 验证与交接

- **只做创作**　上方两条 `--check` 只读。默认生成命令只写 `out/`。部件的 SHA-256、层级和连接点在仓库中可直接读取。工具页由本地源码生成，不提交打包 HTML、个人资料或设备截图。
- **验证编辑器**　安装项目原有开发依赖及对应 Playwright 浏览器后，运行 `node design/hiit/build.mjs` 和 `node design/hiit/test-browser.mjs`。脚本用隔离的 Chromium 和 WebKit 打开本地文件，禁止 HTTP(S)，校验 SVG 导出、关节、姿势恢复、无标签显示及真实元素尺寸。无需登录。
- **注册插画**　用一个稳定键将正式绘图函数加入 [plates](../../scripts/hiit/library.mjs)，在[构图表](../../scripts/hiit/framing.mjs)写入对应坐标。单独创作阿扣时，向[注册表](../../app/illustration-registry.js)的 `kouOnly` 增加 `[永久键, 显示名]`，只写 `kou` 坐标并导出一份。双角色作品加入 `registry`，提供两组构图和两份母版。若与练习同键，移出练习表。工作台选单、插画选择器、构建白名单和离线缓存都从注册表派生。只接收仓库内审核过的正式图。
- **动作绑定**　在哑铃、杠铃、史密斯、其他或 HIIT 动作编辑页点「选择内置插画」，选图后保存。移除优先显示的照片即可看见绑定插画。「默认图」清除显式绑定，回到分类或 HIIT 预设图。改插画名称时保留稳定键。力量插画无需更改 HIIT 预设、`icon_key`、目录版本或用户资料。只有另行获准新增预设时才遵循[动作数据契约](../../docs/action-library.md)。
- **双版本核对**　正式源变更后先执行 `node scripts/hiit/export.mjs` 重绘，再同步设计资产并核对两套输出。[正式构建和测试步骤](../../docs/hiit-illustrations.md#rebuild-and-verify)包含两种角色。生产构建按键只取一张正式 SVG，单角色稿始终使用该角色，工作台、练习稿、部件和设定稿均不进 App 或离线缓存。
- **真实尺寸验收**　在 440 × 956 竖屏、DPR 3 的干净测试库里，用两种引擎看首屏、末屏和搜索。复核 48 × 48 CSS px、15 px 圆角与 66 px 行高。离线冷启后检查所有图片解码、个人照片优先、移除恢复和未知键回退。只用合成数据。
- **辨识证据**　从真实列表无压缩截取 144 × 144 设备像素，打乱顺序，移除名称、文件名、键与相邻条目。让未看过答案的试读者独立命名，允许重复回答。记录题面、原答案、误判对及样本量。由误判反推要调整的轮廓、触点或方向。单独报告模型结果、真人试读及物理 iPhone 验证，未测项明确标出。
