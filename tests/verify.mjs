import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// Load modules in browser-like global namespace order
globalThis.Tamemasu = {};
const catalog = require('../js/catalog.js');
const geometry = require('../js/geometry.js');
const renderer = require('../js/svg-renderer.js');
const exporters = require('../js/exporters.js');
require('../js/app.js');
const stateUtil = globalThis.Tamemasu.stateUtil;

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  [PASS]', name);
}

console.log('=== tamemasu-cad 自動検証 ===');

test('規格マスタ（溜桝・側溝）の整合性確認', () => {
  assert.ok(catalog.BASIN_PRESETS.length >= 20, '溜桝プリセット数');
  assert.ok(catalog.GUTTER_PRESETS.length >= 40, '側溝プリセット数');

  for (const b of catalog.BASIN_PRESETS) {
    assert.ok(b.innerW > 0 && b.innerD > 0 && b.wallT > 0 && b.innerH > 0 && b.bottomT > 0, `溜桝異常値: ${b.id}`);
  }
  for (const g of catalog.GUTTER_PRESETS) {
    assert.ok(g.outerW > g.innerW, `側溝外幅>内幅: ${g.id}`);
    assert.ok(g.outerH >= g.innerH, `側溝全高>=内高: ${g.id}`);
  }

  // Frequently used gutters (自由勾配・新FS) appear first in catalog & all quick-chip IDs exist
  assert.ok(catalog.GUTTER_PRESETS[0].id.startsWith('reborn-'), '先頭が自由勾配側溝であること');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const chipIds = [...html.matchAll(/data-gutter="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(chipIds.length >= 12, 'クイック選択チップが12個以上あること');
  const idSet = new Set(catalog.GUTTER_PRESETS.map((g) => g.id));
  for (const cid of chipIds) {
    assert.ok(idSet.has(cid), `クイック選択IDがマスタに存在すること: ${cid}`);
  }
});

test('直角接続の配置計算（中央揃え・外側左端揃え・外側右端揃え・内壁揃え）', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'center', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      right: { enabled: true, outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      bottom: { enabled: true, outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'right', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      left: { enabled: true, outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', alignRef: 'inner', offset: 0, dropFromTop: 0, angleDeg: 0 }
    }
  });

  // Basin outerW = 800
  assert.equal(model.basin.outerW, 800);
  assert.equal(model.basin.totalH, 800);

  // Top center: [200, 600]
  assert.equal(Math.round(model.sides.top.outerLeft), 200);
  assert.equal(Math.round(model.sides.top.outerRight), 600);

  // Right left-aligned to basin outermost edge (0): [0, 400]
  assert.equal(Math.round(model.sides.right.outerLeft), 0);
  assert.equal(Math.round(model.sides.right.outerRight), 400);

  // Bottom right-aligned to basin outermost edge (800): [400, 800]
  assert.equal(Math.round(model.sides.bottom.outerLeft), 400);
  assert.equal(Math.round(model.sides.bottom.outerRight), 800);

  // Left inner-aligned (water channel left edge at wallT=150 -> innerChanLeft=150, outerLeft=100)
  assert.equal(Math.round(model.sides.left.innerChanLeft), 150);
  assert.equal(Math.round(model.sides.left.outerLeft), 100);

  // Sump depth = 650 - (360 - 60) = 350
  assert.equal(model.sides.top.sumpDepth, 350);
});

test('斜め接続（+30° / -30°）の投影開口幅・内壁貫通ズレ計算', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 600, innerD: 600, wallT: 150, innerH: 750, bottomT: 150 },
    sides: {
      top: { enabled: true, outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'center', angleDeg: 30 },
      bottom: { enabled: true, outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'center', angleDeg: 30 },
      left: { enabled: true, outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'center', angleDeg: -30 },
      right: { enabled: false }
    }
  });

  const expectedProj = 420 / Math.cos(Math.PI / 6); // ~484.974
  const expectedShift = 150 * Math.tan(Math.PI / 6); // ~86.602

  assert.ok(Math.abs(model.sides.top.projOuterW - expectedProj) < 0.01);
  // Top +30deg goes UP-RIGHT outside, so inward goes LEFT (-X => negative shift)
  assert.ok(Math.abs(model.sides.top.shiftToInner - (-expectedShift)) < 0.01);
  // Bottom +30deg goes DOWN-LEFT outside, so inward goes RIGHT (+X => positive shift)
  assert.ok(Math.abs(model.sides.bottom.shiftToInner - expectedShift) < 0.01);
  // Left -30deg goes LEFT-DOWN outside, so inward goes RIGHT-UP (-Y => negative shift)
  assert.ok(Math.abs(model.sides.left.shiftToInner - (-expectedShift)) < 0.01);
});

