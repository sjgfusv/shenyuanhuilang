// 模块：表现2D/设置与布局   职责：引擎设置 / HUD 密度 / 面板与按钮拖动布局 / LayoutBar
// 依赖：HUD     暴露：深渊.表现2D.设置与布局
// 事件：订阅 — 发布 布局变更

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var HUD_BTN_LABELS, applyTextDensity, clamp, deviceDpr, state;
  P._外部["设置与布局"] = ["HUD_BTN_LABELS","applyTextDensity","clamp","deviceDpr","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    HUD_BTN_LABELS = 表.HUD_BTN_LABELS;
    applyTextDensity = 表.applyTextDensity;
    clamp = 表.clamp;
    deviceDpr = 表.deviceDpr;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

var STORAGE_KEY = 'abyss312_trial2d_settings';

var LAYOUT_KEY = 'abyss312_trial2d_layout';

  /** 奖励 / 遗物品质配色（沿用引擎既有语义色，不引入新色） */
var QUALITY_STYLE = {
    common:    { name: '普通', tint: 0x9aa0b0, color: '#c8cede' },
    rare:      { name: '稀有', tint: 0x4a8ad0, color: '#7ab8ff' },
    legendary: { name: '传说', tint: 0xd4a02a, color: '#ffd76a' }
  };

var TOGGLES = {
    oneWay: true, tricolor: true, channel: true, stomp: true,
    // 3.0.2：雾带画法。'gradient' = 渐变带 + 软斑（默认），'rect' = 3.0.1 之前的硬边矩形
    fogStyle: 'gradient',
    // 3.0.2：数值变化滚动字幕。'on' = 右上角滚动（电脑/平板），'off' = 回到中间横幅
    gainFeed: 'on',
    // 2.9.4：进圈才启动守点袭击。默认所有房间都过门结算；
    // 守点房是唯一例外（开门即结算、选完奖励直接开地图，门仍保留为兜底）。
    // settleAtDoor=false 可让全部房间都退回"开门即结算"。
    holdGate: true, settleAtDoor: true,
    // 3.1 · A6：房间背景总开关。'off' = 底图与剪影都不画（回退用，一行切回）
    roomBg: 'on',
    // 3.1 · B1/B2：拖动视角总开关（'off' 连"点屏幕普攻"一起恢复）与小地图开关
    dragView: 'on', minimap: 'on'
  };

  // ============================================================
  //  设置（存档集成）
  // ============================================================
function defaultSettings() {
    // hudDensity 必须在这里有默认值：loadSettings 只从 defaultSettings 的**键**
    // 上回填（见下面的 for-in），缺键的项无论存了多少次都读不回来 ——
    // 第一版漏了它，结果设置里切「极简」存进了 localStorage，
    // 引擎侧却永远解析成 undefined，画面上什么都不会变。
    // 3.1 · D7：房间小地图（设置界面「画面」列的开关，默认开）。
    // 键必须在这里有默认值 —— loadSettings 只从 defaultSettings 的**键**上回填。
    return { enabled: true, quality: 'auto', particles: true, screenShake2D: true, floatText: true,
             hudDensity: 'auto', minimap: true };
  }

function loadSettings() {
    var s = defaultSettings();
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        for (var k in s) if (p[k] !== undefined) s[k] = p[k];
      }
    } catch (e) { /* 忽略 */ }
    state.settings = s;
    state.enabled = s.enabled !== false;
    // 3.1：小地图开关与存档同源 —— 读档时直接同步，不要等设置面板再下发一次
    TOGGLES.minimap = (s.minimap === false) ? 'off' : 'on';
    return s;
  }

function saveSettings(patch) {
    var s = state.settings || loadSettings();
    if (patch) for (var k in patch) if (patch[k] !== undefined) s[k] = patch[k];
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) { /* 忽略 */ }
    state.enabled = s.enabled !== false;
    return s;
  }

  /**
   * 被自定义布局缩放的文字 → 按目标尺寸重新栅格化
   * ------------------------------------------------------------
   * 用户反馈："自定义按键缩放：放大和缩小文字都会不清晰。"
   *
   * 原因：Phaser 的 Text 是**预渲染纹理** —— `setScale(s)` 只是把那固定分辨率的一张图
   * 拉大/压小，放得越大越糊（布局编辑器允许放到 250%）。
   * 修法：在**缩放变化时**同步提高 `resolution`，让文字按目标尺寸重新渲染一次。
   *   · 放大 → resolution 跟着上去，边缘重新变锐利；
   *   · 缩小 → 保持 ≥1（纹理缩小本身是清晰的；非整数缩放的线性过滤属于渲染层固有限制，
   *     那部分无法靠分辨率解决）；
   *   · 只在缩放**真的变了**时重建纹理（setResolution 会重新栅格化，不便宜），
   *     并且把值量化到 0.25 一档，避免同一尺寸反复重建。
   * `setResolution` 不改变显示尺寸（Phaser 会同步调整纹理与 size），所以
   * 依赖坐标的布局代码不受影响。
   */
function sharpenScaledText(o, s) {
    if (!o || o.type !== 'Text' || typeof o.setResolution !== 'function') return;
    // 基准密度用**引擎的有效密度**（而不是裸的 devicePixelRatio）：
    // 文字最终是被投影放大 deviceDpr 倍画到屏幕上的，两个数必须是同一个口径。
    var res = Math.max(1, Math.min(4, s * deviceDpr()));
    res = Math.round(res * 4) / 4;
    if (o._layoutRes === res) return;
    o._layoutRes = res;
    o._textRes = res;          // 与 applyTextDensity 共用同一个"已设过"标记
    try { o.setResolution(res); } catch (e) { /* 忽略 */ }
  }

  /**
   * 整个显示对象树都按缩放重设文字分辨率（3.0.2 补）
   * ------------------------------------------------------------
   * 玩家反馈（截图）：「暴伤 170 → 175」在自定义布局里放大后发虚。
   * 原因：这一层的缩放是对**单元顶层对象**调 setScale(s)。如果那个对象是
   * Container（属性面板 / 环境面板 / 数值字幕 ……），里面的 Text 只是被外层
   * 矩阵放大 —— 它们自己的纹理还是按 100% 栅格化的那张，放大就是把小图拉大。
   * 所以必须递归下去，让每个 Text 各自按目标尺寸重设 resolution。
   *
   * 只在缩放真的变了时调用（setResolution 会重新栅格化，不便宜）。
   * maxDepth 兜住意外的自引用，正常层级只有 2~3 层。
   */
function sharpenScaledTexts(o, s, depth) {
    if (!o) return;
    sharpenScaledText(o, s);
    var d = depth || 0;
    if (d >= 6) return;
    var list = o.list;
    if (list && list.length) {
      for (var i = 0; i < list.length; i++) sharpenScaledTexts(list[i], s, d + 1);
    }
  }

