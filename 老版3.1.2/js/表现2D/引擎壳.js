// 模块：表现2D/引擎壳   职责：命名空间 / 常量 / 宿主契约 / 状态容器 / 主循环 / 场景生命周期
// 依赖：无     暴露：深渊.表现2D.引擎壳
// 事件：订阅 — 发布 楼层推进 / 房间清空 / 结算

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 本层的接线队列与外部符号清单（只有第一块负责建立）──
  P._符号表 = P._符号表 || {};   // 已装载块导出的名字（后面的块可以立刻取到）
  P._接线 = P._接线 || [];       // 每块的"填外部符号"闭包；桥.js 末尾会再跑一遍修后向依赖
  P._外部 = P._外部 || {};
  P._模块 = [];

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var API, BEHAVIOR_NAMES, ROOM_TYPES, TEX, TIER_NAMES, TOGGLES,
      UI, bgmForRoom, buildTextures, callBridge, hasBridge, isTouchDevice,
      loadSettings, setBgmScene, sfx;
  P._外部["引擎壳"] = ["API","BEHAVIOR_NAMES","ROOM_TYPES","TEX","TIER_NAMES","TOGGLES","UI","bgmForRoom","buildTextures","callBridge","hasBridge","isTouchDevice","loadSettings","setBgmScene","sfx"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    API = 表.API;
    BEHAVIOR_NAMES = 表.BEHAVIOR_NAMES;
    ROOM_TYPES = 表.ROOM_TYPES;
    TEX = 表.TEX;
    TIER_NAMES = 表.TIER_NAMES;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    bgmForRoom = 表.bgmForRoom;
    buildTextures = 表.buildTextures;
    callBridge = 表.callBridge;
    hasBridge = 表.hasBridge;
    isTouchDevice = 表.isTouchDevice;
    loadSettings = 表.loadSettings;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */
  // 本块只保留：常量 / 状态容器 / 主循环 / 场景生命周期。
  // 其余 499 个 BattleScene 方法按域分到其他 16 块，由 桥.js 装配回 prototype。

var GRAVITY = 1700;

var CELL = 64;

  /**
   * 腐化脉冲：所有「每回合」类的诅咒 / 环境效果在实时里的节拍
   * 文字模式的一回合 ≈ 这里的一次脉冲（5 秒），玩家看得见倒计时，也躲得开站位。
   */
var PULSE = { period: 5000, warn: 1500 };

  /**
   * 脉冲节拍默认曲线（规划 §3.12）
   * 回合上限取消后，压力由「脉冲节拍」承担：层数越深、本层清掉的房间越多脉冲越快。
   * 它只改**每回合类效果多久结算一次**，不动敌人数值、不新增伤害来源。
   */
var PULSE_BY_DIFFICULTY = {
    easy:   { start: 6000, step: 250, min: 3200 },
    normal: { start: 5000, step: 350, min: 2600 },
    hard:   { start: 4400, step: 450, min: 2200 },
    hell:   { start: 3800, step: 550, min: 1800 },
    custom: { start: 5000, step: 350, min: 2600 }
  };

  // ============================================================
  //  宿主主权（交接接口）
  //  ------------------------------------------------------------
  //  引擎是**表现层**：楼层规划 / 诅咒池 / 遗物 / 脉冲节拍都该由宿主决定。
  //  这里每一项都是「宿主没下发时的兜底」—— 下发过就以宿主的为准。
  //  因此老宿主（试炼程序.js）一行都不用改，行为与从前完全一致。
  // ============================================================
var HOST = {
    floorPlan: null,   // setFloorPlan：null = 用内置 generateFloorMap 自造地图
    cursePool: null,   // setCursePool：null = 用内置 RT_CURSES 那 10 条
    relics: [],        // setRelics：本局遗物（字符串 id，或 { id, name, ... }）
    relicFx: null,     // 遗物折成的系数（recomputeRelicFx 算好，热路径只读）
    pulse: null,       // setPulseProfile：null = 按难度取 PULSE_BY_DIFFICULTY
    enemyScaler: null, // setEnemyScaler：null = 用引擎内置曲线；宿主接了就用宿主的（数值统一）
    godMode: false     // setGodMode：作弊面板 / 开发者命令的「无敌」
  };

  /**
   * 环境效果 HUD（实时化 · 每房间一换）
   * 三件事在这里定死：
   *   1) 节奏 —— 2D 的一层是 8 个房间的实时战斗，如果只在深入下一层时重掷，
   *      一局下来只碰得到三五，池子里另外十个永远轮不到。所以改成**每进一个房间重掷一次**，
   *      由宿主用「袋抽」发牌（15 个洗成一叠，抽完才重洗），谁都不会被漏掉。
   *   2) 位置 —— 钉在屏幕右上角的「房间 · 已探索」正下方。注意必须挂进 scrollFactor(0) 的
   *      hud 容器里：只写 this.add.text 的话它会跟着镜头滚，跑到房间中段就看不见了。
   *   3) 可读 —— 除了名字与数值，还要写清它在这套实时战斗里**实际是什么**
   *      （WORLD_ENVS 的 rt 文案，把 {值} 换成真实数值），不然"厄运 +21%"等于没说。
   */
var ENV = {
    panelW: 302,     // 面板最大宽度（窄屏按窗口收窄）
    padX: 14,        // 内边距（左右）
    padY: 10,        // 内边距（上下）
    gapRoom: 14,     // 与「房间 · 已探索」那一行的间距
    gapCurse: 8,     // 面板与诅咒条之间的间距
    bossClear: 124,  // 层主血条在场且横向撞上时，面板下移到这一行
    lockRange: 520,  // 连珠箭的锁定距离：超出这个距离就不再拐弯，保持平射
    flash: 1200      // 换环境时面板高亮时长(ms)
  };

  /**
   * 试炼诅咒（实时化）
   * 名字与文字版试炼完全一致；desc 是文字模式的原文，rt 是它在 2D 里实际变成什么 ——
   * 「每回合」统一译成「每 5 秒一次腐化脉冲」，而「每回合 -1 攻击 / -5% 闪避」这类
   * 会永久削人的诅咒改成**同一房间内累积、清空房间后恢复**（否则一层下来角色就废了）。
   */
var RT_CURSES = [
    { name: '脆弱', desc: '每回合减少2点护盾', rt: '每 5 秒失去 2 点护盾' },
    { name: '吸血反噬', desc: '每次攻击后自身损失1点生命', rt: '每次命中敌人后自身失去 1 点生命（无视护盾）' },
    { name: '荆棘诅咒', desc: '受到攻击时额外受到1点伤害', rt: '每次被命中额外承受 1 点伤害' },
    { name: '药水衰减', desc: '药水治疗效果减半', rt: '所有治疗效果减半（药水 / 祭坛 / 技能 / 魂晶）' },
    { name: '护甲腐蚀', desc: '每回合失去1点护盾', rt: '每 5 秒失去 1 点护盾' },
    { name: '虚弱', desc: '每回合攻击力-1（最低0）', rt: '每 5 秒攻击 -1（最低 1）；清空房间后恢复' },
    { name: '迟钝', desc: '每回合闪避率-5%（最低0）', rt: '每 5 秒闪避 -5%（最低 0）；清空房间后恢复' },
    { name: '生命流失', desc: '每回合失去1点生命（无视护盾）', rt: '每 5 秒失去 1 点生命（无视护盾）' },
    { name: '易伤', desc: '受到伤害+2', rt: '每次被命中额外承受 2 点伤害' },
    { name: '贪婪', desc: '战斗胜利金币减半', rt: '击杀敌人与开宝箱获得的金币减半' }
  ];

  /**
   * 经典模式环境效果（实时化）
   * 名字与经典模式一致；rt 说明它在 2D 里落到哪个动作上。
   * 附带的钩子名就是实现位置，方便对照调试。
   */
var WORLD_ENVS = [
    { name: '荆棘之地', desc: '每次攻击时受到 {value} 当前生命的反弹伤害（无视护盾）', rt: '每次命中敌人，自己也掉 {value} 当前生命；敌人打你时同样反噬它', hook: 'thorn' },
    { name: '虚弱之雾', desc: '所有单位攻击力 {value}（最低1）', rt: '双方伤害 ×(1-{value})', hook: 'atkDown' },
    { name: '护盾崩坏', desc: '每回合失去 {value} 当前护盾（至少1点）', rt: '每 5 秒失去 {value} 当前护盾', hook: 'shieldDecay' },
    { name: '治疗抑制', desc: '所有治疗效果 {value}（治疗药水、吸血、技能）', rt: '所有治疗 ×(1-{value})', hook: 'healDown' },
    { name: '能量涌动', desc: '攻击力 {attackBonus}，每回合自伤 {selfDamage} 最大生命', rt: '双方伤害 ×(1+{attackBonus})，每 5 秒自伤 {selfDamage} 最大生命', hook: 'atkUp' },
    { name: '闪避领域', desc: '所有单位闪避率 {value}（上限50%）', rt: '双方闪避 +{value}：敌人有几率闪开你的攻击（飘字「闪开」）', hook: 'dodge' },
    { name: '暴击共振', desc: '所有单位暴击伤害 {value}', rt: '双方暴击伤害 +{value}', hook: 'critDmg' },
    { name: '连击风暴', desc: '所有单位连击率 {value}（上限40%）', rt: '你的连击加成 +{value}；敌人命中后有 {value} 概率立刻再打一下', hook: 'combo' },
    { name: '死亡回响', desc: '敌人死亡时，对玩家造成 {value} 最大生命的伤害（无视护盾）', rt: '每击杀一个敌人，失去 {value} 最大生命（无视护盾）', hook: 'deathEcho' },
    { name: '吸血诅咒', desc: '所有单位攻击时恢复 {value} 最大生命（至少1点）', rt: '双方每次命中回复 {value} 最大生命', hook: 'lifesteal' },
    { name: '缓慢凋零', desc: '每回合所有单位失去 {value} 最大生命（至少1点）', rt: '每 5 秒双方失去 {value} 最大生命（含上限）', hook: 'decay' },
    { name: '能量导管', desc: '每回合所有单位获得 {value} 最大生命的护盾（至少1点）', rt: '每 5 秒你获得 {value} 最大生命的护盾（敌人无护盾条，只结算你）', hook: 'shieldGain' },
    { name: '厄运', desc: '所有单位受到伤害 {value}', rt: '双方受到伤害 ×(1+{value})', hook: 'dmgUp' },
    { name: '幸运', desc: '所有单位暴击率 {value}', rt: '双方暴击率 +{value}', hook: 'lucky' },
    { name: '时间扭曲', desc: '每回合所有单位额外消耗 {value} 当前生命（无视护盾）', rt: '每 5 秒双方额外失去 {value} 当前生命（无视护盾）', hook: 'timeWarp' }
  ];

  /** 名字 → 实时化定义（运行时按名字查） */
  /**
   * 诅咒查表：宿主用 setCursePool 下发过就以它为**唯一**依据（可借此禁用某条），
   * 否则退回内置 10 条。
   * ⚠️ 表外的名字会被静默丢弃（不报错），所以新增诅咒前必须先下发池子（风险 R9）。
   */
function curseByName(n) {
    var list = HOST.cursePool || RT_CURSES;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].name === n) return list[i];
    return null;
  }

function envByName(n) { return WORLD_ENVS.filter(function (e) { return e.name === n; })[0] || null; }

  /**
   * 图鉴里展示经典文案时，把 {value} / {attackBonus} 这类占位符写成「<数值>」
   * 真实数值只有「当前生效」的那一条才有（要由宿主按层数与难度算），其余条目印出 {value} 只是噪音。
   */
function envPlaceholderText(tpl) {
    return String(tpl == null ? '' : tpl).replace(/\{[A-Za-z]+\}/g, '<数值>');
  }

