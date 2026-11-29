/**
 * 角色形象（Character art）
 * ============================================================
 * 试炼 2D 里所有会动的角色的专属形象：9 位英雄 + 10 种怪物。
 * 全部由代码绘制，无外部素材；网格与试炼2D.js 一致（CELL = 64，脚底 y = 60）。
 *
 * 设计原则（沿用既有的像素世界，不做风格替换）
 *   · 剪影优先 —— 64px 高、快速移动时唯一能瞬间读懂的是轮廓：
 *     体型高低胖瘦 → build；头饰外轮廓 → head；武器轮廓 → weapon / offhand
 *   · 配色即身份 —— 每个角色的主色与其技能特效、HUD 语义色同源
 *     （紫=奥术 / 绿=游侠 / 青=守护与贤者 / 金=神圣与精英 / 玫红=深渊爪牙 / 血红=层主）
 *   · 一套部件库拼出 19 个角色：head / weapon / offhand / legs / extras，
 *     共享代码却互不相似；新增角色只需加一行参数
 *   · 远程攻击沿用同一套做法：弹药（箭 / 奥术弹 / 灵能波 / 长矛）也由代码画出，
 *     颜色取自施放者的 acc —— 谁射出来的，一眼可辨
 *
 * 对外接口（window.角色形象）
 *   LOOKS                     全部角色参数表
 *   RANGED                    远程英雄的弹药定义（kind 外观 + name 招式名 + color 取色）
 *   MOB_SHOTS                 怪物的远程弹药定义（骷髅骑兵掷矛等）
 *   ensureHeroTexture(scene, heroId)        英雄精灵表（14 帧）
 *   ensureMobTexture(scene, mobKey, mirrorOf) 怪物精灵表（7 帧；镜像怪传玩家英雄 id 即照玩家造型）
 *   ensureShotTexture(scene, kind, color)   弹药精灵表（按外观 + 颜色缓存）
 *   heroAnimKeys / mobAnimKeys              动画 key 命名
 *   shotAnimKey(kind, color)                弹药动画 key
 *   canvasGraphics(ctx)                     给预览页用的 Canvas2D 兼容层
 */
