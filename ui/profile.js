/* Rating frames and name plate choices. Plate art provenance: assets/plates/NOTICE.md.
 * All 25 version groups / 100 plates follow the user-provided CN Ver.1.60
 * "版本姓名框获取条件" chart (reference/03-nameplate-conditions.jpg):
 *   真..輝 + 舞 (旧框) and 熊..彩 (舞萌DX); 真 has no 将; 舞 adds CLEAR 霸者.
 * Conditions: 极=FC, 将=SSS, 神=AP, 舞舞=FDX, 霸者=CLEAR. Appearance only: the tool
 * never infers or restricts selection from imported scores.
 */
(function (root) {
  'use strict';

  /* Colour frame tiers. Thresholds follow the community standard listed in HANDOFF.md. */
  const tiers = [
    {min: 0, key: 'white', label: '白', colors: ['#ffffff', '#e8edfa', '#a9b4d2'], ink: '#3c4568', glow: '#ffffff'},
    {min: 1000, key: 'blue', label: '蓝', colors: ['#eaf8ff', '#79d3ff', '#2f91e8'], ink: '#114a7d', glow: '#67c8ff'},
    {min: 2000, key: 'green', label: '绿', colors: ['#edfff4', '#7be6a8', '#1aa66b'], ink: '#0b5c3a', glow: '#5fe3a0'},
    {min: 4000, key: 'yellow', label: '黄', colors: ['#fffbe0', '#ffd95e', '#f19a16'], ink: '#6b4300', glow: '#ffd45c'},
    {min: 7000, key: 'red', label: '红', colors: ['#fff0ef', '#ff8b8b', '#e5394d'], ink: '#7a1020', glow: '#ff8080'},
    {min: 10000, key: 'purple', label: '紫', colors: ['#f6efff', '#c59bff', '#7a42e8'], ink: '#3e1b80', glow: '#b388ff'},
    {min: 12000, key: 'bronze', label: '铜', colors: ['#fff2e4', '#e3a26b', '#9a5a2b'], ink: '#5d3214', glow: '#e0a06a'},
    {min: 13000, key: 'silver', label: '银', colors: ['#ffffff', '#d8deea', '#8b97ad'], ink: '#3f4a60', glow: '#e6ebf5'},
    {min: 14000, key: 'gold', label: '金', colors: ['#fffbe2', '#ffe07a', '#e9a51f'], ink: '#6b4500', glow: '#ffe07a'},
    {min: 14500, key: 'platinum', label: '白金', colors: ['#ffffff', '#d9f4ff', '#9cd8ee', '#f5e6ff'], ink: '#2f4f68', glow: '#c8f2ff'},
    {min: 15000, key: 'rainbow', label: '虹', colors: ['#ff7d9c', '#ffb56a', '#fff06e', '#66e9b8', '#62beff', '#b28cff'], ink: '#44206f', glow: '#ffb8e0'},
    {min: 16000, key: 'star', label: '星虹', colors: ['#ff5fa2', '#ffd66b', '#7dffd0', '#6eb8ff', '#c79bff', '#ff8bd6'], ink: '#3b1660', glow: '#ffe9a8'}
  ];

  function frameFor(total) {
    const n = Number(total);
    const value = Number.isFinite(n) ? n : 0;
    let found = tiers[0];
    for (const tier of tiers) if (value >= tier.min) found = tier;
    return found;
  }

  function gradient(colors, angle) {
    return 'linear-gradient(' + (angle || '135deg') + ', ' + colors.join(', ') + ')';
  }

  /* Five acquisition conditions; types are chosen per version below. */
  const types = [
    {id: 'ji', type: '极', zh: '極', label: '极（極）', condition: 'FC', requirement: '对应版本全谱面 FC（Full Combo）'},
    {id: 'jiang', type: '将', zh: '将', label: '将', condition: 'SSS', requirement: '对应版本全谱面 SSS'},
    {id: 'shen', type: '神', zh: '神', label: '神', condition: 'AP', requirement: '对应版本全谱面 AP（All Perfect）'},
    {id: 'wuwu', type: '舞舞', zh: '舞舞', label: '舞舞', condition: 'FDX', requirement: '对应版本全谱面 FDX'},
    {id: 'bazhe', type: '霸者', zh: '霸者', label: '霸者', condition: 'CLEAR', requirement: '旧框体 BASIC～Re:MASTER 全谱面 CLEAR（≥80%）'}
  ];
  const TYPES_BY_ID = Object.fromEntries(types.map(t => [t.id, t]));

  /* Version order follows the CN Ver.1.60 chart. songs/charts and scope are per chart row;
   * paired DX versions (熊・華 etc.) share the chart's combined count. */
  const versions = [
    {id: 'zhen', name: '真', range: 'maimai ～ maimai PLUS', songs: 85, charts: 340, scope: 'BASIC～MASTER', group: null, types: ['ji', 'shen', 'wuwu'], note: '真版本没有「将」姓名框。'},
    {id: 'chao', name: '超', range: 'maimai GreeN', songs: 55, charts: 220, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'xi', name: '檄', range: 'maimai GreeN PLUS', songs: 49, charts: 196, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'cheng', name: '橙', range: 'maimai ORANGE', songs: 29, charts: 116, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'xiao', name: '暁', range: 'maimai ORANGE PLUS', songs: 27, charts: 108, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'tao', name: '桃', range: 'maimai PiNK', songs: 30, charts: 120, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'ying', name: '櫻', range: 'maimai PiNK PLUS', songs: 32, charts: 128, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'zi', name: '紫', range: 'maimai MURASAKI', songs: 42, charts: 168, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'jin', name: '菫', range: 'maimai MURASAKI PLUS', songs: 39, charts: 156, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'bai', name: '白', range: 'maimai MiLK', songs: 41, charts: 164, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'xue', name: '雪', range: 'maimai MiLK PLUS', songs: 41, charts: 164, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'hui', name: '輝', range: 'maimai FiNALE', songs: 45, charts: 180, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'wu', name: '舞', range: 'maimai ～ maimai FiNALE', songs: 516, charts: 2123, scope: 'BASIC～Re:MASTER', group: null, types: ['bazhe', 'ji', 'jiang', 'shen', 'wuwu'], note: '旧框全版本；除极/将/神/舞舞外另有 CLEAR「霸者」。舞萌DX及之后追加的旧曲 Re:MASTER 不计入完成条件（图中列出 59 个计入条件的 Re:MASTER 谱面）。'},
    {id: 'xiong', name: '熊', range: '舞萌DX', songs: 87, charts: 348, scope: 'BASIC～MASTER', group: '熊・華', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'hua', name: '華', range: '舞萌DX', songs: 87, charts: 348, scope: 'BASIC～MASTER', group: '熊・華', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'shuang', name: '爽', range: '舞萌DX 2021', songs: 94, charts: 376, scope: 'BASIC～MASTER', group: '爽・煌', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'huang', name: '煌', range: '舞萌DX 2021', songs: 94, charts: 376, scope: 'BASIC～MASTER', group: '爽・煌', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'zhou', name: '宙', range: '舞萌DX 2022', songs: 123, charts: 492, scope: 'BASIC～MASTER', group: '宙・星', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'xing', name: '星', range: '舞萌DX 2022', songs: 123, charts: 492, scope: 'BASIC～MASTER', group: '宙・星', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'ji', name: '祭', range: '舞萌DX 2023', songs: 147, charts: 588, scope: 'BASIC～MASTER', group: '祭・祝', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'zhu', name: '祝', range: '舞萌DX 2023', songs: 147, charts: 588, scope: 'BASIC～MASTER', group: '祭・祝', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'shuang2', name: '双', range: '舞萌DX 2024', songs: 131, charts: 524, scope: 'BASIC～MASTER', group: '双・宴', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'yan', name: '宴', range: '舞萌DX 2024', songs: 131, charts: 524, scope: 'BASIC～MASTER', group: '双・宴', types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'jing', name: '镜', range: '舞萌DX 2025', songs: 152, charts: 608, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''},
    {id: 'cai', name: '彩', range: '舞萌DX 2026', songs: 81, charts: 324, scope: 'BASIC～MASTER', group: null, types: ['ji', 'jiang', 'shen', 'wuwu'], note: ''}
  ];
  const defaultVersionId = 'tao';
  const defaultPlateId = 'jiang';
  const CROP = {x: 398, y: 0, w: 322, h: 116};

  const allPlates = [];
  versions.forEach(function (v, vIndex) {
    for (const tid of v.types) {
      const t = TYPES_BY_ID[tid];
      const title = tid === 'bazhe' ? '霸者' : v.name + t.zh;
      const name = title.replace('極', '极');
      const file = v.id === 'tao'
        ? 'assets/plates/tao-' + tid + '.webp'
        : 'assets/plates/v' + String(vIndex + 1).padStart(2, '0') + '-' + tid + '.webp';
      allPlates.push({
        id: tid, key: v.id + ':' + tid, versionId: v.id, versionName: v.name,
        versionRange: v.range, songs: v.songs, charts: v.charts, scope: v.scope, group: v.group,
        type: t.type, zh: t.zh, label: t.label, name: name, title: title,
        condition: t.condition, requirement: t.requirement,
        file: localImages[file], crop: CROP
      });
    }
  });
  /* Back-compat: ProfileStyle.plates is the default Tao (PiNK) set in the historical order. */
  const plates = allPlates.filter(p => p.versionId === defaultVersionId);

  function version(id) {
    return versions.find(v => v.id === id) || versions.find(v => v.id === defaultVersionId);
  }
  function type(id) {
    return TYPES_BY_ID[id] || TYPES_BY_ID[defaultPlateId];
  }
  function plate(id, versionId) {
    const v = version(versionId);
    let tid = id;
    if (!v.types.includes(tid)) tid = v.types.includes(defaultPlateId) ? defaultPlateId : v.types[0];
    return allPlates.find(p => p.versionId === v.id && p.id === tid) || plates.find(p => p.id === defaultPlateId);
  }
  function plateKey(id, versionId) {
    const item = plate(id, versionId);
    return item.key;
  }

  const platePromises = new Map();
  const plateImages = new Map();

  function plateImage(id, versionId) {
    return plateImages.get(plateKey(id, versionId)) || null;
  }

  function loadPlate(id, versionId) {
    const item = plate(id, versionId);
    if (plateImages.has(item.key)) return Promise.resolve(plateImages.get(item.key));
    if (platePromises.has(item.key)) return platePromises.get(item.key);
    const promise = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.alt = '';
      img.onload = async () => {
        try { await img.decode(); } catch (error) { /* decode is best effort once loaded */ }
        if (img.naturalWidth > 0) {
          plateImages.set(item.key, img);
          resolve(img);
        } else reject(new Error('empty plate image'));
      };
      img.onerror = () => reject(new Error('name plate image failed to load'));
      img.src = item.file;
    }).catch(error => {
      platePromises.delete(item.key);
      throw error;
    });
    platePromises.set(item.key, promise);
    return promise;
  }

  function preloadPlates() {
    return Promise.allSettled(plates.map(item => loadPlate(item.id, item.versionId)));
  }

  function preloadVersion(versionId) {
    const v = version(versionId);
    return Promise.allSettled(v.types.map(tid => loadPlate(tid, v.id)));
  }

  /* DX RATING badge (official rating-frame style): UI_CMN_DXRating_01..11 + UI_NUM_Drating_0..9.
   * Mirrors the default-theme mapping in Diving-Fish/nonebot-plugin-maimaidx core/image/best50.py:
   * <1000..<15000 -> 01..10, >=15000 -> 11; digits are always zero-padded to five cells. */
  const DX_RATING_THRESHOLDS = [[1000, '01'], [2000, '02'], [4000, '03'], [7000, '04'], [10000, '05'], [12000, '06'], [13000, '07'], [14000, '08'], [14500, '09'], [15000, '10']];
  function dxRating(total) {
    const value = Math.max(0, Math.min(99999, Math.round(Number(total) || 0)));
    let base = '11';
    for (const [limit, num] of DX_RATING_THRESHOLDS) { if (value < limit) { base = num; break; } }
    const digitValues = String(value).padStart(5, '0').slice(-5).split('');
    return {
      total: value, tier: Number(base),
      base: localImages['assets/rating/dx-base-' + base + '.png'],
      digits: digitValues.map(d => localImages['assets/rating/dx-digit-' + d + '.png']),
      digitValues
    };
  }

  root.ProfileStyle = {
    tiers, frameFor, gradient, versions, types, plates, allPlates, dxRating,
    defaultVersionId, defaultPlateId, version, type, plate, plateKey,
    plateImage, loadPlate, preloadPlates, preloadVersion, CROP
  };
})(globalThis);
