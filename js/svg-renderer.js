/* global window */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmt(n) {
    var r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  }

  function f(n) {
    return (Math.round(n * 100) / 100).toString();
  }

  function lineEl(x1, y1, x2, y2, cls, extra) {
    return '<line x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '" class="' + cls + '"' + (extra || '') + ' />';
  }

  function rectEl(x, y, w, h, cls, extra) {
    if (w <= 0 || h <= 0) return '';
    return '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(w) + '" height="' + f(h) + '" class="' + cls + '"' + (extra || '') + ' />';
  }

  function polyEl(pts, cls) {
    var s = pts.map(function (p) { return f(p.x) + ',' + f(p.y); }).join(' ');
    return '<polygon points="' + s + '" class="' + cls + '" />';
  }

  function textEl(x, y, text, cls, extra) {
    return '<text x="' + f(x) + '" y="' + f(y) + '" class="' + cls + '"' + (extra || '') + '>' + esc(text) + '</text>';
  }

  // Horizontal dimension line: from (x1, refY) to (x2, refY), dim line at y = dimY
  function dimH(x1, x2, refY, dimY, label, fontSize) {
    var out = [];
    var dir = dimY >= refY ? 1 : -1;
    var extOver = 16;
    var tick = 10;
    var fs = fontSize || 34;

    out.push(lineEl(x1, refY + dir * 8, x1, dimY + dir * extOver, 'dim-ext'));
    out.push(lineEl(x2, refY + dir * 8, x2, dimY + dir * extOver, 'dim-ext'));
    out.push(lineEl(x1, dimY, x2, dimY, 'dim-line'));
    // Architectural slash ticks
    out.push(lineEl(x1 - tick * 0.7, dimY + tick * 0.7, x1 + tick * 0.7, dimY - tick * 0.7, 'dim-tick'));
    out.push(lineEl(x2 - tick * 0.7, dimY + tick * 0.7, x2 + tick * 0.7, dimY - tick * 0.7, 'dim-tick'));

    var mx = (x1 + x2) / 2;
    var ty = dir < 0 ? (dimY - 12) : (dimY + fs + 4);
    out.push(textEl(mx, ty, label, 'dim-text', ' font-size="' + fs + '" text-anchor="middle"'));
    return out.join('\n');
  }

  // Vertical dimension line: from (refX, y1) to (refX, y2), dim line at x = dimX
  function dimV(y1, y2, refX, dimX, label, fontSize) {
    var out = [];
    var dir = dimX >= refX ? 1 : -1;
    var extOver = 16;
    var tick = 10;
    var fs = fontSize || 34;

    out.push(lineEl(refX + dir * 8, y1, dimX + dir * extOver, y1, 'dim-ext'));
    out.push(lineEl(refX + dir * 8, y2, dimX + dir * extOver, y2, 'dim-ext'));
    out.push(lineEl(dimX, y1, dimX, y2, 'dim-line'));
    out.push(lineEl(dimX - tick * 0.7, y1 + tick * 0.7, dimX + tick * 0.7, y1 - tick * 0.7, 'dim-tick'));
    out.push(lineEl(dimX - tick * 0.7, y2 + tick * 0.7, dimX + tick * 0.7, y2 - tick * 0.7, 'dim-tick'));

    var my = (y1 + y2) / 2;
    var tx = dir < 0 ? (dimX - 14) : (dimX + 14);
    var anchor = dir < 0 ? 'end' : 'start';
    out.push(textEl(tx, my + fs * 0.35, label, 'dim-text', ' font-size="' + fs + '" text-anchor="' + anchor + '"'));
    return out.join('\n');
  }

  function renderPlanView(model) {
    var basin = model.basin;
    var p = model.layout.plan;
    var ox = p.x;
    var oy = p.y;
    var t = basin.wallT;
    var parts = [];

    parts.push('<g id="view-plan">');

    // Concrete wall band (outer rect filled with hatch, inner rect filled white)
    parts.push(rectEl(ox, oy, basin.outerW, basin.outerD, 'basin-concrete'));
    parts.push(rectEl(ox + t, oy + t, basin.innerW, basin.innerD, 'basin-void'));

    // Inner plan title & size summary
    parts.push(textEl(ox + p.w / 2, oy + p.h / 2 - 22, '平面図', 'plan-center-title', ' text-anchor="middle"'));
    parts.push(textEl(ox + p.w / 2, oy + p.h / 2 + 22, '内 ' + fmt(basin.innerW) + '×' + fmt(basin.innerD), 'plan-center-sub', ' text-anchor="middle"'));
    parts.push(textEl(ox + p.w / 2, oy + p.h / 2 + 58, '外 ' + fmt(basin.outerW) + '×' + fmt(basin.outerD), 'plan-center-sub', ' text-anchor="middle"'));

    // Face code badges inside walls
    parts.push(textEl(ox + p.w / 2, oy + t * 0.62, 'A面(上)', 'face-tag', ' text-anchor="middle"'));
    parts.push(textEl(ox + p.w / 2, oy + p.h - t * 0.34, 'C面(下)', 'face-tag', ' text-anchor="middle"'));
    parts.push(textEl(ox + t * 0.5, oy + p.h / 2 + 10, 'D面', 'face-tag', ' text-anchor="middle"'));
    parts.push(textEl(ox + p.w - t * 0.5, oy + p.h / 2 + 10, 'B面', 'face-tag', ' text-anchor="middle"'));

    // Draw connected gutters & wall cutouts in Plan View
    var sideKeys = ['top', 'right', 'bottom', 'left'];
    for (var i = 0; i < sideKeys.length; i++) {
      var k = sideKeys[i];
      var s = model.sides[k];
      if (!s.enabled) continue;
      var g = s.planGeom;
      var shift = function (pt) { return { x: ox + pt.x, y: oy + pt.y }; };

      var outOL = shift(g.outOuterL);
      var outOR = shift(g.outOuterR);
      var outIL = shift(g.outInnerL);
      var outIR = shift(g.outInnerR);
      var inOL = shift(g.inOuterL);
      var inOR = shift(g.inOuterR);
      var inIL = shift(g.inInnerL);
      var inIR = shift(g.inInnerR);
      var endOL = shift(g.endOuterL);
      var endOR = shift(g.endOuterR);
      var endIL = shift(g.endInnerL);
      var endIR = shift(g.endInnerR);
      var inC = shift(g.inCenter);
      var endC = shift(g.endCenter);

      // Through-wall cutout polygon (outer wall to inner wall)
      parts.push(polyEl([outOL, outOR, inOR, inOL], 'gutter-cut-fill'));
      // Outward gutter body polygon
      parts.push(polyEl([outOL, endOL, endOR, outOR], 'gutter-body-fill'));
      // Inner water channel polygon (stub + through-wall)
      parts.push(polyEl([inIL, outIL, endIL, endIR, outIR, inIR], 'gutter-water-fill'));

      // Outer gutter edges (from inner wall through outer wall to stub end)
      parts.push(lineEl(inOL.x, inOL.y, outOL.x, outOL.y, 'gutter-cut-line'));
      parts.push(lineEl(inOR.x, inOR.y, outOR.x, outOR.y, 'gutter-cut-line'));
      parts.push(lineEl(outOL.x, outOL.y, endOL.x, endOL.y, 'gutter-outer-line'));
      parts.push(lineEl(outOR.x, outOR.y, endOR.x, endOR.y, 'gutter-outer-line'));
      parts.push(lineEl(endOL.x, endOL.y, endOR.x, endOR.y, 'gutter-end-line'));

      // Inner water channel lines
      parts.push(lineEl(inIL.x, inIL.y, endIL.x, endIL.y, 'gutter-inner-line'));
      parts.push(lineEl(inIR.x, inIR.y, endIR.x, endIR.y, 'gutter-inner-line'));

      // Centerline (dash-dot)
      parts.push(lineEl(inC.x, inC.y, endC.x + g.dVec.x * 35, endC.y + g.dVec.y * 35, 'center-line'));

      // Gutter label & angle callout near stub end
      var lblX = endC.x + g.dVec.x * 65;
      var lblY = endC.y + g.dVec.y * 65;
      var angText = s.angleDeg !== 0 ? (' [' + (s.angleDeg > 0 ? '+' : '') + fmt(s.angleDeg) + '°]') : '';
      var anchor = 'middle';
      if (k === 'right' && Math.abs(s.angleDeg) < 35) anchor = 'start';
      if (k === 'left' && Math.abs(s.angleDeg) < 35) anchor = 'end';
      parts.push(textEl(lblX, lblY, s.config.label + angText, 'gutter-label', ' text-anchor="' + anchor + '"'));
      if (s.angleDeg !== 0) {
        parts.push(textEl(lblX, lblY + 34, '開口幅 ' + fmt(s.projOuterW), 'gutter-sublabel', ' text-anchor="' + anchor + '"'));
      }
    }

    // Re-stroke basin outer & inner frame outlines clearly
    parts.push(rectEl(ox, oy, basin.outerW, basin.outerD, 'basin-outline-stroke'));
    parts.push(rectEl(ox + t, oy + t, basin.innerW, basin.innerD, 'basin-inner-stroke'));

    // Plan View dimensions (offset neatly outside walls where they don't clash)
    var dimPad = 78;
    if (!model.sides.bottom.enabled) {
      parts.push(dimH(ox, ox + basin.outerW, oy + basin.outerD, oy + basin.outerD + dimPad, fmt(basin.outerW), 32));
    } else if (!model.sides.top.enabled) {
      parts.push(dimH(ox, ox + basin.outerW, oy, oy - dimPad, fmt(basin.outerW), 32));
    }
    if (!model.sides.left.enabled) {
      parts.push(dimV(oy, oy + basin.outerD, ox, ox - dimPad, fmt(basin.outerD), 32));
    } else if (!model.sides.right.enabled) {
      parts.push(dimV(oy, oy + basin.outerD, ox + basin.outerW, ox + basin.outerW + dimPad, fmt(basin.outerD), 32));
    }

    parts.push('</g>');
    return parts.join('\n');
  }

  function renderSideView(model, sideMeta) {
    var key = sideMeta.key;
    var basin = model.basin;
    var s = model.sides[key];
    var v = model.layout[key];
    var ox = v.x;
    var oy = v.y;
    var w = v.w;
    var h = v.h;
    var t = basin.wallT;
    var parts = [];

    parts.push('<g id="view-' + key + '">');

    // View Title above top dimension area
    var titleY = oy - 135;
    parts.push(textEl(ox + w / 2, titleY, sideMeta.label, 'view-title', ' text-anchor="middle"'));

    // Edge orientation tags (e.g., D側 / B側)
    parts.push(textEl(ox, oy - 14, '◀ ' + sideMeta.leftEdgeLabel, 'edge-tag', ' text-anchor="start"'));
    parts.push(textEl(ox + w, oy - 14, sideMeta.rightEdgeLabel + ' ▶', 'edge-tag', ' text-anchor="end"'));

    // Basin body outline
    parts.push(rectEl(ox, oy, w, h, 'side-body-fill'));
    // Bottom slab shaded band
    parts.push(rectEl(ox, oy + basin.innerH, w, basin.bottomT, 'basin-concrete-light'));

    // Hidden lines: inner left wall, inner right wall, inner bottom
    parts.push(lineEl(ox + t, oy, ox + t, oy + basin.innerH, 'hidden-line'));
    parts.push(lineEl(ox + w - t, oy, ox + w - t, oy + basin.innerH, 'hidden-line'));
    parts.push(lineEl(ox + t, oy + basin.innerH, ox + w - t, oy + basin.innerH, 'hidden-line'));

    if (s.enabled) {
      var openW = s.outerRight - s.outerLeft;
      var openH = s.openBottom - s.openTop;
      var waterW = s.innerChanRight - s.innerChanLeft;
      var waterH = s.waterBottom - s.waterTop;

      // If diagonal connection, show inner-wall shifted opening as dashed orange box
      if (Math.abs(s.shiftToInner) > 0.5) {
        parts.push(rectEl(ox + s.innerFaceOuterLeft, oy + s.openTop, openW, openH, 'diag-inner-opening'));
      }

      // Outer face opening (gutter outer cutout)
      parts.push(rectEl(ox + s.outerLeft, oy + s.openTop, openW, openH, 'side-opening-outer'));
      // Water channel opening (inner width × inner height)
      if (waterW > 0 && waterH > 0) {
        parts.push(rectEl(ox + s.innerChanLeft, oy + s.waterTop, waterW, waterH, 'side-opening-water'));
      }

      // Centerline of opening
      parts.push(lineEl(ox + s.uOuterCenter, oy - 24, ox + s.uOuterCenter, oy + s.openBottom + 24, 'center-line'));

      // Chained top horizontal dimensions: left remain | opening width | right remain
      var topDimY = oy - 68;
      if (s.outerLeft > 5) {
        parts.push(dimH(ox, ox + s.outerLeft, oy, topDimY, fmt(s.outerLeft), 28));
      }
      parts.push(dimH(ox + s.outerLeft, ox + s.outerRight, oy, topDimY, fmt(s.projOuterW), 30));
      if (w - s.outerRight > 5) {
        parts.push(dimH(ox + s.outerRight, ox + w, oy, topDimY, fmt(w - s.outerRight), 28));
      }

      // Left vertical dimensions: dropFromTop (if >0), openH, sump/remaining
      var leftDimX = ox - 72;
      if (s.openTop > 1) {
        parts.push(dimV(oy, oy + s.openTop, ox, leftDimX, fmt(s.openTop), 28));
      }
      parts.push(dimV(oy + s.openTop, oy + s.openBottom, ox, leftDimX, fmt(openH), 30));
      if (basin.innerH - s.openBottom > 1) {
        parts.push(dimV(oy + s.openBottom, oy + basin.innerH, ox, leftDimX, fmt(basin.innerH - s.openBottom), 28));
      }

      // Right vertical dimensions: innerH + bottomT and totalH
      parts.push(dimV(oy, oy + h, ox + w, ox + w + 78, 'H=' + fmt(h), 30));

      // Caption below opening / view
      var alignMap = { center: '中央', left: '左端', right: '右端' };
      var infoLine = s.config.label + '（' + alignMap[s.config.align] + (s.config.offset ? (s.config.offset > 0 ? '+' : '') + fmt(s.config.offset) : '') + '）';
      parts.push(textEl(ox + w / 2, oy + h + 118, infoLine, 'side-spec-note', ' text-anchor="middle"'));
      if (s.angleDeg !== 0) {
        parts.push(textEl(ox + w / 2, oy + h + 154, '斜め接続 ' + (s.angleDeg > 0 ? '+' : '') + fmt(s.angleDeg) + '° / 投影開口幅 ' + fmt(s.projOuterW) + ' / ズレ ' + fmt(Math.abs(s.shiftToInner)), 'side-angle-note', ' text-anchor="middle"'));
      } else {
        parts.push(textEl(ox + w / 2, oy + h + 154, '泥だめ ' + fmt(s.sumpDepth) + 'mm（内幅' + fmt(s.config.innerW) + '×外高' + fmt(s.config.outerH) + '）', 'side-sub-note', ' text-anchor="middle"'));
      }
    } else {
      parts.push(textEl(ox + w / 2, oy + basin.innerH / 2 + 12, '接続なし', 'no-conn-text', ' text-anchor="middle"'));
      parts.push(dimV(oy, oy + h, ox + w, ox + w + 78, 'H=' + fmt(h), 30));
      parts.push(dimV(oy, oy + basin.innerH, ox, ox - 72, fmt(basin.innerH), 28));
      parts.push(dimV(oy + basin.innerH, oy + h, ox, ox - 72, fmt(basin.bottomT), 28));
    }

    // Re-stroke outer frame
    parts.push(rectEl(ox, oy, w, h, 'basin-outline-stroke'));

    // Bottom horizontal total width dimension
    parts.push(dimH(ox, ox + w, oy + h, oy + h + 66, fmt(w), 32));

    parts.push('</g>');
    return parts.join('\n');
  }

  function renderProjectionGuides(model) {
    var L = model.layout;
    var parts = ['<g id="projection-guides">'];
    // Vertical alignment guides between Top View, Plan View, and Bottom View
    parts.push(lineEl(L.plan.x, L.top.y + L.top.h + 15, L.plan.x, L.plan.y - 15, 'proj-guide'));
    parts.push(lineEl(L.plan.x + L.plan.w, L.top.y + L.top.h + 15, L.plan.x + L.plan.w, L.plan.y - 15, 'proj-guide'));
    parts.push(lineEl(L.plan.x, L.plan.y + L.plan.h + 15, L.plan.x, L.bottom.y - 15, 'proj-guide'));
    parts.push(lineEl(L.plan.x + L.plan.w, L.plan.y + L.plan.h + 15, L.plan.x + L.plan.w, L.bottom.y - 15, 'proj-guide'));
    parts.push('</g>');
    return parts.join('\n');
  }

  function renderTitleStamp(model, sheetW, sheetH) {
    var b = model.basin;
    var boxW = 920;
    var boxH = 195;
    var x = sheetW - boxW - 45;
    var y = sheetH - boxH - 40;
    var today = new Date();
    var dateStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

    var parts = ['<g id="title-stamp">'];
    parts.push(rectEl(x, y, boxW, boxH, 'stamp-box'));
    parts.push(lineEl(x, y + 66, x + boxW, y + 66, 'stamp-line'));
    parts.push(lineEl(x, y + 130, x + boxW, y + 130, 'stamp-line'));
    parts.push(textEl(x + 22, y + 46, model.title || '溜桝（雨水桝）5面図', 'stamp-title', ''));
    parts.push(textEl(x + boxW - 22, y + 44, '単位: mm  /  ' + dateStr, 'stamp-meta', ' text-anchor="end"'));
    parts.push(textEl(x + 22, y + 108, '溜桝：' + b.label + '（内 ' + fmt(b.innerW) + '×' + fmt(b.innerD) + ' / 外 ' + fmt(b.outerW) + '×' + fmt(b.outerD) + ' / 全高 ' + fmt(b.totalH) + ' / 壁厚 ' + fmt(b.wallT) + '）', 'stamp-body', ''));
    var note = model.projectNote ? ('備考：' + model.projectNote) : '※点線＝内壁・底版ライン / 橙破線＝斜め接続時の内壁側開口位置';
    parts.push(textEl(x + 22, y + 172, note, 'stamp-note', ''));
    parts.push('</g>');
    return parts.join('\n');
  }

  function renderSVG(model, options) {
    var opts = options || {};
    var sideMetaList = (Tamemasu.catalog && Tamemasu.catalog.SIDE_META) || [
      { key: 'top', label: '上側面（A面）', leftEdgeLabel: 'D側', rightEdgeLabel: 'B側' },
      { key: 'right', label: '右側面（B面）', leftEdgeLabel: 'A側', rightEdgeLabel: 'C側' },
      { key: 'bottom', label: '下側面（C面）', leftEdgeLabel: 'D側', rightEdgeLabel: 'B側' },
      { key: 'left', label: '左側面（D面）', leftEdgeLabel: 'A側', rightEdgeLabel: 'C側' }
    ];

    var sheetW = model.layout.totalWidth;
    var sheetH = model.layout.totalHeight + 230; // Extra bottom band for title stamp
    var svgStyles = [
      'svg { font-family: "Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif; background: #ffffff; }',
      '.sheet-frame { fill: #ffffff; stroke: #1e293b; stroke-width: 6; }',
      '.basin-concrete { fill: url(#concreteHatch); stroke: #0f172a; stroke-width: 7; }',
      '.basin-concrete-light { fill: url(#concreteHatchLight); stroke: none; }',
      '.basin-void { fill: #ffffff; stroke: #334155; stroke-width: 4; }',
      '.side-body-fill { fill: #ffffff; stroke: #0f172a; stroke-width: 7; }',
      '.basin-outline-stroke { fill: none; stroke: #0f172a; stroke-width: 7; }',
      '.basin-inner-stroke { fill: none; stroke: #334155; stroke-width: 4; }',
      '.hidden-line { stroke: #64748b; stroke-width: 3.5; stroke-dasharray: 18,12; }',
      '.proj-guide { stroke: #cbd5e1; stroke-width: 2.5; stroke-dasharray: 10,14; }',
      '.center-line { stroke: #dc2626; stroke-width: 3; stroke-dasharray: 28,10,6,10; }',
      '.gutter-cut-fill { fill: #e0f2fe; fill-opacity: 0.92; stroke: none; }',
      '.gutter-body-fill { fill: #f1f5f9; stroke: none; }',
      '.gutter-water-fill { fill: #bae6fd; fill-opacity: 0.65; stroke: none; }',
      '.gutter-cut-line { stroke: #0369a1; stroke-width: 6; }',
      '.gutter-outer-line { stroke: #0369a1; stroke-width: 5.5; }',
      '.gutter-inner-line { stroke: #0284c7; stroke-width: 3.5; stroke-dasharray: 16,10; }',
      '.gutter-end-line { stroke: #0369a1; stroke-width: 4; stroke-dasharray: 14,8; }',
      '.side-opening-outer { fill: #e0f2fe; fill-opacity: 0.85; stroke: #0369a1; stroke-width: 6; }',
      '.side-opening-water { fill: #7dd3fc; fill-opacity: 0.45; stroke: #0284c7; stroke-width: 3.5; }',
      '.diag-inner-opening { fill: #fef3c7; fill-opacity: 0.45; stroke: #d97706; stroke-width: 4.5; stroke-dasharray: 16,10; }',
      '.dim-line { stroke: #334155; stroke-width: 3; }',
      '.dim-ext { stroke: #64748b; stroke-width: 2.2; }',
      '.dim-tick { stroke: #0f172a; stroke-width: 3.5; }',
      '.dim-text { fill: #0f172a; font-weight: 600; }',
      '.view-title { fill: #0f172a; font-size: 46px; font-weight: 700; }',
      '.plan-center-title { fill: #0f172a; font-size: 42px; font-weight: 700; }',
      '.plan-center-sub { fill: #334155; font-size: 30px; font-weight: 600; }',
      '.face-tag { fill: #1e293b; font-size: 28px; font-weight: 700; }',
      '.edge-tag { fill: #475569; font-size: 26px; font-weight: 600; }',
      '.gutter-label { fill: #0369a1; font-size: 32px; font-weight: 700; }',
      '.gutter-sublabel { fill: #b45309; font-size: 28px; font-weight: 700; }',
      '.side-spec-note { fill: #0f172a; font-size: 30px; font-weight: 600; }',
      '.side-sub-note { fill: #475569; font-size: 26px; }',
      '.side-angle-note { fill: #b45309; font-size: 27px; font-weight: 700; }',
      '.no-conn-text { fill: #94a3b8; font-size: 36px; font-weight: 600; }',
      '.stamp-box { fill: #f8fafc; stroke: #1e293b; stroke-width: 4.5; }',
      '.stamp-line { stroke: #94a3b8; stroke-width: 2.5; }',
      '.stamp-title { fill: #0f172a; font-size: 36px; font-weight: 700; }',
      '.stamp-meta { fill: #475569; font-size: 28px; font-weight: 600; }',
      '.stamp-body { fill: #1e293b; font-size: 26px; font-weight: 600; }',
      '.stamp-note { fill: #475569; font-size: 24px; }'
    ].join('\n');

    var body = [];
    body.push('<?xml version="1.0" encoding="UTF-8"?>');
    body.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f(sheetW) + ' ' + f(sheetH) + '" width="' + f(sheetW) + '" height="' + f(sheetH) + '" preserveAspectRatio="xMidYMid meet">');
    body.push('<defs>');
    body.push('<style>' + svgStyles + '</style>');
    body.push('<pattern id="concreteHatch" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">');
    body.push('<rect width="28" height="28" fill="#e2e8f0" />');
    body.push('<line x1="0" y1="0" x2="0" y2="28" stroke="#cbd5e1" stroke-width="5" />');
    body.push('</pattern>');
    body.push('<pattern id="concreteHatchLight" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">');
    body.push('<rect width="28" height="28" fill="#f1f5f9" />');
    body.push('<line x1="0" y1="0" x2="0" y2="28" stroke="#cbd5e1" stroke-width="4" />');
    body.push('</pattern>');
    body.push('</defs>');

    // White background & border frame
    body.push(rectEl(16, 16, sheetW - 32, sheetH - 32, 'sheet-frame'));

    body.push(renderProjectionGuides(model));
    body.push(renderPlanView(model));
    for (var i = 0; i < sideMetaList.length; i++) {
      body.push(renderSideView(model, sideMetaList[i]));
    }
    if (opts.includeStamp !== false) {
      body.push(renderTitleStamp(model, sheetW, sheetH));
    }

    body.push('</svg>');
    return body.join('\n');
  }

  Tamemasu.renderer = {
    renderSVG: renderSVG
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tamemasu.renderer;
  }
})(typeof window !== 'undefined' ? window : globalThis);
