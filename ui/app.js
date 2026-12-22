(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cn, text) => {
    const node = document.createElement(tag);
    if (cn) node.className = cn;
    if (text !== undefined && text !== null && text !== '') node.textContent = String(text);
    return node;
  };
  const msg = text => el('p', '', text);
  const {readFile, selectRange, normalizeRange, rangeMeta, rangePresets, labels} = Best50;
  const PS = window.ProfileStyle;
  const {songId} = Jackets;
  const PREFETCH_LIMIT = 160;
  const IMAGE_TIMEOUT = 7000;
  const art = ['albums-a', 'albums-b'].map(name => {
    const img = new Image();
    img.alt = '';
    img.src = localImages['assets/' + name + '.webp'];
    return img;
  });
  const state = {
    mode: 'b50',
    b50: null,
    name: '',
    portrait: null,
    plateId: PS.defaultPlateId,
    plateVersionId: PS.defaultVersionId,
    plateApplied: null,
    avatarSrc: ($('avatar') && $('avatar').getAttribute('src')) || 'assets/default-avatar.webp',
    autoArt: true,
    coverStore: new Map(),
    inflight: new Map(),
    failed: new Map(),
    rangeCommitted: null,
    rangePending: null,
    preferredRange: {min: 14.0, max: 14.5},
    parsing: false,
    exporting: false,
    exportSeq: 0,
    rangeSeq: 0,
    importSeq: 0,
    localSeq: 0,
    manualSeq: 0,
    importCtx: null,
    prefetchJob: null,
    localJob: null,
    rangeJob: null,
    activeJobs: new Set(),
    events: [],
    eventSeq: 0,
    idleWaiters: [],
    overlayCancel: null,
    previewURLs: [],
    lastExport: null
  };

  function emit(type, detail) {
    const event = {seq: ++state.eventSeq, type: type, at: Date.now()};
    if (detail) for (const key in detail) event[key] = detail[key];
    state.events.push(event);
    if (state.events.length > 300) state.events.splice(0, state.events.length - 300);
  }
  function isIdle() {
    if (state.activeJobs.size) return false;
    if (state.parsing || state.exporting) return false;
    if (state.rangePending && state.rangePending.loading) return false;
    if (state.inflight.size) return false;
    if (state.localJob) return false;
    return true;
  }
  function whenIdle() {
    if (isIdle()) return Promise.resolve();
    return new Promise(resolve => state.idleWaiters.push(resolve));
  }
  function settleIdle() {
    if (!state.idleWaiters.length || !isIdle()) return;
    const waiters = state.idleWaiters.splice(0);
    for (const resolve of waiters) resolve();
  }

  /* ---------- small helpers ---------- */
  function toast(text) {
    const box = $('toast');
    box.textContent = text;
    box.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { box.hidden = true; }, 3600);
  }
  function normalizeText(value) {
    return String(value == null ? '' : value).normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  }
  function songLabel(row) {
    const sid = songId(row);
    if (sid) return 'ID' + sid;
    const raw = String(row.chart_id || '');
    const match = /^music-(\d+)$/.exec(raw);
    if (match) return 'ID' + match[1];
    return raw ? raw.slice(0, 14) : '';
  }
  function dxText(row) {
    if (row.dx_score == null) return '—';
    return String(row.dx_score) + (row.totalNotes != null ? ' / ' + (row.totalNotes * 3) : '');
  }
  function stars(row) {
    if (!row.totalNotes || !row.dx_score) return 0;
    return [85, 90, 93, 95, 97].filter(n => row.dx_score * 100 >= n * row.totalNotes * 3).length;
  }
  function rangeText(min, max) {
    return '定数 ' + Number(min).toFixed(1) + (Math.abs(Number(min) - Number(max)) < 1e-9 ? '' : ' – ' + Number(max).toFixed(1));
  }
  function action(label, fn, primary) {
    const button = el('button', primary ? 'btn primary' : 'btn', label);
    button.type = 'button';
    button.onclick = fn;
    return button;
  }
  function actions() {
    const box = el('div', 'actions');
    for (let i = 0; i < arguments.length; i++) if (arguments[i]) box.append(arguments[i]);
    return box;
  }
  function h3(text) { return el('h3', '', text); }
  function link(text, href) {
    const a = el('a', '', text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.color = '#6d45e8';
    a.style.wordBreak = 'break-all';
    return a;
  }
  const combos = Best50.comboModes;
  function activeBoard(mode = state.mode) {
    return state.b50?.comboBoards?.[mode] || state.b50;
  }
  function boardLabel(mode = state.mode) { return combos[mode]?.label || 'B50'; }
  function frameOf() { return PS.frameFor(state.b50 ? activeBoard().total : 0); }
  function plateInfo() { return PS.plate(state.plateId, state.plateVersionId); }

  /* ---------- modal ---------- */
  function revokePreviews() {
    for (const url of state.previewURLs) {
      try { URL.revokeObjectURL(url); } catch (error) {}
    }
    state.previewURLs = [];
  }
  function openModal(title, nodes, options) {
    const dialog = $('modal');
    $('dialogTitle').textContent = title;
    dialog.classList.toggle('wide', !!(options && options.wide));
    $('content').replaceChildren.apply($('content'), nodes);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function closeModal() {
    const dialog = $('modal');
    if (dialog.open) dialog.close();
  }
  function openErrorModal(title, text) {
    openModal(title, [
      msg(text),
      actions(
        action('重新选择', function () { closeModal(); $('file').click(); }, true),
        action('关闭', closeModal, false)
      )
    ]);
  }

  /* ---------- loading overlay ---------- */
  // Use the supplied GIF unchanged. Reduced motion uses the default frame.
  const mascot = $('loadMascot');
  function paintStillFrames() {
    if (!mascot.naturalWidth) return;
    for (const canvas of document.querySelectorAll('.mascot canvas')) {
      canvas.getContext('2d').drawImage(mascot, 0, 0);
    }
  }
  if (mascot.complete) paintStillFrames();
  else mascot.addEventListener('load', paintStillFrames, {once:true});

  function rangeMascot() {
    const copy = mascot.parentElement.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelector('img').removeAttribute('id');
    if (mascot.naturalWidth) copy.querySelector('canvas').getContext('2d').drawImage(mascot, 0, 0);
    return copy;
  }

  function setLoadProgress(value) {
    const bar = $('loadingBar');
    const known = Number.isFinite(value);
    bar.hidden = !known;
    bar.value = known ? Math.min(1, Math.max(0, value)) : 0;
    $('loadPct').textContent = known ? Math.floor(bar.value * 100) + '%' : '♫';
  }
  function setOverlay(options) {
    const overlay = $('loading');
    overlay.hidden = false;
    document.body.classList.add('overlay-open');
    $('results').inert = true;
    $('loadingCard').classList.toggle('failed', !!options.failed);
    $('loadingTitle').textContent = options.title || '请稍候';
    $('loadingText').textContent = options.text || '';
    setLoadProgress(options.value);
    const fail = $('coverFailures');
    fail.hidden = !options.failed;
    fail.textContent = options.failText || '';
    const box = $('loadingActions');
    box.replaceChildren();
    const list = options.actions || [];
    for (const item of list) {
      const button = el('button', item.primary ? 'btn primary' : 'btn', item.label);
      button.type = 'button';
      if (item.id) button.id = item.id;
      button.onclick = item.onClick;
      box.append(button);
    }
    state.overlayCancel = options.cancel || null;
    if (list.length) { try { box.firstChild.focus({preventScroll: true}); } catch (error) {} }
  }
  function updateOverlay(options) {
    if ($('loading').hidden) return;
    if (options.title != null) $('loadingTitle').textContent = options.title;
    if (options.text != null) $('loadingText').textContent = options.text;
    if ('value' in options) setLoadProgress(options.value);
  }
  function closeOverlay() {
    $('loading').hidden = true;
    document.body.classList.remove('overlay-open');
    $('results').inert = false;
    $('loadingCard').classList.remove('failed');
    $('loadingActions').replaceChildren();
    $('coverFailures').hidden = true;
    $('coverFailures').textContent = '';
    state.overlayCancel = null;
  }
  function importLoadingActions() {
    return [
      {id: 'cancelImport', label: '取消加载', onClick: cancelImport},
      {id: 'swapFile', label: '换一个文件', onClick: function () { $('file').click(); }}
    ];
  }

  /* ---------- covers ---------- */
  function startJob() {
    const job = {cancelled: false, active: new Set(), failed: new Map()};
    state.activeJobs.add(job);
    return job;
  }
  function cancelJob(job) {
    if (!job) return;
    job.cancelled = true;
    for (const abort of Array.from(job.active)) {
      try { abort(); } catch (error) {}
    }
    job.active.clear();
    state.activeJobs.delete(job);
    settleIdle();
  }
  function finishJob(job) {
    if (!job) return;
    state.activeJobs.delete(job);
    settleIdle();
  }
  function loadImageElement(src, label, job) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      if (/^https?:/i.test(src)) img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.alt = '';
      let settled = false;
      let timer = 0;
      function cleanup() {
        if (timer) clearTimeout(timer);
        timer = 0;
        img.onload = null;
        img.onerror = null;
        if (job) job.active.delete(abort);
        settleIdle();
      }
      function abort() {
        if (settled) return;
        settled = true;
        cleanup();
        try { img.src = ''; } catch (error) {}
        reject(new Error('aborted'));
      }
      function done(error, result) {
        if (settled) return;
        settled = true;
        cleanup();
        if (error) reject(error); else resolve(result);
      }
      timer = setTimeout(abort, IMAGE_TIMEOUT);
      img.onload = function () {
        if (settled) return;
        const finish = function () {
          if (settled) return;
          if (img.naturalWidth > 0) done(null, {img: img, source: label});
          else done(new Error('empty image'));
        };
        if (typeof img.decode === 'function') img.decode().then(finish, () => done(new Error('decode failed')));
        else finish();
      };
      img.onerror = function () { done(new Error('image error')); };
      if (job) job.active.add(abort);
      img.src = src;
    });
  }
  function missingCovers(rows) {
    return rows.filter(row => {
      const img = state.coverStore.get(row.chart_id)?.img;
      return !img?.complete || !img.naturalWidth || !img.naturalHeight;
    });
  }
  function missingNames(rows) {
    return [...new Map(rows.map(row => [row.chart_id, row.title + ' (' + (songId(row) || row.chart_id) + ')'])).values()].join('、');
  }
  function storeCover(row, result) {
    if (!result || !result.img) return null;
    if (!state.coverStore.has(row.chart_id)) state.coverStore.set(row.chart_id, result);
    state.failed.delete(row.chart_id);
    return state.coverStore.get(row.chart_id);
  }
  function ensureCover(row, job) {
    if (state.coverStore.has(row.chart_id)) return Promise.resolve(state.coverStore.get(row.chart_id));
    if (state.inflight.has(row.chart_id)) {
      return state.inflight.get(row.chart_id).then(function (res) { return res || null; }, function () { return null; });
    }
    const run = (async function () {
      if (job && job.cancelled) return null;
      if (navigator.onLine === false) return null;
      const urls = Jackets.urls(row) || [];
      for (const pair of urls) {
        if (job && job.cancelled) return null;
        try {
          const res = await loadImageElement(pair[1], pair[0], job);
          return storeCover(row, res);
        } catch (error) {
          if (job && job.cancelled) return null;
        }
      }
      return null;
    })();
    state.inflight.set(row.chart_id, run);
    return run.then(function (res) { return res || null; }, function () { return null; }).finally(function () {
      if (state.inflight.get(row.chart_id) === run) state.inflight.delete(row.chart_id);
      settleIdle();
    });
  }
  function loadRows(rows, job, onProgress) {
    const queue = rows.filter(function (row) { return !state.coverStore.has(row.chart_id); });
    const cached = rows.length - queue.length;
    let done = cached;
    function report() {
      if (onProgress) onProgress(done, rows.length, job.failed.size, cached);
    }
    const workers = [];
    const count = Math.min(8, Math.max(1, queue.length));
    async function worker() {
      while (queue.length && !job.cancelled) {
        const row = queue.shift();
        let cover = null;
        try { cover = await ensureCover(row, job); } catch (error) { cover = null; }
        if (job.cancelled) return;
        if (cover) {
          job.failed.delete(row.chart_id);
          state.failed.delete(row.chart_id);
        } else {
          job.failed.set(row.chart_id, row);
          state.failed.set(row.chart_id, row);
          emit('cover-failed', {chart_id: row.chart_id, title: row.title});
        }
        done++;
        report();
      }
    }
    for (let i = 0; i < count; i++) workers.push(worker());
    report();
    return Promise.all(workers).then(function () {
      return {done: done, total: rows.length, failed: job.failed.size};
    });
  }
  function stopPrefetch() {
    if (state.prefetchJob) { cancelJob(state.prefetchJob); state.prefetchJob = null; }
  }
  function startPrefetch() {
    stopPrefetch();
    if (!state.autoArt || !state.b50 || navigator.onLine === false) return;
    const priority = Object.values(state.b50.comboBoards).flatMap(board => board.charts);
    const others = state.b50.allCharts.slice().sort(function (a, b) {
      return (b.constant - a.constant) || (b.rating - a.rating);
    });
    const ranked = [...new Map([...priority, ...others].map(row => [row.chart_id, row])).values()].slice(0, PREFETCH_LIMIT);
    if (!ranked.length) return;
    if (ranked.every(function (row) { return state.coverStore.has(row.chart_id); })) return;
    const job = startJob();
    state.prefetchJob = job;
    emit('covers-start', {kind: 'prefetch', total: ranked.length});
    updateArtStatus(); updateCoverStatus();
    loadRows(ranked, job, function () {
      if (state.prefetchJob === job) { updateArtStatus(); updateCoverStatus(); }
    }).then(function () {
      if (state.prefetchJob !== job) return;
      finishJob(job);
      state.prefetchJob = null;
      const failed = ranked.filter(function (row) { return !state.coverStore.has(row.chart_id); }).length;
      emit('covers-done', {kind: 'prefetch', total: ranked.length, failed: failed});
      updateArtStatus(); updateCoverStatus(); settleIdle();
    }, function () {
      if (state.prefetchJob === job) { finishJob(job); state.prefetchJob = null; updateArtStatus(); settleIdle(); }
    });
  }

  /* ---------- import flow ---------- */
  function abortPendingWork() {
    if (state.importCtx && state.importCtx.job) cancelJob(state.importCtx.job);
    state.importCtx = null;
    if (state.localJob) { cancelJob(state.localJob); state.localJob = null; }
    if (state.rangePending && state.rangePending.job) cancelJob(state.rangePending.job);
    state.rangePending = null;
    state.rangeJob = null;
    stopPrefetch();
    closeOverlay();
  }
  function cancelImport() {
    state.importSeq++;
    if (state.importCtx && state.importCtx.job) cancelJob(state.importCtx.job);
    state.importCtx = null;
    state.parsing = false;
    closeOverlay();
    emit('import-cancelled', {});
    updateAll();
    toast(state.b50 ? '已取消导入，保留原榜单' : '已取消导入');
    settleIdle();
  }
  async function handleFile(file) {
    if (!file || state.exporting) return;
    const superseded = !!(state.importCtx || state.parsing || state.localJob);
    const token = ++state.importSeq;
    abortPendingWork();
    state.failed.clear();
    state.parsing = true;
    emit('import-start', {name: file.name || '成绩文件', size: file.size || 0});
    if (superseded) emit('import-superseded', {});
    setOverlay({
      title: '正在读取成绩…',
      text: '文件：' + (file.name || '成绩文件') + '（只在电脑上解析，不会上传）',
      value: null,
      actions: importLoadingActions(),
      cancel: cancelImport
    });
    updateControls();
    try {
      const data = await readFile(file);
      if (token !== state.importSeq) return;
      // Decode bundled jackets while the import overlay is still visible.
      const bundled = new Map();
      for (const row of data.allCharts) {
        const img = jacketFiles[Jackets.dxId(row)];
        if (img && !state.coverStore.has(row.chart_id)) bundled.set(row.chart_id, img);
      }
      const initialBoard = {rows:data.charts};
      if (bundled.size) showImportProgress(initialBoard);
      await Promise.all(Array.from(bundled, async ([id, src]) => {
        try {
          const result = await loadImageElement(src, '内置曲绘');
          if (state.importSeq === token) {
            state.coverStore.set(id, result);
            showImportProgress(initialBoard);
          }
        } catch (_) { /* A damaged image must not block scores. */ }
      }));
      if (token !== state.importSeq) return;
      state.parsing = false;
      if (!dxAssetCache.length) preloadDxRating();
      PS.loadPlate(state.plateId, state.plateVersionId).catch(function () {});
      state.importCtx = {token: token, phase: 'loading', data: data, rows: data.charts.slice(), job: null, failed: []};
      await runImportCovers(state.importCtx);
    } catch (error) {
      if (token !== state.importSeq) return;
      state.parsing = false;
      state.importCtx = null;
      closeOverlay();
      emit('import-error', {message: String((error && error.message) || error)});
      updateAll();
      openErrorModal('读取失败', (error && error.message) || '无法读取该文件。');
      settleIdle();
    }
  }
  function openImportLoadingOverlay() {
    setOverlay({
      title: '正在加载曲绘',
      text: '正在准备曲绘…',
      value: 0,
      actions: importLoadingActions(),
      cancel: cancelImport
    });
  }
  function showImportProgress(ctx) {
    const rows = ctx.rows;
    const job = ctx.job;
    const matched = rows.filter(function (row) { return state.coverStore.has(row.chart_id); }).length;
    const failedRows = job ? rows.filter(function (row) { return job.failed.has(row.chart_id); }) : [];
    const failedIds = new Set(failedRows.map(function (row) { return row.chart_id; }));
    updateOverlay({
      title: '正在加载曲绘',
      text: '已匹配 ' + matched + ' / ' + rows.length + ' 首' + (failedIds.size ? ' · 失败 ' + failedIds.size + ' 首' : ''),
      value: rows.length ? matched / rows.length : 1
    });
    updateArtStatus(); updateControls(); updateCoverStatus();
  }
  function showImportFailure(ctx) {
    if (ctx !== state.importCtx) return;
    const missing = missingCovers(ctx.rows);
    if (!missing.length) { finishImportCommit(ctx); return; }
    ctx.phase = 'failed';
    const matched = ctx.rows.length - missing.length;
    const reason = navigator.onLine === false ? '当前离线。' : (!state.autoArt ? '自动获取已关闭。' : '');
    setOverlay({
      title: '曲绘未加载齐全',
      text: reason + '已加载 ' + matched + ' / ' + ctx.rows.length + ' 张。补齐后将自动显示整榜。可按下方编号命名本地图片。',
      value: matched / ctx.rows.length,
      failed: true,
      failText: missingNames(missing),
      actions: [
        {id: 'retryCovers', label: '联网重试', primary: true, onClick: () => runImportCovers(ctx, true)},
        {id: 'chooseMissing', label: '选择本地曲绘', onClick: () => $('localArt').click()},
        ...importLoadingActions()
      ],
      cancel: cancelImport
    });
    emit('import-failed', {failed: missing.length, total: ctx.rows.length});
    updateControls();
  }
  // Import and mode changes share a single commit point. No partial board can be published.
  async function runImportCovers(ctx, manual = false) {
    if (state.importCtx !== ctx || ctx.token !== state.importSeq || ctx.job) return;
    const rows = missingCovers(ctx.rows);
    if (!rows.length) { finishImportCommit(ctx); return; }
    if ((!manual && !state.autoArt) || navigator.onLine === false) { showImportFailure(ctx); return; }
    ctx.phase = 'loading';
    stopPrefetch();
    const job = startJob();
    ctx.job = job;
    openImportLoadingOverlay();
    updateControls();
    emit('covers-start', {kind: 'import', total: ctx.rows.length});
    await loadRows(rows, job, () => {
      if (state.importCtx === ctx && ctx.job === job) showImportProgress(ctx);
    });
    finishJob(job);
    if (state.importCtx !== ctx || ctx.token !== state.importSeq || job.cancelled) return;
    ctx.job = null;
    emit('covers-done', {kind:'import', total:ctx.rows.length, failed:missingCovers(ctx.rows).length});
    finishImportCommit(ctx);
  }
  function finishImportCommit(ctx) {
    if (state.importCtx !== ctx || ctx.token !== state.importSeq) return;
    if (missingCovers(ctx.rows).length) { showImportFailure(ctx); return; }
    state.importCtx = null;
    state.parsing = false;
    closeOverlay();
    if (ctx.next) {
      setMode(ctx.next);
      return;
    }
    const data = ctx.data;
    state.failed.clear();
    commitBoard(data);
    const matched = data.charts.length;
    emit('import-commit', {total: data.total, charts: matched, matched, placeholders: 0, sample: false});
    toast('已读取 ' + data.eligible + ' 张有效谱面，计入 ' + matched + ' 张，曲绘 ' + matched + '/' + matched);
    startPrefetch();
    updateAll();
  }

  /* ---------- range flow ---------- */
  function buildPresets() {
    const box = $('rangePresets');
    box.replaceChildren();
    rangePresets.forEach(function (preset) {
      const button = el('button', 'preset', preset.label);
      button.type = 'button';
      button.dataset.rangePreset = String(preset.label).replace(/^Lv/, '');
      button.dataset.min = String(preset.min);
      button.dataset.max = String(preset.max);
      button.onclick = function () {
        $('rangeError').textContent = '';
        syncRangeInputs(preset.min, preset.max);
        queryRange(preset.min, preset.max);
      };
      box.append(button);
    });
  }
  function renderPresets() {
    const box = $('rangePresets');
    for (const button of box.children) {
      const active = Math.abs(Number(button.dataset.min) - state.preferredRange.min) < 1e-9 && Math.abs(Number(button.dataset.max) - state.preferredRange.max) < 1e-9;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }
  function syncRangeInputs(min, max) {
    const a = Number(min), b = Number(max);
    if (Number.isFinite(a)) $('rangeMin').value = a.toFixed(1);
    if (Number.isFinite(b)) $('rangeMax').value = b.toFixed(1);
  }
  function submitRange() {
    const err = $('rangeError');
    const rawMin = $('rangeMin').value.trim();
    const rawMax = $('rangeMax').value.trim();
    if (rawMin === '' || rawMax === '' || !Number.isFinite(Number(rawMin)) || !Number.isFinite(Number(rawMax))) {
      err.textContent = '请输入 0.0–15.0 的有效定数（精确到 0.1）。';
      return;
    }
    const a = Number(rawMin), b = Number(rawMax);
    if (a < 0 || a > 15 || b < 0 || b > 15) {
      err.textContent = '定数范围需在 0.0–15.0 之间。';
      return;
    }
    err.textContent = '';
    const norm = normalizeRange(a, b);
    if (!norm) { err.textContent = '请输入有效的定数范围。'; return; }
    if (Math.abs(norm.min - a) > 1e-9 || Math.abs(norm.max - b) > 1e-9) {
      syncRangeInputs(norm.min, norm.max);
      if (a > b) toast('已自动交换最小与最大定数');
    }
    queryRange(norm.min, norm.max);
  }
  function renderGrades(range) {
    const box = $('rangeGrades');
    box.replaceChildren();
    for (const grade of Best50.RANGE_GRADES) {
      const item = el('div', 'gradeStat');
      item.dataset.grade = grade.key;
      item.append(el('span', 'gName', grade.label));
      const count = el('span', 'gCount');
      if (range) {
        const hit = range.grades.find(function (item2) { return item2.key === grade.key; });
        const n = hit ? hit.count : 0;
        const total = hit ? hit.total : range.available;
        count.append(document.createTextNode(String(n)));
        count.append(el('small', '', ' / ' + total));
      } else {
        count.textContent = '—';
      }
      item.append(count);
      item.title = grade.label + (grade.key === 'clear' ? '：达成率 ≥80% 的已游玩谱面 / 区间可用谱面' : '：达成率 ≥' + grade.threshold + '% / 区间可用谱面');
      box.append(item);
    }
  }
  function renderRangeSummary() {
    const committed = state.rangeCommitted;
    const pending = state.rangePending;
    if (!committed && !pending) {
      const meta = rangeMeta(state.preferredRange.min, state.preferredRange.max);
      $('rangeTitle').textContent = meta.title;
      $('rangeSub').textContent = rangeText(state.preferredRange.min, state.preferredRange.max);
      $('rangeStatsTitle').textContent = meta.statsTitle;
      $('rangeDenom').textContent = '尚未查询';
      renderGrades(null);
      return;
    }
    if (pending) {
      $('rangeTitle').textContent = pending.range.title;
      $('rangeSub').textContent = rangeText(pending.range.min, pending.range.max);
      $('rangeStatsTitle').textContent = pending.range.statsTitle;
      $('rangeDenom').textContent = pending.range.played + ' 张已游玩 / ' + pending.range.available + ' 张可用 · ' + (pending.loading ? '曲绘加载中…' : '曲绘加载失败，待确认');
      renderGrades(null);
      return;
    }
    const show = committed || pending.range;
    $('rangeTitle').textContent = show.title;
    $('rangeSub').textContent = rangeText(show.min, show.max);
    $('rangeStatsTitle').textContent = show.statsTitle;
    $('rangeDenom').textContent = '已游玩 ' + show.played + ' / 可用谱面 ' + show.available;
    renderGrades(show);
  }
  function revealRangeNotice() {
    const notice = $('rangeNotice');
    if (!notice || notice.hidden) return;
    const rect = notice.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    if (!vh) return;
    if (rect.bottom > vh || rect.top < 0) {
      try { notice.scrollIntoView({block: 'nearest', behavior: 'auto'}); }
      catch (error) { try { notice.scrollIntoView(); } catch (error2) {} }
    }
  }
  function updateRangeNotice() {
    const notice = $('rangeNotice');
    const pending = state.rangePending;
    if (state.mode !== 'range' || !pending) {
      notice.hidden = true;
      notice.replaceChildren();
      return;
    }
    notice.hidden = false;
    if (!pending.loading) notice.replaceChildren();
    const rows = pending.range.charts;
    const matched = rows.filter(function (row) { return state.coverStore.has(row.chart_id); }).length;
    if (pending.loading) {
      notice.className = 'rangeNotice';
      const text = $('rangeNoticeText') || el('span', 'noticeText');
      text.id = 'rangeNoticeText';
      const failed = pending.job ? pending.job.failed.size : 0;
      text.textContent = '正在加载 ' + pending.range.title + ' 的曲绘：已匹配 ' + matched + ' / ' + rows.length + ' 首' + (failed ? ' · 失败 ' + failed + ' 首重试中' : '') + '…';
      if (text.isConnected) {
        notice.querySelector('progress').value = matched;
        return;
      }
      const bar = el('progress', 'progress');
      bar.max = Math.max(1, rows.length);
      bar.value = matched;
      bar.setAttribute('aria-label', '曲绘加载进度');
      const box = el('div', 'noticeActions');
      const cancel = el('button', 'btn small', '取消加载');
      cancel.type = 'button';
      cancel.id = 'rangeCancel';
      cancel.onclick = cancelRangePending;
      box.append(cancel);
      notice.replaceChildren(rangeMascot(), text, bar, box);
    } else {
      notice.className = 'rangeNotice failed';
      const failedRows = missingCovers(rows);
      const text = el('span', 'noticeText');
      text.id = 'rangeFailures';
      text.textContent = '还差 ' + failedRows.length + ' 张曲绘，补齐后显示该区间。' + missingNames(failedRows);
      const box = el('div', 'noticeActions');
      const retry = el('button', 'btn small primary', '重试失败项');
      retry.type = 'button';
      retry.id = 'rangeRetryCovers';
      retry.onclick = retryRangeCovers;
      const use = action('选择本地曲绘', () => $('localArt').click(), false);
      use.id = 'rangeLocalCovers';
      const cancel = el('button', 'btn small', '取消');
      cancel.type = 'button';
      cancel.id = 'rangeCancel';
      cancel.onclick = cancelRangePending;
      box.append(retry, use, cancel);
      notice.append(text, box);
    }
  }
  function commitRange(range, pending) {
    if ((pending && state.rangePending !== pending) || missingCovers(range.charts).length) return;
    state.rangePending = null;
    state.rangeJob = null;
    state.rangeCommitted = range;
    emit('range-commit', {min: range.min, max: range.max, played: range.played, available: range.available, charts: range.charts.length, empty: range.empty});
    renderRangeSummary();
    updateRangeNotice();
    updateAll();
    settleIdle();
  }
  function startRangeJob(pending, rowsToLoad) {
    const allRows = pending.range.charts;
    const token = pending.token;
    const job = startJob();
    pending.job = job;
    pending.loading = true;
    pending.failedRows = [];
    state.rangeJob = job;
    emit('covers-start', {kind: 'range', total: allRows.length});
    if (state.mode === 'range') render();
    renderRangeSummary();
    updateRangeNotice();
    updateArtStatus();
    updateControls();
    updateCoverStatus();
    const onProgress = function () {
      if (state.rangePending !== pending || pending.job !== job) return;
      updateRangeNotice();
      updateArtStatus();
      updateCoverStatus();
    };
    onProgress();
    requestAnimationFrame(revealRangeNotice);
    loadRows(rowsToLoad, job, onProgress).then(function () {
      if (state.rangePending !== pending || pending.token !== token || pending.job !== job) { finishJob(job); return; }
      finishJob(job);
      if (job.cancelled) return;
      const failedRows = allRows.filter(function (row) { return !state.coverStore.has(row.chart_id); });
      pending.job = null;
      emit('covers-done', {kind: 'range', total: allRows.length, failed: failedRows.length});
      if (failedRows.length) {
        pending.loading = false;
        pending.failedRows = failedRows;
        state.rangeJob = null;
        emit('range-failed', {min: pending.range.min, max: pending.range.max, failed: failedRows.length});
        renderRangeSummary();
        if (state.mode === 'range') render();
        updateRangeNotice();
        updateArtStatus();
        updateControls();
        updateCoverStatus();
        requestAnimationFrame(revealRangeNotice);
        settleIdle();
        return;
      }
      commitRange(pending.range, pending);
    }, function () {
      if (state.rangePending === pending && pending.job === job) {
        finishJob(job);
        pending.job = null;
        pending.loading = false;
        state.rangeJob = null;
        updateRangeNotice(); renderRangeSummary(); updateAll(); settleIdle();
      }
    });
  }
  function queryRange(min, max) {
    if (!state.b50) return;
    let range;
    try {
      range = selectRange(state.b50, min, max);
    } catch (error) {
      $('rangeError').textContent = (error && error.message) || '定数范围无效。';
      return;
    }
    state.preferredRange = {min: range.min, max: range.max};
    syncRangeInputs(range.min, range.max);
    renderPresets();
    const token = ++state.rangeSeq;
    if (state.rangePending && state.rangePending.job) cancelJob(state.rangePending.job);
    state.rangePending = null;
    state.rangeJob = null;
    state.failed.clear();
    emit('range-query', {min: range.min, max: range.max, played: range.played, available: range.available, empty: range.empty});
    if (range.empty) { commitRange(range); return; }

    const missing = range.charts.filter(function (row) { return !state.coverStore.has(row.chart_id); });
    if (!missing.length) { commitRange(range); return; }
    const pending = {range: range, token: token, job: null, loading: true, failedRows: []};
    state.rangePending = pending;
    if (!state.autoArt || navigator.onLine === false) {
      pending.loading = false;
      pending.failedRows = missing;
      updateAll();
      return;
    }
    startRangeJob(pending, missing);
  }
  function cancelRangePending() {
    const pending = state.rangePending;
    if (pending && pending.job) cancelJob(pending.job);
    state.rangePending = null;
    state.rangeJob = null;
    updateAll();
    emit('range-cancelled', {});
  }
  function retryRangeCovers() {
    const pending = state.rangePending;
    if (!pending || pending.loading) return;
    const failedRows = pending.range.charts.filter(function (row) { return !state.coverStore.has(row.chart_id); });
    if (!failedRows.length) { commitRange(pending.range, pending); return; }
    startRangeJob(pending, failedRows);
  }
  function setMode(next) {
    if (!state.b50 || state.mode === next || state.importCtx || state.exporting || state.localJob) return;
    if (next !== 'range' && next !== 'b50' && !combos[next]) return;
    if (next !== 'range' && missingCovers(activeBoard(next).charts).length) {
      state.importCtx = {token: ++state.importSeq, next, rows: activeBoard(next).charts, phase:'loading', job:null};
      runImportCovers(state.importCtx);
      return;
    }
    state.mode = next;
    $('query').value = '';
    $('difficulty').value = '';
    $('sortby').value = 'rating';
    $('rangeError').textContent = '';
    emit('mode-change', {mode: next});
    if (next === 'range') {
      renderMode();
      const pref = state.preferredRange;
      const committed = state.rangeCommitted;
      const pending = state.rangePending;
      const samePending = !!(pending && pending.range.min === pref.min && pending.range.max === pref.max);
      const sameCommitted = !!(committed && committed.min === pref.min && committed.max === pref.max);
      if (samePending || sameCommitted) updateAll();
      else queryRange(pref.min, pref.max);
      if (state.rangePending) requestAnimationFrame(revealRangeNotice);
    } else {
      renderMode();
    }
  }

  /* ---------- render board ---------- */
  function coverNode(row) {
    const tile = el('span', 'cover');
    const img = state.coverStore.get(row.chart_id).img.cloneNode(false);
    img.alt = '';
    img.decoding = 'sync';
    img.loading = 'eager';
    tile.append(img);
    if (row.type) tile.append(el('i', 'typeTag ' + String(row.type).toLowerCase(), row.type));
    return tile;
  }
  function card(row) {
    const c = el('button', 'card ' + row.difficulty);
    c.type = 'button';
    c.dataset.rank = String(row.rank);
    c.dataset.chartId = String(row.chart_id || '');
    c.setAttribute('aria-label', '第 ' + row.rank + ' 名，' + row.title + '，' + labels[row.difficulty] + '，达成率 ' + row.achievement.toFixed(4) + '%，定数 ' + row.constant.toFixed(1) + '，单曲 Rating ' + row.rating);
    const top = el('span', 'cardTop');
    top.append(coverNode(row));
    const main = el('span', 'cardMain');
    const meta = el('span', 'meta');
    const idLabel = songLabel(row);
    const sid = el('span', 'sid', idLabel);
    if (!idLabel) sid.hidden = true;
    meta.append(sid, el('span', 'diff', labels[row.difficulty]));
    const title = el('span', 'title', row.title);
    const dxrow = el('span', 'dxrow');
    const dx = el('span', 'dx');
    if (row.dx_score != null) {
      dx.append(el('span', '', String(row.dx_score)));
      if (row.totalNotes != null) dx.append(el('small', '', ' / ' + (row.totalNotes * 3)));
    } else {
      dx.textContent = '—';
    }
    const starCount = stars(row);
    const star = el('span', 'stars' + (starCount >= 3 ? ' hot' : ''), '✦'.repeat(starCount));
    if (starCount) star.setAttribute('aria-label', 'DX 星级 ' + starCount + ' / 5');
    else star.setAttribute('aria-hidden', 'true');
    dxrow.append(dx, star);
    const achrow = el('span', 'achrow');
    const ach = el('span', 'ach');
    ach.append(el('span', '', row.achievement.toFixed(4)), el('small', '', '%'));
    achrow.append(ach, el('span', 'rank', '#' + row.rank));
    main.append(meta, title, dxrow, achrow);
    top.append(main);
    const bottom = el('span', 'cardBottom');
    const constant = el('span', 'const');
    constant.append(document.createTextNode(row.constant.toFixed(1) + ' '));
    constant.append(el('i', '', '→'));
    constant.append(el('b', '', ' ' + row.rating));
    bottom.append(constant);
    if (row.marks && row.marks.length) {
      const marks = el('span', row.marks.length > 1 ? 'marks multiple' : 'marks');
      for (const mark of row.marks.slice(0, 4)) {
        const badge = el('span', 'mark', mark);
        badge.dataset.combo = mark;
        marks.append(badge);
      }
      bottom.append(marks);
    }
    const grade = el('b', 'grade' + (row.grade === 'SSS+' ? ' plus' : ''), row.grade);
    grade.dataset.grade = row.grade;
    bottom.append(grade);
    c.append(top, bottom);
    c.onclick = function () { detail(row); };
    return c;
  }
  function filterRows(rows) {
    const key = normalizeText($('query').value);
    const diff = $('difficulty').value;
    let list = rows;
    if (diff) list = list.filter(function (row) { return row.difficulty === diff; });
    if (key) {
      list = list.filter(function (row) {
        const fields = [row.title, row.artist, songLabel(row), row.chart_id, songId(row) == null ? '' : String(songId(row))];
        return fields.some(function (value) { return normalizeText(value).indexOf(key) !== -1; }) ||
          !!window.songSearch?.match(window.songSearch.index(row.title,songId(row)),key,Best50.labels[row.difficulty]);
      });
    }
    return list;
  }
  function setEmptyAction(item) {
    const button = $('emptyBtn');
    if (!item) {
      button.hidden = true;
      button.onclick = null;
      return;
    }
    button.hidden = false;
    button.textContent = item.label;
    button.onclick = item.fn;
  }
  function render() {
    const rangeMode = state.mode === 'range';
    const empty = $('empty');
    let rows = [];
    if (!rangeMode) {
      const all = state.b50 ? activeBoard().charts : [];
      rows = filterRows(all);
      const sort = $('sortby').value;
      if (sort !== 'rating') {
        rows = rows.slice().sort(function (a, b) {
          const av = Number(a[sort] == null ? -1 : a[sort]);
          const bv = Number(b[sort] == null ? -1 : b[sort]);
          return (bv - av) || (a.rank - b.rank);
        });
      }
      $('listCount').textContent = rows.length === all.length ? (all.length + ' 首') : ('显示 ' + rows.length + ' / ' + all.length + ' 首');
      if (!all.length && combos[state.mode]) {
        $('emptyText').textContent = state.b50.hasComboData
          ? '还没有达到 ' + combos[state.mode].includes.split('、')[0] + ' 的谱面。'
          : '文件缺少连击标记或完整判定，无法生成 ' + boardLabel() + '。';
        setEmptyAction({label: '返回 B50', fn: () => setMode('b50')});
      } else if (!rows.length) {
        $('emptyText').textContent = '没有符合条件的曲目';
        setEmptyAction({label: '重置筛选', fn: function () { $('query').value = ''; $('difficulty').value = ''; $('sortby').value = 'rating'; render(); }});
      }
    } else {
      const committed = state.rangeCommitted;
      if (!committed || state.rangePending) {
        $('grid').replaceChildren();
        $('listCount').textContent = '—';
        empty.hidden = false;
        const pending = state.rangePending;
        if (pending) {
          $('emptyText').textContent = pending.loading ? '正在加载该区间的曲绘…' : '曲绘尚未补齐，请重试或选择本地图片。';
          setEmptyAction(null);
        } else {
          $('emptyText').textContent = '选择定数范围并查询后显示成绩。';
          setEmptyAction({label: '查询当前区间', fn: function () { queryRange(state.preferredRange.min, state.preferredRange.max); }});
        }
        updateArtStatus(); updateControls(); updateCoverStatus();
        return;
      }
      rows = filterRows(committed.charts);
      $('listCount').textContent = rows.length === committed.charts.length ? (committed.played + ' 首') : ('显示 ' + rows.length + ' / ' + committed.played + ' 首');
      if (!rows.length) {
        if (committed.empty) {
          $('emptyText').textContent = '该区间内还没有已游玩谱面' + (committed.available ? '（可用谱面 ' + committed.available + ' 首）' : '') + '。可以换一个定数范围看看。';
          setEmptyAction({label: '查看 Lv14', fn: function () { $('rangeError').textContent = ''; syncRangeInputs(14.0, 14.5); queryRange(14.0, 14.5); }});
        } else {
          $('emptyText').textContent = '当前搜索或难度筛选下没有曲目。';
          setEmptyAction({label: '清除筛选', fn: function () { $('query').value = ''; $('difficulty').value = ''; render(); }});
        }
      }
    }
    $('grid').replaceChildren.apply($('grid'), rows.map(card));
    $('grid').scrollLeft = 0;
    empty.hidden = rows.length > 0;
    updateArtStatus(); updateControls(); updateCoverStatus();
  }
  function detail(row) {
    const list = state.mode === 'range'
      ? (state.rangeCommitted ? state.rangeCommitted.charts : [])
      : (state.b50 ? activeBoard().charts : []);
    let index = -1;
    for (let i = 0; i < list.length; i++) {
      if (list[i].chart_id === row.chart_id && list[i].difficulty === row.difficulty) { index = i; break; }
    }
    const block = el('div', 'detail ' + row.difficulty);
    const line = el('div');
    line.append(el('span', 'dif', labels[row.difficulty] + '  ' + row.constant.toFixed(1)));
    line.append(el('div', 'percent', row.achievement.toFixed(4) + '%'));
    const grade = el('b', 'grade' + (row.grade === 'SSS+' ? ' plus' : ''), row.grade);
    grade.dataset.grade = row.grade;
    line.append(grade);
    block.append(coverNode(row), line);
    const stats = el('dl');
    const pairs = [
      ['单曲 Rating', row.comboLevel >= 3 ? row.rating + '（' + (row.rating - 1) + ' + 1）' : row.rating],
      ['曲目编号', songLabel(row) ? songLabel(row) + (row.type ? '  ' + row.type : '') : null],
      ['定数', row.constant.toFixed(1)],
      ['DX 分数', dxText(row)],
      ['DX 星级', row.totalNotes && row.dx_score != null ? stars(row) + ' 星' : null],
      ['完整游玩', row.plays != null ? row.plays + ' 次' : null],
      ['达成率', row.achievement.toFixed(4) + '%'],
      ['榜单排名', '#' + row.rank + (state.mode === 'range' ? '（区间内）' : '（' + boardLabel() + '）')]
    ];
    if (row.marks && row.marks.length) pairs.push(['成就标记', row.marks.join(' / ')]);
    for (const pair of pairs) {
      if (pair[1] != null) stats.append(el('dt', '', pair[0]), el('dd', '', String(pair[1])));
    }
    const entry = state.coverStore.get(row.chart_id);
    const coverBtn = action(entry ? ('曲绘来源 · ' + entry.source) : '曲绘设置', openCoverSettings, false);
    coverBtn.className = 'btn';
    coverBtn.style.width = '100%';
    coverBtn.style.marginTop = '12px';
    const nav = actions(
      action('上一首', function () { if (index > 0) detail(list[index - 1]); }, false),
      action('下一首', function () { if (index >= 0 && index < list.length - 1) detail(list[index + 1]); }, false)
    );
    nav.children[0].disabled = index <= 0;
    nav.children[1].disabled = index < 0 || index >= list.length - 1;
    const nodes = [];
    if (row.artist) nodes.push(msg(row.artist));
    nodes.push(block, stats, nav, coverBtn);
    openModal(row.title, nodes);
  }
  function updateProfile() {
    const frame = frameOf();
    const b = activeBoard();
    const isB50 = state.mode !== 'range';
    const oldRating = b ? (Number(b.oldRating) || 0) : 0;
    const latestRating = b ? (Number(b.latestRating) || 0) : 0;
    const frameEl = $('playerFrame');
    frameEl.dataset.frame = frame.key;
    frameEl.style.setProperty('--frame-grad', PS.gradient(frame.colors, '135deg'));
    frameEl.style.setProperty('--frame-glow', frame.glow);
    const name = state.name || 'PLAYER';
    $('player').textContent = name;
    $('avatar').src = state.portrait || state.avatarSrc;
    const totalValue = state.b50 ? activeBoard().total : 0;
    $('total').textContent = totalValue.toLocaleString('en-US');
    /* Official-style DX RATING frame: tier frame image + five digit glyphs; #total keeps the text for a11y/tests. */
    const dxBadge = PS.dxRating(totalValue);
    $('ratingPill').style.backgroundImage = 'url("' + dxBadge.base + '")';
    $('ratingPill').setAttribute('aria-label', 'DX RATING ' + dxBadge.total);
    $('ratingPill').dataset.tier = String(dxBadge.tier);
    const digitKey = dxBadge.digitValues.join('');
    if ($('ratingPill').dataset.digits !== digitKey) {
      $('ratingPill').dataset.digits = digitKey;
      $('dxDigits').innerHTML = dxBadge.digits.map(function (src, i) { return '<img class="dxDigit d' + i + '" src="' + src + '" alt="">'; }).join('');
    }
    $('oldRating').textContent = String(oldRating);
    $('latestRating').textContent = String(latestRating);
    /* Personal info: B50 shows BOTH the DX RATING frame (total) and Old/Latest (newest 15 / rest 35
     * of the B50 split, see scores.js); range mode keeps the DX RATING frame only (reference 01).
     * The frame label stays hidden in B50 (the frame itself is visible). */
    $('oldLatest').hidden = !isB50;
    $('ratingPill').hidden = false;
    $('frameLabel').hidden = isB50;
    $('oldLatest').title = isB50 ? ('Old: 过往版本 ' + (b ? b.oldCount : 0) + ' 首 / Latest: 最新版本 ' + (b ? b.latestCount : 0) + ' 首（' + (b && b.latestVersionName ? b.latestVersionName : '—') + '）；Old + Latest = 当前榜单总分') : '';
    $('frameLabel').textContent = frame.label + '框';
    const info = plateInfo();
    $('profile').setAttribute('aria-label', '编辑名片，' + name + '，姓名框 ' + info.name + '，' + frame.label + '框，RATING ' + totalValue + (isB50 ? '，Old ' + oldRating + ' / Latest ' + latestRating : ''));
    $('playerCard').dataset.plate = info.id;
    $('playerCard').dataset.oldRating = String(oldRating);
    $('playerCard').dataset.latestRating = String(latestRating);
    $('playerCard').dataset.latestVersion = b ? (b.latestVersionName || '') : '';
    $('playerCard').dataset.plateVersion = info.versionId;
    $('playerCard').dataset.plateName = info.name;
    $('plateFallback').textContent = info.name;
    const logo = $('plateLogo');
    logo.setAttribute('aria-label', '姓名框：' + info.name);
    if (state.plateApplied !== info.key) {
      state.plateApplied = info.key;
      logo.classList.remove('ready', 'failed');
      logo.style.removeProperty('--plate-url');
      PS.loadPlate(info.id, info.versionId).then(function () {
        if (state.plateId !== info.id || state.plateVersionId !== info.versionId) return;
        logo.style.setProperty('--plate-url', 'url("' + info.file + '")');
        logo.classList.add('ready');
        logo.classList.remove('failed');
      }).catch(function () {
        if (state.plateId === info.id && state.plateVersionId === info.versionId) { logo.classList.remove('ready'); logo.classList.add('failed'); }
      });
    }
  }
  function updateB50Summary() {
    const b = activeBoard();
    if (!b) return;
    $('b50Count').textContent = b.charts.length;
    $('b50Average').textContent = b.average.toFixed(4) + '%';
    $('b50Sss').textContent = b.sss;
    $('b50Foot').textContent = (combos[state.mode] ? boardLabel() + ' 计入 ' + combos[state.mode].includes + '。' : '') + '按单曲 Rating 取前 50 张，实际计入 ' + b.charts.length + ' 张。按版本划分，Latest 为最新的 ' + b.latestCount + ' 张，Old 为其余 ' + b.oldCount + ' 张。';
    const ignored = [];
    if (state.b50.excluded) ignored.push('特殊或自制谱 ' + state.b50.excluded + ' 条');
    if (state.b50.missing) ignored.push('缺少定数 ' + state.b50.missing + ' 条');
    if (state.b50.invalid) ignored.push('格式异常 ' + state.b50.invalid + ' 条');
    const notice = $('notice');
    if (ignored.length) {
      notice.hidden = false;
      notice.textContent = '已跳过' + ignored.join('、') + '；这些记录不计入各榜单与定数范围统计。';
    } else {
      notice.hidden = true;
      notice.textContent = '';
    }
  }
  function updateArtStatus() {
    const rangeMode = state.mode === 'range';
    let rows = [];
    if (rangeMode) {
      const pending = state.rangePending;
      const committed = state.rangeCommitted;
      rows = pending ? pending.range.charts : (committed ? committed.charts : []);
    } else if (state.b50) {
      rows = activeBoard().charts;
    }
    const total = rows.length;
    const matched = rows.filter(function (row) { return state.coverStore.has(row.chart_id); }).length;
    let loading = false;
    if (!rangeMode && state.importCtx && state.importCtx.phase === 'loading') loading = true;
    if (rangeMode && state.rangePending && state.rangePending.loading) loading = true;
    let text = '曲绘 ' + matched + '/' + total;
    if (loading) text = '曲绘加载中 ' + matched + '/' + total;
    else if (rangeMode && state.rangePending && state.rangePending.failedRows && state.rangePending.failedRows.length) text = '曲绘失败 ' + matched + '/' + total;
    const button = $('artControl');
    const label = button.querySelector('span');
    if (label) label.textContent = text;
    button.classList.toggle('active', matched > 0);
    button.classList.toggle('loading', loading);
    button.setAttribute('aria-label', '曲绘设置，当前' + text);
  }
  function updateCoverStatus() {
    const status = $('coverStatus');
    const metrics = $('coverMetrics');
    if (!status && !metrics) return;
    const rangeMode = state.mode === 'range';
    let target = [];
    let label = '';
    if (rangeMode) {
      const pending = state.rangePending;
      const committed = state.rangeCommitted;
      target = pending ? pending.range.charts : (committed ? committed.charts : []);
      label = pending ? pending.range.title : (committed ? committed.title : '尚未查询定数范围');
    } else if (state.b50) {
      target = activeBoard().charts;
      label = boardLabel();
    }
    const total = target.length;
    const matched = target.filter(function (row) { return state.coverStore.has(row.chart_id); }).length;
    const failed = target.filter(function (row) { return !state.coverStore.has(row.chart_id) && state.failed.has(row.chart_id); }).length;
    const unloaded = total - matched - failed;
    if (status) {
      let text = '';
      if (!total) text = '当前没有可显示的曲绘。';
      else text = label + '：已加载 ' + matched + ' / ' + total + ' 张' + (failed ? '，加载失败 ' + failed + ' 张' : '') + (unloaded ? '，尚未加载 ' + unloaded + ' 张' : '') + '。' + ((failed || unloaded) ? '补齐后显示榜单。' : '全部使用真实曲绘。');
      if (state.prefetchJob) text += ' 后台正在预载其他范围的曲绘。';
      status.textContent = text;
    }
    if (metrics) {
      metrics.replaceChildren();
      const chips = ['已加载 ' + matched + '/' + total, '失败 ' + failed, '尚未加载 ' + unloaded, '缓存 ' + state.coverStore.size + ' 张'];
      if (state.prefetchJob) chips.push('后台预载中');
      chips.push('姓名框 ' + plateInfo().name);
      chips.push(frameOf().label + '框');
      chips.push('自动获取 ' + (state.autoArt ? '开' : '关'));
      for (const chip of chips) metrics.append(el('span', 'coverMetric', chip));
    }
  }
  function updateControls() {
    const rangeMode = state.mode === 'range';
    const importing = !!(state.importCtx || state.parsing);
    const rangeNotReady = rangeMode && (!state.rangeCommitted || !!state.rangePending || state.rangeCommitted.empty);
    const localBusy = !!(state.localJob);
    const rows = rangeMode ? state.rangeCommitted?.charts : activeBoard()?.charts;
    const disabled = !rows?.length || state.exporting || importing || rangeNotReady || localBusy || missingCovers(rows).length > 0;
    const button = $('export');
    button.disabled = !!disabled;
    button.setAttribute('aria-disabled', String(!!disabled));
    button.title = rangeMode ? '导出当前区间全部已游玩谱面（不受搜索筛选影响）' : '导出完整 ' + boardLabel() + '（不受搜索筛选影响）';
    $('choose').disabled = !!state.exporting;
    settleIdle();
  }
  function updateAll() {
    if (!state.b50) { updateControls(); return; }
    updateProfile();
    updateB50Summary();
    renderRangeSummary();
    render();
    updateRangeNotice();
    updateArtStatus();
    updateCoverStatus();
    updateControls();
    settleIdle();
  }
  function renderMode() {
    const range = state.mode === 'range';
    document.body.dataset.mode = state.mode;
    document.querySelectorAll('.tabs .tab').forEach(tab => {
      const selected = tab.dataset.mode === state.mode;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
    });
    $('hero').dataset.mode = range ? 'range' : 'b50';
    $('b50Summary').hidden = range;
    $('rangeSummary').hidden = !range;
    $('rangePanel').hidden = !range;
    $('sortField').hidden = range;
    $('modeHint').textContent = range
      ? '从全部有效成绩筛选 · 默认按达成率降序、连续编号 · 包含区间两端 · 导出当前区间全部谱面'
      : (combos[state.mode]?.includes || '所有版本混排') + ' · 按单曲 Rating 排名';
    $('listHeading').hidden = !range;
    $('listHint').textContent = range ? '搜索与难度只影响浏览；导出为当前区间全部已游玩谱面' : '';
    renderPresets();
    updateAll();
  }
  function showResults(ready) {
    $('welcome').hidden = ready;
    for (const id of ['results', 'export', 'choose', 'clear']) $(id).hidden = !ready;
  }
  async function showSample() {
    if (state.parsing || state.b50 || state.importCtx) return;
    const token = ++state.importSeq;
    $('sampleButton').disabled = true;
    try {
      const data = Best50.pandoraSample();
      if (!dxAssetCache.length) preloadDxRating();
      const cover = await loadImageElement(jacketFiles['dsng_c7m3jy7qjk'], '内置示例曲绘');
      if (token !== state.importSeq) return;
      state.coverStore.set(data.charts[0].chart_id, cover);
      commitBoard(data);
    } catch (error) {
      if (token === state.importSeq) openErrorModal('无法打开示例', '示例曲绘未能载入，请重新打开查分器。');
    } finally {
      $('sampleButton').disabled = false;
    }
  }
  function commitBoard(data) {
    state.b50 = data;
    document.dispatchEvent(new CustomEvent('board-source',{detail:data.localSource?{
      ...data.localSource,cover:id=>state.coverStore.get(id)?.img?.src
    }:null}));
    $('sampleTag').hidden = !data.sample;
    state.mode = 'b50';
    state.rangeCommitted = null;
    state.rangePending = null;
    state.rangeJob = null;
    state.preferredRange = data.sample ? {min:15, max:15} : {min:14, max:14.5};
    state.failed.clear();
    $('query').value = '';
    $('difficulty').value = '';
    $('sortby').value = 'rating';
    $('rangeError').textContent = '';
    syncRangeInputs(state.preferredRange.min, state.preferredRange.max);
    renderPresets();
    emit('board-commit', {sample: !!data.sample, total: data.total, charts: data.charts.length, allCharts: data.allCharts.length, library: data.librarySize});
    renderMode();
    showResults(true);
    window.scrollTo(0, 0);
  }

  /* ---------- profile / settings / help ---------- */
  // One card per browser profile. Only the cropped PNG and display preferences
  // belong here, never a score file, song list or the original uploaded photo.
  const profileKey = 'astro-b50.profile.v1';
  const profileStore = {
    read() { return localStorage.getItem(profileKey); },
    write(value) {
      if (value === null) localStorage.removeItem(profileKey);
      else localStorage.setItem(profileKey, value);
    }
  };
  function restoreProfile(raw) {
    if (!raw || raw.length > 525000) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved.name !== 'string') return;
    state.name = saved.name.trim().slice(0, 16);
    const plate = PS.plate(saved.plateId, saved.plateVersionId);
    state.plateId = plate.id;
    state.plateVersionId = plate.versionId;
    // Only accept the 256 x 256 PNG format produced by the avatar editor.
    if (typeof saved.portrait === 'string' && saved.portrait.length <= 524288 &&
        /^data:image\/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEA[A-Za-z0-9+/]+={0,2}$/.test(saved.portrait)) {
      state.portrait = saved.portrait;
    }
  }
  async function persistProfile() {
    const {name, portrait, plateId, plateVersionId} = state;
    const reset = !name && !portrait && plateId === PS.defaultPlateId && plateVersionId === PS.defaultVersionId;
    await profileStore.write(reset ? null : JSON.stringify({name, portrait, plateId, plateVersionId}));
  }
  function openProfile() {
    let picture = state.portrait;
    let chosenVersion = state.plateVersionId;
    let chosenPlate = state.plateId;
    const frame = frameOf();
    const avatarPreview = el('img', 'avatarPreview');
    avatarPreview.alt = '头像预览';
    avatarPreview.src = picture || state.avatarSrc;
    const upload = el('input');
    upload.type = 'file';
    upload.accept = 'image/*';
    upload.hidden = true;
    const nameInput = el('input', 'editname');
    nameInput.id = 'nickname';
    nameInput.maxLength = 16;
    nameInput.value = state.name;
    nameInput.placeholder = 'PLAYER';
    nameInput.autocomplete = 'off';
    const error = el('p', 'note');
    error.style.color = '#c22a4a';
    error.hidden = true;
    let saveBtn = null;
    const versionLabel = el('label', 'fieldLabel', '姓名框版本（全 25 组 / 100 款）');
    versionLabel.htmlFor = 'plateVersion';
    const versionSelect = el('select', 'editname plateVersionSelect');
    versionSelect.id = 'plateVersion';
    const oldGroup = document.createElement('optgroup');
    oldGroup.label = '旧框（maimai ～ FiNALE）';
    const dxGroup = document.createElement('optgroup');
    dxGroup.label = '舞萌DX（2020 ～ 2026）';
    for (const v of PS.versions) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.name + ' · ' + v.range + (v.group ? '（' + v.group + '）' : '');
      (v.range.startsWith('舞萌DX') ? dxGroup : oldGroup).append(opt);
    }
    versionSelect.append(oldGroup, dxGroup);
    versionSelect.value = chosenVersion;
    const versionInfo = el('p', 'note plateVersionInfo');
    const choices = el('div', 'plateChoices');
    const plateConditions = el('p', 'note plateConditions');
    function versionText(v) {
      let t = v.name + (v.group ? '・' + v.group + '（两版本合并统计）' : '') + ' · ' + v.range;
      t += ' · ' + v.songs + ' 曲 / ' + v.charts + ' 谱面 · 取得范围 ' + v.scope;
      if (v.note) t += '。' + v.note;
      return t;
    }
    function conditionsText(v) {
      const parts = v.types.map(function (tid) { const t = PS.type(tid); return t.type + ' = ' + t.condition; });
      return '获取条件参考（' + v.name + '，共 ' + v.types.length + ' 款）：' + parts.join('；') + '。极/将/神/舞舞对应 FC/SSS/AP/FDX；霸者对应旧框 CLEAR（≥80%）。全谱面指取得范围内、条件外曲目不计的谱面；本工具不根据导入成绩判断是否达成或限制选择，也不代表已获得游戏内称号。';
    }
    function renderChoices() {
      const v = PS.version(chosenVersion);
      if (!v.types.includes(chosenPlate)) chosenPlate = v.types.includes(PS.defaultPlateId) ? PS.defaultPlateId : v.types[0];
      versionSelect.value = v.id;
      versionInfo.textContent = '当前版本：' + versionText(v);
      plateConditions.textContent = conditionsText(v);
      choices.replaceChildren();
      for (const tid of v.types) {
        const item = PS.plate(tid, v.id);
        const button = el('button', 'plateChoice' + (item.id === chosenPlate ? ' selected' : ''));
        button.type = 'button';
        button.dataset.plate = item.id;
        button.dataset.plateVersion = v.id;
        button.setAttribute('aria-pressed', String(item.id === chosenPlate));
        const thumb = el('span', 'plateThumb');
        thumb.style.setProperty('--thumb', 'url("' + item.file + '")');
        const text = el('span', 'pName');
        text.append(document.createTextNode(item.label));
        text.append(el('small', '', item.name + ' · ' + item.condition));
        button.append(thumb, text);
        button.onclick = function () {
          chosenPlate = item.id;
          for (const child of choices.children) {
            const on = child.dataset.plate === item.id;
            child.classList.toggle('selected', on);
            child.setAttribute('aria-pressed', String(on));
          }
        };
        choices.append(button);
      }
    }
    const loadVersionPlates = function () { PS.preloadVersion(chosenVersion).catch(function () {}); };
    versionSelect.onchange = function () {
      chosenVersion = versionSelect.value;
      renderChoices();
      loadVersionPlates();
    };
    renderChoices();
    loadVersionPlates();
    upload.onchange = async function () {
      const file = upload.files && upload.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      reset.disabled = chooseAvatar.disabled = defaultAvatar.disabled = saveBtn.disabled = true;
      error.hidden = true;
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const size = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        canvas.getContext('2d').drawImage(img, (img.naturalWidth - size) / 2, (img.naturalHeight - size) / 2, size, size, 0, 0, 256, 256);
        picture = canvas.toDataURL('image/png');
        avatarPreview.src = picture;
      } catch (e) {
        error.hidden = false;
        error.textContent = '无法读取头像，请尝试 JPG 或 PNG。';
      } finally {
        URL.revokeObjectURL(url);
        reset.disabled = chooseAvatar.disabled = defaultAvatar.disabled = saveBtn.disabled = false;
        upload.value = '';
      }
    };
    const swatch = el('span', 'frameSwatch');
    swatch.style.background = PS.gradient(frame.colors, '135deg');
    const frameInfo = el('div', 'frameInfo');
    frameInfo.append(swatch, el('span', '', '当前总分 ' + (state.b50 ? activeBoard().total : 0) + ' → 自动使用「' + frame.label + '框」；总分跨档时窗口与导出图会同步变化。'));
    const avatarRow = el('div', 'avatarRow');
    const avatarBtns = el('div', 'avatarBtns');
    const chooseAvatar = action('选择头像', function () { upload.click(); }, false);
    const defaultAvatar = action('使用默认头像', function () { picture = null; avatarPreview.src = state.avatarSrc; }, false);
    avatarBtns.append(chooseAvatar, defaultAvatar);
    avatarRow.append(avatarPreview, avatarBtns);
    const label = el('label', 'fieldLabel', '玩家昵称');
    label.htmlFor = 'nickname';
    const reset = action('恢复默认名片', function () {
      nameInput.value = '';
      picture = null;
      avatarPreview.src = state.avatarSrc;
      chosenVersion = PS.defaultVersionId;
      chosenPlate = PS.defaultPlateId;
      renderChoices();
      loadVersionPlates();
      error.hidden = true;
    }, false);
    const save = async function () {
      if (saveBtn.disabled) return;
      saveBtn.disabled = true;
      state.name = nameInput.value.trim().slice(0, 16);
      state.portrait = picture;
      state.plateId = chosenPlate;
      state.plateVersionId = chosenVersion;
      state.plateApplied = null;
      updateAll();
      emit('profile-change', {name: state.name, plateId: state.plateId, plateVersionId: state.plateVersionId, plateName: plateInfo().name, frame: frameOf().key});
      closeModal();
      try {
        await persistProfile();
        toast('名片已保存到本机');
      } catch (_) {
        toast('本次已应用，但未能保存到本机。请检查存储权限或可用空间。');
      }
    };
    saveBtn = action('保存', save, true);
    const nodes = [
      avatarRow,
      upload,
      label,
      nameInput,
      h3('姓名框（外观）'),
      versionLabel,
      versionSelect,
      versionInfo,
      choices,
      plateConditions,
      frameInfo,
      error,
      el('p', 'note', '昵称、头像和姓名框保存在本机，不会上传。共用设备时，点「恢复默认名片」再保存即可删除。'),
      actions(reset, action('取消', closeModal, false), saveBtn)
    ];
    openModal('编辑名片', nodes);
  }
  function openCoverSettings() {
    const check = el('input');
    check.type = 'checkbox';
    check.checked = state.autoArt;
    check.id = 'autoArtCheck';
    const option = el('label', 'autoArt');
    option.append(check, document.createTextNode(' 导入与查询时自动获取云端曲绘'));
    check.onchange = function () {
      state.autoArt = check.checked;
      emit('auto-art', {auto: state.autoArt});
      updateArtStatus(); updateCoverStatus(); updateControls();
    };
    const status = el('p', 'coverStatus');
    status.id = 'coverStatus';
    const metrics = el('div', 'coverMetricList');
    metrics.id = 'coverMetrics';
    const chooseLocal = action('选择本地曲绘', function () { closeModal(); $('localArt').click(); }, false);
    const nodes = [
      option,
      msg('按曲名和编号在本机匹配 DXRating 曲库，缺图时尝试落雪；只向图片服务请求曲目 ID 对应的图片，不会发送缓存、分数或昵称。关闭自动获取后可手动联网重试或选择本地图片，曲绘全部加载后才会显示榜单。'),
      h3('当前曲绘'),
      metrics,
      status,
      h3('本地曲绘'),
      msg('可多选按曲目编号命名的 PNG、JPG 或 WebP，兼容 maimaiDX 基础编号和水鱼五位编号。手动选择的图片优先并保留在本次页面内存中。'),
      actions(chooseLocal),
      el('p', 'note', '导出直接使用已加载的曲绘。')
    ];
    openModal('曲绘设置', state.b50 ? nodes : nodes.slice(0, 2));
    updateCoverStatus();
  }
  function openHelp() {
    const nodes = [
      h3('合并水鱼成绩'),msg('选择电脑上的 cache，再读取水鱼完整成绩或选择成绩 JSON、CSV。相同谱面按更高达成率合并。可以另存副本，也可以在核对预览后备份并写回。'),h3('导入本地成绩'),
      msg('点「导入成绩」，从「文件」选择 AstroDX 的 cache（无后缀）或成绩 JSON。内置 46 张曲绘，缺图时默认联网补齐。全部曲绘就绪后才显示榜单。'),
      h3('曲绘加载、失败与取消'),
      msg('加载中可查看进度、取消或换一个文件。若曲绘未加载齐全，可联网重试或按曲目编号导入本地图片。取消或快速换文件时，过期请求不会覆盖新结果。导出始终复用已加载图片，不会再次请求曲绘。'),
      h3('B50 计算规则'),
      msg('按谱面编号和难度去重，以 AstroDX-Link 算法计算基础 Rating。AP 和 AP+ 每张额外加 1 分，加分后再排序；所有版本混排，取单曲 Rating 最高的 50 张，不分 B35 与 B15。不足 50 张按实际张数计分，不补假记录。跳过标记的自制谱、宴谱和缺少有效定数的记录。个人信息中的 Old/Latest 为当前 B50 按歌曲版本拆分的展示值：版本最新的 15 首计入 Latest、其余 35 首计入 Old，两者相加等于 B50 总分；版本未知/缺数据按最旧排序，若版本最新曲目不足 15 首会按序向前补足（Latest 可能含旧歌/未知版本歌）。B50 本身仍是混合前 50，不改计分。'),
      h3('AP50、FC50 和 FC+50'),
      msg('AP50 计入 AP 和 AP+。FC+50 还计入 FC+，FC50 再加上 FC。每个榜从全部有效成绩里独立选出单曲 Rating 最高的 50 张谱面，同一谱面只取符合条件的最高分。名片总分和导出图片跟随当前榜单。'),
      msg('成绩需要包含连击标记或完整判定数。仅凭达成率无法判定是否全连。'),
      h3('定数范围'),
      msg('点「定数范围」或快捷等级（Lv14 = 14.0–14.5）查询。输入精确到 0.1，包含两端，可查询同一定数。范围从所有有效成绩中筛选，默认按达成率降序、连续编号；超过 50 首也能浏览与导出。达成统计的分母是区间内可用谱面数（缓存中未游玩谱面元数据也计入），已游玩数单独显示；CLEAR! 为达成率 ≥80% 的已游玩谱面。搜索与难度筛选只影响浏览，导出始终为当前区间全部已游玩谱面。若导入的 JSON 没有曲库元数据，则可用谱面数等于已游玩谱面数。'),
      h3('保存图片'),
      msg('B50 模式导出完整 B50（固定五列，不受搜索筛选影响）；定数范围模式导出当前区间全部已游玩谱面，超过 50 首自动按每页 50 首分页，可逐页下载或打包 ZIP。'),
      h3('名片、Rating 色框与姓名框'),
      msg('B50 模式个人信息同时显示 DX RATING 框（按总分分档，使用原创框图）与 Old/Latest（参考图 02 的 Old/Latest 形式；导出玩家卡同步），范围模式显示 DX RATING 框（参考图 01）。姓名框在导出玩家卡中按右侧独立区域绘制，星舞舞/祭舞舞等宽姓名框不再被左侧信息面板遮挡。默认头像为轨道图案，可在名片中更换。点左上玩家卡编辑昵称、头像和姓名框。姓名框含 25 组 / 100 款：旧框（真～輝、舞）与舞萌DX（熊～彩）；真版本没有「将」，舞版本另有 CLEAR「霸者」。默认桃将；获取条件参考：极=FC、将=SSS、神=AP、舞舞=FDX、霸者=CLEAR（各版本的达成范围见「编辑名片」）。色框由 B50 总分自动决定（白/蓝/绿/黄/红/紫/铜/银/金/白金/虹/星虹），窗口与导出 PNG 同步应用。姓名框仅作外观选择，不按成绩推断或限制，不代表已获得游戏内称号。昵称、头像和姓名框只在本次打开时保留。'),
      h3('隐私与网络'),
      msg('成绩文件仅在本次打开时读取。昵称、头像和姓名框保存在本机，再次打开会自动恢复。清除成绩会保留名片。云端曲绘只向 DXRating / 落雪请求曲目 ID 对应的图片，不发送缓存、成绩或昵称。可在「曲绘设置」关闭自动获取或使用本地图片。'),
      actions(
        action('导入成绩', function () { closeModal(); $('file').click(); }, true),
        action('素材与来源', openAbout, false),
        action('曲绘设置', openCoverSettings, false)
      )
    ];
    openModal('使用帮助', nodes);
  }
  function openAbout() {
    const nodes = [
      h3('姓名框素材的实际出处'),
      msg('页面与导出图使用的全部 100 款版本姓名框，使用完成版内置贴图。素材声明和字体许可已附在此文件中。'),
      msg('已核对 Diving-Fish/maimaidx-prober：仓库只有姓名框选择逻辑与版本映射（Profile.vue、plate_versions.json），没有可直接下载的姓名框图片集；其曲绘接口仅是歌曲封面，不能当姓名框使用。Yuri-YuzuChaN/maimaiDX 的姓名框在约 469MB 的 Resource CN1.55.7z 资源包中，本项目未下载、未使用。'),
      msg('全部 25 组 / 100 款姓名框按用户提供的 CN Ver.1.60「版本姓名框获取条件」图核对与分组：旧框（真、超、檄、橙、暁、桃、櫻、紫、菫、白、雪、輝、舞）与舞萌DX（熊、華、爽、煌、宙、星、祭、祝、双、宴、镜、彩）。真版本只有极/神/舞舞（无将）；舞版本为旧框全版本，另有 CLEAR「霸者」；其余版本为极/将/神/舞舞。获取条件：极=全谱面 FC、将=全谱面 SSS、神=全谱面 AP、舞舞=全谱面 FDX、霸者=旧框全谱面 CLEAR（≥80%）；各版本曲目/谱面数、取得范围（BASIC～MASTER，舞为 BASIC～Re:MASTER）与条件外说明按图展示。本工具仅提供外观选择，不根据导入成绩判断是否达成或限制选择。'),
      msg('姓名框图片版权归 SEGA / maimai 所有。本工具是非官方同人项目，仅作个人非商业用途，与 SEGA、Diving-Fish、Yuri-YuzuChaN、Asowerp 均无关联或授权关系。'),
      h3('曲库与云端曲绘'),
      msg('曲库快照来自 DXRating（dxrating.net）；云端曲绘优先请求 DXRating 图片服务，失败时尝试落雪（lxns）。只发送曲目 ID，不发送缓存、成绩、昵称或头像。'),
      link('DXRating', 'https://dxrating.net'),
      link('落雪查分器 API 文档', 'https://maimai.lxns.net/docs/api/maimai'),
      h3('B50 渲染、Old/Latest 与版本数据'),
      msg('B50 玩家卡（窗口与导出）同时显示 DX RATING 框 与 Old/Latest。区间成绩仍按定数筛选。'),
      msg('歌曲版本数据来自落雪 LXNS 的歌曲列表（2026-12-18 获取），已离线内嵌到 dist/scores.js（1376 首及旧曲别名映射）；LXNS 未收录或无法识别的歌按最旧排序；若版本最新曲目不足 15 首，Latest 会按序向前补足（可能含旧歌/未知版本歌）。'),
      link('mai-kit', 'https://github.com/mai-kit/mai-kit'),
      link('LXNS 歌曲列表', 'https://maimai.lxns.net/api/v0/maimai/song/list'),
      link('水鱼 B50 生成器 / nonebot-plugin-maimaidx', 'https://github.com/Diving-Fish/nonebot-plugin-maimaidx'),
      h3('其他素材'),
      msg('内置头像、Rating 框和示意插图为原创。姓名框贴图归各自权利人。Exo 2 与 fflate 的许可文件见 assets。'),
    ];
    nodes.push(action('查看素材声明与许可', function () {
      const notes = el('pre', '', document.getElementById('licenses').textContent);
      notes.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font:inherit';
      openModal('素材声明与许可', [notes]);
    }, false));
    openModal('素材与来源', nodes);
  }
  function openClearConfirm() {
    openModal('清除本次成绩', [
      msg('清除本次成绩和定数范围查询，返回导入页。已保存的名片和原始文件都会保留。'),
      actions(action('取消', closeModal, false), action('确认清除', clearResults, true))
    ]);
  }
  function clearResults() {
    closeModal();
    abortPendingWork();
    state.importSeq++;
    state.b50 = null;
    document.dispatchEvent(new CustomEvent('board-source',{detail:null}));
    state.mode = 'b50';
    state.rangeCommitted = null;
    state.preferredRange = {min: 14.0, max: 14.5};
    state.coverStore.clear();
    state.lastExport = null;
    state.events.length = 0;
    state.plateApplied = null;
    state.failed.clear();
    showResults(false);
    document.body.dataset.mode = 'b50';
    $('grid').replaceChildren();
    $('grid').scrollLeft = 0;
    $('toast').hidden = true;
    $('query').value = '';
    $('player').textContent = 'PLAYER';
    $('avatar').src = state.avatarSrc;
    updateControls();
    $('importFile').focus({preventScroll: true});
    emit('clear', {});
    window.scrollTo(0, 0);
  }
  function cancelLocalLoad() {
    if (state.localJob) { cancelJob(state.localJob); state.localJob = null; }
    closeOverlay();
    updateAll();
    if (state.importCtx) showImportFailure(state.importCtx);
    toast('已取消本地曲绘加载');
    settleIdle();
  }
  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(new Error('read error')); };
      reader.readAsDataURL(file);
    });
  }
  async function applyLocalArt(files) {
    const ctx = state.importCtx;
    if (state.exporting || state.localJob || !files.length || (ctx ? ctx.phase !== 'failed' : !state.b50)) return;
    const target = ctx ? missingCovers(ctx.rows) : state.b50.allCharts;
    const map = new Map();
    for (const file of files) {
      if (!/\.(?:png|jpe?g|webp)$/i.test(file.name)) continue;
      map.set(file.name.replace(/\.[^.]+$/, '').toLowerCase(), file);
    }
    if (!map.size) { toast('请选择 PNG、JPG 或 WebP 图片'); return; }
    const matches = [];
    for (const row of target) {
      const names = Jackets.localNames(row).map(function (name) { return String(name).toLowerCase(); });
      const extra = [String(row.chart_id || '').toLowerCase(), String(row.chart_id || '').replace(/^music-/, '').toLowerCase()];
      let file = null;
      for (const candidate of names.concat(extra)) {
        const hit = map.get(candidate);
        if (hit) { file = hit; break; }
      }
      if (file && file.size <= 8 * 1024 * 1024) matches.push({row: row, file: file});
    }
    if (!matches.length) { toast('没有找到与当前成绩匹配的文件名（请按曲目编号命名）'); return; }
    stopPrefetch();
    const job = startJob();
    state.localJob = job;
    const token = ++state.localSeq;
    let applied = 0;
    setOverlay({
      title: '正在应用本地曲绘',
      text: '匹配到 ' + matches.length + ' 张本地图片，正在读取…',
      value: 0,
      actions: [{id: 'cancelLocal', label: '取消', onClick: cancelLocalLoad}],
      cancel: cancelLocalLoad
    });
    updateControls();
    const queue = matches.slice();
    const total = queue.length;
    async function worker() {
      while (queue.length && !job.cancelled) {
        const item = queue.shift();
        try {
          const raw = await readFileAsDataURL(item.file);
          if (job.cancelled) return;
          const res = await loadImageElement(raw, '本地文件', job);
          applied++;
          state.coverStore.set(item.row.chart_id, res);
          state.failed.delete(item.row.chart_id);
          emit('local-cover', {chart_id: item.row.chart_id});
        } catch (error) {}
        if (job.cancelled) return;
        updateOverlay({title: '正在应用本地曲绘', text: '已应用 ' + applied + ' / ' + total + ' 张本地图片', value: applied / total});
        updateCoverStatus();
      }
    }
    const workers = [];
    for (let i = 0; i < Math.min(4, Math.max(1, total)); i++) workers.push(worker());
    await Promise.all(workers);
    if (state.localJob !== job || token !== state.localSeq || job.cancelled) {
      finishJob(job);
      if (state.localJob === job) state.localJob = null;
      settleIdle();
      return;
    }
    finishJob(job);
    state.localJob = null;
    closeOverlay();
    emit('local-covers', {applied, matched: total});
    if (ctx) { finishImportCommit(ctx); return; }
    const pending = state.rangePending;
    if (pending && !pending.loading && !missingCovers(pending.range.charts).length) {
      commitRange(pending.range, pending);
    } else updateAll();
    settleIdle();
  }

  /* ---------- export ---------- */
  function ensureImageReady(img) {
    if (!img) return Promise.resolve();
    if (img.complete && img.naturalWidth) return Promise.resolve();
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function () { if (settled) return; settled = true; resolve(); };
      img.addEventListener('load', finish, {once: true});
      img.addEventListener('error', finish, {once: true});
      setTimeout(finish, 2500);
      if (img.decode) img.decode().then(finish, finish);
    });
  }
  async function buildZip(pages) {
    const fflate = window.fflate;
    if (!fflate || typeof fflate.zipSync !== 'function' || pages.length < 2) return null;
    try {
      const entries = {};
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        const buffer = new Uint8Array(await page.blob.arrayBuffer());
        entries[page.filename || ('AstroDX-page-' + (i + 1) + '.png')] = [buffer, {level: 0}];
      }
      const zipped = fflate.zipSync(entries, {level: 0});
      return new Blob([zipped], {type: 'application/zip'});
    } catch (error) {
      console.warn('ZIP failed', error);
      return null;
    }
  }
  async function showExportPreview(pages, info) {
    revokePreviews();
    const mode = info.mode;
    const rows = info.rows;
    const range = info.range;
    const multi = pages.length > 1;
    const urls = pages.map(function (page) {
      const url = URL.createObjectURL(page.blob);
      state.previewURLs.push(url);
      return url;
    });
    const files = pages.map(function (page, i) {
      return new File([page.blob], page.filename || ('AstroDX-export-p' + (i + 1) + '.png'), {type: 'image/png'});
    });
    let zipURL = null;
    if (multi) {
      const zipBlob = await buildZip(pages);
      if (zipBlob) {
        zipURL = URL.createObjectURL(zipBlob);
        state.previewURLs.push(zipURL);
      }
    }
    if (state.lastExport) state.lastExport.zip = !!zipURL;
    const zipName = mode === 'range'
      ? ('AstroDX-Range-' + range.min.toFixed(1) + '-' + range.max.toFixed(1) + '.zip')
      : 'AstroDX-' + boardLabel(mode) + '.zip';
    const tipText = '共 ' + rows.length + ' 首' + (multi ? '，分为 ' + pages.length + ' 页（每页最多 50 首）' : '') + '。曲绘已全部加载。';
    const nodes = [];
    if (!multi) {
      const img = el('img');
      img.id = 'preview';
      img.alt = mode !== 'range' ? '完整 ' + boardLabel(mode) + ' 成绩图' : '定数范围成绩图';
      img.src = urls[0];
      nodes.push(img, msg(tipText));
      const download = el('a', 'btn primary', '下载 PNG');
      download.href = urls[0];
      download.download = pages[0].filename || 'AstroDX-' + boardLabel(mode) + '.png';
      download.setAttribute('data-export-download', 'png');
      const buttons = actions(download);
      if (navigator.canShare && navigator.canShare({files: files})) {
        buttons.append(action('分享图片', async function () {
          try { await navigator.share({files: files}); }
          catch (error) { if (!error || error.name !== 'AbortError') toast('无法分享，请长按图片保存或下载 PNG'); }
        }, false));
      }
      nodes.push(buttons);
      openModal('保存成绩图', nodes);
      return;
    }
    nodes.push(msg(tipText));
    const top = el('div', 'actions');
    if (zipURL) {
      const zipLink = el('a', 'btn primary', '下载全部 ' + pages.length + ' 页（ZIP）');
      zipLink.href = zipURL;
      zipLink.download = zipName;
      zipLink.setAttribute('data-export-download', 'zip');
      top.append(zipLink);
    }
    if (navigator.canShare && navigator.canShare({files: files})) {
      top.append(action('分享全部图片', async function () {
        try { await navigator.share({files: files}); }
        catch (error) { if (!error || error.name !== 'AbortError') toast('无法分享，请长按图片保存或下载 PNG'); }
      }, false));
    }
    if (top.children.length) nodes.push(top);
    const gallery = el('div', 'posterPages');
    pages.forEach(function (page, i) {
      const pageRows = rows.slice(i * 50, i * 50 + 50);
      const wrap = el('div', 'posterPage');
      wrap.dataset.exportPage = String(i + 1);
      const head = el('div', 'posterPageHead');
      const caption = el('span', '', '第 ' + (i + 1) + ' / ' + pages.length + ' 页 · ' + pageRows.length + ' 首 · ' + (page.width || '—') + '×' + (page.height || '—'));
      const download = el('a', 'btn small', '下载本页');
      download.href = urls[i];
      download.download = page.filename || ('AstroDX-export-p' + (i + 1) + '.png');
      download.setAttribute('data-export-download', 'page-' + (i + 1));
      head.append(caption, download);
      const img = el('img');
      img.alt = '成绩图第 ' + (i + 1) + ' 页';
      img.src = urls[i];
      img.loading = 'lazy';
      wrap.append(head, img);
      gallery.append(wrap);
    });
    nodes.push(gallery);
    if (!zipURL) nodes.push(el('p', 'note', '当前环境无法打包 ZIP，可逐页下载 PNG。'));
    openModal('保存成绩图', nodes, {wide: true});
  }
  async function exportPoster() {
    if (state.exporting || state.parsing || state.importCtx || state.localJob) return;
    if (!state.b50) return;
    if (state.mode === 'range' && (!state.rangeCommitted || state.rangePending || state.rangeCommitted.empty)) return;
    const mode = state.mode;
    const rows = mode === 'range' ? state.rangeCommitted.charts.slice() : activeBoard().charts.slice();
    if (!rows.length || missingCovers(rows).length) return;
    const range = mode === 'range' ? state.rangeCommitted : null;
    const token = ++state.exportSeq;
    state.exporting = true;
    state.lastExport = null;
    emit('export-start', {mode: mode, rows: rows.length});
    updateControls();
    openModal('正在生成成绩图', [
      msg('正在绘制 ' + rows.length + ' 张谱面… 曲绘来自本次已加载图片，不会再次请求网络。' + (rows.length > 50 ? ' 超过 50 首会按每页 50 首分页。' : ''))
    ]);
    try {
      const info = plateInfo();
      const plateImg = await PS.loadPlate(info.id, info.versionId).catch(function () { return null; });
      const frame = frameOf();
      const avatar = $('avatar');
      await Promise.all([
        ensureImageReady(avatar),
        ensureImageReady(document.querySelector('.fileFront img')),
        ensureImageReady(art[0]),
        ensureImageReady(art[1])
      ]);
      const covers = new Map();
      for (const entry of state.coverStore) covers.set(entry[0], entry[1].img);
      await new Promise(function (resolve) { requestAnimationFrame(function () { setTimeout(resolve, 30); }); });
      if (token !== state.exportSeq || !$('modal').open) return;
      if (typeof window.makePosterPages !== 'function') throw new Error('海报模块未加载');
      const pages = await window.makePosterPages({
        mode: mode,
        boardLabel: combos[mode]?.label || '',
        sample: !!state.b50.sample,
        rows: rows,
        player: state.name || 'PLAYER',
        avatar: avatar,
        artwork: art,
        covers: covers,
        total: activeBoard().total,
        oldRating: activeBoard().oldRating,
        latestRating: activeBoard().latestRating,
        oldCount: activeBoard().oldCount,
        latestCount: activeBoard().latestCount,
        latestVersionName: activeBoard().latestVersionName || '',
        frame: frame,
        plate: info,
        plateImage: plateImg,
        songId: songId,
        stars: stars,
        dxText: dxText,
        logo: document.querySelector('.fileFront img'),
        range: range ? {
          min: range.min, max: range.max, name: range.name, title: range.title, statsTitle: range.statsTitle,
          played: range.played, available: range.available, grades: range.grades,
          average: range.average, totalRating: range.totalRating, sss: range.sss
        } : null
      });
      if (token !== state.exportSeq || !$('modal').open) return;
      if (!Array.isArray(pages) || !pages.length) throw new Error('没有生成任何图片');
      const missingRows = rows.filter(function (row) { return !state.coverStore.has(row.chart_id); });
      const placeholderRows = missingRows.length;
      const placeholderIds = Array.from(new Set(missingRows.map(function (row) { return row.chart_id; })));
      const loaded = rows.length - placeholderRows;
      state.lastExport = {
        mode: mode,
        range: range ? {min: range.min, max: range.max} : null,
        pages: pages.map(function (page, i) {
          return {
            page: page.page == null ? i + 1 : page.page,
            total: page.total == null ? pages.length : page.total,
            fileName: page.filename || ('AstroDX-export-p' + (i + 1) + '.png'),
            width: page.width == null ? null : page.width,
            height: page.height == null ? null : page.height,
            chartIds: rows.slice(i * 50, i * 50 + 50).map(function (row) { return row.chart_id; })
          };
        }),
        imagesLoaded: loaded,
        placeholderIds: placeholderIds,
        placeholderRows: placeholderRows,
        zip: false,
        colCount: 5
      };
      emit('export-done', {mode: mode, pages: pages.length, imagesLoaded: loaded, placeholders: placeholderRows});
      await showExportPreview(pages, {mode: mode, rows: rows, range: range, loaded: loaded, placeholderIds: placeholderIds, placeholderRows: placeholderRows});
    } catch (error) {
      console.error(error);
      if (token !== state.exportSeq) return;
      openModal('图片生成失败', [
        msg('无法生成成绩图：' + ((error && error.message) || '未知错误') + '。可以关闭其他标签页后重试；已加载的曲绘不会重复请求。'),
        actions(action('关闭', closeModal, false))
      ]);
      emit('export-error', {message: String((error && error.message) || error)});
    } finally {
      state.exporting = false;
      updateControls();
      settleIdle();
    }
  }

  /* ---------- boot / events ---------- */
  function bindEvents() {
    $('sampleButton').onclick = showSample;
    $('importFile').onclick = $('choose').onclick = function () { $('file').click(); };
    $('file').onchange = function (event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (file) handleFile(file);
    };
    document.addEventListener('dragover', function (event) { event.preventDefault(); });
    document.addEventListener('drop', function (event) {
      event.preventDefault();
      if ($('modal').open || state.exporting) return;
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleFile(file);
    });
    $('export').onclick = exportPoster;
    document.querySelectorAll('.tabs .tab').forEach(tab => {
      tab.onclick = () => setMode(tab.dataset.mode);
    });
    $('rangeForm').addEventListener('submit', function (event) { event.preventDefault(); submitRange(); });
    $('rangeMin').addEventListener('input', function () { $('rangeError').textContent = ''; });
    $('rangeMax').addEventListener('input', function () { $('rangeError').textContent = ''; });
    $('query').addEventListener('input', render);
    $('difficulty').addEventListener('change', render);
    $('sortby').addEventListener('change', render);
    $('profile').onclick = openProfile;
    $('artControl').onclick = openCoverSettings;
    $('aboutArt').onclick = openAbout;
    $('openHelp').onclick = openHelp;
    $('clear').onclick = openClearConfirm;
    $('emptyBtn').onclick = function () {};
    $('closeDialog').onclick = closeModal;
    $('modal').addEventListener('click', function (event) {
      if (event.target !== $('modal')) return;
      const rect = $('modal').getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeModal();
    });
    $('modal').addEventListener('close', function () {
      revokePreviews();
      $('content').replaceChildren();
      $('modal').classList.remove('wide');
      if (state.exporting) state.exportSeq++;
      updateControls();
      settleIdle();
    });
    $('localArt').onchange = function (event) {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      if (files.length) applyLocalArt(files);
    };
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (!$('loading').hidden && state.overlayCancel) {
        event.preventDefault();
        state.overlayCancel();
      }
    });
  }

  /* ---------- debug hooks (read-only) ---------- */
  function currentPhase() {
    if (state.exporting) return 'exporting';
    if (state.importCtx && state.importCtx.phase === 'failed') return 'error';
    if (state.parsing || (state.importCtx && state.importCtx.phase === 'loading')) return 'loading';
    if (state.rangePending && state.rangePending.loading) return 'range-loading';
    if (state.rangePending && state.rangePending.failedRows && state.rangePending.failedRows.length) return 'range-failed';
    if (!state.b50) return 'idle';
    return 'ready';
  }
  function snapshot() {
    const b = state.b50;
    const range = state.rangeCommitted;
    const pending = state.rangePending;
    const frame = frameOf();
    let rangeSnapshot = null;
    if (range) {
      rangeSnapshot = {
        min: range.min, max: range.max, name: range.name, title: range.title, statsTitle: range.statsTitle,
        played: range.played, available: range.available, empty: range.empty, average: range.average, totalRating: range.totalRating,
        grades: range.grades.map(function (g) { return {key: g.key, label: g.label, count: g.count, total: g.total}; }),
        gradeCounts: {}, chartIds: range.charts.map(function (row) { return row.chart_id; }), ranks: range.charts.map(function (row) { return row.rank; }),
        committed: true
      };
      for (const g of range.grades) rangeSnapshot.gradeCounts[g.key] = g.count;
    } else if (pending) {
      rangeSnapshot = {
        min: pending.range.min, max: pending.range.max, name: pending.range.name, title: pending.range.title, statsTitle: pending.range.statsTitle,
        played: pending.range.played, available: pending.range.available, empty: pending.range.empty, average: pending.range.average, totalRating: pending.range.totalRating,
        grades: pending.range.grades.map(function (g) { return {key: g.key, label: g.label, count: g.count, total: g.total}; }),
        gradeCounts: {}, chartIds: [], ranks: [],
        committed: false, loading: !!pending.loading, failedCount: (pending.failedRows || []).length
      };
      for (const g of pending.range.grades) rangeSnapshot.gradeCounts[g.key] = g.count;
    }
    return {
      phase: currentPhase(),
      mode: state.mode,
      busy: !!(state.exporting || state.parsing || state.importCtx || state.localJob),
      importing: !!(state.parsing || state.importCtx),
      exporting: state.exporting,
      data: b ? {
        total: b.total, charts: b.charts.length, top50Ids: b.charts.map(function (row) { return row.chart_id; }),
        oldRating: b.oldRating, latestRating: b.latestRating, oldCount: b.oldCount, latestCount: b.latestCount,
        latestVersionName: b.latestVersionName || '',
        average: b.average, sss: b.sss, allCharts: b.allCharts.length, uniquePlayed: b.uniquePlayed,
        eligible: b.eligible, librarySize: b.librarySize, played: b.played, rawPlayed: b.rawPlayed,
        missing: b.missing, invalid: b.invalid, excluded: b.excluded, sample: !!b.sample
      } : null,
      range: rangeSnapshot,
      preferredRange: {min: state.preferredRange.min, max: state.preferredRange.max},
      profile: {name: state.name, displayName: state.name || 'PLAYER', plateId: state.plateId, plateVersionId: state.plateVersionId, plateName: plateInfo().name, frameKey: frame.key, frameLabel: frame.label, oldRating: b ? b.oldRating : 0, latestRating: b ? b.latestRating : 0},
      covers: {
        loaded: state.coverStore.size, failed: state.failed.size, inflight: state.inflight.size,
        b50: (function () {
          const total = b ? b.charts.length : 0;
          const matched = b ? b.charts.filter(function (row) { return state.coverStore.has(row.chart_id); }).length : 0;
          return {total: total, matched: matched, missing: total - matched};
        })(),
        range: range ? (function () {
          const matched = range.charts.filter(function (row) { return state.coverStore.has(row.chart_id); }).length;
          return {total: range.charts.length, matched: matched, missing: range.charts.length - matched};
        })() : null,
        pending: pending ? {
          total: pending.range.charts.length,
          matched: pending.range.charts.filter(function (row) { return state.coverStore.has(row.chart_id); }).length,
          loading: !!pending.loading, failed: (pending.failedRows || []).length
        } : null,
        prefetch: !!state.prefetchJob, local: !!state.localJob
      },
      lastExport: state.lastExport ? JSON.parse(JSON.stringify(state.lastExport)) : null,
      autoArt: state.autoArt
    };
  }
  const dxAssetCache = [];
  window.__astro = {
    get state() { return snapshot(); },
    get events() { return state.events.map(function (event) { return Object.assign({}, event); }); },
    whenIdle: whenIdle
  };

  function preloadDxRating() {
    if (typeof Image !== 'function' || !PS || typeof PS.dxRating !== 'function') return;
    const urls = [];
    for (let i = 1; i <= 11; i++) urls.push('assets/rating/dx-base-' + String(i).padStart(2, '0') + '.png');
    for (let i = 0; i < 10; i++) urls.push('assets/rating/dx-digit-' + i + '.png');
    urls.forEach(function (src) {
      try { const img = new Image(); img.decoding = 'async'; img.src = localImages[src]; dxAssetCache.push(img); } catch (error) { /* ignore */ }
    });
  }
  function boot() {
    try { restoreProfile(profileStore.read()); } catch (_) { /* Storage unavailable or damaged. */ }
    buildPresets();
    bindEvents();
    updateControls();
    emit('boot', {sample: false, total: 0, charts: 0});
  }
  boot();
})();
