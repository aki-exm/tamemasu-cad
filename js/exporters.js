/* global window, document, Blob, URL, Image */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

  function fmtNum(n) {
    var r = Math.round(n * 1000) / 1000;
    return String(r);
  }

  function fmtDim(n) {
    var r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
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

  // Generate AutoCAD R12 (AC1009) DXF in real 1:1 mm coordinates
  function generateDXF(model) {
    var sheetW = model.layout.totalWidth;
    var sheetH = model.layout.totalHeight + 230;
    var entities = [];

    // Convert screen coordinates (+Y down) to CAD coordinates (+Y up)
    function cy(y) {
      return sheetH - y;
    }

    function addLine(x1, y1, x2, y2, layer) {
      entities.push(
        '0', 'LINE',
        '8', layer,
        '10', fmtNum(x1),
        '20', fmtNum(cy(y1)),
        '30', '0.0',
        '11', fmtNum(x2),
        '21', fmtNum(cy(y2)),
        '31', '0.0'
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
      // hAlign: 0=left, 1=center, 2=right
      var align = hAlign || 0;
      entities.push(
        '0', 'TEXT',
        '8', layer,
        '10', fmtNum(x),
        '20', fmtNum(cy(y)),
        '30', '0.0',
        '40', fmtNum(height),
        '1', safe
      );
      if (align !== 0) {
        entities.push(
          '72', String(align),
          '11', fmtNum(x),
          '21', fmtNum(cy(y)),
          '31', '0.0'
        );
      }
    }

    function addDimH(x1, x2, refY, dimY, label, textH) {
      var dir = dimY >= refY ? 1 : -1;
      var extOver = 16;
      var tick = 10;
      var th = textH || 30;
      addLine(x1, refY + dir * 8, x1, dimY + dir * extOver, 'DIM');
      addLine(x2, refY + dir * 8, x2, dimY + dir * extOver, 'DIM');
      addLine(x1, dimY, x2, dimY, 'DIM');
      addLine(x1 - tick * 0.7, dimY + tick * 0.7, x1 + tick * 0.7, dimY - tick * 0.7, 'DIM');
      addLine(x2 - tick * 0.7, dimY + tick * 0.7, x2 + tick * 0.7, dimY - tick * 0.7, 'DIM');
      var mx = (x1 + x2) / 2;
      var ty = dir < 0 ? (dimY - 12) : (dimY + th + 6);
      addText(mx, ty, th, label, 'DIM', 1);
    }

    function addDimV(y1, y2, refX, dimX, label, textH) {
      var dir = dimX >= refX ? 1 : -1;
      var extOver = 16;
      var tick = 10;
      var th = textH || 30;
      addLine(refX + dir * 8, y1, dimX + dir * extOver, y1, 'DIM');
      addLine(refX + dir * 8, y2, dimX + dir * extOver, y2, 'DIM');
      addLine(dimX, y1, dimX, y2, 'DIM');
      addLine(dimX - tick * 0.7, y1 + tick * 0.7, dimX + tick * 0.7, y1 - tick * 0.7, 'DIM');
      addLine(dimX - tick * 0.7, y2 + tick * 0.7, dimX + tick * 0.7, y2 - tick * 0.7, 'DIM');
      var my = (y1 + y2) / 2 + th * 0.35;
      var tx = dir < 0 ? (dimX - 14) : (dimX + 14);
      addText(tx, my, th, label, 'DIM', dir < 0 ? 2 : 0);
    }

    // Outer drawing border
    addRect(16, 16, sheetW - 32, sheetH - 32, 'FRAME');

    var b = model.basin;
    var L = model.layout;
    var t = b.wallT;

    // Projection guides
    addLine(L.plan.x, L.top.y + L.top.h + 15, L.plan.x, L.plan.y - 15, 'CENTER');
    addLine(L.plan.x + L.plan.w, L.top.y + L.top.h + 15, L.plan.x + L.plan.w, L.plan.y - 15, 'CENTER');
    addLine(L.plan.x, L.plan.y + L.plan.h + 15, L.plan.x, L.bottom.y - 15, 'CENTER');
    addLine(L.plan.x + L.plan.w, L.plan.y + L.plan.h + 15, L.plan.x + L.plan.w, L.bottom.y - 15, 'CENTER');

    // PLAN VIEW
    var px = L.plan.x;
    var py = L.plan.y;
    addRect(px, py, b.outerW, b.outerD, 'OUTLINE');
    addRect(px + t, py + t, b.innerW, b.innerD, 'HIDDEN');
    addText(px + b.outerW / 2, py + b.outerD / 2 - 14, 38, 'PLAN', 'TEXT', 1);
    addText(px + b.outerW / 2, py + b.outerD / 2 + 28, 28, 'IN ' + fmtDim(b.innerW) + 'x' + fmtDim(b.innerD), 'TEXT', 1);
    addText(px + b.outerW / 2, py + b.outerD / 2 + 64, 26, 'OUT ' + fmtDim(b.outerW) + 'x' + fmtDim(b.outerD), 'TEXT', 1);

    // Side labels on plan
    addText(px + b.outerW / 2, py + t * 0.65, 24, 'A', 'TEXT', 1);
    addText(px + b.outerW - t * 0.5, py + b.outerD / 2 + 8, 24, 'B', 'TEXT', 1);
    addText(px + b.outerW / 2, py + b.outerD - t * 0.35, 24, 'C', 'TEXT', 1);
    addText(px + t * 0.5, py + b.outerD / 2 + 8, 24, 'D', 'TEXT', 1);

    // Plan View gutters
    var sideKeys = ['top', 'right', 'bottom', 'left'];
    for (var i = 0; i < sideKeys.length; i++) {
      var k = sideKeys[i];
      var s = model.sides[k];
      if (!s.enabled) continue;
      var g = s.planGeom;
      addLine(px + g.inOuterL.x, py + g.inOuterL.y, px + g.outOuterL.x, py + g.outOuterL.y, 'OPENING');
      addLine(px + g.inOuterR.x, py + g.inOuterR.y, px + g.outOuterR.x, py + g.outOuterR.y, 'OPENING');
      addLine(px + g.outOuterL.x, py + g.outOuterL.y, px + g.endOuterL.x, py + g.endOuterL.y, 'GUTTER');
      addLine(px + g.outOuterR.x, py + g.outOuterR.y, px + g.endOuterR.x, py + g.endOuterR.y, 'GUTTER');
      addLine(px + g.endOuterL.x, py + g.endOuterL.y, px + g.endOuterR.x, py + g.endOuterR.y, 'GUTTER');
      addLine(px + g.inInnerL.x, py + g.inInnerL.y, px + g.endInnerL.x, py + g.endInnerL.y, 'HIDDEN');
      addLine(px + g.inInnerR.x, py + g.inInnerR.y, px + g.endInnerR.x, py + g.endInnerR.y, 'HIDDEN');
      addLine(px + g.inCenter.x, py + g.inCenter.y, px + g.endCenter.x + g.dVec.x * 35, py + g.endCenter.y + g.dVec.y * 35, 'CENTER');

      var angLbl = s.angleDeg !== 0 ? ('ANG=' + (s.angleDeg > 0 ? '+' : '') + fmtDim(s.angleDeg) + 'deg') : 'ANG=0deg';
      var stubLbl = toAsciiSafe(s.config.presetId).toUpperCase() + ' ' + angLbl;
      addText(px + g.endCenter.x + g.dVec.x * 65, py + g.endCenter.y + g.dVec.y * 65, 26, stubLbl, 'TEXT', 1);
    }

    // SIDE VIEWS
    var sideMetaList = (Tamemasu.catalog && Tamemasu.catalog.SIDE_META) || [
      { key: 'top', dxfLabel: 'SIDE-A (TOP)' },
      { key: 'right', dxfLabel: 'SIDE-B (RIGHT)' },
      { key: 'bottom', dxfLabel: 'SIDE-C (BOTTOM)' },
      { key: 'left', dxfLabel: 'SIDE-D (LEFT)' }
    ];

    for (var j = 0; j < sideMetaList.length; j++) {
      var meta = sideMetaList[j];
      var sk = meta.key;
      var side = model.sides[sk];
      var v = L[sk];
      var ox = v.x;
      var oy = v.y;
      var w = v.w;
      var h = v.h;

      addText(ox + w / 2, oy - 130, 38, meta.dxfLabel, 'TEXT', 1);
      addRect(ox, oy, w, h, 'OUTLINE');
      addLine(ox + t, oy, ox + t, oy + b.innerH, 'HIDDEN');
      addLine(ox + w - t, oy, ox + w - t, oy + b.innerH, 'HIDDEN');
      addLine(ox + t, oy + b.innerH, ox + w - t, oy + b.innerH, 'HIDDEN');

      if (side.enabled) {
        var openW = side.outerRight - side.outerLeft;
        var openH = side.openBottom - side.openTop;
        var waterW = side.innerChanRight - side.innerChanLeft;
        var waterH = side.waterBottom - side.waterTop;

        addRect(ox + side.outerLeft, oy + side.openTop, openW, openH, 'OPENING');
        if (waterW > 0 && waterH > 0) {
          addRect(ox + side.innerChanLeft, oy + side.waterTop, waterW, waterH, 'GUTTER');
        }
        if (Math.abs(side.shiftToInner) > 0.5) {
          addRect(ox + side.innerFaceOuterLeft, oy + side.openTop, openW, openH, 'HIDDEN');
        }
        addLine(ox + side.uOuterCenter, oy - 24, ox + side.uOuterCenter, oy + side.openBottom + 24, 'CENTER');

        var topDimY = oy - 68;
        if (side.outerLeft > 5) addDimH(ox, ox + side.outerLeft, oy, topDimY, fmtDim(side.outerLeft), 26);
        addDimH(ox + side.outerLeft, ox + side.outerRight, oy, topDimY, fmtDim(side.projOuterW), 28);
        if (w - side.outerRight > 5) addDimH(ox + side.outerRight, ox + w, oy, topDimY, fmtDim(w - side.outerRight), 26);

        var leftDimX = ox - 72;
        if (side.openTop > 1) addDimV(oy, oy + side.openTop, ox, leftDimX, fmtDim(side.openTop), 26);
        addDimV(oy + side.openTop, oy + side.openBottom, ox, leftDimX, fmtDim(openH), 28);
        if (b.innerH - side.openBottom > 1) addDimV(oy + side.openBottom, oy + b.innerH, ox, leftDimX, fmtDim(b.innerH - side.openBottom), 26);

        addDimV(oy, oy + h, ox + w, ox + w + 78, 'H=' + fmtDim(h), 28);
        var sideInfo = 'W=' + fmtDim(side.config.outerW) + ' (IN=' + fmtDim(side.config.innerW) + ') H=' + fmtDim(side.config.outerH);
        if (side.angleDeg !== 0) {
          sideInfo += ' ANG=' + (side.angleDeg > 0 ? '+' : '') + fmtDim(side.angleDeg) + 'deg PROJ=' + fmtDim(side.projOuterW);
        }
        addText(ox + w / 2, oy + h + 124, 24, sideInfo, 'TEXT', 1);
      } else {
        addText(ox + w / 2, oy + b.innerH / 2 + 10, 30, 'NO CONNECTION', 'TEXT', 1);
        addDimV(oy, oy + h, ox + w, ox + w + 78, 'H=' + fmtDim(h), 28);
        addDimV(oy, oy + b.innerH, ox, ox - 72, fmtDim(b.innerH), 26);
        addDimV(oy + b.innerH, oy + h, ox, ox - 72, fmtDim(b.bottomT), 26);
      }

      addDimH(ox, ox + w, oy + h, oy + h + 66, fmtDim(w), 30);
    }

    // Title stamp in bottom right (ASCII safe)
    var sx = sheetW - 965;
    var sy = sheetH - 220;
    addRect(sx, sy, 920, 180, 'FRAME');
    addLine(sx, sy + 60, sx + 920, sy + 60, 'FRAME');
    addLine(sx, sy + 120, sx + 920, sy + 120, 'FRAME');
    addText(sx + 20, sy + 42, 32, 'TAMEMASU 5-VIEW DRAWING (UNIT: mm, SCALE 1:1)', 'TEXT', 0);
    addText(sx + 20, sy + 100, 24, 'BASIN IN=' + fmtDim(b.innerW) + 'x' + fmtDim(b.innerD) + ' OUT=' + fmtDim(b.outerW) + 'x' + fmtDim(b.outerD) + ' H=' + fmtDim(b.totalH) + ' WALL=' + fmtDim(b.wallT) + ' BOT=' + fmtDim(b.bottomT), 'TEXT', 0);
    addText(sx + 20, sy + 158, 22, 'LAYERS: OUTLINE / HIDDEN / OPENING / GUTTER / CENTER / DIM / TEXT / FRAME', 'TEXT', 0);

    // Build complete AC1009 (AutoCAD R12) DXF document
    var dxf = [
      '0', 'SECTION',
      '2', 'HEADER',
      '9', '$ACADVER',
      '1', 'AC1009',
      '9', '$MEASUREMENT',
      '70', '1',
      '9', '$LUNITS',
      '70', '2',
      '9', '$EXTMIN',
      '10', '0.0',
      '20', '0.0',
      '30', '0.0',
      '9', '$EXTMAX',
      '10', fmtNum(sheetW),
      '20', fmtNum(sheetH),
      '30', '0.0',
      '0', 'ENDSEC',

      '0', 'SECTION',
      '2', 'TABLES',

      '0', 'TABLE',
      '2', 'LTYPE',
      '70', '3',
      '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
      '0', 'LTYPE', '2', 'DASHED', '70', '0', '3', 'Dashed __ __ __', '72', '65', '73', '2', '40', '30.0', '49', '18.0', '49', '-12.0',
      '0', 'LTYPE', '2', 'CENTER', '70', '0', '3', 'Center ____ _ ____', '72', '65', '73', '4', '40', '54.0', '49', '28.0', '49', '-10.0', '49', '6.0', '49', '-10.0',
      '0', 'ENDTAB',

      '0', 'TABLE',
      '2', 'LAYER',
      '70', '8',
      '0', 'LAYER', '2', 'OUTLINE', '70', '0', '62', '7', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'HIDDEN', '70', '0', '62', '8', '6', 'DASHED',
      '0', 'LAYER', '2', 'OPENING', '70', '0', '62', '4', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'GUTTER', '70', '0', '62', '5', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'CENTER', '70', '0', '62', '1', '6', 'CENTER',
      '0', 'LAYER', '2', 'DIM', '70', '0', '62', '3', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'TEXT', '70', '0', '62', '2', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'FRAME', '70', '0', '62', '7', '6', 'CONTINUOUS',
      '0', 'ENDTAB',

      '0', 'ENDSEC',

      '0', 'SECTION',
      '2', 'ENTITIES'
    ].concat(entities, [
      '0', 'ENDSEC',
      '0', 'EOF'
    ]);

    return dxf.join('\n') + '\n';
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
    }, 300);
  }

  function exportDXF(model) {
    var text = generateDXF(model);
    var blob = new Blob([text], { type: 'application/dxf;charset=utf-8' });
    triggerDownload(blob, makeFilename(model, 'dxf'));
  }

  function exportSVG(model) {
    var svgText = Tamemasu.renderer.renderSVG(model, { includeStamp: true });
    var blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, makeFilename(model, 'svg'));
  }

  function exportPNG(model, onError) {
    var svgText = Tamemasu.renderer.renderSVG(model, { includeStamp: true });
    var sheetW = model.layout.totalWidth;
    var sheetH = model.layout.totalHeight + 230;
    // Target ~2600px on the longest edge for crisp image export
    var scale = Math.min(1.4, 2600 / Math.max(sheetW, sheetH));
    var outW = Math.max(800, Math.round(sheetW * scale));
    var outH = Math.max(600, Math.round(sheetH * scale));

    var svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(svgBlob);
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
    makeFilename: makeFilename
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tamemasu.exporters;
  }
})(typeof window !== 'undefined' ? window : globalThis);
