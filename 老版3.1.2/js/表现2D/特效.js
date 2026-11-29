// 模块：表现2D/特效   职责：火花 / 弧光 / 命中反馈 / 飘字 / 横幅 / 雾
// 依赖：无     暴露：深渊.表现2D.特效
// 事件：订阅 — 发布 无

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var ENV_THEMES, TEX, TOGGLES, UI, clamp, makeFogBandTexture,
      qp, rnd, state;
  P._外部["特效"] = ["ENV_THEMES","TEX","TOGGLES","UI","clamp","makeFogBandTexture","qp","rnd","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    ENV_THEMES = 表.ENV_THEMES;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    clamp = 表.clamp;
    makeFogBandTexture = 表.makeFogBandTexture;
    qp = 表.qp;
    rnd = 表.rnd;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

var GAINFEED = {
    maxLines: 4,        // 4 行（作者指定）
    lineH: 17,          // 行高：12px 字号 + 5px 间隙
    life: 2500,         // 单条总时长（淡入 0.5 + 停留 1.5 + 淡出 0.5）
    minLife: 1200,      // 密集时压到的最短存在时间
    fade: 500           // 淡入 / 淡出各占的时间
  };

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /**
     * 建雾层（3.0.2）
     * ------------------------------------------------------------
     * 两种画法由 TOGGLES.fogStyle 决定：
     *   'gradient'（默认）= 8×256 竖直渐变带 + ≤3 个软斑，上边缘自动消失
     *   'rect'            = 3.0.1 之前的硬边矩形（回退用，一行切回）
     * 位置与滚动方式全部交给 syncBackdropScroll()，这里只管"建出来"。
     */
  buildFog: function () {
      var W = this.scale.width, H = this.scale.height;
      var env = this.env || ENV_THEMES.normal;
      if (TOGGLES.fogStyle === 'rect') {
        this.fog = this.add.rectangle(W / 2, H + 60, W * 3, 300, env.fog, env.fogAlpha);
        return;
      }
      makeFogBandTexture(this);
      this.fog = this.add.image(W / 2, H + 60, TEX.fogBand);
      this.fog.setDisplaySize(W * 3, 300);
      // 纹理本身是白色渐变，颜色靠 tint：四个难度共用一张图
      this.fog.setTint(env.fog);
      this.fog.setAlpha(env.fogAlpha);
      // 软斑：给"雾在动"的观感。画质档关粒子时不建（手机上省一次 overdraw）。
      var wantBlobs = qp().particles && !(state.settings && state.settings.particles === false);
      if (wantBlobs) {
        this.fogBlobs = [];
        for (var i = 0; i < 3; i++) {
          var b = this.add.image(0, 0, TEX.fog);
          b.setTint(env.fog);
          b.setScale(rnd(7, 11));
          b._phase = rnd(0, 6.28);
          b._speed = rnd(0.0011, 0.0026);
          b._amp = rnd(0.18, 0.34);
          b._lift = rnd(-24, 42);
          this.fogBlobs.push(b);
        }
      }
    },
    /** 软斑缓慢横移（每帧调一次；没有软斑时零成本） */
  updateFogBlobs: function (now) {
      var list = this.fogBlobs;
      if (!list || !list.length) return;
      var W = this.scale.width;
      var baseY = this.fog ? this.fog.y : 0;
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        var t = now * b._speed + b._phase;
        b.x = W / 2 + Math.sin(t) * W * b._amp;
        b.y = baseY - 40 + b._lift + Math.sin(t * 1.7) * 14;
      }
    },
    /** 闪避残影：复用主角当前帧，短时淡出（对象数量与生命周期都受控） */
  spawnAfterimage: function (h) {
      var img = this.add.image(h.x, h.y, h.texture.key, h.frame.name)
        .setOrigin(0.5, 1).setDepth(9).setFlipX(h.flipX).setAlpha(0.32).setTint(0x7fd8ff);
      this.tweens.add({ targets: img, alpha: 0, duration: 240, onComplete: function () { img.destroy(); } });
    },
    /** 脚下地裂：几道从落点散开的裂纹，自己淡出。跳劈落地与敌人被砸进地里都用它 */
  groundCrack: function (x, y, life) {
      var g = this.add.graphics().setDepth(3);
      g.lineStyle(2, 0x1d140d, 0.85);
      for (var i = 0; i < 6; i++) {
        var dir = (i % 2 === 0) ? 1 : -1;
        var spread = 0.22 + 0.34 * Math.floor(i / 2);
        var len = rnd(16, 36);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + dir * Math.cos(spread) * len, y + Math.sin(spread) * rnd(3, 8));
        g.strokePath();
      }
      this.tweens.add({
        targets: g, alpha: 0, duration: Math.max(200, life || 420),
        onComplete: function () { g.destroy(); }
      });
      return g;
    },
  showFloat: function (x, y, text, color, size) {
      if (state.settings && state.settings.floatText === false) return;
      var t = this.floatPool.pop();
      if (!t) {
        t = this.add.text(0, 0, '', {
          fontSize: '17px', color: '#ffffff', fontStyle: 'bold',
          stroke: '#000000', strokeThickness: 3
        }).setOrigin(0.5).setDepth(60);
      }
      t.setVisible(true);
      t.setText(text);
      t.setColor(color || '#ffffff');
      t.setFontSize(size || 17);
      t.setPosition(x, y);
      t.setAlpha(1);
      t._life = 750;
      this.floats.push(t);
    },
    /** 飘字逐帧更新：复用对象，长时间战斗不产生垃圾 */
  updateFloats: function (dt) {
      var arr = this.floats;
      for (var i = arr.length - 1; i >= 0; i--) {
        var t = arr[i];
        t._life -= dt;
        t.y -= 0.075 * dt;
        t.setAlpha(clamp(t._life / 750, 0, 1));
        if (t._life <= 0) {
          t.setVisible(false);
          arr.splice(i, 1);
          if (this.floatPool.length < 60) this.floatPool.push(t);
          else t.destroy();
        }
      }
    },
    /** 火花发射器池：3 个轮转复用，不再每次命中都创建/销毁发射器 */
  getSparkEmitter: function () {
      if (!qp().particles || (state.settings && state.settings.particles === false)) return null;
      if (!this._sparkEmitters) {
        this._sparkEmitters = [];
        try {
          for (var i = 0; i < 3; i++) {
            // 3.1 · A4：命中火花池用**新拆出来**的那张（火星发射器仍用 TEX.spark）
            var em = this.add.particles(0, 0, TEX.sparkHit, {
              speed: { min: 70, max: 220 }, lifespan: 380, quantity: qp().count,
              scale: { start: 0.9, end: 0 }, blendMode: 'ADD', emitting: false
            });
            em.setDepth(50);
            em._texKey = TEX.sparkHit;   // 3.1 · A4：验收要读"命中火花池用的是哪张"
            this._sparkEmitters.push(em);
          }
        } catch (e) { this._sparkEmitters = []; }
      }
      if (!this._sparkEmitters.length) return null;
      this._sparkIdx = (this._sparkIdx || 0) + 1;
      return this._sparkEmitters[this._sparkIdx % this._sparkEmitters.length];
    },
  spark: function (x, y, color) {
      var em = this.getSparkEmitter();
      if (!em) return;
      try {
        if (typeof em.setParticleTint === 'function') em.setParticleTint(color);
        em.setPosition(x, y);
        em.explode(qp().count);
      } catch (e) { /* 忽略 */ }
    },
  showCenter: function (text, color) {
      // 长提示自动缩字号：脉冲横幅可能一口气列出四五条结算，30px 会在窄屏上横穿整屏
      var n = String(text || '').length;
      var size = n > 26 ? 20 : (n > 18 ? 24 : (n > 12 ? 27 : 30));
      this.centerMsg.setFontSize(size);
      this.centerMsg.setText(text).setColor(color || '#ffd76a').setAlpha(1).setScale(0.85);
      this.tweens.add({ targets: this.centerMsg, scale: 1, duration: 220, ease: 'Back.easeOut' });
      this.tweens.add({ targets: this.centerMsg, alpha: 0, delay: 1100, duration: 500 });
    },
    /** 该不该用滚动字幕（作者：只做电脑与平板，手机那一块已经挤满） */
  gainFeedEnabled: function () {
      if (TOGGLES.gainFeed === 'off') return false;
      // 手机横屏 = 触摸设备且高度 < 460。平板横屏通常 ≥ 560，不受影响。
      if (this.isTouch && this.scale.height < 460) return false;
      return !!(this._gainFeedLines && this._gainFeedLines.length);
    },
    /** 字幕第一条的 y：腐化脉冲那一行下面 6px（脉冲隐藏时高度仍在，不能靠 visible 判断） */
  gainFeedBaseY: function () {
      var p = this.pulseText;
      if (!p) return Math.round(this.hudSafeTop() + 40);
      return Math.round(p.y + (p.height || 14) + 6);
    },
    /**
     * 字幕的基准位置 + 玩家自定义偏移（3.0.2 自定义布局）
     * ------------------------------------------------------------
     * 为什么这里**自己就把偏移叠上**，而不是留给 applyCustomLayout：
     * pulseText.y 会被 layoutEnvHud 反复重算（换层 / 换房 / 转屏都会触发），
     * 而 layoutEnvHud 的调用点遍布全文件。如果这里只设基准，字幕就会在
     * 每一次环境面板重排之后跳回默认位置 —— 玩家会看到「自定义没保存住」。
     *
     * 叠加的同时把结果写进 _appliedOffset：applyCustomLayout 是按**
     * "目标偏移 − 已应用偏移"** 的差量搬位置的，记录同步之后差量恒为 0，
     * 同一次重排里就不会被二次平移。拖动走 _shiftUnit（它自己维护记录），
     * 两条路径因此始终一致。
     */
  layoutGainFeed: function () {
      if (!this.gainFeedBox) return;
      var W = this.scale.width, H = this.scale.height;
      if (W < 40 || H < 40) return;
      var L = this.loadCustomLayout ? this.loadCustomLayout() : null;
      var c = L ? L['h.feed'] : null;
      var ox = c ? (c.dx || 0) * W : 0;
      var oy = c ? (c.dy || 0) * H : 0;
      this.gainFeedBox.setPosition(W - 24 + ox, this.gainFeedBaseY() + oy);
      if (!this._appliedOffset) this._appliedOffset = {};
      this._appliedOffset['h.feed'] = { dx: ox, dy: oy };
    },
    /**
     * 编辑布局时给字幕填四行示例（3.0.2）
     * ------------------------------------------------------------
     * 空 Text 的包围盒是 0×0 —— 玩家在「按键自定义」里既看不见它、也点不到。
     * 所以进编辑模式时先塞四条示例；退出时若原本没有真实条目就清掉。
     */
  fillGainFeedPreview: function () {
      if (!this._gainFeedLines || !this._gainFeedLines.length) return;
      this.layoutGainFeed();
      if (this.gainFeed && this.gainFeed.length) return;   // 有真实条目就显示真实内容
      var demo = ['+12 金币', '+4 经验', '+3 护盾', '+2 生命'];
      var cols = ['#ffd76a', '#9fe0c0', '#5fd0e0', '#73f0b4'];
      this._gainFeedLines.forEach(function (t, i) {
        t.setText(demo[i] || '+1');
        t.setColor(cols[i] || UI.text);
        t.setPosition(0, i * GAINFEED.lineH);
        t.setAlpha(0.9);
        t.setVisible(true);
      });
      this._feedPreview = true;
    },
    /** 退出编辑模式：清掉示例（真实条目由 updateGainFeed 接管） */
  clearGainFeedPreview: function () {
      if (!this._feedPreview) return;
      this._feedPreview = false;
      (this._gainFeedLines || []).forEach(function (t) {
        t.setVisible(false);
        t.setAlpha(1);
      });
    },
    /**
     * 推一条 / 一组数值变化进字幕
     * @param {Array} list [{text,color}] 或 [{label,from,to,color}]
     * @returns {boolean}
     */
  pushGainFeed: function (list) {
      if (!this.gainFeedEnabled()) return false;
      if (!this.gainFeed) this.gainFeed = [];
      var items = [];
      (list || []).forEach(function (it) {
        if (!it) return;
        var text = it.text;
        if (!text && it.label && it.from !== undefined && it.to !== undefined && it.from !== it.to) {
          text = it.label + ' ' + it.from + ' → ' + it.to;
        }
        if (!text) return;
        items.push({ text: String(text), color: it.color || UI.text });
      });
      if (!items.length) return false;

      var self = this;
      items.forEach(function (it) {
        self.gainFeed.push({ text: it.text, color: it.color, age: 0, life: GAINFEED.life, fade: GAINFEED.fade });
      });
      // 密集：条数越多，单条存在时间越短（§1.8 第 5 点）。
      // 全部条目一起改 —— 否则新条目压短了、旧条目还按 2.5s 赖着，叠成一坨。
      var n = this.gainFeed.length;
      var life = clamp(Math.round(GAINFEED.life * GAINFEED.maxLines / Math.max(1, n)),
        GAINFEED.minLife, GAINFEED.life);
      var fade = Math.min(GAINFEED.fade, Math.round(life * 0.2));
      this.gainFeed.forEach(function (e) { e.life = life; e.fade = fade; });
      // 溢出：已有 4 条时来第 5 条 → 最旧的一条立刻让位（§1.8 第 4 点）
      while (this.gainFeed.length > GAINFEED.maxLines) this.gainFeed.shift();
      // 让下一帧立刻重排（否则最多等一帧才有字）
      this.updateGainFeed(0);
      return true;
    },
    /** 每帧推进字幕：过期回收 + 槽位 + 淡入淡出（由下至上）
     *  ⚠️ 用**累加 dt** 计龄，不用「现在 − 起点」的时间戳：
     *  场景被 pause 过（地图 / 商店 / 自动暂停）之后 Clock.now 会跳掉一截，
     *  时间戳算法会让刚推的条目瞬间"已过期"（实测：暂停 10 秒，恢复后 4 条全没了）。
     *  累加 dt 天然与"场景真的跑了几帧"同步，暂停时冻结、恢复后继续。 */
  updateGainFeed: function (dt) {
      var lines = this._gainFeedLines, list = this.gainFeed;
      if (!lines || !lines.length || !list) return;
      // 编辑布局时冻结：屏幕上留着（可能的）真实条目或示例文案，便于拖动对齐
      if (this.editMode) return;
      var step = Math.max(0, dt || 0);
      for (var k = 0; k < list.length; k++) list[k].age += step;
      while (list.length && list[0].age >= list[0].life) list.shift();
      var i;
      if (!list.length) {
        for (i = 0; i < lines.length; i++) if (lines[i].visible) lines[i].setVisible(false);
        return;
      }
      var n = list.length;
      for (i = 0; i < lines.length; i++) {
        var ln = lines[i];
        if (i >= n) { if (ln.visible) ln.setVisible(false); continue; }
        var e = list[i];
        var age = e.age;
        // alpha = min(淡入, 淡出)，夹在 0..1
        var a = clamp(Math.min(age / e.fade, (e.life - age) / e.fade), 0, 1);
        // 槽位：最新的一条在最下（第 4 行），旧的往上顶；条数不满时整体靠下 ——
        // 于是"新条目从下方出现、旧条目被顶上去"这件事是位置自然决定的，不用补间。
        // ⚠️ 只改**容器内的局部 y**：容器的绝对位置归 layoutGainFeed + 自定义偏移管，
        //    这里再 setPosition 一次就会把玩家拖出来的位置弹回原位。
        var y = (i + (GAINFEED.maxLines - n)) * GAINFEED.lineH;
        // 入场那 0.24s 从下方 12px 滑上来，给一个明确的"进入"方向
        if (age < 240) y += (1 - age / 240) * 12;
        ln.setPosition(0, Math.round(y));
        if (ln.text !== e.text) ln.setText(e.text);
        if (ln.style.color !== e.color) ln.setColor(e.color);
        ln.setAlpha(a);
        if (!ln.visible) ln.setVisible(true);
      }
    },
  showGain: function (list) {
      var self = this;
      var items = (list || []).filter(function (x) {
        return x && x.label && x.from !== undefined && x.to !== undefined && x.from !== x.to;
      });
      if (!items.length) return false;          // 无变化 → 不显示（避免"什么都没发生"还弹横幅）
      var MAX = 4, extra = 0;
      if (items.length > MAX) { extra = items.length - MAX; items = items.slice(0, MAX); }

      // 先做 HUD 微动（即使横幅建不出来也要动）
      this.flashGain(items);

      // 3.0.2：电脑 / 平板改走右上角滚动字幕（§1.8），手机保持原来的中间横幅。
      // 两层反馈都保留：字幕负责"我到底加了多少"，flashGain 负责"HUD 那一位动一下"。
      if (this.gainFeedEnabled()) {
        this.pushGainFeed(items);
        this.refreshHud();
        return true;
      }

      // 旧横幅先收掉：连续两个入口触发时不叠加
      if (this._gainBanner) {
        try { this.tweens.killTweensOf(this._gainBanner); } catch (e) { /* 忽略 */ }
        try { this._gainBanner.destroy(true); } catch (e) { /* 忽略 */ }
        this._gainBanner = null;
      }

      var W = this.scale.width;
      var rowH = 19, padX = 16, padY = 10, fontSize = 13;
      // 位置：HUD 下沿再往下 40px，屏幕上方 1/4 —— 不挡战斗区（屏幕下方 3/4）
      var topY = Math.round(this.hudSafeTop() + 40);
      var L = this.add.container(Math.round(W / 2), topY).setScrollFactor(0).setDepth(2900);

      var texts = [], maxW = 0;
      items.forEach(function (it, i) {
        var arrow = it.from + ' → ' + it.to;
        var t = self.add.text(0, i * rowH, it.label + '  ' + arrow, {
          fontSize: fontSize + 'px', color: it.color || UI.text, fontStyle: 'bold'
        }).setOrigin(0.5, 0);
        t.setShadow(0, 1, '#04060f', 4, false, true);
        L.add(t);
        texts.push(t);
        if (t.width > maxW) maxW = t.width;
      });
      if (extra > 0) {
        var t2 = this.add.text(0, items.length * rowH, '等 ' + extra + ' 项', {
          fontSize: (fontSize - 2) + 'px', color: UI.sub
        }).setOrigin(0.5, 0);
        L.add(t2);
        if (t2.width > maxW) maxW = t2.width;
        texts.push(t2);
      }
      var rows = texts.length;
      var pw = Math.max(120, Math.round(maxW + padX * 2));
      var ph = Math.round(rows * rowH + padY * 2);
      // 背板最后建、再 sendToBack：面板语言复用 addPanel（圆角 + 顶部内高光 + 1px 描边）
      var g = this.addPanel(L, -pw / 2, -padY, pw, ph, { radius: 10 });
      if (typeof L.sendToBack === 'function') L.sendToBack(g);
      // 文本整体在容器里居中：容器以 W/2 为原点，文本 origin 也是 0.5
      L._gainLines = texts.map(function (t) { return t.text; });
      this._gainBanner = L;

      // 1.2s = 0.15 淡入 / 0.9 停留 / 0.15 淡出
      L.setAlpha(0);
      this.tweens.add({
        targets: L, alpha: 1, duration: 150,
        onComplete: function () {
          self.tweens.add({
            targets: L, alpha: 0, delay: 900, duration: 150,
            onComplete: function () {
              if (self._gainBanner === L) self._gainBanner = null;
              try { L.destroy(true); } catch (e) { /* 忽略 */ }
            }
          });
        }
      });
      this.refreshHud();
      return true;
    },
    /**
     * HUD 微动（第三层）：那一位数字自己动一下
     * ------------------------------------------------------------
     * 放大 1.25 再回弹（0.35s）+ 数字从旧值滚到新值（0.4s）。
     * 手机横屏属性面板被收起时**跳过** —— 收起了就没法动，硬展开反而打断。
     */
  flashGain: function (list) {
      var self = this;
      if (!list || !list.length) return false;
      var panelOpen = !(this.statPanel && this.statPanel.visible === false);
      var any = false;
      list.forEach(function (it) {
        var target = null, suffix = '', key = it.key;
        if (panelOpen && self.statItems) {
          for (var i = 0; i < self.statItems.length; i++) {
            if (self.statItems[i].key === key) {
              target = self.statItems[i].text;
              suffix = self.statItems[i].suffix || '';
              break;
            }
          }
        }
        // 属性面板里没有的项：生命 / 金币 / 药水各自有常驻文本，也要动一下
        if (!target) {
          if (key === 'hp' || key === 'maxHp') target = self.hpText;
          else if (key === 'gold') target = self.pointText;
          else if (key === 'potions') target = self.potionText;
        }
        if (!target || !target.visible) return;
        any = true;
        // 放大回弹：先放大 1.25，再回到 1（合计 0.35s）
        self.tweens.add({
          targets: target, scale: 1.25, duration: 150, yoyo: true,
          ease: 'Sine.easeOut', onComplete: function () { try { target.setScale(1); } catch (e) { /* 忽略 */ } }
        });
        // 数字滚动：只对属性面板里那几个"纯数字"项做
        // （生命是 "hp / maxHp" 格式、金币/药水各有前缀，滚起来反而更乱）
        var isStat = (target !== self.hpText && target !== self.pointText && target !== self.potionText);
        if (!isStat) return;
        var short = self._statLabelOf(key);
        var roll = { v: it.from };
        self.tweens.add({
          targets: roll, v: it.to, duration: 400,
          onUpdate: function () {
            try { target.setText(short + ' ' + Math.round(roll.v) + suffix); } catch (e) { /* 忽略 */ }
          }
        });
      });
      return any;
    },
    /** 缠身状态的可见性（跟着主角走；到期自动消失） */
  updateWebFx: function () {
      var on = this.time.now < (this.webUntil || 0);
      if (!this.webFx) {
        if (!on) return;
        this.webFx = this.add.circle(0, 0, 26, 0xa8e88a, 0.16).setDepth(9);
        this.webFx.setStrokeStyle(2, 0xd8ff9a, 0.5);
      }
      this.webFx.setVisible(on && this.running && !this.heroDead);
      if (on && this.hero) this.webFx.setPosition(this.hero.x, this.hero.y - 30);
    },
    /** 楼板被弹丸穿过时闪一下（3.0 批7：给玩家一个"这一发从上面来"的读招线索） */
  flashTowerDeck: function (x, y) {
      if (!this._verticalRoom) return;
      var g = this.add.rectangle(x, y - 5, 52, 4, 0xffe0a0, 0.55).setDepth(3.5);
      this.tweens.add({ targets: g, alpha: 0, duration: 240, onComplete: function () { g.destroy(); } });
      this.spark(x, y - 6, 0xd8c8a0);
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.特效 = {
    GAINFEED: GAINFEED,
    方法集: 方法集
  };
  for (var __k in P["特效"]) {
    if (Object.prototype.hasOwnProperty.call(P["特效"], __k)) P._符号表[__k] = P["特效"][__k];
  }
  P._模块.push("特效");
  P._接线.push(function (表) {
    ENV_THEMES = 表.ENV_THEMES;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    clamp = 表.clamp;
    makeFogBandTexture = 表.makeFogBandTexture;
    qp = 表.qp;
    rnd = 表.rnd;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
