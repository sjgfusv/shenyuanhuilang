// 模块：表现2D/桥   职责：事件出口与 bridge 回写宿主的唯一通道 / API 组装与暴露
// 依赖：以上全部     暴露：深渊.表现2D.桥
// 事件：订阅 — 发布 全部宿主事件

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var BattleScene, CHAIN, CHARGE, CRYSTAL, DIVE, DODGE,
      FURY, GUARD, HOST, LINK, MECHANIC, MECH_DIFF,
      RANGED_ATTACK, SKELETON, STAMINA, TEX, TOGGLES, TOWER,
      UI, bindRenderHealth, clamp, codexTerrainEntries, createGame, densityReport,
      detectQuality, deviceDpr, ensureSceneBooted, fixCanvasSize, flatSkeletonLayout, installDensity,
      installFontDefault, installGestureGuard, isAppleTouch, isStandalone, loadSettings, preseedDensity,
      probeWebGL, realDeviceDpr, renderDpr, ri, saveSettings, scheduleBootGuard,
      setBgmScene, state;
  P._外部["桥"] = ["BattleScene","CHAIN","CHARGE","CRYSTAL","DIVE","DODGE","FURY","GUARD","HOST","LINK","MECHANIC","MECH_DIFF","RANGED_ATTACK","SKELETON","STAMINA","TEX","TOGGLES","TOWER","UI","bindRenderHealth","clamp","codexTerrainEntries","createGame","densityReport","detectQuality","deviceDpr","ensureSceneBooted","fixCanvasSize","flatSkeletonLayout","installDensity","installFontDefault","installGestureGuard","isAppleTouch","isStandalone","loadSettings","preseedDensity","probeWebGL","realDeviceDpr","renderDpr","ri","saveSettings","scheduleBootGuard","setBgmScene","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    BattleScene = 表.BattleScene;
    CHAIN = 表.CHAIN;
    CHARGE = 表.CHARGE;
    CRYSTAL = 表.CRYSTAL;
    DIVE = 表.DIVE;
    DODGE = 表.DODGE;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    HOST = 表.HOST;
    LINK = 表.LINK;
    MECHANIC = 表.MECHANIC;
    MECH_DIFF = 表.MECH_DIFF;
    RANGED_ATTACK = 表.RANGED_ATTACK;
    SKELETON = 表.SKELETON;
    STAMINA = 表.STAMINA;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    TOWER = 表.TOWER;
    UI = 表.UI;
    bindRenderHealth = 表.bindRenderHealth;
    clamp = 表.clamp;
    codexTerrainEntries = 表.codexTerrainEntries;
    createGame = 表.createGame;
    densityReport = 表.densityReport;
    detectQuality = 表.detectQuality;
    deviceDpr = 表.deviceDpr;
    ensureSceneBooted = 表.ensureSceneBooted;
    fixCanvasSize = 表.fixCanvasSize;
    flatSkeletonLayout = 表.flatSkeletonLayout;
    installDensity = 表.installDensity;
    installFontDefault = 表.installFontDefault;
    installGestureGuard = 表.installGestureGuard;
    isAppleTouch = 表.isAppleTouch;
    isStandalone = 表.isStandalone;
    loadSettings = 表.loadSettings;
    preseedDensity = 表.preseedDensity;
    probeWebGL = 表.probeWebGL;
    realDeviceDpr = 表.realDeviceDpr;
    renderDpr = 表.renderDpr;
    ri = 表.ri;
    saveSettings = 表.saveSettings;
    scheduleBootGuard = 表.scheduleBootGuard;
    setBgmScene = 表.setBgmScene;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  // ============================================================
  //  宿主桥接（持有内核状态的宿主，如 经典2D.js）：商店数据 / 决策内容 / 退出本局
  //  ------------------------------------------------------------
  //  2D 层只负责画面与交互，楼层规划、解锁、退出流程仍由宿主处理，
  //  桥接缺失时（例如单独打开 2D 层）自动降级为画面内提示。
  // ============================================================
function hasBridge(name) {
    return !!(state.bridge && typeof state.bridge[name] === 'function');
  }

function callBridge(name, a, b) {
    if (!hasBridge(name)) return null;
    try { return state.bridge[name](a, b); } catch (e) {
      console.warn('[战斗2D] 桥接调用失败：' + name, e);
      return null;
    }
  }

  // ============================================================
  //  公开 API
  // ============================================================
var API = {
    available: function () { return state.available; },
    isBooted: function () { return !!state.booted; },
    isEnabled: function () { return state.enabled !== false; },
    isReady: function () { return !!(state.available && state.scene && state.scene.ready); },
    getGame: function () { return state.game; },
    /** 实际落地的渲染器：'webgl' | 'canvas' | null（未启动） */
    getRenderMode: function () { return state.renderMode; },
    /** 初始化失败原因（宿主可直接显示给玩家，替代干巴巴的 console） */
    lastError: function () { return state.lastInitError || null; },
    /** 当前画质档位 */
    getQuality: function () { return state.quality; },
    getSettings: function () { return state.settings || loadSettings(); },

    setSettings: function (patch) {
      var before = (state.settings && state.settings.hudDensity) || 'auto';
      var s = saveSettings(patch);
      // HUD 密度会改变画面上"哪些信息常驻"，必须**当场**重排，
      // 否则玩家在设置里切了档，回到战斗却什么都没变（要等下次开局才生效）。
      var after = (s && s.hudDensity) || 'auto';
      if (before !== after && state.scene && state.scene.ready) {
        try { state.scene.applyHudDensity(); } catch (e) { console.warn('[战斗2D] 应用 HUD 密度失败：', e); }
      }
      // 3.1 · D7：小地图开关与 TOGGLES 同源（不要在引擎里另存一份，否则两边会打架）
      if (patch && patch.minimap !== undefined) {
        TOGGLES.minimap = patch.minimap ? 'on' : 'off';
        if (state.scene && state.scene.ready && state.scene.applyMinimapToggle) {
          try { state.scene.applyMinimapToggle(); } catch (e) { /* 忽略 */ }
        }
      }
      if (s.enabled === false) API.hide(); else if (state.booted) API.show();
      return s;
    },
    setEnabled: function (f) { return API.setSettings({ enabled: !!f }); },
    setActionHandler: function (fn) { state.actionHandler = fn; },

    /**
     * 注册宿主桥接（持有内核状态的宿主）：
     *   exit(result)          结束本局并把结果交回宿主（宿主负责回写与收尾）
     *   toggleView(snapshot)  遗留键：原本用于切到文字界面，v2.8 删掉那颗按钮后
     *                         引擎已无调用点（键名保留，宿主自己实现不受影响）
     *   shopData(points)      取商店目录（含金币同步）
     *   shopBuy(id, points)   购买商品（返回 {ok,msg,points,name}）
     */
    setBridge: function (b) {
      if (!b) { state.bridge = {}; return state.bridge; }
      for (var k in b) {
        if (typeof b[k] === 'function') state.bridge[k] = b[k];
      }
      return state.bridge;
    },

    init: function (container, force) {
      if (state.booted) return true;
      var Phaser = global.Phaser;
      if (!Phaser) {
        state.lastInitError = '未检测到 Phaser（vendor/phaser.min.js 未加载）';
        console.warn('[战斗2D] ' + state.lastInitError);
        state.available = false;
        return false;
      }
      if (!container) {
        state.lastInitError = '缺少画布容器';
        console.warn('[战斗2D] ' + state.lastInitError);
        state.available = false;
        return false;
      }

      // 这几步原本裸奔在 try 之外：任意一步抛异常都会直接冒泡出去，
      // 绕过下面的降级逻辑（表现为「点了没反应」或直接回退文字模式）。
      try {
        loadSettings();
        if (force) probeWebGL(true);      // 强制重试时重新探测 WebGL
        state.quality = detectQuality();
        state.container = container;
        installFontDefault();
      } catch (e) {
        state.lastInitError = '初始化前置步骤失败：' + e;
        console.error('[战斗2D] ' + state.lastInitError, e);
        state.available = false;
        return false;
      }
      state.available = true;

      // 逐个尝试渲染方案：标称 WebGL → 标称 Canvas → 极简 WebGL → 极简 Canvas。
      // 为什么排满四种而不是「探测到什么就用什么」：
      //   苹果设备上「探测得到 WebGL、真建 context 却失败」非常常见 ——
      //   省电模式、Safari 里关掉硬件加速、WebGL context 名额被上一个页面占着、
      //   低内存机型，探测那一下是能过的（只建了 1×1 的小 context），
      //   真建 960×540 的游戏 context 时就翻脸。反过来某些老 WebKit 上
      //   Canvas 渲染器会因像素格式不兼容而失败。
      //   四条里只要有一条能过，玩家就能进 2D，而不是被丢回文字界面。
      var plans = [
        { type: Phaser.WEBGL,  minimal: false, label: 'WebGL' },
        { type: Phaser.CANVAS, minimal: false, label: 'Canvas' },
        { type: Phaser.WEBGL,  minimal: true,  label: 'WebGL(兼容)' },
        { type: Phaser.CANVAS, minimal: true,  label: 'Canvas(兼容)' }
      ];
      var tried = [];

      for (var i = 0; i < plans.length; i++) {
        var plan = plans[i];
        try {
          // 换档前重新探测：上一轮失败可能刚刚把 context 用掉，缓存会误导画质决策
          if (plan.minimal) probeWebGL(true);
          // 建引擎**之前**先把这一档密度算出来：场景 create() 里的图标 / 血条纹理
          // 都是"按密度生成一次"的，开机后再变就会出现纹理与大盘不同口径。
          preseedDensity(container, plan.type === Phaser.WEBGL);
          state.game = createGame(container, Phaser, plan.type, plan.minimal);
          state.booted = true;
          installDensity(state.game);
          state.renderMode = (state.game.renderer && state.game.renderer.type === Phaser.WEBGL) ? 'webgl' : 'canvas';
          state.compatMode = !!plan.minimal;
          // Canvas 渲染器是纯 CPU 光栅化：强制最低画质，否则移动端必掉帧
          if (state.renderMode === 'canvas') state.quality = 'low';
          state.lastInitError = null;
          bindRenderHealth(state.game);
          installGestureGuard();
          // 场景引导兜底（热刷新时序问题会导致场景不入队）
          scheduleBootGuard();
          console.log('========================================');
          console.log(' 深渊回廊 · 2D 实时战斗引擎 启动成功');
          console.log(' 引擎: Phaser ' + Phaser.VERSION);
          console.log(' 渲染: ' + (state.renderMode === 'webgl' ? 'WebGL' : 'Canvas（已自动降画质）') +
            (state.compatMode ? ' · 兼容模式' : '') + ' · 画质 ' + state.quality);
          console.log(' 设备: ' + (isAppleTouch() ? '苹果移动端' : '其他') + (isStandalone() ? '（主屏幕启动）' : ''));
          console.log(' 操作: A/D 或 ←/→ 移动 · W/↑ 跳跃 · 空格 穿层 · J/鼠标 挥砍 · L 药水');
          console.log('========================================');
          return true;
        } catch (e) {
          var why = (e && (e.message || e.name)) || String(e);
          tried.push(plan.label + '（' + why + '）');
          console.warn('[战斗2D] ' + plan.label + ' 创建引擎失败，换下一种渲染方式重试：', e);
          try { if (state.game && state.game.destroy) state.game.destroy(true); } catch (e2) { /* 忽略 */ }
          state.game = null;
          state.booted = false;
        }
      }

      // 把四条路各自的失败原因全部留下来：苹果设备上玩家看不到 console，
      // 只有把原文摆到界面上，才可能一次说清「到底哪一步过不去」。
      state.lastInitError = '四种渲染方式都失败 → ' + tried.join('；');
      console.error('[战斗2D] 初始化失败：' + state.lastInitError);
      state.available = false; state.booted = false;
      return false;
    },

    show: function () {
      if (state.container) state.container.classList.remove('trial2d-hidden');
      if (state.game && state.game.loop) state.game.loop.wake();
      fixCanvasSize();
    },
    hide: function () {
      if (state.container) state.container.classList.add('trial2d-hidden');
      if (state.game && state.game.loop) state.game.loop.sleep();
    },
    enter: function () { if (!state.available || !state.enabled) return false; API.show(); return true; },
    exit: function () { API.hide(); },

    /** 开始一局（场景未就绪时自动缓存） */
    startRun: function (d) {
      state.pendingStart = d || {};
      ensureSceneBooted(state.game, BattleScene);
      if (state.scene && state.scene.ready) {
        state.scene.beginRun(state.pendingStart);
        state.pendingStart = null;
        return true;
      }
      return false;
    },

    /** 更新英雄技能（宿主换英雄 / 状态变化时调用） */
    setSkill: function (skill) {
      if (!state.scene || !state.scene.ready) return false;
      var s = state.scene;
      s.skill = skill || null;
      s.skillId = (skill && skill.id) || '';
      s.skillUsed = !!(skill && skill.used);
      s.updateSkillHud();
      return true;
    },

    /**
     * 更新诅咒与环境效果（宿主在换层 / 状态变化时调用）
     * curses 传名字数组（与内核同一份），environment 传 generateEnvironmentEffect 的结果
     */
    setCursesEnv: function (curses, env) {
      if (!state.scene || !state.scene.ready) return null;
      return state.scene.setCursesAndEnv(curses, env);
    },

    /* ============================================================
       宿主主权接口（P1）
       ------------------------------------------------------------
       引擎是表现层：楼层规划 / 诅咒池 / 遗物 / 脉冲节拍由宿主决定，
       决策面板的内容也由宿主给。不接这些接口也不影响老宿主 ——
       不接就退回引擎内置行为（自造地图 / 内置诅咒池 / 默认节拍）。
       ============================================================ */

    /**
     * 局内切换难度时重设场景主题（星雾 / 火星 / 雾色）
     * ------------------------------------------------------------
     * ⚠️ 原来只有 beginRun 里调一次 applyEnvironment —— 于是"进 2D 前选的是地狱、
     *    画面有上升火星；局内把难度改成地狱却什么变化都没有"（用户反馈）。
     *    宿主在难度签名变化时会调这里。
     */
    setDifficultyTheme: function (diff) {
      if (!state.scene || !state.scene.ready) return false;
      state.scene.applyEnvironment(diff);
      return true;
    },

    /** 换层后按新下发的规划重取本层地图（时序说明见 Scene.rebuildFloorMap） */
    rebuildFloorMap: function () {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.rebuildFloorMap();
    },

    /** 楼层 / 房间序列由宿主决定（写法见 Scene.floorMapFromPlan）；传 null 恢复内置自造地图 */
    setFloorPlan: function (plan) {
      HOST.floorPlan = plan || null;
      return HOST.floorPlan;
    },
    getFloorPlan: function () { return HOST.floorPlan; },

    /** 诅咒池（唯一来源：表外的名字会被静默丢弃）；传 null / 空数组恢复内置 10 条 */
    setCursePool: function (list) {
      HOST.cursePool = (list && list.length) ? list.slice() : null;
      var s = state.scene;
      if (s && s.ready) s.setCursesAndEnv(s.curses, s.worldEnv);   // 按新池重新过滤一遍
      return HOST.cursePool ? HOST.cursePool.length : null;
    },
    getCursePool: function () { return HOST.cursePool ? HOST.cursePool.slice() : null; },

    /** 遗物（字符串 id 或 { id, name, quality }）；获得 / 失去后重新下发整份即可 */
    setRelics: function (list) {
      var s = state.scene;
      if (s && s.ready) return s.setRelics(list);
      HOST.relics = (list || []).slice();
      HOST.relicFx = null;
      return HOST.relics.length;
    },
    getRelics: function () { return (HOST.relics || []).slice(); },
    getRelicFx: function () { return HOST.relicFx; },

    /* ============================================================
       2.9 · P0 骨架开关与布局采样
       ------------------------------------------------------------
       setSkeletonMode('legacy') 即完全回到 2.8 的平厅生成器（施工清单 §3.3），
       不需要回滚代码。布局采样走纯函数，不建对象，供验收脚本统计分布。
       ============================================================ */
    setSkeletonMode: function (mode) {
      SKELETON.mode = (mode === 'legacy') ? 'legacy' : 'skeleton';
      var s = state.scene;
      if (s && s.ready && s.levelWidth) {
        // 已经在对局里：立刻按新模式重建当前房间，方便当场对比（代价同 onResize 重建）
        try { s.buildLevel(s.roomNode); } catch (e) { console.warn('[战斗2D] 重建房间失败：', e); }
      }
      return SKELETON.mode;
    },
    getSkeletonMode: function () { return SKELETON.mode; },

    /**
     * 机制与流程的独立开关（单向平台 / 三色 / 读条 / 踩头 / 守点门闩 / 过门结算）
     * 只接受 TOGGLES 里已有的键；未知键忽略。返回合并后的完整状态。
     * 例：API.setToggles({ oneWay:false, stomp:false, holdGate:false })
     *
     * ⚠️ 3.0.2：TOGGLES 里多了两个**字符串**开关（fogStyle / gainFeed）。
     * 原来这里一律 `!!obj[k]` —— `{fogStyle:'rect'}` 会被压成 true，
     * 于是回退开关直接失效。所以按当前值的类型分流。
     */
    setToggles: function (obj) {
      if (obj) {
        for (var k in obj) {
          if (!(k in TOGGLES)) continue;
          if (typeof TOGGLES[k] === 'string') TOGGLES[k] = String(obj[k]);
          else TOGGLES[k] = !!obj[k];
        }
        var s0 = state.scene;
        if (s0 && s0.ready) {
          // 3.1：房间背景的可见性必须**当场**跟着开关走
          if (obj.roomBg !== undefined && s0.setRoomBackgroundVisible) {
            s0.setRoomBackgroundVisible(TOGGLES.roomBg !== 'off');
          }
          if (obj.minimap !== undefined && s0.applyMinimapToggle) s0.applyMinimapToggle();
          if (TOGGLES.dragView === 'off' && s0.cancelDrag) s0.cancelDrag(true);
        }
      }
      var out = {};
      for (var k2 in TOGGLES) out[k2] = TOGGLES[k2];
      return out;
    },
    getToggles: function () {
      var out = {};
      for (var k in TOGGLES) out[k] = TOGGLES[k];
      return out;
    },
    /**
     * 3.0.2 · 雾带画法回退开关（§1.1 / §3）
     * setFogStyle('rect')  → 退回 3.0.1 之前的硬边矩形（当场生效，不用重进房间）
     * setFogStyle('gradient') → 渐变带 + 软斑（默认）
     */
    setFogStyle: function (style) {
      TOGGLES.fogStyle = (style === 'rect') ? 'rect' : 'gradient';
      var s = state.scene;
      if (s && s.ready) {
        try {
          s.buildFog();
          s.refreshEnvironment();
          s.syncBackdropScroll();
        } catch (e) { console.warn('[战斗2D] 切换雾带画法失败：', e); }
      }
      return TOGGLES.fogStyle;
    },
    /* ============================================================
       3.1 · B 线回退开关（方案 §3.9）
       ------------------------------------------------------------
       setDragView('off') → 输入路径**完全回到 3.0.2**：两条「点屏幕普攻」一并恢复，拖动消失。
       setMinimap('off')  → 拖动保留，只是不出现小地图（与设置里那一项同源）。
       两者都不需要重进房间，当场生效。
       ============================================================ */
    setDragView: function (on) {
      TOGGLES.dragView = (on === 'off' || on === false) ? 'off' : 'on';
      var s = state.scene;
      if (s && s.ready) {
        if (TOGGLES.dragView === 'off' && s.cancelDrag) s.cancelDrag(true);
      }
      return TOGGLES.dragView;
    },
    setMinimap: function (on) {
      TOGGLES.minimap = (on === 'off' || on === false) ? 'off' : 'on';
      var s = state.scene;
      if (s && s.ready && s.applyMinimapToggle) s.applyMinimapToggle();
      return TOGGLES.minimap;
    },
    /**
     * 3.0.2 · 数值字幕回退开关（§3）
     * setGainFeed('off') → 退回中间横幅（手机本来就是这条路径）
     */
    setGainFeed: function (on) {
      TOGGLES.gainFeed = (on === 'off' || on === false) ? 'off' : 'on';
      var s = state.scene;
      if (s && s.gainFeed) {
        s.gainFeed.length = 0;
        if (s._gainFeedLines) s._gainFeedLines.forEach(function (t) { t.setVisible(false); });
      }
      return TOGGLES.gainFeed;
    },
    /**
     * 屏幕中央飘一行提示（宿主用来报"遗物已集齐 → 折成金币"这类补偿）
     * 宿主原来没有这个能力，只能在文字日志里写 —— 而 2D 玩家看不到日志。
     */
    toast: function (text, color) {
      var s = state.scene;
      if (!s || !s.showCenter || !text) return false;
      try { s.showCenter(String(text), color || '#ffd76a'); return true; } catch (e) { return false; }
    },
    /**
     * 3.0 批4：变化横幅（宿主的 withFeedback 调它）+ 只动 HUD 的变体
     * list = [{ key, label, from, to, color }]
     */
    showGain: function (list) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      if (typeof s.showGain !== 'function') return false;
      try { return s.showGain(list); } catch (e) { console.warn('[战斗2D] 变化横幅失败：', e); return false; }
    },
    flashGain: function (list) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      if (typeof s.flashGain !== 'function') return false;
      try { return s.flashGain(list); } catch (e) { return false; }
    },
    /**
     * 3.0.2 · §1.9：让宿主也能往右上角滚动字幕里推一条
     * ------------------------------------------------------------
     * 引擎自己产生的来源（击杀 / 开箱 / 魂晶 / 祭坛 / 回血 / 护盾）在引擎内直接推；
     * 但「清房金币 + 经验」「宝箱房 +15」是**宿主算的**（settleRoomGold），
     * 引擎根本不知道 —— 所以留这一个入口。
     * list = [{ text, color }]；手机 / 关闭开关时返回 false（什么都不会画）。
     */
    pushGainFeed: function (list) {
      var s = state.scene;
      if (!s || !s.ready || typeof s.pushGainFeed !== 'function') return false;
      try { return s.pushGainFeed(list); } catch (e) { return false; }
    },
    /**
     * 机制参数默认值（按难度给整张表）
     * 预览页 / 调参工具直接读它，别再手抄一份 MECH_DIFF —— 抄的那份改引擎就会过期。
     */
    getMechanicDefaults: function () {
      var out = {};
      for (var d in MECH_DIFF) {
        out[d] = {
          segments: MECH_DIFF[d].collapse.segments,
          interval: MECH_DIFF[d].collapse.interval,
          warn: MECH_DIFF[d].collapse.warn,
          need: MECH_DIFF[d].collapse.need,
          enemies: MECH_DIFF[d].collapse.enemies,
          holdNeed: MECH_DIFF[d].hold.need,
          holdEnemies: MECH_DIFF[d].hold.enemies,
          timedNeed: MECH_DIFF[d].timed.need
        };
      }
      return out;
    },
    /**
     * 图鉴数据（P5）
     * 说明文字直接由运行时常量拼出来，不在主程序里另抄一份 ——
     * 改 MECH_DIFF / CRYSTAL / RHYTHM 时，图鉴会跟着变。
     */
    getCodexData: function () {
      // 与画布内图鉴同源：全部条目来自 codexTerrainEntries()，
      // 这里只把 [标签, 值] 拼成一句话（DOM 图鉴只要 title + description）。
      var entries = codexTerrainEntries().map(function (e) {
        var desc = e.rows.map(function (r) { return r[0] + '：' + r[1]; }).join('；');
        return { title: e.title, description: desc + (e.note ? '。' + e.note : '') };
      });
      return { entries: entries };
    },
    /** 机制回退开关：关掉后新房间不再抽到该机制（已在场上的不受影响） */
    setMechanicEnabled: function (name, on) {
      var s = state.scene;
      if (!s || !s.mechanicEnabled) return null;
      if (!(name in s.mechanicEnabled)) return null;
      s.mechanicEnabled[name] = !!on;
      return JSON.parse(JSON.stringify(s.mechanicEnabled));
    },
    /**
     * 塌陷 × 骨架的回退开关（方案 §11）
     * setCollapseSkeleton('double', false) → 双层房不再被抽成塌陷房（回到"塌陷只能挂平厅"）
     */
    /**
     * 3.0 批9 的回退开关提前在这里露一手：towerEnemyChase:false 即"敌人不追下来"（§2.11）。
     * 同时给 towerStep 留口子（层距 220 / 260 的对比实验）。
     */
    setTowerOptions: function (o) {
      if (!o) return { step: TOWER.step, enemyChase: TOWER.enemyChase };
      if (typeof o.enemyChase === 'boolean') TOWER.enemyChase = o.enemyChase;
      if (typeof o.step === 'number' && o.step >= 160 && o.step <= 320) TOWER.step = Math.round(o.step);
      if (typeof o.rangedChance === 'number') TOWER.rangedChance = clamp(o.rangedChance, 0, 1);
      return { step: TOWER.step, enemyChase: TOWER.enemyChase, rangedChance: TOWER.rangedChance };
    },
    getTowerOptions: function () {
      return {
        step: TOWER.step, enemyChase: TOWER.enemyChase, topPad: TOWER.topPad,
        dropMs: TOWER.dropMs, rangedChance: TOWER.rangedChance
      };
    },
    /**
     * 3.0.2 · §1.2 跳劈倍率的回退开关
     * setDiveOptions({ fallBonus: 0 }) → 竖塔里也回到固定 1.9（3.0 的行为）
     */
    setDiveOptions: function (o) {
      if (o) {
        if (typeof o.fallBonus === 'number') DIVE.fallBonus = Math.max(0, o.fallBonus);
        if (typeof o.fallSpan === 'number' && o.fallSpan >= 100) DIVE.fallSpan = Math.round(o.fallSpan);
      }
      return { mult: DIVE.mult, fallBonus: DIVE.fallBonus, fallSpan: DIVE.fallSpan };
    },

    /**
     * 3.0 批9 · 竖塔抽签回退开关（§2.11）
     * on=false 等价于 SKELETON.vertical = 'off' —— 抽签表里不再出现竖塔（一键退回平厅/双层/断桥）。
     */
    setSkeletonVertical: function (on) {
      SKELETON.vertical = on ? 'on' : 'off';
      if (!on) {
        // 从 enabled 里摘掉，图鉴 / 抽签统计也不会再列它
        SKELETON.enabled = SKELETON.enabled.filter(function (k) { return k !== 'vertical'; });
      } else if (SKELETON.enabled.indexOf('vertical') < 0) {
        SKELETON.enabled.push('vertical');
      }
      return SKELETON.vertical;
    },
    getSkeletonVertical: function () {
      return { vertical: SKELETON.vertical, enabled: SKELETON.enabled.slice() };
    },
    /**
     * 3.0.2 · §1.6：竖塔保底的回退开关
     * setSkeletonPity(0) → 只靠权重，不做连黑兜底；setSkeletonPity(4) → 恢复默认
     */
    setSkeletonPity: function (n) {
      var v = Math.max(0, Math.round(n || 0));
      SKELETON.verticalPity = v;
      if (!v) this._verticalGap = 0;
      return { pity: SKELETON.verticalPity, gap: (state.scene && state.scene._verticalGap) || 0 };
    },

    setCollapseSkeleton: function (name, on) {
      if (name === 'double') MECHANIC.collapseOnDouble = !!on;
      else if (name === 'bridge') MECHANIC.collapseOnBridge = !!on;
      else return null;
      return { double: MECHANIC.collapseOnDouble, bridge: MECHANIC.collapseOnBridge };
    },
    /** 采样一份平厅布局（纯计算）：不传的参数用桌面基准值补齐 */
    sampleFlatLayout: function (opts) {
      var p = {
        floor: 1, nonCombat: false, viewW: 1280, viewH: 720,
        levelWidth: 2560, groundY: 624
      };
      if (opts) for (var k in opts) p[k] = opts[k];
      return flatSkeletonLayout(p);
    },

    /* ============================================================
       2.9 P4：调试单房间（塌陷回廊预览页 / 自动化验收）
       ------------------------------------------------------------
       调用前需要引擎已 startRun（预览页会自己起一局）。
       不进入楼层序列：buildLevel 之后直接挂机制，重开 = 再调一次。
       ============================================================ */
    startDebugRoom: function (opts) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.buildDebugRoom(opts || {});
    },

    /**
     * 3.0 批5：把当前房间重建为**竖塔**（调试 / 自动化验收用）
     * ------------------------------------------------------------
     * 不走抽签（那是批9 的事），只强制这一间房换坐标系数一次。
     * 调用前需要引擎已 startRun。
     */
    buildTowerRoom: function (opts) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      var node = {};
      var base = s.roomNode || { type: 'enemy' };
      for (var k in base) node[k] = base[k];
      if (opts) for (var k2 in opts) node[k2] = opts[k2];
      node.type = node.type || 'enemy';
      // ⚠️ 上一间房可能是机制房（带 mechanic / noVertical）—— 不清掉的话
      //    isVerticalRoom 会以"带机制的房不做竖塔"为由拒绝转坐标，调试入口静默失效
      node.mechanic = null;
      node.noMechanics = true;
      node.noVertical = false;
      s._forceSkeleton = 'vertical';
      s.buildLevel(node);
      return true;
    },
    getCollapseRecords: function () {
      var s = state.scene;
      return (s && s.collapseRecords) ? s.collapseRecords.slice() : [];
    },
    clearCollapseRecords: function () {
      var s = state.scene;
      if (s) s.collapseRecords = [];
      return true;
    },

    /** 脉冲节拍曲线 { start, step, min, warn }（规划 §3.12）；传 null 恢复按难度的默认表 */
    setPulseProfile: function (p) {
      HOST.pulse = p || null;
      var s = state.scene;
      if (s && s.ready) {
        s.pulseAt = s.time.now + s.pulseInterval();
        s.refreshHud();
      }
      return HOST.pulse;
    },
    /**
     * 敌人属性函数由宿主下发（数值统一的唯一落点）
     * ------------------------------------------------------------
     * 回调入参：{ key, tier, baseHp, baseAtk, floor, roomType }
     *   baseHp / baseAtk 是该敌人在 ENEMY_TYPES 里的**原始基数** ——
     *   宿主据此保留引擎内部的"种类相对强弱"，只把**量级**换成自己的公式。
     * 返回 { hp, atk }；返回假值或抛异常都会自动退回引擎内置曲线
     * （刷怪是核心路径，不能因为宿主算错就一只怪都不出）。
     */
    setEnemyScaler: function (fn) {
      HOST.enemyScaler = (typeof fn === 'function') ? fn : null;
      return !!HOST.enemyScaler;
    },

    getPulseInterval: function () {
      var s = state.scene;
      return (s && s.ready) ? s.pulseInterval() : null;
    },

    /**
     * 切 BGM 场景（宿主的合法入口）
     * 场景名见 AbyssAudio 的 SCENES：menu / explore / battle / boss / elite / mirror /
     * shop / rest / choice（层间抉择）/ ending。传不认识的名字会被 AbyssAudio 忽略。
     */
    setBgmScene: function (scene) {
      if (!scene) return false;
      setBgmScene(String(scene));
      return true;
    },

    /** 无敌（作弊面板 / 开发者命令）。开着时 damageHero 直接免疫，不改任何数值 */
    setGodMode: function (on) {
      HOST.godMode = !!on;
      var s = state.scene;
      if (s && s.ready) s.showCenter(HOST.godMode ? '无敌已开启' : '无敌已关闭', HOST.godMode ? '#ffd76a' : UI.muted);
      return HOST.godMode;
    },
    isGodMode: function () { return !!HOST.godMode; },

    /** 直接跳到本层第 index 个房间（作弊面板 / 开发者命令的「跳房」） */
    gotoRoom: function (index) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.gotoRoomByIndex(index);
    },

    /**
     * 直接跳到第 floor 层（作弊面板 / 开发者命令的「跳层」）
     * 宿主负责先把那一层的房间规划下发；这里重取本层地图并落在第 0 间。
     */
    gotoFloor: function (floor) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.gotoFloorByIndex(floor);
    },

    /** 中途存档快照（宿主也可在任意时刻主动取；引擎自身不落盘） */
    checkpoint: function (reason) {
      var s = state.scene;
      return (s && s.ready) ? s.checkpointState(reason) : null;
    },

    /* ---- 决策面板（内容由宿主给，选择结果从 bridge.choiceResult 回传）---- */

    /** 三选一奖励：{ title, desc, cards, actions } */
    openRewardChoice: function (data) { return API.openChoicePanel('reward', data); },
    /** 诅咒抉择（深渊裂隙）：同上 */
    openCurseChoice: function (data) { return API.openChoicePanel('curse', data); },
    /** 事件面板 / 休整点：kind = 'event' | 'rest' */
    openEventPanel: function (kind, data) { return API.openChoicePanel(kind || 'event', data); },
    openChoicePanel: function (kind, data) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.openChoicePanel(kind, data);
    },
    closeChoicePanel: function (result) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.closeChoicePanel(result || null);
    },
    isChoiceOpen: function () { return !!(state.scene && state.scene.choiceOpen); },
    getChoiceCards: function () { return (state.scene && state.scene.choiceCards) || []; },

    /** 非战斗房间（商店 / 休整 / 事件）处理完：收尾并开放传送门 */
    finishRoomGoal: function () {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.finishRoomGoal();
    },

    /** 2.9.4：宿主的奖励 / 遗物 / 裂隙 / 结局流程结束，允许引擎继续过门 */
    ackRoomCleared: function () {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.ackRoomCleared();
    },
    /** 只有守点房：选完奖励直接开地图，不必再走到门 */
    shouldAutoMapAfterChoice: function () {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.shouldAutoMapAfterChoice();
    },

    /* ---- 暂停菜单（画内）---- */
    openPauseMenu: function () {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.openPauseMenu();
    },
    closePauseMenu: function () {
      var s = state.scene;
      if (!s || !s.ready) return false;
      return s.closePauseMenu();
    },
    isPaused: function () { return !!(state.scene && state.scene.pauseOpen); },

    /** 图鉴：打开 / 关闭（宿主按钮或触摸都能用） */
    openCodex: function (tab) {
      if (!state.scene || !state.scene.ready) return false;
      if (state.scene.codexOpen) state.scene.closeCodex();
      else state.scene.openCodex({ tab: tab });
      return true;
    },
    isCodexOpen: function () { return !!(state.scene && state.scene.codexOpen); },

    /** 狂怒：宿主（商店的「狂怒燃料」）用这个直接把怒槽充满 */
    fillFury: function () {
      if (!state.scene || !state.scene.ready) return false;
      return state.scene.addFury(FURY.max) > 0;
    },
    getFury: function () {
      if (!state.scene || !state.scene.ready) return null;
      return { fury: Math.round(state.scene.fury), max: FURY.max, active: state.scene.furyActive() };
    },

    /** 连携（技巧资源）：回归脚本用它验「攒 / 消费 / 挨打清零」，作弊面板也能直接塞 */
    getLink: function () {
      if (!state.scene || !state.scene.ready) return null;
      var s = state.scene;
      return { link: s.link || 0, max: Math.max(1, LINK.max), dmgMult: LINK.dmgMult };
    },
    setLink: function (n) {
      if (!state.scene || !state.scene.ready) return false;
      var s = state.scene;
      s.link = Math.max(0, Math.min(Math.max(1, LINK.max), Math.round(n || 0)));
      s.paintLinkMeter();
      return true;
    },

    stopRun: function () {
      state.pendingStart = null;
      if (state.scene && state.scene.ready) state.scene.abortRun();
    },

    /** 整场景停更（`scene.pause()`）：宿主需要「让 2D 彻底停住」时用（DOM 面板走 freezeForDom） */
    pauseRun: function () {
      if (state.scene && state.scene.ready) state.scene.pauseForView();
      return true;
    },

    /** 解除 pauseRun 的整场景停更 */
    resumeRun: function () {
      if (state.scene && state.scene.ready) state.scene.resumeFromView();
      return true;
    },

    /**
     * DOM 面板停战 / 复战（宿主打开侧边栏、设置、作弊等 DOM 面板时用）
     * ------------------------------------------------------------
     * 与 pauseRun/resumeRun 的区别：那一对会 scene.pause()（整场景停更，
     * 必须严格配对，漏一次就永久卡死）；这一对只做**逻辑冻结 + 停物理**，
     * 幂等、可重复调用。宿主 经典2D.js 的 freezeForDomPanel / watchDomPanels 用它。
     */
    freezeForDom: function () {
      if (state.scene && state.scene.ready) return state.scene.freezeForDom();
      return false;
    },

    thawForDom: function () {
      if (state.scene && state.scene.ready) return state.scene.thawForDom();
      return false;
    },

    /** 当前是否处于 DOM 面板冻结中（自动化回归用） */
    isDomFrozen: function () {
      return !!(state.scene && state.scene.ready && state.scene._viewPaused);
    },

    /** 实时战况快照（对外读取用；文字界面移除后引擎内已无调用点） */
    snapshot: function () {
      if (state.scene && state.scene.ready) return state.scene.buildSnapshot();
      return null;
    },

    /** 直接设置当前金币（宿主结算后回写：经典2D.js 的 syncPoints 把内核金币推给引擎） */
    setPoints: function (n) {
      if (!state.scene || !state.scene.ready || typeof n !== 'number' || !isFinite(n)) return false;
      state.scene.points = Math.max(0, Math.round(n));
      state.scene.refreshHud();
      return true;
    },

    /** 直接打开 / 关闭画面内商店（供宿主或测试调用） */
    openShop: function () {
      if (state.scene && state.scene.ready) { state.scene.openShop(); return true; }
      return false;
    },
    closeShop: function () {
      if (state.scene && state.scene.ready) { state.scene.closeShop(); return true; }
      return false;
    },

    /** 运行时同步玩家属性（商店/遗物生效） */
    syncPlayer: function (p) {
      if (state.scene && state.scene.ready) state.scene.applyPlayerStats(p);
    },

    debug: function () {
      var s = state.scene;
      var o = {
        available: state.available, enabled: state.enabled, booted: state.booted,
        quality: state.quality, ready: API.isReady(),
        renderType: (state.game && state.game.renderer && global.Phaser)
          ? (state.game.renderer.type === global.Phaser.WEBGL ? 'WebGL' : 'Canvas') : null,
        fps: state.game && state.game.loop ? Math.round(state.game.loop.actualFps) : null,
        // 苹果设备排障用：兼容模式 / 上下文回收 / 是否主屏幕启动，一眼能看出退到了哪一档
        compatMode: !!state.compatMode,
        contextLost: !!state.contextLost,
        appleTouch: isAppleTouch(),
        standalone: isStandalone(),
        // 高密度屏：真机"还是糊"时先看这两个数
        deviceDpr: realDeviceDpr(),
        renderDpr: Math.round(renderDpr() * 100) / 100
      };
      if (s && s.ready) {
        o.floor = s.floor;
        o.points = s.points;
        o.kills = s.kills || 0;
        o.roomsCleared = s.roomsCleared || 0;
        o.running = s.running;
        o.finished = !!s._finished;
        o.difficulty = s.difficulty;
        o.env = s.env ? s.env.name : null;
        o.mapOpen = !!s.mapOpen;
        o.shopOpen = !!s.shopOpen;
        o.deathOpen = !!s.deathOpen;
        o.confirmOpen = !!s.confirmOpen;
        o.viewPaused = !!s._viewPaused;
        o.roomGoal = s.roomGoal ? { kind: s.roomGoal.kind, done: s.roomGoal.done, awaiting: !!s.roomGoal.awaiting } : null;
        // --- 2.9 P0：骨架 / 统一房间目标 ---
        o.skeleton = {
          mode: SKELETON.mode,
          room: s.roomSkeleton || null,
          names: SKELETON.names,
          enabled: SKELETON.enabled.slice(),
          vertical: SKELETON.vertical,
          // 3.0.2 · §1.6：竖塔保底的状态（验收要能读到"连续几次没抽到"）
          verticalPity: SKELETON.verticalPity,
          verticalGap: s._verticalGap || 0,
          samples: SKELETON.samples,
          last: SKELETON.last ? { skeleton: SKELETON.last.skeleton, floor: SKELETON.last.floor, roomType: SKELETON.last.roomType } : null
        };
        // P3：地形结构（验收用：上层高度 / 缺口 / 地面分段）
        o.terrain = {
          deckY: s.deckY != null ? Math.round(s.deckY) : null,
          deckGaps: (s.deckGaps || []).map(function (g) { return { x0: Math.round(g.x0), x1: Math.round(g.x1) }; }),
          bridgeGaps: (s.bridgeGaps || []).map(function (g) { return { x0: Math.round(g.x0), x1: Math.round(g.x1) }; }),
          groundSegments: (s.groundSegments || []).map(function (g) { return { x0: Math.round(g.x0), x1: Math.round(g.x1) }; }),
          hudSafeTop: s.hudSafeTop ? s.hudSafeTop() : null,
          roomDepth: s.roomDepth || 0
        };
        /* ---------------- 3.1 · B1 拖动视角 / B2 小地图 ---------------- */
        var cam = s.cameras.main;
        var mm = (s.minimapWrap && s._mmBox) ? s.minimapMap() : null;
        var L31 = s.loadCustomLayout ? s.loadCustomLayout() : {};
        // 标记实时算一份（与绘制同一个函数）：小地图隐藏时也能验收"该画几个"
        var M31 = (s.minimapWrap && s._mmBox) ? s.minimapMarkers() : null;
        var cfgMM = L31['h.minimap'];
        o.toggles31 = { dragView: TOGGLES.dragView, minimap: TOGGLES.minimap, roomBg: TOGGLES.roomBg };
        o.drag = {
          enabled: TOGGLES.dragView !== 'off',
          active: !!(s.drag && s.drag.active),
          pending: !!s.drag,
          threshold: s.drag ? s.drag.threshold : null,
          delta: s.drag ? { x: Math.round(s.drag.cx - s.drag.sx), y: Math.round(s.drag.cy - s.drag.sy) } : null,
          scrollX: Math.round(cam.scrollX), scrollY: Math.round(cam.scrollY),
          following: !!cam._follow,
          deadzone: cam.deadzone ? { x: cam.deadzone.width, y: cam.deadzone.height } : null,
          offsetY: Math.round(cam.followOffset ? cam.followOffset.y : 0),
          returning: !!s._dragReturn,
          bounds: (function () {
            var b = s.camBoundsRect ? s.camBoundsRect() : null;
            return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) } : null;
          })()
        };
        o.minimap = {
          enabled: TOGGLES.minimap !== 'off',
          built: !!s.minimapWrap,
          visible: !!(s.minimapWrap && s.minimapWrap.visible),
          alpha: s.minimapWrap ? Math.round(s.minimapWrap.alpha * 100) / 100 : 0,
          artVisible: s.minimapArt ? s.minimapArt.visible : null,
          small: !!s._mmSmall,
          pos: s.minimapWrap ? { x: Math.round(s.minimapWrap.x), y: Math.round(s.minimapWrap.y) } : null,
          size: s._mmSize ? { w: s._mmSize.w, h: s._mmSize.h } : null,
          box: s._mmBox ? { x: s._mmBox.x, y: s._mmBox.y, w: Math.round(s._mmBox.w), h: Math.round(s._mmBox.h) } : null,
          world: mm ? { x: mm.rect.x, y: mm.rect.y, w: Math.round(mm.rect.w), h: Math.round(mm.rect.h) } : null,
          scale: mm ? { x: Math.round(mm.sx * 1000) / 1000, y: Math.round(mm.sy * 1000) / 1000 } : null,
          markers: M31 ? {
            enemies: M31.enemies.length,
            crystals: M31.crystals.length,
            traps: M31.traps.length,
            objective: M31.objective ? { x: Math.round(M31.objective.x), y: Math.round(M31.objective.y), kind: M31.objective.kind, used: M31.objective.used } : null,
            portal: M31.portal ? { x: Math.round(M31.portal.x), y: Math.round(M31.portal.y), open: M31.portal.open } : null,
            core: M31.core ? { x: Math.round(M31.core.x), y: Math.round(M31.core.y), ratio: Math.round(M31.core.ratio * 100) / 100 } : null,
            player: M31.player ? { x: Math.round(M31.player.x), y: Math.round(M31.player.y), dir: M31.player.dir } : null
          } : { enemies: 0, crystals: 0, traps: 0, objective: null, portal: null, core: null, player: null },
          unit: {
            exists: !!cfgMM,
            scale: cfgMM && cfgMM.s != null ? cfgMM.s : 1,
            alpha: cfgMM && cfgMM.a != null ? cfgMM.a : 1,
            hidden: !!(cfgMM && cfgMM.v === false),
            offset: cfgMM ? { dx: cfgMM.dx || 0, dy: cfgMM.dy || 0 } : null
          }
        };
        // 3.1 · A1/A2：素材尺寸（断言的唯一来源）
        o.assets31 = {
          ground: (function () { var t = s.textures.get(TEX.ground); var i = t && t.getSourceImage(); return i ? { w: i.width, h: i.height } : null; })(),
          slash: (function () { var t = s.textures.get(TEX.slash); var i = t && t.getSourceImage(); return i ? { w: i.width, h: i.height } : null; })(),
          portal: (function () { var t = s.textures.get(TEX.portal); var i = t && t.getSourceImage(); return i ? { w: i.width, h: i.height } : null; })(),
          spark: !!(s.textures.exists(TEX.spark)),
          sparkHit: !!(s.textures.exists(TEX.sparkHit)),
          sparkSame: (function () {
            // 两张火花纹理必须**互不相同**（拆开的意义就在这）
            try {
              var a = s.textures.get(TEX.spark).getSourceImage(); var b = s.textures.get(TEX.sparkHit).getSourceImage();
              var ca = a.getContext('2d').getImageData(0, 0, a.width, a.height).data;
              var cb = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
              for (var i2 = 0; i2 < ca.length; i2++) if (ca[i2] !== cb[i2]) return false;
              return true;
            } catch (e) { return null; }
          })(),
          // 命中火花池用的是哪张纹理（必须是新的）
          hitEmitterTex: (s._sparkEmitters && s._sparkEmitters[0]) ? (s._sparkEmitters[0]._texKey || null) : null,
          // 上升火星用的是哪张（必须仍是原火花）
          emberTex: s.emberEmitter ? (s.emberEmitter._texKey || null) : null
        };
        // 3.1 · A6：房间背景（纹理键 / 深度 / 剪影滚动系数）—— 验收读这一份
        o.background = s.bgInfo ? (function () {
          var bb = s.bgBase;
          var info = s.bgInfo;
          var camB = s.cameras.main;
          var sy = camB ? camB.scrollY : 0;
          var top = null, horizonY = null, bottom = null, dh = null;
          if (bb) {
            dh = bb.displayHeight;
            top = bb.y - dh / 2 - sy * bb.scrollFactorY;
            bottom = top + dh;
            if (info.horizon != null) horizonY = top + info.horizon * (dh / (info.texH || 270));
          }
          return {
            key: info.key, fam: info.fam, tower: !!info.tower, sil: info.sil,
            horizon: info.horizon, scale: info.scale,
            // 3.1.1：纹理真实尺寸与"本次新建耗时"（性能预算要靠它出数字）
            texW: info.texW, texH: info.texH, buildMs: info.buildMs, lastBuild: info.lastBuild,
            open: TOGGLES.roomBg !== 'off',
            visible: bb ? bb.visible : null,
            baseDepth: bb ? bb.depth : null,
            baseScrollX: bb ? bb.scrollFactorX : null,
            baseScrollY: bb ? bb.scrollFactorY : null,
            groundDepth: (s.groundStrips && s.groundStrips[0]) ? s.groundStrips[0].depth : null,
            viewW: s.scale.width, viewH: s.scale.height,
            displayW: bb ? Math.round(bb.displayWidth) : null,
            displayH: bb ? Math.round(dh) : null,
            // 实时（用当前 scrollY 现算）：底图四边与地平线在屏幕上的位置
            topY: top == null ? null : Math.round(top),
            bottomY: bottom == null ? null : Math.round(bottom),
            horizonY: horizonY == null ? null : Math.round(horizonY),
            groundY: Math.round(s.groundY - sy),
            // 与真实地面的差（0 = 完全对齐）
            horizonError: horizonY == null ? null : Math.round(horizonY - (s.groundY - sy)),
            silhouettes: (s.bgSil || []).map(function (t) {
              return { tex: t.texture ? t.texture.key : null, x: t.scrollFactorX, y: t.scrollFactorY, visible: t.visible };
            })
          };
        })() : null;
        // 3.0 批5：竖塔（坐标系 / 楼板 / 相机）—— 验收全靠这一份
        o.tower = s._verticalRoom ? {
          roomDepth: s.roomDepth, steps: s.towerSteps, step: TOWER.step,
          topPad: (s.towerTopPad != null ? s.towerTopPad : TOWER.topPad), groundY: Math.round(s.groundY),
          levelWidth: Math.round(s.levelWidth), viewW: s.scale.width,
          decks: (s.towerDecks || []).map(function (d) { return { level: d.level, y: Math.round(d.y) }; }),
          walls: s.platformTiles.filter(function (t) { return t && t._towerWall; }).length,
          scrollX: Math.round(s.cameras.main.scrollX),
          scrollY: Math.round(s.cameras.main.scrollY),
          camBounds: {
            x: Math.round(s.cameras.main._bounds.x), y: Math.round(s.cameras.main._bounds.y),
            w: Math.round(s.cameras.main._bounds.width), h: Math.round(s.cameras.main._bounds.height)
          },
          dropActive: !!s._dropUntil,
          platformPass: !!s._platformPass,
          // 批6：敌人与魂晶的 y 分布（验收"每层 1 只"与"魂晶在楼板上"）
          enemies: (s.enemies || []).filter(function (e) { return e && e.alive; }).map(function (e) {
            return {
              id: e.id, name: e.name, level: e.spawnLevel || null,
              x: Math.round(e.sprite.x), y: Math.round(e.sprite.y),
              behavior: e.behavior, fly: !!(e.def && e.def.fly),
              state: e.state || null,
              deckPass: !!(e.sprite && e.sprite._deckPassUntil && s.time.now < e.sprite._deckPassUntil),
              dropReadyAt: Math.round(e.dropReadyAt || 0)
            };
          }),
          crystals: (s.crystals || []).filter(function (c) { return c && !c.taken; }).map(function (c) {
            return { x: Math.round(c.core ? c.core.x : 0), y: Math.round(c.core ? c.core.y : 0), kind: c.kind };
          }),
          portal: s.portal ? { x: Math.round(s.portal.x), y: Math.round(s.portal.y) } : null,
          // 批8：陷阱（类型 / 层 / 位置 / 状态）—— 验收"每层 60%"与"能躲"全靠这一份
          traps: (s.traps || []).map(function (t) {
            return {
              kind: t.kind, level: t.level, x: t.x, w: t.w, y: t.y,
              state: t.state, stayMs: Math.round(t.stayMs || 0)
            };
          }),
          trapDensity: (function () {
            var decks = (s.towerDecks || []).length;
            var withTrap = {};
            (s.traps || []).forEach(function (t) { withTrap[t.level] = (withTrap[t.level] || 0) + 1; });
            return { decks: decks, layers: Object.keys(withTrap).length, total: (s.traps || []).length };
          })()
        } : null;
        o.objective = s.roomObjective ? {
          type: s.roomObjective.type, need: s.roomObjective.need,
          got: s.roomObjective.got, done: !!s.roomObjective.done
        } : null;
        // 平台摆位（分布统计 / 100 房抽样验收用）
        o.platformSpots = (s.platformSpots || []).map(function (p) {
          return { x0: Math.round(p.x0), x1: Math.round(p.x1), y: Math.round(p.y), len: p.len };
        });
        // v2.9 P1：魂晶状态（三色 / 读条进度 / 剩余）与单向平台开关
        o.crystals = (s.crystals || []).map(function (c) {
          return {
            kind: c.kind, x: Math.round(c.core ? c.core.x : c.x), y: Math.round(c.core ? c.core.y : c.y),
            taken: !!c.taken, charge: Math.round((c.chargeMs || 0) / CRYSTAL.channelMs * 100) / 100,
            stillMs: Math.round(c.stillMs || 0)
          };
        });
        o.platformPass = !!s._platformPass;
        o.platformOneWay = s.platformTiles.length ? {
          up: s.platformTiles[0].body ? s.platformTiles[0].body.checkCollision.up : null,
          down: s.platformTiles[0].body ? s.platformTiles[0].body.checkCollision.down : null,
          left: s.platformTiles[0].body ? s.platformTiles[0].body.checkCollision.left : null,
          right: s.platformTiles[0].body ? s.platformTiles[0].body.checkCollision.right : null
        } : null;
        // v2.9 P4：塌陷回廊（预览页 / 验收读这一份）
        o.collapse = s.collapse ? {
          params: s.collapse.params,
          need: s.roomObjective ? s.roomObjective.need : s.collapse.params.need,
          got: s.roomObjective ? s.roomObjective.got : 0,
          elapsed: Math.round(s.collapse.elapsed / 100) / 10,
          segments: s.collapse.params.segments,
          blocks: s.collapse.groups.length,
          order: (s.collapse.order || []).slice(),
          skeleton: s.collapse.skeleton || null,
          collapsed: s.collapse.groups.filter(function (g) { return g.state === 'fallen'; }).length,
          nextOrder: s.collapse.nextOrder,
          deck: s.collapse.deck ? {
            y: Math.round(s.collapse.deck.y), fallen: !!s.collapse.deck.fallen,
            warned: !!s.collapse.deck.warned, warnGroup: s.collapse.deck.warnGroup
          } : null,
          warnIndex: s.collapse.warnIndex,
          frontier: s.collapse.frontier,
          unlocked: !!s.collapse.unlocked,
          forced: !!s.collapse.forced,
          ended: !!s.collapse.ended,
          falls: s.collapse.stats.falls,
          trappedMs: Math.round(s.collapse.stats.trappedMs),
          interrupts: s.collapse.stats.interrupts,
          damage: s.collapse.stats.damage,
          freeEscapes: s.collapse.stats.freeEscapes,
          kills: (s.kills || 0) - s.collapse.stats.killsStart,
          result: s.collapse.result || null
        } : null;
        o.collapseRecords = (s.collapseRecords || []).slice(-50);
        o.previewEnded = !!s.previewEnded;
        o.mechanic = s._roomMechanic || null;
        o.mechanicEnabled = s.mechanicEnabled ? JSON.parse(JSON.stringify(s.mechanicEnabled)) : null;
        o.hold = s.holdZone ? {
          x: Math.round(s.holdZone.x), y: Math.round(s.holdZone.y), r: s.holdZone.r, r0: s.holdZone.r0,
          started: !!s.holdZone.started, startAt: Math.round(s.holdZone.startAt || 0),
          got: Math.round(s.holdZone.t), need: s.holdZone.dur, unlocked: !!s.holdZone.unlocked,
          // 2.9.2 §3：核心 / 波次 / 结算（验收与预览页都读这一份）
          coreHp: Math.round(s.holdZone.coreHp), coreMax: s.holdZone.coreMax,
          coreAlive: !!s.holdZone.coreAlive, ratio: Math.round(s.coreRatio() * 100) / 100,
          prog: Math.round((s.holdZone.prog || 0) * 100) / 100,
          waveIdx: s.holdZone.waveIdx, waveAt: (s.holdZone.waveAt || []).slice(),
          queue: (s.holdZone.queue || []).length, cap: s.holdZone.cap,
          perWave: s.holdZone.perWave, dur: s.holdZone.dur,
          ended: !!s.holdZone.ended, outcome: s.holdZone.outcome || null,
          goldMul: s.holdZone.goldMul, shielded: s.coreShielded(),
          forceRanged: !!s.holdZone.forceRanged, spotWhere: s.holdZone.spotWhere || null
        } : null;
        o.timed = s.timedRoom ? {
          left: Math.max(0, Math.round(s.timedRoom.left)), need: s.timedRoom.need,
          expired: !!s.timedRoom.expired, unlocked: !!s.timedRoom.unlocked,
          text: s.timedRoom.text ? s.timedRoom.text.text : '',
          color: s.timedRoom.text ? s.timedRoom.text.style.color : null,
          barWidth: s.timedRoom.barWidth || 0,
          screenLocked: !!(s.timedRoom.text && s.timedRoom.gfx &&
            s.timedRoom.text.scrollFactorX === 0 && s.timedRoom.gfx.scrollFactorX === 0),
          candle: s.timedRoom.candle ? s.timedRoom.candle.texture.key : null
        } : null;
        o.settled = !!s._roomSettled;
        o.awaitAck = !!s._awaitClearAck;
        o.autoMapAfterChoice = s.shouldAutoMapAfterChoice();
        o.portalOpen = !!s.portalOpen;
        o.room = s.roomNode ? {
          type: s.roomNode.type, col: s.roomNode.col, row: s.roomNode.row,
          name: s.roomNode.name || null, payload: (s.roomNode.payload !== undefined) ? s.roomNode.payload : null
        } : null;
        // --- P1 交接状态：宿主主权 / 面板 / 遗物 / 脉冲 ---
        o.pauseOpen = !!s.pauseOpen;
        o.choiceOpen = !!s.choiceOpen;
        o.choiceKind = s.choiceKind || null;
        o.choiceCards = (s.choiceCards || []).map(function (c) { return c && c.id; });
        o.relics = (HOST.relics || []).map(function (r) { return (typeof r === 'string') ? r : (r && r.id); });
        o.relicFx = HOST.relicFx ? JSON.parse(JSON.stringify(HOST.relicFx)) : null;
        o.pulseProfile = HOST.pulse ? JSON.parse(JSON.stringify(HOST.pulse)) : null;
        o.pulse = {
          interval: s.pulseInterval ? s.pulseInterval() : null,
          leftMs: s.pulseAt ? Math.max(0, Math.round(s.pulseAt - s.time.now)) : null
        };
        o.floorRoomsCleared = s._floorRoomsCleared || 0;
        o.floorPlan = !!HOST.floorPlan;
        o.floorMapFromPlan = !!s.floorMap && !!s.floorMap.fromPlan;
        o.cursePool = HOST.cursePool ? HOST.cursePool.length : null;
        // 机制常量：遗物就是靠改这些生效的（见 applyMechRelics）。
        // 摆在这里是为了验遗物时能直接看数字，不用去猜某个窗口到底有没有被改。
        o.mech = {
          dodgePerfect: DODGE.perfect, dodgeInvuln: DODGE.invuln,
          dodgeSharp: DODGE.sharp, dodgeSharpMult: Math.round(DODGE.sharpMult * 100) / 100,
          dodgeAirDrag: Math.round(DODGE.airDrag * 100) / 100,
          guardPerfect: GUARD.perfect, guardCounterMult: GUARD.counterMult,
          guardShieldGain: GUARD.shieldGain,
          chainWindow: CHAIN.window, chainSweepMult: Math.round(CHAIN.sweepMult * 100) / 100,
          diveMult: DIVE.mult, diveBury: Math.round(DIVE.buryChance * 100) / 100,
          staminaMax: STAMINA.max, staminaRegen: Math.round(STAMINA.regen),
          furyKill: FURY.gainKill, rangedPierce: RANGED_ATTACK.ranger.pierce,
          rangedSpeed: RANGED_ATTACK.ranger.speed,
          linkMax: Math.max(1, LINK.max), linkDmgMult: Math.round(LINK.dmgMult * 100) / 100,
          // 2.9.2 F7：双套遗物 —— 当前武器是哪一套，以及"只有这一套"生效的证据
          weapon: (s.heroRanged && s.heroRanged()) ? 'ranged' : 'melee',
          swingWidth: s.relicFx ? Math.round(s.relicFx('swingWidth', 0)) : 0,
          sweepExtra: s.relicFx ? Math.round(s.relicFx('sweepExtra', 0)) : 0,
          thirdShotMult: s.relicFx ? Math.round(s.relicFx('thirdShotMult', 0) * 100) / 100 : 0
        };
        // 连携（技巧资源）：验「完美判定 → 攒 → 消费 → 挨打清零」这条链全靠这几个数
        o.link = s.link || 0;
        o.linkMax = Math.max(1, LINK.max);
        o.linkPips = s.linkPips ? s.linkPips.filter(function (p) { return p && p.visible; }).length : 0;
        o.target = s.nearestEnemy ? {
          name: s.nearestEnemy.name, hp: Math.round(s.nearestEnemy.hp),
          atk: Math.round(s.nearestEnemy.atk), tier: s.nearestEnemy.tier,
          behavior: s.nearestEnemy.behavior,
          panelVisible: s.targetPanel ? s.targetPanel.visible : null,
          barVisible: s.nearestEnemy.meter ? s.nearestEnemy.meter.fill.visible : null,
          barWidth: s.nearestEnemy.meter ? s.nearestEnemy.meter.w : null
        } : null;
        o.meters = {
          hero: s.heroMeter ? {
            w: s.heroMeter.w, shown: Math.round(s.heroMeter.shown * 1000) / 1000,
            trail: Math.round(s.heroMeter.trail * 1000) / 1000, h: s.heroMeter.trackH
          } : null,
          shield: s.shieldMeter ? { shown: Math.round(s.shieldMeter.shown * 1000) / 1000 } : null,
          boss: s.bossMeter ? { visible: s.bossMeter.track ? s.bossMeter.track.visible : null } : null,
          target: s.targetMeter ? { w: s.targetMeter.w } : null,
          enemyBars: s.enemies.filter(function (e) {
            return e.meter && e.meter.fill && e.meter.fill.visible;
          }).length
        };
        o.hudButtons = (s.hudButtons || []).map(function (b) {
          return { id: b.id, w: b.w, h: b.h, x: b.x, y: b.y, state: b.state };
        });
        o.shop = s.shopOpen ? {
          tab: s.shopTab, page: s.shopPage,
          groups: (s.shopData && s.shopData.groups) ? s.shopData.groups.map(function (g) {
            return { title: g.title, count: (g.items || []).length };
          }) : [],
          items: s.shopItemRects ? s.shopItemRects.length : 0
        } : null;
        o.buttons = {
          hud: (s.hudButtons || []).map(function (b) { return b.id; }),
          death: (s.panelButtons && s.panelButtons.death ? s.panelButtons.death : []).map(function (b) { return b.action; }),
          shop: (s.panelButtons && s.panelButtons.shop ? s.panelButtons.shop : []).map(function (b) { return b.action; }),
          confirm: (s.panelButtons && s.panelButtons.confirm ? s.panelButtons.confirm : []).map(function (b) { return b.action; })
        };
        o.map = s.floorMap ? {
          floor: s.floorMap.floor,
          total: s.floorMap.nodes.length,
          visited: s.floorMap.nodes.filter(function (n) { return n.visited; }).length,
          currentType: s.floorMap.current ? s.floorMap.current.type : null,
          selectable: (s.floorMap.current && s.floorMap.current.links) ? s.floorMap.current.links.map(function (id) {
            var n = s.floorMap.nodes[id];
            return n ? n.type : null;
          }) : []
        } : null;
        o.enemiesAlive = s.enemies.filter(function (e) { return e.alive; }).length;
        o.enemiesTotal = s.enemies.length;
        o.bossHp = s.boss ? Math.round(s.boss.hp) : null;
        o.hero = {
          hp: Math.round(s.hero.hp), maxHp: s.hero.maxHp, shield: Math.round(s.hero.shield),
          // 3.0 批1：验收要"引擎读到的攻击 == 内核攻击"，攻击 / 各成长属性必须能直接读
          attack: Math.round(s.hero.attack), critRate: Math.round(s.hero.critRate || 0),
          critDamage: Math.round(s.hero.critDamage || 0), dodge: Math.round(s.hero.dodge || 0),
          thorn: Math.round(s.hero.thorn || 0), vampire: Math.round(s.hero.vampire || 0),
          combo: Math.round(s.hero.combo || 0), execute: Math.round(s.hero.execute || 0),
          strength: s.hero.strength || 0,
          x: Math.round(s.hero.x), y: Math.round(s.hero.y),
          vx: Math.round(s.hero.body.velocity.x), vy: Math.round(s.hero.body.velocity.y),
          onGround: !!(s.hero.body.blocked.down || s.hero.body.touching.down),
          facing: s.hero.flipX ? -1 : 1,
          attacking: s.attacking,
          potions: s.hero.potions,
          dead: s.heroDead,
          charging: !!s.isCharging,
          chargeRatio: Math.round((s.chargeRatio || 0) * 100) / 100,
          diving: !!s.diving,
          stamina: Math.round(s.hero.stamina),
          maxStamina: s.hero.maxStamina,
          dodging: !!s.dodging,
          dodgeReady: s.time.now >= s.dodgeReadyAt,
          perfectLeft: Math.max(0, Math.round(s.perfectUntil - s.time.now)),
          perfectCount: s.hero.perfectCount || 0,
          perfectWindow: s.perfectWindowOpen(),
          skillId: s.skillId || null,
          skillName: (s.skill && s.skill.activeName) || null,
          skillUsed: !!s.skillUsed,
          skillPowerLeft: Math.max(0, Math.round((s.skillPowerUntil || 0) - s.time.now)),
          skillPowerMult: s.skillPowerMult || 1,
          skillBridge: hasBridge('skillUsed')
        };
        o.enemySample = s.enemies.filter(function (e) { return e.alive; }).slice(0, 3).map(function (e) {
          return {
            name: e.name, hp: Math.round(e.hp), state: e.state, x: Math.round(e.sprite.x),
            windupLeft: e.state === 'windup' ? Math.max(0, Math.round(e.windupUntil - s.time.now)) : 0,
            windupDur: e.windupDur || 0,
            armored: s.armorActive ? s.armorActive(e, s.time.now) : false,
            pounce: !!e.pounce
          };
        });
        o.stompCount = s._stompCount || 0;
      }
      return o;
    },

    /** 只读设备诊断（真机排查用：分辨率 / 密度 / 相机到底落在哪一档） */
    设备诊断: function () { return densityReport(); },
    deviceDiagnostics: function () { return densityReport(); },

    /** 模拟按键（自动化测试用） */
    press: function (action) {
      var s = state.scene;
      if (!s || !s.ready) return false;
      if (action === 'dodge') return s.tryDodge();
      if (action === 'skill') return s.useSkill();
      if (action === 'guard') { s.touchInput.guardHeld = true; return true; }
      if (action === 'guardOff') { s.touchInput.guardHeld = false; return true; }
      if (action === 'guardState') return { guarding: s.guarding, ready: s.guardReadyAt > 0 }; 
      if (action === 'chain') return s.pickChain(s.time.now);
      if (action === 'crystals') return (s.crystals || []).map(function (c) { return { x: Math.round(c.x), y: Math.round(c.y), taken: c.taken, near: c.near }; });
      if (action === 'pickCrystal') {
        var list = (s.crystals || []).filter(function (c) { return !c.taken; });
        var c0 = list[arguments[1] || 0];
        if (!c0) return false;
        // 放在魂晶上方 70px，让重力把角色落到平台/地面上。
        // 原来的 +26 会把角色塞进平台体内（单向平台可能直接穿下去），测试会偶发读条为 0。
        c0.stillMs = 0; c0.chargeMs = 0;
        s.hero.body.reset(c0.core.x, c0.core.y + 70);
        s.hero.setVelocity(0, 0);
        return true;
      }
      if (action === 'perches') return (s.platformPerches || []).map(function (p) { return { x: Math.round(p.x), y: Math.round(p.y) }; });
      if (action === 'perfect') { s.onPerfectDodge(); return true; }
      if (action === 'attack') { s.tryAttack(); return true; }
      if (action === 'potion') { s.usePotion(); return true; }
      if (action === 'jump') {
        // 轻点：以最小力度起跳
        if (s.hero.body.blocked.down || s.hero.body.touching.down) {
          s.hero.setVelocityY(-CHARGE.minPower);
          s.spark(s.hero.x, s.hero.y - 4, 0xa8e6ff);
        }
        return true;
      }
      if (action === 'charge') {
        // 开始蓄力（需在地面）
        if (s.hero.body.blocked.down || s.hero.body.touching.down) {
          s.isCharging = true; s.chargeStart = s.time.now; s.chargeRatio = 0;
        }
        return true;
      }
      if (action === 'jumpFull') {
        // 以蓄力比例起跳（默认满蓄力）
        var ratio = (s.chargeRatio !== undefined) ? s.chargeRatio : 1;
        s.isCharging = false;
        s.hero.setVelocityY(-(CHARGE.minPower + (CHARGE.maxPower - CHARGE.minPower) * ratio));
        s.spark(s.hero.x, s.hero.y - 4, ratio > 0.75 ? 0xffd76a : 0xa8e6ff);
        return true;
      }
      // 测试辅助：打开地图 / 进入第 idx 个可选房间（默认第一个）
      if (action === 'map') { s.openMap(); return true; }
      if (action === 'mapClose') { s.closeMap(); return true; }
      if (action === 'enterRoom') {
        if (!s.floorMap || !s.floorMap.current) return false;
        var linkIds = s.floorMap.current.links;
        if (!linkIds.length) return false;
        var target = s.floorMap.nodes[linkIds[0]];
        s.openMap();
        s.enterRoom(target);
        return true;
      }
      if (action === 'clear') {
        // 测试辅助：直接清空当前房间的敌人
        // ⚠️ 不能走 damageEnemy：铁壁兵正面免伤会把 999999 也挡掉，测试会"清不干净"。
        s.enemies.forEach(function (e) {
          if (e && e.alive) { e.hp = 0; s.killEnemy(e); }
        });
        return true;
      }
      // ===== 画面内界面（死亡 / 商店 / 确认框）测试辅助 =====
      if (action === 'dive') {
        // 跳劈：滞空时挥砍（需先离地，否则为普通挥砍）
        s.tryAttack();
        return !!s.diving;
      }
      if (action === 'shop') { s.openShop(); return true; }
      if (action === 'shopClose') { s.closeShop(); return true; }
      // ===== 图鉴 / 诅咒 / 环境 测试辅助 =====
      if (action === 'codex') { if (s.codexOpen) s.closeCodex(); else s.openCodex(); return true; }
      if (action === 'codexTab') { s.codexTab = arguments[1] || 'hero'; s.codexPage = 0; s.codexIndex = 0; if (s.codexOpen) s.rebuildCodex(); return true; }
      if (action === 'codexSelect') { s.selectCodexEntry(arguments[1] || 0); return true; }
      if (action === 'codexEntries') return s.codexEntries(s.codexTab).map(function (e) { return { id: e.id, name: e.name, cn: e.cn || '', rows: (e.rows || []).length, note: (e.note || '').slice(0, 30) }; });
      if (action === 'codexClick') {
        var r0 = (s.codexRects || [])[arguments[1] || 0];
        if (!r0) return false;
        return s.handleCodexClick({ x: r0.x + r0.w / 2, y: r0.y + r0.h / 2 });
      }
      if (action === 'setCurses') { return s.setCursesAndEnv(arguments[1] || [], arguments[2] || null); }
      if (action === 'curseState') return {
        curses: (s.curses || []).slice(), env: s.worldEnv ? s.worldEnv.name : null,
        envSummary: s.envSummaryText ? s.envSummaryText() : '',
        envPanelVisible: s.envPanel ? s.envPanel.visible : null,
        envPanelX: s.envPanel ? s.envPanel.x : null, envPanelY: s.envPanel ? s.envPanel.y : null,
        envPanelW: s._envPanelW || null, envPanelH: s._envPanelH || null,
        envPanelPinned: !!(s.envPanel && s.envPanel.parentContainer),
        envName: s.envName ? s.envName.text : null, envValue: s.envValueText ? s.envValueText.text : null,
        cursePanelVisible: s.cursePanel ? s.cursePanel.visible : null,
        cursePanelY: s.cursePanel ? s.cursePanel.y : null,
        cursePanelH: s._cursePanelH || null,
        cursePanelPinned: !!(s.cursePanel && s.cursePanel.parentContainer === s.hud),
        curseLabel: s.curseLabel ? s.curseLabel.text : null,
        curseY: s._curseTop != null ? s._curseTop : null,
        pulseY: s.pulseText ? s.pulseText.y : null,
        roomY: s.roomText ? s.roomText.y : null,
        flashLeftMs: Math.max(0, Math.round((s.envFlashUntil || 0) - s.time.now)),
        curseFlashLeftMs: Math.max(0, Math.round((s.curseFlashUntil || 0) - s.time.now)),
        centerText: s.centerMsg ? s.centerMsg.text : null,
        centerAlpha: s.centerMsg ? Number(s.centerMsg.alpha.toFixed(2)) : null,
        pulseInMs: Math.max(0, Math.round(s.pulseAt - s.time.now)),
        hudVisible: s.cursePanel ? s.cursePanel.visible : null,
        hudText: s.curseText ? s.curseText.text : null
      };
      if (action === 'envRoll') { s.rollRoomEnv(arguments[1] || null); return true; }
      // 左侧 HUD 竖排几何：属性面板 → 英雄技能 → 常驻按钮（验"三层不重叠"用）
      if (action === 'layoutState') {
        var boxOf = function (o) {
          return o ? { x: o.x, y: o.y, w: o.w, h: o.h, top: o.y - o.h / 2, bottom: o.y + o.h / 2, right: o.x + o.w } : null;
        };
        var items = s.statItems || [];
        var btns = (s.hudButtons || []).map(function (b) {
          var g = boxOf(b); g.id = b.label; return g;
        });
        return {
          statFirstY: items[0] ? items[0].text.y : null,
          statLastY: items[items.length - 1] ? items[items.length - 1].text.y : null,
          statBottom: s.hudStatBottom, statRows: s.statPanelMetrics(s.scale.width).rows,
          skill: boxOf(s.skillBtn), buttons: btns, rowBottom: s._hudRowBottom,
          targetPanelY: s.targetPanel ? s.targetPanel.y : null
        };
      }
      if (action === 'pulse') { s.applyPulse(); return true; }
      if (action === 'fury') return s.tryFury();
      if (action === 'furyAdd') { return s.addFury(arguments[1] || 0); }
      if (action === 'furyState') return {
        fury: Math.round(s.fury), max: FURY.max, active: s.furyActive(),
        leftMs: Math.round(s.furyLeft()),
        text: s.furyText ? s.furyText.text : null, hintVisible: s.furyHint ? s.furyHint.visible : null, ringVisible: s.furyRing ? s.furyRing.visible : null
      };
      if (action === 'shopTab') { s.onShopAction('tab' + (s.shopTab + 1)); return true; }
      if (action === 'shopNext') { s.onShopAction('next'); return true; }
      if (action === 'shopBuy') {
        var id = arguments[1];
        if (!id) { var it = (s.shopItemRects || [])[0]; id = it ? it.id : null; }
        if (!id) return false;
        s.buyShopItem(id);
        return true;
      }
      if (action === 'shopClick') {
        // 走真实点击路径（命中测试）
        var r = (s.shopItemRects || [])[arguments[1] || 0];
        if (!r) return false;
        s.handleUiClick({ x: r.x + r.w / 2, y: r.y, id: -1 });
        return true;
      }
      if (action === 'clickHud') {
        var name = arguments[1] || 'shop';
        var btn = (s.hudButtons || []).filter(function (b) { return b.id === name; })[0];
        if (!btn) return false;
        s.handleUiClick({ x: btn.x + btn.w / 2, y: btn.y, id: -2 });
        return true;
      }
      if (action === 'clickDeath') {
        var want = arguments[1];
        var d = (s.panelButtons.death || []).filter(function (b) { return b.action === want; })[0];
        if (!d) return false;
        s.handleUiClick({ x: d.x + d.w / 2, y: d.y, id: -3 });
        return true;
      }
      if (action === 'clickShop') {
        var wantS = arguments[1];
        var sb = (s.panelButtons.shop || []).filter(function (b) { return b.action === wantS; })[0];
        if (!sb) return false;
        s.handleUiClick({ x: sb.x + sb.w / 2, y: sb.y, id: -4 });
        return true;
      }
      if (action === 'clickConfirm') {
        var wantC = arguments[1];
        var c = (s.panelButtons.confirm || []).filter(function (b) { return b.action === wantC; })[0];
        if (!c) return false;
        s.handleUiClick({ x: c.x + c.w / 2, y: c.y, id: -5 });
        return true;
      }
      if (action === 'kill') {
        // 测试辅助：直接击杀主角（触发画面内死亡结算）
        s.damageHero(999999, null, true);
        return true;
      }
      // ===== P1 交接接口（宿主主权 / 决策面板 / 暂停 / 存档）测试辅助 =====
      if (action === 'pause') { return s.openPauseMenu(); }
      if (action === 'pauseClose') { return s.closePauseMenu(); }
      if (action === 'clickPause') {
        var wp = arguments[1];
        var pbtn = (s.panelButtons.pause || []).filter(function (b) { return b.action === wp; })[0];
        if (!pbtn) return false;
        return s.handleUiClick({ x: pbtn.x + pbtn.w / 2, y: pbtn.y, id: -6 });
      }
      if (action === 'choice') { return s.openChoicePanel(arguments[1] || 'reward', arguments[2] || null); }
      if (action === 'choiceClose') { return s.closeChoicePanel(null); }
      if (action === 'choiceCards') return (s.choiceCards || []).map(function (c) { return c && c.id; });
      if (action === 'clickChoice') {
        var cc = (s.panelButtons.choice || [])[arguments[1] || 0];
        if (!cc) return false;
        return s.handleUiClick({ x: cc.x + cc.w / 2, y: cc.y, id: -7 });
      }
      if (action === 'choiceState') return {
        open: !!s.choiceOpen, kind: s.choiceKind || null,
        cards: (s.choiceCards || []).map(function (c) { return c && c.id; }),
        buttons: (s.panelButtons.choice || []).map(function (b) { return b.action; })
      };
      if (action === 'finishGoal') { return s.finishRoomGoal(); }
      if (action === 'checkpoint') return s.checkpointState(arguments[1] || 'manual');
      if (action === 'roomPlan') return s.floorMap ? s.floorMap.nodes.map(function (n) { return n.type; }) : null;
      if (action === 'relics') return API.getRelics();
      if (action === 'pulseState') return {
        interval: s.pulseInterval(), leftMs: Math.max(0, Math.round(s.pulseAt - s.time.now)),
        floorRoomsCleared: s._floorRoomsCleared || 0
      };
      if (action === 'roomAction') return {
        kind: s.roomGoal ? s.roomGoal.kind : null,
        done: s.roomGoal ? !!s.roomGoal.done : null,
        awaiting: s.roomGoal ? !!s.roomGoal.awaiting : null
      };
      if (action === 'hint') { return { text: s.hintText ? s.hintText.text : '' }; }
      return false;
    },

    /* ---- 自定义布局（设置 → 2D 试炼按键自定义）---- */
    enterLayoutEdit: function () {
      var s = state.scene;
      return s ? s.enterLayoutEdit() : false;
    },
    exitLayoutEdit: function (save) {
      var s = state.scene;
      if (s) s.exitLayoutEdit(save);
    },
    isLayoutEditing: function () { return !!(state.scene && state.scene.editMode); },
    /** 列出所有可编辑单元及其当前自定义值（工具条用） */
    getLayoutUnits: function () {
      var s = state.scene;
      if (!s) return [];
      return s.editableUnits().map(function (u) {
        var c = (s.customLayout || {})[u.id] || {};
        return {
          id: u.id, label: u.label, group: u.group,
          dx: c.dx || 0, dy: c.dy || 0,
          s: c.s == null ? 1 : c.s,
          a: c.a == null ? 1 : c.a,
          v: c.v !== false,
          changed: s.isCustomized(u.id),
          sel: s.editSel === u.id
        };
      });
    },
    selectLayoutUnit: function (id) {
      var s = state.scene; if (!s || !s.editMode) return;
      s.editSel = id; s.drawEditOverlay(); s.notifyLayoutBar();
    },
    setLayoutValue: function (id, key, v) {
      var s = state.scene; if (s && s.editMode) s.setLayoutValue(id, key, v);
    },
    resetLayout: function (id) {
      var s = state.scene; if (s) s.resetCustomLayout(id);
    },
    exportLayout: function () { var s = state.scene; return s ? s.exportCustomLayout() : '{}'; },
    importLayout: function (text) { var s = state.scene; return s ? s.importCustomLayout(text) : false; },

    destroy: function () {
      if (state.game) { try { state.game.destroy(true); } catch (e) { /* 忽略 */ } state.game = null; }
      state.scene = null; state.booted = false; state.pendingStart = null;
      console.log('[战斗2D] 引擎已销毁');
    }
  };

