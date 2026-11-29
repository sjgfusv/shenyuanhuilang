// 模块：表现2D/遗物   职责：遗物系数表与三个钩子 / 遗物条与遗物面板
// 依赖：结算     暴露：深渊.表现2D.遗物
// 事件：订阅 遗物变更 — 发布 系数刷新

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CHAIN, DIVE, DODGE, ENV, FURY, GUARD,
      HOST, LINK, MECH_BASE, QUALITY_STYLE, RANGED_ATTACK, RELIC_ROW_CY,
      SCHOOL_COLOR, STAMINA, UI, clamp, deviceDpr, fixCanvasSize,
      sfx, state;
  P._外部["遗物"] = ["CHAIN","DIVE","DODGE","ENV","FURY","GUARD","HOST","LINK","MECH_BASE","QUALITY_STYLE","RANGED_ATTACK","RELIC_ROW_CY","SCHOOL_COLOR","STAMINA","UI","clamp","deviceDpr","fixCanvasSize","sfx","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CHAIN = 表.CHAIN;
    DIVE = 表.DIVE;
    DODGE = 表.DODGE;
    ENV = 表.ENV;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    HOST = 表.HOST;
    LINK = 表.LINK;
    MECH_BASE = 表.MECH_BASE;
    QUALITY_STYLE = 表.QUALITY_STYLE;
    RANGED_ATTACK = 表.RANGED_ATTACK;
    RELIC_ROW_CY = 表.RELIC_ROW_CY;
    SCHOOL_COLOR = 表.SCHOOL_COLOR;
    STAMINA = 表.STAMINA;
    UI = 表.UI;
    clamp = 表.clamp;
    deviceDpr = 表.deviceDpr;
    fixCanvasSize = 表.fixCanvasSize;
    sfx = 表.sfx;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

var RELIC_FX = {
    // ===== 血怒流：越残越猛（条件全是"当前生命比例"，玩家可以主动去够）=====
    desperateStrike: { dmgPerMissingHp: 0.07 },                        // 破釜沉舟：每损失 10% 生命，伤害 +7%（取代原来的"半血以下 +25%"开关）
    bloodThirst:     { vampireExtra: 1, vampLowHpMult: 1 },            // 血之饥渴：吸血 +1；生命 ≤50% 时翻倍
    thornHeart:      { thornExtra: 3, thornLowHpMult: 1 },             // 荆棘之心：反伤 +3；生命 ≤50% 时翻倍
    furyBlood:       { furyGain: 0.35, furyLowHp: 0.35 },              // 狂热之血：狂怒获取 +35%；生命 ≤50% 时再 +35%
    immortalTotem:   { perk: 'totem' },                                // 不朽图腾：致命伤保留 1 血 —— 血怒流的保险丝（敢残血的前提）

    // ===== 完美流：把判定窗口和判定收益一起堆起来 =====
    perfectInstinct: { perfectWindow: 80, sharpDur: 2000 },            // 完美直觉：完美闪避窗口 +80ms、锐利 +2s
    ironWall:        { guardPerfect: 80 },                             // 铁壁：完美格挡窗口 +80ms
    counterBlade:    { counterMult: 1, guardShield: 3 },               // 反击之刃：盾反 ×2→×3 并回 3 护盾
    sharpCore:       { sharpMultSet: 3.0 },                            // 锐利核心：锐利倍率 2.2 → 3.0
    windShadow:      { dodgeInvuln: 120, dashDist: 0.15 },             // 疾风残影：无敌帧 +120ms、冲刺 +15%

    // ===== 连携流：新资源（LINK）的三个旋钮 —— 上限 / 耐打 / 强度 =====
    linkHeart:       { linkMax: 2 },                                   // 连携之心：上限 3 → 5
    unbroken:        { perk: 'unbroken' },                             // 不屈意志：挨打时连携只 −1、不清零
    echoMaster:      { linkDmg: 0.6 },                                 // 回响精通：连携倍率 1.6 → 2.2

    // ===== 贪婪流：收益换风险 =====
    greedyHeart:     { goldGain: 0.60, takenMult: 0.20 },              // 贪婪之心：金币 +60%；受伤 +20%（代价与收益一起翻倍）
    merchantEye:     { shopDiscount: 0.25 },                           // 商人眼光：商店价格 −25%
    fateWheel:       { perk: 'fateWheel' },                            // 命运轮盘：每清一房随机收益
    soulDrinker:     { healKill: 2, healKillLowHp: 2 },                // 汲魂者：击杀回 2；生命 ≤50% 时回 4

    // ===== 生存 / 机动 / 输出（保留原有手感，各挑一条做成"条件型"）=====
    lightBoots:      { stamMax: 30, stamRegen: 0.30 },                 // 轻盈之靴：体力上限 +30、停手回复 +30%
    airFeather:      { airDrag: 0.40, airDodgeFree: 1 },               // 滞空之羽：空中闪避坠速更小，且不耗体力
    shieldResonance: { shieldGain: 2, perfectShield: 3 },              // 护盾共鸣：护盾 +2；完美格挡额外 +3
    chainMaster: {
      melee:  { chainWindow: 250, sweepMult: 0.50 },                   // 连击大师：连招窗口 +250ms、横扫 +50%
      ranged: { shotInterval: 0.12, thirdShotMult: 0.50 }              // 连珠：连射间隔 −12%、每第 3 发 +50%
    },
    executioner:     { executeBonus: 0.10, executeLink: 1 },           // 处决者：斩杀线 +10%；斩杀成功回 1 连携
    huntMark:        { executeSet: 0.50 },                             // 猎杀标记：斩杀线提升至 50%
    heavyStrike: {
      melee:  { diveMult: 0.40, buryChance: 0.12, diveLinkMult: 0.6 }, // 重击：跳劈 +0.4、埋人 +12%；跳劈吃连携时倍率再 +0.6
      ranged: { airShotDmg: 0.40, airSplash: 40 }                      // 坠星：空中射击 +0.4、命中溅射 40px
    },
    trackingCharm: {
      melee:  { swingAim: 12, swingWidth: 6 },                         // 觅隙：挥砍朝最近敌人偏 12°、判定宽 +6px
      ranged: { homing: 0.50, shotSpeed: 0.10 }                        // 追踪符：追踪 +50%、弹速 +10%
    },
    piercingArrow: {
      melee:  { sweepExtra: 1 },                                       // 裂阵：横扫多命中 1 个目标
      ranged: { pierce: 1 }                                            // 穿透之矢：穿透 +1
    },
    abyssMark:       { perk: 'fourChoices' }                           // 深渊印记：三选一变四选一
  };

  /**
   * 把遗物加成写回机制常量（每次下发遗物整体重算）
   * 一律「基准 + 增量」或「基准 × 倍率」，绝不做累加 —— 否则反复下发会越加越多。
   * 注意：这里只动"机制参数"，不改伤害结算；伤害/金币那类走 Scene 里的 relicFx() 热路径。
   */
function applyMechRelics() {
    var fx = HOST.relicFx || {};
    function num(k, d) { var v = fx[k]; return (typeof v === 'number') ? v : (d || 0); }

    STAMINA.max = Math.round(MECH_BASE.staminaMax + num('stamMax', 0));
    STAMINA.regen = MECH_BASE.staminaRegen * (1 + num('stamRegen', 0));

    DODGE.invuln = Math.round(MECH_BASE.dodgeInvuln + num('dodgeInvuln', 0));
    DODGE.speed = Math.round(MECH_BASE.dodgeSpeed * (1 + num('dashDist', 0)));
    DODGE.perfect = Math.round(MECH_BASE.dodgePerfect + num('perfectWindow', 0));
    DODGE.sharp = Math.round(MECH_BASE.dodgeSharp + num('sharpDur', 0));
    DODGE.sharpMult = num('sharpMultSet', 0) > 0
      ? num('sharpMultSet', 0)
      : MECH_BASE.dodgeSharpMult * (1 + num('sharpMult', 0));
    DODGE.airDrag = Math.max(0.05, MECH_BASE.dodgeAirDrag * (1 - num('airDrag', 0)));

    GUARD.perfect = Math.round(MECH_BASE.guardPerfect + num('guardPerfect', 0));
    GUARD.counterMult = MECH_BASE.guardCounterMult + num('counterMult', 0);
    // 注意 key 是 guardShield（完美格挡给多少），不是 shieldGain（护盾共鸣的"所有来源 +2"）——
    // 两者若共用一个 key，完美格挡会吃到两次加成。
    GUARD.shieldGain = Math.round(MECH_BASE.guardShieldGain + num('guardShield', 0));

    CHAIN.window = Math.round(MECH_BASE.chainWindow + num('chainWindow', 0));
    CHAIN.sweepMult = MECH_BASE.chainSweepMult * (1 + num('sweepMult', 0));

    DIVE.mult = MECH_BASE.diveMult + num('diveMult', 0);
    DIVE.buryChance = Math.min(0.9, MECH_BASE.diveBuryChance + num('buryChance', 0));

    var fg = 1 + num('furyGain', 0);
    FURY.gainKill = Math.max(1, Math.round(MECH_BASE.furyGainKill * fg));
    FURY.gainChain = Math.max(1, Math.round(MECH_BASE.furyGainChain * fg));
    FURY.gainPerfect = Math.max(1, Math.round(MECH_BASE.furyGainPerfect * fg));
    FURY.gainHurt = Math.max(1, Math.round(MECH_BASE.furyGainHurt * fg));
    FURY.gainHit = {
      normal: Math.max(1, Math.round(MECH_BASE.furyGainHit.normal * fg)),
      elite: Math.max(1, Math.round(MECH_BASE.furyGainHit.elite * fg)),
      mirror: Math.max(1, Math.round(MECH_BASE.furyGainHit.mirror * fg)),
      boss: Math.max(1, Math.round(MECH_BASE.furyGainHit.boss * fg))
    };

    // 连携（LINK）：上限与倍率 —— A 项「遗物构筑化」的接口。
    // 遗物可以买到"连携上限 +1"或"回响更强"，于是「完美判定流」从
    // "靠手感的运气"变成一条能主动堆出来的构筑路线。
    LINK.max = Math.max(1, Math.round(MECH_BASE.linkMax + num('linkMax', 0)));
    LINK.dmgMult = MECH_BASE.linkDmgMult + num('linkDmg', 0);

    var pierceAdd = Math.round(num('pierce', 0));
    var shotScale = 1 + num('shotSpeed', 0);
    var homingScale = 1 + num('homing', 0);
    ['ranger', 'mage', 'sage'].forEach(function (h) {
      var ra = RANGED_ATTACK[h], b = MECH_BASE.ranged[h];
      if (!ra || !b) return;
      ra.pierce = b.pierce + pierceAdd;
      ra.speed = Math.round(b.speed * shotScale);
      ra.cd = Math.round(b.cd * (1 - Math.min(0.5, num('shotInterval', 0))));   // 连珠：连射间隔 −12%
      if (b.homing > 0) ra.homing = b.homing * homingScale;
    });

    // 体力上限同步（2.9.1 F8）
    // ------------------------------------------------------------
    // HUD 读的是 `hero.maxStamina`，而它是**建号时从 STAMINA.max 复制一次**的
    // （见 create 里的 hero.maxStamina = STAMINA.max）。遗物改变上限后不同步，
    // 「轻盈之靴：体力上限 +30」就只改了常量、画面与实际可用上限都还是 100。
    // 反过来（去掉遗物）也要收一次：当前值不能超过新上限。
    // 同类字段目前只有这一个；连携上限（LINK.max）每次现读，不受影响。
    var sc = state.scene;
    if (sc && sc.hero) {
      sc.hero.maxStamina = STAMINA.max;
      if (sc.hero.stamina > sc.hero.maxStamina) sc.hero.stamina = sc.hero.maxStamina;
    }
  }

  /**
   * 这张图标纹理是不是"已经有一张了"
   * ------------------------------------------------------------
   * ⚠️ 刻意**不重建**：图标在场景创建时按当时的密度生成，之后密度就算变了也
   *    继续用旧的那张（略软），而不是在战斗中删掉纹理重画 —— 删纹理会把正在
   *    被引用的 frame 一起销毁，那一帧的按钮/遗物图标会变成未定义状态。
   *    显示尺寸一律是逻辑值，所以几何永远不会错，最差只是"没吃到新密度"。
   */
function iconTextureReady(scene, name, logical, d) {
    if (!scene.textures.exists(name)) return false;
    var t = scene.textures.get(name);
    var img = (t && t.getSourceImage) ? t.getSourceImage() : null;
    if (img && d > 0 && Math.round(img.width) !== Math.round(logical * d)) {
      state._iconDensityStale = true;   // 诊断用：图标密度与当前密度不一致
    }
    return true;
  }

  /**
   * 画面控件图标（16×16 内绘制，1:1 显示，2px 笔宽，白色 → 运行时 tint）
   * 三个图标同一套笔宽与视觉重量：文字块 / 钱袋 / 出口
   */
function ensureIconTextures(scene) {
    var defs = {
      text: function (g) {
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.moveTo(2, 4); g.lineTo(14, 4); g.strokePath();
        g.beginPath(); g.moveTo(2, 8); g.lineTo(14, 8); g.strokePath();
        g.beginPath(); g.moveTo(2, 12); g.lineTo(10, 12); g.strokePath();
      },
      shop: function (g) {
        g.lineStyle(2, 0xffffff, 1);
        g.strokeRoundedRect(3, 7, 10, 7, 2);
        g.beginPath(); g.arc(8, 7, 3, Math.PI, 0, false); g.strokePath();
      },
      // 属性：仪表盘（上弧 + 两端刻度 + 指针 + 轴心）。
      // 刻意不用"三根递增竖条"——那已经是「难度」图标，而这里要的是"数值/状态"。
      // 两端那两根短刻度不是装饰：只有弧 + 指针时，缩小到 16px 会读成一张脸。
      stats: function (g) {
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.arc(8, 9.6, 5.6, Math.PI, Math.PI * 2, false); g.strokePath();
        g.beginPath(); g.moveTo(2.8, 9.6); g.lineTo(4.4, 11.4); g.strokePath();
        g.beginPath(); g.moveTo(13.2, 9.6); g.lineTo(11.6, 11.4); g.strokePath();
        g.beginPath(); g.moveTo(8, 9.6); g.lineTo(10.4, 5.6); g.strokePath();
        g.fillStyle(0xffffff, 1);
        g.fillCircle(8, 9.6, 1.3);
      },
      quit: function (g) {
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.moveTo(11.5, 3); g.lineTo(4, 3); g.lineTo(4, 13); g.lineTo(11.5, 13); g.strokePath();
        g.beginPath(); g.moveTo(8, 8); g.lineTo(15, 8); g.strokePath();
        g.fillStyle(0xffffff, 1);
        g.fillTriangle(11.5, 4.5, 15.5, 8, 11.5, 11.5);
      },
      // 技能：八芒星（与其它图标同一套笔宽）
      skill: function (g) {
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.moveTo(8, 1); g.lineTo(8, 15); g.strokePath();
        g.beginPath(); g.moveTo(1, 8); g.lineTo(15, 8); g.strokePath();
        g.beginPath(); g.moveTo(4, 4); g.lineTo(12, 12); g.strokePath();
        g.beginPath(); g.moveTo(12, 4); g.lineTo(4, 12); g.strokePath();
      },
      // 图鉴：摊开的书（书脊 + 两页 + 文字行），与商店的"袋"、退出的"门"同笔宽
      codex: function (g) {        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.moveTo(8, 4); g.lineTo(8, 14); g.strokePath();
        g.beginPath(); g.moveTo(8, 4); g.lineTo(2, 3); g.lineTo(2, 13); g.lineTo(8, 14); g.strokePath();
        g.beginPath(); g.moveTo(8, 4); g.lineTo(14, 3); g.lineTo(14, 13); g.lineTo(8, 14); g.strokePath();
        g.lineStyle(1, 0xffffff, 0.75);
        g.beginPath(); g.moveTo(4, 6.5); g.lineTo(6.5, 7); g.strokePath();
        g.beginPath(); g.moveTo(4, 9.5); g.lineTo(6.5, 10); g.strokePath();
        g.beginPath(); g.moveTo(9.5, 7); g.lineTo(12, 6.5); g.strokePath();
        g.beginPath(); g.moveTo(9.5, 10); g.lineTo(12, 9.5); g.strokePath();
      },
      // ---------- 菜单（v2.8）：中枢那一套功能各要一颗图标 ----------
      // 全部沿用上面同一套规格：16×16 画布、2px 笔宽、白色描边（运行时 tint）。
      // 不用 emoji / Unicode 符号——它们在不同平台上的字形、基线、粗细都无法控制，
      // 一混进来整排图标的视觉重量就散了。
      menu: function (g) {
        // 方框 + 两横线：与 text 图标的「裸三横线」区分开（后者没有边框）
        g.lineStyle(2, 0xffffff, 1);
        g.strokeRoundedRect(2, 2, 12, 12, 3);
        g.beginPath(); g.moveTo(5, 6.4); g.lineTo(11, 6.4); g.strokePath();
        g.beginPath(); g.moveTo(5, 9.8); g.lineTo(11, 9.8); g.strokePath();
      },
      settings: function (g) {
        // 齿轮：内圈 + 八根短齿（齿长压到 2.2，留出描边余量不越 16×16）
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.arc(8, 8, 3.6, 0, Math.PI * 2); g.strokePath();
        for (var i = 0; i < 8; i++) {
          var a = i * Math.PI / 4;
          g.beginPath();
          g.moveTo(8 + Math.cos(a) * 4.6, 8 + Math.sin(a) * 4.6);
          g.lineTo(8 + Math.cos(a) * 6.8, 8 + Math.sin(a) * 6.8);
          g.strokePath();
        }
      },
      cheat: function (g) {
        // 骰子「3」点面：作弊的语义一眼可读，且与其它图标的直线风格互补
        g.lineStyle(2, 0xffffff, 1);
        g.strokeRoundedRect(3, 3, 10, 10, 2);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(5.8, 5.8, 1.15);
        g.fillCircle(8, 8, 1.15);
        g.fillCircle(10.2, 10.2, 1.15);
      },
      condition: function (g) {
        // 通关条件：旗杆 + 三角旗面
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.moveTo(4, 2.5); g.lineTo(4, 13.5); g.strokePath();
        g.beginPath(); g.moveTo(4, 3.5); g.lineTo(12.5, 5.5); g.lineTo(4, 7.5); g.strokePath();
      },
      tutorial: function (g) {
        // 教程：问号（钩 + 竖 + 点）
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.arc(8, 6, 3.2, Math.PI * 0.92, Math.PI * 2.32); g.strokePath();
        g.beginPath(); g.moveTo(8, 9.2); g.lineTo(8, 10.8); g.strokePath();
        g.fillStyle(0xffffff, 1);
        g.fillCircle(8, 13.1, 1.15);
      },
      save: function (g) {
        // 存档管理：软盘（切角外框 + 上方滑片 + 下方标签）
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath();
        g.moveTo(3, 3); g.lineTo(11, 3); g.lineTo(13, 5); g.lineTo(13, 13); g.lineTo(3, 13);
        g.closePath(); g.strokePath();
        g.beginPath(); g.moveTo(6, 3); g.lineTo(6, 6.5); g.lineTo(10, 6.5); g.lineTo(10, 3); g.strokePath();
        g.beginPath(); g.moveTo(5, 13); g.lineTo(5, 9.5); g.lineTo(11, 9.5); g.lineTo(11, 13); g.strokePath();
      },
      legacy: function (g) {
        // 切换老版：两条反向箭头（一来一回）
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.moveTo(4.5, 5.5); g.lineTo(12, 5.5); g.strokePath();
        g.beginPath(); g.moveTo(11.5, 10.5); g.lineTo(4, 10.5); g.strokePath();
        g.fillStyle(0xffffff, 1);
        g.fillTriangle(5, 3, 5, 8, 2, 5.5);
        g.fillTriangle(11, 8, 11, 13, 14, 10.5);
      },
      difficulty: function (g) {
        // 难度：三根递增竖条（低 → 高）
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.moveTo(3.5, 13); g.lineTo(3.5, 9.5); g.strokePath();
        g.beginPath(); g.moveTo(8, 13); g.lineTo(8, 6.5); g.strokePath();
        g.beginPath(); g.moveTo(12.5, 13); g.lineTo(12.5, 3.5); g.strokePath();
      },
      power: function (g) {
        // 结束本局：电源符号（顶部留缺口的圆环 + 竖线）
        g.lineStyle(2, 0xffffff, 1);
        g.beginPath(); g.arc(8, 8.8, 5, -Math.PI / 3, Math.PI * 4 / 3, false); g.strokePath();
        g.beginPath(); g.moveTo(8, 2.4); g.lineTo(8, 8.4); g.strokePath();
      }
    };
    // 图标纹理按密度生成（16 逻辑像素的图形 → 16×d 像素的纹理）。
    // 显示端一律 setDisplaySize(逻辑尺寸)，所以布局完全不受影响，只是边缘变锐利。
    var d = deviceDpr();
    var g = null;
    Object.keys(defs).forEach(function (k) {
      var name = 'rt_ico_' + k;
      if (iconTextureReady(scene, name, 16, d)) return;
      if (!g) g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.clear();
      g.setScale(d);                    // generateTexture 会把对象变换一起烘进纹理
      defs[k](g);
      g.generateTexture(name, 16 * d, 16 * d);
    });
    if (g) g.destroy();
  }

  /** 流派色转 CSS 色串（文字用 —— Phaser 的 Text 只吃字符串色） */
function schoolCss(school) {
    return '#' + ('000000' + (SCHOOL_COLOR[school] || SCHOOL_COLOR['']).toString(16)).slice(-6);
  }

  /**
   * 遗物符号绘制上下文
   * ------------------------------------------------------------
   * 符号一律画在**中心坐标系**里（0,0 = 圆心，半径约 6.9 给人眼留白）。
   * 直接写 16×16 绝对坐标的话，每改一次环的粗细就要把所有符号重算一遍。
   *   move/line：抬笔 / 画线（不含落笔，连续调用即折线）
   *   ring/arc ：整圆 / 弧
   *   dot      ：实心圆点
   *   tri      ：实心三角
   *   w        ：改笔画粗细（主笔 1.7，细节 1.15 —— 副笔太粗会在 16px 里糊成一团）
   */
function relicPen(g) {
    // 当前笔宽自己记一份：dot/tri 会把 lineStyle 换成填充色，填完必须还回来 ——
    // 否则「先点一个点、再描一条线」的符号里，那条线会用填充残留的状态画出来
    var lw = 1.7;
    var api = {
      w: function (n) { lw = (n == null ? 1.7 : n); g.lineStyle(lw, 0xffffff, 1); return api; },
      move: function (x, y) { g.beginPath(); g.moveTo(8 + x, 8 + y); return api; },
      line: function (x, y) { g.lineTo(8 + x, 8 + y); g.strokePath(); return api; },
      // 折线一气呵成（只描一次边）：line 连打会在每个转折点留下加粗的接头
      poly: function (pts, close) {
        g.beginPath();
        for (var i = 0; i < pts.length; i++) {
          if (i === 0) g.moveTo(8 + pts[i][0], 8 + pts[i][1]);
          else g.lineTo(8 + pts[i][0], 8 + pts[i][1]);
        }
        if (close) g.closePath();
        g.strokePath();
        return api;
      },
      ring: function (r, a0, a1) { g.beginPath(); g.arc(8, 8, r, a0, a1, false); g.strokePath(); return api; },
      dot: function (x, y, r) {
        g.fillStyle(0xffffff, 1);
        g.fillCircle(8 + x, 8 + y, r == null ? 1.2 : r);
        g.lineStyle(lw, 0xffffff, 1);   // 还笔：见 lw 的说明
        return api;
      },
      tri: function (x1, y1, x2, y2, x3, y3) {
        g.fillStyle(0xffffff, 1);
        g.fillTriangle(8 + x1, 8 + y1, 8 + x2, 8 + y2, 8 + x3, 8 + y3);
        g.lineStyle(lw, 0xffffff, 1);   // 还笔
        return api;
      }
    };
    return api;
  }

  /**
   * 26 件遗物的符号 + 静态定义
   * ------------------------------------------------------------
   * ⚠️ label / quality / school / desc 与 经典2D.js 的 RELIC_POOL **逐字同源**。
   *    遗物详情的文案与图鉴说的是同一件事（改数值不会让界面说谎）。
   *    这里留一份只读副本的原因：宿主 setRelics() 只下发 id 列表，
   *    画布内拿不到 label 与 desc —— 而详情卡片恰恰只显示这两样。
   *    副本一旦与 RELIC_POOL 不同步，遗物条就会显示错名字，
   *    所以下面这段的每个字段都必须照着 RELIC_POOL 抄，不要在这里另写文案。
   *    （顺序无关，按 id 查表；新增遗物时两处一起加。）
   */
var RELIC_VIS = {
    // ===== 血怒流：主动掉血换输出 =====
    desperateStrike: { label: '破釜沉舟', quality: 'rare', school: 'blood', desc: '每损失 10% 生命，伤害 +7%（残血最多 +56%）· 与血之饥渴、荆棘之心成套',
      // 破盾：**盾牌轮廓本身保留完整**，只在中线切一道锯齿裂痕 ——
      // 试过"真的把轮廓也撕开"，结果盾牌在 16px 下认不出来了。
      // 可辨识优先于字面准确：先看得出是盾，再看出它裂了。
      draw: function (p) { p.w(1.7).poly([[-5.2, -3.0], [-5.2, 1.2], [0, 5.6], [5.2, 1.2], [5.2, -3.0], [0, -6.0]], true); p.w(1.15).poly([[0, -6.0], [-1.8, -2.2], [1.8, 0.4], [-1.8, 3.0], [0, 5.6]], false); }},
    bloodThirst: { label: '血之饥渴', quality: 'rare', school: 'blood', desc: '吸血等级 +1；生命 ≤50% 时吸血翻倍',
      draw: function (p) { p.w(1.7).poly([[0, -6.2], [3.6, 0.2], [3.6, 1.8]], false); p.move(0, -6.2).line(-3.6, 0.2); p.poly([[-3.6, 0.2], [-3.6, 2.0]], false); p.ring(2.5, 0.16, Math.PI - 0.16); p.w(1.15).dot(0, 1.3, 1.35); }},
    thornHeart: { label: '荆棘之心', quality: 'rare', school: 'blood', desc: '被命中反弹 +3；生命 ≤50% 时反伤翻倍',
      draw: function (p) { p.w(1.7).ring(4.7, 0, Math.PI * 2); for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 + Math.PI / 8; p.move(Math.cos(a) * 4.7, Math.sin(a) * 4.7).line(Math.cos(a) * 6.9, Math.sin(a) * 6.9); } p.w(1.15).dot(0, 0, 1.9); }},
    furyBlood: { label: '狂热之血', quality: 'common', school: 'blood', desc: '狂怒获取 +35%；生命 ≤50% 时再 +35%',
      draw: function (p) { p.w(1.7).ring(5.0, Math.PI * 0.72, Math.PI * 2.28); p.poly([[0, -1.0], [3.2, -5.4], [3.6, 0.2]], true); p.w(1.15).move(-3.2, 4.6).line(3.2, 4.6); }},
    immortalTotem: { label: '不朽图腾', quality: 'legendary', school: 'blood', desc: '致命伤保留 1 血（每层一次）· 敢残血作战的前提',
      draw: function (p) { p.w(1.7).poly([[-3.2, -6.0], [3.2, -6.0], [4.8, 3.4], [-4.8, 3.4]], true); p.w(1.15).move(-2.0, -1.4).line(2.0, -1.4); p.move(-2.4, 0.8).line(2.4, 0.8); p.move(-5.8, 5.4).line(5.8, 5.4); }},
    soulDrinker: { label: '汲魂者', quality: 'common', school: 'blood', desc: '击杀回复 2 生命；生命 ≤50% 时回复 4',
      // 击杀回血：用「被吸上来的一缕魂」而不是第二颗血滴 ——
      // 血滴已经给了「血之饥渴」，两件遗物同一个符号在条上就分不出来了
      draw: function (p) { p.w(1.7).poly([[-4.4, 6.0], [-4.4, 2.0], [-1.6, -1.0], [1.6, -3.6], [4.4, -5.4]], false); p.w(1.15).poly([[-1.4, 6.0], [-1.4, 3.0], [0.6, 0.6], [3.0, -1.4]], false); p.move(3.2, -2.6).line(4.6, -4.0); }},

    // ===== 完美流：判定窗口与判定收益 =====
    perfectInstinct: { label: '完美直觉', quality: 'rare', school: 'perfect', desc: '完美闪避窗口 +80ms，锐利持续 +2s',
      draw: function (p) { p.w(1.7).ring(5.4, 0, Math.PI * 2); p.w(1.15).ring(2.2, 0, Math.PI * 2); p.dot(0, 0, 1.25); p.w(1.7).move(-6.9, 0).line(-5.6, 0); p.move(6.9, 0).line(5.6, 0); p.move(0, -6.9).line(0, -5.6); p.move(0, 6.9).line(0, 5.6); }},
    ironWall: { label: '铁壁', quality: 'common', school: 'perfect', desc: '完美格挡窗口 +80ms',
      draw: function (p) { p.w(1.7).poly([[-5.4, -4.2], [5.4, -4.2], [5.4, 1.0], [0, 5.8], [-5.4, 1.0]], true); p.w(1.15).move(-5.4, -0.8).line(5.4, -0.8); p.move(-1.8, -3.4).line(-1.8, -1.6); p.move(1.8, -3.4).line(1.8, -1.6); p.move(-3.4, 1.6).line(-3.4, 3.0); }},
    counterBlade: { label: '反击之刃', quality: 'rare', school: 'perfect', desc: '盾反伤害 ×2 → ×3，盾反回 3 护盾',
      draw: function (p) { p.w(1.7).poly([[-5.0, 5.0], [2.2, -2.2], [4.6, -4.6]], false); p.w(1.15).move(-5.0, 5.0).line(-2.6, 4.0); p.move(-5.0, 5.0).line(-4.0, 2.6); p.w(1.7).poly([[1.0, -4.6], [4.6, -4.6], [4.6, -1.0]], false); }},
    sharpCore: { label: '锐利核心', quality: 'legendary', school: 'perfect', desc: '完美闪避的锐利倍率 2.2 → 3.0',
      draw: function (p) { p.w(1.7).poly([[0, -6.4], [1.9, -1.9], [6.4, 0], [1.9, 1.9], [0, 6.4], [-1.9, 1.9], [-6.4, 0], [-1.9, -1.9]], true); p.w(1.15).dot(0, 0, 1.2); }},
    windShadow: { label: '疾风残影', quality: 'rare', school: 'perfect', desc: '闪避无敌帧 +120ms，冲刺距离 +15%',
      draw: function (p) { p.w(1.7).ring(4.6, -Math.PI * 0.42, Math.PI * 0.42); p.poly([[-1.4, -2.8], [3.0, 0], [-1.4, 2.8]], true); p.w(1.15).ring(6.6, -Math.PI * 0.30, Math.PI * 0.30); }},

    // ===== 连携流：新资源的三个旋钮 =====
    linkHeart: { label: '连携之心', quality: 'rare', school: 'link', desc: '连携上限 3 → 5，能一口气攒更多',
      draw: function (p) { p.w(1.7).poly([[0, -6.4], [3.0, -3.2], [0, 0], [-3.0, -3.2]], true); p.poly([[0, 0], [3.0, 3.2], [0, 6.4], [-3.0, 3.2]], true); p.w(1.15).dot(0, 0, 1.05); }},
    unbroken: { label: '不屈意志', quality: 'legendary', school: 'link', desc: '挨打时连携只 −1 而非清零 · 与连携之心成套',
      draw: function (p) { p.w(1.7).poly([[-2.2, -6.4], [1.8, -2.0], [-1.2, 1.2], [2.2, 6.4]], false); p.w(1.15).poly([[-4.8, -6.4], [-4.8, -2.4], [-3.0, -0.6]], false); p.poly([[4.8, 6.4], [4.8, 2.4], [3.0, 0.6]], false); }},
    echoMaster: { label: '回响精通', quality: 'rare', school: 'link', desc: '连携招式倍率 1.6 → 2.2',
      draw: function (p) { p.w(1.15).dot(-4.2, 0, 1.3); p.w(1.7).ring(2.8, -Math.PI * 0.58, Math.PI * 0.58); p.ring(5.4, -Math.PI * 0.52, Math.PI * 0.52); }},
    executioner: { label: '处决者', quality: 'rare', school: 'link', desc: '斩杀线 +10%；斩杀成功回 1 连携',
      draw: function (p) { p.w(1.7).poly([[-4.8, 6.2], [3.0, 0.6]], false); p.move(-2.6, 2.6).line(-0.4, 4.4); p.w(1.15).ring(4.0, -2.5, -0.6); p.w(1.7).move(5.2, -6.2).line(5.2, -3.4); }},
    heavyStrike: { label: '重击', quality: 'common', school: 'link', desc: '跳劈 +0.4 倍、埋人 +12%；跳劈消耗连携时倍率再 +0.6',
      draw: function (p) { p.w(1.7).poly([[1.0, -6.4], [5.0, -3.0], [1.0, 0.4]], true); p.move(1.0, -3.0).line(-2.4, 0.6); p.w(1.15).move(-4.4, 2.2).line(-1.0, 2.2); p.move(-5.4, 4.4).line(0.6, 4.4); p.w(1.7).dot(3.6, 3.6, 1.5); },
      // 坠星（远程）：**一条竖落的轨迹 + 底部放射**（"砸下来会溅开"），
      // 和重击的"箭头 + 两道横线"区分开 —— 横线读作"重"，放射线读作"溅射"
      variants: {
        ranged: { label: '坠星', desc: '空中射击伤害 +0.4 倍，命中溅射 40px',
          draw: function (p) {
            p.w(1.7).poly([[0.8, -6.4], [0.8, 0.6]], false);
            p.tri(0.8, 3.4, -1.8, 0.4, 3.4, 0.4);
            p.w(1.15).poly([[-5.6, 5.4], [-2.6, 3.4]], false);
            p.poly([[0.8, 6.0], [0.8, 4.4]], false);
            p.poly([[5.8, 4.2], [3.0, 3.0]], false);
          } }
      }},

    // ===== 贪婪流：收益换风险 =====
    greedyHeart: { label: '贪婪之心', quality: 'rare', school: 'greed', desc: '金币获取 +60%；受到的伤害 +20%',
      draw: function (p) { p.w(1.7).ring(5.4, 0, Math.PI * 2); p.w(1.15).ring(3.1, 0, Math.PI * 2); p.w(1.7).dot(0, 0, 1.4); }},
    merchantEye: { label: '商人眼光', quality: 'common', school: 'greed', desc: '商店价格 −25%',
      draw: function (p) { p.w(1.7).poly([[-6.4, 0], [-3.4, -3.0], [3.4, -3.0], [6.4, 0], [3.4, 3.0], [-3.4, 3.0]], true); p.w(1.15).ring(1.9, 0, Math.PI * 2); p.dot(0, 0, 0.95); }},
    fateWheel: { label: '命运轮盘', quality: 'legendary', school: 'greed', desc: '每清一个房间随机 +2~8 金币 或 −1 生命',
      draw: function (p) { p.w(1.7).ring(5.6, 0, Math.PI * 2); for (var i = 0; i < 6; i++) { var a = i * Math.PI / 3; p.move(Math.cos(a) * 2.2, Math.sin(a) * 2.2).line(Math.cos(a) * 5.6, Math.sin(a) * 5.6); } p.w(1.15).ring(2.2, 0, Math.PI * 2); }},

    // ===== 通用：不参与成套，用中性灰 =====
    lightBoots: { label: '轻盈之靴', quality: 'common', school: '', desc: '体力上限 +30，停手回复 +30%',
      draw: function (p) { p.w(1.7).poly([[-5.6, -2.2], [0.0, -5.0], [5.6, -2.2], [0.0, 0.6]], true); p.w(1.15).poly([[-4.8, 0.6], [0.0, 3.4], [4.8, 0.6]], false); p.poly([[-3.6, 3.0], [0.0, 5.4], [3.6, 3.0]], false); }},
    airFeather: { label: '滞空之羽', quality: 'rare', school: '', desc: '空中闪避保留的坠速更小，且不消耗体力',
      draw: function (p) { p.w(1.7).poly([[3.0, 5.4], [3.6, -1.4], [0.0, -5.6], [-3.2, -1.6], [-2.6, 5.4]], true); p.w(1.15).dot(0.2, -2.8, 1.05); }},
    shieldResonance: { label: '护盾共鸣', quality: 'common', school: '', desc: '任何来源获得的护盾 +2；完美格挡额外 +3',
      draw: function (p) { p.w(1.7).poly([[0, -6.2], [4.2, -3.2], [4.2, 1.2], [0, 4.8], [-4.2, 1.2], [-4.2, -3.2]], true); p.w(1.15).ring(1.6, 0, Math.PI * 2); p.dot(0, 0, 1.05); }},
    chainMaster: { label: '连击大师', quality: 'rare', school: '', desc: '连招窗口 +250ms，第 3 段横扫 +50%',
      draw: function (p) { p.w(1.7).move(-5.8, 1.2).line(5.8, 1.2); p.w(1.15).move(-5.8, -3.6).line(2.2, -3.6); p.move(-5.8, 6.0).line(4.6, 6.0); },
      // 连珠（远程）：**三点成串 + 侧面一道速度弧**（点读作"弹"，横线才读作"段"）
      variants: {
        ranged: { label: '连珠', desc: '连射间隔 −12%，每第 3 发伤害 +50%',
          draw: function (p) {
            p.w(1.7).dot(-4.8, 0.2, 1.30);
            p.dot(-2.0, 0.2, 1.30);
            p.dot(0.8, 0.2, 1.30);
            p.w(1.15).ring(4.8, -Math.PI * 0.30, Math.PI * 0.30);
          } }
      }},
    huntMark: { label: '猎杀标记', quality: 'legendary', school: '', desc: '斩杀线提升至 50%',
      draw: function (p) { p.w(1.7).ring(4.6, 0, Math.PI * 2); p.move(-6.9, 0).line(-3.2, 0); p.move(6.9, 0).line(3.2, 0); p.move(0, -6.9).line(0, -3.2); p.move(0, 6.9).line(0, 3.2); p.w(1.15).dot(0, 0, 1.5); }},
    trackingCharm: { label: '觅隙', quality: 'rare', school: '', desc: '挥砍自动朝最近敌人偏转 12°，判定宽度 +6px',
      // 觅隙（近战）：**一道斜刃 + 分离的刃尖**（会自己找过去）。
      // 与追踪符的弧线刻意相反：直线读作"斩"，弧线才读作"拐弯的弹道"。
      // 第一版加过护手，16px 下和刃身糊成一条斜杠 —— 删掉，只留刃与尖。
      draw: function (p) {
        p.w(1.7).poly([[5.0, -6.0], [-0.6, 1.4]], false);
        p.w(1.15).poly([[-0.6, 1.4], [-0.6, 2.6]], false);
        p.tri(-0.6, 5.4, -3.0, 2.2, 1.8, 2.2);
      },
      variants: {
        ranged: { label: '追踪符', desc: '远程普攻追踪 +50%，弹速 +10%',
          // 追踪符：一道**指向的弧** + 箭头（弹道会拐弯去追目标）
          draw: function (p) { p.w(1.7).ring(5.2, -Math.PI * 0.78, Math.PI * 0.78); p.tri(4.6, 0, 1.0, -2.2, 1.0, 2.2); p.w(1.15).dot(-1.6, 0, 1.15); } }
      }},
    piercingArrow: { label: '裂阵', quality: 'rare', school: '', desc: '第 3 段横扫多命中 1 个目标',
      // 裂阵（近战）：**三道竖列被同一条斜线齐齐切开** —— 阵型裂了，多一个人被扫到。
      // 切口的 y 随 x 线性变化，断点连起来就是那道斜劈（比"画一条斜线压过去"更干净：
      // 压过去的第一版在 16px 下变成了 Σ）。
      draw: function (p) {
        // 两道竖列（各被斜切一个缺口）+ 一道穿过缺口的斜劈。
        // 只留两条是对的：三条在 16px 下会连成一个「H」，读不出"裂"。
        var xs = [-4.4, 4.4];
        for (var i = 0; i < xs.length; i++) {
          var x = xs[i], cut = -x * 0.70;
          p.w(1.6).poly([[x, -6.0], [x, cut - 1.5]], false);
          p.poly([[x, cut + 1.5], [x, 6.0]], false);
        }
        p.w(1.15).poly([[-4.4, 3.08], [4.4, -3.08]], false);
      },
      variants: {
        ranged: { label: '穿透之矢', desc: '远程普攻穿透 +1',
          draw: function (p) { p.w(1.7).move(-5.4, 0).line(3.6, 0); p.w(1.15).poly([[3.6, -3.0], [6.6, 0], [3.6, 3.0]], true); p.w(1.7).move(-5.4, -3.0).line(-2.0, 0); p.move(-5.4, 3.0).line(-2.0, 0); } }
      }},
    abyssMark: { label: '深渊印记', quality: 'rare', school: '', desc: '遗物三选一变四选一',
      draw: function (p) { p.w(1.7).dot(0, -4.4, 1.5); p.w(1.15).dot(-4.4, 2.6, 1.5); p.dot(4.4, 2.6, 1.5); p.w(1.7).ring(6.6, 0, Math.PI * 2); }}
  };

  /** 取一件遗物的视觉定义（id 不认识时给一个中性的兜底，绝不返回 undefined） */
