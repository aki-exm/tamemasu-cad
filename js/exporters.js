/* global window, document, Blob, URL, Image */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

  var DEFAULT_DXF_SIDES = [
    { key: 'top', dxfLabel: 'SIDE-A (TOP)' },
    { key: 'right', dxfLabel: 'SIDE-B (RIGHT)' },
    { key: 'bottom', dxfLabel: 'SIDE-C (BOTTOM)' },
    { key: 'left', dxfLabel: 'SIDE-D (LEFT)' }
  ];

  function fmtNum(n) {
    return String(Math.round(n * 1000) / 1000);
  }

  function fmtDim(n) {
    var r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  }

  function fmtSignedDim(n) {
    return (n > 0 ? '+' : '') + fmtDim(n);
  }

  function toAsciiSafe(str) {
    // AutoCAD R12 (AC1009) ASCII safety for guaranteed zero mojibake across AutoCAD / Jw_cad / LibreCAD
    return String(str == null ? '' : str)
      .replace(/×/g, 'x')
      .replace(/°/g, 'deg')
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function makeFilename(model, ext) {
    var b = model.basin;
    var d = new Date();
    var ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    return 'tamemasu_' + Math.round(b.innerW) + 'x' + Math.round(b.innerD) + '_H' + Math.round(b.totalH) + '_' + ymd + '.' + ext;
  }

  function createDxfWriter(sheetH) {
    var entities = [];

    function cy(y) {
      return sheetH - y;
    }

    function addLine(x1, y1, x2, y2, layer) {
      entities.push(
        '0', 'LINE', '8', layer,
        '10', fmtNum(x1), '20', fmtNum(cy(y1)), '30', '0.0',
        '11', fmtNum(x2), '21', fmtNum(cy(y2)), '31', '0.0'
      );
    }

    function addRect(x, y, w, h, layer) {
      if (w <= 0 || h <= 0) return;
      addLine(x, y, x + w, y, layer);
      addLine(x + w, y, x + w, y + h, layer);
      addLine(x + w, y + h, x, y + h, layer);
      addLine(x, y + h, x, y, layer);
    }

    function addText(x, y, height, text, layer, hAlign) {
      var safe = toAsciiSafe(text);
      if (!safe) return;
      var align = hAlign || 0;
      entities.push(
        '0', 'TEXT', '8', layer,
        '10', fmtNum(x), '20', fmtNum(cy(y)), '30', '0.0',
        '40', fmtNum(height), '1', safe
      );
      if (align !== 0) {
        entities.push(
          '72', String(align),
          '11', fmtNum(x), '21', fmtNum(cy(y)), '31', '0.0'
        );
      }
    }

    function addDimH(x1, x2, refY, dimY, label, textH) {
      var dir = dimY >= refY ? 1 : -1;
      var tick = 7;
      var th = textH || 30;
      addLine(x1, refY + dir * 8, x1, dimY + dir * 16, 'DIM');
      addLine(x2, refY + dir * 8, x2, dimY + dir * 16, 'DIM');
      addLine(x1, dimY, x2, dimY, 'DIM');
      addLine(x1 - tick, dimY + tick, x1 + tick, dimY - tick, 'DIM');
      addLine(x2 - tick, dimY + tick, x2 + tick, dimY - tick, 'DIM');
      addText((x1 + x2) / 2, dir < 0 ? (dimY - 12) : (dimY + th + 6), th, label, 'DIM', 1);
    }

    function addDimV(y1, y2, refX, dimX, label, textH) {
      var dir = dimX >= refX ? 1 : -1;
      var tick = 7;
      var th = textH || 30;
      addLine(refX + dir * 8, y1, dimX + dir * 16, y1, 'DIM');
      addLine(refX + dir * 8, y2, dimX + dir * 16, y2, 'DIM');
      addLine(dimX, y1, dimX, y2, 'DIM');
      addLine(dimX - tick, y1 + tick, dimX + tick, y1 - tick, 'DIM');
      addLine(dimX - tick, y2 + tick, dimX + tick, y2 - tick, 'DIM');
      addText(dir < 0 ? (dimX - 14) : (dimX + 14), (y1 + y2) / 2 + th * 0.35, th, label, 'DIM', dir < 0 ? 2 : 0);
    }

    return {
      entities: entities,
      addLine: addLine,
      addRect: addRect,
      addText: addText,
      addDimH: addDimH,
      addDimV: addDimV
    };
  }

  function emitDxfPlanView(w, model) {
    var b = model.basin;
    var px = model.layout.plan.x;
    var py = model.layout.plan.y;
    var t = b.wallT;

    w.addRect(px, py, b.outerW, b.outerD, 'OUTLINE');
    w.addRect(px + t, py + t, b.innerW, b.innerD, 'HIDDEN');
    w.addText(px + b.outerW / 2, py + b.outerD / 2 - 14, 38, 'PLAN', 'TEXT', 1);
    w.addText(px + b.outerW / 2, py + b.outerD / 2 + 28, 28, 'IN ' + fmtDim(b.innerW) + 'x' + fmtDim(b.innerD), 'TEXT', 1);
    w.addText(px + b.outerW / 2, py + b.outerD / 2 + 64, 26, 'OUT ' + fmtDim(b.outerW) + 'x' + fmtDim(b.outerD), 'TEXT', 1);

    w.addText(px + b.outerW / 2, py + t * 0.65, 24, 'A', 'TEXT', 1);
    w.addText(px + b.outerW - t * 0.5, py + b.outerD / 2 + 8, 24, 'B', 'TEXT', 1);
    w.addText(px + b.outerW / 2, py + b.outerD - t * 0.35, 24, 'C', 'TEXT', 1);
    w.addText(px + t * 0.5, py + b.outerD / 2 + 8, 24, 'D', 'TEXT', 1);

    ['top', 'right', 'bottom', 'left'].forEach(function (k) {
      var s = model.sides[k];
      if (!s.enabled) return;
      var g = s.planGeom;
      // Through-wall tapered water channel opening
      w.addLine(px + g.outInnerL.x, py + g.outInnerL.y, px + g.inWallOpenL.x, py + g.inWallOpenL.y, 'OPENING');
      w.addLine(px + g.outInnerR.x, py + g.outInnerR.y, px + g.inWallOpenR.x, py + g.inWallOpenR.y, 'OPENING');
      w.addLine(px + g.outInnerL.x, py + g.outInnerL.y, px + g.outInnerR.x, py + g.outInnerR.y, 'OPENING');
      w.addLine(px + g.inWallOpenL.x, py + g.inWallOpenL.y, px + g.inWallOpenR.x, py + g.inWallOpenR.y, 'OPENING');
      // Outward gutter body (butted on outer basin wall)
      w.addLine(px + g.outOuterL.x, py + g.outOuterL.y, px + g.endOuterL.x, py + g.endOuterL.y, 'GUTTER');
      w.addLine(px + g.outOuterR.x, py + g.outOuterR.y, px + g.endOuterR.x, py + g.endOuterR.y, 'GUTTER');
      w.addLine(px + g.outOuterL.x, py + g.outOuterL.y, px + g.outOuterR.x, py + g.outOuterR.y, 'GUTTER');
      w.addLine(px + g.endOuterL.x, py + g.endOuterL.y, px + g.endOuterR.x, py + g.endOuterR.y, 'GUTTER');
      w.addLine(px + g.outInnerL.x, py + g.outInnerL.y, px + g.endInnerL.x, py + g.endInnerL.y, 'HIDDEN');
      w.addLine(px + g.outInnerR.x, py + g.outInnerR.y, px + g.endInnerR.x, py + g.endInnerR.y, 'HIDDEN');
      // Centerline (through-wall tapered + outward)
      w.addLine(px + g.inCenter.x, py + g.inCenter.y, px + g.outCenter.x, py + g.outCenter.y, 'CENTER');
      w.addLine(px + g.outCenter.x, py + g.outCenter.y, px + g.endCenter.x + g.dVec.x * 35, py + g.endCenter.y + g.dVec.y * 35, 'CENTER');

      var angLbl = s.angleDeg !== 0 ? ('ANG=' + fmtSignedDim(s.angleDeg) + 'deg') : 'ANG=0deg';
      var baseName = toAsciiSafe(s.config.presetId).toUpperCase();
      if (s.config.presetId === 'custom') {
        var rawLabel = String(s.config.label || '').trim();
        var isAsciiLabel = rawLabel.length > 0 && /^[\x20-\x7E]+$/.test(rawLabel);
        baseName = (isAsciiLabel ? rawLabel : 'CUSTOM') + ' ' + fmtDim(s.config.outerW) + 'x' + fmtDim(s.config.outerH);
      }
      var taperLbl = s.isTapered ? (' TAPER=' + fmtDim(s.maxTaperDeg) + 'deg') : '';
      var stubLbl = baseName + ' ' + angLbl + taperLbl;
      w.addText(px + g.endCenter.x + g.dVec.x * 65, py + g.endCenter.y + g.dVec.y * 65, 26, stubLbl, 'TEXT', 1);
    });

    function emitDxfPlanSpanH(refY, dir) {
      var innerY = refY + dir * 58;
      var outerY = refY + dir * 114;
      w.addDimH(px, px + t, refY, innerY, fmtDim(t), 24);
      w.addDimH(px + t, px + b.outerW - t, refY, innerY, fmtDim(b.innerW), 26);
      w.addDimH(px + b.outerW - t, px + b.outerW, refY, innerY, fmtDim(t), 24);
      w.addDimH(px, px + b.outerW, refY, outerY, fmtDim(b.outerW), 28);
    }

    function emitDxfPlanSpanV(refX, dir) {
      var innerX = refX + dir * 58;
      var outerX = refX + dir * 114;
      w.addDimV(py, py + t, refX, innerX, fmtDim(t), 24);
      w.addDimV(py + t, py + b.outerD - t, refX, innerX, fmtDim(b.innerD), 26);
      w.addDimV(py + b.outerD - t, py + b.outerD, refX, innerX, fmtDim(t), 24);
      w.addDimV(py, py + b.outerD, refX, outerX, fmtDim(b.outerD), 28);
    }

    if (!model.sides.bottom.enabled) {
      emitDxfPlanSpanH(py + b.outerD, 1);
    } else if (!model.sides.top.enabled) {
      emitDxfPlanSpanH(py, -1);
    }
    if (!model.sides.left.enabled) {
      emitDxfPlanSpanV(px, -1);
    } else if (!model.sides.right.enabled) {
      emitDxfPlanSpanV(px + b.outerW, 1);
    }
  }

  function emitDxfSideView(w, model, meta) {
    var b = model.basin;
    var side = model.sides[meta.key];
    var v = model.layout[meta.key];
    var ox = v.x;
    var oy = v.y;
    var vw = v.w;
    var vh = v.h;
    var t = b.wallT;

    w.addText(ox + vw / 2, oy - 186, 38, meta.dxfLabel, 'TEXT', 1);
    w.addRect(ox, oy, vw, vh, 'OUTLINE');
    w.addLine(ox + t, oy, ox + t, oy + b.innerH, 'HIDDEN');
    w.addLine(ox + vw - t, oy, ox + vw - t, oy + b.innerH, 'HIDDEN');
    w.addLine(ox + t, oy + b.innerH, ox + vw - t, oy + b.innerH, 'HIDDEN');

    if (side.enabled) {
      var openW = side.outerRight - side.outerLeft;
      var openH = side.openBottom - side.openTop;
      var waterW = side.wallOpenOuterR - side.wallOpenOuterL;
      var waterH = side.waterBottom - side.waterTop;

      w.addRect(ox + side.outerLeft, oy + side.openTop, openW, openH, 'GUTTER');
      if (waterW > 0 && waterH > 0) {
        w.addRect(ox + side.wallOpenOuterL, oy + side.waterTop, waterW, waterH, 'OPENING');
      }
      if (side.hasWallShift && waterH > 0 && side.wallOpenInnerW > 0) {
        w.addRect(ox + side.wallOpenInnerL, oy + side.waterTop, side.wallOpenInnerW, waterH, 'HIDDEN');
      }
      w.addLine(ox + side.uOuterCenter, oy - 24, ox + side.uOuterCenter, oy + side.openBottom + 24, 'CENTER');

      var innerTopY = oy - 68;
      if (side.wallOpenOuterL > 5) w.addDimH(ox, ox + side.wallOpenOuterL, oy, innerTopY, fmtDim(side.wallOpenOuterL), 24);
      if (waterW > 0) w.addDimH(ox + side.wallOpenOuterL, ox + side.wallOpenOuterR, oy, innerTopY, fmtDim(side.projInnerW), 26);
      if (vw - side.wallOpenOuterR > 5) w.addDimH(ox + side.wallOpenOuterR, ox + vw, oy, innerTopY, fmtDim(vw - side.wallOpenOuterR), 24);

      var outerTopY = oy - 122;
      if (side.outerLeft > 5) w.addDimH(ox, ox + side.outerLeft, oy, outerTopY, fmtDim(side.outerLeft), 25);
      w.addDimH(ox + side.outerLeft, ox + side.outerRight, oy, outerTopY, fmtDim(side.projOuterW), 27);
      if (vw - side.outerRight > 5) w.addDimH(ox + side.outerRight, ox + vw, oy, outerTopY, fmtDim(vw - side.outerRight), 25);

      var leftDimX = ox - 72;
      if (side.openTop > 1) w.addDimV(oy, oy + side.openTop, ox, leftDimX, fmtDim(side.openTop), 25);
      w.addDimV(oy + side.openTop, oy + side.openBottom, ox, leftDimX, fmtDim(openH), 27);
      if (b.innerH - side.openBottom > 1) w.addDimV(oy + side.openBottom, oy + b.innerH, ox, leftDimX, fmtDim(b.innerH - side.openBottom), 25);
      if (side.openBottom <= b.innerH + 0.5) w.addDimV(oy + b.innerH, oy + vh, ox, leftDimX, fmtDim(b.bottomT), 25);

      var rightInnerX = ox + vw + 64;
      if (side.waterBottom > 1) w.addDimV(oy, oy + side.waterBottom, ox + vw, rightInnerX, fmtDim(side.waterBottom), 25);
      if (side.sumpDepth > 1) w.addDimV(oy + side.waterBottom, oy + b.innerH, ox + vw, rightInnerX, fmtDim(side.sumpDepth), 25);

      var sideInfo = 'W=' + fmtDim(side.config.outerW) + ' (IN=' + fmtDim(side.config.innerW) + ') H=' + fmtDim(side.config.outerH);
      if (side.isTapered) {
        sideInfo += ' TAPER=' + fmtDim(side.maxTaperDeg) + 'deg IN_OPEN=' + fmtDim(side.wallOpenInnerW);
      } else if (side.angleDeg !== 0) {
        sideInfo += ' ANG=' + fmtSignedDim(side.angleDeg) + 'deg PROJ=' + fmtDim(side.projOuterW);
      }
      w.addText(ox + vw / 2, oy + vh + 196, 24, sideInfo, 'TEXT', 1);
    } else {
      w.addText(ox + vw / 2, oy + b.innerH / 2 + 10, 30, 'NO CONNECTION', 'TEXT', 1);
      w.addDimV(oy, oy + b.innerH, ox, ox - 72, fmtDim(b.innerH), 26);
      w.addDimV(oy + b.innerH, oy + vh, ox, ox - 72, fmtDim(b.bottomT), 26);
    }

    var rightOuterX = ox + vw + (side.enabled ? 168 : 78);
    w.addDimV(oy, oy + vh, ox + vw, rightOuterX, 'H=' + fmtDim(vh), 28);

    var botInnerY = oy + vh + 56;
    w.addDimH(ox, ox + t, oy + vh, botInnerY, fmtDim(t), 24);
    w.addDimH(ox + t, ox + vw - t, oy + vh, botInnerY, fmtDim(vw - t * 2), 26);
    w.addDimH(ox + vw - t, ox + vw, oy + vh, botInnerY, fmtDim(t), 24);
    w.addDimH(ox, ox + vw, oy + vh, oy + vh + 114, fmtDim(vw), 28);
  }

  function buildDxfHeaderAndTables(sheetW, sheetH) {
    return [
      '0', 'SECTION',
      '2', 'HEADER',
      '9', '$ACADVER', '1', 'AC1009',
      '9', '$MEASUREMENT', '70', '1',
      '9', '$LUNITS', '70', '2',
      '9', '$EXTMIN', '10', '0.0', '20', '0.0', '30', '0.0',
      '9', '$EXTMAX', '10', fmtNum(sheetW), '20', fmtNum(sheetH), '30', '0.0',
      '0', 'ENDSEC',

      '0', 'SECTION',
      '2', 'TABLES',
      '0', 'TABLE', '2', 'LTYPE', '70', '3',
      '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
      '0', 'LTYPE', '2', 'DASHED', '70', '0', '3', 'Dashed __ __ __', '72', '65', '73', '2', '40', '30.0', '49', '18.0', '49', '-12.0',
      '0', 'LTYPE', '2', 'CENTER', '70', '0', '3', 'Center ____ _ ____', '72', '65', '73', '4', '40', '54.0', '49', '28.0', '49', '-10.0', '49', '6.0', '49', '-10.0',
      '0', 'ENDTAB',

      '0', 'TABLE', '2', 'LAYER', '70', '8',
      '0', 'LAYER', '2', 'OUTLINE', '70', '0', '62', '7', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'HIDDEN', '70', '0', '62', '8', '6', 'DASHED',
      '0', 'LAYER', '2', 'OPENING', '70', '0', '62', '4', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'GUTTER', '70', '0', '62', '5', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'CENTER', '70', '0', '62', '1', '6', 'CENTER',
      '0', 'LAYER', '2', 'DIM', '70', '0', '62', '3', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'TEXT', '70', '0', '62', '2', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'FRAME', '70', '0', '62', '7', '6', 'CONTINUOUS',
      '0', 'ENDTAB',
      '0', 'ENDSEC'
    ];
  }

  // Generate AutoCAD R12 (AC1009) DXF in real 1:1 mm coordinates
  function generateDXF(model) {
    var sheetW = model.layout.sheetWidth;
    var sheetH = model.layout.sheetHeight;
    var w = createDxfWriter(sheetH);
    var L = model.layout;
    var b = model.basin;

    w.addRect(16, 16, sheetW - 32, sheetH - 32, 'FRAME');
    w.addLine(L.plan.x, L.top.y + L.top.h + 15, L.plan.x, L.plan.y - 15, 'CENTER');
    w.addLine(L.plan.x + L.plan.w, L.top.y + L.top.h + 15, L.plan.x + L.plan.w, L.plan.y - 15, 'CENTER');
    w.addLine(L.plan.x, L.plan.y + L.plan.h + 15, L.plan.x, L.bottom.y - 15, 'CENTER');
    w.addLine(L.plan.x + L.plan.w, L.plan.y + L.plan.h + 15, L.plan.x + L.plan.w, L.bottom.y - 15, 'CENTER');

    emitDxfPlanView(w, model);

    var sideMetaList = (Tamemasu.catalog && Tamemasu.catalog.SIDE_META) || DEFAULT_DXF_SIDES;
    for (var i = 0; i < sideMetaList.length; i++) {
      emitDxfSideView(w, model, sideMetaList[i]);
    }

    var sx = sheetW - 965;
    var sy = sheetH - 220;
    w.addRect(sx, sy, 920, 180, 'FRAME');
    w.addLine(sx, sy + 60, sx + 920, sy + 60, 'FRAME');
    w.addLine(sx, sy + 120, sx + 920, sy + 120, 'FRAME');
    var ps = model.printSpec;
    var printRef = ps ? (' / PDF ' + ps.scaleText + ' ' + ps.paperSize) : '';
    w.addText(sx + 20, sy + 42, 30, 'TAMEMASU 5-VIEW (UNIT: mm, CAD 1:1' + printRef + ')', 'TEXT', 0);
    w.addText(sx + 20, sy + 100, 24, 'BASIN IN=' + fmtDim(b.innerW) + 'x' + fmtDim(b.innerD) + ' OUT=' + fmtDim(b.outerW) + 'x' + fmtDim(b.outerD) + ' H=' + fmtDim(b.totalH) + ' WALL=' + fmtDim(b.wallT) + ' BOT=' + fmtDim(b.bottomT), 'TEXT', 0);
    w.addText(sx + 20, sy + 158, 22, 'LAYERS: OUTLINE / HIDDEN / OPENING / GUTTER / CENTER / DIM / TEXT / FRAME', 'TEXT', 0);

    var dxf = buildDxfHeaderAndTables(sheetW, sheetH)
      .concat(['0', 'SECTION', '2', 'ENTITIES'], w.entities, ['0', 'ENDSEC', '0', 'EOF']);

    // Official AutoCAD DXF uses CRLF line endings for broadest Windows/Jw_cad compatibility
    return dxf.join('\r\n') + '\r\n';
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 5000);
  }

  function exportDXF(model) {
    var blob = new Blob([generateDXF(model)], { type: 'application/dxf;charset=utf-8' });
    triggerDownload(blob, makeFilename(model, 'dxf'));
  }

  function exportSVG(model) {
    var svgText = Tamemasu.renderer.renderSVG(model, { includeStamp: true });
    var blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, makeFilename(model, 'svg'));
  }

  function computePngSize(sheetW, sheetH) {
    var scale = Math.min(1.4, 2600 / Math.max(sheetW, sheetH, 1));
    return {
      width: Math.max(1, Math.round(sheetW * scale)),
      height: Math.max(1, Math.round(sheetH * scale))
    };
  }

  function exportPNG(model, onError, onDone) {
    var svgText = Tamemasu.renderer.renderSVG(model, { includeStamp: true });
    var sheetW = model.layout.sheetWidth;
    var sheetH = model.layout.sheetHeight;
    var size = computePngSize(sheetW, sheetH);
    var outW = size.width;
    var outH = size.height;

    var url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
    var img = new Image();
    img.onload = function () {
      try {
        var canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (pngBlob) {
          if (pngBlob) {
            triggerDownload(pngBlob, makeFilename(model, 'png'));
            if (onDone) onDone();
          } else if (onError) {
            onError('PNGの生成に失敗しました。');
          }
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        if (onError) onError('PNG書き出しエラー: ' + err.message);
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      if (onError) onError('SVGからPNGへの変換に失敗しました。');
    };
    img.src = url;
  }

  function exportPDF() {
    global.print();
  }

  Tamemasu.exporters = {
    generateDXF: generateDXF,
    exportDXF: exportDXF,
    exportSVG: exportSVG,
    exportPNG: exportPNG,
    exportPDF: exportPDF,
    computePngSize: computePngSize,
    makeFilename: makeFilename
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tamemasu.exporters;
  }
})(typeof window !== 'undefined' ? window : globalThis);
