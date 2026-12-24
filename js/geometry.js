/* global window */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

  var SIDE_KEYS = ['top', 'right', 'bottom', 'left'];
  var STAMP_BAND_H = 230;
  var STD_SCALES = [10, 15, 20, 25, 30, 40, 50, 100];
  var PAPER_BOUNDS = {
    A4: { label: 'A4横', cssSize: 'A4 landscape', maxW: 281, maxH: 146 },
    A3: { label: 'A3横', cssSize: 'A3 landscape', maxW: 404, maxH: 230 }
  };
  var SIDE_NAMES = {
    top: '上側面（A面）',
    right: '右側面（B面）',
    bottom: '下側面（C面）',
    left: '左側面（D面）'
  };

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function num(val, fallback) {
    var n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function round1(val) {
    return Math.round(val * 10) / 10;
  }

  function sanitizeBasin(raw) {
    var innerW = Math.max(100, num(raw && raw.innerW, 500));
    var innerD = Math.max(100, num(raw && raw.innerD, 500));
    var wallT = Math.max(30, num(raw && raw.wallT, 150));
    var innerH = Math.max(150, num(raw && raw.innerH, 650));
    var bottomT = Math.max(30, num(raw && raw.bottomT, 150));

    return {
      presetId: (raw && raw.presetId) || 'std-500',
      label: (raw && raw.label) || ('角型溜桝 ' + innerW + '×' + innerD),
      innerW: innerW,
      innerD: innerD,
      wallT: wallT,
      innerH: innerH,
      bottomT: bottomT,
      outerW: innerW + wallT * 2,
      outerD: innerD + wallT * 2,
      totalH: innerH + bottomT
    };
  }

  function sanitizeSide(key, raw) {
    var validAlign = raw && (raw.align === 'left' || raw.align === 'right' || raw.align === 'center');
    var validRef = raw && (raw.alignRef === 'inner' || raw.alignRef === 'outer');

    return {
      key: key,
      enabled: Boolean(raw && raw.enabled),
      presetId: (raw && raw.presetId) || 'fpu-300x300',
      label: (raw && raw.label) || 'FPU 300×300',
      outerW: Math.max(60, num(raw && raw.outerW, 420)),
      innerW: Math.max(40, num(raw && raw.innerW, 300)),
      outerH: Math.max(60, num(raw && raw.outerH, 465)),
      innerH: Math.max(40, num(raw && raw.innerH, 300)),
      lidT: Math.max(0, num(raw && raw.lidT, 105)),
      bottomT: Math.max(0, num(raw && raw.bottomT, 60)),
      align: validAlign ? raw.align : 'center',
      alignRef: validRef ? raw.alignRef : 'outer',
      offset: num(raw && raw.offset, 0),
      dropFromTop: Math.max(0, num(raw && raw.dropFromTop, 0)),
      angleDeg: clamp(num(raw && raw.angleDeg, 0), -60, 60)
    };
  }

  function getFaceVectors(key, basin) {
    // Plan coordinate system: (0,0) = top-left of basin outer rectangle, +X right, +Y down
    var map = {
      top: { origin: { x: 0, y: 0 }, tVec: { x: 1, y: 0 }, nVec: { x: 0, y: -1 }, faceOuterW: basin.outerW, faceInnerW: basin.innerW },
      right: { origin: { x: basin.outerW, y: 0 }, tVec: { x: 0, y: 1 }, nVec: { x: 1, y: 0 }, faceOuterW: basin.outerD, faceInnerW: basin.innerD },
      bottom: { origin: { x: 0, y: basin.outerD }, tVec: { x: 1, y: 0 }, nVec: { x: 0, y: 1 }, faceOuterW: basin.outerW, faceInnerW: basin.innerW },
      left: { origin: { x: 0, y: 0 }, tVec: { x: 0, y: 1 }, nVec: { x: -1, y: 0 }, faceOuterW: basin.outerD, faceInnerW: basin.innerD }
    };
    return map[key] || map.left;
  }

  function collectSideWarnings(key, side, basin, m, warnings) {
    var faceName = SIDE_NAMES[key] || key;

    if (side.innerW >= side.outerW) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：側溝の内幅(' + side.innerW + 'mm)が外幅(' + side.outerW + 'mm)以上になっています。'
      });
    }

    if (m.outerLeft < -0.5 || m.outerRight > m.faceOuterW + 0.5) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：外壁側の側溝（投影外幅 ' + round1(m.projOuterW) + 'mm）が桝の外幅(' + m.faceOuterW + 'mm)からはみ出しています。'
      });
    }

    if (m.projInnerW > m.faceInnerW + 0.5) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：側溝の水路幅(' + round1(m.projInnerW) + 'mm)が桝の内幅(' + m.faceInnerW + 'mm)より広いため、内壁開口を ' + m.faceInnerW + 'mm へ絞り込んでいます。'
      });
    }

    if (m.isTapered && m.maxTaperDeg > 45.05) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：壁内開口の摺り付け角度が ' + round1(m.maxTaperDeg) + '° と急です（目安45°以下）。桝サイズや接続位置を確認してください。'
      });
    } else if (m.isTapered && m.maxBendDeg > 45.05) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：側溝と壁内開口の折れ角が ' + round1(m.maxBendDeg) + '° と急です（目安45°以下）。斜め角度や接続位置を確認してください。'
      });
    }

    if (side.lidT + side.innerH + side.bottomT > side.outerH + 0.5) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：側溝の蓋厚(' + side.lidT + ')＋内高(' + side.innerH + ')＋底板厚(' + side.bottomT + ')が全高(' + side.outerH + 'mm)を超えています。寸法を確認してください。'
      });
    }

    if (m.openBottom > basin.innerH + 0.5) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：側溝の底(' + round1(m.openBottom) + 'mm)が桝の内底(' + basin.innerH + 'mm)を超えています。桝の深さを増やしてください。'
      });
    } else if (m.sumpDepth < 150) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：泥だめ深さが ' + round1(m.sumpDepth) + 'mm です（一般的な雨水桝の目安150mm未満）。'
      });
    }
  }

  function buildPlanStub(fv, side, m, wallT, dVec, pVec, tanA) {
    function ptOnWall(u, inwardDist) {
      return {
        x: fv.origin.x + fv.tVec.x * u - fv.nVec.x * inwardDist,
        y: fv.origin.y + fv.tVec.y * u - fv.nVec.y * inwardDist
      };
    }

    var outCenter = ptOnWall(m.uOuterCenter, 0);
    var inWallOpenCenter = ptOnWall((m.wallOpenInnerL + m.wallOpenInnerR) / 2, wallT);
    var outOuterL = ptOnWall(m.outerLeft, 0);
    var outOuterR = ptOnWall(m.outerRight, 0);

    // Ensure stub end is completely clear of the outer basin wall even at steep angles
    var stubLen = Math.max(260, (side.outerW / 2) * Math.abs(tanA) + 200);
    var endCenter = {
      x: outCenter.x + dVec.x * stubLen,
      y: outCenter.y + dVec.y * stubLen
    };

    // Match pVec sign to outerRight so stub side lines never cross
    var rightSign = ((outOuterR.x - outCenter.x) * pVec.x + (outOuterR.y - outCenter.y) * pVec.y) >= 0 ? 1 : -1;
    var leftSign = -rightSign;

    function ptAtEnd(halfWidth, sign) {
      return {
        x: endCenter.x + pVec.x * halfWidth * sign,
        y: endCenter.y + pVec.y * halfWidth * sign
      };
    }

    var endOuterL = ptAtEnd(side.outerW / 2, leftSign);
    var endOuterR = ptAtEnd(side.outerW / 2, rightSign);
    var reachL = (endOuterL.x - outCenter.x) * fv.nVec.x + (endOuterL.y - outCenter.y) * fv.nVec.y;
    var reachR = (endOuterR.x - outCenter.x) * fv.nVec.x + (endOuterR.y - outCenter.y) * fv.nVec.y;

    return {
      stubLen: stubLen,
      maxReach: Math.max(0, reachL, reachR),
      planGeom: {
        dVec: dVec,
        nVec: fv.nVec,
        tVec: fv.tVec,
        outCenter: outCenter,
        inCenter: inWallOpenCenter,
        endCenter: endCenter,
        outOuterL: outOuterL,
        outOuterR: outOuterR,
        outInnerL: ptOnWall(m.wallOpenOuterL, 0),
        outInnerR: ptOnWall(m.wallOpenOuterR, 0),
        inWallOpenL: ptOnWall(m.wallOpenInnerL, wallT),
        inWallOpenR: ptOnWall(m.wallOpenInnerR, wallT),
        endOuterL: endOuterL,
        endOuterR: endOuterR,
        endInnerL: ptAtEnd(side.innerW / 2, leftSign),
        endInnerR: ptAtEnd(side.innerW / 2, rightSign)
      }
    };
  }

  function computeWallTaper(outerL, outerR, shiftToInner, projInnerW, wallT, faceOuterW, faceInnerW) {
    var innerMin = wallT;
    var innerMax = faceOuterW - wallT;
    var rawL = outerL + shiftToInner;
    var rawR = outerR + shiftToInner;
    var innerL;
    var innerR;

    if (projInnerW >= faceInnerW) {
      innerL = innerMin;
      innerR = innerMax;
    } else if (rawL < innerMin) {
      innerL = innerMin;
      innerR = innerMin + projInnerW;
    } else if (rawR > innerMax) {
      innerR = innerMax;
      innerL = innerMax - projInnerW;
    } else {
      innerL = rawL;
      innerR = rawR;
    }

    var shiftL = innerL - outerL;
    var shiftR = innerR - outerR;
    var degL = Math.atan2(shiftL, wallT) * 180 / Math.PI;
    var degR = Math.atan2(shiftR, wallT) * 180 / Math.PI;
    var straightInDeg = Math.atan2(shiftToInner, wallT) * 180 / Math.PI;
    var maxBendDeg = Math.max(Math.abs(degL - straightInDeg), Math.abs(degR - straightInDeg));

    return {
      innerL: innerL,
      innerR: innerR,
      innerW: innerR - innerL,
      shiftL: shiftL,
      shiftR: shiftR,
      degL: degL,
      degR: degR,
      maxDeg: Math.max(Math.abs(degL), Math.abs(degR)),
      maxBendDeg: maxBendDeg,
      isParallel: Math.abs(shiftL - shiftR) < 0.5,
      isTapered: Math.abs(shiftL - shiftToInner) > 0.5 || Math.abs(shiftR - shiftToInner) > 0.5,
      hasWallShift: Math.abs(shiftL) > 0.5 || Math.abs(shiftR) > 0.5
    };
  }

  function computeHorizontalOpening(side, fv, wallT) {
    var rad = side.angleDeg * Math.PI / 180;
    var cosA = Math.cos(rad);
    var sinA = Math.sin(rad);
    var tanA = Math.tan(rad);

    // Outward axis vector dVec rotated CW by angleDeg from nVec (in +X right, +Y down)
    var dVec = {
      x: fv.nVec.x * cosA - fv.nVec.y * sinA,
      y: fv.nVec.x * sinA + fv.nVec.y * cosA
    };
    var pVec = { x: -dVec.y, y: dVec.x };

    var projOuterW = side.outerW / cosA;
    var projInnerW = side.innerW / cosA;

    // alignRef='outer': align outermost edge of gutter flush with outermost edge of basin (0 / faceOuterW)
    // alignRef='inner': align inner water channel edge flush with basin inner wall (wallT / wallT + faceInnerW)
    var uOuterCenter = fv.faceOuterW / 2 + side.offset;
    if (side.align === 'left') {
      uOuterCenter = side.alignRef === 'inner'
        ? (wallT + projInnerW / 2 + side.offset)
        : (projOuterW / 2 + side.offset);
    } else if (side.align === 'right') {
      uOuterCenter = side.alignRef === 'inner'
        ? (wallT + fv.faceInnerW - projInnerW / 2 + side.offset)
        : (fv.faceOuterW - projOuterW / 2 + side.offset);
    }

    var outerLeft = uOuterCenter - projOuterW / 2;
    var outerRight = uOuterCenter + projOuterW / 2;
    var innerChanLeft = uOuterCenter - projInnerW / 2;
    var innerChanRight = uOuterCenter + projInnerW / 2;

    // Natural straight-through lateral shift across basin wall thickness wallT
    var dDotT = dVec.x * fv.tVec.x + dVec.y * fv.tVec.y;
    var shiftToInner = -wallT * (dDotT / cosA);
    var taper = computeWallTaper(innerChanLeft, innerChanRight, shiftToInner, projInnerW, wallT, fv.faceOuterW, fv.faceInnerW);

    return {
      dVec: dVec,
      pVec: pVec,
      tanA: tanA,
      projOuterW: projOuterW,
      projInnerW: projInnerW,
      uOuterCenter: uOuterCenter,
      shiftToInner: shiftToInner,
      outerLeft: outerLeft,
      outerRight: outerRight,
      innerChanLeft: innerChanLeft,
      innerChanRight: innerChanRight,
      taper: taper,
      envelopeLeft: Math.min(innerChanLeft, taper.innerL),
      envelopeRight: Math.max(innerChanRight, taper.innerR)
    };
  }

  function computeVerticalOpening(side, basin) {
    var openTop = side.dropFromTop;
    var openBottom = side.dropFromTop + side.outerH;
    var waterTop = Math.min(openBottom, side.dropFromTop + side.lidT);
    var maxWaterBottom = Math.max(waterTop, openBottom - side.bottomT);
    var waterBottom = Math.min(maxWaterBottom, waterTop + side.innerH);
    return {
      openTop: openTop,
      openBottom: openBottom,
      waterTop: waterTop,
      waterBottom: waterBottom,
      sumpDepth: basin.innerH - waterBottom
    };
  }

  function computeSideGeometry(key, sideInput, basin, warnings) {
    var side = sanitizeSide(key, sideInput);
    var fv = getFaceVectors(key, basin);
    var wallT = basin.wallT;

    if (!side.enabled) {
      return {
        key: key,
        enabled: false,
        config: side,
        faceOuterW: fv.faceOuterW,
        faceInnerW: fv.faceInnerW,
        stubLen: 0
      };
    }

    var horiz = computeHorizontalOpening(side, fv, wallT);
    var vert = computeVerticalOpening(side, basin);
    var taper = horiz.taper;

    var metrics = {
      faceOuterW: fv.faceOuterW,
      faceInnerW: fv.faceInnerW,
      projOuterW: horiz.projOuterW,
      projInnerW: horiz.projInnerW,
      uOuterCenter: horiz.uOuterCenter,
      outerLeft: horiz.outerLeft,
      outerRight: horiz.outerRight,
      wallOpenOuterL: horiz.innerChanLeft,
      wallOpenOuterR: horiz.innerChanRight,
      wallOpenInnerL: taper.innerL,
      wallOpenInnerR: taper.innerR,
      maxTaperDeg: taper.maxDeg,
      maxBendDeg: taper.maxBendDeg,
      isTapered: taper.isTapered,
      openBottom: vert.openBottom,
      sumpDepth: vert.sumpDepth
    };

    var stub = buildPlanStub(fv, side, metrics, wallT, horiz.dVec, horiz.pVec, horiz.tanA);
    collectSideWarnings(key, side, basin, metrics, warnings);

    return {
      key: key,
      enabled: true,
      config: side,
      faceOuterW: fv.faceOuterW,
      faceInnerW: fv.faceInnerW,
      angleDeg: side.angleDeg,
      projOuterW: horiz.projOuterW,
      projInnerW: horiz.projInnerW,
      uOuterCenter: horiz.uOuterCenter,
      shiftToInner: horiz.shiftToInner,
      outerLeft: horiz.outerLeft,
      outerRight: horiz.outerRight,
      innerChanLeft: horiz.innerChanLeft,
      innerChanRight: horiz.innerChanRight,
      wallOpenOuterL: horiz.innerChanLeft,
      wallOpenOuterR: horiz.innerChanRight,
      wallOpenInnerL: taper.innerL,
      wallOpenInnerR: taper.innerR,
      wallOpenInnerW: taper.innerW,
      taperShiftL: taper.shiftL,
      taperShiftR: taper.shiftR,
      taperDegL: taper.degL,
      taperDegR: taper.degR,
      maxTaperDeg: taper.maxDeg,
      maxBendDeg: taper.maxBendDeg,
      isParallelTaper: taper.isParallel,
      isTapered: taper.isTapered,
      hasWallShift: taper.hasWallShift,
      envelopeLeft: horiz.envelopeLeft,
      envelopeRight: horiz.envelopeRight,
      leftRemainOuter: horiz.outerLeft,
      rightRemainOuter: fv.faceOuterW - horiz.outerRight,
      openTop: vert.openTop,
      openBottom: vert.openBottom,
      waterTop: vert.waterTop,
      waterBottom: vert.waterBottom,
      sumpDepth: vert.sumpDepth,
      stubLen: stub.stubLen,
      maxReach: stub.maxReach,
      planGeom: stub.planGeom
    };
  }

  function cross2d(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function segmentsIntersect(a1, a2, b1, b2) {
    var d1 = cross2d(a1, a2, b1);
    var d2 = cross2d(a1, a2, b2);
    var d3 = cross2d(b1, b2, a1);
    var d4 = cross2d(b1, b2, a2);
    return (d1 * d2 < 0) && (d3 * d4 < 0);
  }

  function stubEdges(s) {
    var g = s.planGeom;
    return [
      [g.outOuterL, g.endOuterL],
      [g.outOuterR, g.endOuterR],
      [g.endOuterL, g.endOuterR]
    ];
  }

  function stubsCollide(s1, s2) {
    var segs1 = stubEdges(s1);
    var segs2 = stubEdges(s2);
    for (var i = 0; i < segs1.length; i++) {
      for (var j = 0; j < segs2.length; j++) {
        if (segmentsIntersect(segs1[i][0], segs1[i][1], segs2[j][0], segs2[j][1])) {
          return true;
        }
      }
    }
    return false;
  }

  function cutsCornerWall(side, end, wallT) {
    return end === 'left'
      ? side.envelopeLeft < wallT - 0.5
      : side.envelopeRight > side.faceOuterW - wallT + 0.5;
  }

  function collectCornerCollisions(sides, basin, warnings) {
    var wallT = basin.wallT;
    var corners = [
      { label: '上（A面）と左（D面）', s1: 'top', e1: 'left', s2: 'left', e2: 'left' },
      { label: '上（A面）と右（B面）', s1: 'top', e1: 'right', s2: 'right', e2: 'left' },
      { label: '下（C面）と右（B面）', s1: 'bottom', e1: 'right', s2: 'right', e2: 'right' },
      { label: '下（C面）と左（D面）', s1: 'bottom', e1: 'left', s2: 'left', e2: 'right' }
    ];

    for (var i = 0; i < corners.length; i++) {
      var c = corners[i];
      var a = sides[c.s1];
      var b = sides[c.s2];
      if (!a.enabled || !b.enabled) continue;

      var vertOverlap = a.openTop < b.openBottom - 0.5 && b.openTop < a.openBottom - 0.5;
      if (!vertOverlap) continue;

      if ((cutsCornerWall(a, c.e1, wallT) && cutsCornerWall(b, c.e2, wallT)) || stubsCollide(a, b)) {
        warnings.push({
          level: 'error',
          side: c.s1,
          message: c.label + 'の側溝がコーナー部で干渉・衝突しています。接続位置や斜め角度を調整してください。'
        });
      }
    }
  }

  function buildPrintOverflowAdvice(paperKey, bestStd, bestStdFits) {
    if (bestStdFits) {
      return '1/' + bestStd + ' 以下' + (paperKey === 'A4' ? 'または A3横 ' : '') + 'をお選びください。';
    }
    return (paperKey === 'A4' ? 'A3横 または' : '') + '「用紙いっぱい (NON SCALE)」をお選びください。';
  }

  function resolvePrintSpec(sheetW, sheetH, rawPaper, rawScale, warnings) {
    var paperKey = rawPaper === 'A3' ? 'A3' : 'A4';
    var paper = PAPER_BOUNDS[paperKey];
    var bestStd = STD_SCALES[STD_SCALES.length - 1];
    var bestStdFits = false;
    for (var i = 0; i < STD_SCALES.length; i++) {
      var cand = STD_SCALES[i];
      if (sheetW / cand <= paper.maxW + 0.05 && sheetH / cand <= paper.maxH + 0.05) {
        bestStd = cand;
        bestStdFits = true;
        break;
      }
    }

    var req = rawScale == null ? 'auto-std' : rawScale;
    var base = {
      paperSize: paperKey,
      paperLabel: paper.label,
      cssPageSize: paper.cssSize,
      requestedScale: req,
      recommendedScale: bestStd,
      maxWmm: paper.maxW,
      maxHmm: paper.maxH
    };

    if (req === 'fit') {
      return Object.assign(base, {
        mode: 'fit',
        scaleDenom: null,
        scaleText: 'NON SCALE',
        printWmm: null,
        printHmm: null,
        fitsPaper: true
      });
    }

    var parsed = req === 'auto-std' ? NaN : Number(req);
    var denom = (Number.isFinite(parsed) && parsed > 0) ? parsed : bestStd;
    var printWmm = round1(sheetW / denom);
    var printHmm = round1(sheetH / denom);
    var fitsPaper = (sheetW / denom <= paper.maxW + 0.5) && (sheetH / denom <= paper.maxH + 0.5);

    if (!fitsPaper && warnings) {
      warnings.push({
        level: 'warn',
        side: null,
        target: 'print',
        message: 'PDF縮尺 1/' + denom + ' では ' + paper.label + ' の印刷枠（' + paper.maxW + '×' + paper.maxH + 'mm）に収まりません（必要 ' + printWmm + '×' + printHmm + 'mm）。' + buildPrintOverflowAdvice(paperKey, bestStd, bestStdFits)
      });
    }

    return Object.assign(base, {
      requestedScale: req === 'auto-std' ? 'auto-std' : denom,
      mode: 'scaled',
      scaleDenom: denom,
      scaleText: 'S=1/' + denom,
      printWmm: printWmm,
      printHmm: printHmm,
      fitsPaper: fitsPaper
    });
  }

  function sideGap(side, minGap, stubPad) {
    var reach = side.enabled ? side.maxReach : 0;
    return Math.max(minGap, reach + stubPad);
  }

  function buildDrawingModel(state) {
    var basin = sanitizeBasin(state && state.basin);
    var warnings = [];
    var rawSides = (state && state.sides) || {};
    var sides = {};

    for (var i = 0; i < SIDE_KEYS.length; i++) {
      var k = SIDE_KEYS[i];
      sides[k] = computeSideGeometry(k, rawSides[k], basin, warnings);
    }
    collectCornerCollisions(sides, basin, warnings);

    var marginLeft = 280;
    var marginRight = 340;
    var marginTop = 320;
    var marginBottom = 340;

    var gapTop = sideGap(sides.top, 400, 340);
    var gapBottom = sideGap(sides.bottom, 380, 320);
    var gapLeft = sideGap(sides.left, 400, 340);
    var gapRight = sideGap(sides.right, 360, 280);

    var planX = marginLeft + basin.outerD + gapLeft;
    var planY = marginTop + basin.totalH + gapTop;

    // Center Left/Right views vertically with Plan, preventing collision with top margin
    var sideY = planY + (basin.outerD - basin.totalH) / 2;
    var shiftY = sideY < marginTop ? (marginTop - sideY) : 0;
    planY += shiftY;
    sideY += shiftY;

    var topView = { x: planX, y: marginTop, w: basin.outerW, h: basin.totalH };
    var bottomView = { x: planX, y: planY + basin.outerD + gapBottom, w: basin.outerW, h: basin.totalH };
    var leftView = { x: marginLeft, y: sideY, w: basin.outerD, h: basin.totalH };
    var rightView = { x: planX + basin.outerW + gapRight, y: sideY, w: basin.outerD, h: basin.totalH };
    var planView = { x: planX, y: planY, w: basin.outerW, h: basin.outerD };

    var totalWidth = rightView.x + rightView.w + marginRight;
    var totalHeight = Math.max(bottomView.y + bottomView.h, leftView.y + leftView.h) + marginBottom;
    var sheetWidth = totalWidth;
    var sheetHeight = totalHeight + STAMP_BAND_H;
    var printSpec = resolvePrintSpec(sheetWidth, sheetHeight, state && state.paperSize, state && state.printScale, warnings);

    return {
      title: (state && state.title) || '溜桝（雨水桝）5面図',
      projectNote: (state && state.projectNote) || '',
      basin: basin,
      sides: sides,
      warnings: warnings,
      printSpec: printSpec,
      layout: {
        totalWidth: totalWidth,
        totalHeight: totalHeight,
        sheetWidth: sheetWidth,
        sheetHeight: sheetHeight,
        plan: planView,
        top: topView,
        right: rightView,
        bottom: bottomView,
        left: leftView
      }
    };
  }

  Tamemasu.geometry = {
    buildDrawingModel: buildDrawingModel,
    resolvePrintSpec: resolvePrintSpec,
    STD_SCALES: STD_SCALES,
    round1: round1
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tamemasu.geometry;
  }
})(typeof window !== 'undefined' ? window : globalThis);
