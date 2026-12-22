// Tatsukini-Neon-Beat-Grid — 节拍网格 / Tap tempo / 自动 BPM
// NEON//SCOPE 插件 · apiVersion 3 · 使用宿主新增的 context.audio.analyze() / getAnalysis()
const PLUGIN_ID = 'tatsukini-neon-beat-grid';
const FONT = '"Cascadia Code", "Consolas", monospace';
const SANS = '"Bahnschrift", "Segoe UI Variable", "Microsoft YaHei UI", sans-serif';

export async function activate(context) {
  const { audio, settings, hooks, toast, theme, draw } = context;
  const { clamp, rgba } = draw;

  settings.define([
    { key: 'bpmOverride', label: '手动 BPM（0 = 自动）', type: 'number', default: 0, min: 0, max: 300, step: 0.1 },
    { key: 'beatOffset', label: '拍点偏移（秒）', type: 'number', default: 0, step: 0.01, help: '正值让网格整体后移；只改相位，不改 BPM。' },
    { key: 'beatsPerBar', label: '每小节拍数', type: 'select', default: '4', options: [['2', '2 拍'], ['3', '3 拍'], ['4', '4 拍'], ['6', '6 拍']] },
    { key: 'showStageGrid', label: '舞台节拍网格', type: 'toggle', default: true },
    { key: 'stageFlash', label: '舞台拍点脉冲', type: 'toggle', default: true },
    { key: 'gridOpacity', label: '网格强度', type: 'range', min: 5, max: 60, step: 5, default: 22, unit: '%' },
  ]);

  let analysis = null;
  let analyzing = false;
  let taps = [];
  let panelRefresh = null;

  const numSetting = (key, fallback) => {
    const v = Number(settings.get(key, fallback));
    return Number.isFinite(v) ? v : fallback;
  };

  function readCfg() {
    return {
      bpmOverride: Math.max(0, numSetting('bpmOverride', 0)),
      beatOffset: clamp(numSetting('beatOffset', 0), -10, 10),
      beatsPerBar: clamp(Math.round(numSetting('beatsPerBar', 4)), 1, 12),
      showStageGrid: settings.get('showStageGrid', true) !== false,
      stageFlash: settings.get('stageFlash', true) !== false,
      gridOpacity: clamp(numSetting('gridOpacity', 22), 5, 60),
    };
  }

  function effectiveGrid() {
    const cached = audio.getAnalysis?.();
    if (cached) analysis = cached;
    const cfg = readCfg();
    const autoBpm = Number(analysis?.bpm) || 0;
    const override = cfg.bpmOverride > 0;
    const bpm = override ? cfg.bpmOverride : autoBpm;
    const anchor = override
      ? numSetting('manualAnchor', 0) + cfg.beatOffset
      : (Number(analysis?.beatOffset) || 0) + cfg.beatOffset;
    let source = 'NONE';
    if (override) source = 'MANUAL';
    else if (autoBpm > 0) source = analysis?.bpmSource === 'midi' ? 'MIDI' : 'AUTO';
    return { cfg, bpm, anchor, source, autoBpm, beatsPerBar: cfg.beatsPerBar, analysis };
  }

  async function ensureAnalysis(force = false) {
    if (analyzing) return analysis;
    if (!audio.hasAudio) {
      if (force) toast('请先加载音频，再做 BPM 分析', 'error');
      return null;
    }
    analyzing = true;
    try {
      const result = await audio.analyze({ force });
      if (result) analysis = result;
      return analysis;
    } catch (err) {
      if (force) toast(`BPM 分析失败：${err?.message || err}`, 'error');
      return null;
    } finally {
      analyzing = false;
    }
  }

  // 播放时若还没有分析结果，自动跑一次（只读、缓存；切歌后自动重算）
  context.on('transport', (snap) => {
    if (snap?.playing && audio.hasAudio && !analysis) ensureAnalysis().catch(() => {});
  });

  // 采纳其他插件 / 面板触发的分析缓存，避免重复计算
  hooks.on('renderer:frame:before', () => {
    const cached = audio.getAnalysis?.();
    if (cached && cached !== analysis) analysis = cached;
  });

  function beatPosition(t, g) {
    const beatLen = 60 / g.bpm;
    const rel = (t - g.anchor) / beatLen;
    const cur = Math.floor(rel);
    return { beatLen, rel, cur, phase: rel - cur };
  }

  function drawStageOverlay(ctx, w, h, frame) {
    const g = effectiveGrid();
    const cfg = g.cfg;
    if (!(g.bpm > 0) || (!cfg.showStageGrid && !cfg.stageFlash)) return;
    const t = Number(frame.time) || 0;
    const { rel, cur, phase } = beatPosition(t, g);
    const accent = theme?.accent || '#ff4f8b';
    if (cfg.showStageGrid) {
      const span = 10;
      const beatPx = w / span;
      const playX = w * 0.34;
      ctx.save();
      for (let i = 0; i <= span; i += 1) {
        const k = cur - 3 + i;
        const x = playX + (k - rel) * beatPx;
        if (x < -2 || x > w + 2) continue;
        const bar = ((k % g.beatsPerBar) + g.beatsPerBar) % g.beatsPerBar === 0;
        const fade = Math.max(0.12, 1 - Math.abs(x / w - 0.34) * 1.25);
        const alpha = Math.min(0.68, (cfg.gridOpacity / 100) * (bar ? 1.55 : 1) * fade);
        ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
        ctx.lineWidth = bar ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
        if (bar) {
          ctx.fillStyle = `rgba(255,255,255,${Math.min(0.55, 0.2 + alpha)})`;
          ctx.font = `600 11px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`BAR ${Math.floor(k / g.beatsPerBar) + 1}`, x, h - 12);
        }
      }
      // 固定播放头（当前拍从右向左走到这里）
      ctx.strokeStyle = rgba(accent, 0.72);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, h);
      ctx.stroke();
      ctx.fillStyle = rgba(accent, 0.92);
      ctx.beginPath();
      ctx.moveTo(playX - 6, 0);
      ctx.lineTo(playX + 6, 0);
      ctx.lineTo(playX, 10);
      ctx.closePath();
      ctx.fill();
      // 拍点光点
      for (let k = cur - 2; k <= cur + 4; k += 1) {
        const x = playX + (k - rel) * beatPx;
        if (x < 0 || x > w) continue;
        const dist = Math.abs(k - rel);
        const rad = Math.max(1.6, 5.2 - dist * 1.1);
        const a = k === cur ? 0.35 + (1 - phase) * 0.55 : Math.max(0.08, 0.32 - dist * 0.09);
        ctx.fillStyle = rgba(accent, a);
        ctx.beginPath();
        ctx.arc(x, h - 42, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (cfg.stageFlash && phase < 0.28) {
      const a = (1 - phase / 0.28) * 0.11;
      ctx.save();
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  hooks.on('renderer:frame:after', ({ ctx, w, h, frame }) => drawStageOverlay(ctx, w, h, frame));

  // ── 节拍网格模块 ─────────────────────────────────────────────────────────
  context.registerModule({
    id: 'beat-grid',
    name: '节拍网格',
    code: 'BEAT GRID',
    glyph: '♩',
    about: '跟随实时节拍移动的网格线、小节号与 BPM 读数；BPM 来自自动分析 / Tap tempo / 手动设置。',
    w: 780,
    h: 190,
    category: 'TEMPO',
    options: [
      { key: 'spanBeats', label: '显示拍数', type: 'range', min: 4, max: 24, step: 1, default: 10, unit: ' 拍' },
      { key: 'showNumbers', label: '显示小节号', type: 'toggle', default: true },
    ],
    draw(ctx, mod, body, frame) {
      const g = effectiveGrid();
      const accent = body.accent || theme?.accent || '#ff4f8b';
      const x = body.x + 10, y = body.y + 10, w = body.w - 20, h = body.h - 20;
      ctx.save();
      if (!(g.bpm > 0)) {
        ctx.fillStyle = 'rgba(255,255,255,.36)';
        ctx.font = `11px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('等待 BPM：播放音频自动分析，或在 设置 → 插件 里用 Tap tempo', body.x + body.w / 2, body.y + body.h / 2);
        ctx.restore();
        return;
      }
      const span = clamp(Math.round(Number(mod.options?.spanBeats) || 10), 4, 24);
      const showNumbers = mod.options?.showNumbers !== false;
      const t = Number(frame.time) || 0;
      const { rel, cur, phase } = beatPosition(t, g);
      const beatPx = w / span;
      const playX = x + w * 0.34;
      const bottom = y + h;
      ctx.fillStyle = 'rgba(255,255,255,.025)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,.08)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      for (let i = 0; i <= span; i += 1) {
        const k = cur - 3 + i;
        const bx = playX + (k - rel) * beatPx;
        if (bx < x - 1 || bx > x + w + 1) continue;
        const bar = ((k % g.beatsPerBar) + g.beatsPerBar) % g.beatsPerBar === 0;
        const dist = Math.abs(k - rel);
        const a = bar ? 0.55 : Math.max(0.08, 0.3 - dist * 0.035);
        ctx.strokeStyle = bar ? rgba(accent, a) : `rgba(255,255,255,${a})`;
        ctx.lineWidth = bar ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(bx, y + 36);
        ctx.lineTo(bx, bottom - 16);
        ctx.stroke();
        if (showNumbers && bar) {
          ctx.fillStyle = rgba(accent, 0.72);
          ctx.font = `600 9px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(`BAR ${Math.floor(k / g.beatsPerBar) + 1}`, bx, y + 8);
        }
      }
      // playhead + current beat pulse
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playX, y + 30);
      ctx.lineTo(playX, bottom - 10);
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(playX, bottom - 10, 3 + (1 - phase) * 4, 0, Math.PI * 2);
      ctx.fill();
      // BPM 读数
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = accent;
      ctx.font = `700 18px ${SANS}`;
      ctx.fillText(`${g.bpm.toFixed(1)} BPM`, x + 4, y + 6);
      ctx.fillStyle = 'rgba(255,255,255,.38)';
      ctx.font = `9px ${FONT}`;
      ctx.fillText(`${g.source} · ${g.beatsPerBar}/4 · ${g.autoBpm && g.source !== 'AUTO' ? `${g.autoBpm.toFixed(1)} auto` : 'live'}`, x + 4, y + 28);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.font = `9px ${FONT}`;
      ctx.fillText(`BEAT ${((cur % g.beatsPerBar) + g.beatsPerBar) % g.beatsPerBar + 1}/${g.beatsPerBar} · ${(phase * 100).toFixed(0)}%`, x + w - 4, y + 10);
      ctx.restore();
    },
  });

  // ── 设置 → 插件 里的操作面板 ──────────────────────────────────────────────
  function panelHtml() {
    return `
      <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin-bottom:10px">
        <button class="mini-action" type="button" data-bg="analyze">自动分析 BPM</button>
        <button class="mini-action" type="button" data-bg="tap">Tap 节拍</button>
        <button class="mini-action" type="button" data-bg="auto">恢复自动 BPM</button>
        <button class="mini-action" type="button" data-bg="anchor">当前时刻对齐拍点</button>
        <span data-bg="status" style="font:600 11px ${FONT};color:var(--accent,#ff4f8b);margin-left:4px"></span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:9px;font:10px ${SANS};color:var(--muted,#a68d9a)">
        <label style="display:flex;align-items:center;gap:5px">手动 BPM
          <input data-bg="bpm" type="number" min="40" max="240" step="0.1" placeholder="自动" style="width:76px;height:24px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:5px;color:var(--text,#fff);padding:0 5px" />
        </label>
        <label style="display:flex;align-items:center;gap:5px">拍点偏移（秒）
          <input data-bg="offset" type="number" min="-10" max="10" step="0.01" style="width:68px;height:24px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:5px;color:var(--text,#fff);padding:0 5px" />
        </label>
        <label style="display:flex;align-items:center;gap:5px">每小节拍数
          <select data-bg="bar" style="height:24px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:5px;color:var(--text,#fff)">
            <option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="6">6</option>
          </select>
        </label>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:7px;font:10px ${SANS};color:var(--muted,#a68d9a)">
        <label style="display:flex;align-items:center;gap:5px"><input data-bg="stageGrid" type="checkbox" /> 舞台节拍网格</label>
        <label style="display:flex;align-items:center;gap:5px"><input data-bg="stageFlash" type="checkbox" /> 拍点脉冲</label>
        <label style="display:flex;align-items:center;gap:5px">网格强度 <input data-bg="opacity" type="range" min="5" max="60" step="5" /></label>
      </div>
      <p style="margin:0;font:10px/1.7 ${SANS};color:var(--dim,#7f6875)">Tap：跟着音乐连点 3–6 次（至少 2 次）即可得到 BPM。自动 BPM 会优先采用工程 MIDI 的 BPM；没有 MIDI 时用离线能量/起音分析估计。要在舞台上看到节拍网格，请在模块库添加「节拍网格」；舞台叠加网格默认开启。</p>`;
  }

  context.registerSettingsPanel({
    id: 'beat-grid-controls',
    label: '节拍网格 / BPM 控制',
    mount(envelope) {
      const { container } = envelope;
      container.innerHTML = panelHtml();
      const q = (sel) => container.querySelector(sel);
      const status = q('[data-bg="status"]');
      const bpmInput = q('[data-bg="bpm"]');
      const offsetInput = q('[data-bg="offset"]');
      const barSelect = q('[data-bg="bar"]');
      const gridToggle = q('[data-bg="stageGrid"]');
      const flashToggle = q('[data-bg="stageFlash"]');
      const opacityInput = q('[data-bg="opacity"]');

      const render = () => {
        const g = effectiveGrid();
        const cfg = readCfg();
        if (status) {
          status.textContent = g.bpm > 0
            ? `${g.bpm.toFixed(1)} BPM · ${g.source} · 拍点 ${g.anchor.toFixed(2)}s`
            : '尚未分析 · 播放音频或点自动分析';
        }
        if (document.activeElement !== bpmInput) bpmInput.value = cfg.bpmOverride > 0 ? String(cfg.bpmOverride) : '';
        if (document.activeElement !== offsetInput) offsetInput.value = String(cfg.beatOffset);
        barSelect.value = String(cfg.beatsPerBar);
        gridToggle.checked = cfg.showStageGrid;
        flashToggle.checked = cfg.stageFlash;
        opacityInput.value = String(cfg.gridOpacity);
      };
      panelRefresh = render;

      function tapTempo() {
        const now = performance.now();
        taps = taps.filter((item) => now - item.wall < 3500);
        taps.push({ time: Number(audio.time) || 0, wall: now });
        if (taps.length > 8) taps = taps.slice(-8);
        if (taps.length < 2) {
          toast('Tap 1 · 继续跟着节拍点', 'info');
          render();
          return;
        }
        const intervals = [];
        for (let i = 1; i < taps.length; i += 1) {
          const dt = taps[i].time - taps[i - 1].time;
          if (dt > 0.15 && dt < 2.2) intervals.push(dt);
        }
        if (!intervals.length) {
          taps = taps.slice(-1);
          toast('Tap 间隔无效：请在播放时连续点', 'error');
          render();
          return;
        }
        intervals.sort((a, b) => a - b);
        const median = intervals[Math.floor(intervals.length / 2)];
        const bpm = clamp(Math.round((60 / median) * 10) / 10, 40, 240);
        settings.set('bpmOverride', bpm);
        settings.set('manualAnchor', Math.round(taps[0].time * 100) / 100);
        settings.set('beatOffset', 0);
        render();
        toast(`Tap BPM · ${bpm.toFixed(1)}（${taps.length} 次）`, 'success');
      }

      container.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-bg]');
        if (!btn) return;
        const action = btn.dataset.bg;
        if (action === 'tap') { tapTempo(); return; }
        if (action === 'auto') {
          settings.set('bpmOverride', 0);
          settings.set('manualAnchor', 0);
          settings.set('beatOffset', 0);
          const a = await ensureAnalysis(false);
          render();
          toast(a?.bpm ? `已恢复自动 BPM · ${a.bpm.toFixed(1)}` : '尚无自动 BPM，请播放音频或点自动分析', a?.bpm ? 'success' : 'info');
          return;
        }
        if (action === 'anchor') {
          const g = effectiveGrid();
          if (!(g.bpm > 0)) { toast('还没有 BPM：请先自动分析或 Tap', 'error'); return; }
          settings.set('bpmOverride', g.bpm);
          settings.set('manualAnchor', Math.round((Number(audio.time) || 0) * 100) / 100);
          settings.set('beatOffset', 0);
          render();
          toast(`已把当前时刻对齐为拍点 · ${g.bpm.toFixed(1)} BPM`, 'success');
          return;
        }
        if (action === 'analyze') {
          render();
          if (status) status.textContent = '正在分析…';
          const a = await ensureAnalysis(true);
          render();
          if (a) toast(a.bpm > 0 ? `BPM 分析完成 · ${a.bpm.toFixed(1)} · ${a.bpmSource === 'midi' ? 'MIDI' : '自动'}` : '未能估计 BPM：请用 Tap 或手动 BPM', a.bpm > 0 ? 'success' : 'info');
        }
      });

      bpmInput.addEventListener('change', () => {
        const v = Number(bpmInput.value);
        if (Number.isFinite(v) && v > 0) {
          settings.set('bpmOverride', clamp(Math.round(v * 10) / 10, 40, 240));
          settings.set('manualAnchor', 0);
        } else {
          settings.set('bpmOverride', 0);
        }
        render();
      });
      offsetInput.addEventListener('change', () => {
        settings.set('beatOffset', clamp(Number(offsetInput.value) || 0, -10, 10));
        render();
      });
      barSelect.addEventListener('change', () => { settings.set('beatsPerBar', Number(barSelect.value) || 4); render(); });
      gridToggle.addEventListener('change', () => settings.set('showStageGrid', gridToggle.checked));
      flashToggle.addEventListener('change', () => settings.set('stageFlash', flashToggle.checked));
      opacityInput.addEventListener('input', () => settings.set('gridOpacity', clamp(Number(opacityInput.value) || 22, 5, 60)));

      render();
    },
  });

  analysis = audio.getAnalysis?.() || null;
  return undefined;
}
