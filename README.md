**1.0.2 · 宿主 API 3**

支持 Canary 和升级到 API 3 的 Stable。Stable 1228_01 仍为 API 1，无法安装此版本。最低宿主为 0.1.4 构建 1222_04，能力要求见 [plugin.json](plugin.json)。

Canary 频道要求：Canary 1222_04 起，必须具有插件清单列出的 API 3 扩展。

# Tatsukini-Neon-Beat-Grid

NEON//SCOPE 插件：**节拍网格 / Tap tempo / 自动 BPM**（apiVersion 3）

## 功能

- **自动 BPM**：读取宿主 `audio.analyze()` 的离线分析结果（有工程 MIDI BPM 时优先采用 MIDI 的 BPM；没有 MIDI 时用能量 / 起音自相关估计）
- **Tap tempo**：在「设置 → 插件 → 节拍网格 / BPM 控制」里跟着音乐连点 2–8 次，取间隔中位数得到 BPM；第一次点击的时间作为拍点锚点
- **手动控制**：手动 BPM、拍点偏移（秒）、每小节拍数（2 / 3 / 4 / 6）
- **舞台节拍网格**：在整张舞台上叠加移动的拍线、小节号、固定播放头与拍点光点（可在面板/插件设置中关闭或调强度）
- **拍点脉冲**：每拍开始时轻微提亮舞台
- **节拍网格模块**：模块库新增「节拍网格」（TEMPO）；绘制局部拍线、小节号、当前拍 / 相位与 BPM 读数；可调显示拍数与是否显示小节号

## 安装

NEON//SCOPE → 设置 → 插件 → 从 GitHub 安装：

```text
Tatsukini/Tatsukini-Neon-Beat-Grid
```

或 `github:Tatsukini/Tatsukini-Neon-Beat-Grid`。

> 需要宿主版本 ≥ 0.1.4（插件 API 3 的 `audio.analyze()` / `audio.getAnalysis()` 扩展，2026-12-22 起）。

## 使用

1. 打开/导入音频并播放，插件会自动分析一次（缓存到当前音频，切歌自动重算）。
2. 设置 → 插件 → **节拍网格 / BPM 控制**：可查看当前 BPM / 来源 / 拍点，或 Tap tempo、改手动 BPM / 偏移。
3. 想看到局部网格：模块库 → 添加「节拍网格」。
4. 舞台整屏网格与拍点脉冲由插件设置里的「舞台节拍网格 / 拍点脉冲 / 网格强度」控制，默认开启；会随导出一起绘制。

## 权限

- `modules`：注册节拍网格模块（宿主对 `modules` 权限不弹确认）。

## 文件

- `plugin.json` — 清单（apiVersion 3，依赖 neon-scope >= 0.1.4）
- `index.js` — 插件入口
- `LICENSE` — AGPL-3.0-or-later（与 NEON//SCOPE 插件生态一致）

## 已知限制

- 自动 BPM 对纯音频是估计值（自相关 + 先验）；遇到半拍/双拍歧义或自由速度时，请用 Tap tempo 或手动 BPM。
- 节拍相位由分析结果（或 Tap 第一次点击）决定；偏移可微调，但不能自动纠正所有切分拍。
- 舞台叠加的拍线与拍点光点会出现在导出中；不想入片时在面板关闭「舞台节拍网格 / 拍点脉冲」。