test('干渉・はみ出し・泥だめ不足の警告検出', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 300, innerD: 300, wallT: 100, innerH: 400, bottomT: 100 },
    sides: {
      top: { enabled: true, outerW: 600, innerW: 400, outerH: 450, innerH: 350, lidT: 50, bottomT: 50, align: 'center', angleDeg: 30 },
      right: { enabled: true, outerW: 300, innerW: 200, outerH: 350, innerH: 250, lidT: 50, bottomT: 50, align: 'center', angleDeg: 0 },
      bottom: { enabled: false },
      left: { enabled: false }
    }
  });

  assert.ok(model.warnings.some((w) => w.side === 'top' && w.level === 'error' && w.message.includes('はみ出して')));
  assert.ok(model.warnings.some((w) => w.side === 'top' && w.level === 'error' && w.message.includes('内底')));
  assert.ok(model.warnings.some((w) => w.side === 'right' && w.level === 'warn' && w.message.includes('泥だめ')));
});

test('SVG 5面図レンダリング検証（NaN/undefinedなし・全5面出力）', () => {
  const model = geometry.buildDrawingModel({
    title: 'テスト溜桝図面',
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, label: 'JIS U-300B', outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', angleDeg: 20 },
      right: { enabled: true, label: 'FPU 300×300', outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'center', angleDeg: 0 },
      bottom: { enabled: false },
      left: { enabled: true, label: '新FS 300×400', outerW: 420, innerW: 300, outerH: 605, innerH: 400, lidT: 125, bottomT: 80, align: 'right', angleDeg: -15 }
    }
  });

  const svg = renderer.renderSVG(model, { includeStamp: true });
  assert.ok(svg.startsWith('<?xml version="1.0"'), 'XML宣言あり');
  assert.ok(svg.includes('id="view-plan"'), '平面図あり');
  assert.ok(svg.includes('id="view-top"'), '上側面あり');
  assert.ok(svg.includes('id="view-right"'), '右側面あり');
  assert.ok(svg.includes('id="view-bottom"'), '下側面あり');
  assert.ok(svg.includes('id="view-left"'), '左側面あり');
  assert.ok(svg.includes('diag-inner-opening'), '斜め内壁破線あり');
  assert.ok(!svg.includes('class="active-view-halo"'), '出力SVGには編集中ハイライト要素を含めない');
  assert.ok(!svg.includes('【編集中】'), '出力SVGには編集中ラベルを含めない');
  assert.ok(!svg.includes('NaN'), 'NaNなし');
  assert.ok(!svg.includes('undefined'), 'undefinedなし');

  const previewSvg = renderer.renderSVG(model, { includeStamp: true, activeSide: 'top' });
  assert.ok(previewSvg.includes('class="active-view-halo"'), 'プレビューSVGでは選択中面をハイライト');
  assert.ok(previewSvg.includes('data-side="top"'), 'クリック切替用data-side属性あり');
});

test('AutoCAD R12 (AC1009) DXF 出力の構造・CRLF・手動側溝寸法・ASCII互換性検証 (M2)', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, presetId: 'jis-u300b', outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', angleDeg: 25 },
      right: { enabled: true, presetId: 'custom', label: '既設U字溝', outerW: 410, innerW: 300, outerH: 370, innerH: 300, lidT: 0, bottomT: 70, align: 'center', angleDeg: 0 },
      bottom: { enabled: false },
      left: { enabled: true, presetId: 'reborn-300x400', outerW: 500, innerW: 300, outerH: 545, innerH: 400, lidT: 145, bottomT: 0, align: 'center', angleDeg: -15 }
    }
  });

  const dxf = exporters.generateDXF(model);
  assert.ok(dxf.includes('\r\n'), 'DXFはCRLF改行であること');
  assert.ok(dxf.endsWith('EOF\r\n'), 'EOF終端(CRLF)あり');
  const lines = dxf.slice(0, -2).split('\r\n');

  assert.equal(lines.length % 2, 0, 'DXFのグループコードと値のペア数が偶数であること');
  assert.ok(dxf.includes('AC1009'), 'R12バージョン指定');
  assert.ok(dxf.includes('ENTITIES'), 'ENTITIESセクションあり');
  assert.ok(dxf.includes('CUSTOM 410x370 ANG=0deg'), '手動入力側溝の寸法がDXFに反映されること');
  assert.ok(!dxf.includes('NaN'), 'NaNなし');
  assert.ok(!dxf.includes('undefined'), 'undefinedなし');
  assert.ok(!/[^\r\n\x20-\x7E]/.test(dxf), 'AutoCAD R12文字化け防止のため純ASCIIであること');

  for (const layer of ['OUTLINE', 'HIDDEN', 'OPENING', 'GUTTER', 'CENTER', 'DIM', 'TEXT', 'FRAME']) {
    assert.ok(dxf.includes('\r\n' + layer + '\r\n'), `レイヤー ${layer} が含まれること`);
  }
});