var RELIC_FALLBACK = {
    label: '未知遗物', quality: 'common', school: '',
    desc: '这件遗物不在图标表里 —— 请对照图鉴确认它的效果。',
    draw: function (p) { p.w(1.7).ring(5.4, 0, Math.PI * 2); p.w(1.15).dot(0, -2.0, 1.2); p.move(0, 0.6).line(0, 4.0); }
  };

  /** 当前英雄的武器口径（双套遗物用；没有场景时按近战算） */
function currentWeaponKind() {
    var sc = state.scene;
    try { return (sc && sc.heroRanged && sc.heroRanged()) ? 'ranged' : 'melee'; } catch (e) { return 'melee'; }
  }

  /**
   * 取一件遗物的视觉定义（id 不认识时给一个中性的兜底，绝不返回 undefined）
   * 2.9.2 F7：4 件双套遗物有 variants，没传 weapon 时按当前英雄取 ——
   * 图标、名字、描述三样必须同源，否则会出现"图标是觅隙、名字是追踪符"。
   */
function relicVis(id, weapon) {
    var v = RELIC_VIS[id];
    if (!v) return RELIC_FALLBACK;
    if (!v.variants) return v;
    var ov = v.variants[weapon || currentWeaponKind()];
    if (!ov) return v;
    var out = {};
    for (var k in v) out[k] = v[k];
    for (var k2 in ov) out[k2] = ov[k2];
    return out;
  }

  /** 遗物图标纹理键（双套遗物有两张纹理：@m 近战 / @r 远程） */
