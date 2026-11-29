// 模块：表现2D/HUD   职责：血条 / 狂怒 / 遗物条 / 属性面板 / 数值滚动字幕 / 小地图 / 按钮
// 依赖：引擎壳     暴露：深渊.表现2D.HUD
// 事件：订阅 状态变化 — 发布 无

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CRYSTAL_KINDS, ENV, FURY, GAINFEED, LINK, MECHANIC,
      ROOM_TYPES, TOGGLES, clamp, deviceDpr, sfx, sharpenScaledText,
      state;
  P._外部["HUD"] = ["CRYSTAL_KINDS","ENV","FURY","GAINFEED","LINK","MECHANIC","ROOM_TYPES","TOGGLES","clamp","deviceDpr","sfx","sharpenScaledText","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CRYSTAL_KINDS = 表.CRYSTAL_KINDS;
    ENV = 表.ENV;
    FURY = 表.FURY;
    GAINFEED = 表.GAINFEED;
    LINK = 表.LINK;
    MECHANIC = 表.MECHANIC;
    ROOM_TYPES = 表.ROOM_TYPES;
    TOGGLES = 表.TOGGLES;
    clamp = 表.clamp;
    deviceDpr = 表.deviceDpr;
    sfx = 表.sfx;
    sharpenScaledText = 表.sharpenScaledText;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  // 常驻功能按钮的中文名（布局编辑器里一颗按钮一个单元，用它们做单元标题）
  // ⚠️ P5 试炼关停后「文字界面」按钮已移除（合并后没有可切换的视图了，
  //    切老版由侧边栏负责）——这里的 text 项一并删掉，避免留下无主单元。
  // ⚠️ 「更多」与「退出」已合并为**一颗「菜单」**（v2.8）：
  //    · 「更多」原本只是打开 DOM 侧边栏，而侧边栏那批功能（作弊 / 通关条件 /
  //      教程 / 存档管理 / 图鉴 / 难度 / 切换老版）现在直接画在画布菜单里，
  //      2D 画面不再需要「画布 → DOM 侧边栏 → 目标面板」这个中间层；
  //    · 「退出」点下去弹的本来就是暂停菜单（里面叫「结束本局」），
  //      名字与行为对不上 —— 玩家会以为「退出不见了」。
  //    合并成「菜单」后，一颗按钮 = 一个中枢，Esc 走同一个入口。
var HUD_BTN_LABELS = {
    stats: '属性', shop: '商店', codex: '图鉴', settings: '设置', menu: '菜单'
  };

  // 菜单里显示的难度中文名（与 主界面.html 难度下拉的文案逐字一致）
var DIFF_CN = { easy: '简单', normal: '普通', hard: '困难', hell: '地狱', custom: '自定义' };

  // ===== 遗物条（v2.8.1）几何 =====
  // 位置刻意夹在「狂怒条」与「属性面板」之间：
  //   狂怒条 y ≈ 74（条高 8，下沿约 78）
  //   → 遗物条中心 104（17px 图标占 95.5~112.5）
  //   → 属性面板首行中心 124（top0 = 104 + RELIC_ROW_H）
  // ⚠️ RELIC_ROW_H 必须 ≥ 20：它决定属性面板从哪一行开始。
  //    第一版写成 24 时算出来是 128，而 statPanelMetrics 原本的首行是 106 ——
  //    实测「遗物」标签与属性面板的「攻」叠在了一起。20 是「图标下沿 112.5
  //    到首行中心 124」留出 11.5px 后的最小值，再小就压字了。
var RELIC_ROW_CY = 104;

var RELIC_ROW_H = 20;

  /* 3.1 · B2：小地图的语义色（与 HUD / 图鉴同一套，不新造颜色） */
var MINIMAP_TIER_COLOR = {
    normal: 0x9aa0b0, elite: 0xffd76a, mirror: 0xc79aff, boss: 0xff8a7a
  };

var MINIMAP_GOAL_COLOR = {
    treasure: 0xffd76a, shrine: 0x7fe8d8, shop: 0x8ae8a8, rest: 0xa8c0ff, event: 0xffe8a0
  };

  // 命中判定的复用矩形（每帧都要比，别每次 new）
var _rectA = new Phaser.Geom.Rectangle(0, 0, 0, 0);

var _rectB = new Phaser.Geom.Rectangle(0, 0, 0, 0);

  // ============================================================
  //  画面内界面风格
  //  全部取自 主样式.css 既有设计语言，画面内界面不再自带一套配色：
  //   · 模态面板 ← .modal-content      rgba(15,22,44,.98) · 白 12% 描边 · 18px 圆角
  //   · 内嵌卡片 ← .trial-player-panel rgba(18,24,40,.68) · 白 7% 描边  · 10px 圆角
  //   · 血量条   ← .trial-enemy-hp     白 6% 轨道 + 语义色渐变（圆角端 · 0.4s 缓动 · 掉血残影）
  //   · 画面控件 ← .trial-ghost-btn    语义色底 + 同色描边 · 全圆角（悬浮在战场之上）
  //   · 面板动作 ← .trial-action-btn   白 3% 底 + 白 7% 描边 · 4px 圆角（面板之内）
  // ============================================================
var FONT = '"Microsoft YaHei", "Segoe UI", system-ui, sans-serif';

var UI = {
    // 遮罩层
    dim: 0x04060f, dimAlpha: 0.88,
    // 模态面板
    panel: 0x0f162c, panelAlpha: 0.97, panelLine: 0xffffff, panelLineAlpha: 0.12, panelR: 18,
    // 面板内嵌卡片
    box: 0x121828, boxAlpha: 0.74, boxLine: 0xffffff, boxLineAlpha: 0.07, boxR: 10,
    // 血量条（轨道 / 渐变）
    // ⚠️ 轨道的两个 alpha 是"空槽看不看得见"的唯一决定因素：
    //    条没满的时候（狂怒尤其常见），玩家看到的只是左边那一段渐变，
    //    空槽太暗就等于"条只有那么长" —— 旁边的数值看上去就飘在空处，
    //    被当成"文字没贴着条"。0.06 / 0.50 实测在 #07070f 上几乎不可辨（≈ +14 灰阶），
    //    现在提到能读出一条完整槽位、又不抢填充色的程度。
    track: 0xffffff, trackAlpha: 0.12, trackBase: 0x05070f, trackBaseAlpha: 0.62,
    hpFrom: '#e86878', hpTo: '#f0d06a',
    heroFrom: '#5fd0a8', heroTo: '#73f0b4',
    shieldFrom: '#5fd0e0', shieldTo: '#9a8ef0',
    stamFrom: '#6fc8f0', stamTo: '#a8e6ff',
    // 语义文字色
    title: '#f0d06a', text: '#f0f4ff', sub: '#a8bce0', muted: '#6a7fa0',
    accent: '#5fd0e0', good: '#73f0b4', gold: '#f0d06a', danger: '#e86878',
    // 控件着色（Graphics / tint 用数值）
    cGhost: 0x5fd0e0, cPrimary: 0x73f0b4, cGold: 0xf0d06a, cDanger: 0xe86878, cPlain: 0xffffff,
    cStam: 0x6fc8f0, cPerfect: 0xffd76a,
    // 敌人层级色（与地图图例同源）
    tier: { normal: '#e8909c', elite: '#7ab8ff', mirror: '#c79aff', boss: '#ff8a7a' },
    tierHex: { normal: 0xe8909c, elite: 0x7ab8ff, mirror: 0xc79aff, boss: 0xff8a7a }
  };

function pathRoundRect(ctx, x, y, w, h, r) {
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

  /**
   * 血条填充纹理（3.1.1 重做：不再是"纯色渐变块"）
   * ------------------------------------------------------------
   * 为什么仍按颜色生成、而不是"一张白条 + tint"：
   *   ① 血量条的红→金、护盾的青→紫是**语义渐变**（不是单色），tint 只能整体相乘，
   *      做不出两端换色相；
   *   ② 缓存键本来就带 key（hp / hero / shield / stam / track），按色生成的命中率
   *      和"一张白条"没有区别（都是 4~5 张常驻）；
   *   ③ 现成的 setCrop 裁切 / 极低血量圆头都依赖"纹理宽度 = 条宽 × 密度"，
   *      换 tint 方案要连这条链路一起改，收益为零、风险不小。
   * 所以：保留按色生成，把**画法**升级成一套有物质的条：
   *   两端收边圆角 → 外缘 1px 暗收边 → 竖向明度（上亮下暗，条有厚度）→
   *   45° 细斜纹（材质）+ 每 16px 一道刻度（读数）→ 顶部 1px 亮线 + 底部 1px 暗线 →
   *   左端条头高光（起点）。
   * opts.dim = true 时整体压暗 42%：给"掉血残影"用 —— 残影必须比填充**暗**，
   * 否则掉血瞬间两条一样亮，看不出"刚掉了多少"。
   * 纹理宽度向上取 8 的倍数，并按**显示宽度 1:1** 使用（显示尺寸是逻辑的、
   * 纹理是"逻辑 × 密度"像素，所以 scale 恒为 1/密度，圆角不会被横向拉伸）。
   */
function barTexture(scene, key, h, w, from, to, opts) {
    var d = deviceDpr();
    var tw = Math.max(8, Math.ceil(w / 8) * 8);      // 逻辑宽度
    var pw = Math.round(tw * d), ph = Math.round(h * d);   // 纹理像素
    var dim = !!(opts && opts.dim);
    var name = 'rt_bar_' + key + '_' + h + '_' + tw + '_' + d + (dim ? '_d' : '');
    if (scene.textures.exists(name)) return name;
    var tex = scene.textures.createCanvas(name, pw, ph);
    var ctx = tex.getContext();
    var r = ph / 2;
    // ① 语义色横向渐变（底）
    var grad = ctx.createLinearGradient(0, 0, pw, 0);
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    pathRoundRect(ctx, 0, 0, pw, ph, r);
    ctx.fillStyle = grad;
    ctx.fill();

    // ② 以下全部只在条内生效
    ctx.globalCompositeOperation = 'source-atop';
    // 竖向明度：上亮下暗（条是圆的，不是纸片）
    var vg = ctx.createLinearGradient(0, 0, 0, ph);
    vg.addColorStop(0, 'rgba(255,255,255,0.30)');
    vg.addColorStop(0.42, 'rgba(255,255,255,0.06)');
    vg.addColorStop(0.62, 'rgba(0,0,0,0.05)');
    vg.addColorStop(1, 'rgba(0,0,0,0.30)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, pw, ph);
    // 45° 细斜纹：条也有材质（4px 一道 1px 半透明斜线，密度低到不抢读数）
    ctx.strokeStyle = 'rgba(0,0,0,0.09)';
    ctx.lineWidth = Math.max(1, d * 0.75);
    for (var sx = -ph; sx < pw + ph; sx += Math.max(3, 4 * d)) {
      ctx.beginPath();
      ctx.moveTo(sx, ph);
      ctx.lineTo(sx + ph, 0);
      ctx.stroke();
    }
    // 刻度：每 16 逻辑像素一道（读数参考线，比斜纹更暗更细）
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    var tick = Math.max(8, 16 * d);
    for (var tx = tick; tx < pw; tx += tick) ctx.fillRect(tx, 0, 1, ph);
    // ③ 顶部 1px 亮线 + 底部 1px 暗线（"内侧高光"与"底边阴影"）
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, 0, pw, Math.max(1, Math.round(ph * 0.30)));
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.fillRect(0, 0, pw, Math.max(1, Math.round(d)));
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, ph - Math.max(1, Math.round(d)), pw, Math.max(1, Math.round(d)));
    // ④ 左端条头高光（满血时读作"起点"，掉血后就是切口的高光边）
    var hg = ctx.createLinearGradient(0, 0, Math.max(3, 6 * d), 0);
    hg.addColorStop(0, 'rgba(255,255,255,0.22)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, Math.max(3, 6 * d), ph);
    ctx.globalCompositeOperation = 'source-over';

    // ⑤ 外缘 1px 暗收边（两端收边要"收"得住，不能糊在背景上）
    pathRoundRect(ctx, 0.5, 0.5, pw - 1, ph - 1, Math.max(0.5, r - 0.5));
    ctx.strokeStyle = 'rgba(4,6,12,0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // ⑥ 残影层：整体压暗（残影必须比填充暗，才读得出"刚掉了多少"）
    if (dim) {
      pathRoundRect(ctx, 0, 0, pw, ph, r);
      ctx.fillStyle = 'rgba(4,6,12,0.42)';
      ctx.fill();
    }
    tex.refresh();
    return name;
  }

  /**
   * 血条轨道纹理（3.1.1 重做）：不是"一块半透明圆角矩形"，而是一条**凹槽**
   * ------------------------------------------------------------
   * 从外到内：语义色 14% 细描边（这条属于哪一项）→ 近黑底 → 内凹槽（上沿暗、
   * 下沿一点反光 = 凹进去）→ 少量 45° 细纹 → 左右两端收口。
   * 槽的可见度仍由 UI.trackAlpha 决定（白 12%），与 .hp-bar 的 CSS 对齐。
   */
function trackTexture(scene, h, w, tint) {
    var d = deviceDpr();
    var tw = Math.max(8, Math.ceil(w / 8) * 8);
    var pw = Math.round(tw * d), ph = Math.round(h * d);
    var name = 'rt_track_' + h + '_' + tw + '_' + tint.toString(16) + '_' + d;
    if (scene.textures.exists(name)) return name;
    var tex = scene.textures.createCanvas(name, pw, ph);
    var ctx = tex.getContext();
    var r = Math.min(ph / 2, pw / 2);
    // 底：近黑的实心槽
    pathRoundRect(ctx, 0, 0, pw, ph, r);
    ctx.fillStyle = 'rgba(5,7,15,0.72)';
    ctx.fill();
    // 槽里的一点白（UI.trackAlpha），只在上半（下半是阴影）
    pathRoundRect(ctx, 0, 0, pw, ph, r);
    ctx.fillStyle = 'rgba(255,255,255,' + (UI.trackAlpha * 0.7).toFixed(3) + ')';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-atop';
    var vg = ctx.createLinearGradient(0, 0, 0, ph);
    vg.addColorStop(0, 'rgba(0,0,0,0.55)');
    vg.addColorStop(0.45, 'rgba(0,0,0,0.10)');
    vg.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, pw, ph);
    // 45° 细纹（与填充同族，但更淡 —— 空槽不该抢眼）
    ctx.strokeStyle = 'rgba(0,0,0,0.10)';
    ctx.lineWidth = Math.max(1, d * 0.75);
    for (var sx = -ph; sx < pw + ph; sx += Math.max(4, 6 * d)) {
      ctx.beginPath();
      ctx.moveTo(sx, ph);
      ctx.lineTo(sx + ph, 0);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // 语义色描边 + 两端收口
    pathRoundRect(ctx, Math.max(0.5, d / 2), Math.max(0.5, d / 2), pw - d, ph - d, Math.max(0.5, r - d / 2));
    ctx.strokeStyle = 'rgba(' + ((tint >> 16) & 255) + ',' + ((tint >> 8) & 255) + ',' + (tint & 255) + ',' +
      (UI.trackAlpha + 0.04).toFixed(3) + ')';
    ctx.lineWidth = Math.max(1, d);
    ctx.stroke();
    tex.refresh();
    return name;
  }

  /** 柔和辉光纹理（白色，运行时 tint 着色）：替代 CSS 的 box-shadow 光晕 */
function glowTexture(scene) {
    var name = 'rt_glow';
    if (scene.textures.exists(name)) return name;
    var size = 64;
    var tex = scene.textures.createCanvas(name, size, size);
    var ctx = tex.getContext();
    var grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.26)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    tex.refresh();
    return name;
  }

  /**
   * 全局字体修正
   * Phaser 的 Text 默认字体是 Courier，与主界面的微软雅黑不一致（数字尤其突兀）。
   * 这里给工厂方法统一补上 fontFamily，避免逐个文本样式手写。
   */
function installFontDefault() {
    if (typeof Phaser === 'undefined' || !Phaser.GameObjects) return;
    var protos = [Phaser.GameObjects.GameObjectFactory, Phaser.GameObjects.GameObjectCreator];
    protos.forEach(function (ctor) {
      if (!ctor || !ctor.prototype || typeof ctor.prototype.text !== 'function') return;
      var proto = ctor.prototype;
      if (proto.__dshFontPatched) return;
      var orig = proto.text;
      proto.text = function (x, y, text, style) {
        var s = {};
        if (style) { for (var k in style) { s[k] = style[k]; } }
        if (!s.fontFamily) s.fontFamily = FONT;
        // 高密度屏：新建的文字直接按当前密度栅格化（见 applyTextDensity 的说明）。
        // 密度变了由 applyTextDensity 统一补，这里只负责"开局就对"。
        if (!s.resolution) s.resolution = deviceDpr();
        return orig.call(this, x, y, text, s);
      };
      proto.__dshFontPatched = true;
    });
  }

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
  buildHud: function () {
      var W = this.scale.width, H = this.scale.height;
      this.hud = this.add.container(0, 0).setDepth(1000).setScrollFactor(0);

      // ===== 主角生命（与敌人血条同一套血条组件；护盾是叠加在生命上的第二层）=====
      this.heroMeter = this.createMeter({
        key: 'hero', h: 18, from: UI.heroFrom, to: UI.heroTo, glow: true, glowTint: UI.cPrimary
      });
      this.shieldMeter = this.createMeter({
        key: 'shield', h: 18, from: UI.shieldFrom, to: UI.shieldTo, track: false, trail: false
      });
      this.hud.add(this.meterParts(this.heroMeter));
      this.hud.add([this.shieldMeter.fill]);

      // ===== 体力（闪避资源）：青蓝细条，位于生命条正下方 =====
      this.staminaMeter = this.createMeter({
        key: 'stam', h: 9, from: UI.stamFrom, to: UI.stamTo, trail: false
      });
      // 狂怒条（金色，与青蓝体力条并排：一条管生存、一条管进攻）
      this.furyMeter = this.createMeter({
        key: 'fury', h: 9, from: '#8a3a1a', to: '#ffd76a', trail: false
      });
      this.hud.add(this.meterParts(this.furyMeter));
      // 狂怒状态的身周金环
      this.furyRing = this.add.circle(0, 0, 26, 0xffd76a, 0.24).setDepth(9).setVisible(false);
      this.furyRing.setStrokeStyle(2, 0xffd76a, 0.7);
      // 「可完美闪避」时机提示光（金色，只在危险窗口亮起）
      this.staminaTip = this.add.image(0, 0, glowTexture(this)).setTint(UI.cPerfect).setAlpha(0);
      this.hud.add([this.staminaTip].concat(this.meterParts(this.staminaMeter)));

      this.hpText = this.add.text(0, 0, '', { fontSize: '14px', color: UI.text, fontStyle: 'bold' }).setOrigin(0, 0.5);
      this.hpText.setShadow(0, 1, '#04060f', 5, false, true);
      this.shieldText = this.add.text(0, 0, '', { fontSize: '13px', color: UI.accent, fontStyle: 'bold' }).setOrigin(0, 0.5);
      this.shieldText.setShadow(0, 1, '#04060f', 5, false, true);
      this.nameText = this.add.text(24, 10, '冒险者', { fontSize: '13px', color: UI.good, fontStyle: 'bold' }).setOrigin(0, 0.5);
      this.staminaText = this.add.text(0, 0, '', { fontSize: '12px', color: UI.accent, fontStyle: 'bold' }).setOrigin(0, 0.5);
      this.staminaText.setShadow(0, 1, '#04060f', 5, false, true);
      this.sharpText = this.add.text(0, 0, '', { fontSize: '12px', color: UI.gold, fontStyle: 'bold' }).setOrigin(0, 0.5).setVisible(false);
      this.sharpText.setShadow(0, 1, '#04060f', 5, false, true);
      this.furyText = this.add.text(0, 0, '', { fontSize: '12px', color: UI.sub, fontStyle: 'bold' }).setOrigin(0, 0.5);
      this.furyText.setShadow(0, 1, '#04060f', 5, false, true);
      // 满怒 / 狂怒中的操作提示（贴在狂怒条下方，明确告诉玩家按 R）
      this.furyHint = this.add.text(0, 0, '按 R · 狂怒爆发', { fontSize: '12px', color: UI.gold, fontStyle: 'bold' }).setOrigin(0, 0.5).setVisible(false);
      this.furyHint.setShadow(0, 1, '#04060f', 5, false, true);
      this.nameText.setShadow(0, 1, '#04060f', 5, false, true);

      this.floorText = this.add.text(W - 24, 18, '第 1 层', { fontSize: '19px', color: UI.title, fontStyle: 'bold' }).setOrigin(1, 0.5);
      this.pointText = this.add.text(W - 24, 42, '金币 0', { fontSize: '14px', color: UI.good }).setOrigin(1, 0.5);
      this.enemyCountText = this.add.text(W - 24, 64, '', { fontSize: '13px', color: UI.danger }).setOrigin(1, 0.5);
      this.roomText = this.add.text(W - 24, 86, '', { fontSize: '13px', color: UI.sub }).setOrigin(1, 0.5);

      // ===== 本房间环境效果（钉在「房间 · 已探索」正下方）=====
      // 面板内容全部按「右边缘 = 0」的局部坐标画，容器整体贴到 W - 24，窄屏只需改宽度。
      this.envPanel = this.add.container(0, 0).setVisible(false);
      this.envBg = this.add.graphics();
      this.envMark = this.add.graphics();
      this.envLabel = this.add.text(0, 0, '本房间环境', { fontSize: '10px', color: '#8f86c8', fontStyle: 'bold' });
      this.envName = this.add.text(0, 0, '', { fontSize: '15px', color: '#efe8ff', fontStyle: 'bold' });
      this.envValueText = this.add.text(0, 0, '', { fontSize: '12px', color: UI.gold, fontStyle: 'bold' }).setOrigin(1, 0);
      this.envEffect = this.add.text(0, 0, '', { fontSize: '11px', color: '#a99fd0', lineSpacing: 3 });
      this.envName.setShadow(0, 1, '#04060f', 5, false, true);
      this.envValueText.setShadow(0, 1, '#04060f', 4, false, true);
      this.envLabel.setShadow(0, 1, '#04060f', 4, false, true);
      this.envPanel.add([this.envBg, this.envMark, this.envLabel, this.envName, this.envValueText, this.envEffect]);

      // 诅咒胶囊（排在环境面板**上方**）：与「本房间环境」同一套语言 —— 菱形标记 + 小标签 + 内容
      this.cursePanel = this.add.container(0, 0).setVisible(false);
      this.curseBg = this.add.graphics();
      this.curseMark = this.add.graphics();
      this.curseLabel = this.add.text(0, 0, '诅咒', { fontSize: '10px', color: '#d98a96', fontStyle: 'bold' });
      this.curseLabel.setShadow(0, 1, '#04060f', 4, false, true);
      this.curseText = this.add.text(0, 0, '', {
        fontSize: '12px', color: UI.danger, lineSpacing: 4
      });
      this.curseText.setShadow(0, 1, '#04060f', 4, false, true);
      this.cursePanel.add([this.curseBg, this.curseMark, this.curseLabel, this.curseText]);

      // 腐化脉冲倒计时（垫在环境面板下方；没有对应内容时不占位）
      this.pulseText = this.add.text(W - 24, 150, '', {
        fontSize: '12px', color: UI.muted, fontStyle: 'bold'
      }).setOrigin(1, 0).setVisible(false);
      this.pulseText.setShadow(0, 1, '#04060f', 4, false, true);
      this.floorText.setShadow(0, 1, '#04060f', 5, false, true);
      this.pointText.setShadow(0, 1, '#04060f', 5, false, true);
      this.enemyCountText.setShadow(0, 1, '#04060f', 5, false, true);
      this.roomText.setShadow(0, 1, '#04060f', 5, false, true);

      /* ---- 3.0.2 · 右上角「数值变化」滚动字幕（§1.8）----
         位置：腐化脉冲那一行**下面**，右对齐 W-24；4 行、由下至上滚。
         这里只建文本池（建一次、复用），内容与生命周期全在 pushGainFeed /
         updateGainFeed 里 —— 2.5s 里新条目进来只需要改一个数字，不新建对象。

         ⚠️ 四行文本装在一个 Container 里，不是四个散对象 —— 这样自定义布局
         才能把它们当成**一个**单元整体拖动 / 缩放 / 隐藏（见 editableUnits 的
         'h.feed'）。容器位置由 layoutGainFeed() 决定（基准），
         updateGainFeed() 只改子对象的**局部** y，绝不 setPosition 容器 ——
         否则玩家拖出来的偏移会被下一帧弹回原位。 */
      this.gainFeed = [];
      this._gainFeedLines = [];
      this.gainFeedBox = this.add.container(W - 24, 0).setScrollFactor(0).setDepth(2900);
      for (var gf = 0; gf < GAINFEED.maxLines; gf++) {
        var gfl = this.add.text(0, gf * GAINFEED.lineH, '', {
          fontSize: '12px', color: UI.text, fontStyle: 'bold'
        }).setOrigin(1, 0).setVisible(false);
        gfl.setShadow(0, 1, '#04060f', 4, false, true);
        this.gainFeedBox.add(gfl);
        // 3.1 返工：建好就把"布局密度"记录补上（= 100% 缩放应有的分辨率）。
        // `_layoutRes` 只在"缩放真的变了"时才被写，而这几行文本是建场景时创建的 ——
        // 不补的话它一直是 undefined，任何"读基线再做比较"的验收都会读到 undefined
        // （3.0竖塔壳 21b 那条就是这么红的：功能没问题，记录缺失）。
        // 走同一个函数，保证与缩放分支写出来的值是同一口径。
        sharpenScaledText(gfl, 1);
        this._gainFeedLines.push(gfl);
      }
      this.layoutGainFeed();     // 基准位置（脉冲倒计时下面）

      // ===== 属性面板（攻击 / 暴击 / 闪避 / 护盾 / 荆棘 / 吸血 / 连击 / 斩杀）=====
      this.statPanel = this.add.container(0, 0).setScrollFactor(0);
      this.statItems = [];
      var statDefs = [
        { key: 'attack',   label: '攻', color: 0xff8a7a, always: true },
        { key: 'critRate', label: '暴', color: 0xffd76a, suffix: '%' },
        { key: 'dodge',    label: '闪', color: 0x8ab8ff, suffix: '%' },
        { key: 'shield',   label: '盾', color: 0x5fd0e0 },
        { key: 'thorn',    label: '棘', color: 0xc0a0ff },
        { key: 'vampire',  label: '吸', color: 0xff7ab0 },
        { key: 'combo',    label: '连', color: 0x9fe0c0, suffix: '%' },
        { key: 'execute',  label: '斩', color: 0xff6b6b, suffix: '%' }
      ];
      var self = this;
      statDefs.forEach(function (d) {
        // 圆形图例点：与画面内胶囊 / 血条的圆角语言一致
        var box = self.add.circle(0, 0, 4.5, d.color, 1).setOrigin(0, 0.5);
        var txt = self.add.text(0, 0, d.label + ' 0', { fontSize: '12px', color: UI.text }).setOrigin(0, 0.5);
        txt.setShadow(0, 1, '#04060f', 4, false, true);
        self.statPanel.add([box, txt]);
        self.statItems.push({ key: d.key, label: d.label, suffix: d.suffix || '', always: !!d.always, box: box, text: txt });
      });
      this.layoutStatPanel();
      this.buildRelicStrip();

      // ===== 英雄技能（主动每层一次）：独立一行的胶囊，位置在 layoutHudButtons 里排 =====
      this.skillBtn = this.craftButton(this.hud, this.skillButtons, {
        action: 'skill', label: '技能', icon: 'skill', variant: 'primary',
        shape: 'pill', x: 24, y: 78, w: 72, h: 24
      });
      this.updateSkillHud();

      this.potionText = this.add.text(24, H - 48, '', { fontSize: '14px', color: '#ffb347' }).setOrigin(0, 0.5);
      this.hintText = this.add.text(W / 2, H - 22, 'A/D 移动 · 按住 W/↑ 蓄力跳 · J 挥砍（空中=跳劈）· 空格 穿层 · K 闪避 · E 技能 · L 药水', { fontSize: '13px', color: UI.muted }).setOrigin(0.5);
      this.comboText = this.add.text(W / 2, 44, '', { fontSize: '22px', color: UI.title, fontStyle: 'bold' }).setOrigin(0.5).setAlpha(0);

      // ===== 层主血条（顶部居中，命名 + 数值内嵌）=====
      this.bossMeter = this.createMeter({ key: 'hp', h: 14, glow: true, glowTint: UI.cDanger });
      this.hud.add(this.meterParts(this.bossMeter));
      this.bossName = this.add.text(W / 2, 82, '', { fontSize: '15px', color: UI.danger, fontStyle: 'bold' }).setOrigin(0.5);
      this.bossName.setShadow(0, 1, '#04060f', 5, false, true);
      this.bossText = this.add.text(W / 2, 100, '', { fontSize: '11px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5).setVisible(false);
      this.bossText.setShadow(0, 1, '#04060f', 4, false, true);
      this.bossName.setVisible(false);
      this.hud.add([this.bossName, this.bossText]);
      this.setMeterVisible(this.bossMeter, false);

      this.centerMsg = this.add.text(W / 2, H * 0.4, '', { fontSize: '30px', color: UI.title, fontStyle: 'bold' }).setOrigin(0.5).setAlpha(0);
      // 清空房间后的出口方向指引（出口在屏幕外时贴边显示）
      this.guideArrow = this.add.text(W - 52, H * 0.45, '▶ 出口', {
        fontSize: '16px', color: UI.good, fontStyle: 'bold'
      }).setOrigin(0.5).setVisible(false);

      // ===== 目标敌人属性（最近的敌人：名字 / 层级 / 生命 / 攻击 / 速度 / 行为）=====
      this.targetPanel = this.add.container(0, 0).setScrollFactor(0).setVisible(false);
      this.targetBg = this.add.graphics();
      this.targetName = this.add.text(0, 0, '', { fontSize: '13px', fontStyle: 'bold' }).setOrigin(0, 0.5);
      this.targetName.setShadow(0, 1, '#04060f', 4, false, true);
      this.targetTierBg = this.add.graphics();
      this.targetTier = this.add.text(0, 0, '', { fontSize: '11px' }).setOrigin(0, 0.5);
      this.targetHp = this.add.text(0, 0, '', { fontSize: '11px', color: UI.sub, fontStyle: 'bold' }).setOrigin(1, 0.5);
      this.targetMeter = this.createMeter({ key: 'hp', h: 10 });
      this.targetTags = [];
      var tg, tt;
      for (var ti = 0; ti < 3; ti++) {
        tg = this.add.graphics();
        tt = this.add.text(0, 0, '', { fontSize: '11px', color: UI.muted }).setOrigin(0, 0.5);
        this.targetTags.push({ gfx: tg, text: tt, last: '', x: 0, y: 0, w: 0 });
      }
      this.targetPanel.add([this.targetBg, this.targetName, this.targetTierBg, this.targetTier]);
      this.targetPanel.add(this.meterParts(this.targetMeter));
      this.targetPanel.add([this.targetHp]);
      this.targetTags.forEach(function (t) { self.targetPanel.add([t.gfx, t.text]); });

      // ⚠️ 狂怒数值 / 满怒提示必须在 hud 容器里（第 11 条）
      // ------------------------------------------------------------
      // 它们曾经漏加进 hud：坐标本身算得没错（条右缘 + 10，与生命 / 体力同一个
      // meterTextX 口径），但对象留在**场景根**上 —— scrollFactor 还是 1、depth 还是 0，
      // 于是相机一滚动，数字就跟着世界一起走。进房间时相机 scroll 恰好是 (0,0)，
      // 看着分毫不差；人一走动、镜头一跟，数字就贴着条往左滑，最后压在条上。
      // （hud 容器是 scrollFactor 0，里面的对象自己写 1 也没关系 —— 生命 / 体力
      //   数值就是这样待着的，相机怎么动都钉在原处。）
      this.hud.add([this.hpText, this.shieldText, this.staminaText, this.sharpText,
        this.furyText, this.furyHint, this.nameText,
        this.statPanel, this.floorText, this.pointText, this.enemyCountText, this.roomText,
        this.envPanel, this.cursePanel, this.pulseText,
        this.potionText, this.hintText, this.comboText, this.centerMsg, this.guideArrow,
        this.targetPanel]);
      // 层主血条的名条 / 数值压在血条之上
      this.hud.bringToTop(this.bossName);
      this.hud.bringToTop(this.bossText);

      // ===== 画面内功能按钮（商店 / 图鉴 / 设置 / 菜单）=====
      // 独立容器且层级最高：地图、商店、死亡面板打开时依然可用
      // ⚠️ 「文字界面」按钮已删：试炼并入经典后新版只有 2D 这一个视图，
      //    切老版（2.6）由侧边栏 / 2D 画面的 DOM 覆盖层负责，画内不再放同义按钮。
      this.uiBar = this.add.container(0, 0).setDepth(2600).setScrollFactor(0);
      [
        // 「属性」：属性面板的完整明细入口。
        // 以前它是遗物条上一颗 10px 的小字「▸ 属性」，只在属性面板收起时才露出，
        // 而且正好和技能胶囊 / 按钮行挤在同一块地方 —— 手机上经常被压住、点不到。
        // 现在它是这一行的正式成员，与图鉴 / 设置同款胶囊；同时它进了布局编辑器
        // （单元 id = h.fn.stats），玩家可以单独拖动 / 缩放 / 隐藏它。
        { id: 'stats', label: '属性', icon: 'stats', variant: 'ghost' },
        { id: 'shop', label: '商店', icon: 'shop', variant: 'gold' },
        { id: 'codex', label: '图鉴', icon: 'codex', variant: 'ghost' },
        // 设置入口必须在画布内：实时战斗为了不挡住「攻击」键，把右下角的
        // 侧边栏开关（☰）收起来了，而设置正挂在侧边栏里 —— 不补这一颗，
        // 手机上就没法进设置，「按键自定义」也就够不着。
        { id: 'settings', label: '设置', icon: 'settings', variant: 'ghost' },
        // 「菜单」= 本局中枢（原先的「更多」+「退出」两颗合并而来，见 HUD_BTN_LABELS 的说明）。
        // 打开的是**画布内**的菜单界面：本局状态 + 继续 / 结束 + 一整套系统功能，
        // 全部由引擎自己绘制（不再借 DOM 侧边栏这个中间层）。
        { id: 'menu', label: '菜单', icon: 'menu', variant: 'ghost' }
      ].forEach(function (d) {
        self.craftButton(self.uiBar, self.hudButtons, {
          action: d.id, label: d.label, icon: d.icon, variant: d.variant,
          shape: 'pill', x: 0, y: 0, w: 40, h: 28
        });
      });

      this.layoutHudButtons(W);
      this.refreshHud();
    },
    /** 主角 / 层主 / 目标面板 / 功能按钮的统一布局（随窗口宽度缩放） */
  layoutHudButtons: function (sizeW) {
      if (!this.heroMeter) return;
      var W = sizeW || this.scale.width;
      var k = clamp(Math.min(W / 900, 1), 0.68, 1);

      // ===== 主角：名字 + 生命条 + 数值 + 护盾 =====
      var x0 = 24, barY = 34, barW = Math.round(252 * k);
      this.nameText.setPosition(x0, 12).setFontSize(Math.max(11, Math.round(13 * k)));
      this.placeMeter(this.heroMeter, x0, barY, barW);
      this.placeMeter(this.shieldMeter, x0, barY, barW);
      this.hpText.setFontSize(Math.max(11, Math.round(14 * k)));
      this.shieldText.setFontSize(Math.max(10, Math.round(13 * k)));
      // gap 是「离条右边缘多远」，不是绝对坐标 —— 条被缩放了它才跟得住，
      // 实际位置由 meterTextX() 现算（见那里的说明）
      this._hpTextGap = 10;
      this._hpTextY = barY;

      // 体力条（生命条正下方，与属性面板 / 胶囊行保持间距）=====
      var stamY = barY + 22;
      this.placeMeter(this.staminaMeter, x0, stamY, barW);
      this.staminaTip.setPosition(x0 + barW / 2, stamY).setDisplaySize(barW * 1.08, 30);
      this.staminaText.setFontSize(Math.max(10, Math.round(12 * k)));
      this._stamTextGap = 10;
      this._stamTextY = stamY;

      // ===== 狂怒条（体力条正下方，金色；满怒时呼吸，狂怒中显示剩余秒数）=====
      var furyY = stamY + 20;
      this.placeMeter(this.furyMeter, x0, furyY, barW);
      this.furyText.setFontSize(Math.max(10, Math.round(12 * k)));
      this.furyTextPos = { gap: 10, y: furyY };
      this.furyHint.setFontSize(Math.max(10, Math.round(12 * k)));
      this.furyHintPos = { x: x0 + 4, y: furyY + 17 };
      this.paintFuryMeter();

      // ===== 英雄技能胶囊：紧贴在「攻 / 暴 / 闪 / 盾 …」属性面板正下方 =====
      // （原来排在狂怒条下方，和属性面板那一行叠在一起了）
      var gapY = Math.max(5, Math.round(6 * k));
      var skillH = Math.max(22, Math.round(24 * k));
      var statBottom = this.statPanelMetrics(W).bottom;   // 按当前宽度现算，不受上次布局影响
      if (this.skillBtn) {
        var sbY = statBottom + gapY + skillH / 2;
        this.layoutPillRow([this.skillBtn], x0, sbY, skillH, 0);
        this.updateSkillHud();
      }

      // ===== 常驻功能按钮：接在技能胶囊下面（商店 / 图鉴 / 设置 / 菜单）=====
      var bh = Math.max(24, Math.round(28 * k));
      var rowTop = (this.skillBtn ? (this.skillBtn.y + skillH / 2) : statBottom) + gapY;
      var by = rowTop + bh / 2;
      var gapX = Math.round(8 * k);
      // maxRight = 画面右边界留 12px：窄屏上让整行等比收缩，绝不把「菜单」推出屏幕
      this.layoutPillRow(this.hudButtons, x0, by, bh, gapX, W - 12);
      this._hudRowBottom = by + bh / 2;

      // 触摸设备 + 低高度横屏：目标面板要挪到顶部中央（见下），层主名字给它让一行
      var compact = this.isTouch && this.scale.height < 460;

      // ===== 层主血条 =====
      var bossW = Math.round(Math.min(460, W - 140) * Math.max(0.72, k));
      this.placeMeter(this.bossMeter, Math.round(W / 2 - bossW / 2), 100, bossW);
      this.bossName.setPosition(W / 2, compact ? 88 : 82).setFontSize(Math.max(13, Math.round(15 * k)));
      this.bossText.setPosition(W / 2, 100);

      // ===== 目标敌人属性面板 =====
      var tk = Math.max(0.84, k);
      var tpW = Math.round(252 * tk);
      var headH = Math.round(28 * tk);
      var meterY = headH + Math.round(15 * tk);
      var tagH = Math.round(18 * tk);
      var tagY = meterY + Math.round(22 * tk);
      var tpH = tagY + Math.round(tagH / 2) + Math.round(10 * tk);
      this._tp = {
        w: tpW, h: tpH, k: tk, pad: Math.round(12 * tk), headH: headH,
        headY: Math.round(14 * tk), meterY: meterY, tagY: tagY, tagH: tagH
      };
      this.paintTargetPanel();
      this.layoutTargetPanel();
      // 生命数值紧跟在血条右侧，宽度变化后必须重排（否则窄屏会脱节）
      this.refreshHud();

      // ===== 目标面板定位 =====
      // 触摸设备 + 低高度横屏（手机横着拿）：左下角整个被摇杆占住，而目标面板按
      // 老位置从 _hudRowBottom 往下排会到 y≈277，正好压在摇杆判定圈上（重叠 92×54）——
      // 玩家想瞄一眼敌人血量就会误触移动。这种屏幕上左右两侧都排满了 HUD
      // （左侧属性/按钮列，右侧诅咒胶囊 + 环境面板），只有顶部中央这一条是空的；
      // 而且锁定目标的血量本来就该摆在视线正前方，比挤在左下角更好读。
      // 必须排在 refreshHud() 之后：要按「生命数值」的实际宽度让开，否则会压住它。
      if (compact) {
        var hpx = this.meterTextX(this.heroMeter, this._hpTextGap);
        if (hpx == null) hpx = 0;
        var hpr = Math.round(hpx + (this.hpText ? this.hpText.width : 0) + 12);
        var tx = Math.max(Math.round(W / 2 - tpW / 2), hpr);
        this.targetPanel.setPosition(Math.min(tx, W - 24 - tpW), 2);
      } else {
        this.targetPanel.setPosition(24, this._hudRowBottom + Math.round(14 * tk));
      }
      this._targetCompact = compact;

      // ===== 窄屏：左右两列会横向撞上，把「诅咒 / 环境」整列压到左侧 HUD 下方 =====
      // 宽屏下左列（属性 + 技能 + 按钮 + 目标面板）到 x≈400 就结束了，右列从 x≈1058 起，互不干扰；
      // 窄屏（420）左列按钮行能伸到 x≈387，右列从 x≈124 起 —— 只能往下让，宁可往下走也不叠字。
      var leftRight = x0;
      this.hudButtons.forEach(function (b) { leftRight = Math.max(leftRight, b.x + b.w); });
      var rightLeft = W - 24 - (this._envPanelW || ENV.panelW);
      var minTop = 0;
      if (leftRight >= rightLeft) {
        // 左列的下沿：环境面板要整块让到它下面去。
        // 遗物条在场时它把属性面板推低了 RELIC_ROW_H，这里必须跟着 ——
        // 少算这一行，窄屏上环境面板就会压在遗物条上。
        var leftBottom = this._relicStripVisible
          ? (RELIC_ROW_CY + RELIC_ROW_H / 2 + 6)
          : this._hudRowBottom;
        minTop = (this.targetPanel.visible ? (this.targetPanel.y + this._tp.h) : leftBottom)
          + Math.round(10 * k);
      }
      if ((this._envHudMinTop || 0) !== minTop) {
        this._envHudMinTop = minTop;
        this.layoutEnvHud(W);   // 用新的下限重排一次；layoutEnvHud 不会再回调这里，无递归
        this.layoutGainFeed();  // 3.0.2：字幕基准跟着这一列一起让位
      }
    },
    /** 目标面板底板：内嵌卡片风格（圆角 + 细分隔线） */
  paintTargetPanel: function () {
      var t = this._tp;
      if (!t || !this.targetBg) return;
      var g = this.targetBg, r = UI.boxR;
      g.clear();
      g.fillStyle(UI.trackBase, 0.42);
      g.fillRoundedRect(0, 0, t.w, t.h, r);
      g.fillStyle(UI.box, UI.boxAlpha);
      g.fillRoundedRect(0, 0, t.w, t.h, r);
      g.lineStyle(1, UI.boxLine, UI.boxLineAlpha);
      g.strokeRoundedRect(0.5, 0.5, t.w - 1, t.h - 1, r - 0.5);
      // 标题行与内容之间的分隔线（对齐 .trial-panel-header）
      g.lineStyle(1, 0xffffff, 0.07);
      g.beginPath();
      g.moveTo(t.pad, t.headH);
      g.lineTo(t.w - t.pad, t.headH);
      g.strokePath();
    },
    /** 目标面板内容排版（名字 / 层级胶囊 / 生命值 / 血条 / 属性胶囊） */
  layoutTargetPanel: function () {
      var t = this._tp;
      if (!t) return;
      var pad = t.pad;
      this.targetName.setPosition(pad, t.headY);
      var chipX = pad + Math.ceil(this.targetName.width) + Math.round(8 * t.k);
      var chipH = Math.round(16 * t.k);
      var chipW = Math.ceil(this.targetTier.width) + Math.round(16 * t.k);
      var g = this.targetTierBg;
      g.clear();
      g.fillStyle(0xffffff, 0.03);
      g.fillRoundedRect(chipX, t.headY - chipH / 2, chipW, chipH, chipH / 2);
      g.lineStyle(1, 0xffffff, 0.07);
      g.strokeRoundedRect(chipX + 0.5, t.headY - chipH / 2 + 0.5, chipW - 1, chipH - 1, chipH / 2 - 0.5);
      this.targetTier.setPosition(chipX + Math.round(8 * t.k), t.headY);
      this.targetHp.setPosition(t.w - pad, t.headY);
      this.placeMeter(this.targetMeter, pad, t.meterY, t.w - pad * 2);

      var x = pad;
      var self = this;
      var defs = this._targetTags || [];
      this.targetTags.forEach(function (tag, i) {
        if (!defs[i]) return;
        x = self.paintTag(tag, x, t.tagY, defs[i].text, t.tagH, defs[i].color);
      });
    },
    /** 属性小胶囊（对齐 .stat-tag：白 3% 底 + 白 7% 描边 + 全圆角） */
  paintTag: function (tag, x, y, text, h, color) {
      if (tag.last !== text) {
        tag.text.setText(text);
        if (color) tag.text.setColor(color);
        tag.last = text;
        tag.w = Math.ceil(tag.text.width) + 20;
        tag.x = null;              // 宽度变化 → 重画底板
      }
      if (tag.x !== x || tag.y !== y || tag._h !== h) {
        tag.x = x; tag.y = y; tag._h = h;
        var g = tag.gfx;
        g.clear();
        g.fillStyle(0xffffff, 0.03);
        g.fillRoundedRect(x, y - h / 2, tag.w, h, h / 2);
        g.lineStyle(1, 0xffffff, 0.07);
        g.strokeRoundedRect(x + 0.5, y - h / 2 + 0.5, tag.w - 1, h - 1, h / 2 - 0.5);
        tag.text.setPosition(x + 10, y);
      }
      return x + tag.w + 8;
    },
  buildMinimap: function () {
      if (this.minimapWrap) return;
      // 外容器：位置 + 淡入淡出（拖动时出现 / 松手后淡出）
      this.minimapWrap = this.add.container(0, 0).setDepth(950)
        .setScrollFactor(0).setAlpha(0).setVisible(false);
      // 内容器：玩家自定义的缩放 / 透明度 / 显示（与淡入淡出分离，两者不打架）
      this.minimapArt = this.add.container(0, 0);
      this.minimapWrap.add(this.minimapArt);
      this.mmBg = this.add.graphics();
      this.mmStatic = this.add.graphics();
      this.mmSemi = this.add.graphics();
      this.mmDyn = this.add.graphics();
      this.mmView = this.add.graphics();
      this.minimapArt.add([this.mmBg, this.mmStatic, this.mmSemi, this.mmDyn, this.mmView]);
      this._mmBox = { x: 3, y: 3, w: 120, h: 80 };
      this._mmSize = { w: 126, h: 86 };
      this._mmDynAt = 0;
      this._mmStaticDirty = true;
    },
    /**
     * 小地图的"世界矩形"
     * ------------------------------------------------------------
     * 横厅取**房间本体**（0 → 地面以下 96px），不取相机边界：边界要留两段跳跃余量
     * （−head / +head），直接映射的话地图有一半是空空气，读不出任何信息。
     * 竖塔的相机边界**就是**房间（0 → 井底+96），所以两者统一用这一份。
     */
  minimapWorldRect: function () {
      var b = this.camBoundsRect();
      if (this._verticalRoom) return b;
      var bottom = this.groundY + 96;
      return { x: b.x, y: 0, w: b.w, h: Math.max(160, bottom) };
    },
    /** 世界矩形 → 小地图内容矩形（等比缩放，取较小比；这是唯一的映射公式） */
  minimapMap: function () {
      var rect = this.minimapWorldRect();
      var box = this._mmBox;
      var sx = box.w / Math.max(1, rect.w);
      var sy = box.h / Math.max(1, rect.h);
      return {
        rect: rect, box: box, sx: sx, sy: sy,
        x: function (wx) { return box.x + (wx - rect.x) * sx; },
        y: function (wy) { return box.y + (wy - rect.y) * sy; }
      };
    },
    /**
     * 基准位置与尺寸：**只在布局与换屏时算**（不要每帧重算 ——
     * 否则玩家在自定义布局里拖出来的偏移会被下一帧弹回去）。
     * 默认放右上、数值字幕下方（手机横屏不画数值字幕，右上本来就是空的）。
     */
  layoutMinimap: function (W, H) {
      if (!this.minimapWrap) return;
      W = W || this.scale.width; H = H || this.scale.height;
      if (W < 40 || H < 40) return;
      // ⚠️ 尺寸必须按**映射用的同一个矩形**算（minimapWorldRect），
      // 用相机边界算会得到 2 倍高的框 —— 地图被纵向拉伸（实测截图确认）
      var rect = this.minimapWorldRect();
      var maxW = Math.max(90, Math.min(Math.round(W * 0.28), 400));
      var maxH = Math.max(96, Math.min(Math.round(H * 0.42), 400));
      var sc = Math.min(maxW / Math.max(1, rect.w), maxH / Math.max(1, rect.h));
      var bw = Math.max(90, Math.round(rect.w * sc));
      var bh = Math.max(56, Math.round(rect.h * sc));   // 很长 / 很窄的房间：高度给下限，宁可轻微拉伸
      if (bw > maxW) bw = maxW;
      if (bh > maxH) bh = maxH;
      var small = H < 460;
      if (small) { bw = Math.round(bw * 0.6); bh = Math.round(bh * 0.6); }
      var pad = 3;
      var prevSize = this._mmSize;
      this._mmBox = { x: pad, y: pad, w: Math.max(20, bw - pad * 2), h: Math.max(20, bh - pad * 2) };
      this._mmSize = { w: bw, h: bh };

      // 位置：右上，数值字幕（最多 4 行）与环境面板都算"上方已被占用"
      var feedY = this.gainFeedBaseY ? this.gainFeedBaseY() : (this.hudSafeTop() + 40);
      var top = Math.round(feedY + GAINFEED.maxLines * GAINFEED.lineH + 8);
      var envBottom = 0;
      if (this.envPanel && this.envPanel.visible !== false && this.envPanel.getBounds) {
        try {
          var eb = this.envPanel.getBounds();
          if (eb && eb.height > 0) envBottom = eb.y + eb.height;
        } catch (e) { /* 忽略 */ }
      }
      if (envBottom) top = Math.max(top, Math.round(envBottom + 10));
      var x = W - 12 - bw;
      // 不能压到右下按钮群（触摸）；小屏时上移/缩小已经处理了大部分，这里再兜一层
      var y = Math.max(this.hudSafeTop() + 4, Math.min(top, H - bh - 12));
      // 基准 + 玩家的自定义偏移一起算好并写回记录（与 layoutGainFeed 同一套）：
      // 这样环境面板 / 字幕重排导致的"基准重算"不会把玩家拖出来的位置弹回去
      var Lmm = this.loadCustomLayout ? this.loadCustomLayout() : null;
      var cmm = Lmm ? Lmm['h.minimap'] : null;
      var omx = cmm ? (cmm.dx || 0) * W : 0;
      var omy = cmm ? (cmm.dy || 0) * H : 0;
      this.minimapWrap.setPosition(x + omx, y + omy);
      if (!this._appliedOffset) this._appliedOffset = {};
      this._appliedOffset['h.minimap'] = { dx: omx, dy: omy };

      // 背板只在尺寸变化时重画（layoutMinimap 会被 refreshHud 频繁调到，别每次重画 169 条指令）
      var sizeChanged = !prevSize || prevSize.w !== bw || prevSize.h !== bh;
      var g = this.mmBg;
      if (!sizeChanged) { this._mmTargetAlpha = small ? 0.72 : 1; return; }
      g.clear();
      // 底板必须够实：它是"一眼读懂"的信息面板，太透会被战场纹理吃掉
      g.fillStyle(0x080c16, 0.88);
      g.fillRoundedRect(0, 0, bw, bh, 8);
      g.fillStyle(0x1a2338, 0.55);
      g.fillRoundedRect(1, 1, bw - 2, bh - 2, 7);
      g.fillStyle(0xffffff, 0.035);
      g.fillRoundedRect(2, 2, bw - 4, 4, 3);
      g.lineStyle(1, 0xffffff, 0.16);
      g.strokeRoundedRect(0.5, 0.5, bw - 1, bh - 1, 8);
      // 小屏整体半透明（不挡画面）：作用在**淡入淡出的目标值**上，
      // 而不是 minimapArt —— 后者归玩家自定义透明度管，两者不能互相覆盖
      this._mmSmall = small;
      this._mmTargetAlpha = small ? 0.72 : 1;
      if (this.minimapWrap.visible && !this._mmTween) this.minimapWrap.setAlpha(this._mmTargetAlpha);
      this._mmStaticDirty = true;
      this._mmDynAt = 0;
      if (this.minimapWrap.visible) this.drawMinimapStatic();
    },
  hitMinimapRect: function (p) {
      if (!this.minimapWrap || !this.minimapWrap.visible) return false;
      if (!this.minimapArt || this.minimapArt.visible === false) return false;
      if (this.minimapWrap.alpha <= 0.01) return false;
      var sz = this._mmSize || { w: 0, h: 0 };
      return p.x >= this.minimapWrap.x && p.x <= this.minimapWrap.x + sz.w &&
             p.y >= this.minimapWrap.y && p.y <= this.minimapWrap.y + sz.h;
    },
    /** 设置 / API 改了开关：立刻生效（不用重进房间） */
  applyMinimapToggle: function () {
      if (!this.minimapWrap) return;
      if (TOGGLES.minimap === 'off') {
        if (this._mmTween) { try { this._mmTween.stop(); } catch (e) { /* 忽略 */ } this._mmTween = null; }
        if (this._mmHideTimer) { this._mmHideTimer.remove(); this._mmHideTimer = null; }
        this.minimapWrap.setAlpha(0).setVisible(false);
        return;
      }
      if (this._dragActive) this.showMinimap();
    },
    /** 淡入（拖动开始时调） */
  showMinimap: function (force, ignoreToggle) {
      if (TOGGLES.minimap === 'off' && !ignoreToggle) return;
      if (!this.minimapWrap) return;
      // 出现之前**一定**重算一次基准：建房间时的布局可能早于环境面板 / 字幕就位，
      // 不重算的话小地图会压在那块面板上（实测：默认位算在 277，实际该是 383）
      if (typeof this.layoutMinimap === 'function') this.layoutMinimap();
      if (this._mmHideTimer) { this._mmHideTimer.remove(); this._mmHideTimer = null; }
      if (this._mmTween) { try { this._mmTween.stop(); } catch (e) { /* 忽略 */ } }
      this.minimapWrap.setVisible(true);
      var target = this._mmTargetAlpha || 1;
      if (force) this.minimapWrap.setAlpha(target);
      else this._mmTween = this.tweens.add({
        targets: this.minimapWrap, alpha: target, duration: 160, ease: 'Sine.easeOut'
      });
      this._mmStaticDirty = true;
      this._mmDynAt = 0;
      this.drawMinimapStatic();
      this.drawMinimapSemi();
      this.drawMinimapDyn();
      this.drawMinimapView();
    },
    /** 淡出（松手 900ms 后）；delay=0 表示立刻 */
  hideMinimap: function (delay) {
      if (!this.minimapWrap) return;
      var self = this;
      if (this._mmHideTimer) { this._mmHideTimer.remove(); this._mmHideTimer = null; }
      var doHide = function () {
        if (self._mmTween) { try { self._mmTween.stop(); } catch (e2) { /* 忽略 */ } }
        self._mmTween = self.tweens.add({
          targets: self.minimapWrap, alpha: 0, duration: 240, ease: 'Sine.easeIn',
          onComplete: function () {
            self._mmTween = null;
            if (self.minimapWrap && self.minimapWrap.alpha <= 0.001) self.minimapWrap.setVisible(false);
          }
        });
      };
      var d = (delay == null) ? 900 : delay;
      if (d <= 0) doHide();
      else this._mmHideTimer = this.time.delayedCall(d, function () { self._mmHideTimer = null; doHide(); });
    },
    /* ---------- 静态层：地形 + 房间边框（进房一次；地形变化时置脏） ---------- */
  drawMinimapStatic: function () {
      if (!this.mmStatic) return;
      var g = this.mmStatic, box = this._mmBox, map = this.minimapMap();
      g.clear();
      g.lineStyle(1, 0xffffff, 0.09);
      g.strokeRect(box.x - 0.5, box.y - 0.5, box.w + 1, box.h + 1);
      if (this._verticalRoom) {
        // 竖塔：每层一条横线（层号读不出来，但"还有几层"一眼可见）+ 两面井壁
        var decks = this.towerDecks || [];
        for (var i = 0; i < decks.length; i++) {
          var ly = map.y(decks[i].y);
          if (ly < box.y || ly > box.y + box.h) continue;
          g.fillStyle(0x8ad9e8, 0.5);
          g.fillRect(box.x, ly, box.w, 1);
        }
        g.fillStyle(0x3a4766, 0.95);
        g.fillRect(box.x, box.y, 2, box.h);
        g.fillRect(box.x + box.w - 2, box.y, 2, box.h);
        // 井底
        var by = map.y(this.groundY);
        if (by >= box.y && by <= box.y + box.h) {
          g.fillStyle(0x6a7f9e, 0.55);
          g.fillRect(box.x, by, box.w, 2);
        }
      } else {
        var segs = (this.groundSegments && this.groundSegments.length)
          ? this.groundSegments : [{ x0: 0, x1: this.levelWidth, dy: 0 }];
        var gy = this.groundY;
        for (var k = 0; k < segs.length; k++) {
          var sg = segs[k];
          var x0 = Math.max(box.x, map.x(sg.x0));
          var x1 = Math.min(box.x + box.w, map.x(sg.x1));
          if (x1 <= x0) continue;
          var yy = map.y(gy + (sg.dy || 0));
          g.fillStyle(0x8fa8c8, 0.8);
          g.fillRect(x0, yy, x1 - x0, 2);
        }
        // 平台：读房间摆位数据（不逐个读平台对象）
        var spots = this.platformSpots || [];
        for (var p = 0; p < spots.length; p++) {
          var sp = spots[p];
          var ax = Math.max(box.x, map.x(sp.x0)), bx2 = Math.min(box.x + box.w, map.x(sp.x1));
          if (bx2 <= ax) continue;
          g.fillStyle(0x5fd0e0, 0.5);
          g.fillRect(ax, map.y(sp.y), Math.max(1, bx2 - ax), 1);
        }
      }
      this._mmStaticDirty = false;
    },
    /* ---------- 半静态层：目标物 / 传送门 / 守点核心 ---------- */
  drawMinimapSemi: function () {
      if (!this.mmSemi) return;
      var g = this.mmSemi, box = this._mmBox, map = this.minimapMap();
      var inBox = function (x, y) { return x >= box.x - 1 && x <= box.x + box.w + 1 && y >= box.y - 1 && y <= box.y + box.h + 1; };
      g.clear();
      // 房间中央目标物（只有宝箱 / 祭坛 / 商店 / 休整 / 事件有）
      var goal = this.roomGoal;
      if (goal) {
        var used = !!(goal.used || goal.done);
        var col = used ? 0x4a5568 : (MINIMAP_GOAL_COLOR[goal.kind] || 0xffd76a);
        var gx = map.x(goal.x), gy = map.y(goal.y);
        if (inBox(gx, gy)) {
          g.fillStyle(col, used ? 0.5 : 0.95);
          g.fillTriangle(gx, gy - 3.4, gx + 3, gy, gx, gy + 3.4);
          g.fillTriangle(gx, gy - 3.4, gx - 3, gy, gx, gy + 3.4);
          if (!used) { g.lineStyle(1, col, 0.5); g.strokeCircle(gx, gy, 5); }
        }
      }
      // 传送门：关着画暗、开着画亮
      if (this.portal) {
        var px2 = map.x(this.portal.x), py2 = map.y(this.portal.y);
        if (inBox(px2, py2)) {
          var open = !!this.portalOpen;
          g.fillStyle(open ? 0x73f0b4 : 0x3a4a5a, open ? 0.95 : 0.55);
          g.fillRect(px2 - 1.5, py2 - 3, 3, 6);
          if (open) { g.lineStyle(1, 0x73f0b4, 0.35); g.strokeRect(px2 - 3.5, py2 - 5, 7, 10); }
        }
      }
      // 守点核心：位置 + 血量比例（守点房中央要显示核心）
      if (this.holdZone && this.holdZone.coreMax) {
        var hz = this.holdZone;
        var cx2 = map.x(hz.coreX), cy2 = map.y(hz.coreY);
        if (inBox(cx2, cy2)) {
          var ratio = clamp(hz.coreHp / hz.coreMax, 0, 1);
          g.fillStyle(hz.coreAlive ? 0x6c5bd0 : 0x333a4a, 0.95);
          g.fillCircle(cx2, cy2, 3);
          g.lineStyle(1.5, hz.coreAlive ? 0x73f0b4 : 0x5a6070, 0.85);
          g.beginPath();
          g.arc(cx2, cy2, 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
          g.strokePath();
        }
      }
    },
    /**
     * 动态层的**数据**（绘制与验收共用同一份 —— 验收要断言"标记数 = 存活数"，
     * 就不能让两边各算一遍）。坐标是容器局部坐标。
     * 陷阱**不在其中**（方案 D8：一个都不画）。
     */
  minimapMarkers: function () {
      var box = this._mmBox, map = this.minimapMap();
      var inBox = function (x, y) { return x >= box.x - 2 && x <= box.x + box.w + 2 && y >= box.y - 2 && y <= box.y + box.h + 2; };
      var out = { enemies: [], crystals: [], player: null, objective: null, portal: null, core: null, traps: [] };
      (this.enemies || []).forEach(function (e) {
        if (!e || !e.alive || !e.sprite) return;
        var x = map.x(e.sprite.x), y = map.y(e.sprite.y);
        if (!inBox(x, y)) return;
        out.enemies.push({ x: x, y: y, tier: e.tier || 'normal', color: MINIMAP_TIER_COLOR[e.tier] || 0x9aa0b0 });
      });
      (this.crystals || []).forEach(function (c) {
        if (!c || c.taken) return;
        var x = map.x(c.core ? c.core.x : c.x), y = map.y(c.core ? c.core.y : c.y);
        if (!inBox(x, y)) return;
        var def = CRYSTAL_KINDS[c.kind] || CRYSTAL_KINDS.blue;
        out.crystals.push({ x: x, y: y, kind: c.kind, color: def.color });
      });
      if (this.roomGoal) {
        out.objective = {
          x: map.x(this.roomGoal.x), y: map.y(this.roomGoal.y),
          kind: this.roomGoal.kind, used: !!(this.roomGoal.used || this.roomGoal.done)
        };
      }
      if (this.portal) out.portal = { x: map.x(this.portal.x), y: map.y(this.portal.y), open: !!this.portalOpen };
      if (this.holdZone && this.holdZone.coreMax) {
        out.core = {
          x: map.x(this.holdZone.coreX), y: map.y(this.holdZone.coreY),
          ratio: clamp(this.holdZone.coreHp / this.holdZone.coreMax, 0, 1), alive: !!this.holdZone.coreAlive
        };
      }
      if (this.hero) {
        out.player = {
          x: clamp(map.x(this.hero.x), box.x, box.x + box.w),
          y: clamp(map.y(this.hero.y), box.y, box.y + box.h),
          dir: this.hero.flipX ? -1 : 1
        };
      }
      return out;
    },
    /* ---------- 动态层：敌人 / 魂晶 / 玩家（100ms 一次） ---------- */
  drawMinimapDyn: function () {
      if (!this.mmDyn) return;
      var g = this.mmDyn;
      var M = this.minimapMarkers();
      g.clear();
      M.enemies.forEach(function (m) {
        g.fillStyle(m.color, 0.95);
        g.fillCircle(m.x, m.y, m.tier === 'boss' ? 4.2 : (m.tier === 'normal' ? 2.3 : 3.1));
      });
      M.crystals.forEach(function (m) {
        g.fillStyle(m.color, 0.95);
        g.fillCircle(m.x, m.y, 2.1);
      });
      if (M.player) {
        var px = M.player.x, py = M.player.y, dir = M.player.dir;
        g.fillStyle(0xffffff, 0.95);
        g.fillTriangle(px + dir * 4.4, py, px - dir * 2.4, py - 2.6, px - dir * 2.4, py + 2.6);
      }
      this._mmMarkers = M;
    },
    /* ---------- 视野框（拖动中每帧只移动这一个矩形） ---------- */
  drawMinimapView: function () {
      if (!this.mmView) return;
      var g = this.mmView, box = this._mmBox, map = this.minimapMap();
      var cam = this.cameras.main;
      g.clear();
      if (!cam) return;
      var vx = clamp(map.x(cam.scrollX), box.x, box.x + box.w);
      var vy = clamp(map.y(cam.scrollY), box.y, box.y + box.h);
      var vw = Math.max(2, Math.min(box.x + box.w - vx, this.scale.width * map.sx));
      var vh = Math.max(2, Math.min(box.y + box.h - vy, this.scale.height * map.sy));
      g.fillStyle(0xa8e6ff, 0.10);
      g.fillRect(vx, vy, vw, vh);
      g.lineStyle(1.2, 0xa8e6ff, 0.5);
      g.strokeRect(vx, vy, vw, vh);
    },
    /** 每帧推进（只在可见时干活；动态层 100ms 一次） */
  updateMinimap: function (time) {
      if (!this.minimapWrap || !this.minimapWrap.visible) return;
      if (this.minimapArt && this.minimapArt.visible === false) return;   // 玩家在布局里关掉了
      if (this._mmStaticDirty) this.drawMinimapStatic();
      if (time >= (this._mmDynAt || 0)) {
        this._mmDynAt = time + 100;
        this.drawMinimapSemi();
        this.drawMinimapDyn();
      }
      this.drawMinimapView();
    },
    /**
     * 常驻功能按钮行（商店 / 图鉴 / 设置 / 菜单）的显隐
     * ------------------------------------------------------------
     * 面板一打开就整行收起。每个面板都自带关闭按钮（商店 / 图鉴的「关闭」、
     * 死亡结算的「商店 / 结束本局」、撤离确认的「继续战斗」），
     * 所以收起这排按钮不会把玩家困在面板里。
     * 面板打开期间战斗虽然被暂停，但场景 update 仍在跑（只有 pauseForView
     * 那条路会 `scene.pause()`，DOM 全屏面板走的是 freezeForDom 的逻辑冻结），
     * 因此统一在这里每帧对齐状态，不必去每个开关点插调用。
     */
  syncUiBarVisibility: function () {
      if (!this.uiBar) return;
      var want = !this.panelOverlayOpen();
      if (this.uiBar.visible !== want) this.uiBar.setVisible(want);
    },
    /** 按钮按压缩放反馈（大按钮优化：手感更明确） */
  pressFeedback: function (circle, label) {
      var targets = label ? [circle, label] : [circle];
      try {
        this.tweens.add({ targets: targets, scaleX: 0.9, scaleY: 0.9, duration: 70, yoyo: true });
      } catch (e) { /* 忽略 */ }
    },
    // ============================================================
    //  画面内控件：血条组件 + 按钮组件
    // ============================================================

    /**
     * 血条组件（轨道 + 语义色渐变填充 + 掉血残影 + 可选辉光）
     * 数值变化按 CSS transition 的节奏补间；静止帧只做位置同步，不产生计算。
     */
  createMeter: function (opts) {
      opts = opts || {};
      var trackH = opts.h || 7;
      var fillH = Math.max(3, trackH - 2);
      var key = opts.key || 'hp';
      var from = opts.from || UI.hpFrom, to = opts.to || UI.hpTo;
      var m = {
        key: key, from: from, to: to, trackH: trackH, fillH: fillH,
        tint: opts.tint != null ? opts.tint : UI.cPlain,
        x: 0, y: 0, w: 0, value: 1, shown: 1, trail: 1,
        track: null, glow: null, trailImg: null, fill: null, dot: null
      };
      m.bodyTex = barTexture(this, key, fillH, 64, from, to);
      // 残影统一用**生命色 + 压暗层**：任何血条上都能直接读出「刚掉了多少」。
      // 3.1.1：残影单独一张（dim=true），不再复用填充纹理 —— 两条一样亮的残影
      // 等于没有残影。
      m.trailTex = barTexture(this, 'hp', fillH, 64, UI.hpFrom, UI.hpTo, { dim: true });
      // ⚠️ 纹理是"逻辑 × 密度"像素，显示尺寸必须给**逻辑**值，否则第一帧会按
      //    纹理像素当逻辑像素画出去（宽度是实际的 d 倍）。placeMeter 会再算一次。
      if (opts.track !== false) {
        m.track = this.add.image(0, 0, trackTexture(this, trackH, 64, m.tint))
          .setOrigin(0, 0.5).setDisplaySize(64, trackH);
      }
      if (opts.glow) {
        m.glow = this.add.image(0, 0, glowTexture(this)).setOrigin(0.5, 0.5)
          .setTint(opts.glowTint != null ? opts.glowTint : UI.cPrimary).setAlpha(0.4);
      }
      if (opts.trail !== false) {
        m.trailImg = this.add.image(0, 0, m.trailTex).setOrigin(0, 0.5).setAlpha(0.38)
          .setDisplaySize(64, fillH);
      }
      m.fill = this.add.image(0, 0, m.bodyTex).setOrigin(0, 0.5).setDisplaySize(64, fillH);
      return m;
    },
    /** 组成一个血条的显示对象（按绘制先后返回，便于按顺序入容器） */
  meterParts: function (m) {
      var out = [];
      if (m.glow) out.push(m.glow);
      if (m.track) out.push(m.track);
      if (m.trailImg) out.push(m.trailImg);
      out.push(m.fill);
      return out;
    },
    /** 血条几何布局（可逐帧调用：只有宽度或密度变化才重建纹理） */
  placeMeter: function (m, x, y, w) {
      w = Math.max(4, Math.round(w));
      m.x = x; m.y = y;
      m.wLogical = w;
      var d = deviceDpr();
      if (m.w !== w || m.px !== d) {
        m.w = w; m.px = d;
        m.texW = Math.round(Math.max(8, Math.ceil(w / 8) * 8) * d);   // 纹理像素宽
        m.bodyTex = barTexture(this, m.key, m.fillH, w, m.from, m.to);
        m.fill.setTexture(m.bodyTex).setDisplaySize(w, m.fillH);
        m.trailTex = barTexture(this, 'hp', m.fillH, w, UI.hpFrom, UI.hpTo, { dim: true });
        if (m.trailImg) m.trailImg.setTexture(m.trailTex).setDisplaySize(w, m.fillH);
        if (m.track) m.track.setTexture(trackTexture(this, m.trackH, w, m.tint)).setDisplaySize(w, m.trackH);
      }
      if (m.track) m.track.setPosition(x, y);
      if (m.glow) m.glow.setPosition(x + w / 2, y).setDisplaySize(w * 1.1, m.trackH * 3.4);
      this.paintMeter(m);
    },
    /**
     * 「贴在条右侧」的文字该放在哪（生命值 / 体力 / 狂怒）
     * ------------------------------------------------------------
     * 不能记成布局时算死的坐标（x0 + barW + 10）：布局编辑器可以把条缩放到 20%~250%，
     * 条的实际右边缘一变，那个固定坐标就留在原地 —— 数字和条之间裂开一大截，
     * 玩家看到的就是「狂怒进度不固定在狂怒条旁边」。
     * gap 里已经含了玩家自定义的横向偏移（见 applyCustomLayout）。
     */
  meterTextX: function (meter, gap) {
      var tr = meter && meter.track;
      if (!tr) return null;
      var dw = (tr.displayWidth != null && tr.displayWidth > 0) ? tr.displayWidth : tr.width;
      return tr.x + dw + (gap == null ? 10 : gap);
    },
    /**
     * 狂怒数值的定位（第 10 条）
     * ------------------------------------------------------------
     * 与生命值 / 体力值**共用 meterTextX 的同一口径**，并且共用同一个刷新点：
     * refreshHud() 里会调用它，paintFuryMeter() 里也会调用它 ——
     * 两条路径互为兜底，于是"某些路径只更新了条、没更新数字"不再可能。
     * （用户原话："狂怒条旁边的文字并没有像生命体力那样固定在对应的条旁边"。）
     */
  placeFuryText: function () {
      if (!this.furyText || !this.furyTextPos) return;
      var fx = this.meterTextX(this.furyMeter, this.furyTextPos.gap);
      if (fx == null) {
        // 兜底：条还没摆出来时贴在默认条宽之后，**不要**退到 x=10（那样文字会跑到
        // 屏幕最左边，看起来就是"狂怒数值没贴在条旁边"）。见下面 meterTextX 的说明。
        var m = this.furyMeter, tr = m && m.track;
        fx = tr ? (tr.x + (tr.displayWidth || 252) + (this.furyTextPos.gap || 10))
          : (24 + 252 + (this.furyTextPos.gap || 10));
      }
      this.furyText.setPosition(fx, this.furyTextPos.y);
    },
    /** 数值同步（只在数值变化时调用，不逐帧） */
  setMeterValue: function (m, v) {
      var nv = clamp(v, 0, 1);
      if (nv < m.shown) m.trail = Math.max(m.trail, m.shown);   // 掉血：残影留在原处慢慢收
      else m.trail = Math.max(m.trail, nv);
      m.value = nv;
      if (m.glow) m.glow.setAlpha(0.34 * (0.35 + 0.65 * nv));
    },
    /** 补间 + 濒危脉冲（逐帧） */
  updateMeter: function (m, dt, now) {
      var target = m.value;
      if (m.shown !== target) {
        m.shown += (target - m.shown) * Math.min(1, dt / 110);
        if (Math.abs(m.shown - target) < 0.0015) m.shown = target;
      }
      if (m.trail > m.shown) {
        m.trail += (m.shown - m.trail) * Math.min(1, dt / 340);
        if (m.trail - m.shown < 0.0015) m.trail = m.shown;
      } else if (m.trail !== m.shown) {
        m.trail = m.shown;
      }
      var crit = target > 0 && target <= 0.28;
      var pulse = crit ? 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(now / 150)) : 1;
      if (m._pulse !== pulse) {
        m._pulse = pulse;
        m.fill.setAlpha(pulse);
        if (m.trailImg) m.trailImg.setAlpha(0.38 * pulse);
      }
      this.paintMeter(m);
    },
    /** 血条绘制：位置 + 裁剪（纹理是"逻辑 × 密度"像素，裁剪值也按纹理像素算） */
  paintMeter: function (m) {
      var vis = m.visible !== false;
      var w = m.w, shown = clamp(m.shown, 0, 1), trail = clamp(m.trail, 0, 1);
      var d = m.px || 1;
      var texW = m.texW || Math.round(Math.max(8, Math.ceil(w / 8) * 8) * d);
      var texH = Math.round(m.fillH * d);
      var dw = w * shown, dtr = w * trail, r = m.fillH / 2;
      if (dw > 0.6 && dw < r * 1.7) {
        // 极低血量：只留一个圆头，避免出现方角碎片
        m.fill.setVisible(false);
        var dot = this.ensureMeterDot(m);
        dot.setVisible(vis).setPosition(m.x, m.y).setDisplaySize(Math.max(1, dw), m.fillH);
      } else {
        if (m.dot && m.dot.visible) m.dot.setVisible(false);
        m.fill.setVisible(vis && dw > 0.6);
        if (dw > 0.6) {
          m.fill.setPosition(m.x, m.y).setCrop(0, 0, Math.max(1, dw * texW / w), texH);
        }
      }
      if (m.trailImg) {
        if (vis && dtr > dw + 0.6) {
          m.trailImg.setVisible(true).setPosition(m.x, m.y)
            .setCrop(0, 0, Math.max(1, dtr * texW / w), texH);
        } else if (m.trailImg.visible) {
          m.trailImg.setVisible(false);
        }
      }
    },
    /** 极低血量的圆头（懒创建：正常血量不占显示对象） */
  ensureMeterDot: function (m) {
      if (!m.dot) {
        m.dot = this.add.circle(0, 0, Math.max(2, m.fillH / 2),
          parseInt(m.from.replace('#', ''), 16), 1).setOrigin(0, 0.5).setDepth(9);
      }
      return m.dot;
    },
    /** 整条血条显示 / 隐藏 */
  setMeterVisible: function (m, v) {
      v = !!v;
      if (m.visible === v) return;
      m.visible = v;
      if (m.glow) m.glow.setVisible(v);
      if (m.track) m.track.setVisible(v);
      this.paintMeter(m);
    },
    /** 销毁整条血条（离开房间时回收，避免残留显示对象） */
  destroyMeter: function (m) {
      if (!m) return;
      ['glow', 'track', 'trailImg', 'fill', 'dot'].forEach(function (k) {
        if (m[k]) { m[k].destroy(); m[k] = null; }
      });
      m.visible = false;
    },
    /**
     * 一排常驻胶囊按钮的布局
     * ------------------------------------------------------------
     * 每颗按钮先在「未缩放」状态下量一次原生宽度，按它分到一个固定槽位；
     * 位置 = 槽位中心，缩放 = 改绘制尺寸。这样编辑器里把某一颗改小或隐藏，
     * 不会把它右边的按钮挤走 —— 「一颗一颗单独调」才成立。
     *
     * `maxRight`（可选）：这一行**允许到达的最右 x**。给了它就会在必要时
     * 给整行乘一个统一的收缩系数 `fitScale`，保证行尾不会越出画面。
     * 收口的原因见下面那段注释 —— 少了它，窄屏上行尾那颗按钮会被推出屏幕。
     */
  layoutPillRow: function (btns, x0, by, bh, gapX, maxRight) {
      var self = this;
      (btns || []).forEach(function (b) {
        if (!b || !b.gfx) return;
        b.baseH = bh;
        b._baseFont = Math.round(clamp(bh * 0.42, 11, 16));
        // 量原生宽度：临时把缩放 / 透明当作默认，免得量到缩放后的值
        var ku = b.userScale, ka = b.userAlpha, kf = b.fitScale;
        b.userScale = 1; b.userAlpha = 1; b.fitScale = 1; b.h = bh; b.w = 24;
        self.paintButton(b);
        b.baseW = Math.max(24, b.w);
        b.userScale = ku; b.userAlpha = ka; b.fitScale = kf;
      });

      // ------------------------------------------------------------
      // 溢出收口（第 2 条：窄屏上「最后那颗按钮不见了」）
      // ------------------------------------------------------------
      // 按钮的字号 / 高度都有绝对下限（字号 11px、高 24px），于是这一行有一个
      // **最小可能宽度**（4 颗约 320px）。窗口比它窄时，旧代码照样按原生宽度
      // 从左往右排 —— 行尾那颗被整个推到屏幕右侧之外：玩家看不见它，
      // 连布局编辑器的框也在屏幕外，点不到（表现为「按钮不见了 / 点不到」）。
      // 这里改成整体等比收缩：宁可小一圈，也保证整行落在画面里。
      var fit = 1;
      var list = (btns || []).filter(function (b) { return b && b.gfx; });
      if (maxRight && list.length > 0) {
        var total = 0;
        list.forEach(function (b) { total += b.baseW; });
        total += gapX * (list.length - 1);
        var avail = maxRight - x0;
        if (total > avail && total > 0) fit = clamp(avail / total, 0.5, 1);
      }

      // 按**取整后的实际宽度**排槽位：先前的写法用未取整的 baseW×fit 算槽位，
      // 而真正绘制时每颗都会 round 一次 —— 每颗最多多出 1px，4~5 颗累积下来
      // 整行就比预算长出几个像素，最后那颗还是会探出边界。
      function assign(f) {
        var bx = x0;
        list.forEach(function (b) {
          // 向下取整而不是四舍五入：floor 保证每颗都**不超过**预算宽度，
          // 于是整行永远不会比算出来的总宽更长（round 会每颗多出最多 1px，
          // 4~5 颗累积下来最右边那颗照样探出边界）。
          var w = Math.max(16, Math.floor(b.baseW * f));
          b.slotCenter = bx + w / 2;
          bx += w + gapX;
        });
        return bx - gapX;
      }
      var end = assign(fit);
      if (maxRight && end > maxRight && end > x0) {
        // 还超：用**实测行尾**再反算一档，把取整误差一起吃掉
        fit = clamp(fit * (maxRight - x0) / (end - x0), 0.5, 1);
        end = assign(fit);
      }
      list.forEach(function (b) { b.fitScale = fit; });
      list.forEach(function (b) {
        b.y = by;
        self.applyButtonStyle(b, b.userScale || 1,
          b.userAlpha == null ? 1 : b.userAlpha, b._hidden);
      });
      return end;   // 行尾 x
    },
    /**
     * 按钮的样式落地（位置之外的缩放 / 透明度 / 显隐）
     * ------------------------------------------------------------
     * 按钮不能走 setScale：底板是 craftButton 用绝对坐标画在 Graphics 上的，
     * 缩放会以 (0,0) 为原点把整颗按钮拖到画面左上角去。
     * 所以缩放落在「数据尺寸」上（baseH / baseW × s），再重绘 ——
     * 字号、内边距、命中矩形都会跟着等比收放。
     */
  applyButtonStyle: function (b, s, a, hide) {
      if (!b || !b.gfx) return;
      s = (s > 0) ? s : 1;
      a = (a == null) ? 1 : a;
      // 实际绘制尺寸 = 编辑器设的缩放 × 本行现算的收口系数。
      // 两者必须分开存：收口系数每次布局都会变，混进 userScale 就会一乘再乘。
      var fit = (b.fitScale > 0) ? b.fitScale : 1;
      b.userScale = s;
      b.userAlpha = a;
      b._hidden = !!hide;
      b.h = Math.max(12, Math.round((b.baseH || b.h) * s * fit));
      // 宽度与 layoutPillRow 的 assign() 同一口径（floor）——
      // 两边一个 round 一个 floor 的话，槽位与实际绘制宽度会差 1px，
      // 累积到行尾就又把最后一颗挤出边界。
      b.w = Math.max(16, Math.floor((b.baseW || b.w) * s * fit));
      if (b.slotCenter != null) b.x = Math.round(b.slotCenter - b.w / 2);
      b.gfx.setVisible(!hide).setAlpha(a);
      if (b.icon) b.icon.setVisible(!hide);
      if (b.text) b.text.setVisible(!hide);
      this.paintButton(b);
    },
    /** 画面内按钮（统一控件）
     *   shape 'pill'：悬浮在战场之上的常驻控件（对齐 .trial-ghost-btn）
     *   shape 'card'：面板之内的动作按钮（对齐 .trial-action-btn）
     * 状态（常态 / 悬停 / 按下）由 paintButton 重绘，命中仍走矩形命中列表。
     */
  craftButton: function (layer, list, o) {
      var tint = o.variant === 'primary' ? UI.cPrimary
        : o.variant === 'danger' ? UI.cDanger
          : o.variant === 'gold' ? UI.cGold
            : o.variant === 'ghost' ? UI.cGhost : UI.cPlain;
      var color = o.variant === 'primary' ? '#d8fff0'
        : o.variant === 'danger' ? UI.danger
          : o.variant === 'gold' ? UI.gold
            : o.variant === 'ghost' ? UI.accent : UI.sub;
      if (o.color) color = o.color;
      var h = o.h;
      var baseFont = Math.round(clamp(h * 0.42, 11, 16));   // 基准字号（缩小自适应要从它反算）
      var g = this.add.graphics();
      var txt = this.add.text(0, 0, o.label, {
        fontSize: baseFont + 'px',
        color: color, fontStyle: 'bold'
      }).setOrigin(0, 0.5);
      var ico = o.icon ? this.add.image(0, 0, 'rt_ico_' + o.icon).setOrigin(0, 0.5).setTint(tint) : null;
      var btn = {
        action: o.action, id: o.action, label: o.label, x: o.x, y: o.y, w: o.w, h: h, pad: 3,
        shape: o.shape || 'card', variant: o.variant || 'plain', tint: tint,
        gfx: g, text: txt, icon: ico, state: 'normal', disabled: !!o.disabled,
        _baseFont: baseFont      // 字号自适应的基准（paintButton 里从它反算，不会逐次累积）
      };
      layer.add(ico ? [g, ico, txt] : [g, txt]);
      list.push(btn);
      this.paintButton(btn);
      return btn;
    },
    /** 按钮绘制：底板 / 语义色薄涂 / 细描边 / 内容居中（状态变化时调用） */
  paintButton: function (b) {
      if (!b || !b.gfx || !b.gfx.scene) return;
      var g = b.gfx, st = b.state, a = b.disabled ? 0.38 : 1;
      var x = b.x, y = b.y, h = b.h;
      var hover = st === 'hover', down = st === 'down';
      // 常驻胶囊被编辑器缩放过：字号 / 内边距 / 图标都得跟着缩放走，
      // 否则缩小后文字与图标是固定像素、会把按钮撑成又矮又宽的一条。
      // us === 1 时下面每个值都与原来自动定宽的结果完全一致。
      // ⚠️ 必须**连 fitScale 一起**算进去（窄屏的整行收口系数，见 layoutPillRow）：
      //    只缩底板不缩内容的话，下面 `if (b.w < need)` 会把 b.w 按原字号撑回去，
      //    收口等于没做 —— 行尾那颗照样越界。
      var us = ((b.userScale > 0) ? b.userScale : 1) * ((b.fitScale > 0) ? b.fitScale : 1);
      if (b.shape === 'pill' && b._baseFont) {
        var fs = Math.max(8, Math.round(b._baseFont * us));
        if (parseInt(b.text.style.fontSize, 10) !== fs) b.text.setFontSize(fs);
      }
      var r = b.shape === 'pill' ? h / 2 : Math.max(3, Math.min(6, Math.round(h * 0.12)));
      var padX = Math.max(Math.round(10 * us), Math.round(h * 0.5));
      var icoW = b.icon ? Math.max(8, Math.round(16 * us)) : 0;
      var gap = b.icon ? Math.max(4, Math.round(7 * us)) : 0;

      // 文字永不越界（用户反馈："祭坛房间内'献祭 4 生命 · 解除一条诅咒'几个字越界了"）
      // ------------------------------------------------------------
      // 原来只有 `shape === 'pill'` 的按钮会在文字变长时**自动加宽**；
      // 而画内面板里的按钮（uiButton → shape 'card'）宽度是布局算好的、不能自由伸缩，
      // 于是长文案直接冲出底板。
      // 这里的办法是反过来：**可用宽度不够就自动缩小字号**（下限 9px，再长也不溢出）。
      // 字号一律从 `_baseFont`（创建时的字号）反算，所以 paintButton 被反复调用
      // （悬停 / 按下 / 禁用各一次）也不会逐次累积缩小 —— 这是这类自适应的经典坑。
      var baseFs = b._baseFont || (parseInt(b.text.style.fontSize, 10) || 13);
      var availText = b.w - padX * 2 - icoW - gap;
      var wantFs = baseFs;
      if (b.shape !== 'pill' && availText > 8) {
        if (parseInt(b.text.style.fontSize, 10) !== baseFs) b.text.setFontSize(baseFs);   // 先归位再量
        if (b.text.width > availText) {
          wantFs = Math.max(9, Math.floor(baseFs * availText / Math.max(1, b.text.width)));
        }
      }
      if (parseInt(b.text.style.fontSize, 10) !== wantFs) b.text.setFontSize(wantFs);

      // 最后一层保底：字号已经压到下限（9px）仍放不下 → 截断加省略号。
      // 极端长文案（例如拼了一整句话的按钮）宁可少显示几个字，也**绝不冲出底板**。
      // 宽度恢复时会把完整文案还原（所以先与 b.label 比对，而不是记"截断过"）。
      if (b.shape !== 'pill' && b.label && availText > 8) {
        var full = String(b.label);
        if (b.text.text !== full) b.text.setText(full);
        var cut = full, guard = 0;
        while (cut.length > 3 && b.text.width > availText && guard++ < 40) {
          cut = cut.slice(0, -1);
          b.text.setText(cut + '…');
        }
      }

      var need = Math.round(b.text.width + padX * 2 + icoW + gap);
      // ⚠️ 被整行收口（fitScale < 1）时**不能**再自动加宽：那等于把收口原地撤销，
      //    行尾又会探出边界（实测每颗会悄悄长回 1~2px，4 颗就是 5px 以上）。
      //    此时宽度以布局给的为准 —— 字号已经按 us（含 fitScale）缩过，
      //    文字实际宽度与底板宽度本就该在同一条线上。
      var fitS = (b.fitScale > 0) ? b.fitScale : 1;
      if (b.w < need && b.shape === 'pill' && fitS >= 1) b.w = need;
      var w = b.w;
      var content = icoW + gap + b.text.width;
      var cx = x + Math.max(padX, Math.round((w - content) / 2));
      var lift = down ? 1 : (hover ? -1 : 0);
      var top = y - h / 2 + lift;
      // 编辑器设的透明度要乘进来（paintButton 会重设 text/icon 的 alpha，
      // 不乘的话文字会被顶回全不透明，只剩底板是淡的）
      var ua = (b.userAlpha == null) ? 1 : b.userAlpha;
      a *= ua;

      g.clear();
      var on = !!b.on;   // 当前生效（例如商店已打开）
      if (b.shape === 'pill') {
        // 战场之上的常驻控件：先铺暗底保证可读，再叠语义色
        g.fillStyle(UI.box, (hover ? 0.9 : down ? 0.94 : 0.78) * a);
        g.fillRoundedRect(x, top, w, h, r);
        g.fillStyle(b.tint, (b.variant === 'plain' ? 0.07
          : (down ? 0.3 : hover ? 0.2 : (on ? 0.22 : 0.12))) * a);
        g.fillRoundedRect(x, top, w, h, r);
        g.lineStyle(1, b.tint, (b.variant === 'plain' ? 0.18
          : (down ? 0.72 : hover ? 0.5 : (on ? 0.62 : 0.28))) * a);
        g.strokeRoundedRect(x + 0.5, top + 0.5, w - 1, h - 1, Math.max(1, r - 0.5));
      } else {
        // 面板之内的动作：白底微提 + 语义色薄涂
        g.fillStyle(0xffffff, (hover ? 0.09 : down ? 0.13 : 0.035) * a);
        g.fillRoundedRect(x, top, w, h, r);
        if (b.variant !== 'plain') {
          g.fillStyle(b.tint, (down ? 0.3 : hover ? 0.2 : 0.1) * a);
          g.fillRoundedRect(x, top, w, h, r);
        }
        g.lineStyle(1, b.variant === 'plain' ? 0xffffff : b.tint,
          (hover ? 0.34 : b.variant === 'plain' ? 0.07 : 0.2) * a);
        g.strokeRoundedRect(x + 0.5, top + 0.5, w - 1, h - 1, Math.max(1, r - 0.5));
      }
      if (b.icon) {
        // 图标纹理本来就是 16×16，所以 us=1 时这个 setDisplaySize 不会改变外观，
        // 但它保证了「缩小后再改回 100%」能把图标恢复原尺寸。
        b.icon.setDisplaySize(icoW, icoW);
        b.icon.setPosition(cx, y + lift).setAlpha(a);
        b.text.setPosition(cx + icoW + gap, y + lift).setAlpha(a);
      } else {
        b.text.setPosition(cx, y + lift).setAlpha(a);
      }
    },
  setButtonState: function (b, state) {
      if (!b || !b.gfx || !b.gfx.scene || b.state === state) return;
      b.state = state;
      this.paintButton(b);
    },
    /** 常驻胶囊的「当前生效」状态（如商店已打开），与悬停 / 按压状态正交 */
  setHudButtonOn: function (id, on) {
      var b = (this.hudButtons || []).filter(function (x) { return x.id === id; })[0];
      if (!b || !!b.on === !!on) return;
      b.on = !!on;
      this.paintButton(b);
    },
    /** 命中测试（与 handleUiClick 同一优先级，保证「点亮的就是会响应的」） */
  uiHitTest: function (p) {
      var pb = this.panelButtons || {};
      // 二次确认是严格模态：其余控件一律不响应
      if (this.confirmOpen) return this.hitBtnList(p, pb.confirm);
      // 常驻功能按钮在面板打开时已被收起，命中也要跳过（与 handleUiClick 一致）
      if (!this.panelOverlayOpen()) {
        // 遗物条与常驻按钮同一优先级判定（顺序与 handleUiClick 一致）
        if (this.relicHitTest(p)) return { relicStrip: true };
        var hb = this.hitBtnList(p, this.hudButtons);
        if (hb) return hb;
      }
      if (this.relicOpen) {
        if (this.relicView === 'stats') return this.hitBtnList(p, pb.relicStats);
        return this.hitBtnList(p, pb.relic);
      }
      if (this.shopOpen) return this.hitBtnList(p, pb.shop) || this.hitBtnList(p, this.shopItemRects);
      if (this.codexOpen) return this.hitBtnList(p, pb.codex) || this.hitCodexRow(p);
      if (this.deathOpen) return this.hitBtnList(p, pb.death);
      if (this.mapOpen) return this.hitBtnList(p, pb.map);
      // 技能胶囊画面上被面板盖住 → 命中排在面板之后，避免「看不见却点得到」
      var sb2 = this.hitBtnList(p, this.skillButtons);
      if (sb2) return sb2;
      return null;
    },
    /** 悬停状态（鼠标设备；触摸设备不产生悬停） */
  updateUiHover: function (p) {
      // 图鉴词条行：单独维护高亮（它不是胶囊按钮，没有 gfx 可复用）
      if (this.codexOpen) {
        var row = this.hitCodexRow(p);
        if (row !== this._hoverRow) {
          if (this._hoverRow) this.paintCodexRow(this._hoverRow, false);
          this._hoverRow = row;
          if (row) this.paintCodexRow(row, true);
        }
      } else if (this._hoverRow) {
        this.paintCodexRow(this._hoverRow, false);
        this._hoverRow = null;
      }
      var b = this.uiHitTest(p) || null;
      if (!b || b.relicStrip) {
        // 遗物条不是胶囊按钮（没有 gfx 可复用），悬停单独维护：
        // 17px 的图标在鼠标下必须给出可见反馈，否则玩家根本不知道它可点。
        this._hoverRelic(p);
      }
      if (b === this._hoverBtn) return;
      if (this._hoverBtn) this.setButtonState(this._hoverBtn, 'normal');
      this._hoverBtn = (b && b.gfx && b.gfx.scene) ? b : null;
      if (this._hoverBtn) this.setButtonState(this._hoverBtn, 'hover');
    },
    /** 遗物详情的悬停：图标放大 1.18 + 提亮；`+N` 那一格只提亮文字 */
  _hoverRelic: function (p) {
      var hit = this.relicStripWanted ? this.relicHitTest(p) : null;
      var idx = hit ? hit.i : -2;          // -1 = 尾部（+N / ▸属性）那一格
      if (idx === this._hoverRelicIdx) return;
      var prev = this._hoverRelicIdx;
      this._hoverRelicIdx = idx;
      var reset = (function (self) {
        return function (i) {
          if (i >= 0 && self.relicStripIcons && self.relicStripIcons[i]) {
            var im = self.relicStripIcons[i];
            var d = self._relicIconD || 17;
            im.setDisplaySize(d, d);
            im.setTint(0xffffff);
            im.setAlpha(1);
          }
        };
      })(this);
      reset(prev);
      if (idx >= 0 && this.relicStripIcons && this.relicStripIcons[idx]) {
        var img = this.relicStripIcons[idx];
        var d2 = this._relicIconD || 17;
        img.setDisplaySize(d2 * 1.18, d2 * 1.18);
        img.setTint(0xffffff);          // 保持原色，只靠尺寸表达（色环是信息，不能改色）
        img.setAlpha(1);
      }
    },
    /** 按压反馈：按下时轻微下沉，松手回到常态 */
  flashButtonDown: function (b) {
      if (!b || !b.gfx || !b.gfx.scene) return;
      var self = this;
      this.setButtonState(b, 'down');
      this.time.delayedCall(130, function () {
        self.setButtonState(b, b === self._hoverBtn ? 'hover' : 'normal');
      });
    },
    /** 面板动作按钮（面板内统一样式，保留旧签名以便各处调用） */
  uiButton: function (layer, list, action, label, x, y, w, h, primary) {
      return this.craftButton(layer, list, {
        action: action, label: label, x: x, y: y, w: w, h: h,
        shape: 'card', variant: primary ? 'primary' : 'plain'
      });
    },
    // ---------- 关卡（每个关卡 = 地图上的一个房间）----------

    /**
     * 顶部 HUD 的下沿（左侧那一列：属性面板 → 技能胶囊 → 常驻按钮行）
     * ------------------------------------------------------------
     * 短屏手机横屏（H≈360）时它能到 y≈157 —— 屏幕高度的 44%。
     * 而平台带的 y 由 max(groundY-350, H*0.14) 决定，360 上就是 50~154：
     * **整个平台带都落在 HUD 层里**，这就是「跳上台阶看不见自己、也看不见上面」
     * 的物理原因（桌面 H=720 时平台带在 274~514、HUD 只到 179，所以只有小屏中招）。
     */
  hudSafeTop: function () {
      var b = this._hudRowBottom;
      if (!b || !isFinite(b)) b = this.statPanelMetrics(this.scale.width).bottom + 30;
      return Math.round(b + 8);
    },
    /**
     * 右上角信息胶囊的底板（环境 / 诅咒共用同一套语言）
     * 圆角 + 1px 语义色描边 + 顶部内高光 + 左侧菱形标记；flash 让换内容时闪一下。
     */
  paintInfoBox: function (g, mk, pw, h, color, flash) {
      if (!g || !mk) return;
      g.clear();
      g.fillStyle(0x140f26, 0.62);
      g.fillRoundedRect(-pw, 0, pw, h, 12);
      g.fillStyle(0xffffff, 0.03);
      g.fillRoundedRect(-pw + 1, 1, pw - 2, Math.max(2, h * 0.2), 11);
      g.lineStyle(1, color, 0.20 + 0.55 * flash);
      g.strokeRoundedRect(-pw, 0, pw, h, 12);
      mk.clear();
      var mx = -pw + ENV.padX + 3, my = ENV.padY + 5;
      mk.fillStyle(color, 0.75 + 0.25 * flash);
      mk.beginPath();
      mk.moveTo(mx, my - 5); mk.lineTo(mx + 5, my); mk.lineTo(mx, my + 5); mk.lineTo(mx - 5, my);
      mk.closePath(); mk.fillPath();
    },
    /** 环境面板底板（紫色） */
  paintEnvPanelBg: function (h, flash) {
      this.paintInfoBox(this.envBg, this.envMark, this._envPanelW || ENV.panelW, h, 0xb8a8ff, flash);
      this._envBgFlash = flash;
    },
    /** 诅咒胶囊底板（红色） */
  paintCurseBg: function (h, flash) {
      this.paintInfoBox(this.curseBg, this.curseMark, this._envPanelW || ENV.panelW, h, 0xe86878, flash);
      this._curseBgFlash = flash;
    },
    /**
     * 右上角整列的排版：**诅咒 → 环境 → 腐化脉冲倒计时**，紧贴在「房间 · 已探索」下方
     * 两块都是同一套胶囊（菱形标记 + 小标签 + 内容），高度各自按内容现算，下面的依次让位。
     */
  layoutEnvHud: function (sizeW) {
      if (!this.envPanel || !this.cursePanel) return;
      var W = sizeW || this.scale.width;
      if (W < 40) return;
      var k = clamp(Math.min(W / 900, 1), 0.68, 1);
      var pw = Math.round(Math.min(ENV.panelW * Math.max(0.9, k), Math.max(180, W - 96)));
      this._envPanelW = pw;

      var padX = ENV.padX, padY = ENV.padY, textX = -pw + padX + 12;
      var wrapW = Math.max(80, pw - padX - 12 - padX);

      // ===== 环境面板内容行 =====
      var rowLab = padY + 1;              // 「本房间环境」+ 数值
      var rowName = rowLab + 15;          // 环境名（大字号）
      var rowEff = rowName + 23;          // 它在实时里实际是什么
      this.envLabel.setPosition(textX, rowLab);
      this.envName.setPosition(textX, rowName);
      this.envValueText.setPosition(-padX, rowLab + 1);
      this.envEffect.setPosition(textX, rowEff);
      this.envEffect.setWordWrapWidth(wrapW, true);
      var effH = this.envEffect.text ? this.envEffect.height : 0;
      var envH = rowEff + effH + padY - (effH ? 0 : 6);

      // ===== 诅咒胶囊：标签一行 + 名称列表若干行（先定宽再读高，换行会改 height）=====
      this.curseLabel.setPosition(textX, padY + 1);
      this.curseText.setPosition(textX, padY + 16);
      this.curseText.setWordWrapWidth(wrapW, true);
      var curseH = padY + 16 + this.curseText.height + padY - 4;

      // ===== 从「房间 · 已探索」下面开始往下堆 =====
      var top = ((this.roomText ? this.roomText.y : 86) + ENV.gapRoom);
      // 层主血条压在顶部中间（y≈100）：窄屏时这一列会钻到它底下，整体下移一行让开
      var bm = this.bossMeter;
      if (this.boss && this.boss.alive && bm && bm.w && (W - 24 - pw) < (bm.x + bm.w + 8) && top < ENV.bossClear) {
        top = ENV.bossClear;
      }
      // 窄屏：左右两列撞上时，整列下移到左侧 HUD 之下（下限由 layoutHudButtons 算出）
      if (this._envHudMinTop > top) top = this._envHudMinTop;

      var curseFlash = Math.max(0, Math.min(1, ((this.curseFlashUntil || 0) - this.time.now) / ENV.flash));
      this.cursePanel.setPosition(W - 24, top);
      this._cursePanelH = curseH;
      this._curseTop = top;
      this.paintCurseBg(curseH, curseFlash);

      // 环境面板紧跟在诅咒胶囊下方（诅咒隐藏时它就顶到第一位）
      var envTop = top + (this.cursePanel.visible ? curseH + ENV.gapCurse : 0);
      this.envPanel.setPosition(W - 24, envTop);
      this._envPanelH = envH;
      this._envPanelTop = envTop;
      var envFlash = Math.max(0, Math.min(1, ((this.envFlashUntil || 0) - this.time.now) / ENV.flash));
      this.paintEnvPanelBg(envH, envFlash);

      // 脉冲倒计时垫底
      if (this.pulseText) {
        var bottom = (this.envPanel.visible ? (envTop + envH) : envTop);
        this.pulseText.setPosition(W - 24, bottom + ENV.gapCurse);
      }
    },
    /** 换房间换到新环境：面板整体闪一下再落位（一次有节制的提示，不抢画面中心） */
  flashEnvPanel: function () {
      if (!this.envPanel) return;
      this.tweens.killTweensOf(this.envPanel);
      this.envPanel.setAlpha(0.3);
      this.tweens.add({ targets: this.envPanel, alpha: 1, duration: 260, ease: 'Cubic.easeOut' });
      sfx('env');
    },
    /** 诅咒胶囊 + 环境面板（HUD 右上角「房间 · 已探索」下方，诅咒在上、环境在下） */
  updateCurseHud: function () {
      if (!this.cursePanel || !this.envPanel) return;
      var hasEnv = !!this.worldEnv;
      var hasCurse = !!(this.curses && this.curses.length);

      // --- 环境面板 ---
      if (this.envPanel.visible !== hasEnv) this.envPanel.setVisible(hasEnv);
      if (hasEnv) {
        this.envName.setText(this.worldEnv.name);
        this.envValueText.setText(this.worldEnv.displayValue || '');
        var sum = this.envSummaryText();
        if (this.envEffect.text !== sum) this.envEffect.setText(sum);
        // 环境换了（换了房间）：闪一下，让「这次是什么」有机会被看见
        if (this._envShownName !== this.worldEnv.name) {
          var isChange = !!this._envShownName;
          this._envShownName = this.worldEnv.name;
          this.envFlashUntil = this.time.now + ENV.flash;
          if (isChange) this.flashEnvPanel();
        }
      } else {
        this._envShownName = null;
      }

      // --- 诅咒胶囊 ---
      if (this.cursePanel.visible !== hasCurse) this.cursePanel.setVisible(hasCurse);
      if (hasCurse) this.curseText.setText(this.curses.join(' · '));

      this.layoutEnvHud();
      this.layoutGainFeed();     // 3.0.2：脉冲倒计时被重排 → 字幕跟着走（保留自定义偏移）
      this.layoutMinimap();      // 3.1：小地图默认位在字幕与环境面板之下 —— 它俩高度变了就得重排
      this.updatePulseHud();
    },
    /** 脉冲倒计时（垫在最下面，最后 1.5 秒转红）+ 环境 / 诅咒胶囊高亮的逐帧衰减 */
  updatePulseHud: function () {
      // 高亮衰减：只在还亮着的时候重画，避免每帧刷 Graphics
      if ((this.envFlashUntil || 0) > 0) {
        var eLeft = ((this.envFlashUntil || 0) - this.time.now) / ENV.flash;
        var eFlash = eLeft > 1 ? 1 : (eLeft > 0 ? eLeft : 0);
        if (this.envPanel.visible && Math.abs((this._envBgFlash || 0) - eFlash) > 0.02) {
          this.paintEnvPanelBg(this._envPanelH || 30, eFlash);
        }
        if (eFlash <= 0) this.envFlashUntil = 0;
      }
      if ((this.curseFlashUntil || 0) > 0) {
        var cLeft = ((this.curseFlashUntil || 0) - this.time.now) / ENV.flash;
        var cFlash = cLeft > 1 ? 1 : (cLeft > 0 ? cLeft : 0);
        if (this.cursePanel.visible && Math.abs((this._curseBgFlash || 0) - cFlash) > 0.02) {
          this.paintCurseBg(this._cursePanelH || 40, cFlash);
        }
        if (cFlash <= 0) this.curseFlashUntil = 0;
      }
      if (!this.pulseText) return;
      var on = this.running && !this.heroDead && ((this.curses && this.curses.length) || this.worldEnv);
      if (this.pulseText.visible !== !!on) this.pulseText.setVisible(!!on);
      if (!on) return;
      var leftMs = Math.max(0, this.pulseAt - this.time.now);
      var urgent = leftMs <= this.pulseWarn();
      // 同时显示「当前节拍」：让「压力在变快」这件事被玩家看见（规划 §3.12）
      var iv = this.pulseInterval();
      var txt = '腐化脉冲 ' + (leftMs / 1000).toFixed(1) + 's · 节拍 ' + (iv / 1000).toFixed(1) + 's';
      if (this.pulseText.text !== txt) this.pulseText.setText(txt);
      this.pulseText.setColor(urgent ? UI.danger : UI.muted);
      this.pulseText.setAlpha(urgent ? (0.6 + 0.4 * Math.abs(Math.sin(this.time.now / 160))) : 1);
    },
    /** 狂怒条的实时重绘（条体 + 满怒呼吸） */
  paintFuryMeter: function () {
      if (!this.furyMeter) return;
      var now = this.time.now;
      var on = this.furyActive();
      var ratio = on ? (this.furyLeft() / FURY.duration) : (this.fury / FURY.max);
      this.setMeterValue(this.furyMeter, ratio);
      var full = !on && this.fury >= FURY.max;
      var tint = on ? 0xffe6a0 : (full ? 0xffd76a : 0xffffff);
      if (this.furyMeter.fill.tintTopLeft !== tint) this.furyMeter.fill.setTint(tint);
      // 满怒：条体呼吸；狂怒中：条体显示剩余时间
      var alpha = 1;
      if (full) alpha = 0.72 + 0.28 * Math.abs(Math.sin(now / 180));
      if (this.furyMeter.fill.alpha !== alpha) { try { this.furyMeter.fill.setAlpha(alpha); } catch (e) { /* 忽略 */ } }
      if (this.furyText) {
        var txt;
        if (on) txt = '狂怒 ' + (this.furyLeft() / 1000).toFixed(1) + 's';
        else if (full) txt = '狂怒就绪 · R';
        else txt = '狂怒 ' + Math.floor(this.fury) + '/' + FURY.max;
        if (this.furyText.text !== txt) this.furyText.setText(txt);
        var col = on ? UI.gold : (full ? UI.gold : UI.sub);
        this.furyText.setColor(col);
        if (this.furyTextPos) {
          // 条被缩放 / 被移走后，数字要跟着条的**实际**右边缘走（见 meterTextX）。
          // 与 refreshHud 里那次是同一个实现（placeFuryText），口径不会漂。
          this.placeFuryText();
        }
      }
      // 「R 狂怒」提示（满怒或进行中都显示，位置贴条尾）
      if (this.furyHint) {
        var show = this.running && !this.heroDead && (full || on);
        if (this.furyHint.visible !== show) this.furyHint.setVisible(show);
        if (show && this.furyHintPos) this.furyHint.setPosition(this.furyHintPos.x, this.furyHintPos.y);
      }
      if (this.isTouch && this.btnFury) {
        this.btnFury.setFillStyle(full ? 0xffd76a : (on ? 0xffb347 : 0x6a5a30), full ? 0.5 : (on ? 0.4 : 0.18));
      }
    },
    /** 重建连携点（数量随 LINK.max 变 —— 遗物抬上限时会走到这里） */
  buildLinkPips: function (cap) {
      if (this.linkPips) this.linkPips.forEach(function (p) { if (p) p.destroy(); });
      var arr = [];
      for (var i = 0; i < cap; i++) {
        var g = this.add.graphics().setDepth(1200).setVisible(false);
        g.fillStyle(0x8ae8ff, 1);
        g.beginPath();
        g.moveTo(0, -5); g.lineTo(5, 0); g.lineTo(0, 5); g.lineTo(-5, 0);
        g.closePath(); g.fillPath();
        arr.push(g);
      }
      this.linkPips = arr;
    },
    /** 头顶连携点：位置 + 明暗（每帧调用；0 点时整组隐藏，画面保持干净） */
  paintLinkMeter: function () {
      var cap = Math.max(1, LINK.max);
      if (!this.linkPips || this.linkPips.length !== cap) this.buildLinkPips(cap);
      var h = this.hero;
      if (!h) return;
      var n = this.link || 0;
      var show = this.running && !this.heroDead && n > 0;
      if (!show) {
        this.linkPips.forEach(function (p) { if (p && p.visible) p.setVisible(false); });
        return;
      }
      var gap = 13;
      var x0 = h.x - (cap - 1) * gap / 2;
      var y = h.y - 126;
      // 最新攒到的那一点在呼吸：眼睛能立刻跟上"刚刚又攒了一个"
      var pulse = 0.70 + 0.30 * Math.abs(Math.sin(this.time.now / 220));
      for (var i = 0; i < cap; i++) {
        var p = this.linkPips[i];
        if (!p) continue;
        if (i >= n) {
          // 未攒的点不显示 —— 平时画面里只有"已经拿到的"，不留一排空槽占视线
          if (p.visible) p.setVisible(false);
          continue;
        }
        if (!p.visible) p.setVisible(true);
        p.setPosition(x0 + i * gap, y);
        p.setAlpha(i === n - 1 ? pulse : 1);
        p.setScale(i === n - 1 ? 1.12 : 0.92);
      }
    },
    /**
     * 屏幕外的存活敌人 → 在对应的屏幕边缘画一个金色箭头
     * ------------------------------------------------------------
     * 关卡有两屏宽，怪还可能站在高台上。「剩余敌人 1」却怎么也找不到那一个，
     * 是这套 2D 试炼里最容易被当成 bug 的情况 —— 给个方向就不必满地图瞎找。
     */
  updateOffscreenEnemyMarkers: function () {
      if (!this.enemyMarkers) {
        this.enemyMarkers = this.add.graphics().setDepth(30).setScrollFactor(0);
      }
      var g = this.enemyMarkers;
      g.clear();
      if (!this.running || this.heroDead) return;
      var cam = this.cameras.main;
      var W = this.scale.width, H = this.scale.height;
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        var sx = e.sprite.x - cam.scrollX;
        var sy = e.sprite.y - cam.scrollY;
        var offX = (sx < -8) ? -1 : (sx > W + 8 ? 1 : 0);
        var offY = (sy < -8) ? -1 : (sy > H + 8 ? 1 : 0);
        if (!offX && !offY) return;
        var x, y, ax, ay;
        g.fillStyle(0xffd76a, 0.92);
        g.beginPath();
        if (offX) {
          // 这一关是横向的，优先指左右
          x = offX < 0 ? 16 : W - 16;
          y = clamp(sy, 56, H - 56);
          ax = (offX < 0) ? -9 : 9;
          g.moveTo(x + ax, y);
          g.lineTo(x - ax * 0.55, y - 11);
          g.lineTo(x - ax * 0.55, y + 11);
        } else {
          // 上下也指：敌人跑到很高处、或万一沉到地面以下时，玩家至少知道往下找
          y = offY < 0 ? 56 : H - 56;
          x = clamp(sx, 26, W - 26);
          ay = (offY < 0) ? -9 : 9;
          g.moveTo(x, y + ay);
          g.lineTo(x - 11, y - ay * 0.55);
          g.lineTo(x + 11, y - ay * 0.55);
        }
        g.closePath();
        g.fillPath();
        g.lineStyle(1, 0x04060f, 0.6);
        g.strokePath();
      });
    },
    // ---------- 特效 ----------
    /** 血条逐帧补间（数值同步在 refreshHud / setMeterValue） */
  updateMeters: function (dt, now) {
      if (this.heroMeter) this.updateMeter(this.heroMeter, dt, now);
      if (this.shieldMeter) this.updateMeter(this.shieldMeter, dt, now);
      if (this.bossMeter && this.boss) this.updateMeter(this.bossMeter, dt, now);
      if (this.targetMeter && this.targetPanel && this.targetPanel.visible) {
        this.updateMeter(this.targetMeter, dt, now);
      }
    },
    /**
     * 属性面板的行列参数（layoutStatPanel 与 layoutHudButtons 共用）
     * 抽出来是因为「英雄技能 / 常驻按钮」要接着属性面板往下排，
     * 必须按**当前宽度**算行数，不能读上一次布局留下的值（开局时宽度可能是 0）。
     */
  statPanelMetrics: function (sizeW) {
      var W = sizeW || this.scale.width;
      // 遗物条占着那一行时，属性面板整体下让 —— 两者不叠字。
      var rowH = RELIC_ROW_H;
      var top0 = this._relicStripVisible ? (RELIC_ROW_CY + rowH) : 106;
      // 「精简」与「极简」档：属性面板整块收起（数值没有消失，搬进了遗物详情
      // 卡片的「属性明细」页 —— 这也是手机横屏原来就有的行为，只是那时没有出口）。
      var dens = this.hudDensity || 'auto';
      if (dens === 'minimal' || dens === 'compact') {
        return { perRow: 4, step: 84, font: 12, rows: 0, top: top0, rowH: 18, bottom: top0 - 6 };
      }
      // 触摸设备 + 低高度横屏（手机横着拿）：这 8 个小格（攻/暴/闪/盾/棘/吸/连/斩）
      // 在整场战斗里一个数字都不会变，却是左侧 HUD 里最密的一块 —— 2 行 × 4 格。
      // 屏幕高度只有 ~360 时把它收起来：技能胶囊与功能按钮随之上移约 34px，
      // 把画面多让出来一条。
      // ⚠️ 原来这里写着"想核对数值随时切「文字界面」"—— 那个按钮在 v2.8 已随
      //    试炼关停一起删除，手机玩家因此**完全没有途径**核对这 8 个数值。
      //    现在这批数据搬进了属性明细页，入口是常驻按钮行里的「属性」胶囊
      //    （id = stats，与图鉴 / 设置同款），收起才不再是死路。
      if (this.isTouch && this.scale.height < 460) {
        return { perRow: 4, step: 84, font: 12, rows: 0, top: top0, rowH: 18, bottom: top0 - 6 };
      }
      var perRow = W >= 880 ? 8 : (W >= 560 ? 4 : 3);
      var count = (this.statItems && this.statItems.length) || 8;
      var rows = Math.max(1, Math.ceil(count / perRow));
      return {
        perRow: perRow,
        step: perRow === 8 ? 74 : 84,
        font: W >= 560 ? 12 : 11,
        rows: rows,
        top: top0,
        rowH: 18,
        bottom: top0 + (rows - 1) * 18 + 9   // 最后一行的下沿（含半个行高）
      };
    },
    /** 属性面板布局：窄屏折行并缩小字号，避免越界；紧凑模式下（手机横屏）整块收起 */
  layoutStatPanel: function (sizeW) {
      if (!this.statItems || !this.statItems.length) return;
      var m = this.statPanelMetrics(sizeW);
      // ⚠️ 必须缓存：refreshHud 每帧都会带动遗物条 → 遗物条又会调这里，
      //    而每个 statItem 的 setFontSize / setVisible 都会让 Phaser **重新栅格化**
      //    文字纹理（8 项 × 每帧）。不缓存就是每帧重建 8 张纹理，帧级掉血。
      var W = sizeW || this.scale.width;
      var sig = m.rows + '|' + m.top + '|' + m.perRow + '|' + m.font + '|' + W;
      if (this._statLayoutSig === sig) { this.hudStatBottom = m.bottom; this.hudBtnY = m.bottom + 14; return; }
      this._statLayoutSig = sig;
      var collapsed = m.rows === 0;
      this.statItems.forEach(function (it, i) {
        it.box.setVisible(!collapsed);
        it.text.setVisible(!collapsed);
        if (collapsed) return;
        var row = Math.floor(i / m.perRow);
        var col = i % m.perRow;
        var x = 24 + col * m.step;
        var y = m.top + row * m.rowH;
        it.box.setPosition(x, y);
        it.text.setPosition(x + 13, y);
        it.text.setFontSize(m.font);
      });
      // 属性面板 → 英雄技能 → 常驻按钮：三层依次往下排
      this.hudStatBottom = m.bottom;
      this.hudBtnY = m.bottom + 14;   // 兼容旧字段（常驻按钮行的基准）
    },
    /** 属性面板此刻是否收起（= 8 个属性格是否被档位 / 屏幕高度收掉） */
  _statCollapsedNow: function (sizeW) {
      var m = this.statPanelMetrics((sizeW && sizeW > 0) ? sizeW : this.scale.width);
      return m.rows === 0;
    },
    /** 属性面板里某个 key 的短标签（攻 / 暴 / 闪 …），flashGain 的数字滚动要用 */
  _statLabelOf: function (key) {
      if (!this.statItems) return '';
      for (var i = 0; i < this.statItems.length; i++) {
        if (this.statItems[i].key === key) return this.statItems[i].label;
      }
      return '';
    },
  refreshHud: function () {
      var h = this.hero;
      // 生命 / 护盾：数值同步（补间由 updateMeters 逐帧推进）
      this.setMeterValue(this.heroMeter, h.hp / h.maxHp);
      this.setMeterValue(this.shieldMeter, h.shield / Math.max(1, h.maxHp));
      this.hpText.setText(Math.max(0, Math.round(h.hp)) + ' / ' + h.maxHp);
      this.shieldText.setText(h.shield > 0 ? '盾 ' + Math.round(h.shield) : '');
      var hx = this.meterTextX(this.heroMeter, this._hpTextGap);
      if (hx == null) hx = 286;
      var hy = this._hpTextY != null ? this._hpTextY : 34;
      this.hpText.setPosition(hx, hy);
      this.shieldText.setPosition(hx + this.hpText.width + 8, hy);
      this.updateStaminaText();
      // 狂怒数值也在这个刷新点定一次位 —— 与生命 / 体力完全同步（第 10 条）。
      // 之前它只由 paintFuryMeter 负责，一旦某条路径只走了 refreshHud（条被重排、
      // 自定义布局生效、窗口尺寸变化），狂怒数字就会留在原地不跟条。
      this.placeFuryText();
      if (this._lastFloorShown !== this.floor) {
        this._lastFloorShown = this.floor;
        this.floorText.setText('第 ' + this.floor + ' 层');
        this.floorText.setScale(1.35);
        this.tweens.add({ targets: this.floorText, scale: 1, duration: 260, ease: 'Back.easeOut' });
      }
      this.pointText.setText('金币 ' + this.points);
      var alive = this.enemies.filter(function (e) { return e.alive; }).length;
      // 机制房复用这一行 HUD 显示目标进度（不新增 HUD 元素，施工清单 §1.3）
      if (this.collapse && this.roomObjective) {
        var co = this.roomObjective;
        this.enemyCountText.setText('魂晶 ' + co.got + '/' + co.need +
          (co.done ? ' · 已解封' : (alive > 0 ? ' · 敌人 ' + alive : '')));
      } else if (this.holdZone && this.roomObjective) {
        var hz = this.holdZone;
        if (TOGGLES.holdGate && !hz.started) {
          this.enemyCountText.setText('待启动 · 核心 ' + Math.round(this.coreRatio() * 100) + '%');
        } else {
          this.enemyCountText.setText('袭击 ' + Math.max(0, Math.ceil((hz.dur - hz.t) / 1000)) + 's · 核心 ' +
            Math.round(this.coreRatio() * 100) + '%' + (alive > 0 ? ' · 敌人 ' + alive : ''));
        }
      } else if (this.timedRoom && this.roomObjective) {
        // 2.9.4 B1：倒计时在屏幕中央独占一处，这里只保留敌人数量
        this.enemyCountText.setText('敌人 ' + alive);
      } else {
        this.enemyCountText.setText(alive > 0 ? '剩余敌人 ' + alive
          : (this.roomGoal && !this.roomGoal.done ? '开启房间目标后开放传送门' : '已清空 → 传送门（打开地图）'));
      }
      // 触摸设备没有键盘，[L] 这个快捷键提示只是噪音
      this.potionText.setText('药水 ×' + this.hero.potions + (this.isTouch ? '' : '   [L]'));

      // 属性面板（为 0 的项淡出，只突出当前生效的属性）
      var roomStr = this._roomStrength || 1;
      if (this.statItems) {
        this.statItems.forEach(function (it) {
          var v = h[it.key];
          v = (typeof v === 'number') ? Math.round(v) : 0;
          // 3.0 批2：力量药水生效时在「攻」后面挂 ×1.25 —— 不提示的话玩家不知道喝了
          var suffix = (it.key === 'attack' && roomStr > 1) ? (' ×' + roomStr) : it.suffix;
          it.text.setText(it.label + ' ' + v + suffix);
          var show = it.always || v > 0;
          it.text.setAlpha(show ? 1 : 0.26);
          it.box.setAlpha(show ? 1 : 0.22);
        });
      }

      // 当前房间信息
      // 塌陷房也走同一条路径（「房间:普通房间 · 塌陷」），和守点 / 限时写法一致。
      // 原来塌陷单独分支写成「房间:塌陷回廊」—— 那是样板房 / 预览页的名字，
      // 泄漏进了正式局，同一个机制体系出现了两种写法。预览页保留样板房名。
      if (this.roomText) {
        if (this.collapse && this.previewMode) {
          this.roomText.setText('房间:塌陷回廊 · 样板房');
        } else {
          var rt = this.roomNode ? (ROOM_TYPES[this.roomNode.type] || ROOM_TYPES.enemy) : null;
          var progress = '';
          if (this.floorMap) {
            var total = this.floorMap.nodes.length;
            var seen = this.floorMap.nodes.filter(function (n) { return n.visited; }).length;
            progress = ' · 已探索 ' + seen + '/' + total;
          }
          var mechName = this._roomMechanic ? (MECHANIC.names[this._roomMechanic] || '') : '';
          var roomLabel = mechName ? (mechName + '房') : (rt ? rt.name : '');
          this.roomText.setText(rt ? ('房间:' + roomLabel + progress) : '');
        }
      }

      if (this.boss && this.boss.alive) {
        this.setMeterValue(this.bossMeter, this.boss.hp / this.boss.maxHp);
        this.bossText.setText('生命 ' + Math.max(0, Math.round(this.boss.hp)) + ' / ' + this.boss.maxHp);
      }

      // 遗物条：遗物增减 / 密度设置变化 / 属性面板收起状态变化都要在这里同步。
      // refreshRelicStrip 自带「状态没变就早退」的守卫，每帧调用的代价只有一次比较。
      this.refreshRelicStrip();
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.HUD = {
    HUD_BTN_LABELS: HUD_BTN_LABELS,
    DIFF_CN: DIFF_CN,
    RELIC_ROW_CY: RELIC_ROW_CY,
    RELIC_ROW_H: RELIC_ROW_H,
    MINIMAP_TIER_COLOR: MINIMAP_TIER_COLOR,
    MINIMAP_GOAL_COLOR: MINIMAP_GOAL_COLOR,
    FONT: FONT,
    UI: UI,
    _rectA: _rectA,
    _rectB: _rectB,
    pathRoundRect: pathRoundRect,
    barTexture: barTexture,
    trackTexture: trackTexture,
    glowTexture: glowTexture,
    installFontDefault: installFontDefault,
    方法集: 方法集
  };
  for (var __k in P["HUD"]) {
    if (Object.prototype.hasOwnProperty.call(P["HUD"], __k)) P._符号表[__k] = P["HUD"][__k];
  }
  P._模块.push("HUD");
  P._接线.push(function (表) {
    CRYSTAL_KINDS = 表.CRYSTAL_KINDS;
    ENV = 表.ENV;
    FURY = 表.FURY;
    GAINFEED = 表.GAINFEED;
    LINK = 表.LINK;
    MECHANIC = 表.MECHANIC;
    ROOM_TYPES = 表.ROOM_TYPES;
    TOGGLES = 表.TOGGLES;
    clamp = 表.clamp;
    deviceDpr = 表.deviceDpr;
    sfx = 表.sfx;
    sharpenScaledText = 表.sharpenScaledText;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