var state = {
    game: null,
    scene: null,
    container: null,
    available: false,
    enabled: true,
    booted: false,
    settings: null,
    quality: 'medium',
    renderMode: null,        // 'webgl' | 'canvas'（实际落地的渲染器）
    compatMode: false,       // 是否退到了「极简渲染配置」（画质糙一点，玩法不变）
    contextLost: false,      // WebGL 上下文是否正被系统回收（iOS 切后台常见）
    lastInitError: null,     // 初始化失败原因（供宿主显示在界面上）
    _webglProbe: undefined,  // WebGL 探测结果缓存（undefined = 尚未探测）
    _gestureGuard: false,    // 手势守卫是否已安装
    _visibilityBound: false, // 前台唤醒是否已绑定
    actionHandler: null,
    bridge: {},
    pendingStart: null
  };

  // ============================================================
  //  画质档位（设备自适应）
  // ============================================================
var QUALITY = {
    high:   { stars: 130, particles: true, count: 14 },
    medium: { stars: 85,  particles: true, count: 9 },
    low:    { stars: 40,  particles: false, count: 0 }
  };

  /**
   * WebGL 可用性主动探测
   * ------------------------------------------------------------
   * 注意：探测结果**只用来决定画质档位**，不再用来否决 WebGL 渲染器。
   * 原因是这个探测本身在苹果设备上很不可靠：它建的是 1×1 的小 context，
   * 省电模式 / 硬件加速被关 / context 名额紧张时它能过，真建 960×540 的游戏
   * context 时才翻脸；反过来，探测失败也不代表极简配置建不出来。
   * 所以渲染器选择改由 init 里的四段式尝试负责，这里只回答「大概有多强」。
   *
   * 探测用的 context 必须立刻释放 —— 移动端 WebGL context 名额有限（通常 8~16 个），
   * 泄露一个就可能让真正的游戏 context 创建失败。
   */
function probeWebGL(force) {
    if (!force && state._webglProbe !== undefined) return state._webglProbe;
    state._webglProbe = (function () {
      var gl = null;
      try {
        var c = document.createElement('canvas');
        c.width = 1; c.height = 1;
        var opts = { failIfMajorPerformanceCaveat: false, antialias: false, depth: true, stencil: false };
        gl = c.getContext('webgl', opts) || c.getContext('experimental-webgl', opts);
        if (!gl) return false;
        // 能拿到 context 不代表真能用：部分设备 context 建得出来、着色器却编译失败
        var sh = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(sh, 'precision mediump float;\nvoid main(){gl_Position=vec4(0.0,0.0,0.0,1.0);}');
        gl.compileShader(sh);
        var ok = !!gl.getShaderParameter(sh, gl.COMPILE_STATUS);
        gl.deleteShader(sh);
        return ok;
      } catch (e) {
        return false;
      } finally {
        try {
          if (gl) {
            var lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
          }
        } catch (e2) { /* 忽略 */ }
      }
    })();
    return state._webglProbe;
  }

function detectQuality() {
    var s = state.settings || loadSettings();
    if (s.quality && s.quality !== 'auto') return s.quality;
    try {
      var cores = navigator.hardwareConcurrency || 4;
      if (cores <= 2) return 'low';
      // 低内存设备（低端安卓机常见）直接压到最低档
      if (navigator.deviceMemory && navigator.deviceMemory <= 2) return 'low';
      // WebGL 不可用 → Phaser 走 Canvas 渲染器，那是纯 CPU 光栅化，
      // 手机端必须压到最低档，否则每一帧都在掉。
      if (!probeWebGL()) return 'low';
      // 触摸设备默认封顶中档：高画质那套星尘 + 粒子在手机上掉帧明显，
      // 而「能不能玩」比「好不好看」重要。
      if (isTouchDevice()) return 'medium';
      return cores <= 4 ? 'medium' : 'high';
    } catch (e) { return 'medium'; }
  }

function qp() { return QUALITY[state.quality] || QUALITY.medium; }

  // ============================================================
  //  工具
  // ============================================================
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

function rnd(a, b) { return a + Math.random() * (b - a); }

function ri(a, b) { return Math.floor(rnd(a, b + 1)); }

  /**
   * 中文文本的换行配置
   * ------------------------------------------------------------
   * Phaser 默认的 wordWrap 是「按空格断行」的 basicWrap —— 而中文句子没有空格，
   * 于是整段文字**根本不会换行**：它无视宽度限制一路横穿出去，压在旁边的元素上。
   * 图鉴里「文字叠在一起」的主因就是这个，而不是坐标算错。
   * 凡是中文正文都必须带上 useAdvancedWrap（按字符断行）。
   */
function wrapCN(width) { return { width: width, useAdvancedWrap: true }; }

function fmt(n) { return Math.round(n) + ''; }

  /** 0xRRGGBB → '#rrggbb'（飘字要字符串，颜色却来自角色形象表里的数值） */
function hexOf(c) { return '#' + ('000000' + ((c | 0) >>> 0).toString(16)).slice(-6); }

  /** 毫秒 → 「M 分 S 秒」 */
function fmtTime(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    return m > 0 ? (m + ' 分 ' + (s % 60) + ' 秒') : (s + ' 秒');
  }

  /**
   * 引导兜底：Phaser 在「内置纹理已被解码缓存」的情况下，会在场景管理器注册
   * READY 回调之前就发出 READY（热刷新/二次进入时可能出现），结果是场景永远
   * 没进入队列 —— 表现为全屏黑屏、试炼打不开。这里检测并手动补齐队列。
   */
function ensureSceneBooted(game, SceneClass) {
    if (!game || !game.scene) return false;
    var sm = game.scene;
    if (sm.scenes && sm.scenes.length > 0) return false;   // 已正常引导
    if (game.isRunning !== true) return false;              // 引擎自身尚未引导完，等下一轮
    try {
      sm.isBooted = false;
      sm._pending = [{ key: 'default', scene: SceneClass, autoStart: true, data: {} }];
      sm.bootQueue();
      console.log('[战斗2D] 检测到场景队列未启动，已手动补齐引导（Phaser 时序兜底）');
      return true;
    } catch (e) {
      console.warn('[战斗2D] 场景引导兜底失败：', e);
      return false;
    }
  }

  /** 安排若干次引导检查：热刷新时 Phaser 可能在纹理就绪后才发出 READY */
function scheduleBootGuard() {
    [0, 200, 800, 2000].forEach(function (ms) {
      setTimeout(function () { ensureSceneBooted(state.game, BattleScene); }, ms);
    });
  }

  /**
   * 画布尺寸校正
   * 2D 舞台被隐藏（display:none）期间父容器尺寸为 0，Phaser 的 RESIZE 模式会把
   * 画布压成 0×0，再次显示时若不校正，所有界面坐标都会算错。
   */
function fixCanvasSize() {
    var game = state.game, host = state.container;
    if (!game || !game.scale || !host) return;
    try {
      var vv = global.visualViewport;
      // iOS 上 window.innerHeight 是「含地址栏」的高度，visualViewport 才是真实可视区
      var availH = Math.round((vv && vv.height) || global.innerHeight || 0);
      var w = Math.max(1, host.clientWidth || global.innerWidth || 1);
      var h = Math.max(1, host.clientHeight || availH || 1);
      // 容器比可视区还高时按可视区收一收：否则底部那排触摸按钮正好落在地址栏
      // 底下，看得见却点不到（iOS 横屏时地址栏尤其占地方）
      if (availH > 0 && h > availH + 1) h = availH;
      var need = game.scale.width < 2 || game.scale.height < 2 ||
        Math.abs(game.scale.width - w) > 2 || Math.abs(game.scale.height - h) > 2;
      if (!need) return;
      game.scale.resize(w, h);
      if (state.scene && state.scene.ready) state.scene.onResize({ width: w, height: h });
    } catch (e) { /* 尺寸校正失败不影响战斗 */ }
  }

var MAX_CANVAS_PIXELS = 16777216;

var BUDGET_PIXELS = 4000000;

  // ⚠️ BUDGET_PIXELS 是"清晰 ↔ 帧率"的**唯一旋钮**：调大更清楚但更吃填充率。
  //    小屏高分（例如 800×360 逻辑 @3 倍 = 259 万像素）根本不触发限流，
  //    大屏高密度（1920×990 @2 倍 = 760 万）才会退到 1.5 / 1.25。

  /** 设备**标称**密度（1~3）。只用于诊断与限流输入，不要拿它去乘坐标 */
function realDeviceDpr() {
    var d = 1;
    try {
      if (typeof global.devicePixelRatio === 'number' && global.devicePixelRatio > 0) {
        d = global.devicePixelRatio;
      }
    } catch (e) { /* 忽略 */ }
    return Math.max(1, Math.min(3, d));
  }

  /**
   * 这一档该用多大密度（物理像素 = 逻辑像素 × 本函数值）
   * 超预算就按 0.25 一档往下降：宁可稍糊也不卡 —— 低配机上"清晰"不能拿帧率换。
   */
function densityFor(lw, lh, isGL) {
    // Canvas 渲染器是纯 CPU 光栅化，没有投影可放大（放大只会让画面变小），
    // 因此这类设备保持 1 = 与旧版本完全一致。
    if (!isGL) return 1;
    if (!(lw > 0 && lh > 0)) return 1;
    var d = realDeviceDpr();
    var cap = Math.min(MAX_CANVAS_PIXELS, BUDGET_PIXELS);
    // 不超预算就**原样**用设备密度（2.625 这种非整数也照用）：
    // 只有画布像素与设备像素严格 1:1，才不会再多一层重采样。
    if (lw * d * lh * d <= cap) return d;
    // 超预算才按 0.25 一档降（此时本来就不是 1:1 了，取整齐值便于诊断）
    while (d > 1 && lw * d * lh * d > cap) d -= 0.25;
    if (d < 1) d = 1;
    return Math.round(d * 4) / 4;     // 量化到 0.25，避免出现 1.13 这种怪值
  }

  /** 建引擎之前先把这一档密度算出来（场景 create 里生成纹理要用它） */
function preseedDensity(container, isGL) {
    try {
      var lw = container ? Math.round(container.clientWidth || 0) : 0;
      var lh = container ? Math.round(container.clientHeight || 0) : 0;
      state._dprCanvas = densityFor(lw, lh, isGL);
    } catch (e) {
      state._dprCanvas = 1;
    }
    return state._dprCanvas;
  }

  /** 全项目唯一的密度口径（未算出之前一律 1 = 老行为）。纹理与文字分辨率只认它 */
function deviceDpr() {
    var d = state._dprCanvas;
    return (d > 0) ? d : 1;
  }

  /** 实际渲染密度 = 画布像素 / 逻辑尺寸（诊断用，永远反映真相） */
function renderDpr() {
    var g = state.game, sc = g && g.scale, c = g && g.canvas;
    if (!sc || !c || !(sc.width > 0)) return deviceDpr();
    return Math.max(1, c.width / sc.width);
  }

  /**
   * 装接法：把上面三件事挂到 Phaser 上
   * ------------------------------------------------------------
   * 只改三个"输出口"，不改任何一处游戏逻辑：
   *   ① ScaleManager.updateScale   —— 唯一决定 canvas.width/height 的地方
   *   ② renderer.resize            —— 决定 GL 视口 / 裁剪矩形 / 清屏范围
   *   ③ renderer.preRenderCamera   —— 决定每台相机绘制时被裁到哪里
   */
