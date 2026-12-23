/* global window, document, localStorage */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'tamemasu-cad-state-v1';
  var catalog = global.Tamemasu.catalog;
  var geometry = global.Tamemasu.geometry;
  var renderer = global.Tamemasu.renderer;
  var exporters = global.Tamemasu.exporters;

  function makeSideFromPreset(presetId, overrides) {
    var p = catalog.findGutterPreset(presetId);
    var base = {
      enabled: false,
      presetId: p.id,
      label: p.name,
      outerW: p.outerW,
      innerW: p.innerW,
      outerH: p.outerH,
      innerH: p.innerH,
      lidT: p.lidT,
      bottomT: p.bottomT,
      align: 'center',
      alignRef: 'outer',
      offset: 0,
      dropFromTop: 0,
      angleDeg: 0
    };
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        base[k] = overrides[k];
      });
    }
    return base;
  }

  function createDefaultState() {
    var b = catalog.findBasinPreset('std-500');
    return {
      title: '溜桝（雨水桝）5面図',
      projectNote: '',
      basin: {
        presetId: b.id,
        label: b.name,
        innerW: b.innerW,
        innerD: b.innerD,
        wallT: b.wallT,
        innerH: b.innerH,
        bottomT: b.bottomT
      },
      sides: {
        top: makeSideFromPreset('jis-u300b', { enabled: true, align: 'left', angleDeg: 20 }),
        right: makeSideFromPreset('fpu-300x300', { enabled: true, align: 'center', angleDeg: 0 }),
        bottom: makeSideFromPreset('fpu-300x300', { enabled: false }),
        left: makeSideFromPreset('fpu-300x300', { enabled: true, align: 'center', angleDeg: 0 })
      }
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.basin || !parsed.sides) return createDefaultState();
      return parsed;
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

  function $(id) {
    return document.getElementById(id);
  }

  function populateGroupedSelect(selectEl, list) {
    selectEl.innerHTML = '';
    var groups = catalog.groupByCategory(list);
    groups.forEach(function (g) {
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

  var toastTimer = null;
  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2600);
  }

  function syncBasinInputs() {
    $('input-title').value = state.title || '';
    $('input-note').value = state.projectNote || '';
    $('basin-preset').value = state.basin.presetId || 'custom';
    $('basin-innerW').value = state.basin.innerW;
    $('basin-innerD').value = state.basin.innerD;
    $('basin-wallT').value = state.basin.wallT;
    $('basin-innerH').value = state.basin.innerH;
    $('basin-bottomT').value = state.basin.bottomT;

    var preset = catalog.findBasinPreset(state.basin.presetId);
    $('basin-preset-note').textContent = preset ? ('メモ：' + preset.note) : '';
  }

  function syncSideInputs() {
    var s = state.sides[activeSide];
    var meta = catalog.SIDE_META.filter(function (m) { return m.key === activeSide; })[0];

    $('side-enabled').checked = Boolean(s.enabled);
    $('side-enabled-text').textContent = meta.label + ' に側溝を接続する';
    $('side-edge-guide').textContent = '左=' + meta.leftEdgeLabel + ' ／ 右=' + meta.rightEdgeLabel;

    var fieldsWrap = $('side-fields');
    if (s.enabled) {
      fieldsWrap.classList.remove('disabled');
    } else {
      fieldsWrap.classList.add('disabled');
    }

    $('side-preset').value = s.presetId || 'custom';
    $('side-label').value = s.label || '';
    $('side-outerW').value = s.outerW;
    $('side-innerW').value = s.innerW;
    $('side-outerH').value = s.outerH;
    $('side-innerH').value = s.innerH;
    $('side-lidT').value = s.lidT;
    $('side-bottomT').value = s.bottomT;
    $('side-alignRef').value = s.alignRef || 'outer';
    $('side-offset').value = s.offset || 0;
    $('side-dropFromTop').value = s.dropFromTop || 0;
    $('side-angle').value = s.angleDeg || 0;
    $('side-angle-range').value = Math.max(-45, Math.min(45, s.angleDeg || 0));

    var alignBtns = document.querySelectorAll('.align-btn');
    alignBtns.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-align') === s.align);
    });

    var tabBtns = document.querySelectorAll('.side-tab');
    tabBtns.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-side') === activeSide);
    });
  }

  function updateTabBadges() {
    catalog.SIDE_META.forEach(function (m) {
      var badge = $('badge-' + m.key);
      var s = state.sides[m.key];
      if (!badge) return;
      if (s.enabled) {
        badge.textContent = s.angleDeg ? ((s.angleDeg > 0 ? '+' : '') + s.angleDeg + '°') : 'ON';
        badge.classList.add('on');
      } else {
        badge.textContent = 'なし';
        badge.classList.remove('on');
      }
    });
  }

  function renderWarnings(model) {
    var box = $('warnings-container');
    box.innerHTML = '';
    model.warnings.forEach(function (w) {
      var div = document.createElement('div');
      div.className = 'warning-item ' + w.level;
      div.textContent = (w.level === 'error' ? '【要修正】' : '【確認】') + w.message;
      box.appendChild(div);
    });
  }

  function renderSpecTable(model) {
    var tbody = $('spec-table-body');
    var b = model.basin;
    var r1 = geometry.round1;
    var alignMap = { center: '中央揃え', left: '左端揃え', right: '右端揃え' };
    var refMap = { outer: '外形基準', inner: '内壁基準' };

    var rows = [];
    rows.push(
      '<tr class="is-basin">' +
        '<td>溜桝本体</td>' +
        '<td>' + escapeHtml(b.label) + '</td>' +
        '<td>外 ' + r1(b.outerW) + '×' + r1(b.outerD) + '×H' + r1(b.totalH) + '（内 ' + r1(b.innerW) + '×' + r1(b.innerD) + '×Hi' + r1(b.innerH) + '）</td>' +
        '<td>壁厚 t=' + r1(b.wallT) + 'mm</td>' +
        '<td>底版厚 tb=' + r1(b.bottomT) + 'mm</td>' +
      '</tr>'
    );

    catalog.SIDE_META.forEach(function (m) {
      var s = model.sides[m.key];
      if (!s.enabled) {
        rows.push(
          '<tr class="is-off">' +
            '<td>' + escapeHtml(m.label) + '</td>' +
            '<td>接続なし</td>' +
            '<td>-</td>' +
            '<td>-</td>' +
            '<td>-</td>' +
          '</tr>'
        );
        return;
      }
      var c = s.config;
      var posText = alignMap[c.align] + '（' + refMap[c.alignRef] + (c.offset ? ' / ' + (c.offset > 0 ? '+' : '') + r1(c.offset) : '') + '）';
      var angText = c.angleDeg !== 0 ? (' / 斜め ' + (c.angleDeg > 0 ? '+' : '') + r1(c.angleDeg) + '°') : ' / 直角 0°';
      var openText = '開口幅 ' + r1(s.projOuterW) + 'mm' + (Math.abs(s.shiftToInner) > 0.5 ? '（内ズレ ' + r1(Math.abs(s.shiftToInner)) + '）' : '') + ' / 下げ ' + r1(c.dropFromTop) + ' / 泥だめ ' + r1(s.sumpDepth) + 'mm';

      rows.push(
        '<tr>' +
          '<td>' + escapeHtml(m.label) + '</td>' +
          '<td>' + escapeHtml(c.label) + '</td>' +
          '<td>外 ' + r1(c.outerW) + '×' + r1(c.outerH) + '（内 ' + r1(c.innerW) + '×' + r1(c.innerH) + '）</td>' +
          '<td>' + escapeHtml(posText + angText) + '</td>' +
          '<td>' + escapeHtml(openText) + '</td>' +
        '</tr>'
      );
    });

    tbody.innerHTML = rows.join('');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function updateComputedDisplays(model) {
    var b = model.basin;
    var r1 = geometry.round1;
    $('basin-computed-summary').textContent = '外 ' + r1(b.outerW) + '×' + r1(b.outerD) + '×全高 ' + r1(b.totalH) + ' mm';

    var active = model.sides[activeSide];
    if (active && active.enabled) {
      $('side-sump-display').textContent = r1(active.sumpDepth) + ' mm';
      if (active.angleDeg !== 0) {
        $('side-angle-calc').textContent =
          '斜め投影開口幅：' + r1(active.projOuterW) + ' mm（直交時 ' + r1(active.config.outerW) + ' mm）／ 内壁側貫通ズレ：' + r1(Math.abs(active.shiftToInner)) + ' mm';
      } else {
        $('side-angle-calc').textContent = '直角接続（壁面開口幅：' + r1(active.projOuterW) + ' mm）';
      }
    } else {
      $('side-sump-display').textContent = '-';
      $('side-angle-calc').textContent = '';
    }
  }

  function renderAll() {
    currentModel = geometry.buildDrawingModel(state);
    saveState(state);
    updateTabBadges();
    updateComputedDisplays(currentModel);
    renderWarnings(currentModel);
    renderSpecTable(currentModel);

    var svgMarkup = renderer.renderSVG(currentModel, { includeStamp: true });
    $('svg-stage').innerHTML = svgMarkup;
    applyZoom();
  }

  function applyZoom() {
    $('svg-stage').style.width = zoomPct + '%';
    $('zoom-label').textContent = zoomPct + '%';
  }

  function bindEvents() {
    // Title & Note
    $('input-title').addEventListener('input', function (e) {
      state.title = e.target.value;
      renderAll();
    });
    $('input-note').addEventListener('input', function (e) {
      state.projectNote = e.target.value;
      renderAll();
    });

    // Basin preset
    $('basin-preset').addEventListener('change', function (e) {
      var id = e.target.value;
      var p = catalog.findBasinPreset(id);
      state.basin.presetId = id;
      if (id !== 'custom') {
        state.basin.label = p.name;
        state.basin.innerW = p.innerW;
        state.basin.innerD = p.innerD;
        state.basin.wallT = p.wallT;
        state.basin.innerH = p.innerH;
        state.basin.bottomT = p.bottomT;
      } else {
        state.basin.label = 'カスタム溜桝 ' + state.basin.innerW + '×' + state.basin.innerD;
      }
      syncBasinInputs();
      renderAll();
    });

    // Basin manual numeric inputs
    ['innerW', 'innerD', 'wallT', 'innerH', 'bottomT'].forEach(function (field) {
      $('basin-' + field).addEventListener('input', function (e) {
        var val = Number(e.target.value);
        if (!Number.isFinite(val)) return;
        state.basin[field] = val;
        if (state.basin.presetId === 'custom') {
          state.basin.label = 'カスタム溜桝 ' + state.basin.innerW + '×' + state.basin.innerD;
        }
        renderAll();
      });
    });

    // Side tabs
    document.querySelectorAll('.side-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeSide = btn.getAttribute('data-side');
        syncSideInputs();
        updateComputedDisplays(currentModel);
      });
    });

    // Side enabled
    $('side-enabled').addEventListener('change', function (e) {
      state.sides[activeSide].enabled = e.target.checked;
      syncSideInputs();
      renderAll();
    });

    // Side preset
    $('side-preset').addEventListener('change', function (e) {
      var id = e.target.value;
      var p = catalog.findGutterPreset(id);
      var s = state.sides[activeSide];
      s.presetId = id;
      if (id !== 'custom') {
        s.label = p.name;
        s.outerW = p.outerW;
        s.innerW = p.innerW;
        s.outerH = p.outerH;
        s.innerH = p.innerH;
        s.lidT = p.lidT;
        s.bottomT = p.bottomT;
      } else {
        s.label = '既設側溝（手動入力）';
      }
      syncSideInputs();
      renderAll();
    });

    // Side label
    $('side-label').addEventListener('input', function (e) {
      state.sides[activeSide].label = e.target.value;
      renderAll();
    });

    // Side numeric fields
    ['outerW', 'innerW', 'outerH', 'innerH', 'lidT', 'bottomT', 'offset', 'dropFromTop'].forEach(function (field) {
      $('side-' + field).addEventListener('input', function (e) {
        var val = Number(e.target.value);
        if (!Number.isFinite(val)) return;
        state.sides[activeSide][field] = val;
        renderAll();
      });
    });

    // Align buttons
    document.querySelectorAll('.align-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.sides[activeSide].align = btn.getAttribute('data-align');
        syncSideInputs();
        renderAll();
      });
    });

    // Align reference
    $('side-alignRef').addEventListener('change', function (e) {
      state.sides[activeSide].alignRef = e.target.value;
      renderAll();
    });

    // Angle range & numeric & presets
    $('side-angle-range').addEventListener('input', function (e) {
      var deg = Number(e.target.value) || 0;
      state.sides[activeSide].angleDeg = deg;
      $('side-angle').value = deg;
      renderAll();
    });
    $('side-angle').addEventListener('input', function (e) {
      var deg = Number(e.target.value);
      if (!Number.isFinite(deg)) return;
      deg = Math.max(-60, Math.min(60, deg));
      state.sides[activeSide].angleDeg = deg;
      $('side-angle-range').value = Math.max(-45, Math.min(45, deg));
      renderAll();
    });
    document.querySelectorAll('.chip-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var deg = Number(btn.getAttribute('data-angle')) || 0;
        state.sides[activeSide].angleDeg = deg;
        syncSideInputs();
        renderAll();
      });
    });

    // Zoom controls
    $('btn-zoom-in').addEventListener('click', function () {
      zoomPct = Math.min(240, zoomPct + 20);
      applyZoom();
    });
    $('btn-zoom-out').addEventListener('click', function () {
      zoomPct = Math.max(60, zoomPct - 20);
      applyZoom();
    });
    $('btn-zoom-fit').addEventListener('click', function () {
      zoomPct = 100;
      applyZoom();
    });

    // Export actions
    $('btn-export-pdf').addEventListener('click', function () {
      showToast('印刷画面を開きます。「PDFとして保存」を選択してください。');
      setTimeout(function () { exporters.exportPDF(); }, 120);
    });
    $('btn-export-png').addEventListener('click', function () {
      showToast('PNG画像を生成しています...');
      exporters.exportPNG(currentModel, function (errMsg) {
        showToast(errMsg);
      });
    });
    $('btn-export-svg').addEventListener('click', function () {
      exporters.exportSVG(currentModel);
      showToast('SVGファイルを保存しました。');
    });
    $('btn-export-dxf').addEventListener('click', function () {
      exporters.exportDXF(currentModel);
      showToast('AutoCAD対応DXF（1:1 mm）を保存しました。');
    });
    $('btn-reset').addEventListener('click', function () {
      state = createDefaultState();
      activeSide = 'top';
      zoomPct = 100;
      syncBasinInputs();
      syncSideInputs();
      renderAll();
      showToast('初期設定にリセットしました。');
    });
  }

  function init() {
    populateGroupedSelect($('basin-preset'), catalog.BASIN_PRESETS);
    populateGroupedSelect($('side-preset'), catalog.GUTTER_PRESETS);
    syncBasinInputs();
    syncSideInputs();
    bindEvents();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