test('既設側溝の内高(innerH)が水路底・泥だめ深さに反映され不整合時は警告 (H1)', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, outerW: 400, innerW: 300, outerH: 400, innerH: 250, lidT: 50, bottomT: 60, align: 'center', dropFromTop: 0, angleDeg: 0 },
      right: { enabled: true, outerW: 400, innerW: 300, outerH: 400, innerH: 380, lidT: 50, bottomT: 60, align: 'center', dropFromTop: 0, angleDeg: 0 },
      bottom: { enabled: false },
      left: { enabled: false }
    }
  });

  // Top: waterTop=50, waterBottom=min(340, 50+250)=300, sumpDepth=650-300=350
  assert.equal(model.sides.top.waterBottom, 300);
  assert.equal(model.sides.top.sumpDepth, 350);
  // Right: 50 + 380 + 60 = 490 > 400 -> warn
  assert.ok(model.warnings.some((w) => w.side === 'right' && w.level === 'warn' && w.message.includes('全高')));
});

test('隣接2面のコーナー干渉・斜め衝突を検出 (M1)', () => {
  const cornerModel = geometry.buildDrawingModel({
    basin: { innerW: 400, innerD: 400, wallT: 150, innerH: 700, bottomT: 150 },
    sides: {
      top: { enabled: true, outerW: 380, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', alignRef: 'outer', angleDeg: 0 },
      left: { enabled: true, outerW: 380, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', alignRef: 'outer', angleDeg: 0 },
      right: { enabled: false },
      bottom: { enabled: false }
    }
  });
  assert.ok(cornerModel.warnings.some((w) => w.level === 'error' && w.message.includes('コーナー部で干渉')));

  const stubCrossModel = geometry.buildDrawingModel({
    basin: { innerW: 400, innerD: 400, wallT: 150, innerH: 700, bottomT: 150 },
    sides: {
      top: { enabled: true, outerW: 300, innerW: 200, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', alignRef: 'inner', offset: -50, angleDeg: -60 },
      left: { enabled: true, outerW: 300, innerW: 200, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', alignRef: 'inner', offset: -50, angleDeg: 60 },
      right: { enabled: false },
      bottom: { enabled: false }
    }
  });
  assert.ok(stubCrossModel.warnings.some((w) => w.level === 'error' && w.message.includes('コーナー部で干渉')));
});

test('長い現場名・備考の表題枠内2行折り返しと省略 (M3)', () => {
  const longNote = '福岡市中央区天神一丁目地内 道路側溝改良および雨水溜桝新設工事（第3工区・既設U字溝接続箇所 No.12-A）詳細確認用';
  const model = geometry.buildDrawingModel({
    title: 'とても長い図面タイトル名テスト用溜桝雨水桝構造図面確認シート',
    projectNote: longNote,
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: { top: { enabled: false }, right: { enabled: false }, bottom: { enabled: false }, left: { enabled: false } }
  });

  const svg = renderer.renderSVG(model, { includeStamp: true });
  const stampMatch = svg.match(/<g id="title-stamp">[\s\S]*?<\/g>/);
  assert.ok(stampMatch, '表題枠あり');
  assert.ok(stampMatch[0].includes('…'), '長文が省略記号で枠内に収められていること');
  const noteTextCount = (stampMatch[0].match(/class="stamp-note"/g) || []).length;
  assert.equal(noteTextCount, 2, '備考が2行に折り返されていること');
});

test('空文字入力の0誤変換防止(H2)・欠損保存データの安全補完(H3)・fieldset無効化(L1)', () => {
  assert.equal(stateUtil.parseNumericInput(''), null);
  assert.equal(stateUtil.parseNumericInput('   '), null);
  assert.equal(stateUtil.parseNumericInput('0'), 0);
  assert.equal(stateUtil.parseNumericInput('-30'), -30);

  const recovered = stateUtil.mergeStateWithDefaults({
    basin: { innerW: 700 },
    sides: { top: { enabled: true, angleDeg: 15 } }
  });
  assert.equal(recovered.basin.innerW, 700);
  assert.equal(recovered.basin.wallT, 150, '欠損した壁厚が初期値補完される');
  assert.equal(recovered.sides.top.angleDeg, 15);
  assert.ok(recovered.sides.right && recovered.sides.bottom && recovered.sides.left, '欠損した3面が補完される');

  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('<fieldset id="side-fields"'), '接続OFF面のキーボード遮断用fieldsetあり');
});

test('外側端揃え時の壁内平行斜め摺り付け（水路幅維持・左右角度一致・DXF/SVG出力・急角度警告）', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, presetId: 'fpu-300x300', label: 'FPU 300×300', outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'left', alignRef: 'outer', angleDeg: 0 },
      bottom: { enabled: true, presetId: 'fpu-300x300', label: 'FPU 300×300', outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'right', alignRef: 'outer', angleDeg: 0 },
      right: { enabled: false },
      left: { enabled: false }
    }
  });

  // Top left-flush: outer water [60, 360] -> inner water [150, 450] (+90mm parallel shift)
  const top = model.sides.top;
  assert.equal(Math.round(top.wallOpenOuterL), 60);
  assert.equal(Math.round(top.wallOpenOuterR), 360);
  assert.equal(Math.round(top.wallOpenInnerL), 150);
  assert.equal(Math.round(top.wallOpenInnerR), 450);
  assert.equal(Math.round(top.wallOpenInnerW), 300, '水路幅300mmを維持');
  assert.equal(top.isTapered, true);
  const expectedDeg = Math.atan2(90, 150) * 180 / Math.PI; // ~30.96 deg
  assert.ok(Math.abs(top.taperDegL - expectedDeg) < 0.05);
  assert.ok(Math.abs(top.taperDegR - expectedDeg) < 0.05, '両壁とも平行に同角度で振る');

  // Bottom right-flush: outer water [440, 740] -> inner water [350, 650] (-90mm parallel shift)
  const bot = model.sides.bottom;
  assert.equal(Math.round(bot.wallOpenInnerL), 350);
  assert.equal(Math.round(bot.wallOpenInnerR), 650);
  assert.ok(Math.abs(bot.taperDegL - (-expectedDeg)) < 0.05);

  const svg = renderer.renderSVG(model, { includeStamp: true });
  assert.ok(svg.includes('壁摺付 31°'), 'SVGに壁摺付角度が表示される');
  assert.ok(svg.includes('class="diag-inner-opening"'), '側面図に内壁側破線開口が表示される');
  assert.ok(
    svg.indexOf('class="side-opening-water"') < svg.indexOf('class="diag-inner-opening"'),
    '側面図で橙破線開口が青水路開口の前面に描画されること (H1)'
  );
  const planSection = svg.match(/<g id="view-plan">[\s\S]*?<\/g>/)[0];
  assert.ok(
    planSection.lastIndexOf('class="gutter-cut-fill"') < planSection.indexOf('class="face-tag"'),
    '平面図の面ラベルが開口塗りより前面に描画されること (L1)'
  );

  const dxf = exporters.generateDXF(model);
  assert.ok(dxf.includes('TAPER=31deg'), 'DXFにTAPER角度注記が出力される');
  assert.ok(dxf.includes('IN_OPEN=300'), 'DXFに内壁開口幅が出力される');

  // Flow bend > 45 deg warning when angled + outer-flush (H2)
  const kinkModel = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'left', alignRef: 'outer', angleDeg: 20 },
      right: { enabled: false },
      bottom: { enabled: false },
      left: { enabled: false }
    }
  });
  assert.ok(kinkModel.sides.top.maxBendDeg > 45, '外側+20°×壁内摺付の折れ角が45°超になること');
  assert.ok(kinkModel.warnings.some((w) => w.level === 'warn' && w.message.includes('折れ角')));

  // Wider-than-basin clamping: isParallelTaper=false (M1)
  const steepModel = geometry.buildDrawingModel({
    basin: { innerW: 350, innerD: 350, wallT: 80, innerH: 600, bottomT: 100 },
    sides: {
      top: { enabled: true, outerW: 520, innerW: 400, outerH: 400, innerH: 300, lidT: 50, bottomT: 50, align: 'left', alignRef: 'outer', angleDeg: 0 },
      right: { enabled: false },
      bottom: { enabled: false },
      left: { enabled: false }
    }
  });
  assert.equal(steepModel.sides.top.wallOpenInnerW, 350, '桝内幅超過時は桝内幅へクランプ');
  assert.equal(steepModel.sides.top.isParallelTaper, false, '非平行の絞り込みとして判別されること (M1)');
  assert.ok(steepModel.warnings.some((w) => w.level === 'warn' && w.message.includes('絞り込んでいます')));
});

