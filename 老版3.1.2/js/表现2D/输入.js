// 模块：表现2D/输入   职责：键盘 / 鼠标 / 触屏 / 按键自定义 / 命中测试
// 依赖：无     暴露：深渊.表现2D.输入
// 事件：订阅 原生输入 — 发布 意图

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var TOGGLES, sfx;
  P._外部["输入"] = ["TOGGLES","sfx"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    TOGGLES = 表.TOGGLES;
    sfx = 表.sfx;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  /**
   * 触摸设备（手机 / 平板）
   * 用于画质上限与触摸说明文案；比 UA 嗅探可靠，且不会误判桌面触摸屏。
   */
function isTouchDevice() {
    try {
      return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    } catch (e) { return false; }
  }

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
  buildInput: function () {
      var k = this.input.keyboard;
      this.keys = k.addKeys({
        left: Phaser.Input.Keyboard.KeyCodes.A, left2: Phaser.Input.Keyboard.KeyCodes.LEFT,
        right: Phaser.Input.Keyboard.KeyCodes.D, right2: Phaser.Input.Keyboard.KeyCodes.RIGHT,
        jump: Phaser.Input.Keyboard.KeyCodes.W, jump3: Phaser.Input.Keyboard.KeyCodes.UP,
        // 3.0.1（玩家反馈）：空格不再是跳跃键 —— 它改成「穿层」。
        // 空格原本只是 W 之外的第二个跳跃键，而跳跃还剩 W / ↑ 两个；
        // 把它换给穿层，正好腾出 ↓ 归还举盾。
        drop: Phaser.Input.Keyboard.KeyCodes.SPACE,   // 穿脚下的薄板 / 竖塔下一层
        attack: Phaser.Input.Keyboard.KeyCodes.J, potion: Phaser.Input.Keyboard.KeyCodes.L,
        dodge: Phaser.Input.Keyboard.KeyCodes.K,   // 闪避
        skill: Phaser.Input.Keyboard.KeyCodes.E,
        guard: Phaser.Input.Keyboard.KeyCodes.S,   // 防御（举盾）
        guard2: Phaser.Input.Keyboard.KeyCodes.DOWN,
        fury: Phaser.Input.Keyboard.KeyCodes.R     // 狂怒（满值后爆发）
      });
      k.addCapture([Phaser.Input.Keyboard.KeyCodes.SPACE, Phaser.Input.Keyboard.KeyCodes.UP,
        Phaser.Input.Keyboard.KeyCodes.DOWN, Phaser.Input.Keyboard.KeyCodes.LEFT, Phaser.Input.Keyboard.KeyCodes.RIGHT]);

      // 挂机判定（2.9.2 §3.9 第 5 条）要读"这 3 秒内有没有输入"：
      // isDown 只在按住时为真，点一下就松开的攻击会整段漏掉，所以另记一个按键时间戳。
      var scnRef = this;
      k.on('keydown', function () { scnRef._keyTapAt = scnRef.time.now; });

      // ===== 触摸控制（虚拟摇杆 + 蓄力跳 / 攻击 / 药水）=====
      this.isTouch = isTouchDevice();
      this.touchInput = { left: false, right: false, downHeld: false, jumpHeld: false, joyJumpHeld: false, jumpPressed: false, guardHeld: false };
      this.pointerRoles = {};
      this.joyOrigin = { x: 0, y: 0 };

      var self = this;
      var W = this.scale.width, H = this.scale.height;
      this.touchUI = this.add.container(0, 0).setDepth(1001).setScrollFactor(0);

      // 摇杆（左下）
      this.joyBase = this.add.circle(120, H - 120, 66, 0x0a0a14, 0.34).setStrokeStyle(3, 0xffffff, 0.2);
      this.joyKnob = this.add.circle(120, H - 120, 30, 0x73f0b4, 0.42);
      this.joyLabel = this.add.text(120, H - 120, '◀ ▶', { fontSize: '18px', color: '#cfe8dd' }).setOrigin(0.5);

      // 蓄力跳（右下，最大）
      this.btnJump = this.add.circle(W - 112, H - 112, 58, 0x73f0b4, 0.26).setStrokeStyle(3, 0x73f0b4, 0.65);
      this.btnJumpLabel = this.add.text(W - 112, H - 112, '蓄力跳', { fontSize: '17px', color: '#d8fff0', fontStyle: 'bold' }).setOrigin(0.5);
      // 攻击
      this.btnAttack = this.add.circle(W - 236, H - 92, 46, 0xffb347, 0.24).setStrokeStyle(3, 0xffb347, 0.65);
      this.btnAttackLabel = this.add.text(W - 236, H - 92, '攻击', { fontSize: '16px', color: '#ffe6bf', fontStyle: 'bold' }).setOrigin(0.5);
      // 药水
      this.btnPotion = this.add.circle(W - 86, H - 248, 34, 0x5fd0e0, 0.22).setStrokeStyle(2, 0x5fd0e0, 0.65);
      this.btnPotionLabel = this.add.text(W - 86, H - 248, '药水', { fontSize: '13px', color: '#d8f4ff' }).setOrigin(0.5);

      // 闪避（消耗体力 · 短时无敌）
      this.btnDodge = this.add.circle(W - 216, H - 268, 40, 0x5fd0e0, 0.24).setStrokeStyle(3, 0x5fd0e0, 0.65);
      this.btnDodgeLabel = this.add.text(W - 216, H - 268, '闪避', { fontSize: '15px', color: '#d8f4ff', fontStyle: 'bold' }).setOrigin(0.5);
      // 英雄技能（每层一次）
      this.btnSkill = this.add.circle(W - 300, H - 216, 38, 0x73f0b4, 0.24).setStrokeStyle(3, 0x73f0b4, 0.65);
      this.btnSkillLabel = this.add.text(W - 300, H - 216, '技能', { fontSize: '15px', color: '#d8fff0', fontStyle: 'bold' }).setOrigin(0.5);
      // 防御（按住举盾）
      this.btnGuard = this.add.circle(W - 312, H - 312, 36, 0xffd76a, 0.22).setStrokeStyle(3, 0xffd76a, 0.6);
      this.btnGuardLabel = this.add.text(W - 312, H - 312, '防御', { fontSize: '15px', color: '#fff0c8', fontStyle: 'bold' }).setOrigin(0.5);
      // 狂怒（满值才亮）
      this.btnFury = this.add.circle(W - 420, H - 240, 30, 0x6a5a30, 0.18).setStrokeStyle(3, 0xffb347, 0.5);
      this.btnFuryLabel = this.add.text(W - 420, H - 240, '狂怒', { fontSize: '13px', color: '#ffe0b0', fontStyle: 'bold' }).setOrigin(0.5);

      this.touchUI.add([this.joyBase, this.joyKnob, this.joyLabel,
        this.btnDodge, this.btnDodgeLabel,
        this.btnSkill, this.btnSkillLabel,
        this.btnGuard, this.btnGuardLabel,
        this.btnFury, this.btnFuryLabel,
        this.btnJump, this.btnJumpLabel, this.btnAttack, this.btnAttackLabel,
        this.btnPotion, this.btnPotionLabel]);
      this.touchUI.setVisible(this.isTouch);

      // 多点触控：可同时移动与跳跃
      this.input.addPointer(3);
      this.input.on('pointerdown', function (p) { self.updateInputMode(p); self.onPointerDown(p); });
      this.input.on('pointermove', function (p) { self.onPointerMove(p); });
      this.input.on('pointerup', function (p) { self.onPointerUp(p); });
      this.input.on('pointerupoutside', function (p) { self.onPointerUp(p); });

      // 每帧最后一站：把玩家在布局编辑器里关掉的单元按回去。
      // 放在 postupdate（而不是 update 里）—— update 中途有十几处 return，
      // 放里面必然会漏；postupdate 在渲染之前，也不会有「闪一帧」的问题。
      this.events.off('postupdate', this.enforceHiddenUnits, this);
      this.events.on('postupdate', this.enforceHiddenUnits, this);

      // 触摸设备：把操作提示换成触摸说明（短版 —— 横屏手机底部只剩摇杆与
      // 按键区之间一条窄缝，长句会被两头夹住；按钮上本来就有各自的名字）
      if (this.isTouch && this.hintText) {
        this.hintText.setText('摇杆移动（上推=蓄力跳）· 右下按键出手');
      }
      this.layoutTouchControls(this.scale.width, this.scale.height);
      this.applyCustomLayout();   // 玩家保存过的自定义布局，开局就叠上去
    },
    /**
     * 按输入方式自动切换控件：触摸 → 显示虚拟控件；鼠标 → 隐藏，保持画面干净
     */
  updateInputMode: function (p) {
      var isTouchPointer = (p.pointerType === 'touch') ||
        (p.pointerType === undefined && this.isTouch && p.wasTouch);
      if (this._lastInputWasTouch === isTouchPointer) return;
      this._lastInputWasTouch = isTouchPointer;
      if (this.touchUI) this.touchUI.setVisible(isTouchPointer);
      if (this.hintText) {
        this.hintText.setText(isTouchPointer
          ? '摇杆移动（上推=蓄力跳）· 右下按键出手'
          : 'A/D 移动 · 按住 W/↑ 蓄力跳 · J 挥砍（空中=跳劈）· 空格 穿层 · K 闪避 · E 技能 · L 药水');
      }
    },
    /** 触点是否命中某个圆形按钮 */
  hitCircle: function (p, circle, pad) {
      return Phaser.Math.Distance.Between(p.x, p.y, circle.x, circle.y) <= circle.radius + (pad || 16);
    },
  onPointerDown: function (p) {
      // 布局编辑模式：拖动面板 / 按钮，不触发任何战斗操作
      if (this.editMode) { this.layoutEditDown(p.x, p.y); return; }
      // 0) 悬停 / 按压状态先跟上，保证点下去的控制一定有反馈
      if (p.pointerType !== 'touch') this.updateUiHover(p);
      var hit = this.uiHitTest(p);
      if (hit) this.flashButtonDown(hit);
      // 1) 画面内界面按钮优先（死亡 / 商店 / 确认框 / 常驻功能按钮）
      if (this.handleUiClick(p)) return;
      // 2) 面板打开时不再接受战斗操作
      if (this.mapOpen || this.shopOpen || this.codexOpen || this.deathOpen || this.confirmOpen) return;
      if (!this.running || this.heroDead) return;

      // 摇杆与动作键（触摸设备）：取离触点最近的一个，而不是按固定顺序先到先得。
      // 小屏上按钮不可避免挨得近，而摇杆的容错半径又是最大的 —— 固定顺序会让
      // 「手指明明按在技能键上、触发的却是摇杆」。
      if (this.isTouch) {
        var hit = this.hitTouchButton(p);
        if (hit) {
          if (hit.role === 'joystick') {
            this.pointerRoles[p.id] = 'joystick';
            this.joyOrigin = { x: this.joyBase.x, y: this.joyBase.y };
            this.joyKnob.setPosition(this.joyBase.x, this.joyBase.y);
          } else if (hit.role === 'jump') {
            this.pointerRoles[p.id] = 'jump';
            this.touchInput.jumpHeld = true;
            this.touchInput.jumpPressed = true;
            this.btnJump.setFillStyle(0x73f0b4, 0.48);
            this.pressFeedback(this.btnJump, this.btnJumpLabel);
          } else if (hit.role === 'dodge') {
            this.pointerRoles[p.id] = 'dodge';
            this.pressFeedback(this.btnDodge, this.btnDodgeLabel);
            this.tryDodge();
          } else if (hit.role === 'skill') {
            this.pointerRoles[p.id] = 'skill';
            this.pressFeedback(this.btnSkill, this.btnSkillLabel);
            this.useSkill();
          } else if (hit.role === 'guard') {
            // 按住举盾：指针抬起才放下
            this.pointerRoles[p.id] = 'guard';
            this.touchInput.guardHeld = true;
            this.pressFeedback(this.btnGuard, this.btnGuardLabel);
          } else if (hit.role === 'fury') {
            this.pointerRoles[p.id] = 'fury';
            this.pressFeedback(this.btnFury, this.btnFuryLabel);
            this.tryFury();
          } else if (hit.role === 'attack') {
            this.pointerRoles[p.id] = 'attack';
            this.pressFeedback(this.btnAttack, this.btnAttackLabel);
            this.tryAttack();
          } else if (hit.role === 'potion') {
            this.pointerRoles[p.id] = 'potion';
            this.pressFeedback(this.btnPotion, this.btnPotionLabel);
            this.usePotion();
          }
          return;
        }
      }
      // ===== 3.1 · B1：空白处按下 = 拖动视角的候选（**不再点屏幕普攻**）=====
      // 决策（方案 D3）：桌面挥砍回到 J 键、触摸回到右下"攻击"按钮。
      // 于是空白处的指针完全空出来了 —— 拖动不与任何操作抢手势，也不需要"抬起才挥砍"的延迟补偿。
      if (TOGGLES.dragView !== 'off') this.beginDragCandidate(p);
      else {
        // 回退（dragView='off'）：恢复 3.0.2 的两条「点屏幕普攻」，行为逐字节回到从前
        if (!this.isTouch) this.tryAttack();
        else if (p.x > this.scale.width * (2 / 3) && p.y > this.scale.height * 0.25) this.tryAttack();
      }
    },
    /** 指针落在静态 HUD 面板（属性 / 环境 / 诅咒 / 目标 / 字幕）上 → 不算空白 */
  hitStaticHudPanel: function (p) {
      var list = [this.statPanel, this.envPanel, this.cursePanel, this.targetPanel, this.gainFeedBox];
      for (var i = 0; i < list.length; i++) {
        var o = list[i];
        if (!o || o.visible === false || !o.getBounds) continue;
        var b = o.getBounds();
        if (b && p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height) return true;
      }
      return false;
    },
    /**
     * 触摸按钮命中判定：返回离触点最近的那一个（无命中返回 null）
     * ------------------------------------------------------------
     * 用「距离 / 该按钮的判定半径」归一化后再比大小：
     * 这样判定半径小的按钮（攻击、技能）不会因为整体半径小而总被邻近的大按钮抢走，
     * 规则也更符合直觉 —— 手指落在哪个按钮中心附近，就是哪个按钮。
     */
  hitTouchButton: function (p) {
      if (this.touchUI && this.touchUI.visible === false) return null;
      // 容错半径只留 4px：按钮本身已经够大（直径 ≥46px），而 layoutTouchControls
      // 保证了视觉圆之间至少 10px 净空 —— 判定圈再各自外扩十几像素的话，
      // 相邻两键的判定就会重新叠在一起，又回到「按跳跃出攻击」。
      // 摇杆是拖动操作、且离按键区很远，所以它可以留大一点的容错。
      var cands = [
        { role: 'joystick', c: this.joyBase,   pad: 16 },
        { role: 'jump',     c: this.btnJump,   pad: 4 },
        { role: 'attack',   c: this.btnAttack, pad: 4 },
        { role: 'dodge',    c: this.btnDodge,  pad: 4 },
        { role: 'skill',    c: this.btnSkill,  pad: 4 },
        { role: 'guard',    c: this.btnGuard,  pad: 4 },
        { role: 'fury',     c: this.btnFury,   pad: 4 },
        { role: 'potion',   c: this.btnPotion, pad: 4 }
      ];
      var best = null, bestScore = Infinity;
      for (var i = 0; i < cands.length; i++) {
        var cd = cands[i];
        // 隐藏的按钮（技能未解锁 / 狂怒未满）不该响应触摸
        if (!cd.c || cd.c.visible === false) continue;
        var dist = Phaser.Math.Distance.Between(p.x, p.y, cd.c.x, cd.c.y);
        // 判定半径要跟着编辑器里的缩放走：玩家把它改小了，判定圈也得一起小，
        // 否则视觉分开了、手感还在打架（这正是「往小了改」的用处）。
        var reach = cd.c.radius * (cd.c.scaleX || 1) + cd.pad;
        if (dist > reach) continue;
        var score = dist / reach;   // 越接近中心越小
        if (score < bestScore) { bestScore = score; best = cd; }
      }
      return best;
    },
    /** 画面坐标下的矩形按钮命中测试（按列表顺序，返回首个命中的按钮） */
  hitBtnList: function (p, list) {
      if (!list || !list.length) return null;
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        // 编辑器里隐藏掉的按钮不参与命中：它已经不可见，却还占着一个热区，
        // 玩家点空气会开面板（"点了一下没反应 / 反而开了别的界面"）。
        if (!b || b._hidden) continue;
        var pad = b.pad || 2;
        if (p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - b.h / 2 - pad && p.y <= b.y + b.h / 2 + pad) return b;
      }
      return null;
    },
    /**
     * 界面点击分发（返回 true 表示已消费）
     * 层级：确认框 → 商店 → 死亡面板 → 常驻功能按钮
     */
  handleUiClick: function (p) {
      var pb = this.panelButtons || {};
      // 决策面板优先级最高：它是宿主推进流程的阻塞点（奖励 / 诅咒 / 事件）
      if (this.choiceOpen) {
        var chb = this.hitBtnList(p, pb.choice);
        if (chb) { sfx('click'); this.onChoiceAction(chb); }
        return true;
      }
      if (this.pauseOpen) {
        var pab = this.hitBtnList(p, pb.pause);
        if (pab) { sfx('click'); this.onPauseAction(pab.action); }
        return true;
      }
      if (this.confirmOpen) {
        var cb = this.hitBtnList(p, pb.confirm);
        if (cb) {
          sfx('click');
          if (cb.action === 'yes') this.confirmYes(); else this.confirmNo();
        }
        return true;   // 严格模态：吞掉其余点击
      }
      // 遗物条最优先：它压在 HUD 左列上，且下面就是战场 ——
      // 放在功能按钮之后判定的话，点图标会先被别的热区吃掉。
      if (!this.panelOverlayOpen()) {
        var rh = this.relicHitTest(p);
        if (rh) {
          sfx('click');
          this.openRelicPanel();
          return true;
        }
      }
      if (this.relicOpen) {
        if (this.relicView === 'stats') {
          var rsb = this.hitBtnList(p, pb.relicStats);
          if (rsb) { sfx('click'); this.onRelicAction(rsb.action); return true; }
        } else {
          var rb = this.hitBtnList(p, pb.relic);
          if (rb) { sfx('click'); this.onRelicAction(rb.action); return true; }
        }
        return true;   // 模态：吞掉其余点击（与图鉴 / 商店一致）
      }
      // 常驻功能按钮：面板打开时整行已被 syncUiBarVisibility 收起 ——
      // 命中必须同步跳过，否则会出现「点在图鉴 / 结算面板上，触发的却是
      // 藏在后面的退出试炼」这种看不见却点得到的怪事。
      if (!this.panelOverlayOpen()) {
        var hb = this.hitBtnList(p, this.hudButtons);
        if (hb) { this.onHudAction(hb.id); return true; }
      }
      if (this.shopOpen) {
        var sb = this.hitBtnList(p, pb.shop);
        if (sb) { sfx('click'); this.onShopAction(sb.action); return true; }
        var item = this.hitBtnList(p, this.shopItemRects);
        if (item) { this.buyShopItem(item.id); return true; }
        return true;
      }
      if (this.codexOpen) {
        var xb = this.hitBtnList(p, pb.codex);
        if (xb) { sfx('click'); this.onCodexAction(xb.action); return true; }
        if (this.handleCodexClick(p)) return true;
        return true;
      }
      if (this.deathOpen) {
        var db = this.hitBtnList(p, pb.death);
        if (db) { sfx('click'); this.onDeathAction(db.action); return true; }
        return true;
      }
      if (this.mapOpen) {
        var mb = this.hitBtnList(p, pb.map);
        if (mb) { sfx('click'); this.onMapAction(mb.action); return true; }
        return true;
      }
      var skb = this.hitBtnList(p, this.skillButtons);
      if (skb) { sfx('click'); this.useSkill(); return true; }
      return false;
    },
  onPointerMove: function (p) {
      if (this.editMode) { this.layoutEditMove(p.x, p.y); return; }
      // 3.1 · B1：拖动中的指针优先（它不参与摇杆 / 悬停）
      var dg = this.drag;
      if (dg && dg.id === p.id) {
        dg.cx = p.x; dg.cy = p.y;
        if (!dg.active) {
          var dd = Math.sqrt((p.x - dg.sx) * (p.x - dg.sx) + (p.y - dg.sy) * (p.y - dg.sy));
          if (dd < dg.threshold) return;    // 还没到阈值：保持"待定"，抬起就什么都不做
          this.activateDrag();
        }
        this.updateDragScroll();
        return;
      }
      // 界面按钮悬停（鼠标设备；与触摸摇杆互不干扰）
      if (p.pointerType !== 'touch') this.updateUiHover(p);
      if (this.pointerRoles[p.id] !== 'joystick') return;
      var dx = p.x - this.joyOrigin.x;
      var dy = p.y - this.joyOrigin.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      // 摇杆的拖动行程同样跟着缩放走（编辑器里把摇杆改小了，行程也该短）
      var maxR = 58 * (this.joyBase && this.joyBase.scaleX ? this.joyBase.scaleX : 1);
      var k = dist > maxR ? maxR / dist : 1;
      this.joyKnob.setPosition(this.joyOrigin.x + dx * k, this.joyOrigin.y + dy * k);
      // 横版只需左右；留一点死区避免误触
      this.touchInput.left = dx < -12;
      this.touchInput.right = dx > 12;
      // 摇杆下推 = 空中加速下坠（地面仍是防御；见 updateHero 的 fastFall）
      this.touchInput.downHeld = dy > 34 && Math.abs(dy) > Math.abs(dx);

      // 摇杆上推 = 蓄力跳（松开摇杆即起跳），单手也能跳
      var up = dy < -34 && Math.abs(dy) > Math.abs(dx);
      if (up && !this.touchInput.joyJumpHeld) {
        this.touchInput.joyJumpHeld = true;
        this.touchInput.jumpPressed = true;
      } else if (!up && this.touchInput.joyJumpHeld) {
        this.touchInput.joyJumpHeld = false;
      }
    },
  onPointerUp: function (p) {
      if (this.editMode) { this.layoutEditUp(); return; }
      // 3.1 · B1：拖动 / 待定的指针抬起（< 阈值 = 什么都不做）
      var dg = this.drag;
      if (dg && dg.id === p.id) {
        this.drag = null;
        if (dg.active) this.beginCameraReturn();
        return;
      }
      var role = this.pointerRoles[p.id];
      delete this.pointerRoles[p.id];
      if (role === 'joystick') {
        this.touchInput.left = false;
        this.touchInput.right = false;
        this.touchInput.downHeld = false;
        this.touchInput.joyJumpHeld = false;
        this.joyKnob.setPosition(this.joyBase.x, this.joyBase.y);
      } else if (role === 'jump') {
        this.touchInput.jumpHeld = false;
        this.btnJump.setFillStyle(0x73f0b4, 0.26);
      } else if (role === 'guard') {
        this.touchInput.guardHeld = false;
        this.btnGuard.setFillStyle(0xffd76a, 0.22);
      }
    },
    // ---------- 死亡结算（画面内，不再回文字界面）----------
    /** 面板期间（含被 DOM 全屏面板盖住期间）的按键不该在恢复后「补发」（清掉 JustDown 残留） */
  clearStaleInput: function () {
      var k = this.keys;
      if (k) ['attack', 'potion', 'jump', 'drop', 'jump3', 'jump4', 'dodge', 'dodge2', 'guard', 'guard2', 'fury'].forEach(function (n) {
        var key = k[n];
        if (key) { key._justDown = false; key._justUp = false; }
      });
      if (this.touchInput) { this.touchInput.jumpPressed = false; this.touchInput.guardHeld = false; }
      this.lowerGuard();   // 面板打开时不再举着盾
    },
    /** 这 3 秒内有没有任何输入（读输入层，不读位移） */
  inputActiveNow: function () {
      var k = this.keys || {};
      var ids = ['left', 'left2', 'right', 'right2', 'jump', 'drop', 'jump3',
        'attack', 'potion', 'dodge', 'skill', 'guard', 'guard2', 'fury'];
      for (var i = 0; i < ids.length; i++) {
        if (k[ids[i]] && k[ids[i]].isDown) return true;
      }
      var t = this.touchInput;
      if (t && (t.left || t.right || t.jumpHeld || t.joyJumpHeld || t.guardHeld || t.downHeld)) return true;
      if (this.input && this.input.activePointer && this.input.activePointer.isDown) return true;
      // 点一下就松开的键（攻击）在 isDown 采样之间可能整段漏掉 —— 补一个按键时间戳
      var now = this.time ? this.time.now : 0;
      if (this._keyTapAt && now - this._keyTapAt < 300) return true;
      return false;
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.输入 = {
    isTouchDevice: isTouchDevice,
    方法集: 方法集
  };
  for (var __k in P["输入"]) {
    if (Object.prototype.hasOwnProperty.call(P["输入"], __k)) P._符号表[__k] = P["输入"][__k];
  }
  P._模块.push("输入");
  P._接线.push(function (表) {
    TOGGLES = 表.TOGGLES;
    sfx = 表.sfx;
  });

})(window.深渊, window.深渊.表现2D);
