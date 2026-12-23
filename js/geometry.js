/* global window */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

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
    var outerW = Math.max(60, num(raw && raw.outerW, 420));
    var innerW = Math.max(40, num(raw && raw.innerW, 300));
    var outerH = Math.max(60, num(raw && raw.outerH, 465));
    var innerH = Math.max(40, num(raw && raw.innerH, 300));
    var lidT = Math.max(0, num(raw && raw.lidT, 105));
    var bottomT = Math.max(0, num(raw && raw.bottomT, 60));
    var align = (raw && (raw.align === 'left' || raw.align === 'right' || raw.align === 'center')) ? raw.align : 'center';
    var alignRef = (raw && (raw.alignRef === 'inner' || raw.alignRef === 'outer')) ? raw.alignRef : 'outer';
    var offset = num(raw && raw.offset, 0);
    var dropFromTop = Math.max(0, num(raw && raw.dropFromTop, 0));
    var angleDeg = clamp(num(raw && raw.angleDeg, 0), -60, 60);

    return {
      key: key,
      enabled: Boolean(raw && raw.enabled),
      presetId: (raw && raw.presetId) || 'fpu-300x300',
      label: (raw && raw.label) || 'FPU 300×300',
      outerW: outerW,
      innerW: innerW,
      outerH: outerH,
      innerH: innerH,
      lidT: lidT,
      bottomT: bottomT,
      align: align,
      alignRef: alignRef,
      offset: offset,
      dropFromTop: dropFromTop,
      angleDeg: angleDeg
    };
  }

  function getFaceVectors(key, basin) {
    // Plan coordinate system: (0,0) = top-left of basin outer rectangle, +X right, +Y down
    if (key === 'top') {
      return {
        origin: { x: 0, y: 0 },
        tVec: { x: 1, y: 0 },
        nVec: { x: 0, y: -1 },
        faceOuterW: basin.outerW,
        faceInnerW: basin.innerW
      };
    }
    if (key === 'right') {
      return {
        origin: { x: basin.outerW, y: 0 },
        tVec: { x: 0, y: 1 },
        nVec: { x: 1, y: 0 },
        faceOuterW: basin.outerD,
        faceInnerW: basin.innerD
      };
    }
    if (key === 'bottom') {
      return {
        origin: { x: 0, y: basin.outerD },
        tVec: { x: 1, y: 0 },
        nVec: { x: 0, y: 1 },
        faceOuterW: basin.outerW,
        faceInnerW: basin.innerW
      };
    }
    // left
    return {
      origin: { x: 0, y: 0 },
      tVec: { x: 0, y: 1 },
      nVec: { x: -1, y: 0 },
      faceOuterW: basin.outerD,
      faceInnerW: basin.innerD
    };
  }

  function computeSideGeometry(key, sideInput, basin, warnings) {
    var side = sanitizeSide(key, sideInput);
    var fv = getFaceVectors(key, basin);
    var faceOuterW = fv.faceOuterW;
    var faceInnerW = fv.faceInnerW;
    var wallT = basin.wallT;

    var sideNames = {
      top: '上側面（A面）',
      right: '右側面（B面）',
      bottom: '下側面（C面）',
      left: '左側面（D面）'
    };
    var faceName = sideNames[key] || key;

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
    // Perpendicular vector to dVec
    var pVec = { x: -dVec.y, y: dVec.x };

    // Projected opening widths on basin wall face
    var projOuterW = side.outerW / cosA;
    var projInnerW = side.innerW / cosA;

    var refW = side.alignRef === 'inner' ? projInnerW : projOuterW;
    var uOuterCenter;
    if (side.align === 'left') {
      uOuterCenter = wallT + refW / 2 + side.offset;
    } else if (side.align === 'right') {
      uOuterCenter = wallT + faceInnerW - refW / 2 + side.offset;
    } else {
      uOuterCenter = faceOuterW / 2 + side.offset;
    }

    var outerLeft = uOuterCenter - projOuterW / 2;
    var outerRight = uOuterCenter + projOuterW / 2;
    var innerChanLeft = uOuterCenter - projInnerW / 2;
    var innerChanRight = uOuterCenter + projInnerW / 2;

    // Lateral shift along tVec when going inward from outer wall to inner wall (distance wallT along -nVec)
    var dDotT = dVec.x * fv.tVec.x + dVec.y * fv.tVec.y;
    var shiftToInner = -wallT * (dDotT / cosA);

    var uInnerCenter = uOuterCenter + shiftToInner;
    var innerFaceOuterLeft = outerLeft + shiftToInner;
    var innerFaceOuterRight = outerRight + shiftToInner;
    var innerFaceChanLeft = innerChanLeft + shiftToInner;
    var innerFaceChanRight = innerChanRight + shiftToInner;

    var envelopeLeft = Math.min(outerLeft, innerFaceOuterLeft);
    var envelopeRight = Math.max(outerRight, innerFaceOuterRight);

    // Vertical dimensions on Side View (z=0 at basin top rim, z=totalH at bottom of slab)
    var openTop = side.dropFromTop;
    var openBottom = side.dropFromTop + side.outerH;
    var waterTop = Math.min(openBottom, side.dropFromTop + side.lidT);
    var waterBottom = Math.max(waterTop, openBottom - side.bottomT);
    var sumpDepth = basin.innerH - waterBottom;

    // Plan View coordinates (relative to basin top-left (0,0))
    function ptOnWall(u, inwardDist) {
      return {
        x: fv.origin.x + fv.tVec.x * u - fv.nVec.x * inwardDist,
        y: fv.origin.y + fv.tVec.y * u - fv.nVec.y * inwardDist
      };
    }

    var outP_center = ptOnWall(uOuterCenter, 0);
    var inP_center = ptOnWall(uInnerCenter, wallT);

    var outP_outerL = ptOnWall(outerLeft, 0);
    var outP_outerR = ptOnWall(outerRight, 0);
    var outP_innerL = ptOnWall(innerChanLeft, 0);
    var outP_innerR = ptOnWall(innerChanRight, 0);

    var inP_outerL = ptOnWall(innerFaceOuterLeft, wallT);
    var inP_outerR = ptOnWall(innerFaceOuterRight, wallT);
    var inP_innerL = ptOnWall(innerFaceChanLeft, wallT);
    var inP_innerR = ptOnWall(innerFaceChanRight, wallT);

    // Ensure stub end is completely clear of the outer basin wall even at steep angles
    var stubLen = Math.max(260, (side.outerW / 2) * Math.abs(tanA) + 200);
    var endCenter = {
      x: outP_center.x + dVec.x * stubLen,
      y: outP_center.y + dVec.y * stubLen
    };

    // Determine pVec sign matching outerRight vs outerLeft so lines never cross
    var rightDiffX = outP_outerR.x - outP_center.x;
    var rightDiffY = outP_outerR.y - outP_center.y;
    var rightSign = (rightDiffX * pVec.x + rightDiffY * pVec.y) >= 0 ? 1 : -1;
    var leftSign = -rightSign;

    function ptAtEnd(halfWidth, sign) {
      return {
        x: endCenter.x + pVec.x * halfWidth * sign,
        y: endCenter.y + pVec.y * halfWidth * sign
      };
    }

    var endP_outerL = ptAtEnd(side.outerW / 2, leftSign);
    var endP_outerR = ptAtEnd(side.outerW / 2, rightSign);
    var endP_innerL = ptAtEnd(side.innerW / 2, leftSign);
    var endP_innerR = ptAtEnd(side.innerW / 2, rightSign);

    // Compute maximum outward reach perpendicular to the basin face (for safe layout gap)
    var maxReach = 0;
    var endPts = [endP_outerL, endP_outerR];
    for (var i = 0; i < endPts.length; i++) {
      var reach = (endPts[i].x - outP_center.x) * fv.nVec.x + (endPts[i].y - outP_center.y) * fv.nVec.y;
      if (reach > maxReach) maxReach = reach;
    }

    // Validation & warnings
    if (side.innerW >= side.outerW) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：側溝の内幅(' + side.innerW + 'mm)が外幅(' + side.outerW + 'mm)以上になっています。'
      });
    }
    if (outerLeft < -0.5 || outerRight > faceOuterW + 0.5) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：外壁側の開口（投影幅 ' + round1(projOuterW) + 'mm）が桝の外幅(' + faceOuterW + 'mm)からはみ出しています。'
      });
    } else if (innerFaceOuterLeft < -0.5 || innerFaceOuterRight > faceOuterW + 0.5) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：斜め貫通（' + side.angleDeg + '°）により内壁側で桝の外幅からはみ出しています。'
      });
    } else if (envelopeLeft < wallT - 0.5 || envelopeRight > faceOuterW - wallT + 0.5) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：開口が桝のコーナー側壁（壁厚部 ' + wallT + 'mm）に食い込んでいます。残壁厚を確認してください。'
      });
    }

    if (openBottom > basin.innerH + 0.5) {
      warnings.push({
        level: 'error',
        side: key,
        message: faceName + '：側溝の底(' + round1(openBottom) + 'mm)が桝の内底(' + basin.innerH + 'mm)を超えています。桝の深さを増やしてください。'
      });
    } else if (sumpDepth < 150) {
      warnings.push({
        level: 'warn',
        side: key,
        message: faceName + '：泥だめ深さが ' + round1(sumpDepth) + 'mm です（一般的な雨水桝の目安150mm未満）。'
      });
    }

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
      stubLen: stubLen,
      maxReach: maxReach,
      planGeom: {
        dVec: dVec,
        nVec: fv.nVec,
        tVec: fv.tVec,
        outCenter: outP_center,
        inCenter: inP_center,
        endCenter: endCenter,
        outOuterL: outP_outerL,
        outOuterR: outP_outerR,
        outInnerL: outP_innerL,
        outInnerR: outP_innerR,
        inOuterL: inP_outerL,
        inOuterR: inP_outerR,
        inInnerL: inP_innerL,
        inInnerR: inP_innerR,
        endOuterL: endP_outerL,
        endOuterR: endP_outerR,
        endInnerL: endP_innerL,
        endInnerR: endP_innerR
      }
    };
  }

  function buildDrawingModel(state) {
    var basin = sanitizeBasin(state && state.basin);
    var warnings = [];
    var rawSides = (state && state.sides) || {};
    var sideKeys = ['top', 'right', 'bottom', 'left'];
    var sides = {};

    var maxReachTop = 0;
    var maxReachBottom = 0;
    var maxReachLeft = 0;
    var maxReachRight = 0;

    for (var i = 0; i < sideKeys.length; i++) {
      var k = sideKeys[i];
      sides[k] = computeSideGeometry(k, rawSides[k], basin, warnings);
    }

    maxReachTop = sides.top.enabled ? sides.top.maxReach : 0;
    maxReachBottom = sides.bottom.enabled ? sides.bottom.maxReach : 0;
    maxReachLeft = sides.left.enabled ? sides.left.maxReach : 0;
    maxReachRight = sides.right.enabled ? sides.right.maxReach : 0;

    // Spacing between Plan View and each surrounding Side View (in mm)
    var baseGap = 320;
    var gapTop = Math.max(baseGap, maxReachTop + 260);
    var gapBottom = Math.max(baseGap, maxReachBottom + 260);
    var gapLeft = Math.max(baseGap, maxReachLeft + 260);
    var gapRight = Math.max(baseGap, maxReachRight + 260);

    var marginLeft = 280;
    var marginRight = 280;
    var marginTop = 290;
    var marginBottom = 280;

    var leftViewW = basin.outerD;
    var leftViewH = basin.totalH;
    var rightViewW = basin.outerD;
    var rightViewH = basin.totalH;
    var topViewW = basin.outerW;
    var topViewH = basin.totalH;
    var bottomViewW = basin.outerW;
    var bottomViewH = basin.totalH;

    var planX = marginLeft + leftViewW + gapLeft;
    var planY = marginTop + topViewH + gapTop;

    // Ensure Left/Right views never collide vertically with Top/Bottom margin
    var leftY = planY + (basin.outerD - leftViewH) / 2;
    var rightY = planY + (basin.outerD - rightViewH) / 2;

    var minY = Math.min(marginTop, leftY, rightY);
    var shiftY = minY < marginTop ? (marginTop - minY) : 0;

    planY += shiftY;
    leftY += shiftY;
    rightY += shiftY;

    var topView = { x: planX, y: marginTop, w: topViewW, h: topViewH };
    var bottomView = { x: planX, y: planY + basin.outerD + gapBottom, w: bottomViewW, h: bottomViewH };
    var leftView = { x: marginLeft, y: leftY, w: leftViewW, h: leftViewH };
    var rightView = { x: planX + basin.outerW + gapRight, y: rightY, w: rightViewW, h: rightViewH };
    var planView = { x: planX, y: planY, w: basin.outerW, h: basin.outerD };

    var totalWidth = rightView.x + rightView.w + marginRight;
    var totalHeight = Math.max(
      bottomView.y + bottomView.h + marginBottom,
      leftView.y + leftView.h + marginBottom,
      rightView.y + rightView.h + marginBottom
    );

    return {
      title: (state && state.title) || '溜桝（雨水桝）5面図',
      projectNote: (state && state.projectNote) || '',
      basin: basin,
      sides: sides,
      warnings: warnings,
      layout: {
        totalWidth: totalWidth,
        totalHeight: totalHeight,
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