(function (global) {
  'use strict';

  var CELL = 64;

  /* ============================================================
     动作表（3.1 · 单一来源）
     ------------------------------------------------------------
     帧数原来散落在三处（本模块的姿态 switch、战斗引擎的帧数组、素材预览页的写死标签），
     加一帧就要三处同步 —— 漏一处的结果是「动画播到不存在的帧 / 动作串到别的姿态 /
     预览页标签与实际帧对不上」。
     现在只有这几张表：总帧数、每个动作的帧数组、帧率、预览页标签全从它导出。
     三条规则：
       ① 新帧只在动作的**末尾**追加（动作区间整体后移），中间插帧会把后面所有姿态挪位；
       ② 帧率与帧数同表 —— 加帧必须同时校准帧率（总时长不变），不然动作会变慢；
       ③ 姿态函数只认 (动作, 相位)，不再认裸帧号。
     3.1 定档：英雄 21 帧 / 怪物 14 帧（方案 D6）。
     ============================================================ */
  var HERO_ACTIONS = [
    { key: 'idle',   name: '待机', fps: 4,  labels: ['待机', '呼吸', '回弹'] },
    { key: 'run',    name: '跑',   fps: 18, labels: ['跑1', '跑2', '跑3', '跑4', '跑5', '跑6'] },
    { key: 'jump',   name: '起跳', fps: 6,  labels: ['起跳'] },
    { key: 'fall',   name: '下落', fps: 6,  labels: ['下落'] },
    { key: 'attack', name: '挥砍', fps: 20, labels: ['起手', '蓄势', '挥出', '收招'] },
    { key: 'hurt',   name: '受击', fps: 16, labels: ['受击1', '受击2'] },
    { key: 'dead',   name: '倒地', fps: 6,  labels: ['倒地'] },
    { key: 'roll',   name: '翻滚', fps: 20, labels: ['翻滚1', '翻滚2'] },
    { key: 'guard',  name: '举盾', fps: 4,  labels: ['举盾'] }
  ];
  var MOB_ACTIONS = [
    { key: 'walk',   name: '走',   fps: 12, labels: ['走1', '走2', '走3', '走4'] },
    { key: 'attack', name: '攻击', fps: 20, labels: ['起手1', '起手2', '扑击1', '扑击2'] },
    { key: 'hurt',   name: '受击', fps: 20, labels: ['受击1', '受击2'] },
    { key: 'dead',   name: '死亡', fps: 12, labels: ['死亡1', '死亡2', '死亡3', '死亡4'] }
  ];

  /** 动作表 → 导出的帧表（总帧数 / 帧数组 / 帧率 / 区间 / 标签） */
  function buildActionTable(list) {
    var t = { total: 0, frames: {}, fps: {}, range: {}, name: {}, labels: [] };
    for (var i = 0; i < list.length; i++) {
      var a = list[i], start = t.total, arr = [];
      for (var k = 0; k < a.labels.length; k++) { arr.push(start + k); t.labels.push(a.labels[k]); }
      t.frames[a.key] = arr;
      t.fps[a.key] = a.fps;
      t.name[a.key] = a.name;
      t.range[a.key] = { start: start, count: a.labels.length, end: start + a.labels.length - 1 };
      t.total += a.labels.length;
    }
    return t;
  }
  var ACTION_TABLE = { hero: buildActionTable(HERO_ACTIONS), mob: buildActionTable(MOB_ACTIONS) };
  var HERO_FRAMES = ACTION_TABLE.hero.total;   // 21
  var MOB_FRAMES = ACTION_TABLE.mob.total;     // 14

  function tableOf(kind) { return ACTION_TABLE[kind === 'hero' ? 'hero' : 'mob']; }
  function actionListOf(kind) { return kind === 'hero' ? HERO_ACTIONS : MOB_ACTIONS; }

  /** 帧号 → { action, phase }（姿态 switch 只认这个） */
  function actionAt(kind, f) {
    var t = tableOf(kind), list = actionListOf(kind);
    for (var i = 0; i < list.length; i++) {
      var r = t.range[list[i].key];
      if (f >= r.start && f <= r.end) return { action: list[i].key, phase: f - r.start };
    }
    var last = list[list.length - 1].key;
    return { action: last, phase: Math.max(0, t.range[last].count - 1) };
  }

  // ============================================================
  //  绘制小工具（只使用 Phaser Graphics 与兼容层共有的方法）
  // ============================================================
  function rect(g, c, a, x, y, w, h) { g.fillStyle(c, a); g.fillRect(x, y, w, h); }
  function rrect(g, c, a, x, y, w, h, r) { g.fillStyle(c, a); g.fillRoundedRect(x, y, w, h, r); }
  function circ(g, c, a, x, y, r) { g.fillStyle(c, a); g.fillCircle(x, y, r); }
  function tri(g, c, a, x1, y1, x2, y2, x3, y3) { g.fillStyle(c, a); g.fillTriangle(x1, y1, x2, y2, x3, y3); }
  function ell(g, c, a, x, y, w, h) { g.fillStyle(c, a); g.fillEllipse(x, y, w, h); }
  function seg(g, w, c, a, x1, y1, x2, y2) {
    g.lineStyle(w, c, a); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.strokePath();
  }
  function srect(g, w, c, a, x, y, ww, h, r) {
    g.lineStyle(w, c, a); g.strokeRoundedRect(x, y, ww, h, r);
  }
  function box(g, c, a, x, y, w, h, r) {   // 主体块 + 顶部高光（所有角色共用的立体感来源）
    rrect(g, c, a, x, y, w, h, r);
    rrect(g, 0xffffff, 0.12 * a, x + 1, y + 1, w - 2, Math.max(1, h * 0.22), Math.max(1, r - 1));
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function dk(c, f) {   // 颜色加深（部件阴影用）
    var r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255;
    r = Math.round(r * f); gg = Math.round(gg * f); b = Math.round(b * f);
    return (r << 16) | (gg << 8) | b;
  }
  function lt(c, f) {
    var r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255;
    r = Math.min(255, Math.round(r + (255 - r) * f));
    gg = Math.min(255, Math.round(gg + (255 - gg) * f));
    b = Math.min(255, Math.round(b + (255 - b) * f));
    return (r << 16) | (gg << 8) | b;
  }

  // ============================================================
  //  角色参数表
  //  build:  bw 躯干宽 · bh 躯干高 · headR 头半径 · hip 胯部 y · shoulder 肩宽加成
  //  head:   头饰类型（决定剪影上半部）
  //  weapon / offhand: 武器与副手（决定剪影两侧）
  //  legs:   legs 双腿 · robe 长袍 · wisp 黑雾下摆 · lava 熔岩底座 · beast 四足 · bones 骨腿
  //  extras: cape 披风 · plume 顶羽 · quiver 箭袋 · orb 宝珠 · scroll 卷轴 · halo 光环
  //          aura 暗影光晕 · cracks 裂缝发光 · spines 背刺 · tails 影尾 · ribs 肋骨
  //          tatter 破布 · fur 毛皮 · scars 战痕 · outline 紫色描边（镜像怪）
  // ============================================================
  var LOOKS = {

    // ---------------- 英雄（9 位）----------------
    warrior: {
      kind: 'hero', className: '战士 · 重甲长剑',
      build: { bw: 20, bh: 26, headR: 9, hip: 44, shoulder: 5 },
      colors: { main: 0x5a9ce8, sub: 0x2f5f92, acc: 0xffe08a, skin: 0xf2cba3, dark: 0x121e34, cape: 0xa8304f },
      head: 'helm', weapon: 'sword', offhand: 'roundShield', legs: 'legs',
      extras: ['cape'],
      torso: 'plate', pauldron: 'layered', rim: 0xffe9b8
    },
    guardian: {
      kind: 'hero', className: '守护者 · 塔盾壁垒',
      build: { bw: 22, bh: 26, headR: 9, hip: 44, shoulder: 6 },
      colors: { main: 0xc09a52, sub: 0x6d5228, acc: 0x5fd0e0, skin: 0xdcb58c, dark: 0x1e1509, cape: 0x5e3c1e },
      head: 'greathelm', weapon: null, offhand: 'towerShield', legs: 'legs',
      extras: ['plume'],
      torso: 'hulk', pauldron: 'layered', rim: 0xffd9a0
    },
    paladin: {
      kind: 'hero', className: '圣骑士 · 圣光剑',
      build: { bw: 19, bh: 27, headR: 9, hip: 44, shoulder: 4 },
      colors: { main: 0xe4dcc0, sub: 0x8a6c2c, acc: 0xffe08a, skin: 0xf2cba3, dark: 0x413211, cape: 0x9a8760 },
      head: 'wingHelm', weapon: 'glowSword', offhand: null, legs: 'legs',
      extras: ['cape', 'halo'],
      torso: 'plate', pauldron: 'round', rim: 0xfff6d8
    },
    ranger: {
      kind: 'hero', className: '游侠 · 长弓',
      build: { bw: 16, bh: 26, headR: 8, hip: 45, shoulder: 3 },
      colors: { main: 0x418752, sub: 0x1d4a29, acc: 0xa8ecc8, skin: 0xedc7a6, dark: 0x0d2010, cape: 0x73603c },
      head: 'featherCap', weapon: 'bow', offhand: null, legs: 'legs',
      extras: ['quiver', 'cloakShort'],
      torso: 'lean', pauldron: 'round', rim: 0xa8e8c0
    },
    rogue: {
      kind: 'hero', className: '刺客 · 双匕',
      build: { bw: 15, bh: 26, headR: 8, hip: 45, shoulder: 2 },
      colors: { main: 0x54416f, sub: 0x231a37, acc: 0xff77b8, skin: 0xe4b795, dark: 0x0d0817, cape: 0x33264e },
      head: 'hood', weapon: 'dagger', offhand: 'dagger', legs: 'legs',
      extras: ['scarf'],
      torso: 'lean', pauldron: 'round', rim: 0xffaad0
    },
    shadow: {
      kind: 'hero', className: '暗影 · 长镰',
      build: { bw: 17, bh: 27, headR: 8, hip: 45, shoulder: 3 },
      colors: { main: 0x231b30, sub: 0x0f0b18, acc: 0xd0a6ff, skin: 0x32263f, dark: 0x05040a, cape: 0x2b1f42 },
      head: 'facelessHood', weapon: 'scythe', offhand: null, legs: 'wisp',
      extras: ['aura', 'tails'],
      torso: 'robe', pauldron: 'spike', rim: 0xe0c8ff
    },
    mage: {
      kind: 'hero', className: '法师 · 尖帽法杖',
      build: { bw: 17, bh: 27, headR: 9, hip: 44, shoulder: 3 },
      colors: { main: 0x6644a8, sub: 0x2e1f5a, acc: 0xd0a8ff, skin: 0xedcba9, dark: 0x110b24, cape: 0x3f2d75 },
      head: 'pointedHat', weapon: 'staff', offhand: null, legs: 'robe',
      extras: ['orb', 'runeTrim'],
      torso: 'robe', pauldron: 'round', rim: 0xd8b8ff
    },
    sage: {
      kind: 'hero', className: '贤者 · 水晶卷轴',
      build: { bw: 16, bh: 27, headR: 9, hip: 44, shoulder: 3 },
      colors: { main: 0x4296a8, sub: 0x1c4a58, acc: 0x6fe0ee, skin: 0xf5d5b6, dark: 0x0a2028, cape: 0x2d7385 },
      head: 'sageCap', weapon: 'staff', offhand: null, legs: 'robe',
      extras: ['scroll', 'orb'],
      torso: 'robe', pauldron: 'round', rim: 0xb8f0ff
    },
    berserker: {
      kind: 'hero', className: '狂战士 · 双斧',
      build: { bw: 23, bh: 26, headR: 9, hip: 43, shoulder: 7 },
      colors: { main: 0xc04330, sub: 0x6e1b15, acc: 0xffa864, skin: 0xe5ad84, dark: 0x21090a, cape: 0x73401f, hair: 0xe0a848 },
      head: 'bare', weapon: 'axe', offhand: 'axe', legs: 'legs',
      extras: ['fur', 'scars'],
      torso: 'hulk', pauldron: 'spike', rim: 0xffc9a0
    },

    // ---------------- 怪物（10 种）----------------
    claw: {
      kind: 'mob', className: '黑暗爪牙 · 兽形',
      build: { bw: 20, bh: 22, headR: 9, hip: 46, shoulder: 4 },
      colors: { main: 0x9a3064, sub: 0x4e1033, acc: 0xe2589c, eye: 0xffd76a, dark: 0x230818 },
      head: 'beast', weapon: 'claws', offhand: null, legs: 'beast',
      extras: ['spines'],
      torso: 'beast', pauldron: 'spike', rim: 0xff8ac0
    },
    skeleton: {
      kind: 'mob', className: '骷髅骑兵 · 长矛',
      build: { bw: 14, bh: 27, headR: 8, hip: 45, shoulder: 2 },
      colors: { main: 0xa8a8b8, sub: 0x6e6e80, acc: 0xe8e8f8, eye: 0xff7a58, dark: 0x2e2e3a },
      head: 'skull', weapon: 'spear', offhand: null, legs: 'bones',
      extras: ['ribs'],
      torso: 'lean', pauldron: 'round', rim: 0xe0e0f0,
      animRate: 1.5     // 动作最多：近战突刺 + 中远距离掷矛
    },
    zombie: {
      kind: 'mob', className: '死尸 · 蹒跚',
      build: { bw: 20, bh: 26, headR: 9, hip: 44, shoulder: 3 },
      colors: { main: 0x568a50, sub: 0x2c4c2b, acc: 0x8cbe78, skin: 0x86a876, eye: 0xffe08a, dark: 0x131f11 },
      head: 'rot', weapon: 'arm', offhand: null, legs: 'legs',
      extras: ['tatter'],
      torso: 'lean', pauldron: 'none', rim: 0xa8c890
    },
    magma: {
      kind: 'mob', className: '岩浆行者 · 熔岩巨块',
      build: { bw: 25, bh: 25, headR: 9, hip: 50, shoulder: 6 },
      colors: { main: 0x462013, sub: 0x1c0d09, acc: 0xff8a34, glow: 0xffcc6a, eye: 0xffe89a, dark: 0x0f0504 },
      head: 'molten', weapon: 'fist', offhand: 'fist', legs: 'lava',
      extras: ['cracks'],
      torso: 'hulk', pauldron: 'spike', rim: 0xffb070,
      animRate: 1.4     // 两套动作：近身挥拳 + 助跑冲锋
    },
    shade: {
      kind: 'mob', className: '影（附身）· 飘浮',
      build: { bw: 18, bh: 27, headR: 9, hip: 46, shoulder: 3 },
      colors: { main: 0x32325a, sub: 0x15152c, acc: 0x8a78e8, eye: 0xe4dcff, dark: 0x08080f },
      head: 'wisp', weapon: null, offhand: null, legs: 'wisp',
      extras: ['tails', 'aura'],
      torso: 'robe', pauldron: 'none', rim: 0xb0a0ff
    },
    mimic: {
      kind: 'mob', className: '镜像怪 · 照玩家造型',
      build: null,   // 运行时取玩家英雄的体型
      colors: { main: 0x7642c0, sub: 0x3a1a6a, acc: 0xdcbcff, eye: 0xff7ac0, dark: 0x160826 },
      head: 'mirror', weapon: 'mirror', offhand: 'mirror', legs: 'legs',
      extras: ['outline', 'aura'],
      torso: 'plate', pauldron: 'layered', rim: 0xe0c0ff,
      animRate: 1.5     // 动作跟着玩家走：玩家近战它就近战，玩家远程它就远程
    },
    guard: {
      kind: 'mob', className: '精英守卫 · 重戟大盾',
      build: { bw: 22, bh: 26, headR: 10, hip: 44, shoulder: 7 },
      colors: { main: 0xe0ae32, sub: 0x8f6412, acc: 0xfff2c8, eye: 0xff9a58, dark: 0x22180a, cape: 0x3d3d4a },
      head: 'greathelm', weapon: 'halberd', offhand: 'towerShield', legs: 'legs',
      extras: ['plume', 'cape'],
      torso: 'hulk', pauldron: 'layered', rim: 0xffe9b0,
      animRate: 1.4     // 两套动作：重戟横扫 + 举盾冲锋
    },
    necro: {
      kind: 'mob', className: '死灵法师 · 骨面兜帽',
      build: { bw: 16, bh: 28, headR: 9, hip: 46, shoulder: 3 },
      colors: { main: 0x6842a0, sub: 0x2f1a4e, acc: 0xaef0cc, eye: 0xaef0cc, dark: 0x120822 },
      head: 'necroMask', weapon: 'staff', offhand: null, legs: 'wisp',
      extras: ['orb', 'ghostOrbs'],
      torso: 'robe', pauldron: 'round', rim: 0xc8ffe0
    },
    lord: {
      kind: 'mob', className: '层主 · 双角巨剑',
      build: { bw: 25, bh: 26, headR: 11, hip: 46, shoulder: 8 },
      colors: { main: 0xc41e32, sub: 0x6e0d16, acc: 0xff6a56, eye: 0xffd76a, dark: 0x220308, cape: 0x520610 },
      head: 'hornedCrown', weapon: 'greatsword', offhand: null, legs: 'legs',
      extras: ['cape', 'horns'],
      torso: 'hulk', pauldron: 'spike', rim: 0xff9a8a,
      animRate: 1.35    // 两套动作：巨剑挥砍 + 跳跃砸地
    },
    shadowking: {
      kind: 'mob', className: '影之皇 · 鹿角长镰',
      build: { bw: 26, bh: 26, headR: 11, hip: 46, shoulder: 8 },
      colors: { main: 0x4a0f36, sub: 0x1c0516, acc: 0xe8c8ff, eye: 0xe8c8ff, dark: 0x0a0208, cape: 0x2a0620 },
      head: 'crownAntlers', weapon: 'scythe', offhand: null, legs: 'wisp',
      extras: ['cape', 'aura', 'halo'],
      torso: 'robe', pauldron: 'spike', rim: 0xf0dcff,
      animRate: 1.35    // 两套动作：长镰横扫 + 跳跃砸地
    },

    // ---------------- 机制型敌人（B 项：每一只都要求玩家动用工具箱里的某一件）----------------
    // 设计约束：**不新增任何绘制部件**，只用上面已有的部件族重新配色组合。
    // 依据是 README 的那条约定「剪影优先 + 配色即身份」——
    // 轮廓负责"这是什么类型"，配色负责"具体是哪一只"，所以复用剪影不会认错人，
    // 而三只的语义色都刻意与既有敌人拉开（铁青 / 蛛丝绿 / 血祭红）。
    bulwark: {
      kind: 'mob', className: '铁壁兵 · 圆盾横列（正面免疫）',
      build: { bw: 22, bh: 26, headR: 9, hip: 44, shoulder: 7 },
      // 铁青冷钢。**杂兵用圆盾，精英用塔盾** —— 这一条是实测逼出来的：
      // 原本给它的部件组合（greathelm + towerShield + halberd + plume）与精英守卫
      // 墨迹宽度完全一样（61px 对 61px @同一坐标），而只换武器/去掉顶羽**毫无变化**，
      // 因为这一族的轮廓是被塔盾整体支配的。所以真正的区分点只能是盾本身，
      // 而"大盾=精英、小盾=杂兵"也比单纯换色更符合直觉。
      colors: { main: 0x56809e, sub: 0x2a4358, acc: 0xa8d4f0, eye: 0xffd76a, dark: 0x10202e },
      head: 'helm', weapon: 'spear', offhand: 'roundShield', legs: 'legs',
      extras: [],
      torso: 'hulk', pauldron: 'layered', rim: 0xb8d8f0
    },
    weaver: {
      kind: 'mob', className: '织网者 · 四足吐丝（织网减速）',
      build: { bw: 16, bh: 26, headR: 8, hip: 45, shoulder: 3 },
      // 蛛丝绿：四足剪影（beast）在怪物里只有黑暗爪牙用过，
      // 而它无武器、拖着破布与尾丝 —— 轮廓独一无二
      colors: { main: 0x3e6b56, sub: 0x1d3a2c, acc: 0xa8f0c8, eye: 0xd8ffc8, dark: 0x0b1a12 },
      head: 'spider', weapon: null, offhand: null, legs: 'beast',
      extras: ['tatter', 'tails'],
      torso: 'lean', pauldron: 'round', rim: 0xa8f0c0,
      rig: 'spider',    // 3.1.1：四条腿的兽用 `claw` 那套，织网者改成八足的蛛形（剪影独一无二）
      animRate: 1.4
    },
    sacrificer: {
      kind: 'mob', className: '献祭者 · 血祭祭司（给同伴套盾）',
      build: { bw: 17, bh: 27, headR: 9, hip: 44, shoulder: 3 },
      // 血祭红。**无面兜帽 + 不持武器**（纯施法者）—— 与"骨面 + 骨杖"的死灵法师分开：
      // 实测两者原本墨迹宽度同为 53px（部件组合整个撞车），改完两侧轮廓与头部都不同。
      colors: { main: 0x8a2030, sub: 0x420f18, acc: 0xffb0c0, eye: 0xffd76a, dark: 0x1c0508 },
      head: 'facelessHood', weapon: null, offhand: null, legs: 'robe',
      extras: ['orb', 'ghostOrbs', 'aura'],
      torso: 'robe', pauldron: 'round', rim: 0xffb0c0
    }
  };

  // ============================================================
  //  远程英雄（普攻是远程攻击，不再是挥砍）
  //  外观 kind 挂在形象上（姿势与武器绘制要用），招式名与数值留在 试炼2D.js
  //  chains = 远程连招的四招名字：触发时机与近战完全一样（完美格挡 / 翻滚后 / 落地后 / 第 3 下），
  //  但弓不可能「横扫」、法杖也不需要「突进」，所以按武器各叫各的名字；
  //  倍率、穿透、溅射等数值在 试炼2D.js 的 RANGED_CHAIN —— 和 RANGED_ATTACK 同样的分工。
  // ============================================================
  var RANGED = {
    ranger: {
      kind: 'arrow', name: '疾风箭', note: '最快 · 可穿两个',
      chains: { counter: '反击箭', roll: '连珠箭', land: '踏地箭', triple: '三连射' }
    },
    mage: {
      kind: 'orb', name: '奥术弹', note: '追踪 · 命中溅射',
      chains: { counter: '反击奥术', roll: '奥术连发', land: '奥术塌缩', triple: '三重奥术' }
    },
    sage: {
      kind: 'wave', name: '灵能波', note: '慢 · 穿透全场',
      chains: { counter: '灵能反击', roll: '灵波连击', land: '灵能塌陷', triple: '三重灵波' }
    }
  };
  /** 怪物的远程弹药（骷髅骑兵概率掷矛；镜像怪照玩家英雄的弹药） */
  var MOB_SHOTS = {
    skeleton: { kind: 'spear', name: '掷矛', color: 0xd8d8e8 }
  };
  Object.keys(RANGED).forEach(function (id) {
    if (LOOKS[id]) LOOKS[id].ranged = RANGED[id].kind;
  });

  // ============================================================
  //  姿势（帧 → 各部件偏移）
  // ============================================================
  /** 少量字段覆盖（姿态表用） */
  function mergePose(p, o) { if (o) for (var k in o) p[k] = o[k]; return p; }

  /**
   * 英雄姿态：(动作, 相位) → 各部件偏移
   * phase 是该动作内的**第几帧**（0 起）。新增帧只需在这里加一个相位分支，
   * 帧号由动作表自动推导 —— 这就是 3.1 把"错位"变成"不可能"的地方。
   */
  function heroPose(action, phase, look) {
    var rk = look && look.ranged;   // 远程英雄：攻击帧是「张弓 / 举杖」而不是挥砍
    var p = { dy: 0, lean: 0, legOff: 0, crouch: 0, arm: 0, wp: 0, air: 0, alpha: 1, dead: false, roll: false, aim: 0, guard: false };
    if (action === 'idle') {
      // 三段呼吸：静 → 沉 → 回弹（3.1 补的是第三帧）
      if (phase === 1) { p.dy = 1; p.crouch = 1; p.arm = 1; }
      else if (phase === 2) { p.dy = -1; p.arm = -1; }
    } else if (action === 'run') {
      // 六帧一个循环：左脚蹬地 → 腾空 → 触地 → 右脚蹬地 → 腾空 → 触地
      var RUN = [
        { lean: 1, legOff: -6, crouch: 1, arm: 3 },
        { dy: -1, lean: 1, legOff: -3, arm: 2 },
        { lean: 1, legOff: 0, crouch: 1, arm: 1 },
        { lean: 1, legOff: 6, crouch: 1, arm: -3 },
        { dy: -1, lean: 1, legOff: 3, arm: -2 },
        { lean: 1, legOff: 0, crouch: 1, arm: -1 }
      ];
      mergePose(p, RUN[Math.min(phase, RUN.length - 1)]);
    } else if (action === 'jump') {
      p.dy = -2; p.crouch = -3; p.air = 1;                       // 收腿
    } else if (action === 'fall') {
      p.dy = 1; p.air = 2; p.arm = 2;                            // 伸展
    } else if (action === 'attack') {
      if (rk) {
        // 张弓 / 举杖 / 结印：蓄力 → 拉满 → 释放 → 收招
        var AIM = [
          { lean: -1, crouch: 1, arm: 3, aim: 1 },
          { lean: -1, crouch: 2, arm: 4, aim: 2 },
          { lean: 1, crouch: 1, arm: 4, aim: 2 },
          { lean: 0, arm: 1, aim: 0 }
        ];
        mergePose(p, AIM[Math.min(phase, AIM.length - 1)]);
      } else {
        // 近战：起手（抬刀后仰）→ 蓄势（重心前压）→ 挥出（全身送出）→ 收招
        var ATK = [
          { lean: -2, crouch: 1, arm: 1 },
          { lean: 2, legOff: 3, crouch: 1, arm: 2 },
          { lean: 4, legOff: 5, crouch: 2, arm: 4, wp: 1 },
          { lean: 2, legOff: 1, crouch: 2, arm: 1, wp: 2 }
        ];
        mergePose(p, ATK[Math.min(phase, ATK.length - 1)]);
      }
    } else if (action === 'hurt') {
      if (phase === 0) { p.dy = 1; p.lean = -3; p.crouch = 2; p.arm = -2; }
      else { p.dy = 2; p.lean = -5; p.crouch = 3; p.arm = -3; }   // 第二帧：吃得更实
    } else if (action === 'dead') {
      p.dy = 9; p.crouch = 17; p.dead = true; p.alpha = 0.75;
    } else if (action === 'roll') {
      // 团身两帧：越滚越低、越紧（单帧循环变成真正的循环动画）
      p.dy = (phase === 0) ? 6 : 7;
      p.crouch = (phase === 0) ? 13 : 16;
      p.roll = true;
      p.rollR = (phase === 0) ? 15 : 13.5;   // 第二帧团得更紧（半径收小，避免探出单元下沿）
      p.arm = (phase === 0) ? -3 : 3;
    } else if (action === 'guard') {
      p.dy = 1; p.crouch = 3; p.lean = -1; p.arm = -2; p.guard = true;
    }
    return p;
  }

  /**
   * 怪物姿态：(动作, 相位)
   * 怪物是玩家判断"它要打我了"的唯一依据，所以 3.1 把 7 帧翻到 14 帧：
   * 走 / 攻击 / 死亡各拆出更明确的中间帧，起手与扑击各占两帧。
   */
  function mobPose(action, phase) {
    var p = { dy: 0, lean: 0, legOff: 0, crouch: 0, arm: 0, wp: 0, lunge: 0, air: 0, alpha: 1, dead: false };
    if (action === 'walk') {
      var WALK = [
        { legOff: -3 },
        { dy: 1, crouch: 1, legOff: 0 },
        { legOff: 3, crouch: 1 },
        { dy: 1, crouch: 1, legOff: 0 }
      ];
      mergePose(p, WALK[Math.min(phase, WALK.length - 1)]);
    } else if (action === 'attack') {
      var ATK = [
        { lean: -3, crouch: 2, arm: -3 },                        // 起手1：后仰
        { lean: -5, crouch: 3, arm: -4 },                        // 起手2：拉到最大
        { lean: 5, lunge: 9, arm: 4, wp: 1 },                    // 扑击1：发力
        { lean: 3, lunge: 4, arm: 2, wp: 2 }                     // 扑击2：收势
      ];
      mergePose(p, ATK[Math.min(phase, ATK.length - 1)]);
    } else if (action === 'hurt') {
      if (phase === 0) { p.lean = -5; p.dy = 2; p.crouch = 3; }
      else { p.lean = -6; p.dy = 3; p.crouch = 4; }
    } else if (action === 'dead') {
      var DEAD = [
        { dy: 3, crouch: 6, alpha: 0.85 },
        { dy: 7, crouch: 13, alpha: 0.5, dead: true },
        { dy: 10, crouch: 16, alpha: 0.38, dead: true },
        { dy: 14, crouch: 20, alpha: 0.25, dead: true }
      ];
      mergePose(p, DEAD[Math.min(phase, DEAD.length - 1)]);
    }
    return p;
  }

  /** 预览页 / 证据页用的标签（远程英雄的攻击四帧换个说法） */
  function frameLabels(look) {
    var isHero = !!(look && look.kind === 'hero');
    var t = tableOf(isHero ? 'hero' : 'mob');
    var labels = t.labels.slice();
    if (isHero && look.ranged) {
      var r = t.range.attack;
      var byKind = {
        arrow: ['张弓', '拉满', '释放', '收招'],
        orb:   ['举杖', '蓄力', '释放', '收招'],
        wave:  ['结印', '凝神', '释放', '收招']
      };
      var set = byKind[look.ranged] || ['瞄准', '蓄势', '释放', '收招'];
      for (var i = 0; i < set.length; i++) labels[r.start + i] = set[i];
    }
    return labels;
  }
  // ============================================================
  //  3.1.1 · 像素绘制层（重构）
  //  ------------------------------------------------------------
  //  上一版用的是 Phaser Graphics 的矢量图元（圆角矩形 / 圆 / 三角）：
  //  64px 的角色塞进十几个圆角矩形，再被线性缩放到屏幕上做抗锯齿 ——
  //  结果就是"一坨边缘发虚的色块"，作者的原话是"就是在原有的基础上加些装饰"。
  //  这一版换成**真像素画**：先在一块 64×64 的 RGBA 缓冲上按整数像素绘制，
  //  再整体做三道后处理（明暗边 → 描边 → 轮廓光），最后一次性 put 成纹理。
  //  好处：
  //    · 每个像素都是有意放的，边缘绝对清晰（没有半透明杂边）；
  //    · 可以画任意多边形（弓弧、刀刃、披风下摆），不再被"圆角矩形"限制；
  //    · 描边与轮廓光由后处理统一给，22 个角色自动保持同一套光照语汇；
  //    · 预览页与游戏里取的是**同一份像素**（frameImage），不会再"只改一边"。
  //  约定：单元 64×64，脚底 y = 62（精灵原点在帧底，画到 62 才是踩在地上），
  //        一切绘制夹在 x∈[1,62] y∈[0,63] 内，描边会再往外占 1px。
  // ============================================================

  var CW = 64, CH = 64;

  /** 颜色 → 通道对象（绘制图元只认这个，避免每个像素位运算） */
  function C(c, a) { return { r: (c >> 16) & 255, g: (c >> 8) & 255, b: c & 255, a: a == null ? 1 : a }; }
  /** 变暗 / 变亮（保留色相，clamp 到 0..255） */
  function mul(c, f) {
    var r = ((c >> 16) & 255) * f, g = ((c >> 8) & 255) * f, b = (c & 255) * f;
    return (clamp8(r) << 16) | (clamp8(g) << 8) | clamp8(b);
  }
  function add(c, f) {
    var r = (c >> 16) & 255, g = ((c >> 8) & 255), b = c & 255;
    return (clamp8(r + (255 - r) * f) << 16) | (clamp8(g + (255 - g) * f) << 8) | clamp8(b + (255 - b) * f);
  }
  function clamp8(v) { v = Math.round(v); return v < 0 ? 0 : (v > 255 ? 255 : v); }
  /** 两色插值（t=0 → c1） */
  function blend(c1, c2, t) {
    var r1 = (c1 >> 16) & 255, g1 = (c1 >> 8) & 255, b1 = c1 & 255;
    var r2 = (c2 >> 16) & 255, g2 = (c2 >> 8) & 255, b2 = c2 & 255;
    return (clamp8(r1 + (r2 - r1) * t) << 16) | (clamp8(g1 + (g2 - g1) * t) << 8) | clamp8(b1 + (b2 - b1) * t);
  }

  /** 一片 RGBA 像素缓冲（预乘无关，标准 over 合成） */
  function Buf(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); }

  Buf.prototype.px = function (x, y, c) {
    x = x | 0; y = y | 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    var a = c.a; if (a <= 0.004) return;
    var i = (y * this.w + x) * 4, d = this.d, da = d[i + 3] / 255;
    if (a >= 0.999 && da >= 0.999) { d[i] = c.r; d[i + 1] = c.g; d[i + 2] = c.b; d[i + 3] = 255; return; }
    var oa = a + da * (1 - a);
    if (oa <= 0.004) return;
    var k = da * (1 - a) / oa, s = a / oa;
    d[i] = c.r * s + d[i] * k;
    d[i + 1] = c.g * s + d[i + 1] * k;
    d[i + 2] = c.b * s + d[i + 2] * k;
    d[i + 3] = oa * 255;
  };

  /** 读一个像素（返回 0xAARRGGBB，未绘制 = -1） */
  Buf.prototype.get = function (x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return -1;
    var i = (y * this.w + x) * 4;
    if (this.d[i + 3] < 8) return -1;
    return (this.d[i + 3] << 24) | (this.d[i] << 16) | (this.d[i + 1] << 8) | this.d[i + 2];
  };

  Buf.prototype.hspan = function (x0, x1, y, c) {
    if (y < 0 || y >= this.h) return;
    x0 = x0 | 0; x1 = x1 | 0;
    if (x1 < x0) { var t = x0; x0 = x1; x1 = t; }
    if (x0 < 0) x0 = 0; if (x1 >= this.w) x1 = this.w - 1;
    for (var x = x0; x <= x1; x++) this.px(x, y, c);
  };

  /** 矩形（含端点） */
  Buf.prototype.rect = function (x0, y0, x1, y1, c) {
    x0 = Math.round(x0); x1 = Math.round(x1); y0 = Math.round(y0); y1 = Math.round(y1);
    if (x1 < x0) { var t = x0; x0 = x1; x1 = t; }
    if (y1 < y0) { var t2 = y0; y0 = y1; y1 = t2; }
    for (var y = y0; y <= y1; y++) this.hspan(x0, x1, y, c);
  };

  /** 实心椭圆（像素中心采样 → 边缘绝对清晰，不产生半透明毛边） */
  Buf.prototype.ellipse = function (cx, cy, rx, ry, c) {
    if (rx <= 0 || ry <= 0) return;
    var y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    for (var y = y0; y <= y1; y++) {
      var ty = (y + 0.5 - cy) / ry;
      if (ty < -1 || ty > 1) continue;
      var w = rx * Math.sqrt(1 - ty * ty);
      if (w <= 0.2) continue;
      this.hspan(Math.ceil(cx - w - 0.5), Math.floor(cx + w - 0.5), y, c);
    }
  };
  Buf.prototype.circle = function (cx, cy, r, c) { this.ellipse(cx, cy, r, r, c); };

  /** 实心多边形（扫描线 + 奇偶规则，顶点 [x0,y0,x1,y1,...] 或 [[x,y],...]） */
  Buf.prototype.poly = function (pts, c) {
    var n = (pts.length && pts[0] && pts[0].length) ? pts.length : pts.length / 2;
    function gx(i) { return pts[0] && pts[0].length ? pts[i][0] : pts[i * 2]; }
    function gy(i) { return pts[0] && pts[0].length ? pts[i][1] : pts[i * 2 + 1]; }
    var minY = 1e9, maxY = -1e9;
    for (var i = 0; i < n; i++) { var y = gy(i); if (y < minY) minY = y; if (y > maxY) maxY = y; }
    var xs = [];
    for (var yy = Math.floor(minY); yy <= Math.ceil(maxY); yy++) {
      var yc = yy + 0.5; xs.length = 0;
      for (var j = 0; j < n; j++) {
        var k = (j + 1) % n;
        var x0 = gx(j), y0 = gy(j), x1 = gx(k), y1 = gy(k);
        if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) {
          xs.push(x0 + (yc - y0) / (y1 - y0) * (x1 - x0));
        }
      }
      xs.sort(function (a, b) { return a - b; });
      for (var m = 0; m + 1 < xs.length; m += 2) {
        this.hspan(Math.ceil(xs[m] - 0.5), Math.floor(xs[m + 1] - 0.5), yy, c);
      }
    }
  };

  /** 一条有粗细的线段（圆头）—— 肢体 / 武器杆 / 铁链都用它 */
  Buf.prototype.tube = function (x0, y0, w0, x1, y1, w1, c) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len, h0 = w0 / 2, h1 = w1 / 2;
    this.poly([x0 + nx * h0, y0 + ny * h0, x1 + nx * h1, y1 + ny * h1,
               x1 - nx * h1, y1 - ny * h1, x0 - nx * h0, y0 - ny * h0], c);
    if (h0 >= 0.7) this.circle(x0, y0, h0, c);
    if (h1 >= 0.7) this.circle(x1, y1, h1, c);
  };

  /** 圆环（不填中心）—— 盾沿 / 光环 / 铁环 */
  Buf.prototype.ring = function (cx, cy, r0, r1, c) {
    var y0 = Math.floor(cy - r1), y1 = Math.ceil(cy + r1);
    for (var y = y0; y <= y1; y++) {
      var ty = y + 0.5 - cy, ta = ty * ty;
      for (var x = Math.floor(cx - r1); x <= Math.ceil(cx + r1); x++) {
        var tx = x + 0.5 - cx, dd = tx * tx + ta;
        if (dd <= r1 * r1 && dd >= r0 * r0) this.px(x, y, c);
      }
    }
  };

  /** 按函数着色（渐变 / 明暗带）—— 纵向渐变用得多，但保留通用签名 */
  Buf.prototype.forRect = function (x0, y0, x1, y1, fn) {
    for (var y = Math.round(y0); y <= Math.round(y1); y++) {
      for (var x = Math.round(x0); x <= Math.round(x1); x++) {
        var c = fn(x, y); if (c) this.px(x, y, c);
      }
    }
  };

  /* ---------------- 后处理：三道统一的光照语汇 ---------------- */
  /**
   * 明暗边：正上/正左是轮廓 → 提亮；正下/正右是轮廓 → 压暗。
   * 只作用在"和透明相邻"的像素上，所以不会破坏部件内部的分片。
   */
  function bakeLight(b, upK, leftK, dnK, rtK) {
    var w = b.w, h = b.h, d = b.d, src = new Uint8ClampedArray(d);
    function A(x, y) { return (y * w + x) * 4; }
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = A(x, y);
        if (src[i + 3] < 60) continue;
        var k = 0;
        if (y === 0 || src[A(x, y - 1) + 3] < 60) k += upK;
        if (x === 0 || src[A(x - 1, y) + 3] < 60) k += leftK;
        if (y === h - 1 || src[A(x, y + 1) + 3] < 60) k -= dnK;
        if (x === w - 1 || src[A(x + 1, y) + 3] < 60) k -= rtK;
        if (k > 0) {
          d[i] = src[i] + (255 - src[i]) * k * 0.85;
          d[i + 1] = src[i + 1] + (255 - src[i + 1]) * k * 0.85;
          d[i + 2] = src[i + 2] + (255 - src[i + 2]) * k * 0.85;
        } else if (k < 0) {
          var m = 1 + k * 0.8;
          d[i] = src[i] * m; d[i + 1] = src[i + 1] * m; d[i + 2] = src[i + 2] * m;
        }
      }
    }
  }

  /**
   * 描边：所有"紧挨着不透明像素"的透明像素涂成暗色。
   * 颜色跟着邻近像素走（取暗色再拉向冷黑），所以金属的边偏冷、皮甲的边偏暖，
   * 统一用纯黑会让 22 个角色糊成一样的剪影。
   */
  function bakeOutline(b, dark, k) {
    var w = b.w, h = b.h, d = b.d, src = new Uint8ClampedArray(d);
    var pr = (dark >> 16) & 255, pg = (dark >> 8) & 255, pb = dark & 255;
    if (k == null) k = 0.74;
    function A(x, y) { return (y * w + x) * 4; }
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = A(x, y);
        if (src[i + 3] >= 60) continue;
        // 四邻取第一个不透明的，把它压暗后作为边色
        var n = -1;
        if (y > 0 && src[A(x, y - 1) + 3] >= 60) n = A(x, y - 1);
        else if (y < h - 1 && src[A(x, y + 1) + 3] >= 60) n = A(x, y + 1);
        else if (x > 0 && src[A(x - 1, y) + 3] >= 60) n = A(x - 1, y);
        else if (x < w - 1 && src[A(x + 1, y) + 3] >= 60) n = A(x + 1, y);
        if (n < 0) continue;
        d[i] = src[n] * (1 - k) + pr * k;
        d[i + 1] = src[n + 1] * (1 - k) + pg * k;
        d[i + 2] = src[n + 2] * (1 - k) + pb * k;
        d[i + 3] = 255;
      }
    }
  }

  /** 把 64×64 的帧缓冲贴进整张精灵表缓冲 */
  function blitBuf(dst, src, ox) {
    for (var y = 0; y < src.h; y++) {
      var s = y * src.w * 4, t = (y * dst.w + ox) * 4;
      for (var x = 0; x < src.w * 4; x++) dst.d[t + x] = src.d[s + x];
    }
  }

  // ============================================================
  //  骨架与姿态
  //  ------------------------------------------------------------
  //  绘制层不再是"每个动作一段 if/else 各自画一套形状"，而是先把动作翻译成**关节坐标**
  //  （髋 / 膝 / 踝 / 肩 / 肘 / 手 / 头），再由各形体按自己的画法把关节连起来。
  //  好处：21 帧 × 22 个角色只需要维护一张姿势表；改比例只改 metrics，
  //  改动作只改 poseOf，两者互不干扰。
  // ============================================================
  var DEFAULT_BUILD = { bw: 20, bh: 26, headR: 9, hip: 44, shoulder: 5 };

  /** 体型 → 像素比例（LOOKS 里的 bw/bh/headR 是"身份"，这里换成"画布上的尺寸"） */
  function metricsOf(L) {
    var b = L.build || DEFAULT_BUILD;
    // 比例：头 12 / 躯干 16~17 / 腿 20 → 全身约 48，头身比 1:4（"方块人"那版是 1:1.4）
    var headR = clamp(b.headR * 0.66, 4.8, 7.2);
    var torsoH = clamp(16 + (b.bh - 26) * 0.30, 15, 18.5);
    var hipY = 42;
    return {
      headR: headR,
      torsoH: torsoH,
      hipY: hipY,
      legLen: 62 - hipY,
      // 3.1.1 第二轮：作者在实机里看"太瘦了"。像素角色只有 48px 高、13px 宽，
      // 在 1280 以上的屏幕上被放大之后就成了一根竹竿 —— 所以整体横向加粗约 30%：
      // 躯干、肩线、手臂、腿、脚都按同一比例放大，头也略大一点，保持头身比。
      halfW: clamp(b.bw * 0.39, 5.2, 9.8),                          // 躯干半宽
      shHalf: clamp(b.bw * 0.39 + b.shoulder * 0.62, 6.6, 12.4),    // 肩线半宽
      armW: clamp(b.bw * 0.23, 3.4, 5.0),
      legW: clamp(b.bw * 0.25, 3.8, 5.6),
      footLen: clamp(b.bw * 0.22, 3, 4.6)
    };
  }

  /** 每个角色的调色板（含明暗阶） */
  function paletteOf(L) {
    var c = L.colors || {};
    var main = c.main == null ? 0x8899aa : c.main;
    var sub = c.sub == null ? mul(main, 0.6) : c.sub;
    var acc = c.acc == null ? add(main, 0.3) : c.acc;
    return {
      main: mul(main, 0.84), sub: mul(sub, 0.84), acc: acc,
      skin: c.skin == null ? 0xd8b48c : c.skin,
      dark: c.dark == null ? mul(main, 0.25) : c.dark,
      cape: c.cape == null ? sub : c.cape,
      eye: c.eye == null ? acc : c.eye,
      glow: c.glow == null ? acc : c.glow,
      hair: c.hair == null ? 0x322418 : c.hair,
      // 明暗阶：像素画的体积全靠这几档。
      // ⚠️ 第一版把 LOOKS 里的主色直接当"中间调"，再往上加亮 —— 结果是整只角色发白、
      //    和白甲、和轮廓光糊成一片。现在主色只留给**受光面**，中间调压到 0.84 档。
      mainL: add(main, 0.14), mainLL: add(main, 0.38), mainD: mul(main, 0.62), mainDD: mul(main, 0.40),
      subL: mul(sub, 1.0), subD: mul(sub, 0.66), subDD: mul(sub, 0.40),
      accL: add(acc, 0.35), accD: mul(acc, 0.62),
      skinL: add(c.skin == null ? 0xd8b48c : c.skin, 0.22), skinD: mul(c.skin == null ? 0xd8b48c : c.skin, 0.72),
      capeD: mul(c.cape == null ? sub : c.cape, 0.62)
    };
  }

  /* ---------------- 姿态表 ---------------- */
  /**
   * 英雄姿态：动作 + 相位 → 关节参数。字段含义见下方 skeletonOf。
   * 21 帧的每一帧都在这张表里（不再是散落的 switch）。
   */
  function heroPose(action, phase, look) {
    var p = {
      dy: 0, lean: 0, crouch: 0, legSwing: 0, legSplit: 0,
      armF: 0, armB: 0, wp: 'rest', aim: 0, mode: 'normal',
      alpha: 1, headTilt: 0, spin: 0, breathe: 0
    };
    var rk = look && look.ranged;
    if (action === 'idle') {
      // 三段呼吸：起 → 沉 → 回。手臂随呼吸轻微前后，避免"立正不动"的纸片感
      var BR = [
        { lean: 0, armF: 0.0, armB: 0.0, breathe: 0 },
        { dy: 1, lean: 0.4, armF: 0.12, armB: 0.10, breathe: 1, headTilt: 0.3 },
        { dy: 0, lean: -0.2, armF: -0.06, armB: -0.05, breathe: -1 }
      ];
      mergePose(p, BR[clamp(phase, 0, 2)]);
      if (rk) { p.wp = 'carry'; }
    } else if (action === 'run') {
      // 六帧：蹬地 → 腾空 → 触地 → 换腿。摆动量给足，64px 下要能一眼看出在跑
      var RUN = [
        { lean: 2, legSwing: 1.0, legSplit: 0.5, armF: -0.9, armB: 0.8, dy: 0 },
        { lean: 2, legSwing: 0.5, legSplit: 0.2, armF: -0.5, armB: 0.45, dy: -1 },
        { lean: 2.5, legSwing: 0.0, legSplit: 0.6, armF: 0.0, armB: 0.0, dy: 0, crouch: 1 },
        { lean: 2, legSwing: -1.0, legSplit: 0.5, armF: 0.9, armB: -0.8, dy: 0 },
        { lean: 2, legSwing: -0.5, legSplit: 0.2, armF: 0.5, armB: -0.45, dy: -1 },
        { lean: 2.5, legSwing: 0.0, legSplit: 0.6, armF: 0.0, armB: 0.0, dy: 0, crouch: 1 }
      ];
      mergePose(p, RUN[clamp(phase, 0, 5)]);
      if (rk) { p.wp = 'carry'; }
    } else if (action === 'jump') {
      p.dy = -1; p.crouch = -2; p.mode = 'air'; p.legSwing = 0.5; p.legSplit = 0.9;
      p.armF = -1.2; p.armB = -1.0; p.lean = -1; p.wp = rk ? 'carry' : 'up';
    } else if (action === 'fall') {
      p.dy = 0; p.mode = 'air'; p.legSwing = -0.4; p.legSplit = 0.4;
      p.armF = 1.1; p.armB = 0.9; p.lean = 1; p.wp = rk ? 'carry' : 'rest';
    } else if (action === 'attack') {
      if (rk) {
        // 远程：抬弓 → 拉满 → 释放 → 收招
        var AIM = [
          { lean: -1, armF: 1.1, armB: 1.2, aim: 0.25, wp: 'aim', crouch: 0 },
          { lean: -1, armF: 1.4, armB: 1.5, aim: 1.0, wp: 'aim', crouch: 1 },
          { lean: 1, armF: 1.3, armB: 0.6, aim: 1.0, wp: 'aim', crouch: 0 },
          { lean: 0, armF: 0.4, armB: 0.3, aim: 0, wp: 'carry' }
        ];
        mergePose(p, AIM[clamp(phase, 0, 3)]);
      } else {
        // 近战：抬刀后仰 → 蓄势 → 挥出（全身送出）→ 收招
        var ATK = [
          { lean: -2, armF: -0.8, armB: -0.5, wp: 'wind', crouch: 1, headTilt: -0.5 },
          { lean: -1, armF: -1.2, armB: -0.7, wp: 'wind2', crouch: 2 },
          { lean: 3, armF: 1.5, armB: 0.4, wp: 'strike', legSplit: 0.5 },
          { lean: 1, armF: 0.6, armB: 0.1, wp: 'recover', crouch: 1 }
        ];
        mergePose(p, ATK[clamp(phase, 0, 3)]);
      }
    } else if (action === 'hurt') {
      if (phase === 0) { p.lean = -3; p.dy = 1; p.crouch = 1; p.armF = -0.7; p.headTilt = -1.2; p.legSplit = 0.3; }
      else { p.lean = -4.5; p.dy = 2; p.crouch = 2; p.armF = -1.0; p.headTilt = -1.8; p.legSplit = 0.5; }
    } else if (action === 'dead') {
      p.mode = 'dead'; p.alpha = 0.85; p.lean = -2;
    } else if (action === 'roll') {
      p.mode = 'roll'; p.spin = phase === 0 ? 0 : 1; p.dy = 1;
    } else if (action === 'guard') {
      p.mode = 'guard'; p.crouch = 2; p.lean = -1; p.armF = 1.1; p.armB = -0.2; p.wp = 'rest';
    }
    return p;
  }

  /** 怪物姿态：走 4 / 攻击 4 / 受击 2 / 死亡 4 */
  function mobPose(action, phase) {
    var p = {
      dy: 0, lean: 0, crouch: 0, legSwing: 0, legSplit: 0,
      armF: 0, armB: 0, wp: 'rest', aim: 0, mode: 'normal',
      alpha: 1, headTilt: 0, spin: 0, breathe: 0
    };
    if (action === 'walk') {
      var WALK = [
        { legSwing: 0.9, legSplit: 0.3, armF: -0.6, armB: 0.5, lean: 1 },
        { dy: 1, legSwing: 0.0, legSplit: 0.5, armF: 0.0, armB: 0.0, lean: 1.5, crouch: 1 },
        { legSwing: -0.9, legSplit: 0.3, armF: 0.6, armB: -0.5, lean: 1 },
        { dy: 1, legSwing: 0.0, legSplit: 0.5, armF: 0.0, armB: 0.0, lean: 1.5, crouch: 1 }
      ];
      mergePose(p, WALK[clamp(phase, 0, 3)]);
    } else if (action === 'attack') {
      var ATK = [
        { lean: -3, crouch: 2, armF: -0.9, armB: -0.6, wp: 'wind', headTilt: -0.6 },
        { lean: -5, crouch: 3, armF: -1.4, armB: -0.9, wp: 'wind2', headTilt: -1 },
        { lean: 5, armF: 1.6, armB: 0.7, wp: 'strike', legSplit: 0.6, dy: 0 },
        { lean: 3, armF: 0.9, armB: 0.3, wp: 'recover', legSplit: 0.4, crouch: 1 }
      ];
      mergePose(p, ATK[clamp(phase, 0, 3)]);
    } else if (action === 'hurt') {
      if (phase === 0) { p.lean = -4; p.dy = 1; p.crouch = 2; p.headTilt = -1.2; }
      else { p.lean = -6; p.dy = 2; p.crouch = 3; p.headTilt = -2; }
    } else if (action === 'dead') {
      var DEAD = [
        { mode: 'dead', alpha: 0.9, lean: -2 },
        { mode: 'dead', alpha: 0.7, lean: -3 },
        { mode: 'dead', alpha: 0.5, lean: -4 },
        { mode: 'dead', alpha: 0.32, lean: -5 }
      ];
      mergePose(p, DEAD[clamp(phase, 0, 3)]);
    }
    return p;
  }

  /** 姿态 + 体型 → 关节坐标（全部在 64×64 单元内） */
  function skeletonOf(L, p, m) {
    var cx = 32 + clamp(p.lean, -6, 6) * 0.35;
    var footY = clamp(62 + p.dy, 20, 63);
    var crouch = p.crouch;
    var hipY = clamp(m.hipY + p.dy + Math.max(0, crouch) * 0.6, 24, 60);
    var shY = hipY - m.torsoH + Math.min(0, crouch) * -0.5;
    var bodyLean = p.lean;
    var shX = cx + bodyLean;
    var headY = shY - m.headR + 1;
    var headX = shX + bodyLean * 0.35 + p.headTilt * 1.2;
    // 腿：髋 → 膝 → 踝。摆动量的正负决定前后，膝盖朝前弯
    var swing = clamp(p.legSwing, -1.2, 1.2);
    var spread = clamp(p.legSplit, 0, 1);
    var strideX = swing * (m.legLen * 0.36);
    var liftF = Math.max(0, swing) * m.legLen * 0.30;
    var liftB = Math.max(0, -swing) * m.legLen * 0.30;
    var hipL = { x: cx - m.halfW * 0.40 - spread * 1.4, y: hipY };   // 后腿
    var hipR = { x: cx + m.halfW * 0.40 + spread * 1.4, y: hipY };   // 前腿
    var footB = { x: hipL.x - strideX * 0.7, y: footY - liftB };
    var footF = { x: hipR.x + strideX * 0.7, y: footY - liftF };
    var kneeB = { x: (hipL.x + footB.x) / 2 - 1.4 - spread, y: (hipL.y + footB.y) / 2 };
    var kneeF = { x: (hipR.x + footF.x) / 2 + 1.4 + spread, y: (hipR.y + footF.y) / 2 };
    // 臂：肩 → 肘 → 手
    var shB = { x: shX - m.shHalf * 0.76, y: shY + 2.4 };
    var shF = { x: shX + m.shHalf * 0.76, y: shY + 2.4 };
    var swF = clamp(p.armF, -1.6, 1.7);
    var swB = clamp(p.armB, -1.6, 1.7);
    var armLen = m.torsoH * 0.95;
    var elF = { x: shF.x + swF * 3.2 + 1.2, y: shF.y + armLen * 0.48 };
    var haF = { x: elF.x + swF * 5.2 + 1.6, y: elF.y + armLen * 0.5 };
    var elB = { x: shB.x + swB * 3.0 - 1.0, y: shB.y + armLen * 0.48 };
    var haB = { x: elB.x + swB * 5.0 - 1.4, y: elB.y + armLen * 0.5 };
    return {
      cx: cx, hipY: hipY, shY: shY, shX: shX, headX: headX, headY: headY,
      footY: footY, hipL: hipL, hipR: hipR, kneeL: kneeB, kneeR: kneeF,
      footL: footB, footR: footF, shL: shB, shR: shF, elL: elB, elR: elF,
      haL: haB, haR: haF, m: m
    };
  }

  /* ---------------- 影子 ---------------- */
  function drawShadow(b, L, f) {
    var a = (f && f.p) ? f.p.alpha : 1;
    if (f && f.p && f.p.mode === 'dead') return;
    var w = f.m ? f.m.halfW * 2.1 : 14;
    b.ellipse(f.cx, 62, w, 3, C(0x000000, 0.30 * a));
    b.ellipse(f.cx, 62, w * 0.62, 1.6, C(0x000000, 0.30 * a));
  }

  // ============================================================
  //  部件：肢体 / 腿 / 躯干 / 手臂
  //  ------------------------------------------------------------
  //  画法统一成"三段管"：深色底（下缘）→ 主色（上移 1px）→ 亮色（再窄 1px），
  //  一根肢体自动带上明暗与体积，不再是一根纯色棍子。
  // ============================================================
  function limb(b, x0, y0, w0, x1, y1, w1, base, lit, dark) {
    b.tube(x0, y0 + 0.8, w0, x1, y1 + 0.8, w1, C(dark));
    b.tube(x0, y0, Math.max(1.6, w0 - 1), x1, y1, Math.max(1.6, w1 - 1), C(base));
    if (w0 > 2.6 && w1 > 2.6) {
      b.tube(x0, y0 - 1.1, Math.max(1, w0 - 2.8), x1, y1 - 1.1, Math.max(1, w1 - 2.8), C(lit));
    }
  }

  /** 靴子：鞋头朝前（+x），后跟 1px —— 脚踩在 y 上 */
  function boot(b, x, y, len, base, lit, dark, facing) {
    var d = facing == null ? 1 : facing;
    var x0 = x - 1.2, x1 = x + len * d;
    if (x1 < x0) { var t = x0; x0 = x1; x1 = t; }
    b.rect(x0, y - 2, x1, y, C(dark));
    b.rect(x0, y - 2, x1, y - 1, C(base));
    b.rect(x0, y - 3, x1 - (d > 0 ? 1 : 0), y - 3, C(base));
    b.rect(x0, y - 3, x1 - 1, y - 3, C(lit));
  }

  /** 一条人腿：髋 → 膝 → 踝 + 靴 */
  function humanLeg(b, hip, knee, foot, w, cols, armored) {
    var ankle = { x: foot.x, y: foot.y - 2.2 };
    limb(b, hip.x, hip.y, w, knee.x, knee.y, w * 0.86, cols.base, cols.lit, cols.dark);
    limb(b, knee.x, knee.y, w * 0.9, ankle.x, ankle.y, w * 0.72, cols.base, cols.lit, cols.dark);
    if (armored) {
      // 膝甲：一小块亮色，跑到哪都能看出关节在哪
      b.rect(knee.x - 1.6, knee.y - 1.4, knee.x + 1.8, knee.y + 1.4, C(cols.knee));
      b.rect(knee.x - 1.6, knee.y - 1.4, knee.x + 1.2, knee.y - 1.4, C(cols.kneeLit));
    }
    boot(b, ankle.x, foot.y, 3.2, cols.boot, cols.bootLit, cols.dark);
  }

  /** 骨腿：只有胫骨 + 髋关节球，中间留空 */
  function boneLeg(b, hip, knee, foot, w, cols) {
    var ankle = { x: foot.x, y: foot.y - 2 };
    limb(b, hip.x, hip.y, w * 0.9, hip.x, hip.y + 1.5, w * 0.9, cols.base, cols.lit, cols.dark);
    limb(b, hip.x, hip.y + 1, w * 0.62, knee.x, knee.y, w * 0.6, cols.base, cols.lit, cols.dark);
    b.circle(knee.x, knee.y, w * 0.46, C(cols.base));
    b.circle(knee.x - 0.5, knee.y - 0.5, w * 0.3, C(cols.lit));
    limb(b, knee.x, knee.y + 1, w * 0.52, ankle.x, ankle.y, w * 0.5, cols.base, cols.lit, cols.dark);
    b.rect(ankle.x - 1, foot.y - 2, ankle.x + 3, foot.y, C(cols.dark));
    b.rect(ankle.x - 1, foot.y - 2, ankle.x + 3, foot.y - 1, C(cols.base));
  }

  /** 后腿（暗一档，压在身后）：先画 */
  function drawBackLeg(b, L, f, P) {
    var m = f.m;
    var cols = {
      base: P.subD, lit: P.sub, dark: mul(P.sub, 0.4),
      knee: P.mainD, kneeLit: P.sub,
      boot: mul(P.sub, 0.32), bootLit: mul(P.sub, 0.5)
    };
    if (L.legs === 'bones') { boneLeg(b, f.hipL, f.kneeL, f.footL, m.legW, cols); return; }
    humanLeg(b, f.hipL, f.kneeL, f.footL, m.legW, cols, L.torso !== 'robe');
  }

  /** 前腿（主色）：压在后腿之上、躯干之下 */
  function drawFrontLeg(b, L, f, P) {
    var m = f.m;
    var cols = {
      base: P.mainD, lit: P.main, dark: mul(P.main, 0.42),
      knee: P.accD, kneeLit: P.acc,
      boot: mul(P.sub, 0.42), bootLit: mul(P.sub, 0.62)
    };
    if (L.legs === 'bones') { boneLeg(b, f.hipR, f.kneeR, f.footR, m.legW, cols); return; }
    humanLeg(b, f.hipR, f.kneeR, f.footR, m.legW, cols, L.torso !== 'robe');
  }

  /** 熔岩腿：短粗、裂缝发光，脚下有熔岩光**
   *  （岩浆行者的腿不是"腿"，是一坨烧红的岩块，所以单独一套画法） */
  function drawLavaLegs(b, L, f, P) {
    var m = f.m;
    [[f.hipL, f.footL, P.subD, P.accD], [f.hipR, f.footR, P.mainD, P.acc]].forEach(function (v) {
      var hip = v[0], foot = v[1], base = v[2], crack = v[3];
      b.poly([hip.x - 2.5, hip.y, hip.x + 2.5, hip.y, foot.x + 3.5, foot.y - 1,
              foot.x - 3.5, foot.y - 1], C(base));
      b.poly([hip.x - 2.5, hip.y, hip.x - 0.6, hip.y, foot.x + 0.4, foot.y - 1,
              foot.x - 2.2, foot.y - 1], C(crack));
      b.rect(foot.x - 3, foot.y - 1, foot.x + 3, foot.y, C(mul(base, 0.6)));
    });
  }

  /** 法袍下摆：从腰到地面的一张"钟形"，两侧有开衩、正面有褶 */
  function drawRobeSkirt(b, L, f, P) {
    var m = f.m;
    var cx = f.cx, top = f.hipY - 5, bot = f.shY === f.hipY ? f.hipY : f.footY;
    var topW = m.halfW * 1.02, botW = m.halfW * 1.5;
    bot = Math.min(f.footY, 63);
    b.poly([cx - topW, top, cx + topW, top, cx + botW, bot - 1, cx + botW * 0.74, bot,
            cx - botW * 0.74, bot, cx - botW, bot - 1], C(P.subD));
    b.poly([cx - topW, top, cx + topW, top, cx + botW * 0.94, bot - 2, cx - botW * 0.94, bot - 2], C(P.mainD));
    // 竖向褶：三条，越靠边越暗
    for (var i = -1; i <= 1; i++) {
      var x = cx + i * m.halfW * 0.62;
      b.poly([x - 0.7, top + 2, x + 0.7, top + 2, x + i * 1.6 + 1.2, bot - 3, x + i * 1.6 - 0.6, bot - 3], C(P.main));
    }
    // 下摆亮边 + 前襟饰带
    b.hspan(cx - botW * 0.92, cx + botW * 0.92, bot - 3, C(P.main));
    b.hspan(cx - botW * 0.9, cx + botW * 0.9, bot - 2, C(P.mainL));
    b.rect(cx - 1, f.shY + 8, cx + 1, bot - 4, C(P.accD));
    // 从下摆底下露出的一双脚（不然像"没有脚"）
    b.rect(cx - 4, bot - 2, cx - 1, bot + 0.5, C(mul(P.sub, 0.45)));
    b.rect(cx + 1, bot - 2, cx + 4, bot + 0.5, C(mul(P.main, 0.45)));
  }

  /** 影尾（无腿）：一团往下收的黑雾，端点发色 */
  function drawWispTail(b, L, f, P) {
    var m = f.m, cx = f.cx, top = f.hipY - 4;
    var pts = [];
    var t = f.time || 0;
    for (var i = 0; i <= 6; i++) {
      var k = i / 6;
      var w = m.halfW * (1.05 - k * 0.66);
      var y = top + k * (61 - top);
      var sway = Math.sin(t * 0.9 + i * 0.8) * (1.2 + k * 2.2) + k * 1.6;
      pts.push([cx - w + sway, y]);
    }
    for (var j = 6; j >= 0; j--) {
      var k2 = j / 6;
      var w2 = m.halfW * (1.05 - k2 * 0.66);
      var y2 = top + k2 * (61 - top);
      var sway2 = Math.sin(t * 0.9 + j * 0.8) * (1.2 + k2 * 2.2) + k2 * 1.6;
      pts.push([cx + w2 + sway2 * 0.7, y2]);
    }
    b.poly(pts, C(mul(P.main, 0.72)));
    // 中间亮一档 → 读作"飘带"而不是"一坨"
    for (var k3 = 0; k3 < 4; k3++) {
      var yy = top + 3 + k3 * ((61 - top) / 4);
      var ww = m.halfW * (0.78 - k3 * 0.15);
      var s3 = Math.sin(t * 0.9 + k3) * (1 + k3 * 1.4);
      b.hspan(cx - ww + s3, cx + ww + s3, Math.round(yy), C(P.main));
    }
    b.ellipse(cx, 60, m.halfW * 0.5, 2.2, C(P.acc, 0.30));
  }

  /* ---------------- 躯干 ---------------- */
  function torsoPts(f, m, shW, waistW, hipW, topY, botY) {
    var cx = f.shX;
    return [cx - shW, topY, cx + shW, topY,
            cx + waistW, topY + (botY - topY) * 0.55,
            cx + hipW, botY, cx - hipW, botY,
            cx - waistW, topY + (botY - topY) * 0.55];
  }

  /** 重甲：宽肩 + 收腰 + 腰甲片 */
  function torsoPlate(b, L, f, P) {
    var m = f.m, cx = f.shX, top = f.shY, bot = f.hipY;
    b.poly(torsoPts(f, m, m.shHalf, m.halfW * 0.84, m.halfW * 1.02, top, bot), C(P.mainD));
    // 胸甲：上宽下窄的一块，颜色比躯干亮一档
    b.poly([cx - m.shHalf * 0.96, top + 0.6, cx + m.shHalf * 0.96, top + 0.6,
            cx + m.halfW * 0.8, bot - 3, cx - m.halfW * 0.8, bot - 3], C(P.main));
    // 左受光面
    b.poly([cx - m.shHalf * 0.96, top + 0.6, cx - m.shHalf * 0.42, top + 0.6,
            cx - m.halfW * 0.34, bot - 3, cx - m.halfW * 0.8, bot - 3], C(P.mainL));
    // 胸口中线 + 肋线（把"一块板"切成"有结构的甲"）
    b.hspan(cx - m.shHalf * 0.9, cx + m.shHalf * 0.9, top + 1, C(P.mainLL));
    b.rect(cx - 0.5, top + 2, cx + 0.5, bot - 4, C(mul(P.main, 0.42)));
    b.hspan(cx - m.halfW * 0.78, cx + m.halfW * 0.78, top + 6, C(mul(P.main, 0.46)));
    b.hspan(cx - m.halfW * 0.74, cx + m.halfW * 0.74, top + 7, C(P.mainL));
    b.hspan(cx - m.halfW * 0.5, cx + m.halfW * 0.5, top + 10, C(P.mainD));
    // 腰带 + 扣
    b.rect(cx - m.halfW * 0.92, bot - 3, cx + m.halfW * 0.92, bot - 1, C(mul(P.sub, 0.55)));
    b.rect(cx - 1.5, bot - 3, cx + 1.5, bot - 1, C(P.acc));
    b.rect(cx - 1.5, bot - 3, cx + 0.6, bot - 3, C(P.accL));
    // 腰甲片（三片垂下来，片间留暗缝）
    for (var i = -1; i <= 1; i++) {
      var x = cx + i * m.halfW * 0.62;
      b.poly([x - m.halfW * 0.3, bot, x + m.halfW * 0.3, bot,
              x + m.halfW * 0.26, bot + 4, x - m.halfW * 0.26, bot + 4], C(P.mainD));
      b.poly([x - m.halfW * 0.26, bot, x + m.halfW * 0.26, bot,
              x + m.halfW * 0.2, bot + 2, x - m.halfW * 0.2, bot + 2], C(P.main));
    }
    // 颈甲
    b.rect(cx - m.halfW * 0.44, top - 1, cx + m.halfW * 0.44, top + 1, C(P.mainL));
  }

  /** 巨躯：桶状上身 + 斜挂皮带 + 毛领 */
  function torsoHulk(b, L, f, P) {
    var m = f.m, cx = f.shX, top = f.shY, bot = f.hipY;
    b.poly(torsoPts(f, m, m.shHalf, m.halfW * 0.98, m.halfW * 1.06, top, bot), C(P.mainD));
    b.poly([cx - m.shHalf * 0.9, top + 1, cx + m.shHalf * 0.9, top + 1,
            cx + m.halfW * 0.92, bot - 2, cx - m.halfW * 0.92, bot - 2], C(P.main));
    // 胸肌 / 腹肌的分块（比纯色块有形体）
    b.ellipse(cx - m.halfW * 0.42, top + 5, m.halfW * 0.42, 2.6, C(P.mainL));
    b.ellipse(cx + m.halfW * 0.42, top + 5, m.halfW * 0.42, 2.6, C(P.main));
    b.rect(cx - 0.5, top + 3, cx + 0.5, bot - 3, C(P.mainD));
    if ((L.extras || []).indexOf('fur') >= 0) {
      // 毛领：一圈锯齿
      for (var i = -3; i <= 3; i++) {
        var x = cx + i * m.halfW * 0.34;
        b.poly([x - 1.6, top - 0.5, x + 1.6, top - 0.5, x, top + 3.4], C(P.subL));
      }
    }
    // 斜挂皮带
    b.tube(cx - m.shHalf * 0.8, top + 1.5, 2.6, cx + m.halfW * 0.86, bot - 1.5, 2.4, C(mul(P.sub, 0.5)));
    b.rect(cx - 1.5, bot - 3, cx + 1.5, bot - 1, C(P.acc));
    // 护心镜
    b.circle(cx, top + 7, 2.6, C(P.accD));
    b.circle(cx - 0.6, top + 6.4, 1.6, C(P.acc));
  }

  /** 轻装：皮甲 + 斜挎带 + 腰包 */
  function torsoLean(b, L, f, P) {
    var m = f.m, cx = f.shX, top = f.shY, bot = f.hipY;
    b.poly(torsoPts(f, m, m.shHalf * 0.94, m.halfW * 0.76, m.halfW * 0.9, top, bot), C(P.mainD));
    b.poly([cx - m.shHalf * 0.86, top + 1, cx + m.shHalf * 0.86, top + 1,
            cx + m.halfW * 0.72, bot - 2, cx - m.halfW * 0.72, bot - 2], C(P.main));
    b.poly([cx - m.shHalf * 0.86, top + 1, cx - m.shHalf * 0.3, top + 1,
            cx - m.halfW * 0.24, bot - 2, cx - m.halfW * 0.72, bot - 2], C(P.mainL));
    b.rect(cx - 0.5, top + 2, cx + 0.5, bot - 3, C(P.mainD));
    // 斜挎带
    b.tube(cx - m.shHalf * 0.7, top + 2, 2.2, cx + m.halfW * 0.7, bot - 2, 2.0, C(mul(P.sub, 0.45)));
    // 腰带 + 腰包
    b.rect(cx - m.halfW * 0.86, bot - 2, cx + m.halfW * 0.86, bot, C(mul(P.sub, 0.5)));
    b.rect(cx - 1.5, bot - 2, cx + 1.5, bot, C(P.acc));
    b.rect(cx + m.halfW * 0.5, bot - 1, cx + m.halfW * 0.92, bot + 3, C(P.subD));
    b.rect(cx + m.halfW * 0.5, bot - 1, cx + m.halfW * 0.92, bot, C(P.sub));
  }

  /** 法袍：从肩到地面的一张袍（上身穿在里面的胸甲只露一点） */
  function torsoRobe(b, L, f, P) {
    var m = f.m, cx = f.shX, top = f.shY, bot = f.hipY;
    b.poly(torsoPts(f, m, m.shHalf, m.halfW * 0.86, m.halfW * 1.0, top, bot), C(P.mainD));
    b.poly([cx - m.shHalf * 0.9, top + 1, cx + m.shHalf * 0.9, top + 1,
            cx + m.halfW * 0.86, bot, cx - m.halfW * 0.86, bot], C(P.main));
    // 前襟（两片交叠）+ 金边
    b.poly([cx - m.halfW * 0.86, top + 1, cx - 0.5, top + 1, cx - 1.6, bot, cx - m.halfW * 0.8, bot], C(P.main));
    // 胸口只放一小块扣饰（原来是一根通到脚面的亮条，远看像拉链）
    b.rect(cx - 2, top + 2, cx - 0.4, top + 4, C(P.accD));
    b.px(cx - 1.2, top + 2.6, C(P.accL));
    // 肩部垂布
    b.poly([cx - m.shHalf, top + 1, cx - m.shHalf * 0.5, top + 1,
            cx - m.halfW * 0.9, top + 7, cx - m.halfW * 1.1, top + 5], C(P.sub));
    b.poly([cx + m.shHalf, top + 1, cx + m.shHalf * 0.5, top + 1,
            cx + m.halfW * 0.9, top + 7, cx + m.halfW * 1.1, top + 5], C(P.subD));
    // 腰带（细，压在袍上）
    b.rect(cx - m.halfW * 0.86, bot - 2, cx + m.halfW * 0.86, bot, C(P.accD));
    b.rect(cx - 1.5, bot - 2, cx + 1.5, bot, C(P.accL));
  }

  /** 骨躯干：肩胛 + 脊柱 + 三根肋 + 骨盆（骷髅不该有一块实心的身体） */
  function torsoBones(b, L, f, P) {
    var m = f.m, cx = f.shX, top = f.shY, bot = f.hipY;
    // 肩胛横杆
    b.tube(cx - m.shHalf * 0.82, top + 1, 3, cx + m.shHalf * 0.82, top + 1, 3, C(P.main));
    b.tube(cx - m.shHalf * 0.82, top + 1, 1.2, cx + m.shHalf * 0.82, top + 1, 1.2, C(P.mainLL));
    // 脊柱
    b.rect(cx - 1, top + 2, cx + 0.2, bot, C(P.main));
    for (var i = 0; i < 4; i++) b.rect(cx - 1.6, top + 3 + i * 3.4, cx + 1.4, top + 3.6 + i * 3.4, C(P.mainL));
    // 肋骨：三根弧，越下越短
    for (var r = 0; r < 3; r++) {
      var ry = top + 4.6 + r * 2.9, rr = m.halfW * 0.78 - r * 0.5;
      var pts = [];
      for (var k = 0; k <= 7; k++) {
        var a = -1.5 + (3.0) * (k / 7);
        pts.push([cx + 0.2, ry]);
        break;
      }
      for (var k2 = 0; k2 <= 7; k2++) {
        var a2 = -1.45 + 2.9 * (k2 / 7);
        b.px(cx + Math.cos(a2) * rr, ry + Math.sin(a2) * rr * 0.72, C(P.mainL));
        b.px(cx + Math.cos(a2) * (rr + 1), ry + Math.sin(a2) * (rr + 1) * 0.72, C(P.mainD));
      }
    }
    // 骨盆
    b.poly([cx - m.halfW * 0.82, bot - 2, cx + m.halfW * 0.82, bot - 2,
            cx + m.halfW * 0.6, bot, cx - m.halfW * 0.6, bot], C(P.main));
    b.hspan(cx - m.halfW * 0.6, cx + m.halfW * 0.6, bot - 1, C(P.mainL));
  }

  /** 兽形躯干（四足）：由 quadSkeleton 给出脊柱两端 */
  function torsoBeast(b, L, f, P, quad) {
    var m = f.m;
    b.poly([quad.shoulder.x - 4, quad.shoulder.y - 5, quad.hip.x + 5, quad.hip.y - 4,
            quad.hip.x + 5, quad.hip.y + 4, quad.shoulder.x - 4, quad.shoulder.y + 5], C(P.mainD));
    b.poly([quad.shoulder.x - 3, quad.shoulder.y - 4, quad.hip.x + 4, quad.hip.y - 3,
            quad.hip.x + 4, quad.hip.y + 2, quad.shoulder.x - 3, quad.shoulder.y + 3], C(P.main));
    b.poly([quad.shoulder.x - 3, quad.shoulder.y - 4, quad.shoulder.x + 3, quad.shoulder.y - 3.6,
            quad.hip.x + 4, quad.hip.y - 3, quad.hip.x - 1, quad.hip.y - 2], C(P.mainL));
    // 背刺
    for (var i = 0; i < 4; i++) {
      var t = i / 3;
      var x = quad.hip.x + (quad.shoulder.x - quad.hip.x) * t;
      var y = quad.hip.y + (quad.shoulder.y - quad.hip.y) * t;
      b.poly([x - 1.4, y - 4, x + 1.4, y - 4, x - 0.2, y - 7.5 - (1 - t) * 1.5], C(P.accD));
    }
  }

  /** 手臂（side: 'F' 前 / 'B' 后） */
  function drawArm(b, L, f, P, side) {
    var m = f.m;
    var isF = side === 'F';
    var sh = isF ? f.shR : f.shL, el = isF ? f.elR : f.elL, ha = isF ? f.haR : f.haL;
    var base = isF ? P.mainD : mul(P.subD, 0.9);
    var lit = isF ? P.main : P.sub;
    var dark = mul(base, 0.45);
    var armored = L.torso === 'plate' || L.torso === 'hulk';
    var sleeve = L.torso === 'robe';
    limb(b, sh.x, sh.y, m.armW + (sleeve ? 1.6 : 0.4), el.x, el.y, m.armW * 0.85, base, lit, dark);
    limb(b, el.x, el.y, m.armW * 0.9, ha.x, ha.y, m.armW * 0.76, base, lit, dark);
    if (armored) {
      // 护手
      b.circle(ha.x, ha.y, m.armW * 0.56, C(isF ? P.main : P.sub));
      b.circle(ha.x - 0.6, ha.y - 0.6, m.armW * 0.34, C(isF ? P.mainL : P.subL));
    } else {
      b.circle(ha.x, ha.y, m.armW * 0.5, C(isF ? P.skinD : mul(P.skinD, 0.85)));
      b.circle(ha.x - 0.5, ha.y - 0.6, m.armW * 0.3, C(isF ? P.skin : P.skinD));
    }
    if (sleeve) {
      // 宽袖：肘部挂下一片布，法系角色的关键剪影
      b.poly([el.x - 2.6, el.y - 1.5, el.x + 2.6, el.y - 1.5,
              ha.x + 3.2, ha.y + 1.5, ha.x - 1.2, ha.y + 2.5], C(isF ? P.main : P.sub));
      b.poly([el.x - 2.6, el.y - 1.5, el.x - 0.4, el.y - 1.5,
              ha.x + 0.6, ha.y + 2, ha.x - 1.2, ha.y + 2.5], C(isF ? P.mainL : P.subL));
    }
  }

  /** 肩甲（重甲 / 巨躯才有）：压在肩关节上，是"宽肩"这条剪影的来源 */
  function drawPauldron(b, L, f, P, side) {
    if (L.torso !== 'plate' && L.torso !== 'hulk') return;
    if (L.pauldron === 'none') return;
    var m = f.m;
    var isF = side === 'F';
    var sh = isF ? f.shR : f.shL;
    var base = isF ? P.main : P.sub;
    var r = m.shHalf * 0.46 + 0.4;
    var big = L.pauldron === 'layered' || L.pauldron === 'spike';
    if (big) r += 0.4;
    b.ellipse(sh.x, sh.y + 1.4, r, r * 0.74, C(mul(base, 0.7)));
    b.ellipse(sh.x, sh.y + 0.8, r - 0.9, r * 0.56, C(isF ? P.main : P.subL));
    b.ellipse(sh.x - r * 0.3, sh.y - 0.2, r * 0.36, r * 0.22, C(isF ? P.mainL : P.subL));
    if (L.pauldron === 'spike') {
      b.poly([sh.x - 1.6, sh.y - 2.5, sh.x + 1.6, sh.y - 2.5, sh.x, sh.y - 6.5], C(P.accD));
    }
    if (L.pauldron === 'layered') {
      b.hspan(sh.x - r + 1, sh.x + r - 1, sh.y + 1.2, C(mul(base, 0.5)));
      b.hspan(sh.x - r + 2, sh.x + r - 2, sh.y + 2.2, C(P.accD));
    }
  }

  // ============================================================
  //  部件：头（18 种头饰）
  //  ------------------------------------------------------------
  //  64px 下头部只有 12~14px，能放的信息很少，所以每个头只做三件事：
  //  ① 一个认得出的外轮廓（角 / 冠 / 尖帽 / 兜帽 / 羽）；
  //  ② 一张有明暗的脸或面罩（受光在左上）；
  //  ③ 两点发光眼睛 —— 暗底里这是唯一能瞬间找到"它朝哪"的东西。
  // ============================================================
  function arcPts(cx, cy, r, a0, a1, steps) {
    var out = [];
    steps = steps || 10;
    for (var i = 0; i <= steps; i++) {
      var a = a0 + (a1 - a0) * (i / steps);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
  }

  /** 脖子 + 脸（不含眼睛：眼睛一律最后画，免得被头盔盖住） */
  function faceBase(b, f, P, opts) {
    var r = f.m.headR, x = f.headX, y = f.headY;
    opts = opts || {};
    b.rect(x - 1.3, y + r - 1.2, x + 1.3, y + r + 2.2, C(P.skinD));
    b.ellipse(x + 0.5, y + 0.7, r - 0.2, r * 0.98, C(P.skin));
    b.ellipse(x + 1.3, y + 0.2, r - 2.2, r - 2.8, C(P.skinL));
    if (opts.beard) {
      b.poly([x - r * 0.8, y + r * 0.2, x + r * 0.9, y + r * 0.2,
              x + r * 0.6, y + r * 1.5, x - r * 0.6, y + r * 1.35], C(P.hair));
      b.poly([x - r * 0.6, y + r * 0.3, x + r * 0.3, y + r * 0.3,
              x + r * 0.2, y + r * 1.2, x - r * 0.4, y + r * 1.15], C(add(P.hair, 0.16)));
    }
  }

  /** 眼睛：暗窝 + 1px 亮芯。暗底里这是唯一能一眼看出"它朝哪"的东西 */
  function drawEyes(b, f, P, style) {
    var r = f.m.headR, x = f.headX, y = f.headY;
    var ey = y + 0.9;
    var ex1 = x + r * 0.22, ex2 = x - r * 0.34;
    function socket(cx, w) {
      b.rect(cx - 0.6, ey - 0.8, cx + w, ey + 0.9, C(0x0a0b12));
    }
    if (style === 'glow') {
      b.rect(ex1 - 0.4, ey - 0.4, ex1 + 2.2, ey + 1, C(0x101018));
      b.rect(ex1, ey - 0.2, ex1 + 1.3, ey + 0.7, C(P.eye));
      b.rect(ex2 - 0.2, ey - 0.4, ex2 + 1.4, ey + 0.7, C(P.eye, 0.9));
    } else if (style === 'void') {
      b.rect(ex1, ey - 0.3, ex1 + 1.4, ey + 0.6, C(P.eye));
      b.rect(ex2, ey - 0.3, ex2 + 1.1, ey + 0.5, C(P.eye, 0.65));
    } else {
      socket(ex1, 1.6); socket(ex2, 1.4);
      b.rect(ex1 + 0.2, ey - 0.3, ex1 + 1.3, ey + 0.5, C(P.eye));
      b.rect(ex2 + 0.2, ey - 0.3, ex2 + 1.2, ey + 0.4, C(P.eye, 0.85));
    }
    if (style !== 'none') {
      // 眉（一条 1px 暗线，给脸一点表情）
      b.hspan(x - r * 0.7, x + r * 0.6, Math.round(ey - 1.2), C(mul(P.dark, 1.1)));
    }
  }

  function drawHead(b, L, f, P) {
    var t = L.head || 'helm';
    var fn = HEADS[t] || HEADS.helm;
    fn(b, L, f, P);
  }

  var HEADS = {
    /* 战士 / 铁壁兵：尖顶盔（穹顶 + 眉檐 + 鼻梁护条 + 护颊），眼睛露在缝里 */
    helm: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      faceBase(b, f, P);
      // 护颊（贴在脸的两侧）
      b.poly([x - r - 0.6, y - 0.6, x - r * 0.5, y - 0.6, x - r * 0.5, y + r * 0.75, x - r - 0.2, y + r * 0.5], C(P.mainD));
      b.poly([x + r + 0.6, y - 0.6, x + r * 0.55, y - 0.6, x + r * 0.55, y + r * 0.8, x + r + 0.2, y + r * 0.55], C(P.mainDD));
      // 穹顶：只盖到眉线
      var pts = arcPts(x, y + 0.2, r + 0.9, Math.PI, Math.PI * 2, 12);
      pts.push([x + r + 0.9, y - 0.6], [x - r - 0.9, y - 0.6]);
      b.poly(pts, C(P.mainD));
      var pts2 = arcPts(x - 0.4, y - 0.2, r + 0.1, Math.PI, Math.PI * 2, 12);
      pts2.push([x + r + 0.1, y - 0.8], [x - r + 0.2, y - 0.8]);
      b.poly(pts2, C(P.main));
      b.poly(arcPts(x - 1.2, y - 0.4, r - 1.8, Math.PI * 1.05, Math.PI * 1.7, 8).concat(
        [[x - 1.4, y - 0.8], [x - 0.2, y - 0.8]]), C(P.mainL));
      // 眉檐（一道压住眼睛的暗边）+ 鼻梁护条
      b.hspan(x - r - 1, x + r + 1, y - 0.4, C(mul(P.main, 0.42)));
      b.rect(x + r * 0.1, y - 0.4, x + r * 0.1 + 1.4, y + r * 0.85, C(P.mainL));
      b.rect(x + r * 0.1, y - 0.4, x + r * 0.1 + 1.4, y - 0.1, C(P.mainLL));
      drawEyes(b, f, P);
      // 顶饰
      if ((L.extras || []).indexOf('plume') >= 0) {
        b.poly([x - 1, y - r - 1.2, x + 1.2, y - r - 1.2, x - 1.2, y - r - 6.2, x - 3.2, y - r - 3.4], C(P.acc));
        b.poly([x - 0.8, y - r - 1.2, x + 0.8, y - r - 1.2, x - 1, y - r - 4.8, x - 2.2, y - r - 2.8], C(P.accL));
      } else {
        b.rect(x - 0.9, y - r - 2.2, x + 0.9, y - r - 0.8, C(P.accD));
        b.rect(x - 0.4, y - r - 2.2, x + 0.4, y - r - 1.2, C(P.acc));
      }
    },

    /* 守护者 / 精英守卫：桶盔（只有一道十字缝，没有脸） */
    greathelm: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.rect(x - 1.3, y + r - 1.2, x + 1.3, y + r + 2.2, C(P.skinD));
      var pts = arcPts(x, y - 0.4, r + 1.1, Math.PI, Math.PI * 2, 12);
      pts.push([x + r + 1.1, y + r * 0.9], [x - r - 1.1, y + r * 0.9]);
      b.poly(pts, C(P.mainDD));
      b.poly(arcPts(x - 0.4, y - 0.6, r + 0.5, Math.PI, Math.PI * 2, 12).concat(
        [[x + r + 0.5, y + r * 0.82], [x - r + 0.2, y + r * 0.82]]), C(P.mainD));
      b.poly(arcPts(x - 1.6, y - 0.8, r - 1.4, Math.PI * 1.05, Math.PI * 1.7, 8).concat(
        [[x - 1.4, y + 1], [x - 2.2, y + 1]]), C(P.main));
      // 十字缝
      b.rect(x - 0.5, y - r + 0.6, x + 0.5, y + r * 0.85, C(0x0a0b12));
      b.rect(x - r + 0.2, y + 0.2, x + r - 0.2, y + 1.2, C(0x0a0b12));
      b.rect(x - r + 0.2, y + 0.2, x + r - 0.2, y + 0.5, C(mul(P.acc, 0.6)));
      // 眉檐
      b.hspan(x - r - 1, x + r + 1, y - 0.6, C(P.mainL));
      b.hspan(x - r - 1, x + r + 1, y + 1.6, C(P.mainDD));
      if ((L.extras || []).indexOf('plume') >= 0) {
        b.poly([x - 0.8, y - r - 1.4, x + 1.4, y - r - 1.4, x - 0.6, y - r - 6.6, x - 3, y - r - 3.8], C(P.acc));
        b.poly([x - 0.4, y - r - 1.4, x + 1, y - r - 1.4, x - 0.8, y - r - 5, x - 2.2, y - r - 3.2], C(P.accL));
      }
    },

    /* 圣骑士：带翼头盔（白羽向两侧张开） */
    wingHelm: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      faceBase(b, f, P);
      var pts = arcPts(x, y + 0.2, r + 0.6, Math.PI, Math.PI * 2, 12);
      pts.push([x + r + 0.6, y - 0.8], [x - r - 0.6, y - 0.8]);
      b.poly(pts, C(P.mainD));
      b.poly(arcPts(x - 0.5, y - 0.2, r - 0.1, Math.PI, Math.PI * 2, 12).concat(
        [[x + r - 0.1, y - 0.9], [x - r + 0.1, y - 0.9]]), C(P.main));
      b.poly(arcPts(x - 1.4, y - 0.4, r - 2, Math.PI * 1.05, Math.PI * 1.7, 8).concat(
        [[x - 1.4, y - 1], [x - 0.2, y - 1]]), C(P.mainL));
      // 两片翼
      for (var s = -1; s <= 1; s += 2) {
        b.poly([x + s * (r - 0.2), y - 2, x + s * (r + 1.6), y - 4.2,
                x + s * (r + 4.6), y - 8.4, x + s * (r + 3), y - 2.6, x + s * (r + 2), y + 0.2], C(P.accL));
        b.poly([x + s * (r - 0.1), y - 1.6, x + s * (r + 1.2), y - 3.2,
                x + s * (r + 3.2), y - 6.4, x + s * (r + 2.2), y - 1.8], C(P.accL));
      }
      b.hspan(x - r - 0.6, x + r + 0.6, y - 0.6, C(mul(P.main, 0.42)));
      b.rect(x + 0.4, y - r + 0.4, x + 2.2, y - r + 2, C(P.acc));
      drawEyes(b, f, P);
    },

    /* 游侠：皮帽 + 一根长羽 */
    featherCap: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      faceBase(b, f, P);
      // 头发从帽檐下露出
      b.ellipse(x - r * 0.55, y + r * 0.25, r * 0.85, r * 0.75, C(P.hair));
      var pts = arcPts(x, y - 0.4, r + 0.7, Math.PI, Math.PI * 2, 12);
      pts.push([x + r + 1.2, y - 0.2], [x - r - 1.2, y - 0.2]);
      b.poly(pts, C(P.subDD));
      b.poly(arcPts(x - 0.4, y - 0.8, r - 0.1, Math.PI * 1.02, Math.PI * 1.8, 8).concat(
        [[x - 0.4, y - 0.4], [x - r + 0.2, y - 0.4]]), C(P.sub));
      b.hspan(x - r - 1.2, x + r + 1.2, y - 0.2, C(mul(P.sub, 0.4)));
      drawEyes(b, f, P);
      // 长羽
      b.poly([x - r * 0.3, y - r * 0.4, x - r * 1.6, y - r - 5, x - r * 3, y - r - 6.2,
              x - r * 2, y - r - 2.2], C(P.accD));
      b.poly([x - r * 0.5, y - r * 0.6, x - r * 1.6, y - r - 4.2, x - r * 2.5, y - r - 5,
              x - r * 1.8, y - r - 2.4], C(P.acc));
      b.hspan(x - r * 0.8, x + r * 0.8, y + r * 0.5, C(mul(P.dark, 1.3)));
    },

    /* 刺客：兜帽（脸藏在阴影里，只有眼睛亮） */
    hood: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.rect(x - 1.3, y + r - 1.2, x + 1.3, y + r + 2.2, C(P.skinD));
      b.ellipse(x + 0.5, y + 0.7, r - 0.4, r * 0.95, C(mul(P.dark, 1.05)));
      b.ellipse(x + 0.4, y + 1.2, r - 2, r - 2.2, C(mul(P.dark, 0.7)));
      // 兜帽：尖顶 + 披到肩
      b.poly([x - r - 1.4, y + r * 1.1, x - r - 0.6, y - r * 0.4, x - r * 0.2, y - r - 1.8,
              x + r * 0.6, y - r - 1.4, x + r + 0.9, y - r * 0.2, x + r + 1.2, y + r * 1.1,
              x + r * 0.5, y + r * 0.5, x - r * 0.5, y + r * 0.5], C(P.subDD));
      b.poly([x - r - 0.8, y + r * 0.8, x - r * 0.2, y - r * 0.6, x + r * 0.2, y - r - 1,
              x + r * 0.4, y - r * 0.3, x - r * 0.2, y + r * 0.8], C(P.sub));
      b.poly([x - r - 1.1, y + r * 0.2, x - r - 0.2, y - r * 0.5, x - r * 0.3, y + r * 0.5], C(P.subL));
      drawEyes(b, f, P, 'glow');
      if ((L.extras || []).indexOf('scarf') >= 0) {
        b.poly([x - r, y + r * 0.7, x - r - 3.4, y + r * 1.5, x - r - 2.2, y + r * 2.3, x - r * 0.6, y + r * 1.5], C(P.accD));
        b.poly([x - r * 0.9, y + r * 0.9, x - r - 2.6, y + r * 1.6, x - r - 1.8, y + r * 2, x - r * 0.7, y + r * 1.4], C(P.acc));
      }
    },

    /* 暗影 / 献祭者：无面兜帽（帽内是一片虚空，只有一道冷光） */
    facelessHood: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.rect(x - 1.3, y + r - 1.2, x + 1.3, y + r + 2.2, C(P.skinD));
      b.ellipse(x + 0.5, y + 0.9, r - 0.3, r * 0.95, C(0x06060c));
      b.ellipse(x + 0.5, y + 0.5, r - 1.4, r - 1.8, C(0x000000));
      b.poly([x - r - 1.6, y + r * 1.2, x - r - 0.6, y - r * 0.5, x - r * 0.2, y - r - 2,
              x + r * 0.6, y - r - 1.4, x + r + 1, y - r * 0.3, x + r + 1.3, y + r * 1.2,
              x + r * 0.5, y + r * 0.4, x - r * 0.5, y + r * 0.4], C(P.subDD));
      b.poly([x - r - 1, y + r * 0.9, x - r * 0.2, y - r * 0.7, x + r * 0.3, y - r - 1.1,
              x + r * 0.4, y - r * 0.4, x - r * 0.2, y + r * 0.9], C(P.sub));
      b.rect(x + r * 0.1, y + 0.2, x + 1.7, y + 1, C(P.acc));
      b.rect(x - 2.3, y + 0.2, x - 0.9, y + 1, C(P.acc, 0.7));
      b.hspan(x - r - 1, x - r * 0.2, y - r * 0.2, C(P.subL));
    },

    /* 法师：宽檐尖顶帽 */
    pointedHat: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      faceBase(b, f, P, { beard: false });
      drawEyes(b, f, P);
      // 帽檐
      b.ellipse(x, y - r * 0.5, r + 4, 2.6, C(P.mainDD));
      b.ellipse(x - 0.6, y - r * 0.5 - 1, r + 3.4, 1.8, C(P.mainD));
      b.ellipse(x - 1.6, y - r * 0.5 - 1.4, r + 1.4, 1, C(P.mainL));
      b.hspan(x - r - 4, x + r + 4, y - r * 0.5 + 2, C(mul(P.main, 0.35)));
      // 锥体：三段递减梯形
      var baseW = r + 2.2, yb = y - r * 0.5;
      var steps = [[baseW, 0, 3.6], [r * 1.3, -3.6, 3.4], [r * 0.6, -7, 3.2]];
      for (var i = 0; i < steps.length; i++) {
        var w0 = steps[i][0], dy = steps[i][1], h = steps[i][2];
        var w1 = i + 1 < steps.length ? steps[i + 1][0] : 0.6;
        b.poly([x - w0, yb + dy, x + w0, yb + dy, x + w1, yb + dy - h, x - w1, yb + dy - h], C(P.mainD));
        b.poly([x - w0, yb + dy, x - w0 * 0.1, yb + dy, x - w1 * 0.1, yb + dy - h, x - w1, yb + dy - h], C(P.main));
        if (w1 > 1.4) b.hspan(x - w1, x + w1, yb + dy - h, C(mul(P.main, 0.42)));
      }
      // 帽尖折向后面
      b.poly([x - 1.6, yb - 10, x + 0.6, yb - 11.4, x + 3.6, yb - 8.6, x + 0.8, yb - 9], C(P.mainDD));
      // 帽带 + 宝石
      b.hspan(x - r - 1.2, x + r + 1.2, yb - 3.4, C(P.accD));
      b.rect(x + 0.5, yb - 4.6, x + 2.2, yb - 2.6, C(P.acc));
      b.rect(x + 0.8, yb - 4.4, x + 1.4, yb - 3.6, C(0xffffff, 0.8));
    },

    /* 贤者：软帽 + 帽顶垂下的穗 */
    sageCap: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      faceBase(b, f, P, { beard: true });
      drawEyes(b, f, P);
      b.ellipse(x, y - r * 0.5, r + 1.8, 3.6, C(P.subDD));
      b.ellipse(x - 0.4, y - r * 0.7, r + 1.2, 2.8, C(P.sub));
      b.ellipse(x - 1.2, y - r * 0.9, r * 0.55, 1.3, C(P.subL));
      b.hspan(x - r - 2, x + r + 2, y - r * 0.5 + 2.8, C(mul(P.sub, 0.35)));
      b.hspan(x - r - 1.6, x + r + 1.6, y - r * 0.5 - 1.6, C(P.accD));
      // 垂穗
      b.tube(x - r * 0.7, y - r - 1.2, 2.2, x - r * 1.7, y - r * 2.4, 1.4, C(P.accD));
      b.circle(x - r * 1.8, y - r * 2.6, 1.3, C(P.acc));
      b.circle(x - r * 2, y - r * 2.8, 0.6, C(0xffffff));
    },

    /* 狂战士：光头 + 络腮胡 + 战疤 */
    bare: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      faceBase(b, f, P);
      // 头皮（贴到眉上）
      b.poly(arcPts(x, y + 0.4, r + 0.2, Math.PI, Math.PI * 2, 10).concat(
        [[x + r + 0.2, y - 1], [x - r - 0.2, y - 1]]), C(P.skin));
      b.poly(arcPts(x - 1, y + 0.2, r - 1, Math.PI * 1.05, Math.PI * 1.7, 8).concat(
        [[x - 1, y - 1], [x - 0.4, y - 1]]), C(P.skinL));
      drawEyes(b, f, P);
      // 络腮胡
      b.poly([x - r * 0.95, y + r * 0.15, x + r * 0.75, y + r * 0.15,
              x + r * 0.55, y + r * 1.5, x - r * 0.7, y + r * 1.4], C(P.hair));
      b.poly([x - r * 0.75, y + r * 0.3, x + r * 0.2, y + r * 0.3,
              x + r * 0.1, y + r * 1.25, x - r * 0.55, y + r * 1.2], C(add(P.hair, 0.2)));
      // 疤
      b.tube(x + r * 0.45, y - r * 0.55, 0.9, x + r * 0.8, y + r * 0.15, 0.9, C(0xc05a58));
      if ((L.extras || []).indexOf('fur') >= 0) {
        b.poly([x - 1.2, y - r - 0.2, x + 1.2, y - r - 0.2, x - 0.4, y - r - 2.6, x - 2.2, y - r - 1.4], C(P.hair));
      }
    },

    /* 黑暗爪牙：兽头（吻部前伸 + 獠牙 + 一对耳角） */
    beast: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.ellipse(x, y + 0.6, r + 0.2, r * 0.92, C(P.mainDD));
      b.ellipse(x - 0.4, y, r - 0.8, r * 0.72, C(P.mainD));
      // 吻部
      b.poly([x + r * 0.1, y + 0.4, x + r + 3.2, y + 1.6, x + r + 3, y + 3.4, x + r * 0.1, y + 3.2], C(P.main));
      b.poly([x + r * 0.1, y + 0.4, x + r + 2.4, y + 1.3, x + r + 2.2, y + 2, x + r * 0.1, y + 1.8], C(P.mainL));
      b.rect(x + r + 1.6, y + 0.8, x + r + 2.8, y + 1.6, C(0x1a0f14));
      // 獠牙
      b.poly([x + r + 1.4, y + 3, x + r + 2.6, y + 3, x + r + 2, y + 5.4], C(0xf0e8e0));
      b.poly([x + r + 0.2, y + 3, x + r + 1.2, y + 3, x + r + 0.7, y + 5], C(0xe8e0d8));
      // 耳角
      b.poly([x - r * 0.5, y - r * 0.6, x + r * 0.4, y - r * 0.6, x - r * 0.5, y - r - 4.2], C(P.accD));
      b.poly([x - r * 0.2, y - r * 0.6, x + r * 0.2, y - r * 0.6, x - r * 0.4, y - r - 3.2], C(P.acc));
      // 竖瞳
      b.rect(x + r * 0.25, y - 1.6, x + r * 0.25 + 2.2, y + 0.8, C(0x0a0a10));
      b.rect(x + r * 0.35, y - 1.2, x + r * 0.35 + 1, y + 0.3, C(P.eye));
      b.rect(x - 2.2, y - 1.2, x - 0.8, y + 0.4, C(P.eye, 0.85));
    },

    /* 织网者：蛛形头（六眼 + 一对螯肢 + 绒毛） */
    spider: function (b, L, f, P) {
      var r = f.m.headR * 0.9, x = f.headX, y = f.headY;
      b.ellipse(x, y + 0.6, r * 0.92, r * 0.8, C(P.mainDD));
      b.ellipse(x - 0.4, y, r * 0.72, r * 0.56, C(P.mainD));
      // 螯肢
      b.poly([x + r * 0.5, y + 1.4, x + r * 0.9, y + 1.2, x + r * 0.2, y + 5.4, x - r * 0.1, y + 3.4], C(P.accD));
      b.poly([x + r * 0.2, y + 1.6, x + r * 0.6, y + 1.4, x + r * 0.1, y + 4.4], C(P.acc));
      // 六眼：两排
      var eyes = [[-2.4, -0.6], [0.2, -1.0], [2.4, -0.4], [-1.4, 1.4], [0.8, 1.6], [2.6, 1.2]];
      for (var i = 0; i < eyes.length; i++) {
        b.rect(x + eyes[i][0] - 0.4, y + eyes[i][1] - 0.4, x + eyes[i][0] + 0.6, y + eyes[i][1] + 0.6, C(0x06100a));
        b.px(x + eyes[i][0], y + eyes[i][1], C(P.eye));
      }
      // 绒毛
      for (var k = 0; k < 4; k++) {
        b.px(x - r * 0.6 + k * 1.6, y - r * 0.7, C(P.acc, 0.5));
      }
    },

    /* 骷髅骑兵：骷髅（黑眼窝 + 牙） */
    skull: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.rect(x - 1.1, y + r - 1.2, x + 1.1, y + r + 2.2, C(P.mainD));
      b.ellipse(x + 0.4, y + 0.2, r - 0.1, r * 0.94, C(P.mainL));
      b.ellipse(x + 1.2, y - 0.2, r - 2.4, r - 2.8, C(add(P.main, 0.28)));
      b.ellipse(x + r * 0.16, y + 0.4, 2, 2.2, C(0x08080e));
      b.ellipse(x - r * 0.62, y + 0.4, 1.7, 2, C(0x08080e));
      b.rect(x + r * 0.2, y + 0.2, x + r * 0.2 + 1.1, y + 1.4, C(P.eye));
      b.rect(x - r * 0.62, y + 0.2, x - r * 0.62 + 0.9, y + 1.2, C(P.eye, 0.75));
      b.poly([x + 0.8, y + 2.4, x + 2.2, y + 2.4, x + 1.5, y + 3.8], C(0x08080e));
      b.rect(x - r * 0.45, y + r * 0.45, x + r * 0.6, y + r * 0.8, C(P.mainD));
      for (var i = 0; i < 4; i++) {
        var tx = x - r * 0.36 + i * (r * 0.38);
        b.rect(tx, y + r * 0.45, tx + 0.6, y + r * 0.8, C(P.mainLL));
      }
      b.hspan(x - r * 0.4, x + r * 0.5, y + r * 0.84, C(P.mainD));
    },

    /* 死尸：半边烂掉的脸 */
    rot: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.rect(x - 1.3, y + r - 1.2, x + 1.3, y + r + 2.2, C(P.skinD));
      b.ellipse(x + 0.5, y + 0.6, r - 0.2, r * 0.98, C(P.skin));
      b.ellipse(x + 1.2, y, r - 2.4, r - 2.8, C(P.skinL));
      b.ellipse(x - r * 0.6, y + r * 0.3, r * 0.55, r * 0.65, C(mul(P.skin, 0.55)));
      b.rect(x - r * 0.75, y + 1.4, x - r * 0.25, y + r * 0.55, C(0x1e1616, 0.75));
      b.rect(x - r * 0.55, y + r * 0.6, x - r * 0.15, y + r * 0.95, C(0xdcd4c4));
      // 一大一小两只眼
      b.ellipse(x + r * 0.2, y + 0.5, 2.4, 2.4, C(0x120c08));
      b.rect(x + r * 0.2, y + 0.2, x + r * 0.2 + 1.4, y + 1.6, C(P.eye));
      b.rect(x - 2.4, y + 0.7, x - 1.1, y + 1.3, C(P.eye, 0.55));
      // 掉下来的下颌
      b.poly([x - 0.4, y + r * 0.4, x + r * 0.8, y + r * 0.5,
              x + r * 0.6, y + r * 1.25, x - 0.2, y + r * 1.15], C(mul(P.skin, 0.82)));
      b.hspan(x - 0.2, x + r * 0.7, y + r * 0.52, C(0x181210));
    },

    /* 岩浆行者：烧红的岩块头（裂缝透光） */
    molten: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.ellipse(x, y + 0.4, r + 0.1, r * 0.94, C(P.mainDD));
      b.ellipse(x - 0.4, y - 0.4, r - 1.2, r * 0.72, C(P.mainD));
      b.tube(x - r * 0.6, y - r * 0.4, 1.4, x - r * 0.1, y + r * 0.6, 1.2, C(P.glow));
      b.tube(x + r * 0.2, y - r * 0.6, 1.2, x + r * 0.6, y + r * 0.3, 1, C(P.glow));
      b.tube(x - r * 0.2, y + r * 0.2, 1.2, x + r * 0.4, y + r * 0.7, 1, C(P.acc));
      b.ellipse(x + r * 0.2, y + 0.2, 1.8, 1.4, C(0x000000));
      b.ellipse(x + r * 0.2, y + 0.2, 1.2, 1, C(P.eye));
      b.ellipse(x - 2, y + 0.2, 1.4, 1.2, C(P.eye, 0.85));
      b.poly([x - r * 0.6, y - r * 0.6, x - r * 0.1, y - r * 0.9, x - r * 0.5, y - r - 2.4], C(P.mainDD));
    },

    /* 影：兜帽里什么都没有，只有雾 */
    wisp: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.ellipse(x + 0.4, y + 0.7, r - 0.4, r * 0.9, C(0x05050a));
      b.poly([x - r - 1.2, y + r * 1.4, x - r - 0.6, y - r * 0.4, x - r * 0.2, y - r - 1.8,
              x + r * 0.8, y - r - 1.2, x + r + 1, y - r * 0.2, x + r + 1.2, y + r * 1.4,
              x + r * 0.2, y + r * 0.4, x - r * 0.5, y + r * 0.5], C(P.mainDD));
      b.poly([x - r - 0.4, y + r * 0.8, x - r * 0.2, y - r * 0.6, x + r * 0.4, y - r - 1,
              x + r * 0.4, y - r * 0.2, x - r * 0.1, y + r * 0.6], C(P.mainD));
      b.rect(x + r * 0.1, y + 0.1, x + 1.6, y + 1, C(P.eye));
      b.rect(x - 2.2, y + 0.1, x - 0.9, y + 0.9, C(P.eye, 0.65));
      b.ellipse(x + 0.4, y + r * 0.9, r * 0.8, 1.6, C(P.acc, 0.20));
    },

    /* 死灵法师：兜帽 + 骨面 */
    necroMask: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.poly([x - r - 1.4, y + r * 1.2, x - r - 0.4, y - r * 0.8, x - r * 0.2, y - r - 2,
              x + r * 0.8, y - r - 1.4, x + r + 1.1, y - r * 0.2, x + r + 1.2, y + r * 1.2,
              x + r * 0.2, y + r * 0.6, x - r * 0.5, y + r * 0.6], C(P.subDD));
      b.poly([x - r - 0.8, y + r * 0.9, x - r * 0.2, y - r * 0.6, x + r * 0.4, y - r - 0.8,
              x + r * 0.4, y - r * 0.2, x - r * 0.1, y + r * 0.8], C(P.sub));
      b.poly([x - r * 0.5, y - r * 0.5, x + r * 0.6, y - r * 0.5,
              x + r * 0.5, y + r * 0.7, x + 0.2, y + r * 0.95, x - r * 0.4, y + r * 0.62], C(0xd8d4c4));
      b.ellipse(x + r * 0.2, y + 0.3, 1.4, 1.6, C(0x0a0a10));
      b.ellipse(x - r * 0.24, y + 0.3, 1.2, 1.4, C(0x0a0a10));
      b.rect(x + r * 0.22, y + 0.1, x + r * 0.22 + 0.9, y + 0.9, C(P.acc));
      b.rect(x - r * 0.24, y + 0.1, x - r * 0.24 + 0.8, y + 0.8, C(P.acc, 0.8));
      b.hspan(x - r * 0.4, x + r * 0.4, y + r * 0.58, C(0x8a8a7a));
    },

    /* 层主：王冠 + 双角 + 面甲 */
    hornedCrown: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      faceBase(b, f, P);
      // 面甲：只留一道发光的眼缝
      b.poly([x - r - 0.5, y - 0.2, x + r + 0.5, y - 0.2,
              x + r + 0.3, y + r * 0.9, x - r * 0.3, y + r * 0.9], C(P.mainD));
      b.hspan(x - r - 0.2, x + r + 0.2, y + r * 0.5, C(P.mainDD));
      drawEyes(b, f, P, 'glow');
      // 双角：从两颊外侧向上外张开（贴着头颅走，不再像"提手"）
      var horn = [[-1, -1], [1, -1]];
      for (var h = 0; h < 2; h++) {
        var sgn = horn[h][0];
        var bx = x + sgn * (r * 0.75), by = y - r * 0.15;
        b.tube(bx, by, 3.2, bx + sgn * 2.4, by - 3.4, 2.4, C(P.accD));
        b.tube(bx + sgn * 2.4, by - 3.4, 2.4, bx + sgn * 3.4, by - 6.6, 1.2, C(P.accD));
        b.tube(bx + sgn * 3.4, by - 6.6, 1.2, bx + sgn * 2.2, by - 8.6, 0.7, C(P.acc));
        b.tube(bx, by - 0.4, 0.9, bx + sgn * 2.2, by - 3.2, 0.7, C(P.acc));
      }
      // 冠带 + 三个尖（中间最高）
      var cw = r + 0.6, bandY = y - r - 0.2;
      b.rect(x - cw, bandY - 1.6, x + cw, bandY + 0.8, C(P.accD));
      b.hspan(x - cw, x + cw, bandY - 1.6, C(P.acc));
      var spikes = [[-1, 3.2], [0, 5.4], [1, 3.2]];
      for (var i = 0; i < spikes.length; i++) {
        var px = x + spikes[i][0] * (cw * 0.62);
        var hh = spikes[i][1];
        b.poly([px - 1.8, bandY - 1.4, px + 1.8, bandY - 1.4, px, bandY - 1.4 - hh], C(P.accD));
        b.poly([px - 1.2, bandY - 1.4, px + 0.2, bandY - 1.4, px, bandY - 1 - hh * 0.7], C(P.acc));
      }
      b.rect(x - 1, bandY - 0.4, x + 1, bandY + 0.6, C(0xd02040));
    },

    /* 影之皇：鹿角王冠 */
    crownAntlers: function (b, L, f, P) {
      var r = f.m.headR, x = f.headX, y = f.headY;
      b.poly([x - r - 1.6, y + r * 1.4, x - r - 0.6, y - r * 0.6, x - r * 0.2, y - r - 1.6,
              x + r * 0.6, y - r - 1.2, x + r + 1.1, y - r * 0.2, x + r + 1.3, y + r * 1.4,
              x + r * 0.2, y + r * 0.5, x - r * 0.7, y + r * 0.5], C(P.subDD));
      b.poly([x - r - 1, y + r * 1, x - r * 0.2, y - r * 0.8, x + r * 0.4, y - r - 1,
              x + r * 0.4, y - r * 0.2, x - r * 0.2, y + r * 1], C(P.sub));
      b.rect(x + r * 0.15, y + 0.1, x + 1.8, y + 1, C(P.eye));
      b.rect(x - 2.2, y + 0.1, x - 0.8, y + 1, C(P.eye, 0.7));
      for (var s = -1; s <= 1; s += 2) {
        var bx = x + s * (r * 0.5), by = y - r - 1;
        // 主枝：先外张再上举
        b.tube(bx, by, 2.4, bx + s * 3.4, by - 3.2, 1.9, C(mul(P.acc, 0.62)));
        b.tube(bx + s * 3.4, by - 3.2, 1.9, bx + s * 4.2, by - 7.6, 1.1, C(mul(P.acc, 0.62)));
        b.tube(bx + s * 4.2, by - 7.6, 1.1, bx + s * 3.0, by - 10.4, 0.6, C(P.acc));
        // 三根分叉
        b.tube(bx + s * 2.2, by - 2.2, 1.4, bx + s * 5.6, by - 2.6, 0.7, C(P.acc));
        b.tube(bx + s * 3.6, by - 4.6, 1.3, bx + s * 6.2, by - 6.2, 0.7, C(P.acc));
        b.tube(bx + s * 2.0, by - 0.6, 1.3, bx + s * 4.4, by + 1.2, 0.7, C(P.acc));
        // 高光
        b.px(bx + s * 2, by - 2, C(0xffffff, 0.6));
      }
      b.rect(x - 1, y - r + 0.2, x + 1, y - r + 1.6, C(P.acc));
    }
  };

  // ============================================================
  //  部件：武器 / 副手 / 附加件
  //  ------------------------------------------------------------
  //  武器全部在**局部坐标**里画（原点 = 握把，+x = 刃指向），再按姿态角度旋转，
  //  所以"抬起 → 挥出 → 收招"只是换个角度，不用给每把武器写四套形状。
  // ============================================================
  var WP_ANGLE = {
    rest: -0.95, carry: -0.55, wind: -2.30, wind2: -2.70,
    strike: 0.30, recover: -0.25, up: -1.45, aim: -0.10, thrust: 0.04
  };
  // 待机角度按武器分开：剑斜举在身前，长柄立起来，匕首反手向下，弓竖在侧
  var WP_REST = {
    sword: -0.95, glowSword: -0.95, greatsword: -1.05, axe: -1.75, dagger: 0.85,
    staff: -1.50, scythe: -1.52, spear: -1.15, halberd: -1.50,
    claws: 0.20, fist: 0.20, arm: 0.10
  };
  function wframe(hx, hy, ang) {
    var c = Math.cos(ang), s = Math.sin(ang);
    return {
      x: function (x, y) { return hx + x * c - y * s; },
      y: function (x, y) { return hy + x * s + y * c; },
      poly: function (pts) {
        var o = [];
        for (var i = 0; i < pts.length; i += 2) o.push(this.x(pts[i], pts[i + 1]), this.y(pts[i], pts[i + 1]));
        return o;
      },
      tube: function (b, x0, y0, w0, x1, y1, w1, col) {
        b.tube(this.x(x0, y0), this.y(x0, y0), w0, this.x(x1, y1), this.y(x1, y1), w1, C(col));
      },
      box: function (b, x0, y0, x1, y1, col) { b.poly(this.poly([x0, y0, x1, y0, x1, y1, x0, y1]), C(col)); }
    };
  }

  var STEEL = 0xb8c2d4, STEEL_L = 0xe8eef8, STEEL_D = 0x6a7488, GOLD = 0xd8b44a, GOLD_L = 0xf6e4a0;
  var WOOD = 0x6b4a2e, WOOD_L = 0x8f6840, LEATHER = 0x4a3424;

  var WEAPONS = {
    /* 长剑：刃 + 血槽 + 护手 + 缠绳握把 + 配重球 */
    sword: function (b, L, f, P, F) {
      F.tube(b, -3, 0, 3.2, -1, 0, 3.4, LEATHER);                 // 握把
      F.box(b, -1, -0.6, -0.2, 0.6, GOLD);                        // 环
      F.box(b, 0, -3.6, 1.6, 3.6, GOLD);                          // 护手
      F.box(b, 0, -3.6, 1.6, -3.0, GOLD_L);
      F.box(b, -4.4, -1.4, -3, 1.4, GOLD);                        // 配重球
      var blade = F.poly([1.4, -1.8, 12, -1.5, 17.5, 0, 12, 1.5, 1.4, 1.8]);
      b.poly(blade, C(STEEL_D));
      var mid = F.poly([1.4, -1.3, 12, -1.0, 16, -0.2, 1.4, -0.2]);
      b.poly(mid, C(STEEL));
      var edge = F.poly([1.4, 0.2, 16, 0.2, 17.5, 0, 12, 1.3, 1.4, 1.6]);
      b.poly(edge, C(STEEL_L));
      F.tube(b, 2.4, 0, 0.9, 13.5, 0, 0.7, mul(STEEL, 0.7));      // 血槽
    },

    /* 圣光剑：剑身自发光 + 两侧光晕 */
    glowSword: function (b, L, f, P, F) {
      var halo = F.poly([1, -3.4, 13, -3, 19, 0, 13, 3, 1, 3.4]);
      b.poly(halo, C(P.acc, 0.28));
      F.tube(b, -3, 0, 3.2, -1, 0, 3.4, LEATHER);
      F.box(b, 0, -3.8, 1.6, 3.8, P.accD);
      F.box(b, -4.4, -1.6, -3, 1.6, P.accD);
      var blade = F.poly([1.4, -1.9, 12.5, -1.6, 18, 0, 12.5, 1.6, 1.4, 1.9]);
      b.poly(blade, C(P.accD));
      b.poly(F.poly([1.4, -1.3, 12.5, -1.1, 16.5, -0.2, 1.4, -0.2]), C(P.acc));
      b.poly(F.poly([1.4, 0.2, 16.5, 0.2, 18, 0, 12.5, 1.4, 1.4, 1.7]), C(0xffffff));
      var tip = F.poly([15, -1.2, 18.4, 0, 15, 1.2]);
      b.poly(tip, C(0xffffff, 0.9));
    },

    /* 巨剑：宽刃 + 一对侧钩 */
    greatsword: function (b, L, f, P, F) {
      F.tube(b, -4, 0, 3.6, -1, 0, 3.8, LEATHER);
      F.box(b, -4.6, -1.8, -3.4, 1.8, P.accD);
      F.box(b, 0, -5, 1.8, 5, P.accD);
      F.box(b, 1.8, -5, 2.8, -1.2, P.acc);
      F.box(b, 1.8, 1.2, 2.8, 5, P.acc);
      var blade = F.poly([2.4, -3.2, 15, -2.8, 22, 0, 15, 2.8, 2.4, 3.2]);
      b.poly(blade, C(STEEL_D));
      b.poly(F.poly([2.4, -1.4, 14, -1.2, 19, 0, 2.4, 0]), C(STEEL));
      b.poly(F.poly([2.4, 1.4, 14, 1.2, 21, 0, 2.4, 0]), C(STEEL_L));
      F.tube(b, 3.4, 0, 1.1, 16, 0, 0.8, mul(STEEL, 0.62));
    },

    /* 斧：短柄 + 月牙斧头 + 背钩 */
    axe: function (b, L, f, P, F) {
      F.tube(b, -3, 0, 3.4, 14, 0, 2.8, WOOD);
      F.tube(b, -3, -1, 1.2, 13, -1, 1, WOOD_L);
      // 斧头：暗铁主体 + 一条亮刃口（原来整块亮银，远看是一团白）
      var head = F.poly([10, -2, 13, -8.6, 20, -7, 21.6, -1, 20, 4.6, 13, 6.6, 10, 2]);
      b.poly(head, C(mul(STEEL_D, 0.72)));
      b.poly(F.poly([11, -2, 13.4, -7.4, 19.4, -6, 20.8, -1, 19.4, 3.6, 11, 1.4]), C(STEEL_D));
      // 斧面上的一道受光面（斜着切，不是满铺）
      b.poly(F.poly([11.4, -5.2, 13.6, -6.8, 17, -6.2, 13.6, -3.4]), C(STEEL));
      // 刃口：只在外缘一条
      b.poly(F.poly([13, -8.4, 20, -6.8, 21.4, -1, 20, 4.4, 14.4, 6.2, 17.6, 0.4]), C(STEEL_L));
      b.poly(F.poly([17.6, -6.4, 20.6, -5.6, 21.2, -1, 19.6, 3.2, 17.8, 0.6]), C(0xffffff, 0.55));
      F.tube(b, 12, 0, 2.4, 12, 0, 2.4, GOLD);
    },

    /* 匕首：短刃，反手持 */
    dagger: function (b, L, f, P, F) {
      F.tube(b, -2.4, 0, 2.6, -1, 0, 2.8, LEATHER);
      F.box(b, -1, -2.4, 0, 2.4, P.accD);
      var blade = F.poly([0.4, -2.2, 7.4, -1.4, 10.6, 0, 7.4, 1.4, 0.4, 2.2]);
      b.poly(blade, C(STEEL_D));
      b.poly(F.poly([0.4, -1.2, 7.4, -0.8, 9.6, -0.2, 0.4, -0.2]), C(STEEL));
      b.poly(F.poly([0.4, 0.2, 9.6, 0.2, 10.6, 0, 7.4, 1.2, 0.4, 1.6]), C(STEEL_L));
    },

    /* 长弓：弓臂 + 弦 + 搭在弦上的箭（拉弓强度由 aim 控制） */
    bow: function (b, L, f, P, F, ang) {
      var aim = clamp(P.aim, 0, 1);
      b.tube(F.x(0, -9), F.y(0, -9), 2.6, F.x(0, -5), F.y(0, -5), 2.2, WOOD);
      b.tube(F.x(0, 5), F.y(0, 5), 2.2, F.x(0, 9), F.y(0, 9), 2.6, WOOD);
      var arc = [];
      for (var i = 0; i <= 12; i++) {
        var t = -1 + i / 6, a = t * 1.06;
        arc.push([Math.cos(a) * 4.2 - 1.4, Math.sin(a) * 10.2]);
      }
      var pts = [];
      for (var j = 0; j < arc.length; j++) pts.push(F.x(arc[j][0], arc[j][1]), F.y(arc[j][0], arc[j][1]));
      for (var k = arc.length - 1; k >= 0; k--) {
        var xx = arc[k][0] + 1.7;
        pts.push(F.x(xx, arc[k][1] * 0.98), F.y(xx, arc[k][1] * 0.98));
      }
      b.poly(pts, C(WOOD));
      for (var m = 1; m < arc.length - 1; m += 3) {
        b.tube(F.x(arc[m][0], arc[m][1]), F.y(arc[m][0], arc[m][1]), 2.4,
               F.x(arc[m][0] + 1.2, arc[m][1] * 0.98), F.y(arc[m][0] + 1.2, arc[m][1] * 0.98), 1.6, WOOD_L);
      }
      // 弦：拉满时向后凹
      var sx = -1.4 - aim * 5.2;
      b.tube(F.x(sx, -10), F.y(sx, -10), 0.9, F.x(sx, 10), F.y(sx, 10), 0.9, 0xd8d8e0);
      if (aim > 0.15) {
        b.tube(F.x(sx, 0), F.y(sx, 0), 0.9, F.x(4, 0), F.y(4, 0), 0.9, 0xd8d8e0);
        // 箭
        b.tube(F.x(-1, 0), F.y(-1, 0), 1.2, F.x(10, 0), F.y(10, 0), 1.2, 0x8a6a3a);
        b.poly(F.poly([10, -1.6, 13.6, 0, 10, 1.6]), C(STEEL_L));
      }
    },

    /* 法杖：长杆 + 顶端宝珠 + 缠绕的环 */
    staff: function (b, L, f, P, F) {
      F.tube(b, -5, 0, 2.8, 14, 0, 2.4, WOOD);
      F.tube(b, -5, -0.8, 1, 13, -0.8, 0.9, WOOD_L);
      for (var i = 0; i < 3; i++) F.tube(b, 2 + i * 4, 0, 2.8, 2.6 + i * 4, 0, 2.6, P.accD);
      // 顶端：托架 + 宝珠
      var hx = F.x(15.5, 0), hy = F.y(15.5, 0);
      b.poly(F.poly([13, -2.4, 16, -3.6, 19, -1.6, 18, 1.6, 14.6, 3.4, 13, 1.6]), C(P.accD));
      b.circle(hx, hy, 3.4, C(P.acc));
      b.circle(hx - 0.6, hy - 0.6, 2.2, C(P.accL));
      b.circle(hx - 1.1, hy - 1.1, 1, C(0xffffff));
      b.circle(hx, hy, 5.2, C(P.acc, 0.18));
    },

    /* 长镰：长杆 + 弯刃（刃在顶端向 +x 弯过去） */
    scythe: function (b, L, f, P, F) {
      F.tube(b, -6, 0, 2.6, 16, 0, 2.2, WOOD);
      F.tube(b, -6, -0.8, 1, 15, -0.8, 0.9, WOOD_L);
      var blade = F.poly([15, -1, 17, -8.4, 23.4, -7.2, 26, -3.4, 22.6, -0.8, 18, 1.6]);
      b.poly(blade, C(P.accD));
      b.poly(F.poly([16.4, -1.4, 17.8, -7.4, 22.6, -6.4, 23.6, -3.6, 19.4, -1.2]), C(P.acc));
      b.poly(F.poly([18, -6.6, 22.4, -5.8, 23.2, -3.6, 19.6, -2.2]), C(P.accL));
      F.tube(b, 14.4, -1.4, 2.4, 15.2, -3.4, 1.8, GOLD);
    },

    /* 长矛：长杆 + 叶形矛尖 + 绑绳 + 尾羽 */
    spear: function (b, L, f, P, F) {
      F.tube(b, -7, 0, 2.2, 17, 0, 1.8, WOOD);
      F.tube(b, -7, -0.7, 0.9, 16, -0.7, 0.8, WOOD_L);
      for (var i = 0; i < 2; i++) F.tube(b, 14 + i * 2.4, 0, 2.2, 14.4 + i * 2.4, 0, 2.1, GOLD);
      var tip = F.poly([16, 0, 20, -2.2, 26.4, 0, 20, 2.2]);
      b.poly(tip, C(STEEL_D));
      b.poly(F.poly([16, 0, 20, -1.2, 25, 0, 20, 0.6]), C(STEEL));
      b.poly(F.poly([19, 0.4, 25, 0, 20, 1.6]), C(STEEL_L));
      for (var k = 0; k < 2; k++) {
        b.poly(F.poly([-6.4, k ? 0.6 : -0.6, -2.4, k ? 1.6 : -1.6, -3.4, k ? 2.6 : -2.6]), C(P.acc));
      }
    },

    /* 重戟：长杆 + 斧头 + 顶刺 + 背钩（精英守卫的轮廓就是它） */
    halberd: function (b, L, f, P, F) {
      F.tube(b, -7, 0, 2.4, 18, 0, 2.0, WOOD);
      F.tube(b, -7, -0.7, 1, 17, -0.7, 0.9, WOOD_L);
      var axe = F.poly([12, -1.6, 13.4, -7.6, 20, -6, 21.4, -1.6, 13, 1.6]);
      b.poly(axe, C(P.accD));
      b.poly(F.poly([13, -1.4, 14, -6.6, 19.4, -5.2, 20.4, -1.6, 13.4, 1]), C(P.acc));
      b.poly(F.poly([14, -6, 19, -4.8, 19.8, -1.8, 14.6, -0.8]), C(P.accL));
      b.poly(F.poly([18.6, 0, 20, -1.4, 22.6, 4.6, 20.6, 4.2]), C(P.accD));   // 背钩
      b.poly(F.poly([18, -0.6, 24, 0, 18, 0.6]), C(STEEL_L));                   // 顶刺
    },

    /* 兽爪：从手背伸出三根弯钩 */
    claws: function (b, L, f, P, F) {
      for (var i = -1; i <= 1; i++) {
        var y0 = i * 2.2;
        b.poly(F.poly([0, y0 - 1.4, 6, y0 - 1.2, 9.6, y0 - 0.2, 6, y0 + 1.4, 0, y0 + 1.4]), C(P.accD));
        b.poly(F.poly([1.6, y0 - 1, 6.4, y0 - 0.9, 8.8, y0 - 0.2, 6.4, y0 + 0.4, 1.6, y0 + 0.8]), C(P.acc));
      }
    },

    /* 拳头：一只巨大的拳头（岩浆行者 / 狂战士） */
    fist: function (b, L, f, P, F) {
      var hx = F.x(2, 0), hy = F.y(2, 0);
      b.circle(hx, hy, 4.2, C(P.mainD));
      b.circle(hx - 0.4, hy - 0.6, 3.2, C(P.main));
      b.circle(hx - 0.2, hy - 1.2, 2, C(P.mainL));
      for (var i = -1; i <= 1; i++) b.rect(hx + 2 + i * 0.4, hy + i * 2.2 - 0.6, hx + 4.4, hy + i * 2.2 + 0.6, C(P.mainDD));
    },

    /* 死尸的手：伸出去的一整条手臂 */
    arm: function (b, L, f, P, F) {
      F.tube(b, 0, 0, 3.6, 12, 0, 2.8, P.skinD);
      F.tube(b, 0, -0.8, 1.2, 11, -0.8, 1, P.skin);
      var hx = F.x(13, 0), hy = F.y(13, 0);
      b.circle(hx, hy, 2.4, C(P.skinD));
      b.circle(hx - 0.4, hy - 0.6, 1.6, C(P.skin));
      for (var i = -1; i <= 1; i++) {
        b.tube(hx, hy + i * 1.6, 1.2, F.x(17, i * 2.2), F.y(17, i * 2.2), 0.9, P.skinD);
      }
    }
  };

  function drawWeapon(b, L, f, P) {
    var kind = L.weapon;
    if (!kind) return;
    if (kind === 'mirror') kind = 'sword';
    var fn = WEAPONS[kind];
    if (!fn) return;
    var ang;
    if (kind === 'bow') ang = 0;      // 弓竖直握在身前，拉弓强度由 aim 控制
    else if (P.wp === 'rest' || P.wp === 'carry') ang = (WP_REST[kind] != null ? WP_REST[kind] : WP_ANGLE.rest);
    else ang = WP_ANGLE[P.wp] != null ? WP_ANGLE[P.wp] : WP_ANGLE.rest;
    if (kind === 'claws' || kind === 'fist') ang = P.wp === 'strike' ? 0.5 : (P.wp === 'wind' ? -0.5 : 0.15);
    var hand = f.haR;
    var F = wframe(hand.x, hand.y, ang);
    fn(b, L, f, P, F, ang);
  }

  /* ---------------- 副手 ---------------- */
  var OFFHANDS = {
    /* 圆盾：偏心圆心 + 三颗铆钉 + 边缘亮圈 */
    roundShield: function (b, L, f, P) {
      var x = f.haL.x - 2.4, y = f.haL.y + 1.2, r = 6.0;
      b.circle(x, y, r + 0.6, C(mul(P.sub, 0.5)));
      b.circle(x, y, r, C(P.mainD));
      b.circle(x - 0.5, y - 0.5, r - 1.6, C(P.main));
      b.circle(x - 1.2, y - 1.4, r - 3.6, C(P.mainL));
      b.ring(x, y, r - 1.4, r - 0.2, C(P.accD));
      b.circle(x, y, 1.8, C(P.acc));
      for (var i = 0; i < 3; i++) {
        var a = -0.6 + i * (Math.PI * 2 / 3);
        b.px(x + Math.cos(a) * (r - 2.6), y + Math.sin(a) * (r - 2.6), C(P.accL));
      }
    },
    /* 塔盾：竖长的一块 + 顶部的缺口 + 徽记 */
    towerShield: function (b, L, f, P) {
      var x = f.haL.x - 3.4, y = f.haL.y - 3.5, hw = 4.4, hh = 12;
      b.poly([x - hw, y - hh, x + hw, y - hh, x + hw, y + hh * 0.4,
              x + hw * 0.5, y + hh, x - hw * 0.5, y + hh, x - hw, y + hh * 0.4], C(mul(P.sub, 0.5)));
      b.poly([x - hw + 1, y - hh + 1, x + hw - 1, y - hh + 1, x + hw - 1, y + hh * 0.36,
              x + hw * 0.4, y + hh - 1.4, x - hw * 0.4, y + hh - 1.4, x - hw + 1, y + hh * 0.36], C(P.main));
      b.poly([x - hw + 1, y - hh + 1, x - hw * 0.2, y - hh + 1, x - hw * 0.2, y + hh - 1.4, x - hw * 0.4, y + hh - 1.4, x - hw + 1, y + hh * 0.36], C(P.mainL));
      b.poly([x - 2.4, y - 4.4, x + 2.4, y - 4.4, x + 2.4, y + 2.4, x, y + 5.4, x - 2.4, y + 2.4], C(P.accD));
      b.poly([x - 1.4, y - 3.4, x + 1.4, y - 3.4, x + 1.4, y + 1.8, x, y + 3.8, x - 1.4, y + 1.8], C(P.acc));
      b.hspan(x - hw, x + hw, y - hh + 1, C(0xffffff, 0.3));
    },
    dagger: function (b, L, f, P) {
      var hand = f.haL, F = wframe(hand.x, hand.y, -2.4);
      WEAPONS.dagger(b, L, f, P, F);
    },
    axe: function (b, L, f, P) {
      var hand = f.haL, F = wframe(hand.x, hand.y, -2.4);
      WEAPONS.axe(b, L, f, P, F);
    },
    fist: function (b, L, f, P) {
      var hand = f.haL, F = wframe(hand.x, hand.y, 2.2);
      WEAPONS.fist(b, L, f, P, F);
    }
  };

  function drawOffhand(b, L, f, P) {
    var k = L.offhand;
    if (!k || k === 'mirror') return;
    var fn = OFFHANDS[k];
    if (fn) fn(b, L, f, P);
  }

  /* ---------------- 附加件（身后 / 身前） ---------------- */
  function extrasBack(b, L, f, P) {
    var m = f.m, cx = f.cx, ex = L.extras || [];
    if (ex.indexOf('aura') >= 0) {
      b.ellipse(cx, f.shY + m.torsoH * 0.5, m.halfW * 1.9, m.torsoH * 1.0, C(mul(P.acc, 0.5), 0.09));
      b.ellipse(cx, f.shY + m.torsoH * 0.5, m.halfW * 1.3, m.torsoH * 0.66, C(mul(P.acc, 0.6), 0.09));
    }
    if (ex.indexOf('cape') >= 0 || ex.indexOf('cloakShort') >= 0) {
      var long = ex.indexOf('cape') >= 0;
      var bottom = long ? Math.min(62, f.hipY + m.torsoH * 1.5) : f.hipY + 3;
      var sway = clamp(f.p ? f.p.legSwing : 0, -1, 1) * 2 + (f.p ? f.p.lean : 0) * 0.5;
      var topY = f.shY + 1;
      b.poly([cx - m.shHalf * 0.86, topY, cx + m.shHalf * 0.4, topY,
              cx + m.shHalf * (long ? 1.24 : 1.0) + sway, bottom,
              cx + m.shHalf * 0.14 + sway * 0.3, bottom - 3,
              cx - m.shHalf * (long ? 1.5 : 1.1) + sway * 0.4, bottom - 2], C(mul(P.cape, 0.44)));
      b.poly([cx - m.shHalf * 0.78, topY + 1, cx + m.shHalf * 0.16, topY + 1,
              cx + m.shHalf * 0.58 + sway, bottom - 3, cx - m.shHalf * 0.9 + sway * 0.3, bottom - 5], C(mul(P.cape, 0.72)));
      b.poly([cx - m.shHalf * 0.78, topY + 1, cx - m.shHalf * 0.3, topY + 1,
              cx - m.shHalf * 0.42 + sway * 0.2, bottom - 5, cx - m.shHalf * 0.9 + sway * 0.3, bottom - 7], C(P.cape));
    }
    if (ex.indexOf('tails') >= 0) {
      for (var t = 0; t < 3; t++) {
        var ty = f.hipY - 2 + t * 4;
        var tx = cx - m.halfW * 0.8;
        var len = 7 - t * 1.6;
        b.poly([tx, ty - 1.5, tx - len, ty - 4.5 - t, tx - len * 1.2, ty - 1, tx, ty + 2], C(P.main, 0.55 - t * 0.1));
        b.poly([tx, ty - 0.5, tx - len * 0.8, ty - 3.4 - t, tx - len, ty - 0.6, tx, ty + 1], C(P.acc, 0.28));
      }
    }
  }

  function extrasFront(b, L, f, P) {
    var m = f.m, cx = f.cx, ex = L.extras || [];
    if (ex.indexOf('halo') >= 0) {
      var hy = f.headY - m.headR - 5.4;
      b.ellipse(cx, hy, 5.6, 2.0, C(P.acc, 0.16));
      b.ring(cx, hy, 3.6, 4.8, C(P.acc, 0.5));
      b.ring(cx, hy - 0.4, 3.6, 4.4, C(P.accL, 0.7));
    }
    if (ex.indexOf('quiver') >= 0) {
      var qx = cx - m.shHalf * 0.9, qy = f.shY + 2;
      b.tube(qx, qy, 4.2, qx - 2.6, qy + 9, 3.6, C(mul(P.sub, 0.55)));
      b.tube(qx - 0.4, qy, 2.4, qx - 2.6, qy + 7.4, 2, C(P.sub));
      for (var i = 0; i < 3; i++) {
        b.tube(qx - 1 + i * 1.4, qy - 1, 1, qx - 2.4 + i * 1.4, qy - 5.4, 1, C(0xd8d8e0));
        b.poly([qx - 2.8 + i * 1.4, qy - 5.4, qx - 2.4 + i * 1.4, qy - 7.6, qx - 1.6 + i * 1.4, qy - 5.2], C(P.accD));
      }
    }
    if (ex.indexOf('orb') >= 0) {
      var ox = f.haL.x - 4, oy = f.shY - 2 + Math.sin(f.time * 1.3) * 1.4;
      b.circle(ox, oy, 5.2, C(P.acc, 0.16));
      b.circle(ox, oy, 3, C(P.accD));
      b.circle(ox, oy, 2.2, C(P.acc));
      b.circle(ox - 0.8, oy - 0.8, 1, C(0xffffff));
    }
    if (ex.indexOf('ghostOrbs') >= 0) {
      for (var g = 0; g < 4; g++) {
        var a = f.time * 0.8 + g * 1.7;
        var gx = cx + Math.cos(a) * (m.shHalf + 4.5);
        var gy = f.shY + 4 + Math.sin(a * 1.3) * 5.5 + g * 1.6;
        b.circle(gx, gy, 2.2, C(P.acc, 0.15));
        b.circle(gx, gy, 1.1, C(P.acc, 0.85));
      }
    }
    if (ex.indexOf('scroll') >= 0) {
      var sx = f.haL.x - 2, sy = f.haL.y - 2;
      b.tube(sx, sy, 3.6, sx - 3.4, sy - 6.4, 3.2, C(0xe8e0c8));
      b.rect(sx - 1.6, sy - 5.6, sx + 0.6, sy - 4.4, C(P.accD));
      b.circle(sx - 3.2, sy - 6.2, 1.6, C(0xd8ccb0));
    }
    if (ex.indexOf('ribs') >= 0) {
      // 脊柱 + 三道向右下弯的肋（只画前侧，不画整圈）
      b.rect(cx - 1, f.shY + 3, cx - 0.2, f.hipY - 1, C(P.main, 0.9));
      for (var r = 0; r < 3; r++) {
        var ry = f.shY + 5 + r * 3;
        var rr = 4.6 - r * 0.5;
        var a0 = -1.25, a1 = 0.95;
        for (var k2 = 0; k2 <= 6; k2++) {
          var a = a0 + (a1 - a0) * (k2 / 6);
          b.px(cx + Math.cos(a) * rr, ry + Math.sin(a) * rr * 0.8, C(P.mainLL, 0.85));
          b.px(cx + Math.cos(a) * (rr + 0.9), ry + Math.sin(a) * (rr + 0.9) * 0.8, C(P.mainD, 0.8));
        }
      }
    }
    if (ex.indexOf('tatter') >= 0) {
      for (var t2 = 0; t2 < 3; t2++) {
        var tx2 = cx - m.halfW * 0.6 + t2 * m.halfW * 0.6;
        b.poly([tx2 - 1.4, f.hipY - 1, tx2 + 1.4, f.hipY - 1,
                tx2 + 1 + (t2 - 1), f.hipY + 5 + t2, tx2 - 1.4 + (t2 - 1), f.hipY + 4], C(P.subD));
      }
    }
    if (ex.indexOf('cracks') >= 0) {
      b.tube(cx - 3, f.shY + 3, 1.2, cx + 2, f.shY + 9, 1, C(P.glow));
      b.tube(cx + 3, f.shY + 5, 1.2, cx + 1, f.shY + 12, 1, C(P.glow));
      b.tube(cx - 1, f.hipY - 6, 1, cx - 4, f.hipY - 1, 1, C(P.glow));
      b.ellipse(cx, f.hipY + 2, m.halfW * 0.9, 3, C(P.glow, 0.22));
    }
    if (ex.indexOf('runeTrim') >= 0) {
      for (var k = 0; k < 4; k++) {
        var rx = cx - m.halfW * 0.7 + k * m.halfW * 0.5;
        b.rect(rx, f.footY - 8, rx + 1, f.footY - 4, C(P.acc, 0.75));
      }
    }
  }

  /* ---------------- 特殊模式：翻滚 / 倒地 ---------------- */
  function paintRoll(b, look, p, P, m) {
    var cx = 32 + (p.lean || 0) * 0.3, cy = 49;
    var r = 12.5;
    b.ellipse(cx, cy, r, r * 0.96, C(P.mainD));
    b.ellipse(cx - 0.6, cy - 1, r - 1.6, r - 1.8, C(P.main));
    b.ellipse(cx - 2, cy - 3, r - 5.4, r - 6, C(P.mainL));
    // 团身：一道亮色的"背"弧 + 腰带
    var pts = arcPts(cx, cy + 1, r - 2.6, Math.PI * 1.1, Math.PI * 1.9, 10);
    b.poly(pts.concat([[cx - r + 3, cy + 3], [cx + r - 3, cy + 3]]), C(P.main, 0.9));
    b.rect(cx - r + 2, cy + 2, cx + r - 2, cy + 4, C(mul(P.sub, 0.5)));
    b.rect(cx - 1.5, cy + 2, cx + 1.5, cy + 4, C(P.acc));
    // 头（缩在球里，只露一块面甲与眼睛）
    b.ellipse(cx + 2, cy - 4, 5, 4.6, C(P.mainL));
    b.rect(cx + 2.4, cy - 5, cx + 4.6, cy - 3.6, C(P.eye));
    // 武器从球里探出来
    var hand = { x: cx + 7, y: cy + 3 };
    var F = wframe(hand.x, hand.y, 0.6);
    if (look.weapon && WEAPONS[look.weapon]) WEAPONS[look.weapon](b, look, { p: p, m: m, haR: hand }, P, F, 0.6);
  }

  function paintDead(b, look, p, P, m) {
    // 侧躺：躯干横在 y≈54，头在左，腿朝右
    var y = 54, x0 = 20;
    b.poly([x0, y - 5, x0 + 16, y - 6, x0 + 18, y + 3, x0 + 2, y + 4], C(P.mainD));
    b.poly([x0 + 1, y - 4, x0 + 15, y - 5, x0 + 16, y + 1, x0 + 2, y + 2], C(P.main));
    b.hspan(x0 + 2, x0 + 14, y - 3, C(P.mainL));
    // 腰甲 / 腰带
    b.rect(x0 + 9, y - 5, x0 + 13, y + 3, C(mul(P.sub, 0.5)));
    // 腿：两条向右摊开
    b.tube(x0 + 16, y - 1, 4.4, x0 + 26, y + 2, 3.6, C(P.mainD));
    b.tube(x0 + 16, y + 1, 4, x0 + 24, y + 4, 3.2, C(mul(P.sub, 0.8)));
    boot(b, x0 + 26, y + 3.5, 3, P.mainD, P.main, P.mainDD, 1);
    boot(b, x0 + 24, y + 5.5, 3, P.subD, P.sub, P.subDD, 1);
    // 头：倒在左边（用该角色真正的头饰，不然所有角色倒地都长一个样）
    var hx = x0 - 1.5, hy = y - 3.5;
    drawHead(b, look, { m: { headR: m.headR }, headX: hx, headY: hy, cx: hx }, P);
    // 武器掉在身旁
    if (look.weapon && WEAPONS[look.weapon]) {
      var F = wframe(x0 + 6, y + 7, 0.16);
      WEAPONS[look.weapon](b, look, { p: p, m: m, haR: { x: x0 + 6, y: y + 7 } }, P, F, 0.16);
    }
  }

  /* ---------------- 倒地：四足 / 蛛形 ----------------
     人形那套"侧躺"套在四足兽身上会变成一条粉色的独木舟，所以单独给两个版本。
     ------------------------------------------------------------ */
  function paintDeadBeast(b, look, p, P, m) {
    var y = 55, x0 = 17, x1 = 43;
    // 摊平的身体
    b.ellipse((x0 + x1) / 2, y + 1.5, (x1 - x0) / 2, 4.4, C(P.mainDD));
    b.ellipse((x0 + x1) / 2, y + 0.6, (x1 - x0) / 2 - 1, 3.4, C(P.mainD));
    b.ellipse((x0 + x1) / 2 - 2, y - 1, (x1 - x0) / 2 - 6, 1.6, C(P.main));
    // 四条摊开的腿
    for (var i = 0; i < 4; i++) {
      var lx = x0 + 3 + i * 6;
      b.tube(lx, y + 1, 2.6, lx - 3 + i * 1.6, 61, 1.8, C(i < 2 ? P.subD : P.mainD));
      b.px(lx - 3 + i * 1.6, 61, C(P.accD));
    }
    // 背刺倒伏
    for (var k = 0; k < 3; k++) {
      b.px(x0 + 5 + k * 6, y - 3.6, C(P.accD));
      b.px(x0 + 5 + k * 6, y - 4.6, C(P.accD));
    }
    // 头：枕在地上（朝右）
    var hx = x1 + 1.5, hy = y + 1.5;
    (HEADS[look.head] || HEADS.beast)(b, look, { m: { headR: m.headR * 0.9 }, headX: hx, headY: hy, cx: hx }, P);
  }

  function paintDeadSpider(b, look, p, P, m) {
    var cx = 32, y = 56;
    // 翻过来的腹部
    b.ellipse(cx - 5, y, 5.6, 4.2, C(P.mainDD));
    b.ellipse(cx - 5, y - 0.6, 4.4, 3.0, C(P.mainD));
    b.ellipse(cx + 3, y, 4.0, 3.4, C(P.mainDD));
    b.ellipse(cx + 3, y - 0.6, 3.0, 2.4, C(P.mainD));
    // 蜷起来的八条腿（死亡蛛的经典姿势）
    for (var side = 0; side < 2; side++) {
      for (var i = 0; i < 4; i++) {
        var bx = cx - 4 + i * 2.6;
        var dir = side ? 1 : -1;
        b.tube(bx, y - 1, 1.6, bx + dir * 3.2 - 2, y - 6.2, 1.2, C(side ? P.mainD : P.subD));
        b.tube(bx + dir * 3.2 - 2, y - 6.2, 1.2, bx - dir * 1.4 + 1, y - 2.2, 0.9, C(side ? P.main : P.sub));
      }
    }
    // 头 + 小眼
    (HEADS[look.head] || HEADS.rot)(b, look, { m: { headR: m.headR * 0.8 }, headX: cx + 8, headY: y - 1.5, cx: cx + 8 }, P);
  }

  /* ---------------- 四足兽（黑暗爪牙 / 织网者） ----------------
     不是"把人的身体横过来"，而是按四足动物的结构画：
     弓起的脊背（前高后低）→ 四条带关节的腿 → 低垂前伸的头 → 背刺与尾巴。
     腿是"髋 → 膝 → 掌"三段，走动时前后腿交替，读得出在爬。
     ------------------------------------------------------------ */
  function paintQuad(b, look, p, P, m) {
    var cx = 32 + clamp(p.lean, -6, 6) * 0.5;
    var swing = clamp(p.legSwing, -1, 1);
    var lunge = clamp((p.lean || 0) > 3 ? 3 : 0, 0, 3);
    var bodyY = 45 + p.dy + Math.max(0, p.crouch) * 0.5;
    var backX = cx - m.halfW * 1.25 - 2, frontX = cx + m.halfW * 0.85;
    var shake = p.wp === 'strike' ? 1.2 : 0;

    function leg(hx, sw, dark, fat) {
      var hipY = bodyY + 1.5;
      var kneeX = hx + sw * 2.6, kneeY = hipY + 6.5;
      var footX = hx + sw * 5.2, footY = 61.5;
      var base = dark ? P.subD : P.mainD;
      var lit = dark ? P.sub : P.main;
      limb(b, hx, hipY, fat, kneeX, kneeY, fat * 0.8, base, lit, mul(base, 0.42));
      limb(b, kneeX, kneeY, fat * 0.8, footX, footY - 1, fat * 0.62, base, lit, mul(base, 0.42));
      // 爪子
      b.rect(footX - 1, footY - 1, footX + 2.4, footY, C(mul(base, 0.5)));
      for (var c = 0; c < 2; c++) {
        b.poly([footX + 1.4 + c * 1.2, footY - 1.6, footX + 2.6 + c * 1.2, footY - 0.4,
                footX + 1.2 + c * 1.2, footY + 0.4], C(P.accD));
      }
    }

    // 后腿（暗）+ 尾巴（在最下层）
    leg(backX + 1.5, swing * 0.7, true, 3.4);
    leg(backX + 4.5, -swing * 0.5, true, 3.2);
    b.tube(backX + 1, bodyY - 2, 2.6, backX - 4.5, bodyY - 7.5, 1.2, C(P.mainDD));
    b.tube(backX - 3.6, bodyY - 6.4, 1.6, backX - 6.5, bodyY - 10.5, 0.9, C(P.accD));

    // 躯干：一张弓起的背（前高后低）
    b.poly([backX - 0.5, bodyY - 0.5, backX + 3, bodyY - 4.6, frontX - 3, bodyY - 5.6,
            frontX + 2.5, bodyY - 3.4, frontX + 2.5, bodyY + 2.6, backX - 0.5, bodyY + 3], C(P.mainDD));
    b.poly([backX + 0.5, bodyY - 1.2, backX + 3.4, bodyY - 4.2, frontX - 3, bodyY - 5,
            frontX + 2, bodyY - 3, frontX + 2, bodyY + 1.6, backX + 0.5, bodyY + 2], C(P.mainD));
    // 受光的脊线
    b.poly([backX + 2.6, bodyY - 4.2, frontX - 3, bodyY - 5, frontX + 1.4, bodyY - 3.4,
            frontX - 3.4, bodyY - 3.2], C(P.main));
    b.hspan(backX + 2, frontX, Math.round(bodyY - 4.4), C(P.main));
    // 背刺
    for (var i = 0; i < 4; i++) {
      var t = i / 3;
      var sx = backX + 3 + (frontX - backX - 3) * t;
      var sy = bodyY - 4.4 - Math.sin(t * Math.PI) * 1.1;
      b.poly([sx - 1.4, sy, sx + 1.4, sy, sx - 0.2, sy - 4 - (i === 1 || i === 2 ? 1.4 : 0)], C(P.accD));
      b.poly([sx - 0.6, sy - 0.4, sx + 0.6, sy - 0.4, sx - 0.2, sy - 2.6], C(P.acc));
    }
    // 腹部暗面
    b.hspan(backX + 1, frontX + 1, Math.round(bodyY + 2.6), C(P.mainDD));

    // 前腿（亮，压在身体之上）
    leg(frontX - 3, -swing * 0.7, false, 3.6);
    leg(frontX - 1, swing * 0.5, false, 3.4);

    // 头：低垂前伸
    var hx = frontX + m.headR + 1 + shake, hy = bodyY - 2.5 + (p.wp === 'strike' ? 1.6 : 0);
    var f = { m: { headR: m.headR }, headX: hx, headY: hy, cx: cx };
    (HEADS[look.head] || HEADS.beast)(b, look, f, P);
    // 颈：把头和身体接起来（不然头是"贴"上去的）
    limb(b, frontX - 1, bodyY - 4, 5, hx - 2.5, hy + 1.5, 4, P.mainD, P.main, P.mainDD);
    // 扑击时张开的爪
    if (p.wp === 'strike') {
      for (var k = 0; k < 3; k++) {
        b.tube(hx + 2, hy + 4 + k * 1.2, 1.2, hx + 8, hy + 5 + k * 1.8, 0.8, C(P.accD));
      }
    }
    b.ellipse(cx, 63, m.halfW * 2.3, 2.2, C(0x000000, 0.30));
  }

  /* ---------------- 蛛形（织网者） ----------------
     脊索动物那套骨架画不出"八足"，所以单独一种画法：
     腹部（后）+ 头胸部（前）+ 八条"上抬—下折"的腿 + 吐丝时的腹囊发光。
     ------------------------------------------------------------ */
  function paintSpider(b, look, p, P, m) {
    var cx = 32 + clamp(p.lean, -6, 6) * 0.45;
    var swing = clamp(p.legSwing, -1, 1);
    var bodyY = 44 + p.dy + Math.max(0, p.crouch) * 0.6;
    var abX = cx - 5.5, abR = m.halfW * 0.95 + 1;
    var ceX = cx + 4.5, ceR = m.halfW * 0.62;

    // 腿：四条/侧，每条两段（上抬 → 下折），相位交替
    for (var side = 0; side < 2; side++) {
      for (var i = 0; i < 4; i++) {
        var back = side === 0;
        var ph = (i % 2) ? 1 : -1;
        var sw = swing * ph * (back ? 0.9 : 1) * 2.2;
        var baseX = cx + (i - 1.5) * 2.6;
        var lift = 6 - Math.abs(i - 1.5) * 0.8;
        var kneeX = baseX + (back ? -4 : 4) + sw * 0.4;
        var kneeY = bodyY - lift;
        var footX = baseX + (back ? -7 : 7) + sw;
        var footY = 61;
        var col = back ? P.subD : P.mainD;
        var lit = back ? P.sub : P.main;
        limb(b, baseX, bodyY, 2.4, kneeX, kneeY, 1.8, col, lit, mul(col, 0.45));
        limb(b, kneeX, kneeY, 1.8, footX, footY, 1.4, col, lit, mul(col, 0.45));
        b.px(footX, footY, C(P.accD));
      }
    }
    // 腹部（后端一个大球）+ 斑纹
    b.ellipse(abX, bodyY, abR * 0.78, abR * 0.72, C(P.mainDD));
    b.ellipse(abX, bodyY - 0.8, abR * 0.66, abR * 0.58, C(P.mainD));
    b.ellipse(abX - 1, bodyY - 2.2, abR * 0.34, abR * 0.24, C(P.main));
    for (var k = 0; k < 3; k++) {
      b.ellipse(abX - 1 + k * 1.6, bodyY + 1.6, 1.2, 0.8, C(P.acc, 0.55));
    }
    // 腹囊（吐丝时发光）
    var sac = p.wp === 'strike' || p.wp === 'wind' ? 1 : 0.35;
    b.ellipse(abX - abR * 0.4, bodyY + 2, 2.2, 1.8, C(P.acc, 0.35 + 0.5 * sac));
    // 头胸部
    b.ellipse(ceX, bodyY, ceR, ceR * 0.86, C(P.mainDD));
    b.ellipse(ceX - 0.4, bodyY - 0.8, ceR - 1, ceR * 0.66, C(P.mainD));
    b.ellipse(ceX - 0.8, bodyY - 1.8, ceR * 0.4, ceR * 0.26, C(P.main));
    // 头（小，用角色自己的头）
    var hx = ceX + ceR + 1.5, hy = bodyY - 1.5;
    (HEADS[look.head] || HEADS.rot)(b, look, { m: { headR: m.headR * 0.86 }, headX: hx, headY: hy, cx: hx }, P);
    // 四只小眼（蛛形感）
    for (var e = 0; e < 3; e++) {
      b.rect(hx - 2 + e * 1.8, hy - 3.2, hx - 1 + e * 1.8, hy - 2, C(P.eye));
    }
    // 八足的刺 + 背纹
    b.hspan(abX - 2, abX + 2, Math.round(bodyY - abR * 0.6), C(P.main));
    b.ellipse(cx, 63, m.halfW * 2.0, 2.0, C(0x000000, 0.28));
  }

  /* ============================================================
     组装一帧
     ============================================================ */
  function paintFrame(b, look, fi, kind) {
    var k = kind === 'hero' ? 'hero' : 'mob';
    var info = actionAt(k, fi);
    var p = (k === 'hero') ? heroPose(info.action, info.phase, look) : mobPose(info.action, info.phase);
    if (p.alpha <= 0.02) return;
    var m = metricsOf(look), P = paletteOf(look);
    var savedA = p.alpha;
    if (savedA < 1) { /* 后半段统一淡出 */ }

    if (p.mode === 'roll') { paintRoll(b, look, p, P, m); }
    else if (p.mode === 'dead') {
      if (look.rig === 'spider') paintDeadSpider(b, look, p, P, m);
      else if (look.legs === 'beast') paintDeadBeast(b, look, p, P, m);
      else paintDead(b, look, p, P, m);
    }
    else if (look.rig === 'spider') { paintSpider(b, look, p, P, m); }
    else if (look.legs === 'beast') { paintQuad(b, look, p, P, m); }
    else {
      var f = skeletonOf(look, p, m);
      f.p = p; f.time = fi; f.m = m;
      extrasBack(b, look, f, P);
      if (look.legs === 'wisp') drawWispTail(b, look, f, P);
      drawArm(b, look, f, P, 'B');
      drawPauldron(b, look, f, P, 'B');
      if (look.legs === 'lava') drawLavaLegs(b, look, f, P);
      else if (look.legs !== 'wisp' && look.legs !== 'robe') drawBackLeg(b, look, f, P);
      // 躯干
      if ((look.extras || []).indexOf('ribs') >= 0) torsoBones(b, look, f, P);
      else if (look.torso === 'plate') torsoPlate(b, look, f, P);
      else if (look.torso === 'hulk') torsoHulk(b, look, f, P);
      else if (look.torso === 'robe') torsoRobe(b, look, f, P);
      else torsoLean(b, look, f, P);
      // 腿在下摆之前（法袍要盖住腿）
      if (look.legs === 'robe') drawRobeSkirt(b, look, f, P);
      else if (look.legs !== 'wisp' && look.legs !== 'lava') drawFrontLeg(b, look, f, P);
      drawHead(b, look, f, P);
      drawArm(b, look, f, P, 'F');
      drawPauldron(b, look, f, P, 'F');
      drawOffhand(b, look, f, P);
      drawWeapon(b, look, f, P);
      extrasFront(b, look, f, P);
      // 举盾：没有实体盾的角色给一道弧光
      if (p.mode === 'guard' && !look.offhand) {
        b.poly(arcPts(f.haL.x + 2, f.shY + 5, 9, -1.1, 1.1, 8).concat(
          [[f.haL.x + 2 + 5 * Math.cos(1.1), f.shY + 5 + 5 * Math.sin(1.1)],
           [f.haL.x + 2 + 5 * Math.cos(-1.1), f.shY + 5 + 5 * Math.sin(-1.1)]]), C(P.acc, 0.45));
      }
    }
    // 统一后处理：明暗边 → 描边
    bakeLight(b, 0.24, 0.07, 0.34, 0.12);
    var ex = look.extras || [];
    if (ex.indexOf('outline') >= 0) bakeOutline(b, mul(P.acc, 0.5), 0.55);
    else bakeOutline(b, 0x0a0c16, 0.72);
    // 落地投影：放在后处理之后，免得被加上轮廓光
    if (p.mode !== 'dead') b.ellipse(32 + (p.lean || 0) * 0.2, 63, m.halfW * 1.5, 1.6, C(0x000000, 0.34));
    if (savedA < 1) {
      // 淡出：死亡帧越躺越淡
      for (var i = 3; i < b.d.length; i += 4) b.d[i] = b.d[i] * savedA;
    }
  }

  /* ============================================================
     帧 / 精灵表 / 纹理
     ============================================================ */
  var _frameCache = {}, _seq = 0, _cacheKeys = [];
  function frameBuf(look, fi, kind) {
    if (!look.__artKey) look.__artKey = 'k' + (++_seq);
    var key = look.__artKey + '|' + (kind === 'hero' ? 'h' : 'm') + fi;
    var hit = _frameCache[key];
    if (hit) return hit;
    var b = new Buf(CW, CH);
    try { paintFrame(b, look, fi, kind || look.kind); } catch (e) { if (typeof console !== 'undefined') console.warn('角色绘制失败', key, e); }
    _frameCache[key] = b;
    _cacheKeys.push(key);
    while (_cacheKeys.length > 640) { delete _frameCache[_cacheKeys.shift()]; }
    return b;
  }

  function frameImage(look, fi, kind) {
    var b = frameBuf(look, fi, kind);
    if (!b.img) { b.img = new ImageData(b.w, b.h); b.img.data.set(b.d); }
    return b.img;
  }

  /** 预览页 / 验证台用：把一帧贴到任意 2D 上下文（1:1，不受 transform 影响） */
  function blitFrame(ctx, look, fi, dx, dy, kind) {
    ctx.putImageData(frameImage(look, fi, kind), Math.round(dx), Math.round(dy));
  }

  /**
   * 放大贴图（整数倍）。putImageData 不认 transform，所以放大必须先落到一张临时画布，
   * 再用 drawImage 交给上下文自己的变换去放大 —— 预览页与验证台都用这一条路径。
   */
  var _tmpCv = null, _tmpCtx = null;
  function blitFrameScaled(ctx, look, fi, dx, dy, kind) {
    if (!_tmpCv) {
      _tmpCv = document.createElement('canvas');
      _tmpCv.width = CW; _tmpCv.height = CH;
      _tmpCtx = _tmpCv.getContext('2d');
    }
    _tmpCtx.putImageData(frameImage(look, fi, kind), 0, 0);
    var sm = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(_tmpCv, dx, dy, CW, CH);
    ctx.imageSmoothingEnabled = sm;
  }

  function sheetCanvas(look, kind) {
    var n = kind === 'hero' ? HERO_FRAMES : MOB_FRAMES;
    var cv = document.createElement('canvas');
    cv.width = CW * n; cv.height = CH;
    var ctx = cv.getContext('2d');
    for (var f = 0; f < n; f++) ctx.putImageData(frameImage(look, f, kind), f * CW, 0);
    return cv;
  }

  function drawSheet(g, look, kind) {
    // 兼容旧签名：g 若是 canvasGraphics 包装就不画（改由纹理生成），返回帧数
    return look.kind === 'hero' ? HERO_FRAMES : MOB_FRAMES;
  }
  function framesOf(look) { return look.kind === 'hero' ? HERO_FRAMES : MOB_FRAMES; }

  /** 像素画必须用最近邻采样：默认的线性过滤会把每个像素插成 4 个半透明像素，
   *  在 DPR>1 的屏幕上就是"糊"。Phaser 3 的 setFilter 是 per-texture 的。 */
  function setNearest(scene, key) {
    try {
      var t = scene.textures.get(key);
      var F = (scene.game && scene.game.config && scene.game.config.antialias === false) ? null : null;
      var P = (typeof window !== 'undefined' && window.Phaser) ? window.Phaser : null;
      if (t && t.setFilter && P && P.Textures && P.Textures.FilterMode) {
        t.setFilter(P.Textures.FilterMode.NEAREST);
      }
    } catch (e) { /* 老版本 Phaser 没有 per-texture filter，忽略 */ }
  }

  function registerFrames(scene, key, count) {
    var t = scene.textures.get(key);
    if (!t) return;
    for (var i = 0; i < count; i++) if (!t.has(i)) t.add(i, 0, i * CW, 0, CW, CH);
    setNearest(scene, key);
  }

  var ART_VERSION = '311';
  function heroTextureKey(id) { return 'rt_hero_' + (id || 'warrior') + '@' + ART_VERSION; }
  function mobTextureKey(key) { return 'rt_mob_' + (key || 'claw') + '@' + ART_VERSION; }

  function ensureHeroTexture(scene, id) {
    var look = LOOKS[id] || LOOKS.warrior;
    var name = heroTextureKey(LOOKS[id] ? id : 'warrior');
    if (scene.textures.exists(name)) return name;
    var cv = sheetCanvas(look, 'hero');
    scene.textures.addCanvas(name, cv);
    registerFrames(scene, name, HERO_FRAMES);
    return name;
  }

  function ensureMobTexture(scene, key, mirrorOf) {
    var look = LOOKS[key] || LOOKS.claw;
    var name = mobTextureKey(key);
    if (look === LOOKS.mimic) name = 'rt_mob_mimic_' + (mirrorOf || 'warrior') + '@' + ART_VERSION;
    if (scene.textures.exists(name)) return name;
    var use = look;
    if (look === LOOKS.mimic) use = mirrorLookOf(mirrorOf);
    var cv = sheetCanvas(use, 'mob');
    scene.textures.addCanvas(name, cv);
    registerFrames(scene, name, MOB_FRAMES);
    return name;
  }

  function heroAnimKeys(id) {
    return {
      idle: 'hero_idle', run: 'hero_run', jump: 'hero_jump', fall: 'hero_fall',
      attack: 'hero_attack', hurt: 'hero_hurt', dead: 'hero_dead', roll: 'hero_roll'
    };
  }
  function mobAnimKeys(key) {
    return { walk: 'mob_' + key + '_walk', attack: 'mob_' + key + '_attack', hurt: 'mob_' + key + '_hurt', dead: 'mob_' + key + '_dead' };
  }
  function animRateOf(key) {
    var l = LOOKS[key];
    return (l && l.animRate) || 1;
  }

  /** 镜像怪：照玩家英雄的形体，换成镜像紫，并加一层紫色描边 */
  function mirrorLookOf(mirrorOf) {
    var src = LOOKS[mirrorOf] || LOOKS.warrior;
    return {
      kind: 'mob', build: src.build, colors: LOOKS.mimic.colors,
      head: src.head, weapon: src.weapon, offhand: src.offhand, legs: src.legs,
      torso: src.torso, pauldron: src.pauldron,
      extras: (src.extras || []).concat(['outline'])
    };
  }

  var inkCache = {};
  function inkOf(id, mirrorOf) {
    var key = id + '|' + (mirrorOf || '');
    if (inkCache[key]) return inkCache[key];
    var look = LOOKS[id];
    if (!look) return null;
    if (look === LOOKS.mimic) look = mirrorLookOf(mirrorOf);
    var n = look.kind === 'hero' ? HERO_FRAMES : MOB_FRAMES;
    var minX = CW, maxX = -1, minY = CH, maxY = -1;
    for (var f = 0; f < n; f++) {
      var b = frameBuf(look, f, look.kind);
      for (var y = 0; y < CH; y++) {
        for (var x = 0; x < CW; x++) {
          if (b.d[(y * CW + x) * 4 + 3] > 40) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }
    }
    var box = maxX < 0 ? { x: 0, y: 0, w: CW, h: CH } : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    inkCache[key] = box;
    return box;
  }
  function visualWidth(id, mirrorOf) {
    var box = inkOf(id, mirrorOf);
    return box ? box.w : 40;
  }

  // ============================================================
  //  远程攻击：弹药（箭矢 / 奥术弹 / 灵能波 / 长矛）
  //  与角色同一套做法 —— 代码绘制、按「外观 + 颜色」缓存、预览页可逐帧核对。
  //  一律朝右绘制，游戏里按飞行方向旋转整个精灵，所以帧只负责脉动与拖尾。
  // ============================================================
  //  bw/bh 是判定框（贴着可见墨迹，别让弹道打中看不见的地方）
  var SHOTS = {
    arrow: { w: 40, h: 16, bw: 34, bh: 12, frames: 3, name: '箭矢', note: '细长 · 有尾羽' },
    orb:   { w: 30, h: 30, bw: 22, bh: 22, frames: 4, name: '奥术弹', note: '圆形脉动 · 绕行光点' },
    wave:  { w: 40, h: 48, bw: 22, bh: 32, frames: 4, name: '灵能波', note: '新月波前 · 逐渐张开' },
    spear: { w: 50, h: 16, bw: 44, bh: 14, frames: 3, name: '长矛', note: '叶形矛尖 · 尾羽' }
  };

  /* ============================================================
     3.1.1 · 弹药改成像素画（与角色同一套光栅）
     ------------------------------------------------------------
     原来这四张也是矢量图元拼的：火箭是一根矩形杆 + 两个三角尾羽，
     在暗背景上飞起来是一团"半透明色块"。现在同样落到像素缓冲：
       · 箭 —— 木杆 + 钢箭头 + 英雄色的尾羽 + 逐帧变化的残影（拖尾抖）；
       · 奥术弹 —— 白核 / 主色中层 / 光晕三圈 + 三颗绕行光点，四帧脉动；
       · 灵能波 —— 一道渐淡的新月波前 + 内侧残影，四帧张开；
       · 长矛 —— 木杆 + 绑绳 + 叶形钢尖 + 尾羽，第二帧尖端反光。
     尺寸与判定框（SHOTS 里的 w/h/bw/bh）一个都没动。
     ============================================================ */
  var _shotCache = {};
  function shotBuf(kind, color, fi) {
    kind = SHOTS[kind] ? kind : 'orb';
    color = color == null ? 0xffffff : color;
    var key = kind + '|' + (color >>> 0) + '|' + fi;
    if (_shotCache[key]) return _shotCache[key];
    var s = SHOTS[kind];
    var b = new Buf(s.w, s.h);
    paintShot(b, kind, color, fi, s);
    _shotCache[key] = b;
    return b;
  }

  function paintShot(b, kind, color, fi, s) {
    var hi = add(color, 0.55), lo = mul(color, 0.42), mid = color;

    if (kind === 'arrow') {
      var cy = 8, f = fi % 3;
      var tr = [9, 13, 6][f];                       // 残影长度逐帧变 = 飞行抖动
      // 残影：两段越来越淡的箭头轮廓（像素点，不铺面）
      for (var t = 0; t < tr; t++) {
        var a = 0.30 * (1 - t / tr);
        b.px(2 + t, cy - 1, C(color, a));
        b.px(2 + t, cy + 1, C(color, a * 0.8));
        if (t % 3 === 0) b.px(2 + t, cy, C(color, a * 0.6));
      }
      // 箭杆：木色 + 上缘受光
      b.rect(8, cy - 1, 30, cy, C(0x6a4a2c));
      b.hspan(8, 30, cy - 1, C(0x9a7040));
      // 缠绳
      b.rect(11, cy - 1, 12, cy, C(0x3a2716));
      b.rect(16, cy - 1, 17, cy, C(0x3a2716));
      // 尾羽：英雄色，上下两片，逐帧抖 1px
      var jit = (f === 1) ? 1 : 0;
      b.poly([10, cy - 1, 4, cy - 4 - jit, 3, cy - 1, 9, cy], C(mid));
      b.poly([10, cy + 1, 4, cy + 4 + jit, 3, cy + 1, 9, cy], C(lo));
      b.hspan(4, 9, cy - 3 - jit, C(hi));
      // 箭头：钢白三角 + 一条中脊
      // 箭头：上亮下暗两片 + 中间一道深脊 → 6px 里也能读出"尖"
      b.poly([29, cy - 2, 32, cy - 3, 37, cy, 32, cy + 3, 29, cy + 2], C(0x6a7488));
      b.poly([29, cy - 2, 32, cy - 3, 37, cy, 32, cy, 29, cy], C(0xe8eef8));
      b.poly([29, cy, 32, cy, 37, cy, 32, cy + 3, 29, cy + 2], C(0x8e9ab0));
      b.hspan(30, 35, cy, C(0x4a5264));
      b.px(37, cy, C(0xffffff));
      return;
    }

    if (kind === 'orb') {
      var cx = 15, cyy = 15, f2 = fi % 4;
      var rr = [5.2, 6.0, 6.6, 5.6][f2];
      // 光晕：三圈递减
      b.circle(cx, cyy, rr + 6.4, C(color, 0.09));
      b.circle(cx, cyy, rr + 4.0, C(color, 0.13));
      b.circle(cx, cyy, rr + 2.2, C(color, 0.30));
      // 主体 + 受光
      b.circle(cx, cyy, rr, C(lo));
      b.circle(cx - 0.5, cyy - 0.5, rr - 1.2, C(mid));
      b.circle(cx - 1.2, cyy - 1.2, rr - 2.6, C(hi));
      b.circle(cx - 1.6, cyy - 1.6, Math.max(1, rr - 4.2), C(0xffffff));
      // 三颗绕行光点（角度随帧推进 = 自转感）
      var ang = f2 * Math.PI / 2;
      for (var k = 0; k < 3; k++) {
        var aa = ang + k * Math.PI * 2 / 3;
        var ox2 = cx + Math.cos(aa) * (rr + 3.4), oy2 = cyy + Math.sin(aa) * (rr + 3.4);
        b.circle(ox2, oy2, 1.1, C(0xffffff, 0.85));
        b.px(ox2 - 1, oy2, C(color, 0.5));
      }
      return;
    }

    if (kind === 'wave') {
      var wy = 24, f3 = fi % 4;
      var r = [12, 15, 17.5, 19][f3];
      var al = [0.95, 0.82, 0.62, 0.42][f3];
      var ox3 = 11;
      // 内侧残影：只画右侧那一段弧（画整圈会读成"一个圆环 + 一段粗弧"）
      for (var d = 1; d <= 2; d++) {
        var rr2 = r - d * 3.6, cx2 = ox3 + d * 2.2;
        for (var q = 0; q <= 18; q++) {
          var aq = -0.95 + 1.9 * (q / 18);
          var tq = 1 - Math.abs((q / 18) * 2 - 1);
          b.circle(cx2 + Math.cos(aq) * rr2, wy + Math.sin(aq) * rr2, 0.55 + tq * 0.9,
                   C(color, al * 0.34 * (3 - d) * (0.4 + tq)));
        }
      }
      // 主波前：把圆环按角度裁成右侧一段（-1.05 ~ 1.05 rad）
      var a0 = -1.05, a1 = 1.05, steps = 26;
      for (var i = 0; i <= steps; i++) {
        var a = a0 + (a1 - a0) * (i / steps);
        var taper = 1 - Math.abs((i / steps) * 2 - 1);          // 两端收细
        var th = 0.9 + taper * 2.6;
        var px2 = ox3 + Math.cos(a) * r, py2 = wy + Math.sin(a) * r;
        b.circle(px2, py2, th, C(color, al * (0.55 + taper * 0.45)));
        b.circle(px2 - 0.8, py2, th * 0.5, C(0xffffff, al * 0.55 * taper));
      }
      // 两端的尖
      b.poly([ox3 + Math.cos(a0) * r, wy + Math.sin(a0) * r,
              ox3 + Math.cos(a0) * r - 4.5, wy + Math.sin(a0) * r - 4.2,
              ox3 + Math.cos(a0) * r + 1.6, wy + Math.sin(a0) * r - 1.2], C(color, al));
      b.poly([ox3 + Math.cos(a1) * r, wy + Math.sin(a1) * r,
              ox3 + Math.cos(a1) * r - 4.5, wy + Math.sin(a1) * r + 4.2,
              ox3 + Math.cos(a1) * r + 1.6, wy + Math.sin(a1) * r + 1.2], C(color, al));
      return;
    }

    // spear：长矛
    var sy = 8, f4 = fi % 3;
    var tl = [9, 13, 7][f4];
    for (var t2 = 0; t2 < tl; t2++) {
      b.px(2 + t2, sy, C(color, 0.30 * (1 - t2 / tl)));
      b.px(2 + t2, sy - 1, C(color, 0.18 * (1 - t2 / tl)));
    }
    b.rect(6, sy - 1, 34, sy + 0, C(0x6a5232));
    b.hspan(6, 34, sy - 1, C(0x9a7a4a));
    b.rect(28, sy - 1, 30, sy, C(0x3a2c18));      // 绑绳
    b.rect(31, sy - 1, 33, sy, C(0x3a2c18));
    // 叶形矛尖
    b.poly([33, sy, 37, sy - 4, 44, sy - 2, 48, sy, 44, sy + 2, 37, sy + 4], C(0x6a7488));
    b.poly([33, sy, 37, sy - 4, 44, sy - 2, 48, sy, 44, sy], C(0xe8eef8));
    b.poly([33, sy, 44, sy, 48, sy, 44, sy + 2, 37, sy + 4], C(0x8e9ab0));
    b.rect(33, sy, 48, sy, C(0x4a5264));
    b.px(48, sy, C(0xffffff));
    if (f4 === 1) b.circle(46, sy, 1.6, C(0xffffff, 0.7));    // 尖端反光
    // 尾羽
    b.poly([8, sy - 1, 3, sy - 4, 2, sy - 1, 7, sy], C(mid));
    b.poly([8, sy + 1, 3, sy + 4, 2, sy + 1, 7, sy], C(lo));
    b.hspan(3, 7, sy - 3, C(hi));
  }

  function shotImage(kind, color, fi) {
    var b = shotBuf(kind, color, fi);
    if (!b.img) { b.img = new ImageData(b.w, b.h); b.img.data.set(b.d); }
    return b.img;
  }

  var _shotCv = null, _shotCtx = null;
  /** 预览页用：把一帧弹药贴到任意上下文（跟随上下文自己的 transform 缩放） */
  function blitShotFrame(ctx, kind, color, fi, dx, dy) {
    var s = SHOTS[SHOTS[kind] ? kind : 'orb'];
    if (!_shotCv || _shotCv.width !== s.w || _shotCv.height !== s.h) {
      _shotCv = document.createElement('canvas');
      _shotCv.width = s.w; _shotCv.height = s.h;
      _shotCtx = _shotCv.getContext('2d');
    }
    _shotCtx.clearRect(0, 0, s.w, s.h);
    _shotCtx.putImageData(shotImage(kind, color, fi), 0, 0);
    var sm = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(_shotCv, dx, dy, s.w, s.h);
    ctx.imageSmoothingEnabled = sm;
  }

  function shotSheetCanvas(kind, color) {
    var s = SHOTS[SHOTS[kind] ? kind : 'orb'];
    var cv = document.createElement('canvas');
    cv.width = s.w * s.frames; cv.height = s.h;
    var ctx = cv.getContext('2d');
    for (var f = 0; f < s.frames; f++) ctx.putImageData(shotImage(kind, color, f), f * s.w, 0);
    return cv;
  }

  /** 兼容壳：老的矢量入口（预览页已改用 blitShotFrame，这里保留给外部调用不报错） */
  function drawShotFrame(g, kind, color, fi, ox) {
    var ctx = g && (g._ctx || (g.putImageData ? g : null));
    if (ctx) blitShotFrame(ctx, kind, color, fi, ox || 0, 0);
  }

  function shotSize(kind) { var s = SHOTS[kind] || SHOTS.orb; return { w: s.w, h: s.h, bw: s.bw, bh: s.bh, frames: s.frames }; }
  function shotTextureKey(kind, color) { return 'rt_shot_' + kind + '_' + (color >>> 0).toString(16); }
  function shotAnimKey(kind, color) { return 'shot_' + kind + '_' + (color >>> 0).toString(16); }

  /** 把弹药精灵表切成 w×h 的帧（尺寸与角色的 64×64 不同，单独一份） */
  function registerFramesWH(scene, key, count, w, h) {
    var t = scene.textures.get(key);
    if (!t) return;
    for (var i = 0; i < count; i++) {
      if (!t.has(i)) t.add(i, 0, i * w, 0, w, h);
    }
  }

  /** 按「外观 + 颜色」生成弹药纹理（同色复用，换英雄只多一张） */
  function ensureShotTexture(scene, kind, color) {
    kind = SHOTS[kind] ? kind : 'orb';
    color = color == null ? 0xffffff : color;
    var key = shotTextureKey(kind, color);
    if (scene.textures.exists(key)) return key;
    scene.textures.addCanvas(key, shotSheetCanvas(kind, color));
    registerFramesWH(scene, key, SHOTS[kind].frames, SHOTS[kind].w, SHOTS[kind].h);
    setNearest(scene, key);
    return key;
  }

  /** 弹药的循环动画（脉动 / 自转） */
  function ensureShotAnim(scene, kind, color, rate) {
    kind = SHOTS[kind] ? kind : 'orb';
    var key = shotAnimKey(kind, color), tex = ensureShotTexture(scene, kind, color);
    if (!scene.anims.exists(key)) {
      var list = [];
      for (var i = 0; i < SHOTS[kind].frames; i++) list.push(i);
      scene.anims.create({
        key: key, frames: scene.anims.generateFrameNumbers(tex, { frames: list }),
        frameRate: rate || 14, repeat: -1
      });
    }
    return key;
  }
  // ============================================================
  //  兼容壳：老调用点传的是 canvasGraphics(ctx)，现在直接把像素贴上去
  // ============================================================
  function drawFrame(g, look, fi, ox, kind) {
    var ctx = g && (g._ctx || (g.putImageData ? g : null));
    if (!ctx) return;
    blitFrame(ctx, look, fi, ox || 0, 0, kind || look.kind);
  }

  // ============================================================
  //  Canvas2D 兼容层（预览页用；方法与 Phaser Graphics 子集一致）
  // ============================================================
  function css(c, a) {
    var r = (c >> 16) & 255, g2 = (c >> 8) & 255, b = c & 255;
    return 'rgba(' + r + ',' + g2 + ',' + b + ',' + (a == null ? 1 : a) + ')';
  }
  function canvasGraphics(ctx) {
    var fs = { c: 0xffffff, a: 1 }, ls = { w: 1, c: 0xffffff, a: 1 };
    var path = [];
    var g = {
      _ctx: ctx,
      fillStyle: function (c, a) { fs.c = c; fs.a = a == null ? 1 : a; },
      lineStyle: function (w, c, a) { ls.w = w; ls.c = c; ls.a = a == null ? 1 : a; },
      fillRect: function (x, y, w, h) { ctx.fillStyle = css(fs.c, fs.a); ctx.fillRect(x, y, w, h); },
      fillRoundedRect: function (x, y, w, h, r) {
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.fillStyle = css(fs.c, fs.a);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.arcTo(x, y + h, x, y + h - r, r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath(); ctx.fill();
      },
      strokeRoundedRect: function (x, y, w, h, r) {
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.strokeStyle = css(ls.c, ls.a); ctx.lineWidth = ls.w;
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.arcTo(x, y + h, x, y + h - r, r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath(); ctx.stroke();
      },
      fillCircle: function (x, y, r) { ctx.fillStyle = css(fs.c, fs.a); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); },
      strokeCircle: function (x, y, r) { ctx.strokeStyle = css(ls.c, ls.a); ctx.lineWidth = ls.w; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); },
      fillTriangle: function (x1, y1, x2, y2, x3, y3) {
        ctx.fillStyle = css(fs.c, fs.a);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.fill();
      },
      fillEllipse: function (x, y, w, h) { ctx.fillStyle = css(fs.c, fs.a); ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); },
      strokeEllipse: function (x, y, w, h) { ctx.strokeStyle = css(ls.c, ls.a); ctx.lineWidth = ls.w; ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.stroke(); },
      beginPath: function () { path = []; },
      moveTo: function (x, y) { path.push(['m', x, y]); },
      lineTo: function (x, y) { path.push(['l', x, y]); },
      closePath: function () { path.push(['c']); },
      arc: function (x, y, r, s, e, acw) { path.push(['a', x, y, r, s, e, acw]); },
      strokePath: function () {
        ctx.strokeStyle = css(ls.c, ls.a); ctx.lineWidth = ls.w;
        ctx.beginPath();
        path.forEach(function (pt) {
          if (pt[0] === 'm') ctx.moveTo(pt[1], pt[2]);
          else if (pt[0] === 'l') ctx.lineTo(pt[1], pt[2]);
          else if (pt[0] === 'c') ctx.closePath();
          else if (pt[0] === 'a') ctx.arc(pt[1], pt[2], pt[3], pt[4], pt[5], !!pt[6]);
        });
        ctx.stroke();
      }
    };
    return g;
  }

  /** 动作帧数组（战斗引擎注册动画时读它，不再自己抄一份帧表） */
  function actionFrames(kindOrLook) {
    var kind = (kindOrLook && kindOrLook.kind) ? kindOrLook.kind : kindOrLook;
    return tableOf(kind === 'hero' ? 'hero' : 'mob').frames;
  }
  function actionFps(kindOrLook) {
    var kind = (kindOrLook && kindOrLook.kind) ? kindOrLook.kind : kindOrLook;
    return tableOf(kind === 'hero' ? 'hero' : 'mob').fps;
  }
  function actionRange(kindOrLook, action) {
    var kind = (kindOrLook && kindOrLook.kind) ? kindOrLook.kind : kindOrLook;
    return tableOf(kind === 'hero' ? 'hero' : 'mob').range[action] || null;
  }

  // 3.1.1：调试探针用的内部出口（只读，不参与游戏逻辑；探针按形体 / 关节定位问题）
  var __dbg = {
    metrics: metricsOf, palette: paletteOf, skeleton: skeletonOf,
    heads: HEADS, weapons: WEAPONS, offhands: OFFHANDS,
    heroPose: heroPose, mobPose: mobPose
  };

  global.角色形象 = {
    CELL: CELL, HERO_FRAMES: HERO_FRAMES, MOB_FRAMES: MOB_FRAMES,
    // 3.1：动作表（单一来源：总帧数 / 帧数组 / 帧率 / 区间 / 标签）
    HERO_ACTIONS: HERO_ACTIONS, MOB_ACTIONS: MOB_ACTIONS, ACTION_TABLE: ACTION_TABLE,
    actionFrames: actionFrames, actionFps: actionFps, actionRange: actionRange,
    actionAt: actionAt, frameLabels: frameLabels,
    LOOKS: LOOKS,
    RANGED: RANGED, MOB_SHOTS: MOB_SHOTS, SHOTS: SHOTS,
    drawFrame: drawFrame, drawSheet: drawSheet, framesOf: framesOf,
    frameImage: frameImage, blitFrame: blitFrame, blitFrameScaled: blitFrameScaled,
    sheetCanvas: sheetCanvas,
    ART_VERSION: ART_VERSION,
    ensureHeroTexture: ensureHeroTexture, ensureMobTexture: ensureMobTexture,
    heroTextureKey: heroTextureKey, mobTextureKey: mobTextureKey,
    drawShotFrame: drawShotFrame, blitShotFrame: blitShotFrame, shotSize: shotSize,
    ensureShotTexture: ensureShotTexture, ensureShotAnim: ensureShotAnim,
    shotTextureKey: shotTextureKey, shotAnimKey: shotAnimKey,
    heroAnimKeys: heroAnimKeys, mobAnimKeys: mobAnimKeys, animRateOf: animRateOf,
    inkOf: inkOf, visualWidth: visualWidth, mirrorLookOf: mirrorLookOf,
    canvasGraphics: canvasGraphics,
    _dbg_metrics: __dbg.metrics, _dbg_palette: __dbg.palette, _dbg_skeleton: __dbg.skeleton,
    _dbg_heads: __dbg.heads, _dbg_weapons: __dbg.weapons, _dbg_offhands: __dbg.offhands,
    _dbg_heroPose: __dbg.heroPose, _dbg_mobPose: __dbg.mobPose
  };
})(typeof window !== 'undefined' ? window : this);
