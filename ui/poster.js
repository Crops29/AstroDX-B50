/* AstroDX poster renderer: B50 and constant-range, fixed five columns, paginated PNG export.
 * No network requests are made here: only caller-provided images, the locally loaded name plate and local fonts are used. */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ *
   *  Layout constants (logical canvas is 1400 wide, exported at 1.5x)
   * ------------------------------------------------------------------ */
  const W = 1400;
  const S = 1.5;
  const COLS = 5;
  const PAGE_SIZE = 50;
  const MARGIN = 26;
  const GAP = 14;
  const CARD_W = (W - MARGIN * 2 - GAP * (COLS - 1)) / COLS; /* 258.4 */
  const CARD_H = 124;
  const ROW_STEP = 134;
  const HEADER_H = 84;
  const CARD_R = 12;
  const B50_CARD_TOP = 184;
  const RANGE_CARD_TOP = 204;
  const FOOTER_BAND = 100;
  const EMPTY_H = 148;
  const FONT_STACK = 'Exo, "PingFang SC", "Microsoft YaHei", sans-serif';

  const DIFF = {
    basic: {label: 'BASIC', top: '#58db9e', bottom: '#1ca973', ink: '#ffffff', soft: 'rgba(255,255,255,0.94)', accent: '#0d8c60', pale: '#dcf8ec', shadow: 'rgba(0,58,40,0.34)'},
    advanced: {label: 'ADVANCED', top: '#ffbd45', bottom: '#e98c14', ink: '#ffffff', soft: 'rgba(255,255,255,0.95)', accent: '#c56d00', pale: '#fff0d4', shadow: 'rgba(88,44,0,0.34)'},
    expert: {label: 'EXPERT', top: '#ff8ba3', bottom: '#e54a70', ink: '#ffffff', soft: 'rgba(255,255,255,0.95)', accent: '#d63660', pale: '#ffe2e8', shadow: 'rgba(90,10,34,0.32)'},
    master: {label: 'MASTER', top: '#bb6ef4', bottom: '#8a3dde', ink: '#ffffff', soft: 'rgba(255,255,255,0.95)', accent: '#7b3fd6', pale: '#eedcff', shadow: 'rgba(36,12,80,0.36)'},
    remaster: {label: 'Re:MASTER', top: '#86d2fb', bottom: '#4aa4e8', ink: '#ffffff', soft: 'rgba(255,255,255,0.98)', accent: '#1779c4', pale: '#d9f2ff', shadow: 'rgba(8,54,104,0.55)'}
  };

  const RANGE_GRADE_META = [
    {key: 'clear', aliases: ['clear'], label: 'CLEAR!', badge: ['#42dfa8', '#0fa878'], labelColor: '#0b986c', icon: 'check'},
    {key: 's', aliases: ['s'], label: 'S', badge: ['#67bdff', '#227fe6'], labelColor: '#1a78dc', icon: 'star'},
    {key: 'splus', aliases: ['s+', 'splus', 'sp'], label: 'S+', badge: ['#4ed2f2', '#109bd3'], labelColor: '#0b8fc4', icon: 'star'},
    {key: 'ss', aliases: ['ss'], label: 'SS', badge: ['#ffc04f', '#f08c16'], labelColor: '#d27606', icon: 'star'},
    {key: 'ssplus', aliases: ['ss+', 'ssplus', 'ssp'], label: 'SS+', badge: ['#ff9c58', '#ee5f25'], labelColor: '#de5217', icon: 'star'},
    {key: 'sss', aliases: ['sss'], label: 'SSS', badge: ['#ff80b6', '#e23a86'], labelColor: '#d42c7a', icon: 'star'},
    {key: 'sssplus', aliases: ['sss+', 'sssplus', 'sssp'], label: 'SSS+', badge: ['#ff6b9d', '#ffb347', '#ffe45e', '#4be0b5', '#4aa8ff', '#b07cff'], labelGradient: ['#ff4f7a', '#ff9a2e', '#d9ab00', '#0aa47c', '#2a7fe0', '#8f4fe0'], icon: 'star'}
  ];

  /* ------------------------------------------------------------------ *
   *  Small utilities
   * ------------------------------------------------------------------ */
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function finiteNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  function round1(value) { return Math.round(Number(value) * 10) / 10; }
  function fmtRangeNum(value) { const n = finiteNumber(value); return n == null ? '?' : n.toFixed(1); }
  function fmtAvg(value) { const n = finiteNumber(value); return n == null ? '—' : n.toFixed(4) + '%'; }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      let done = false;
      const timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms);
      Promise.resolve(promise).then(function (value) {
        if (!done) { done = true; clearTimeout(timer); resolve(value); }
      }, function (error) {
        if (!done) { done = true; clearTimeout(timer); reject(error); }
      });
    });
  }
  function parseColor(value) {
    if (Array.isArray(value)) return value;
    const text = String(value == null ? '' : value).trim();
    let match = /^#([0-9a-f]{3})$/i.exec(text);
    if (match) return Array.from(match[1]).map(function (c) { return parseInt(c + c, 16); });
    match = /^#([0-9a-f]{6})$/i.exec(text);
    if (match) return [0, 2, 4].map(function (i) { return parseInt(match[1].slice(i, i + 2), 16); });
    match = /^rgba?\(([^)]+)\)$/i.exec(text);
    if (match) {
      const parts = match[1].split(',').map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) return parts.slice(0, 3);
    }
    return null;
  }
  function rgba(color, alpha) {
    const c = parseColor(color);
    if (c) return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(alpha, 0, 1) + ')';
    return 'rgba(255,255,255,' + clamp(alpha, 0, 1) + ')';
  }

  /* ------------------------------------------------------------------ *
   *  Image helpers
   * ------------------------------------------------------------------ */
  function imgDims(img) {
    if (!img || typeof img !== 'object') return null;
    const w = Number(img.naturalWidth !== undefined ? img.naturalWidth : img.width);
    const h = Number(img.naturalHeight !== undefined ? img.naturalHeight : img.height);
    return w > 0 && h > 0 ? {w: w, h: h} : null;
  }
  function usableImage(img) { return imgDims(img) !== null; }
  async function settleImage(img) {
    if (!img || typeof img !== 'object') return false;
    if (usableImage(img)) {
      if (typeof img.decode === 'function') { try { await withTimeout(img.decode(), 1500); } catch (error) { /* best effort */ } }
      return usableImage(img);
    }
    if (typeof img.decode === 'function') { try { await withTimeout(img.decode(), 4000); } catch (error) { /* broken image */ } }
    return usableImage(img);
  }
  function isSvgImage(img) {
    const src = String(img && (img.currentSrc || img.src) || '');
    return /^data:image\/svg\+xml/i.test(src) || /\.svg(?:[?#]|$)/i.test(src);
  }
  /* 9-arg drawImage with a source rectangle is unreliable for SVG images in Chromium (the SVG source rect is
   * interpreted against a different raster size). Source crops are only used for raster artwork / plates. */
  function drawImageCover(g, img, dx, dy, dw, dh, src) {
    const d = imgDims(img);
    if (!d) throw new Error('image not ready');
    const sx0 = src ? clamp(src.x, 0, Math.max(0, d.w - 1)) : 0;
    const sy0 = src ? clamp(src.y, 0, Math.max(0, d.h - 1)) : 0;
    const sw = src ? Math.max(1, Math.min(src.w, d.w - sx0)) : d.w;
    const sh = src ? Math.max(1, Math.min(src.h, d.h - sy0)) : d.h;
    const scale = Math.max(dw / sw, dh / sh);
    const cw = dw / scale;
    const ch = dh / scale;
    g.drawImage(img, sx0 + (sw - cw) / 2, sy0 + (sh - ch) / 2, cw, ch, dx, dy, dw, dh);
  }
  /* Draw the full image scaled to cover the destination box (no source rectangle; SVG safe). */
  function drawImageCoverSimple(g, img, dx, dy, dw, dh) {
    const d = imgDims(img);
    if (!d) throw new Error('image not ready');
    const scale = Math.max(dw / d.w, dh / d.h);
    const w = d.w * scale, h = d.h * scale;
    g.drawImage(img, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
  }
  /* Cover the destination while keeping the right-hand (name plate) part visible. */
  function drawImageRightCover(g, img, dx, dy, dw, dh) {
    const d = imgDims(img);
    if (!d) throw new Error('image not ready');
    const scale = Math.max(dw / d.w, dh / d.h);
    const w = d.w * scale, h = d.h * scale;
    if (isSvgImage(img)) {
      g.drawImage(img, dx + dw - w, dy + (dh - h) / 2, w, h);
      return;
    }
    const cw = dw / scale, ch = dh / scale;
    const sx = Math.max(0, d.w - cw);
    const sy = Math.max(0, (d.h - ch) / 2);
    g.drawImage(img, sx, sy, cw, ch, dx, dy, dw, dh);
  }

  /* ------------------------------------------------------------------ *
   *  Canvas primitives
   * ------------------------------------------------------------------ */
  function rr(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
    g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
    g.closePath();
  }
  function fillRR(g, x, y, w, h, r, fill) { rr(g, x, y, w, h, r); g.fillStyle = fill; g.fill(); }
  function strokeRR(g, x, y, w, h, r, stroke, lineWidth) { rr(g, x, y, w, h, r); g.strokeStyle = stroke; g.lineWidth = lineWidth || 1; g.stroke(); }
  function fillCircle(g, cx, cy, r, fill) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); }
  function linear(g, x0, y0, x1, y1, stops) {
    const grd = g.createLinearGradient(x0, y0, x1, y1);
    if (stops && stops.length) {
      if (Array.isArray(stops[0])) stops.forEach(function (s) { grd.addColorStop(s[0], s[1]); });
      else stops.forEach(function (c, i) { grd.addColorStop(i / Math.max(1, stops.length - 1), c); });
    }
    return grd;
  }
  function glow(g, cx, cy, r, color, alpha) {
    const c = parseColor(color) || [255, 255, 255];
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    grd.addColorStop(0, 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(alpha, 0, 1) + ')');
    grd.addColorStop(0.55, 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(alpha * 0.45, 0, 1) + ')');
    grd.addColorStop(1, 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',0)');
    g.fillStyle = grd;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  function sparkle(g, x, y, r, color, alpha) {
    g.save();
    if (alpha != null) g.globalAlpha *= alpha;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x + r * 0.14, y - r * 0.14, x + r * 0.8, y);
    g.quadraticCurveTo(x + r * 0.14, y + r * 0.14, x, y + r);
    g.quadraticCurveTo(x - r * 0.14, y + r * 0.14, x - r * 0.8, y);
    g.quadraticCurveTo(x - r * 0.14, y - r * 0.14, x, y - r);
    g.fill();
    g.restore();
  }
  function plus(g, x, y, r, color) {
    g.save();
    g.strokeStyle = color; g.lineWidth = Math.max(1.1, r * 0.42); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke();
    g.restore();
  }
  function diamond(g, x, y, r, color) {
    g.save(); g.fillStyle = color;
    g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.72, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.72, y); g.closePath(); g.fill();
    g.restore();
  }
  function star5(g, cx, cy, r, color) {
    g.save(); g.fillStyle = color; g.beginPath();
    const inner = r * 0.46;
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 ? inner : r;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath(); g.fill(); g.restore();
  }
  function drawCheck(g, x, y, r, color) {
    g.save();
    g.strokeStyle = color; g.lineWidth = Math.max(1.6, r * 0.44); g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x - r * 0.82, y + r * 0.06); g.lineTo(x - r * 0.2, y + r * 0.64); g.lineTo(x + r * 0.86, y - r * 0.62); g.stroke();
    g.restore();
  }
  function cloud(g, cx, baseY, scale, color) {
    const puffs = [[-1.65, 0.56], [-1.02, 0.78], [-0.26, 0.98], [0.56, 0.86], [1.34, 0.66], [1.7, 0.46], [0.16, 0.74]];
    g.save();
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < puffs.length; i++) {
      const dx = puffs[i][0], r = puffs[i][1];
      const px = cx + dx * scale;
      const pr = r * scale;
      const py = baseY - pr * 0.58;
      g.moveTo(px + pr, py);
      g.arc(px, py, pr, 0, Math.PI * 2);
    }
    g.rect(cx - 2.05 * scale, baseY - 0.62 * scale, 4.1 * scale, 0.66 * scale);
    g.fill();
    g.restore();
  }
  function rainbow(g, cx, cy, radii, colors, lineWidth, alpha) {
    g.save();
    g.globalAlpha *= alpha == null ? 1 : alpha;
    g.lineCap = 'round';
    for (let i = 0; i < radii.length; i++) {
      g.beginPath();
      g.arc(cx, cy, radii[i], Math.PI, Math.PI * 2);
      g.strokeStyle = colors[i % colors.length];
      g.lineWidth = lineWidth;
      g.stroke();
    }
    g.restore();
  }
  function drawPlanet(g, x, y, r, color, ringColor) {
    g.save();
    g.strokeStyle = ringColor; g.lineWidth = 2.1;
    g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.62, -0.35, 0, Math.PI * 2); g.stroke();
    fillCircle(g, x, y, r, color);
    fillCircle(g, x - r * 0.32, y - r * 0.3, r * 0.28, 'rgba(255,255,255,0.55)');
    g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.62, -0.35, 0, Math.PI); g.stroke();
    g.restore();
  }
  function drawWaveBand(g, H, baseline, r, color) {
    g.save();
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, baseline);
    for (let x = 0; x < W + r * 2; x += r * 2) g.arc(x + r, baseline, r, Math.PI, 2 * Math.PI);
    g.lineTo(W, H);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.restore();
  }

  /* ------------------------------------------------------------------ *
   *  Text helpers
   * ------------------------------------------------------------------ */
  function font(size, weight, italic) {
    return (italic ? 'italic ' : '') + (weight || 700) + ' ' + size + 'px ' + FONT_STACK;
  }
  function measure(g, value, size, weight, italic) {
    g.save();
    g.font = font(size || 16, weight || 700, italic);
    const w = g.measureText(String(value == null ? '' : value)).width;
    g.restore();
    return w;
  }
  function fitText(g, value, maxWidth) {
    const str = String(value == null ? '' : value);
    if (!(maxWidth > 0) || g.measureText(str).width <= maxWidth) return str;
    const chars = Array.from(str);
    const ell = '…';
    if (g.measureText(ell).width > maxWidth) return '';
    let lo = 0, hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (g.measureText(chars.slice(0, mid).join('') + ell).width <= maxWidth) lo = mid; else hi = mid - 1;
    }
    return chars.slice(0, lo).join('').replace(/\s+$/, '') + ell;
  }
  function drawText(g, value, x, y, opt) {
    opt = opt || {};
    let str = String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').trim();
    if (!str) return '';
    const size = opt.size || 16;
    const weight = opt.weight || 700;
    g.save();
    g.font = font(size, weight, opt.italic);
    g.textAlign = opt.align || 'left';
    g.textBaseline = opt.baseline || 'alphabetic';
    if (opt.maxWidth) str = fitText(g, str, opt.maxWidth);
    if (opt.alpha != null) g.globalAlpha *= opt.alpha;
    const shadow = opt.shadow;
    if (shadow) {
      g.shadowColor = shadow.color || 'rgba(0,0,0,0.25)';
      g.shadowBlur = shadow.blur || 0;
      g.shadowOffsetX = shadow.x || 0;
      g.shadowOffsetY = shadow.y || 0;
    }
    if (opt.stroke && opt.strokeWidth) {
      g.lineJoin = 'round';
      g.lineWidth = opt.strokeWidth;
      g.strokeStyle = opt.stroke;
      g.strokeText(str, x, y);
    }
    if (opt.gradient && opt.gradient.length) {
      const tw = g.measureText(str).width;
      let left = x;
      if (g.textAlign === 'center') left = x - tw / 2;
      else if (g.textAlign === 'right') left = x - tw;
      const grd = g.createLinearGradient(left, 0, left + Math.max(1, tw), 0);
      opt.gradient.forEach(function (c, i) { grd.addColorStop(i / Math.max(1, opt.gradient.length - 1), c); });
      g.fillStyle = grd;
    } else {
      g.fillStyle = opt.color || '#242451';
    }
    g.fillText(str, x, y);
    g.restore();
    return str;
  }

  /* ------------------------------------------------------------------ *
   *  Frame / plate helpers
   * ------------------------------------------------------------------ */
  function normalizeFrame(frame, total) {
    let fallback = null;
    try {
      if (root.ProfileStyle && typeof root.ProfileStyle.frameFor === 'function') fallback = root.ProfileStyle.frameFor(total);
    } catch (error) { fallback = null; }
    const source = frame && Array.isArray(frame.colors) && frame.colors.length ? frame : (fallback || {});
    const colors = Array.isArray(source.colors) && source.colors.length ? source.colors.filter(Boolean) : ['#ffffff', '#d9e6ff', '#9fb4ff'];
    const min = finiteNumber(source.min);
    return {
      key: source.key || 'custom',
      label: source.label || '',
      colors: colors.length ? colors : ['#ffffff'],
      ink: source.ink || '#33345c',
      glow: source.glow || colors[colors.length - 1] || '#ffffff',
      min: min == null ? 0 : min
    };
  }
  function normalizePlate(plate) {
    const src = plate && typeof plate === 'object' ? plate : {};
    const typeById = {ji: '极', jiang: '将', shen: '神', wuwu: '舞舞'};
    const type = String(src.type || typeById[src.id] || '将');
    const name = String(src.name || src.label || ('桃' + type) || '桃将');
    const title = String(src.title || name);
    const cropSrc = src.crop && typeof src.crop === 'object' ? src.crop : null;
    const crop = cropSrc && ['x', 'y', 'w', 'h'].every(function (k) { return finiteNumber(cropSrc[k]) != null && Number(cropSrc[k]) >= 0; })
      ? {x: Number(cropSrc.x), y: Number(cropSrc.y), w: Number(cropSrc.w), h: Number(cropSrc.h)}
      : {x: 398, y: 0, w: 322, h: 116};
    return {id: String(src.id || 'jiang'), type: type, label: String(src.label || type), name: name, title: title, file: src.file || '', crop: crop};
  }
  function frameGrad(g, frame, x0, y0, x1, y1) {
    const colors = frame.colors && frame.colors.length ? frame.colors : ['#ffffff', '#d9e6ff', '#9fb4ff'];
    if (colors.length === 1) return linear(g, x0, y0, x1, y1, [colors[0], colors[0]]);
    return linear(g, x0, y0, x1, y1, colors);
  }
  function drawFramePanel(g, x, y, w, h, r, frame, border, glowSize, offsetY) {
    g.save();
    g.shadowColor = rgba(frame.glow || frame.colors[frame.colors.length - 1] || '#ffffff', 0.72);
    g.shadowBlur = glowSize || 18;
    g.shadowOffsetY = offsetY || 5;
    rr(g, x, y, w, h, r);
    g.fillStyle = frameGrad(g, frame, x, y, x + w, y + h);
    g.fill();
    g.restore();
    g.save();
    rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r - 0.5);
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(56,40,110,0.20)';
    g.stroke();
    g.restore();
    return {x: x + border, y: y + border, w: w - border * 2, h: h - border * 2, r: Math.max(4, r - border + 1)};
  }

  function fallbackAvatar(g, cx, cy, r, frame) {
    g.fillStyle = linear(g, cx - r, cy - r, cx + r, cy + r, ['#ffe7f5', '#e5e2ff', '#d6f2ff']);
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
    fillCircle(g, cx, cy + r * 0.08, r * 0.62, '#ffffff');
    fillCircle(g, cx - r * 0.24, cy - r * 0.02, r * 0.075, '#5b527f');
    fillCircle(g, cx + r * 0.24, cy - r * 0.02, r * 0.075, '#5b527f');
    g.save();
    g.strokeStyle = '#5b527f'; g.lineWidth = Math.max(1.2, r * 0.055); g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy + r * 0.1, r * 0.16, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    g.restore();
    fillCircle(g, cx - r * 0.42, cy + r * 0.18, r * 0.1, 'rgba(255,150,180,0.6)');
    fillCircle(g, cx + r * 0.42, cy + r * 0.18, r * 0.1, 'rgba(255,150,180,0.6)');
    sparkle(g, cx + r * 0.56, cy - r * 0.56, r * 0.22, '#ffd76a', 0.9);
  }
  function drawAvatar(g, img, cx, cy, r, frame) {
    g.save();
    g.shadowColor = rgba(frame.glow || '#ffffff', 0.72);
    g.shadowBlur = 10;
    g.shadowOffsetY = 2;
    fillCircle(g, cx, cy, r + 4.5, frameGrad(g, frame, cx - r - 4.5, cy - r - 4.5, cx + r + 4.5, cy + r + 4.5));
    g.restore();
    fillCircle(g, cx, cy, r + 1.2, '#ffffff');
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#f3f0ff'; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    let drawn = false;
    if (usableImage(img)) {
      try { drawImageCoverSimple(g, img, cx - r, cy - r, r * 2, r * 2); drawn = true; } catch (error) { drawn = false; }
    }
    if (!drawn) fallbackAvatar(g, cx, cy, r, frame);
    g.restore();
  }

  function drawLogo(g, x, y, size, logo) {
    if (usableImage(logo)) {
      g.save();
      rr(g, x, y, size, size, size * 0.3); g.clip();
      try { drawImageCoverSimple(g, logo, x, y, size, size); } catch (error) { /* fall through to vector */ }
      g.restore();
      return;
    }
    g.save();
    g.shadowColor = 'rgba(110,70,220,0.35)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
    fillRR(g, x, y, size, size, size * 0.3, linear(g, x, y, x + size, y + size, ['#35e1d9', '#4285ff', '#8042ec']));
    g.restore();
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = Math.max(1.6, size * 0.075); g.lineCap = 'round';
    g.beginPath(); g.ellipse(x + size * 0.5, y + size * 0.52, size * 0.42, size * 0.2, -0.55, 0, Math.PI * 2); g.stroke();
    sparkle(g, x + size * 0.52, y + size * 0.47, size * 0.28, '#ffffff', 1);
    g.restore();
  }

  function drawTestBadge(g, row, jx, jy, size) {
    const type = String(row.type == null ? '' : row.type).trim().toUpperCase();
    if (type !== 'DX' && type !== 'SD') return;
    const bw = 23, bh = 14;
    const bx = jx + 3, by = jy + size - bh - 3;
    fillRR(g, bx - 1.2, by - 1.2, bw + 2.4, bh + 2.4, 5.2, 'rgba(255,255,255,0.94)');
    fillRR(g, bx, by, bw, bh, 4, type === 'DX' ? '#3f9ff5' : '#f25a6e');
    drawText(g, type, bx + bw / 2, by + 10.7, {size: 8.6, weight: 900, color: '#ffffff', align: 'center'});
  }

  /* ------------------------------------------------------------------ *
   *  Fallback name plate (used when plateImage is missing / broken)
   * ------------------------------------------------------------------ */
  function drawFallbackPlate(g, x, y, w, h, plate, frame, opts) {
    opts = opts || {};
    const radius = opts.radius == null ? 10 : opts.radius;
    const name = String(plate && (plate.name || plate.title) || '桃将');
    g.save();
    rr(g, x, y, w, h, radius); g.clip();
    g.fillStyle = frameGrad(g, frame, x, y, x + w, y + h);
    g.fillRect(x, y, w, h);
    g.fillStyle = linear(g, x, y, x + w, y + h, [[0, 'rgba(34,20,84,0.24)'], [0.55, 'rgba(34,20,84,0.40)'], [1, 'rgba(34,20,84,0.54)']]);
    g.fillRect(x, y, w, h);
    /* rings */
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.20)'; g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.arc(x + w * 0.84, y + h * 0.5, h * 0.55 + i * 16, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
    /* diagonal stripes */
    g.save();
    g.globalAlpha = 0.13; g.strokeStyle = '#ffffff'; g.lineWidth = 5;
    for (let sx = x - h; sx < x + w; sx += 22) { g.beginPath(); g.moveTo(sx, y + h); g.lineTo(sx + h, y); g.stroke(); }
    g.restore();
    /* dots */
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.24)';
    for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
      const px = x + 18 + i * 13, py = y + 12 + j * 12;
      if (px < x + w * 0.48) { g.beginPath(); g.arc(px, py, 1.4, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
    if (opts.box !== false) {
      const inset = Math.min(10, h * 0.12);
      g.save();
      g.strokeStyle = linear(g, x, y, x + w, y + h, ['#fff6c9', '#ffd36b', '#ffefb0', '#e9a93a']);
      g.lineWidth = 2.6;
      rr(g, x + inset, y + inset, w - inset * 2, h - inset * 2, Math.min(14, radius + 4)); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
      rr(g, x + inset + 3.5, y + inset + 3.5, w - inset * 2 - 7, h - inset * 2 - 7, Math.max(4, Math.min(11, radius + 1))); g.stroke();
      g.restore();
    }
    const area = opts.nameArea || {x: x, y: y, w: w, h: h};
    const maxW = Math.max(20, area.w - 14);
    let size = opts.nameSize || 42;
    g.font = font(size, 900, true);
    while (size > 10 && g.measureText(name).width > maxW) { size -= 1; g.font = font(size, 900, true); }
    const cx = area.x + area.w / 2;
    const cy = area.y + area.h / 2;
    g.save();
    g.font = font(size, 900, true);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(20,8,50,0.6)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
    g.strokeStyle = 'rgba(34,18,70,0.92)'; g.lineWidth = Math.max(2.5, size * 0.12);
    g.strokeText(name, cx, cy + 2);
    g.shadowColor = 'transparent';
    const grd = g.createLinearGradient(cx - maxW / 2, cy - size / 2, cx + maxW / 2, cy + size / 2);
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.45, '#fff4c2'); grd.addColorStop(1, '#ffd36b');
    g.fillStyle = grd;
    g.fillText(name, cx, cy + 2);
    g.restore();
    sparkle(g, area.x + area.w * 0.14, area.y + area.h * 0.26, Math.max(4, Math.min(9, h * 0.1)), '#ffffff', 0.95);
    sparkle(g, area.x + area.w * 0.88, area.y + area.h * 0.78, Math.max(3, Math.min(7, h * 0.08)), '#fff3b0', 0.9);
    g.restore();
  }

  function drawPlateBadge(g, x, y, w, h, plateImg, plate, frame) {
    const radius = 13;
    g.save();
    g.shadowColor = 'rgba(12,50,100,0.35)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
    fillRR(g, x, y, w, h, radius, '#ffffff');
    g.restore();
    g.save();
    rr(g, x + 2.5, y + 2.5, w - 5, h - 5, radius - 2.5); g.clip();
    let drawn = false;
    if (usableImage(plateImg)) {
      try {
        if (isSvgImage(plateImg)) {
          drawImageRightCover(g, plateImg, x + 2.5, y + 2.5, w - 5, h - 5);
        } else {
          const d = imgDims(plateImg);
          let crop = plate.crop && finiteNumber(plate.crop.x) != null ? plate.crop : null;
          if (!crop || crop.x < 0 || crop.y < 0 || crop.x + crop.w > d.w + 0.5 || crop.y + crop.h > d.h + 0.5) {
            crop = {x: d.w * 0.55, y: 0, w: d.w * 0.45, h: d.h};
          }
          drawImageCover(g, plateImg, x + 2.5, y + 2.5, w - 5, h - 5, crop);
        }
        drawn = true;
      } catch (error) { drawn = false; }
    }
    if (!drawn) {
      drawFallbackPlate(g, x + 2.5, y + 2.5, w - 5, h - 5, plate, frame, {
        radius: radius - 3,
        nameArea: {x: x + 3, y: y + 3, w: w - 6, h: h - 6},
        nameSize: 21,
        box: false
      });
    }
    g.restore();
    strokeRR(g, x + 1.25, y + 1.25, w - 2.5, h - 2.5, radius - 1.25, 'rgba(255,255,255,0.95)', 2.2);
  }

  function drawRatingPill(g, x, y, w, h, total, frame) {
    g.save();
    g.shadowColor = 'rgba(50,35,110,0.20)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
    fillRR(g, x, y, w, h, h / 2, frameGrad(g, frame, x, y, x + w, y + h));
    g.restore();
    const inset = 2.2;
    fillRR(g, x + inset, y + inset, w - inset * 2, h - inset * 2, (h - inset * 2) / 2, '#ffffff');
    g.save();
    rr(g, x + inset, y + inset, w - inset * 2, h - inset * 2, (h - inset * 2) / 2); g.clip();
    g.fillStyle = linear(g, x, y, x + w, y, [rgba(frame.colors[0] || '#ffffff', 0.55), 'rgba(255,255,255,0.96)']);
    g.fillRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
    g.restore();
    const cy = y + h / 2;
    drawText(g, 'RATING', x + 14, cy + h * 0.14, {size: h * 0.46, weight: 900, italic: true, color: frame.ink || '#3e3a66'});
    const totalText = finiteNumber(total) != null ? String(Math.round(Number(total))) : '—';
    drawText(g, totalText, x + w - 13, cy + h * 0.28, {size: h * 0.78, weight: 900, italic: true, color: '#2b2648', align: 'right', maxWidth: w - 86});
  }

  /* DX RATING badge for the B50 player card (official UI_CMN_DXRating_* frame + UI_NUM_Drating_*
   * digits, same mapping/geometry as Diving-Fish's nonebot-plugin-maimaidx best50.py: frame 186x35,
   * digits 17x20 at x+85 with 15px gap, y+8). Falls back to the old pill if assets fail to load. */
  function loadPosterAsset(src) {
    return new Promise(function (resolve) {
      if (typeof root.Image !== 'function') { resolve(null); return; }
      const img = new root.Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }
  function assetUrl(path) {
    try {
      const base = root.document && root.document.baseURI;
      return base ? new URL(path, base).href : path;
    } catch (error) { return path; }
  }
  async function prepareDxBadge(total) {
    let spec = null;
    try {
      if (root.ProfileStyle && typeof root.ProfileStyle.dxRating === 'function') spec = root.ProfileStyle.dxRating(total);
    } catch (error) { spec = null; }
    if (!spec) return null;
    const base = await loadPosterAsset(assetUrl(spec.base));
    const digits = await Promise.all(spec.digits.map(function (d) { return loadPosterAsset(assetUrl(d)); }));
    return {total: spec.total, tier: spec.tier, base: base, digits: digits};
  }
  function drawDxRating(g, x, y, badge, w, h) {
    if (!badge || !usableImage(badge.base) || !Array.isArray(badge.digits) || badge.digits.length !== 5) return false;
    for (let i = 0; i < 5; i++) if (!usableImage(badge.digits[i])) return false;
    w = w || 186; h = h || 35;
    const sx = w / 186, sy = h / 35;
    try {
      g.drawImage(badge.base, x, y, w, h);
      for (let i = 0; i < 5; i++) g.drawImage(badge.digits[i], x + (85 + i * 15) * sx, y + 8 * sy, 17 * sx, 20 * sy);
      return true;
    } catch (error) { return false; }
  }

  /* Draw the full right portion of a name plate in a dedicated region, cropping only the far-left
   * decoration (source x >= sourceX). This keeps wide three-character plates such as 星舞舞 /
   * 祭舞舞 fully readable right of the white info panel instead of being covered by it. */
  function drawPlateRightCrop(g, img, inner, regionX, sourceX) {
    const d = imgDims(img);
    if (!d) throw new Error('image not ready');
    const sx = Math.max(0, Math.min(sourceX, d.w - 1));
    const sw = d.w - sx, sh = d.h;
    const regionW = inner.x + inner.w - regionX;
    const scale = regionW / sw;
    const dh = sh * scale;
    const dy = inner.y + (inner.h - dh) / 2;
    g.drawImage(img, sx, 0, sw, sh, regionX, dy, regionW, dh);
  }

  /* Personal-info Old/Latest line used on the B50 player card (reference/02 + mai-kit style):
   * light-blue bar, small Old:/Latest: labels and bold numbers; Old + Latest = B50 total. */
  function drawOldLatestBar(g, x, y, oldRating, latestRating) {
    const oldText = String(Math.round(finiteNumber(oldRating) || 0));
    const latestText = String(Math.round(finiteNumber(latestRating) || 0));
    const labelSize = 10.6, numSize = 15.2, gap = 4, sepGap = 7;
    const wOldLabel = measure(g, 'Old:', labelSize, 900, false);
    const wOldNum = measure(g, oldText, numSize, 900, false);
    const wLatestLabel = measure(g, 'Latest:', labelSize, 900, false);
    const wLatestNum = measure(g, latestText, numSize, 900, false);
    const inner = wOldLabel + gap + wOldNum + sepGap + 6 + sepGap + wLatestLabel + gap + wLatestNum;
    const w = inner + 24, h = 30, r = 9;
    g.save();
    g.shadowColor = 'rgba(60,110,170,0.16)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    fillRR(g, x, y, w, h, r, '#eaf6ff');
    g.restore();
    strokeRR(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r - 0.75, 'rgba(132,190,235,0.75)', 1.2);
    let cx = x + 12;
    const base = y + 20.2;
    drawText(g, 'Old:', cx, base, {size: labelSize, weight: 900, color: '#347fbe'});
    cx += wOldLabel + gap;
    drawText(g, oldText, cx, base, {size: numSize, weight: 900, color: '#17558f'});
    cx += wOldNum + sepGap;
    drawText(g, '/', cx, base, {size: numSize, weight: 800, color: '#8ab8da'});
    cx += measure(g, '/', numSize, 800, false) + sepGap;
    drawText(g, 'Latest:', cx, base, {size: labelSize, weight: 900, color: '#347fbe'});
    cx += wLatestLabel + gap;
    drawText(g, latestText, cx, base, {size: numSize, weight: 900, color: '#17558f'});
    return w;
  }

  function drawTagChip(g, x, y, label, frame, h) {
    h = h || 20;
    const size = 10.5;
    const tw = measure(g, label, size, 800, false);
    const w = tw + 22;
    fillRR(g, x, y, w, h, h / 2, rgba(frame.colors[0] || '#ffffff', 0.88));
    strokeRR(g, x + 0.5, y + 0.5, w - 1, h - 1, h / 2 - 0.5, rgba(frame.ink || '#33345c', 0.28), 1);
    fillCircle(g, x + 10, y + h / 2, 2.6, frame.ink || '#33345c');
    drawText(g, label, x + 16, y + h * 0.68, {size: size, weight: 800, color: frame.ink || '#2b2648'});
    return w;
  }

  /* ------------------------------------------------------------------ *
   *  Row resolvers
   * ------------------------------------------------------------------ */
  function normalizeDifficulty(value) {
    const key = String(value == null ? '' : value).toLowerCase().replace(/[^a-z]/g, '');
    if (DIFF[key]) return key;
    if (key.indexOf('remaster') >= 0 || key === 're' || key === 'remas') return 'remaster';
    return 'master';
  }
  function resolveSongId(ctx, row) {
    let id = null;
    if (ctx.songId) { try { id = ctx.songId(row); } catch (error) { id = null; } }
    const n = finiteNumber(id);
    if (n != null && n > 0) return Math.trunc(n);
    const match = /^music-(\d{1,6})$/.exec(String(row.chart_id == null ? '' : row.chart_id));
    return match ? Number(match[1]) : null;
  }
  function resolveStars(ctx, row) {
    let count = null;
    if (ctx.stars) { try { count = ctx.stars(row); } catch (error) { count = null; } }
    if (finiteNumber(count) == null) {
      const dx = finiteNumber(row.dx_score), notes = finiteNumber(row.totalNotes);
      count = dx != null && notes != null && notes > 0 ? [85, 90, 93, 95, 97].filter(function (t) { return dx * 100 >= t * notes * 3; }).length : 0;
    }
    return clamp(Math.round(Number(count) || 0), 0, 5);
  }
  function resolveDxText(ctx, row) {
    let text = null;
    if (ctx.dxText) { try { text = ctx.dxText(row); } catch (error) { text = null; } }
    if (text === null || text === undefined || text === '') {
      const dx = finiteNumber(row.dx_score);
      if (dx != null) {
        const notes = finiteNumber(row.totalNotes);
        text = String(Math.round(dx));
        if (notes != null && notes > 0) text += '/' + Math.round(notes * 3);
      } else text = '—';
    }
    return String(text);
  }
  function gradeForAchievement(a) {
    if (!Number.isFinite(a)) return 'D';
    if (a >= 100.5) return 'SSS+';
    if (a >= 100) return 'SSS';
    if (a >= 99.5) return 'SS+';
    if (a >= 99) return 'SS';
    if (a >= 98) return 'S+';
    if (a >= 97) return 'S';
    if (a >= 94) return 'AAA';
    if (a >= 90) return 'AA';
    if (a >= 80) return 'A';
    if (a >= 75) return 'BBB';
    if (a >= 70) return 'BB';
    if (a >= 60) return 'B';
    if (a >= 50) return 'C';
    return 'D';
  }
  function resolveGrade(row, achievement) {
    const raw = String(row.grade == null ? '' : row.grade).trim().toUpperCase();
    if (raw) return raw;
    return gradeForAchievement(achievement);
  }
  function resolveRank(row, fallback) {
    const n = finiteNumber(row.rank);
    return n != null && n >= 1 ? Math.trunc(n) : fallback;
  }
  function markTruthy(value) {
    if (value === true || value === 1) return true;
    if (value === false || value === 0 || value == null) return false;
    if (typeof value === 'string') {
      const s = value.trim();
      return s !== '' && !/^(?:false|0|no|off|none)$/i.test(s);
    }
    return Boolean(value);
  }
  function resolveMarks(row) {
    const raw = [];
    const push = function (value) {
      const text = String(value == null ? '' : value).trim().toUpperCase();
      if (text && raw.indexOf(text) < 0) raw.push(text);
    };
    if (Array.isArray(row.marks)) row.marks.forEach(push);
    else if (typeof row.marks === 'string') row.marks.split(/[\s,|/]+/).forEach(push);
    const flagMap = [
      [['apPlus', 'ap_plus', 'allPerfectPlus', 'allPerfect+'], 'AP+'],
      [['ap', 'allPerfect', 'all_perfect'], 'AP'],
      [['fcPlus', 'fc_plus', 'fullComboPlus', 'fullCombo+'], 'FC+'],
      [['fc', 'fullCombo', 'full_combo'], 'FC'],
      [['fsPlus', 'fs_plus', 'fullSyncPlus', 'fullSync+'], 'FS+'],
      [['fs', 'fullSync', 'full_sync'], 'FS'],
      [['fdx', 'fullDx', 'fullDX', 'full_dx'], 'FDX']
    ];
    for (let i = 0; i < flagMap.length; i++) {
      const names = flagMap[i][0];
      for (let n = 0; n < names.length; n++) if (markTruthy(row[names[n]])) { push(flagMap[i][1]); break; }
    }
    const has = function () {
      for (let i = 0; i < arguments.length; i++) if (raw.indexOf(arguments[i]) >= 0) return true;
      return false;
    };
    const out = [];
    if (has('AP+')) out.push({label: 'AP+', color: '#ff9a2e'});
    else if (has('AP')) out.push({label: 'AP', color: '#ff9a2e'});
    else if (has('FC+')) out.push({label: 'FC+', color: '#2fc48b'});
    else if (has('FC')) out.push({label: 'FC', color: '#2fc48b'});
    if (has('FS+')) out.push({label: 'FS+', color: '#3f9ff5'});
    else if (has('FS')) out.push({label: 'FS', color: '#3f9ff5'});
    if (has('FDX')) out.push({label: 'FDX', color: '#dfa01e'});
    const known = ['AP+', 'AP', 'FC+', 'FC', 'FS+', 'FS', 'FDX'];
    for (let i = 0; i < raw.length && out.length < 4; i++) {
      if (known.indexOf(raw[i]) < 0) out.push({label: raw[i].slice(0, 4), color: '#8a6be0'});
    }
    return out.slice(0, 4);
  }
  function coverFor(ctx, row) {
    const key = row.chart_id;
    if (key === null || key === undefined) return null;
    const tries = [key, String(key)];
    const match = /^music-(\d+)$/.exec(String(key));
    if (match) tries.push(Number(match[1]), 'music-' + match[1]);
    for (let i = 0; i < tries.length; i++) {
      let img = null;
      try { img = ctx.covers.get(tries[i]); } catch (error) { img = null; }
      if (usableImage(img)) return img;
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   *  Card rendering
   * ------------------------------------------------------------------ */
  function drawFallbackArt(g, x, y, size, pal) {
    g.fillStyle = linear(g, x, y, x + size, y + size, [pal.top, pal.bottom]);
    g.fillRect(x, y, size, size);
    fillCircle(g, x + size * 0.72, y + size * 0.24, size * 0.4, 'rgba(255,255,255,0.16)');
    fillCircle(g, x + size * 0.28, y + size * 0.82, size * 0.34, 'rgba(255,255,255,0.12)');
    const cx = x + size * 0.5, cy = y + size * 0.5;
    fillCircle(g, cx, cy, size * 0.31, 'rgba(255,255,255,0.9)');
    fillCircle(g, cx, cy, size * 0.22, 'rgba(40,28,84,0.55)');
    fillCircle(g, cx, cy, size * 0.10, 'rgba(255,255,255,0.92)');
    fillCircle(g, cx, cy, size * 0.035, 'rgba(40,28,84,0.8)');
    sparkle(g, cx + size * 0.24, cy - size * 0.24, size * 0.1, '#ffffff', 0.9);
  }
  function drawArtwork(g, ctx, row, x, y, size, pal, index) {
    const art = ctx.artwork || [];
    const usable = [];
    for (let i = 0; i < art.length; i++) if (usableImage(art[i])) usable.push({img: art[i], pos: i});
    let ok = false;
    if (usable.length) {
      let pick;
      if (art.length > 0 && usable.length === art.length) pick = usable[Math.floor(Math.abs(index) / 25) % usable.length];
      else pick = usable[Math.abs(index) % usable.length];
      const img = pick.img;
      if (isSvgImage(img)) { drawFallbackArt(g, x, y, size, pal); return; }
      const dims = imgDims(img);
      const tile = ((Math.abs(index) % 25) + 25) % 25;
      const cols = 5, rows = 5;
      const tw = dims.w / cols, th = dims.h / rows;
      const col = tile % cols, rowI = Math.floor(tile / cols);
      const sx = col * tw + 1, sy = rowI * th + 1;
      const sw = Math.max(1, tw - 2), sh = Math.max(1, th - 2);
      try {
        const scale = Math.max(size / sw, size / sh);
        const cw = size / scale, ch = size / scale;
        g.drawImage(img, sx + (sw - cw) / 2, sy + (sh - ch) / 2, cw, ch, x, y, size, size);
        ok = true;
      } catch (error) { ok = false; }
    }
    if (!ok) drawFallbackArt(g, x, y, size, pal);
  }

  function drawJacket(g, ctx, row, jx, jy, size, pal, index) {
    g.save();
    g.shadowColor = 'rgba(38,22,88,0.30)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    fillRR(g, jx - 2.5, jy - 2.5, size + 5, size + 5, 9, '#ffffff');
    g.restore();
    g.save();
    rr(g, jx, jy, size, size, 7); g.clip();
    let drawn = false;
    const img = coverFor(ctx, row);
    if (img) {
      try { drawImageCoverSimple(g, img, jx, jy, size, size); drawn = true; } catch (error) { drawn = false; }
    }
    if (!drawn) drawArtwork(g, ctx, row, jx, jy, size, pal, index);
    g.restore();
    drawTestBadge(g, row, jx, jy, size);
  }

  function gradeStyleFor(grade) {
    const key = String(grade == null ? '' : grade).trim().toUpperCase();
    if (key === 'SSS+') return {size: 24.5, gradient: ['#ff4f74', '#ff9a2e', '#d9ab00', '#10b286', '#2e86e8', '#9a55f0']};
    if (key === 'SSS') return {size: 24.5, gradient: ['#ffb21f', '#ee8706']};
    if (key === 'SS+') return {size: 24, gradient: ['#ff9a3d', '#f26a1b']};
    if (key === 'SS') return {size: 24, color: '#ff6a4d'};
    if (key === 'S+') return {size: 24, color: '#ff8b1f'};
    if (key === 'S') return {size: 24, color: '#ff5f3d'};
    if (key === 'AAA') return {size: 22, color: '#e64f7c'};
    if (key === 'AA') return {size: 22, color: '#d455b0'};
    if (key === 'A') return {size: 23, color: '#b357e0'};
    if (key === 'BBB') return {size: 19, color: '#7a6cd8'};
    if (key === 'BB') return {size: 20, color: '#5f79d8'};
    if (key === 'B') return {size: 23, color: '#4f86d0'};
    if (key === 'C') return {size: 23, color: '#4f9a9a'};
    return {size: 23, color: '#7c86a0'};
  }
  function starColors(diffKey, count) {
    if (diffKey === 'remaster') return count >= 4 ? {on: '#ffd24a', off: 'rgba(255,255,255,0.58)'} : {on: '#0a9f7c', off: 'rgba(255,255,255,0.58)'};
    return count >= 4 ? {on: '#ffe07a', off: 'rgba(255,255,255,0.36)'} : {on: '#8ff3db', off: 'rgba(255,255,255,0.36)'};
  }

  function drawCard(g, ctx, row, x, y, index) {
    const diffKey = normalizeDifficulty(row.difficulty);
    const pal = DIFF[diffKey];
    const remaster = diffKey === 'remaster';
    const textShadow = remaster ? {color: pal.shadow, blur: 2.2, y: 1} : {color: pal.shadow, blur: 2, y: 1};

    /* body + shadow */
    g.save();
    g.shadowColor = ctx.mode === 'range' ? 'rgba(8,58,118,0.34)' : 'rgba(74,48,134,0.25)';
    g.shadowBlur = 9; g.shadowOffsetY = 4;
    fillRR(g, x, y, CARD_W, CARD_H, CARD_R, '#ffffff');
    g.restore();

    /* coloured header */
    g.save();
    rr(g, x, y, CARD_W, CARD_H, CARD_R); g.clip();
    g.fillStyle = linear(g, x, y, x, y + HEADER_H, [pal.top, pal.bottom]);
    g.fillRect(x, y, CARD_W, HEADER_H);
    g.fillStyle = linear(g, x, y, x, y + HEADER_H * 0.62, ['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']);
    g.fillRect(x, y, CARD_W, HEADER_H);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.beginPath(); g.arc(x + CARD_W - 8, y + 4, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.beginPath(); g.arc(x + CARD_W - 62, y + 80, 26, 0, Math.PI * 2); g.fill();
    g.restore();

    /* jacket */
    drawJacket(g, ctx, row, x + 8, y + 8, 74, pal, index);

    /* right text column */
    const rx = x + 87;
    const rw = CARD_W - 87 - 8; /* 163.4 */

    const id = resolveSongId(ctx, row);
    const smallStroke = remaster ? {stroke: 'rgba(8,54,104,0.38)', strokeWidth: 1.1} : {};
    drawText(g, id != null ? 'ID ' + id : 'ID —', rx, y + 19.7, Object.assign({size: 9.6, weight: 800, color: pal.soft, maxWidth: 74, shadow: textShadow}, smallStroke));
    drawText(g, pal.label, x + CARD_W - 9, y + 19.7, Object.assign({size: 9.6, weight: 900, color: pal.soft, align: 'right', maxWidth: 82, shadow: textShadow}, smallStroke));

    const title = String(row.title == null ? '' : row.title).replace(/[\r\n\t]+/g, ' ').trim() || '未知曲目';
    drawText(g, title, rx, y + 39, {size: 14, weight: 800, color: pal.ink, maxWidth: rw, shadow: textShadow, stroke: remaster ? 'rgba(10,58,108,0.48)' : null, strokeWidth: remaster ? 1.4 : 0});

    /* DX score + stars */
    const count = resolveStars(ctx, row);
    let dxStr = resolveDxText(ctx, row);
    if (dxStr && dxStr !== '—' && dxStr.indexOf('/') >= 0) dxStr = dxStr.replace(/\s*\/\s*/g, ' / ');
    const hasStars = finiteNumber(row.dx_score) != null || count > 0;
    drawText(g, dxStr || '—', rx, y + 55, {size: 10.4, weight: 700, color: pal.soft, maxWidth: rw - (hasStars ? 47 : 0), shadow: textShadow});
    if (hasStars) {
      const sc = starColors(diffKey, count);
      for (let n = 0; n < 5; n++) {
        const sx = x + CARD_W - 9 - (4 - n) * 8.2;
        star5(g, sx, y + 51.6, 4.05, n < count ? sc.on : sc.off);
      }
    }

    /* achievement + rank */
    const ach = finiteNumber(row.achievement);
    const achStr = ach != null ? ach.toFixed(4) + '%' : '—';
    const rank = resolveRank(row, index + 1);
    const rankStr = '#' + rank;
    let achSize = 23;
    let achW = measure(g, achStr, achSize, 800, false);
    let rankSize = 12.2;
    let rankW = measure(g, rankStr, rankSize, 800, false);
    while (achSize > 16 && achW + 5 + rankW > rw) {
      achSize -= 0.5;
      achW = measure(g, achStr, achSize, 800, false);
    }
    while (rankSize > 8.5 && achW + 5 + rankW > rw) {
      rankSize -= 0.4;
      rankW = measure(g, rankStr, rankSize, 800, false);
    }
    drawText(g, achStr, rx, y + 77.5, {size: achSize, weight: 800, color: pal.ink, shadow: textShadow, stroke: remaster ? 'rgba(10,58,108,0.42)' : null, strokeWidth: remaster ? 1.2 : 0});
    drawText(g, rankStr, rx + achW + 5, y + 77.1, {size: rankSize, weight: 800, color: pal.soft, shadow: textShadow});

    /* white bottom strip: marks / rating / grade */
    const marks = resolveMarks(row);
    const marksRight = x + CARD_W - 9;
    const markY = y + 96, markH = 16;
    let marksX;
    if (marks.length) {
      const gap = 2.4;
      const badges = marks.map(function (m) {
        const size = m.label.length >= 3 ? 6.7 : 7.5;
        return {label: m.label, color: m.color, size: size, w: Math.max(15.5, measure(g, m.label, size, 900, false) + 9)};
      });
      let totalW = gap * (badges.length - 1);
      for (let i = 0; i < badges.length; i++) totalW += badges[i].w;
      marksX = marksRight - totalW;
      let bx = marksX;
      for (let i = 0; i < badges.length; i++) {
        const b = badges[i];
        g.save();
        g.shadowColor = 'rgba(40,30,90,0.20)'; g.shadowBlur = 3; g.shadowOffsetY = 1;
        fillRR(g, bx, markY, b.w, markH, markH / 2, b.color);
        g.restore();
        drawText(g, b.label, bx + b.w / 2, markY + 11.3, {size: b.size, weight: 900, color: '#ffffff', align: 'center'});
        bx += b.w + gap;
      }
      marksX = marksX;
    } else {
      /* two decorative dots only: never imply any earned mark */
      const c1 = x + CARD_W - 16.6;
      const c2 = c1 - 15.4;
      const dots = [c1, c2];
      for (let i = 0; i < dots.length; i++) {
        fillCircle(g, dots[i], y + 104, 6.5, pal.pale);
        g.save();
        g.strokeStyle = 'rgba(80,60,130,0.10)'; g.lineWidth = 1;
        g.beginPath(); g.arc(dots[i], y + 104, 6.5, 0, Math.PI * 2); g.stroke();
        g.restore();
      }
      marksX = c2 - 6.5;
    }

    /* constant -> single rating */
    const dsVal = finiteNumber(row.constant);
    const dsStr = dsVal != null ? dsVal.toFixed(1) : '—';
    const ratingVal = finiteNumber(row.rating);
    const ratingStr = ratingVal != null ? String(Math.round(ratingVal)) : '—';
    let cx = x + 10;
    drawText(g, dsStr, cx, y + 109.5, {size: 14, weight: 900, color: '#3b3560'});
    cx += measure(g, dsStr, 14, 900, false) + 4;
    drawText(g, '→', cx, y + 109, {size: 12, weight: 900, color: pal.accent});
    cx += measure(g, '→', 12, 900, false) + 4;
    drawText(g, ratingStr, cx, y + 109.5, {size: 14.5, weight: 900, color: pal.accent});
    const endX = cx + measure(g, ratingStr, 14.5, 900, false);

    /* grade */
    const grade = resolveGrade(row, ach);
    const gs = gradeStyleFor(grade);
    const gradeRight = marksX - 7;
    let gSize = gs.size;
    let gWidth = measure(g, grade, gSize, 900, true);
    const avail = Math.max(10, gradeRight - (endX + 6));
    while (gSize > 10 && gWidth > avail) {
      gSize -= 0.5;
      gWidth = measure(g, grade, gSize, 900, true);
    }
    const gOpt = {size: gSize, weight: 900, italic: true, align: 'right', shadow: {color: 'rgba(60,45,100,0.16)', blur: 1, y: 1}};
    if (gs.gradient) gOpt.gradient = gs.gradient; else gOpt.color = gs.color;
    drawText(g, grade, gradeRight, y + 112, gOpt);
  }

  /* ------------------------------------------------------------------ *
   *  B50 background / player card
   * ------------------------------------------------------------------ */
  function drawB50Background(g, H) {
    g.fillStyle = linear(g, 0, 0, 0, H, [
      [0, '#ffc2ea'], [0.14, '#e8b9ff'], [0.32, '#c2bbff'], [0.52, '#a9c9ff'],
      [0.72, '#aee7ff'], [0.88, '#c9f9f3'], [1, '#e9fff5']
    ]);
    g.fillRect(0, 0, W, H);
    glow(g, 160, 30, 520, '#ffffff', 0.55);
    glow(g, 1310, 60, 480, '#fff0ff', 0.5);
    glow(g, 700, H * 0.52, 640, '#b6c2ff', 0.24);
    glow(g, 700, H - 30, 520, '#ffffff', 0.45);
    glow(g, 140, H - 30, 460, '#c8fff1', 0.5);

    /* pearly cloud banks in the header / margins */
    cloud(g, 96, 136, 84, 'rgba(255,255,255,0.36)');
    cloud(g, 300, 82, 62, 'rgba(255,255,255,0.28)');
    cloud(g, 590, 44, 54, 'rgba(255,255,255,0.26)');
    cloud(g, 1400, 130, 84, 'rgba(255,255,255,0.34)');
    cloud(g, 870, 60, 46, 'rgba(255,255,255,0.24)');
    cloud(g, 1250, 154, 38, 'rgba(255,255,255,0.36)');

    /* pastel rainbow in the open header area (right of the player card) */
    cloud(g, 942, 198, 30, 'rgba(255,255,255,0.92)');
    cloud(g, 1234, 198, 32, 'rgba(255,255,255,0.92)');
    rainbow(g, 1088, 198, [150, 137, 124, 111, 98, 85], ['#ff9dc2', '#ffc78f', '#fff18e', '#8fe8c8', '#8ec8ff', '#c3a6ff'], 11.5, 0.92);
    cloud(g, 1088, 196, 24, 'rgba(255,255,255,0.86)');

    /* halftone dots top right */
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.30)';
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 7; j++) {
        const px = 1290 + i * 12 + j * 5;
        const py = 20 + j * 12 + i * 2;
        if (px < W - 8 && py < 170) { g.beginPath(); g.arc(px, py, 1.35, 0, Math.PI * 2); g.fill(); }
      }
    }
    g.restore();

    /* sparkles across the page (cards cover the middle) */
    const rnd = mulberry32(0xB50C0DE);
    for (let i = 0; i < 62; i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const size = 2 + rnd() * 7.5;
      const alpha = 0.35 + rnd() * 0.52;
      if (i % 4 === 0) sparkle(g, x, y, size * 1.25, i % 8 === 0 ? '#fff3a8' : '#ffffff', alpha);
      else if (i % 3 === 0) plus(g, x, y, size * 0.55, 'rgba(255,255,255,' + alpha + ')');
      else if (i % 5 === 0) diamond(g, x, y, size * 0.6, 'rgba(255,255,255,' + alpha + ')');
      else fillCircle(g, x, y, 1 + rnd() * 2.2, 'rgba(255,255,255,' + alpha + ')');
    }
    sparkle(g, 806, 52, 9, '#ffffff', 0.95);
    sparkle(g, 1342, 54, 11, '#fff6bf', 0.95);
    sparkle(g, 1266, 148, 6, '#ffffff', 0.86);
    sparkle(g, 852, 146, 5.5, '#ffffff', 0.8);
    plus(g, 1300, 104, 5.5, 'rgba(255,255,255,0.8)');
    plus(g, 786, 110, 4.5, 'rgba(255,255,255,0.7)');

    /* bottom rainbow + clouds + translucent veil */
    rainbow(g, 735, H + 14, [138, 125, 112, 99, 86, 73], ['#ff9dc2', '#ffc78f', '#fff18e', '#8fe8c8', '#8ec8ff', '#c3a6ff'], 12, 0.7);
    const veil = g.createLinearGradient(0, H - FOOTER_BAND, 0, H);
    veil.addColorStop(0, 'rgba(255,255,255,0)');
    veil.addColorStop(0.45, 'rgba(255,255,255,0.36)');
    veil.addColorStop(1, 'rgba(255,255,255,0.88)');
    g.fillStyle = veil;
    g.fillRect(0, H - FOOTER_BAND, W, FOOTER_BAND);
    cloud(g, 64, H + 8, 42, 'rgba(255,255,255,0.95)');
    cloud(g, 214, H + 12, 32, 'rgba(255,255,255,0.9)');
    cloud(g, 392, H + 9, 36, 'rgba(255,255,255,0.88)');
    cloud(g, 610, H + 14, 30, 'rgba(255,255,255,0.82)');
    cloud(g, 790, H + 12, 34, 'rgba(255,255,255,0.85)');
    cloud(g, 980, H + 10, 36, 'rgba(255,255,255,0.9)');
    cloud(g, 1190, H + 12, 32, 'rgba(255,255,255,0.9)');
    cloud(g, 1372, H + 8, 42, 'rgba(255,255,255,0.95)');
    sparkle(g, 420, H - 56, 7, '#ffffff', 0.85);
    sparkle(g, 1026, H - 62, 6, '#ffffff', 0.8);
    diamond(g, 560, H - 48, 4, 'rgba(255,255,255,0.8)');
  }

  function drawB50PlayerCard(g, ctx) {
    const frame = ctx.frame, plate = ctx.plate, plateImage = ctx.plateImage;
    const x = 26, y = 24, w = 724, h = 132, r = 20;
    const inner = drawFramePanel(g, x, y, w, h, r, frame, 6, 24, 6);

    g.save();
    rr(g, inner.x, inner.y, inner.w, inner.h, inner.r); g.clip();
    g.fillStyle = frameGrad(g, frame, inner.x, inner.y, inner.x + inner.w, inner.y + inner.h);
    g.fillRect(inner.x, inner.y, inner.w, inner.h);
    let plateDrawn = false;
    if (usableImage(plateImage)) {
      try {
        /* Region 400..744 (card logical); source from x=360 keeps 星舞舞/祭舞舞 etc. fully visible. */
        drawPlateRightCrop(g, plateImage, inner, 400, 360);
        plateDrawn = true;
      } catch (error) { plateDrawn = false; }
    }
    if (!plateDrawn) {
      drawFallbackPlate(g, inner.x, inner.y, inner.w, inner.h, plate, frame, {
        radius: 0,
        nameArea: {x: 430, y: inner.y + 10, w: inner.x + inner.w - 430 - 10, h: inner.h - 20},
        nameSize: 42,
        box: true
      });
    }
    g.restore();
    strokeRR(g, inner.x + 0.75, inner.y + 0.75, inner.w - 1.5, inner.h - 1.5, inner.r - 0.75, 'rgba(255,255,255,0.75)', 1.5);

    /* light info panel on the left */
    const px = x + 14, py = y + 12, pw = 380, ph = h - 24;
    g.save();
    g.shadowColor = 'rgba(30,20,80,0.30)'; g.shadowBlur = 12; g.shadowOffsetY = 3;
    fillRR(g, px, py, pw, ph, 15, '#ffffff');
    g.restore();
    g.save();
    rr(g, px, py, pw, ph, 15); g.clip();
    g.fillStyle = linear(g, px, py, px + pw, py + ph, ['#ffffff', '#fffaff', '#f4f2ff']);
    g.fillRect(px, py, pw, ph);
    glow(g, px + pw, py + ph, 150, frame.colors[frame.colors.length - 1] || '#c9b6ff', 0.16);
    g.restore();
    strokeRR(g, px + 0.75, py + 0.75, pw - 1.5, ph - 1.5, 14.25, 'rgba(255,255,255,0.95)', 1.5);

    /* avatar */
    drawAvatar(g, ctx.avatar, px + 52, py + ph / 2, 40, frame);

    const tx = px + 108;
    const maxW = px + pw - 14 - tx;
    const ink = frame.ink || '#2a2550';
    const player = ctx.player || 'PLAYER';
    drawText(g, player, tx, py + 26, {size: 27, weight: 900, color: ink, maxWidth: maxW});
    const useOldLatest = finiteNumber(ctx.oldRating) != null && finiteNumber(ctx.latestRating) != null;
    /* Row 1: official-style DX RATING frame (186x35) + source chip. */
    if (!drawDxRating(g, tx, py + 31, ctx.dxRating)) drawRatingPill(g, tx, py + 31, 186, 35, ctx.total, frame);
    /* Source tag only for demo sample data; real imported scores show no 本地成绩/离线成绩 label. */
    if (ctx.sample) drawTagChip(g, tx + 192, py + 39, '示例成绩', frame, 19);
    if (ctx.boardLabel) drawTagChip(g, tx + 192, py + (ctx.sample ? 73 : 39), ctx.boardLabel, frame, 19);
    /* Row 2: Old/Latest bar. */
    if (useOldLatest) drawOldLatestBar(g, tx, py + 68, ctx.oldRating, ctx.latestRating);
    else drawRatingPill(g, tx, py + 68, 248, 30, ctx.total, frame);
  }

  function drawRangeFooter(g, ctx, pageNo, totalPages, H) {
    const baseY = H - 33;
    const midY = H - 39;
    const frame = ctx.frame;
    const logoSize = 28;
    drawLogo(g, 40, midY - logoSize / 2, logoSize, ctx.logo);
    const brandX = 40 + logoSize + 10;
    const textShadow = {color: 'rgba(255,255,255,0.94)', blur: 7, y: 1};
    drawText(g, 'AstroDX', brandX, baseY, {size: 20, weight: 900, italic: true, color: '#6b3fe0', shadow: textShadow});
    const brandW = measure(g, 'AstroDX', 20, 900, true);
    const suffix = ' · 定数范围查分器';
    drawText(g, suffix, brandX + brandW + 4, baseY, {size: 14, weight: 800, color: '#302b58', shadow: textShadow});
    const brandEnd = brandX + brandW + 4 + measure(g, suffix, 14, 800, false);

    const pageLabel = '第 ' + pageNo + ' / ' + totalPages + ' 页';
    const ptW = measure(g, pageLabel, 12.2, 800, false);
    const chipW = ptW + 28, chipH = 28;
    const chipX = 1364 - chipW, chipY = midY - chipH / 2;
    g.save();
    g.shadowColor = 'rgba(60,45,130,0.24)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
    fillRR(g, chipX, chipY, chipW, chipH, chipH / 2, frameGrad(g, frame, chipX, chipY, chipX + chipW, chipY + chipH));
    g.restore();
    fillRR(g, chipX + 2, chipY + 2, chipW - 4, chipH - 4, (chipH - 4) / 2, 'rgba(255,255,255,0.95)');
    drawText(g, pageLabel, chipX + chipW / 2, midY + 0.5, {size: 12.2, weight: 800, color: frame.ink || '#2f2a55', align: 'center', baseline: 'middle'});

    const range = ctx.range;
    const numeric = Math.abs(range.min - range.max) < 1e-9 ? range.min.toFixed(1) : range.min.toFixed(1) + '–' + range.max.toFixed(1);
    const label = range.name && range.name !== numeric ? range.name + '（' + fmtRangeNum(range.min) + '–' + fmtRangeNum(range.max) + '）' : (range.name || numeric);
    const summary = label + ' · 共 ' + ctx.rows.length + ' 张 · 已游玩 ' + range.played + ' / 可用谱面 ' + range.available + ' · 平均达成率 ' + fmtAvg(range.average);
    const maxW = Math.max(80, chipX - 16 - (brandEnd + 24));
    drawText(g, summary, chipX - 16, baseY, {size: 12.2, weight: 800, color: '#36315f', align: 'right', maxWidth: maxW, shadow: textShadow});
  }

  function meanAchievement(rows) {
    let sum = 0, count = 0;
    for (let i = 0; i < rows.length; i++) {
      const a = finiteNumber(rows[i] && rows[i].achievement);
      if (a != null) { sum += a; count++; }
    }
    return count ? sum / count : null;
  }

  /* ------------------------------------------------------------------ *
   *  Range background / header / stats
   * ------------------------------------------------------------------ */
  function drawRangeBackground(g, H) {
    g.fillStyle = linear(g, 0, 0, 0, H, [
      [0, '#7ed7ff'], [0.2, '#58c0f8'], [0.5, '#44adf0'], [0.78, '#3c9fe9'], [1, '#58b9f3']
    ]);
    g.fillRect(0, 0, W, H);
    glow(g, 110, -60, 560, '#ffffff', 0.42);
    glow(g, 1280, 40, 500, '#c6f0ff', 0.4);
    glow(g, 700, H * 0.55, 760, '#63c9ff', 0.26);
    glow(g, 700, H - 20, 520, '#ffffff', 0.5);

    /* light rays, top left */
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.09)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(360, 0); g.lineTo(0, 300); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(150, 0); g.lineTo(0, 140); g.closePath(); g.fill();
    g.restore();

    /* subtle scallop wave pattern */
    g.save();
    g.lineCap = 'round';
    const rows = Math.ceil((H - 40) / 68) + 1;
    for (let row = 0; row < rows; row++) {
      const y = 98 + row * 68;
      const off = (row % 2) * 38;
      g.beginPath();
      for (let x = -100 - off; x < W + 140; x += 144) {
        g.moveTo(x, y);
        g.arc(x + 72, y, 72, Math.PI, Math.PI * 2);
      }
      g.strokeStyle = row % 2 ? 'rgba(255,255,255,0.085)' : 'rgba(255,255,255,0.055)';
      g.lineWidth = 4.5;
      g.stroke();
    }
    g.restore();

    /* halftone dots top right */
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 5; j++) {
        const px = 1040 + i * 15 - j * 6;
        const py = 44 + j * 14 + i * 1.2;
        if (px < W - 6 && py < 172) { g.beginPath(); g.arc(px, py, 1.5, 0, Math.PI * 2); g.fill(); }
      }
    }
    g.restore();

    /* sparkles */
    const rnd = mulberry32(0x5A17E);
    for (let i = 0; i < 74; i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const size = 2 + rnd() * 8;
      const alpha = 0.34 + rnd() * 0.56;
      if (i % 5 === 0) sparkle(g, x, y, size * 1.25, '#ffffff', alpha);
      else if (i % 3 === 0) plus(g, x, y, size * 0.6, 'rgba(255,255,255,' + alpha + ')');
      else if (i % 4 === 0) diamond(g, x, y, size * 0.6, 'rgba(255,255,255,' + alpha + ')');
      else fillCircle(g, x, y, 1 + rnd() * 2.2, 'rgba(255,255,255,' + alpha + ')');
    }
    sparkle(g, 512, 46, 8, '#ffffff', 0.9);
    sparkle(g, 802, 44, 7, '#ffffff', 0.85);
    sparkle(g, 20, 14, 6, '#ffffff', 0.8);
    plus(g, 790, 170, 6, 'rgba(255,255,255,0.8)');

    /* bottom clouds + waves + celestial bits */
    const veil = g.createLinearGradient(0, H - FOOTER_BAND, 0, H);
    veil.addColorStop(0, 'rgba(255,255,255,0)');
    veil.addColorStop(0.42, 'rgba(255,255,255,0.34)');
    veil.addColorStop(1, 'rgba(255,255,255,0.82)');
    g.fillStyle = veil;
    g.fillRect(0, H - FOOTER_BAND, W, FOOTER_BAND);
    cloud(g, 70, H + 10, 44, 'rgba(255,255,255,0.92)');
    cloud(g, 250, H + 14, 32, 'rgba(255,255,255,0.82)');
    cloud(g, 500, H + 12, 36, 'rgba(255,255,255,0.85)');
    cloud(g, 760, H + 14, 34, 'rgba(255,255,255,0.82)');
    cloud(g, 1010, H + 12, 38, 'rgba(255,255,255,0.86)');
    cloud(g, 1240, H + 14, 34, 'rgba(255,255,255,0.84)');
    cloud(g, 1376, H + 8, 42, 'rgba(255,255,255,0.94)');
    drawPlanet(g, 326, H - 66, 8, '#ffe9a0', '#ff9fc4');
    sparkle(g, 704, H - 68, 7, '#ffffff', 0.95);
    drawPlanet(g, 1046, H - 64, 7, '#d6f4ff', '#ffffff');
    star5(g, 880, H - 68, 5.2, '#fff2a8');
    drawWaveBand(g, H, H - 22, 20, 'rgba(255,255,255,0.95)');
    drawWaveBand(g, H, H - 9, 13, 'rgba(198,241,255,0.96)');
  }

  function drawRangePlayerCard(g, ctx) {
    const frame = ctx.frame, plate = ctx.plate, plateImage = ctx.plateImage;
    const x = 24, y = 30, w = 480, h = 142, r = 20;
    const inner = drawFramePanel(g, x, y, w, h, r, frame, 5.5, 20, 5);
    g.save();
    rr(g, inner.x, inner.y, inner.w, inner.h, inner.r); g.clip();
    g.fillStyle = linear(g, inner.x, inner.y, inner.x + inner.w, inner.y + inner.h, ['#ffffff', '#f8fbff', '#edf5ff']);
    g.fillRect(inner.x, inner.y, inner.w, inner.h);
    glow(g, inner.x + inner.w * 0.92, inner.y + inner.h * 0.08, 175, frame.colors[frame.colors.length - 1] || '#b9d8ff', 0.22);
    glow(g, inner.x + inner.w * 0.08, inner.y + inner.h * 0.95, 160, '#8fd6ff', 0.2);
    /* soft diagonal sheen */
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath(); g.moveTo(inner.x + inner.w * 0.48, inner.y); g.lineTo(inner.x + inner.w * 0.68, inner.y); g.lineTo(inner.x + inner.w * 0.4, inner.y + inner.h); g.lineTo(inner.x + inner.w * 0.2, inner.y + inner.h); g.closePath(); g.fill();
    g.restore();
    strokeRR(g, inner.x + 0.75, inner.y + 0.75, inner.w - 1.5, inner.h - 1.5, inner.r - 0.75, 'rgba(255,255,255,0.9)', 1.5);

    drawAvatar(g, ctx.avatar, x + 62, y + 68, 41, frame);

    const tx = x + 118;
    const maxW = x + w - 14 - tx;
    const ink = frame.ink || '#2a2550';
    drawText(g, ctx.player || 'PLAYER', tx, y + 44, {size: 27, weight: 900, color: ink, maxWidth: maxW});
    /* Range export also uses the official-style DX RATING frame (183x34 -> fits before the plate badge). */
    if (!drawDxRating(g, tx, y + 52, ctx.dxRating, 170, 32)) drawRatingPill(g, tx, y + 52, 190, 34, ctx.total, frame);
    /* Source tag only for demo sample data; range text starts at tx for real scores. */
    let rangeX = tx;
    if (ctx.sample) {
      const chipW = drawTagChip(g, tx, y + 102, '示例成绩', frame, 20);
      rangeX = tx + chipW + 8;
    }
    drawText(g, '区间 ' + fmtRangeNum(ctx.range.min) + ' – ' + fmtRangeNum(ctx.range.max), rangeX, y + 102 + 14.3, {size: 10.2, weight: 700, color: '#7c88a6', maxWidth: (x + 316) - rangeX - 6});
    drawPlateBadge(g, x + 316, y + 76, 150, 54, plateImage, plate, frame);
  }

  function drawRangeTitle(g, ctx) {
    const range = ctx.range;
    const cx = 654;
    const w = 280, h = 58, x = cx - w / 2, y = 72;
    g.save();
    g.shadowColor = 'rgba(6,48,110,0.36)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
    fillRR(g, x - 4, y - 4, w + 8, h + 8, (h + 8) / 2, '#ffffff');
    g.restore();
    g.save();
    rr(g, x, y, w, h, h / 2); g.clip();
    g.fillStyle = linear(g, x, y, x + w, y + h, ['#63c9ff', '#2a9bf3', '#1375e6']);
    g.fillRect(x, y, w, h);
    g.fillStyle = linear(g, 0, y, 0, y + h * 0.55, ['rgba(255,255,255,0.40)', 'rgba(255,255,255,0)']);
    g.fillRect(x, y, w, h * 0.55);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath(); g.arc(x + w - 36, y + 14, 34, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + 34, y + h - 8, 26, 0, Math.PI * 2); g.fill();
    g.restore();
    drawText(g, range.title, cx, y + h / 2 + 9.2, {size: 25, weight: 900, color: '#ffffff', align: 'center', maxWidth: w - 36, shadow: {color: 'rgba(3,40,100,0.5)', blur: 3, y: 2}});
    drawText(g, '定数范围  ' + fmtRangeNum(range.min) + ' – ' + fmtRangeNum(range.max), cx, 154, {size: 12.5, weight: 800, color: '#ffffff', align: 'center', maxWidth: 260, shadow: {color: 'rgba(3,46,104,0.6)', blur: 4, y: 1}});
    sparkle(g, x - 16, y + 12, 6, '#ffffff', 0.9);
    sparkle(g, x + w + 14, y + 44, 5, '#ffffff', 0.85);
    diamond(g, x - 10, y + 48, 3.4, 'rgba(255,255,255,0.8)');
  }

  function drawRangeStats(g, ctx) {
    const range = ctx.range;
    const x = 804, y = 20, w = 572, h = 162, r = 18;
    g.save();
    g.shadowColor = 'rgba(6,52,112,0.32)'; g.shadowBlur = 16; g.shadowOffsetY = 6;
    fillRR(g, x, y, w, h, r, '#ffffff');
    g.restore();
    g.save();
    rr(g, x, y, w, h, r); g.clip();
    g.fillStyle = linear(g, x, y, x, y + h, [[0, '#ffffff'], [0.55, '#f2fbff'], [1, '#dff5ff']]);
    g.fillRect(x, y, w, h);
    glow(g, x + w - 30, y + 20, 150, '#9fe1ff', 0.45);
    glow(g, x + 40, y + h, 120, '#ffffff', 0.6);
    g.restore();
    strokeRR(g, x + 1.25, y + 1.25, w - 2.5, h - 2.5, r - 1.25, 'rgba(255,255,255,0.96)', 2.5);

    /* title pill */
    const statsTitle = range.statsTitle || '达成情况';
    const titleSize = 13.5;
    const stW = Math.min(250, Math.max(110, measure(g, statsTitle, titleSize, 900, false) + 34));
    const stH = 30, stY = 11, stX = x + (w - stW) / 2;
    g.save();
    g.shadowColor = 'rgba(8,60,130,0.35)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
    fillRR(g, stX - 2.5, stY - 2.5, stW + 5, stH + 5, 17.5, '#ffffff');
    g.restore();
    g.save();
    rr(g, stX, stY, stW, stH, 15); g.clip();
    g.fillStyle = linear(g, stX, stY, stX + stW, stY + stH, ['#5cc9ff', '#1d82e6']);
    g.fillRect(stX, stY, stW, stH);
    g.fillStyle = linear(g, 0, stY, 0, stY + stH * 0.55, ['rgba(255,255,255,0.42)', 'rgba(255,255,255,0)']);
    g.fillRect(stX, stY, stW, stH * 0.55);
    g.restore();
    drawText(g, statsTitle, x + w / 2, stY + stH / 2 + 0.5, {size: titleSize, weight: 900, color: '#ffffff', align: 'center', baseline: 'middle', maxWidth: stW - 24, shadow: {color: 'rgba(4,45,100,0.42)', blur: 2, y: 1}});

    /* seven grade buckets */
    const colX0 = x + 14;
    const colW = (w - 28) / 7;
    const badgeY = 62, labelY = 87, countY = 104;
    for (let i = 0; i < range.grades.length && i < 7; i++) {
      const item = range.grades[i];
      const cx = colX0 + colW * (i + 0.5);
      g.save();
      const colors = item.badge && item.badge.length ? item.badge : ['#67bdff', '#227fe6'];
      let grd;
      if (colors.length > 2) {
        grd = g.createLinearGradient(cx - 11, badgeY - 11, cx + 11, badgeY + 11);
        colors.forEach(function (c, k) { grd.addColorStop(k / (colors.length - 1), c); });
      } else {
        grd = g.createLinearGradient(cx - 11, badgeY - 11, cx + 11, badgeY + 11);
        grd.addColorStop(0, colors[0]); grd.addColorStop(1, colors[1] || colors[0]);
      }
      g.fillStyle = grd;
      g.beginPath(); g.arc(cx, badgeY, 11, 0, Math.PI * 2); g.fill();
      g.restore();
      if (item.icon === 'check') drawCheck(g, cx, badgeY, 5.4, '#ffffff');
      else sparkle(g, cx, badgeY, 6.4, '#ffffff', 1);
      const labelOpt = {size: 9.6, weight: 900, align: 'center', maxWidth: colW - 6};
      if (item.labelGradient) labelOpt.gradient = item.labelGradient; else labelOpt.color = item.labelColor || '#2a3a5c';
      drawText(g, item.label, cx, labelY, labelOpt);
      drawText(g, item.count + '/' + item.countTotal, cx, countY, {size: 11.4, weight: 800, color: '#1c2c4e', align: 'center', maxWidth: colW - 4});
    }

    /* divider */
    g.save();
    g.strokeStyle = 'rgba(64,140,200,0.22)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x + 18, 113); g.lineTo(x + w - 18, 113); g.stroke();
    g.restore();

    /* played / available chips with explicit denominators */
    const chipY = 121, chipH = 22;
    let cxp = x + 16;
    const chip = function (label, fill, stroke, color) {
      const tw = measure(g, label, 11, 800, false);
      const cw = tw + 22;
      fillRR(g, cxp, chipY, cw, chipH, chipH / 2, fill);
      strokeRR(g, cxp + 0.5, chipY + 0.5, cw - 1, chipH - 1, chipH / 2 - 0.5, stroke, 1);
      fillCircle(g, cxp + 11, chipY + chipH / 2, 3, color);
      drawText(g, label, cxp + 17, chipY + 15.2, {size: 11, weight: 800, color: color});
      cxp += cw + 6;
      return cw;
    };
    chip('已游玩 ' + range.played, '#e6f9f0', '#8fe0bd', '#0a7d58');
    drawText(g, '/', cxp + 1, chipY + 15.6, {size: 12.5, weight: 900, color: '#6b84a0'});
    cxp += 12;
    chip('可用谱面 ' + range.available, '#e8f4ff', '#93c9ff', '#1463b2');
    drawText(g, '达成计数以「可用谱面」为分母', cxp + 4, chipY + 15.2, {size: 9.6, weight: 700, color: '#5e7896', maxWidth: x + w - 14 - (cxp + 4)});

    /* average + interval */
    drawText(g, '平均达成率', x + 18, 164, {size: 11, weight: 700, color: '#56718f'});
    drawText(g, fmtAvg(range.average), x + 18 + 62, 164, {size: 12, weight: 900, color: '#1b3a5e'});
    drawText(g, '区间  ' + fmtRangeNum(range.min) + ' – ' + fmtRangeNum(range.max), x + w - 18, 164, {size: 11, weight: 800, color: '#2a4a6c', align: 'right'});
  }

  function drawRangeHeader(g, ctx) {
    drawRangeTitle(g, ctx);
    drawRangePlayerCard(g, ctx);
    drawRangeStats(g, ctx);
  }

  /* ------------------------------------------------------------------ *
   *  Empty state
   * ------------------------------------------------------------------ */
  function drawEmptyState(g, ctx, top) {
    const y = top, h = EMPTY_H;
    const x = 220, w = W - 440;
    g.save();
    g.shadowColor = 'rgba(36,44,110,0.22)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
    fillRR(g, x, y, w, h, 24, 'rgba(255,255,255,0.94)');
    g.restore();
    strokeRR(g, x + 1, y + 1, w - 2, h - 2, 23, 'rgba(255,255,255,0.9)', 1.5);
    const isRange = ctx.mode === 'range';
    const color = isRange ? '#1f5d9c' : '#4a3a9c';
    fillCircle(g, W / 2, y + 40, 22, isRange ? 'rgba(120,205,255,0.30)' : 'rgba(190,150,255,0.28)');
    sparkle(g, W / 2, y + 40, 12, isRange ? '#2a97e8' : '#7d54e0', 1);
    drawText(g, isRange ? '该定数区间暂无已游玩谱面' : '暂无 B50 成绩数据', W / 2, y + 88, {size: 24, weight: 900, color: color, align: 'center', maxWidth: w - 80});
    let sub;
    if (isRange) sub = '已游玩 ' + ctx.range.played + ' / 可用谱面 ' + ctx.range.available + ' · 可调整定数范围后重试';
    else sub = '导入成绩或调整筛选后再导出';
    drawText(g, sub, W / 2, y + 118, {size: 13, weight: 700, color: '#6a7496', align: 'center', maxWidth: w - 80});
  }

  /* ------------------------------------------------------------------ *
   *  Option normalization
   * ------------------------------------------------------------------ */
  function legacyToOptions(options) {
    const o = options || {};
    const result = o.result && typeof o.result === 'object' ? o.result : {};
    const rows = Array.isArray(result.charts) ? result.charts : [];
    let total = finiteNumber(result.total);
    if (total == null) total = rows.reduce(function (sum, row) { return sum + (finiteNumber(row && row.rating) || 0); }, 0);
    const style = root.ProfileStyle || {};
    let frame = o.frame || null;
    if (!frame && typeof style.frameFor === 'function') { try { frame = style.frameFor(total); } catch (error) { frame = null; } }
    let plate = o.plate || null;
    if (!plate && typeof style.plate === 'function') { try { plate = style.plate(o.plateId || style.defaultPlateId || 'jiang', o.plateVersionId || style.defaultVersionId || 'tao'); } catch (error) { plate = null; } }
    let plateImage = o.plateImage;
    if (plateImage === undefined) {
      try { plateImage = typeof style.plateImage === 'function' ? style.plateImage(plate && plate.id) : null; } catch (error) { plateImage = null; }
    }
    let logo = o.logo;
    if (logo === undefined) {
      try { logo = root.document && root.document.querySelector ? root.document.querySelector('.fileFront img') : null; } catch (error) { logo = null; }
    }
    return {
      mode: 'b50', rows: rows, player: o.player, sample: o.sample, avatar: o.avatar,
      artwork: o.artwork || o.art || [], covers: o.covers || o.remote || new Map(),
      total: total, frame: frame, plate: plate, plateImage: plateImage,
      songId: o.songId, stars: o.stars, dxText: o.dxText, logo: logo, onProgress: o.onProgress
    };
  }

  function mapGrades(rawGrades, available) {
    const list = Array.isArray(rawGrades) ? rawGrades : [];
    const norm = function (value) {
      return String(value == null ? '' : value).toLowerCase().replace(/[\s_!]/g, '').replace(/plus/g, '+');
    };
    const denom = Math.max(0, Math.round(finiteNumber(available) || 0));
    return RANGE_GRADE_META.map(function (meta) {
      let hit = null;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        if (g && typeof g === 'object' && (meta.aliases.indexOf(norm(g.key)) >= 0 || meta.aliases.indexOf(norm(g.label)) >= 0)) { hit = g; break; }
      }
      let count = hit ? finiteNumber(hit.count) : null;
      if (count == null) count = 0;
      return {key: meta.key, label: meta.label, badge: meta.badge, labelColor: meta.labelColor, labelGradient: meta.labelGradient, icon: meta.icon,
        count: Math.max(0, Math.round(count)), countTotal: denom};
    });
  }

  function normalizeRange(raw, rows) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const constants = [];
    for (let i = 0; i < rows.length; i++) {
      const c = finiteNumber(rows[i] && rows[i].constant);
      if (c != null) constants.push(c);
    }
    let min = finiteNumber(raw.min), max = finiteNumber(raw.max);
    if (min == null) min = constants.length ? Math.min.apply(null, constants) : 0;
    if (max == null) max = constants.length ? Math.max.apply(null, constants) : min;
    min = round1(min); max = round1(max);
    if (min > max) { const tmp = min; min = max; max = tmp; }
    const defaultName = Math.abs(min - max) < 1e-9 ? min.toFixed(1) : min.toFixed(1) + '–' + max.toFixed(1);
    const name = String(raw.name || '').trim() || defaultName;
    const title = String(raw.title || '').trim() || (name + ' 分数列表');
    const statsTitle = String(raw.statsTitle || '').trim() || (name + ' 达成情况');
    let played = finiteNumber(raw.played);
    played = played == null ? rows.length : Math.max(0, Math.round(played));
    let available = finiteNumber(raw.available);
    if (available == null) {
      let gradeTotal = null;
      if (Array.isArray(raw.grades)) {
        for (let i = 0; i < raw.grades.length; i++) {
          const t = finiteNumber(raw.grades[i] && raw.grades[i].total);
          if (t != null) { gradeTotal = t; break; }
        }
      }
      available = gradeTotal != null ? Math.max(0, Math.round(gradeTotal)) : Math.max(played, rows.length);
    } else available = Math.max(0, Math.round(available));
    let rawGrades = Array.isArray(raw.grades) ? raw.grades : null;
    if (!rawGrades || !rawGrades.length) {
      const thresholds = {clear: 80, s: 97, splus: 98, ss: 99, ssplus: 99.5, sss: 100, sssplus: 100.5};
      rawGrades = RANGE_GRADE_META.map(function (meta) {
        let count = 0;
        for (let i = 0; i < rows.length; i++) {
          const a = finiteNumber(rows[i] && rows[i].achievement);
          if (a != null && a + 1e-9 >= thresholds[meta.key]) count++;
        }
        return {key: meta.key, label: meta.label, count: count, total: available};
      });
    }
    const grades = mapGrades(rawGrades, available);
    let average = finiteNumber(raw.average);
    if (average == null) average = meanAchievement(rows);
    if (!rows.length) average = null;
    return {min: min, max: max, name: name, title: title, statsTitle: statsTitle, played: played, available: available, grades: grades, average: average};
  }

  function normalizeInput(options) {
    const o = options && typeof options === 'object' ? options : {};
    const mode = o.mode === 'range' ? 'range' : 'b50';
    let rows = Array.isArray(o.rows) ? o.rows.filter(function (row) { return row && typeof row === 'object'; }) : [];
    if (mode === 'range' && !rows.length && o.range && Array.isArray(o.range.charts)) {
      rows = o.range.charts.filter(function (row) { return row && typeof row === 'object'; });
    }
    if (mode === 'b50') rows = rows.slice(0, 50);
    let covers;
    if (o.covers instanceof Map) covers = o.covers;
    else if (o.covers && typeof o.covers === 'object') covers = new Map(Object.keys(o.covers).map(function (k) { return [k, o.covers[k]]; }));
    else covers = new Map();
    const artwork = Array.isArray(o.artwork) ? o.artwork : [];
    let total = finiteNumber(o.total);
    if (total == null) {
      total = 0;
      for (let i = 0; i < rows.length; i++) total += finiteNumber(rows[i].rating) || 0;
    }
    const frame = normalizeFrame(o.frame, total);
    const plate = normalizePlate(o.plate);
    const range = mode === 'range' ? normalizeRange(o.range, rows) : null;
    let oldRating = finiteNumber(o.oldRating), latestRating = finiteNumber(o.latestRating);
    let oldCount = finiteNumber(o.oldCount), latestCount = finiteNumber(o.latestCount);
    let latestVersionName = typeof o.latestVersionName === 'string' ? o.latestVersionName : '';
    if (oldRating == null || latestRating == null) {
      let split = null;
      try {
        if (root.Best50 && typeof root.Best50.splitOldLatest === 'function') split = root.Best50.splitOldLatest(rows);
      } catch (error) { split = null; }
      if (split) { oldRating = split.oldRating; latestRating = split.latestRating; oldCount = split.oldCount; latestCount = split.latestCount; latestVersionName = split.latestVersionName; }
      else { oldRating = total; latestRating = 0; oldCount = rows.length; latestCount = 0; }
    }
    return {
      mode: mode, boardLabel: o.boardLabel || '', rows: rows, player: String(o.player == null ? '' : o.player).trim() || 'PLAYER', sample: !!o.sample,
      avatar: o.avatar || null, artwork: artwork, covers: covers, total: total,
      oldRating: oldRating, latestRating: latestRating, oldCount: oldCount, latestCount: latestCount, latestVersionName: latestVersionName,
      frame: frame, plate: plate,
      plateImage: o.plateImage || null, logo: o.logo || null,
      songId: typeof o.songId === 'function' ? o.songId : null,
      stars: typeof o.stars === 'function' ? o.stars : null,
      dxText: typeof o.dxText === 'function' ? o.dxText : null,
      range: range, onProgress: typeof o.onProgress === 'function' ? o.onProgress : null
    };
  }

  /* ------------------------------------------------------------------ *
   *  Fonts / image preparation
   * ------------------------------------------------------------------ */
  async function prepareFonts() {
    const fonts = root.document && root.document.fonts;
    if (!fonts) return;
    try {
      const tasks = [];
      for (const weight of [600, 700, 900]) {
        let loaded = false;
        try { loaded = typeof fonts.check === 'function' && fonts.check(weight + ' 24px Exo', 'AstroDX 0123456789'); } catch (error) { loaded = false; }
        if (!loaded && typeof fonts.load === 'function') {
          tasks.push(withTimeout(fonts.load(weight + ' 24px Exo', 'AstroDX 0123456789'), 2500).catch(function () { return null; }));
        }
      }
      if (tasks.length) await Promise.all(tasks);
      if (fonts.ready && typeof fonts.ready.then === 'function') await withTimeout(fonts.ready, 4000);
    } catch (error) { /* fall back to system fonts */ }
  }
  async function prepareImages(ctx) {
    const imgs = new Set();
    const add = function (img) { if (img && typeof img === 'object') imgs.add(img); };
    add(ctx.avatar); add(ctx.plateImage); add(ctx.logo);
    for (let i = 0; i < ctx.artwork.length; i++) add(ctx.artwork[i]);
    ctx.covers.forEach(function (img) { add(img); });
    try { ctx.dxRating = await prepareDxBadge(ctx.total); } catch (error) { ctx.dxRating = null; }
    const list = Array.from(imgs);
    await Promise.all(list.map(function (img) { return settleImage(img); }));
  }

  /* ------------------------------------------------------------------ *
   *  Page rendering
   * ------------------------------------------------------------------ */
  function renderPage(ctx, pageRows, pageNo, totalPages, globalOffset) {
    const rowCount = Math.ceil(pageRows.length / COLS);
    const cardTop = ctx.mode === 'range' ? RANGE_CARD_TOP : B50_CARD_TOP;
    const contentBottom = cardTop + (rowCount ? (rowCount - 1) * ROW_STEP + CARD_H : EMPTY_H);
    const H = contentBottom + (ctx.mode === 'range' ? (rowCount ? FOOTER_BAND : 120) : 42);
    const pxW = Math.round(W * S);
    const pxH = Math.round(H * S);

    const canvas = root.document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
    const g = canvas.getContext('2d', {alpha: false});

    return (async function () {
      try {
        if (!g) throw new Error('无法创建 Canvas 2D 上下文。');
        g.scale(pxW / W, pxH / H);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';

        if (ctx.mode === 'range') {
          drawRangeBackground(g, H);
          drawRangeHeader(g, ctx);
        } else {
          drawB50Background(g, H);
          drawB50PlayerCard(g, ctx);
        }

        if (!pageRows.length) {
          drawEmptyState(g, ctx, cardTop);
        } else {
          for (let i = 0; i < pageRows.length; i++) {
            const col = i % COLS;
            const rowIdx = Math.floor(i / COLS);
            const x = MARGIN + col * (CARD_W + GAP);
            const y = cardTop + rowIdx * ROW_STEP;
            const row = pageRows[i];
            const index = globalOffset + i;
            try {
              drawCard(g, ctx, row, x, y, index);
            } catch (error) {
              if (root.console && typeof root.console.warn === 'function') root.console.warn('poster: card fallback', error);
              fillRR(g, x, y, CARD_W, CARD_H, CARD_R, '#ffffff');
              drawText(g, String(row && row.title || '未知曲目'), x + 12, y + 40, {size: 13, weight: 800, color: '#3b3560', maxWidth: CARD_W - 24});
              drawText(g, '—', x + 12, y + 100, {size: 20, weight: 900, color: '#8a84a8'});
            }
          }
        }

        if (ctx.mode === 'range') drawRangeFooter(g, ctx, pageNo, totalPages, H);

        const blob = await new Promise(function (resolve) {
          if (typeof canvas.toBlob !== 'function') { resolve(null); return; }
          try { canvas.toBlob(resolve, 'image/png'); } catch (error) { resolve(null); }
        });
        if (!blob || !blob.size) throw new Error('海报 PNG 编码失败，请关闭其他标签页后重试。');
        const filename = ctx.mode === 'range'
          ? 'AstroDX-Range-' + fmtRangeNum(ctx.range.min) + '-' + fmtRangeNum(ctx.range.max) + '-p' + pageNo + '.png'
          : 'AstroDX-' + (ctx.boardLabel || 'B50') + (ctx.sample ? '-Sample' : '') + '.png';
        return {blob: blob, filename: filename, page: pageNo, total: totalPages, width: pxW, height: pxH};
      } finally {
        try { canvas.width = 1; canvas.height = 1; } catch (error) { /* ignore */ }
      }
    })();
  }

  async function makePosterPages(options) {
    let source = options && typeof options === 'object' ? options : {};
    if (!Array.isArray(source.rows) && source.result && Array.isArray(source.result.charts)) source = legacyToOptions(source);
    const ctx = normalizeInput(source);
    await prepareFonts();
    await prepareImages(ctx);

    let batches;
    if (ctx.mode === 'range') {
      batches = [];
      for (let i = 0; i < ctx.rows.length; i += PAGE_SIZE) batches.push(ctx.rows.slice(i, i + PAGE_SIZE));
      if (!batches.length) batches.push([]);
    } else {
      batches = [ctx.rows.slice(0, PAGE_SIZE)];
    }
    const totalPages = batches.length;
    const pages = [];
    for (let i = 0; i < totalPages; i++) {
      const page = await renderPage(ctx, batches[i], i + 1, totalPages, i * PAGE_SIZE);
      pages.push(page);
      if (ctx.onProgress) { try { ctx.onProgress(i + 1, totalPages); } catch (error) { /* ignore */ } }
    }
    return pages;
  }

  /* Backwards-compatible wrapper: returns the first page blob (B50 uses one page). */
  async function makePoster(options) {
    let source = options && typeof options === 'object' ? options : {};
    if (!Array.isArray(source.rows) && source.result && Array.isArray(source.result.charts)) source = legacyToOptions(source);
    const pages = await makePosterPages(source);
    if (!pages.length) throw new Error('海报生成失败：没有页面。');
    return pages[0].blob;
  }

  root.makePosterPages = makePosterPages;
  root.makePoster = makePoster;
  root.Poster = {
    makePosterPages: makePosterPages,
    makePoster: makePoster,
    constants: {W: W, S: S, COLS: COLS, PAGE_SIZE: PAGE_SIZE, CARD_W: CARD_W, CARD_H: CARD_H, ROW_STEP: ROW_STEP, B50_CARD_TOP: B50_CARD_TOP, RANGE_CARD_TOP: RANGE_CARD_TOP}
  };
})(typeof window !== 'undefined' ? window : globalThis);