function installDensity(game) {
    if (!game || !game.scale || state._densityInstalled) return false;
    state._densityInstalled = true;
    var sc = game.scale, r = game.renderer;

    // ① 画布后备像素 = 逻辑尺寸 × 密度。
    //    gameSize / baseSize / displaySize 仍写**逻辑**尺寸（与原生 RESIZE 完全一致）：
    //    相机尺寸、指针换算、displayScale 全靠它们，一动就全盘错位。
    sc.updateScale = function () {
      var lw = Math.max(1, Math.round(this.parentSize.width));
      var lh = Math.max(1, Math.round(this.parentSize.height));
      var gl = !!(game.renderer && game.renderer.gl);
      var d = densityFor(lw, lh, gl);
      if (d !== state._dprCanvas) {
        state._dprCanvas = d;
        state._dprDirty = true;      // 纹理/字号是"按密度生成一次"的，需要重建
      }
      this.displaySize.setSize(lw, lh);
      this.gameSize.setSize(lw, lh);
      this.baseSize.setSize(lw, lh);
      this.canvas.width = Math.round(lw * d);
      this.canvas.height = Math.round(lh * d);
      // 渲染器必须与画布同步：Phaser 只在 baseSize 变化时才调 renderer.resize，
      // 而"画布像素变大、逻辑尺寸不变"（正是本改动的形态）不会触发它 ——
      // 不同步的话 GL 视口会停在上一个尺寸，画面只画进左下角一块。
      var gm = state.game;
      if (gm && gm.renderer && typeof gm.renderer.resize === 'function' &&
          (gm.renderer.width !== this.canvas.width || gm.renderer.height !== this.canvas.height)) {
        try { gm.renderer.resize(lw, lh); } catch (e) { /* 忽略 */ }
      }
    };

    if (r && typeof r.setProjectionMatrix === 'function') {
      // ② 渲染器尺寸 = 画布物理像素（视口 / 裁剪 / 清屏 / 遮罩全部自洽），
      //    投影矩阵 = 逻辑尺寸（坐标照旧按逻辑铺满整张画布）。
      var origResize = r.resize.bind(r);
      r.resize = function (w, h) {
        var pw = Math.round(this.canvas.width || 0);
        var ph = Math.round(this.canvas.height || 0);
        origResize(pw > 0 ? pw : w, ph > 0 ? ph : h);
        this.setProjectionMatrix(w, h);
      };

      // ③ 相机裁剪矩形 = 整张画布物理像素。
      //    ⚠️ 相机自己的 width/height 必须保持**逻辑**口径（跟随 / 死区 / 边界 /
      //    worldView 全按它算），所以这里只是"临时换成物理裁剪、画完换回来"。
      //    不这么做的话，裁剪框只有逻辑尺寸那么大 —— 画面只画出左下角一块。
      var origPRC = r.preRenderCamera.bind(r);
      r.preRenderCamera = function (cam) {
        var sw = cam.width, sh = cam.height, sx = cam.x, sy = cam.y;
        cam.x = 0; cam.y = 0;
        cam.width = Math.round(this.canvas.width) || sw;
        cam.height = Math.round(this.canvas.height) || sh;
        origPRC(cam);
        cam.width = sw; cam.height = sh; cam.x = sx; cam.y = sy;
      };
    }
    return true;
  }

  /**
   * 文字按密度重新栅格化
   * ------------------------------------------------------------
   * Phaser 的 Text 是**预渲染纹理**：字号 14px 就栅格化一张 14px 高的图，
   * 投影放大 3 倍 = 把那张小图放大 3 倍 → 糊。
   * setResolution(d) 只改纹理的像素密度、**不改显示尺寸**，所以布局一行都不用动。
   */
function applyTextDensity(list, d) {
    if (!list) return 0;
    d = d || deviceDpr();
    var arr = list.list ? list.list : list;
    var n = 0;
    for (var i = 0; i < arr.length; i++) {
      var o = arr[i];
      if (!o) continue;
      if (o.type === 'Text') {
        // 自定义布局把文字缩放过时，sharpenScaledText 会记一个更高的 _layoutRes，
        // 取两者较大值，避免两条路径互相把对方的分辨率改小。
        var want = Math.max(d, o._layoutRes || 0);
        if (o._textRes !== want && typeof o.setResolution === 'function') {
          o._textRes = want;
          try { o.setResolution(want); n++; } catch (e) { /* 单条失败不影响其它 */ }
        }
      } else if (o.list) {
        n += applyTextDensity(o.list, d);
      }
    }
    return n;
  }

  /**
   * 只读设备诊断（真机排查用）
   * ------------------------------------------------------------
   * 手机上打不开控制台：在地址栏里敲 `javascript:战斗2D.设备诊断()`
   * 或由宿主显示出来。三个比值各自对应一类故障：
   *   · 渲染密度 ≈ 设备DPR            → 正常
   *   · 渲染密度 < 设备DPR 且 > 1     → 被预算限流（性能保护，不是故障）
   *   · 渲染密度 == 1                 → 未生效（Canvas 渲染器 或 预算压到 1）
   *   · 画布CSS比 != 1                → CSS 把画布拉伸过，1:1 被破坏
   */
function densityReport() {
    var out = {
      设备DPR: realDeviceDpr(),
      渲染密度: Math.round(renderDpr() * 100) / 100,
      预算像素: BUDGET_PIXELS
    };
    var g = state.game;
    if (!g || !g.canvas || !g.scale) { out.说明 = '引擎还没启动'; return out; }
    var c = g.canvas, sc = g.scale, r = g.renderer;
    out.逻辑尺寸 = Math.round(sc.width) + '×' + Math.round(sc.height);
    out.画布像素 = c.width + '×' + c.height;
    out.画布CSS = c.clientWidth + '×' + c.clientHeight;
    out.画布CSS比 = c.clientWidth ? Math.round(c.width / c.clientWidth * 100) / 100 : null;
    if (r) {
      out.渲染器 = r.width + '×' + r.height;
      out.投影 = (r.projectionWidth || 0) + '×' + (r.projectionHeight || 0);
      try {
        if (r.gl) {
          out.GL视口 = r.gl.getParameter(r.gl.VIEWPORT).join(',');
          out.GL缓冲 = r.gl.drawingBufferWidth + '×' + r.gl.drawingBufferHeight;
        }
      } catch (e) { /* 忽略 */ }
    }
    if (state.scene && state.scene.cameras && state.scene.cameras.main) {
      var cam = state.scene.cameras.main;
      out.主相机 = Math.round(cam.width) + '×' + Math.round(cam.height) +
        ' zoom=' + cam.zoom + ' scroll=' + Math.round(cam.scrollX) + ',' + Math.round(cam.scrollY);
    }
    var d = deviceDpr();
    if (d >= realDeviceDpr() - 0.01) out.结论 = '正常：整屏按设备密度渲染';
    else if (d > 1) out.结论 = '已限流：' + d + ' 倍（性能保护，不是故障）';
    else out.结论 = '未生效：密度为 1（Canvas 渲染器 或 预算被压到 1）';
    return out;
  }

  // ============================================================
  //  环境主题（按难度切换星雾与火星）
  // ============================================================
var ENV_THEMES = {
    easy:   { name: '简单', star: 0xffffff, fog: 0x2a4a6a, fogAlpha: 0.16, ember: false, ground: 0x2a3446 },
    normal: { name: '普通', star: 0x9fd8ff, fog: 0x4a1a3a, fogAlpha: 0.22, ember: false, ground: 0x2e2a40 },
    hard:   { name: '困难', star: 0xffc9a0, fog: 0x5a2410, fogAlpha: 0.26, ember: true,  ground: 0x3a2a2a },
    hell:   { name: '地狱', star: 0xff8a5a, fog: 0x6a0a08, fogAlpha: 0.32, ember: true,  ground: 0x40201a }
  };

function envThemeFor(diff) {
    if (diff === 'easy') return ENV_THEMES.easy;
    if (diff === 'hard' || diff === 'custom') return ENV_THEMES.hard;
    if (diff === 'hell') return ENV_THEMES.hell;
    return ENV_THEMES.normal;
  }

  /**
   * 创建 Phaser.Game
   * 渲染器由调用方决定，失败时可以换另一种再试一次 —— Phaser.AUTO 内部不会这么做。
   */
  /**
   * 渲染配置：标称档 / 极简档
   * ------------------------------------------------------------
   * 标称档就是原来那一套。极简档是给「WebGL 检测得到、真建 context 就翻脸」的
   * 设备准备的 —— iOS 省电模式、Safari 里关掉硬件加速、WebGL context 名额被上一个
   * 页面占着、低内存机型，这些情况下标称参数会直接创建失败，而失败就等于
   * 「被丢回文字界面」，对玩家来说就是"苹果玩不了 2D"。
   *
   * 极简档只动渲染与显存相关的开关，**完全不动 scale / physics / scene**，
   * 所以退到极简档只是画面糙一点（关抗锯齿、关像素吸附以外的修饰），玩法一模一样。
   *   · preserveDrawingBuffer / desynchronized：iOS 上最吃显存的两项
   *   · powerPreference 压到 low-power：省电模式下 high-performance 会被直接拒绝
   *   · batchSize 减半：顶点缓冲占用减半
   */
function renderConfig(minimal) {
    if (!minimal) return { antialias: false, pixelArt: true, roundPixels: false };
    return {
      antialias: false,
      pixelArt: false,
      roundPixels: true,
      preserveDrawingBuffer: false,
      desynchronized: false,
      failIfMajorPerformanceCaveat: false,
      clearBeforeRender: true,
      powerPreference: 'low-power',
      batchSize: 2048
    };
  }

function createGame(container, Phaser, renderType, minimal) {
    return new Phaser.Game({
      type: renderType,
      parent: container,
      width: 960,
      height: 540,
      backgroundColor: '#07070f',
      scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.NO_CENTER },
      physics: { default: 'arcade', arcade: { gravity: { y: GRAVITY }, debug: false } },
      render: renderConfig(minimal),
      audio: { noAudio: true },
      scene: [BattleScene]
    });
  }

  // ============================================================
  //  苹果设备（iOS / iPadOS / macOS Safari）专项适配
  // ============================================================

  /** 是否苹果移动端。iPadOS 13+ 的 UA 伪装成 Mac，靠「Mac + 多指触摸」识别 */
function isAppleTouch() {
    try {
      var ua = navigator.userAgent || '';
      if (/iPad|iPhone|iPod/.test(ua)) return true;
      if (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1) return true;
      return false;
    } catch (e) { return false; }
  }

  /** 是否已经从主屏幕启动（iOS 上这是唯一能拿到「真全屏 + 无地址栏」的方式） */
function isStandalone() {
    try {
      if (navigator.standalone) return true;
      if (window.matchMedia) {
        if (window.matchMedia('(display-mode: standalone)').matches) return true;
        if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
      }
      return false;
    } catch (e) { return false; }
  }

  /**
   * 手势守卫
   * ------------------------------------------------------------
   * iOS Safari 从 10 开始就**忽略** user-scalable=no：双指捏合、双击仍然会缩放页面。
   * 在横版动作里这是灾难 —— 玩家手指一并拢，画面就被放大到只剩半个屏幕，
   * 而界面上没有任何入口能缩回去（只能刷新重进）。
   * Safari 专有的 gesture* 事件是唯一能拦住它的钩子，双指 touchmove 作为兜底。
   *
   * 这里刻意**不碰 touchend**：在 touchend 上 preventDefault 会连带吃掉 DOM 按钮的
   * click 合成，设置 / 图鉴 / 退出试炼就全都点不动了。双击缩放交给 CSS 的
   * touch-action: manipulation（iOS 13+ 生效）去解决。
   */
function installGestureGuard() {
    if (state._gestureGuard) return;
    state._gestureGuard = true;
    try {
      ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (ev) {
        document.addEventListener(ev, function (e) {
          if (e && e.cancelable) e.preventDefault();
        }, { passive: false });
      });
      document.addEventListener('touchmove', function (e) {
        // 双指 = 缩放意图，一律拦；单指放行，交给画布里的摇杆
        if (e.touches && e.touches.length > 1 && e.cancelable) e.preventDefault();
      }, { passive: false });
    } catch (e) { /* 老浏览器不支持 passive 选项：忽略，CSS 那一层仍在 */ }
  }

  /**
   * 渲染健康看门狗
   * ------------------------------------------------------------
   * iOS 上「切出去看一眼消息 / 锁屏 / 来电横幅」之后回来，WebGL context 被系统回收
   * 是常态（Safari 比安卓激进得多）。原来的表现是全黑，只能刷新页面重进。
   * 这里补三件事：
   *   · 拦 webglcontextlost 并 preventDefault —— 不拦的话浏览器根本不会再发 restored
   *   · restored 之后刷新尺寸 + 唤醒循环（Phaser 自己会重传纹理，这里只补外围）
   *   · 回到前台主动 wake + refresh，修掉 iOS 上 rAF 被系统掐掉后不再续上的情况
   */
