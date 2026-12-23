/* global window */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

  var SIDE_KEYS = ['top', 'right', 'bottom', 'left'];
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
    var wallT = basin.wallT;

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
        message: faceName + '：外壁側の開口（投影幅 ' + round1(m.projOuterW) + 'mm）が桝の外幅(' + m.faceOuterW + 'mm)からはみ出しています。'
      });
    } else if (m.innerFaceOuterLeft < -0.5 || m.innerFaceOuterRight > m.faceOuterW + 0.5) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：斜め貫通（' + side.angleDeg + '°）により内壁側で桝の外幅からはみ出しています。'
      });
    } else if (m.envelopeLeft < wallT - 0.5 || m.envelopeRight > m.faceOuterW - wallT + 0.5) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：開口が桝のコーナー側壁（壁厚部 ' + wallT + 'mm）に食い込んでいます。残壁厚を確認してください。'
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
    var inCenter = ptOnWall(m.uInnerCenter, wallT);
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
        inCenter: inCenter,
        endCenter: endCenter,
        outOuterL: outOuterL,
        outOuterR: outOuterR,
        outInnerL: ptOnWall(m.innerChanLeft, 0),
        outInnerR: ptOnWall(m.innerChanRight, 0),
        inOuterL: ptOnWall(m.innerFaceOuterLeft, wallT),
        inOuterR: ptOnWall(m.innerFaceOuterRight, wallT),
        inInnerL: ptOnWall(m.innerFaceChanLeft, wallT),
        inInnerR: ptOnWall(m.innerFaceChanRight, wallT),
        endOuterL: endOuterL,
        endOuterR: endOuterR,
        endInnerL: ptAtEnd(side.innerW / 2, leftSign),
        endInnerR: ptAtEnd(side.innerW / 2, rightSign)
      }
    };
  }

  function computeSideGeometry(key, sideInput, basin, warnings) {
    var side = sanitizeSide(key, sideInput);
    var fv = getFaceVectors(key, basin);
    var faceOuterW = fv.faceOuterW;
    var faceInnerW = fv.faceInnerW;
    var wallT = basin.wallT;

    if (!side.enabled) {
      return {
        key: key,
        enabled: false,
        config: side,
        faceOuterW: faceOuterW,
        faceInnerW: faceInnerW,
        stubLen: 0
      };
    }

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
    var refW = side.alignRef === 'inner' ? projInnerW : projOuterW;

    var uOuterCenter = faceOuterW / 2 + side.offset;
    if (side.align === 'left') {
      uOuterCenter = wallT + refW / 2 + side.offset;
    } else if (side.align === 'right') {
      uOuterCenter = wallT + faceInnerW - refW / 2 + side.offset;
    }

    var outerLeft = uOuterCenter - projOuterW / 2;
    var outerRight = uOuterCenter + projOuterW / 2;
    var innerChanLeft = uOuterCenter - projInnerW / 2;
    var innerChanRight = uOuterCenter + projInnerW / 2;

    // Lateral shift along tVec when going inward from outer wall to inner wall
    var dDotT = dVec.x * fv.tVec.x + dVec.y * fv.tVec.y;
    var shiftToInner = -wallT * (dDotT / cosA);

    var uInnerCenter = uOuterCenter + shiftToInner;
    var innerFaceOuterLeft = outerLeft + shiftToInner;
    var innerFaceOuterRight = outerRight + shiftToInner;
    var innerFaceChanLeft = innerChanLeft + shiftToInner;
    var innerFaceChanRight = innerChanRight + shiftToInner;

    var envelopeLeft = Math.min(outerLeft, innerFaceOuterLeft);
    var envelopeRight = Math.max(outerRight, innerFaceOuterRight);

    var openTop = side.dropFromTop;
    var openBottom = side.dropFromTop + side.outerH;
    var waterTop = Math.min(openBottom, side.dropFromTop + side.lidT);
    var maxWaterBottom = Math.max(waterTop, openBottom - side.bottomT);
    var waterBottom = Math.min(maxWaterBottom, waterTop + side.innerH);
    var sumpDepth = basin.innerH - waterBottom;

    var metrics = {
      faceOuterW: faceOuterW,
      projOuterW: projOuterW,
      uOuterCenter: uOuterCenter,
      uInnerCenter: uInnerCenter,
      outerLeft: outerLeft,
      outerRight: outerRight,
      innerChanLeft: innerChanLeft,
      innerChanRight: innerChanRight,
      innerFaceOuterLeft: innerFaceOuterLeft,
      innerFaceOuterRight: innerFaceOuterRight,
      innerFaceChanLeft: innerFaceChanLeft,
      innerFaceChanRight: innerFaceChanRight,
      envelopeLeft: envelopeLeft,
      envelopeRight: envelopeRight,
      openBottom: openBottom,
      sumpDepth: sumpDepth
    };

    var stub = buildPlanStub(fv, side, metrics, wallT, dVec, pVec, tanA);
    collectSideWarnings(key, side, basin, metrics, warnings);

    return {
      key: key,
      enabled: true,
      config: side,
      faceOuterW: faceOuterW,
      faceInnerW: faceInnerW,
      angleDeg: side.angleDeg,
      projOuterW: projOuterW,
      projInnerW: projInnerW,
      uOuterCenter: uOuterCenter,
      uInnerCenter: uInnerCenter,
      shiftToInner: shiftToInner,
      outerLeft: outerLeft,
      outerRight: outerRight,
      innerChanLeft: innerChanLeft,
      innerChanRight: innerChanRight,
      innerFaceOuterLeft: innerFaceOuterLeft,
      innerFaceOuterRight: innerFaceOuterRight,
      innerFaceChanLeft: innerFaceChanLeft,
      innerFaceChanRight: innerFaceChanRight,
      envelopeLeft: envelopeLeft,
      envelopeRight: envelopeRight,
      leftRemainOuter: outerLeft,
      rightRemainOuter: faceOuterW - outerRight,
      openTop: openTop,
      openBottom: openBottom,
      waterTop: waterTop,
      waterBottom: waterBottom,
      sumpDepth: sumpDepth,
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
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
      return true;
    }
    return false;
  }

  function stubsCollide(s1, s2) {
    var g1 = s1.planGeom;
    var g2 = s2.planGeom;
    var segs1 = [[g1.outOuterL, g1.endOuterL], [g1.outOuterR, g1.endOuterR], [g1.endOuterL, g1.endOuterR]];
    var segs2 = [[g2.outOuterL, g2.endOuterL], [g2.outOuterR, g2.endOuterR], [g2.endOuterL, g2.endOuterR]];
    for (var i = 0; i < segs1.length; i++) {
      for (var j = 0; j < segs2.length; j++) {
        if (segmentsIntersect(segs1[i][0], segs1[i][1], segs2[j][0], segs2[j][1])) {
          return true;
        }
      }
    }
    return false;
  }

  function collectCornerCollisions(sides, basin, warnings) {
    var wallT = basin.wallT;
    var corners = [
      {
        label: '上（A面）と左（D面）',
        s1: 'top',
        s2: 'left',
        inWall1: function (s) { return s.envelopeLeft < wallT - 0.5; },
        inWall2: function (s) { return s.envelopeLeft < wallT - 0.5; }
      },
      {
        label: '上（A面）と右（B面）',
        s1: 'top',
        s2: 'right',
        inWall1: function (s) { return s.envelopeRight > basin.outerW - wallT + 0.5; },
        inWall2: function (s) { return s.envelopeLeft < wallT - 0.5; }
      },
      {
        label: '下（C面）と右（B面）',
        s1: 'bottom',
        s2: 'right',
        inWall1: function (s) { return s.envelopeRight > basin.outerW - wallT + 0.5; },
        inWall2: function (s) { return s.envelopeRight > basin.outerD - wallT + 0.5; }
      },
      {
        label: '下（C面）と左（D面）',
        s1: 'bottom',
        s2: 'left',
        inWall1: function (s) { return s.envelopeLeft < wallT - 0.5; },
        inWall2: function (s) { return s.envelopeRight > basin.outerD - wallT + 0.5; }
      }
    ];

    for (var i = 0; i < corners.length; i++) {
      var c = corners[i];
      var a = sides[c.s1];
      var b = sides[c.s2];
      if (!a.enabled || !b.enabled) continue;

      var vertOverlap = a.openTop < b.openBottom - 0.5 && b.openTop < a.openBottom - 0.5;
      if (!vertOverlap) continue;

      if ((c.inWall1(a) && c.inWall2(b)) || stubsCollide(a, b)) {
        warnings.push({
          level: 'error',
          side: c.s1,
          message: c.label + 'の側溝がコーナー部で干渉・衝突しています。接続位置や斜め角度を調整してください。'
        });
      }
    }
  }

  function sideGap(side) {
    var reach = side.enabled ? side.maxReach : 0;
    return Math.max(320, reach + 260);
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
    var marginRight = 280;
    var marginTop = 290;
    var marginBottom = 280;

    var gapTop = sideGap(sides.top);
    var gapBottom = sideGap(sides.bottom);
    var gapLeft = sideGap(sides.left);
    var gapRight = sideGap(sides.right);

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

    return {
      title: (state && state.title) || '溜桝（雨水桝）5面図',
      projectNote: (state && state.projectNote) || '',
      basin: basin,
      sides: sides,
      warnings: warnings,
      layout: {
        totalWidth: rightView.x + rightView.w + marginRight,
        totalHeight: Math.max(bottomView.y + bottomView.h, leftView.y + leftView.h) + marginBottom,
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
    round1: round1
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tamemasu.geometry;
  }
})(typeof window !== 'undefined' ? window : globalThis);
