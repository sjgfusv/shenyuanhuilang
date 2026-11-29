// 模块：表现2D/场景美术   职责：房间背景 / 地面块 / 传送门 / 状态条 / 全部纹理生成 / 角色动画帧
// 依赖：无     暴露：深渊.表现2D.场景美术
// 事件：订阅 — 发布 无

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CELL, ENV_THEMES, TOGGLES, ensureIconTextures, qp, rnd,
      state;
  P._外部["场景美术"] = ["CELL","ENV_THEMES","TOGGLES","ensureIconTextures","qp","rnd","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CELL = 表.CELL;
    ENV_THEMES = 表.ENV_THEMES;
    TOGGLES = 表.TOGGLES;
    ensureIconTextures = 表.ensureIconTextures;
    qp = 表.qp;
    rnd = 表.rnd;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  // ============================================================
  //  纹理键
  // ============================================================
var TEX = {
    hero: 'rt_hero', enemy: 'rt_enemy', boss: 'rt_boss',
    ground: 'rt_ground', platform: 'rt_platform',
    // 2.9.1 F1：两种"平台"必须长得不一样 —— 单向浮台可穿、双层上层实体。
    // TEX.platform 只留作**碰撞体占位**（不可见，64×20），视觉改由下面两张承担。
    platThin: 'rt_plat_thin', platDeck: 'rt_plat_deck',
    pillar: 'rt_pillar',   // 3.1.1 返工被漏掉：makePillarTexture 引用 TEX.pillar，键没了 → 整条 buildTextures 从这里中断
    // 2.9.2 §3 守住核心
    coreOk: 'rt_core_ok', coreHurt: 'rt_core_hurt',
    coreCrit: 'rt_core_crit', coreBroken: 'rt_core_broken',
    coreBar: 'rt_corebar',
    shieldCalm: 'rt_shield_calm', shieldTight: 'rt_shield_tight', shieldHit: 'rt_shield_hit',
    warnRing: 'rt_warn_ring', warnCrackL: 'rt_warn_crack_l', warnCrackR: 'rt_warn_crack_r',
    // 2.9.4 B1：限时房入口蜡烛（燃烧 / 将尽 / 熄灭）
    candleFull: 'rt_candle_full', candleLow: 'rt_candle_low', candleOut: 'rt_candle_out',
    // 2.9.2 §4 断桥
    gapL: 'rt_gap_l', gapR: 'rt_gap_r',
    abyss: 'rt_abyss', fog: 'rt_fog', fogBand: 'rt_fog_band', pier: 'rt_pier', landCrack: 'rt_land_crack',
    plankOk: 'rt_plank_ok', plankLoose: 'rt_plank_loose', plankFalling: 'rt_plank_falling',
    rockfall: 'rt_rockfall',
    slash: 'rt_slash', spark: 'rt_spark', projectile: 'rt_proj', portal: 'rt_portal',
    // 3.1 · A4：命中火花从原火花里**拆出来**（上升火星 / 织网继续用原 spark，一个像素都不改）
    sparkHit: 'rt_spark_hit',
    // 3.1 · A6：房间背景底图（480×270，按房型 + 机制懒生成）
    bgPrefix: 'rt_bg_',
    bgSilPrefix: 'rt_bg_sil_'
  };

function registerFrames(scene, key, count) {
    var t = scene.textures.get(key);
    if (!t) return;
    for (var i = 0; i < count; i++) {
      if (!t.has(i)) t.add(i, 0, i * CELL, 0, CELL, CELL);
    }
  }

  /**
   * 单向浮台 · 视觉（64×28）
   * ------------------------------------------------------------
   * 2.9.1 F1：玩家判断"能不能穿"看的是**底面**，所以两种平台的差异必须落在
   * 「下缘虚不虚」上，厚度与冷暖只是第二层证据。
   *   材质 = 凝结的光（不是砖）：冷青、半透明、下缘 alpha 归零；
   *   没有描边、没有支撑、没有砖缝 —— 空的东西不需要轮廓。
   * 顶部 2px 冷白高光是"上表面"，也就是可站立的那一面（与碰撞面重合）。
   */
  /** 单向浮台 · 注册（64×28）。画法在同源块 W31.platThin —— 预览页用的是同一份代码 */
function makeThinPlatformTexture(scene) {
    return canvasTex(scene, TEX.platThin, 64, 28, W31.platThin);
  }

  /**
   * 双层上层 · 视觉（64×64）
   * ------------------------------------------------------------
   * 2.9.1 F1：它是**一层楼**，不是悬浮物。三条证据一次给足：
   *   ① 厚：64px 实心，一直到底（浮台只有 28 且下缘化掉）；
   *   ② 材质：暖褐砖石 + 错缝砖缝（浮台是冷青光片）；
   *   ③ 附属：spawnDeckSegment 会补支撑柱与两端侧壁（浮台什么都没有）。
   * 顶部 3px 暖高光是可站立面（与碰撞面重合），底部 4px 深色收边把"厚度"收住。
   */
  /** 双层上层 · 注册（64×64）。画法在同源块 W31.platDeck */
function makeDeckTexture(scene) {
    return canvasTex(scene, TEX.platDeck, 64, 64, W31.platDeck);
  }

  /** 上层支撑柱（8×64 竖向渐变：贴着楼板实一点，往下越来越淡） */
  /** 上层支撑柱 · 注册（8×64）。画法在同源块 W31.pillar */
function makePillarTexture(scene) {
    return canvasTex(scene, TEX.pillar, 8, 64, W31.pillar);
  }

  /**
   * 画一张代码纹理：draw(ctx, W, H)。已存在则跳过（重进房间不会重复生成）。
   * ------------------------------------------------------------
   * 3.1.1：显式要一个 `willReadFrequently` 的 2D 上下文 —— 也就是让浏览器固定用
   * **软件光栅**画这张图。两个理由：
   *   ① 与 `其他/游戏素材预览.html` 逐像素一致。那一页只是普通 canvas，若引擎这边
   *      被 GPU 光栅接管，同一份画法会在渐变边/抗锯齿边上差 1 个 LSB ——
   *      §8 偶发的"只差一个像素"（rt_bg_boss / rt_slash / rt_portal，每次的键还不同）
   *      正是这一类后端差异，而不是内容差异；
   *   ② 验证台要把整张纹理 `getImageData` 读回来比像素，软件上下文读回又快又稳。
   * 代价只在**生成时**（一次性，仍在上面的耗時预算内）；上传成纹理后渲染不再经过它。
   */
function canvasTex(scene, name, W, H, draw, gpu) {
    if (scene.textures.exists(name)) return name;
    if (gpu) {
      // 大图（背景底图）走浏览器默认后端：软件光栅一张 1600×900 要 ~500ms（默认后端 ~50ms），
      // 素材预览页一次要画 18 张，用软件后端直接把「预览页 12s 内就绪」的窗口撑爆。
      var tex0 = scene.textures.createCanvas(name, W, H);
      draw(tex0.getContext(), W, H);
      tex0.refresh();
      return name;
    }
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(W));
    cv.height = Math.max(1, Math.round(H));
    var cctx = cv.getContext('2d', { willReadFrequently: true });
    draw(cctx, Math.round(W), Math.round(H));
    var tex = scene.textures.addCanvas(name, cv);
    if (tex && tex.refresh) tex.refresh();
    return name;
  }

  /* ---------- 2.9.4 B1-C：入口蜡烛 3 状态（48×80） ---------- */