function bindRenderHealth(game) {
    if (game && game.canvas && !game.canvas.__dshRenderHealth) {
      game.canvas.__dshRenderHealth = true;
      game.canvas.addEventListener('webglcontextlost', function (e) {
        if (e && e.cancelable) e.preventDefault();
        state.contextLost = true;
        console.warn('[战斗2D] WebGL 上下文被系统回收，等待自动恢复…');
      }, false);
      game.canvas.addEventListener('webglcontextrestored', function () {
        state.contextLost = false;
        console.log('[战斗2D] WebGL 上下文已恢复');
        API.show();
        fixCanvasSize();
        if (state.scene && state.scene.onContextRestored) {
          try { state.scene.onContextRestored(); } catch (e) { /* 恢复辅助失败不影响主流程 */ }
        }
      }, false);
    }

    if (state._visibilityBound) return;
    state._visibilityBound = true;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      // 回到前台：rAF 停过、visualViewport 变了，尺寸与循环都要补一手
      try { if (state.game && state.game.loop) state.game.loop.wake(); } catch (e) { /* 忽略 */ }
      try { if (typeof global._updateTrial2DVh === 'function') global._updateTrial2DVh(); } catch (e) { /* 忽略 */ }
      fixCanvasSize();
      try { if (state.game && state.game.scale) state.game.scale.refresh(); } catch (e) { /* 忽略 */ }
    });
  }

  /* ===== BattleScene：构造 / 主循环 / 场景生命周期 ===== */
  class BattleScene extends Phaser.Scene {
constructor() { super({ key: 'TrialBattle' }); }

create() {
      state.scene = this;
      this.ready = false;
      this.floor = 0;
      this.points = 0;
      this.enemies = [];
      this.projectiles = [];
      this.shots = [];          // 主角的远程弹丸（箭矢 / 奥术弹 / 灵能波）
      this.groundTiles = [];
      this.groundStrips = [];       // v2.9 P3：地面分段视觉（平厅 1 条 / 断桥 2~3 条）
      this.groundSegments = [];     // v2.9 P3：地面分段区间（坠落传送用）
      this.platformTiles = [];
      this.platformStrips = [];
      this.platformDecor = [];      // 2.9.1 F1：平台附属视觉（上层支撑柱 / 侧壁）
      // ===== 2.9 P0：骨架 / 目标（都是"每房间重算"的临时状态） =====
      this.roomSkeleton = null;    // 本房间抽中的骨架：flat / double / bridge
      this.platformSpots = [];     // 本房间平台摆位（调试 / 分布统计）
      this.roomObjective = null;   // 统一房间目标 { type, need, got, done }
      this._terrainParams = null;  // 最近一次骨架参数快照（调试）
      this._flatLayout = null;     // 最近一次平厅布局（含高度上下限，调试）
      this.skeletonParts = [];     // P3 骨架的附属对象（上层地板 / 遮罩等）
      // ===== 2.9 P1：单向平台 / 加速下坠 / 读条拾取 =====
      this._platformPass = false;  // 是否正在"穿过单向平台"（加速下坠）
      this._hurtAt = 0;            // 最近一次真正受伤的时间（读条打断用）
      // ===== 2.9 P4：机制房（调试单房间 / 塌陷 / 守点 / 限时） =====
      this.collapse = null;
      this.holdZone = null;
      this.timedRoom = null;
      this._forceSkeleton = null;  // 调试：强制指定骨架（不走抽签）
      this._noPlatforms = false;   // 无浮台变体（塌陷房专用）
      this._roomMechanic = null;   // 本房间挂载的机制
      this._floorMechanicCount = 0; // 本层已出现的机制房数（每层保底用）
      this._floorMechanicKinds = {}; // 本层已出现过的机制种类（保底时优先没出现过的）
      // 3.0.2 · §1.6：竖塔保底计数（连续几次"该抽竖塔却没抽到"），整局累积、跨层不清
      this._verticalGap = 0;
      this.mechanicEnabled = { collapse: true, hold: true, timed: true };
      this.previewMode = false;    // 调试单房间：走进传送门 = 完成一局（不打开地图）
      this.previewEnded = false;
      this.collapseRecords = [];   // 塌陷回廊的每局记录（预览页导出 / 验收）
      this.boss = null;
      this.attacking = false;
      this.attackHits = {};
      this.running = false;
      this.portalOpen = false;
      this.comboCount = 0;
      this.comboTimer = 0;

      // 房间地图状态
      this.floorMap = null;      // 当前层地图（节点 + 连线）
      this.roomNode = null;      // 当前所在房间
      this.mapOpen = false;      // 地图界面是否打开（打开时物理与战斗逻辑暂停）
      this.roomGoal = null;      // 宝箱 / 祭坛等非战斗房间的目标
      this.difficulty = 'normal';
      this.env = ENV_THEMES.normal;

      // 画面内界面状态（死亡 / 商店 / 确认框）
      this.shopOpen = false;
      this.shopLayer = null;
      this.shopTab = 0;
      this.shopPage = 0;
      this.shopData = null;
      this.deathOpen = false;
      this.deathLayer = null;
      this.confirmOpen = false;
      this.confirmLayer = null;
      this.pendingMapAfterShop = false;
      this._finished = false;
      this._pausedForShop = false;

      // 战绩（死亡结算显示）
      this.kills = 0;
      this.roomsCleared = 0;
      this.runStartedAt = 0;

      // 跳劈状态
      this.diving = false;
      this.diveHits = {};
      this.diveReadyAt = 0;
      this.diveFx = null;

      // 界面按钮命中区（画面坐标，随窗口重排）
      this.hudButtons = [];
      this.panelButtons = { confirm: [], shop: [], death: [], map: [], choice: [], pause: [], relic: [], relicStats: [] };
      this.shopItemRects = [];
      this.nearestEnemy = null;
      this._viewPaused = false;
      this._pausedForConfirm = false;
      // ===== 遗物条与遗物详情（v2.8.1）=====
      this.relicStrip = null;          // 血条下方的常驻图标行
      this.relicStripIcons = [];
      this.relicRects = [];            // 遗物条命中区
      this._relicStripVisible = false;
      this.relicOpen = false;          // 遗物详情卡片是否打开
      this.relicView = 'list';         // 'list' | 'stats'
      this.relicPage = 0;
      this.relicPageCount = 1;
      this.relicRects2 = [];           // 详情卡片内的列表命中区（暂未做点击，留给后续）
      this.relicLayer = null;
      this.relicStatsLayer = null;
      this._pausedForRelic = false;
      this.hudDensity = 'auto';        // 由设置写入：auto / full / compact / minimal

      // 对象池：飘字文本复用（性能优化，长时间战斗不产生垃圾）
      this.floatPool = [];
      this.floats = [];

      buildTextures(this);
      this.buildAnimations();
      this.buildBackground();

      // HUD 密度：从已保存的设置里读一次（buildHud 会按它决定遗物条与属性面板的取舍）。
      // 之后设置面板每次改动都会经 API.setSettings → applyHudDensity 实时推过来。
      this.hudDensity = (state.settings && state.settings.hudDensity) || 'auto';

      // 物理分组：静态地形 + 敌人组（碰撞器只需建立一次）
      this.solids = this.physics.add.staticGroup();
      this.enemyGroup = this.physics.add.group();

      this.buildHero();
      this.buildHud();
      // 3.1 · B2：房间小地图（拖动时出现）。建在 HUD 之后：它要读数值字幕的基准位置
      this.buildMinimap();
      this.buildInput();

      // 碰撞：主角与敌人都会站在地形上
      // 3.0 批7：两条 collider 都带上"地形过滤"，把「穿楼板」做成**单方级别**的：
      //   玩家按 ↓ 穿层 / 敌人 dropChase 穿层，都只放行**这一方自己**，
      //   不再去关平台 body（那是全局的：玩家一穿层，同层敌人跟着掉下去）。
      this.physics.add.collider(this.hero, this.solids, null, this.heroTileFilter, this);
      this.physics.add.collider(this.enemyGroup, this.solids, null, this.enemyTileFilter, this);
      // 主角与敌人互相阻挡（不可穿过身体）。
      // 留一个引用：跳劈下坠期间要临时关掉它（见 tryDiveAttack），不然英雄会把敌人
      // 一帧一帧地挤进地面里去。
      // v2.9 P2：碰撞回调承担「踩头弹跳」——从上方砸到敌人头顶时弹起并重置空中攻击。
      this._heroEnemyCollider = this.physics.add.collider(this.hero, this.enemyGroup,
        this.onHeroEnemyContact, null, this);

      this.scale.on('resize', this.onResize, this);

      // HUD 文字按当前密度栅格化一次（新建的文字由 installFontDefault 的工厂补丁
      // 直接带上 resolution，这里补的是 buildHud 过程中已经建好的那一批）。
      applyTextDensity(this.children.list);
      state._dprDirty = false;

      this.ready = true;
      console.log('[战斗2D] 战斗场景就绪（横版实时战斗）');

      if (state.pendingStart) {
        var d = state.pendingStart;
        state.pendingStart = null;
        this.beginRun(d);
      }
    }

    /**
     * 应用环境主题（难度 → 星色 / 雾色 / 火星粒子）
     * 阶段5：简单·白星光 普通·蓝星光 困难·暖色 地狱·红色火焰
     */
applyEnvironment(diff) {
      this.difficulty = diff || 'normal';
      this.env = envThemeFor(this.difficulty);
      if (!this.bgStars) return;   // 背景尚未建立
      this.refreshEnvironment();
    }

refreshEnvironment() {
      var env = this.env || ENV_THEMES.normal;
      var W = this.scale.width, H = this.scale.height;
      if (this.bgStars) {
        this.bgStars.forEach(function (s) {
          s.setFillStyle(env.star, 0.12 + s._layer * 0.16);
        });
      }
      if (this.fog) {
        if (TOGGLES.fogStyle === 'rect') {
          this.fog.setFillStyle(env.fog, env.fogAlpha);
        } else {
          this.fog.setTint(env.fog);
          this.fog.setAlpha(env.fogAlpha);
        }
      }
      if (this.fogBlobs) {
        this.fogBlobs.forEach(function (b) { b.setTint(env.fog); });
      }
      // 3.0.2：`this.fogFar` 是从未创建过的死引用（2.9 的远雾层没做），已删除

      // 地狱 / 困难：上升火星
      var wantEmber = !!env.ember && qp().particles && !(state.settings && state.settings.particles === false);
      if (wantEmber && !this.emberEmitter) {
        try {
          this.emberEmitter = this.add.particles(0, 0, TEX.spark, {
            x: { min: -40, max: W + 40 }, y: H + 20,
            speedY: { min: -150, max: -60 }, speedX: { min: -24, max: 24 },
            lifespan: 2800, frequency: 120, quantity: 1,
            scale: { start: 0.5, end: 0 }, alpha: { start: 0.85, end: 0 },
            tint: [0xff7a3a, 0xffb060, 0xff4a20], blendMode: 'ADD'
          });
          this.emberEmitter.setDepth(3);
          this.emberEmitter._texKey = TEX.spark;   // 3.1 · A4：火星**仍是原火花**
          this.emberEmitter.setScrollFactor(0.4, 0.4);
        } catch (e) { this.emberEmitter = null; }
      } else if (!wantEmber && this.emberEmitter) {
        this.emberEmitter.destroy();
        this.emberEmitter = null;
      }
    }

    /**
     * DOM 面板停战 / 复战（设置面板与宿主侧边栏共用）
     * ------------------------------------------------------------
     * 为什么不用 pauseForView()：那个会 `scene.pause()`（整场景停更），
     * 恢复必须配一次 `resumeFromView()`；而 DOM 面板会被**好几种方式**关掉
     * （关闭按钮 / 遮罩 / Esc / 内部跳转），配对很容易漏 —— 漏一次就是永久卡死。
     * 这里走**逻辑冻结**：`_viewPaused` 让 update 提前返回（AI / 攻击 / 技能全停），
     * 同时显式 `physics.world.pause()`，物理也不会推着敌人继续滑。
     * 恢复只是把这两样放开，天然幂等 —— 漏调顶多是停着，不会崩。
     */
freezeForDom() {
      this._viewPaused = true;
      this.clearStaleInput();
      if (this.touchInput) {
        this.touchInput.left = false; this.touchInput.right = false; this.touchInput.downHeld = false;
        this.touchInput.jumpHeld = false; this.touchInput.joyJumpHeld = false;
        this.touchInput.jumpPressed = false; this.touchInput.guardHeld = false;
      }
      if (this.touchUI) this.touchUI.setVisible(false);
      try { this.physics.world.pause(); } catch (e) { /* 忽略 */ }
      this.syncUiBarVisibility();
      return true;
    }

thawForDom() {
      if (!this._viewPaused) return false;   // 幂等：重复调用不再多播一次音效
      this._viewPaused = false;
      this.clearStaleInput();
      // 别的画内面板还开着就先别放开物理（与 _resumeFromPanelPause 同一口径）
      if (!this.mapOpen && !this.shopOpen && !this.deathOpen && !this.confirmOpen &&
          !this.codexOpen && !this.choiceOpen && !this.pauseOpen && !this.relicOpen) {
        try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      }
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
      this.syncUiBarVisibility();
      return true;
    }

onResize(size) {
      if (!this.ready) return;
      // 3.1 · B1：换屏 / 转屏时拖动基准已失效（滚动量表也变了）
      if (this.drag) this.cancelDrag(true);
      if (!size || size.width < 40 || size.height < 40) return;   // 舞台隐藏期间容器为 0，忽略
      var W = size.width, H = size.height;
      this.floorText.setPosition(W - 24, 18);
      this.pointText.setPosition(W - 24, 42);
      this.enemyCountText.setPosition(W - 24, 64);
      if (this.roomText) this.roomText.setPosition(W - 24, 86);
      this.layoutEnvHud(W);   // 环境面板 / 诅咒条 / 脉冲倒计时（含环境面板底板重绘）
      // 触摸控件先排：底部文字要按摇杆与按键区的实际位置避让，得先知道它们在哪
      this.layoutTouchControls(W, H);
      // 药水数：摇杆占着左下角，它必须落在摇杆的判定圈之外。原来固定在 H-48，
      // 横屏落在圈里、竖屏更是直接被圆盖住（重叠 59×11）。
      var tz = this._touchZone;
      if (this.isTouch && tz) {
        this.potionText.setPosition(24, Math.max(96, Math.round(tz.joyTop) - 26));
      } else {
        this.potionText.setPosition(24, H - 48);
      }
      // 操作提示：横屏时摇杆与按键区之间只剩一条窄缝，居中摆会被两头夹住，
      // 所以放进缝里；竖屏底部空着，照常居中。
      if (this.isTouch && H < 460 && tz) {
        this.hintText.setPosition(Math.round((tz.joyRight + tz.left) / 2), H - 22);
      } else {
        this.hintText.setPosition(W / 2, H - 22);
      }
      this.centerMsg.setPosition(W / 2, H * 0.4);
      this.comboText.setPosition(W / 2, 44);
      // 3.0.2：雾的尺寸/位置/滚动方式统一由 syncBackdropScroll 决定（锚点跟着坐标系走），
      //        别在这里写死 H+60 —— 竖塔的雾锚在井底 groundY，不是屏幕底边。
      this.syncBackdropScroll();
      // 3.1 · A6：换屏 / 转屏后底图要重新铺满（纹理不变，只重算覆盖缩放）
      this.applyRoomBackground();
      this.layoutStatPanel(W);
      this.layoutHudButtons(W);

      // 画布高度变了（地址栏收起/展开、进出全屏、旋屏）→ 关卡是按**旧高度**铺的：
      // groundY、平台高度、地板、相机边界全都按旧尺寸算过，之后没人重算。
      // 真机实测到的典型症状：进试炼时先按 650 高建好关卡（groundY=554），
      // 画布随后缩到 334（地址栏让位）→ **地面永远留在屏幕外**，相机也无事可做。
      // 所以高度差超过阈值就按新尺寸重建当前房间（代价：本房间敌人会重置，
      // 但总比整关错位、看不见地面强）。重建走 buildLevel，不会回头调用 onResize，无递归。
      if (this.ready && this.levelWidth && Math.abs(H - (this._builtH || 0)) > 24) {
        this._builtH = H;
        this.buildLevel(this.roomNode);
        // 注意：**不能 return** —— 后面还有面板重排与 applyCustomLayout（玩家自定义的面板/按钮
        // 位置），跳过去就等于「尺寸一变，玩家调好的布局全丢」。buildLevel 不会再回调 onResize，无递归。
      }

      // HUD 下沿变了（安全线跟着变）→ 相机边界、跟随参数都要重算，
      // 否则竖屏↔横屏切换、地址栏收起等尺寸变化后会留下过时的死区/偏移。
      if (this.levelWidth) {
        this.applyCameraBounds();
        this.applyCameraFollow();
      }

      // 地图打开时按新尺寸重排（不改变地图状态）
      // 3.0.2：不再要求 `this.mapLayer` 存在 —— 层没建出来（画布曾是 1×1）时，
      // 这一次 resize 正是唯一能把它补回来的机会。
      if (this.mapOpen) {
        this.destroyLayer('mapLayer');
        this.buildMapLayer(W, H);
      }
      // 画面内界面（死亡 / 商店 / 确认框）同样按新尺寸重排
      if (this.deathOpen) { this.destroyLayer('deathLayer'); this.buildDeathLayer(W, H); }
      if (this.shopOpen) { this.destroyLayer('shopLayer'); this.buildShopLayer(W, H); }
      if (this.codexOpen) { this.destroyLayer('codexLayer'); this.buildCodexLayer(W, H); }
      if (this.confirmOpen) { this.destroyLayer('confirmLayer'); this.buildConfirmLayer(W, H); }
      // 遗物卡片：尺寸变化会改变每页装得下几行，必须按新尺寸重画
      if (this.relicOpen) {
        if (this.relicView === 'stats') {
          if (this.relicStatsLayer) { this.destroyLayer('relicStatsLayer'); this.relicStatsLayer = null; }
          this.buildRelicStatsLayer(W, H);
        } else {
          if (this.relicLayer) { this.destroyLayer('relicLayer'); this.relicLayer = null; }
          this.buildRelicLayer(W, H);
        }
      }

      // 最后叠一层玩家自定义：上面刚把基准位置算好，这里覆盖成玩家要的位置。
      // 基准刚重算过，之前的「已应用偏移」记录必须作废 —— 不清的话 applyCustomLayout
      // 会以为偏移早就搬上去了，直接什么都不做。
      this._appliedOffset = {};
      // 字幕要排在「作废记录」之后：layoutGainFeed 会把基准 + 偏移一起算好并写回记录，
      // 放在前面的话记录随即被清空，applyCustomLayout 又会按全量偏移再搬一次（双重偏移）
      this.layoutGainFeed();
      // 3.1 · B2：小地图基准位置同样只在换屏时算（每帧重算会把玩家的偏移弹回去）
      this.layoutMinimap(W, H);
      this._invalidateEditCache();       // 基准变了，外框缓存跟着作废
      this.applyCustomLayout();
    }

    // ---------- 开局 / 结束 ----------
beginRun(d) {
      d = d || {};
      this.points = d.points || 0;
      this.running = true;
      this.heroDead = false;
      // 正常一局：退出调试单房间模式（预览页会在 buildDebugRoom 里重新打开）
      this.previewMode = false;
      this.previewEnded = false;
      // 新一局：体力回满、闪避状态清空
      this.hero.stamina = this.hero.maxStamina;
      this.hero.perfectCount = 0;
      this.dodging = false; this.dodgeReadyAt = 0; this.perfectUntil = 0;
      this.staminaHoldUntil = 0; this._staminaShown = this.hero.maxStamina;
      // 新一局：防御与连招状态清空
      this.lowerGuard();
      this.chainCount = 0; this.chainUntil = 0;
      this.counterUntil = 0; this.dodgeCounterUntil = 0; this.diveCounterUntil = 0;
      this.blockCount = 0;
      // 新一局：狂怒归零
      this.fury = 0; this.furyUntil = 0;
      this._furyFull = false; this._furyWasOn = false;
      this.paintFuryMeter();
      // 新一局：连携归零（局内跨房间保留，见 LINK 的说明）
      this.link = 0; this._diveLinked = false;
      this.paintLinkMeter();
      // 新一局：网的状态清空
      this.webUntil = 0;
      // 英雄形象：每位英雄一套专属精灵（宿主在 startRun 里传 heroId）
      this.setHeroLook(d.heroId || (d.skill && d.skill.id) || this.heroLookId || 'warrior');
      // 诅咒 / 环境效果（宿主在 startRun / 换层时传入）
      this.curses = [];
      this.worldEnv = null;
      this._baseAtk = null;
      this._baseDodge = null;
      this.setCursesAndEnv(d.curses, d.environment);
      // 英雄技能：宿主在 startRun 里传入（id / 技能名 / 主动技能名）
      this.skill = d.skill || null;
      this.skillId = (this.skill && this.skill.id) || '';
      this.skillUsed = !!(this.skill && this.skill.used);
      this.skillPowerUntil = 0; this.skillPowerMult = 1; this.skillVampire = 0;
      this.guardUntil = 0; this.skillLockUntil = 0;
      this._roomFirstHit = false; this._roomFirstKill = false;
      this._totemUsedFloor = false;   // 不朽图腾：每层一次，新一局重置
      this.updateSkillHud();
      // 新一局：清空战绩与画面内界面
      this._finished = false;
      this.kills = 0;
      this.roomsCleared = 0;
      this.runStartedAt = this.time.now;
      this.diving = false;
      this.deathOpen = false;
      this.shopOpen = false;
      this.confirmOpen = false;
      this.choiceOpen = false;
      this.pauseOpen = false;
      this.pendingMapAfterShop = false;
      this._viewPaused = false;
      try { this.scene.resume(); } catch (e) { /* 忽略 */ }
      this.destroyLayer('deathLayer');
      this.destroyLayer('shopLayer');
      this.destroyLayer('confirmLayer');
      this.destroyLayer('pauseLayer');
      this.destroyLayer('choiceLayer');
      if (this.panelButtons) this.panelButtons = { confirm: [], shop: [], death: [], map: [], choice: [], pause: [] };
      this.shopItemRects = [];
      this.hero.name = d.heroName || '冒险者';
      this.nameText.setText(this.hero.name);
      this.applyPlayerStats(d.player || {});
      if (d.player && d.player.hp !== undefined) this.hero.hp = Math.min(d.player.hp, this.hero.maxHp);

      // 环境主题（按难度切换星雾与火星）
      this.applyEnvironment(d.difficulty || 'normal');

      // 遗物：宿主可在 startRun 的 relics 里带进来，也可局中随时 setRelics 重下发
      if (d.relics && d.relics.length) HOST.relics = d.relics.slice();
      this.relics = HOST.relics;
      this.recomputeRelicFx();

      // 起始层数与起始房间 —— 读档续玩的关键（N20）
      // ------------------------------------------------------------
      // ⚠️ 这里原来**写死** `this.floor = 1`，而宿主那边又无条件把 roomIndex 归零，
      //    两者叠加的后果就是"2D 画面里存的档形同虚设，重进必须从第一层重新打"
      //    （用户反馈）。现在层数与房间位置都由宿主在 startRun 的 payload 里带进来：
      //      floor                 起始层数（默认 1）
      //      roomIndex             本层第几间（默认 0 = 入口）
      //      roomsClearedThisFloor 本层已清房间数（脉冲节拍要用，读档时等于 roomIndex）
      var startFloor = Math.max(1, Math.round(d.floor || 1));
      var startIdx = Math.max(0, Math.round(d.roomIndex || 0));
      this.floor = startFloor;
      this._floorMechanicCount = 0;
      this._floorMechanicKinds = {};
      this._floorRoomsCleared = Math.max(0, Math.round(
        d.roomsClearedThisFloor != null ? d.roomsClearedThisFloor : startIdx));
      this.floorMap = this.makeFloorMap(startFloor);
      // 读档续玩：把当前房间挪到存档所在的那一间（地图连线与节点都保留）
      // ⚠️ 必须按 **col（列号）** 找，不能用 `nodes[startIdx]` ——
      //    `nodes` 是按"列→行"顺序铺平的数组，而经典模式的规划**每列有 2 个候选**
      //    （见 经典2D.js 的 planFromRooms），于是 nodes[2] 其实是 col1 的第二个节点、
      //    不是 col2 的第一个。用下标找会让读档位置**整体偏前**（实测：存档在第 3 间，
      //    读档后落回第 2 间）。
      //    同一列里取**第一个**（= 主线房，与存档里 rooms[col] 的类型一致）。
      if (startIdx > 0) {
        var target = null;
        for (var ni = 0; ni < this.floorMap.nodes.length; ni++) {
          var cand = this.floorMap.nodes[ni];
          if (cand.col === startIdx) { target = cand; break; }
        }
        if (target) this.floorMap.current = target;
      }
      this.roomNode = this.floorMap.current;
      if (this.roomNode) this.roomNode.visited = true;
      this.buildLevel(this.roomNode);
      var rt = ROOM_TYPES[this.roomNode.type] || ROOM_TYPES.enemy;
      this.showCenter('深渊回廊 · 第 ' + startFloor + ' 层 · ' + rt.name, rt.center || '#ffd76a');
      // 远程英雄：开局点明普攻是远程，免得玩家还在等挥砍
      var rg0 = this.heroRanged();
      if (rg0) {
        var self2 = this;
        this.time.delayedCall(900, function () {
          if (self2.running) self2.showFloat(self2.hero.x, self2.hero.y - 96, '普攻：' + rg0.name + '（远程）', hexOf(rg0.color), 15);
        });
        console.log('[战斗2D] 远程英雄：' + this.heroLookId + ' · 普攻 ' + rg0.name + '（' + rg0.kind + '）');
      }
      sfx('battleStart');
      setBgmScene(bgmForRoom(this.roomNode.type));
      console.log('[战斗2D] 战斗开始：' + this.hero.name + ' · 难度 ' + this.difficulty + ' · 第 ' +
        this.floor + ' 层第 ' + (startIdx + 1) + ' 间（' + this.floorMap.nodes.length + ' 个房间）');

      // 触摸设备：操作提示只在开局亮几秒就淡出
      // 手机上它被夹在摇杆与按键区之间的一条窄缝里，常驻会一直占着底部一行；
      // 而各按钮上本来就写着名字、摇杆上也有箭头，看一次就够。
      if (this.isTouch && this.hintText) {
        var self3 = this;
        this.hintText.setAlpha(1).setVisible(true);
        if (this._hintFadeEv) { this._hintFadeEv.remove(); this._hintFadeEv = null; }
        this._hintFadeEv = this.time.delayedCall(5000, function () {
          if (self3._finished || !self3.running) return;
          self3.tweens.add({
            targets: self3.hintText, alpha: 0, duration: 700,
            onComplete: function () { self3.hintText.setVisible(false); }
          });
        });
      }
    }

    // ---------- 结束本局 ----------
endRun(reason) { this.finishRun(reason); }

    /**
     * 结束本局：交给宿主（写出结果并退出试炼）
     * 宿主未接入时回退到 game 事件，保证单独打开 2D 层也能收尾
     */
finishRun(reason) {
      if (this._finished) return;
      this._finished = true;
      this.running = false;
      this.attacking = false;
      this.diving = false;
      if (this.diveFx) this.diveFx.setVisible(false);
      if (reason === 'dead') this.heroDead = true;

      var result = {
        reason: reason, floor: this.floor, points: this.points,
        hp: Math.max(0, Math.round(this.hero.hp)), maxHp: this.hero.maxHp,
        kills: this.kills || 0, rooms: this.roomsCleared || 0,
        elapsed: Math.max(0, Math.round((this.time.now - this.runStartedAt) / 1000))
      };
      console.log('[战斗2D] 结束本局：' + reason + ' · 第 ' + this.floor + ' 层 · 金币 ' + this.points);
      setBgmScene('explore');
      // 关闭画面内界面
      // ⚠️ 必须把**所有**画内图层一起收掉，尤其是暂停层 / 决策层：
      //    "结束本局"可以从「暂停菜单 → 结束本局 → 确认结束」这条链进来，
      //    只关 confirm/shop 的话，暂停窗会留在画布上（实测反馈过这个现象）。
      //    收尾期间这些面板已无意义，统一关闭不会影响任何回退路径。
      this.shopOpen = false; this.confirmOpen = false;
      this.pauseOpen = false; this.choiceOpen = false;
      this.deathOpen = false; this.codexOpen = false;
      this.relicOpen = false;
      this.mapOpen = false;
      this._pausedForPause = false;
      this._pausedForConfirm = false;
      this._pausedForChoice = false;
      this._pausedForRelic = false;
      this.pendingMapAfterShop = false;
      if (this.touchUI) this.touchUI.setVisible(false);
      this.destroyLayer('shopLayer'); this.destroyLayer('confirmLayer');
      this.destroyLayer('pauseLayer'); this.destroyLayer('choiceLayer');
      this.destroyLayer('deathLayer'); this.destroyLayer('codexLayer');
      this.destroyLayer('relicLayer'); this.destroyLayer('relicStatsLayer');
      this.destroyLayer('mapLayer');
      if (this.panelButtons) {
        this.panelButtons.shop = []; this.panelButtons.confirm = [];
        this.panelButtons.pause = []; this.panelButtons.choice = [];
        this.panelButtons.death = []; this.panelButtons.map = [];
        this.panelButtons.relic = []; this.panelButtons.relicStats = [];
      }
      this.syncUiBarVisibility();
      if (hasBridge('exit')) { callBridge('exit', result); return; }
      if (this.game && this.game.events) this.game.events.emit('trial2d:run-ended', result);
    }

    /** 静默收尾（不发事件、不触发结算）—— 退出试炼 / 重置 / 关闭引擎时用 */
abortRun() {
      this.running = false;
      this.heroDead = false;
      this.attacking = false;
      this.diving = false;
      this._viewPaused = false;
      this.shopOpen = false;
      this.deathOpen = false;
      this.confirmOpen = false;
      this.pendingMapAfterShop = false;
      if (this.diveFx) this.diveFx.setVisible(false);
      this.destroyLayer('shopLayer');
      this.destroyLayer('deathLayer');
      this.destroyLayer('confirmLayer');
      this.destroyLayer('pauseLayer');
      this.destroyLayer('choiceLayer');
      // 遗物面板的两张卡片也要一起收：它是一对互斥的层（列表 / 属性），
      // 关闭路径同样只有 closeRelicPanel 一条 —— 静默收尾漏掉就会留在画布上。
      this.destroyLayer('relicLayer');
      this.destroyLayer('relicStatsLayer');
      this.relicOpen = false;
      this._pausedForRelic = false;
      this.choiceOpen = false;
      this.pauseOpen = false;
      if (this.mapOpen) {
        this.mapOpen = false;
        this.destroyLayer('mapLayer');
        try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      }
      if (this.panelButtons) this.panelButtons = { confirm: [], shop: [], death: [], map: [], choice: [], pause: [], relic: [], relicStats: [] };
      this.shopItemRects = [];
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
      this.syncUiBarVisibility();
    }

    /**
     * 冻结战斗（不换视图）
     * ------------------------------------------------------------
     * 原语义是「切到文字界面」：宿主隐藏画布、换成 DOM 文字面板。
     * 试炼并入经典后新版不再有第二个视图，但这个**能力**留着 —— 宿主需要
     * "让 2D 彻底停住"时仍然用它（`_viewPaused` 也参与 panelOverlayOpen 的判定）。
     * ⚠️ 不再去点亮 `text` 按钮：那颗按钮已随"文字界面视图"一起删除。
     */
pauseForView() {
      if (this._viewPaused) return;   // 幂等：宿主与画面按钮可能都会调用
      this._viewPaused = true;
      this.attacking = false;
      this.diving = false;
      this.isCharging = false;
      this.dodging = false;
      this.dodgeReadyAt = 0;
      if (this.chargeRing) this.chargeRing.setVisible(false);
      if (this.diveFx) this.diveFx.setVisible(false);
      if (this.hero) this.hero.setVelocity(0, 0);
      if (this.touchInput) {
        this.touchInput.left = false; this.touchInput.right = false; this.touchInput.downHeld = false;
        this.touchInput.jumpHeld = false; this.touchInput.joyJumpHeld = false; this.touchInput.jumpPressed = false;
      }
      if (this.touchUI) this.touchUI.setVisible(false);
      try { this.physics.world.pause(); } catch (e) { /* 忽略 */ }
      try { this.scene.pause(); } catch (e) { /* 忽略 */ }
      // scene.pause 之后 update 不再跑，功能按钮行的显隐要在这里补一次
      this.syncUiBarVisibility();
    }

    /** 解除 pauseForView 的冻结 */
resumeFromView() {
      this._viewPaused = false;
      this.clearStaleInput();   // 冻结期间按下的键不该在恢复时补发
      try { this.scene.resume(); } catch (e) { /* 忽略 */ }
      if (!this.mapOpen && !this.shopOpen && !this.deathOpen && !this.confirmOpen) {
        try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      }
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
      this.syncUiBarVisibility();
      sfx('click');
    }

    /** 实时战况快照（原消费方是文字界面，它随试炼关停移除后引擎内已无调用点） */
buildSnapshot() {
      var self = this;
      var h = this.hero;
      return {
        floor: this.floor, points: this.points,
        kills: this.kills || 0, roomsCleared: this.roomsCleared || 0,
        elapsed: Math.max(0, Math.round((this.time.now - this.runStartedAt) / 1000)),
        running: !!this.running, dead: !!this.heroDead, finished: !!this._finished,
        roomType: this.roomNode ? this.roomNode.type : null,
        roomName: this.roomNode ? ((ROOM_TYPES[this.roomNode.type] || ROOM_TYPES.enemy).name) : '—',
        mapOpen: !!this.mapOpen, shopOpen: !!this.shopOpen,
        enemiesAlive: this.enemies.filter(function (e) { return e.alive; }).length,
        enemies: this.enemies.map(function (e) {
          return {
            name: e.name, tier: e.tier, behavior: e.behavior, alive: !!e.alive,
            hp: Math.max(0, Math.round(e.hp)), maxHp: e.maxHp, atk: Math.round(e.atk),
            speed: e.def.speed, tierName: TIER_NAMES[e.tier] || '普通',
            behaviorName: BEHAVIOR_NAMES[e.behavior] || '追击'
          };
        }),
        hero: {
          name: h.name, hp: Math.max(0, Math.round(h.hp)), maxHp: h.maxHp, shield: Math.round(h.shield),
          attack: Math.round(h.attack), critRate: Math.round(h.critRate), critDamage: Math.round(h.critDamage),
          dodge: Math.round(h.dodge), thorn: Math.round(h.thorn), vampire: Math.round(h.vampire),
          combo: Math.round(h.combo), execute: Math.round(h.execute), potions: h.potions
        }
      };
    }

    /**
     * 面板全部关掉后恢复物理世界
     * 新面板（决策 / 暂停）可能盖在旧面板之上，所以统一在这里判断一次，
     * 而不是在每个 close 里各写一份会互相漏掉的条件。
     */
_resumeFromPanelPause() {
      if (this.mapOpen || this.shopOpen || this.deathOpen || this.confirmOpen ||
        this.codexOpen || this.choiceOpen || this.pauseOpen || this.relicOpen) return false;
      try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      return true;
    }

    // ============================================================
    //  诅咒与环境效果（实时化）
    //  名字与经典模式完全一致，落点写在 战斗2D 的各个结算口上。
    //  「每回合」类统一走腐化脉冲；会永久削人的两类改成「清空房间后恢复」。
    // ============================================================
    /** 宿主传入当前诅咒与环境（开新局 / 深入下一层时调用） */
setCursesAndEnv(curses, env) {
      this.curses = (curses || []).filter(function (n) { return !!curseByName(n); });
      this.worldEnv = (env && env.name && envByName(env.name)) ? env : null;
      this.updateCurseHud();
      return { curses: this.curses.slice(), env: this.worldEnv ? this.worldEnv.name : null };
    }

hasCurse(name) { return !!(this.curses && this.curses.indexOf(name) >= 0); }

envValue(key, fallback) {
      var v = this.worldEnv && this.worldEnv.values ? this.worldEnv.values[key] : undefined;
      return (typeof v === 'number') ? v : (fallback || 0);
    }

hasEnv(name) { return !!(this.worldEnv && this.worldEnv.name === name); }

    /** 环境对伤害的整体缩放（虚弱之雾 / 能量涌动 / 厄运 / 虚弱诅咒） */
envPlayerDamageMult() {
      var m = 1;
      if (this.hasEnv('虚弱之雾')) m *= (1 - this.envValue('attackReduction'));
      if (this.hasEnv('能量涌动')) m *= (1 + this.envValue('attackBonus'));
      return Math.max(0.1, m);
    }

    /** 受到的伤害缩放（厄运 + 易伤诅咒 + 荆棘诅咒） */
damageTakenMult() {
      var m = 1;
      if (this.hasEnv('厄运')) m *= (1 + this.envValue('extraDamage'));
      return m;
    }

damageTakenFlat() {
      var f = 0;
      if (this.hasCurse('易伤')) f += 2;
      if (this.hasCurse('荆棘诅咒')) f += 1;
      return f;
    }

    /** 治疗缩放（治疗抑制环境 + 祭坛/技能；药水另有「药水衰减」诅咒） */
healMult(isPotion) {
      var m = 1;
      if (this.hasEnv('治疗抑制')) m *= (1 - this.envValue('healReduction'));
      if (isPotion && this.hasCurse('药水衰减')) m *= 0.5;
      return clamp(m, 0, 1);
    }

    /** 敌人的暴击与闪避（幸运 / 暴击共振 / 闪避领域给的是「所有单位」） */
envEnemyCrit() {
      var rate = this.hasEnv('幸运') ? this.envValue('luckyBonus') : 0;
      if (rate <= 0 || Math.random() >= rate) return 1;
      var mult = 1.5 + (this.hasEnv('暴击共振') ? this.envValue('critDamageBonus') : 0);
      return mult;
    }

envEnemyDodge() { return this.hasEnv('闪避领域') ? this.envValue('dodgeBonus') : 0; }

    /** 玩家暴击率 / 暴击伤害的环境加成（幸运 / 暴击共振） */
envPlayerCrit() {
      var rate = this.hasEnv('幸运') ? this.envValue('luckyBonus') : 0;
      var dmg = 1 + (this.hasEnv('暴击共振') ? this.envValue('critDamageBonus') : 0);
      return { rate: rate, dmg: dmg };
    }

    /**
     * 腐化脉冲：每 5 秒结算一次所有「每回合」类效果
     * 顺序固定（先扣护盾再扣血），并给一次可见的脉冲提示 —— 玩家能预期到它
     */
applyPulse() {
      var h = this.hero, msgs = [];
      if (!this.running || this.heroDead) return;
      var eco = 0x9a8ef0;

      // --- 诅咒 ---
      var shieldLoss = 0;
      if (this.hasCurse('脆弱')) shieldLoss += 2;
      if (this.hasCurse('护甲腐蚀')) shieldLoss += 1;
      if (shieldLoss > 0 && h.shield > 0) {
        var used = Math.min(h.shield, shieldLoss);
        h.shield -= used;
        // 3.0 批1 · A4：实时回写内核，否则下一次 pushStats 会把这几点盾补回去
        callBridge('consume', 'shield', used);
        this.showFloat(h.x, h.y - 84, '诅咒 · 护盾 -' + used, UI.danger, 15);
        msgs.push('护盾 -' + used);
      }
      if (this.hasCurse('生命流失')) {
        h.hp = Math.max(1, h.hp - 1);
        this.showFloat(h.x, h.y - 66, '诅咒 · 生命 -1', UI.danger, 15);
        msgs.push('生命 -1');
      }
      if (this.hasCurse('虚弱')) {
        h.attack = Math.max(1, h.attack - 1);
        msgs.push('攻击 -1');
      }
      if (this.hasCurse('迟钝')) {
        h.dodge = Math.max(0, h.dodge - 5);
        msgs.push('闪避 -5%');
      }

      // --- 环境：护盾崩坏 / 缓慢凋零 / 时间扭曲 / 能量涌动自伤 / 能量导管 ---
      if (this.hasEnv('护盾崩坏') && h.shield > 0) {
        var sl = Math.max(1, Math.round(h.shield * this.envValue('shieldLoss')));
        h.shield = Math.max(0, h.shield - sl);
        this.showFloat(h.x, h.y - 90, '环境 · 护盾 -' + sl, '#b8a8ff', 14);
        msgs.push('环境 · 护盾 -' + sl);
      }
      if (this.hasEnv('能量涌动')) {
        var sd = Math.max(1, Math.round(h.maxHp * this.envValue('selfDamage')));
        h.hp = Math.max(1, h.hp - sd);
        this.showFloat(h.x, h.y - 72, '能量涌动 -' + sd, '#ffb060', 14);
        msgs.push('环境 · 生命 -' + sd);
      }
      if (this.hasEnv('能量导管')) {
        var sg = Math.max(1, Math.round(h.maxHp * this.envValue('shieldGain')));
        this.addShield(sg, null);
        msgs.push('环境 · 护盾 +' + sg);
      }
      if (this.hasEnv('缓慢凋零')) {
        var dec = Math.max(1, Math.round(h.maxHp * this.envValue('decay')));
        h.maxHp = Math.max(6, h.maxHp - dec);
        h.hp = Math.min(h.hp, h.maxHp);
        this.showFloat(h.x, h.y - 78, '凋零 · 生命上限 -' + dec, '#b8a8ff', 14);
        msgs.push('环境 · 生命上限 -' + dec);
      }
      if (this.hasEnv('时间扭曲')) {
        var tw = Math.max(1, Math.round(h.hp * this.envValue('timeLoss')));
        h.hp = Math.max(1, h.hp - tw);
        this.showFloat(h.x, h.y - 84, '时间扭曲 -' + tw, '#b8a8ff', 14);
        msgs.push('环境 · 生命 -' + tw);
      }
      // 敌人也吃脉冲类环境（缓慢凋零 / 时间扭曲）
      var self = this;
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        if (self.hasEnv('缓慢凋零')) {
          var ed = Math.max(1, Math.round(e.maxHp * self.envValue('decay')));
          e.maxHp = Math.max(1, e.maxHp - ed);
          e.hp = Math.min(e.hp, e.maxHp);
          if (e.hp <= 0) self.damageEnemy(e, { dmg: 0, crit: false }, false);
        }
        if (self.hasEnv('时间扭曲')) {
          var et = Math.max(1, Math.round(e.hp * self.envValue('timeLoss')));
          e.hp = Math.max(1, e.hp - et);
        }
      });

      // 脉冲表现：一圈紫环 + 轻微震屏 + **屏幕中间的横幅**（玩家能预期到这一下，也能看清扣了什么）
      var ring = this.add.circle(h.x, h.y - 30, 16, eco, 0.22).setDepth(11);
      ring.setStrokeStyle(3, eco, 0.85);
      this.tweens.add({ targets: ring, radius: 96, alpha: 0, duration: 380, onComplete: function () { ring.destroy(); } });
      sfx('curse');
      // 3.0 批1 · A4：脉冲是"一次改好几种资源"的批量结算（护盾 / 生命 / 生命上限），
      // 逐条 consume 必漏，这里直接把引擎的权威值抄回内核一次。
      callBridge('syncVitals', { hp: h.hp, maxHp: h.maxHp, shield: h.shield });
      // HUD 上的诅咒胶囊同步闪一下：屏幕中间有横幅、右上角有落点，不再是「只有一圈光」
      this.curseFlashUntil = this.time.now + ENV.flash;
      // 以前这条只在「生命流失 / 虚弱 / 迟钝」命中时才弹，其余情况（脆弱、护甲腐蚀、纯环境类…）
      // 屏幕中间什么都没有，只剩光圈 —— 现在无论扣了什么都会弹，并逐条写清
      this.showCenter('腐化脉冲' + (msgs.length ? ' · ' + msgs.join(' / ') : ''), '#c79aff');
      this.refreshHud();
      if (h.hp <= 0) this.heroDie();
    }

    /**
     * 当前环境效果在这套实时战斗里**实际是什么**
     * 用 WORLD_ENVS 的 rt 文案（"在 2D 里变成什么"），把 {值} 换成宿主给的真实数值。
     * 例：厄运 → 「双方受到伤害 ×(1+21.0%)」；荆棘之地 → 「每次命中敌人，自己也掉 3.2% 当前生命…」
     */
