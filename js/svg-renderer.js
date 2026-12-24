/* global window */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

  var ALIGN_LABELS = { center: '中央', left: '左端', right: '右端' };
  var DEFAULT_SIDE_META = [
    { key: 'top', label: '上側面（A面）', leftEdgeLabel: 'D側', rightEdgeLabel: 'B側' },
    { key: 'right', label: '右側面（B面）', leftEdgeLabel: 'A側', rightEdgeLabel: 'C側' },
    { key: 'bottom', label: '下側面（C面）', leftEdgeLabel: 'D側', rightEdgeLabel: 'B側' },
    { key: 'left', label: '左側面（D面）', leftEdgeLabel: 'A側', rightEdgeLabel: 'C側' }
  ];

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

  function fmtSigned(n) {
    return (n > 0 ? '+' : '') + fmt(n);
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

  function dimH(x1, x2, refY, dimY, label, fontSize) {
    var dir = dimY >= refY ? 1 : -1;
    var extOver = 16;
    var tick = 7;
    var fs = fontSize || 34;
    var ty = dir < 0 ? (dimY - 12) : (dimY + fs + 4);

    return [
      lineEl(x1, refY + dir * 8, x1, dimY + dir * extOver, 'dim-ext'),
      lineEl(x2, refY + dir * 8, x2, dimY + dir * extOver, 'dim-ext'),
      lineEl(x1, dimY, x2, dimY, 'dim-line'),
      lineEl(x1 - tick, dimY + tick, x1 + tick, dimY - tick, 'dim-tick'),
      lineEl(x2 - tick, dimY + tick, x2 + tick, dimY - tick, 'dim-tick'),
      textEl((x1 + x2) / 2, ty, label, 'dim-text', ' font-size="' + fs + '" text-anchor="middle"')
    ].join('\n');
  }

  function dimV(y1, y2, refX, dimX, label, fontSize) {
    var dir = dimX >= refX ? 1 : -1;
    var extOver = 16;
    var tick = 7;
    var fs = fontSize || 34;
    var tx = dir < 0 ? (dimX - 14) : (dimX + 14);
    var anchor = dir < 0 ? 'end' : 'start';

    return [
      lineEl(refX + dir * 8, y1, dimX + dir * extOver, y1, 'dim-ext'),
      lineEl(refX + dir * 8, y2, dimX + dir * extOver, y2, 'dim-ext'),
      lineEl(dimX, y1, dimX, y2, 'dim-line'),
      lineEl(dimX - tick, y1 + tick, dimX + tick, y1 - tick, 'dim-tick'),
      lineEl(dimX - tick, y2 + tick, dimX + tick, y2 - tick, 'dim-tick'),
      textEl(tx, (y1 + y2) / 2 + fs * 0.35, label, 'dim-text', ' font-size="' + fs + '" text-anchor="' + anchor + '"')
    ].join('\n');
  }

  function formatTaperAngles(s) {
    var l = Math.abs(s.taperDegL);
    var r = Math.abs(s.taperDegR);
    if (Math.abs(l - r) < 0.2) {
      return fmt(l) + '°';
    }
    return '左' + fmt(l) + '°・右' + fmt(r) + '°';
  }

  function renderPlanGutter(k, s, ox, oy) {
    var g = s.planGeom;
    function shift(pt) { return { x: ox + pt.x, y: oy + pt.y }; }

    var outOL = shift(g.outOuterL);
    var outOR = shift(g.outOuterR);
    var outIL = shift(g.outInnerL);
    var outIR = shift(g.outInnerR);
    var inWL = shift(g.inWallOpenL);
    var inWR = shift(g.inWallOpenR);
    var endOL = shift(g.endOuterL);
    var endOR = shift(g.endOuterR);
    var endIL = shift(g.endInnerL);
    var endIR = shift(g.endInnerR);
    var outC = shift(g.outCenter);
    var inC = shift(g.inCenter);
    var endC = shift(g.endCenter);

    var lblX = endC.x + g.dVec.x * 65;
    var lblY = endC.y + g.dVec.y * 65;
    var angText = s.angleDeg !== 0 ? (' [' + fmtSigned(s.angleDeg) + '°]') : '';
    var anchor = 'middle';
    if (k === 'right' && Math.abs(s.angleDeg) < 35) anchor = 'start';
    if (k === 'left' && Math.abs(s.angleDeg) < 35) anchor = 'end';

    var out = [
      // Outward gutter body (butted against outer basin face)
      polyEl([outOL, endOL, endOR, outOR], 'gutter-body-fill'),
      polyEl([outIL, endIL, endIR, outIR], 'gutter-water-fill'),
      // Through-wall tapered water channel opening inside basin wall thickness
      polyEl([outIL, outIR, inWR, inWL], 'gutter-cut-fill'),
      lineEl(outIL.x, outIL.y, inWL.x, inWL.y, 'gutter-cut-line'),
      lineEl(outIR.x, outIR.y, inWR.x, inWR.y, 'gutter-cut-line'),
      // Gutter outer walls & butt joint
      lineEl(outOL.x, outOL.y, endOL.x, endOL.y, 'gutter-outer-line'),
      lineEl(outOR.x, outOR.y, endOR.x, endOR.y, 'gutter-outer-line'),
      lineEl(outOL.x, outOL.y, outOR.x, outOR.y, 'gutter-outer-line'),
      lineEl(endOL.x, endOL.y, endOR.x, endOR.y, 'gutter-end-line'),
      // Gutter water channel lines outside basin
      lineEl(outIL.x, outIL.y, endIL.x, endIL.y, 'gutter-inner-line'),
      lineEl(outIR.x, outIR.y, endIR.x, endIR.y, 'gutter-inner-line'),
      // Centerline (in-wall tapered segment + outward segment)
      lineEl(inC.x, inC.y, outC.x, outC.y, 'center-line'),
      lineEl(outC.x, outC.y, endC.x + g.dVec.x * 35, endC.y + g.dVec.y * 35, 'center-line'),
      textEl(lblX, lblY, s.config.label + angText, 'gutter-label', ' text-anchor="' + anchor + '"')
    ];

    if (s.isTapered) {
      out.push(textEl(lblX, lblY + 34, '壁摺付 ' + formatTaperAngles(s) + '（内幅' + fmt(s.wallOpenInnerW) + '）', 'gutter-sublabel', ' text-anchor="' + anchor + '"'));
    } else if (s.angleDeg !== 0) {
      out.push(textEl(lblX, lblY + 34, '開口幅 ' + fmt(s.projInnerW), 'gutter-sublabel', ' text-anchor="' + anchor + '"'));
    }
    return out.join('\n');
  }

  function renderPlanView(model) {
    var basin = model.basin;
    var p = model.layout.plan;
    var ox = p.x;
    var oy = p.y;
    var t = basin.wallT;
    var parts = [
      '<g id="view-plan">',
      rectEl(ox, oy, basin.outerW, basin.outerD, 'basin-concrete'),
      rectEl(ox + t, oy + t, basin.innerW, basin.innerD, 'basin-void'),
      textEl(ox + p.w / 2, oy + p.h / 2 - 22, '平面図', 'plan-center-title', ' text-anchor="middle"'),
      textEl(ox + p.w / 2, oy + p.h / 2 + 22, '内 ' + fmt(basin.innerW) + '×' + fmt(basin.innerD), 'plan-center-sub', ' text-anchor="middle"'),
      textEl(ox + p.w / 2, oy + p.h / 2 + 58, '外 ' + fmt(basin.outerW) + '×' + fmt(basin.outerD), 'plan-center-sub', ' text-anchor="middle"')
    ];

    ['top', 'right', 'bottom', 'left'].forEach(function (k) {
      if (model.sides[k].enabled) {
        parts.push(renderPlanGutter(k, model.sides[k], ox, oy));
      }
    });

    parts.push(rectEl(ox, oy, basin.outerW, basin.outerD, 'basin-outline-stroke'));
    parts.push(rectEl(ox + t, oy + t, basin.innerW, basin.innerD, 'basin-inner-stroke'));

    // Place face tags inside inner void edges so openings never obscure them
    parts.push(textEl(ox + p.w / 2, oy + t + 32, 'A面(上)', 'face-tag', ' text-anchor="middle"'));
    parts.push(textEl(ox + p.w / 2, oy + p.h - t - 14, 'C面(下)', 'face-tag', ' text-anchor="middle"'));
    parts.push(textEl(ox + t + 14, oy + p.h / 2 + 10, 'D面', 'face-tag', ' text-anchor="start"'));
    parts.push(textEl(ox + p.w - t - 14, oy + p.h / 2 + 10, 'B面', 'face-tag', ' text-anchor="end"'));

    function emitPlanSpanH(refY, dir) {
      var innerY = refY + dir * 58;
      var outerY = refY + dir * 114;
      parts.push(dimH(ox, ox + t, refY, innerY, fmt(t), 26));
      parts.push(dimH(ox + t, ox + basin.outerW - t, refY, innerY, fmt(basin.innerW), 28));
      parts.push(dimH(ox + basin.outerW - t, ox + basin.outerW, refY, innerY, fmt(t), 26));
      parts.push(dimH(ox, ox + basin.outerW, refY, outerY, fmt(basin.outerW), 30));
    }

    function emitPlanSpanV(refX, dir) {
      var innerX = refX + dir * 58;
      var outerX = refX + dir * 114;
      parts.push(dimV(oy, oy + t, refX, innerX, fmt(t), 26));
      parts.push(dimV(oy + t, oy + basin.outerD - t, refX, innerX, fmt(basin.innerD), 28));
      parts.push(dimV(oy + basin.outerD - t, oy + basin.outerD, refX, innerX, fmt(t), 26));
      parts.push(dimV(oy, oy + basin.outerD, refX, outerX, fmt(basin.outerD), 30));
    }

    if (!model.sides.bottom.enabled) {
      emitPlanSpanH(oy + basin.outerD, 1);
    } else if (!model.sides.top.enabled) {
      emitPlanSpanH(oy, -1);
    }
    if (!model.sides.left.enabled) {
      emitPlanSpanV(ox, -1);
    } else if (!model.sides.right.enabled) {
      emitPlanSpanV(ox + basin.outerW, 1);
    }

    parts.push('</g>');
    return parts.join('\n');
  }

  function renderSideOpening(basin, s, ox, oy, w, h) {
    var openW = s.outerRight - s.outerLeft;
    var openH = s.openBottom - s.openTop;
    var waterW = s.wallOpenOuterR - s.wallOpenOuterL;
    var waterH = s.waterBottom - s.waterTop;
    var parts = [];

    // Outer gutter butt-joint profile
    parts.push(rectEl(ox + s.outerLeft, oy + s.openTop, openW, openH, 'side-opening-outer'));
    // Outer-face water channel opening (solid blue)
    if (waterW > 0 && waterH > 0) {
      parts.push(rectEl(ox + s.wallOpenOuterL, oy + s.waterTop, waterW, waterH, 'side-opening-water'));
    }
    // Inner-wall shifted/tapered water channel opening drawn on top (crisp orange dashed)
    if (s.hasWallShift && waterH > 0 && s.wallOpenInnerW > 0) {
      parts.push(rectEl(ox + s.wallOpenInnerL, oy + s.waterTop, s.wallOpenInnerW, waterH, 'diag-inner-opening'));
    }
    parts.push(lineEl(ox + s.uOuterCenter, oy - 24, ox + s.uOuterCenter, oy + s.openBottom + 24, 'center-line'));

    // Top 2-tier horizontal dims: inner = water channel opening, outer = outer gutter profile
    var innerTopY = oy - 68;
    if (s.wallOpenOuterL > 5) parts.push(dimH(ox, ox + s.wallOpenOuterL, oy, innerTopY, fmt(s.wallOpenOuterL), 25));
    if (waterW > 0) parts.push(dimH(ox + s.wallOpenOuterL, ox + s.wallOpenOuterR, oy, innerTopY, fmt(s.projInnerW), 27));
    if (w - s.wallOpenOuterR > 5) parts.push(dimH(ox + s.wallOpenOuterR, ox + w, oy, innerTopY, fmt(w - s.wallOpenOuterR), 25));

    var outerTopY = oy - 122;
    if (s.outerLeft > 5) parts.push(dimH(ox, ox + s.outerLeft, oy, outerTopY, fmt(s.outerLeft), 26));
    parts.push(dimH(ox + s.outerLeft, ox + s.outerRight, oy, outerTopY, fmt(s.projOuterW), 28));
    if (w - s.outerRight > 5) parts.push(dimH(ox + s.outerRight, ox + w, oy, outerTopY, fmt(w - s.outerRight), 26));

    // Left vertical dims: drop, outer gutter height, remaining inner depth, bottom slab thickness
    var leftDimX = ox - 72;
    if (s.openTop > 1) parts.push(dimV(oy, oy + s.openTop, ox, leftDimX, fmt(s.openTop), 26));
    parts.push(dimV(oy + s.openTop, oy + s.openBottom, ox, leftDimX, fmt(openH), 28));
    if (basin.innerH - s.openBottom > 1) {
      parts.push(dimV(oy + s.openBottom, oy + basin.innerH, ox, leftDimX, fmt(basin.innerH - s.openBottom), 26));
    }
    if (s.openBottom <= basin.innerH + 0.5) {
      parts.push(dimV(oy + basin.innerH, oy + h, ox, leftDimX, fmt(basin.bottomT), 26));
    }

    // Right inner vertical dims: invert depth (top to water bottom) + sump depth
    var rightInnerX = ox + w + 64;
    if (s.waterBottom > 1) parts.push(dimV(oy, oy + s.waterBottom, ox + w, rightInnerX, fmt(s.waterBottom), 26));
    if (s.sumpDepth > 1) parts.push(dimV(oy + s.waterBottom, oy + basin.innerH, ox + w, rightInnerX, fmt(s.sumpDepth), 26));

    var offsetStr = s.config.offset ? fmtSigned(s.config.offset) : '';
    var infoLine = s.config.label + '（' + ALIGN_LABELS[s.config.align] + offsetStr + '）';
    parts.push(textEl(ox + w / 2, oy + h + 196, infoLine, 'side-spec-note', ' text-anchor="middle"'));

    if (s.isTapered) {
      parts.push(textEl(ox + w / 2, oy + h + 232, '壁内摺付 ' + formatTaperAngles(s) + ' / 内壁開口 ' + fmt(s.wallOpenInnerW) + ' / 泥だめ ' + fmt(s.sumpDepth) + 'mm', 'side-angle-note', ' text-anchor="middle"'));
    } else if (s.angleDeg !== 0) {
      parts.push(textEl(ox + w / 2, oy + h + 232, '斜め接続 ' + fmtSigned(s.angleDeg) + '° / 投影外幅 ' + fmt(s.projOuterW) + ' / 内ズレ ' + fmt(Math.abs(s.taperShiftL)), 'side-angle-note', ' text-anchor="middle"'));
    } else {
      parts.push(textEl(ox + w / 2, oy + h + 232, '泥だめ ' + fmt(s.sumpDepth) + 'mm（内幅' + fmt(s.config.innerW) + '×外高' + fmt(s.config.outerH) + '）', 'side-sub-note', ' text-anchor="middle"'));
    }

    return parts.join('\n');
  }

  function renderSideView(model, sideMeta, activeSide) {
    var key = sideMeta.key;
    var basin = model.basin;
    var s = model.sides[key];
    var v = model.layout[key];
    var ox = v.x;
    var oy = v.y;
    var w = v.w;
    var h = v.h;
    var t = basin.wallT;
    var isActive = activeSide === key;

    var parts = [
      '<g id="view-' + key + '" class="clickable-view' + (isActive ? ' is-active-view' : '') + '" data-side="' + key + '">'
    ];

    if (isActive) {
      parts.push(rectEl(ox - 120, oy - 242, w + (s.enabled ? 345 : 250), h + 500, 'active-view-halo'));
    }

    parts.push(
      '<text x="' + f(ox + w / 2) + '" y="' + f(oy - 186) + '" class="' + (isActive ? 'view-title view-title-active' : 'view-title') + '" text-anchor="middle">' + esc(sideMeta.label) + (isActive ? '<tspan class="active-badge">【編集中】</tspan>' : '') + '</text>',
      textEl(ox, oy - 14, '◀ ' + sideMeta.leftEdgeLabel, 'edge-tag', ' text-anchor="start"'),
      textEl(ox + w, oy - 14, sideMeta.rightEdgeLabel + ' ▶', 'edge-tag', ' text-anchor="end"'),
      rectEl(ox, oy, w, h, 'side-body-fill'),
      rectEl(ox, oy + basin.innerH, w, basin.bottomT, 'basin-concrete-light'),
      lineEl(ox + t, oy, ox + t, oy + basin.innerH, 'hidden-line'),
      lineEl(ox + w - t, oy, ox + w - t, oy + basin.innerH, 'hidden-line'),
      lineEl(ox + t, oy + basin.innerH, ox + w - t, oy + basin.innerH, 'hidden-line')
    );

    if (s.enabled) {
      parts.push(renderSideOpening(basin, s, ox, oy, w, h));
    } else {
      parts.push(textEl(ox + w / 2, oy + basin.innerH / 2 + 12, '接続なし', 'no-conn-text', ' text-anchor="middle"'));
      parts.push(dimV(oy, oy + basin.innerH, ox, ox - 72, fmt(basin.innerH), 28));
      parts.push(dimV(oy + basin.innerH, oy + h, ox, ox - 72, fmt(basin.bottomT), 28));
    }

    var rightOuterX = ox + w + (s.enabled ? 168 : 78);
    parts.push(dimV(oy, oy + h, ox + w, rightOuterX, 'H=' + fmt(h), 28));
    parts.push(rectEl(ox, oy, w, h, 'basin-outline-stroke'));

    // Bottom 2-tier horizontal dims: inner = wallT / inner span / wallT, outer = total width
    var botInnerY = oy + h + 56;
    parts.push(dimH(ox, ox + t, oy + h, botInnerY, fmt(t), 25));
    parts.push(dimH(ox + t, ox + w - t, oy + h, botInnerY, fmt(w - t * 2), 27));
    parts.push(dimH(ox + w - t, ox + w, oy + h, botInnerY, fmt(t), 25));
    parts.push(dimH(ox, ox + w, oy + h, oy + h + 114, fmt(w), 30));
    parts.push('</g>');
    return parts.join('\n');
  }

  function renderProjectionGuides(model) {
    var L = model.layout;
    return [
      '<g id="projection-guides">',
      lineEl(L.plan.x, L.top.y + L.top.h + 15, L.plan.x, L.plan.y - 15, 'proj-guide'),
      lineEl(L.plan.x + L.plan.w, L.top.y + L.top.h + 15, L.plan.x + L.plan.w, L.plan.y - 15, 'proj-guide'),
      lineEl(L.plan.x, L.plan.y + L.plan.h + 15, L.plan.x, L.bottom.y - 15, 'proj-guide'),
      lineEl(L.plan.x + L.plan.w, L.plan.y + L.plan.h + 15, L.plan.x + L.plan.w, L.bottom.y - 15, 'proj-guide'),
      '</g>'
    ].join('\n');
  }

  function charWeight(ch) {
    return ch.charCodeAt(0) <= 0x7E ? 1 : 2;
  }

  function wrapLines(str, maxWeight, maxLines) {
    var text = String(str == null ? '' : str).replace(/\r?\n/g, ' ').trim();
    if (!text) return [''];
    var lines = [];
    var cur = '';
    var w = 0;

    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      var cw = charWeight(ch);
      if (w + cw > maxWeight) {
        if (lines.length + 1 >= maxLines) {
          lines.push(cur.slice(0, Math.max(1, cur.length - 1)) + '…');
          return lines;
        }
        lines.push(cur);
        cur = ch;
        w = cw;
      } else {
        cur += ch;
        w += cw;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function renderTitleStamp(model, sheetW, sheetH) {
    var b = model.basin;
    var boxW = 920;
    var boxH = 195;
    var x = sheetW - boxW - 45;
    var y = sheetH - boxH - 40;
    var today = new Date();
    var dateStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    var titleText = wrapLines(model.title || '溜桝（雨水桝）5面図', 26, 1)[0];
    var ps = model.printSpec;
    var scaleMeta = ps ? (ps.scaleText + ' (' + ps.paperLabel + ')  /  ') : '';
    var bodyText = wrapLines('溜桝：' + b.label + '（内 ' + fmt(b.innerW) + '×' + fmt(b.innerD) + ' / 外 ' + fmt(b.outerW) + '×' + fmt(b.outerD) + ' / 全高 ' + fmt(b.totalH) + ' / 壁厚 ' + fmt(b.wallT) + '）', 66, 1)[0];
    var noteRaw = model.projectNote ? ('備考：' + model.projectNote) : '※点線＝内壁・底版ライン / 橙破線＝壁内摺付・斜め接続時の内壁側水路開口';
    var noteLines = wrapLines(noteRaw, 70, 2);

    var parts = [
      '<g id="title-stamp">',
      rectEl(x, y, boxW, boxH, 'stamp-box'),
      lineEl(x, y + 60, x + boxW, y + 60, 'stamp-line'),
      lineEl(x, y + 116, x + boxW, y + 116, 'stamp-line'),
      textEl(x + 22, y + 43, titleText, 'stamp-title', ''),
      textEl(x + boxW - 22, y + 41, scaleMeta + '単位: mm  /  ' + dateStr, 'stamp-meta', ' text-anchor="end"'),
      textEl(x + 22, y + 97, bodyText, 'stamp-body', '')
    ];

    if (noteLines.length === 1) {
      parts.push(textEl(x + 22, y + 162, noteLines[0], 'stamp-note', ''));
    } else {
      parts.push(textEl(x + 22, y + 148, noteLines[0], 'stamp-note', ''));
      parts.push(textEl(x + 22, y + 178, noteLines[1], 'stamp-note', ''));
    }

    parts.push('</g>');
    return parts.join('\n');
  }

  var SVG_STYLES = [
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
    '.diag-inner-opening { fill: #fef3c7; fill-opacity: 0.22; stroke: #d97706; stroke-width: 5; stroke-dasharray: 16,10; }',
    '.dim-line { stroke: #334155; stroke-width: 3; }',
    '.dim-ext { stroke: #64748b; stroke-width: 2.2; }',
    '.dim-tick { stroke: #0f172a; stroke-width: 3.5; }',
    '.dim-text { fill: #0f172a; font-weight: 600; }',
    '.view-title { fill: #0f172a; font-size: 46px; font-weight: 700; }',
    '.view-title-active { fill: #0369a1; }',
    '.active-view-halo { fill: #f0f9ff; fill-opacity: 0.42; stroke: #0284c7; stroke-width: 4; stroke-dasharray: 22,12; rx: 24; ry: 24; }',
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

  function renderSVG(model, options) {
    var opts = options || {};
    var sideMetaList = (Tamemasu.catalog && Tamemasu.catalog.SIDE_META) || DEFAULT_SIDE_META;
    var sheetW = model.layout.sheetWidth;
    var sheetH = model.layout.sheetHeight;

    var body = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f(sheetW) + ' ' + f(sheetH) + '" width="' + f(sheetW) + '" height="' + f(sheetH) + '" preserveAspectRatio="xMidYMid meet">',
      '<defs>',
      '<style>' + SVG_STYLES + '</style>',
      '<pattern id="concreteHatch" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">',
      '<rect width="28" height="28" fill="#e2e8f0" />',
      '<line x1="0" y1="0" x2="0" y2="28" stroke="#cbd5e1" stroke-width="5" />',
      '</pattern>',
      '<pattern id="concreteHatchLight" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">',
      '<rect width="28" height="28" fill="#f1f5f9" />',
      '<line x1="0" y1="0" x2="0" y2="28" stroke="#cbd5e1" stroke-width="4" />',
      '</pattern>',
      '</defs>',
      rectEl(16, 16, sheetW - 32, sheetH - 32, 'sheet-frame'),
      renderProjectionGuides(model),
      renderPlanView(model)
    ];

    for (var i = 0; i < sideMetaList.length; i++) {
      body.push(renderSideView(model, sideMetaList[i], opts.activeSide || null));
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