function makeCandleTextures(scene) {
    function draw(state) {
      return function (ctx, W, H) {
        var top = state === 0 ? 31 : (state === 1 ? 49 : 62);
        // 地面接触影与黄铜托盘：暖色但压暗，避免和奖励魂晶抢焦点
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath(); ctx.ellipse(24, 73, 18, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3b2b25'; ctx.fillRect(8, 68, 32, 5);
        ctx.fillStyle = '#8b6540'; ctx.fillRect(11, 66, 26, 3);
        ctx.fillStyle = '#c49555'; ctx.fillRect(14, 65, 20, 2);
        ctx.fillStyle = '#4b3528'; ctx.fillRect(20, 62, 8, 5);
        // 蜡身：三态共用同一个底点，变短读作时间流逝，而不是换了一个道具
        ctx.fillStyle = state === 2 ? '#5b554f' : '#d8c49b';
        ctx.fillRect(18, top, 12, 66 - top);
        ctx.fillStyle = state === 2 ? '#756c62' : '#f3e2b8';
        ctx.fillRect(19, top + 1, 4, 65 - top);
        ctx.fillStyle = state === 2 ? '#403c39' : '#a98e6c';
        ctx.fillRect(27, top + 2, 3, 64 - top);
        ctx.fillStyle = state === 2 ? '#4a4540' : '#ead6ab';
        ctx.fillRect(17, top, 14, 3);
        if (state < 2) {
          // 一侧凝蜡，给轮廓一个不对称的落点
          ctx.fillStyle = '#f0ddb2';
          ctx.fillRect(17, top + 3, 3, state === 0 ? 9 : 5);
          ctx.fillRect(17, top + (state === 0 ? 11 : 7), 2, 3);
        }
        ctx.fillStyle = '#241d1a'; ctx.fillRect(23, top - 5, 2, 6);
        if (state < 2) {
          // 外焰暖橙、内焰近白；将尽时缩小并偏蓝，和 HUD 的橙/红档呼应
          var fy = top - (state === 0 ? 19 : 14);
          ctx.fillStyle = state === 0 ? 'rgba(255,177,74,0.15)' : 'rgba(255,93,90,0.12)';
          ctx.beginPath(); ctx.ellipse(24, fy + 7, state === 0 ? 11 : 8, state === 0 ? 15 : 11, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = state === 0 ? '#ff9f43' : '#ff725a';
          ctx.beginPath();
          ctx.moveTo(24, fy); ctx.bezierCurveTo(31, fy + 8, 30, fy + 15, 24, fy + 17);
          ctx.bezierCurveTo(18, fy + 15, 18, fy + 8, 24, fy); ctx.fill();
          ctx.fillStyle = state === 0 ? '#fff1b8' : '#ffd0a0';
          ctx.beginPath();
          ctx.moveTo(24, fy + 7); ctx.bezierCurveTo(27, fy + 11, 27, fy + 15, 24, fy + 16);
          ctx.bezierCurveTo(21, fy + 14, 21, fy + 11, 24, fy + 7); ctx.fill();
        } else {
          // 熄灭后只留一缕冷烟，入口仍能认出"时间已经烧完"
          ctx.strokeStyle = 'rgba(143,157,176,0.62)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(24, top - 5);
          ctx.bezierCurveTo(18, top - 12, 31, top - 17, 25, top - 25); ctx.stroke();
        }
      };
    }
    canvasTex(scene, TEX.candleFull, 48, 80, draw(0));
    canvasTex(scene, TEX.candleLow, 48, 80, draw(1));
    canvasTex(scene, TEX.candleOut, 48, 80, draw(2));
  }

function makeCoreTextures(scene) {
    canvasTex(scene, TEX.coreOk, 64, 64, W31.coreOk);
    canvasTex(scene, TEX.coreHurt, 64, 64, W31.coreHurt);
    canvasTex(scene, TEX.coreCrit, 64, 64, W31.coreCrit);
    canvasTex(scene, TEX.coreBroken, 64, 64, W31.coreBroken);
  }

  /* ---------- A7：核心血条（64×10 的槽 + 代码画填充） ---------- */
function makeCoreBarTexture(scene) {
    canvasTex(scene, TEX.coreBar, 64, 10, W31.coreBar);
  }

  /* ---------- A8：护罩穹顶（192×192 格架，圆环本身由代码画） ---------- */
function makeShieldTextures(scene) {
    canvasTex(scene, TEX.shieldCalm, 192, 192, W31.shieldCalm);
    canvasTex(scene, TEX.shieldTight, 192, 192, W31.shieldTight);
    canvasTex(scene, TEX.shieldHit, 192, 192, W31.shieldHit);
  }

  /* ---------- A13：波次预警（圈边闪烁帧 + 屏幕两侧裂纹） ---------- */
function makeWarnTextures(scene) {
    canvasTex(scene, TEX.warnRing, 192, 192, W31.warnRing);
    canvasTex(scene, TEX.warnCrackL, 128, 256, W31.warnCrackL);
    canvasTex(scene, TEX.warnCrackR, 128, 256, W31.warnCrackR);
  }

function makeGapTextures(scene) {
    canvasTex(scene, TEX.gapL, 48, 112, W31.gapL);
    canvasTex(scene, TEX.gapR, 48, 112, W31.gapR);
  }

  /** A10：缺口下方深渊渐隐（64×160，上黑下透 —— 只交代"深"，不切出一块黑方块） */
function makeAbyssTexture(scene) {
    canvasTex(scene, TEX.abyss, 64, 160, W31.abyss);
    canvasTex(scene, TEX.fog, 32, 32, W31.fog);
  }

  /**
   * 雾带（3.0.2 · 作者反馈「根本看不出是雾带，只是一个半透明的长方形」）
   * ------------------------------------------------------------
   * 原来的雾是 `add.rectangle(W/2, H+60, W*3, 300, env.fog, env.fogAlpha)`：
   * 硬边、单色、单一 alpha —— 上沿是一条笔直的横线，读起来就是"一块半透明长方形"。
   *
   * 现在改成一张 **8×256 的竖直渐变**（顶透明 → 底不透明）拉伸到同样的位置：
   * 上边缘自动消失（alpha 0），下边缘保持原来的浓度，颜色仍由 setTint(env.fog)
   * 决定，所以四个难度的雾色不用各画一张。
   * 叠加的 3 个软斑复用已有的 TEX.fog（32×32 径向渐变），给"流动"感。
   */
function makeFogBandTexture(scene) {
    canvasTex(scene, TEX.fogBand, 8, 256, W31.fogBand);
  }

  /** A11：桥墩竖纹（16×64）+ 落点撞击裂纹（48×20） */
function makeBridgeDecalTextures(scene) {
    canvasTex(scene, TEX.pier, 16, 64, W31.pier);
    canvasTex(scene, TEX.landCrack, 48, 20, W31.landCrack);
  }

  /** A12：残板 3 张（56×14 完整 / 松动 / 掉落中） */
function makePlankTextures(scene) {
    canvasTex(scene, TEX.plankOk, 56, 14, W31.plankOk);
    canvasTex(scene, TEX.plankLoose, 56, 14, W31.plankLoose);
    canvasTex(scene, TEX.plankFalling, 56, 14, W31.plankFalling);
  }

  /** 落石（26×26）：§4.3 ② 用，不属于原 A9–A12 清单，单列在这一段 */
function makeRockTexture(scene) {
    canvasTex(scene, TEX.rockfall, 26, 26, W31.rockfall);
  }

var PI2 = Math.PI * 2;

var W31 = (function () {
    var TAU = Math.PI * 2;
    /** mulberry32：同 seed 永远同一张图（确定性，逐像素比对的前提） */
    function rnd(seed) {
      var a = seed >>> 0;
      return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        var t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    /** 位置哈希：按块做稳定扰动（整数哈希，跨浏览器一致） */
    function h2(x, y, s) {
      var h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^
              Math.imul((s | 0) + 0x9e37, 0x85ebca6b);
      h ^= h >>> 15;
      h = Math.imul(h, 0xc2b2ae35);
      h ^= h >>> 13;
      return (h >>> 0) / 4294967296;
    }
    function rgba(r, g, b, a) {
      return 'rgba(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ',' + a + ')';
    }
    /** 一条折线（用固定点表，绝不随机） */
    function poly(ctx, pts, close) {
      ctx.beginPath();
      for (var i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
        else ctx.lineTo(pts[i][0], pts[i][1]);
      }
      if (close) ctx.closePath();
    }
    /** 圆角矩形（不依赖 ctx.roundRect，兼容旧引擎） */
    function rr(ctx, x, y, w, h, r) {
      r = Math.max(0, Math.min(r, w / 2, h / 2));
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r);
      ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
      ctx.lineTo(x + r, y + h);
      ctx.arcTo(x, y + h, x, y + h - r, r);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
    }
    /** 加法混合的一团光（光叠光才是光，不是贴一层半透明白） */
    function glow(ctx, x, y, r, col, a, coreA) {
      if (r <= 0) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(col[0], col[1], col[2], coreA == null ? a : coreA));
      g.addColorStop(0.42, rgba(col[0], col[1], col[2], a * 0.45));
      g.addColorStop(0.74, rgba(col[0], col[1], col[2], a * 0.14));
      g.addColorStop(1, rgba(col[0], col[1], col[2], 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.restore();
    }

    /* ---------- 材质色（与背景同一族，见块头注释） ---------- */
    var STONE_D = '#161c29', STONE = '#2a3346', STONE_L = '#3d4a63', STONE_HI = '#5b6c8c';
    var MOSS = '#3c5a4a', MOSS_HI = 'rgba(158,204,158,0.62)';
    var WOOD_D = '#3a271e', WOOD = '#55392d', WOOD_L = '#6b4a36';
    var IRON = '#1e222c', IRON_HI = 'rgba(186,204,238,0.55)';
    var CYAN = [95, 208, 224], ICE = [168, 230, 255], GOLD = [255, 214, 128];

    /* ============================================================
       ① 地面块 64×64
       ------------------------------------------------------------
       尺寸理由：64 = 地砖碰撞体边长（groundTiles 的 body 就是 64×64），
       纹理必须与碰撞体同尺寸才能"一块对一块"平铺，接缝才不会在移动时抖。
       y=0 是**可站立表面线**（脚底贴 groundY），所以最上面 3 行必须比本体亮。
       ============================================================ */
    function ground(ctx, W, H) {
      // 本体：深石灰紫。先铺一层竖向渐变，"地下"要比"台面"沉
      var base = ctx.createLinearGradient(0, 0, 0, H);
      base.addColorStop(0, '#2c2540');
      base.addColorStop(0.55, '#241d33');
      base.addColorStop(1, '#181322');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, W, H);

      /* ① 可站立表面线：连续的一条草皮（断口会让"能站"这条线读起来是断的）。
            深浅只做同色浓度起伏 + 一撮撮的草尖，不换色。 */
      ctx.fillStyle = MOSS;
      ctx.fillRect(0, 0, W, 3);
      ctx.fillStyle = MOSS_HI;
      ctx.fillRect(0, 0, W, 1);
      // 草尖：长度 1~3px 的小竖笔，落在固定位置（平铺时不会出现"每 64px 一样"的节奏）
      var blades = [[3, 3], [9, 2], [16, 3], [23, 2], [31, 3], [37, 2], [44, 3], [52, 2], [59, 3], [6, 2], [20, 2], [41, 2], [56, 2]];
      for (var b = 0; b < blades.length; b++) {
        ctx.fillStyle = b % 3 === 0 ? 'rgba(196,236,180,0.42)' : 'rgba(120,170,130,0.40)';
        ctx.fillRect(blades[b][0], 3, 1, blades[b][1]);
      }
      // 草皮底缘的暗线：草皮"盖"在石头上，必须有一条压影子
      ctx.fillStyle = 'rgba(10,14,16,0.62)';
      ctx.fillRect(0, 3, W, 1);

      /* ② 台面：草皮之下 6px 的亮石层 —— 这块地"能站"的第二层证据。
            上沿 1px 暖金 + 1px 白，与"暖金 = 可交互边界"同一套语义（只 1px）。 */
      ctx.fillStyle = '#413553';
      ctx.fillRect(0, 4, W, 6);
      ctx.fillStyle = 'rgba(255,214,140,0.13)';
      ctx.fillRect(0, 4, W, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(0, 5, W, 1);
      // 台面的横向凿线：让 6px 不是一条平色带
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(4, 7, 22, 1);
      ctx.fillRect(34, 7, 18, 1);
      ctx.fillStyle = 'rgba(8,6,16,0.50)';
      ctx.fillRect(0, 9, W, 1);

      /* ③ 石砌：四条横缝 + 错缝竖缝，全部落在 64 内部的固定位置。
            横向平铺时接缝自然对齐（不画跨过 0/64 的块，否则两边半个块拼不上）。
            每块独立明度、顶 1px 受光、底 1px 阴面、少量凿痕/崩口。 */
      var courses = [
        { y: 10, h: 14, joints: [23] },
        { y: 25, h: 14, joints: [11, 41] },
        { y: 40, h: 13, joints: [31] },
        { y: 53, h: 11, joints: [17, 47] }
      ];
      var shades = ['#3b3152', '#342b49', '#40365a', '#382f4e'];
      for (var c = 0; c < courses.length; c++) {
        var co = courses[c];
        var xs = [0].concat(co.joints).concat([W]);
        for (var i = 0; i < xs.length - 1; i++) {
          var x0 = xs[i], x1 = xs[i + 1];
          var bx = x0 + (i === 0 ? 0 : 1), bw = x1 - x0 - (i === 0 ? 0 : 1);
          var k = h2(x0, co.y, 7);
          ctx.fillStyle = shades[(c + i) % shades.length];
          ctx.fillRect(bx, co.y, bw, co.h);
          // 受光顶面 / 阴面底边（同一支笔画出体积）
          ctx.fillStyle = 'rgba(255,255,255,' + (0.070 + k * 0.045).toFixed(3) + ')';
          ctx.fillRect(bx, co.y, bw, 1);
          ctx.fillStyle = 'rgba(6,4,12,0.52)';
          ctx.fillRect(bx, co.y + co.h - 1, bw, 1);
          // 一道斜凿痕（每块最多一道，且位置随块变）
          if (k > 0.42) {
            var chx = bx + 3 + h2(x0, co.y, 11) * (bw - 8);
            var chy = co.y + 4 + h2(x0, co.y, 12) * (co.h - 9);
            ctx.strokeStyle = 'rgba(0,0,0,0.22)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(chx, chy);
            ctx.lineTo(chx + 3, chy + 2);
            ctx.lineTo(chx + 5, chy + 1);
            ctx.stroke();
          }
        }
        // 横缝 + 竖缝：上沿留 1px 冷光，缝才不是一根纯黑线
        ctx.fillStyle = 'rgba(10,7,18,0.62)';
        ctx.fillRect(0, co.y - 1, W, 1);
        ctx.fillStyle = 'rgba(120,140,180,0.06)';
        ctx.fillRect(0, co.y, W, 1);
        ctx.fillStyle = 'rgba(10,7,18,0.55)';
        for (var j = 0; j < co.joints.length; j++) ctx.fillRect(co.joints[j] - 1, co.y, 2, co.h - 1);
      }

      /* ④ 崩口 / 矿点 / 苔藓：固定位置（随机会让每次刷新纹理都变一张） */
      ctx.fillStyle = 'rgba(8,5,14,0.55)';
      ctx.fillRect(7, 18, 3, 2);
      ctx.fillRect(52, 47, 3, 2);
      ctx.fillStyle = 'rgba(150,186,200,0.16)';
      ctx.fillRect(16, 12, 1, 2);
      ctx.fillRect(44, 29, 1, 2);
      // 石缝里的一撮苔藓（在横缝上，说明"潮"）
      ctx.fillStyle = 'rgba(96,140,104,0.34)';
      ctx.fillRect(28, 24, 9, 2);
      ctx.fillRect(30, 22, 5, 2);
      ctx.fillStyle = 'rgba(150,200,150,0.20)';
      ctx.fillRect(29, 24, 3, 1);
      // 一脉淡冷青矿线（与"深渊"同色族，不是新主色）
      ctx.strokeStyle = 'rgba(95,150,175,0.20)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(2, 59); ctx.lineTo(12, 50); ctx.lineTo(15, 52);
      ctx.stroke();
      ctx.fillStyle = 'rgba(160,220,240,0.18)';
      ctx.fillRect(12, 50, 1, 1);

      /* ⑤ 底部压暗：与雾 / 深渊衔接处不出现硬边 */
      var g = ctx.createLinearGradient(0, H - 22, 0, H);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.30)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H - 22, W, 22);
    }

    /* ============================================================
       ② 单向浮台 64×28（冷青光片）
       ------------------------------------------------------------
       尺寸理由：28 = 浮台的视觉厚度，也是"可穿"与"实心"的判据之一（薄）；
       64 = 平铺单元宽。下缘 alpha 归零 = 能从下面穿上去。
       ============================================================ */
    function platThin(ctx, W, H) {
      // 光片主体：上浓下透（越往下越像散掉的光）
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0.00, 'rgba(170,241,255,0.96)');
      g.addColorStop(0.16, 'rgba(110,206,244,0.86)');
      g.addColorStop(0.44, 'rgba(70,164,214,0.46)');
      g.addColorStop(0.72, 'rgba(40,110,168,0.20)');
      g.addColorStop(1.00, 'rgba(14,44,70,0.00)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      // 上表面：2px 冷白高光（= 可站立面，与碰撞面重合）
      ctx.fillStyle = 'rgba(228,252,255,0.97)';
      ctx.fillRect(0, 0, W, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(0, 2, W, 1);

      // 内部三条流纹：分段（有断口）+ 一颗更亮的"流动点" —— 光在流，不是印上去的花纹
      var rows = [[5, 8], [9, 22], [13, 14]];
      for (var r = 0; r < rows.length; r++) {
        var y = rows[r][0], off = rows[r][1], len = 20 - r * 3;
        ctx.fillStyle = 'rgba(196,248,255,' + (0.42 - r * 0.10) + ')';
        ctx.fillRect(off % W, y, len, 1);
        ctx.fillRect((off + len + 12) % W, y, Math.max(4, len - 6), 1);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect((off + 4) % W, y, 2, 1);
      }
      // 两端收口：靠近平铺边缘的 2px 稍暗，接缝不明显（但保留"一段一段"的节奏）
      ctx.fillStyle = 'rgba(24,52,84,0.22)';
      ctx.fillRect(0, 3, 1, 8);
      ctx.fillRect(W - 1, 3, 1, 8);

      // 下缘消散：三层递减的碎光（"可以穿过去"的视觉承诺）
      var steps = [[0.50, 9, 'rgba(120,214,255,0.16)'], [0.68, 13, 'rgba(96,182,236,0.09)'], [0.84, 18, 'rgba(70,140,200,0.05)']];
      for (var s = 0; s < steps.length; s++) {
        var st = steps[s];
        ctx.fillStyle = st[2];
        for (var x = 0; x < W; x += 8) {
          var ww = 3 + Math.round(h2(x, s, 21) * 4);
          ctx.fillRect(x + (s * 2), st[1], ww, 1);
        }
      }
      // 光片下方的一层极淡辉光（说明它是"发光体"，不是一块塑料板）
      glow(ctx, W / 2, 4, 26, ICE, 0.10, 0.05);
    }

    /* ============================================================
       ③ 双层上层楼板 64×64（暖褐砖石 + 铁箍）
       ------------------------------------------------------------
       尺寸理由：64 = 一层楼的厚度（实心到底），也是平铺单元宽；
       与浮台"薄 + 下缘化掉"相反：它是**实心**的，底边必须收得利落。
       ============================================================ */
    function platDeck(ctx, W, H) {
      // 底：砖缝色
      ctx.fillStyle = '#241a15';
      ctx.fillRect(0, 0, W, H);

      // 砖：4 行 × 2 列错缝，每块独立明度 + 顶 1px 受光 + 底 1px 阴面 + 偶尔崩角
      var rows = [{ y: 6, off: 0 }, { y: 20, off: 16 }, { y: 34, off: 0 }, { y: 48, off: 16 }];
      var bw = 32, rh = 12;
      for (var r = 0; r < rows.length; r++) {
        var ry = rows[r].y, off = rows[r].off, idx = 0;
        for (var bx = -off; bx < W; bx += bw, idx++) {
          var k = h2(bx + off, ry, 33);
          var shade = (r + idx) % 3;
          ctx.fillStyle = shade === 0 ? '#5a3d30' : (shade === 1 ? '#4c332a' : '#533a2d');
          ctx.fillRect(bx + 1, ry, bw - 2, rh - 1);
          ctx.fillStyle = 'rgba(255,206,160,' + (0.09 + k * 0.07).toFixed(3) + ')';
          ctx.fillRect(bx + 1, ry, bw - 2, 1);
          ctx.fillStyle = 'rgba(18,10,7,0.50)';
          ctx.fillRect(bx + 1, ry + rh - 2, bw - 2, 1);
          // 崩角（每 4 块最多一次）
          if (k > 0.74) {
            ctx.fillStyle = '#241a15';
            ctx.beginPath();
            ctx.moveTo(bx + 1, ry + 1);
            ctx.lineTo(bx + 4, ry + 1);
            ctx.lineTo(bx + 1, ry + 4);
            ctx.closePath();
            ctx.fill();
          }
          // 砖面凿点：一行两点，位置随块变
          if (k > 0.30) {
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.fillRect(bx + 6 + Math.round(k * 6), ry + 5, 1, 1);
            ctx.fillRect(bx + 14 + Math.round(k * 8), ry + 8, 1, 1);
          }
        }
      }

      // 一道铁箍（每 64px 一道，读作"分段搭出来的楼板"）：暗铁主体 + 一条亮棱 + 两颗铆钉
      ctx.fillStyle = IRON;
      ctx.fillRect(28, 6, 7, H - 10);
      ctx.fillStyle = IRON_HI;
      ctx.fillRect(28, 6, 1, H - 10);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(34, 6, 1, H - 10);
      ctx.fillStyle = 'rgba(210,224,250,0.30)';
      ctx.fillRect(30, 14, 3, 1);
      ctx.fillRect(30, 40, 3, 1);

      // 顶部三层：暖金 1px + 受光 2px + 内阴影 1px（可站立面与碰撞面重合）
      ctx.fillStyle = 'rgba(255,224,178,0.62)';
      ctx.fillRect(0, 0, W, 3);
      ctx.fillStyle = 'rgba(255,246,228,0.95)';
      ctx.fillRect(0, 0, W, 1);
      ctx.fillStyle = 'rgba(255,214,140,0.22)';
      ctx.fillRect(0, 3, W, 1);
      ctx.fillStyle = 'rgba(20,12,8,0.36)';
      ctx.fillRect(0, 4, W, 1);

      // 底部收边：实心、深、齐平 —— "下面是实的"，且与浮台形成最强对比
      ctx.fillStyle = 'rgba(12,8,6,0.96)';
      ctx.fillRect(0, H - 4, W, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, H - 1, W, 1);
      // 楼板下方的落影（贴在墙上的那一条），让"厚度"有解释
      var sh = ctx.createLinearGradient(0, H - 10, 0, H);
      sh.addColorStop(0, 'rgba(0,0,0,0)');
      sh.addColorStop(1, 'rgba(0,0,0,0.30)');
      ctx.fillStyle = sh;
      ctx.fillRect(0, H - 10, W, 10);
    }

    /* ============================================================
       ④ 楼板支撑柱 8×64
       ------------------------------------------------------------
       尺寸理由：8 = 柱子视觉宽（再宽就抢楼板），64 = 楼板厚度（柱子正好一级高）。
       两侧各收 1px（透明），中间一条受光棱 —— 柱子要有边，不能是一条糊开的带子。
       ============================================================ */
    function pillar(ctx, W, H) {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0.00, 'rgba(74,52,38,0.86)');
      g.addColorStop(0.30, 'rgba(48,34,26,0.66)');
      g.addColorStop(1.00, 'rgba(14,10,8,0.10)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // 受光棱：柱子朝光的那一侧（左侧）1px 亮线
      ctx.fillStyle = 'rgba(255,214,150,0.22)';
      ctx.fillRect(1, 0, 1, H);
      // 背光侧 1px 暗
      ctx.fillStyle = 'rgba(0,0,0,0.40)';
      ctx.fillRect(W - 2, 0, 1, H);
      // 柱头：与楼板相接的一小段托石（上表面受光、下表面暗）
      ctx.fillStyle = 'rgba(86,60,44,0.90)';
      ctx.fillRect(0, 0, W, 5);
      ctx.fillStyle = 'rgba(255,224,178,0.30)';
      ctx.fillRect(0, 0, W, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 5, W, 1);
      // 最外侧收边（透明）：柱子不属于砖面，必须浮在墙前
      ctx.clearRect(0, 0, 1, H);
      ctx.clearRect(W - 1, 0, 1, H);
      // 中段的铁箍
      ctx.fillStyle = 'rgba(30,34,44,0.55)';
      ctx.fillRect(0, 26, W, 2);
      ctx.fillStyle = 'rgba(186,204,238,0.16)';
      ctx.fillRect(0, 26, W, 1);
    }

    /* ============================================================
       ⑤ 守点核心 64×64（完好 / 受损 / 濒碎 / 碎裂）
       ------------------------------------------------------------
       尺寸理由：64 = 一格地砖（核心立在地面上，占一格），也是碰撞/交互半径的依据。
       六棱晶核 + 石座：三道棱面（左受光 / 中亮 / 右背光）+ 内芯 + 外圈符文。
       配色：暗紫 = 被守护的东西（不沾敌人暖红/品红）；冷青 = 玩家读数；
             濒碎才把**内芯**烧红（红只在光里出现，不是换了个物体）。
       ============================================================ */
    var CORE_HEX = [[32, 7], [51, 19], [51, 41], [32, 53], [13, 41], [13, 19]];
    var CORE_CRACKS = [
      [[32, 12], [27, 21], [34, 26], [28, 35]],
      [[46, 23], [38, 28], [41, 36], [33, 41]],
      [[19, 27], [25, 33], [18, 39]],
      [[35, 15], [43, 21], [41, 27]],
      [[24, 19], [30, 25]]
    ];
    function coreHexPath(ctx, pts, dx, dy) {
      ctx.beginPath();
      for (var i = 0; i < pts.length; i++) {
        var x = pts[i][0] + (dx || 0), y = pts[i][1] + (dy || 0);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    /** 石座：底部 13px 两段砌石，比晶核各宽 3px —— "嵌进去"而不是"摆上去" */
    function coreBase(ctx, W, H, dead) {
      ctx.fillStyle = dead ? '#151312' : '#1d1a16';
      ctx.fillRect(3, H - 13, W - 6, 13);
      ctx.fillStyle = dead ? '#201c1a' : '#2a2420';
      ctx.fillRect(4, H - 12, W - 8, 5);
      ctx.fillRect(4, H - 6, W - 8, 5);
      // 砌缝 + 上沿受光（暖金 0.09，别抢）
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(4, H - 7, W - 8, 1);
      ctx.fillStyle = 'rgba(255,214,150,0.11)';
      ctx.fillRect(4, H - 12, W - 8, 1);
      ctx.fillStyle = 'rgba(255,214,150,0.05)';
      ctx.fillRect(4, H - 6, W - 8, 1);
      // 座面上一圈极淡的受光（核心在发光，座子必然被照亮）
      if (!dead) {
        var lg = ctx.createRadialGradient(32, H - 13, 1, 32, H - 13, 26);
        lg.addColorStop(0, 'rgba(140,200,255,0.13)');
        lg.addColorStop(1, 'rgba(140,200,255,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(4, H - 13, W - 8, 13);
      } else {
        // 碎裂：石座正中一道贯穿裂缝
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(30, H - 13); ctx.lineTo(34, H - 8); ctx.lineTo(29, H - 3); ctx.lineTo(33, H);
        ctx.stroke();
        ctx.fillStyle = 'rgba(6,4,10,0.55)';
        ctx.fillRect(6, H - 11, 4, 2);
      }
    }
    /** opt: { left, mid, right, light, rim, glow, cracks, chip } */
    function coreBody(ctx, opt) {
      var L = CORE_HEX;
      // 左棱面（受光）
      ctx.beginPath();
      ctx.moveTo(L[0][0], L[0][1]); ctx.lineTo(L[5][0], L[5][1]);
      ctx.lineTo(32, 30); ctx.closePath();
      ctx.fillStyle = opt.left; ctx.fill();
      // 右棱面（背光）
      ctx.beginPath();
      ctx.moveTo(L[0][0], L[0][1]); ctx.lineTo(L[1][0], L[1][1]);
      ctx.lineTo(32, 30); ctx.closePath();
      ctx.fillStyle = opt.right; ctx.fill();
      // 下半（两个面各再分一次，让六棱柱有"两个折面"而不是一块平色）
      ctx.beginPath();
      ctx.moveTo(L[5][0], L[5][1]); ctx.lineTo(L[4][0], L[4][1]);
      ctx.lineTo(L[3][0], L[3][1]); ctx.lineTo(32, 30); ctx.closePath();
      ctx.fillStyle = opt.left; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(L[1][0], L[1][1]); ctx.lineTo(L[2][0], L[2][1]);
      ctx.lineTo(L[3][0], L[3][1]); ctx.lineTo(32, 30); ctx.closePath();
      ctx.fillStyle = opt.right; ctx.fill();
      // 中棱（从顶点到中心）：一条暗线 + 一条亮线 = 折面
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(32, 8); ctx.lineTo(32, 30); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.moveTo(32, 30); ctx.lineTo(32, 52); ctx.stroke();
      // 晶面细纹（三条，固定）：说明是晶体不是塑料
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(18, 22); ctx.lineTo(28, 30); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(46, 24); ctx.lineTo(36, 31); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(24, 44); ctx.lineTo(31, 38); ctx.stroke();

      if (opt.glow > 0) {
        // 内芯：一枚菱形光，中心更亮
        ctx.save();
        var lg = ctx.createRadialGradient(32, 30, 1, 32, 30, 20);
        lg.addColorStop(0, opt.light.replace('ALPHA', String(opt.glow)));
        lg.addColorStop(0.45, opt.light.replace('ALPHA', String(opt.glow * 0.45)));
        lg.addColorStop(1, opt.light.replace('ALPHA', '0'));
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(32, 13); ctx.lineTo(40, 30); ctx.lineTo(32, 47); ctx.lineTo(24, 30);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (opt.chip) {
        // 右上角缺一块：直接把三角区域挖掉（透明），再补一圈暗边
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath(); ctx.moveTo(51, 19); ctx.lineTo(51, 31); ctx.lineTo(40, 21); ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,140,120,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(51, 31); ctx.lineTo(40, 21); ctx.stroke();
      }

      // 外圈符文：主笔 + 内亮边（细一圈、更亮），四向长刻 + 四向短刻
      ctx.strokeStyle = opt.rim;
      ctx.lineWidth = 1.5;
      coreHexPath(ctx, L, 0, 0);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 0.8;
      coreHexPath(ctx, L, 0.6, 0.6);
      ctx.stroke();
      ctx.strokeStyle = opt.rim;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(32, 2); ctx.lineTo(32, 5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(9, 30); ctx.lineTo(11, 30); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(53, 30); ctx.lineTo(55, 30); ctx.stroke();
      if (!opt.chip) { ctx.beginPath(); ctx.moveTo(32, 55); ctx.lineTo(32, 58); ctx.stroke(); }
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(22, 11); ctx.lineTo(24, 13); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(42, 11); ctx.lineTo(40, 13); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(22, 49); ctx.lineTo(24, 47); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(42, 49); ctx.lineTo(40, 47); ctx.stroke();

      // 裂纹：暗缝 + 一次极淡的亮边（受光面被劈开会反光）
      var n = opt.cracks || 0;
      for (var i = 0; i < n && i < CORE_CRACKS.length; i++) {
        var p = CORE_CRACKS[i];
        ctx.beginPath();
        ctx.moveTo(p[0][0], p[0][1]);
        for (var j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]);
        ctx.strokeStyle = 'rgba(6,4,14,0.92)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }
    function coreOk(ctx, W, H) {
      coreBody(ctx, {
        left: '#6a58cf', right: '#33256a', light: 'rgba(214,200,255,ALPHA)',
        rim: 'rgba(140,232,255,0.85)', glow: 0.62, cracks: 0, chip: false
      });
      coreBase(ctx, W, H, false);
      glow(ctx, 32, 30, 30, [150, 210, 255], 0.10, 0.06);
    }
    function coreHurt(ctx, W, H) {
      coreBody(ctx, {
        left: '#5849b0', right: '#281c55', light: 'rgba(196,182,255,ALPHA)',
        rim: 'rgba(120,200,228,0.66)', glow: 0.38, cracks: 3, chip: false
      });
      coreBase(ctx, W, H, false);
      glow(ctx, 32, 30, 22, [140, 190, 240], 0.06, 0.04);
    }
    function coreCrit(ctx, W, H) {
      coreBody(ctx, {
        left: '#46388a', right: '#20163f', light: 'rgba(255,96,84,ALPHA)',
        rim: 'rgba(255,140,120,0.70)', glow: 0.52, cracks: 5, chip: true
      });
      coreBase(ctx, W, H, false);
      glow(ctx, 32, 34, 20, [255, 110, 90], 0.16, 0.10);
    }
    function coreBroken(ctx, W, H) {
      coreBody(ctx, {
        left: '#241d3f', right: '#1a1530', light: 'rgba(0,0,0,ALPHA)',
        rim: 'rgba(120,130,160,0.35)', glow: 0, cracks: 5, chip: true
      });
      coreBase(ctx, W, H, true);
      // 碎片：两片斜插在石座前
      [[38, 51, 7, 10, 0.5], [24, 53, 6, 8, -0.7]].forEach(function (s) {
        ctx.save();
        ctx.translate(s[0], s[1]); ctx.rotate(s[4]);
        ctx.beginPath(); ctx.moveTo(-s[2], 0); ctx.lineTo(0, -s[3]); ctx.lineTo(s[2], 0); ctx.closePath();
        ctx.fillStyle = '#2c2450';
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,150,190,0.30)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      });
    }

    /* ============================================================
       ⑥ 核心血条槽 64×10
       ------------------------------------------------------------
       尺寸理由：10 = 核心头顶那条槽的高度（与敌人血条同量级，但不许更高，
       否则会盖住晶核的符文边）；64 = 一格宽，8 格分隔 = 64/8。
       ============================================================ */
    function coreBar(ctx, W, H) {
      // 外框：暗底 + 内凹槽
      ctx.fillStyle = 'rgba(4,3,9,0.82)';
      rr(ctx, 0, 0, W, H, 2); ctx.fill();
      ctx.fillStyle = '#150f1e';
      ctx.fillRect(1, 1, W - 2, H - 2);
      // 内槽上沿阴影（凹进去） + 下沿一点反光（托住 8 格）
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(1, 1, W - 2, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(1, H - 2, W - 2, 1);
      // 8 格分隔：每格 8px，分隔线 1px
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      for (var i = 1; i < 8; i++) ctx.fillRect(i * 8, 1, 1, H - 2);
      // 每格内部的下半暗、上半亮（格子有体积，不是一条线）
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      for (var j = 0; j < 8; j++) ctx.fillRect(j * 8 + 1, 2, 7, 1);
      // 两端冷青收口（玩家的颜色 = 这是玩家的东西）
      ctx.fillStyle = 'rgba(120,230,255,0.55)';
      ctx.fillRect(0, 1, 1, H - 2);
      ctx.fillRect(W - 1, 1, 1, H - 2);
      ctx.fillStyle = 'rgba(120,230,255,0.18)';
      ctx.fillRect(1, 1, 1, H - 2);
      ctx.fillRect(W - 2, 1, 1, H - 2);
    }

    /* ============================================================
       ⑦ 护罩穹顶 192×192（三态）
       ------------------------------------------------------------
       尺寸理由：192 = 护罩直径（覆盖守点核心 + 一个身位），运行时按核心半径缩放。
       三态：常态（三层六边格架 + 12 道周向刻线）/ 收缩中（更密更亮、刻线内收）/
             受击闪（只留朝外的刺、白亮）。
       画法：六边格架 = "这是能量场"；周向刻线 = "它在转"；外环主笔 = "它是边界"。
       ============================================================ */
    function hexStroke(ctx, cx, cy, r, rot) {
      ctx.beginPath();
      for (var i = 0; i < 6; i++) {
        var a = rot + i * Math.PI / 3;
        var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
    function shield(mode) {
      return function (ctx, W, H) {
        var C = 96, R = 84;                     // 半径 84：留 12px 让光晕不被切边
        // 底色：一点极淡的内圈（护罩里面是"亮的"，但不是一块实心色）
        var bg = ctx.createRadialGradient(C, C, 10, C, C, R);
        bg.addColorStop(0, 'rgba(95,208,224,0.05)');
        bg.addColorStop(0.72, 'rgba(95,208,224,0.02)');
        bg.addColorStop(1, 'rgba(95,208,224,0)');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.ellipse(C, C, R, R * 0.86, 0, 0, TAU); ctx.fill();

        // 竖向压扁 0.86：护罩是扣在地上的半球，不是一面圆盘
        ctx.save();
        ctx.translate(C, C);
        ctx.scale(1, 0.86);
        ctx.translate(-C, -C);

        // 三层六边格架
        if (mode !== 2) {
          var rings = mode === 1
            ? [{ r: 36, n: 8, h: 7 }, { r: 58, n: 12, h: 8 }, { r: 78, n: 16, h: 8 }]
            : [{ r: 32, n: 6, h: 8 }, { r: 56, n: 10, h: 8 }, { r: 78, n: 14, h: 8 }];
          for (var i = 0; i < rings.length; i++) {
            var ring = rings[i];
            for (var j = 0; j < ring.n; j++) {
              var a = j * TAU / ring.n + (i * 0.17);
              var hx = C + Math.cos(a) * ring.r, hy = C + Math.sin(a) * ring.r * 0.82;
              // 每格：暗一点的底描 + 亮一点的主描（两层才有"玻璃格"感）
              ctx.strokeStyle = 'rgba(40,120,150,0.30)';
              ctx.lineWidth = 1.2;
              hexStroke(ctx, hx, hy, ring.h + 1, a + 0.26);
              ctx.strokeStyle = mode === 1 ? 'rgba(150,238,255,0.62)' : 'rgba(95,208,224,0.44)';
              ctx.lineWidth = 1.1;
              hexStroke(ctx, hx, hy, ring.h, a + 0.26);
              // 格心一点
              ctx.fillStyle = mode === 1 ? 'rgba(220,255,255,0.55)' : 'rgba(160,230,240,0.26)';
              ctx.fillRect(hx - 0.5, hy - 0.5, 1, 1);
            }
          }
        }

        // 12 道周向刻线（收缩中：内收 14px，读作"护罩在收"）
        var tickIn = mode === 1 ? R - 16 : R - 8;
        for (var t = 0; t < 12; t++) {
          var ang = t * Math.PI / 6;
          var x0 = C + Math.cos(ang) * tickIn, y0 = C + Math.sin(ang) * tickIn * 0.86;
          var x1 = C + Math.cos(ang) * (R - 1), y1 = C + Math.sin(ang) * (R - 1) * 0.86;
          ctx.strokeStyle = 'rgba(20,60,80,0.55)';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.strokeStyle = mode === 2 ? 'rgba(255,255,255,0.95)'
            : (mode === 1 ? 'rgba(150,238,255,0.90)' : 'rgba(120,230,255,0.62)');
          ctx.lineWidth = mode === 2 ? 3.4 : 2;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        }

        // 外环主笔 + 内亮边（受击态只留朝外的刺，环被"打碎"）
        if (mode !== 2) {
          ctx.strokeStyle = mode === 1 ? 'rgba(120,230,255,0.78)' : 'rgba(95,208,224,0.50)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(C, C, R, R, 0, 0, TAU); ctx.stroke();
          ctx.strokeStyle = 'rgba(200,250,255,' + (mode === 1 ? 0.42 : 0.26) + ')';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.ellipse(C, C, R - 2.2, R - 2.2, 0, 0, TAU); ctx.stroke();
        } else {
          // 受击：先留 4 段碎环（环被打碎，不是没画），再画 8 段外刺
          ctx.strokeStyle = 'rgba(160,240,255,0.28)';
          ctx.lineWidth = 1.6;
          for (var seg = 0; seg < 4; seg++) {
            var sa = seg * Math.PI / 2 + 0.42;
            ctx.beginPath(); ctx.ellipse(C, C, R, R, 0, sa, sa + 0.62); ctx.stroke();
          }
          for (var k = 0; k < 8; k++) {
            var aa = k * Math.PI / 4 + 0.2;
            ctx.strokeStyle = 'rgba(255,255,255,0.92)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(C + Math.cos(aa) * (R - 10), C + Math.sin(aa) * (R - 10));
            ctx.lineTo(C + Math.cos(aa) * (R + 4), C + Math.sin(aa) * (R + 4));
            ctx.stroke();
          }
        }
        ctx.restore();
      };
    }

    /* ============================================================
       ⑧ 波次预警圈 192×192
       ------------------------------------------------------------
       尺寸理由：192 = 一圈预警的最大直径（与护罩同尺寸，运行时可互换）。
       读法：12 枚朝外尖角 = 栅栏立起来；内圈虚线 = 在倒计时；外圈弧 = 范围。
       ============================================================ */
    function warnRing(ctx, W, H) {
      var C = 96, R = 82;
      // 内圈虚线（倒计时的"刻度盘"）
      ctx.strokeStyle = 'rgba(255,215,106,0.28)';
      ctx.lineWidth = 1;
      for (var d = 0; d < 24; d++) {
        var a0 = d * TAU / 24, a1 = a0 + TAU / 48;
        ctx.beginPath();
        ctx.arc(C, C, R - 16, a0, a1);
        ctx.stroke();
      }
      // 外圈两道弧（范围边），一粗一细
      ctx.strokeStyle = 'rgba(255,160,90,0.26)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(C, C, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,215,106,0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(C, C, R - 2, 0, TAU); ctx.stroke();
      // 12 枚朝外尖角：根部一小团光 + 尖角本体（暖金 → 尖端转橙，像烧红的栅栏）
      for (var i = 0; i < 12; i++) {
        var a = i * Math.PI / 6;
        glow(ctx, C + Math.cos(a) * (R - 8), C + Math.sin(a) * (R - 8), 8, GOLD, 0.16, 0.10);
        ctx.save();
        ctx.translate(C, C);
        ctx.rotate(a);
        // 根部暗描（尖角有厚度）
        ctx.fillStyle = 'rgba(90,50,20,0.55)';
        ctx.beginPath();
        ctx.moveTo(R - 13, -6); ctx.lineTo(R + 4, 0); ctx.lineTo(R - 13, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = i % 2 ? 'rgba(255,215,106,0.95)' : 'rgba(255,176,104,0.95)';
        ctx.beginPath();
        ctx.moveTo(R - 12, -4.6); ctx.lineTo(R + 2, 0); ctx.lineTo(R - 12, 4.6);
        ctx.closePath();
        ctx.fill();
        // 尖角受光边
        ctx.strokeStyle = 'rgba(255,255,230,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(R - 12, -4.6); ctx.lineTo(R + 2, 0); ctx.stroke();
        ctx.restore();
      }
    }

    /* ============================================================
       ⑨ 屏幕裂纹 128×256（左右各一张，右边是左边的镜像）
       ------------------------------------------------------------
       尺寸理由：128 = 从屏幕边缘往里的最大裂深，256 = 240 高的屏幕仍有富余；
       运行时按屏幕高度拉伸，所以只要比例对。
       ============================================================ */
    function warnCrack(flip) {
      return function (ctx, W, H) {
        if (flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
        // 边缘的血光：从左缘往里 46px 渐隐
        var g = ctx.createLinearGradient(0, 0, 46, 0);
        g.addColorStop(0, 'rgba(255,110,80,0.30)');
        g.addColorStop(0.55, 'rgba(255,110,80,0.07)');
        g.addColorStop(1, 'rgba(255,110,80,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 46, H);
        // 三道主裂（越往里越细）：先画一条 3px 暗底，再画 1.6px 亮芯，
        // 最后在受光侧补 1px 白边 —— 裂缝是"劈开的"，不是"画了条折线"
        var paths = [
          [[0, 40], [16, 52], [10, 74], [30, 92], [24, 118]],
          [[0, 132], [22, 120], [34, 140], [20, 160], [40, 178]],
          [[0, 196], [12, 210], [6, 232]]
        ];
        for (var i = 0; i < paths.length; i++) {
          var p = paths[i];
          ctx.beginPath();
          ctx.moveTo(p[0][0], p[0][1]);
          for (var j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]);
          ctx.strokeStyle = 'rgba(60,14,18,0.85)';
          ctx.lineWidth = i === 0 ? 3.4 : 2.4;
          ctx.stroke();
          ctx.strokeStyle = i === 0 ? 'rgba(255,180,140,0.92)' : 'rgba(255,150,110,0.80)';
          ctx.lineWidth = i === 0 ? 1.8 : 1.3;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,246,230,0.50)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(p[0][0], p[0][1] - 1);
          for (var k = 1; k < p.length; k++) ctx.lineTo(p[k][0], p[k][1] - 1);
          ctx.stroke();
          // 分叉：主裂旁再开一小截（"裂"才不像"折线"）
          var m = p[Math.min(p.length - 1, 2)];
          ctx.strokeStyle = 'rgba(60,14,18,0.75)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(m[0], m[1]); ctx.lineTo(m[0] + 14, m[1] - 9); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,150,110,0.55)';
          ctx.lineWidth = 0.9;
          ctx.beginPath(); ctx.moveTo(m[0], m[1]); ctx.lineTo(m[0] + 14, m[1] - 9); ctx.stroke();
        }
        // 碎裂的碎屑：极淡的点（让裂口附近"掉渣"）
        ctx.fillStyle = 'rgba(255,190,160,0.20)';
        [[18, 60], [26, 88], [12, 148], [30, 166], [8, 222]].forEach(function (q) {
          ctx.fillRect(q[0], q[1], 1, 1);
        });
      };
    }

    /* ============================================================
       ⑩ 断桥断面 48×112
       ------------------------------------------------------------
       尺寸理由：48 = 一处断口的横向深度（再宽就会盖住对面的地面块），
       112 = 断口的竖向落差（≈ 1.75 格地砖，够表现"掉下去"）。
       断面必须有厚度：上表面草皮（亮）、断面本体（分层+锯齿）、下缘（全黑进深渊）。
       ============================================================ */
    var GAP_JAG = [[46, 0], [38, 14], [47, 26], [35, 40], [44, 54], [33, 68], [42, 82], [31, 96], [38, 112]];
    function gap(flip) {
      return function (ctx, W, H) {
        if (flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
        // 断面主体：与地面同色族但**压暗一档**（断口在阴影里）
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (var i = 0; i < GAP_JAG.length; i++) ctx.lineTo(GAP_JAG[i][0], GAP_JAG[i][1]);
        ctx.lineTo(0, H);
        ctx.closePath();
        var fg = ctx.createLinearGradient(0, 0, 0, H);
        fg.addColorStop(0, '#3a3a4e');
        fg.addColorStop(0.45, '#2a2b3a');
        fg.addColorStop(1, '#171822');
        ctx.fillStyle = fg;
        ctx.fill();
        // 断面里的砌层：每层都有 1px 受光（断面不是一坨色块）
        var strata = [22, 48, 74, 98];
        for (var s = 0; s < strata.length; s++) {
          var y = strata[s];
          var edge = 26 + (s % 2) * 8;
          ctx.strokeStyle = 'rgba(0,0,0,0.58)';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(edge, y + 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(186,204,238,0.10)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(0, y + 1.4); ctx.lineTo(edge, y + 3.4); ctx.stroke();
        }
        // 断口亮边：沿着锯齿描一条受光线（整张图最重要的一笔）
        ctx.beginPath();
        for (var jz = 0; jz < GAP_JAG.length; jz++) {
          if (jz === 0) ctx.moveTo(GAP_JAG[jz][0], GAP_JAG[jz][1]);
          else ctx.lineTo(GAP_JAG[jz][0], GAP_JAG[jz][1]);
        }
        ctx.strokeStyle = 'rgba(60,52,80,0.75)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(196,206,232,0.34)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,236,206,0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // 上表面：延续地面那条绿边（断口边缘的草皮），只在断口内侧 40px
        ctx.fillStyle = 'rgba(76,175,80,0.38)';
        ctx.fillRect(0, 0, 40, 3);
        ctx.fillStyle = 'rgba(180,230,170,0.26)';
        ctx.fillRect(0, 0, 40, 1);
        // 露出来的钢筋：暗铁圆杆 + 一条亮刃（直杆，别弯 —— 弯了就变成"蚯蚓"）
        [30, 58, 84].forEach(function (y, i2) {
          var x1 = 9 + i2 * 2;
          var x2 = GAP_JAG[i2 * 2 + 1][0] - 3;
          ctx.strokeStyle = 'rgba(18,14,16,0.92)';
          ctx.lineWidth = 3.4;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y + 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(120,92,74,0.95)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y + 2); ctx.stroke();
          // 亮刃：沿杆的**上缘**一条线（金属高光只在受光侧）
          ctx.strokeStyle = 'rgba(240,214,180,0.75)';
          ctx.lineWidth = 0.9;
          ctx.beginPath(); ctx.moveTo(x1, y - 1.1); ctx.lineTo(x2, y + 0.9); ctx.stroke();
          // 端头：断面里露出的断口（一个亮点 + 一圈暗）
          ctx.fillStyle = 'rgba(20,16,18,0.9)';
          ctx.beginPath(); ctx.arc(x1, y, 2.2, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(214,190,160,0.55)';
          ctx.beginPath(); ctx.arc(x1, y - 0.4, 1.1, 0, TAU); ctx.fill();
        });
        // 一根断掉的木梁斜插在断口里（木色与双层上层同族）
        ctx.save();
        ctx.translate(24, 68);
        ctx.rotate(-0.42);
        ctx.fillStyle = '#55392d';
        ctx.fillRect(-16, -3, 30, 6);
        ctx.fillStyle = 'rgba(255,206,160,0.22)';
        ctx.fillRect(-16, -3, 30, 1);
        // 木纹两道 + 一道铁箍
        ctx.fillStyle = 'rgba(30,16,10,0.55)';
        ctx.fillRect(-14, 0, 26, 1);
        ctx.fillRect(-14, 1.6, 18, 1);
        ctx.fillStyle = 'rgba(30,34,44,0.85)';
        ctx.fillRect(-6, -3, 3, 6);
        ctx.fillStyle = 'rgba(186,204,238,0.28)';
        ctx.fillRect(-6, -3, 1, 6);
        ctx.fillStyle = '#2a1a12';
        ctx.fillRect(12, -3, 4, 6);
        ctx.restore();
        // 底部压黑：断口往下就是深渊
        var vg = ctx.createLinearGradient(0, H - 46, 0, H);
        vg.addColorStop(0, 'rgba(4,3,8,0)');
        vg.addColorStop(1, 'rgba(4,3,8,0.88)');
        ctx.fillStyle = vg;
        ctx.fillRect(0, H - 46, W, 46);
      };
    }

    /* ============================================================
       ⑪ 深渊渐隐 64×160
       ------------------------------------------------------------
       尺寸理由：64 = 一格地砖宽（缺口就是一格宽），160 = 可见深度（≈2.5 格），
       再深就只是"黑"，没有信息量。上黑下透：只交代"深"，不切出一块黑方块。
       ============================================================ */
    function abyss(ctx, W, H) {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0.00, 'rgba(2,2,6,0.97)');
      g.addColorStop(0.18, 'rgba(4,5,12,0.86)');
      g.addColorStop(0.45, 'rgba(6,8,18,0.52)');
      g.addColorStop(0.75, 'rgba(8,10,22,0.16)');
      g.addColorStop(1.00, 'rgba(10,12,26,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // 顶部冷色雾霭：深渊被上方的光微微照亮（不是纯黑）
      var hz = ctx.createLinearGradient(0, 0, 0, 54);
      hz.addColorStop(0, 'rgba(96,128,178,0.16)');
      hz.addColorStop(1, 'rgba(96,128,178,0)');
      ctx.fillStyle = hz;
      ctx.fillRect(0, 0, W, 54);
      // 深渊里极淡的两道竖影：说明"下面还有东西"，但看不清
      ctx.fillStyle = 'rgba(70,96,150,0.055)';
      ctx.fillRect(12, 10, 5, 96);
      ctx.fillRect(46, 6, 7, 110);
      ctx.fillStyle = 'rgba(140,190,240,0.05)';
      ctx.fillRect(13, 10, 1, 96);
      // 顶端一道更黑的"檐口"：把缺口边缘和渐隐分开，避免边缘被糊掉
      ctx.fillStyle = 'rgba(0,0,0,0.92)';
      ctx.fillRect(0, 0, W, 3);
    }

    /* ============================================================
       ⑫ 雾气粒子 32×32（软圆斑，代码里循环上浮、按需 tint）
       ------------------------------------------------------------
       尺寸理由：32 = 单颗雾的最小可见尺寸（再小就成噪点），柔和到看不出边界。
       ============================================================ */
    function fog(ctx, W, H) {
      var c = W / 2;
      var g = ctx.createRadialGradient(c, c, 0, c, c, c);
      g.addColorStop(0, 'rgba(196,214,236,0.22)');
      g.addColorStop(0.38, 'rgba(186,206,232,0.14)');
      g.addColorStop(0.66, 'rgba(180,200,228,0.07)');
      g.addColorStop(1, 'rgba(170,190,220,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // 偏心的一小团：单颗雾不该是完全对称的（对称会读成"圆点"）
      var g2 = ctx.createRadialGradient(c + 5, c - 4, 0, c + 5, c - 4, c * 0.55);
      g2.addColorStop(0, 'rgba(214,230,248,0.10)');
      g2.addColorStop(1, 'rgba(214,230,248,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    }

    /* ============================================================
       ⑬ 雾带 8×256（竖向渐变，运行时横向拉伸 + setTint）
       ------------------------------------------------------------
       尺寸理由：8 宽就够（横向是拉伸的）；256 = 竖向渐变的分辨率，
       够做出"三段变浓"而不出现色带。
       ============================================================ */
    function fogBand(ctx, W, H) {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.42, 'rgba(255,255,255,0.34)');
      g.addColorStop(0.74, 'rgba(255,255,255,0.78)');
      g.addColorStop(1, 'rgba(255,255,255,1)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    /* ============================================================
       ⑭ 桥墩结构缝 16×64
       ------------------------------------------------------------
       尺寸理由：16 = 一段桥面的正面宽度（贴在桥面下沿，横向平铺），
       64 = 与地砖同高（结构缝对齐地砖节奏）。
       ============================================================ */
    function pier(ctx, W, H) {
      // 不是一根柱子，是桥面正面的**结构缝**：两道凹槽 + 中间压暗
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(0,0,0,0.50)';
      ctx.fillRect(3, 0, 3, H);
      ctx.fillRect(11, 0, 3, H);
      // 凹槽的受光边（左边亮、右边暗 = 光从左来）
      ctx.fillStyle = 'rgba(255,214,150,0.09)';
      ctx.fillRect(2, 0, 1, H);
      ctx.fillRect(10, 0, 1, H);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(6, 0, 1, H);
      ctx.fillRect(14, 0, 1, H);
      // 一道横缝 + 一点石屑：说明桥面是分段搭的
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 30, W, 2);
      ctx.fillStyle = 'rgba(255,214,150,0.07)';
      ctx.fillRect(0, 29, W, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(4, 44, 2, 1);
      ctx.fillRect(9, 18, 2, 1);
    }

    /* ============================================================
       ⑮ 落点裂纹 48×20
       ------------------------------------------------------------
       尺寸理由：48×20 = 一个人落地砸出的痕迹范围（横向约 0.75 格）。
       ============================================================ */
    function landCrack(ctx, W, H) {
      // 主裂：四点放射（暗示"有人从对面跳过来砸在这儿"）
      var arms = [
        [[14, 3], [22, 9], [34, 12]],
        [[14, 3], [10, 10], [2, 14]],
        [[14, 3], [26, 4], [40, 3]],
        [[14, 3], [18, 12], [24, 18]]
      ];
      for (var i = 0; i < arms.length; i++) {
        var p = arms[i];
        // 暗底 + 亮芯（两道）：裂纹不是一条线
        ctx.beginPath();
        ctx.moveTo(p[0][0], p[0][1]);
        for (var j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]);
        ctx.strokeStyle = 'rgba(4,3,8,0.82)';
        ctx.lineWidth = i === 0 ? 2.8 : 2.0;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(150,170,205,0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // 中心砸坑：一小块更黑 + 一圈土
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath(); ctx.ellipse(14, 4, 3.4, 2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(196,180,150,0.12)';
      ctx.beginPath(); ctx.ellipse(14, 5, 6, 3.4, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(38, 14, 3.4, 0, TAU); ctx.fill();
      // 碎屑
      ctx.fillStyle = 'rgba(210,200,180,0.14)';
      ctx.fillRect(30, 10, 1, 1);
      ctx.fillRect(6, 12, 1, 1);
    }

    /* ============================================================
       ⑯ 残板 56×14（完整 / 松动 / 掉落中）
       ------------------------------------------------------------
       尺寸理由：56 = 一块残板的可站立宽度（判定就是这块板），
       14 = 板厚（两片 6px 木条 + 1px 中缝）。
       ============================================================ */
    function plankBoard(ctx, x, w, y, h, fill, top, grain) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = top;
      ctx.fillRect(x, y, w, 1);
      // 木纹：两道横纹 + 一颗木节（固定位置）
      ctx.fillStyle = 'rgba(30,16,10,0.40)';
      ctx.fillRect(x + 1, y + 2, w - 2, 1);
      if (grain) {
        ctx.fillRect(x + 6, y + h - 2, Math.max(4, w - 10), 1);
        ctx.fillStyle = 'rgba(24,12,8,0.55)';
        ctx.beginPath(); ctx.ellipse(x + Math.round(w * 0.62), y + Math.round(h / 2), 1.6, 1.1, 0, 0, TAU); ctx.fill();
      }
    }
    function plankOk(ctx, W, H) {
      plankBoard(ctx, 0, W, 0, 6, WOOD, 'rgba(255,206,160,0.26)', true);
      plankBoard(ctx, 0, W, 7, 6, WOOD_D, 'rgba(255,206,160,0.14)', true);
      // 四颗钉子：暗铁 + 一点高光（对角受光）
      ctx.fillStyle = 'rgba(120,132,160,0.85)';
      [[5, 3], [51, 3], [5, 10], [51, 10]].forEach(function (p) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 1.4, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(p[0] - 1, p[1] - 1, 1, 1);
        ctx.fillStyle = 'rgba(120,132,160,0.85)';
      });
      // 中缝（阴影）+ 两端铁箍（暗铁主体 + 亮棱）
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(28, 0, 1, 13);
      ctx.fillStyle = 'rgba(30,34,44,0.75)';
      ctx.fillRect(0, 1, 2, 12);
      ctx.fillRect(W - 2, 1, 2, 12);
      ctx.fillStyle = 'rgba(186,204,238,0.20)';
      ctx.fillRect(0, 1, 1, 12);
      ctx.fillRect(W - 2, 1, 1, 12);
    }
    function plankLoose(ctx, W, H) {
      // 右端翘起：上板右半抬高 1px、下板短 6px（视觉上"只剩一半搭着"）
      plankBoard(ctx, 0, W, 1, 6, '#5d4033', 'rgba(255,206,160,0.28)', true);
      plankBoard(ctx, 0, W - 6, 8, 5, '#463027', 'rgba(255,206,160,0.10)', false);
      // 翘起的那一端下方露出阴影（离开支撑的证据）
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(W - 8, 7, 7, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(W - 6, 8, 6, 5);
      // 只剩左端两颗钉子
      ctx.fillStyle = 'rgba(120,132,160,0.85)';
      [[5, 4], [18, 4]].forEach(function (p) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 1.4, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(p[0] - 1, p[1] - 1, 1, 1);
        ctx.fillStyle = 'rgba(120,132,160,0.85)';
      });
      // 裂缝：从右上斜切到左下 —— "站上去会掉"的唯一承诺（暗底 + 亮边）
      ctx.strokeStyle = 'rgba(8,6,12,0.92)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(40, 1); ctx.lineTo(33, 6); ctx.lineTo(38, 9); ctx.lineTo(30, 13);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // 裂口掉出的木屑
      ctx.fillStyle = 'rgba(140,110,84,0.45)';
      ctx.fillRect(36, 12, 2, 1);
    }
    function plankFalling(ctx, W, H) {
      // 左缘被扯断：锯齿裁剪（不是一条竖直的切边）
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(6, 0); ctx.lineTo(2, 4); ctx.lineTo(7, 8); ctx.lineTo(3, 14);
      ctx.lineTo(W, 14); ctx.lineTo(W, 0);
      ctx.closePath();
      ctx.clip();
      plankBoard(ctx, 0, W, 0, 6, '#33241d', 'rgba(255,206,160,0.10)', true);
      plankBoard(ctx, 0, W, 7, 6, '#2a1d17', 'rgba(255,206,160,0.06)', true);
      ctx.restore();
      // 断口的纤维（3 根短须）+ 残渣
      ctx.strokeStyle = 'rgba(120,92,70,0.55)';
      ctx.lineWidth = 1;
      [[6, 2], [4, 7], [7, 11]].forEach(function (p) {
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] - 3, p[1] + 1); ctx.stroke();
      });
      ctx.fillStyle = 'rgba(90,70,56,0.5)';
      ctx.fillRect(12, 12, 3, 2);
      ctx.fillRect(34, 11, 2, 2);
    }

    /* ============================================================
       ⑰ 落石 26×26
       ------------------------------------------------------------
       尺寸理由：26 = 落石的判定尺寸（§4.3 ② 的碰撞圈），再大就砸到相邻格。
       七边形 + 三块棱面：石头要有体积，不能是个灰点。
       ============================================================ */
    function rockfall(ctx, W, H) {
      var pts = [[13, 1], [23, 8], [25, 18], [16, 25], [6, 23], [1, 14], [4, 5]];
      poly(ctx, pts, true);
      ctx.fillStyle = '#3a3448';
      ctx.fill();
      // 外轮廓：内侧暗边 + 外侧一点冷光（贴着轮廓，不描一圈黑）
      ctx.strokeStyle = 'rgba(150,160,190,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // 受光面（左上）
      ctx.fillStyle = 'rgba(120,130,165,0.60)';
      ctx.beginPath();
      ctx.moveTo(13, 3); ctx.lineTo(21, 9); ctx.lineTo(13, 14); ctx.lineTo(5, 9);
      ctx.closePath(); ctx.fill();
      // 背光面（右下）
      ctx.fillStyle = 'rgba(10,8,16,0.50)';
      ctx.beginPath();
      ctx.moveTo(13, 15); ctx.lineTo(21, 10); ctx.lineTo(23, 18); ctx.lineTo(15, 23);
      ctx.closePath(); ctx.fill();
      // 中缝（两块面的折线）+ 顶部高光点
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(13, 3); ctx.lineTo(21, 9); ctx.lineTo(13, 15); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(10, 6, 1, 1);
      // 底部一点土（落石带着土下来）
      ctx.fillStyle = 'rgba(140,120,90,0.22)';
      ctx.fillRect(9, 22, 3, 1);
    }

    /* ============================================================
       ⑱ 挥砍弧光 60×68
       ------------------------------------------------------------
       ⚠️ 尺寸与弧心都不许动：60×68 是贴图尺寸，(30,34) 就是弧心 ——
          游戏里的 setOrigin/偏移按它算，改尺寸不改偏移 = 弧光与角色错位。
       结构（从外到内）：外柔光 → 分段收尖的白→冰蓝主刃 → 刃心亮线 →
                         内弧残影（反向、更细）→ 刃尖星芒。
       ============================================================ */
    function slash(ctx, W, H) {
      var cx = W / 2, cy = H / 2;         // 30, 34
      var R = 26, R2 = 18;
      var A0 = -70 * Math.PI / 180, A1 = 70 * Math.PI / 180;

      // ① 外柔光：先把"挥过空气"的体积铺出来
      ctx.strokeStyle = 'rgba(168,230,255,0.10)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, R - 1, A0, A1, false); ctx.stroke();

      // ② 主刃：分段收尖（Canvas 没有变宽描边）。起手粗、收尾细，色相白→冰蓝
      var segs = 32;
      for (var i = 0; i < segs; i++) {
        var t0 = A0 + (A1 - A0) * (i / segs);
        var t1 = A0 + (A1 - A0) * ((i + 1) / segs);
        var u = i / (segs - 1);
        var r = 255 - 87 * u, gg = 255 - 25 * u, b = 255;
        ctx.strokeStyle = 'rgba(' + Math.round(r) + ',' + Math.round(gg) + ',' + Math.round(b) + ',' + (0.95 - 0.52 * u).toFixed(3) + ')';
        ctx.lineWidth = 7.6 - 4.6 * u;
        ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.arc(cx, cy, R, t0, t1 + 0.03, false); ctx.stroke();
      }

      // ③ 刃心：一条细亮线（暗底上一定要有一条"硬"的边，否则整条弧是糊的）
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, R - 0.6, A0 + 0.08, A1 - 0.18, false); ctx.stroke();

      // ④ 内弧残影：反向扫过的第二条（更细、更淡、半径小 8px）——"两段弧"的由来
      var B0 = -60 * Math.PI / 180, B1 = 60 * Math.PI / 180;
      for (var k = 0; k < 20; k++) {
        var s0 = B0 + (B1 - B0) * (k / 20);
        var s1 = B0 + (B1 - B0) * ((k + 1) / 20);
        var v = k / 19;
        ctx.strokeStyle = 'rgba(168,230,255,' + (0.64 - 0.34 * v).toFixed(3) + ')';
        ctx.lineWidth = 3.6 - 2.2 * v;
        ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.arc(cx, cy, R2, s0, s1 + 0.03, false); ctx.stroke();
      }

      // ⑤ 刃尖：星芒（中心白 + 四向短芒），"打出去"的那一下就有了落点
      var tipX = cx + R * Math.cos(A0), tipY = cy + R * Math.sin(A0);
      var tg = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 7);
      tg.addColorStop(0, 'rgba(255,255,255,0.80)');
      tg.addColorStop(0.45, 'rgba(210,244,255,0.34)');
      tg.addColorStop(1, 'rgba(200,240,255,0)');
      ctx.fillStyle = tg;
      ctx.beginPath(); ctx.arc(tipX, tipY, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(tipX - 3, tipY - 0.5, 6, 1);
      ctx.fillRect(tipX - 0.5, tipY - 3, 1, 6);

      // ⑥ 两道飞散残影（位置固定；动画靠整体旋转/缩放，纹理里不做随机）
      ctx.strokeStyle = 'rgba(220,245,255,0.22)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, R + 2.6, A0 + 0.02, A0 + 0.30, false); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R + 2.0, A0 + 0.34, A0 + 0.54, false); ctx.stroke();
    }

    /* ============================================================
       ⑲ 原火花 8×8（上升火星 / 织网 / 环境粒子共用）
       ------------------------------------------------------------
       ⚠️ 3.1 明确"一个像素都不改"，3.1.1 继续保留：它是**纯白圆点**，
          运行时全靠 setTint 上色，所以纹理本身不能带任何色相或结构。
          尺寸 8×8 是粒子缩放的原点（1.0 = 8px 直径）。
       ============================================================ */
    function sparkPlain(ctx, W, H) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(4, 4, 4, 0, TAU); ctx.fill();
    }

    /* ============================================================
       ⑳ 命中火花 8×8（只给命中火花池用；运行时 tint）
       ------------------------------------------------------------
       尺寸理由：8×8 = 粒子基础尺寸，池里按 hitSpark 缩放 0.6~1.4；
       在这个尺寸上"有读法"的唯一办法是**尖芒**（圆点在 4px 时和原火花分不开）。
       四向尖芒 + 四道斜向短芒 + 中心白核 = 打中的那一下。
       ============================================================ */
    function sparkHit(ctx, W, H) {
      var cx = W / 2, cy = H / 2;
      // 核心柔光：保证缩放后仍是"一团亮"，不是"一个方块"
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 4);
      g.addColorStop(0, 'rgba(255,255,255,0.96)');
      g.addColorStop(0.42, 'rgba(255,255,255,0.36)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, 4, 0, TAU); ctx.fill();
      function spike(dx, dy, len, half) {
        var nx = -dy, ny = dx;
        ctx.beginPath();
        ctx.moveTo(cx + dx * len, cy + dy * len);
        ctx.lineTo(cx + nx * half, cy + ny * half);
        ctx.lineTo(cx - dx * 0.7, cy - dy * 0.7);
        ctx.lineTo(cx - nx * half, cy - ny * half);
        ctx.closePath();
        ctx.fill();
      }
      // 四向主芒（垂直方向 3.7、水平 3.5：轻微的不对称让"炸开"有方向感）
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      spike(0, -1, 3.7, 0.95);
      spike(0, 1, 3.7, 0.95);
      spike(-1, 0, 3.5, 0.90);
      spike(1, 0, 3.5, 0.90);
      // 四道斜向短芒（更淡）：小尺寸下给"炸开"一点毛边
      ctx.fillStyle = 'rgba(255,255,255,0.44)';
      var d = 0.7071;
      spike(d, -d, 2.6, 0.45);
      spike(-d, -d, 2.6, 0.45);
      spike(d, d, 2.6, 0.45);
      spike(-d, d, 2.6, 0.45);
      // 最亮的一点（1.15 半径：缩到 4px 时仍是硬核，不会被柔光吃掉）
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx, cy, 1.15, 0, TAU); ctx.fill();
    }

    /* ============================================================
       21 传送门 56×90
       ------------------------------------------------------------
       尺寸理由：56×90 = 门洞的视觉尺寸；**真正的进门判定是与门的距离**，
       不是这张贴图，所以尺寸可以不动、也绝不能动（素材断言 56×90）。
       结构：底部能量池 → 背后柔光 → 门内纵向能量 → 外环主笔 + 内亮边 +
             10 段刻痕 → 内环 → 两段旋纹 → 环上符文。
       ============================================================ */
    function portal(ctx, W, H) {
      var cx = W / 2, cy = H / 2;          // 28, 45

      // ① 底部能量池：门"站在地上"的接触感（椭圆，压扁 = 贴地）
      var pool = ctx.createRadialGradient(cx, H - 2, 0, cx, H - 2, 26);
      pool.addColorStop(0, 'rgba(115,240,180,0.34)');
      pool.addColorStop(0.45, 'rgba(90,214,170,0.14)');
      pool.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.translate(cx, H - 2);
      ctx.scale(1, 0.34);
      ctx.translate(-cx, -(H - 2));
      ctx.fillStyle = pool;
      ctx.fillRect(0, H - 30, W, 60);
      ctx.restore();

      // ② 背后柔光（椭圆，与环同轮廓）
      var halo = ctx.createRadialGradient(cx, cy, 3, cx, cy, 45);
      halo.addColorStop(0, 'rgba(115,240,180,0.22)');
      halo.addColorStop(0.55, 'rgba(70,190,150,0.10)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.ellipse(cx, cy, 26, 45, 0, 0, TAU); ctx.fill();

      // ③ 门内：自上而下的纵向能量（中心比边缘亮 = "里面是通的"）
      var shaft = ctx.createLinearGradient(0, 4, 0, H - 6);
      shaft.addColorStop(0, 'rgba(115,240,180,0.05)');
      shaft.addColorStop(0.5, 'rgba(160,255,215,0.18)');
      shaft.addColorStop(1, 'rgba(115,240,180,0.04)');
      ctx.fillStyle = shaft;
      ctx.beginPath(); ctx.ellipse(cx, cy, 13, 33, 0, 0, TAU); ctx.fill();
      // 门内两道竖直光丝（极淡）：说明里面在流
      ctx.fillStyle = 'rgba(216,255,240,0.13)';
      ctx.fillRect(cx - 4, 14, 1, 44);
      ctx.fillRect(cx + 3, 20, 1, 36);

      // ④ 外环：主笔（底部更粗 = 受光自下而上）+ 内一层亮边 + 分段刻痕
      ctx.strokeStyle = 'rgba(115,240,180,0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(cx, cy, 22, 44, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(216,255,240,0.60)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 22, 44, 0, 0, TAU); ctx.stroke();
      for (var i = 0; i < 10; i++) {
        var a0 = (i / 10) * TAU - 0.055, a1 = a0 + 0.05;
        ctx.strokeStyle = 'rgba(230,255,245,' + (i % 2 ? 0.30 : 0.58) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.ellipse(cx, cy, 23.2, 45, 0, a0, a1); ctx.stroke();
      }

      // ⑤ 内环：稍细的一圈，交代"两层"
      ctx.strokeStyle = 'rgba(216,255,240,0.62)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 14, 34, 0, 0, TAU); ctx.stroke();

      // ⑥ 两段旋纹：不对称的一点点动势，避免"三个同心椭圆"的死板
      ctx.strokeStyle = 'rgba(160,255,215,0.36)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(cx, cy, 18, 38, 0, -0.55, 0.75); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, cy, 18, 38, 0, Math.PI - 0.55, Math.PI + 0.75); ctx.stroke();

      // ⑦ 环上四枚符文点（与断桥 / 核心的冷青语言一致）+ 左右各一道短刻
      ctx.fillStyle = 'rgba(230,255,245,0.58)';
      var marks = [[22, 0], [-22, 0], [0, 44], [0, -44]];
      for (var m = 0; m < marks.length; m++) {
        ctx.beginPath(); ctx.arc(cx + marks[m][0], cy + marks[m][1], 1.6, 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(216,255,240,0.30)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx - 24, cy - 12); ctx.lineTo(cx - 21, cy - 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 24, cy - 12); ctx.lineTo(cx + 21, cy - 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 24, cy + 12); ctx.lineTo(cx - 21, cy + 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 24, cy + 12); ctx.lineTo(cx + 21, cy + 12); ctx.stroke();

      // ⑧ 门前地面的反光（门照亮了脚下那一小块地）
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var fl = ctx.createRadialGradient(cx, H - 1, 0, cx, H - 1, 24);
      fl.addColorStop(0, 'rgba(115,240,180,0.18)');
      fl.addColorStop(1, 'rgba(115,240,180,0)');
      ctx.fillStyle = fl;
      ctx.beginPath(); ctx.ellipse(cx, H - 1, 24, 7, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }

    /* ============================================================
       22 默认弹体 18×18
       ------------------------------------------------------------
       尺寸理由：18×18 = 敌方远程弹体的判定直径（TEX.projectile 的显示尺寸）；
       改了它，弹体的视觉大小与命中半径就不一致了。
       画法：暗紫边（体积）→ 亮紫外环（能量）→ 淡紫内芯（发光体）→ 左上高光。
       ============================================================ */
    function projectile(ctx, W, H) {
      var cx = 9, cy = 9;
      // 外层暗紫（它是有实体的，不是一个光点）
      var g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 9);
      g.addColorStop(0, 'rgba(216,176,255,0.98)');
      g.addColorStop(0.45, 'rgba(150,84,214,0.98)');
      g.addColorStop(0.82, 'rgba(96,44,150,0.95)');
      g.addColorStop(1, 'rgba(60,24,98,0.85)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, 8.6, 0, TAU); ctx.fill();
      // 亮紫内环：一条明确的能量边
      ctx.strokeStyle = 'rgba(216,176,255,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, 6.2, 0, TAU); ctx.stroke();
      // 内芯：更亮的实心核
      ctx.fillStyle = '#e6d0ff';
      ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, TAU); ctx.fill();
      // 左上高光（光从左上来）+ 边缘一点冷紫
      ctx.fillStyle = 'rgba(255,255,255,0.70)';
      ctx.beginPath(); ctx.ellipse(cx - 2.2, cy - 2.6, 2.2, 1.5, -0.7, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(cx, cy, 8.2, Math.PI * 0.9, Math.PI * 1.55); ctx.stroke();
    }

    /* ============================================================
       ⑳+ 装饰贴花 6 张（3.1.1"再画一些东西"·**备用素材**）
       ------------------------------------------------------------
       它们不进任何玩法链路（不加对象、不改判定）：只由预览页"装饰贴花（备用）"
       那一栏渲染，供以后往 makeBridgeDecalTextures 那套贴花系统里挂。
       共同约定：透明底、横向为主（贴在地面上）、颜色只从既有色板取 ——
       石 #2a3346 / 苔 #3c5a4a / 水冷青 / 烛蜡暖米。
       ============================================================ */
    /** 碎石堆 24×12：四块石头，受光顶 + 落影 */
    function decalRubble(ctx, W, H) {
      var stones = [
        [4, 6, 5, 4, 0.4], [9, 4, 6, 5, 1.1], [15, 6, 5, 4, 2.2], [19, 8, 4, 3, 0.8]
      ];
      for (var i = 0; i < stones.length; i++) {
        var st = stones[i];
        ctx.save();
        ctx.translate(st[0], st[1]);
        ctx.rotate(st[4]);
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath(); ctx.ellipse(1, st[3] * 0.55, st[2], 1.6, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = i % 2 ? '#2f2a3c' : '#37324a';
        ctx.beginPath();
        ctx.moveTo(-st[2], 0); ctx.lineTo(-st[2] * 0.4, -st[3]);
        ctx.lineTo(st[2] * 0.5, -st[3] * 0.8); ctx.lineTo(st[2], 0);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(160,180,215,0.30)';
        ctx.beginPath();
        ctx.moveTo(-st[2] * 0.4, -st[3]); ctx.lineTo(st[2] * 0.5, -st[3] * 0.8);
        ctx.lineTo(st[2] * 0.1, -st[3] * 0.35); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    /** 苔藓斑 32×16：贴地的软边绿斑 + 几撮亮尖 */
    function decalMoss(ctx, W, H) {
      var blobs = [[8, 9, 7, 4], [15, 8, 8, 5], [23, 10, 6, 3], [12, 11, 10, 3]];
      for (var i = 0; i < blobs.length; i++) {
        var b = blobs[i];
        var g = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
        g.addColorStop(0, 'rgba(76,116,86,0.55)');
        g.addColorStop(0.7, 'rgba(60,96,74,0.30)');
        g.addColorStop(1, 'rgba(60,96,74,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(b[0], b[1], b[2], b[3], 0, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = 'rgba(150,204,150,0.34)';
      [[7, 7], [14, 6], [18, 8], [24, 9], [11, 9]].forEach(function (q) {
        ctx.fillRect(q[0], q[1], 1, 2);
      });
    }
    /** 水渍 40×12：一摊积水 + 天光倒影 + 湿边 */
    function decalPuddle(ctx, W, H) {
      ctx.save();
      ctx.translate(20, 7);
      ctx.scale(1, 0.32);
      var g = ctx.createRadialGradient(0, 0, 1, 0, 0, 19);
      g.addColorStop(0, 'rgba(26,44,70,0.62)');
      g.addColorStop(0.72, 'rgba(20,34,56,0.42)');
      g.addColorStop(1, 'rgba(16,28,48,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();
      // 倒影：一道冷色的高光（水面反射上方的冷光）
      var rg = ctx.createLinearGradient(-12, -8, 10, 8);
      rg.addColorStop(0, 'rgba(150,196,240,0)');
      rg.addColorStop(0.5, 'rgba(150,196,240,0.30)');
      rg.addColorStop(1, 'rgba(150,196,240,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.ellipse(-2, -4, 14, 8, -0.2, 0, TAU); ctx.fill();
      ctx.restore();
      // 湿边：一圈更深的轮廓（只有靠外的半圈）
      ctx.strokeStyle = 'rgba(148,184,220,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(20, 7, 18, 5.4, 0, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke();
    }
    /** 裂缝 48×10：一道贴地长裂 + 两条分叉 */
    function decalCrack(ctx, W, H) {
      function stroke(pts, dark, lw) {
        ctx.beginPath();
        for (var i = 0; i < pts.length; i++) {
          if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]); else ctx.lineTo(pts[i][0], pts[i][1]);
        }
        ctx.strokeStyle = dark;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      var main = [[2, 4], [12, 6], [20, 3], [30, 6], [40, 4], [46, 5]];
      stroke(main, 'rgba(4,3,8,0.80)', 3);
      stroke(main, 'rgba(120,140,180,0.16)', 1);
      stroke([[20, 4], [24, 9]], 'rgba(4,3,8,0.62)', 1.6);
      stroke([[30, 6], [34, 1.5]], 'rgba(4,3,8,0.62)', 1.4);
      // 受光边：裂缝的**受光侧**一条极淡的白（和背景的裂缝同一支笔）
      stroke([[2, 3], [12, 5], [20, 2], [30, 5], [40, 3]], 'rgba(220,230,255,0.10)', 1);
    }
    /** 蛛网 40×40：挂在地砖夹角里的蛛网（放射 + 三段弧） */
    function decalWeb(ctx, W, H) {
      var cx = 2, cy = 2;
      ctx.strokeStyle = 'rgba(196,214,238,0.13)';
      ctx.lineWidth = 0.9;
      var spokes = 5;
      for (var i = 0; i < spokes; i++) {
        var a = (Math.PI / 2) * (i / (spokes - 1));
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * 36, cy + Math.sin(a) * 36);
        ctx.stroke();
      }
      for (var r = 8; r <= 32; r += 8) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI / 2);
        ctx.stroke();
      }
      // 一点挂尘（蛛网不是干净的几何线）
      ctx.fillStyle = 'rgba(196,214,238,0.10)';
      ctx.fillRect(14, 10, 1, 1);
      ctx.fillRect(24, 18, 1, 1);
    }
    /** 烛泪 16×14：地上的一小摊凝蜡 + 两道流痕（暖米色，与蜡烛同族） */
    function decalWax(ctx, W, H) {
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.beginPath(); ctx.ellipse(8, 11, 6.5, 2.2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d8c49b';
      ctx.beginPath(); ctx.ellipse(8, 9.5, 6, 2.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f3e2b8';
      ctx.beginPath(); ctx.ellipse(7, 9, 4, 1.4, 0, 0, TAU); ctx.fill();
      // 两滴凝住的流痕
      ctx.fillStyle = '#e8d5a8';
      ctx.fillRect(5, 5, 2, 5);
      ctx.fillRect(10, 3, 1.6, 7);
      ctx.fillStyle = 'rgba(255,246,228,0.55)';
      ctx.fillRect(5, 5, 1, 4);
      // 一点暖反光（蜡烛旁边的蜡会被火光照亮）
      ctx.fillStyle = 'rgba(255,214,140,0.16)';
      ctx.beginPath(); ctx.ellipse(8, 10, 7, 1.6, 0, 0, TAU); ctx.fill();
    }

    return {
      ground: ground,
      platThin: platThin,
      platDeck: platDeck,
      pillar: pillar,
      coreOk: coreOk, coreHurt: coreHurt, coreCrit: coreCrit, coreBroken: coreBroken,
      coreBar: coreBar,
      shieldCalm: shield(0), shieldTight: shield(1), shieldHit: shield(2),
      warnRing: warnRing,
      warnCrackL: warnCrack(false), warnCrackR: warnCrack(true),
      gapL: gap(false), gapR: gap(true),
      abyss: abyss, fog: fog, fogBand: fogBand,
      pier: pier, landCrack: landCrack,
      plankOk: plankOk, plankLoose: plankLoose, plankFalling: plankFalling,
      rockfall: rockfall,
      slash: slash, spark: sparkPlain, sparkHit: sparkHit, portal: portal,
      projectile: projectile,
      // 装饰贴花（备用：只由预览页渲染，见 3.1.1 §6）
      decalRubble: decalRubble, decalMoss: decalMoss, decalPuddle: decalPuddle,
      decalCrack: decalCrack, decalWeb: decalWeb, decalWax: decalWax
    };
  })();

var BG = {
    /* 地平线 = **纹理底部 − 10px**（契约，见 applyRoomBackground 的摆放说明）。
       3.1.1 起不再是写死的 566，而是按纹理实际高度现算 —— 因为纹理高度现在随视口分档
       （1024×576 / 1280×720 / 1600×900），地平线必须跟着走，否则"底边贴 groundY"
       这条契约在非 1024 档上就错 24~80px（柱脚重新悬空）。
       竖塔没有地平线（满屏井壁，纵向钉屏幕）。 */
    hPad: 10,
    fam: {
      hall:  { name: '走廊' },
      grand: { name: '大殿' },
      calm:  { name: '静室' },
      tower: { name: '竖井', noHorizon: true }
    }
  };

  /** 地平线（纹理坐标）—— 唯一的定义处：底部往上 hPad 像素 */
function bgHorizon(size) { return (size && size.h ? size.h : 576) - BG.hPad; }

  /**
   * 背景纹理尺寸：**按视口分档**（3.1.1 背景清晰度返工）
   * ------------------------------------------------------------
   * 病根：原来固定 1024×576，而摆放时 1280×720 视口下要画到 1455×818（放大 1.42×）、
   * 1920 宽视口下 2268×1275（放大 2.22×）—— 线性过滤把砌石边、券石、线脚全糊成
   * 一片灰，作者原话"背景也是不太舒服，让这些高清一点就更好了（要看实际游戏中的表现）"。
   * 预览页看着清楚，是因为它 1:1 画 1024×576，没人放大它。
   *
   * 现在纹理按视口选一档，绘制端坐标仍按 1024×576 的设计坐标（bgDraw 里统一 scale），
   * 于是高分辨率那一档是**矢量重新光栅化**（razor sharp 的 1px 石缝），不是位图放大。
   *   视口宽 ≥ 1500 → 1600×900（1920 视口下 1.20×，原来 2.22×）
   *   视口宽 ≥ 1100 → 1280×720（1280 视口下 **1:1，完全不放大**）
   *   否则           → 1024×576（800×360 小窗：省内存，反正只放大 1.25×）
   *
   * ⚠️ 不乘 devicePixelRatio：预览页与引擎的 §8 逐像素比对必须同尺寸，
   *    测试台把画布锁在 1280×720，引擎此时必须选 1280×720。
   * ⚠️ 不传 scene（预览页）→ 1280×720，正好等于测试台视口。
   */
function bgSize(scene) {
    var vw = (scene && scene.scale && scene.scale.width) || 1280;
    var vh = (scene && scene.scale && scene.scale.height) || 720;
    // 档位要按"摆放公式实际需要的显示尺寸"选，而不是按视口宽：
    // 因为纵向那条 (groundY + 0.25H) / 地平线 经常才是更大的那一项
    //（1280×720 下它就要求 804px 的显示高度 → 显示宽度 1429，比视口 1280 还宽）。
    var groundY = vh - 96;
    var needH = groundY + vh * 0.25;
    var needW = Math.max(vw, needH * 16 / 9);
    if (vw >= 1700 && needW >= 1900) return { w: 1920, h: 1080 };   // 大屏：1.17×（原来 2.22×）
    if (needW >= 1400) return { w: 1600, h: 900 };                   // 1280/1440：0.90~1.01×
    if (needW >= 1100) return { w: 1280, h: 720 };
    return { w: 1024, h: 576 };
  }

var BG_TAU = Math.PI * 2;

var BG_STONE = [28, 36, 54];

var BG_STONE_LIT = [58, 72, 102];

var BG_WARM = [255, 176, 104];

var BG_COLD = [138, 188, 230];

var BG_FOG = [26, 40, 66];

var BG_IRON = [30, 34, 44];

  /** mulberry32：同一 seed 永远同一张图（背景必须确定性，才能与预览页逐像素一致） */
function bgRnd(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 位置哈希：给"按块"的稳定扰动用（整数哈希，跨浏览器一致） */
function bgHash(x, y, s) {
    var h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^
            Math.imul(((s | 0) + 0x9e37), 0x85ebca6b);
    h ^= h >>> 15;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }

function bgRGB(r, g, b, a) {
    return 'rgba(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ',' +
      (a == null ? 1 : a) + ')';
  }

  /** 底色：竖渐变 + 一层极淡的冷雾（"黑"里要有空气，不能是纯黑） */
function bgBaseWash(ctx, W, H) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#04060b');
    g.addColorStop(0.20, '#080d18');
    g.addColorStop(0.52, '#0c1322');
    g.addColorStop(0.82, '#070c16');
    g.addColorStop(1, '#03050a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    var haze = ctx.createRadialGradient(W * 0.5, H * 0.60, W * 0.04, W * 0.5, H * 0.60, W * 0.80);
    haze.addColorStop(0, 'rgba(44,64,102,0.13)');
    haze.addColorStop(0.55, 'rgba(28,42,72,0.07)');
    haze.addColorStop(1, 'rgba(8,12,22,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, W, H);
  }

  /** 竖向雾带（顶 a0 → 底 a1），用来把远平面"吃掉"或把画面底部压下去 */
function bgFogV(ctx, x, y, w, h, col, a0, a1) {
    if (h <= 0 || w <= 0) return;
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, bgRGB(col[0], col[1], col[2], a0));
    g.addColorStop(1, bgRGB(col[0], col[1], col[2], a1));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  /** 横向雾带（左 a0 → 右 a1） */
function bgFogH(ctx, x, y, w, h, col, a0, a1) {
    if (h <= 0 || w <= 0) return;
    var g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, bgRGB(col[0], col[1], col[2], a0));
    g.addColorStop(1, bgRGB(col[0], col[1], col[2], a1));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  /**
   * 一枚光源的光晕：椭圆径向（rx / ry 可不等 = 墙上光斑 / 地面一摊）。
   * 走 'lighter' 加法混合，叠在一起才是"光"，而不是"贴了一层半透明白"。
   */
function bgGlow(ctx, x, y, rx, ry, col, a, coreA) {
    if (rx <= 0 || ry <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, bgRGB(col[0], col[1], col[2], coreA == null ? a : coreA));
    g.addColorStop(0.18, bgRGB(col[0], col[1], col[2], a * 0.80));
    g.addColorStop(0.46, bgRGB(col[0], col[1], col[2], a * 0.34));
    g.addColorStop(0.74, bgRGB(col[0], col[1], col[2], a * 0.11));
    g.addColorStop(1, bgRGB(col[0], col[1], col[2], 0));
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  }

  /**
   * 从上方斜下的体积光：横向渐变（中间亮、两侧透明）× 26 层竖向切片。
   * 切片的宽度与位置逐层变化 → 边界柔到看不出形状（不用 filter blur，兼容性稳）。
   */
function bgShaft(ctx, x0, y0, x1, y1, w0, w1, col, a) {
    var n = 26;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < n; i++) {
      var t0 = i / n, t1 = (i + 1) / n;
      var ya = y0 + (y1 - y0) * t0, yb = y0 + (y1 - y0) * t1;
      var xa = x0 + (x1 - x0) * t0, xb = x0 + (x1 - x0) * t1;
      var wa = w0 + (w1 - w0) * t0, wb = w0 + (w1 - w0) * t1;
      // 沿长度衰减：顶端也淡出（不能是一条从画外硬切进来的白边）
      var aa = a * (1 - t0 * 0.82) * Math.min(1, 0.18 + t0 * 1.5);
      if (aa < 0.0015) continue;
      var g = ctx.createLinearGradient(xa - wa, 0, xa + wa, 0);
      g.addColorStop(0, bgRGB(col[0], col[1], col[2], 0));
      g.addColorStop(0.40, bgRGB(col[0], col[1], col[2], aa * 0.55));
      g.addColorStop(0.52, bgRGB(col[0], col[1], col[2], aa));
      g.addColorStop(0.66, bgRGB(col[0], col[1], col[2], aa * 0.5));
      g.addColorStop(1, bgRGB(col[0], col[1], col[2], 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(xa - wa, ya);
      ctx.lineTo(xa + wa, ya);
      ctx.lineTo(xb + wb, yb);
      ctx.lineTo(xb - wb, yb);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 砌石（ashlar 错缝）：把矩形铺满真的石块。
   * 每块 30~70 宽 × rowH 高，块间 1~2px 深灰缝；每块独立明度 ±6%；
   * 顶面 1px 受光亮边、底面 1px 暗边；少量凿痕（短线）与缺角（小三角）。
   * o: { seed,rowH,base,jit,cool,warm,jw,topA,botA,chipP,crackP,jointC }
   */
function bgAshlar(ctx, x, y, w, h, o) {
    o = o || {};
    var seed = o.seed || 3;
    var rowH = o.rowH || 24;
    var base = o.base || BG_STONE;
    var jit = o.jit == null ? 0.06 : o.jit;
    var cool = o.cool || 0;
    var warm = o.warm || 0;
    var jw = o.jw == null ? 1 : o.jw;
    var jointC = o.jointC || 'rgba(2,4,9,0.94)';
    var topA = o.topA == null ? 0.085 : o.topA;
    var botA = o.botA == null ? 0.30 : o.botA;
    var chipP = o.chipP == null ? 0.20 : o.chipP;
    var crackP = o.crackP == null ? 0.14 : o.crackP;
    var x0 = Math.round(x), y0 = Math.round(y);
    var x1 = Math.round(x + w), y1 = Math.round(y + h);
    if (x1 - x0 < 4 || y1 - y0 < 4) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    var rows = Math.ceil((y1 - y0) / rowH);
    var rustic = o.rustic || 0;      // >0：每隔 rustic 层做一道出挑腰线
    for (var r = 0; r < rows; r++) {
      var yy = y0 + r * rowH;
      var rh = Math.min(rowH, y1 - yy);
      if (rh <= 2) break;
      // 整行先铺灰缝色：块与块之间的 1~2px 就是它露出来的
      ctx.fillStyle = jointC;
      ctx.fillRect(x0, yy, x1 - x0, rh);
      // 腰线：整层比邻层出挑 1px → 一道受光 + 一道投影，墙就不再是"壁纸"
      if (rustic && r % rustic === 0) {
        ctx.fillStyle = 'rgba(196,214,246,0.10)';
        ctx.fillRect(x0, yy, x1 - x0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(x0, yy - 2, x1 - x0, 2);
      }
      // 每一层石料本身的色差（不同采石批次 / 不同受潮程度）：±8%
      var rowK = 1 + (bgHash(r, 17, seed) * 2 - 1) * 0.08;
      // 错缝：奇数行整体偏半块（再抖一点，免得每一行都从同一处起）
      var bx = x0 - ((r & 1) ? rowH * 1.7 + (bgHash(r, 5, seed) * 26 | 0) : 0);
      while (bx < x1) {
        var bw = 30 + (bgHash(bx, yy, seed + 91) * 41 | 0);
        var k = rowK * (1 + (bgHash(bx, yy, seed + 7) * 2 - 1) * jit);
        var rr = base[0] * k + cool + warm * 0.60;
        var gg = base[1] * k + cool * 1.20 + warm * 0.42;
        var bb = base[2] * k + cool * 1.70 + warm * 0.22;
        // 少量石块被烟熏黑 / 被水浸深：同一种石头也有"旧"和"更旧"
        var m = bgHash(bx, yy, seed + 31);
        if (m < 0.11) { rr *= 0.80; gg *= 0.82; bb *= 0.87; }
        else if (m > 0.93) { rr *= 1.10; gg *= 1.08; bb *= 1.05; }
        ctx.fillStyle = bgRGB(rr, gg, bb);
        ctx.fillRect(bx + jw, yy + jw, bw - jw * 2, rh - jw * 2);
        // 顶面受光（1px）+ 底面暗边（1px）：石头有厚度
        ctx.fillStyle = bgRGB(176 - cool * 2, 196 - cool, 232,
          0.045 + topA * bgHash(bx, yy, seed + 3) * 0.85);
        ctx.fillRect(bx + jw, yy + jw, bw - jw * 2, 1);
        ctx.fillStyle = 'rgba(0,0,0,' + (botA * (0.62 + bgHash(bx, yy, seed + 4) * 0.6)).toFixed(3) + ')';
        ctx.fillRect(bx + jw, yy + rh - jw - 1, bw - jw * 2, 1);
        // 凿痕：一道短斜线 + 一两个麻点（细碎的"石感"就靠这个）
        if (bgHash(bx, yy, seed + 11) < chipP) {
          var hx = bx + 4 + bgHash(bx, yy, seed + 12) * (bw - 12);
          var hy = yy + 4 + bgHash(bx, yy, seed + 13) * (rh - 10);
          ctx.strokeStyle = 'rgba(0,0,0,0.24)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(hx + 3, hy + 2);
          ctx.lineTo(hx + 5, hy + 1);
          ctx.stroke();
          ctx.fillStyle = 'rgba(0,0,0,0.20)';
          ctx.fillRect(hx + 1, hy - 2, 1, 1);
        }
        // 缺角：把方角啃掉一个小三角（老墙才有的不规则）
        if (bgHash(bx, yy, seed + 21) < 0.13) {
          var left = bgHash(bx, yy, seed + 22) < 0.5;
          var cxx = left ? bx + jw : bx + bw - jw;
          var dir = left ? 1 : -1;
          ctx.fillStyle = jointC;
          ctx.beginPath();
          ctx.moveTo(cxx, yy + jw);
          ctx.lineTo(cxx + dir * 6, yy + jw);
          ctx.lineTo(cxx, yy + jw + 6);
          ctx.closePath();
          ctx.fill();
        }
        // 裂纹：偶尔一块石头裂开（短，不跨块，否则读作"画了条线"）
        if (bgHash(bx, yy, seed + 41) < crackP * 0.5) {
          var qx = bx + 6 + bgHash(bx, yy, seed + 42) * (bw - 14);
          var qy = yy + 3;
          ctx.strokeStyle = 'rgba(0,0,0,0.30)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(qx, qy);
          ctx.lineTo(qx + 2, qy + 5);
          ctx.lineTo(qx - 1, qy + 10);
          ctx.stroke();
        }
        bx += bw;
      }
    }
    ctx.restore();
  }

  /** 一条长裂缝：抖动折线 + 一侧 1px 微亮（"裂开"而不是"画了条线"） */
function bgCrack(ctx, x, y, len, seed, aDark, aLight) {
    var rnd = bgRnd(seed);
    var n = 7 + (rnd() * 5 | 0);
    var px = x, py = y;
    var ang = Math.PI * 0.5 + (rnd() - 0.5) * 0.5;
    ctx.save();
    ctx.lineCap = 'round';
    var pts = [[px, py]];
    for (var i = 0; i < n; i++) {
      ang += (rnd() - 0.5) * 0.55;
      px += Math.cos(ang) * len / n;
      py += Math.sin(ang) * len / n;
      pts.push([px, py]);
    }
    ctx.strokeStyle = 'rgba(0,0,0,' + (aDark == null ? 0.55 : aDark) + ')';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180,200,235,' + (aLight == null ? 0.07 : aLight) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + 1, pts[0][1]);
    for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0] + 1, pts[k][1]);
    ctx.stroke();
    // 岔口
    if (pts.length > 4) {
      var b = pts[3 + (rnd() * 2 | 0)];
      ctx.strokeStyle = 'rgba(0,0,0,' + ((aDark == null ? 0.55 : aDark) * 0.7) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(b[0], b[1]);
      ctx.lineTo(b[0] + 5 + rnd() * 7, b[1] + 9 + rnd() * 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 潮痕 / 烟熏：几道竖向的软暗条纹（墙不再是一张平贴图） */
function bgDamp(ctx, x, y, w, h, seed, n) {
    var rnd = bgRnd(seed);
    ctx.save();
    for (var i = 0; i < n; i++) {
      var sx = x + rnd() * w;
      var sw = 6 + rnd() * 26;
      var sy = y + rnd() * h * 0.5;
      var sh = h * (0.35 + rnd() * 0.6);
      var g = ctx.createLinearGradient(0, sy, 0, sy + sh);
      g.addColorStop(0, 'rgba(3,5,9,0)');
      g.addColorStop(0.35, 'rgba(3,5,9,' + (0.05 + rnd() * 0.10) + ')');
      g.addColorStop(1, 'rgba(3,5,9,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx, sy, sw, sh);
    }
    ctx.restore();
  }

  /** 两侧圆心相对中线的偏移 c 与半径 R（rise 为起拱线到拱尖的高度） */
function bgArchArc(halfW, rise) {
    var c = (rise * rise - halfW * halfW) / (2 * halfW);
    return { c: c, R: halfW + c };
  }

  /** 尖拱内轮廓路径：从 bottom 沿两侧直腿上到起拱线，过两条弧，回到底 */
function bgArchPath(ctx, cx, springY, halfW, rise, bottom) {
    var a = bgArchArc(halfW, rise);
    var thL = Math.atan2(-rise, -a.c);
    var thR = Math.atan2(-rise, a.c);
    ctx.beginPath();
    ctx.moveTo(cx - halfW, bottom);
    ctx.lineTo(cx - halfW, springY);
    ctx.arc(cx + a.c, springY, a.R, -Math.PI, thL, false);
    ctx.arc(cx - a.c, springY, a.R, thR, 0, false);
    ctx.lineTo(cx + halfW, bottom);
    ctx.closePath();
    return a;
  }

  /** 一块券石：两条径向切线之间、半径 R..R+t 的梯形 */
function bgVous(ctx, cxc, cyc, R, t, a0, a1, fill, hiA, jointA) {
    var n0x = cxc + Math.cos(a0) * R, n0y = cyc + Math.sin(a0) * R;
    var n1x = cxc + Math.cos(a1) * R, n1y = cyc + Math.sin(a1) * R;
    var o1x = cxc + Math.cos(a1) * (R + t), o1y = cyc + Math.sin(a1) * (R + t);
    var o0x = cxc + Math.cos(a0) * (R + t), o0y = cyc + Math.sin(a0) * (R + t);
    ctx.beginPath();
    ctx.moveTo(n0x, n0y);
    ctx.lineTo(n1x, n1y);
    ctx.lineTo(o1x, o1y);
    ctx.lineTo(o0x, o0y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    // 外缘（背拱）1px 受光
    ctx.strokeStyle = 'rgba(186,204,238,' + hiA + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(o0x, o0y);
    ctx.lineTo(o1x, o1y);
    ctx.stroke();
    // 券石之间的径向灰缝
    ctx.strokeStyle = 'rgba(0,0,0,' + jointA + ')';
    ctx.beginPath();
    ctx.moveTo(n0x, n0y);
    ctx.lineTo(o0x, o0y);
    ctx.stroke();
  }

  /**
   * 券石环 + 拱心石 + 拱肩线脚。
   * o: { base, t, step, seed, hi }
   */
function bgArchRing(ctx, cx, springY, halfW, rise, t, o) {
    o = o || {};
    var a = bgArchArc(halfW, rise);
    var thL = Math.atan2(-rise, -a.c);
    var thR = Math.atan2(-rise, a.c);
    var step = o.step || 23;
    var nL = Math.max(4, Math.round(a.R * (Math.PI + thL) / step));
    var nR = Math.max(4, Math.round(a.R * (0 - thR) / step));
    var base = o.base || [44, 55, 78];
    var seed = o.seed || 71;
    var hi = o.hi == null ? 0.10 : o.hi;
    var i, t0, t1, k;
    // 先给券石环在墙上的投影（外缘向外 12px 的软暗带）：拱才"厚"得起来
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.26)';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(cx + a.c, springY, a.R + t + 1, -Math.PI, thL, false);
    ctx.arc(cx - a.c, springY, a.R + t + 1, thR, 0, false);
    ctx.stroke();
    ctx.restore();
    for (i = 0; i < nL; i++) {
      t0 = -Math.PI + (thL + Math.PI) * (i / nL);
      t1 = -Math.PI + (thL + Math.PI) * ((i + 1) / nL);
      k = 1 + (bgHash(i, 3, seed) * 2 - 1) * 0.09;
      bgVous(ctx, cx + a.c, springY, a.R, t, t0, t1,
        bgRGB(base[0] * k, base[1] * k, base[2] * k), hi, 0.52);
    }
    for (i = 0; i < nR; i++) {
      t0 = thR + (0 - thR) * (i / nR);
      t1 = thR + (0 - thR) * ((i + 1) / nR);
      k = 1 + (bgHash(i, 9, seed) * 2 - 1) * 0.09;
      bgVous(ctx, cx - a.c, springY, a.R, t, t0, t1,
        bgRGB(base[0] * k, base[1] * k, base[2] * k), hi, 0.52);
    }
    // 拱心石：横跨两弧的拱尖，比券面略微出挑（+3）
    var dL = (Math.PI + thL) / nL * 0.85;
    var dR = (0 - thR) / nR * 0.85;
    var aiL = thL - dL, aiR = thR + dR;
    var pts = [
      [cx + a.c + Math.cos(aiL) * a.R, springY + Math.sin(aiL) * a.R],
      [cx + Math.cos(thL) * a.R, springY + Math.sin(thL) * a.R],
      [cx - a.c + Math.cos(aiR) * a.R, springY + Math.sin(aiR) * a.R],
      [cx - a.c + Math.cos(aiR) * (a.R + t + 3), springY + Math.sin(aiR) * (a.R + t + 3)],
      [cx + Math.cos(thL) * (a.R + t + 3), springY + Math.sin(thL) * (a.R + t + 3)],
      [cx + a.c + Math.cos(aiL) * (a.R + t + 3), springY + Math.sin(aiL) * (a.R + t + 3)]
    ];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = bgRGB(base[0] * 1.16, base[1] * 1.16, base[2] * 1.14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // 拱心石上的一点凿刻（十字/竖槽）
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.moveTo(cx, springY - rise + 4);
    ctx.lineTo(cx, springY - rise + t - 3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(200,214,240,0.10)';
    ctx.beginPath();
    ctx.moveTo(cx + 1, springY - rise + 4);
    ctx.lineTo(cx + 1, springY - rise + t - 3);
    ctx.stroke();
    // 背拱外侧一道线脚（滴水线）：让拱"凸出来"而不是贴在墙上
    ctx.strokeStyle = 'rgba(210,224,250,0.055)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx + a.c, springY, a.R + t + 5, -Math.PI, thL, false);
    ctx.arc(cx - a.c, springY, a.R + t + 5, thR, 0, false);
    ctx.stroke();
  }

  /**
   * 拱口内景：纵深底色 + 远处的下一层空间 + 底部雾 + 券腹（reveal）暗进深 + 铁栅。
   * o: { far, grille, glowCol, glowA }
   * 注意：券石环要在本函数之后画 —— 券腹的描边有一半落在墙面上，会被券石盖住。
   */
function bgArchRecess(ctx, cx, springY, halfW, rise, G, o) {
    o = o || {};
    var top = springY - rise;
    bgArchPath(ctx, cx, springY, halfW, rise, G);
    var g = ctx.createLinearGradient(0, top, 0, G);
    g.addColorStop(0, '#1b2740');
    g.addColorStop(0.22, '#111b2d');
    g.addColorStop(0.55, '#0a1120');
    g.addColorStop(1, '#04070d');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    bgArchPath(ctx, cx, springY, halfW, rise, G);
    ctx.clip();
    // 远处的下一层石墙：砌块更小、更蓝、更淡（"近大远小"的尺度差）
    if (o.farWall !== false) {
      bgAshlar(ctx, cx - halfW, top, halfW * 2, G - top, {
        seed: o.seed || 37, rowH: 14, base: [27, 35, 52], cool: 5, jw: 1,
        topA: 0.06, botA: 0.30, chipP: 0.12, crackP: 0.06
      });
      // 空气透视：顶端还看得出"那边有空间"，往下沉进暗里（但不至于变成一块黑板）
      bgFogV(ctx, cx - halfW, top, halfW * 2, rise * 1.2, BG_FOG, 0.22, 0.08);
      bgFogV(ctx, cx - halfW, top, halfW * 2, G - top, [3, 4, 9], 0.03, 0.52);
      // 一点远处的灯（"那边还有路"，纵深感靠它，不靠一条硬邦邦的地面线）
      if (o.farLight) {
        var flx = cx + o.farLight, fly = G - 74;
        bgGlow(ctx, flx, fly, 52, 40, [255, 190, 130], 0.12, 0.08);
        ctx.fillStyle = 'rgba(255,226,180,0.45)';
        ctx.fillRect(flx - 1, fly - 2, 2, 3);
        bgGlow(ctx, flx, G - 62, 70, 12, [255, 190, 130], 0.06, 0.035);
      }
    }
    // 远处的下一层空间：更小的尖拱 + 两根柱影（空气透视：更蓝、更淡）
    var fx = cx;
    var fTop = springY - rise * 0.62;
    ctx.fillStyle = 'rgba(38,54,84,0.55)';
    ctx.fillRect(fx - halfW * 0.72, fTop, 13, G - fTop);
    ctx.fillRect(fx + halfW * 0.72 - 13, fTop, 13, G - fTop);
    ctx.strokeStyle = 'rgba(96,124,172,0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx - halfW * 0.58, G - 30);
    ctx.lineTo(fx - halfW * 0.58, fTop + 44);
    ctx.arc(fx, fTop + 44, halfW * 0.58, Math.PI, 0, false);
    ctx.lineTo(fx + halfW * 0.58, G - 30);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(84,110,156,0.20)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx - halfW * 0.34, G - 30);
    ctx.lineTo(fx - halfW * 0.34, fTop + 86);
    ctx.arc(fx, fTop + 86, halfW * 0.34, Math.PI, 0, false);
    ctx.lineTo(fx + halfW * 0.34, G - 30);
    ctx.stroke();
    // 拱腹里的一线天光：从拱尖往下洇开（让"深"读得出来，不是一块黑）
    bgGlow(ctx, cx, top + rise * 0.22, halfW * 0.8, rise * 0.6, BG_COLD, 0.05, 0.028);
    // 极淡的一点远处微光（不是光源，只是"那边有空间"）
    if (o.glowA) {
      bgGlow(ctx, cx, springY - rise * 0.2, halfW * 0.9, rise * 0.75,
        o.glowCol || BG_COLD, o.glowA, o.glowA * 0.5);
    }
    // 陈设：只在中间两跨各放一件（四跨一模一样才是"壁纸"的根源）
    if (o.prop === 'rubble') {
      var rp = [[-52, 9], [-38, 6], [-26, 8], [-13, 5], [4, 7], [18, 4], [34, 6], [48, 3]];
      for (var i2 = 0; i2 < rp.length; i2++) {
        var px2 = cx + rp[i2][0], pr = rp[i2][1];
        ctx.fillStyle = 'rgba(26,33,48,0.95)';
        ctx.beginPath();
        ctx.ellipse(px2, G - pr * 0.5, pr, pr * 0.6, 0, 0, BG_TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(160,180,214,0.07)';
        ctx.beginPath();
        ctx.ellipse(px2, G - pr * 0.8, pr * 0.7, pr * 0.3, 0, Math.PI, 0);
        ctx.fill();
      }
    } else if (o.prop === 'tomb') {
      // 石棺：低矮、暗（"这间房很久以前是墓室"）
      var tw = 128, th = 38, tx = cx - tw / 2, ty = G - th;
      ctx.fillStyle = 'rgba(20,26,38,0.96)';
      ctx.fillRect(tx, ty + 10, tw, th - 10);
      ctx.fillStyle = 'rgba(38,46,62,0.98)';
      ctx.fillRect(tx - 6, ty, tw + 12, 10);
      ctx.fillStyle = 'rgba(170,190,224,0.09)';
      ctx.fillRect(tx - 6, ty, tw + 12, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(tx - 6, ty + 9, tw + 12, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(tx - 6, G - 2, tw + 12, 2);
      // 棺侧的一条浮雕
      ctx.strokeStyle = 'rgba(150,170,206,0.07)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 14.5, ty + 16.5, tw - 29, th - 24);
    }
    // 底部：空气雾把脚下吃掉（玩家活动带不能有高对比）
    bgFogV(ctx, cx - halfW - 6, G - 170, halfW * 2 + 12, 170, BG_FOG, 0, 0.55);
    // 铁栅（暗壁龛里的栅栏）：暗铁 + 极轻的冷光棱线
    if (o.grille) {
      var gx0 = cx - halfW + 16, gx1 = cx + halfW - 16;
      var n = 7;
      ctx.fillStyle = 'rgba(20,26,36,0.92)';
      for (var i = 0; i < n; i++) {
        var bx = gx0 + (gx1 - gx0) * (i / (n - 1));
        ctx.fillRect(Math.round(bx) - 1, springY - rise * 0.22, 3, G - springY + rise * 0.22);
        ctx.fillStyle = 'rgba(126,158,196,0.10)';
        ctx.fillRect(Math.round(bx) - 1, springY - rise * 0.22, 1, G - springY + rise * 0.22);
        ctx.fillStyle = 'rgba(20,26,36,0.92)';
      }
      for (var k = 0; k < 3; k++) {
        var ry = springY + (G - springY) * (0.25 + k * 0.28);
        ctx.fillStyle = 'rgba(22,27,38,0.95)';
        ctx.fillRect(gx0 - 4, Math.round(ry), gx1 - gx0 + 8, 3);
        ctx.fillStyle = 'rgba(140,170,205,0.08)';
        ctx.fillRect(gx0 - 4, Math.round(ry), gx1 - gx0 + 8, 1);
        // 铆钉
        for (var b = 0; b < 6; b++) {
          ctx.fillStyle = 'rgba(80,92,116,0.28)';
          ctx.fillRect(Math.round(gx0 + (gx1 - gx0) * b / 5), Math.round(ry) + 1, 1, 1);
        }
      }
    }
    ctx.restore();
    // 券腹（reveal）：开口内侧沿内缘的一条暗进深 + 受光的棱线。
    // 先裁到开口内，再用很粗的路径描边 —— 只留下内侧那一半 = 12px 的拱腹。
    ctx.save();
    bgArchPath(ctx, cx, springY, halfW, rise, G);
    ctx.clip();
    bgArchPath(ctx, cx, springY, halfW, rise, G);
    ctx.strokeStyle = 'rgba(2,3,7,0.50)';
    ctx.lineWidth = 26;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(2,3,7,0.28)';
    ctx.lineWidth = 12;
    ctx.stroke();
    // 内缘棱线（拱腹与券石的交界，受一点环境光）
    ctx.strokeStyle = 'rgba(196,216,246,0.15)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

function bgPier(ctx, cx, springY, bottom, w, o) {
    o = o || {};
    var seed = o.seed || 11;
    var base = o.base || [32, 40, 60];
    var x0 = Math.round(cx - w / 2);
    var x1 = x0 + w;
    var shaftW = Math.max(10, Math.round(w * 0.66));
    var sx0 = x0 + Math.round((w - shaftW) / 2);
    var shTop = springY - 26;
    var shBot = bottom - 26;
    // ① 接触影：柱子把墙面压暗一圈（不画阴影，柱子会像贴上去的）
    var sg = ctx.createLinearGradient(x0 - 30, 0, x1 + 30, 0);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(0.26, 'rgba(0,0,0,0.30)');
    sg.addColorStop(0.5, 'rgba(0,0,0,0.42)');
    sg.addColorStop(0.74, 'rgba(0,0,0,0.30)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(x0 - 30, springY, w + 60, bottom - springY);
    // ② 柱础：三级
    function slab(sx, sy, sw, sh, k) {
      ctx.fillStyle = bgRGB(base[0] * k, base[1] * k, base[2] * k);
      ctx.fillRect(Math.round(sx), Math.round(sy), Math.round(sw), Math.round(sh));
      ctx.fillStyle = 'rgba(184,202,236,0.11)';
      ctx.fillRect(Math.round(sx), Math.round(sy), Math.round(sw), 1);
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(Math.round(sx), Math.round(sy + sh - 1), Math.round(sw), 1);
    }
    slab(x0 - 10, bottom - 14, w + 20, 14, 0.82);
    slab(x0 - 6, bottom - 21, w + 12, 8, 1.00);
    slab(x0 - 2, bottom - 26, w + 4, 6, 1.16);
    // ③ 柱身：横向渐变（两侧暗、偏左受光）+ 竖向凹槽 + 石鼓横缝
    var g = ctx.createLinearGradient(sx0, 0, sx0 + shaftW, 0);
    g.addColorStop(0, bgRGB(base[0] * 0.50, base[1] * 0.52, base[2] * 0.58));
    g.addColorStop(0.16, bgRGB(base[0] * 0.98, base[1] * 0.98, base[2] * 1.00));
    g.addColorStop(0.40, bgRGB(base[0] * 1.26, base[1] * 1.25, base[2] * 1.24));
    g.addColorStop(0.66, bgRGB(base[0] * 1.00, base[1] * 0.99, base[2] * 1.00));
    g.addColorStop(1, bgRGB(base[0] * 0.40, base[1] * 0.42, base[2] * 0.50));
    ctx.fillStyle = g;
    ctx.fillRect(sx0, shTop, shaftW, shBot - shTop);
    var nf = o.flutes || 5;
    var fw = shaftW / nf;
    for (var i = 0; i < nf; i++) {
      var fx = Math.round(sx0 + i * fw);
      // 凹槽：一条暗缝 + 一条受光棱（两者相隔 1px → 读作半圆凹槽）
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(fx, shTop, 1, shBot - shTop);
      ctx.fillStyle = 'rgba(196,214,244,0.055)';
      ctx.fillRect(fx + 1, shTop, 1, shBot - shTop);
      ctx.fillStyle = 'rgba(0,0,0,0.09)';
      ctx.fillRect(fx + Math.max(2, Math.round(fw * 0.36)), shTop,
        Math.max(1, Math.round(fw * 0.3)), shBot - shTop);
    }
    // 石鼓横缝（柱子是一段段垒起来的）
    var drums = [0.22, 0.52, 0.80];
    for (var d = 0; d < drums.length; d++) {
      var dy = Math.round(shTop + (shBot - shTop) * drums[d]);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(sx0, dy, shaftW, 1);
      ctx.fillStyle = 'rgba(190,208,240,0.06)';
      ctx.fillRect(sx0, dy + 1, shaftW, 1);
    }
    // ④ 柱头：颈 + 钟形 + 顶板（拱从这里起）
    slab(x0 - 2, springY - 25, w + 4, 7, 0.94);
    ctx.beginPath();
    ctx.moveTo(x0 + 4, springY - 12);
    ctx.lineTo(x1 - 4, springY - 12);
    ctx.lineTo(x1 + 1, springY - 19);
    ctx.lineTo(x0 - 1, springY - 19);
    ctx.closePath();
    ctx.fillStyle = bgRGB(base[0] * 1.10, base[1] * 1.10, base[2] * 1.10);
    ctx.fill();
    ctx.fillStyle = 'rgba(196,212,244,0.09)';
    ctx.fillRect(x0 - 1, springY - 19, w + 2, 1);
    slab(x0 - 8, springY - 12, w + 16, 7, 1.22);
    // 顶板下的暗缝（柱头"压"在柱身上）
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    ctx.fillRect(x0 - 8, springY - 5, w + 16, 2);
    // ⑤ 开口内缘：棱线受光 + 内侧一条暗影（说明开口比墙面更靠里）
    ctx.fillStyle = 'rgba(180,200,235,0.10)';
    ctx.fillRect(x1 - 2, springY, 1, bottom - springY);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(x1 - 1, springY, 1, bottom - springY);
  }

  /** 束柱（大殿）：主柱 + 两侧小柱，合在一起的柱身，收到石鼓与铁箍 */
function bgCluster(ctx, cx, bottom, o) {
    o = o || {};
    var seed = o.seed || 23;
    var base = o.base || [30, 38, 57];
    var mainW = o.mainW || 46;
    var sideW = o.sideW || 17;
    var gap = 3;
    var total = mainW + (sideW + gap) * 2;
    var top = o.top == null ? 0 : o.top;
    var x0 = Math.round(cx - total / 2);
    // 底座
    function slab(sx, sy, sw, sh, k) {
      ctx.fillStyle = bgRGB(base[0] * k, base[1] * k, base[2] * k);
      ctx.fillRect(Math.round(sx), Math.round(sy), Math.round(sw), Math.round(sh));
      ctx.fillStyle = 'rgba(190,206,240,0.10)';
      ctx.fillRect(Math.round(sx), Math.round(sy), Math.round(sw), 1);
      ctx.fillStyle = 'rgba(0,0,0,0.40)';
      ctx.fillRect(Math.round(sx), Math.round(sy + sh - 1), Math.round(sw), 1);
    }
    slab(x0 - 12, bottom - 16, total + 24, 16, 0.78);
    slab(x0 - 6, bottom - 24, total + 12, 9, 0.96);
    slab(x0 - 2, bottom - 30, total + 4, 7, 1.14);
    // 三根柱身
    function shaft(sx, sw, k0) {
      var g = ctx.createLinearGradient(sx, 0, sx + sw, 0);
      g.addColorStop(0, bgRGB(base[0] * 0.44 * k0, base[1] * 0.46 * k0, base[2] * 0.54 * k0));
      g.addColorStop(0.22, bgRGB(base[0] * 0.96 * k0, base[1] * 0.96 * k0, base[2] * 1.00 * k0));
      g.addColorStop(0.48, bgRGB(base[0] * 1.24 * k0, base[1] * 1.22 * k0, base[2] * 1.22 * k0));
      g.addColorStop(1, bgRGB(base[0] * 0.36 * k0, base[1] * 0.38 * k0, base[2] * 0.46 * k0));
      ctx.fillStyle = g;
      ctx.fillRect(Math.round(sx), top, Math.round(sw), bottom - 30 - top);
      // 3 条凹槽
      for (var i = 0; i < 3; i++) {
        var fx = Math.round(sx + sw * (i + 0.5) / 3);
        ctx.fillStyle = 'rgba(0,0,0,0.30)';
        ctx.fillRect(fx - 1, top, 1, bottom - 30 - top);
        ctx.fillStyle = 'rgba(196,214,244,0.05)';
        ctx.fillRect(fx, top, 1, bottom - 30 - top);
      }
      // 石鼓缝
      for (var d = 0; d < 4; d++) {
        var dy = Math.round(top + (bottom - 30 - top) * (0.2 + d * 0.19));
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(Math.round(sx), dy, Math.round(sw), 1);
        ctx.fillStyle = 'rgba(190,208,240,0.05)';
        ctx.fillRect(Math.round(sx), dy + 1, Math.round(sw), 1);
      }
    }
    shaft(x0, sideW, 0.86);
    shaft(x0 + sideW + gap, mainW, 1.0);
    shaft(x0 + sideW + gap + mainW + gap, sideW, 0.78);
    // 铁箍：把三根柱捆在一起（横向 1 道深铁 + 一点冷光）
    var straps = o.straps || [0.30, 0.64];
    for (var s = 0; s < straps.length; s++) {
      var sy = Math.round(top + (bottom - 40 - top) * straps[s]);
      ctx.fillStyle = 'rgba(18,21,28,0.92)';
      ctx.fillRect(x0 - 4, sy, total + 8, 9);
      ctx.fillStyle = 'rgba(150,176,212,0.10)';
      ctx.fillRect(x0 - 4, sy, total + 8, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x0 - 4, sy + 8, total + 8, 1);
      for (var b = 0; b < 4; b++) {
        ctx.fillStyle = 'rgba(120,134,158,0.32)';
        ctx.fillRect(Math.round(x0 - 2 + (total + 4) * b / 3), sy + 4, 2, 2);
      }
    }
  }

  /** 横梁：受光顶面 + 底面阴影 + 铁箍，架在檐口下 */
function bgBeam(ctx, W, y, h, o) {
    o = o || {};
    // 梁下阴影（先画，压在拱上）
    var sh = ctx.createLinearGradient(0, y + h, 0, y + h + 84);
    sh.addColorStop(0, 'rgba(0,0,0,0.58)');
    sh.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(0, y + h, W, 84);
    // 梁体（深木 + 石压顶）
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#2b211d');
    g.addColorStop(0.35, '#221a18');
    g.addColorStop(1, '#120e0e');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, h);
    ctx.fillStyle = 'rgba(255,196,140,0.10)';
    ctx.fillRect(0, y, W, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, y + h - 2, W, 2);
    // 木纹 + 铁箍 + 每个开间的托石
    for (var i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, y + 3 + i * 4, W, 1);
    }
    for (var s = 0; s < 5; s++) {
      var sx = 118 + s * 208;
      ctx.fillStyle = 'rgba(16,18,24,0.95)';
      ctx.fillRect(sx - 5, y - 1, 10, h + 2);
      ctx.fillStyle = 'rgba(150,176,212,0.08)';
      ctx.fillRect(sx - 5, y - 1, 1, h + 2);
      // 托石（梁在墙上的支点）
      ctx.fillStyle = 'rgba(36,44,62,0.95)';
      ctx.fillRect(sx - 12, y + h, 24, 12);
      ctx.fillStyle = 'rgba(190,208,240,0.09)';
      ctx.fillRect(sx - 12, y + h, 24, 1);
    }
  }

  /** 垂链：环环相扣的竖向链 + 末端铁环 */
function bgChain(ctx, x, y0, y1, o) {
    o = o || {};
    var a = o.a == null ? 0.85 : o.a;
    var linkH = o.link || 5;
    var linkW = o.w || 3;
    var warm = o.warm || 0;
    ctx.save();
    ctx.lineWidth = 1.2;
    for (var y = y0; y < y1; y += linkH) {
      var flip = ((y - y0) / linkH) % 2 < 1;
      ctx.strokeStyle = bgRGB(BG_IRON[0] + warm * 40, BG_IRON[1] + warm * 26, BG_IRON[2] + warm * 12, a);
      ctx.beginPath();
      if (flip) {
        ctx.ellipse(x, y + linkH / 2, linkW, linkH * 0.52, 0, 0, BG_TAU);
      } else {
        ctx.ellipse(x, y + linkH / 2, linkW * 0.55, linkH * 0.52, 0, 0, BG_TAU);
      }
      ctx.stroke();
      // 环上一点受光（否则铁链在暗背景里看不见）
      ctx.fillStyle = 'rgba(170,192,224,' + (a * 0.16) + ')';
      ctx.fillRect(x - linkW, y + 1, 1, 1);
    }
    if (o.ring) {
      ctx.strokeStyle = bgRGB(40, 46, 60, a);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y1 + 5, 6, 0, BG_TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(170,192,224,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y1 + 5, 6, Math.PI * 0.9, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 火苗：外焰 + 内焰 + 一小圈加色光晕 */
function bgFlame(ctx, x, y, s) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createRadialGradient(x, y - 5 * s, 0, x, y - 5 * s, 30 * s);
    g.addColorStop(0, 'rgba(255,182,110,0.34)');
    g.addColorStop(0.45, 'rgba(255,142,66,0.14)');
    g.addColorStop(1, 'rgba(255,120,50,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y - 5 * s, 30 * s, 0, BG_TAU);
    ctx.fill();
    ctx.restore();
  }

  /**
   * 壁火把：铁托架 + 火苗 + 三层光晕 + 被照亮的一段墙 + 地面湿石反光。
   * 光必须能解释"这里为什么亮"：墙上的光斑是竖向拉长的，地面那摊是压扁的椭圆。
   */
function bgTorch(ctx, x, y, G, o) {
    o = o || {};
    var s = o.s || 1;
    var col = o.col || BG_WARM;
    var aa = o.a == null ? 1 : o.a;
    // ① 墙面被照亮（大而淡）+ 火把近处（小而亮）+ 火心的一点高光
    bgGlow(ctx, x, y - 26 * s, 156 * s, 236 * s, col, 0.095 * aa, 0.055 * aa);
    bgGlow(ctx, x, y - 10 * s, 68 * s, 96 * s, col, 0.16 * aa, 0.10 * aa);
    bgGlow(ctx, x + 1 * s, y - 8 * s, 26 * s, 32 * s, [255, 226, 180], 0.30 * aa, 0.34 * aa);
    // 墙脚被火把带亮的一小条（光要有落点，不能只在半空里）
    bgGlow(ctx, x, G - 40, 210 * s, 90 * s, col, 0.045 * aa, 0.028 * aa);
    // ② 铁托架：一块壁板 + 一根斜臂 + 一个承盘
    ctx.fillStyle = 'rgba(20,17,16,0.95)';
    ctx.fillRect(x - 5 * s, y - 6 * s, 10 * s, 20 * s);
    ctx.fillStyle = 'rgba(150,170,200,0.10)';
    ctx.fillRect(x - 5 * s, y - 6 * s, 1, 20 * s);
    ctx.strokeStyle = 'rgba(26,22,20,0.98)';
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(x, y + 8 * s);
    ctx.quadraticCurveTo(x + 9 * s, y + 6 * s, x + 6 * s, y - 2 * s);
    ctx.stroke();
    ctx.fillStyle = 'rgba(34,28,24,0.98)';
    ctx.beginPath();
    ctx.moveTo(x - 7 * s, y - 2 * s);
    ctx.lineTo(x + 8 * s, y - 2 * s);
    ctx.lineTo(x + 5 * s, y + 5 * s);
    ctx.lineTo(x - 4 * s, y + 5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(210,160,110,0.16)';
    ctx.fillRect(x - 7 * s, y - 2 * s, 15 * s, 1);
    // ③ 火苗
    bgFlame(ctx, x + 1 * s, y - 3 * s, s);
    ctx.beginPath();
    ctx.moveTo(x + 1 * s, y - 24 * s);
    ctx.quadraticCurveTo(x + 8 * s, y - 11 * s, x + 4 * s, y - 1 * s);
    ctx.quadraticCurveTo(x + 1 * s, y + 3 * s, x - 2.6 * s, y - 1 * s);
    ctx.quadraticCurveTo(x - 6 * s, y - 11 * s, x + 1 * s, y - 24 * s);
    ctx.fillStyle = 'rgba(255,140,66,0.70)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 1 * s, y - 15 * s);
    ctx.quadraticCurveTo(x + 4 * s, y - 7 * s, x + 2 * s, y - 1 * s);
    ctx.quadraticCurveTo(x + 1 * s, y + 1 * s, x - 0.6 * s, y - 1 * s);
    ctx.quadraticCurveTo(x - 2.4 * s, y - 7 * s, x + 1 * s, y - 15 * s);
    ctx.fillStyle = 'rgba(255,228,176,0.88)';
    ctx.fill();
    // ④ 火星（静态小点：游戏里的动态火星由粒子负责）
    ctx.fillStyle = 'rgba(255,176,104,0.55)';
    ctx.fillRect(x + 5 * s, y - 30 * s, 1, 1);
    ctx.fillRect(x - 3 * s, y - 36 * s, 1, 1);
    ctx.fillRect(x + 2 * s, y - 42 * s, 1, 1);
    // ⑤ 地面湿石反光：只在暖光下面出现，压扁的椭圆 + 一条受光的石沿
    bgGlow(ctx, x, G - 4, 150 * s, 24 * s, col, 0.10 * aa, 0.08 * aa);
    ctx.fillStyle = 'rgba(255,196,140,' + (0.20 * aa) + ')';
    ctx.fillRect(x - 34 * s, G - 1, 30 * s, 1);
    ctx.fillRect(x + 6 * s, G - 1, 22 * s, 1);
  }

  /** 壁烛台：铁托 + 两支蜡烛 + 墙上一小片暖光（大殿侧墙用，比火把安静） */
function bgSconce(ctx, x, y, G, o) {
    o = o || {};
    var s = o.s || 1;
    var col = BG_WARM;
    bgGlow(ctx, x, y - 14 * s, 112 * s, 168 * s, col, 0.075, 0.045);
    bgGlow(ctx, x, y - 10 * s, 46 * s, 60 * s, col, 0.11, 0.07);
    // 铁托：一块壁板 + 两只小盘
    ctx.fillStyle = 'rgba(20,18,17,0.95)';
    ctx.fillRect(x - 4 * s, y - 4 * s, 8 * s, 16 * s);
    ctx.fillStyle = 'rgba(150,170,200,0.10)';
    ctx.fillRect(x - 4 * s, y - 4 * s, 1, 16 * s);
    ctx.fillStyle = 'rgba(34,28,24,0.98)';
    ctx.fillRect(x - 13 * s, y + 4 * s, 26 * s, 3 * s);
    ctx.fillStyle = 'rgba(210,160,110,0.16)';
    ctx.fillRect(x - 13 * s, y + 4 * s, 26 * s, 1);
    bgCandle(ctx, x - 8 * s, y + 4 * s, 13 * s, 0.85 * s);
    bgCandle(ctx, x + 8 * s, y + 4 * s, 17 * s, 0.95 * s);
    bgGlow(ctx, x, G - 4, 86 * s, 18 * s, col, 0.06, 0.04);
  }

  /** 铁环吊灯：链 + 铁环 + 一圈蜡烛，落到画外的一点暖光 */
function bgChandelier(ctx, x, topY, ringY, G, o) {
    o = o || {};
    var s = o.s || 1;
    var rx = 56 * s, ry = 15 * s;
    bgChain(ctx, x, topY, ringY - ry, { a: 0.7, link: 5 * s, w: 2.6 * s, warm: 0.4 });
    // 吊灯在墙上的整体暖光
    bgGlow(ctx, x, ringY + 20 * s, 150 * s, 190 * s, BG_WARM, 0.05, 0.03);
    // 铁环
    ctx.strokeStyle = 'rgba(26,29,38,0.95)';
    ctx.lineWidth = 4.4 * s;
    ctx.beginPath();
    ctx.ellipse(x, ringY, rx, ry, 0, 0, BG_TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,184,220,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, ringY, rx, ry, 0, Math.PI * 0.92, Math.PI * 2.02);
    ctx.stroke();
    // 辐条 + 蜡烛
    var n = o.n || 6;
    for (var i = 0; i < n; i++) {
      var a = -Math.PI * 0.88 + (Math.PI * 1.76) * (i / (n - 1));
      var cxx = x + Math.cos(a) * rx * 0.94;
      var cyy = ringY + Math.sin(a) * ry * 0.94;
      ctx.strokeStyle = 'rgba(30,33,42,0.9)';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(x, ringY + 4 * s);
      ctx.lineTo(cxx, cyy);
      ctx.stroke();
      // 蜡烛：蜡身 + 火苗
      ctx.fillStyle = 'rgba(214,204,186,0.62)';
      ctx.fillRect(cxx - 1.1 * s, cyy - 8 * s, 2.2 * s, 8 * s);
      bgGlow(ctx, cxx, cyy - 11 * s, 12 * s, 12 * s, BG_WARM, 0.20, 0.16);
      ctx.fillStyle = 'rgba(255,232,190,0.92)';
      ctx.beginPath();
      ctx.ellipse(cxx, cyy - 11 * s, 1.1 * s, 2.4 * s, 0, 0, BG_TAU);
      ctx.fill();
    }
    // 中央吊坠
    ctx.fillStyle = 'rgba(28,30,38,0.95)';
    ctx.beginPath();
    ctx.moveTo(x - 4 * s, ringY + 6 * s);
    ctx.lineTo(x + 4 * s, ringY + 6 * s);
    ctx.lineTo(x, ringY + 18 * s);
    ctx.closePath();
    ctx.fill();
  }

  /** 垂幔：上宽下窄 + 燕尾 + 一根杆 + 徽记（徽记只用线，不用亮色块） */
function bgBanner(ctx, x, y, w, h, o) {
    o = o || {};
    var col = o.col || [48, 26, 36];
    var trim = o.trim || [255, 214, 140];
    var emblem = o.emblem || 0;
    // 杆
    ctx.fillStyle = 'rgba(32,30,32,0.95)';
    ctx.fillRect(x - 7, y - 3, w + 14, 4);
    ctx.fillStyle = 'rgba(170,192,224,0.12)';
    ctx.fillRect(x - 7, y - 3, w + 14, 1);
    ctx.fillStyle = 'rgba(48,44,44,0.95)';
    ctx.beginPath();
    ctx.arc(x - 8, y - 1, 2.6, 0, BG_TAU);
    ctx.arc(x + w + 8, y - 1, 2.6, 0, BG_TAU);
    ctx.fill();
    // 布：上宽，下半截收窄，底部两个燕尾
    var notch = w * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - 1, y + h * 0.86);
    ctx.lineTo(x + w - notch, y + h * 0.82);
    ctx.lineTo(x + w * 0.5, y + h);
    ctx.lineTo(x + notch, y + h * 0.82);
    ctx.lineTo(x + 1, y + h * 0.86);
    ctx.closePath();
    var g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, bgRGB(col[0] * 0.8, col[1] * 0.8, col[2] * 0.8));
    g.addColorStop(0.45, bgRGB(col[0] * 1.14, col[1] * 1.14, col[2] * 1.10));
    g.addColorStop(1, bgRGB(col[0] * 0.72, col[1] * 0.72, col[2] * 0.78));
    ctx.fillStyle = g;
    ctx.fill();
    // 竖向褶（幔子有重量）
    for (var i = 1; i < 5; i++) {
      var fx = x + w * i / 5;
      ctx.fillStyle = i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(255,222,190,0.045)';
      ctx.fillRect(Math.round(fx), y + 2, 1, h * 0.8);
    }
    // 金线边
    ctx.strokeStyle = bgRGB(trim[0], trim[1], trim[2], 0.24);
    ctx.lineWidth = 1;
    ctx.stroke();
    // 徽记：圆 + 交叠的三角（层主的记号）
    var ecx = x + w / 2, ecy = y + h * 0.40, er = Math.min(w, h) * 0.20;
    ctx.strokeStyle = bgRGB(trim[0], trim[1], trim[2], 0.20);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(ecx, ecy, er, 0, BG_TAU);
    ctx.stroke();
    if (emblem === 1) {
      // 王冠：三个尖
      ctx.beginPath();
      ctx.moveTo(ecx - er * 0.6, ecy + er * 0.35);
      ctx.lineTo(ecx - er * 0.6, ecy - er * 0.35);
      ctx.lineTo(ecx - er * 0.2, ecy + er * 0.05);
      ctx.lineTo(ecx, ecy - er * 0.5);
      ctx.lineTo(ecx + er * 0.2, ecy + er * 0.05);
      ctx.lineTo(ecx + er * 0.6, ecy - er * 0.35);
      ctx.lineTo(ecx + er * 0.6, ecy + er * 0.35);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(ecx, ecy - er * 0.62);
      ctx.lineTo(ecx + er * 0.55, ecy + er * 0.42);
      ctx.lineTo(ecx - er * 0.55, ecy + er * 0.42);
      ctx.closePath();
      ctx.stroke();
    }
  }

  /** 踢脚线：墙脚一条深色石带 + 顶面 1px 受光 + 一点点湿（地面在纹理外，被地砖接管） */
function bgSkirting(ctx, W, G, o) {
    o = o || {};
    var h = o.h || 16;
    var col = o.col || [24, 30, 44];
    ctx.fillStyle = bgRGB(col[0], col[1], col[2]);
    ctx.fillRect(0, G - h, W, h);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, G - h + 2, W, h - 2);
    var g = ctx.createLinearGradient(0, G - h, 0, G);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(0, G - h, W, h);
    ctx.fillStyle = 'rgba(186,204,238,0.10)';
    ctx.fillRect(0, G - h, W, 1);
    ctx.fillStyle = 'rgba(186,204,238,0.05)';
    ctx.fillRect(0, G - h + 3, W, 1);
    // 石缝
    for (var x = 34; x < W; x += 68) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x, G - h, 1, h);
      ctx.fillStyle = 'rgba(186,204,238,0.04)';
      ctx.fillRect(x + 1, G - h, 1, h);
    }
    // 墙面与踢脚线之间的接触阴影（否则踢脚线像贴纸）
    bgFogV(ctx, 0, G - h - 22, W, 22, [0, 0, 0], 0, 0.30);
  }

  /** 三级祭坛台阶（低对比：只交代"这间房更庄重"） */
function bgSteps(ctx, cx, G, o) {
    o = o || {};
    var wds = o.wds || [280, 224, 170];
    var hts = o.hts || [12, 10, 8];
    var y = G;
    for (var i = 0; i < wds.length; i++) {
      var w = wds[i], h = hts[i];
      var x = cx - w / 2;
      var k = 0.78 + i * 0.10;
      // 踏面
      ctx.fillStyle = bgRGB(34 * k, 42 * k, 60 * k);
      ctx.fillRect(Math.round(x), Math.round(y - h), Math.round(w), Math.round(h));
      // 踏面前沿受光（1px，暖金只在最上一级的一小段）
      ctx.fillStyle = 'rgba(196,214,244,0.11)';
      ctx.fillRect(Math.round(x), Math.round(y - h), Math.round(w), 1);
      if (i === wds.length - 1) {
        ctx.fillStyle = 'rgba(255,206,150,0.10)';
        ctx.fillRect(Math.round(x + w * 0.10), Math.round(y - h), Math.round(w * 0.80), 1);
      }
      // 踢面压暗
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.fillRect(Math.round(x), Math.round(y - h + 2), Math.round(w), Math.round(h - 2));
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(Math.round(x), Math.round(y - 2), Math.round(w), 2);
      // 台阶上的石缝
      for (var sx = x + 46; sx < x + w - 20; sx += 62) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(Math.round(sx), Math.round(y - h + 1), 1, Math.round(h - 1));
      }
      y -= h;
    }
    // 台阶左侧的接触阴影
    var sg = ctx.createLinearGradient(cx - wds[0] / 2 - 26, 0, cx - wds[0] / 2, 0);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(1, 'rgba(0,0,0,0.30)');
    ctx.fillStyle = sg;
    ctx.fillRect(cx - wds[0] / 2 - 26, G - 40, 26, 40);
  }

  /**
   * 拱窗（静室右侧那扇冷月光的窗）：石框 + 券石 + 窗台 + 铅条 + 玻璃的冷光。
   * o: { glow } 玻璃的亮度
   */
function bgArchWindow(ctx, cx, springY, bottom, halfW, rise, o) {
    o = o || {};
    var top = springY - rise;
    // 窗洞：玻璃（深蓝，带一点月亮的冷光）
    bgArchPath(ctx, cx, springY, halfW, rise, bottom);
    var g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, '#16233a');
    g.addColorStop(0.45, '#0f1a2c');
    g.addColorStop(1, '#0a1220');
    ctx.fillStyle = g;
    ctx.fill();
    // 月亮：一团极淡的冷光（不画具体月亮，避免变成贴图）
    bgGlow(ctx, cx - halfW * 0.25, top + rise * 0.5, halfW * 0.8, rise * 0.9, BG_COLD, 0.10, 0.07);
    // 铅条：2 竖 + 3 横
    ctx.strokeStyle = 'rgba(6,9,16,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, top + 8);
    ctx.lineTo(cx, bottom);
    ctx.stroke();
    for (var k = 1; k < 4; k++) {
      var yy = top + (bottom - top) * (k / 4);
      ctx.beginPath();
      ctx.moveTo(cx - halfW, yy);
      ctx.lineTo(cx + halfW, yy);
      ctx.stroke();
    }
    // 玻璃的一块受光（左上角）
    ctx.save();
    bgArchPath(ctx, cx, springY, halfW, rise, bottom);
    ctx.clip();
    var gl = ctx.createLinearGradient(cx - halfW, top, cx + halfW, top + rise);
    gl.addColorStop(0, 'rgba(170,206,246,0.10)');
    gl.addColorStop(0.45, 'rgba(120,168,214,0.03)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(cx - halfW, top, halfW * 2, bottom - top);
    ctx.restore();
    // 石框：一圈券石 + 窗台
    bgArchRing(ctx, cx, springY, halfW + 1, rise + 1, 13,
      { base: [40, 50, 70], seed: 611, step: 19, hi: 0.09 });
    // 窗台
    ctx.fillStyle = 'rgba(40,48,68,0.98)';
    ctx.fillRect(cx - halfW - 14, bottom, halfW * 2 + 28, 8);
    ctx.fillStyle = 'rgba(190,208,240,0.10)';
    ctx.fillRect(cx - halfW - 14, bottom, halfW * 2 + 28, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(cx - halfW - 14, bottom + 6, halfW * 2 + 28, 2);
    // 窗台下的接触阴影
    bgFogV(ctx, cx - halfW - 14, bottom + 8, halfW * 2 + 28, 26, [0, 0, 0], 0.32, 0);
  }

  /** 玫瑰窗：石环 + 八瓣花格 + 暗红与金的玻璃，逆光（大殿唯一的高亮焦散源） */
function bgRoseWindow(ctx, cx, cy, r) {
    var t = 22;
    // 逆光光晕：先铺在墙上（暖红，极淡，但确实是画面里最暖的一块）
    bgGlow(ctx, cx, cy, r * 2.3, r * 2.3, [255, 150, 96], 0.095, 0.055);
    bgGlow(ctx, cx, cy, r * 1.25, r * 1.25, [255, 176, 120], 0.07, 0.06);
    // 玻璃底
    var g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#4a2118');
    g.addColorStop(0.42, '#341420');
    g.addColorStop(0.78, '#1e0e18');
    g.addColorStop(1, '#120a12');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, BG_TAU);
    ctx.fill();
    // 八瓣：交错的红 / 金玻璃
    for (var i = 0; i < 8; i++) {
      var a0 = (i / 8) * BG_TAU - 0.10;
      var a1 = a0 + BG_TAU / 8 * 0.80;
      var rr = r * 0.90;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rr, a0, a1, false);
      ctx.closePath();
      var warm = (i % 3 === 0);
      ctx.fillStyle = warm ? 'rgba(150, 96, 40, 0.42)' : 'rgba(96, 30, 34, 0.40)';
      ctx.fill();
      // 玻璃的受光：靠近花心更亮
      var cg = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r * 0.9);
      cg.addColorStop(0, 'rgba(255,206,150,0.13)');
      cg.addColorStop(0.55, 'rgba(255,150,100,0.03)');
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cg;
      ctx.fill();
    }
    // 花格：8 根石辐 + 外圈的小圆
    ctx.strokeStyle = 'rgba(64,58,60,0.92)';
    ctx.lineWidth = 3;
    for (var s = 0; s < 8; s++) {
      var ang = (s / 8) * BG_TAU + 0.04;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r * 0.18, cy + Math.sin(ang) * r * 0.18);
      ctx.lineTo(cx + Math.cos(ang) * r * 0.92, cy + Math.sin(ang) * r * 0.92);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(72,64,62,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.56, 0, BG_TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.22, 0, BG_TAU);
    ctx.stroke();
    // 花心
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.12, 0, BG_TAU);
    ctx.fillStyle = 'rgba(255,196,120,0.32)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,70,64,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 石环：径向分块的券石（一整圈）
    var n = 18;
    for (var v = 0; v < n; v++) {
      var b0 = (v / n) * BG_TAU, b1 = ((v + 1) / n) * BG_TAU;
      var k = 1 + (bgHash(v, 5, 909) * 2 - 1) * 0.08;
      ctx.beginPath();
      ctx.arc(cx, cy, r, b0, b1, false);
      ctx.arc(cx, cy, r + t, b1, b0, true);
      ctx.closePath();
      ctx.fillStyle = bgRGB(52 * k, 60 * k, 80 * k);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(b0) * r, cy + Math.sin(b0) * r);
      ctx.lineTo(cx + Math.cos(b0) * (r + t), cy + Math.sin(b0) * (r + t));
      ctx.stroke();
      // 外缘受光
      ctx.strokeStyle = 'rgba(190,206,240,0.07)';
      ctx.beginPath();
      ctx.arc(cx, cy, r + t, b0, b1, false);
      ctx.stroke();
    }
    // 内缘一圈被玻璃照亮的暖棱线
    ctx.strokeStyle = 'rgba(255,180,120,0.20)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1, 0, BG_TAU);
    ctx.stroke();
    // 外圈线脚
    ctx.strokeStyle = 'rgba(200,216,246,0.05)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r + t + 4, 0, BG_TAU);
    ctx.stroke();
  }

  /** 壁龛（带石台）：壁龛内的暗 + 一小片暖光池 */
function bgNiche(ctx, cx, springY, sillY, halfW, rise, o) {
    o = o || {};
    bgArchPath(ctx, cx, springY, halfW, rise, sillY);
    var g = ctx.createLinearGradient(0, springY - rise, 0, sillY);
    g.addColorStop(0, '#121a29');
    g.addColorStop(0.55, '#0a0f1a');
    g.addColorStop(1, '#070a12');
    ctx.fillStyle = g;
    ctx.fill();
    // 龛底的石台
    ctx.fillStyle = 'rgba(38,44,60,0.98)';
    ctx.fillRect(cx - halfW - 8, sillY, halfW * 2 + 16, 9);
    ctx.fillStyle = 'rgba(196,212,244,0.11)';
    ctx.fillRect(cx - halfW - 8, sillY, halfW * 2 + 16, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(cx - halfW - 8, sillY + 7, halfW * 2 + 16, 2);
    // 龛腹的暗进深
    ctx.save();
    bgArchPath(ctx, cx, springY, halfW, rise, sillY);
    ctx.strokeStyle = 'rgba(2,3,7,0.55)';
    ctx.lineWidth = 13;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,176,216,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    // 券石
    bgArchRing(ctx, cx, springY, halfW + 1, rise + 1, 12,
      { base: [44, 52, 70], seed: o.seed || 733, step: 17, hi: 0.10 });
  }

  /** 一支蜡烛（蜡身 + 火苗 + 一点光晕）；返回火焰位置供光照使用 */
function bgCandle(ctx, x, y, h, s) {
    s = s || 1;
    ctx.fillStyle = 'rgba(206,198,182,0.72)';
    ctx.fillRect(x - 1.2 * s, y - h, 2.4 * s, h);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x - 1.2 * s, y - h, 1, h);
    ctx.fillStyle = 'rgba(120,110,98,0.6)';
    ctx.fillRect(x - 2.2 * s, y - 1.5 * s, 4.4 * s, 1.5 * s);
    bgGlow(ctx, x, y - h - 4 * s, 16 * s, 18 * s, BG_WARM, 0.22, 0.18);
    ctx.fillStyle = 'rgba(255,236,198,0.95)';
    ctx.beginPath();
    ctx.ellipse(x, y - h - 4 * s, 1.1 * s, 2.6 * s, 0, 0, BG_TAU);
    ctx.fill();
  }

  /** 陶罐（静室的静物，低对比：只有上沿一圈受光） */
function bgPot(ctx, x, G, r, h, o) {
    o = o || {};
    var col = o.col || [38, 34, 34];
    ctx.beginPath();
    ctx.moveTo(x - r * 0.58, G);
    ctx.quadraticCurveTo(x - r * 1.05, G - h * 0.55, x - r * 0.62, G - h * 0.86);
    ctx.quadraticCurveTo(x - r * 0.3, G - h, x - r * 0.36, G - h);
    ctx.lineTo(x + r * 0.36, G - h);
    ctx.quadraticCurveTo(x + r * 0.3, G - h, x + r * 0.62, G - h * 0.86);
    ctx.quadraticCurveTo(x + r * 1.05, G - h * 0.55, x + r * 0.58, G);
    ctx.closePath();
    var g = ctx.createLinearGradient(x - r, 0, x + r, 0);
    g.addColorStop(0, bgRGB(col[0] * 0.6, col[1] * 0.6, col[2] * 0.6));
    g.addColorStop(0.34, bgRGB(col[0] * 1.18, col[1] * 1.12, col[2] * 1.08));
    g.addColorStop(0.62, bgRGB(col[0] * 0.9, col[1] * 0.86, col[2] * 0.84));
    g.addColorStop(1, bgRGB(col[0] * 0.5, col[1] * 0.5, col[2] * 0.52));
    ctx.fillStyle = g;
    ctx.fill();
    // 罐口
    ctx.fillStyle = 'rgba(58,50,46,0.95)';
    ctx.beginPath();
    ctx.ellipse(x, G - h, r * 0.38, r * 0.14, 0, 0, BG_TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210,220,240,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, G - h, r * 0.38, r * 0.14, 0, Math.PI, 0);
    ctx.stroke();
    // 罐腹的一道受光
    ctx.strokeStyle = 'rgba(220,206,190,0.07)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.30, G - h * 0.70);
    ctx.quadraticCurveTo(x - r * 0.55, G - h * 0.42, x - r * 0.30, G - h * 0.14);
    ctx.stroke();
    // 落地接触影
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(x, G - 1, r * 0.95, 3, 0, 0, BG_TAU);
    ctx.fill();
  }

  /** 木架 + 几本书（静物）：横板 + 托架 + 高低错落 / 偶尔斜靠的书脊 */
function bgShelf(ctx, x, y, w, o) {
    o = o || {};
    var bookSeed = o.seed || 512;
    var rnd = bgRnd(bookSeed);
    // 托架
    ctx.fillStyle = 'rgba(30,24,22,0.95)';
    ctx.fillRect(x + 6, y + 6, 6, 12);
    ctx.fillRect(x + w - 12, y + 6, 6, 12);
    // 书
    var cols = [[58, 42, 42], [42, 54, 46], [46, 44, 64], [64, 50, 40], [38, 46, 58], [54, 38, 50]];
    var bx = x + 4;
    while (bx < x + w - 10) {
      var bw = 5 + (rnd() * 5 | 0);
      var bh = 17 + (rnd() * 14 | 0);
      var ci = rnd() * cols.length | 0;
      var c = cols[ci];
      var lean = rnd() < 0.18;
      ctx.save();
      if (lean) {
        ctx.translate(bx + bw / 2, y);
        ctx.rotate(0.16 + rnd() * 0.10);
        ctx.translate(-bw / 2, 0);
        ctx.fillStyle = bgRGB(c[0], c[1], c[2]);
        ctx.fillRect(0, -bh, bw, bh);
        ctx.fillStyle = 'rgba(226,218,196,0.16)';
        ctx.fillRect(0, -bh, bw, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(bw - 1, -bh, 1, bh);
        ctx.restore();
      } else {
        ctx.fillStyle = bgRGB(c[0], c[1], c[2]);
        ctx.fillRect(Math.round(bx), Math.round(y - bh), bw, bh);
        // 书脊上的两三条烫金线 / 书页受光
        ctx.fillStyle = 'rgba(226,218,196,0.20)';
        ctx.fillRect(Math.round(bx), Math.round(y - bh), 1, bh);
        ctx.fillStyle = 'rgba(255,214,150,0.16)';
        ctx.fillRect(Math.round(bx) + 1, Math.round(y - bh + 4), bw - 2, 1);
        ctx.fillRect(Math.round(bx) + 1, Math.round(y - 5), bw - 2, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(Math.round(bx) + bw - 1, Math.round(y - bh), 1, bh);
        ctx.restore();
      }
      bx += bw + 1;
      if (rnd() < 0.24) bx += 5;
    }
    // 横板
    ctx.fillStyle = 'rgba(42,32,26,0.98)';
    ctx.fillRect(x, y, w, 7);
    ctx.fillStyle = 'rgba(255,206,150,0.12)';
    ctx.fillRect(x, y, w, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.50)';
    ctx.fillRect(x, y + 6, w, 2);
  }

  /** 地毯：低对比的梯形 + 一圈边饰 + 中央纹样（读作"有人住"，但不抢焦点） */
function bgRug(ctx, cx, G, w, h, o) {
    o = o || {};
    var col = o.col || [36, 40, 52];
    var y = G - h;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.42, y);
    ctx.lineTo(cx + w * 0.42, y);
    ctx.lineTo(cx + w * 0.5, G);
    ctx.lineTo(cx - w * 0.5, G);
    ctx.closePath();
    var rg = ctx.createLinearGradient(0, y, 0, G);
    rg.addColorStop(0, bgRGB(col[0] * 1.10, col[1] * 1.08, col[2] * 1.04));
    rg.addColorStop(1, bgRGB(col[0] * 0.78, col[1] * 0.78, col[2] * 0.86));
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.clip();
    // 边饰（两道，暖灰）
    ctx.strokeStyle = 'rgba(146, 116, 88, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.40, y + 4);
    ctx.lineTo(cx + w * 0.40, y + 4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(146, 116, 88, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.45, y + 8);
    ctx.lineTo(cx + w * 0.45, y + 8);
    ctx.stroke();
    // 中央纹样：菱形 + 四角的短线
    ctx.strokeStyle = 'rgba(170, 146, 112, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, y + 12);
    ctx.lineTo(cx + w * 0.12, y + h * 0.55);
    ctx.lineTo(cx, G - 4);
    ctx.lineTo(cx - w * 0.12, y + h * 0.55);
    ctx.closePath();
    ctx.stroke();
    for (var i = -3; i <= 3; i++) {
      if (!i) continue;
      ctx.beginPath();
      ctx.moveTo(cx + i * w * 0.055, y + 13);
      ctx.lineTo(cx + i * w * 0.062, G - 5);
      ctx.stroke();
    }
    // 磨损：中间被踩得发灰
    var wz = ctx.createRadialGradient(cx, G - 6, 8, cx, G - 6, w * 0.5);
    wz.addColorStop(0, 'rgba(120,118,110,0.10)');
    wz.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wz;
    ctx.fillRect(cx - w * 0.5, y, w, h);
    ctx.restore();
    // 地毯边缘的接触影
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(cx - w * 0.5, G - 1, w, 1);
  }

  /** 木门（入口）：石券框 + 铁钉木门 + 门缝里漏出的冷青 */
function bgDoor(ctx, cx, springY, bottom, halfW, rise, o) {
    o = o || {};
    var top = springY - rise;
    // 门洞里的光（门缝 + 门槛）
    bgArchPath(ctx, cx, springY, halfW, rise, bottom);
    var lg = ctx.createLinearGradient(0, top, 0, bottom);
    lg.addColorStop(0, 'rgba(120, 210, 235, 0.22)');
    lg.addColorStop(0.5, 'rgba(80, 170, 205, 0.10)');
    lg.addColorStop(1, 'rgba(60, 140, 180, 0.05)');
    ctx.fillStyle = lg;
    ctx.fill();
    // 门扇：两扇，中间一道缝
    var dw = halfW * 0.80, dh = bottom - (springY - rise * 0.35);
    var dx = cx - dw, dy = springY - rise * 0.35;
    ctx.fillStyle = 'rgba(26,22,20,0.98)';
    ctx.fillRect(dx, dy, dw * 2, dh);
    // 板缝
    for (var i = 1; i < 4; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(Math.round(dx + dw * 2 * i / 4), dy, 2, dh);
      ctx.fillStyle = 'rgba(200,170,130,0.05)';
      ctx.fillRect(Math.round(dx + dw * 2 * i / 4) + 2, dy, 1, dh);
    }
    // 中缝 + 漏光
    ctx.fillStyle = 'rgba(2,3,6,0.9)';
    ctx.fillRect(cx - 2, dy, 4, dh);
    ctx.fillStyle = 'rgba(140, 225, 245, 0.30)';
    ctx.fillRect(cx - 1, dy + 4, 2, dh - 8);
    bgGlow(ctx, cx, springY - rise * 0.4, 26, 90, BG_COLD, 0.12, 0.08);
    // 铁箍 + 铆钉
    ctx.fillStyle = 'rgba(16,18,22,0.95)';
    ctx.fillRect(dx, dy + dh * 0.18, dw * 2, 5);
    ctx.fillRect(dx, dy + dh * 0.62, dw * 2, 5);
    for (var b = 0; b < 8; b++) {
      ctx.fillStyle = 'rgba(120,132,150,0.30)';
      ctx.fillRect(Math.round(dx + 6 + (dw * 2 - 12) * b / 7), dy + dh * 0.18 + 2, 2, 2);
      ctx.fillRect(Math.round(dx + 6 + (dw * 2 - 12) * b / 7), dy + dh * 0.62 + 2, 2, 2);
    }
    // 门环
    ctx.strokeStyle = 'rgba(74,70,62,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx - halfW * 0.42, dy + dh * 0.42, 5, 0, BG_TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + halfW * 0.42, dy + dh * 0.42, 5, 0, BG_TAU);
    ctx.stroke();
    // 门框：券石 + 两侧壁柱石
    bgArchRing(ctx, cx, springY, halfW + 2, rise + 2, 16,
      { base: [46, 56, 76], seed: o.seed || 828, step: 20, hi: 0.11 });
    // 门槛
    ctx.fillStyle = 'rgba(40,46,60,0.98)';
    ctx.fillRect(cx - halfW - 12, bottom - 4, halfW * 2 + 24, 6);
    ctx.fillStyle = 'rgba(180,220,240,0.16)';
    ctx.fillRect(cx - halfW - 12, bottom - 4, halfW * 2 + 24, 1);
    // 门槛前的一摊冷光
    bgGlow(ctx, cx, bottom + 1, halfW * 1.8, 20, BG_COLD, 0.10, 0.07);
  }

function bgNearArch(ctx, W, H, o) {
    o = o || {};
    var G = H - 10;
    var yIn = o.yIn == null ? 140 : o.yIn;      // 拱腹（内缘）在画面正中处的 y
    var yOut = o.yOut == null ? 300 : o.yOut;    // 拱腹（内缘）在左右边缘处的 y
    var t = o.t || 78;                            // 拱肩厚度
    var pw = o.pierW || 92;                       // 两侧巨柱宽
    var cx = W / 2;
    var d = Math.max(30, yOut - yIn);
    var rin = (d * d + cx * cx) / (2 * d);        // 过 (0, yOut) 与 (cx, yIn) 的圆
    var cy = yIn + rin;
    function nearStone(x, y, w, h, seed, dark) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = dark ? 'rgba(4,6,10,0.96)' : 'rgba(5,7,12,0.93)';
      ctx.fillRect(x, y, w, h);
      bgAshlar(ctx, x, y, w, h, {
        seed: seed, rowH: 34, base: dark ? [14, 18, 26] : [19, 24, 34], cool: 1,
        jit: 0.05, topA: 0.075, botA: 0.42, chipP: 0.13, crackP: 0.07,
        jointC: 'rgba(1,2,4,0.98)'
      });
      bgFogV(ctx, x, y, w, h, [2, 3, 6], 0.30, 0.52);
      ctx.restore();
    }
    // ① 两侧巨柱（近黑；内缘留一条冷棱光）
    nearStone(0, 0, pw, G, 6101, false);
    nearStone(W - pw, 0, pw, G, 6103, false);
    // 柱头：一道出挑的线脚（与拱肩带接上）
    ctx.fillStyle = 'rgba(11,14,21,0.96)';
    ctx.fillRect(0, yOut - 30, pw + 12, 8);
    ctx.fillRect(W - pw - 12, yOut - 30, pw + 12, 8);
    ctx.fillStyle = 'rgba(150,180,220,0.10)';
    ctx.fillRect(0, yOut - 30, pw + 12, 1);
    ctx.fillRect(W - pw - 12, yOut - 30, pw + 12, 1);
    // ② 拱肩带（只在上角）
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, G);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(cx, cy, rin + t, Math.PI, 0, false);
    ctx.arc(cx, cy, rin, 0, Math.PI, true);
    ctx.closePath();
    ctx.save();
    ctx.clip();
    nearStone(cx - rin - t, 0, (rin + t) * 2, yOut + 40, 6107, true);
    ctx.restore();
    // 内缘：先压 2px 半透明暗边（虚焦），再给 1px 冷棱光
    ctx.strokeStyle = 'rgba(1,2,4,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, rin - 1.5, Math.PI, 0, false);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(162,192,232,0.17)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rin, Math.PI, 0, false);
    ctx.stroke();
    ctx.restore();
    // ③ 巨柱内缘：一条冷棱光 + 一条近黑暗边（让"框"有厚度）
    ctx.fillStyle = 'rgba(1,2,4,0.55)';
    ctx.fillRect(pw - 3, 0, 3, G);
    ctx.fillRect(W - pw, 0, 3, G);
    ctx.fillStyle = 'rgba(162,192,232,0.14)';
    ctx.fillRect(pw, 0, 1, G);
    ctx.fillRect(W - pw - 1, 0, 1, G);
    // 柱面上的极淡暖反光（火把打在近景柱子内侧的一线）
    var warmEdge = ctx.createLinearGradient(pw, 0, pw + 26, 0);
    warmEdge.addColorStop(0, 'rgba(255,180,110,0.055)');
    warmEdge.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = warmEdge;
    ctx.fillRect(pw, yOut - 120, 26, 220);
    var warmEdge2 = ctx.createLinearGradient(W - pw, 0, W - pw - 26, 0);
    warmEdge2.addColorStop(0, 'rgba(255,180,110,0.055)');
    warmEdge2.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = warmEdge2;
    ctx.fillRect(W - pw - 26, yOut - 120, 26, 220);
  }

  /** 蛛网：拱顶角落里几根丝 + 两道弧（极低 alpha，读作"这地方很久没人来"） */
function bgCobweb(ctx, x, y, r, seed, a) {
    var rnd = bgRnd(seed);
    ctx.save();
    ctx.strokeStyle = 'rgba(210,224,244,' + a + ')';
    ctx.lineWidth = 0.8;
    var n = 5;
    var angs = [];
    for (var i = 0; i < n; i++) {
      var ang = Math.PI * 0.5 + (i / (n - 1)) * Math.PI * 0.5;
      angs.push(ang + (rnd() - 0.5) * 0.12);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(ang) * r * 0.6, y + Math.sin(ang) * r * 0.75,
        x + Math.cos(ang) * r, y + Math.sin(ang) * r);
      ctx.stroke();
    }
    for (var k = 1; k <= 3; k++) {
      var rr = r * k / 3.4;
      ctx.beginPath();
      for (var j = 0; j < n; j++) {
        var px = x + Math.cos(angs[j]) * rr;
        var py = y + Math.sin(angs[j]) * rr;
        if (!j) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 墙面的大尺度不均：几团很大的软斑（烟熏 / 受潮 / 受光），专治"平铺壁纸" */
function bgMottle(ctx, x, y, w, h, seed, count, warm) {
    var rnd = bgRnd(seed);
    ctx.save();
    for (var i = 0; i < count; i++) {
      var cx = x + rnd() * w;
      var cy = y + rnd() * h;
      var r = 90 + rnd() * 220;
      var a = 0.018 + rnd() * 0.032;
      var col = warm ? [255, 190, 130] : [0, 0, 0];
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, bgRGB(col[0], col[1], col[2], a));
      g.addColorStop(0.55, bgRGB(col[0], col[1], col[2], a * 0.5));
      g.addColorStop(1, bgRGB(col[0], col[1], col[2], 0));
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  /** 空气尘埃：稀疏的小点（主要落在光柱附近，alpha 极低） */
function bgDust(ctx, W, H, seed, cols, n) {
    var rnd = bgRnd(seed);
    for (var i = 0; i < n; i++) {
      var x = rnd() * W;
      var y = rnd() * H;
      var a = 0.03 + rnd() * 0.09;
      var c = cols[(rnd() * cols.length) | 0];
      ctx.fillStyle = bgRGB(c[0], c[1], c[2], a);
      var s = rnd() < 0.82 ? 1 : 2;
      ctx.fillRect(Math.round(x), Math.round(y), s, s);
    }
  }

var _bgGrainCanvas = null;

  /** 固定种子的噪点（±3 亮度）：用一张 96×96 的重复图案，不做逐像素全图运算 */
function bgGrain(ctx, W, H) {
    if (!_bgGrainCanvas) {
      var c = document.createElement('canvas');
      c.width = 96;
      c.height = 96;
      // 与主画布同一个后端（软件光栅）：图案采样才不会有 ±1 的差异
      var g2 = c.getContext('2d', { willReadFrequently: true });
      var img = g2.createImageData(96, 96);
      var d = img.data;
      var rnd = bgRnd(0x5eed11);
      for (var i = 0; i < d.length; i += 4) {
        var v = rnd();
        if (v < 0.30) {
          d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
          d[i + 3] = 5 + (rnd() * 7 | 0);
        } else if (v < 0.68) {
          d[i] = 0; d[i + 1] = 0; d[i + 2] = 0;
          d[i + 3] = 7 + (rnd() * 9 | 0);
        }
      }
      g2.putImageData(img, 0, 0);
      _bgGrainCanvas = c;
    }
    if (!ctx.createPattern) return;
    var pat = ctx.createPattern(_bgGrainCanvas, 'repeat');
    if (!pat) return;
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /** 收尾：噪点 + 四角暗角 + 上下压暗（所有族共用，保证是一个系列） */
  /**
   * 收尾：噪点（**纹理像素空间**，1px 粒度）+ 暗角（比例空间）。
   * 3.1.1：噪点必须在外层 restore **之后**画 —— 落在 1.25× / 1.5625× 的缩放空间里
   * 会把 96×96 的颗粒图案一起放大，颗粒变成 1.25~1.56px 的软斑，正好抵消掉
   * "重新光栅化"换来的锐度（作者点名要"更清晰"）。
   * 暗角/上下压暗都是百分比渐变，放哪个空间都一样，留在同一函数里省一次遍历。
   */
function bgFinish(ctx, W, H) {
    ctx.save();
    // 同上：restore 回来的是"画之前"的状态，可能带着池化画布的残留，这里再拉一次默认
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.shadowBlur = 0;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    bgGrain(ctx, W, H);
    var v = ctx.createRadialGradient(W * 0.5, H * 0.44, Math.min(W, H) * 0.20,
      W * 0.5, H * 0.44, Math.max(W, H) * 0.74);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(0.58, 'rgba(0,0,0,0.14)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    var t = ctx.createLinearGradient(0, 0, 0, H * 0.17);
    t.addColorStop(0, 'rgba(2,3,7,0.52)');
    t.addColorStop(1, 'rgba(2,3,7,0)');
    ctx.fillStyle = t;
    ctx.fillRect(0, 0, W, H * 0.17);
    var b = ctx.createLinearGradient(0, H - 96, 0, H);
    b.addColorStop(0, 'rgba(2,3,7,0)');
    b.addColorStop(1, 'rgba(2,3,7,0.44)');
    ctx.fillStyle = b;
    ctx.fillRect(0, H - 96, W, 96);
    // 左右两侧再压一点（近景画框之外也要收边）
    var l = ctx.createLinearGradient(0, 0, W * 0.055, 0);
    l.addColorStop(0, 'rgba(3,5,9,0.36)');
    l.addColorStop(1, 'rgba(3,5,9,0)');
    ctx.fillStyle = l;
    ctx.fillRect(0, 0, W * 0.055, H);
    var r = ctx.createLinearGradient(W, 0, W * 0.945, 0);
    r.addColorStop(0, 'rgba(3,5,9,0.36)');
    r.addColorStop(1, 'rgba(3,5,9,0)');
    ctx.fillStyle = r;
    ctx.fillRect(W * 0.945, 0, W * 0.055, H);
    ctx.restore();
  }

  /* ---------- 走廊（入口 / 普通） ---------- */
function bgHall(ctx, W, H) {
    var G = H - 10;
    var seed = 1101;
    bgBaseWash(ctx, W, H);

    /* ---- 中景：整面砌石护墙（远景与近景都叠在它前后） ---- */
    bgAshlar(ctx, 0, 0, W, G, {
      seed: seed, rowH: 25, base: [29, 38, 56], cool: 2, jw: 1,
      topA: 0.11, botA: 0.34, chipP: 0.24, crackP: 0.16, rustic: 5
    });
    // 潮痕 / 烟熏（墙不再是一张平贴图）
    bgDamp(ctx, 0, 150, W, G - 150, 61, 9);
    bgMottle(ctx, 0, 0, W, G, 71, 9, false);
    // 上层（拱以上）压暗：视线要往拱廊里走
    bgFogV(ctx, 0, 0, W, 200, [2, 3, 7], 0.44, 0);
    // 踢脚线先画：柱础 / 台阶要压在它前面（否则墙裙会横切柱脚）
    bgSkirting(ctx, W, G, { h: 16 });
    // 玩家活动带压暗（地面以上 150px 不许抢焦点）
    bgFogV(ctx, 0, G - 158, W, 158, [2, 3, 8], 0, 0.30);

    /* ---- 上部：檐口线脚 + 一层盲拱（clerestory）——在拱尖之上，不抢拱廊 ---- */
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    ctx.fillRect(0, 148, W, 2);
    ctx.fillStyle = 'rgba(190,208,240,0.10)';
    ctx.fillRect(0, 148, W, 1);
    for (var b = 0; b < 10; b++) {
      var bx = 24 + b * 106;
      bgArchPath(ctx, bx, 190, 34, 28, 218);
      ctx.fillStyle = 'rgba(7,10,17,0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,176,214,0.15)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(bx - 38, 190, 2, 26);
    }

    /* ---- 拱廊：4 跨尖拱 + 券石 + 壁柱 ---- */
    var bays = [128, 384, 640, 896];
    var halfW = 105, springY = 336, rise = 138, ring = 17;
    var piers = [0, 256, 512, 768, 1024];
    // ① 开口内景
    for (var i = 0; i < bays.length; i++) {
      bgArchRecess(ctx, bays[i], springY, halfW, rise, G, {
        grille: (i === 0 || i === 3), seed: seed + i * 23,
        prop: i === 1 ? 'rubble' : (i === 2 ? 'tomb' : null),
        farLight: i === 1 ? 26 : (i === 2 ? -30 : 0),
        glowA: i === 1 ? 0.07 : (i === 2 ? 0.05 : 0),
        glowCol: BG_COLD
      });
    }
    // ② 券石环
    for (var j = 0; j < bays.length; j++) {
      bgArchRing(ctx, bays[j], springY, halfW, rise, ring,
        { base: [48, 59, 82], seed: seed + j * 17, step: 24, hi: 0.085 });
    }
    // ③ 壁柱（落在 G 上）
    for (var p = 0; p < piers.length; p++) {
      bgPier(ctx, piers[p], springY, G, 46, {
        seed: seed + 300 + p, base: [34, 43, 63], flutes: 5
      });
    }
    // ④ 券间壁柱上的浮雕：一朵石刻圆花 + 竖槽
    for (var q = 1; q < piers.length - 1; q++) {
      var px = piers[q];
      var py = 292;
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 13, 0, BG_TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(196,212,244,0.13)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px, py, 12, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      for (var f = 0; f < 4; f++) {
        var fa = f * Math.PI / 2 + Math.PI / 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(fa) * 3, py + Math.sin(fa) * 3);
        ctx.lineTo(px + Math.cos(fa) * 11, py + Math.sin(fa) * 11);
        ctx.stroke();
      }
      // 圆花下的竖向线脚
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(px - 1, py + 14, 2, springY - py - 22);
      ctx.fillStyle = 'rgba(196,212,244,0.06)';
      ctx.fillRect(px + 1, py + 14, 1, springY - py - 22);
    }
    // ⑤ 起拱线（只在壁柱上画一小段线脚，不能横穿开口）
    for (var c = 0; c < piers.length; c++) {
      var cxx = piers[c];
      ctx.fillStyle = 'rgba(196,212,244,0.10)';
      ctx.fillRect(cxx - 26, springY - 2, 52, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(cxx - 26, springY + 1, 52, 1);
    }

    /* ---- 天花：横梁 + 垂链（梁在 96，站立时在画外；镜头抬高才露出来） ---- */
    bgBeam(ctx, W, 96, 26, {});
    bgChain(ctx, 384, 122, 246, { a: 0.8, link: 5, w: 3, ring: true });
    bgChain(ctx, 896, 122, 224, { a: 0.8, link: 5, w: 3, ring: true });

    // 玩家活动带最后一次压暗：结构画完了，但脚下这一条必须低对比
    bgFogV(ctx, 0, G - 150, W, 150, [2, 3, 8], 0, 0.22);

    /* ---- 光：两盏壁火把（左右 1/4）+ 两道冷色体积光 ---- */
    // 火把对整面墙的漫射：60~100px 内明显更亮，再远缓慢衰减（"光源解释"）
    bgGlow(ctx, 256, 330, 310, 380, BG_WARM, 0.05, 0.026);
    bgGlow(ctx, 768, 330, 310, 380, BG_WARM, 0.05, 0.026);
    bgTorch(ctx, 256, 356, G, { s: 1.05, a: 1.0 });
    bgTorch(ctx, 768, 356, G, { s: 1.05, a: 1.0 });
    // 中央壁柱上一座小铁烛台：第三个亮点，打破"两盏对称火把"的死板
    bgSconce(ctx, 512, 414, G, { s: 0.92 });
    // 柱脚的一小堆碎石（老房间的痕迹，压得很低，不抢脚下）
    var rubble = [[402, 7], [414, 5], [426, 6], [436, 4]];
    for (var rb = 0; rb < rubble.length; rb++) {
      var rxx = rubble[rb][0], rww = rubble[rb][1];
      ctx.fillStyle = 'rgba(38,46,62,0.95)';
      ctx.beginPath();
      ctx.ellipse(rxx, G - rww * 0.55, rww, rww * 0.62, 0, 0, BG_TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(180,198,230,0.06)';
      ctx.beginPath();
      ctx.ellipse(rxx, G - rww * 0.85, rww * 0.7, rww * 0.3, 0, Math.PI, 0);
      ctx.fill();
    }
    bgShaft(ctx, 452, -40, 546, 528, 78, 220, BG_COLD, 0.062);
    bgShaft(ctx, 792, -40, 698, 488, 58, 172, BG_COLD, 0.048);
    // 冷光在地面/墙脚的一摊（很淡，但让"冷"有落点）
    bgGlow(ctx, 520, G - 10, 200, 44, BG_COLD, 0.05, 0.03);

    // 拱顶角落的蛛网（很淡，但一眼就能读出"老"）
    bgCobweb(ctx, 30, 208, 46, 12, 0.055);
    bgCobweb(ctx, 224, 210, 38, 13, 0.045);
    bgCobweb(ctx, 928, 206, 44, 14, 0.05);

    /* ---- 空气尘埃 ---- */
    bgDust(ctx, W, H, 731, [[150, 180, 220], [255, 190, 130], [120, 160, 210]], 200);

    /* ---- 近景：画框（近黑巨柱 + 只压上角的拱肩带） ---- */
    bgNearArch(ctx, W, H, { yIn: 132, yOut: 300, t: 66, pierW: 92 });
  }

  /* ---------- 大殿（精英 / 层主 / 镜像） ---------- */
function bgGrand(ctx, W, H) {
    var G = H - 10;
    var seed = 2203;
    bgBaseWash(ctx, W, H);

    /* ---- 中景：更高的砌石墙（更冷、更暗） ---- */
    bgAshlar(ctx, 0, 0, W, G, {
      seed: seed, rowH: 24, base: [26, 33, 50], cool: 3, jw: 1,
      topA: 0.10, botA: 0.36, chipP: 0.22, crackP: 0.17, rustic: 6
    });
    bgDamp(ctx, 0, 140, W, G - 140, 233, 10);
    bgMottle(ctx, 0, 0, W, G, 235, 10, false);
    bgFogV(ctx, 0, 0, W, 190, [2, 3, 7], 0.46, 0);
    // 踢脚线先画：束柱 / 台阶要压在它前面
    bgSkirting(ctx, W, G, { h: 18, col: [27, 34, 50] });
    bgFogV(ctx, 0, G - 170, W, 170, [2, 3, 8], 0, 0.36);

    /* ---- 远景：三跨巨拱（只在墙面上淡淡透出，被雾吃掉下缘） ---- */
    var far = [[300, 88, 92], [512, 60, 118], [724, 88, 92]];
    for (var f = 0; f < far.length; f++) {
      var fx = far[f][0], ft = far[f][1], fw2 = far[f][2];
      bgArchPath(ctx, fx, 392, fw2, 250, G);
      ctx.fillStyle = 'rgba(15,22,36,0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(84,106,148,0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    bgFogV(ctx, 0, 300, W, G - 300, BG_FOG, 0, 0.30);

    /* ---- 玫瑰窗（唯一的高亮焦散源，在画面中上部） ---- */
    bgRoseWindow(ctx, 512, 232, 82);

    /* ---- triforium：一层小拱廊（在玫瑰窗下方横过） ---- */
    var triY = 322, triSpring = 356;
    for (var t = 0; t < 10; t++) {
      var tx = 196 + t * 64;
      bgArchPath(ctx, tx, triSpring, 24, 26, 376);
      ctx.fillStyle = 'rgba(12,17,27,0.9)';
      ctx.fill();
      bgArchPath(ctx, tx, triSpring, 24, 26, 376);
      ctx.strokeStyle = 'rgba(68,80,108,0.9)';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      bgArchPath(ctx, tx, triSpring, 24, 26, 376);
      ctx.strokeStyle = 'rgba(168,188,222,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // 小柱
      ctx.fillStyle = 'rgba(38,46,66,0.95)';
      ctx.fillRect(tx - 28, triSpring - 4, 4, 380 - triSpring);
      ctx.fillStyle = 'rgba(196,214,244,0.10)';
      ctx.fillRect(tx - 28, triSpring - 4, 1, 380 - triSpring);
    }
    // 小拱廊上下两条线脚
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(160, triY + 56, 700, 2);
    ctx.fillStyle = 'rgba(196,214,244,0.09)';
    ctx.fillRect(160, triY + 56, 700, 1);

    /* ---- 下层的暗拱龛（背景，低对比） ---- */
    var niches = [272, 392, 512, 632, 752];
    for (var n = 0; n < niches.length; n++) {
      bgArchPath(ctx, niches[n], 452, 42, 64, G);
      ctx.fillStyle = 'rgba(16,22,34,0.70)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(92,112,150,0.17)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    /* ---- 两侧束柱（顶到画外） ---- */
    // 先给束柱铺一层接触影，柱子才不会"贴"在墙上
    function clusterShadow(cx) {
      var sg = ctx.createLinearGradient(cx - 92, 0, cx + 92, 0);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.38, 'rgba(0,0,0,0.34)');
      sg.addColorStop(0.62, 'rgba(0,0,0,0.34)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(cx - 92, 0, 184, G);
    }
    clusterShadow(150);
    clusterShadow(874);
    bgCluster(ctx, 150, G, { seed: seed + 11, base: [31, 38, 58], mainW: 46, sideW: 17, top: 0 });
    bgCluster(ctx, 874, G, { seed: seed + 12, base: [29, 36, 55], mainW: 46, sideW: 17, top: 0 });

    /* ---- 祭坛三级台阶 ---- */
    bgSteps(ctx, 512, G, { wds: [286, 228, 172], hts: [12, 10, 8] });
    // 台阶顶面的一点金线（庄重，但只有 1px、低 alpha）
    ctx.fillStyle = 'rgba(214,176,110,0.16)';
    ctx.fillRect(512 - 84, G - 30, 168, 1);
    // 中央祭坛：一座低矮的石台（变化层会在上面挂布/纹章）
    var AW = 212, AX = 512 - AW / 2, AY = G - 58;
    ctx.fillStyle = 'rgba(34,40,56,0.99)';
    ctx.fillRect(AX, AY, AW, 24);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(AX, AY + 3, AW, 20);
    // 台身三个小盲拱（浮雕）
    for (var aa = 0; aa < 3; aa++) {
      var aax = AX + AW * (aa + 0.5) / 3;
      ctx.beginPath();
      ctx.moveTo(aax - 20, AY + 22);
      ctx.lineTo(aax - 20, AY + 12);
      ctx.arc(aax, AY + 12, 20, Math.PI, 0, false);
      ctx.lineTo(aax + 20, AY + 22);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(196,214,244,0.07)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // 台面板 + 台脚
    ctx.fillStyle = 'rgba(48,56,76,0.99)';
    ctx.fillRect(AX - 12, AY - 10, AW + 24, 11);
    ctx.fillStyle = 'rgba(204,220,250,0.13)';
    ctx.fillRect(AX - 12, AY - 10, AW + 24, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(AX - 12, AY + 1, AW + 24, 2);
    ctx.fillStyle = 'rgba(26,32,46,0.99)';
    ctx.fillRect(AX + 10, AY + 24, AW - 20, 5);
    // 台前的一小段暖金受光（吊灯的光落在台面上）
    ctx.fillStyle = 'rgba(255,206,150,0.10)';
    ctx.fillRect(AX + 26, AY - 10, AW - 52, 1);

    /* ---- 悬挂铁链吊灯 ×2 ---- */
    bgChandelier(ctx, 336, -10, 300, G, { s: 1.05, n: 6 });
    bgChandelier(ctx, 688, -10, 300, G, { s: 1.05, n: 6 });

    /* ---- 两侧垂幔（带徽记，避免压左侧 HUD 低位） ---- */
    bgBanner(ctx, 56, 150, 54, 190, { col: [50, 25, 35], emblem: 1 });
    bgBanner(ctx, 914, 150, 54, 190, { col: [50, 25, 35], emblem: 0 });

    // 玩家活动带压暗
    bgFogV(ctx, 0, G - 150, W, 150, [2, 3, 8], 0, 0.20);

    /* ---- 光：吊灯暖光 + 两侧壁烛 + 玫瑰窗逆光 + 一道冷体积光 ---- */
    bgGlow(ctx, 336, 320, 300, 330, BG_WARM, 0.045, 0.026);
    bgGlow(ctx, 688, 320, 300, 330, BG_WARM, 0.045, 0.026);
    bgGlow(ctx, 336, 330, 200, 230, BG_WARM, 0.055, 0.035);
    bgGlow(ctx, 688, 330, 200, 230, BG_WARM, 0.055, 0.035);
    bgSconce(ctx, 196, 392, G, { s: 1.0 });
    bgSconce(ctx, 828, 392, G, { s: 1.0 });
    bgShaft(ctx, 268, -50, 330, 500, 96, 240, BG_COLD, 0.06);
    // 湿石反光更强：吊灯下的地面（画在踢脚线之上的一摊暖光）
    bgGlow(ctx, 336, G - 6, 150, 28, BG_WARM, 0.15, 0.10);
    bgGlow(ctx, 688, G - 6, 150, 28, BG_WARM, 0.15, 0.10);
    bgGlow(ctx, 512, G - 4, 96, 18, BG_WARM, 0.08, 0.055);

    bgDust(ctx, W, H, 987, [[150, 180, 220], [255, 200, 140]], 220);

    /* ---- 近景：画框（很高很薄，只压上角；绝不挡玫瑰窗） ---- */
    bgNearArch(ctx, W, H, { yIn: 104, yOut: 268, t: 58, pierW: 88 });
  }

  /* ---------- 静室（宝箱 / 祭坛 / 商店 / 休整 / 事件） ---------- */
function bgCalm(ctx, W, H) {
    var G = H - 10;
    var seed = 3307;
    bgBaseWash(ctx, W, H);

    /* ---- 墙：偏暖一点点的砌石（"住过人"的房间） ---- */
    bgAshlar(ctx, 0, 0, W, G, {
      seed: seed, rowH: 27, base: [32, 40, 56], warm: 2, cool: 0, jw: 1,
      topA: 0.11, botA: 0.32, chipP: 0.24, crackP: 0.15, rustic: 6
    });
    bgDamp(ctx, 0, 80, W, G - 80, 317, 8);
    bgMottle(ctx, 0, 0, W, G, 319, 8, false);
    bgMottle(ctx, 300, 200, 600, 360, 321, 5, true);
    bgFogV(ctx, 0, 0, W, 180, [3, 4, 8], 0.40, 0);
    /* ---- 一扇被砖封死的旧拱门：静室里最像"有故事"的结构，也打破平墙 ---- */
    var dAx = 392, dHalf = 62, dSpring = 452, dRise = 62;
    bgArchPath(ctx, dAx, dSpring, dHalf, dRise, 540);
    ctx.fillStyle = 'rgba(6,9,15,0.55)';
    ctx.fill();
    ctx.save();
    bgArchPath(ctx, dAx, dSpring, dHalf, dRise, 540);
    ctx.clip();
    bgAshlar(ctx, dAx - dHalf, dSpring - dRise, dHalf * 2, dRise + 88, {
      seed: 3313, rowH: 17, base: [34, 40, 52], warm: 2, jw: 1,
      topA: 0.08, botA: 0.30, chipP: 0.18, crackP: 0.08
    });
    ctx.restore();
    // 封堵的砖比墙面更"新"：一圈更亮的边 + 两块缺口
    bgArchPath(ctx, dAx, dSpring, dHalf, dRise, 540);
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 3;
    ctx.stroke();
    bgArchRing(ctx, dAx, dSpring, dHalf + 1, dRise + 1, 11,
      { base: [36, 43, 58], seed: 3315, step: 17, hi: 0.10 });
    ctx.fillStyle = 'rgba(10,13,19,0.75)';
    ctx.beginPath();
    ctx.ellipse(dAx + 34, dSpring - 26, 13, 9, 0.3, 0, BG_TAU);
    ctx.fill();
    /* ---- 顶部木梁 + 两个铁挂钩（静室有"屋檐"，才像"近、安静"） ---- */
    ctx.fillStyle = 'rgba(34,26,22,0.98)';
    ctx.fillRect(0, 118, W, 22);
    ctx.fillStyle = 'rgba(255,206,150,0.10)';
    ctx.fillRect(0, 118, W, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, 138, W, 2);
    for (var bb = 0; bb < 8; bb++) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, 121 + bb * 2.4, W, 1);
    }
    // 梁下的投影
    bgFogV(ctx, 0, 140, W, 54, [2, 3, 6], 0.40, 0);
    // 两个铁钩 + 一束干草（暖褐色，低对比）
    for (var hk = 0; hk < 2; hk++) {
      var hx = 640 + hk * 158;
      ctx.strokeStyle = 'rgba(20,22,28,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hx, 140);
      ctx.lineTo(hx, 162);
      ctx.stroke();
      ctx.fillStyle = 'rgba(52,44,34,0.9)';
      ctx.beginPath();
      ctx.moveTo(hx - 8, 162);
      ctx.quadraticCurveTo(hx, 154, hx + 8, 162);
      ctx.quadraticCurveTo(hx + 5, 186, hx, 192);
      ctx.quadraticCurveTo(hx - 5, 186, hx - 8, 162);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,180,120,0.10)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // 踢脚线先画：陶罐 / 地毯要压在它前面
    bgSkirting(ctx, W, G, { h: 15, col: [28, 34, 48] });
    bgFogV(ctx, 0, G - 150, W, 150, [2, 3, 8], 0, 0.28);

    /* ---- 右侧拱窗：冷月光（唯一冷源） ---- */
    bgArchWindow(ctx, 902, 380, 508, 52, 44, {});
    // 月光：从窗口斜下的一道光 + 墙脚的一摊（冷光只落在光路上）
    bgShaft(ctx, 902, 432, 806, G - 4, 46, 126, BG_COLD, 0.075);
    bgGlow(ctx, 812, G - 8, 132, 26, BG_COLD, 0.07, 0.04);

    /* ---- 壁龛烛台：暖光池（这间房的主光源） ---- */
    bgNiche(ctx, 584, 420, 484, 52, 42, { seed: 760 });
    bgCandle(ctx, 566, 484, 20, 1.0);
    bgCandle(ctx, 584, 484, 15, 1.0);
    bgCandle(ctx, 602, 484, 25, 1.0);
    // 烛光的暖晕（墙面 + 龛内 + 地面）
    bgGlow(ctx, 584, 450, 178, 220, BG_WARM, 0.085, 0.055);
    bgGlow(ctx, 584, 484, 92, 104, BG_WARM, 0.10, 0.07);
    bgGlow(ctx, 584, G - 6, 168, 30, BG_WARM, 0.13, 0.09);

    /* ---- 静物：壁架 + 书 + 石凳 + 陶罐（都在龛的左侧，避开中央目标物） ---- */
    bgShelf(ctx, 372, 470, 132, { seed: 311 });
    bgGlow(ctx, 470, 452, 66, 84, BG_WARM, 0.045, 0.03);
    bgCandle(ctx, 470, 470, 15, 0.85);
    // 石凳（龛下，低对比）
    var bx = 512, bw = 150;
    ctx.fillStyle = 'rgba(36,43,58,0.99)';
    ctx.fillRect(bx, G - 34, bw, 8);
    ctx.fillStyle = 'rgba(204,220,250,0.12)';
    ctx.fillRect(bx, G - 34, bw, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(bx, G - 27, bw, 2);
    ctx.fillStyle = 'rgba(30,36,50,0.99)';
    ctx.fillRect(bx + 10, G - 26, 9, 26);
    ctx.fillRect(bx + bw - 19, G - 26, 9, 26);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(bx + 8, G - 16, 5, 1);
    ctx.fillRect(bx + bw - 21, G - 16, 5, 1);
    // 凳上：一本摊开的书 + 一只杯子
    ctx.fillStyle = 'rgba(62,52,44,0.85)';
    ctx.fillRect(bx + 30, G - 38, 46, 4);
    ctx.fillStyle = 'rgba(150,140,120,0.20)';
    ctx.fillRect(bx + 30, G - 38, 46, 1);
    ctx.fillStyle = 'rgba(46,56,52,0.9)';
    ctx.fillRect(bx + 92, G - 43, 7, 9);
    ctx.fillStyle = 'rgba(200,220,240,0.12)';
    ctx.fillRect(bx + 92, G - 43, 1, 9);
    // 陶罐：龛右侧的地上
    bgPot(ctx, 678, G, 20, 38, { col: [42, 36, 32] });
    bgPot(ctx, 716, G, 14, 26, { col: [34, 33, 36] });

    /* ---- 地毯（中央，低对比；同一套暖灰，只靠边饰读出来） ---- */
    bgRug(ctx, 498, G, 360, 28, { col: [33, 37, 48] });

    /* ---- 湿石（暖光那一摊只反射暖色） ---- */
    bgGlow(ctx, 630, G - 3, 120, 18, BG_WARM, 0.06, 0.04);

    /* ---- 空气 + 左侧留白（属性面板常驻；不许有结构） ---- */
    bgDust(ctx, W, H, 223, [[255, 200, 150], [150, 180, 220]], 130);
    // 左上角稍微压暗，与 HUD 面板的暗底同族
    bgFogV(ctx, 0, 0, 300, 220, [3, 4, 8], 0.34, 0);
    // 左侧 210px：横向渐变淡出（不留矩形硬边），不放任何结构
    var lz = ctx.createLinearGradient(0, 0, 226, 0);
    lz.addColorStop(0, 'rgba(5,7,13,0.84)');
    lz.addColorStop(0.62, 'rgba(5,7,13,0.36)');
    lz.addColorStop(1, 'rgba(5,7,13,0)');
    ctx.fillStyle = lz;
    ctx.fillRect(0, 0, 226, H);
    // 近景不用画框拱：静室要"近、安静"，只把四角交给暗角
  }

function bgTower(ctx, W, H) {
    var seed = 4409;
    var TAU = Math.PI * 2;

    /* ---------- 井道几何（唯一来源：所有东西都从这里取 x） ---------- */
    var LB = 150, LT = 296;          // 左内缘：井底 → 井口
    var RB = 874, RT = 728;          // 右内缘：井底 → 井口
    var FL = 46, FR = W - 46;        // 近景画框柱的内缘
    function ix(y, side) {           // 井道内缘在高度 y 处的 x
      var t = 1 - y / H;             // 0 = 井底，1 = 井口
      return side < 0 ? LB + (LT - LB) * t : RB + (RT - RB) * t;
    }
    function kOf(y) { return 0.56 + 0.44 * (1 - y / H); }   // 砖块尺寸系数（越往上越小）

    bgBaseWash(ctx, W, H);

    function shaftPath() {
      ctx.beginPath();
      ctx.moveTo(LB, H); ctx.lineTo(LT, 0); ctx.lineTo(RT, 0); ctx.lineTo(RB, H);
      ctx.closePath();
    }

    /* ============================================================
       ① 井道内壁（远景）：冷、暗、块小、靠雾吃掉细节
       ============================================================ */
    ctx.save();
    shaftPath();
    ctx.clip();
    var far = ctx.createLinearGradient(0, 0, 0, H);
    far.addColorStop(0, '#0a101c');
    far.addColorStop(0.34, '#101726');
    far.addColorStop(0.72, '#0d1220');
    far.addColorStop(1, '#080b13');
    ctx.fillStyle = far;
    ctx.fillRect(0, 0, W, H);

    /* 远景砌石（3.1.1 第二轮：分带 + 斜缝收束）
       ------------------------------------------------------------
       原来是一行行"随高度缓慢变小"的均匀网格 —— 尺寸在变，但眼睛读不出
       "透视"，因为竖缝始终是竖直的。现在两件事一起做：
         · **分带**：井道沿高度切成 4 带，每带砖高固定（30 / 24 / 19 / 15），
           带与带之间一道腰线。近处砖大、远处砖小，一段一段地变小才读得出远近；
         · **斜缝**：每块砖画成平行四边形 —— 上边向井道消失点 (VPX) 收，
           越靠上的带收得越狠（k 0.020 → 0.068）。于是所有竖缝都指向井口，
           整面墙像被"吸"向中间，这正是"竖井"和"墙纸"的差别。 */
    var VPX = W * 0.5, VPY = H * 0.52;
    var FAR_BANDS = [
      { y0: 470, y1: H, h: 30, bw: 74, k: 0.020, dim: 0.00 },
      { y0: 330, y1: 470, h: 24, bw: 60, k: 0.032, dim: 0.06 },
      { y0: 196, y1: 330, h: 19, bw: 48, k: 0.048, dim: 0.13 },
      { y0: 0, y1: 196, h: 15, bw: 38, k: 0.068, dim: 0.22 }
    ];
    for (var fb = 0; fb < FAR_BANDS.length; fb++) {
      var B = FAR_BANDS[fb];
      var row = 0;
      for (var ry = B.y1; ry > B.y0 + 0.5; ry -= B.h) {
        var top = Math.max(B.y0, ry - B.h);
        var hh = ry - top;
        var xl = ix(ry, -1) - 6, xr = ix(ry, 1) + 6;
        // 整行先铺缝色（平行四边形之间的 2px 缝就是它露出来的）
        ctx.fillStyle = 'rgba(3,5,10,0.92)';
        ctx.fillRect(xl, top, xr - xl, hh);
        var bw = Math.max(12, Math.round(B.bw));
        var bx = xl - ((row & 1) ? Math.round(bw * 0.5) : 0);
        while (bx < xr) {
          var jitter = bgHash(bx | 0, top | 0, seed + 13);
          var kk = 1 + (jitter * 2 - 1) * 0.09;
          var fogT = 1 - Math.max(0, Math.min(1, ry / H));
          var r0 = (28 * kk + 8 * fogT) * (1 - B.dim);
          var g0 = (36 * kk + 13 * fogT) * (1 - B.dim);
          var b0 = (54 * kk + 21 * fogT) * (1 - B.dim * 0.7);
          // 砖面：**矩形填充**（每块一次 fillRect，快）。
          // 透视收束不靠"每块画成平行四边形"——那要每块一条路径 + 描边，
          // 实测把单张 1600×900 从 ~90ms 拖到 400ms。收敛交给下面那一组
          // **放射竖缝线**（9 条线一次画完，成本可以忽略），视觉上是一样的：
          // 砖块在缝的左右两侧被切开，读者的眼睛读的是"缝在往中间收"。
          var shift = (VPX - bx) * B.k;
          ctx.fillStyle = bgRGB(r0, g0, b0);
          ctx.fillRect(bx + 1 + shift * 0.5, top + 1, bw - 2, hh - 2);
          // 凿点：只有近处两层才画（远处画了也是噪点）
          if (ry > H * 0.45 && jitter < 0.30) {
            ctx.fillStyle = 'rgba(0,0,0,0.20)';
            ctx.fillRect(bx + 3 + Math.round(jitter * 8), top + 3, 1, 1);
          }
          bx += bw;
        }
        // 行级受光/投影：每行两条 1px（远处不画细节，但"层"必须读得出来）
        ctx.fillStyle = 'rgba(160,190,232,0.07)';
        ctx.fillRect(xl, top, xr - xl, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.30)';
        ctx.fillRect(xl, ry - 1, xr - xl, 1);
        row++;
      }
      // 带与带之间的腰线：整带出挑 1px（受光 + 投影），"一段一段"才分明
      ctx.fillStyle = 'rgba(196,214,246,0.10)';
      ctx.fillRect(ix(B.y0, -1) - 6, B.y0, ix(B.y0, 1) - ix(B.y0, -1) + 12, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(ix(B.y0, -1) - 6, B.y0 + 1, ix(B.y0, 1) - ix(B.y0, -1) + 12, 2);
    }

    /* 放射竖缝：井壁的"竖缝"在透视里全都指向消失点。
       9 条线一次画完（18 次 stroke），比"每块砖画成平行四边形"便宜两个数量级，
       但它才是"越往上越窄"的读法来源：上端的缝挤在中间，下端散开。 */
    (function radialJoints() {
      for (var j = 0; j < 9; j++) {
        var u = j - 4;                                  // -4 … +4
        var xt = VPX + u * 46;                          // 井口端的缝（挤）
        var xb = VPX + u * 118;                         // 井底端的缝（散）
        // 暗缝
        ctx.strokeStyle = 'rgba(3,5,10,0.42)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(xt, 0); ctx.lineTo(xb, H);
        ctx.stroke();
        // 缝的受光侧（光从井口下来，缝的一侧会亮 1px）
        ctx.strokeStyle = 'rgba(150,180,225,0.055)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(xt + 1.4, 0); ctx.lineTo(xb + 1.4, H);
        ctx.stroke();
      }
    })();

    // 远景雾：越往上越浓（空气透视），把井口那一端的细节吃掉
    bgFogV(ctx, 0, 0, W, H * 0.56, [30, 50, 90], 0.38, 0);
    // 每层砖底的一条暗带：把"一层层往上收"的节奏画出来（否则收敛不明显）
    var band = ctx.createLinearGradient(0, H * 0.2, 0, H);
    band.addColorStop(0, 'rgba(2,3,7,0.16)');
    band.addColorStop(1, 'rgba(2,3,7,0.05)');
    ctx.fillStyle = band;
    ctx.fillRect(0, H * 0.2, W, H * 0.8);
    // 井道中轴的一道冷光（井口漏下来的天光，先铺在远景上）
    var ax = ctx.createLinearGradient(W * 0.34, 0, W * 0.66, 0);
    ax.addColorStop(0, 'rgba(52,78,124,0)');
    ax.addColorStop(0.5, 'rgba(74,108,162,0.16)');
    ax.addColorStop(1, 'rgba(52,78,124,0)');
    ctx.fillStyle = ax;
    ctx.fillRect(W * 0.30, 0, W * 0.40, H);
    // 渗水：几道竖向暗痕（井壁一定在渗水）
    bgDamp(ctx, 0, 0, W, H, seed + 3, 9);
    ctx.restore();

    /* ============================================================
       ② 中景三道横梁 / 楼板断面（纵深最硬的证据）
       ------------------------------------------------------------
       梁的厚度与位置固定：越往上的梁越薄（远处的楼板），越往下的越厚。
       断面三段：顶面（吃井口冷光）→ 正面（砌层）→ 底面（吃井底暖光）。
       ============================================================ */
    var BEAMS = [
      { y: 470, th: 30 },   // 最近的一道（井底上方）
      { y: 330, th: 24 },
      { y: 196, th: 19 }    // 最远的一道（靠近井口）
    ];
    for (var bi2 = 0; bi2 < BEAMS.length; bi2++) {
      var bm = BEAMS[bi2];
      var y0 = bm.y, y1 = bm.y + bm.th;
      var xl0 = ix(y0, -1) - (bi2 === 0 ? 26 : 18), xr0 = ix(y0, 1) + (bi2 === 0 ? 26 : 18);
      var xl1 = ix(y1, -1) - (bi2 === 0 ? 30 : 20), xr1 = ix(y1, 1) + (bi2 === 0 ? 30 : 20);
      // 梁投在井道壁上的影（先画，压在梁下面）
      bgFogV(ctx, 0, y0, W, y1 - y0 + 26, [2, 3, 8], 0, 0.26);
      // 断面本体（梯形：下宽上窄，跟着井道收敛）
      ctx.beginPath();
      ctx.moveTo(xl0, y0); ctx.lineTo(xr0, y0);
      ctx.lineTo(xr1, y1); ctx.lineTo(xl1, y1);
      ctx.closePath();
      ctx.fillStyle = '#2b344a';
      ctx.fill();
      // 正面砌层：两条灰缝 + 一道受光
      ctx.strokeStyle = 'rgba(4,6,12,0.72)';
      ctx.lineWidth = 1;
      for (var st = 1; st <= 2; st++) {
        var sy = y0 + (y1 - y0) * st / 3;
        ctx.beginPath(); ctx.moveTo(xl0, sy); ctx.lineTo(xr0, sy); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(186,204,238,0.07)';
      for (var st2 = 1; st2 <= 2; st2++) {
        var sy2 = y0 + (y1 - y0) * st2 / 3 + 1;
        ctx.beginPath(); ctx.moveTo(xl0, sy2); ctx.lineTo(xr0, sy2); ctx.stroke();
      }
      // 顶面：一条 6~9px 的受光带（井口冷光打在上面）—— 断面的"厚度"全靠它
      var capH = Math.max(6, Math.round(bm.th * 0.34));
      var capG = ctx.createLinearGradient(0, y0 - 3, 0, y0 + capH);
      capG.addColorStop(0, 'rgba(196,220,255,0.58)');
      capG.addColorStop(0.30, 'rgba(150,178,224,0.40)');
      capG.addColorStop(1, 'rgba(40,52,78,0)');
      ctx.fillStyle = capG;
      ctx.beginPath();
      ctx.moveTo(xl0 - 2, y0 - 3); ctx.lineTo(xr0 + 2, y0 - 3);
      ctx.lineTo(xr0, y0 + capH); ctx.lineTo(xl0, y0 + capH);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(226,240,255,0.70)';
      ctx.fillRect(xl0 - 1, y0 - 2, xr0 - xl0 + 2, 1);
      // 顶面与正面的交界：一条近黑（断面折角，光在折角上断掉）
      ctx.fillStyle = 'rgba(2,3,7,0.72)';
      ctx.fillRect(xl0, y0 + capH, xr0 - xl0, 1);
      // 梁下的落影（正面上的竖向渐变：越往下越暗）
      var us = ctx.createLinearGradient(0, y1 - 2, 0, y1 + 18);
      us.addColorStop(0, 'rgba(2,3,7,0.62)');
      us.addColorStop(1, 'rgba(2,3,7,0)');
      ctx.fillStyle = us;
      ctx.fillRect(xl1, y1 - 2, xr1 - xl1, 22);
      // 梁的侧棱：两条竖边各一道受光，断面的"厚度"才在两端收得住
      ctx.fillStyle = 'rgba(196,214,246,0.14)';
      ctx.fillRect(xl0, y0 + 2, 1, y1 - y0 - 2);
      ctx.fillRect(xr0 - 1, y0 + 2, 1, y1 - y0 - 2);
      // 底面：井底暖光照亮梁底（双向光的第二半）
      ctx.fillStyle = 'rgba(255,150,80,0.16)';
      ctx.fillRect(xl1, y1 - 2, xr1 - xl1, 1);
      ctx.fillStyle = 'rgba(255,176,104,0.08)';
      ctx.fillRect(xl1, y1 - 1, xr1 - xl1, 1);
      // 两端托石（梁是**插进**井壁的，不是漂着的）
      [-1, 1].forEach(function (side) {
        var bx2 = side < 0 ? xl1 : xr1;
        var out = side < 0 ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(bx2, y0 + 2);
        ctx.lineTo(bx2 + out * 12, y0 + 8);
        ctx.lineTo(bx2 + out * 14, y1 - 2);
        ctx.lineTo(bx2, y1 + 2);
        ctx.closePath();
        ctx.fillStyle = '#2b3346';
        ctx.fill();
        ctx.fillStyle = 'rgba(196,214,246,0.16)';
        ctx.fillRect(bx2 + (side < 0 ? 0 : -14), y0 + 2, 14, 1);
      });
      // 梁上挂着的铁环（从这道梁可以吊东西）
      if (bi2 !== 1) {
        var rx = bi2 === 0 ? W * 0.66 : W * 0.36;
        ctx.strokeStyle = 'rgba(16,20,28,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(rx, y1 + 3, 6, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(170,200,236,0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(rx, y1 + 3, 6, Math.PI * 0.85, Math.PI * 1.85); ctx.stroke();
      }
    }

    /* ============================================================
       ③ 两侧井壁（近景砌石）：更亮、更大、错缝，内缘一条冷棱光
       ============================================================ */
    function sidePier(side) {
      ctx.save();
      ctx.beginPath();
      if (side < 0) {
        ctx.moveTo(0, 0); ctx.lineTo(LT, 0); ctx.lineTo(LB, H); ctx.lineTo(0, H);
      } else {
        ctx.moveTo(W, 0); ctx.lineTo(RT, 0); ctx.lineTo(RB, H); ctx.lineTo(W, H);
      }
      ctx.closePath();
      ctx.clip();
      // 底色
      var pg = ctx.createLinearGradient(0, 0, 0, H);
      pg.addColorStop(0, '#1b2233');
      pg.addColorStop(0.5, '#171d2b');
      pg.addColorStop(1, '#0d1018');
      ctx.fillStyle = pg;
      ctx.fillRect(0, 0, W, H);
      /* 砌石（3.1.1 第二轮：分带 + 沿内缘剪切）
         ------------------------------------------------------------
         井壁是一块**斜着退远**的平面：它的竖缝必须与内缘平行，否则砖缝会
         和"井道边界"打架，读起来还是墙纸。做法是把整片绘制沿内缘斜率 shear
         （左 -0.2535 / 右 +0.2535），砖块就自然变成平行四边形；再按 4 带
         固定砖高（38 / 30 / 23 / 17）—— 近处砖大、远处砖小。 */
      var shear = (side < 0 ? (LT - LB) : (RT - RB)) / (0 - H);
      var NEAR_BANDS = [
        { y0: 470, y1: H, h: 38, bw: 96, dim: 0.00 },
        { y0: 330, y1: 470, h: 30, bw: 76, dim: 0.05 },
        { y0: 196, y1: 330, h: 23, bw: 58, dim: 0.11 },
        { y0: 0, y1: 196, h: 17, bw: 44, dim: 0.20 }
      ];
      ctx.save();
      ctx.transform(1, 0, shear, 1, 0, 0);
      for (var nb = 0; nb < NEAR_BANDS.length; nb++) {
        var NB = NEAR_BANDS[nb];
        var nrow = 0;
        for (var y = NB.y1; y > NB.y0 + 0.5; y -= NB.h) {
          var top = Math.max(NB.y0, y - NB.h);
          var hh = y - top;
          // 剪切空间里横向画满（device 侧由 clip 收口）
          var x0 = side < 0 ? -240 : (W - 320);
          var x1 = side < 0 ? 360 : (W + 240);
          ctx.fillStyle = 'rgba(2,3,7,0.95)';
          ctx.fillRect(x0, top, x1 - x0, hh);
          var bw = NB.bw;
          var off = (nrow & 1) ? Math.round(bw * 0.5) : 0;
          var bx = (side < 0 ? x0 : x1 - bw) + (side < 0 ? -off : off);
          var guard = 0;
          while (guard++ < 40) {
            if (side < 0 ? bx > x1 : bx + bw < x0) break;
            var hsh = bgHash(bx | 0, top | 0, seed + (side < 0 ? 71 : 97));
            var kk = 1 + (hsh * 2 - 1) * 0.10;
            // 井壁比远景亮一档（它离镜头更近）；靠近井道的一侧再多一点冷光
            var inner = ix(y, side);
            var nearInner = 1 - Math.min(1, Math.abs((side < 0 ? (bx + bw) : bx) - inner) / 120);
            var r1 = (44 * kk + 14 * nearInner) * (1 - NB.dim);
            var g1 = (54 * kk + 18 * nearInner) * (1 - NB.dim);
            var b1 = (76 * kk + 26 * nearInner) * (1 - NB.dim * 0.7);
            ctx.fillStyle = bgRGB(r1, g1, b1);
            ctx.fillRect(bx + 1, top + 1, bw - 2, hh - 2);
            ctx.fillStyle = 'rgba(200,224,255,' + (0.05 + 0.07 * hsh).toFixed(3) + ')';
            ctx.fillRect(bx + 1, top + 1, bw - 2, 1);
            ctx.fillStyle = 'rgba(0,0,0,' + (0.26 + 0.22 * hsh).toFixed(3) + ')';
            ctx.fillRect(bx + 1, top + hh - 2, bw - 2, 1);
            // 凿痕
            if (hsh > 0.28) {
              var hx = bx + 4 + hsh * Math.max(4, bw - 12);
              ctx.strokeStyle = 'rgba(0,0,0,0.22)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(hx, top + 4);
              ctx.lineTo(hx + 3, top + 6);
              ctx.lineTo(hx + 5, top + 5);
              ctx.stroke();
            }
            // 缺角
            if (hsh < 0.12) {
              ctx.fillStyle = 'rgba(2,3,7,0.9)';
              ctx.beginPath();
              ctx.moveTo(bx + 1, top + 1); ctx.lineTo(bx + 6, top + 1); ctx.lineTo(bx + 1, top + 6);
              ctx.closePath(); ctx.fill();
            }
            bx += (side < 0 ? bw : -bw);
          }
          nrow++;
        }
        // 腰线：出一道受光 + 一道投影，"带"才读得出来
        var wl0 = side < 0 ? -240 : (W - 320);
        var wl1 = side < 0 ? 360 : (W + 240);
        ctx.fillStyle = 'rgba(196,214,246,0.12)';
        ctx.fillRect(wl0, NB.y0, wl1 - wl0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.fillRect(wl0, NB.y0 + 1, wl1 - wl0, 2);
      }
      ctx.restore();
      // 内缘：沿透视斜边走的一条近黑深缝 + 一条冷棱光（井壁有厚度，光停在棱上）
      function edgePath(inset) {
        // inset > 0 表示往井壁**里面**退（远离井道）
        var out = side < 0 ? 1 : -1;
        ctx.beginPath();
        for (var y = 0; y <= H + 1; y += 6) {
          var x = ix(Math.min(H, y), side) + out * inset;
          if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      }
      edgePath(0);
      ctx.strokeStyle = 'rgba(2,3,7,0.92)';
      ctx.lineWidth = 7;
      ctx.stroke();
      // 棱光：紧贴井道那一侧（受井口冷光）
      edgePath(-1);
      ctx.strokeStyle = 'rgba(178,214,246,0.30)';
      ctx.lineWidth = 2;
      ctx.stroke();
      edgePath(-4);
      ctx.strokeStyle = 'rgba(178,214,246,0.10)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // 井壁内侧的遮蔽暗带（离井道越远越暗那一条已经由底色负责；这里补最靠边的 18px）
      edgePath(10);
      ctx.strokeStyle = 'rgba(2,3,7,0.55)';
      ctx.lineWidth = 18;
      ctx.stroke();
      // 井壁上部被井口冷光洗亮、下部沉进暗里
      bgFogV(ctx, 0, 0, W, H * 0.30, [60, 92, 140], 0.10, 0);
      bgFogV(ctx, 0, H * 0.62, W, H * 0.38, [2, 3, 8], 0, 0.40);
      ctx.restore();
    }
    sidePier(-1);
    sidePier(1);

    /* ============================================================
       ④ 双向光
       ------------------------------------------------------------
       井底暖橙（自下而上）与井口冷天光（自上而下）在中间相撞，
       中间那一圈必须是最暗的 —— 这才是"井"，不是"墙"。
       ============================================================ */
    // 井底暖光：一大团，从画面下沿往上打
    bgGlow(ctx, W * 0.5, H + 40, 470, 330, [255, 142, 66], 0.28, 0.14);
    bgGlow(ctx, W * 0.5, H + 6, 230, 140, [255, 186, 120], 0.26, 0.15);
    // 暖光在两侧井壁下沿的反照（受光面必须出现在能解释的地方）
    bgGlow(ctx, W * 0.16, H - 30, 150, 90, [255, 150, 80], 0.13, 0.05);
    bgGlow(ctx, W * 0.84, H - 30, 150, 90, [255, 150, 80], 0.13, 0.05);
    // 井口冷天光：一束从上往下漏的光
    bgShaft(ctx, W * 0.5, -30, W * 0.5, H * 0.62, 126, 70, BG_COLD, 0.085);
    bgGlow(ctx, W * 0.5, -20, 330, 150, [158, 202, 248], 0.14, 0.07);
    // 井口冷雾（向下 30%）：这是"上 = 光源"的唯一解释，必须看得见
    bgFogV(ctx, 0, 0, W, H * 0.30, [120, 168, 226], 0.16, 0);
    // 井底暖雾（向上 26%）：这是"下 = 光源"的唯一解释
    bgFogV(ctx, 0, H * 0.74, W, H * 0.26, [255, 150, 78], 0, 0.15);
    // 中间的死黑带：两束光都够不到（压住井道中段，让上下两端更亮）
    bgFogV(ctx, 0, H * 0.40, W, H * 0.22, [2, 3, 8], 0, 0.26);
    bgFogV(ctx, 0, H * 0.40, W, H * 0.22, [2, 3, 8], 0.26, 0);

    /* ============================================================
       ⑤ 铁件与故事：铁梯（贴左井壁）、垂链、吊桶、铁环、苔藓、草
       ============================================================ */
    // 铁梯：两根竖梁 + 一级级横档；横档间距随高度变密（透视）
    (function ladder() {
      var steps = 12;
      var yBot = 556, yTop = 96;
      function railX(y) { return ix(y, -1) - 22; }
      // 竖梁
      ctx.strokeStyle = 'rgba(14,17,24,0.95)';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(railX(yBot) - 7, yBot); ctx.lineTo(railX(yTop) - 7, yTop); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(railX(yBot) + 2, yBot); ctx.lineTo(railX(yTop) + 2, yTop); ctx.stroke();
      // 竖梁的受光棱
      ctx.strokeStyle = 'rgba(178,204,240,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(railX(yBot) - 8, yBot); ctx.lineTo(railX(yTop) - 8, yTop); ctx.stroke();
      // 横档：t 用 pow 让上方更密
      for (var s = 0; s <= steps; s++) {
        var t = Math.pow(s / steps, 1.35);
        var y = yBot + (yTop - yBot) * t;
        var x = railX(y);
        var wdt = 10 - Math.round(t * 3);
        ctx.fillStyle = 'rgba(16,20,28,0.95)';
        ctx.fillRect(x - 7, y, wdt, 2.6);
        ctx.fillStyle = 'rgba(178,204,240,0.20)';
        ctx.fillRect(x - 7, y, wdt, 1);
        // 井底暖光照在下侧
        ctx.fillStyle = 'rgba(255,150,80,0.10)';
        ctx.fillRect(x - 7, y + 2, wdt, 0.8);
        // 螺栓
        ctx.fillStyle = 'rgba(140,156,186,0.32)';
        ctx.fillRect(x - 7, y, 1, 1);
      }
      // 梯子的固定支架（贴井壁的两处）
      [yBot - 10, 300].forEach(function (y) {
        var x = railX(y);
        ctx.fillStyle = 'rgba(14,17,24,0.95)';
        ctx.fillRect(x - 12, y, 16, 3);
        ctx.fillStyle = 'rgba(178,204,240,0.14)';
        ctx.fillRect(x - 12, y, 16, 1);
      });
    })();

    // 垂链：从井口下来，两条（错开），一条挂吊桶
    bgChain(ctx, W * 0.42, -10, 418, { a: 0.78, link: 6, w: 3.2, ring: true });
    bgChain(ctx, W * 0.62, -10, 300, { a: 0.72, link: 6, w: 3.0 });
    // 吊桶（挂在短链上，桶身有铁箍、桶口受光）
    bgChain(ctx, W * 0.62, 300, 372, { a: 0.70, link: 4, w: 2.4 });
    (function bucket() {
      var bx = W * 0.62, by = 372;
      ctx.beginPath();
      ctx.moveTo(bx - 13, by);
      ctx.lineTo(bx + 13, by);
      ctx.lineTo(bx + 9, by + 26);
      ctx.lineTo(bx - 9, by + 26);
      ctx.closePath();
      ctx.fillStyle = 'rgba(34,30,28,0.96)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,176,212,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // 桶口：椭圆 + 冷光（桶口朝上，接井口的光）
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath(); ctx.ellipse(bx, by, 13, 4, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(186,214,250,0.34)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(bx, by, 13, 4, 0, 0, TAU); ctx.stroke();
      // 两道铁箍
      ctx.fillStyle = 'rgba(18,22,30,0.95)';
      ctx.fillRect(bx - 12, by + 8, 24, 2);
      ctx.fillRect(bx - 11, by + 17, 22, 2);
      ctx.fillStyle = 'rgba(178,204,240,0.16)';
      ctx.fillRect(bx - 12, by + 8, 24, 1);
      // 桶底吃井底暖光
      ctx.fillStyle = 'rgba(255,150,80,0.14)';
      ctx.fillRect(bx - 9, by + 24, 18, 2);
    })();

    // 井壁上的铁环（三枚，铁件要成组出现才像"有人用过"）
    [[0.30, 232, -1], [0.72, 452, 1], [0.26, 430, -1]].forEach(function (q) {
      var rx = ix(q[1], q[2]) - q[2] * 26;
      var ry = q[1];
      ctx.strokeStyle = 'rgba(14,17,24,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(rx, ry, 7, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(178,204,240,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(rx, ry, 7, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke();
      // 固定铁板的投影
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(rx - 5, ry + 7, 10, 2);
    });

    // 渗水 + 苔藓（下三分之一，井壁最潮的地方）：苔藓跟着砖缝长
    (function mossAndWeeds() {
      ctx.save();
      shaftPath();
      ctx.clip();
      for (var m = 0; m < 14; m++) {
        var mx = LB + 40 + ((m * 137) % (RB - LB - 80));
        var my = H * 0.62 + ((m * 79) % Math.round(H * 0.33));
        var mw = 8 + (m % 4) * 5;
        ctx.fillStyle = m % 3 === 0 ? 'rgba(86,124,96,0.26)' : 'rgba(70,104,84,0.20)';
        ctx.fillRect(mx, my, mw, 2);
        ctx.fillRect(mx + 2, my - 2, Math.max(2, mw - 6), 2);
        ctx.fillStyle = 'rgba(150,200,150,0.10)';
        ctx.fillRect(mx + 1, my - 2, 2, 1);
      }
      // 砖缝里长出来的草：一撮 3~5 根，带一点暖（井底的光照到它）
      for (var g2 = 0; g2 < 7; g2++) {
        var gx = LB + 30 + ((g2 * 191) % (RB - LB - 60));
        var gy = H * 0.70 + ((g2 * 53) % Math.round(H * 0.26));
        ctx.strokeStyle = g2 % 2 ? 'rgba(124,160,120,0.42)' : 'rgba(150,186,138,0.34)';
        ctx.lineWidth = 1;
        for (var b2 = 0; b2 < 4; b2++) {
          var dx = (b2 - 1.5) * 1.6;
          ctx.beginPath();
          ctx.moveTo(gx + dx, gy);
          ctx.quadraticCurveTo(gx + dx * 2.4, gy - 4, gx + dx * 3.2, gy - 6 - (b2 % 2));
          ctx.stroke();
        }
      }
      // 井壁上的水痕（竖向细亮线，只在苔藓带附近）
      for (var w3 = 0; w3 < 5; w3++) {
        var wx = LB + 70 + ((w3 * 233) % (RB - LB - 140));
        ctx.fillStyle = 'rgba(120,160,200,0.05)';
        ctx.fillRect(wx, H * 0.55, 2, H * 0.34);
      }
      ctx.restore();
    })();

    /* ============================================================
       ⑥ 中央铁笼吊灯（井里唯一的主光源）+ 体积光锥
       ============================================================ */
    bgChain(ctx, W * 0.5, -10, 262, { a: 0.82, link: 6, w: 3.4 });
    // 灯的光晕（先铺，灯体压在光上）
    bgGlow(ctx, W * 0.5, 300, 210, 210, [150, 200, 250], 0.11, 0.055);
    bgGlow(ctx, W * 0.5, 300, 84, 84, [190, 226, 255], 0.16, 0.10);
    // 体积光锥：从灯往下张开的锥（冷白），用 bgShaft 反过来画（上窄下宽）
    (function cone() {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var n = 30;
      for (var i = 0; i < n; i++) {
        var t0 = i / n, t1 = (i + 1) / n;
        var ya = 300 + 300 * t0, yb = 300 + 300 * t1;
        var wa = 12 + 96 * t0, wb = 12 + 96 * t1;
        var aa = 0.085 * (1 - t0 * 0.9);
        if (aa < 0.002) continue;
        var g = ctx.createLinearGradient(W * 0.5 - wa, 0, W * 0.5 + wa, 0);
        g.addColorStop(0, 'rgba(170,214,255,0)');
        g.addColorStop(0.5, 'rgba(170,214,255,' + aa + ')');
        g.addColorStop(1, 'rgba(170,214,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(W * 0.5 - wa, ya); ctx.lineTo(W * 0.5 + wa, ya);
        ctx.lineTo(W * 0.5 + wb, yb); ctx.lineTo(W * 0.5 - wb, yb);
        ctx.closePath(); ctx.fill();
      }
      // 锥底在地面上的那一摊（灯照到井底/平台）
      ctx.restore();
    })();
    bgGlow(ctx, W * 0.5, 588, 120, 26, [190, 226, 255], 0.10, 0.05);
    // 铁笼本体：上小下大，八根竖骨 + 两道箍 + 顶上吊环
    (function cage() {
      var cx = W * 0.5, top = 262, bot = 344;
      var g = ctx.createLinearGradient(cx, top, cx, bot);
      g.addColorStop(0, 'rgba(10,14,20,0.62)');
      g.addColorStop(1, 'rgba(10,14,20,0.28)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx - 16, top); ctx.lineTo(cx + 16, top);
      ctx.lineTo(cx + 26, bot); ctx.lineTo(cx - 26, bot);
      ctx.closePath(); ctx.fill();
      // 笼内的灯芯：两段（焰心 + 外焰）
      ctx.fillStyle = 'rgba(236,250,255,0.92)';
      ctx.beginPath(); ctx.ellipse(cx, (top + bot) / 2 + 4, 4.6, 12, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(170,220,255,0.55)';
      ctx.beginPath(); ctx.ellipse(cx, (top + bot) / 2 + 4, 8, 18, 0, 0, TAU); ctx.fill();
      // 竖骨（8 根，边缘的细、中间的粗）+ 两道箍
      ctx.strokeStyle = 'rgba(16,20,28,0.95)';
      for (var b3 = 0; b3 < 8; b3++) {
        var tt = b3 / 7;
        var xTop = cx - 16 + 32 * tt, xBot = cx - 26 + 52 * tt;
        ctx.lineWidth = (tt < 0.12 || tt > 0.88) ? 1.2 : 2.2;
        ctx.beginPath();
        ctx.moveTo(xTop, top);
        ctx.lineTo(xBot, bot);
        ctx.stroke();
      }
      [top + 3, (top + bot) / 2, bot - 3].forEach(function (y3, i3) {
        var span = 16 + 10 * (i3 / 2);
        ctx.lineWidth = i3 === 1 ? 2.4 : 2;
        ctx.beginPath();
        ctx.moveTo(cx - span, y3); ctx.lineTo(cx + span, y3);
        ctx.stroke();
        // 箍的受光边（冷光）
        ctx.strokeStyle = 'rgba(186,214,250,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - span, y3 - 1); ctx.lineTo(cx + span, y3 - 1);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(16,20,28,0.95)';
      });
      // 顶上的吊环 + 底盘的暖反光
      ctx.strokeStyle = 'rgba(16,20,28,0.95)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(cx, top - 4, 5, Math.PI, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,176,104,0.20)';
      ctx.fillRect(cx - 24, bot, 48, 1);
      ctx.fillStyle = 'rgba(255,176,104,0.10)';
      ctx.fillRect(cx - 20, bot + 1, 40, 1);
    })();

    // 空中浮尘（井道里有光就有尘）
    bgDust(ctx, W, H, seed + 21, [[200, 224, 255], [255, 200, 150]], 44);

    /* ============================================================
       ⑦ 近景画框：左右两根很暗的井壁柱（带虚焦暗边）
       ============================================================ */
    (function frame() {
      [-1, 1].forEach(function (side) {
        var inner = side < 0 ? FL : FR;
        var g = ctx.createLinearGradient(side < 0 ? 0 : W, 0, side < 0 ? FL : FR, 0);
        g.addColorStop(0, 'rgba(2,3,7,0.96)');
        g.addColorStop(0.55, 'rgba(4,6,11,0.90)');
        g.addColorStop(0.86, 'rgba(6,9,16,0.60)');
        g.addColorStop(1, 'rgba(8,12,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(side < 0 ? 0 : inner, 0, 46, H);
        // 粗凿痕：近景会有虚焦，所以只给几条大笔触，不给细节
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        for (var i = 0; i < 5; i++) {
          var y = 40 + i * 118;
          ctx.fillRect(side < 0 ? 6 : inner + 8, y, 24, 3);
        }
        ctx.fillStyle = 'rgba(120,150,200,0.06)';
        ctx.fillRect(side < 0 ? 2 : inner + 2, 0, 2, H);
        // 2px 半透明暗边 = 虚焦的边缘（近景永远不锐）
        ctx.fillStyle = 'rgba(2,3,7,0.55)';
        ctx.fillRect(side < 0 ? FL - 2 : FR, 0, 2, H);
      });
    })();

    // 井口两个死角的蛛网（荒废感的低成本来源：只用细线，不占对象）
    (function webs() {
      [[W * 0.30, 4, 1], [W * 0.70, 4, -1]].forEach(function (q) {
        var cx = q[0], cy = q[1], dir = q[2];
        ctx.save();
        ctx.strokeStyle = 'rgba(190,210,235,0.10)';
        ctx.lineWidth = 0.8;
        // 三根放射 + 三段弧
        for (var i = 0; i < 3; i++) {
          var a = (Math.PI / 2) * (i / 2) + (dir < 0 ? Math.PI / 2 : 0);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
          ctx.stroke();
        }
        for (var r = 10; r <= 30; r += 10) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, dir < 0 ? Math.PI : -Math.PI / 2, dir < 0 ? Math.PI * 1.5 : 0);
          ctx.stroke();
        }
        ctx.restore();
      });
    })();

    // 井口的一点点"天"：顶部中央一道极淡的冷白（这是唯一能解释天光来源的地方）
    var sky = ctx.createLinearGradient(0, 0, 0, 72);
    sky.addColorStop(0, 'rgba(198,226,255,0.24)');
    sky.addColorStop(0.5, 'rgba(180,214,255,0.09)');
    sky.addColorStop(1, 'rgba(180,214,255,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(W * 0.30, 0, W * 0.40, 72);
  }

function bgMechOverlay(ctx, W, H, mech) {
    var G = H - 10;
    if (mech === 'collapse') {
      // 塌陷：从上往下裂开的三道口子，缝里漏出暖金 —— 只在上半屏
      var cracks = [
        [86, 12, 150, 31], [286, 4, 190, 47], [512, 10, 150, 53],
        [740, 6, 170, 29], [920, 16, 150, 41]
      ];
      for (var i = 0; i < cracks.length; i++) {
        var cx0 = cracks[i][0], cy0 = cracks[i][1];
        var len = cracks[i][2], sd = cracks[i][3];
        // 缝里的暖金光（先铺，裂缝压在上面）
        var rnd = bgRnd(sd);
        var px = cx0, py = cy0, ang = Math.PI * 0.5 + (rnd() - 0.5) * 0.4;
        for (var k = 0; k < 7; k++) {
          ang += (rnd() - 0.5) * 0.5;
          var nx = px + Math.cos(ang) * len / 7;
          var ny = py + Math.sin(ang) * len / 7;
          bgGlow(ctx, (px + nx) / 2, (py + ny) / 2, 26, 30, [255, 196, 120], 0.055, 0.03);
          px = nx; py = ny;
        }
        bgCrack(ctx, cx0, cy0, len, sd, 0.7, 0.10);
      }
      // 落灰 / 碎石（小点，不压脚下）
      var rnd2 = bgRnd(77);
      for (var d = 0; d < 26; d++) {
        var dx = 40 + rnd2() * (W - 80);
        var dy = 40 + rnd2() * 300;
        ctx.fillStyle = 'rgba(255,200,140,' + (0.05 + rnd2() * 0.09) + ')';
        ctx.fillRect(Math.round(dx), Math.round(dy), rnd2() < 0.3 ? 2 : 1, 1);
      }
    } else if (mech === 'hold') {
      // 守点：墙上的契约印记（不是"压在脚下"的半圈）+ 两根极淡的光柱
      var cx = W / 2, cy = 330;
      bgGlow(ctx, cx, cy, 210, 210, [130, 230, 226], 0.035, 0.02);
      ctx.strokeStyle = 'rgba(120,232,222,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 118, 0, BG_TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120,232,222,0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 132, 0, BG_TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 86, 0, BG_TAU);
      ctx.stroke();
      // 八枚符文（短线 + 点）
      for (var r = 0; r < 8; r++) {
        var a = (r / 8) * BG_TAU;
        var rx = cx + Math.cos(a) * 118;
        var ry = cy + Math.sin(a) * 118;
        ctx.strokeStyle = 'rgba(160,246,236,0.20)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(rx - Math.cos(a) * 7, ry - Math.sin(a) * 7);
        ctx.lineTo(rx + Math.cos(a) * 7, ry + Math.sin(a) * 7);
        ctx.stroke();
        ctx.fillStyle = 'rgba(190,255,246,0.22)';
        ctx.fillRect(Math.round(rx) - 1, Math.round(ry) - 1, 2, 2);
      }
      // 两根从地面升起的极淡光柱（守住这一间）
      bgShaft(ctx, cx - 210, G + 20, cx - 210, 250, 30, 16, [130, 220, 232], 0.035);
      bgShaft(ctx, cx + 210, G + 20, cx + 210, 250, 30, 16, [130, 220, 232], 0.035);
    } else if (mech === 'timed') {
      // 限时：顶棚的光漏 —— 一道斜下的暖金光，边界柔到看不出形状
      bgShaft(ctx, 640, -40, 540, G - 20, 36, 150, [255, 206, 140], 0.065);
      bgShaft(ctx, 664, -40, 596, G - 60, 16, 70, [255, 206, 140], 0.05);
      // 漏光处的一段破裂石檐
      ctx.fillStyle = 'rgba(10,13,20,0.9)';
      for (var q = 0; q < 5; q++) {
        ctx.fillRect(604 + q * 17, 40 + (q % 2) * 7, 15, 6 + (q % 3) * 4);
      }
      ctx.fillStyle = 'rgba(255,206,140,0.13)';
      for (var q2 = 0; q2 < 5; q2++) {
        ctx.fillRect(604 + q2 * 17, 40 + (q2 % 2) * 7 + 5 + (q2 % 3) * 4, 15, 1);
      }
      // 空气里的光尘
      var rnd3 = bgRnd(913);
      for (var p = 0; p < 26; p++) {
        var px2 = 540 + rnd3() * 170;
        var py2 = 60 + rnd3() * 380;
        ctx.fillStyle = 'rgba(255,214,150,' + (0.05 + rnd3() * 0.10) + ')';
        ctx.fillRect(Math.round(px2), Math.round(py2), 1, 1);
      }
    }
  }

  /* ---------- 房型 → 底图（族 + 变化 + 机制覆盖） ---------- */
var BG_ROOM = {
    start:  { fam: 'hall',  variant: 'door' },
    enemy:  { fam: 'hall',  variant: 'plain' },
    elite:  { fam: 'grand', variant: 'elite' },
    mirror: { fam: 'grand', variant: 'mirror' },
    boss:   { fam: 'grand', variant: 'boss' },
    treasure: { fam: 'calm', variant: 'chest' },
    shrine: { fam: 'calm',  variant: 'shrine' },
    shop:   { fam: 'calm',  variant: 'shop' },
    rest:   { fam: 'calm',  variant: 'rest' },
    event:  { fam: 'calm',  variant: 'event' }
  };

  /**
   * 房型变化：只加"这里是什么地方"的一件**有形的东西**（不是一团模糊光斑），
   * 不改构图。静室族左侧 210px 一律不画（属性面板常驻）。
   */
function bgVariant(ctx, W, H, variant) {
    var G = H - 10;
    if (variant === 'door') {
      // 入口：正中一道铁箍木门，门缝里漏冷青（与走廊同族）
      bgDoor(ctx, 512, 424, G, 54, 92, { seed: 828 });
    } else if (variant === 'elite') {
      // 精英：祭坛上覆一块金线织锦（暗金）+ 两座落地金烛台
      var AY2 = G - 58, AX2 = 512 - 106;
      bgGlow(ctx, 512, AY2 - 6, 160, 130, BG_WARM, 0.06, 0.04);
      // 织锦：从台面板垂到台脚，两侧收一点
      ctx.beginPath();
      ctx.moveTo(AX2 + 4, AY2 - 10);
      ctx.lineTo(AX2 + 208, AY2 - 10);
      ctx.lineTo(AX2 + 198, AY2 + 22);
      ctx.lineTo(AX2 + 16, AY2 + 22);
      ctx.closePath();
      var cg = ctx.createLinearGradient(0, AY2 - 10, 0, AY2 + 22);
      cg.addColorStop(0, 'rgba(92,70,40,0.92)');
      cg.addColorStop(0.45, 'rgba(66,50,32,0.92)');
      cg.addColorStop(1, 'rgba(40,32,24,0.92)');
      ctx.fillStyle = cg;
      ctx.fill();
      for (var fb = 1; fb < 5; fb++) {
        ctx.fillStyle = fb % 2 ? 'rgba(0,0,0,0.20)' : 'rgba(255,226,180,0.06)';
        ctx.fillRect(AX2 + 4 + 204 * fb / 5, AY2 - 9, 1, 30);
      }
      ctx.strokeStyle = 'rgba(226,190,120,0.34)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // 纹章：金环 + 交叉双剑
      ctx.strokeStyle = 'rgba(232,196,126,0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(512, AY2 + 4, 12, 0, BG_TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(505, AY2 + 11);
      ctx.lineTo(519, AY2 - 3);
      ctx.moveTo(505, AY2 - 3);
      ctx.lineTo(519, AY2 + 11);
      ctx.stroke();
      // 两座落地金烛台（有石座、有铁杆、有金盘）
      function candel(x) {
        ctx.fillStyle = 'rgba(44,46,54,0.98)';
        ctx.beginPath();
        ctx.ellipse(x, G - 3, 20, 6, 0, 0, BG_TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(198,214,244,0.10)';
        ctx.beginPath();
        ctx.ellipse(x, G - 6, 18, 5, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(30,28,26,0.98)';
        ctx.fillRect(x - 3, G - 100, 6, 96);
        ctx.fillStyle = 'rgba(220,182,112,0.30)';
        ctx.fillRect(x - 3, G - 100, 1, 96);
        ctx.fillStyle = 'rgba(220,182,112,0.22)';
        ctx.fillRect(x - 7, G - 62, 14, 4);
        ctx.fillStyle = 'rgba(76,60,38,0.98)';
        ctx.fillRect(x - 18, G - 104, 36, 5);
        ctx.fillStyle = 'rgba(230,194,126,0.32)';
        ctx.fillRect(x - 18, G - 104, 36, 1);
        bgCandle(ctx, x - 12, G - 104, 14, 0.9);
        bgCandle(ctx, x, G - 104, 18, 1.0);
        bgCandle(ctx, x + 12, G - 104, 11, 0.85);
        bgGlow(ctx, x, G - 118, 96, 132, BG_WARM, 0.085, 0.05);
        bgGlow(ctx, x, G - 4, 90, 18, BG_WARM, 0.09, 0.06);
      }
      candel(352);
      candel(672);
    } else if (variant === 'mirror') {
      // 镜像：半空里三枚有棱有面的紫色碎片（带高光边与一点反光）
      var shards = [[330, 196, 1.0], [386, 246, 0.72], [300, 274, 0.55]];
      for (var i = 0; i < shards.length; i++) {
        var sx = shards[i][0], sy = shards[i][1], ss = shards[i][2];
        var hw = 20 * ss, hh = 42 * ss;
        bgGlow(ctx, sx, sy, 54 * ss, 66 * ss, [150, 120, 255], 0.085, 0.05);
        ctx.beginPath();
        ctx.moveTo(sx, sy - hh);
        ctx.lineTo(sx + hw, sy - hh * 0.2);
        ctx.lineTo(sx + hw * 0.5, sy + hh * 0.8);
        ctx.lineTo(sx - hw * 0.6, sy + hh * 0.55);
        ctx.lineTo(sx - hw, sy - hh * 0.35);
        ctx.closePath();
        var sg = ctx.createLinearGradient(sx - hw, sy - hh, sx + hw, sy + hh);
        sg.addColorStop(0, 'rgba(178,150,255,0.42)');
        sg.addColorStop(0.5, 'rgba(96,74,170,0.34)');
        sg.addColorStop(1, 'rgba(48,32,86,0.40)');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(206,186,255,0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(240,232,255,0.30)';
        ctx.beginPath();
        ctx.moveTo(sx - hw * 0.5, sy - hh * 0.45);
        ctx.lineTo(sx + hw * 0.35, sy - hh * 0.15);
        ctx.stroke();
      }
    } else if (variant === 'boss') {
      // 层主：祭坛覆暗红巨幔 + 黑铁王冠纹章 + 台阶上的红纹 + 一层极淡血光
      var AY3 = G - 58, AX3 = 512 - 106;
      bgGlow(ctx, 512, AY3 - 20, 260, 230, [220, 70, 84], 0.065, 0.04);
      // 幔：比台子宽，垂到台阶上
      ctx.beginPath();
      ctx.moveTo(AX3 - 26, AY3 - 14);
      ctx.lineTo(AX3 + 238, AY3 - 14);
      ctx.lineTo(AX3 + 224, G - 26);
      ctx.lineTo(AX3 + 208, G - 34);
      ctx.lineTo(AX3 + 196, G - 26);
      ctx.lineTo(AX3 + 16, G - 26);
      ctx.lineTo(AX3 + 4, G - 34);
      ctx.lineTo(AX3 - 12, G - 26);
      ctx.closePath();
      var bg3 = ctx.createLinearGradient(0, AY3 - 14, 0, G - 26);
      bg3.addColorStop(0, 'rgba(82,26,32,0.95)');
      bg3.addColorStop(0.42, 'rgba(58,18,24,0.95)');
      bg3.addColorStop(0.85, 'rgba(38,12,17,0.95)');
      bg3.addColorStop(1, 'rgba(26,8,12,0.95)');
      ctx.fillStyle = bg3;
      ctx.fill();
      for (var fb3 = 1; fb3 < 6; fb3++) {
        ctx.fillStyle = fb3 % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(255,150,140,0.04)';
        ctx.fillRect(AX3 - 26 + 264 * fb3 / 6, AY3 - 12, 1, G - AY3 - 12);
      }
      ctx.strokeStyle = 'rgba(255,170,150,0.18)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // 布面上的褶：亮暗交替的竖条 + 布边的一道暗（布才有厚度）
      for (var pf2 = 0; pf2 < 7; pf2++) {
        var pfx = AX3 - 20 + (264 / 7) * (pf2 + 0.5);
        ctx.fillStyle = pf2 % 2 ? 'rgba(0,0,0,0.16)' : 'rgba(255,160,150,0.035)';
        ctx.fillRect(pfx, AY3 - 12, 3, G - 26 - AY3 + 12);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(AX3 - 26, G - 29, 264, 4);
      // 黑铁王冠
      var kx = 512, ky = AY3 + 6;
      ctx.strokeStyle = 'rgba(30,26,28,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(kx - 20, ky + 10);
      ctx.lineTo(kx - 20, ky - 8);
      ctx.lineTo(kx - 10, ky);
      ctx.lineTo(kx, ky - 14);
      ctx.lineTo(kx + 10, ky);
      ctx.lineTo(kx + 20, ky - 8);
      ctx.lineTo(kx + 20, ky + 10);
      ctx.closePath();
      ctx.fillStyle = 'rgba(26,20,22,0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,120,110,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // 台阶上的红纹
      ctx.strokeStyle = 'rgba(255,120,120,0.16)';
      ctx.lineWidth = 1.2;
      for (var r = 0; r < 3; r++) {
        ctx.beginPath();
        ctx.moveTo(512 - 80 + r * 80, G - 2);
        ctx.lineTo(512 - 50 + r * 50, G - 26);
        ctx.stroke();
      }
      // 两侧墙上的红色符文（远离脚下）
      for (var b2 = 0; b2 < 2; b2++) {
        var bx3 = 250 + b2 * 524;
        ctx.strokeStyle = 'rgba(255,110,110,0.15)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx3, 250);
        ctx.lineTo(bx3 + 14, 268);
        ctx.lineTo(bx3 - 4, 286);
        ctx.stroke();
        bgGlow(ctx, bx3 + 4, 268, 34, 40, [255, 90, 90], 0.045, 0.025);
      }
    } else if (variant === 'chest') {
      // 宝箱：高处一盏暖灯 + 地面一圈暖光（宝箱本体由游戏画，背景不摆台子抢位）
      var px = 762;
      bgChain(ctx, px, 236, 318, { a: 0.55, link: 4, w: 2.4 });
      bgGlow(ctx, px, 336, 110, 130, BG_WARM, 0.12, 0.075);
      ctx.fillStyle = 'rgba(24,22,22,0.95)';
      ctx.beginPath();
      ctx.moveTo(px - 16, 326);
      ctx.lineTo(px + 16, 326);
      ctx.lineTo(px + 10, 346);
      ctx.lineTo(px - 10, 346);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,54,46,0.95)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,214,150,0.72)';
      ctx.beginPath();
      ctx.ellipse(px, 337, 8, 9, 0, 0, BG_TAU);
      ctx.fill();
      bgGlow(ctx, px, 338, 46, 46, BG_WARM, 0.20, 0.14);
      bgGlow(ctx, px, G - 6, 130, 22, BG_WARM, 0.11, 0.075);
      // 墙上一小段暖色的光斑（说明灯是真在发光的）
      bgGlow(ctx, px, 300, 90, 120, BG_WARM, 0.05, 0.03);
    } else if (variant === 'shrine') {
      // 祭坛：墙上一座冷青壁龛 + 一圈符文（祭坛本体由游戏画，背景只在墙上做文章）
      var ax = 764;
      bgGlow(ctx, ax, 380, 150, 190, [130, 230, 226], 0.075, 0.045);
      // 壁龛：小尖拱 + 深底 + 里面一枚悬浮的符文
      bgArchPath(ctx, ax, 424, 40, 34, 486);
      ctx.fillStyle = 'rgba(6,10,15,0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,232,222,0.28)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(38,44,58,0.98)';
      ctx.fillRect(ax - 50, 486, 100, 8);
      ctx.fillStyle = 'rgba(196,212,244,0.10)';
      ctx.fillRect(ax - 50, 486, 100, 1);
      // 符文：环 + 三角 + 两个点
      ctx.strokeStyle = 'rgba(160,246,236,0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(ax, 444, 15, 0, BG_TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax, 432);
      ctx.lineTo(ax + 9, 452);
      ctx.lineTo(ax - 9, 452);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = 'rgba(190,255,246,0.35)';
      ctx.fillRect(ax - 1, 436, 2, 2);
      ctx.fillRect(ax - 1, 455, 2, 2);
      bgGlow(ctx, ax, 444, 42, 44, [130, 230, 226], 0.16, 0.11);
      // 龛下墙面被冷光照到的一小片 + 地面一摊
      bgGlow(ctx, ax, 470, 96, 100, [130, 230, 226], 0.035, 0.02);
      bgGlow(ctx, ax, G - 6, 120, 20, [130, 230, 226], 0.055, 0.035);
    } else if (variant === 'shop') {
      // 商店：右侧一组木货架 + 两盏暖灯 + 瓶瓶罐罐（"有人在这儿做生意"）
      var gx = 792;
      bgGlow(ctx, gx, 330, 190, 210, BG_WARM, 0.06, 0.04);
      // 货架两层
      function rack(y) {
        ctx.fillStyle = 'rgba(38,30,26,0.98)';
        ctx.fillRect(gx - 96, y, 192, 7);
        ctx.fillStyle = 'rgba(255,206,150,0.10)';
        ctx.fillRect(gx - 96, y, 192, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(gx - 96, y + 6, 192, 2);
        ctx.fillStyle = 'rgba(26,22,20,0.95)';
        ctx.fillRect(gx - 92, y + 7, 5, 16);
        ctx.fillRect(gx + 87, y + 7, 5, 16);
      }
      rack(392);
      rack(462);
      // 瓶子（低饱和的琥珀 / 青绿 / 紫）：有瓶肩与瓶颈，不是一个色条
      var bottles = [[-72, 21, 8, [120, 88, 40]], [-50, 27, 7, [40, 86, 78]],
        [-22, 17, 9, [96, 60, 92]], [12, 25, 8, [116, 92, 44]],
        [42, 19, 7, [60, 78, 104]], [70, 23, 9, [92, 52, 46]]];
      for (var bI = 0; bI < bottles.length; bI++) {
        var bx2 = gx + bottles[bI][0];
        var bh2 = bottles[bI][1];
        var bw2 = bottles[bI][2];
        var bc = bottles[bI][3];
        var yb = bottles[bI][0] < 20 ? 392 : 462;
        var top = yb - bh2;
        ctx.fillStyle = bgRGB(bc[0] * 0.78, bc[1] * 0.78, bc[2] * 0.78, 0.92);
        ctx.beginPath();
        ctx.moveTo(bx2 - bw2 / 2, yb);
        ctx.lineTo(bx2 - bw2 / 2, top + 6);
        ctx.quadraticCurveTo(bx2 - bw2 / 2, top + 1, bx2 - 2, top + 1);
        ctx.lineTo(bx2 - 2, top - 5);
        ctx.lineTo(bx2 + 2, top - 5);
        ctx.lineTo(bx2 + 2, top + 1);
        ctx.quadraticCurveTo(bx2 + bw2 / 2, top + 1, bx2 + bw2 / 2, top + 6);
        ctx.lineTo(bx2 + bw2 / 2, yb);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,220,170,0.14)';
        ctx.fillRect(bx2 - bw2 / 2 + 1, top + 5, 1, bh2 - 7);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(bx2 - bw2 / 2, yb - 2, bw2, 2);
      }
      // 两盏吊灯（暖）
      for (var lz = 0; lz < 2; lz++) {
        var lx = gx - 56 + lz * 112;
        bgChain(ctx, lx, 236, 296, { a: 0.45, link: 4, w: 2.2 });
        ctx.fillStyle = 'rgba(26,24,24,0.95)';
        ctx.beginPath();
        ctx.moveTo(lx - 10, 306);
        ctx.lineTo(lx + 10, 306);
        ctx.lineTo(lx + 6, 320);
        ctx.lineTo(lx - 6, 320);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,214,150,0.66)';
        ctx.beginPath();
        ctx.ellipse(lx, 312, 5, 6, 0, 0, BG_TAU);
        ctx.fill();
        bgGlow(ctx, lx, 312, 54, 64, BG_WARM, 0.13, 0.09);
      }
      bgGlow(ctx, gx, G - 6, 150, 22, BG_WARM, 0.10, 0.07);
    } else if (variant === 'rest') {
      // 休整：一条卷起来的铺盖 + 将熄的余烬 + 支在墙边的长矛（篝火本体由游戏画）
      var fx = 700, fy = G - 8;
      // 铺盖
      ctx.fillStyle = 'rgba(42,37,34,0.96)';
      ctx.beginPath();
      ctx.ellipse(540, G - 10, 52, 12, 0, 0, BG_TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(198,176,146,0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(540, G - 10, 52, 12, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.fillStyle = 'rgba(24,21,20,0.9)';
      ctx.fillRect(490, G - 13, 100, 3);
      // 铺盖上的两道褶
      ctx.strokeStyle = 'rgba(0,0,0,0.30)';
      ctx.beginPath();
      ctx.moveTo(516, G - 20);
      ctx.lineTo(514, G - 3);
      ctx.moveTo(566, G - 20);
      ctx.lineTo(568, G - 3);
      ctx.stroke();
      // 余烬：火塘本体留白，只在地上给一摊将熄的暖光与几点火星
      bgGlow(ctx, fx, fy - 4, 130, 70, [255, 140, 70], 0.075, 0.05);
      bgGlow(ctx, fx, G - 4, 170, 22, [255, 150, 80], 0.10, 0.065);
      var rnd = bgRnd(444);
      for (var e = 0; e < 12; e++) {
        var ex = fx - 24 + rnd() * 48;
        var ey = fy - 3 + rnd() * 5;
        ctx.fillStyle = 'rgba(255,' + (110 + rnd() * 70 | 0) + ',60,' + (0.22 + rnd() * 0.4) + ')';
        ctx.fillRect(Math.round(ex), Math.round(ey), 1, 1);
      }
      // 几块围火的石头（半圈，低对比）
      for (var s2 = 0; s2 < 6; s2++) {
        var a2 = Math.PI + (s2 / 5) * Math.PI;
        var sx2 = fx + Math.cos(a2) * 40;
        var sy2 = fy + Math.sin(a2) * 10 - 3;
        ctx.fillStyle = 'rgba(52,50,50,0.98)';
        ctx.beginPath();
        ctx.ellipse(sx2, sy2, 7, 5, 0, 0, BG_TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(198,214,244,0.09)';
        ctx.beginPath();
        ctx.ellipse(sx2, sy2 - 2, 5, 2, 0, Math.PI, 0);
        ctx.fill();
      }
      // 支在墙边的长矛（"有人在这里歇过"）
      ctx.strokeStyle = 'rgba(28,26,26,0.95)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(852, G);
      ctx.lineTo(890, G - 122);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(198,214,244,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(852, G);
      ctx.lineTo(890, G - 122);
      ctx.stroke();
      ctx.fillStyle = 'rgba(96,100,110,0.42)';
      ctx.beginPath();
      ctx.moveTo(890, G - 122);
      ctx.lineTo(897, G - 106);
      ctx.lineTo(886, G - 104);
      ctx.closePath();
      ctx.fill();
    } else if (variant === 'event') {
      // 事件：墙上裂开的一道紫缝（有缝、有光、有浮起的碎片），远离左侧 HUD
      var cx0 = 812, cy0 = 150;
      bgGlow(ctx, cx0 - 20, cy0 + 120, 150, 190, [150, 120, 255], 0.05, 0.03);
      // 裂缝：一段折线，缝里发紫
      var rnd = bgRnd(881);
      var px = cx0, py = cy0, ang = Math.PI * 0.5;
      var pts = [[px, py]];
      for (var i = 0; i < 8; i++) {
        ang += (rnd() - 0.5) * 0.55;
        px += Math.cos(ang) * 14;
        py += Math.sin(ang) * 14;
        pts.push([px, py]);
      }
      ctx.strokeStyle = 'rgba(2,2,6,0.92)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(176,150,255,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
      // 浮起的紫色碎片
      var shard = [[cx0 + 46, cy0 + 60], [cx0 - 52, cy0 + 118], [cx0 + 30, cy0 + 176]];
      for (var s = 0; s < shard.length; s++) {
        var sx = shard[s][0], sy = shard[s][1];
        ctx.beginPath();
        ctx.moveTo(sx, sy - 8);
        ctx.lineTo(sx + 5, sy + 2);
        ctx.lineTo(sx - 4, sy + 6);
        ctx.closePath();
        ctx.fillStyle = 'rgba(150,120,255,0.30)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(200,180,255,0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
        bgGlow(ctx, sx, sy, 30, 30, [150, 120, 255], 0.06, 0.04);
      }
    }
  }

  /**
   * 生成一张背景：type 为房型（或 'tower'），mech 为机制（可为空）
   * 返回可直接交给 canvasTex / tex 的 draw(ctx, W, H)
   */
function bgDraw(type, mech) {
    return function (ctx, W, H) {
      /* ---------- 3.1.1 高清化：设计坐标 1024×576，纹理由视口定档 ----------
         所有构图的坐标、石缝宽度、券石数量、线脚粗细都是按 1024×576 推敲出来的，
         一个都不改。这里只在**最外层**做一次等比变换：1280×720 档 = ×1.25、
         1600×900 档 = ×1.5625、1024×576 档 = ×1。于是同样一段 "1px 石缝"
         在高档纹理上会被重新光栅化成 1.25~1.56px 的**实线**（矢量重画），
         而不是把 1px 的位图放大成 1.56px 的糊边 —— 这正是"实机里更清晰"的来源。
         ⚠️ 不要在本函数里用 createImageData/putImageData 写整屏（坐标会错一倍），
            噪点放在 restore 之后的 bgFinish 里（纹理像素空间）。
         ⚠️ 设计地平线（H_design−10）在高档位会因缩放落到纹理底部 −12.5/−15.6px，
            再用一次 translate 把它扳回"纹理底部 −10"的契约，三档地平线都精确对齐。 */
      var SX = W / 1024, SY = H / 576;
      ctx.save();
      /* 3.1.1 · 防御性状态重置。
         底图是画在**池化 canvas** 上的（Phaser 的 CanvasPool 会复用同尺寸画布）。
         只要上一个用过这块画布的人留下 globalAlpha / 合成模式 / 平滑开关 / 阴影，
         这里的内容就会与"冷启动画布"差一点点 —— §8 逐像素比对偶发的单像素差异
         （rt_bg_boss pixel@1421200）最可能就是这一类残留。
         一次全部拉回默认，代价是 10 次属性赋值。 */
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.imageSmoothingEnabled = true;
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.miterLimit = 10;
      ctx.lineWidth = 1;
      try { ctx.filter = 'none'; } catch (e) { /* 老引擎没有 filter */ }
      ctx.scale(SX, SY);
      var dyD = ((H - BG.hPad) - (576 - BG.hPad) * SY) / SY;
      if (Math.abs(dyD) > 0.0001) ctx.translate(0, dyD);
      var DW = 1024, DH = 576;          // 设计坐标（不是纹理像素！）
      if (type === 'tower') {
        bgTower(ctx, DW, DH);
      } else {
        var spec = BG_ROOM[type] || BG_ROOM.enemy;
        if (spec.fam === 'hall') bgHall(ctx, DW, DH);
        else if (spec.fam === 'grand') bgGrand(ctx, DW, DH);
        else bgCalm(ctx, DW, DH);
        bgVariant(ctx, DW, DH, spec.variant);
      }
      if (mech) bgMechOverlay(ctx, DW, DH, mech);
      ctx.restore();
      // 噪点 + 暗角放在最后（纹理像素空间）：把背景、变化物、机制层统一成"一张照片"
      bgFinish(ctx, W, H);
    };
  }

function bgSilDraw(fam, layer) {
    return function (ctx, W, H) {
      ctx.clearRect(0, 0, W, H);
      var FOG_RGB = [104, 130, 182];
      /** 剪影填色：冷雾色 + 低 alpha（越低越淡） */
      function haze(x, y, w, h, a0, a1) {
        var g = ctx.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, bgRGB(FOG_RGB[0], FOG_RGB[1], FOG_RGB[2], a0));
        g.addColorStop(1, bgRGB(FOG_RGB[0], FOG_RGB[1], FOG_RGB[2], a1));
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
      }
      function arch(cx, springY, halfW, rise, bottom, a) {
        var arc = bgArchArc(halfW, rise);
        var thL = Math.atan2(-rise, -arc.c);
        var thR = Math.atan2(-rise, arc.c);
        ctx.beginPath();
        ctx.moveTo(cx - halfW, bottom);
        ctx.lineTo(cx - halfW, springY);
        ctx.arc(cx + arc.c, springY, arc.R, -Math.PI, thL, false);
        ctx.arc(cx - arc.c, springY, arc.R, thR, 0, false);
        ctx.lineTo(cx + halfW, bottom);
        ctx.closePath();
        var g = ctx.createLinearGradient(0, springY - rise, 0, bottom);
        g.addColorStop(0, bgRGB(FOG_RGB[0], FOG_RGB[1], FOG_RGB[2], a));
        g.addColorStop(1, bgRGB(70, 94, 142, 0));
        ctx.fillStyle = g;
        ctx.fill();
      }
      // 把图案画三遍（-512 / 0 / +512），保证横向周期 512 无缝
      for (var rep = -1; rep <= 1; rep++) {
        ctx.save();
        ctx.translate(rep * W, 0);
        if (fam === 'hall') {
          if (layer === 0) {
            // 远柱廊：4 根柱（周期 128）+ 柱间尖拱 + 一条檐口
            haze(0, 30, W, 4, 0.055, 0.045);
            for (var i = 0; i < 4; i++) {
              var x = 64 + i * 128;
              haze(x - 11, 34, 22, 190, 0.05, 0.012);
              haze(x - 16, 34, 32, 7, 0.06, 0.05);
              haze(x - 14, 120, 28, 4, 0.05, 0.04);
              arch(x + 64, 116, 46, 38, 248, 0.045);
            }
            // 更远的一道飞扶壁（弧线，不落到底）
            for (var b = 0; b < 2; b++) {
              ctx.strokeStyle = 'rgba(104,130,182,0.035)';
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.moveTo(26 + b * 256, 46);
              ctx.quadraticCurveTo(90 + b * 256, 92, 146 + b * 256, 46);
              ctx.stroke();
            }
          } else {
            // 近一层：更粗的拱肋 + 垂链（都只在上半，两端渐隐）
            for (var j = 0; j < 2; j++) {
              var cx = 128 + j * 256;
              var gg = ctx.createLinearGradient(0, 96, 0, 250);
              gg.addColorStop(0, 'rgba(88,112,164,0.075)');
              gg.addColorStop(1, 'rgba(70,92,140,0)');
              ctx.strokeStyle = gg;
              ctx.lineWidth = 9;
              ctx.beginPath();
              ctx.arc(cx, 196, 96, Math.PI, 0, false);
              ctx.stroke();
              haze(cx - 6, 196, 12, 44, 0.07, 0.02);
            }
            for (var c = 0; c < 4; c++) {
              var lx = 64 + c * 128;
              haze(lx, 14, 3, 82, 0.06, 0.02);
              haze(lx - 5, 96, 13, 7, 0.065, 0.04);
            }
          }
        } else if (fam === 'grand') {
          if (layer === 0) {
            // 大殿远层：2 根巨型束柱（周期 256）+ 之间的巨拱 + 小玫瑰环
            for (var k = 0; k < 2; k++) {
              var gx = 64 + k * 256;
              haze(gx - 20, 0, 40, 220, 0.055, 0.01);
              haze(gx - 26, 40, 52, 8, 0.065, 0.05);
              haze(gx - 24, 148, 48, 5, 0.055, 0.04);
            }
            arch(192, 150, 96, 92, 248, 0.05);
            arch(448, 150, 96, 92, 248, 0.042);
            ctx.strokeStyle = 'rgba(104,130,182,0.05)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(192, 96, 26, 0, BG_TAU);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(448, 96, 26, 0, BG_TAU);
            ctx.stroke();
          } else {
            // 近一层：飞扶壁 + 垂链 + 拱肩
            for (var f = 0; f < 2; f++) {
              var fx2 = 128 + f * 256;
              var fg = ctx.createLinearGradient(0, 30, 0, 160);
              fg.addColorStop(0, 'rgba(88,112,164,0.07)');
              fg.addColorStop(1, 'rgba(70,92,140,0)');
              ctx.strokeStyle = fg;
              ctx.lineWidth = 8;
              ctx.beginPath();
              ctx.moveTo(fx2 - 92, 40);
              ctx.quadraticCurveTo(fx2 - 28, 106, fx2, 46);
              ctx.stroke();
              haze(fx2 - 4, 16, 8, 104, 0.06, 0.015);
            }
            for (var d = 0; d < 4; d++) {
              var dx = 64 + d * 128;
              haze(dx, 0, 4, 78, 0.06, 0.02);
              haze(dx - 6, 76, 16, 8, 0.065, 0.04);
            }
          }
        }
        ctx.restore();
      }
      /* ---- 两端渐隐：上端柔和进入，下端被雾吃掉（贴地不许有黑拱） ---- */
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      var top = ctx.createLinearGradient(0, 0, 0, 86);
      top.addColorStop(0, 'rgba(0,0,0,1)');
      top.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, W, 86);
      var bot = ctx.createLinearGradient(0, 104, 0, 240);
      bot.addColorStop(0, 'rgba(0,0,0,0)');
      bot.addColorStop(0.5, 'rgba(0,0,0,0.72)');
      bot.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = bot;
      ctx.fillRect(0, 104, W, 166);
      ctx.restore();
      // 一点点冷雾横纹：让它看起来"在雾里"，而不是"一排放低的柱子"
      var band = ctx.createLinearGradient(0, 120, 0, 220);
      band.addColorStop(0, 'rgba(96,120,170,0)');
      band.addColorStop(0.6, 'rgba(96,120,170,0.045)');
      band.addColorStop(1, 'rgba(96,120,170,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, 120, W, 100);
    };
  }

function buildTextures(scene) {
    var g = scene.make.graphics({ x: 0, y: 0 }, false);

    // 主角与敌人的精灵表由 角色形象.js 按角色按需生成
    // （ensureHeroTexture / ensureMobTexture：9 位英雄 + 10 种怪物各有专属形象）

    // ---------- 地形 ----------
    // 3.1 · A2：画布仍是 64×64（尺寸就是碰撞），只换里面的内容。
    // 用 Canvas2D 画而不是 Phaser Graphics：需要渐变/分段描边，且能与素材预览页逐像素一致。
    canvasTex(scene, TEX.ground, 64, 64, W31.ground);
    if (!scene.textures.exists(TEX.platform)) {
      g.fillStyle(0x3a2f48, 1); g.fillRect(0, 0, 64, 20);
      g.fillStyle(0x4CAF50, 0.45); g.fillRect(0, 0, 64, 3);
      g.fillStyle(0x241d30, 1); g.fillRect(4, 10, 14, 6); g.fillRect(40, 8, 16, 7);
      g.generateTexture(TEX.platform, 64, 20);
      g.clear();
    }
    // 两种平台的**可见**外观（2.9.1 F1）：撞色 + 撞厚度 + 撞下缘
    makeThinPlatformTexture(scene);
    makeDeckTexture(scene);
    makePillarTexture(scene);

    // ---------- 2.9.2 §3 守住核心 / §4 断桥 ----------
    makeCoreTextures(scene);
    makeCoreBarTexture(scene);
    makeShieldTextures(scene);
    makeWarnTextures(scene);
    makeCandleTextures(scene);
    makeGapTextures(scene);
    makeAbyssTexture(scene);
    makeFogBandTexture(scene);
    makeBridgeDecalTextures(scene);
    makePlankTextures(scene);
    makeRockTexture(scene);

    // ---------- 特效 ----------
    // 3.1 · A3：弧光重绘（尺寸 60×68 与弧心 (30,34) 都不动 —— 弧心就是纹理中心，
    // 游戏里的贴图偏移按它算，改尺寸不改偏移 = 弧光与角色错位）
    canvasTex(scene, TEX.slash, 60, 68, W31.slash);
    // 原火花：上升火星 / 织网 / 环境粒子的共享件 —— **视觉一个像素都不改**（纯白圆点 8×8、半径 4）。
    // 3.1.1 只是把"画法"换成同源块里的 canvas 路径：预览页与引擎从此是**同一份代码**，
    // 不再依赖"Phaser Graphics 的圆"与"canvas arc 的圆"恰好抗锯齿一致。
    canvasTex(scene, TEX.spark, 8, 8, W31.spark);
    // 3.1 · A4：命中火花单独一张（只给命中火花池用；火星发射器继续用 TEX.spark）
    canvasTex(scene, TEX.sparkHit, 8, 8, W31.sparkHit);
    canvasTex(scene, TEX.projectile, 18, 18, W31.projectile);
    // 3.1 · A5：传送门重绘（尺寸 56×90 不动：真正的进门判定是"与门的距离"，不是这个贴图）
    canvasTex(scene, TEX.portal, 56, 90, W31.portal);

    // ---------- 画面控件图标 ----------
    ensureIconTextures(scene);

    g.destroy();
  }

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
  buildAnimations: function () {
      // 角色动画按需注册：英雄在 setHeroLook（随英雄形象重建），怪物在 spawnEnemy（按怪物类型）
      this.setHeroLook(this.heroLookId || 'warrior');
    },
    /** 切换英雄形象：精灵表 + 动画一起按该英雄的专属纹理重建（动画 key 不变，play 调用点无需改动） */
  setHeroLook: function (id) {
      var A = 角色形象;
      if (!A || !A.LOOKS[id] || A.LOOKS[id].kind !== 'hero') id = 'warrior';
      this.heroLookId = id;
      var tex = A.ensureHeroTexture(this, id);
      if (this.hero) this.hero.setTexture(tex);
      this.buildHeroAnims(tex);
      return tex;
    },
  buildHeroAnims: function (tex) {
      var self = this;
      var mk = function (key, frames, rate, repeat) {
        if (self.anims.exists(key)) self.anims.remove(key);
        self.anims.create({ key: key, frames: self.anims.generateFrameNumbers(tex, { frames: frames }), frameRate: rate, repeat: repeat });
      };
      // 3.1：帧数组与帧率都从动作表读 —— 加帧只改 角色形象.js 一处
      var A = 角色形象, F = A.actionFrames('hero'), R = A.actionFps('hero');
      // repeat：循环动作 -1，一次性动作 0
      //  · 跑 / 待机 / 翻滚 -> 循环（翻滚 2 帧后语义就是"循环动画"）
      //  · 举盾单帧，只播一次停在最后一帧（不会回到第一帧）
      var REPEAT = { idle: -1, run: -1, jump: 0, fall: 0, attack: 0, hurt: 0, roll: -1, dead: 0, guard: 0 };
      ['idle', 'run', 'jump', 'fall', 'attack', 'hurt', 'roll', 'dead', 'guard'].forEach(function (k) {
        if (F[k] && F[k].length) mk('hero_' + k, F[k], R[k], REPEAT[k]);
      });
    },
    /** 怪物动画：按怪物类型注册；镜像怪换了玩家造型时自动重建 */
  ensureMobAnims: function (key, tex) {
      var A = 角色形象, keys = A.mobAnimKeys(key), F = A.actionFrames('mob'), self = this;
      var R = A.actionFps('mob');
      // 动作（招式）多的怪物帧率更高 —— 倍率写在 角色形象.js 的形象表里
      var rate = A.animRateOf ? A.animRateOf(key) : 1;
      var mk = function (k, frames, fps, repeat) {
        fps = Math.max(1, Math.round(fps * rate));
        if (self.anims.exists(k)) {
          var cur = self.anims.get(k);
          // 纹理与帧率都对得上才复用（改帧率后必须重建，否则热刷新看不到变化）
          if (cur && cur.frames && cur.frames.length &&
            cur.frames[0].textureKey === tex && cur.frameRate === fps) return;
          self.anims.remove(k);
        }
        self.anims.create({ key: k, frames: self.anims.generateFrameNumbers(tex, { frames: frames }), frameRate: fps, repeat: repeat });
      };
      // 3.1：帧率同样来自动作表（12 / 20 / 20 / 12），再乘本怪物的 animRate
      mk(keys.walk, F.walk, R.walk, -1);
      mk(keys.attack, F.attack, R.attack, 0);
      mk(keys.hurt, F.hurt, R.hurt, 0);
      mk(keys.dead, F.dead, R.dead, 0);
    },
    /** 取怪物某个动作的动画 key */
  mobAnimKey: function (e, action) {
      var keys = 角色形象.mobAnimKeys((e && e.key) || 'claw');
      return keys[action || 'walk'] || keys.walk;
    },
  buildBackground: function () {
      var W = this.scale.width, H = this.scale.height;
      var env = this.env || ENV_THEMES.normal;
      this.bgStars = [];
      for (var layer = 0; layer < 3; layer++) {
        var cnt = Math.floor(qp().stars * (0.5 + layer * 0.4));
        for (var i = 0; i < cnt; i++) {
          var s = this.add.rectangle(rnd(0, W), rnd(0, H), layer === 2 ? 2 : 1, layer === 2 ? 2 : 1,
            env.star, 0.12 + layer * 0.16);
          s.scrollFactorX = 0.05 + layer * 0.07;
          s.scrollFactorY = 0.05 + layer * 0.07;
          s._layer = layer;
          this.bgStars.push(s);
        }
      }
      this.fog = null;
      this.fogBlobs = null;
      this.buildFog();
      this.refreshEnvironment();
      // 3.1 · A6：房间背景（1 底图 + ≤2 剪影）。**只在这里建一次**，
      // 换房只换纹理 —— 每间房新建/销毁会让 GC 抖动（手机横屏尤其明显）。
      this.buildRoomBackground();
    },
  buildRoomBackground: function () {
      if (this.bgBase) return;
      this.bgBase = this.add.image(this.scale.width / 2, this.scale.height / 2, TEX.fog)
        .setScrollFactor(0).setDepth(-40);
      this.bgSil = [];
      for (var i = 0; i < 2; i++) {
        var t = this.add.tileSprite(0, 0, 64, 64, TEX.fog)
          .setOrigin(0, 1).setDepth(-34 + i * 2).setVisible(false);
        this.bgSil.push(t);
      }
      this._bgKey = null;
      this.bgInfo = null;
      // 总开关（回退用）：关掉后底图与剪影都不显示，其它一切照旧
      this.setRoomBackgroundVisible(TOGGLES.roomBg !== 'off');
    },
    /** 背景总开关：'off' = 完全不画（换屏 / 换房也保持关闭） */
  setRoomBackgroundVisible: function (on) {
      if (this.bgBase) this.bgBase.setVisible(!!on);
      if (this.bgSil) {
        var want = !!on && this.bgInfo && this.bgInfo.sil > 0;
        for (var i = 0; i < this.bgSil.length; i++) {
          this.bgSil[i].setVisible(want && i < this.bgInfo.sil);
        }
      }
      this._bgVisible = !!on;
    },
    /** 这一间该用哪张底图：房型 + 机制烘在同一张纹理里 */
  bgKeyFor: function (type, mech) {
      return TEX.bgPrefix + (type || 'enemy') + (mech ? '_' + mech : '');
    },
    /**
     * 按当前房间铺背景（换房 / 换屏都调它）。
     * 换房只换纹理，不重建对象；尺寸变化只重算覆盖缩放。
     */
  applyRoomBackground: function () {
      if (!this.bgBase) return null;
      var W = this.scale.width, H = this.scale.height;
      if (W < 40 || H < 40) return null;
      var type = (this.roomNode && this.roomNode.type) || 'enemy';
      var mech = this._roomMechanic || null;
      var tower = !!this._verticalRoom;
      var spec = tower ? { fam: 'tower' } : (BG_ROOM[type] || BG_ROOM.enemy);
      var key = tower ? (TEX.bgPrefix + 'tower') : this.bgKeyFor(type, mech);
      var size = bgSize(this);
      /* 纹理按视口分档：窗口从 1280 拉到 1920 时要换一张更高分辨率的，而不是把
         1024 那张继续拉大。换档 = 删掉旧纹理重画（只发生在真正 resize 跨档时，很稀）。
         之后**布局一律用纹理的真实尺寸**（realSize）算 —— 万一有人在别处先建了一张
         固定尺寸的，也不会把地平线算错。 */
      var srcImg = this.textures.exists(key) ? this.textures.get(key).getSourceImage() : null;
      var buildMs = null;                       // 3.1.1：本张底图的生成耗时（验收要数字）
      if (!srcImg || srcImg.width !== size.w || srcImg.height !== size.h) {
        if (this.textures.exists(key)) this.textures.remove(key);
        var _t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        canvasTex(this, key, size.w, size.h, bgDraw(tower ? 'tower' : type, mech), true);
        buildMs = Math.round((((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - _t0) * 10) / 10;
        // 换档后旧帧已被销毁：必须让下面重新 setTexture，否则 Image 还指着空 frame
        this._bgKey = null;
        srcImg = this.textures.exists(key) ? this.textures.get(key).getSourceImage() : null;
        this._lastBgBuild = { key: key, w: size.w, h: size.h, ms: buildMs };
      }
      var realSize = { w: srcImg ? srcImg.width : size.w, h: srcImg ? srcImg.height : size.h };
      if (this._bgKey !== key) {
        this.bgBase.setTexture(key);
        this._bgKey = key;
      }
      /* ---------- 摆放：**底边贴 groundY**（3.1 返工） ----------
         原来只做"cover + 居中"，从没读过 groundY —— 底图里的地平线（画在纹理 73%~82%
         高度）于是落在哪全看视口宽高比，柱子悬在地面上方（1280×720 差 75px），
         而且纵向滚动系数是 0，跳跃 / 相机 headroom 变化时还会跟着飘。
         现在：
           · 地平线在纹理底部（BG.horizon），缩放取 max(横向 cover, 覆盖一屏高所需)；
           · 底图中心 y 用世界坐标算，使"纹理地平线"正好落在 groundY；
           · 纵向滚动系数 **1**（跟着世界地面走，跳跃时也不会错开），横向仍 0（钉屏幕）。
         覆盖会多留 8%：纹理底边落在地面以下 10*sc 处，被 64px 地砖挡住；
         顶边则按"H*1.08 / 地平线"留足，正常站立与跳跃都不会露空。 */
      // 地平线：**纹理底部 − 10**（3.1.1 起按真实纹理高度现算，不再是写死的 566）
      var hl = tower ? 0 : bgHorizon(realSize);
      var sc;
      if (tower) {
        sc = Math.max(W / realSize.w, H / realSize.h);   // 竖塔：满屏铺满（无地平线）
        this.bgBase.setDisplaySize(realSize.w * sc, realSize.h * sc);
        this.bgBase.setPosition(W / 2, H / 2);
        this.bgBase.setScrollFactor(0, 0);
      } else {
        // 缩放取两个下界的较大值：
        //   ① 横向铺满（W / 纹理宽）；
        //   ② 从地面往上至少再盖 25% 屏高（给相机 headroom 与跳跃留余量）。
        // ⚠️ 不要试图"覆盖整个相机可滚范围"：横厅的纵向余量有半个多屏高，
        //    那样算出来要放大 6~7 倍，拱门会变成色块。多露出来的那点顶部是
        //    #070a12 的深色渐变，与相机底色同族，看不出接缝。
        sc = Math.max(W / realSize.w, (this.groundY + H * 0.25) / Math.max(1, hl));
        this.bgBase.setDisplaySize(realSize.w * sc, realSize.h * sc);
        // 纹理中心 y（世界坐标）= groundY − (地平线 − 半高) × 缩放
        var cy = this.groundY - (hl - realSize.h / 2) * sc;
        this.bgBase.setPosition(W / 2, Math.round(cy));
        this.bgBase.setScrollFactor(0, 1);
      }

      // 剪影：走廊 / 大殿各 2 层，静室 0 层（实测：静室的顶幔放到世界里会变成
      // 一条横在屏幕中部的黑色波浪带，读作"破了个洞的棚子"），竖塔 0 层
      var want = tower ? 0 : (spec.fam === 'hall' ? 2 : (spec.fam === 'grand' ? 2 : 0));
      var cam = this.cameras.main;
      this.bgInfo = {
        key: key, fam: spec.fam, tower: tower, sil: want,
        // 地平线（纹理坐标）/ 缩放 / 屏幕上的地平线位置 —— 验收拿它和"真实地面"比
        horizon: tower ? null : hl,
        texH: realSize.h,      // 3.1.1：纹理真实高度（地平线换算要用它，不能再写死 270）
        texW: realSize.w,
        buildMs: buildMs,      // 本次新建纹理的耗时（cache 命中 = null）
        lastBuild: this._lastBgBuild || null,
        scale: Math.round(sc * 1000) / 1000,
        centerY: this.bgBase.y,
        displayH: Math.round(this.bgBase.displayHeight),
        displayW: Math.round(this.bgBase.displayWidth),
        screenHorizon: tower ? null : Math.round(this.bgBase.y - this.bgBase.displayHeight / 2 +
          hl * (this.bgBase.displayHeight / realSize.h) - (cam ? cam.scrollY : 0)),
        groundScreenY: this.groundY - (cam ? cam.scrollY : 0)
      };
      for (var i = 0; i < this.bgSil.length; i++) {
        var t = this.bgSil[i];
        if (i >= want) { t.setVisible(false); continue; }
        var sk = TEX.bgSilPrefix + spec.fam + '_' + (i ? 'b' : 'a');
        if (!this.textures.exists(sk)) canvasTex(this, sk, 512, 270, bgSilDraw(spec.fam, i), true);
        t.setTexture(sk);
        // 宽度要盖住「相机可滚范围 × 视差系数 + 视口」，否则右端会露出空
        t.setSize(Math.round(this.levelWidth + W * 2.2), 270);
        t.setPosition(0, tower ? H : this.groundY);
        t.setScrollFactor(0.22 + i * 0.12, tower ? 0 : 1);
        t.setVisible(TOGGLES.roomBg !== 'off');
      }
      // 总开关（回退用）：每间房铺完都按 TOGGLES.roomBg 决定可见性
      this.setRoomBackgroundVisible(TOGGLES.roomBg !== 'off');
      return this.bgInfo;
    },
    /**
     * 雾层和"这一间是不是竖塔"对齐（3.0.1 建立，3.0.2 改锚点）
     * ------------------------------------------------------------
     * 病根①（3.0.1，已修）：雾层 `scrollFactorY = 1` 跟着世界滚，竖塔相机往下滚
     * 1000+ px，于是这块雾被"滚"进了屏幕中间 —— 看起来像横屏房间的地面底色漏进来。
     * 病根②（3.0.2，本版）：上一版为了躲开中部，把竖塔里的 scrollFactorY 改成 0，
     * 钉在屏幕底边 —— 红块是没了，但**每个深度都糊在屏幕上一条带**，还正好压在
     * 相机中下 1/3 的角色身上。
     *
     * 真正的答案在锚点：雾是"井底的雾"，它的世界坐标就应该是井底（groundY），
     * 而不是屏幕底边（H）。横厅与竖塔都让雾跟着世界滚（scrollFactorY = 1），
     * 区别只在 y 取 H+60（横厅）还是 groundY+60（竖塔）——
     * 于是**只有相机接近井底时才看得见雾**，中部永远干净。
     */
  syncBackdropScroll: function () {
      if (!this.fog) return;
      var W = this.scale.width, H = this.scale.height;
      var tower = !!this._verticalRoom;
      var fy = tower ? (this.groundY + 60) : (H + 60);
      if (TOGGLES.fogStyle === 'rect') {
        this.fog.setSize(W * 3, 300);
      } else {
        this.fog.setDisplaySize(W * 3, 300);
      }
      this.fog.setPosition(W / 2, fy);
      // 两者都是 1：雾是世界里的一层，不是屏幕装饰。差别只在锚点 y。
      this.fog.setScrollFactor(0.2, 1);
      if (this.fogBlobs) {
        for (var i = 0; i < this.fogBlobs.length; i++) {
          var b = this.fogBlobs[i];
          b.setScrollFactor(0.24, 1);
          b.setPosition(W / 2, fy - 40 + b._lift);
        }
      }
      if (this.emberEmitter) this.emberEmitter.setScrollFactor(1, tower ? 0 : 1);
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.场景美术 = {
    TEX: TEX,
    PI2: PI2,
    W31: W31,
    BG: BG,
    BG_TAU: BG_TAU,
    BG_STONE: BG_STONE,
    BG_STONE_LIT: BG_STONE_LIT,
    BG_WARM: BG_WARM,
    BG_COLD: BG_COLD,
    BG_FOG: BG_FOG,
    BG_IRON: BG_IRON,
    _bgGrainCanvas: _bgGrainCanvas,
    BG_ROOM: BG_ROOM,
    registerFrames: registerFrames,
    makeThinPlatformTexture: makeThinPlatformTexture,
    makeDeckTexture: makeDeckTexture,
    makePillarTexture: makePillarTexture,
    canvasTex: canvasTex,
    makeCandleTextures: makeCandleTextures,
    makeCoreTextures: makeCoreTextures,
    makeCoreBarTexture: makeCoreBarTexture,
    makeShieldTextures: makeShieldTextures,
    makeWarnTextures: makeWarnTextures,
    makeGapTextures: makeGapTextures,
    makeAbyssTexture: makeAbyssTexture,
    makeFogBandTexture: makeFogBandTexture,
    makeBridgeDecalTextures: makeBridgeDecalTextures,
    makePlankTextures: makePlankTextures,
    makeRockTexture: makeRockTexture,
    bgHorizon: bgHorizon,
    bgSize: bgSize,
    bgRnd: bgRnd,
    bgHash: bgHash,
    bgRGB: bgRGB,
    bgBaseWash: bgBaseWash,
    bgFogV: bgFogV,
    bgFogH: bgFogH,
    bgGlow: bgGlow,
    bgShaft: bgShaft,
    bgAshlar: bgAshlar,
    bgCrack: bgCrack,
    bgDamp: bgDamp,
    bgArchArc: bgArchArc,
    bgArchPath: bgArchPath,
    bgVous: bgVous,
    bgArchRing: bgArchRing,
    bgArchRecess: bgArchRecess,
    bgPier: bgPier,
    bgCluster: bgCluster,
    bgBeam: bgBeam,
    bgChain: bgChain,
    bgFlame: bgFlame,
    bgTorch: bgTorch,
    bgSconce: bgSconce,
    bgChandelier: bgChandelier,
    bgBanner: bgBanner,
    bgSkirting: bgSkirting,
    bgSteps: bgSteps,
    bgArchWindow: bgArchWindow,
    bgRoseWindow: bgRoseWindow,
    bgNiche: bgNiche,
    bgCandle: bgCandle,
    bgPot: bgPot,
    bgShelf: bgShelf,
    bgRug: bgRug,
    bgDoor: bgDoor,
    bgNearArch: bgNearArch,
    bgCobweb: bgCobweb,
    bgMottle: bgMottle,
    bgDust: bgDust,
    bgGrain: bgGrain,
    bgFinish: bgFinish,
    bgHall: bgHall,
    bgGrand: bgGrand,
    bgCalm: bgCalm,
    bgTower: bgTower,
    bgMechOverlay: bgMechOverlay,
    bgVariant: bgVariant,
    bgDraw: bgDraw,
    bgSilDraw: bgSilDraw,
    buildTextures: buildTextures,
    方法集: 方法集
  };
  for (var __k in P["场景美术"]) {
    if (Object.prototype.hasOwnProperty.call(P["场景美术"], __k)) P._符号表[__k] = P["场景美术"][__k];
  }
  P._模块.push("场景美术");
  P._接线.push(function (表) {
    CELL = 表.CELL;
    ENV_THEMES = 表.ENV_THEMES;
    TOGGLES = 表.TOGGLES;
    ensureIconTextures = 表.ensureIconTextures;
    qp = 表.qp;
    rnd = 表.rnd;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