var LayoutBar = {
    scene: null,
    bound: false,
    ioMode: null,      // 'export' | 'import'：导入导出面板当前模式

    el: function (id) { return document.getElementById(id); },

    open: function (scene) {
      this.scene = scene;
      var bar = this.el('trial2dLayoutBar');
      if (!bar) return;
      if (!this.bound) { this.bind(); this.bound = true; }
      bar.classList.remove('hidden');
      this.buildList();
      this.sync(scene);
    },

    close: function () {
      this.scene = null;
      this.hideIO();
      var bar = this.el('trial2dLayoutBar');
      if (bar) bar.classList.add('hidden');
    },

    /** 单元列表（横向滚动的胶囊）：比在画面上点更准，小元素也不怕点不到 */
    buildList: function () {
      var list = this.el('trial2dLbList');
      if (!list) return;
      var units = (global.战斗2D && global.战斗2D.getLayoutUnits) ? global.战斗2D.getLayoutUnits() : [];
      list.innerHTML = '';
      units.forEach(function (u) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 't2d-lb-chip';
        b.textContent = u.label;
        b.setAttribute('data-unit', u.id);
        b.addEventListener('click', function () {
          if (global.战斗2D && global.战斗2D.selectLayoutUnit) global.战斗2D.selectLayoutUnit(u.id);
        });
        list.appendChild(b);
      });
    },

    selUnit: function () {
      var units = (global.战斗2D && global.战斗2D.getLayoutUnits) ? global.战斗2D.getLayoutUnits() : [];
      for (var i = 0; i < units.length; i++) if (units[i].sel) return units[i];
      return null;
    },

    sync: function (scene) {
      if (scene) this.scene = scene;
      if (!this.scene) return;
      var units = (global.战斗2D && global.战斗2D.getLayoutUnits) ? global.战斗2D.getLayoutUnits() : [];
      var sel = this.selUnit();

      var nameEl = this.el('trial2dLbName');
      if (nameEl) {
        nameEl.textContent = sel
          ? (sel.label + (sel.changed ? ' · 已改' : '') + (sel.v === false ? ' · 已隐藏' : ''))
          : '点选面板或按钮';
      }

      var s = sel ? sel.s : 1, a = sel ? sel.a : 1;
      var sr = this.el('trial2dLbScale'), sv = this.el('trial2dLbScaleVal');
      var ar = this.el('trial2dLbAlpha'), av = this.el('trial2dLbAlphaVal');
      var vb = this.el('trial2dLbVisible');
      if (sr) { sr.value = Math.round(s * 100); sr.disabled = !sel; }
      if (sv) sv.textContent = Math.round(s * 100) + '%';
      if (ar) { ar.value = Math.round(a * 100); ar.disabled = !sel; }
      if (av) av.textContent = Math.round(a * 100) + '%';
      if (vb) { vb.checked = sel ? sel.v : true; vb.disabled = !sel; }

      var byId = {};
      units.forEach(function (u) { byId[u.id] = u; });
      document.querySelectorAll('#trial2dLbList .t2d-lb-chip').forEach(function (c) {
        var u = byId[c.getAttribute('data-unit')];
        c.classList.toggle('sel', !!(u && u.sel));
        c.classList.toggle('changed', !!(u && u.changed));
        c.classList.toggle('off', !!(u && u.v === false));
      });
    },

    /* ============================================================
       导入 / 导出
       ------------------------------------------------------------
       刻意不用 window.prompt：系统对话框会把页面顶出全屏，而 2D 试炼的横屏
       锁定是绑在全屏上的 —— 一弹 prompt，屏幕就转回竖屏而且再也回不来
       （方向锁随全屏一起失效）。另外 prompt 里看不了带缩进换行的长 JSON，
       手机上也几乎没法长按选中复制。
       ============================================================ */
    showIO: function (mode, text) {
      var self = this;
      var panel = this.el('trial2dIoPanel');
      var ta = this.el('trial2dIoText');
      // HTML 没跟着更新（或浏览器还在用旧缓存）时退回提示框：难看，但功能不能丢
      if (!panel || !ta) {
        if (mode === 'export') {
          window.prompt('布局 JSON（可复制备份）：', text || '');
        } else {
          var t = window.prompt('粘贴布局 JSON：');
          if (t && global.战斗2D) {
            this.toast(global.战斗2D.importLayout(t) ? '导入成功' : '格式不对，已忽略');
          }
        }
        return;
      }

      var isExport = (mode !== 'import');
      this.ioMode = isExport ? 'export' : 'import';

      var title = this.el('trial2dIoTitle'), hint = this.el('trial2dIoHint');
      if (title) title.textContent = isExport ? '导出布局' : '导入布局';
      if (hint) {
        hint.textContent = isExport
          ? '复制后存到别处，换机时再导入'
          : '粘贴之前导出的 JSON，会覆盖当前布局';
      }

      ta.value = text || '';
      ta.readOnly = isExport;   // 导出只读：手抖改了它就不再是原布局了

      var show = function (id, on) {
        var e = self.el(id);
        if (e) e.classList.toggle('hidden', !on);
      };
      show('trial2dIoCopy', isExport);
      show('trial2dIoPaste', !isExport);
      show('trial2dIoOk', !isExport);

      panel.classList.remove('hidden');
      if (!isExport) { try { ta.focus(); } catch (e) { /* 忽略 */ } }
    },

    hideIO: function () {
      var panel = this.el('trial2dIoPanel');
      if (panel) panel.classList.add('hidden');
      this.ioMode = null;
    },

    /** 剪贴板 API 不可用（局域网 http 不是安全上下文）时的退路：全选，让玩家长按复制 */
    selectIO: function () {
      var ta = this.el('trial2dIoText');
      if (!ta) return;
      try { ta.focus(); ta.select(); } catch (e) { /* 忽略 */ }
      this.toast('已全选，长按复制');
    },

    bind: function () {
      var self = this;
      function on(id, ev, fn) { var e = self.el(id); if (e) e.addEventListener(ev, fn); }
      function withSel(fn) {
        return function () { var u = self.selUnit(); if (u && global.战斗2D) fn(u, this); };
      }

      on('trial2dLbScale', 'input', withSel(function (u, el) {
        global.战斗2D.setLayoutValue(u.id, 's', el.value / 100);
      }));
      on('trial2dLbAlpha', 'input', withSel(function (u, el) {
        global.战斗2D.setLayoutValue(u.id, 'a', el.value / 100);
      }));
      on('trial2dLbVisible', 'change', withSel(function (u, el) {
        global.战斗2D.setLayoutValue(u.id, 'v', el.checked);
      }));
      on('trial2dLbSnap', 'change', function () {
        if (self.scene) self.scene.editSnap = this.checked;
      });
      on('trial2dLbResetItem', 'click', withSel(function (u) {
        global.战斗2D.resetLayout(u.id);
      }));
      on('trial2dLbResetAll', 'click', function () {
        if (global.战斗2D) global.战斗2D.resetLayout(null);
        self.toast('已恢复默认布局');
      });
      on('trial2dLbDone', 'click', function () {
        if (global.战斗2D) global.战斗2D.exitLayoutEdit(true);
      });
      on('trial2dLbExport', 'click', function () {
        var json = global.战斗2D ? global.战斗2D.exportLayout() : '{}';
        self.showIO('export', json);
      });
      on('trial2dLbImport', 'click', function () {
        self.showIO('import', '');
      });
      on('trial2dIoCopy', 'click', function () {
        var ta = self.el('trial2dIoText');
        if (!ta) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(ta.value).then(
            function () { self.toast('已复制到剪贴板'); self.hideIO(); },
            function () { self.selectIO(); });
        } else {
          self.selectIO();
        }
      });
      on('trial2dIoPaste', 'click', function () {
        var ta = self.el('trial2dIoText');
        if (!ta) return;
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(
            function (t) { ta.value = t || ''; },
            function () { try { ta.focus(); } catch (e) { /* 忽略 */ } });
        } else {
          try { ta.focus(); } catch (e) { /* 忽略 */ }
        }
      });
      on('trial2dIoOk', 'click', function () {
        var ta = self.el('trial2dIoText');
        var ok = !!(ta && global.战斗2D && global.战斗2D.importLayout(ta.value));
        self.hideIO();
        self.toast(ok ? '导入成功' : '格式不对，已忽略');
      });
      on('trial2dIoClose', 'click', function () { self.hideIO(); });
    },

    toast: function (msg) {
      var el = this.el('trial2dLbToast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this._t);
      this._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
    }
  };

