/* global window */
(function (global) {
  'use strict';

  var Tamemasu = global.Tamemasu = global.Tamemasu || {};

  // 溜桝・雨水桝・集水桝プリセット（単位: mm）
  // innerW: X方向内法, innerD: Y方向内法, wallT: 壁厚, innerH: 内深さ(天端〜内底), bottomT: 底版厚
  var BASIN_PRESETS = [
    // 福岡県・一般標準（角型溜桝・集水桝）
    { id: 'std-300', category: '福岡県・一般標準（角型）', name: '角型溜桝 300×300 (H600)', innerW: 300, innerD: 300, wallT: 100, innerH: 500, bottomT: 100, note: '一般標準 300角' },
    { id: 'std-400', category: '福岡県・一般標準（角型）', name: '角型溜桝 400×400 (H700)', innerW: 400, innerD: 400, wallT: 120, innerH: 580, bottomT: 120, note: '一般標準 400角' },
    { id: 'std-500', category: '福岡県・一般標準（角型）', name: '角型溜桝 500×500 (H800)', innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150, note: '一般標準 500角' },
    { id: 'std-600', category: '福岡県・一般標準（角型）', name: '角型溜桝 600×600 (H900)', innerW: 600, innerD: 600, wallT: 150, innerH: 750, bottomT: 150, note: '一般標準 600角' },
    { id: 'std-700', category: '福岡県・一般標準（角型）', name: '角型溜桝 700×700 (H1000)', innerW: 700, innerD: 700, wallT: 150, innerH: 850, bottomT: 150, note: '一般標準 700角' },
    { id: 'std-800', category: '福岡県・一般標準（角型）', name: '角型溜桝 800×800 (H1000)', innerW: 800, innerD: 800, wallT: 150, innerH: 850, bottomT: 150, note: '一般標準 800角' },
    { id: 'std-900', category: '福岡県・一般標準（角型）', name: '角型溜桝 900×900 (H1100)', innerW: 900, innerD: 900, wallT: 150, innerH: 950, bottomT: 150, note: '一般標準 900角' },
    { id: 'std-1000', category: '福岡県・一般標準（角型）', name: '角型溜桝 1000×1000 (H1200)', innerW: 1000, innerD: 1000, wallT: 150, innerH: 1050, bottomT: 150, note: '一般標準 1000角' },

    // 福岡市標準図集（雨水桝）
    { id: 'fuk-city-ma1', category: '福岡市標準図集（雨水桝）', name: '福岡市型 MA1 (標準H600系)', innerW: 400, innerD: 400, wallT: 150, innerH: 600, bottomT: 150, note: 'G1並目/G2細目・泥だめ150以上' },
    { id: 'fuk-city-ma2', category: '福岡市標準図集（雨水桝）', name: '福岡市型 MA2 (標準H800系)', innerW: 400, innerD: 400, wallT: 150, innerH: 800, bottomT: 150, note: 'G1並目/G2細目・泥だめ150以上' },
    { id: 'fuk-city-600', category: '福岡市標準図集（雨水桝）', name: '福岡市型 道路用600型 (H800)', innerW: 600, innerD: 600, wallT: 150, innerH: 800, bottomT: 150, note: '福岡市土木構造物標準図集 600型' },
    { id: 'fuk-city-800', category: '福岡市標準図集（雨水桝）', name: '福岡市型 道路用800型 (H1000)', innerW: 800, innerD: 800, wallT: 150, innerH: 1000, bottomT: 150, note: '福岡市土木構造物標準図集 800型' },

    // 福岡県規格 側溝用溜桝（FPU / IPU対応）
    { id: 'fuk-pref-fpu300', category: '福岡県規格（FPU/IPU用桝）', name: 'FPU 300用溜桝 (H700)', innerW: 420, innerD: 420, wallT: 100, innerH: 600, bottomT: 100, note: 'FPU300対応 T-25' },
    { id: 'fuk-pref-fpu400', category: '福岡県規格（FPU/IPU用桝）', name: 'FPU 400用溜桝 (H800)', innerW: 530, innerD: 530, wallT: 110, innerH: 690, bottomT: 110, note: 'FPU400対応 T-25' },
    { id: 'fuk-pref-fpu500', category: '福岡県規格（FPU/IPU用桝）', name: 'FPU 500用溜桝 (H900)', innerW: 650, innerD: 650, wallT: 120, innerH: 780, bottomT: 120, note: 'FPU500対応 T-25' },
    { id: 'fuk-pref-ipu300', category: '福岡県規格（FPU/IPU用桝）', name: 'IPU 300用溜桝 (H700)', innerW: 530, innerD: 530, wallT: 100, innerH: 600, bottomT: 100, note: 'IPU3〜6型 300用' },
    { id: 'fuk-pref-ipu400', category: '福岡県規格（FPU/IPU用桝）', name: 'IPU 400用溜桝 (H800)', innerW: 640, innerD: 640, wallT: 110, innerH: 690, bottomT: 110, note: 'IPU3〜6型 400用' },

    // 大野コンクリート カタログ品（e桝）
    { id: 'oono-emasu-300a', category: '大野コンクリート（e桝）', name: '大野 e桝 300A (外形600×H520)', innerW: 400, innerD: 400, wallT: 100, innerH: 420, bottomT: 100, note: 'リボーン側溝300用・切溝付 T-25' },
    { id: 'oono-emasu-300b', category: '大野コンクリート（e桝）', name: '大野 e桝 300B (外形600×H620)', innerW: 400, innerD: 400, wallT: 100, innerH: 520, bottomT: 100, note: 'リボーン側溝300用・切溝付 T-25' },
    { id: 'oono-emasu-400a', category: '大野コンクリート（e桝）', name: '大野 e桝 400A (外形710×H630)', innerW: 510, innerD: 510, wallT: 100, innerH: 530, bottomT: 100, note: 'リボーン側溝400用・切溝付 T-25' },
    { id: 'oono-emasu-500a', category: '大野コンクリート（e桝）', name: '大野 e桝 500A (外形830×H750)', innerW: 630, innerD: 630, wallT: 100, innerH: 650, bottomT: 100, note: 'リボーン側溝500用・切溝付 T-25' },
    { id: 'oono-emasu-600a', category: '大野コンクリート（e桝）', name: '大野 e桝 600用 (外形950×H900)', innerW: 750, innerD: 750, wallT: 100, innerH: 800, bottomT: 100, note: 'リボーン側溝600用・切溝付 T-25' },

    // 手動入力（カスタム）
    { id: 'custom', category: '手動入力（既設・特注）', name: '手動入力（自由寸法）', innerW: 500, innerD: 500, wallT: 150, innerH: 650, bottomT: 150, note: '任意寸法を入力' }
  ];

  // 側溝プリセット（単位: mm）
  // outerW: 外幅, innerW: 内幅(水路幅), outerH: 本体全高, innerH: 内高(水路深さ), lidT: 蓋掛かり・蓋厚目安, bottomT: 底板厚
  var GUTTER_PRESETS = [
    // ★ よく使う：大野コンクリート 自由勾配側溝（リボーン・T-25）
    { id: 'reborn-300x300', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 300×300（リボーン）', outerW: 500, innerW: 300, outerH: 445, innerH: 300, lidT: 145, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },
    { id: 'reborn-300x400', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 300×400（リボーン）', outerW: 500, innerW: 300, outerH: 545, innerH: 400, lidT: 145, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },
    { id: 'reborn-300x500', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 300×500（リボーン）', outerW: 500, innerW: 300, outerH: 645, innerH: 500, lidT: 145, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },
    { id: 'reborn-300x600', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 300×600（リボーン）', outerW: 500, innerW: 300, outerH: 745, innerH: 600, lidT: 145, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },
    { id: 'reborn-400x400', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 400×400（リボーン）', outerW: 610, innerW: 400, outerH: 560, innerH: 400, lidT: 160, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },
    { id: 'reborn-400x500', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 400×500（リボーン）', outerW: 610, innerW: 400, outerH: 660, innerH: 500, lidT: 160, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },
    { id: 'reborn-500x500', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 500×500（リボーン）', outerW: 720, innerW: 500, outerH: 675, innerH: 500, lidT: 175, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },
    { id: 'reborn-600x600', category: '★ よく使う：自由勾配側溝（リボーン・大野）', name: '自由勾配 600×600（リボーン）', outerW: 830, innerW: 600, outerH: 830, innerH: 600, lidT: 230, bottomT: 0, note: '自由勾配側溝 T-25（底版現場打）' },

    // ★ よく使う：大野コンクリート 新FS側溝（落蓋・T-25）
    { id: 'fs-300x300', category: '★ よく使う：新FS側溝（落蓋・大野）', name: '新FS 300×300', outerW: 410, innerW: 300, outerH: 500, innerH: 300, lidT: 120, bottomT: 80, note: '大野コンクリート 落蓋側溝 T-25' },
    { id: 'fs-300x400', category: '★ よく使う：新FS側溝（落蓋・大野）', name: '新FS 300×400', outerW: 420, innerW: 300, outerH: 605, innerH: 400, lidT: 125, bottomT: 80, note: '大野コンクリート 落蓋側溝 T-25' },
    { id: 'fs-300x500', category: '★ よく使う：新FS側溝（落蓋・大野）', name: '新FS 300×500', outerW: 430, innerW: 300, outerH: 710, innerH: 500, lidT: 130, bottomT: 80, note: '大野コンクリート 落蓋側溝 T-25' },
    { id: 'fs-300x600', category: '★ よく使う：新FS側溝（落蓋・大野）', name: '新FS 300×600', outerW: 440, innerW: 300, outerH: 820, innerH: 600, lidT: 135, bottomT: 85, note: '大野コンクリート 落蓋側溝 T-25' },
    { id: 'fs-400x400', category: '★ よく使う：新FS側溝（落蓋・大野）', name: '新FS 400×400', outerW: 510, innerW: 400, outerH: 615, innerH: 400, lidT: 135, bottomT: 80, note: '大野コンクリート 落蓋側溝 T-25' },
    { id: 'fs-400x500', category: '★ よく使う：新FS側溝（落蓋・大野）', name: '新FS 400×500', outerW: 520, innerW: 400, outerH: 715, innerH: 500, lidT: 135, bottomT: 80, note: '大野コンクリート 落蓋側溝 T-25' },
    { id: 'fs-500x500', category: '★ よく使う：新FS側溝（落蓋・大野）', name: '新FS 500×500', outerW: 630, innerW: 500, outerH: 750, innerH: 500, lidT: 160, bottomT: 90, note: '大野コンクリート 落蓋側溝 T-25' },

    // 福岡県規格 FPU側溝（新福岡県規格・T-25）
    { id: 'fpu-250x250', category: '福岡県規格 FPU側溝（T-25）', name: 'FPU 250×250', outerW: 370, innerW: 250, outerH: 405, innerH: 250, lidT: 95, bottomT: 60, note: '新福岡県規格 落蓋式' },
    { id: 'fpu-300x300', category: '福岡県規格 FPU側溝（T-25）', name: 'FPU 300×300', outerW: 420, innerW: 300, outerH: 465, innerH: 300, lidT: 105, bottomT: 60, note: '新福岡県規格 落蓋式' },
    { id: 'fpu-300x400', category: '福岡県規格 FPU側溝（T-25）', name: 'FPU 300×400', outerW: 420, innerW: 300, outerH: 570, innerH: 400, lidT: 100, bottomT: 70, note: '新福岡県規格 落蓋式' },
    { id: 'fpu-300x500', category: '福岡県規格 FPU側溝（T-25）', name: 'FPU 300×500', outerW: 420, innerW: 300, outerH: 675, innerH: 500, lidT: 100, bottomT: 75, note: '新福岡県規格 落蓋式' },
    { id: 'fpu-400x400', category: '福岡県規格 FPU側溝（T-25）', name: 'FPU 400×400', outerW: 530, innerW: 400, outerH: 590, innerH: 400, lidT: 125, bottomT: 65, note: '新福岡県規格 落蓋式' },
    { id: 'fpu-400x500', category: '福岡県規格 FPU側溝（T-25）', name: 'FPU 400×500', outerW: 530, innerW: 400, outerH: 690, innerH: 500, lidT: 115, bottomT: 75, note: '新福岡県規格 落蓋式' },
    { id: 'fpu-500x500', category: '福岡県規格 FPU側溝（T-25）', name: 'FPU 500×500', outerW: 650, innerW: 500, outerH: 710, innerH: 500, lidT: 135, bottomT: 75, note: '新福岡県規格 落蓋式' },

    // 福岡県規格 IPU側溝（旧福岡県規格・防音PU）
    { id: 'ipu-300x300', category: '福岡県規格 IPU側溝（防音PU）', name: 'IPU 300×300', outerW: 530, innerW: 300, outerH: 465, innerH: 300, lidT: 95, bottomT: 70, note: '旧福岡県規格 PU3/4型' },
    { id: 'ipu-300x400', category: '福岡県規格 IPU側溝（防音PU）', name: 'IPU 300×400', outerW: 530, innerW: 300, outerH: 565, innerH: 400, lidT: 95, bottomT: 70, note: '旧福岡県規格 PU3/4型' },
    { id: 'ipu-400x400', category: '福岡県規格 IPU側溝（防音PU）', name: 'IPU 400×400', outerW: 640, innerW: 400, outerH: 580, innerH: 400, lidT: 110, bottomT: 70, note: '旧福岡県規格 PU3/4型' },
    { id: 'ipu-400x500', category: '福岡県規格 IPU側溝（防音PU）', name: 'IPU 400×500', outerW: 640, innerW: 400, outerH: 680, innerH: 500, lidT: 110, bottomT: 70, note: '旧福岡県規格 PU3/4型' },

    // 福岡市規格 管渠型側溝（SD側溝）
    { id: 'fuk-sd300', category: '福岡市規格 管渠型側溝（SD）', name: '福岡市 SD300 (300×400)', outerW: 480, innerW: 300, outerH: 560, innerH: 400, lidT: 90, bottomT: 70, note: '福岡市標準図集 管渠型 T-25' },
    { id: 'fuk-sd400', category: '福岡市規格 管渠型側溝（SD）', name: '福岡市 SD400 (400×500)', outerW: 590, innerW: 400, outerH: 670, innerH: 500, lidT: 95, bottomT: 75, note: '福岡市標準図集 管渠型 T-25' },

    // JIS規格 上ぶた式U字溝（JIS A 5372・大野コンクリート取扱）
    { id: 'jis-u150', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-150', outerW: 210, innerW: 150, outerH: 185, innerH: 150, lidT: 0, bottomT: 35, note: '大野コンクリート取扱' },
    { id: 'jis-u180', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-180', outerW: 250, innerW: 180, outerH: 220, innerH: 170, lidT: 0, bottomT: 50, note: '大野コンクリート取扱' },
    { id: 'jis-u240', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-240', outerW: 330, innerW: 240, outerH: 290, innerH: 220, lidT: 0, bottomT: 70, note: '大野コンクリート取扱' },
    { id: 'jis-u300a', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-300A (内高240)', outerW: 400, innerW: 300, outerH: 300, innerH: 240, lidT: 0, bottomT: 60, note: '大野コンクリート取扱' },
    { id: 'jis-u300b', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-300B (内高300)', outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, note: '大野コンクリート取扱' },
    { id: 'jis-u300c', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-300C (内高360)', outerW: 400, innerW: 300, outerH: 425, innerH: 360, lidT: 0, bottomT: 65, note: '大野コンクリート取扱' },
    { id: 'jis-u360a', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-360A (内高300)', outerW: 460, innerW: 360, outerH: 365, innerH: 300, lidT: 0, bottomT: 65, note: '大野コンクリート取扱' },
    { id: 'jis-u360b', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-360B (内高360)', outerW: 460, innerW: 360, outerH: 425, innerH: 360, lidT: 0, bottomT: 65, note: '大野コンクリート取扱' },
    { id: 'jis-u450', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-450', outerW: 560, innerW: 450, outerH: 520, innerH: 400, lidT: 0, bottomT: 120, note: '大野コンクリート取扱' },
    { id: 'jis-u600', category: 'JIS 上ぶた式U字溝（JIS A 5372）', name: 'JIS U-600', outerW: 740, innerW: 600, outerH: 680, innerH: 540, lidT: 0, bottomT: 140, note: '大野コンクリート取扱' },

    // JIS規格 落蓋式U形側溝（PU側溝）
    { id: 'jis-pu3-300a', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 300A (3種 T-25)', outerW: 520, innerW: 300, outerH: 465, innerH: 300, lidT: 95, bottomT: 70, note: 'JIS A 5372 車道用' },
    { id: 'jis-pu3-300b', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 300B (3種 T-25)', outerW: 520, innerW: 300, outerH: 565, innerH: 400, lidT: 95, bottomT: 70, note: 'JIS A 5372 車道用' },
    { id: 'jis-pu3-300c', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 300C (3種 T-25)', outerW: 520, innerW: 300, outerH: 675, innerH: 500, lidT: 95, bottomT: 75, note: 'JIS A 5372 車道用' },
    { id: 'jis-pu3-400a', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 400A (3種 T-25)', outerW: 630, innerW: 400, outerH: 580, innerH: 400, lidT: 110, bottomT: 70, note: 'JIS A 5372 車道用' },
    { id: 'jis-pu3-400b', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 400B (3種 T-25)', outerW: 630, innerW: 400, outerH: 690, innerH: 500, lidT: 110, bottomT: 80, note: 'JIS A 5372 車道用' },
    { id: 'jis-pu3-500a', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 500A (3種 T-25)', outerW: 750, innerW: 500, outerH: 705, innerH: 500, lidT: 125, bottomT: 80, note: 'JIS A 5372 車道用' },
    { id: 'jis-pu3-500b', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 500B (3種 T-25)', outerW: 750, innerW: 500, outerH: 815, innerH: 600, lidT: 125, bottomT: 90, note: 'JIS A 5372 車道用' },
    { id: 'jis-pu1-300a', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 300A (1種 歩道用)', outerW: 500, innerW: 300, outerH: 455, innerH: 300, lidT: 95, bottomT: 60, note: 'JIS A 5372 歩道用' },
    { id: 'jis-pu1-400a', category: 'JIS 落蓋式U形側溝（PU 3種・1種）', name: 'JIS PU 400A (1種 歩道用)', outerW: 600, innerW: 400, outerH: 575, innerH: 400, lidT: 110, bottomT: 65, note: 'JIS A 5372 歩道用' },

    // 手動入力（既設側溝・カスタム）
    { id: 'custom', category: '手動入力（既設・特殊）', name: '手動入力（既設側溝など）', outerW: 400, innerW: 300, outerH: 360, innerH: 300, lidT: 0, bottomT: 60, note: '実測寸法を直接入力' }
  ];

  var SIDE_META = [
    { key: 'top', code: 'A', label: '上側面（A面）', shortLabel: 'A面（上）', dxfLabel: 'SIDE-A (TOP)', leftEdgeLabel: 'D側', rightEdgeLabel: 'B側' },
    { key: 'right', code: 'B', label: '右側面（B面）', shortLabel: 'B面（右）', dxfLabel: 'SIDE-B (RIGHT)', leftEdgeLabel: 'A側', rightEdgeLabel: 'C側' },
    { key: 'bottom', code: 'C', label: '下側面（C面）', shortLabel: 'C面（下）', dxfLabel: 'SIDE-C (BOTTOM)', leftEdgeLabel: 'D側', rightEdgeLabel: 'B側' },
    { key: 'left', code: 'D', label: '左側面（D面）', shortLabel: 'D面（左）', dxfLabel: 'SIDE-D (LEFT)', leftEdgeLabel: 'A側', rightEdgeLabel: 'C側' }
  ];

  function findBasinPreset(id) {
    for (var i = 0; i < BASIN_PRESETS.length; i++) {
      if (BASIN_PRESETS[i].id === id) return BASIN_PRESETS[i];
    }
    return BASIN_PRESETS[2]; // default std-500
  }

  function findGutterPreset(id) {
    for (var i = 0; i < GUTTER_PRESETS.length; i++) {
      if (GUTTER_PRESETS[i].id === id) return GUTTER_PRESETS[i];
    }
    return GUTTER_PRESETS[0]; // default reborn-300x300
  }

  function groupByCategory(list) {
    var order = [];
    var map = {};
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!map[item.category]) {
        map[item.category] = [];
        order.push(item.category);
      }
      map[item.category].push(item);
    }
    return order.map(function (cat) {
      return { category: cat, items: map[cat] };
    });
  }

  Tamemasu.catalog = {
    BASIN_PRESETS: BASIN_PRESETS,
    GUTTER_PRESETS: GUTTER_PRESETS,
    SIDE_META: SIDE_META,
    findBasinPreset: findBasinPreset,
    findGutterPreset: findGutterPreset,
    groupByCategory: groupByCategory
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tamemasu.catalog;
  }
})(typeof window !== 'undefined' ? window : globalThis);