envSummaryText() {
      var e = this.worldEnv;
      if (!e) return '';
      var def = envByName(e.name);
      var tpl = def ? (def.rt || '') : (e.description || '');
      var vals = e.values || {};
      var keys = Object.keys(vals);
      return String(tpl).replace(/\{(\w+)\}/g, function (m, key) {
        var v = vals[key];
        // 兼容 {value}：池子里只有唯一一个数值字段时直接取它（与 formatEnvDescription 同一套规则）
        if ((v === undefined || v === null) && key === 'value' && keys.length === 1) v = vals[keys[0]];
        if (typeof v !== 'number') return m;
        if (Math.abs(v) < 1) return (v * 100).toFixed(1) + '%';
        return String(Math.round(v * 10) / 10);
      });
    }

onContextRestored() {
      try { if (this.scale && this.scale.refresh) this.scale.refresh(); } catch (e) { /* 忽略 */ }
      if (this.ready && this.onResize) {
        this.onResize({ width: this.scale.width, height: this.scale.height });
      }
    }

update(time, delta) {
      if (!this.ready) return;
      var dt = Math.min(delta, 40);
      this._dt = dt;

      // 密度变了（换屏 / 系统缩放 / 旋屏后限流档变化）：图标与血条纹理是"按密度
      // 生成一次"的，必须重建。只在真的变了的那一帧跑一次，平时就一个布尔判断。
      if (state._dprDirty) this.refreshDensityAssets();
      // 保险：画布像素与渲染器尺寸对不上时补一次（Phaser 只在 baseSize 变化时
      // 才会调 renderer.resize，而"画布变大、逻辑尺寸不变"不触发它）。
      var gm = state.game;
      if (gm && gm.renderer && gm.canvas && gm.renderer.width !== gm.canvas.width) {
        try { gm.renderer.resize(gm.scale.baseSize.width, gm.scale.baseSize.height); } catch (e) { /* 忽略 */ }
      }

      // 常驻功能按钮行让位：地图 / 商店 / 图鉴 / 死亡结算 / 撤离确认 / 设置弹窗
      // 打开时，它（depth 2600）会压在这些面板之上，必须先收起来。
      // 放在 running 判断之前：结算 / 死亡时 running 可能已经为 false。
      this.syncUiBarVisibility();

      // 3.0.2 · 地图"开着但没建出来"的自愈（实测死局：读档停在非战斗房 → 整局卡死）
      // ------------------------------------------------------------
      // 病根是三条互相咬死：openMap() 先置 mapOpen + 暂停物理、再建层；
      // buildMapLayer() 在画布还没布局（scale = 1×1）时 `return null` 什么都不建；
      // onResize() 又只在 `mapOpen && mapLayer` 时才重排 —— 层是 null 就永远补不回来。
      // 而"非战斗房起手的存档"会让 press('map') 发生在**开局同步流程**里，正好踩中 1×1。
      // 这里每帧补一次：画布一旦有了真实尺寸，立刻把层建出来（物理仍暂停，状态不变）。
      if (this.mapOpen && !this.mapLayer && this.scale.width >= 40 && this.scale.height >= 40) {
        this.buildMapLayer();
        if (this.mapLayer) {
          this.mapLayer.setAlpha(0);
          this.tweens.add({ targets: this.mapLayer, alpha: 1, duration: 180 });
        }
      }

      // 背景星点缓慢左移（每 3 帧更新一次，降低 CPU 占用）
      this._starTick = (this._starTick || 0) + 1;
      if (this._starTick % 3 === 0) {
        var W = this.scale.width;
        var step = dt * 3;
        this.bgStars.forEach(function (s) {
          s.x -= (0.05 + s._layer * 0.06) * step * 0.02;
          if (s.x < -5) s.x = W + 5;
        });
      }

      // 血条补间要一直推进：倒下 / 结算动画期间血条也要落到真实数值
      this.updateMeters(dt, time);
      // 3.0.2：雾的软斑缓慢漂移 + 右上角数值字幕。
      // 两样都排在 `!this.running` 之前 —— 打开地图 / 商店 / 奖励面板时
      // 字幕必须继续滚完，不能卡在半透明（§1.8 验收的最后一条）。
      this.updateFogBlobs(time);
      // 字幕按 dt 累加计龄（场景暂停时自然冻结，恢复后不会"跳过期"）
      this.updateGainFeed(dt);
      // 3.1 · B2：小地图（只在可见时干活；拖动中视野框每帧走一个矩形）
      this.updateMinimap(time);
      // 布局编辑：外框走包围盒缓存，每帧只重画描边；被拖动的那一个由
      // layoutEditMove 单独更新（见「拖动热路径」的说明）
      if (this.editMode) this.drawEditOverlay();
      if (!this.running) return;
      // 宿主漏回话时宁可放行也别卡门；玩家正常看奖励面板时不计时强放
      if (this._awaitClearAck && time >= (this._awaitClearAckUntil || 0) &&
          !this.choiceOpen && !this.mapOpen && !this.shopOpen && !this.codexOpen &&
          !this.deathOpen && !this.confirmOpen && !this.pauseOpen) {
        console.warn('[战斗2D] 清房奖励超过 3 秒未收到 ack，自动放行');
        this.ackRoomCleared();
      }
      this.updateFloats(dt);
      if (this._viewPaused) { this.clearStaleInput(); return; }   // 被 DOM 全屏面板盖住时冻结
      if (this.mapOpen || this.shopOpen || this.codexOpen || this.deathOpen || this.confirmOpen ||
          this.choiceOpen || this.pauseOpen) {
        // 3.1 · B1：拖动中开面板 → 面板接管，清拖动状态并把这次抬起当普通抬起
        if (this.drag) this.cancelDrag(true);
        this.clearStaleInput();   // 面板里按下的键不该在关闭后立刻生效
        this.updateEnemyMeters();     // 面板打开时只刷新敌人血条
        return;
      }

      // 自愈：房间已清空但传送门不可用（例如刚关掉地图）→ 自动恢复，玩家不会被困住
      if (time - (this._portalCheckAt || 0) > 500) {
        this._portalCheckAt = time;
        if (!this.portalOpen) this.checkFloorClear(true);
      }
      // 腐化脉冲：诅咒与环境的「每回合」类效果按 5 秒一拍结算
      this.updatePulseHud();
      if ((this.curses && this.curses.length) || this.worldEnv) {
        if (!this.pulseAt) this.pulseAt = time + PULSE.period;
        if (time >= this.pulseAt) {
          this.pulseAt = time + PULSE.period;
          this.applyPulse();
        }
      }
      this.updateStamina(dt);
      this.updateFury(dt);
      this.updateTraps(dt, time);   // 3.0 批8：机关陷阱状态机
      this.paintLinkMeter();   // 连携点跟着主角走（0 点时内部立刻返回，几乎不花钱）
      this.updateWebFx();      // 织网者的缠身状态（同上，没被缠时不做任何事）
      this.updateHero(dt);
      // ===== 3.1 · B1：相机在拖动期间听指针的（其余操作照常）=====
      // 放在 updateHero 之后：这一帧的指针位移优先，相机不能被跟随抢回
      if (this.drag && this.drag.active) this.updateDragScroll();
      // 松手满 260ms：跟随 lerp 从 0.32 收回 0.12，并把死区 / 跟随偏移装回去
      if (this._dragReturn && time >= this._dragReturn.until) {
        this._dragReturn = null;
        if (!this._verticalRoom && this.hero) {
          this.cameras.main.startFollow(this.hero, true, 0.12, 0.12);
          this.applyCameraFollow();
        }
      }
      // 3.0 批5：竖塔的相机是手动纵向滚（横向恒 0），必须在 updateHero 之后 ——
      // 用的是这一帧英雄的最新位置，否则镜头永远慢一帧（上下跑动时会明显拖影）。
      // 3.1：拖动期间必须早退，否则每帧的插值会把拖动结果弹回去；松手后自动接管回位。
      if (this._verticalRoom && !this._dragActive) this.updateTowerCamera();
      if (this.collapse) this.updateCollapse(dt, time);
      if (this.holdZone) this.updateHold(dt, time);
      // 断桥的活体装饰（雾 / 落石 / 残板）：只在有断桥的房间里才有内容
      if (this._bridgeActive) this.updateBridgeFx(dt, time);
      if (this.timedRoom) this.updateTimed(dt, time);
      this.updateSkillProjectiles();
      this.updateShots(dt);
      this.updateGuide();
      this.updateEnemies(dt, time);
      this.updateEnemyMeters();
      this.updateOffscreenEnemyMarkers();
      this.updateProjectiles(dt);
      this.updateCombo(dt);
    }

    /** 出口指引：清空房间后若出口在屏幕外，在屏幕边缘提示方向 */