function relicTexKey(id, weapon) {
    var v = RELIC_VIS[id];
    if (!v) return null;
    if (!v.variants) return 'rt_rl_' + id;
    return 'rt_rl_' + id + '@' + ((weapon || currentWeaponKind()) === 'ranged' ? 'r' : 'm');
  }

  /**
   * 生成遗物图标纹理（白色符号 + 流派色环）
   * ------------------------------------------------------------
   * 一次把 26 件全画出来（每张 16×16，共约 26 KB 显存），不做按需：
   * 玩家随时可能拿到任意一件，而"拿到的那一刻"正是最需要看清楚的时候，
   * 那时再去生成纹理就是一次可感知的卡顿。
   * 形状变化（被布局编辑器缩放）不重新生成 —— 16→22px 的放大靠纹理过滤即可。
   * 2.9.2：双套遗物两套都画（多 4 张，代价可忽略），换英雄时无需重建纹理。
   */
function ensureRelicTextures(scene, g) {
    var made = 0;
    var d = deviceDpr();
    function drawOne(name, vis, id) {
      if (iconTextureReady(scene, name, 16, d)) return;
      if (!g) g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.clear();
      g.setScale(d);                   // 与 rt_ico_* 同一套做法：纹理按密度生成
      // 内圈：流派色薄涂（8%）
      var tint = SCHOOL_COLOR[vis.school] || SCHOOL_COLOR[''];
      g.fillStyle(tint, 0.08);
      g.fillCircle(8, 8, 7.0);
      // 符号：白色，运行时按状态 tint。
      // ⚠️ 每件遗物用一个**独立的笔**：笔宽是笔自己的状态（见 relicPen 的 lw），
      //    共用一支笔会让上一件遗物留下的线宽串到下一件上去。
      try { vis.draw(relicPen(g)); } catch (e) { console.warn('[战斗2D] 遗物图标绘制失败：' + id, e); }
      // 色环：1px，画在符号之后（压住越界的笔画端点，不让符号糊出圆外）
      g.lineStyle(1, tint, 0.92);
      g.strokeCircle(8, 8, 7.0);
      g.generateTexture(name, 16 * d, 16 * d);
      made++;
    }
    Object.keys(RELIC_VIS).forEach(function (id) {
      var v = RELIC_VIS[id];
      if (v.variants) {
        ['melee', 'ranged'].forEach(function (w) {
          drawOne(relicTexKey(id, w), relicVis(id, w), id);
        });
      } else {
        drawOne('rt_rl_' + id, v, id);
      }
    });
    if (g && made) g.destroy();
    return made;
  }

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /** 遗物详情卡片的动作分发（列表页 / 属性页共用一套动作名） */
  onRelicAction: function (action) {
      if (action === 'relic:close') { this.closeRelicPanel(); return; }
      if (action === 'relic:stats') {
        // 列出遗物 → 属性明细：两页互斥，切换时把另一层收干净
        this.relicView = 'stats';
        if (this.relicLayer) { this.destroyLayer('relicLayer'); this.relicLayer = null; }
        this.panelButtons.relic = [];
        this.buildRelicStatsLayer();
        return;
      }
      if (action === 'relic:statsBack') {
        // 没有遗物时不该"返回遗物列表"——那会进入一张写着"本局还没有遗物"的
        // 空卡片，而玩家本来就是从「属性」按钮直接进来的，没有列表可退。
        // 这时返回按钮的真实语义是"关闭"，按钮文案在 buildRelicStatsLayer 里
        // 已经跟着改成「返回战斗」。
        if (!(this.relics || []).length) { this.closeRelicPanel(); return; }
        this.relicView = 'list';
        if (this.relicStatsLayer) { this.destroyLayer('relicStatsLayer'); this.relicStatsLayer = null; }
        this.panelButtons.relicStats = [];
        this.buildRelicLayer();
        return;
      }
      if (action === 'relic:prev') {
        if (this.relicPage > 0) { this.relicPage--; this.buildRelicLayer(); }
        return;
      }
      if (action === 'relic:next') {
        if (this.relicPage < (this.relicPageCount || 1) - 1) { this.relicPage++; this.buildRelicLayer(); }
        return;
      }
    },
    // ============================================================
    //  遗物条（v2.8.1）
    // ------------------------------------------------------------
    //  解决什么：2.7 把主画面换成 2D 之后，遗物在画面上只剩菜单里一个数字。
    //  而 27 件遗物分四流派、同派互相放大 —— 看不见自己拿了什么、在凑哪一套，
    //  构筑这件事就不成立。
    //
    //  为什么不加按钮：加一颗「遗物」按钮等于把画面上已经过多的按钮再 +1。
    //  这里改成**把图标直接嵌进主角血条组**：它长在血条下面，读作「这个角色的
    //  装备」，而不是一颗新的系统入口。玩家不需要学一个新按钮 ——
    //  看到图标就点，这是所有游戏通用的直觉。
    //
    //  信息分层（对应用户要求的「可以不直接显示」）：
    //    · 图标 + 流派色环 → 常驻，一眼看出「有几件、哪几派」
    //    · 点图标 / 点 +N  → 详情卡片：逐件效果 + 品质 + 属性明细
    //  属性明细是刻意一起搬进去的：`statPanelMetrics` 在手机横屏下会把
    //  8 个属性格整块收起（rows: 0），而它原来的兜底说明是「随时切文字界面」——
    //  那个按钮在 v2.8 已经删掉了。不给这批数值一个新出口，我就不该收它们。
    // ============================================================

    /** 三档 HUD 密度是否允许常驻遗物条 */
  relicStripWanted: function () {
      var d = this.hudDensity || 'auto';
      // 「极简」档不常驻遗物条：这一档的语义就是"只留三条资源条，其余都进详情卡片"，
      // 而详情卡片的入口现在是常驻按钮行里的「属性」胶囊（id = stats）——
      // 不依赖遗物条，所以这里可以老老实实按档位收掉。
      // （2.8.1 当初不敢收，是因为那唯一的出口「▸ 属性」正好长在遗物条上。）
      // 页面被切到后台 / 窗口最小化时，Phaser 的 scale 会被置成 0（浏览器把
      // canvas 尺寸归零）。这时候**不做任何判断**：保持现状比按 0 宽重排安全得多 ——
      // 按 0 宽会把遗物条判成"放不下"而收起，回到前台再展开，
      // 中间那一帧的收起/展开会把玩家调好的自定义布局顶掉。
      if (!(this.scale.width > 0)) return this._relicStripVisible === true;
      if (d === 'minimal') return false;
      // 「完整」档无条件显示（玩家显式要求看更多）；自动与精简档按屏幕判断。
      // 阈值 17 个图标 ≈ 4 件遗物之后开始出「+N」：再宽也只是把数字往后挪，
      // 不如把空间留给战场（一排图标本来就该是"扫一眼"的信息，不是清单）。
      return d === 'full' || this.scale.width >= 420;
    },
    /** 建立遗物条的显示对象（只建一次；位置与显隐由 layoutRelicStrip 定） */
  buildRelicStrip: function () {
      var self = this;
      if (this.relicStrip) return;
      ensureRelicTextures(this, null);

      this.relicStrip = this.add.container(0, 0).setScrollFactor(0);
      this.relicStripIcons = [];
      this.relicRects = [];          // 命中区（含 `+N` 那一格）

      this.relicChipLabel = this.add.text(24, 8, '遗物', {
        fontSize: '10px', color: '#8f86c8', fontStyle: 'bold'
      }).setOrigin(0, 0.5);
      this.relicChipLabel.setLetterSpacing(2);
      this.relicChipLabel.setShadow(0, 1, '#04060f', 4, false, true);
      this.relicChipCount = this.add.text(24, 8, '', {
        fontSize: '10px', color: UI.muted, fontStyle: 'bold'
      }).setOrigin(1, 0.5);
      this.relicChipEmpty = this.add.text(24, 8, '暂无 · 精英与层主必掉', {
        fontSize: '10px', color: UI.muted
      }).setOrigin(0, 0.5);
      this.relicChipMore = this.add.text(24, 8, '', {
        fontSize: '10px', color: UI.gold, fontStyle: 'bold'
      }).setOrigin(0, 0.5);
      // ⓘ 「▸ 属性」那颗小字入口已经搬走了：现在它是常驻按钮行里的正式胶囊
      //   （id = stats，见 buildHud）。遗物条这一行只负责"遗物"本身。

      this.relicStrip.add([this.relicChipLabel, this.relicChipCount,
        this.relicChipEmpty, this.relicChipMore]);

      // 图标池：按 4 件预留（绝大多数一局拿不到更多），不够时按需扩。
      // 每个图标是一张 16×16 的 Image（白符号 + 流派色环），显示尺寸由布局给。
      for (var i = 0; i < 4; i++) this._pushRelicIcon();

      this.hud.add(this.relicStrip);
      this.layoutRelicStrip();
      this.refreshRelicStrip();
    },
    /** 往图标池里加一张（纹理在 setTexture 时按 id 指到 rt_rl_<id>） */
  _pushRelicIcon: function () {
      var img = this.add.image(0, 0, 'rt_rl_abyssMark').setOrigin(0.5);
      img.setVisible(false);
      this.relicStrip.add(img);
      this.relicStripIcons.push(img);
      return img;
    },
    /**
     * 按当前尺寸与密度重排遗物条（不改显隐，显隐由 refreshRelicStrip 定）
     * @param {number} [sizeW] 指定宽度。不传就用实时画布宽度 ——
     *   与 layoutHudButtons(sizeW) 同一套约定：布局函数都能按"假定宽度"算，
     *   这样窄屏行为可以脱离真实窗口尺寸被单独验证（真实浏览器里
     *   `scale.width` 是只读的 getter，想靠赋值模拟窄屏是做不到的）。
     */
  layoutRelicStrip: function (sizeW) {
      if (!this.relicStrip) return;
      var W = (sizeW && sizeW > 0) ? sizeW : this.scale.width;
      // 页面在后台时 scale 会被置 0（见 relicStripWanted 的说明）。
      // 阈值用 40 而不是 0：舞台刚建立那一帧 scale 可能是 1×1，
      // 按 1 排出来的坐标（计数被摆到 x = -11）会一直留到下一轮可见时才纠正。
      if (!(W > 40)) return;
      var k = clamp(Math.min(W / 900, 1), 0.68, 1);
      var rh = Math.max(18, Math.round(20 * k));      // 行高
      this._relicRowH = rh;
      // 图标直径：与属性面板的字号观感对齐（12px 字 ≈ 18px 图标）
      var d = Math.max(15, Math.round(17 * k));
      this._relicIconD = d;
      var gap = Math.max(3, Math.round(4 * k));
      this._relicGap = gap;

      // 可用宽度：从 x=24 起，右侧留 12；但若右列（环境 / 诅咒胶囊）会压到
      // 左侧，就把收窄也一起算进来。
      // ⚠️ 不能只依赖 _envHudMinTop / _envPanelW：那两个值由 layoutEnvHud 写入，
      //    而它跑在 layoutHudButtons 的后半段 —— 首帧 / 换层 / 改密度时它们可能还没
      //    算出来（undefined），此时若按整屏宽度排图标，窄屏上遗物条会横穿到右列底下。
      //    所以这里**无条件**按右列宽度设一个上界，时序无关。
      var availRight = W - 12;
      var rightColLeft = W - 24 - (this._envPanelW || ENV.panelW);
      // 右列真的会横着撞上左列时，给遗物条留的右边界退到它之前
      if (rightColLeft < 24 + Math.round(252 * k) + 120) {
        availRight = Math.min(availRight, Math.max(24 + 96, rightColLeft - 8));
      }

      // 先给标签与计数留位：标签「遗物」+ 右侧计数文案
      var labW = this.relicChipLabel.width + 6;
      var cntW = this.relicChipCount.width + 8;
      var iconLeft = 24 + Math.round(labW) + 4;
      var iconRight = availRight - Math.round(cntW);

      var maxN = Math.max(1, Math.floor((iconRight - iconLeft + gap) / (d + gap)));
      maxN = Math.min(maxN, 12);
      var rel = this.relics || [];
      var showAll = rel.length <= maxN;
      var shown = showAll ? rel.length : Math.max(1, maxN - 1);   // 留一格给 +N

      while (this.relicStripIcons.length < shown) this._pushRelicIcon();

      var y = RELIC_ROW_CY;
      var x = iconLeft;
      for (var i = 0; i < this.relicStripIcons.length; i++) {
        var img = this.relicStripIcons[i];
        var on = i < shown;
        img.setVisible(on);
        if (on) {
          img.setDisplaySize(d, d);
          img.setPosition(x + d / 2, y);
          x += d + gap;
        }
      }
      this._relicShown = shown;
      this._relicIconLeft = iconLeft;
      this._relicIconRight = iconRight;

      // 右侧计数 / `+N`：在行内右对齐（图标不一定铺满，跟着图标尾部更自然）
      var tailX = Math.min(x - gap + Math.max(6, Math.round(8 * k)), availRight);
      this._relicTailX = tailX;
      this.relicChipMore.setPosition(tailX, y);
      this.relicChipLabel.setPosition(24, y);
      this.relicChipCount.setPosition(availRight, y);
      this.relicChipEmpty.setPosition(24 + Math.round(labW) + 4, y);
    },
    /**
     * 同步遗物条的内容（遗物增减、属性面板是否收起、密度变化都要走这里）
     * @param {number} [sizeW] 指定宽度（只给验证/测试用，见 layoutRelicStrip）
     */
  refreshRelicStrip: function (sizeW) {
      if (!this.relicStrip) return;
      var W = (sizeW && sizeW > 0) ? sizeW : this.scale.width;
      var rel = this.relics || [];
      var wanted = this.relicStripWanted() && rel.length > 0;
      // 没有遗物、或者当前档位不常驻 → 整条不占位，属性面板与下面的按钮整体上移。
      // （属性明细的入口现在是常驻按钮行里的「属性」胶囊，不再靠这一行托着。）
      // ⚠️ 收起来的时候必须把**容器本身**也设成不可见：
      //    这个容器在 buildRelicStrip 里是默认可见的，容器里的「遗物 / 暂无…」小字
      //    若只靠 _relicStripVisible 这个布尔量"当作没显示"，字还是会画在
      //    狂怒条与属性面板之间（实测就是这么冒出来的）。
      if (!wanted) {
        if (this._relicStripVisible || this.relicStrip.visible) {
          this._relicStripVisible = false;
          this.relicStrip.setVisible(false);
          this.layoutRelicStrip(W);
          this.layoutStatPanel(W);
        }
        return;
      }
      if (!this._relicStripVisible) {
        this._relicStripVisible = true;
        this.relicStrip.setVisible(true);
        this.layoutRelicStrip(W);
        this.layoutStatPanel(W);     // 行了占位，属性面板得往下让
      }
      this.layoutRelicStrip(W);

      var shown = this._relicShown || 0;
      var vis = rel.slice(0, shown);
      var k = clamp(Math.min(W / 900, 1), 0.68, 1);
      for (var i = 0; i < shown; i++) {
        var img = this.relicStripIcons[i];
        if (!img) continue;
        var id = (typeof vis[i] === 'string') ? vis[i] : (vis[i] && vis[i].id);
        // 认不出的 id 走兜底纹理：不认识的遗物也要看得见（宁可显示一个问号），
        // 而不是在条上留一个空洞 —— 空洞会让玩家以为"我少拿了一件"。
        // 2.9.2 F7：双套遗物按当前英雄取对应那一张（@m / @r）
        var tex = relicTexKey(id) || 'rt_rl___missing';
        if (!this.textures.exists(tex)) {
          if (!this.textures.exists('rt_rl___missing')) {
            var g = this.make.graphics({ x: 0, y: 0 }, false);
            RELIC_FALLBACK.draw(relicPen(g));
            g.lineStyle(1, SCHOOL_COLOR[''], 0.92);
            g.strokeCircle(8, 8, 7.0);
            g.generateTexture('rt_rl___missing', 16, 16);
            g.destroy();
          }
          tex = 'rt_rl___missing';
        }
        img.setTexture(tex);
        img.setDisplaySize(this._relicIconD || 17, this._relicIconD || 17);
      }

      var extra = rel.length - shown;
      var showMore = extra > 0;
      this.relicChipMore.setText(showMore ? ('+' + extra) : '');
      var has = rel.length > 0;
      this.relicChipLabel.setText('遗物');
      this.relicChipCount.setText(rel.length + ' 件');

      // 命中区：图标各一格；`+N` 单独一格（开详情卡片）
      var rects = [];
      var gap = this._relicGap || 4, d = this._relicIconD || 17;
      var rowY = RELIC_ROW_CY;
      var pad = 3;
      for (var j = 0; j < shown; j++) {
        var img2 = this.relicStripIcons[j];
        if (!img2) continue;
        rects.push({
          x: img2.x - d / 2 - pad, y: rowY - d / 2 - pad,
          w: d + pad * 2, h: d + pad * 2, i: j, kind: 'relic'
        });
      }
      if (showMore) {
        var tw = this.relicChipMore.width;
        var tx = this._relicTailX != null ? this._relicTailX : this._relicIconLeft;
        rects.push({
          x: tx - pad, y: rowY - 9, w: tw + pad * 2, h: 18, i: -1, kind: 'open'
        });
      }
      this.relicRects = rects;

      // 标签与计数的可见性（这一行现在只承载遗物本身）
      this.relicChipLabel.setVisible(has);
      this.relicChipEmpty.setVisible(false);
      this.relicChipCount.setVisible(has);
      this.relicChipMore.setVisible(showMore);
    },
    /** 遗物条命中测试（与 uiHitTest 同一优先级：点得到的一定会响应） */
  relicHitTest: function (p) {
      if (!this._relicStripVisible || !this.relicRects) return null;
      for (var i = 0; i < this.relicRects.length; i++) {
        var r = this.relicRects[i];
        if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return { rect: r, i: r.i };
      }
      return null;
    },
    // ---------- 遗物详情卡片 ----------
    /**
     * 打开遗物详情
     * ------------------------------------------------------------
     * 战斗暂停的做法与图鉴一致（_pausedForRelic）：它是"停下来读"的信息面板，
     * 不暂停等于让玩家在弹幕里读说明书。
     */
  openRelicPanel: function () {
      if (this.relicOpen) { this.closeRelicPanel(); return; }
      if (this._finished || this.heroDead) return;
      if (this.panelOverlayOpen()) return;      // 别的面板开着时不叠上来
      this.relicOpen = true;
      this.relicPage = 0;
      this.dodging = false; this.dodgeReadyAt = 0;
      this.lowerGuard();
      this._pausedForRelic = !this.mapOpen && !this.deathOpen;
      if (this._pausedForRelic) { try { this.physics.world.pause(); } catch (e) { /* 忽略 */ } }
      this.attacking = false; this.diving = false; this.isCharging = false;
      if (this.chargeRing) this.chargeRing.setVisible(false);
      if (this.diveFx) this.diveFx.setVisible(false);
      if (this.hero) this.hero.setVelocity(0, 0);
      if (this.touchUI) this.touchUI.setVisible(false);
      this.buildRelicLayer();
      if (this.relicLayer) {
        this.relicLayer.setAlpha(0);
        this.tweens.add({ targets: this.relicLayer, alpha: 1, duration: 180 });
      }
      sfx('click');
      this.syncUiBarVisibility();
    },
    /**
     * 直接打开「属性明细」页（不经过遗物列表）
     * ------------------------------------------------------------
     * 常驻按钮行里的「属性」胶囊（id = stats）走的就是这条路：
     * 玩家点它是为了看数值，先弹一张遗物列表只会多一次点击；
     * 属性页本身不依赖遗物数据（它读的是 hero 与 statItems），所以这条路成立。
     */
  openRelicStatsPage: function () {
      if (this.relicOpen) return;
      if (this._finished || this.heroDead) return;
      if (this.panelOverlayOpen()) return;
      this.relicOpen = true;
      this.relicView = 'stats';
      this.relicPage = 0;
      this.dodging = false; this.dodgeReadyAt = 0;
      this.lowerGuard();
      this._pausedForRelic = !this.mapOpen && !this.deathOpen;
      if (this._pausedForRelic) { try { this.physics.world.pause(); } catch (e) { /* 忽略 */ } }
      this.attacking = false; this.diving = false; this.isCharging = false;
      if (this.chargeRing) this.chargeRing.setVisible(false);
      if (this.diveFx) this.diveFx.setVisible(false);
      if (this.hero) this.hero.setVelocity(0, 0);
      if (this.touchUI) this.touchUI.setVisible(false);
      this.buildRelicStatsLayer();
      if (this.relicStatsLayer) {
        this.relicStatsLayer.setAlpha(0);
        this.tweens.add({ targets: this.relicStatsLayer, alpha: 1, duration: 180 });
      }
      sfx('click');
      this.syncUiBarVisibility();
    },
  closeRelicPanel: function () {
      if (!this.relicOpen) return;
      this.relicOpen = false;
      // ⚠️ 两张卡片都要收：它们同属「遗物」这一个面板、在同一时刻只有一张存在，
      //    但关闭路径只有这一条 —— 只销毁 relicLayer 的话，从属性页关掉时
      //    relicStatsLayer 会留在场景里（每开一次多留一层显示对象与一颗按钮）。
      this.destroyLayer('relicLayer');
      this.destroyLayer('relicStatsLayer');
      this.panelButtons.relic = [];
      this.panelButtons.relicStats = [];
      this.relicRects2 = [];
      sfx('click');
      if (this._pausedForRelic) {
        this._pausedForRelic = false;
        try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      }
      if (this.mapOpen) { this.buildMapLayer(); return; }
      if (this.deathOpen) return;
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
      this.syncUiBarVisibility();
    },
    /** 一行遗物的文字按可用宽度缩字号；实在放不下才截断（下限 9px） */
  fitRelicText: function (str, baseFs, availW) {
      if (!this._measure) this._measure = this.add.text(0, 0, '', { fontSize: '12px' }).setVisible(false);
      var m = this._measure;
      m.setText(str);
      m.setFontSize(baseFs);
      var w = m.width;
      if (w <= availW || availW <= 8) return { fs: baseFs, text: str };
      var fs = Math.max(9, Math.floor(baseFs * availW / w));
      m.setFontSize(fs);
      if (m.width <= availW) return { fs: fs, text: str };
      var cut = str, guard = 0;
      while (cut.length > 2 && m.width > availW && guard++ < 90) {
        cut = cut.slice(0, -1);
        m.setText(cut + '…');
      }
      return { fs: fs, text: cut + '…' };
    },
  buildRelicLayer: function (sizeW, sizeH) {
      var self = this;
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) { fixCanvasSize(); return null; }
      if (this.relicLayer) this.destroyLayer('relicLayer');

      var rel = (this.relics || []).slice();
      var mini = W < 700 || H < 420;
      var L = this.add.container(0, 0).setDepth(2320).setScrollFactor(0);
      this.relicLayer = L;
      this.panelButtons.relic = [];
      this.relicRects2 = [];

      this.addDim(L, W, H, 0.8);
      var pad = mini ? 14 : 20;
      var pw = Math.min(W - (mini ? 16 : 80), mini ? 640 : 720);

      // 高度**按内容算**，不是固定值：
      // 一局通常只拿 3~8 件遗物，固定 560 会在只有两件时留下半屏空白
      // （第一版就是这样，看起来像个坏掉的对话框）。清单类面板的规矩是
      // 「有多少内容就占多少地方」，留白只该出现在内容多到需要翻页时。
      var rowH = mini ? 38 : 44;
      var headH = mini ? 46 : 56;          // 标题行 + 与列表的间距
      var footH = mini ? 40 : 46;
      var listPadY = mini ? 14 : 18;       // 列表卡自身的内边距（上下各一份）
      var wantRows = Math.max(rel.length, 1);
      var listH = wantRows * rowH + listPadY;
      // 上限：不能顶出画面（内容真多时走分页）
      var maxListH = H - (mini ? 90 : 150) - headH - footH;
      if (listH > maxListH) listH = maxListH;
      var ph = Math.min(headH + listH + footH, H - (mini ? 16 : 60));
      var px = Math.round((W - pw) / 2), py = Math.round((H - ph) / 2);
      this.addPanel(L, px, py, pw, ph, {});

      // ---- 页眉：标题 + 件数 ----
      var titleFs = mini ? 16 : 20;
      L.add(this.add.text(px + pad, py + (mini ? 14 : 18), '本局遗物', {
        fontSize: titleFs + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: mini ? 2 : 3
      }).setOrigin(0, 0.5));
      var cntTxt = rel.length + ' / ' + Object.keys(RELIC_VIS).length + ' 件';
      L.add(this.add.text(px + pw - pad, py + (mini ? 14 : 18), cntTxt, {
        fontSize: (mini ? 11 : 12) + 'px', color: UI.sub
      }).setOrigin(1, 0.5));

      var headY = py + (mini ? 30 : 38);
      var bodyTop = headY;
      var bodyBottom = py + ph - footH;

      if (!rel.length) {
        L.add(this.add.text(px + pw / 2, (bodyTop + bodyBottom) / 2,
          '本局还没有遗物\n\n精英战与层主必掉一件；宝箱有概率、商店可买、\n深渊裂隙的三选一也会给。', {
            fontSize: (mini ? 12 : 13) + 'px', color: UI.muted, align: 'center', lineSpacing: 7
          }).setOrigin(0.5));
        this.relicPageCount = 1;
      } else {
        // ---- 内嵌列表卡 ----
        // 左边内缩 14：遗物行开头有流派色条 + 图标，贴着圆角边会让色条像被切掉。
        var listPadX = 14, listPadY2 = 8;
        this.addPanel(L, px + pad, bodyTop, pw - pad * 2, bodyBottom - bodyTop, {
          fill: UI.box, fillAlpha: 0.42, radius: Math.max(8, UI.boxR), lineAlpha: 0.06
        });
        var listX = px + pad + listPadX, listY = bodyTop + listPadY2;
        var listW = pw - pad * 2 - listPadX * 2;
        var innerH = bodyBottom - bodyTop - listPadY2 * 2;
        var perPage = Math.max(1, Math.floor(innerH / rowH));
        this._relicPerPage = perPage;
        var pageCount = Math.max(1, Math.ceil(rel.length / perPage));
        this.relicPageCount = pageCount;
        if (!(this.relicPage >= 0)) this.relicPage = 0;
        if (this.relicPage >= pageCount) this.relicPage = pageCount - 1;
        var start = this.relicPage * perPage;
        for (var i = 0; i < perPage; i++) {
          var r = rel[start + i];
          if (!r) break;
          this.relicCardRow(L, listX, listY + i * rowH, listW, rowH - 3, r, mini);
        }
        // 分页提示放在列表卡下沿之内（与图鉴同一处理：写在外侧会压住页脚按钮）
        if (pageCount > 1) {
          L.add(this.add.text(px + pw / 2, bodyBottom - 8,
            '第 ' + (this.relicPage + 1) + ' / ' + pageCount + ' 页', {
              fontSize: '11px', color: UI.muted
            }).setOrigin(0.5));
        }
      }

      // ---- 页脚：属性 / 翻页 / 关闭 ----
      var fy = py + ph - footH / 2 - (mini ? 2 : 4);
      var bw = mini ? 84 : 96, bh = mini ? 30 : 34;
      // 左边那颗是「属性」而不是「关闭」：手机横屏时属性面板被整块收起，
      // 这批数值在画面上没有任何别的入口 —— 入口放在第一颗，别让玩家去找。
      this.uiButton(L, this.panelButtons.relic, 'relic:stats', '属性明细', px + pad, fy, bw + 8, bh, false);
      if (this.relicPageCount > 1) {
        var pw2 = mini ? 66 : 78;
        this.uiButton(L, this.panelButtons.relic, 'relic:prev', '‹ 上页', px + pad + bw + 16, fy, pw2, bh, false);
        this.uiButton(L, this.panelButtons.relic, 'relic:next', '下页 ›', px + pad + bw + 24 + pw2, fy, pw2, bh, false);
      }
      this.uiButton(L, this.panelButtons.relic, 'relic:close', '返回战斗', px + pw - pad - bw, fy, bw, bh, true);
      return L;
    },
    /**
     * 详情卡片里的一行遗物：图标 + 名称 + 品质 + **完整效果描述**
     * ------------------------------------------------------------
     * 描述必须完整：玩家点开这张卡片就是为了读它。所以文本按可用宽度
     * 自动缩字号，而不是先截断再省略号（截断会把"每损失 10% 生命，伤害 +7%"
     * 这种关键条件吃掉一半）。
     */
  relicCardRow: function (L, x, y, w, h, r, mini) {
      var id = (typeof r === 'string') ? r : (r && r.id);
      var vis = relicVis(id);
      var school = vis.school || '';
      var tint = SCHOOL_COLOR[school] || SCHOOL_COLOR[''];

      var g = this.add.graphics();
      g.fillStyle(0xffffff, 0.03);
      g.fillRoundedRect(x, y, w, h, 8);
      g.lineStyle(1, 0xffffff, 0.05);
      g.strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, 8);
      // 左侧流派色条：与图鉴选中态同一套语言（一眼扫出流派分布）
      g.fillStyle(tint, 0.9);
      g.fillRoundedRect(x + 3, y + 5, 3, h - 10, 1.5);
      L.add(g);

      // 图标
      var d = mini ? 20 : 22;
      var tex = relicTexKey(id) || 'rt_rl___missing';
      if (this.textures.exists(tex)) {
        L.add(this.add.image(x + 14 + d / 2, y + h / 2, tex).setOrigin(0.5).setDisplaySize(d, d));
      }
      var tx = x + 14 + d + 8;

      // 名称
      var name = vis.label || id || '?';
      L.add(this.add.text(tx, y + h / 2, name, {
        fontSize: (mini ? 12 : 13) + 'px', color: UI.text, fontStyle: 'bold'
      }).setOrigin(0, 0.5));
      var nameW = (mini ? 12 : 13) * name.length + 4;

      // 品质
      var q = QUALITY_STYLE[vis.quality] || QUALITY_STYLE.common;
      var qx = tx + nameW + 6;
      L.add(this.add.text(qx, y + h / 2 + 1, q.name, {
        fontSize: '10px', color: q.color
      }).setOrigin(0, 0.5));
      var qw = 10 * q.name.length + 4;

      // 效果：占满剩余宽度，字号自适应
      var descX = qx + qw + 10;
      var availW = x + w - 12 - descX;
      if (availW > 60) {
        var fit = this.fitRelicText(vis.desc || '—', mini ? 11 : 12, availW);
        L.add(this.add.text(descX, y + h / 2, fit.text, {
          fontSize: fit.fs + 'px', color: UI.sub
        }).setOrigin(0, 0.5));
      }
    },
    /**
     * 属性明细（第二页）：手机横屏时属性面板被整块收起，这里是它唯一的出口
     */
  buildRelicStatsLayer: function (sizeW, sizeH) {
      var self = this;
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) { fixCanvasSize(); return null; }
      if (this.relicStatsLayer) this.destroyLayer('relicStatsLayer');

      var mini = W < 700 || H < 420;
      var hasRelics = !!(this.relics || []).length;   // 底部按钮要不要给「返回遗物」留位，见下
      var L = this.add.container(0, 0).setDepth(2330).setScrollFactor(0);
      this.relicStatsLayer = L;
      this.panelButtons.relicStats = [];

      // 先把要显示的属性算出来 —— 面板高度要**按内容算**。
      // 固定 300 高的第一版在宽屏上留了大半屏空白，看起来像个没做完的对话框。
      var hero = this.hero || {};
      var items = (this.statItems || []).map(function (it) {
        var v = hero[it.key];
        v = (typeof v === 'number') ? Math.round(v) : 0;
        return { label: it.label, v: v + (it.suffix || ''), color: it.text ? it.text.style.color : '#ffffff', on: it.always || v > 0 };
      });
      items.push({ label: '生命上限', v: String(hero.maxHp || 0), color: UI.hpFrom, on: true });
      items.push({ label: '体力上限', v: String(hero.maxStamina || 0), color: UI.stamFrom, on: true });
      var cols2 = mini ? 2 : 3;
      var rowsN = Math.max(1, Math.ceil(items.length / cols2));

      this.addDim(L, W, H, 0.82);
      var pad = mini ? 14 : 20;
      var rowH = mini ? 22 : 26;
      var bw2 = mini ? 84 : 96, bh2 = mini ? 30 : 34;
      // 宽度也要跟着列数走：2 列时 560 宽会让每一行空出小半截
      var pw = Math.min(W - (mini ? 16 : 120), mini ? (cols2 === 2 ? 460 : 460) : 520);
      var contentH = rowsN * rowH + 44;                     // 属性行 + 上下说明
      var ph = Math.min(contentH + (mini ? 84 : 98), H - (mini ? 16 : 80));
      var px = Math.round((W - pw) / 2), py = Math.round((H - ph) / 2);
      this.addPanel(L, px, py, pw, ph, {});

      L.add(this.add.text(px + pad, py + (mini ? 14 : 18), '属性明细', {
        fontSize: (mini ? 16 : 19) + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0, 0.5));
      L.add(this.add.text(px + pw - pad, py + (mini ? 14 : 18), '实时数值', {
        fontSize: '11px', color: UI.muted
      }).setOrigin(1, 0.5));

      var headY = py + (mini ? 32 : 40);
      var footH = mini ? 38 : 44;
      var bodyTop = headY;
      var bodyBottom = py + ph - footH;
      this.addPanel(L, px + pad, bodyTop, pw - pad * 2, bodyBottom - bodyTop, {
        fill: UI.box, fillAlpha: 0.42, radius: Math.max(8, UI.boxR), lineAlpha: 0.06
      });

      // 分列：i 落在第几列由「每列行数」决定，不是 item 数的一半 ——
      // 用 half 的写法在 3 列时会算出负行号（10 项 / 3 列 → 第 3 列 row = -2），
      // 结果就是「吸 / 连 / 斩」那几个被画到面板外面去。
      var colW = (pw - pad * 2 - 24) / cols2;
      var top = bodyTop + 12;
      for (var i = 0; i < items.length; i++) {
        var col = Math.floor(i / rowsN);
        var row = i - col * rowsN;
        if (col >= cols2) break;
        var ix = px + pad + 12 + col * (colW + 12);
        var iy = top + row * rowH;
        var it = items[i];
        L.add(this.add.text(ix, iy, it.label, {
          fontSize: (mini ? 11 : 12) + 'px', color: it.on ? UI.sub : UI.muted
        }).setOrigin(0, 0.5));
        L.add(this.add.text(ix + colW - 12, iy, it.v, {
          fontSize: (mini ? 12 : 13) + 'px',
          color: it.on ? it.color : UI.muted, fontStyle: 'bold'
        }).setOrigin(1, 0.5));
      }
      L.add(this.add.text(px + pad + 12, bodyBottom - 14,
        '灰色的项当前为 0；数值会随遗物与增益实时变化。', {
          fontSize: '10px', color: UI.muted
        }).setOrigin(0, 0.5));

      var fy = py + ph - footH / 2;
      // 左边那颗是「返回遗物」，只在**真的有遗物列表可退**时才出现。
      // 一件遗物都没有时它是多余的：那时玩家是从「属性」按钮直接进来的，
      // 没有列表可退，右边那颗「返回战斗」已经把出口给全了 ——
      // 摆两颗都写着"返回战斗"的按钮只会让玩家犹豫点哪个。
      if (hasRelics) {
        this.uiButton(L, this.panelButtons.relicStats, 'relic:statsBack', '返回遗物', px + pad, fy, bw2, bh2, false);
      }
      this.uiButton(L, this.panelButtons.relicStats, 'relic:close', '返回战斗', px + pw - pad - bw2, fy, bw2, bh2, true);
      return L;
    },
    /* ---------- 遗物（承载点 + 三个钩子）---------- */

    /** 宿主下发本局遗物（获得 / 失去后重新下发整份即可） */
  setRelics: function (list) {
      HOST.relics = (list || []).slice();
      this.relics = HOST.relics;
      this.recomputeRelicFx();
      this.refreshHud();
      return HOST.relics.length;
    },
    /** 把遗物折成一组系数（每次下发只算一次，不进每帧热路径） */
  recomputeRelicFx: function () {
      var fx = { perk: {} };
      // 双套遗物（2.9.2 F7）：按**当前英雄**的攻击方式取一份。
      // 只在这里判一次武器 —— 下游全部读摊平后的 fx，所以热路径不用知道武器是什么。
      var variant = this.heroRanged() ? 'ranged' : 'melee';
      (HOST.relics || []).forEach(function (r) {
        var id = (typeof r === 'string') ? r : (r && r.id);
        var raw = RELIC_FX[id];
        if (!raw) return;
        var def = (raw.melee || raw.ranged)
          ? (raw[variant] || raw.melee || raw.ranged)     // 只取当前武器那一份
          : raw;
        for (var k in def) {
          if (!Object.prototype.hasOwnProperty.call(def, k)) continue;
          if (typeof def[k] === 'string') fx.perk[def[k]] = true;
          else fx[k] = (fx[k] || 0) + def[k];
        }
      });
      HOST.relicFx = fx;
      // 机制型遗物（完美窗口 / 连招 / 跳劈 / 体力 / 狂怒 / 远程）直接写回常量，
      // 好处是几十处热路径读取点一行都不用改（见 MECH_BASE 的说明）
      try { applyMechRelics(); } catch (e) { console.warn('[战斗2D] 应用机制遗物失败：', e); }
      return fx;
    },
    /** 读一个遗物系数（没有则用 base） */
  relicFx: function (key, base) {
      var v = HOST.relicFx ? HOST.relicFx[key] : undefined;
      return (typeof v === 'number') ? v : (base || 0);
    },
  hasPerk: function (name) { return !!(HOST.relicFx && HOST.relicFx.perk && HOST.relicFx.perk[name]); },
  };

  // ── 对外只暴露这一个对象 ──
  P.遗物 = {
    RELIC_FX: RELIC_FX,
    RELIC_VIS: RELIC_VIS,
    RELIC_FALLBACK: RELIC_FALLBACK,
    applyMechRelics: applyMechRelics,
    iconTextureReady: iconTextureReady,
    ensureIconTextures: ensureIconTextures,
    schoolCss: schoolCss,
    relicPen: relicPen,
    currentWeaponKind: currentWeaponKind,
    relicVis: relicVis,
    relicTexKey: relicTexKey,
    ensureRelicTextures: ensureRelicTextures,
    方法集: 方法集
  };
  for (var __k in P["遗物"]) {
    if (Object.prototype.hasOwnProperty.call(P["遗物"], __k)) P._符号表[__k] = P["遗物"][__k];
  }
  P._模块.push("遗物");
  P._接线.push(function (表) {
    CHAIN = 表.CHAIN;
    DIVE = 表.DIVE;
    DODGE = 表.DODGE;
    ENV = 表.ENV;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    HOST = 表.HOST;
    LINK = 表.LINK;
    MECH_BASE = 表.MECH_BASE;
    QUALITY_STYLE = 表.QUALITY_STYLE;
    RANGED_ATTACK = 表.RANGED_ATTACK;
    RELIC_ROW_CY = 表.RELIC_ROW_CY;
    SCHOOL_COLOR = 表.SCHOOL_COLOR;
    STAMINA = 表.STAMINA;
    UI = 表.UI;
    clamp = 表.clamp;
    deviceDpr = 表.deviceDpr;
    fixCanvasSize = 表.fixCanvasSize;
    sfx = 表.sfx;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
