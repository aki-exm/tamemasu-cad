/* global window, document, localStorage */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'tamemasu-cad-state-v1';
  var ALIGN_LABELS = { center: '中央揃え', left: '左端揃え', right: '右端揃え' };
  var REF_LABELS = { outer: '外形基準', inner: '内壁基準' };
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
      basin: basin,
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
      return (parsed && parsed.basin && parsed.sides) ? parsed : createDefaultState();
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

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function syncBasinInputs() {
    $('input-title').value = state.title || '';
    $('input-note').value = state.projectNote || '';
    $('basin-preset').value = state.basin.presetId || 'custom';
    BASIN_DIM_FIELDS.forEach(function (f) { $('basin-' + f).value = state.basin[f]; });

    var preset = catalog.findBasinPreset(state.basin.presetId);
    $('basin-preset-note').textContent = preset ? ('メモ：' + preset.note) : '';
  }

  function syncSideInputs() {
    var s = state.sides[activeSide];
    var meta = catalog.SIDE_META.find(function (m) { return m.key === activeSide; });

    $('side-enabled').checked = Boolean(s.enabled);
    $('side-enabled-text').textContent = meta.label + ' に側溝を接続する';
    $('side-edge-guide').textContent = '左=' + meta.leftEdgeLabel + ' ／ 右=' + meta.rightEdgeLabel;
    $('side-fields').classList.toggle('disabled', !s.enabled);

    $('side-preset').value = s.presetId || 'custom';
    $('side-label').value = s.label || '';
    SIDE_DIM_FIELDS.forEach(function (f) { $('side-' + f).value = s[f]; });
    $('side-alignRef').value = s.alignRef || 'outer';
    $('side-offset').value = s.offset || 0;
    $('side-dropFromTop').value = s.dropFromTop || 0;
    $('side-angle').value = s.angleDeg || 0;
    $('side-angle-range').value = Math.max(-45, Math.min(45, s.angleDeg || 0));

    document.querySelectorAll('.align-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-align') === s.align);
    });
    document.querySelectorAll('.side-tab').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-side') === activeSide);
    });
  }

  function updateTabBadges() {
    catalog.SIDE_META.forEach(function (m) {
      var badge = $('badge-' + m.key);
      if (!badge) return;
      var s = state.sides[m.key];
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
      var div = document.createElement('div');
      div.className = 'warning-item ' + w.level;
      div.textContent = (w.level === 'error' ? '【要修正】' : '【確認】') + w.message;
      box.appendChild(div);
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
      if (!s.enabled) {
        rows.push('<tr class="is-off"><td>' + escapeHtml(m.label) + '</td><td>接続なし</td><td>-</td><td>-</td><td>-</td></tr>');
        return;
      }
      var c = s.config;
      var offsetPart = c.offset ? (' / ' + fmtSigned(c.offset)) : '';
      var posText = ALIGN_LABELS[c.align] + '（' + REF_LABELS[c.alignRef] + offsetPart + '）';
      var angText = c.angleDeg !== 0 ? (' / 斜め ' + fmtSigned(c.angleDeg) + '°') : ' / 直角 0°';
      var shiftPart = Math.abs(s.shiftToInner) > 0.5 ? ('（内ズレ ' + r1(Math.abs(s.shiftToInner)) + '）') : '';
      var openText = '開口幅 ' + r1(s.projOuterW) + 'mm' + shiftPart + ' / 下げ ' + r1(c.dropFromTop) + ' / 泥だめ ' + r1(s.sumpDepth) + 'mm';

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

    $('spec-table-body').innerHTML = rows.join('');
  }

  function updateComputedDisplays(model) {
    var b = model.basin;
    var r1 = geometry.round1;
    $('basin-computed-summary').textContent = '外 ' + r1(b.outerW) + '×' + r1(b.outerD) + '×全高 ' + r1(b.totalH) + ' mm';

    var active = model.sides[activeSide];
    if (!active || !active.enabled) {
      $('side-sump-display').textContent = '-';
      $('side-angle-calc').textContent = '';
      return;
    }

    $('side-sump-display').textContent = r1(active.sumpDepth) + ' mm';
    $('side-angle-calc').textContent = active.angleDeg !== 0
      ? ('斜め投影開口幅：' + r1(active.projOuterW) + ' mm（直交時 ' + r1(active.config.outerW) + ' mm）／ 内壁側貫通ズレ：' + r1(Math.abs(active.shiftToInner)) + ' mm')
      : ('直角接続（壁面開口幅：' + r1(active.projOuterW) + ' mm）');
  }

  function applyZoom() {
    $('svg-stage').style.width = zoomPct + '%';
    $('zoom-label').textContent = zoomPct + '%';
  }

  function renderAll() {
    currentModel = geometry.buildDrawingModel(state);
    saveState(state);
    updateTabBadges();
    updateComputedDisplays(currentModel);
    renderWarnings(currentModel);
    renderSpecTable(currentModel);
    $('svg-stage').innerHTML = renderer.renderSVG(currentModel, { includeStamp: true });
    applyZoom();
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
        state.basin.label = 'カスタム溜桝 ' + state.basin.innerW + '×' + state.basin.innerD;
      }
      syncBasinInputs();
      renderAll();
    });

    BASIN_DIM_FIELDS.forEach(function (field) {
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
  }

  function bindSideEvents() {
    document.querySelectorAll('.side-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeSide = btn.getAttribute('data-side');
        syncSideInputs();
        updateComputedDisplays(currentModel);
      });
    });

    $('side-enabled').addEventListener('change', function (e) {
      state.sides[activeSide].enabled = e.target.checked;
      syncSideInputs();
      renderAll();
    });

    $('side-preset').addEventListener('change', function (e) {
      var id = e.target.value;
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
    });

    $('side-label').addEventListener('input', function (e) {
      state.sides[activeSide].label = e.target.value;
      renderAll();
    });

    SIDE_NUM_FIELDS.forEach(function (field) {
      $('side-' + field).addEventListener('input', function (e) {
        var val = Number(e.target.value);
        if (!Number.isFinite(val)) return;
        state.sides[activeSide][field] = val;
        renderAll();
      });
    });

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
        state.sides[activeSide].angleDeg = Number(btn.getAttribute('data-angle')) || 0;
        syncSideInputs();
        renderAll();
      });
    });
  }

  function bindActionEvents() {
    $('btn-zoom-in').addEventListener('click', function () { zoomPct = Math.min(240, zoomPct + 20); applyZoom(); });
    $('btn-zoom-out').addEventListener('click', function () { zoomPct = Math.max(60, zoomPct - 20); applyZoom(); });
    $('btn-zoom-fit').addEventListener('click', function () { zoomPct = 100; applyZoom(); });

    $('btn-export-pdf').addEventListener('click', function () {
      showToast('印刷画面を開きます。「PDFとして保存」を選択してください。');
      setTimeout(function () { exporters.exportPDF(); }, 120);
    });
    $('btn-export-png').addEventListener('click', function () {
      showToast('PNG画像を生成しています...');
      exporters.exportPNG(currentModel, showToast);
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
    bindBasinEvents();
    bindSideEvents();
    bindActionEvents();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