updateGuide() {
      if (!this.guideArrow) return;
      if (!this.running || this.mapOpen || this.shopOpen || this.codexOpen || this.deathOpen || this.confirmOpen || !this.portalOpen || !this.portal) {
        if (this.guideArrow.visible) this.guideArrow.setVisible(false);
        return;
      }
      var cam = this.cameras.main;
      var sx = this.portal.x - cam.scrollX;
      if (sx > this.scale.width - 30) {
        this.guideArrow.setText('▶ 出口').setColor('#73f0b4')
          .setPosition(this.scale.width - 48, this.scale.height * 0.45).setVisible(true);
      } else if (sx < 30) {
        this.guideArrow.setText('◀ 出口').setColor('#73f0b4')
          .setPosition(48, this.scale.height * 0.45).setVisible(true);
      } else if (this.guideArrow.visible) {
        this.guideArrow.setVisible(false);
      }
    }

    /**
     * 通知宿主为本房间重掷环境效果
     * 2D 不自己掷：环境的名字与数值都由经典模式的池子生成（难度、层数都影响强度），
     * 掷完宿主会通过 setCursesEnv 回传，内核（文字模式）读到的也就是同一份。
     */
rollRoomEnv(type) {
      if (!this.running) return false;
      if (!this.game || !this.game.events || typeof this.game.events.emit !== 'function') return false;
      this.game.events.emit('trial2d:room', { floor: this.floor, type: type || null });
      // 新名（P1）：载荷升级为**完整房间对象**，宿主据此分发商店目录 / 事件数据
      this.emitRt('rt:room', {
        floor: this.floor,
        type: type || null,
        room: this.roomNode ? {
          type: this.roomNode.type, col: this.roomNode.col, row: this.roomNode.row,
          name: this.roomNode.name || null, desc: this.roomNode.desc || null,
          payload: (this.roomNode.payload !== undefined) ? this.roomNode.payload : null
        } : null
      });
      return true;
    }

    /**
     * 当前腐化脉冲间隔（ms）—— 回合上限取消后的压力旋钮（规划 §3.12）
     *   interval = clamp(基准 − (层数−1)×50 − 本层已清房间数×步长, 下限, 基准)
     */