test('PDF出力の定型縮尺計算・A4/A3収まり判定・表題枠/DXF反映', () => {
  const baseState = {
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, presetId: 'fs-300x300', outerW: 410, innerW: 300, outerH: 500, innerH: 300, lidT: 120, bottomT: 80, align: 'left', alignRef: 'outer', angleDeg: 0 },
      right: { enabled: true, presetId: 'reborn-300x300', outerW: 500, innerW: 300, outerH: 445, innerH: 300, lidT: 145, bottomT: 0, align: 'center', angleDeg: 0 },
      bottom: { enabled: false },
      left: { enabled: false }
    }
  };

  // Auto standard scale on A4
  const autoA4 = geometry.buildDrawingModel({ ...baseState, paperSize: 'A4', printScale: 'auto-std' });
  assert.equal(autoA4.printSpec.mode, 'scaled');
  assert.equal(autoA4.printSpec.fitsPaper, true, '自動定型縮尺はA4に収まること');
  assert.ok(geometry.STD_SCALES.includes(autoA4.printSpec.scaleDenom), '定型縮尺であること');
  const svgA4 = renderer.renderSVG(autoA4, { includeStamp: true });
  assert.ok(svgA4.includes(autoA4.printSpec.scaleText + ' (A4横)'), 'SVG表題枠に縮尺と用紙が表示される');

  // Manual 1/10 on A4 overflows and warns
  const overA4 = geometry.buildDrawingModel({ ...baseState, paperSize: 'A4', printScale: 10 });
  assert.equal(overA4.printSpec.fitsPaper, false, '1/10はA4に収まらない');
  assert.ok(overA4.warnings.some((w) => w.level === 'warn' && w.message.includes('PDF縮尺 1/10')));

  // Manual 1/20 on A3 fits cleanly & appears in DXF title
  const okA3 = geometry.buildDrawingModel({ ...baseState, paperSize: 'A3', printScale: 20 });
  assert.equal(okA3.printSpec.fitsPaper, true, '1/20はA3横で収まること');
  assert.equal(okA3.printSpec.scaleText, 'S=1/20');
  const dxfA3 = exporters.generateDXF(okA3);
  assert.ok(dxfA3.includes('PDF S=1/20 A3'), 'DXF表題欄に参考PDF縮尺が含まれる');

  // Fit mode -> NON SCALE
  const fitA4 = geometry.buildDrawingModel({ ...baseState, paperSize: 'A4', printScale: 'fit' });
  assert.equal(fitA4.printSpec.mode, 'fit');
  assert.equal(fitA4.printSpec.scaleText, 'NON SCALE');

  // Saved state fallback
  const merged = stateUtil.mergeStateWithDefaults({ basin: { innerW: 500 } });
  assert.equal(merged.paperSize, 'A4');
  assert.equal(merged.printScale, 'auto-std');
});

