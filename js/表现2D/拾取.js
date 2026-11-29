// 模块：表现2D/拾取   职责：魂晶投放与读条 / 宝箱 / 祭坛 / 商店 / 休整 / 事件目标物 / 掉落
// 依赖：结算     暴露：深渊.表现2D.拾取
// 事件：订阅 帧 — 发布 拾取完成

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var FONT, ROOM_TYPES, TOGGLES, UI, callBridge, clamp,
      glowTexture, hasBridge, rnd, sfx;
  P._外部["拾取"] = ["FONT","ROOM_TYPES","TOGGLES","UI","callBridge","clamp","glowTexture","hasBridge","rnd","sfx"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    FONT = 表.FONT;
    ROOM_TYPES = 表.ROOM_TYPES;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    callBridge = 表.callBridge;
    clamp = 表.clamp;
    glowTexture = 表.glowTexture;
    hasBridge = 表.hasBridge;
    rnd = 表.rnd;
    sfx = 表.sfx;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  /**
   * 平台魂晶
   * 第一版给的是「金币 +2 / 护盾 +1 / 生命 +4」——数值全部落在结算里了，但护盾 +1 在
   * 「护盾条 = 护盾 ÷ 生命上限」的画法下只有 0.5%（约 1px），回血 4 点在 200 血里也看不出来，
   * 玩家体感就是「捡了没反应」。所以这一版的目标不是改机制，而是让收益**看得见**：
   *   · 护盾 +6（与「战吼」同量级，条体有约 3% 的可见跳变）
   *   · 低血时回复最大生命的 25%（至少 8 点，飘字显示实际值）
   *   · 金币 3 + 层数（宝箱的约 1/3，符合它「顺手捡」的定位）
   *   · 判定框放大，并加「近距离发亮 + 提示」——让玩家知道这东西是可以碰的
   *   · 每个房间最少有一颗长在**最低的那段平台**上，不用每次都为了一颗魂晶爬满全场
   */
var CRYSTAL = {
    pickupX: 46,        // 拾取判定半宽（原 34：贴着边走过去会漏判）
    pickupY: 62,        // 拾取判定半高（原 44：落在平台边缘时够不到）
    nearX: 140,         // 进入这个范围：魂晶放大发亮 + 出「拾取」提示
    nearY: 170,
    healPct: 0.35,      // 低血分支：回复最大生命的 35%（v2.9 上调，配合降频）
    healMin: 12,
    lowHpAt: 0.6,       // 生命低于这个比例算「低血」→ 魂晶转急救（显性化）
    shield: 10,         // 护盾分支（原 6：降频后单颗收益上调 67%）
    points: 5,          // 金币分支 = 5 + 层数（原 3 + 层数）

    // ===== v2.9 P1：读条拾取（停留触发，键鼠与触屏零差异）=====
    stayMs: 200,        // 靠近后站住多久开始读条
    channelMs: 600,     // 读条时长
    stillSpeed: 46,     // 水平速度低于它算「站住」（不用"无输入"，摇杆回中但有惯性会误判）
    stillVy: 200,       // 竖直速度低于它（落地 / 贴地）
    enemyNear: 60,      // 敌人离玩家这么近 → 打断读条
    hurtLock: 180,      // 受击后这段时间内不能开始读条

    // ===== v2.9 P1：房间级投放（从"每段平台 62%"改成"每房 1 颗保底 + 30% 第二颗"）=====
    extraChance: 0.30,
    maxPerRoom: 2,
    blueWeight: 7,      // 三色权重：蓝 70% / 深渊 20% / 腐化 10%
    abyssWeight: 2,
    corruptWeight: 1
  };

var CRYSTAL_KINDS = {
    blue:    { key: 'blue',    name: '魂晶',     color: 0x8ad8ff, text: '#8ad8ff' },
    abyss:   { key: 'abyss',   name: '深渊魂晶', color: 0xc79aff, text: '#c79aff' },
    corrupt: { key: 'corrupt', name: '腐化魂晶', color: 0xa8e85a, text: '#a8e85a' }
  };

  /** 非战斗房间目标物的交互提示语（挂在标签胶囊里，替代原来写死在每段里的裸文字） */
var GOAL_HINT = {
    treasure: '走近开启',
    shrine: '走近祈祷',
    shop: '走近查看',
    rest: '走近歇息',
    event: '走近探查'
  };

  /** 会生成目标物的房间类型白名单（战斗房一律不生成，见 spawnRoomGoal 的说明） */
var GOAL_KINDS = { treasure: 1, shrine: 1, shop: 1, rest: 1, event: 1 };

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /**
     * 房间级魂晶投放（v2.9 P1）
     * ------------------------------------------------------------
     * 口径（初步设想 §7.2）：每房保底 1 颗 + 30% 额外 1 颗，上限 2 颗。
     * 位置：第一颗永远放在**最低的平台**（保证够得到）；第二颗优先放在更高的平台
     * （越难够到越值钱），但只在最高的 3 段里随机 —— 不会放到天花板死角。
     * 颜色：三色共用显示对象，按权重抽（蓝 70 / 深渊 20 / 腐化 10）。
     */
  populateRoomCrystals: function (wantOverride) {
      // 3.0 批6：竖塔的魂晶**沿 y 分布**（横向摆位在竖塔里意义不大 ——
      // 选择"哪一层去拿"才是这道题）
      if (this._verticalRoom) return this.populateTowerCrystals(wantOverride);
      var perches = (this.platformPerches || []).slice();
      if (!perches.length) return;
      // y 越大越低 —— 先按"低 → 高"排
      perches.sort(function (a, b) { return b.y - a.y; });

      var want = (wantOverride != null) ? wantOverride
        : (1 + (Math.random() < CRYSTAL.extraChance ? 1 : 0));
      want = Math.max(1, Math.min(want, CRYSTAL.maxPerRoom, perches.length));

      var picks = [];
      var used = {};
      picks.push(perches[0]);
      used[0] = true;
      if (want > 1) {
        // 更高的平台里随机挑一段（最多看 3 段，避免挑到最顶上够不着的那一段）
        var hi = [];
        for (var i = 1; i < perches.length; i++) hi.push(i);
        hi.sort(function (a, b) { return perches[a].y - perches[b].y; });   // 高的在前
        var top = hi.slice(0, 3);
        var idx = top[Math.floor(Math.random() * top.length)];
        if (idx != null && !used[idx]) { picks.push(perches[idx]); used[idx] = true; }
      }

      var self = this;
      picks.forEach(function (p, n) {
        var kind = self.rollCrystalKind(n > 0);
        self.spawnCrystal(p.x, p.y - 26, kind);
        p.crystal = true;
      });
    },
    /**
     * 竖塔的魂晶投放（3.0 批6 · §2.9 第 7 项）
     * ------------------------------------------------------------
     * 横厅是"最低一段平台保底 1 颗 + 30% 再给 1 颗"；竖塔里"最低的那层"就是井底旁边，
     * 而玩家一路往下，魂晶放在他必然经过的地方等于白给。
     * 所以改成：**在楼板层里随机挑**，第一颗优先靠中途（第 3~5 层），
     * 第二颗优先更深（拿它的代价是继续往下、离出口更近）。
     * 位置一律落在楼板顶面上（不悬空、要站住读条），x 走两侧 —— 中间留给战斗。
     */
  populateTowerCrystals: function (wantOverride) {
      var decks = (this.towerDecks || []).slice();
      if (!decks.length) return;
      var want = (wantOverride != null) ? wantOverride
        : (1 + (Math.random() < CRYSTAL.extraChance ? 1 : 0));
      want = Math.max(1, Math.min(want, CRYSTAL.maxPerRoom, decks.length));
      var self = this;
      var picked = [];
      for (var i = 0; i < want; i++) {
        // 第一颗：中间几层（跳过第 1 层 = 出生层，也跳过最后一层 = 井底上面那层）
        var lo = (i === 0) ? Math.min(2, decks.length - 1) : Math.min(3, decks.length - 1);
        var hi = decks.length - 1;
        if (hi < lo) { lo = 0; hi = decks.length - 1; }
        var pool = [];
        for (var k = lo; k <= hi; k++) {
          if (picked.indexOf(k) < 0) pool.push(k);
        }
        if (!pool.length) break;
        var idx = pool[Math.floor(Math.random() * pool.length)];
        picked.push(idx);
        var d = decks[idx];
        var x = Math.round(rnd(this.levelWidth * 0.22, this.levelWidth * 0.78));
        self.spawnCrystal(x, d.y - 46, self.rollCrystalKind(i > 0));
      }
    },
    /** 按权重抽魂晶颜色；preferRare = 高台上的第二颗，更偏向深渊/腐化 */
  rollCrystalKind: function (preferRare) {
      if (!TOGGLES.tricolor) return 'blue';   // 回退：只有蓝色魂晶
      var bw = CRYSTAL.blueWeight;
      var aw = CRYSTAL.abyssWeight * (preferRare ? 2.2 : 1);
      var cw = CRYSTAL.corruptWeight * (preferRare ? 2.2 : 1);
      var total = bw + aw + cw;
      var r = Math.random() * total;
      if (r < bw) return 'blue';
      if (r < bw + aw) return 'abyss';
      return 'corrupt';
    },
    // ---------- 平台上的魂晶（给平台一个"值得上去"的理由）----------
    /**
     * v2.9 P1：三色魂晶
     * 共用同一套显示对象（矩形核 + 圆形光晕），只换颜色 —— 不建三套纹理。
     * c 上新增的状态：
     *   kind      blue / abyss / corrupt
     *   stillMs   在拾取范围内"站住"的累计时长
     *   chargeMs  读条进度
     *   chargeGfx 读条圆环（懒建，离开范围就隐藏）
     *   emerg     低血急救提示环（绿，HUD 之外的第二重信号）
     */
  spawnCrystal: function (x, y, kind) {
      kind = CRYSTAL_KINDS[kind] ? kind : 'blue';
      var def = CRYSTAL_KINDS[kind];
      var core = this.add.rectangle(x, y, 13, 13, def.color, 1).setDepth(5).setAngle(45);
      core.setStrokeStyle(2, 0xffffff, 0.85);
      var glow = this.add.circle(x, y, 14, def.color, 0.16).setDepth(4);
      var spin = this.tweens.add({ targets: core, angle: 405, duration: 3600, repeat: -1 });
      var bob = this.tweens.add({
        targets: [core, glow], y: y - 6, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
      });
      this.crystals.push({
        x: x, y: y, kind: kind, core: core, glow: glow, taken: false, near: false,
        spin: spin, bob: bob, stillMs: 0, chargeMs: 0, chargeGfx: null, emerg: null, emergTween: null
      });
    },
    /** 低血（<60%）→ 蓝色魂晶转急救，外观变绿；深渊/腐化保留本色但加绿色急救环 */
  crystalLowHp: function () {
      var h = this.hero;
      return !!(h && h.hp > 0 && h.hp < h.maxHp * CRYSTAL.lowHpAt);
    },
  crystalFill: function (c) {
      if (!c) return 0x8ad8ff;
      if (c.kind === 'blue' && this.crystalLowHp()) return 0x7fe8a0;
      return CRYSTAL_KINDS[c.kind].color;
    },
    /** 靠近时魂晶放大发亮（"这东西能碰"的可读性提示） */
  paintCrystal: function (c, near) {
      if (!c || !c.core || !c.core.active) return;
      var col = this.crystalFill(c);
      c.core.setScale(near ? 1.45 : 1);
      c.core.setFillStyle(col, 1);
      c.core.setStrokeStyle(near ? 3 : 2, 0xffffff, near ? 1 : 0.85);
      if (c.glow && c.glow.active) {
        c.glow.setScale(near ? 1.6 : 1);
        c.glow.setFillStyle(col, near ? 0.34 : 0.16);
      }
      this.syncEmergencyRing(c);
    },
    /** 低血急救的第二重信号：绿色呼吸环（深渊/腐化也能一眼看出"现在捡它能救命"） */
  syncEmergencyRing: function (c) {
      if (!c || !c.core || !c.core.active) return;
      var on = this.crystalLowHp();
      if (on && !c.emerg) {
        c.emerg = this.add.circle(c.core.x, c.core.y, 22, 0x7fe8a0, 0).setDepth(4);
        c.emerg.setStrokeStyle(2, 0x7fe8a0, 0.8);
        c.emergTween = this.tweens.add({
          targets: c.emerg, scaleX: 1.35, scaleY: 1.35, alpha: 0.15,
          duration: 780, yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
        });
      }
      if (c.emerg) {
        c.emerg.setVisible(on && !c.taken);
        if (on) c.emerg.setPosition(c.core.x, c.core.y);
      }
    },
    /** 读条圆环：0 不画；>0 画一段顺时针圆弧（不新增 HUD，进度就长在魂晶身上） */
  paintCrystalCharge: function (c, ratio) {
      if (!c || !c.core || !c.core.active) return;
      ratio = clamp(ratio || 0, 0, 1);
      if (ratio <= 0) {
        if (c.chargeGfx) c.chargeGfx.setVisible(false);
        return;
      }
      if (!c.chargeGfx) {
        c.chargeGfx = this.add.graphics().setDepth(7);
      }
      var g = c.chargeGfx;
      g.setVisible(true);
      g.clear();
      g.setPosition(c.core.x, c.core.y);
      g.lineStyle(3, 0xffffff, 0.9);
      g.beginPath();
      g.arc(0, 0, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
      g.strokePath();
      g.lineStyle(1, CRYSTAL_KINDS[c.kind].color, 0.5);
      g.beginPath();
      g.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
      g.strokePath();
    },
    /** 玩家身边有没有活着的敌人（读条会被贴近的怪打断） */
  enemyNearHero: function (radius) {
      var h = this.hero;
      if (!h) return false;
      for (var i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i];
        if (!e || !e.alive || !e.sprite) continue;
        if (Math.abs(e.sprite.x - h.x) <= radius && Math.abs(e.sprite.y - h.y) <= radius) return true;
      }
      return false;
    },
    /**
     * v2.9 P1：停留触发读条拾取
     * ------------------------------------------------------------
     * 靠近魂晶 → 站住 0.2s 开始读条 → 读条 0.6s 完成。
     * 移动 / 受击 / 敌人贴近都会打断（并把进度清零）。
     * 快速跑过（不停留）不会开始读条 —— 这就是"不拿"的表达，
     * 键鼠与触屏完全一致，不需要任何新按键。
     * 实现要点：判定用"位置变化速度 < 阈值"，不要用"没有输入" ——
     * 摇杆回中但有惯性时会误判（施工清单 §9.2）。
     */
  updateCrystals: function (dt) {
      var h = this.hero, self = this;
      dt = (typeof dt === 'number' && dt > 0) ? dt : 16.7;
      if (!this.crystals || !this.crystals.length) {
        if (this.crystalHint && this.crystalHint.visible) this.crystalHint.setVisible(false);
        return;
      }
      var hintFor = null;
      var hintRatio = 0;
      var still = Math.abs(h.body.velocity.x) <= CRYSTAL.stillSpeed &&
        Math.abs(h.body.velocity.y) <= CRYSTAL.stillVy;
      var enemyNear = this.enemyNearHero(CRYSTAL.enemyNear);
      var hurtLock = this.time.now < (this._hurtAt || 0) + CRYSTAL.hurtLock;
      var canChannel = still && !enemyNear && !hurtLock && !this.diving && !this.heroDead && !this.mapOpen;

      this.crystals.forEach(function (c) {
        if (c.taken || !c.core || !c.core.active) return;
        var dx = Math.abs(c.core.x - h.x), dy = Math.abs(c.core.y - (h.y - 26));
        var inRange = dx <= CRYSTAL.pickupX && dy <= CRYSTAL.pickupY;

        // 浮空钥匙：没有平台可站，读条不可能完成 —— 改成"跳跃触碰即收"
        if (inRange && c.airborne) {
          c.taken = true;
          self.takeCrystal(c);
          return;
        }

        if (!inRange) {
          // 离开拾取范围：读条清零（不拿就是不拿，不需要"取消"操作）
          if (c.chargeMs > 0 && self.collapse) self.collapse.stats.interrupts++;
          c.stillMs = 0;
          c.chargeMs = 0;
          self.paintCrystalCharge(c, 0);
        } else if (!TOGGLES.channel) {
          // 回退：没有读条 —— 进范围直接拾取（2.8 的手感）
          c.taken = true;
          self.takeCrystal(c);
          return;
        } else if (canChannel) {
          if (c.chargeMs <= 0) {
            c.stillMs += dt;
            if (c.stillMs >= CRYSTAL.stayMs) c.chargeMs = 1;
          } else {
            c.chargeMs += dt;
          }
        } else {
          // 移动 / 受击 / 怪贴近：打断并清零
          if (c.chargeMs > 0 && self.collapse) self.collapse.stats.interrupts++;
          c.stillMs = 0;
          c.chargeMs = 0;
        }

        var ratio = c.chargeMs > 0 ? c.chargeMs / CRYSTAL.channelMs : 0;
        self.paintCrystalCharge(c, ratio);
        if (inRange && (!hintFor || ratio > hintRatio)) { hintFor = c; hintRatio = ratio; }

        // 发亮 + 低血急救环：低血时每帧同步一次（血条变化后外观立刻跟上）
        var near = dx <= CRYSTAL.nearX && dy <= CRYSTAL.nearY;
        if (near !== c.near || self.crystalLowHp()) {
          c.near = near;
          self.paintCrystal(c, near);
        }

        if (c.chargeMs >= CRYSTAL.channelMs) {
          c.taken = true;
          self.takeCrystal(c);
        }
      });

      if (this.crystalHint) {
        var show = !!hintFor;
        if (this.crystalHint.visible !== show) this.crystalHint.setVisible(show);
        if (show) {
          var kd = CRYSTAL_KINDS[hintFor.kind];
          var low = this.crystalLowHp();
          var label = hintFor.airborne
            ? '浮空魂晶'
            : (hintRatio > 0
              ? ('拾取中 ' + Math.round(hintRatio * 100) + '%')
              : (low && hintFor.kind === 'blue' ? '救命' : kd.name));
          // 只在内容真的变了才重排文字：setColor / setFontSize 每帧调用会白白重画
          var hkey = label + '|' + (low ? 1 : 0) + '|' + hintFor.kind;
          if (this._crystalHintKey !== hkey) {
            this._crystalHintKey = hkey;
            this.crystalHint.setText(label);
            this.crystalHint.setFontSize(low ? 14 : 12);
            this.crystalHint.setColor(low ? '#7fe8a0' : kd.text);
          }
          this.crystalHint.setPosition(hintFor.core.x, hintFor.core.y + 20);
        }
      }
    },
    /**
     * 拾取结算（v2.9 P1：三色 + 单颗收益上调）
     *  · 蓝：低血 → 急救回血；否则 金币 / 护盾 二选一
     *  · 深渊：强效（大量金币 + 护盾 + 少量回血），代价是房间内敌人强化
     *  · 腐化：请宿主发 1 件遗物 + 1 条诅咒；宿主没接就折成金币（避免"捡了没反应"）
     */
  takeCrystal: function (c) {
      var h = this.hero, out = '', color = CRYSTAL_KINDS.blue.text;
      var kind = (c && c.kind) || 'blue';
      var kd = CRYSTAL_KINDS[kind];
      var lowHp = this.crystalLowHp();

      if (kind === 'corrupt') {
        color = kd.text;
        var res = hasBridge('corruptCrystal')
          ? callBridge('corruptCrystal', { floor: this.floor, x: c.core.x, y: c.core.y })
          : null;
        if (res && res.ok) {
          out = '腐化魂晶 · 遗物「' + (res.relicName || '未知') + '」 · 诅咒 +1';
          if (res.curseName) out += '（' + res.curseName + '）';
        } else {
          var cg = Math.round((CRYSTAL.points + this.floor) * 3);
          this.points += cg;
          // 3.0.2 · §1.9：腐化魂晶折成的金币
          this.pushGainFeed([{ text: '+' + cg + ' 金币（腐化魂晶）', color: '#ffd76a' }]);
          out = '腐化魂晶 · 金币 +' + cg;
        }
      } else if (kind === 'abyss') {
        color = kd.text;
        var ag = 8 + this.floor * 2;
        this.points += ag;
        // 3.0.2 · §1.9：深渊魂晶（金币；护盾与回血由 addShield / healHero 各自记账）
        this.pushGainFeed([{ text: '+' + ag + ' 金币（深渊魂晶）', color: '#ffd76a' }]);
        this.addShield(Math.round(CRYSTAL.shield * 1.6), null);
        this.healHero(Math.max(4, Math.round(h.maxHp * 0.12)), true);
        out = '深渊魂晶 · 金币 +' + ag + ' · 护盾 +' + Math.round(CRYSTAL.shield * 1.6);
        this.empowerRoomEnemies();
      } else if (lowHp) {
        var heal = Math.max(CRYSTAL.healMin, Math.round(h.maxHp * CRYSTAL.healPct));
        var real = this.healHero(heal, true);
        out = '急救 · 生命 +' + (real > 0 ? real : heal);
        color = '#7fd6a0';
      } else if (Math.random() < 0.5) {
        var g = CRYSTAL.points + this.floor;
        this.points += g;
        // 3.0.2 · §1.9：普通魂晶的金币分支
        this.pushGainFeed([{ text: '+' + g + ' 金币（魂晶）', color: '#ffd76a' }]);
        out = '魂晶 · 金币 +' + g;
        color = '#ffd76a';
      } else {
        this.addShield(CRYSTAL.shield, null);
        out = '魂晶 · 护盾 +' + CRYSTAL.shield;
        color = '#5fd0e0';
      }

      // ===== P4：收集类目标（塌陷回廊的钥匙）=====
      if (this.roomObjective && this.roomObjective.type === 'collect') {
        if (this.collapse) this.onCollapseCollect();
        else {
          this.roomObjective.got = Math.min(this.roomObjective.need, this.roomObjective.got + 1);
          if (this.roomObjective.got >= this.roomObjective.need) this.roomObjective.done = true;
        }
        if (c.isKey) {
          var oo = this.roomObjective, runes = '';
          for (var ri2 = 0; ri2 < oo.need; ri2++) runes += (ri2 < oo.got ? '◆' : '◇');
          out += '　' + runes;
        }
      }

      this.showFloat(h.x, h.y - 96, out, color, 19);
      sfx('crystal');
      this.spark(c.core.x, c.core.y, kd.color);
      // 拾取爆发：双环 + 四散火星，让这一下有分量
      var ring = this.add.circle(c.core.x, c.core.y, 6, kd.color, 0.35).setDepth(11);
      ring.setStrokeStyle(2, 0xffffff, 0.9);
      this.tweens.add({ targets: ring, radius: 46, alpha: 0, duration: 260, onComplete: function () { ring.destroy(); } });
      for (var i = 0; i < 4; i++) this.spark(c.core.x + rnd(-16, 16), c.core.y + rnd(-16, 16), kd.color);
      this.cleanCrystalFx(c);
      var core = c.core;
      this.tweens.add({
        targets: core, y: core.y - 26, alpha: 0, scaleX: 2, scaleY: 2, duration: 240,
        onComplete: function () { core.destroy(); }
      });
      this.refreshHud();
      this.checkFloorClear(true);   // P4 的 collect 目标：拿到钥匙立刻重判开门
      return out;
    },
    /** 深渊魂晶的代价：房间内所有敌人强化（血量 +20%、攻击 +15%） */
  empowerRoomEnemies: function () {
      var n = 0;
      this.enemies.forEach(function (e) {
        if (!e || !e.alive) return;
        e.maxHp = Math.round(e.maxHp * 1.2);
        e.hp = Math.min(e.maxHp, Math.round(e.hp * 1.2) + 1);
        e.atk = Math.round(e.atk * 1.15);
        n++;
      });
      // 之后刷出来的怪也要吃同一份加成：塌陷 / 守点房是持续刷怪的，
      // 原来只有"当时场上"的怪被强化，玩家等一批新怪进来就把深渊魂晶的代价白拿了。
      // 上限 3 层（连续拿 3 颗深渊魂晶 ≈ ×1.73 血量），避免刷起来叠成不可玩。
      this._roomEmpower = Math.min(3, (this._roomEmpower || 0) + 1);
      if (n > 0) {
        this.showCenter('深渊之力涌动 · 敌人强化', '#c79aff');
        this.refreshHud();
      }
    },
  cleanCrystalFx: function (c) {
      if (!c) return;
      if (c.spin) c.spin.remove();
      if (c.bob) c.bob.remove();
      if (c.glow) c.glow.destroy();
      if (c.chargeGfx) { c.chargeGfx.destroy(); c.chargeGfx = null; }
      if (c.emergTween) { c.emergTween.remove(); c.emergTween = null; }
      if (c.emerg) { c.emerg.destroy(); c.emerg = null; }
    },
  clearCrystals: function () {
      if (!this.crystals) return;
      var self = this;
      this.crystals.forEach(function (c) {
        self.cleanCrystalFx(c);
        if (c.core) c.core.destroy();
      });
      this.crystals = [];
    },
    /** 目标物底衬：圆角形体 + 顶部内高光 + 语义色描边（全引擎同一套"厚度"语言） */
  paintGoalBody: function (g, x, y, w, h, fill, accent, r, opts) {
      opts = opts || {};
      g.fillStyle(fill, opts.fillAlpha != null ? opts.fillAlpha : 0.95);
      g.fillRoundedRect(x, y, w, h, r);
      // 顶部内高光：引擎里凡是"有厚度"的面都有这一条（面板 / 胶囊 / 血条）
      if (opts.gloss !== false) {
        g.fillStyle(0xffffff, 0.10);
        g.fillRoundedRect(x + 2, y + 2, w - 4, Math.max(2, h * 0.16), Math.max(1, r - 1));
      }
      if (opts.line !== false) {
        g.lineStyle(opts.lineW || 1, accent, opts.lineAlpha != null ? opts.lineAlpha : 0.55);
        g.strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0.5, r - 0.5));
      }
    },
    /** 宝箱：箱体 + 檐口式箱盖 + 盖缝 + 锁扣 */
  paintGoalChest: function (g, accent) {
      this.paintGoalBody(g, -30, -4, 60, 32, 0x5a4110, accent, 6);
      this.paintGoalBody(g, -33, -23, 66, 20, 0x7a5a16, accent, 8);
      g.fillStyle(0x2a1e06, 0.85);
      g.fillRect(-30, -6, 60, 3);                       // 盖缝
      this.paintGoalBody(g, -6, -11, 12, 14, 0xe8c25a, 0xffe8a0, 3, { lineAlpha: 0.85 });
      g.fillStyle(0x3a2a08, 1);
      g.fillCircle(0, -4, 2);                           // 锁孔
    },
    /** 祭坛：三级台座 + 悬浮宝珠（外辉光 → 内芯 → 高光点） */
  paintGoalShrine: function (g, accent) {
      this.paintGoalBody(g, -30, 6, 60, 20, 0x123f3a, accent, 5);
      this.paintGoalBody(g, -22, -8, 44, 16, 0x17524c, accent, 5);
      this.paintGoalBody(g, -14, -20, 28, 13, 0x1d6a62, accent, 4);
      g.fillStyle(accent, 0.5);
      g.fillRoundedRect(-16, -21, 32, 2, 1);            // 台面辉光线
      g.fillStyle(accent, 0.16); g.fillCircle(0, -44, 17);
      g.fillStyle(accent, 0.42); g.fillCircle(0, -44, 11);
      g.fillStyle(0xffffff, 0.85); g.fillCircle(0, -44, 6);
      g.fillStyle(0xffffff, 0.9); g.fillCircle(-2.5, -46.5, 2);
    },
    /** 商店：立柱 + 台面 + 三件小商品 + 三段条纹遮阳篷 */
  paintGoalShop: function (g, accent) {
      this.paintGoalBody(g, -30, -8, 6, 36, 0x17402a, accent, 2, { lineAlpha: 0.3, gloss: false });
      this.paintGoalBody(g, 24, -8, 6, 36, 0x17402a, accent, 2, { lineAlpha: 0.3, gloss: false });
      this.paintGoalBody(g, -38, 8, 76, 20, 0x1c4a2a, accent, 5);
      g.fillStyle(0x8ae8a8, 0.9); g.fillRoundedRect(-26, 0, 12, 9, 2);
      g.fillStyle(0xf0d06a, 0.9); g.fillRoundedRect(-8, 0, 12, 9, 2);
      g.fillStyle(0x5fd0e0, 0.9); g.fillRoundedRect(10, 0, 12, 9, 2);
      var y0 = -30, w = 24;
      for (var i = 0; i < 3; i++) {
        g.fillStyle(i % 2 ? 0x2f7a4a : 0x9af0b8, 1);
        g.fillRoundedRect(-36 + i * w, y0, w, 14, 3);
      }
      g.fillStyle(0xffffff, 0.10);
      g.fillRoundedRect(-36, y0 + 1, 72, 4, 2);
      g.lineStyle(1, accent, 0.45);
      g.strokeRoundedRect(-36.5, y0 - 0.5, 73, 15, 4);
    },
    /** 休整点：一圈石 + 交叉木柴 + 三层火焰 */
  paintGoalRest: function (g, accent) {
      var stones = [[-26, 20], [-13, 24], [2, 25], [16, 23], [27, 18]];
      stones.forEach(function (p) {
        g.fillStyle(0x3a4266, 1); g.fillCircle(p[0], p[1], 6);
        g.fillStyle(0xffffff, 0.08); g.fillCircle(p[0] - 1.5, p[1] - 2, 2.6);
      });
      g.save(); g.translateCanvas(0, 12); g.rotateCanvas(-0.5);
      this.paintGoalBody(g, -16, -3, 32, 6, 0x2a3150, accent, 3, { lineAlpha: 0.35, gloss: false });
      g.restore();
      g.save(); g.translateCanvas(0, 12); g.rotateCanvas(0.5);
      this.paintGoalBody(g, -16, -3, 32, 6, 0x333c60, accent, 3, { lineAlpha: 0.35, gloss: false });
      g.restore();
      g.fillStyle(0xe86878, 0.30); g.fillCircle(0, -6, 19);     // 外焰
      g.fillStyle(0xffb347, 0.72); g.fillCircle(0, -10, 13);    // 中焰
      g.fillStyle(0xffe8a0, 0.92); g.fillCircle(0, -14, 7);     // 内焰
      g.fillStyle(0xffffff, 0.9); g.fillCircle(0, -16, 3);      // 芯
    },
    /** 事件：两块错位石框夹出的竖直裂隙（暗底 + 亮芯 + 外泄光点） */
  paintGoalRift: function (g, accent) {
      this.paintGoalBody(g, -26, -34, 24, 68, 0x2a2416, accent, 7, { lineAlpha: 0.4 });
      this.paintGoalBody(g, 2, -34, 24, 68, 0x2a2416, accent, 7, { lineAlpha: 0.4 });
      g.fillStyle(0x0a0710, 1);    g.fillRoundedRect(-9, -30, 18, 60, 9);
      g.fillStyle(accent, 0.55);   g.fillRoundedRect(-5, -24, 10, 46, 5);
      g.fillStyle(0xfff3c0, 0.9);  g.fillRoundedRect(-2, -16, 4, 28, 2);
      g.fillStyle(accent, 0.5);
      g.fillRoundedRect(-30, -12, 5, 5, 1.5);
      g.fillRoundedRect(25, -20, 5, 5, 1.5);
      g.fillRoundedRect(21, 10, 4, 4, 1.2);
    },
    /** 非战斗房间的目标物：宝箱 / 祭坛 / 商店 / 休整点 / 事件点 */
  spawnRoomGoal: function (roomType) {
      // ⚠️ 只有这五种才生成目标物 —— 战斗房（enemy / elite / mirror / boss / start）
      //    必须直接返回。原实现靠"五个 else if 都不命中就什么都不做"隐式做到这一点，
      //    重画时若把最后一种写成 `else`，就会给**所有**房间都塞一个裂隙，
      //    战斗房中央凭空多出一坨（这是重画过程中真实踩到并修掉的一个回归）。
      if (!GOAL_KINDS[roomType]) return;
      var def = ROOM_TYPES[roomType];
      if (!def) return;
      var x = Math.round(this.levelWidth * 0.58);
      var y = this.groundY - 26;
      // 语义色与地图节点 / HUD 同源（ROOM_TYPES[type].center），三处不会再各写各的
      var accent = parseInt(String(def.center).replace('#', ''), 16);

      var root = this.add.container(x, y).setDepth(6);
      var parts = [];

      // 地面投影：让它"站"在地上，而不是浮在背景上
      var shadow = this.add.ellipse(0, 27, 78, 15, 0x04060f, 0.45);
      root.add(shadow);

      // 辉光：语义色柔光（复用引擎的 glowTexture，替代 CSS 的 box-shadow 光晕）
      var glow = this.add.image(0, 2, glowTexture(this))
        .setTint(accent).setAlpha(0.30).setDisplaySize(168, 124);
      root.add(glow); parts.push(glow);

      var body = this.add.container(0, 0);
      root.add(body);

      var art = this.add.graphics();
      body.add(art); parts.push(art);
      if (roomType === 'treasure') this.paintGoalChest(art, accent);
      else if (roomType === 'shrine') this.paintGoalShrine(art, accent);
      else if (roomType === 'shop') this.paintGoalShop(art, accent);
      else if (roomType === 'rest') this.paintGoalRest(art, accent);
      else this.paintGoalRift(art, accent);   // 走到这里一定是 event（上面的 GOAL_KINDS 已把关）

      // 标签：胶囊底 + 文字（与引擎的胶囊 / 卡片语言一致，不再是裸文字）
      var label = this.add.text(0, 0, def.name.replace('房间', '') + ' · ' + (GOAL_HINT[roomType] || '走近查看'), {
        fontFamily: FONT, fontSize: '12px', color: def.center, fontStyle: 'bold'
      }).setOrigin(0.5);
      label.setShadow(0, 1, '#04060f', 4, false, true);
      var lw = Math.round(label.width) + 20, lh = 22;
      var plate = this.add.graphics();
      plate.fillStyle(UI.box, 0.86);
      plate.fillRoundedRect(-lw / 2, -lh / 2, lw, lh, lh / 2);
      plate.fillStyle(0xffffff, 0.03);
      plate.fillRoundedRect(-lw / 2 + 1, -lh / 2 + 1, lw - 2, 4, 2);
      plate.lineStyle(1, accent, 0.30);
      plate.strokeRoundedRect(-lw / 2 + 0.5, -lh / 2 + 0.5, lw - 1, lh - 1, lh / 2 - 0.5);
      var holder = this.add.container(0, -78, [plate, label]);
      root.add(holder); parts.push(plate);

      // 待交互的呼吸感：辉光脉动 + 本体轻微浮动（标签固定，读起来更稳）
      var glowTween = this.tweens.add({
        targets: glow, alpha: 0.15, scaleX: 0.86, scaleY: 0.86,
        duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
      });
      var bobTween = this.tweens.add({
        targets: body, y: -4, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
      });

      this.roomGoal = {
        kind: roomType, done: false, x: x, y: y,
        obj: root,          // 兼容字段（"已使用"的表现改走 markGoalUsed）
        extra: null,        // 旧字段：新画法把所有部件都收在 root 里
        glow: glow, label: label, holder: holder,
        parts: parts, tweens: [glowTween, bobTween]
      };
    },
    /**
     * 目标物「已使用」的表现
     * ------------------------------------------------------------
     * 旧写法是 `obj.setFillStyle(0x3a3a44)` —— 只对纯色矩形成立。
     * 重画后主体是 Graphics + Container，改成：熄灭辉光、停掉呼吸、整体压暗、标签转灰。
     */
  markGoalUsed: function (g) {
      if (!g || g.used) return;
      g.used = true;
      if (g.tweens) {
        var self = this;
        g.tweens.forEach(function (t) { try { t.stop(); } catch (e) { /* 忽略 */ } });
        try { self.tweens.killTweensOf(g.glow); } catch (e) { /* 忽略 */ }
      }
      if (g.glow) g.glow.setVisible(false);
      if (g.parts) {
        g.parts.forEach(function (p) {
          if (p && p.setAlpha) p.setAlpha(0.34);
        });
      }
      if (g.label) { g.label.setText('已使用'); g.label.setColor(UI.muted); g.label.setAlpha(1); }
    },
    /** 触碰宝箱 / 祭坛的结算 */
  resolveRoomGoal: function () {
      var g = this.roomGoal;
      if (!g || g.done) return;
      // 商店 / 休整点 / 事件：引擎不出自己的结算，交给宿主开面板。
      // 处理完由宿主调 API.finishRoomGoal() 收尾 —— 在那之前传送门不开，
      // 避免「面板还没处理，门已经开了」这种能把玩家卡住的中间态。
      // 祭坛（shrine）只在**宿主接了 roomAction** 时交出去 ——
      // 经典模式要用它做「献祭生命解除诅咒」；试炼没接 bridge，
      // 必须保持引擎原有的「走近祈祷回血」行为不变。
      var hostOwnsShrine = (g.kind === 'shrine' && hasBridge('roomAction'));
      if (g.kind === 'shop' || g.kind === 'rest' || g.kind === 'event' || hostOwnsShrine) {
        if (g.awaiting) return;
        g.awaiting = true;
        this.notifyRoomAction(g.kind, g);
        return;
      }
      g.done = true;
      if (g.kind === 'chest') {
        var gain = 8 + this.floor * 3;
        if (this.hasCurse('贪婪')) gain = Math.max(1, Math.round(gain * 0.5));   // 诅咒：贪婪
        this.points += gain;
        var bonus = '';
        if (Math.random() < 0.45) { this.hero.potions++; bonus = ' · 药水 +1'; }
        // 3.0.2 · §1.9：开箱金币 / 药水进字幕
        var chestFeed = [{ text: '+' + gain + ' 金币（宝箱）', color: '#ffd76a' }];
        if (bonus) chestFeed.push({ text: '+1 药水（宝箱）', color: '#ffb347' });
        this.pushGainFeed(chestFeed);
        this.showFloat(g.x, g.y - 70, '+' + gain + bonus, '#ffd76a', 20);
        this.showCenter('宝箱开启 · 金币 +' + gain + bonus, '#ffd76a');
        this.spark(g.x, g.y - 30, 0xffd76a);
        sfx('chest');
        this.time.delayedCall(140, function () { sfx('coin'); });
      } else {
        var heal = Math.round(this.hero.maxHp * 0.35);
        var before = this.hero.hp;
        this.healHero(heal, true);
        var real = Math.round(this.hero.hp - before);
        this.showCenter(real > 0 ? ('祭坛祈祷 · 生命 +' + real) : '祭坛祈祷 · 生命已满，获得 3 金币', '#7fe8d8');
        if (real <= 0) {
          this.points += 3;
          // 3.0.2 · §1.9：满血祈祷折成的 3 金币也要记一笔
          this.pushGainFeed([{ text: '+3 金币（祭坛）', color: '#ffd76a' }]);
        }
        this.spark(g.x, g.y - 60, 0x7fe8d8);
        sfx('heal');
      }
      if (g.extra) g.extra.destroy();
      this.markGoalUsed(g);          // 重画后"已使用"的表现统一走这里（旧写法是 obj.setFillStyle）
      this.refreshHud();
      this.checkFloorClear();
    },
    /**
     * 宿主处理完非战斗房间（关掉画内面板）后调用：收尾并开放传送门
     * 商店 / 休整点 / 事件房只有走到这里才算「清空」，isRoomCleared 才放行。
     */
  finishRoomGoal: function () {
      var g = this.roomGoal;
      if (!g || g.done) return false;
      g.done = true;
      g.awaiting = false;
      if (g.extra) g.extra.destroy();
      this.markGoalUsed(g);          // 重画后"已使用"的表现统一走这里
      this.refreshHud();
      this.checkFloorClear();
      return true;
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.拾取 = {
    CRYSTAL: CRYSTAL,
    CRYSTAL_KINDS: CRYSTAL_KINDS,
    GOAL_HINT: GOAL_HINT,
    GOAL_KINDS: GOAL_KINDS,
    方法集: 方法集
  };
  for (var __k in P["拾取"]) {
    if (Object.prototype.hasOwnProperty.call(P["拾取"], __k)) P._符号表[__k] = P["拾取"][__k];
  }
  P._模块.push("拾取");
  P._接线.push(function (表) {
    FONT = 表.FONT;
    ROOM_TYPES = 表.ROOM_TYPES;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    callBridge = 表.callBridge;
    clamp = 表.clamp;
    glowTexture = 表.glowTexture;
    hasBridge = 表.hasBridge;
    rnd = 表.rnd;
    sfx = 表.sfx;
  });

})(window.深渊, window.深渊.表现2D);