pulseInterval() {
      var p = HOST.pulse || PULSE_BY_DIFFICULTY[this.difficulty] || PULSE_BY_DIFFICULTY.normal;
      var start = p.start || PULSE.period;
      var step = p.step || 0;
      var min = (p.min == null) ? start : p.min;
      var v = start - (this.floor - 1) * 50 - (this._floorRoomsCleared || 0) * step;
      return Math.round(clamp(v, Math.min(min, start), start));
    }

    /** 脉冲预警窗口（HUD 变红的提前量），随间隔同步缩放 */
pulseWarn() {
      if (HOST.pulse && HOST.pulse.warn != null) return HOST.pulse.warn;
      return Math.min(PULSE.warn, Math.round(this.pulseInterval() * 0.30));
    }

  }

  // ── 对外只暴露这一个对象 ──
  P.引擎壳 = {
    GRAVITY: GRAVITY,
    CELL: CELL,
    state: state,
    QUALITY: QUALITY,
    HOST: HOST,
    ENV: ENV,
    ENV_THEMES: ENV_THEMES,
    RT_CURSES: RT_CURSES,
    WORLD_ENVS: WORLD_ENVS,
    PULSE: PULSE,
    PULSE_BY_DIFFICULTY: PULSE_BY_DIFFICULTY,
    MAX_CANVAS_PIXELS: MAX_CANVAS_PIXELS,
    BUDGET_PIXELS: BUDGET_PIXELS,
    renderConfig: renderConfig,
    createGame: createGame,
    ensureSceneBooted: ensureSceneBooted,
    scheduleBootGuard: scheduleBootGuard,
    probeWebGL: probeWebGL,
    detectQuality: detectQuality,
    fixCanvasSize: fixCanvasSize,
    realDeviceDpr: realDeviceDpr,
    densityFor: densityFor,
    preseedDensity: preseedDensity,
    deviceDpr: deviceDpr,
    renderDpr: renderDpr,
    installDensity: installDensity,
    applyTextDensity: applyTextDensity,
    densityReport: densityReport,
    isAppleTouch: isAppleTouch,
    isStandalone: isStandalone,
    installGestureGuard: installGestureGuard,
    bindRenderHealth: bindRenderHealth,
    curseByName: curseByName,
    envByName: envByName,
    envPlaceholderText: envPlaceholderText,
    envThemeFor: envThemeFor,
    qp: qp,
    clamp: clamp,
    rnd: rnd,
    ri: ri,
    wrapCN: wrapCN,
    fmt: fmt,
    hexOf: hexOf,
    fmtTime: fmtTime,
    BattleScene: BattleScene
  };
  for (var __k in P["引擎壳"]) {
    if (Object.prototype.hasOwnProperty.call(P["引擎壳"], __k)) P._符号表[__k] = P["引擎壳"][__k];
  }
  P._模块.push("引擎壳");
  P._接线.push(function (表) {
    API = 表.API;
    BEHAVIOR_NAMES = 表.BEHAVIOR_NAMES;
    ROOM_TYPES = 表.ROOM_TYPES;
    TEX = 表.TEX;
    TIER_NAMES = 表.TIER_NAMES;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    bgmForRoom = 表.bgmForRoom;
    buildTextures = 表.buildTextures;
    callBridge = 表.callBridge;
    hasBridge = 表.hasBridge;
    isTouchDevice = 表.isTouchDevice;
    loadSettings = 表.loadSettings;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
  });

})(window.深渊, window.深渊.表现2D);