function createAppTestHarness(options = {}) {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const appSrc = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const elements = new Map();
  const windowListeners = {};
  const queuedTimers = [];
  const store = new Map();
  let focusedId = null;
  let lastScrolledId = null;

  function makeEl(id, tag = 'div', attrs = {}) {
    const classes = new Set();
    return {
      id,
      tagName: tag.toUpperCase(),
      value: '',
      checked: false,
      disabled: false,
      open: id === 'legend-details',
      hidden: false,
      textContent: '',
      innerHTML: '',
      className: '',
      scrollLeft: 0,
      scrollTop: 0,
      children: [],
      style: { setProperty() {}, removeProperty() {} },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, force) {
          const shouldAdd = force === undefined ? !classes.has(c) : Boolean(force);
          if (shouldAdd) classes.add(c); else classes.delete(c);
        },
        contains(c) { return classes.has(c); }
      },
      attributes: { ...attrs },
      listeners: {},
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] ?? null; },
      addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
      appendChild(child) { this.children.push(child); },
      scrollIntoView() { lastScrolledId = id; },
      focus() { focusedId = id; }
    };
  }

  for (const id of htmlIds) elements.set(id, makeEl(id));
  const bySelector = {
    '.gutter-chip': [...html.matchAll(/class="gutter-chip"[^>]*data-gutter="([^"]+)"/g)]
      .map((m) => makeEl('', 'button', { 'data-gutter': m[1] })),
    '.side-tab': [...html.matchAll(/class="side-tab[^"]*"[^>]*data-side="([^"]+)"/g)]
      .map((m) => makeEl('', 'button', { 'data-side': m[1] })),
    '.align-btn': [...html.matchAll(/class="align-btn"[^>]*data-align="([^"]+)"/g)]
      .map((m) => makeEl('', 'button', { 'data-align': m[1] })),
    '.chip-btn': [...html.matchAll(/class="chip-btn"[^>]*data-angle="([^"]+)"/g)]
      .map((m) => makeEl('', 'button', { 'data-angle': m[1] }))
  };

  const sandbox = {
    Tamemasu: { catalog, geometry, renderer, exporters },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); }
    },
    document: {
      readyState: 'complete',
      head: { appendChild() {} },
      body: { appendChild() {}, removeChild() {} },
      getElementById: (id) => elements.get(id) || null,
      createElement: (tag) => makeEl('', tag),
      querySelectorAll: (sel) => bySelector[sel] || [],
      addEventListener() {}
    },
    matchMedia: () => ({ matches: Boolean(options.isMobile) }),
    addEventListener(ev, fn) { (windowListeners[ev] ||= []).push(fn); },
    setTimeout(fn) { queuedTimers.push(fn); return queuedTimers.length; },
    clearTimeout() {}
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(appSrc, sandbox, { filename: 'js/app.js' });

  return {
    appSrc,
    htmlIds,
    elements,
    chipEls: bySelector['.gutter-chip'],
    tabEls: bySelector['.side-tab'],
    alignEls: bySelector['.align-btn'],
    angleChipEls: bySelector['.chip-btn'],
    windowListeners,
    getFocusedId: () => focusedId,
    getLastScrolledId: () => lastScrolledId,
    flushTimers: () => { while (queuedTimers.length) queuedTimers.shift()(); }
  };
}

