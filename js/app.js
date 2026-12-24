/* global window, document, localStorage */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'tamemasu-cad-state-v1';
  var ALIGN_LABELS = { center: '中央揃え', left: '左端揃え', right: '右端揃え' };
  var REF_LABELS = { outer: '外側揃え', inner: '内壁揃え' };
  var OPPOSITE_SIDE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  var BASIN_DIM_FIELDS = ['innerW', 'innerD', 'wallT', 'innerH', 'bottomT'];
  var SIDE_DIM_FIELDS = ['outerW', 'innerW', 'outerH', 'innerH', 'lidT', 'bottomT'];
  var SIDE_NUM_FIELDS = SIDE_DIM_FIELDS.concat(['offset', 'dropFromTop']);

  var catalog = global.Tamemasu.catalog;
  var geometry = global.Tamemasu.geometry;
  var renderer = global.Tamemasu.renderer;
  var exporters = global.Tamemasu.exporters;

  function applyFields(target, source, fields) {
    fields.forEach(function (f) { target[f] = source[f]; });
  }

  function cloneState(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function fmtSigned(val) {
    var r = geometry.round1(val);
    return (r > 0 ? '+' : '') + r;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function getSideMeta(key) {
    return catalog.SIDE_META.find(function (m) { return m.key === key; });
  }

  function makeSideFromPreset(presetId, overrides) {
    var p = catalog.findGutterPreset(presetId);
    var side = {
      enabled: false,
      presetId: p.id,
      label: p.name,
      align: 'center',
      alignRef: 'outer',
      offset: 0,
      dropFromTop: 0,
      angleDeg: 0
    };
    applyFields(side, p, SIDE_DIM_FIELDS);
    if (overrides) {
      Object.keys(overrides).forEach(function (k) { side[k] = overrides[k]; });
    }
    return side;
  }

  function createDefaultState() {
    var b = catalog.findBasinPreset('std-500');
    var basin = { presetId: b.id, label: b.name };
    applyFields(basin, b, BASIN_DIM_FIELDS);

    return {
      title: '溜桝（雨水桝）5面図',
      projectNote: '',
      paperSize: 'A4',
      printScale: 'auto-std',
      basin: basin,
      sides: {
        top: makeSideFromPreset('fs-300x300', { enabled: true, align: 'left', angleDeg: 0 }),
        right: makeSideFromPreset('reborn-300x300', { enabled: true, align: 'center', angleDeg: 10 }),
        bottom: makeSideFromPreset('reborn-300x300', { enabled: false }),
        left: makeSideFromPreset('reborn-300x300', { enabled: true, align: 'center', angleDeg: 0 })
      }
    };
  }

  function parseNumericInput(raw) {
    if (String(raw == null ? '' : raw).trim() === '') return null;
    var n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  function sanitizePrintScale(raw, fallback) {
    if (raw === 'auto-std' || raw === 'fit') return raw;
    var n = parseNumericInput(raw);
    if (n !== null && geometry.STD_SCALES.indexOf(n) >= 0) return n;
    return fallback;
  }

  function sanitizeNumericFields(target, fallback, fields) {
    fields.forEach(function (f) {
      var n = parseNumericInput(target[f]);
      target[f] = n !== null ? n : fallback[f];
    });
  }

  function isPlainObject(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  function mergeStateWithDefaults(parsed) {
    var def = createDefaultState();
    if (!isPlainObject(parsed)) return def;

    var basin = Object.assign({}, def.basin, isPlainObject(parsed.basin) ? parsed.basin : {});
    sanitizeNumericFields(basin, def.basin, BASIN_DIM_FIELDS);

    var merged = {
      title: typeof parsed.title === 'string' ? parsed.title : def.title,
      projectNote: typeof parsed.projectNote === 'string' ? parsed.projectNote : def.projectNote,
      paperSize: parsed.paperSize === 'A3' ? 'A3' : 'A4',
      printScale: sanitizePrintScale(parsed.printScale, def.printScale),
      basin: basin,
      sides: {}
    };

    var sideNumericFields = SIDE_NUM_FIELDS.concat(['angleDeg']);
    Object.keys(OPPOSITE_SIDE).forEach(function (k) {
      var savedSide = isPlainObject(parsed.sides) && isPlainObject(parsed.sides[k]) ? parsed.sides[k] : null;
      var side = Object.assign({}, def.sides[k], savedSide || {});
      sanitizeNumericFields(side, def.sides[k], sideNumericFields);
      merged.sides[k] = side;
    });

    return merged;
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      return mergeStateWithDefaults(JSON.parse(raw));
    } catch (e) {
      return createDefaultState();
    }
  }

  function saveState(st) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
    } catch (e) {
      // Ignore quota / privacy mode errors
    }
  }

  var state = loadState();
  var activeSide = 'top';
  var zoomPct = 100;
  var currentModel = null;
  var toastTimer = null;
  var undoSnapshot = null;
  var undoRestoreMessage = '前の設定に戻しました。';
  var didPanCanvas = false;

  function $(id) {
    return document.getElementById(id);
  }

  function populateGroupedSelect(selectEl, list) {
    selectEl.innerHTML = '';
    catalog.groupByCategory(list).forEach(function (g) {
      var og = document.createElement('optgroup');
      og.label = g.category;
      g.items.forEach(function (item) {
        var opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.name;
        og.appendChild(opt);
      });
      selectEl.appendChild(og);
    });
  }

  function showToast(msg, options) {
    var opts = options || {};
    var el = $('toast');
    var msgEl = $('toast-message');
    var undoBtn = $('toast-undo-btn');
    if (!el || !msgEl) return;

    msgEl.textContent = msg;
    if (undoBtn) {
      undoBtn.hidden = !opts.allowUndo;
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      if (undoBtn) undoBtn.hidden = true;
      undoSnapshot = null;
    }, opts.duration || 2800);
  }

  function hasBlockingErrors() {
    return Boolean(currentModel && currentModel.warnings.some(function (w) { return w.level === 'error'; }));
  }

  function syncBasinInputs() {
    $('input-title').value = state.title || '';
    $('input-note').value = state.projectNote || '';
    $('print-paper').value = state.paperSize || 'A4';
    $('print-scale').value = String(state.printScale != null ? state.printScale : 'auto-std');
    $('basin-preset').value = state.basin.presetId || 'custom';
    BASIN_DIM_FIELDS.forEach(function (f) { $('basin-' + f).value = state.basin[f]; });

    var preset = catalog.findBasinPreset(state.basin.presetId);
    $('basin-preset-note').textContent = preset ? ('メモ：' + preset.note) : '';
    if (state.basin.presetId === 'custom') {
      $('basin-dims-details').open = true;
    }
  }

  function syncAngleChips(angleDeg) {
    document.querySelectorAll('.chip-btn').forEach(function (btn) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-angle')) === angleDeg);
    });
  }

  function syncSideInputs() {
    var s = state.sides[activeSide];
    var meta = getSideMeta(activeSide);
    var oppMeta = getSideMeta(OPPOSITE_SIDE[activeSide]);

    $('side-enabled').checked = Boolean(s.enabled);
    $('side-enabled-text').textContent = meta.label + ' に側溝を接続する';
    $('side-edge-guide').textContent = '左=' + meta.leftEdgeLabel + ' ／ 右=' + meta.rightEdgeLabel;
    $('side-fields').disabled = !s.enabled;
    $('side-disabled-state').hidden = Boolean(s.enabled);
    $('side-disabled-msg').textContent = meta.label + ' は現在「接続なし」です。';
    $('btn-enable-side').textContent = '＋ ' + meta.shortLabel + ' に側溝を接続する';

    $('side-preset').value = s.presetId || 'custom';
    $('side-label').value = s.label || '';
    SIDE_DIM_FIELDS.forEach(function (f) { $('side-' + f).value = s[f]; });
    $('side-alignRef').value = s.alignRef || 'outer';
    var isCenter = s.align === 'center';
    $('side-alignRef').disabled = isCenter;
    $('side-alignRef-field').classList.toggle('is-muted', isCenter);
    $('side-alignRef-label').textContent = isCenter ? '端揃えの基準（端揃え時のみ有効）' : '端揃えの基準';
    $('side-offset').value = s.offset || 0;
    $('side-dropFromTop').value = s.dropFromTop || 0;
    $('side-angle').value = s.angleDeg || 0;
    $('side-angle-range').value = Math.max(-45, Math.min(45, s.angleDeg || 0));
    syncAngleChips(s.angleDeg || 0);

    if (s.presetId === 'custom') {
      $('side-dims-details').open = true;
    }

    $('btn-copy-opposite').textContent = '反対面（' + oppMeta.shortLabel + '）へコピー';

    document.querySelectorAll('.align-btn').forEach(function (btn) {
      var alignVal = btn.getAttribute('data-align');
      btn.classList.toggle('active', alignVal === s.align);
      if (alignVal === 'left') btn.textContent = '左端（' + meta.leftEdgeLabel + '）';
      if (alignVal === 'right') btn.textContent = '右端（' + meta.rightEdgeLabel + '）';
    });
    document.querySelectorAll('.gutter-chip').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-gutter') === s.presetId);
    });
    document.querySelectorAll('.side-tab').forEach(function (btn) {
      var selected = btn.getAttribute('data-side') === activeSide;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
  }

  function scrollToSideEditor(block) {
    var card = $('side-config-card');
    if (card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ behavior: 'smooth', block: block || 'nearest' });
    }
  }

  function selectSide(sideKey, scrollToEditor) {
    if (!state.sides[sideKey]) return;
    activeSide = sideKey;
    syncSideInputs();
    renderPreviewSvg();
    updateComputedDisplays(currentModel);
    document.querySelectorAll('#spec-table-body tr[data-side]').forEach(function (tr) {
      tr.classList.toggle('is-active-side', tr.getAttribute('data-side') === activeSide);
    });
    if (scrollToEditor) scrollToSideEditor('nearest');
  }

  function updateTabBadges(model) {
    var warnLevelBySide = {};
    if (model && model.warnings) {
      model.warnings.forEach(function (w) {
        if (!w.side) return;
        if (w.level === 'error' || !warnLevelBySide[w.side]) {
          warnLevelBySide[w.side] = w.level;
        }
      });
    }

    catalog.SIDE_META.forEach(function (m) {
      var badge = $('badge-' + m.key);
      var alertDot = $('alert-' + m.key);
      var s = state.sides[m.key];

      if (alertDot) {
        alertDot.className = 'tab-alert' + (warnLevelBySide[m.key] ? (' ' + warnLevelBySide[m.key]) : '');
      }
      if (!badge) return;

      badge.classList.toggle('on', Boolean(s.enabled));
      if (!s.enabled) {
        badge.textContent = 'なし';
        return;
      }
      badge.textContent = s.angleDeg ? (fmtSigned(s.angleDeg) + '°') : 'ON';
    });
  }

  function renderWarnings(model) {
    var box = $('warnings-container');
    box.innerHTML = '';
    model.warnings.forEach(function (w) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'warning-item ' + w.level;
      var prefix = w.level === 'error' ? '【要修正】' : '【確認】';
      var jumpText = '';
      if (w.side) jumpText = '編集面を開く →';
      else if (w.target === 'print') jumpText = '縮尺設定を開く →';
      btn.innerHTML = '<span>' + escapeHtml(prefix + w.message) + '</span>' + (jumpText ? '<span class="warning-jump">' + jumpText + '</span>' : '');
      btn.addEventListener('click', function () {
        if (w.side) {
          selectSide(w.side, true);
          return;
        }
        var scaleEl = w.target === 'print' ? $('print-scale') : null;
        if (!scaleEl) return;
        if (typeof scaleEl.scrollIntoView === 'function') scaleEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (typeof scaleEl.focus === 'function') scaleEl.focus();
      });
      box.appendChild(btn);
    });
  }

  function renderSpecTable(model) {
    var b = model.basin;
    var r1 = geometry.round1;
    var rows = [
      '<tr class="is-basin">' +
        '<td>溜桝本体</td>' +
        '<td>' + escapeHtml(b.label) + '</td>' +
        '<td>外 ' + r1(b.outerW) + '×' + r1(b.outerD) + '×H' + r1(b.totalH) + '（内 ' + r1(b.innerW) + '×' + r1(b.innerD) + '×Hi' + r1(b.innerH) + '）</td>' +
        '<td>壁厚 t=' + r1(b.wallT) + 'mm</td>' +
        '<td>底版厚 tb=' + r1(b.bottomT) + 'mm</td>' +
      '</tr>'
    ];

    catalog.SIDE_META.forEach(function (m) {
      var s = model.sides[m.key];
      var activeCls = m.key === activeSide ? ' is-active-side' : '';
      if (!s.enabled) {
        rows.push('<tr class="spec-side-row is-off' + activeCls + '" data-side="' + m.key + '" tabindex="0"><td>' + escapeHtml(m.label) + '</td><td>接続なし</td><td>-</td><td>-</td><td>-</td></tr>');
        return;
      }
      var c = s.config;
      var posDetails = [];
      if (c.align !== 'center') posDetails.push(REF_LABELS[c.alignRef]);
      if (c.offset) posDetails.push(fmtSigned(c.offset));
      var posText = ALIGN_LABELS[c.align] + (posDetails.length ? ('（' + posDetails.join(' / ') + '）') : '');
      var angText = c.angleDeg !== 0 ? (' / 斜め ' + fmtSigned(c.angleDeg) + '°') : ' / 直角 0°';
      var taperPart = s.isTapered
        ? ('（壁摺付 ' + r1(s.maxTaperDeg) + '°・内幅 ' + r1(s.wallOpenInnerW) + '）')
        : (s.hasWallShift ? ('（内ズレ ' + r1(Math.abs(s.taperShiftL)) + '）') : '');
      var openText = '水路開口 ' + r1(s.projInnerW) + 'mm' + taperPart + ' / 下げ ' + r1(c.dropFromTop) + ' / 泥だめ ' + r1(s.sumpDepth) + 'mm';

      rows.push(
        '<tr class="spec-side-row' + activeCls + '" data-side="' + m.key + '" tabindex="0">' +
          '<td>' + escapeHtml(m.label) + '</td>' +
          '<td>' + escapeHtml(c.label) + '</td>' +
          '<td>外 ' + r1(c.outerW) + '×' + r1(c.outerH) + '（内 ' + r1(c.innerW) + '×' + r1(c.innerH) + '）</td>' +
          '<td>' + escapeHtml(posText + angText) + '</td>' +
          '<td>' + escapeHtml(openText) + '</td>' +
        '</tr>'
      );
    });

    $('spec-table-body').innerHTML = rows.join('');
  }

  function updateComputedDisplays(model) {
    var b = model.basin;
    var r1 = geometry.round1;
    $('basin-computed-summary').textContent = '外 ' + r1(b.outerW) + '×' + r1(b.outerD) + '×全高 ' + r1(b.totalH) + ' mm';
    $('basin-dims-summary').textContent = '内' + r1(b.innerW) + '×' + r1(b.innerD) + ' / t' + r1(b.wallT);
    $('meta-summary').textContent = state.projectNote ? state.projectNote.slice(0, 14) : '任意入力';

    var active = model.sides[activeSide];
    var activeMeta = getSideMeta(activeSide);
    $('active-side-pill').textContent = activeMeta.shortLabel;
    if (!active || !active.enabled) {
      $('active-side-summary').textContent = '接続なし';
      $('side-sump-display').textContent = '-';
      $('side-dims-summary').textContent = '接続なし';
      $('side-angle-calc').textContent = '';
      return;
    }

    var c = active.config;
    var angSummary = c.angleDeg !== 0 ? (fmtSigned(c.angleDeg) + '°') : '直角';
    $('active-side-summary').textContent = c.label + '（' + ALIGN_LABELS[c.align] + '・' + angSummary + '）';
    $('side-dims-summary').textContent = '外' + r1(c.outerW) + '×高' + r1(c.outerH) + ' / 内' + r1(c.innerW);
    $('side-sump-display').textContent = r1(active.sumpDepth) + ' mm';
    if (active.isTapered) {
      $('side-angle-calc').textContent = active.isParallelTaper
        ? ('壁内斜め摺り付け：' + r1(active.maxTaperDeg) + '°（平行シフト ' + r1(Math.abs(active.taperShiftL)) + ' mm ／ 内壁水路開口 ' + r1(active.wallOpenInnerW) + ' mm）')
        : ('壁内絞り込み：最大 ' + r1(active.maxTaperDeg) + '°（左 ' + r1(Math.abs(active.taperShiftL)) + ' / 右 ' + r1(Math.abs(active.taperShiftR)) + ' mm ／ 内壁水路開口 ' + r1(active.wallOpenInnerW) + ' mm）');
    } else if (active.angleDeg !== 0) {
      $('side-angle-calc').textContent =
        '斜め投影外幅：' + r1(active.projOuterW) + ' mm（直交時 ' + r1(c.outerW) + ' mm）／ 内壁側貫通ズレ：' + r1(Math.abs(active.taperShiftL)) + ' mm';
    } else {
      $('side-angle-calc').textContent = '直角接続（外壁水路開口：' + r1(active.projInnerW) + ' mm・摺り付けなし）';
    }
  }

  function applyZoom() {
    $('svg-stage').style.width = zoomPct + '%';
    $('zoom-label').textContent = zoomPct + '%';
    $('canvas-wrapper').classList.toggle('is-pannable', zoomPct > 100);
  }

  function applyPrintSpec(model) {
    var ps = model && model.printSpec;
    if (!ps) return;

    var stage = $('svg-stage');
    stage.style.setProperty('--print-max-h', ps.maxHmm + 'mm');
    if (ps.mode === 'scaled') {
      stage.classList.add('is-scaled-print');
      stage.style.setProperty('--print-svg-w', ps.printWmm + 'mm');
      stage.style.setProperty('--print-svg-h', ps.printHmm + 'mm');
    } else {
      stage.classList.remove('is-scaled-print');
      stage.style.removeProperty('--print-svg-w');
      stage.style.removeProperty('--print-svg-h');
    }

    var badge = $('print-scale-badge');
    if (ps.mode === 'scaled') {
      badge.textContent = ps.scaleText + '（' + ps.printWmm + '×' + ps.printHmm + 'mm）' + (ps.fitsPaper ? '' : ' ⚠用紙超過');
      badge.classList.toggle('is-overflow', !ps.fitsPaper);
    } else {
      badge.textContent = 'NON SCALE（' + ps.paperLabel + 'フィット）';
      badge.classList.remove('is-overflow');
    }

    var pageStyle = document.getElementById('dynamic-page-style');
    if (!pageStyle) {
      pageStyle = document.createElement('style');
      pageStyle.id = 'dynamic-page-style';
      document.head.appendChild(pageStyle);
    }
    pageStyle.textContent = '@page { size: ' + ps.cssPageSize + '; margin: 8mm; }';
  }

  function renderPreviewSvg() {
    if (!currentModel) return;
    $('svg-stage').innerHTML = renderer.renderSVG(currentModel, {
      includeStamp: true,
      activeSide: activeSide
    });
    applyZoom();
    applyPrintSpec(currentModel);
  }

  function renderAll() {
    currentModel = geometry.buildDrawingModel(state);
    saveState(state);
    updateTabBadges(currentModel);
    updateComputedDisplays(currentModel);
    renderWarnings(currentModel);
    renderSpecTable(currentModel);
    renderPreviewSvg();
  }

  function captureUndo(restoreMessage) {
    undoSnapshot = cloneState(state);
    undoRestoreMessage = restoreMessage;
  }

  function copyActiveSideTo(targetKeys, label) {
    captureUndo('コピー前の設定に戻しました。');
    var src = cloneState(state.sides[activeSide]);
    targetKeys.forEach(function (k) {
      state.sides[k] = cloneState(src);
    });
    renderAll();
    showToast(label, { allowUndo: true, duration: 6000 });
  }

  function formatCustomBasinLabel(basin) {
    return 'カスタム溜桝 ' + basin.innerW + '×' + basin.innerD;
  }

  function bindBasinEvents() {
    $('input-title').addEventListener('input', function (e) { state.title = e.target.value; renderAll(); });
    $('input-note').addEventListener('input', function (e) { state.projectNote = e.target.value; renderAll(); });

    $('basin-preset').addEventListener('change', function (e) {
      var id = e.target.value;
      state.basin.presetId = id;
      if (id !== 'custom') {
        var p = catalog.findBasinPreset(id);
        state.basin.label = p.name;
        applyFields(state.basin, p, BASIN_DIM_FIELDS);
      } else {
        state.basin.label = formatCustomBasinLabel(state.basin);
      }
      syncBasinInputs();
      renderAll();
    });

    BASIN_DIM_FIELDS.forEach(function (field) {
      var el = $('basin-' + field);
      el.addEventListener('input', function (e) {
        var val = parseNumericInput(e.target.value);
        if (val === null) return;
        state.basin[field] = val;
        if (state.basin.presetId === 'custom') {
          state.basin.label = formatCustomBasinLabel(state.basin);
        }
        renderAll();
      });
      el.addEventListener('blur', function () {
        if (!currentModel) return;
        var prev = state.basin[field];
        state.basin[field] = currentModel.basin[field];
        el.value = state.basin[field];
        if (state.basin.presetId === 'custom' && prev !== state.basin[field]) {
          state.basin.label = formatCustomBasinLabel(state.basin);
          renderAll();
          return;
        }
        saveState(state);
      });
    });
  }

  function bindSideSelectionEvents() {
    document.querySelectorAll('.side-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectSide(btn.getAttribute('data-side'), false);
      });
    });

    // Click any side view in the SVG preview to switch active tab
    $('svg-stage').addEventListener('click', function (e) {
      if (didPanCanvas) {
        didPanCanvas = false;
        return;
      }
      var target = e.target && e.target.closest ? e.target.closest('[data-side]') : null;
      if (!target) return;
      var key = target.getAttribute('data-side');
      if (key && key !== activeSide) {
        selectSide(key, false);
        showToast(getSideMeta(key).label + ' を選択しました');
      }
    });

    // Click or press Enter/Space on spec table row to switch editing face
    function handleSpecRowSelect(e) {
      var row = e.target && e.target.closest ? e.target.closest('tr[data-side]') : null;
      if (!row) return;
      var key = row.getAttribute('data-side');
      if (key) {
        selectSide(key, true);
        showToast(getSideMeta(key).label + ' を選択しました');
      }
    }
    $('spec-table-body').addEventListener('click', handleSpecRowSelect);
    $('spec-table-body').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleSpecRowSelect(e);
      }
    });

    $('btn-jump-side-editor').addEventListener('click', function () {
      scrollToSideEditor('start');
    });
  }

  function bindSideGutterEvents() {
    function setActiveSideEnabled(enabled) {
      state.sides[activeSide].enabled = Boolean(enabled);
      syncSideInputs();
      renderAll();
    }

    function applySidePreset(id) {
      var s = state.sides[activeSide];
      s.presetId = id;
      if (id !== 'custom') {
        var p = catalog.findGutterPreset(id);
        s.label = p.name;
        applyFields(s, p, SIDE_DIM_FIELDS);
      } else {
        s.label = '既設側溝（手動入力）';
      }
      syncSideInputs();
      renderAll();
    }

    $('side-enabled').addEventListener('change', function (e) {
      setActiveSideEnabled(e.target.checked);
    });
    $('btn-enable-side').addEventListener('click', function () {
      setActiveSideEnabled(true);
    });
    $('side-preset').addEventListener('change', function (e) {
      applySidePreset(e.target.value);
    });
    document.querySelectorAll('.gutter-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applySidePreset(btn.getAttribute('data-gutter'));
      });
    });
    $('side-label').addEventListener('input', function (e) {
      state.sides[activeSide].label = e.target.value;
      renderAll();
    });

    SIDE_NUM_FIELDS.forEach(function (field) {
      var el = $('side-' + field);
      el.addEventListener('input', function (e) {
        var val = parseNumericInput(e.target.value);
        if (val === null) return;
        state.sides[activeSide][field] = val;
        renderAll();
      });
      el.addEventListener('blur', function () {
        if (!currentModel) return;
        var clean = currentModel.sides[activeSide].config[field];
        state.sides[activeSide][field] = clean;
        el.value = clean;
        saveState(state);
      });
    });
  }

  function bindSidePlacementEvents() {
    document.querySelectorAll('.align-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.sides[activeSide].align = btn.getAttribute('data-align');
        syncSideInputs();
        renderAll();
      });
    });

    $('side-alignRef').addEventListener('change', function (e) {
      state.sides[activeSide].alignRef = e.target.value;
      renderAll();
    });

    $('side-angle-range').addEventListener('input', function (e) {
      setActiveAngle(Number(e.target.value) || 0, true);
    });
    $('side-angle').addEventListener('input', function (e) {
      var deg = parseNumericInput(e.target.value);
      if (deg === null) return;
      setActiveAngle(deg, false);
    });
    $('side-angle').addEventListener('blur', function () {
      if (!currentModel) return;
      var clean = currentModel.sides[activeSide].config.angleDeg;
      state.sides[activeSide].angleDeg = clean;
      $('side-angle').value = clean;
      $('side-angle-range').value = Math.max(-45, Math.min(45, clean));
      saveState(state);
    });
    document.querySelectorAll('.chip-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setActiveAngle(Number(btn.getAttribute('data-angle')) || 0, true);
      });
    });

    $('btn-copy-opposite').addEventListener('click', function () {
      var oppKey = OPPOSITE_SIDE[activeSide];
      copyActiveSideTo([oppKey], getSideMeta(activeSide).shortLabel + ' の設定を ' + getSideMeta(oppKey).shortLabel + ' へコピーしました');
    });

    $('btn-copy-all').addEventListener('click', function () {
      var others = Object.keys(OPPOSITE_SIDE).filter(function (k) { return k !== activeSide; });
      copyActiveSideTo(others, getSideMeta(activeSide).shortLabel + ' の設定を全4面へ反映しました');
    });
  }

  function bindSideEvents() {
    bindSideSelectionEvents();
    bindSideGutterEvents();
    bindSidePlacementEvents();
  }

  function setActiveAngle(rawDeg, syncNumericInput) {
    var deg = Math.max(-60, Math.min(60, rawDeg));
    state.sides[activeSide].angleDeg = deg;
    $('side-angle-range').value = Math.max(-45, Math.min(45, deg));
    if (syncNumericInput) $('side-angle').value = deg;
    syncAngleChips(deg);
    renderAll();
  }

  function notifyExport(message) {
    var suffix = hasBlockingErrors() ? '（※要修正エラーあり）' : '';
    showToast(message + suffix);
  }

  function bindActionEvents() {
    $('btn-zoom-in').addEventListener('click', function () { zoomPct = Math.min(240, zoomPct + 20); applyZoom(); });
    $('btn-zoom-out').addEventListener('click', function () { zoomPct = Math.max(60, zoomPct - 20); applyZoom(); });
    $('btn-zoom-fit').addEventListener('click', function () { zoomPct = 100; applyZoom(); });

    $('print-paper').addEventListener('change', function (e) {
      state.paperSize = e.target.value === 'A3' ? 'A3' : 'A4';
      renderAll();
    });
    $('print-scale').addEventListener('change', function (e) {
      var v = e.target.value;
      state.printScale = (v === 'auto-std' || v === 'fit') ? v : Number(v);
      renderAll();
    });

    $('btn-export-pdf').addEventListener('click', function () {
      var ps = currentModel && currentModel.printSpec;
      var scaleHint = (ps && ps.mode === 'scaled')
        ? ('「倍率100%（実際のサイズ）」で印刷すると ' + ps.scaleText + '（' + ps.paperLabel + '）で検尺できます')
        : '印刷画面を開きます。「PDFとして保存」を選択してください';
      notifyExport(scaleHint);
      setTimeout(function () { exporters.exportPDF(); }, 150);
    });
    $('btn-export-png').addEventListener('click', function () {
      notifyExport('PNG画像を生成しています...');
      exporters.exportPNG(currentModel, showToast, function () {
        notifyExport('PNG画像を保存しました');
      });
    });
    $('btn-export-svg').addEventListener('click', function () {
      exporters.exportSVG(currentModel);
      notifyExport('SVGファイルを保存しました');
    });
    $('btn-export-dxf').addEventListener('click', function () {
      exporters.exportDXF(currentModel);
      notifyExport('AutoCAD対応DXF（1:1 mm）を保存しました');
    });

    $('btn-reset').addEventListener('click', function () {
      captureUndo('リセット前の設定に戻しました。');
      state = createDefaultState();
      activeSide = 'top';
      zoomPct = 100;
      syncBasinInputs();
      syncSideInputs();
      renderAll();
      showToast('初期設定にリセットしました。', { allowUndo: true, duration: 6000 });
    });

    $('toast-undo-btn').addEventListener('click', function () {
      if (!undoSnapshot) return;
      state = undoSnapshot;
      undoSnapshot = null;
      syncBasinInputs();
      syncSideInputs();
      renderAll();
      showToast(undoRestoreMessage);
    });
  }

  function bindCanvasPanEvents() {
    var wrapper = $('canvas-wrapper');
    var panState = null;

    wrapper.addEventListener('mousedown', function (e) {
      if (zoomPct <= 100 || e.button !== 0) return;
      panState = { x: e.clientX, y: e.clientY, left: wrapper.scrollLeft, top: wrapper.scrollTop };
      didPanCanvas = false;
      wrapper.classList.add('is-panning');
    });
    window.addEventListener('mousemove', function (e) {
      if (!panState) return;
      var dx = e.clientX - panState.x;
      var dy = e.clientY - panState.y;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) didPanCanvas = true;
      wrapper.scrollLeft = panState.left - dx;
      wrapper.scrollTop = panState.top - dy;
    });
    window.addEventListener('mouseup', function () {
      if (!panState) return;
      panState = null;
      wrapper.classList.remove('is-panning');
      if (didPanCanvas) {
        setTimeout(function () { didPanCanvas = false; }, 0);
      }
    });
    wrapper.addEventListener('dblclick', function () {
      if (zoomPct === 100) return;
      zoomPct = 100;
      applyZoom();
      showToast('全体表示（100%）に戻しました');
    });
  }

  function init() {
    if (typeof global.matchMedia === 'function' && global.matchMedia('(max-width: 960px)').matches) {
      $('legend-details').open = false;
    }
    populateGroupedSelect($('basin-preset'), catalog.BASIN_PRESETS);
    populateGroupedSelect($('side-preset'), catalog.GUTTER_PRESETS);
    syncBasinInputs();
    syncSideInputs();
    bindBasinEvents();
    bindSideEvents();
    bindCanvasPanEvents();
    bindActionEvents();
    renderAll();
  }

  global.Tamemasu.stateUtil = {
    mergeStateWithDefaults: mergeStateWithDefaults,
    parseNumericInput: parseNumericInput
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
