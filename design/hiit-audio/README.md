# Railstrike / 锻轨 B

这套原创非音乐提示音源自已选定的整组试听（B，2026-12-28）。不含外部录音、旋律、采样库或歌曲素材。撞击的质量、接触、阻尼金属共振、宽带短音和反射均由确定性合成程序生成。

- countdown: 86ms 单次击打，由倒计时每秒重复
- work: 199ms 发力重击
- halfway: 680ms 七下，99ms 起音间距，每下 86ms
- rest: 188ms 刹停卸力
- stage-rest: 244ms 短双扣
- cycle-rest: 472ms 宽双落点
- manual-rest: 363ms 刹停后锁扣
- complete: 567ms 收势后的宽重落点，仅自然完整完成时

## 再现

离线开发工具依赖 Python 3、NumPy 2.3.5、SciPy 1.17.0（生成试听时的版本）；发布及浏览器不需要这些依赖。运行 python3 design/hiit-audio/render.py 重新生成 app/hiit-timer-samples.js。该文件是 48kHz、单声道、16-bit little-endian PCM 的标准 Base64 文本；便于同一版本离线完整缓存。每个音色独立编码、首次使用同步解码，音频上下文关闭时释放 AudioBuffer；无运行时网络依赖、额外预热或媒体元素。独立参考 PCM SHA-256 在 tests/hiit-railstrike-reference.js，重新生成必须在一致的试听版本下保持一致；更换音色时需要明确新参考。

音量 50% 的绝对增益为 1，保留批准试听的动态与相对峰值；100% 为 2，全部源文件的原始峰值小于 0.48，故保持浮点图内峰值小于 0.96。合成源本身具有极短边缘包络，避免叠加旧正弦包络。播放器继续只申请 ambient；诊断 A/B/C 是独立比较工具，不以锻轨 B 替换原本统一的诊断波形。

验收: Node 全八个 SHA-256 + 半程七击间距、接近等能量、静音间隔、重叠时序、取消及 watchdog；浏览器 OfflineAudioContext 实际渲染主图，与批准参考逐样本校验，实际训练入口检查 1–8 / 10 / 20 / 40 秒状态及播放取消。桌面引擎不能证明 iPhone 外放、耳机或 QQ 音乐真实混音听感。