test('画面初期化(init)と主要タップ・ボタン操作がエラーなく動作すること', () => {
  const { appSrc, htmlIds, elements, chipEls, tabEls, alignEls, angleChipEls } = createAppTestHarness();

  const appIds = [...new Set([...appSrc.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]))];
  assert.deepEqual(
    appIds.filter((id) => !htmlIds.has(id)),
    [],
    'app.jsが参照する全IDがindex.htmlに存在すること'
  );

  // Initial render completed
  assert.ok(elements.get('svg-stage').innerHTML.includes('<svg'), '初回SVG図面が描画されること');
  assert.ok(elements.get('spec-table-body').innerHTML.includes('溜桝本体'), '初回仕様一覧表が描画されること');

  // Side tab tap switches active side
  assert.equal(tabEls[1].listeners.click?.length, 1, '面タブにクリックハンドラが登録されること');
  tabEls[1].listeners.click[0]();
  assert.equal(tabEls[1].getAttribute('aria-selected'), 'true', '右(B面)タブが選択状態になること');

  // Quick gutter chip tap updates preset
  assert.equal(chipEls[0].listeners.click?.length, 1, '1タップ側溝ボタンにハンドラが登録されること');
  chipEls[0].listeners.click[0]();
  assert.equal(elements.get('side-preset').value, chipEls[0].getAttribute('data-gutter'));

  // Align, angle chip, zoom, reset & undo buttons respond
  alignEls[2].listeners.click[0]();
  assert.equal(alignEls[2].classList.contains('active'), true);
  angleChipEls[1].listeners.click[0]();
  assert.equal(elements.get('side-angle').value, -15);
  elements.get('btn-zoom-in').listeners.click[0]();
  assert.equal(elements.get('zoom-label').textContent, '120%');
  elements.get('btn-reset').listeners.click[0]();
  assert.equal(elements.get('zoom-label').textContent, '100%');
  elements.get('toast-undo-btn').listeners.click[0]();
  tabEls[1].listeners.click[0]();
  assert.equal(elements.get('side-angle').value, -15);
});

test('監査修正6件の再発防止検証（PDF警告・中央揃え表記・印刷CSS・カスタム補正・パン後クリック・PNG比率）', () => {
  // 1. PDF overflow warnings: A3 doesn't repeat A3, 1/100 overflow suggests NON SCALE, side=null/target='print'
  const a3Over = geometry.buildDrawingModel({
    paperSize: 'A3',
    printScale: 10,
    basin: { innerW: 1000, innerD: 1000, wallT: 150, innerH: 1050, bottomT: 150 },
    sides: { top: { enabled: false }, right: { enabled: false }, bottom: { enabled: false }, left: { enabled: false } }
  });
  const a3Warn = a3Over.warnings.find((w) => w.target === 'print');
  assert.ok(a3Warn, 'PDF縮尺警告に target="print" が付くこと');
  assert.equal(a3Warn.side, null, 'PDF縮尺警告は特定側溝面(side)に紐づけないこと');
  assert.ok(!a3Warn.message.includes('または A3横'), 'A3横選択時に重複してA3横を提案しないこと');

  const hugeA4 = geometry.buildDrawingModel({
    paperSize: 'A4',
    printScale: 'auto-std',
    basin: { innerW: 3000, innerD: 3000, wallT: 500, innerH: 4000, bottomT: 500 },
    sides: {
      top: { enabled: true, outerW: 830, innerW: 600, outerH: 830, innerH: 600, lidT: 230, bottomT: 0, align: 'center', angleDeg: 45 },
      right: { enabled: false },
      bottom: { enabled: false },
      left: { enabled: false }
    }
  });
  const hugeWarn = hugeA4.warnings.find((w) => w.target === 'print');
  assert.ok(hugeWarn && hugeWarn.message.includes('NON SCALE'), '1/100超過時はNON SCALEを案内すること');

  // 3. Print CSS uses display: block on .canvas-wrapper to prevent flex shrinking of scaled PDF
  const css = fs.readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  const printBlock = css.slice(css.indexOf('@media print'));
  assert.match(printBlock, /\.canvas-wrapper\s*\{[^}]*display:\s*block;/, '印刷CSSの.canvas-wrapperがdisplay:blockであること');

  // 6. PNG export size preserves aspect ratio on extreme tall/wide sheets
  const tallSize = exporters.computePngSize(2000, 10000);
  assert.ok(Math.abs(tallSize.width / tallSize.height - 2000 / 10000) < 0.005, '縦長図面のPNG縦横比を維持すること');
  const wideSize = exporters.computePngSize(10000, 2000);
  assert.ok(Math.abs(wideSize.width / wideSize.height - 10000 / 2000) < 0.005, '横長図面のPNG縦横比を維持すること');

  // 1(UI), 2(center spec text), 4(custom blur label sync), 5(pan outside mouseup)
  const { elements, tabEls, windowListeners, getFocusedId, flushTimers } = createAppTestHarness();

  // 2. Center-aligned right/left sides in spec table omit 外側揃え / 内壁揃え
  const specHtml = elements.get('spec-table-body').innerHTML;
  assert.ok(!specHtml.includes('中央揃え（外側揃え'), '中央揃え時に外側揃え表記を出さないこと');
  assert.ok(!specHtml.includes('中央揃え（内壁揃え'), '中央揃え時に内壁揃え表記を出さないこと');
  assert.ok(specHtml.includes('中央揃え / 斜め +10°'), '中央揃え表記が簡潔に出力されること');

  // 1(UI). Overflow scale warning does not flag top tab and clicking focuses print-scale
  elements.get('print-scale').listeners.change[0]({ target: { value: '10' } });
  assert.equal(elements.get('alert-top').className, 'tab-alert', 'PDF縮尺警告で上(A面)タブに警告ドットを出さないこと');
  const warnBtns = elements.get('warnings-container').children;
  const printWarnBtn = warnBtns.find((b) => b.innerHTML.includes('縮尺設定を開く'));
  assert.ok(printWarnBtn, 'PDF警告に「縮尺設定を開く」リンクが表示されること');
  printWarnBtn.listeners.click[0]();
  assert.equal(getFocusedId(), 'print-scale', 'PDF警告クリックで縮尺セレクトへフォーカスすること');

  // 4. Custom basin blur clamps out-of-range value and syncs label in spec table
  elements.get('basin-preset').listeners.change[0]({ target: { value: 'custom' } });
  elements.get('basin-innerW').listeners.input[0]({ target: { value: '50' } });
  elements.get('basin-innerW').listeners.blur[0]();
  assert.equal(elements.get('basin-innerW').value, 100);
  assert.ok(elements.get('spec-table-body').innerHTML.includes('カスタム溜桝 100×500'), 'カスタム溜桝のblur補正後に名称も同期すること');

  // 5. Drag-pan released outside svg-stage does not swallow next side click
  elements.get('btn-zoom-in').listeners.click[0]();
  elements.get('canvas-wrapper').listeners.mousedown[0]({ button: 0, clientX: 100, clientY: 100 });
  windowListeners.mousemove[0]({ clientX: 140, clientY: 100 });
  windowListeners.mouseup[0]();
  flushTimers();
  const mockSideTarget = { closest: () => ({ getAttribute: () => 'right' }) };
  elements.get('svg-stage').listeners.click[0]({ target: mockSideTarget });
  assert.equal(tabEls[1].getAttribute('aria-selected'), 'true', '枠外ドロップ後の次クリックで側面切替が反応すること');
});