global.战斗2DLayoutBar = LayoutBar;

global.Trial2DLayoutBar = LayoutBar;

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /**
     * 盯住设置面板的开关：面板关掉后恢复战斗。
     * 用 MutationObserver 而不是定时轮询 —— 面板可能被好几种方式关掉
     * （关闭按钮 / 点遮罩 / Esc / 从里面点「打开编辑器」时它自己隐藏）。
     * 编辑模式那边自己管 running，这里只管解冻。
     */
  watchSettingsClosed: function () {
      var self = this;
      var modal = document.getElementById('settingsModal');
      if (!modal || typeof MutationObserver === 'undefined') { this.thawForDom(); return; }
      if (this._settingsObs) { this._settingsObs.disconnect(); this._settingsObs = null; }
      var prev = modal.classList.contains('hidden');
      this._settingsObs = new MutationObserver(function () {
        var now = modal.classList.contains('hidden');
        if (now && !prev) {
          self._settingsObs.disconnect();
          self._settingsObs = null;
          self.thawForDom();
        }
        prev = now;
      });
      this._settingsObs.observe(modal, { attributes: true, attributeFilter: ['class'] });
    },
    /**
     * 应用 HUD 密度（v2.8.1）
     * ------------------------------------------------------------
     * 三档 + 自动：
     *   auto    按屏幕自动（默认）—— 宽屏给完整信息，窄屏自动收
     *   full    完整：属性面板 + 遗物条都常驻
     *   compact 精简：收起属性面板，但保留遗物条
     *   minimal 极简：只留生命 / 体力 / 狂怒三条，其余信息全部进详情卡片
     *
     * 存在的理由：用户的两条诉求是矛盾的 ——「要看到更多信息」与
     * 「不要让按钮和信息铺满屏幕」。这不是一道能替所有人拍板的题：
     * 大屏玩家想看全，小屏玩家想干净。做成可选之后，两边都不必被牺牲。
     */
  applyHudDensity: function () {
      var d = (state.settings && state.settings.hudDensity) || this.hudDensity || 'auto';
      if (d === this.hudDensity) return false;
      this.hudDensity = d;
      this.refreshRelicStrip();
      this.layoutStatPanel();
      this.layoutHudButtons(this.scale.width);
      return true;
    },
    /**
     * 触摸控件布局
     * ------------------------------------------------------------
     * 手机横屏的空间比桌面紧张得多：6.7 寸手机的横屏 CSS 视口只有约 800×360，
     * 而右手要在里面放下攻击 / 跳跃 / 闪避 / 技能 / 防御 / 药水 / 狂怒七个键。
     * 旧版沿「右下角向外辐射」摆，七个键挤进 228×163 的一小块里：最小键直径
     * 只有 42px（低于 44px 的触摸下限），判定圈更互相重叠 25px —— 手指按在
     * 「蓄力跳」上会触发「攻击」。
     *
     * 改成「两行网格 + 半径驱动间距」：
     *   · 下排三个主键（闪避 / 跳跃 / 攻击）最大，落在拇指最顺手的右下角
     *   · 上排四个次键（药水 / 防御 / 技能 / 狂怒）略小，排成一横排
     *   · 间距全部由「实际半径 + 净空」现算，所以任何屏幕上都不会挤到一起，
     *     也不会因为屏幕比例变化而算错
     *   · 半径有绝对下限（直径 46px），小屏上按键不会缩到点不中
     *   · 整块压在屏幕右侧，把中央视野还给战斗
     * 竖屏沿用同一套规则，只是列数从 4 收到 2、行数从 2 放到 4。
     */
  layoutTouchControls: function (W, H) {
      if (!this.touchUI) return;

      // 半径下限 23 → 直径 46px：比这个更小手指按不准
      function rad(base, k) { return Math.max(23, Math.round(base * k)); }

      var m, gap, jr, jx, jy, zoneLeft, zoneTop;

      if (W < H * 0.85) {
        // ---------- 竖屏：摇杆独占左下，动作键收进右侧两列四行 ----------
        var kp = clamp(W / 420, 0.72, 1);
        m = Math.max(10, Math.round(14 * kp));
        gap = Math.max(8, Math.round(12 * kp));

        var pA = rad(52, kp);              // 主键
        var pB = rad(31, kp);              // 次键
        var colB = W - m - pA;             // 贴右手拇指的一列
        var colA = colB - (pA + pA + gap);
        var r1 = H - m - pA;
        var r2 = r1 - (pA + pB + gap);
        var r3 = r2 - (pB + pB + gap);
        var r4 = r3 - (pB + pB + gap);

        this.placeTouchBtn(this.btnJump, this.btnJumpLabel, colB, r1, pA, 17 * kp);
        this.placeTouchBtn(this.btnAttack, this.btnAttackLabel, colA, r1, pA, 17 * kp);
        this.placeTouchBtn(this.btnDodge, this.btnDodgeLabel, colB, r2, pB, 14 * kp);
        this.placeTouchBtn(this.btnSkill, this.btnSkillLabel, colA, r2, pB, 14 * kp);
        this.placeTouchBtn(this.btnPotion, this.btnPotionLabel, colB, r3, pB, 14 * kp);
        this.placeTouchBtn(this.btnGuard, this.btnGuardLabel, colA, r3, pB, 14 * kp);
        this.placeTouchBtn(this.btnFury, this.btnFuryLabel, colB, r4, pB, 14 * kp);

        jr = rad(60, kp);
        jx = m + jr;
        jy = H - m - jr;
        zoneLeft = colA - pA;
        zoneTop = r4 - pB;
      } else {
        // ---------- 横屏（手机横屏 / 平板 / 桌面）：两行网格 ----------
        var kk = clamp(Math.min(W / 800, H / 360), 0.9, 1.25);
        m = Math.max(10, Math.round(14 * kk));
        gap = Math.max(8, Math.round(10 * kk));

        var rA = rad(32, kk);              // 主键
        var rB = rad(25, kk);              // 次键
        var dB = rA + rA + gap;            // 主键 ↔ 主键
        var dS = rB + rB + gap;            // 次键 ↔ 次键
        var dM = rA + rB + gap;            // 上下两行之间

        var col3 = W - m - rA;
        var col2 = col3 - dB;
        var col1 = col2 - dB;
        var col0 = col1 - dS;
        var rowA = H - m - rA;
        var rowB = rowA - dM;

        // 下排：攻击占最右下的拇指位，跳跃与闪避在其左
        this.placeTouchBtn(this.btnDodge, this.btnDodgeLabel, col1, rowA, rA, 15 * kk);
        this.placeTouchBtn(this.btnJump, this.btnJumpLabel, col2, rowA, rA, 15 * kk);
        this.placeTouchBtn(this.btnAttack, this.btnAttackLabel, col3, rowA, rA, 15 * kk);
        // 上排：低频 / 条件键，排成一横排
        this.placeTouchBtn(this.btnPotion, this.btnPotionLabel, col0, rowB, rB, 13 * kk);
        this.placeTouchBtn(this.btnGuard, this.btnGuardLabel, col1, rowB, rB, 13 * kk);
        this.placeTouchBtn(this.btnSkill, this.btnSkillLabel, col2, rowB, rB, 13 * kk);
        this.placeTouchBtn(this.btnFury, this.btnFuryLabel, col3, rowB, rB, 13 * kk);

        jr = rad(48, kk);
        jx = m + jr;
        jy = H - m - jr;
        zoneLeft = col0 - rB;
        zoneTop = rowB - rB;
      }

      this.joyBase.setRadius(jr).setPosition(jx, jy);
      this.joyKnob.setRadius(Math.round(jr * 0.45)).setPosition(jx, jy);
      this.joyLabel.setFontSize(Math.max(13, Math.round(jr * 0.34))).setPosition(jx, jy);

      // 供 onResize 摆底部文字：记下摇杆半径与按键区左上角，好把文字放进两者之间的空档
      this._joyR = jr;
      this._touchZone = { left: zoneLeft, top: zoneTop, joyRight: jx + jr, joyTop: jy - jr };
    },
    /** 摆放一个圆形触摸键（圆本体 + 居中标签） */
  placeTouchBtn: function (circle, label, x, y, r, fontPx) {
      if (circle) circle.setRadius(r).setPosition(x, y);
      if (label) label.setFontSize(Math.max(11, Math.round(fontPx))).setPosition(x, y);
    },
    /** 读取玩家保存的布局；返回 { 单元id: {dx,dy,s,a,v} } */
  loadCustomLayout: function () {
      if (this.customLayout) return this.customLayout;
      var items = {};
      try {
        var raw = localStorage.getItem(LAYOUT_KEY);
        var d = raw ? JSON.parse(raw) : null;
        if (d && d.items && typeof d.items === 'object') items = d.items;
      } catch (e) { /* 读坏了就按默认布局走 */ }
      this.customLayout = items;
      return items;
    },
  saveCustomLayout: function () {
      try {
        localStorage.setItem(LAYOUT_KEY, JSON.stringify({ v: 1, items: this.customLayout || {} }));
      } catch (e) { /* 隐私模式写不进去，本次会话内仍然生效 */ }
    },
    /**
     * 去抖保存
     * ------------------------------------------------------------
     * 缩放 / 透明度滑杆拖一次会甩出几十个 input 事件，原来每个都同步
     * JSON.stringify + localStorage.setItem —— 那是**同步磁盘 I/O**，会把主线程
     * 堵住，手机上滑起来就是一顿一顿的。积到停手之后再落盘一次即可；
     * 退出编辑时还会立刻补一次（见 exitLayoutEdit），不会丢。
     */
  saveCustomLayoutSoon: function () {
      var self = this;
      if (this._saveTimer) clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(function () {
        self._saveTimer = null;
        self.saveCustomLayout();
      }, 250);
    },
    /** 取（必要时建）某一项的配置 */
  layoutEntry: function (id, create) {
      var L = this.loadCustomLayout();
      if (!L[id] && create) L[id] = { dx: 0, dy: 0, s: 1, a: 1, v: true };
      return L[id];
    },
    /** 该项是否被玩家改过 */
  isCustomized: function (id) {
      var c = (this.customLayout || {})[id];
      if (!c) return false;
      return !!(c.dx || c.dy || (c.s != null && c.s !== 1) ||
                (c.a != null && c.a !== 1) || c.v === false);
    },
    /**
     * 可编辑单元表
     * ------------------------------------------------------------
     * 每个单元 = 「一组一起移动、一起缩放的对象」。三类部件互不重叠，
     * 避免同一个对象被平移两次：
     *   meters → 走 placeMeter（血条的子对象由它统一重新定位）
     *   btns   → 数据按钮，改 x/y 后重绘
     *   objs   → 普通显示对象，直接平移 x/y
     * style 是「缩放 / 透明度 / 隐藏」的作用对象（含上面那些子对象）。
     * apply 用于位置由别处变量决定的特殊情况：生命数值这类文本每次
     * refreshHud 都会用 meterTextX 重新摆位，直接挪文本会被下一次刷新弹回去，
     * 所以必须改源头。
     */
  editableUnits: function () {
      var self = this;
      var U = [];
      function unit(id, label, group, o) {
        o.id = id; o.label = label; o.group = group;
        o.objs = o.objs || []; o.meters = o.meters || []; o.btns = o.btns || [];
        if (!o.style) {
          o.style = o.objs.slice();
          // 血条类单元：meter 的填充 / 拖影 / 底槽也要能缩放，否则「生命条」
          // 只有旁边的数字在缩，条本身纹丝不动。
          // 它们的纹理宽度就是条宽（placeMeter 用 setDisplaySize(w,h) 后 scale 恰为 1），
          // 所以直接 setScale 就是等比缩小；paintMeter 只动裁剪（纹理坐标），不受影响。
          // 唯独 glow 用固定尺寸纹理、scale 不等于 1，再叠一层会把它算成一个小点，必须排除。
          o.meters.forEach(function (m) {
            if (!m) return;
            ['track', 'trailImg', 'fill'].forEach(function (k) { if (m[k]) o.style.push(m[k]); });
          });
        }
        o.anchor = function () {
          if (o.anchorMeter) return { x: o.anchorMeter.x, y: o.anchorMeter.y };
          if (o.anchorBtn) return { x: o.anchorBtn.x, y: o.anchorBtn.y };
          if (o.anchorObj) return { x: o.anchorObj.x, y: o.anchorObj.y };
          return { x: 0, y: 0 };
        };
        U.push(o);
      }

      // ---------- 触摸按钮 ----------
      unit('t.joy', '摇杆', '按钮', { objs: [this.joyBase, this.joyKnob, this.joyLabel], anchorObj: this.joyBase });
      unit('t.jump', '蓄力跳', '按钮', { objs: [this.btnJump, this.btnJumpLabel], anchorObj: this.btnJump });
      unit('t.attack', '攻击', '按钮', { objs: [this.btnAttack, this.btnAttackLabel], anchorObj: this.btnAttack });
      unit('t.dodge', '闪避', '按钮', { objs: [this.btnDodge, this.btnDodgeLabel], anchorObj: this.btnDodge });
      unit('t.potion', '药水键', '按钮', { objs: [this.btnPotion, this.btnPotionLabel], anchorObj: this.btnPotion });
      unit('t.guard', '防御', '按钮', { objs: [this.btnGuard, this.btnGuardLabel], anchorObj: this.btnGuard });
      unit('t.skill', '技能键', '按钮', { objs: [this.btnSkill, this.btnSkillLabel], anchorObj: this.btnSkill });
      unit('t.fury', '狂怒', '按钮', { objs: [this.btnFury, this.btnFuryLabel], anchorObj: this.btnFury });

      // ---------- 左上：主角状态 ----------
      unit('h.name', '主角名', '信息面板', { objs: [this.nameText], anchorObj: this.nameText });
      unit('h.hp', '生命条', '信息面板', {
        meters: [this.heroMeter, this.shieldMeter],
        objs: [this.hpText, this.shieldText],
        anchorMeter: this.heroMeter,
        apply: function (dx, dy) {
          // ⚠️ 横向**不能**再叠加 dx（第 10 条）
          // ------------------------------------------------------------
          // 这几个数值的实际 x 由 meterTextX() 现算（= 条的右边缘 + gap），
          // 而条本身已经跟着 ddx 移动过了 —— 这里再给 gap 加一次，数字就会
          // 比条多走一倍距离，"文字不贴着条"就是这么来的。
          // 纵向没有现算逻辑（y 是布局时算好的），仍然要跟着 dy 走。
          if (self._hpTextY != null) self._hpTextY += dy;
        }
      });
      unit('h.stam', '体力条', '信息面板', {
        meters: [this.staminaMeter], objs: [this.staminaText, this.staminaTip],
        anchorMeter: this.staminaMeter,
        apply: function (dx, dy) {
          if (self._stamTextY != null) self._stamTextY += dy;   // 横向同上：由 meterTextX 现算
        }
      });
      unit('h.fury', '狂怒条', '信息面板', {
        meters: [this.furyMeter], objs: [this.furyText, this.furyHint],
        anchorMeter: this.furyMeter,
        apply: function (dx, dy) {
          // 狂怒数值与生命 / 体力**同一口径**：x 由 meterTextX 现算，只跟纵向
          if (self.furyTextPos) self.furyTextPos.y += dy;
          // 满怒提示「按 R · 狂怒爆发」是绝对坐标（贴在条左端下方），横向仍要跟
          if (self.furyHintPos) { self.furyHintPos.x += dx; self.furyHintPos.y += dy; }
        }
      });
      // 属性面板 / 环境面板 / 诅咒面板 / 目标面板都是 Container：
      // 内部子对象按局部坐标排，整体挪容器即可，不会干扰内部布局
      unit('h.stats', '属性面板', '信息面板', { objs: [this.statPanel], anchorObj: this.statPanel });
      unit('h.skillChip', '技能胶囊', '信息面板', { btns: [this.skillBtn], anchorBtn: this.skillBtn });
      // 功能按钮行：一颗按钮一个单元（原来整行是一个单元，只能一起挪，
      // 玩家没法只把「退出试炼」挪开、也没法只把某一颗缩小）
      (this.hudButtons || []).forEach(function (b) {
        if (!b) return;
        unit('h.fn.' + b.id, HUD_BTN_LABELS[b.id] || b.id, '功能按钮',
          { btns: [b], anchorBtn: b });
      });
      unit('h.potion', '药水数量', '信息面板', { objs: [this.potionText], anchorObj: this.potionText });

      // ---------- 右上：试炼信息（一行一个单元）----------
      unit('h.info.floor', '层数', '信息面板', { objs: [this.floorText], anchorObj: this.floorText });
      unit('h.info.point', '金币', '信息面板', { objs: [this.pointText], anchorObj: this.pointText });
      unit('h.info.enemy', '敌人数', '信息面板', { objs: [this.enemyCountText], anchorObj: this.enemyCountText });
      if (this.roomText) {
        unit('h.info.room', '房间 · 已探索', '信息面板', { objs: [this.roomText], anchorObj: this.roomText });
      }
      unit('h.env', '环境面板', '信息面板', { objs: [this.envPanel], anchorObj: this.envPanel });
      unit('h.curse', '诅咒面板', '信息面板', { objs: [this.cursePanel], anchorObj: this.cursePanel });
      unit('h.pulse', '脉冲倒计时', '信息面板', { objs: [this.pulseText], anchorObj: this.pulseText });
      // 数值滚动字幕（3.0.2）：四行装在 gainFeedBox 里，整组拖动 / 缩放 / 隐藏。
      // 位置由 layoutGainFeed 算基准、applyCustomLayout 叠偏移 —— 所以 updateGainFeed
      // 只改子对象的局部 y，绝不碰容器坐标（否则拖完下一帧就弹回去）。
      // ⚠️ 只在字幕真的启用时注册：手机横屏本来就不画它（§1.8），
      //    留一个拖不动的空单元只会让编辑器看起来坏了。
      if (this.gainFeedBox && this.gainFeedEnabled()) {
        unit('h.feed', '数值字幕', '信息面板', {
          objs: [this.gainFeedBox], anchorObj: this.gainFeedBox
        });
      }

      // ---------- 战斗相关 ----------
      unit('h.target', '目标敌人面板', '战斗', { objs: [this.targetPanel], anchorObj: this.targetPanel });
      unit('h.boss', '层主血条', '战斗', {
        meters: [this.bossMeter], objs: [this.bossName, this.bossText], anchorMeter: this.bossMeter,
        apply: function (dx, dy) {
          self.bossName.setPosition(self.bossName.x + dx, self.bossName.y + dy);
          if (self.bossText) self.bossText.setPosition(self.bossText.x + dx, self.bossText.y + dy);
        }
      });
      unit('h.hint', '操作提示', '战斗', { objs: [this.hintText], anchorObj: this.hintText });
      unit('h.combo', '连击数', '战斗', { objs: [this.comboText], anchorObj: this.comboText });
      // 3.1 · B2 / D7：小地图进"自定义布局"（可挪 / 缩放 / 透明度 / 隐藏）。
      // 位置叠在外层容器（wrap），缩放与透明度只作用于内层（art）——
      // 外层还要承担拖动时的淡入淡出，两者必须分开。
      // 缩放只改显示大小，不改"世界 → 小地图"的映射比例（映射在 minimapMap 里算）。
      if (this.minimapWrap) {
        unit('h.minimap', '小地图', '信息面板', {
          objs: [this.minimapWrap], style: [this.minimapArt], anchorObj: this.minimapWrap
        });
      }

      return U.filter(function (u) {
        return u.anchorObj || u.anchorMeter || u.anchorBtn ||
               u.objs.length || u.meters.length || u.btns.length;
      });
    },
    /**
     * 把玩家的自定义叠到当前布局上。
     * 必须在所有布局函数之后调用（onResize / relayoutForEdit / beginRun）。
     */
  applyCustomLayout: function () {
      var L = this.loadCustomLayout();
      var W = this.scale.width, H = this.scale.height;
      if (W < 40 || H < 40) return;
      var self = this;
      this.editableUnits().forEach(function (u) {
        var c = L[u.id];
        var s = (c && c.s != null) ? c.s : 1;
        var a = (c && c.a != null) ? c.a : 1;
        var hide = !!(c && c.v === false);
        var dx = c ? (c.dx || 0) * W : 0;
        var dy = c ? (c.dy || 0) * H : 0;

        // 只在「偏移量本身变了」的时候才搬一次，而且搬的是**差量**。
        // 原来直接在当前坐标上累加：这个方法每被调用一次，整个单元就往自定义方向
        // 再走一截 —— 玩家什么都不做，狂怒条和旁边的数字也会一直往右飘。
        if (!self._appliedOffset) self._appliedOffset = {};
        var prevOff = self._appliedOffset[u.id] || { dx: 0, dy: 0 };
        var ddx = dx - prevOff.dx, ddy = dy - prevOff.dy;
        if (ddx || ddy) {
          u.meters.forEach(function (m) { if (m && m.fill) self.placeMeter(m, m.x + ddx, m.y + ddy, m.w); });
          u.btns.forEach(function (b) { if (!b) return; b.x += ddx; b.y += ddy; self.paintButton(b); });
          u.objs.forEach(function (o) { if (o) { o.x += ddx; o.y += ddy; } });
          if (u.apply) u.apply(ddx, ddy);
        }
        self._appliedOffset[u.id] = { dx: dx, dy: dy };
        // 取消隐藏时要把可见性还原回来 —— 但只还原「我们自己隐藏过的」，
        // 免得盖掉技能未解锁 / 狂怒未满这类游戏逻辑
        var wasHidden = !!(self._hiddenUnits && self._hiddenUnits[u.id]);
        // 记录上一次真正写进样式层的值。
        // 原来只在「值为非默认」时才写，于是把缩放从 40% 拖回 100% 毫无反应 ——
        // 滑块在动、画面不动，玩家只会以为编辑器坏了。改成跟上一帧的值比：
        // 只要变了就写，包括「写回默认」。
        if (!self._appliedStyle) self._appliedStyle = {};
        var prev = self._appliedStyle[u.id] || { s: 1, a: 1, hide: false };
        if (s !== prev.s || a !== prev.a || hide !== prev.hide || wasHidden) {
          u.style.forEach(function (o) {
            if (!o || !o.setScale) return;
            if (s !== prev.s) {
              o.setScale(s);
              // 3.0.2：容器（属性面板 / 环境面板 / 数值字幕 ……）里的 Text 只是被
              // 外层矩阵放大，纹理分辨率不会自己变 —— 必须递归进容器逐个重设，
              // 否则"放大 150%"看起来就是一张被拉大的小图（玩家截图反馈）
              sharpenScaledTexts(o, s);
            }
            if (a !== prev.a) o.setAlpha(a);
            if (hide) o.setVisible(false);
            else if (prev.hide || wasHidden) o.setVisible(true);
          });
          // 按钮类单元：缩放 / 透明 / 显隐走 applyButtonStyle（见那里的说明），
          // 不能用 setScale —— 底板画在 Graphics 的绝对坐标上。
          u.btns.forEach(function (b) {
            if (!b) return;
            self.applyButtonStyle(b, s, a, hide);
            // applyButtonStyle 是**按 slotCenter 绝对定位**的，会把按钮摆回基准位置，
            // 连玩家拖出来的偏移一起抹掉 —— 表现就是「摆好的按钮一改缩放就跳回原位」。
            // 上面位置分支已经算好本轮该有的总偏移，这里补回去。
            var off = self._appliedOffset[u.id];
            if (off && (off.dx || off.dy)) {
              b.x += off.dx; b.y += off.dy;
              self.paintButton(b);
            }
          });
          self._appliedStyle[u.id] = { s: s, a: a, hide: hide };
        }
        if (hide) {
          if (!self._hiddenUnits) self._hiddenUnits = {};
          if (!self._hiddenStyles) self._hiddenStyles = {};
          self._hiddenUnits[u.id] = true;
          // 记下这批对象：有些单元（目标敌人面板 / 层主血条 / 环境面板 / 连击数）
          // 的战斗逻辑每帧都在 setVisible(true)，玩家在编辑器里关掉它们一进战斗就被顶回来。
          // 每帧末尾由 enforceHiddenUnits() 按这份清单把它们按回去。
          // 按钮类的部件（底板 Graphics / 文字 / 图标）不在 style 里，单独补上。
          var parts = u.style.slice();
          u.btns.forEach(function (b) {
            if (!b) return;
            if (b.gfx) parts.push(b.gfx);
            if (b.text) parts.push(b.text);
            if (b.icon) parts.push(b.icon);
          });
          self._hiddenStyles[u.id] = parts;
        } else if (self._hiddenUnits) {
          delete self._hiddenUnits[u.id];
          if (self._hiddenStyles) delete self._hiddenStyles[u.id];
        }
      });
    },
    /**
     * 落实「玩家在编辑器里关掉的那些单元」
     * ------------------------------------------------------------
     * 挂在场景的 postupdate 上：这是 update() 所有 return 之后的最后一站，
     * 渲染又排在它后面，所以不必去每个 setVisible(true) 处插判断也不会漏，
     * 更不会出现「先显示一帧再被按回去」的闪烁。
     */
  enforceHiddenUnits: function () {
      var S = this._hiddenStyles;
      if (!S) return;
      for (var id in S) {
        var arr = S[id];
        if (!arr) continue;
        for (var i = 0; i < arr.length; i++) {
          var o = arr[i];
          if (o && o.setVisible && o.visible !== false) o.setVisible(false);
        }
      }
    },
    /** 重算基准布局并重新叠加自定义（编辑时拖动一下就调一次） */
  relayoutForEdit: function () {
      var W = this.scale.width, H = this.scale.height;
      if (W < 40 || H < 40) return;
      // 与 onResize 里保持一致：先把固定坐标的文本摆回基准
      this.nameText.setPosition(24, 12);
      this.floorText.setPosition(W - 24, 18);
      this.pointText.setPosition(W - 24, 42);
      this.enemyCountText.setPosition(W - 24, 64);
      if (this.roomText) this.roomText.setPosition(W - 24, 86);
      this.comboText.setPosition(W / 2, 44);
      this.centerMsg.setPosition(W / 2, H * 0.4);

      this.layoutTouchControls(W, H);
      var tz = this._touchZone;
      if (this.isTouch && tz) {
        this.potionText.setPosition(24, Math.max(96, Math.round(tz.joyTop) - 26));
      } else {
        this.potionText.setPosition(24, H - 48);
      }
      if (this.isTouch && H < 460 && tz) {
        this.hintText.setPosition(Math.round((tz.joyRight + tz.left) / 2), H - 22);
      } else {
        this.hintText.setPosition(W / 2, H - 22);
      }
      this.layoutStatPanel(W);
      this.layoutHudButtons(W);
      this.layoutEnvHud(W);
      // 基准刚重算过，作废「已应用偏移」记录（见 applyCustomLayout）
      this._appliedOffset = {};
      this.layoutGainFeed();             // 3.0.2：字幕基准 + 自定义偏移（要在清记录之后）
      this.layoutMinimap(W, H);          // 3.1：小地图基准（同上，必须在清记录之后）
      this._invalidateEditCache();       // 基准变了，外框缓存跟着作废
      this.applyCustomLayout();
    },
  enterLayoutEdit: function () {
      if (this.editMode) return true;
      if (!this.ready) return false;
      this.loadCustomLayout();
      this.editMode = true;
      this.editSel = null;
      this.editDrag = null;
      this._invalidateEditCache();       // 单元表 / 外框缓存按本次编辑重建
      this._editWasRunning = this.running;
      this.running = false;              // 冻住战斗
      this.clearStaleInput();
      if (!this.editGfx) this.editGfx = this.add.graphics().setDepth(9000).setScrollFactor(0);
      this.editGfx.setVisible(true);
      this.fillGainFeedPreview();        // 3.0.2：空字幕没有包围盒，先填四行示例才能拖
      // 3.1 · B2：小地图也进编辑器 —— 它平时只在拖动时出现，进编辑必须强制亮出来
      if (this.minimapWrap && typeof this.showMinimap === 'function') this.showMinimap(true, true);
      this.drawEditOverlay();
      if (window.Trial2DLayoutBar) window.Trial2DLayoutBar.open(this);
      return true;
    },
  exitLayoutEdit: function (save) {
      if (!this.editMode) return;
      this.editMode = false;
      this.editDrag = null;
      // 去抖保存还挂着的话立刻补上：不然「拖完滑杆马上点完成」会丢掉最后一次
      if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
      if (this._lbSyncTimer) { clearTimeout(this._lbSyncTimer); this._lbSyncTimer = null; }
      if (this.editGfx) this.editGfx.setVisible(false).clear();
      this.running = !!this._editWasRunning && !this._finished;
      if (save !== false) this.saveCustomLayout();
      if (window.Trial2DLayoutBar) window.Trial2DLayoutBar.close();
      this.clearGainFeedPreview();       // 3.0.2：示例文案只在编辑时存在
      if (this.minimapWrap && typeof this.hideMinimap === 'function') this.hideMinimap(0);
      this.relayoutForEdit();
    },
    /** 单元当前的外框（拾取与画框共用） */
  unitBounds: function (u) {
      // 不依赖 getBounds() 返回值的类型：Phaser 各显示对象的 getBounds 实现不一，
      // 有的返回的对象没有 clone()。手动求并集最稳。
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, any = false;
      function add(b) {
        if (!b || !(b.width > 0) || !(b.height > 0)) return;
        any = true;
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.width > maxX) maxX = b.x + b.width;
        if (b.y + b.height > maxY) maxY = b.y + b.height;
      }
      u.objs.forEach(function (o) { if (o && o.getBounds) { try { add(o.getBounds()); } catch (e) {} } });
      u.meters.forEach(function (m) { if (m && m.track) { try { add(m.track.getBounds()); } catch (e) {} } });
      u.btns.forEach(function (b) { if (b) add({ x: b.x, y: b.y - b.h / 2, width: b.w, height: b.h }); });
      if (!any) return null;
      return new Phaser.Geom.Rectangle(minX, minY, maxX - minX, maxY - minY);
    },
    /** 命中测试：后声明的优先（多为更靠上的小元素），避免大面板吃掉小按钮 */
  unitAt: function (px, py) {
      var U = this._editUnits();
      var B = this._editBounds;
      for (var i = U.length - 1; i >= 0; i--) {
        var r = (B && B[U[i].id]) || this.unitBounds(U[i]);
        if (r && Phaser.Geom.Rectangle.Contains(r, px, py)) return U[i];
      }
      return null;
    },
    /** 编辑期间复用的单元表：拖动时每帧都要按 id 找单元，不必每次重建 */
  _editUnits: function () {
      if (!this._editUnitsCache) this._editUnitsCache = this.editableUnits();
      return this._editUnitsCache;
    },
  _findEditUnit: function (id) {
      var U = this._editUnits();
      for (var i = 0; i < U.length; i++) if (U[i].id === id) return U[i];
      return null;
    },
    /** 基准布局变了（重排 / 转屏）：单元表与外框缓存都必须重建 */
  _invalidateEditCache: function () {
      this._editUnitsCache = null;
      this._editBounds = null;
      this._editBoundsDirty = true;
    },
    /** 把某个单元的显示对象整体搬 ddx/ddy，并同步「已应用偏移」记录 */
  _shiftUnit: function (id, ddx, ddy) {
      if (!ddx && !ddy) return false;
      var u = this._findEditUnit(id);
      if (!u) return false;
      var self = this;
      u.meters.forEach(function (m) { if (m && m.fill) self.placeMeter(m, m.x + ddx, m.y + ddy, m.w); });
      u.btns.forEach(function (b) { if (!b) return; b.x += ddx; b.y += ddy; self.paintButton(b); });
      u.objs.forEach(function (o) { if (o) { o.x += ddx; o.y += ddy; } });
      if (u.apply) u.apply(ddx, ddy);
      if (!this._appliedOffset) this._appliedOffset = {};
      var p = this._appliedOffset[id];
      if (!p) p = this._appliedOffset[id] = { dx: 0, dy: 0 };
      p.dx += ddx; p.dy += ddy;
      return true;
    },
    /** 偏移记录与显示对象一起走（拖动、松手吸附补零头都走这里） */
  _moveUnitBy: function (id, ddx, ddy) {
      var W = this.scale.width, H = this.scale.height;
      if (W < 40 || H < 40 || (!ddx && !ddy)) return false;
      var c = this.layoutEntry(id, true);
      c.dx = (c.dx || 0) + ddx / W;
      c.dy = (c.dy || 0) + ddy / H;
      return this._shiftUnit(id, ddx, ddy);
    },
    /** 只重算一个单元的外框再整体重画（其余用缓存） */
  _redrawUnitFrame: function (id) {
      if (!this._editBounds) { this.drawEditOverlay(); return; }
      var u = this._findEditUnit(id);
      if (!u) return;
      this._editBounds[id] = this.unitBounds(u);
      this.drawEditOverlay();
    },
  layoutEditDown: function (px, py) {
      var u = this.unitAt(px, py);
      this.editSel = u ? u.id : null;
      this.editDrag = u ? { id: u.id, lastX: px, lastY: py, moved: false } : null;
      this.drawEditOverlay();
      this.notifyLayoutBar();
      return !!u;
    },
  layoutEditMove: function (px, py) {
      if (!this.editDrag) return false;
      var dx = px - this.editDrag.lastX, dy = py - this.editDrag.lastY;
      if (!dx && !dy) return false;
      this.editDrag.lastX = px; this.editDrag.lastY = py;
      this.editDrag.moved = true;
      // 拖动过程**不吸附**：4px 步进会让位移一格一格地跳，手感就是「涩、不跟手」。
      // 吸附改到松手时补一次（见 layoutEditUp），既跟手又能对齐。
      this._moveUnitBy(this.editDrag.id, dx, dy);
      this._redrawUnitFrame(this.editDrag.id);
      return true;
    },
  layoutEditUp: function () {
      if (!this.editDrag) return false;
      var d = this.editDrag;
      this.editDrag = null;
      if (!d.moved) return false;
      var W = this.scale.width, H = this.scale.height;
      // 松手吸附到 4px 网格：手指拖动本来就有几像素误差，不吸附容易摆歪
      if (this.editSnap !== false && W >= 40 && H >= 40) {
        var c = this.layoutEntry(d.id, false);
        if (c) {
          var sx = Math.round(c.dx * W / 4) * 4 / W;
          var sy = Math.round(c.dy * H / 4) * 4 / H;
          var ex = (sx - c.dx) * W, ey = (sy - c.dy) * H;
          if (ex || ey) {
            c.dx = sx; c.dy = sy;
            this._shiftUnit(d.id, ex, ey);
            this._redrawUnitFrame(d.id);
          }
        }
      }
      this.saveCustomLayout();
      // DOM 侧拖动期间一律不动，松手同步一次就够：chip 的「已改 / 选中」标记
      // 拖动过程中本来也不看，而每帧改 31 个 chip 的 class 会引来样式重算
      this.notifyLayoutBar();
      return true;
    },
    /** 工具条改值（缩放 / 透明度 / 显隐） */
  setLayoutValue: function (id, key, v) {
      var c = this.layoutEntry(id, true);
      c[key] = v;
      this.relayoutForEdit();
      this.drawEditOverlay();
      this.saveCustomLayoutSoon();
      this.syncLayoutBarSoon();
    },
    /** 重置：给 id 就重置那一项，不给就全部 */
  resetCustomLayout: function (id) {
      var self = this;
      var ids = id ? [id] : Object.keys(this.loadCustomLayout());
      if (id) {
        delete this.loadCustomLayout()[id];
      } else {
        this.customLayout = {};
      }
      this.relayoutForEdit();
      // relayoutForEdit 里的 applyCustomLayout 现在会跟上一帧的记录比对，「改回默认」
      // 也能写回去了；这里再显式推一次是为了立刻生效，不依赖下一帧。
      var byId = {};
      this.editableUnits().forEach(function (u) { byId[u.id] = u; });
      ids.forEach(function (x) {
        var u = byId[x];
        if (!u) return;
        var wasHidden = !!(self._hiddenUnits && self._hiddenUnits[x]);
        u.style.forEach(function (o) {
          if (!o || !o.setScale) return;
          o.setScale(1);
          o.setAlpha(1);
          // 缩放回 100%：把分辨率的修正也退回去（否则文字还按放大时的
          // 高分辨率纹理画，白占显存；容器里的 Text 同样要递归）
          sharpenScaledTexts(o, 1);
          if (wasHidden) o.setVisible(true);
        });
        // ⚠️ 血条的子对象宽高是靠 setDisplaySize（本质就是 scaleX/scaleY）摆出来的，
        //    上面那句 setScale(1) 会把它们放大回**纹理**宽度：252 → 256（纹理按 8 对齐），
        //    于是点一下「重置」，条就粗了 4px、旁边的数值也跟着右移 4px。
        //    这里按逻辑宽高重新摆一次，把几何还回去。
        u.meters.forEach(function (m) {
          if (!m) return;
          if (m.track) m.track.setDisplaySize(m.w, m.trackH);
          if (m.fill) m.fill.setDisplaySize(m.w, m.fillH);
          if (m.trailImg) m.trailImg.setDisplaySize(m.w, m.fillH);
        });
        // 按钮类单元：样式走 applyButtonStyle（尺寸在数据上，不在 scale 上）
        u.btns.forEach(function (b) { if (b) self.applyButtonStyle(b, 1, 1, false); });
        if (self._hiddenUnits) delete self._hiddenUnits[x];
        if (self._hiddenStyles) delete self._hiddenStyles[x];
        if (self._appliedStyle) delete self._appliedStyle[x];
      });
      this.drawEditOverlay();
      this.saveCustomLayout();
      this.notifyLayoutBar();
    },
    /** 导出当前布局（方便备份 / 换机） */
  exportCustomLayout: function () {
      return JSON.stringify({ v: 1, items: this.loadCustomLayout() }, null, 2);
    },
    /** 导入布局；非法内容一律拒绝，不落盘 */
  importCustomLayout: function (text) {
      try {
        var d = JSON.parse(text);
        if (!d || typeof d !== 'object' || !d.items || typeof d.items !== 'object') return false;
        var clean = {};
        Object.keys(d.items).forEach(function (k) {
          var v = d.items[k];
          if (!v || typeof v !== 'object') return;
          clean[k] = {
            dx: Number(v.dx) || 0, dy: Number(v.dy) || 0,
            s: v.s == null ? 1 : Math.max(0.2, Math.min(2.5, Number(v.s) || 1)),
            a: v.a == null ? 1 : Math.max(0.1, Math.min(1, Number(v.a) || 1)),
            v: v.v !== false
          };
        });
        this.customLayout = clean;
        this.relayoutForEdit();
        this.drawEditOverlay();
        this.saveCustomLayout();
        this.notifyLayoutBar();
        return true;
      } catch (e) { return false; }
    },
  drawEditOverlay: function () {
      var g = this.editGfx;
      if (!g || !this.editMode) return;
      var self = this;
      var U = this._editUnits();
      // 包围盒缓存：unitBounds 要对每个显示对象调 getBounds（Container 还要遍历
      // 子节点），是这里最贵的一步。编辑期间基准不变、框也就不会变，没必要每帧
      // 把这 30 多个单元重算一遍 —— 只有被拖动的那一个由 _redrawUnitFrame 更新。
      if (!this._editBounds || this._editBoundsDirty) {
        this._editBounds = {};
        U.forEach(function (u) { self._editBounds[u.id] = self.unitBounds(u); });
        this._editBoundsDirty = false;
      }
      g.clear();
      U.forEach(function (u) {
        var r = self._editBounds[u.id];
        if (!r) return;
        var sel = (u.id === self.editSel);
        var on = self.isCustomized(u.id);
        g.lineStyle(sel ? 2 : 1, sel ? 0x73f0b4 : (on ? 0xffd76a : 0xffffff), sel ? 1 : (on ? 0.62 : 0.26));
        if (sel) { g.fillStyle(0x73f0b4, 0.1); g.fillRect(r.x - 2, r.y - 2, r.width + 4, r.height + 4); }
        g.strokeRect(r.x - 2, r.y - 2, r.width + 4, r.height + 4);
      });
    },
  notifyLayoutBar: function () {
      if (window.Trial2DLayoutBar) window.Trial2DLayoutBar.sync(this);
    },
    /**
     * DOM 同步去抖到「一帧最多一次」
     * ------------------------------------------------------------
     * 滑杆拖一下会甩出几十个 input 事件，每个都同步一遍工具条（31 个 chip 的
     * class 开关 + 一串文本）纯属白做 —— chip 上的「已改 / 选中」标记本来也
     * 不需要比一帧更频繁。用 setTimeout(0) 而不是 rAF：页面被切到后台时 rAF
     * 会停，挂着的标记就再也清不掉，同步会永久卡死。
     */
  syncLayoutBarSoon: function () {
      var self = this;
      if (this._lbSyncTimer) return;
      this._lbSyncTimer = setTimeout(function () {
        self._lbSyncTimer = null;
        if (self.editMode) self.notifyLayoutBar();
      }, 0);
    },
    // ---------- 主循环 ----------
    /**
     * WebGL 上下文被系统回收后恢复时的补丁
     * Phaser 自己会重传纹理（textureManager.restoreContext），这里只把
     * 尺寸与布局补一遍 —— iOS 从后台回来时可视区基本都变了。
     */
    /**
     * 密度变化后重建"按密度生成一次"的资产
     * ------------------------------------------------------------
     * 只有两类：血条纹理（名字里带密度，自然换新的）、文字分辨率。
     * 图标纹理**不重建**（理由见 iconTextureReady）。
     * ⚠️ 不在这里调 onResize：它可能重建整个关卡，而密度变化和尺寸变化不是一回事。
     */
  refreshDensityAssets: function () {
      state._dprDirty = false;
      applyTextDensity(this.children.list);
      // 血条：宽度没变也要重算纹理，所以先把 m.px 清掉
      var self = this;
      ['heroMeter', 'shieldMeter', 'staminaMeter', 'furyMeter', 'bossMeter', 'targetMeter']
        .forEach(function (k) {
          var m = self[k];
          if (!m || !m.fill) return;
          m.px = 0;
          try { self.placeMeter(m, m.x, m.y, m.wLogical || m.w); } catch (e3) { /* 单条失败不影响其它 */ }
        });
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.设置与布局 = {
    STORAGE_KEY: STORAGE_KEY,
    LAYOUT_KEY: LAYOUT_KEY,
    QUALITY_STYLE: QUALITY_STYLE,
    TOGGLES: TOGGLES,
    defaultSettings: defaultSettings,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    sharpenScaledText: sharpenScaledText,
    sharpenScaledTexts: sharpenScaledTexts,
    LayoutBar: LayoutBar,
    方法集: 方法集
  };
  for (var __k in P["设置与布局"]) {
    if (Object.prototype.hasOwnProperty.call(P["设置与布局"], __k)) P._符号表[__k] = P["设置与布局"][__k];
  }
  P._模块.push("设置与布局");
  P._接线.push(function (表) {
    HUD_BTN_LABELS = 表.HUD_BTN_LABELS;
    applyTextDensity = 表.applyTextDensity;
    clamp = 表.clamp;
    deviceDpr = 表.deviceDpr;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