loadSettings();

global.战斗2D = API;

global.试炼2D = API;

global.Trial2D = API;

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /**
     * 非战斗房间的目标物被触碰 → 请宿主出面板
     * 引擎**不自己决定**商店卖什么、休整回多少、事件是什么（这些是经典内核的数据），
     * 只把上下文递出去；宿主收到后调 API.openChoicePanel / openShop 等打开画内面板。
     */
  notifyRoomAction: function (kind, goal) {
      var payload = {
        kind: kind,
        floor: this.floor,
        points: Math.round(this.points),
        hp: Math.round(this.hero.hp), maxHp: this.hero.maxHp,
        potions: this.hero.potions,
        room: this.roomNode ? {
          type: this.roomNode.type, col: this.roomNode.col, row: this.roomNode.row,
          name: this.roomNode.name || null, desc: this.roomNode.desc || null,
          payload: (this.roomNode.payload !== undefined) ? this.roomNode.payload : null
        } : null,
        goal: goal ? { kind: goal.kind, x: goal.x, y: goal.y } : null
      };
      // 同 notifyCheckpoint：bridge 与事件二选一。
      // 两个都发的话，接了 bridge 的宿主会把画内面板开两遍（第二次先关再开，白闪一下）。
      if (hasBridge('roomAction')) { callBridge('roomAction', payload); return true; }
      if (this.emitRt('rt:room-action', payload)) return true;
      // 谁都没接：给个可见反馈，别让玩家以为卡住了
      this.showCenter('这里还没有人打理（宿主未接入）', '#ffd76a');
      this.finishRoomGoal();
      return false;
    },
    /** 每间房唯一一次的清房结算；_roomSettled 的唯一写入点 */
  settleRoomClear: function () {
      if (this._roomSettled) return false;
      this._roomSettled = true;
      // 遗物：命运轮盘 —— 每清一个房间抛一次：多半给金币，偶尔咬你一口
      if (this.hasPerk('fateWheel')) {
        if (Math.random() < 0.65) {
          var wheelGold = ri(2, 8);
          this.points += wheelGold;
          this.showFloat(this.hero.x, this.hero.y - 104, '命运轮盘 +' + wheelGold + ' 金币', '#ffd76a', 16);
        } else {
          this.hero.hp = Math.max(1, this.hero.hp - 1);
          this.showFloat(this.hero.x, this.hero.y - 104, '命运轮盘 -1 生命', UI.danger, 16);
        }
      }
      this._floorRoomsCleared = (this._floorRoomsCleared || 0) + 1;
      this.pulseAt = this.time.now + this.pulseInterval();
      var snap = this.checkpointState('room-cleared');
      snap.roomsClearedThisFloor = this._floorRoomsCleared;
      snap.pulseInterval = this.pulseInterval();
      this.emitRt('rt:room-cleared', snap);
      this.notifyCheckpoint('room-cleared');
      return true;
    },
    /** 宿主处理完奖励 / 遗物 / 裂隙 / 结局后回话，引擎才继续过门 */
  ackRoomCleared: function () {
      if (!TOGGLES.settleAtDoor || !this._awaitClearAck) return false;
      this._awaitClearAck = false;
      this._awaitClearAckUntil = 0;
      this.nextFloor();
      return true;
    },
    // ============================================================
    //  宿主主权接口（P1 交接层）
    //  ============================================================

    /** 发一个宿主事件（宿主没监听也无害） */
  emitRt: function (name, payload) {
      if (!this.game || !this.game.events || typeof this.game.events.emit !== 'function') return false;
      try { this.game.events.emit(name, payload || {}); return true; } catch (e) { return false; }
    },
    /* ---------- 中途存档 ---------- */

    /**
     * 中途存档快照：层 / 房间 / 生命 / 金币 / 诅咒 / 遗物 / 时间
     * 引擎自身**不落盘**（实时局是帧级数据，写进存档只会互相打架），
     * 交宿主写进存档 —— 否则刷新或崩溃会整层进度丢失（风险 R8）。
     */
  checkpointState: function (reason) {
      var h = this.hero, room = this.roomNode;
      return {
        reason: reason || 'room',
        floor: this.floor,
        points: Math.round(this.points),
        hp: Math.round(h.hp), maxHp: h.maxHp, shield: Math.round(h.shield),
        potions: h.potions, stamina: Math.round(h.stamina),
        kills: this.kills || 0, roomsCleared: this.roomsCleared || 0,
        roomType: room ? room.type : null,
        room: room ? { type: room.type, col: room.col, row: room.row, visited: !!room.visited } : null,
        // 本房间挂的机制：不带的话，中途存档再进会把这间房变回普通房（和「这个房间重来」的表述不一致）
        mechanic: this._roomMechanic || null,
        curses: (this.curses || []).slice(),
        env: this.worldEnv ? this.worldEnv.name : null,
        // 2.9.2 §3：守点（守住核心）的结算倍率 / 失守标记。
        // 金币基准公式在宿主里，引擎只把"这一房该乘多少"带过去 ——
        // 否则引擎与宿主各发一份，金币会翻倍。
        goldMul: (this._roomGoldMul == null ? 1 : this._roomGoldMul),
        holdFailed: !!this._roomHoldFailed,
        core: this.holdZone ? {
          hp: Math.round(this.holdZone.coreHp), max: this.holdZone.coreMax,
          ratio: Math.round(this.coreRatio() * 100) / 100,
          outcome: this.holdZone.outcome || null
        } : null,
        relics: (HOST.relics || []).map(function (r) { return (typeof r === 'string') ? r : (r && r.id); }),
        elapsed: this.runStartedAt ? Math.round(this.time.now - this.runStartedAt) : 0
      };
    },
    /**
     * 把快照交给宿主落盘
     * ⚠️ bridge 与事件**二选一**：两个都发会让"既接 bridge 又监听事件"的宿主收到两次
     *    （实测表现为同一处存档连写两遍）。
     */
  notifyCheckpoint: function (reason) {
      var snap = this.checkpointState(reason);
      if (hasBridge('checkpoint')) { callBridge('checkpoint', snap); return true; }
      return this.emitRt('rt:checkpoint', snap);
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.桥 = {
    hasBridge: hasBridge,
    callBridge: callBridge,
    API: API,
    方法集: 方法集
  };
  for (var __k in P["桥"]) {
    if (Object.prototype.hasOwnProperty.call(P["桥"], __k)) P._符号表[__k] = P["桥"][__k];
  }
  P._模块.push("桥");
  P._接线.push(function (表) {
    BattleScene = 表.BattleScene;
    CHAIN = 表.CHAIN;
    CHARGE = 表.CHARGE;
    CRYSTAL = 表.CRYSTAL;
    DIVE = 表.DIVE;
    DODGE = 表.DODGE;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    HOST = 表.HOST;
    LINK = 表.LINK;
    MECHANIC = 表.MECHANIC;
    MECH_DIFF = 表.MECH_DIFF;
    RANGED_ATTACK = 表.RANGED_ATTACK;
    SKELETON = 表.SKELETON;
    STAMINA = 表.STAMINA;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    TOWER = 表.TOWER;
    UI = 表.UI;
    bindRenderHealth = 表.bindRenderHealth;
    clamp = 表.clamp;
    codexTerrainEntries = 表.codexTerrainEntries;
    createGame = 表.createGame;
    densityReport = 表.densityReport;
    detectQuality = 表.detectQuality;
    deviceDpr = 表.deviceDpr;
    ensureSceneBooted = 表.ensureSceneBooted;
    fixCanvasSize = 表.fixCanvasSize;
    flatSkeletonLayout = 表.flatSkeletonLayout;
    installDensity = 表.installDensity;
    installFontDefault = 表.installFontDefault;
    installGestureGuard = 表.installGestureGuard;
    isAppleTouch = 表.isAppleTouch;
    isStandalone = 表.isStandalone;
    loadSettings = 表.loadSettings;
    preseedDensity = 表.preseedDensity;
    probeWebGL = 表.probeWebGL;
    realDeviceDpr = 表.realDeviceDpr;
    renderDpr = 表.renderDpr;
    ri = 表.ri;
    saveSettings = 表.saveSettings;
    scheduleBootGuard = 表.scheduleBootGuard;
    setBgmScene = 表.setBgmScene;
    state = 表.state;
  });

  /* ============================================================
     装配：两阶段接线 + 把 16 个方法集挂回 BattleScene.prototype
     ------------------------------------------------------------
     为什么必须在这里做：方法体的第一行就可能用到别的块的顶层符号
     （state / TEX / clamp …），而 class 已经先于本文件定义完了。
     所以顺序是：全部块导出 → 汇总符号表 → 填外部符号 → 装配 prototype。
     ============================================================ */
  // 再跑一遍全部接线闭包：这一遍修的是"后向依赖"（引擎壳 的方法要用后面块里的东西）
  for (var i = 0; i < P._接线.length; i++) P._接线[i](P._符号表);
  P._已链接 = true;

  var 场景类 = P.引擎壳.BattleScene;
  P._模块.forEach(function (k) {
    var blk = P[k];
    if (blk && blk.方法集) Object.assign(场景类.prototype, blk.方法集);
  });
  P._已装载 = true;

  // ── 表现层入口：形状从这里起固定，3.2 加 3D 只往这里多一项，调用方不改 ──
  ns.表现 = ns.表现 || {};
  ns.表现['2D'] = P;

})(window.深渊, window.深渊.表现2D);