test('UI/UX改善5件の検証（角度ハイライト・コピーUndo・接続OFF導線・スマホ凡例折りたたみ・編集中バー）', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('scroll-margin-top: 72px;'), '固定バー被り防止のscroll-margin-topがあること');
  assert.ok(css.includes('font-size: 16px;'), 'スマホ入力ズーム防止の16px指定があること');
  assert.ok(html.includes('inputmode="numeric" id="basin-innerW"'), '正数値欄にinputmode="numeric"があること');
  assert.ok(!html.includes('inputmode="numeric" id="side-offset"'), '負数対応のoffset欄はnumeric制限しないこと');

  const mobile = createAppTestHarness({ isMobile: true });
  assert.equal(mobile.elements.get('legend-details').open, false, 'スマホ幅では初期状態で凡例が折りたたまれて図面が見やすいこと');

  // Active angle chip highlight on default top side (0deg = index 2)
  assert.equal(mobile.angleChipEls[2].classList.contains('active'), true, '初期0°の角度チップが選択ハイライトされること');
  mobile.angleChipEls[4].listeners.click[0](); // +30°
  assert.equal(mobile.angleChipEls[4].classList.contains('active'), true, '+30°選択時にチップがハイライトされること');
  assert.equal(mobile.angleChipEls[2].classList.contains('active'), false);

  // Disabled bottom side shows 1-tap enable UI & tapping enables it
  mobile.tabEls[2].listeners.click[0](); // bottom (default OFF)
  assert.equal(mobile.elements.get('side-disabled-state').hidden, false, '接続なし面で案内パネルが表示されること');
  assert.equal(mobile.elements.get('active-side-pill').textContent, 'C面（下）');
  assert.equal(mobile.elements.get('active-side-summary').textContent, '接続なし');
  mobile.elements.get('btn-enable-side').listeners.click[0]();
  assert.equal(mobile.elements.get('side-enabled').checked, true, '1タップボタンで側溝接続がONになること');
  assert.equal(mobile.elements.get('side-disabled-state').hidden, true);

  // Copy opposite supports Undo
  mobile.tabEls[0].listeners.click[0](); // top (+30°)
  mobile.elements.get('btn-copy-opposite').listeners.click[0](); // copies to bottom
  assert.equal(mobile.elements.get('toast-undo-btn').hidden, false, '反対面コピー直後に「元に戻す」が表示されること');
  mobile.tabEls[2].listeners.click[0]();
  assert.equal(mobile.elements.get('side-angle').value, 30);
  mobile.elements.get('toast-undo-btn').listeners.click[0]();
  assert.equal(mobile.elements.get('side-angle').value, 0, 'コピー前の角度へ元に戻せること');

  // Active side jump button scrolls to side editor card
  mobile.elements.get('btn-jump-side-editor').listeners.click[0]();
  assert.equal(mobile.getLastScrolledId(), 'side-config-card', '編集中バーのボタンで編集カードへ移動すること');

  // Toast timeout hides Undo button and discards stale undo snapshot
  mobile.tabEls[0].listeners.click[0]();
  mobile.elements.get('btn-copy-opposite').listeners.click[0]();
  assert.equal(mobile.elements.get('toast-undo-btn').hidden, false);
  mobile.flushTimers();
  assert.equal(mobile.elements.get('toast-undo-btn').hidden, true, 'トースト消滅時に元に戻すボタンがhiddenになること');
  mobile.tabEls[2].listeners.click[0]();
  mobile.elements.get('toast-undo-btn').listeners.click[0]();
  assert.equal(mobile.elements.get('side-angle').value, 30, 'トースト消滅後は元に戻すが誤発動しないこと');

  // Long unbroken label wraps safely inside active-side-bar & corrupted saved state falls back cleanly
  assert.match(css, /\.active-side-summary\s*\{[^}]*overflow-wrap:\s*anywhere;/, '長い側溝名の折り返し保護があること');
  const recoveredBad = stateUtil.mergeStateWithDefaults({
    printScale: 'invalid-scale',
    basin: { innerW: null, wallT: 'oops' },
    sides: { top: { enabled: true, outerW: null, angleDeg: 'NaN' } }
  });
  assert.equal(recoveredBad.printScale, 'auto-std', '不正な保存縮尺が初期値へフォールバックすること');
  assert.equal(recoveredBad.basin.innerW, 500, 'null数値の溜桝幅が初期値へフォールバックすること');
  assert.equal(recoveredBad.basin.wallT, 150, '非数値の壁厚が初期値へフォールバックすること');
  assert.equal(recoveredBad.sides.top.outerW, 410, 'null数値の側溝外幅が初期値へフォールバックすること');
  assert.equal(recoveredBad.sides.top.angleDeg, 0, 'NaN文字列の角度が初期値へフォールバックすること');
});

