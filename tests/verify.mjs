import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// Load modules in browser-like global namespace order
globalThis.Tamemasu = {};
const catalog = require('../js/catalog.js');
const geometry = require('../js/geometry.js');
const renderer = require('../js/svg-renderer.js');
const exporters = require('../js/exporters.js');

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
});

test('直角接続の配置計算（中央揃え・左端揃え・右端揃え）', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'center', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      right: { enabled: true, outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      bottom: { enabled: true, outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'right', alignRef: 'outer', offset: 0, dropFromTop: 0, angleDeg: 0 },
      left: { enabled: false }
    }
  });

  // Basin outerW = 800
  assert.equal(model.basin.outerW, 800);
  assert.equal(model.basin.totalH, 800);

  // Top center: [200, 600]
  assert.equal(Math.round(model.sides.top.outerLeft), 200);
  assert.equal(Math.round(model.sides.top.outerRight), 600);

  // Right left-aligned to inner wall (150): [150, 550]
  assert.equal(Math.round(model.sides.right.outerLeft), 150);
  assert.equal(Math.round(model.sides.right.outerRight), 550);

  // Bottom right-aligned to inner wall (650): [250, 650]
  assert.equal(Math.round(model.sides.bottom.outerLeft), 250);
  assert.equal(Math.round(model.sides.bottom.outerRight), 650);

  // Sump depth = 650 - (360 - 60) = 350
  assert.equal(model.sides.top.sumpDepth, 350);
  assert.equal(model.warnings.length, 0);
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

test('AutoCAD R12 (AC1009) DXF 出力の構造・ASCII互換性検証', () => {
  const model = geometry.buildDrawingModel({
    basin: { innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150 },
    sides: {
      top: { enabled: true, presetId: 'jis-u300b', outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, align: 'left', angleDeg: 25 },
      right: { enabled: true, presetId: 'fpu-300x300', outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, align: 'center', angleDeg: 0 },
      bottom: { enabled: false },
      left: { enabled: true, presetId: 'reborn-300x400', outerW: 500, innerW: 300, outerH: 545, innerH: 400, lidT: 145, bottomT: 0, align: 'center', angleDeg: -15 }
    }
  });

  const dxf = exporters.generateDXF(model);
  const lines = dxf.trimEnd().split('\n');

  assert.equal(lines.length % 2, 0, 'DXFのグループコードと値のペア数が偶数であること');
  assert.ok(dxf.includes('AC1009'), 'R12バージョン指定');
  assert.ok(dxf.includes('ENTITIES'), 'ENTITIESセクションあり');
  assert.ok(dxf.endsWith('EOF\n'), 'EOF終端あり');
  assert.ok(!dxf.includes('NaN'), 'NaNなし');
  assert.ok(!dxf.includes('undefined'), 'undefinedなし');
  assert.ok(!/[^\x0A\x20-\x7E]/.test(dxf), 'AutoCAD R12文字化け防止のため純ASCIIであること');

  for (const layer of ['OUTLINE', 'HIDDEN', 'OPENING', 'GUTTER', 'CENTER', 'DIM', 'TEXT', 'FRAME']) {
    assert.ok(dxf.includes('\n' + layer + '\n'), `レイヤー ${layer} が含まれること`);
  }
});

console.log(`\n全 ${passed} 件の検証に合格しました。`);