test('施工必須寸法線（水路開口・水路底深さ・泥だめ・底版厚・壁厚/内法）がSVGとDXF双方に出力されること', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, presetId: 'fs-300x300', label: '新FS 300×300', outerW: 410, innerW: 300, outerH: 500, innerH: 300, lidT: 120, bottomT: 80, align: 'left', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      right: { enabled: true, presetId: 'reborn-300x300', label: '自由勾配 300×300', outerW: 500, innerW: 300, outerH: 445, innerH: 300, lidT: 145, bottomT: 0, align: 'center', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      bottom: { enabled: false },
      left: { enabled: false }
    }
  });

  const svg = renderer.renderSVG(model, { includeStamp: true, activeSide: 'top' });
  const topView = svg.match(/<g id="view-top"[\s\S]*?<\/g>/)[0];
  const planView = svg.match(/<g id="view-plan"[\s\S]*?<\/g>/)[0];
  const topDims = [...topView.matchAll(/class="dim-text"[^>]*>([^<]+)</g)].map((m) => m[1]);
  const planDims = [...planView.matchAll(/class="dim-text"[^>]*>([^<]+)</g)].map((m) => m[1]);

  // Top side (fs-300x300 left flush: outerLeft=0, projOuterW=410, wallOpenOuterL=55, projInnerW=300, remain=445, waterBottom=420, sumpDepth=230, bottomT=150, wallT=150, innerW=500)
  for (const expected of ['55', '300', '445', '410', '390', '420', '230', '150', '500', '800', 'H=800']) {
    assert.ok(topDims.includes(expected), `上側面図に寸法「${expected}」が出力されること (actual: ${topDims.join(',')})`);
  }
  // Plan free sides (bottom & left) show 2-tier dims: wallT=150, inner=500, outer=800
  assert.ok(planDims.includes('150') && planDims.includes('500') && planDims.includes('800'), '平面図の空き面に壁厚・内法・外形の2段寸法が出ること');

  // DXF also contains the new dimensions and valid structure
  const dxf = exporters.generateDXF(model);
  assert.equal(dxf.slice(0, -2).split('\r\n').length % 2, 0, 'DXFのペア数が偶数であること');
  assert.ok(!dxf.includes('NaN') && !/[^\r\n\x20-\x7E]/.test(dxf), 'DXFが純ASCIIかつNaNなしであること');
  for (const val of ['55', '300', '445', '420', '230']) {
    assert.ok(dxf.includes('\r\n' + val + '\r\n'), `DXFに寸法「${val}」が含まれること`);
  }

  // Check active halo stays inside sheet frame (16..sheetWidth-16, 16..sheetHeight-16)
  const L = model.layout;
  assert.ok(L.top.y - 242 >= 16, '上側面図のタイトル・ハイライト枠がシート上枠内に収まること');
  assert.ok(L.right.x + L.right.w + 292 <= L.sheetWidth - 16, '右側面図の2段高さ寸法がシート右枠内に収まること');
  assert.ok(L.bottom.y + L.bottom.h + 232 < L.totalHeight - 5, '下側面図の注記が表題枠と重ならないこと');
});

console.log(`\n全 ${passed} 件の検証に合格しました。`);
