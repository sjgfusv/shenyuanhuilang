// 模块：表现2D/机制   职责：塌陷 / 守点 / 限时三套房间机制 + 竖塔陷阱
// 依赖：房间生成     暴露：深渊.表现2D.机制
// 事件：订阅 帧 — 发布 机制成功 / 失败

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CHAIN, DIVE, DODGE, FONT, FURY, GUARD,
      LINK, PIT, RANGED_ATTACK, STAMINA, TEX, TOGGLES,
      TOWER, UI, clamp, nonCombatRoom, poolForFloor, ri,
      rnd, sfx, state;
  P._外部["机制"] = ["CHAIN","DIVE","DODGE","FONT","FURY","GUARD","LINK","PIT","RANGED_ATTACK","STAMINA","TEX","TOGGLES","TOWER","UI","clamp","nonCombatRoom","poolForFloor","ri","rnd","sfx","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CHAIN = 表.CHAIN;
    DIVE = 表.DIVE;
    DODGE = 表.DODGE;
    FONT = 表.FONT;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    LINK = 表.LINK;
    PIT = 表.PIT;
    RANGED_ATTACK = 表.RANGED_ATTACK;
    STAMINA = 表.STAMINA;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    TOWER = 表.TOWER;
    UI = 表.UI;
    clamp = 表.clamp;
    nonCombatRoom = 表.nonCombatRoom;
    poolForFloor = 表.poolForFloor;
    ri = 表.ri;
    rnd = 表.rnd;
    sfx = 表.sfx;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  // 机关陷阱（3.0 议题二 · §2.7~2.8）—— **只在竖塔里做**，横向房间一行不动
  // ------------------------------------------------------------
  // 为什么不能照搬落石：`spawnRockfall` 的 warnMs 是 600ms，而玩家跑速 250px/s ——
  // 600ms 能跑 150px，所以落石**永远打不到人**。它实际的作用是"把玩家从这一块赶走"，
  // 是区域封锁，不是伤害。陷阱要有用，必须打破玩家的四条预测模型：
  //   ①"有预警我就躲得开" → 预警可以只给一半（只有声音 / 只在视野外）
  //   ②"陷阱在固定位置"   → 位置每局重掷，不能背板
  //   ③"陷阱在地面上"     → 来自脚下、头顶、侧面
  //   ④"陷阱 = 伤害"     → 也可以是位移（把你打到下一层）
  // 并且必须同时做到三件事（§2.7 的三层模型）：
  //   ① 惊喜（第一次遇到时预警在视野盲区）② 知识（中招一次后能认出征兆）
  //   ③ 技术（征兆 + 短预警：够反应，但不能犹豫）
  // **红线：不做纯随机伤害。** 被阴了应该觉得"我漏看了线索"，不是"这游戏乱来"。
var TRAP = {
    chance: 0.60,        // 每层 60% 有陷阱（作者已定 D5）
    doubleChance: 0.20,  // 有陷阱时 20% 是两个（先掷有没有 → 再掷几个 → 再掷哪个）
    cooldown: 3000,      // 同一陷阱触发后 3s 内不再触发（防止连续吃同一招）
    // 权重 = "已经确定这一层有陷阱，且只放一个"时五种里抽中哪个（合计 100）
    // ⚠️ 口径：不是"每层独立掷五次"，否则会算出"一层里可能同时有三个陷阱"
    kinds: {
      // ① 穿刺：脚下刺上来。预警是"视觉盲区"（玩家的注意力在水平方向的怪上，脚下没人看）
      spike: { warn: 250, dmgPct: 0.60, w: 48, stay: 600, knock: 90, weight: 25 },
      // ② 坠物：头顶砸下来。预警**只有声音**（玩家看不到上层，落石有阴影是因为它在你视野内）
      fall:  { warn: 350, dmgPct: 0.80, w: 64, stay: 0, knock: 170, weight: 25 },
      // ③ 落板：站久了会塌。**不伤害**，但把人掉到下一层 —— 唯一一个"惩罚犹豫"的陷阱
      plate: { warn: 500, dmgPct: 0, w: 96, stay: 2500, decay: 0.5, knock: 0, weight: 17 },
      // ④ 夹击门：上下合拢。0.45s / 80px 才是"能跑出去"的组合（120px 时 0.4s 跑不出去）
      press: { warn: 450, dmgPct: 1.00, w: 80, stay: 400, stun: 600, knock: 140, weight: 13 },
      // ⑤ 暗箭：侧墙射的。竖塔的墙是新东西 —— 玩家不知道墙上会长机关
      arrow: { warn: 300, dmgPct: 0.50, w: 0, stay: 0, once: true, knock: 120, weight: 20 }
    }
  };

var MECHANIC = {
    minFloor: 3,
    rates: { collapse: 0.15, hold: 0.10, timed: 0.10 },
    names: { collapse: '塌陷', hold: '守点', timed: '限时' },
    /**
     * 教学三连（2.9.2 · F2）：第 3 / 4 / 5 层各固定教一种。
     * 玩家第一次见到新玩法是"被安排好的"，不是抽奖 —— 之后才进随机池。
     * 每层只教一次（本层已有机制房就不再强制）。
     */
    teach: { 3: 'collapse', 4: 'hold', 5: 'timed' },
    /**
     * 每层保底（2.9.2 · F2）：从这一层起，每层至少 1 间机制房。
     * 原来的"每 5 层保底一次"实测只有 0.74 间/层，机制房比玩家以为的稀疏得多；
     * 保底时优先选**本层还没出现过的**机制（见 pickGuaranteedMechanic）。
     */
    guaranteeFromFloor: 3,
    /**
     * 不挂机制的房间类型（2.9.1）
     *   boss          层主房要打层主，机制房会设 noEnemies 把层主挤掉
     *   start         进层缓冲房（1~3 只杂兵），挂机制等于"一进门就得处理地形"
     *   elite/mirror  这两种房的全部意义就是那一个怪；noEnemies 会让精英 / 镜像消失，
     *                 而清房后宿主仍按房型发「精英遗物」—— 没打精英却拿精英奖励
     */
    noMechanicRooms: { boss: 1, start: 1, elite: 1, mirror: 1 },
    // 回退开关（方案 §11）：关掉后该骨架不再被抽成塌陷房（回到"塌陷只能挂平厅"）
    collapseOnDouble: true,
    collapseOnBridge: true
  };

var MECH_DIFF = {
    easy: {
      collapse: { segments: 6, interval: 5500, warn: 1000, need: 2, enemies: 2 },
      hold: { waves: 3, waveMul: 0.7, dur: 14000, hp: 80, mul: 0.85 },
      timed: { need: 36000 }
    },
    normal: {
      collapse: { segments: 8, interval: 4000, warn: 800, need: 3, enemies: 3 },
      hold: { waves: 3, waveMul: 1.0, dur: 16000, hp: 100, mul: 1.0 },
      timed: { need: 30000 }
    },
    hard: {
      collapse: { segments: 9, interval: 3400, warn: 700, need: 3, enemies: 4 },
      hold: { waves: 3, waveMul: 1.3, dur: 18000, hp: 125, mul: 1.25 },
      timed: { need: 26000 }
    },
    hell: {
      collapse: { segments: 10, interval: 2800, warn: 600, need: 4, enemies: 4 },
      hold: { waves: 3, waveMul: 1.6, dur: 20000, hp: 150, mul: 1.5 },
      timed: { need: 22000 }
    },
    custom: {
      collapse: { segments: 8, interval: 4000, warn: 800, need: 3, enemies: 3 },
      hold: { waves: 3, waveMul: 1.0, dur: 16000, hp: 100, mul: 1.0 },
      timed: { need: 30000 }
    }
  };

var CORE = {
    meleeRange: 56,          // 近战怪进这个距离就开始前摇
    rangedMin: 260, rangedMax: 340,
    hitCd: 300,              // 0.3s 结算间隔（防一帧多段）
    dmgNormal: 6, dmgElite: 9, dmgShooter: 4,
    shieldMul: 0.5,          // 玩家在圈内 → 核心受伤减半
    shrinkAt: 0.6,           // 袭击进度 60% 起护罩收缩
    shrinkMul: 0.8,
    waveWarn: 800,           // 每波前 0.8s 预警（圈边闪 3 下 + 两侧裂纹）
    queueCd: 350,            // 排队补怪：0.35s 一只（"涌进来"而不是"一次刷满"）
    spawnMin: 260, spawnMax: 520,
    waveAt: [0, 0.25, 0.5],  // 袭击进度 0% / 25% / 50% 各一波
    flyerFromFloor: 6,
    idleCheck: 3000,         // 挂机判定窗口
    idlePct: 0.01,           // 每次扣 1% 最大生命（不致死，最低留 1）
    reward: { perfect: 1.5, normal: 1.0, narrow: 0.6 },
    // 2.9.4 H4：普通基准第 3 层 5 只 → 第 15 层 15 只，难度只改乘数
    waveCurve: { lo: 5, hi: 15, floorLo: 3, floorHi: 15 }
  };

var MECH_BASE = {
    staminaMax: STAMINA.max,
    staminaRegen: STAMINA.regen,
    dodgeInvuln: DODGE.invuln,
    dodgeSpeed: DODGE.speed,
    dodgePerfect: DODGE.perfect,
    dodgeSharp: DODGE.sharp,
    dodgeSharpMult: DODGE.sharpMult,
    dodgeAirDrag: DODGE.airDrag,
    guardPerfect: GUARD.perfect,
    guardCounterMult: GUARD.counterMult,
    guardShieldGain: GUARD.shieldGain,
    chainWindow: CHAIN.window,
    chainSweepMult: CHAIN.sweepMult,
    diveMult: DIVE.mult,
    diveBuryChance: DIVE.buryChance,
    furyGainKill: FURY.gainKill,
    furyGainChain: FURY.gainChain,
    furyGainPerfect: FURY.gainPerfect,
    furyGainHurt: FURY.gainHurt,
    furyGainHit: { normal: FURY.gainHit.normal, elite: FURY.gainHit.elite, mirror: FURY.gainHit.mirror, boss: FURY.gainHit.boss },
    linkMax: LINK.max,
    linkDmgMult: LINK.dmgMult,
    ranged: {
      // cd 也要存基准：连珠（2.9.2 F7）会按比例缩短连射间隔，没有基准就会越叠加越短
      ranger: { cd: RANGED_ATTACK.ranger.cd, pierce: RANGED_ATTACK.ranger.pierce, speed: RANGED_ATTACK.ranger.speed, homing: 0 },
      mage: { cd: RANGED_ATTACK.mage.cd, pierce: RANGED_ATTACK.mage.pierce, speed: RANGED_ATTACK.mage.speed, homing: RANGED_ATTACK.mage.homing || 0 },
      sage: { cd: RANGED_ATTACK.sage.cd, pierce: RANGED_ATTACK.sage.pierce, speed: RANGED_ATTACK.sage.speed, homing: 0 }
    }
  };

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /**
     * 2.9 新增画布元素的比例系数（0.8~1.2，720 高为基准）
     * ------------------------------------------------------------
     * 施工清单 §9.1 要求「按视口比例自适应，不写死像素」，但游戏本体是固定像素风格，
     * 整体按比例缩放反而破坏观感 —— 所以只给 **2.9 新增的这几件**用：
     *   守点圈半径、塌陷预警层高度、门上的符文凹槽。
     * 它们原来都是写死值，同一间房在 360 和 720 高上占屏比例差一倍，
     * 判定宽严、遮挡关系都会跟着变（用户反馈的"圈压进 HUD"就是这里来的）。
     */
  mechScale: function () {
      return clamp((this.scale.height || 720) / 720, 0.8, 1.2);
    },
  buildTraps: function () {
      this.clearTraps();          // 防御：上一层残留的视觉
      if (!this._verticalRoom) return;
      var decks = this.towerDecks || [];
      var self = this;
      var kinds = this.trapKindPool();
      if (!kinds.length) return;
      decks.forEach(function (d) {
        // 第 1 掷：有没有陷阱（40% 无 / 60% 有）
        if (Math.random() >= TRAP.chance) return;
        // 第 2 掷：一个还是两个（80% 单 / 20% 双）
        var count = (Math.random() < TRAP.doubleChance) ? 2 : 1;
        var picked = [];
        for (var i = 0; i < count; i++) {
          var pool = kinds.filter(function (k) { return picked.indexOf(k) < 0; });
          if (!pool.length) break;
          var k = self.pickTrapKind(pool, picked);
          if (!k) break;
          picked.push(k);
        }
        picked.forEach(function (k) { self.spawnTrap(k, d); });
      });
    },
    /** 当前可用的陷阱种类（3.0 批9：五种全上） */
  trapKindPool: function () {
      return Object.keys(TRAP.kinds);
    },
    /**
     * 双陷阱必须"有解"（§2.8 的允许表）
     * 允许：穿刺+坠物（横向走开）· 穿刺+暗箭（跳）· 落板+穿刺（走+跳）
     *       坠物+暗箭（斜向跑）· 落板+坠物（按 ↓ 走）· 夹击门+暗箭（跳上沿）
     * 禁止：**夹击门+坠物**（上下同时封死）· **夹击门+穿刺**（上下夹 + 脚下刺）
     * 无解组合不是"更难"，是"送死" —— 它把玩家的所有应对同时关掉。
     */
  trapPairOk: function (a, b) {
      var banned = [['press', 'fall'], ['press', 'spike']];
      for (var i = 0; i < banned.length; i++) {
        if ((a === banned[i][0] && b === banned[i][1]) ||
            (a === banned[i][1] && b === banned[i][0])) return false;
      }
      return true;
    },
    /** 按权重抽一种陷阱（会避开与已选陷阱"无解"的组合） */
  pickTrapKind: function (pool, already) {
      var picked = (already || []).slice();
      var ok = pool.filter(function (k) {
        for (var i = 0; i < picked.length; i++) {
          if (!this.trapPairOk(k, picked[i])) return false;
        }
        return true;
      }, this);
      var use = ok.length ? ok : pool;
      var total = 0, i;
      for (i = 0; i < use.length; i++) total += (TRAP.kinds[use[i]].weight || 1);
      if (total <= 0) return use[0] || null;
      var r = Math.random() * total;
      for (i = 0; i < use.length; i++) {
        r -= (TRAP.kinds[use[i]].weight || 1);
        if (r <= 0) return use[i];
      }
      return use[use.length - 1];
    },
    /**
     * 投放一个陷阱
     * x 刻意避开左右两端（出生点 / 出口 / 层号刻痕），但**每层随机**——
     * 不能背板（玩家的第二条预测模型要打破："陷阱在固定位置"）。
     */
  spawnTrap: function (kind, deck) {
      var def = TRAP.kinds[kind];
      if (!def || !deck) return null;
      var w = def.w || 48;
      var x = Math.round(rnd(w / 2 + 96, this.levelWidth - w / 2 - 72));
      var t = {
        kind: kind, x: x, w: w, level: deck.level, y: deck.y,
        state: 'idle', stayMs: 0, warnAt: 0, coolUntil: 0,
        spent: false, gfx: null, fx: null
      };
      t.gfx = this.paintTrap(kind, t);
      this.traps.push(t);
      return t;
    },
    /** 清掉本房间的陷阱（视觉 + 状态） */
  clearTraps: function () {
      (this.traps || []).forEach(function (t) {
        if (!t) return;
        if (t.gfx) { try { t.gfx.destroy(); } catch (e) { /* 忽略 */ } t.gfx = null; }
        if (t.fx) { try { t.fx.destroy(); } catch (e) { /* 忽略 */ } t.fx = null; }
        if (t.fx2) { try { t.fx2.destroy(); } catch (e) { /* 忽略 */ } t.fx2 = null; }
      });
      this.traps = [];
    },
    /**
     * 陷阱的**静态**视觉（程序化，不出位图）
     * 语言：陷阱是"地形的一部分"，所以不用面板圆角，但守住同一支笔 ——
     * 1px 描边、顶部内高光、局部辉光的习惯仍在（见 DESIGN.md 的「竖塔与陷阱」）。
     */
  paintTrap: function (kind, t) {
      var g = this.add.graphics().setDepth(3.2);
      if (kind === 'spike') {
        // 楼板上的一个暗孔（14×5px）：常态几乎看不见，预警时才亮起来
        g.fillStyle(0x04060f, 0.85);
        g.fillEllipse(t.x, t.y - 10, 14, 5);
        g.fillStyle(0x000000, 0.9);
        g.fillEllipse(t.x, t.y - 10, 7, 2.5);
      } else if (kind === 'plate') {
        // 落板：楼板上一段裂纹（视觉预警，看得见 —— 它要"惩罚犹豫"）
        var half = t.w / 2;
        g.lineStyle(1, 0x04060f, 0.75);
        for (var i = -2; i <= 2; i++) {
          var cx = t.x + i * (half / 3);
          g.beginPath();
          g.moveTo(cx, t.y - 12);
          g.lineTo(cx + 4, t.y - 4);
          g.lineTo(cx - 3, t.y + 2);
          g.strokePath();
        }
      } else if (kind === 'press') {
        // 夹击门：上下两块"要合拢的石唇"（常态几乎贴着天花板与地面）
        var w2 = t.w / 2;
        g.fillStyle(0x2a3150, 0.85);
        g.fillRect(t.x - w2, t.y - TOWER.step + 8, t.w, 10);
        g.fillRect(t.x - w2, t.y - 18, t.w, 10);
        g.lineStyle(1, 0x3a4466, 0.55);
        g.strokeRect(t.x - w2 + 0.5, t.y - TOWER.step + 8.5, t.w - 1, 9);
        g.strokeRect(t.x - w2 + 0.5, t.y - 17.5, t.w - 1, 9);
      } else if (kind === 'arrow') {
        // 暗箭：墙上的一个小孔（左右两侧各一个，实际从哪边射在预警时决定）
        g.fillStyle(0x04060f, 0.9);
        g.fillCircle(t.side === -1 ? 14 : this.levelWidth - 14, t.y - 34, 4);
        g.fillStyle(0x90a2c8, 0.35);
        g.fillCircle(t.side === -1 ? 14 : this.levelWidth - 14, t.y - 34, 1.6);
      }
      return g;
    },
    /** 预警表现（§2.8 每种陷阱的"怎么学"） */
  paintTrapWarn: function (t) {
      var def = TRAP.kinds[t.kind];
      var now = this.time.now;
      if (t.kind === 'spike') {
        if (t.gfx) {
          t.gfx.clear();
          t.gfx.fillStyle(0x04060f, 0.95);
          t.gfx.fillEllipse(t.x, t.y - 10, 20, 7);
          t.gfx.fillStyle(0xffd76a, 0.55);
          t.gfx.fillEllipse(t.x, t.y - 10, 12, 4);
          t.gfx.fillStyle(0xffffff, 0.5);
          t.gfx.fillEllipse(t.x - 2, t.y - 11, 4, 1.5);
        }
        sfx('trap');
      } else if (t.kind === 'fall') {
        // 坠物：**只有声音**，一点视觉都不给（§2.8 ②）：玩家看不到上层，只能靠听
        sfx('collapseWarn');
      } else if (t.kind === 'plate') {
        // 落板：裂纹扩散 + 楼板轻微抖动（视觉）
        if (t.gfx) {
          t.gfx.clear();
          var half = t.w / 2;
          t.gfx.lineStyle(2, 0xffd76a, 0.35);
          for (var i = -2; i <= 2; i++) {
            var cx = t.x + i * (half / 3);
            t.gfx.beginPath();
            t.gfx.moveTo(cx - 1, t.y - 14);
            t.gfx.lineTo(cx + 6, t.y - 3);
            t.gfx.lineTo(cx - 5, t.y + 3);
            t.gfx.strokePath();
          }
        }
        sfx('collapseWarn');
      } else if (t.kind === 'press') {
        // 夹击门：上下两块石唇同时抖动（视觉 + 摩擦声）
        if (t.gfx) {
          t.gfx.clear();
          var w2 = t.w / 2;
          t.gfx.fillStyle(0x3a4466, 0.95);
          t.gfx.fillRect(t.x - w2, t.y - TOWER.step + 8, t.w, 12);
          t.gfx.fillRect(t.x - w2, t.y - 20, t.w, 12);
          t.gfx.fillStyle(0xffd76a, 0.35);
          t.gfx.fillRect(t.x - w2, t.y - TOWER.step + 18, t.w, 2);
          t.gfx.fillRect(t.x - w2, t.y - 10, t.w, 2);
        }
        sfx('trap');
      } else if (t.kind === 'arrow') {
        // 暗箭：墙上的孔亮起 + 上膛声；同时随机决定从哪一侧射（不背板）
        if (t.side == null) t.side = Math.random() < 0.5 ? -1 : 1;
        if (t.gfx) {
          t.gfx.clear();
          var mx = t.side === -1 ? 14 : this.levelWidth - 14;
          t.gfx.fillStyle(0xffd76a, 0.55);
          t.gfx.fillCircle(mx, t.y - 34, 6);
          t.gfx.fillStyle(0xffffff, 0.5);
          t.gfx.fillCircle(mx, t.y - 34, 2.4);
        }
        sfx('spearwind');
      }
      t.state = 'warn';
      t.warnAt = now;
      if (def) t.fireAt = now + def.warn;
    },
    /** 陷阱触发：伤害结算 + 视觉 */
  fireTrap: function (t) {
      var def = TRAP.kinds[t.kind];
      var self = this;
      t.state = 'cool';
      t.coolUntil = this.time.now + TRAP.cooldown;
      if (def && def.once) t.spent = true;
      // 暗箭没有"站进区段"这一步：它的命中完全由**飞行路径 × 玩家 bounds** 决定。
      // 这正是"跳起来能躲"的唯一来源 —— 开始时不能预设命中，否则跳了也照打。
      var hits = (t.kind === 'arrow') ? false : this.trapTouchesHero(t);
      var dmg = Math.max(0, Math.round((this.hero.attack || 6) * (def ? def.dmgPct : 0.5)));

      if (t.kind === 'spike') {
        var g = this.add.graphics().setDepth(3.9);
        var cy = t.y - 10;
        for (var i = -1; i <= 1; i++) {
          var sx = t.x + i * 13;
          g.fillStyle(0x9aa8c8, 1);
          g.fillTriangle(sx - 5, cy, sx + 5, cy, sx, cy - 34);
          g.fillStyle(0xffffff, 0.55);
          g.fillTriangle(sx - 2, cy - 2, sx + 1, cy - 2, sx, cy - 26);
        }
        g.y = 26; g.setAlpha(0);
        this.tweens.add({ targets: g, y: 0, alpha: 1, duration: 90, ease: 'Back.easeOut' });
        this.tweens.add({ targets: g, alpha: 0, delay: 260, duration: 140, onComplete: function () { g.destroy(); } });
        sfx('spear');
        if (hits) this.damageHero(dmg, null, false, t.x);
        this.afterTrapHit(t, def, hits, '穿刺');

      } else if (t.kind === 'fall') {
        // 从上一层楼板砸下来（预警段是纯听觉，视觉只在落下时出现）
        var top = t.y - TOWER.step;
        var rock = this.add.image(t.x, top - 10, TEX.platform).setDisplaySize(34, 26).setDepth(9);
        rock.setTint(0x8a8fa8);
        sfx('collapseFall');
        this.tweens.add({
          targets: rock, y: t.y - 24, duration: Math.max(90, (def ? def.warn : 350) * 0.9), ease: 'Quad.easeIn',
          onComplete: function () {
            self.spark(t.x, t.y - 12, 0xb8c8d8);
            self.cameras.main.shake(90, 0.004);
            if (hits) self.damageHero(dmg, null, false, t.x);
            self.afterTrapHit(t, def, hits, '坠物');
            rock.destroy();
          }
        });

      } else if (t.kind === 'plate') {
        // 落板：**不伤害**，直接把人掉到下一层。
        // 它惩罚的不是血量，是"犹豫" —— 玩家在层 5 想"打不打这只怪"，
        // 犹豫 3 秒楼板塌了，这个决定被外力做掉了。
        var shards = this.add.graphics().setDepth(3.6);
        shards.fillStyle(0x5a4a3a, 1);
        for (var k2 = -2; k2 <= 2; k2++) {
          shards.fillRect(t.x + k2 * (t.w / 5) - 6, t.y - 8, 12, 5);
        }
        this.tweens.add({ targets: shards, y: 120, alpha: 0, duration: 520, onComplete: function () { shards.destroy(); } });
        sfx('collapseFall');
        this.cameras.main.shake(120, 0.005);
        if (hits) this.dropHeroThrough(200);
        this.showFloat(t.x, t.y - 30, hits ? '塌了!' : '躲开了', hits ? '#ff8a7a' : '#73f0b4', 14);

      } else if (t.kind === 'press') {
        // 夹击门：上下两块石唇合拢（中间留 60px 缝，玩家 64px 挤不过去）
        var pw = t.w / 2;
        var up = this.add.rectangle(t.x, t.y - TOWER.step + 30, t.w, 40, 0x3a4466, 1).setDepth(3.8);
        var dn = this.add.rectangle(t.x, t.y - 30, t.w, 40, 0x3a4466, 1).setDepth(3.8);
        this.tweens.add({ targets: up, y: t.y - TOWER.step + 130, duration: 110, ease: 'Back.easeOut' });
        this.tweens.add({ targets: dn, y: t.y - 130, duration: 110, ease: 'Back.easeOut' });
        this.tweens.add({
          targets: [up, dn], alpha: 0, delay: 380, duration: 160,
          onComplete: function () { up.destroy(); dn.destroy(); }
        });
        sfx('spear');
        this.cameras.main.shake(140, 0.006);
        if (hits) {
          this.damageHero(dmg, null, false, t.x);
          // 硬直 0.6s（§2.8：伤害 100% + 硬直）—— 它惩罚"贪刀"
          if (def && def.stun) {
            this.heroStunUntil = this.time.now + def.stun;
            this.showFloat(this.hero.x, this.hero.y - 104, '硬直', '#ffd76a', 13);
            this.isCharging = false;
            if (this.chargeRing) this.chargeRing.setVisible(false);
          }
        }
        this.afterTrapHit(t, def, hits, '夹击');

      } else if (t.kind === 'arrow') {
        // 暗箭：从侧墙水平射向对面（贴楼板上方 34px 飞过）
        var dir = (t.side === -1) ? 1 : -1;
        var ax = (t.side === -1) ? 18 : this.levelWidth - 18;
        var ay = t.y - 34;
        var arrow = this.add.rectangle(ax, ay, 34, 4, 0xd8c8a0, 1).setDepth(9);
        this.tweens.add({
          targets: arrow, x: (t.side === -1) ? this.levelWidth - 18 : 18,
          duration: 420, ease: 'Linear',
          onUpdate: function () {
            // 命中判定跟着箭走（跳起来 = 躲开，这是"跳"这条解法的唯一来源）
            if (!hits && !self.heroDead &&
              Phaser.Geom.Intersects.RectangleToRectangle(arrow.getBounds(), self.hero.getBounds())) {
              hits = true;
              self.damageHero(dmg, null, false, arrow.x);
              self.afterTrapHit(t, def, true, '暗箭');
              self.spark(arrow.x, arrow.y, 0xffe0a0);
            }
          },
          onComplete: function () { arrow.destroy(); }
        });
        sfx('spear');
        // 命中判定只在 onUpdate 里做：箭不在玩家的高度带上 = "跳起来了"，自然躲开
      }
    },
    /** 陷阱命中后的收尾（飘字 / 击退 / 清掉静态孔） */
  afterTrapHit: function (t, def, hits, name) {
      var h = this.hero;
      if (!h) return;
      if (hits) {
        this.showFloat(h.x, h.y - 96, name + '!', '#ff8a7a', 16);
        if (def && def.knock) {
          var dir = h.x >= t.x ? 1 : -1;
          h.setVelocityX(dir * def.knock * 3);
        }
      } else {
        this.showFloat(t.x, t.y - 40, '躲开', '#73f0b4', 13);
      }
      // 用完把静态视觉恢复成常态
      if (t.gfx) {
        var tmp = this.paintTrap(t.kind, t);
        t.gfx.destroy();
        t.gfx = tmp;
      }
    },
    /** 把英雄往下送一层（落板 / 玩家按 ↓ 共用；初速可调） */
  dropHeroThrough: function (vy) {
      this.setPlatformPassThrough(true);
      // 3.0.2 · §1.2：记住"从哪一层开始掉"，跳劈倍率按这段下落距离递增
      this._dropStartY = this.hero.y;
      this.hero.setVelocityY(typeof vy === 'number' ? vy : TOWER.dropVy);
      this._dropUntil = this.time.now + TOWER.dropMs;
    },
    /** 玩家是不是正踩在这个陷阱的 x 区段里（同层才算） */
  trapTouchesHero: function (t) {
      var h = this.hero;
      if (!h || this.heroDead) return false;
      if (Math.abs(h.y - t.y) > 74) return false;      // 不在这一层
      if (!t.w) return true;
      return h.x >= t.x - t.w / 2 && h.x <= t.x + t.w / 2;
    },
    /** 玩家是不是**在这一层**（暗箭用：它不按 x 区段触发，而是按层） */
  trapOnSameLayer: function (t) {
      var h = this.hero;
      if (!h || this.heroDead) return false;
      return Math.abs(h.y - t.y) <= 74;
    },
    /** 每帧：陷阱状态机（idle → warn → fire → cool） */
  updateTraps: function (dt, now) {
      if (!this._verticalRoom || !this.traps || !this.traps.length) return;
      var self = this;
      this.traps.forEach(function (t) {
        if (!t) return;
        var def = TRAP.kinds[t.kind];
        if (!def) return;
        if (t.state === 'cool') {
          if (now >= t.coolUntil) { t.state = 'idle'; t.stayMs = 0; }
          return;
        }
        if (t.state === 'warn') {
          if (now >= t.fireAt) self.fireTrap(t);
          return;
        }
        // idle
        if (def.once && t.spent) return;
        var inside = (t.kind === 'arrow') ? self.trapOnSameLayer(t) : self.trapTouchesHero(t);
        if (!inside) {
          // 落板是"累计停留"：离开会缓慢回落（§2.8 ③）
          if (def.decay && t.stayMs > 0) t.stayMs = Math.max(0, t.stayMs - dt * def.decay);
          return;
        }
        var need = def.stay || 0;
        if (need > 0) {
          t.stayMs += dt;
          if (t.stayMs < need) return;
        }
        self.paintTrapWarn(t);
      });
    },
    /**
     * 把当前房间变成塌陷房（2.9.1 起支持三种骨架）
     * @param {object} opts { segments, interval, warn, need, crystalCount, floor, maxEnemies, deckWarn }
     *
     * 地形模型：「地形块列表」而不是「按 x 均分 N 段」。
     *   平厅：地面按 x 均分 N 块
     *   断桥：按缺口之间的连续地面切区，每区再分块；**缺口本身是"已塌块"**（开局就是深色）
     *   双层：下层同平厅；**上层整块算 1 块**，在下层塌到一半时整块崩塌（不是第二条时间轴）
     * 一条时间轴从左到右推进，遇到已塌的块就跳过（C.order 里只有还要塌的块）。
     */
  startCollapse: function (opts) {
      opts = opts || {};
      this.destroyCollapse();
      // 塌陷房不允许"安全岛"：平厅浮台一律清掉（站上去等地面塌完，机制就失效了）。
      // ⚠️ 双层上层（_solidDeck）**不清** —— 它有自己的寿命（半程整块崩塌），
      // 见 C.deck 与 collapseDeck()。它不再是安全区，而是"限时楼层"。
      var keepDeck = function (t) { return !!t._solidDeck; };
      this.platformTiles.forEach(function (t) { if (!keepDeck(t)) t.destroy(); });
      this.platformTiles = this.platformTiles.filter(keepDeck);
      if (this.platformStrips) {
        this.platformStrips.forEach(function (s) { if (!s._solidDeck) s.destroy(); });
        this.platformStrips = this.platformStrips.filter(function (s) { return !!s._solidDeck; });
      }
      // 附属视觉同理：上层的柱子/侧壁跟着上层留下，其余的（以后若加）清掉
      if (this.platformDecor) {
        this.platformDecor.forEach(function (s) { if (!keepDeck(s) && s.destroy) s.destroy(); });
        this.platformDecor = this.platformDecor.filter(keepDeck);
      }
      this.platformPerches = this.platformPerches.filter(function (p) { return !!p.deck; });
      var W = this.levelWidth, N = clamp(Math.round(opts.segments || 8), 3, 10);
      var interval = clamp(opts.interval || 4000, 1500, 8000);
      var warn = clamp(opts.warn || 800, 400, 1600);
      var need = clamp(Math.round(opts.need || 3), 1, 5);
      var keyCount = Math.max(need + 2, Math.round(opts.crystalCount || 5));
      var now = this.time.now;

      // ---- 地形块列表 ----
      var blocks = this.buildCollapseBlocks(N, W);
      var groups = blocks.groups;
      var order = blocks.order;

      var self = this;
      var C = {
        params: {
          segments: order.length, interval: interval, warn: warn, need: need, crystalCount: keyCount,
          deckWarn: clamp(Math.round(opts.deckWarn || warn * 2.5), 900, 4000)
        },
        skeleton: this.roomSkeleton || 'flat',
        groups: groups,
        order: order,
        nextOrder: 0,
        warnIndex: -1,
        warnUntil: 0,
        nextWarnAt: now + 900,
        frontier: -1,
        unlocked: false,
        forced: false,
        ended: false,
        elapsed: 0,
        lastSparkAt: 0,
        lastRuneGot: -1,
        spawnAt: now + 1400,
        spawnCd: 3000,
        maxEnemies: clamp(opts.maxEnemies || 3, 1, 5),
        stuckMs: 0,
        hintShown: false,
        crackShown: false,
        deck: null,
        stats: {
          falls: 0, trappedMs: 0, interrupts: 0, damage: 0,
          killsStart: this.kills || 0, freeEscapes: 0
        },
        maskGfx: this.add.graphics().setDepth(1.5),
        warnGfx: this.add.graphics().setDepth(1.6),
        runeGfx: this.add.graphics().setDepth(12),
        lockText: null,
        exitLedge: null
      };
      C.onPitFall = function () { self.collapseFallIntoPit(); };
      this.collapse = C;

      // ---- 双层：上层挂一个控制器（整块、半程崩、只有一条时间轴）----
      if (C.skeleton === 'double' && this.deckY && this.platformTiles.length) {
        C.deck = {
          y: this.deckY,
          fallen: false,
          warned: false,
          warnAt: 0,
          fallAt: 0,
          // 下层塌到一半时上层同步预警：8 块时是第 4 块（下标 3）
          warnGroup: Math.max(0, Math.min(order.length - 2, Math.floor(order.length / 2) - 1)),
          tiles: this.platformTiles.slice(),
          strips: (this.platformStrips || []).slice(),
          perches: this.platformPerches.slice(),
          fx: this.add.graphics().setDepth(6)
        };
      }

      // 目标：收集 N 颗魂晶 → 开门
      this.roomObjective = { type: 'collect', need: need, got: 0, done: false };

      // 钥匙：三种骨架三种铺法（每种都保证"不去另一层/另一侧就凑不齐"）
      this.clearCrystals();
      this.spawnCollapseKeys(keyCount, need);

      // 门先锁上：看得见、进不去
      this.portalOpen = false;
      if (this.portal) this.portal.setVisible(true).setAlpha(0.35);
      this.drawCollapseMask();   // 断桥的缺口开局就是"已塌"，必须立刻画上
      this.updateCollapseRunes(true);

      var skName = (C.skeleton === 'double') ? '双层' : (C.skeleton === 'bridge' ? '断桥' : '平厅');
      this.showCenter('塌陷 · ' + skName + ' · 收集 ' + need + ' 颗魂晶解除封印', '#c79aff');
      sfx('collapseWarn');
      this.refreshHud();
      return true;
    },
    /**
     * 切地形块（2.9.1 的「块列表」抽象）
     * @returns {{groups: Array, order: Array<number>}}
     *   groups 按 x 从左到右（含"已塌"的缺口块），order 是**还要塌**的块下标（时间轴顺序）
     */
  buildCollapseBlocks: function (wantN, W) {
      W = W || this.levelWidth;
      // 1) 先算连续地面区（断桥按缺口切，平厅/双层整条）
      var regions = [];
      var gaps = (this.roomSkeleton === 'bridge' && this.bridgeGaps) ? this.bridgeGaps : [];
      var cur = 0;
      gaps.forEach(function (g) {
        if (g.x0 > cur) regions.push({ x0: cur, x1: g.x0 });
        cur = Math.max(cur, g.x1);
      });
      if (cur < W) regions.push({ x0: cur, x1: W });
      regions = regions.filter(function (r) { return r.x1 - r.x0 >= 160; });
      if (!regions.length) regions = [{ x0: 0, x1: W }];

      // 2) 分配块数：每区先保底 2 块（短的一侧塌一次就断，不能只给 1 块），剩下的按长度分
      var n = Math.max(wantN, regions.length * 2);
      var counts = regions.map(function () { return 2; });
      var rest = n - regions.length * 2;
      if (rest > 0) {
        var totalLen = regions.reduce(function (a, r) { return a + (r.x1 - r.x0); }, 0) || 1;
        var acc = 0;
        regions.forEach(function (r, i) {
          var share = Math.round(rest * (r.x1 - r.x0) / totalLen);
          counts[i] += share; acc += share;
        });
        var left = rest - acc;
        if (left > 0) {
          var longest = 0;
          for (var q = 1; q < regions.length; q++) {
            if ((regions[q].x1 - regions[q].x0) > (regions[longest].x1 - regions[longest].x0)) longest = q;
          }
          counts[longest] += left;
        }
      }

      // 3) 每区按块数均分（边界吸附 64 网格，遮罩边缘与碰撞格对齐）
      var groups = [];
      var grid = function (v) { return Math.round(v / 64) * 64; };
      regions.forEach(function (r, ri) {
        var k = counts[ri];
        var bounds = [grid(r.x0)];
        for (var bi = 1; bi < k; bi++) bounds.push(grid(r.x0 + (r.x1 - r.x0) * bi / k));
        bounds.push(grid(r.x1));
        for (var gi = 0; gi < k; gi++) {
          if (bounds[gi + 1] - bounds[gi] < 32) continue;   // 网格吸掉的碎块
          groups.push({ x0: bounds[gi], x1: bounds[gi + 1], tiles: [], state: 'safe' });
        }
      });

      // 4) 缺口 = 初始就是"已塌"的块（不参与时间轴，开局就画深色）
      gaps.forEach(function (g) {
        groups.push({ x0: g.x0, x1: g.x1, tiles: [], state: 'fallen', pre: true });
      });
      groups.sort(function (a, b) { return a.x0 - b.x0; });
      groups.forEach(function (g, i) { g.i = i; });

      // 5) 把地砖分到块里（缺口块没有地砖）
      this.groundTiles.forEach(function (t) {
        if (!t.body || !t.body.enable || t.x > W) return;
        for (var q = 0; q < groups.length; q++) {
          if (groups[q].pre) continue;
          if (t.x >= groups[q].x0 && t.x < groups[q].x1) { groups[q].tiles.push(t); break; }
        }
      });

      // 6) 时间轴顺序：只要还要塌的块，从左到右
      var order = [];
      groups.forEach(function (g, i) { if (!g.pre && g.tiles.length) order.push(i); });
      if (!order.length) {
        // 兜底：没有可塌的块（极端生成）→ 按原分组再均分一次
        groups.forEach(function (g, i) { if (!g.pre) order.push(i); });
      }
      return { groups: groups, order: order };
    },
    /**
     * 投放钥匙魂晶
     * ------------------------------------------------------------
     * 平厅：need 颗在**地面**（必须停下来读条）+ 超出部分浮空（一碰即收）。
     *   设计反馈：塌陷房不能有浮台 —— 站上去等于安全区；而空中又站不住，
     *   所以地面钥匙必须读条、空中钥匙改成"跳跃触碰"。
     * 双层：下层 1 颗 + **上层 need 颗** + 空中 1 颗 —— 下层+空中只有 2 颗，
     *   少于需求，玩家必须上去；上层有寿命（约 17s 崩），这才是这骨架的压力。
     * 断桥：出生侧 2 颗（1 地面 + 1 空中）+ 另一侧 need 颗 —— 同侧永远凑不齐，必须跨缺口。
     */
  spawnCollapseKeys: function (count, need) {
      var C = this.collapse;
      if (!C) return;
      var groups = C.groups, self = this;
      var keys = [];
      var safeGroups = groups.filter(function (g) { return !g.pre && g.tiles.length; });
      var midOf = function (g, k) { return g.x0 + Math.max(50, Math.min(110, (g.x1 - g.x0) * (k == null ? 0.5 : k))); };
      var pickGroup = function (t) {
        if (!safeGroups.length) return null;
        var i = clamp(Math.round(1 + t * (safeGroups.length - 1)), 0, safeGroups.length - 1);
        return safeGroups[i];
      };

      if (C.deck) {
        // ---- 双层 × 塌陷 ----
        var gDeck = pickGroup(0.45);
        if (gDeck) keys.push({ x: midOf(gDeck), y: this.groundY - 34, kind: 'blue', airborne: false });
        // 上层：均匀撒 need 颗（读条），必须在上层崩落前拿到至少 1 颗
        var dp = C.deck.perches && C.deck.perches.length ? C.deck.perches : null;
        var deckXs = [];
        if (dp) {
          dp.forEach(function (p) { deckXs.push(p.x); });
          deckXs.sort(function (a, b) { return a - b; });
        }
        if (!deckXs.length) {
          deckXs = [this.levelWidth * 0.35, this.levelWidth * 0.5, this.levelWidth * 0.65];
        }
        for (var d = 0; d < need; d++) {
          var t2 = need <= 1 ? 0.5 : d / (need - 1);
          var dx = deckXs[clamp(Math.round(t2 * (deckXs.length - 1)), 0, deckXs.length - 1)];
          keys.push({ x: dx, y: C.deck.y - 34, kind: 'blue', airborne: false });
        }
        // 空中 1 颗放在连通口下方（顺便把玩家引到上去的位置）
        var gapX = this.levelWidth * 0.5;
        if (this.deckGaps && this.deckGaps.length) gapX = (this.deckGaps[0].x0 + this.deckGaps[0].x1) / 2;
        var airN = Math.max(0, count - need - 1);
        for (var a = 0; a < airN; a++) {
          keys.push({ x: gapX, y: this.groundY - 170 - a * 18, kind: (a % 2 === 0 ? 'abyss' : 'corrupt'), airborne: true });
        }
      } else if (C.skeleton === 'bridge' && groups.some(function (g) { return g.pre; })) {
        // ---- 断桥 × 塌陷：出生侧固定 2 颗，另一侧补齐 ----
        var preG = groups.filter(function (g) { return g.pre; })[0];
        var left = preG ? safeGroups.filter(function (g) { return g.x1 <= preG.x0; }) : [];
        if (!left.length) left = safeGroups.slice(0, 1);
        var right = safeGroups.filter(function (g) { return left.indexOf(g) < 0; });
        var l1 = left[0];
        var lLast = left[left.length - 1];
        keys.push({ x: midOf(l1, 0.55), y: this.groundY - 34, kind: 'blue', airborne: false });
        // 空中那颗放在出生侧**最右**的块上（靠近缺口）：跳过去时顺手拿，也提示"再往前就是坑"
        keys.push({ x: midOf(lLast, 0.7), y: this.groundY - 170, kind: 'abyss', airborne: true });
        var rightTotal = Math.max(0, count - 2);
        var rightGround = Math.max(1, need - 1);
        var rightAir = Math.max(0, rightTotal - rightGround);
        for (var r1 = 0; r1 < rightGround; r1++) {
          var t3 = rightGround <= 1 ? 0.5 : r1 / (rightGround - 1);
          var gr = right.length ? right[clamp(Math.round(t3 * (right.length - 1)), 0, right.length - 1)] : null;
          if (!gr) break;
          keys.push({ x: midOf(gr, t3 < 0.5 ? 0.35 : 0.65), y: this.groundY - 34, kind: 'blue', airborne: false });
        }
        // 另一侧的空中钥匙：放在缺口**右侧第一块的边缘**（不是缺口正上方）——
        // 放在缺口上方会变成"站在出生侧边缘起跳就能捞到"，同侧凑齐 3 颗，跨缺口就白设计了。
        var firstRight = right[0] || null;
        for (var r2 = 0; r2 < rightAir; r2++) {
          keys.push({
            x: firstRight ? Math.min(firstRight.x1 - 60, firstRight.x0 + 70) : this.levelWidth * 0.6,
            y: this.groundY - 170 - r2 * 18,
            kind: (r2 % 2 === 0 ? 'abyss' : 'corrupt'), airborne: true
          });
        }
      } else {
        // ---- 平厅 × 塌陷（现状，行为不变）----
        for (var i = 0; i < need; i++) {
          var t = need <= 1 ? 0.5 : i / (need - 1);
          var g = pickGroup(t);
          if (!g) break;
          keys.push({ x: midOf(g), y: this.groundY - 34, kind: 'blue', airborne: false });
        }
        var air = Math.max(0, count - need);
        for (var j = 0; j < air; j++) {
          var g2 = pickGroup((j + 1) / (air + 1));
          if (!g2) break;
          keys.push({
            x: midOf(g2, 0.65),
            y: this.groundY - 170 - j * 18,
            kind: (j % 2 === 0 ? 'abyss' : 'corrupt'), airborne: true
          });
        }
      }

      keys.forEach(function (k) {
        self.spawnCrystal(k.x, clamp(k.y, 60, self.groundY - 20), k.kind);
        var c = self.crystals[self.crystals.length - 1];
        if (c) { c.isKey = true; c.airborne = !!k.airborne; }
      });
    },
    /** 地面块塌掉时，把还没拿的地面钥匙抛到右侧安全块（避免死局） */
  relocateCollapseKey: function (c, fallenIndex) {
      var C = this.collapse;
      if (!C || !c || c.taken) return;
      // 目标：这块右侧最近的安全块（断桥跨区时也成立）；没有就退回最近的
      var from = C.groups[fallenIndex];
      var idx = from ? this.nextSafeBlockAfter(from.x1 - 1) : -1;
      if (idx < 0) idx = this.nearestCollapseBlockIndex(c.core ? c.core.x : this.hero.x);
      var next = C.groups[idx];
      if (!next) return;
      var nx = next.x0 + Math.max(60, Math.min(110, (next.x1 - next.x0) * 0.5));
      // 连续塌两段会连续抛两颗到同一段 —— 原来都落在同一个点上，看起来像一颗。
      // 这里按 56px 往右找空位（段内 clamp），最多挪 3 格。
      for (var off = 0; off < 4; off++) {
        var cand = Math.min(next.x1 - 40, nx + off * 56);
        var busy = this.crystals.some(function (c2) {
          return c2 && !c2.taken && c2.isKey && !c2.airborne && c2.core &&
            Math.abs(c2.core.x - cand) < 40;
        });
        if (!busy) { nx = cand; break; }
      }
      var ny = this.groundY - 34;
      var kind = c.kind || 'blue';
      c.taken = true;
      this.cleanCrystalFx(c);
      if (c.core) c.core.destroy();
      this.spawnCrystal(nx, ny, kind);
      var nc = this.crystals[this.crystals.length - 1];
      if (nc) { nc.isKey = true; nc.airborne = false; }
      this.showFloat(nx, ny - 24, '魂晶被抛向前方', '#c79aff', 14);
    },
    /** 塌陷计数：魂晶拾取时由 takeCrystal 调用 */
  onCollapseCollect: function () {
      var C = this.collapse;
      if (!C || C.ended) return;
      var o = this.roomObjective;
      if (!o || o.type !== 'collect') return;
      if (o.got >= o.need) return;
      o.got++;
      if (o.got >= o.need) { o.done = true; this.unlockCollapse(false); }
      this.updateCollapseRunes(true);
    },
    /** 出口解锁（强制 = 兜底，无速度奖励） */
  unlockCollapse: function (forced) {
      var C = this.collapse;
      if (!C || C.unlocked) return;
      C.unlocked = true;
      C.forced = !!forced;
      // ⚠️ 只标 done，不改 got —— got 是"实际收集数"，强制解锁时玩家可能只拿到 1 颗，
      // 结算/统计必须显示真实值（把 got 改成 need 会伪造成绩）。
      if (this.roomObjective) this.roomObjective.done = true;
      if (this.portal) { this.portal.setVisible(true).setAlpha(1); }
      this.updateCollapseRunes(true);
      sfx('doorUnlock');
      var pulse = this.add.circle(this.portal ? this.portal.x : this.levelWidth - 100,
        this.portal ? this.portal.y - 30 : this.groundY - 70, 10, 0x73f0b4, 0.3).setDepth(11);
      pulse.setStrokeStyle(2, 0xffffff, 0.9);
      this.tweens.add({ targets: pulse, radius: 90, alpha: 0, duration: 420, onComplete: function () { pulse.destroy(); } });
      var remaining = C.groups.filter(function (g) { return g.state !== 'fallen'; }).length;
      C.exitRemaining = remaining;
      if (!forced) {
        // ===== 奖励（初步设想 §9.6 四条，2.9.2 补齐后两条）=====
        //   基础 → 由 onRoomCleared → settleRoomGold 发（下面 openPortal 触发）
        //   提前 → 剩余段数 × 2
        //   收集 → 超出需求的每颗 +3 金币
        //   无伤 → 全程没掉进深渊：额外 1 颗普通魂晶，放在出口左侧地面上
        //          （不放天上：门已经开了，玩家可能直接进门，够得着才有意义）
        var bonus = remaining * 2;
        var gotN = (this.roomObjective && this.roomObjective.got) || 0;
        var overCollect = Math.max(0, gotN - C.params.need);
        var collectBonus = overCollect * 3;
        var noHit = (C.stats.falls || 0) === 0;
        this.points += bonus + collectBonus;
        var parts = ['速度 +' + bonus];
        if (collectBonus > 0) parts.push('收集 +' + collectBonus);
        if (noHit) {
          parts.push('无伤 · 魂晶 +1');
          var ax = Math.max(160, (this.portal ? this.portal.x : this.levelWidth - 100) - 150);
          this.spawnCrystal(ax, this.groundY - 40, 'blue');
          var gift = this.crystals[this.crystals.length - 1];
          if (gift) { gift.isKey = false; gift.airborne = false; }
        }
        this.showCenter('封印解除 · 出口开启（' + parts.join(' · ') + '）', '#73f0b4');
      } else {
        this.showCenter('封印崩解 · 出口开启（无速度奖励）', '#ff8a7a');
      }
      // ===== 结算（2.9.1 修）=====
      // 「门开了」必须等于「这间房清空了」：原来这里直接 this.portalOpen = true，
      // 绕过了 openPortal 里的 if (first) 整块 —— 于是宿主收不到 rt:room-cleared
      // （金币 / 经验 / 三选一 / 精英遗物全都不发）、也不自动存档、腐化脉冲不加速。
      // 先置 false 再 openPortal(true)，让 openPortal 认领 first，
      // quiet=true 是为了不用「房间已清空」盖掉上面这句机制自己的提示。
      this.portalOpen = false;
      this.openPortal(true);
      this.refreshHud();
    },
    /** 这一块是不是时间轴上的最后一块（出口所在的那一块） */
  isLastCollapseBlock: function (i) {
      var C = this.collapse;
      if (!C || !C.order || !C.order.length) return false;
      return i === C.order[C.order.length - 1];
    },
    /** 塌陷一块：关掉这一块的碰撞、盖上遮罩 */
  collapseFallGroup: function (i) {
      var C = this.collapse;
      if (!C) return;
      var g = C.groups[i];
      if (!g || g.state === 'fallen') return;
      g.state = 'fallen';
      this._mmStaticDirty = true;   // 3.1：地形变了 → 小地图的地面缺口跟着变
      g.tiles.forEach(function (t) {
        if (t.body) t.body.enable = false;
      });
      C.frontier = Math.max(C.frontier, i);
      // 这一块上还没拿的地面钥匙 → 抛到右侧安全块（否则会跟着地面一起消失，变成死局）
      // ⚠️ 最后一块不抛：出口就在它上面，抛过去反而把钥匙扔进虚空
      if (!this.isLastCollapseBlock(i)) {
        var self = this;
        this.crystals.forEach(function (c) {
          if (!c || c.taken || !c.isKey || c.airborne) return;
          if (c.core && c.core.x >= g.x0 && c.core.x <= g.x1) self.relocateCollapseKey(c, i);
        });
      }
      this.drawCollapseMask();
      sfx('collapseFall');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(180, 0.007);
      for (var s = 0; s < 6; s++) {
        this.spark(g.x0 + rnd(0, g.x1 - g.x0), this.groundY - 6, 0xc86a4a);
      }
      this.showFloat((g.x0 + g.x1) / 2, this.groundY - 90, '地面塌陷！', '#ff8a7a', 16);
      if (this.isLastCollapseBlock(i)) this.endCollapse();
    },
  collapseWarnGroup: function (i) {
      var C = this.collapse;
      if (!C) return;
      var g = C.groups[i];
      if (!g) return;
      g.state = 'warn';
      C.warnIndex = i;
      C.warnUntil = this.time.now + C.params.warn;
      sfx('collapseWarn');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(70, 0.002);
      // 双层：下层塌到一半 → 上层同步预警（整块崩塌，只有这一条时间轴）
      if (C.deck && !C.deck.fallen && !C.deck.warned && i === C.order[C.deck.warnGroup]) {
        C.deck.warned = true;
        C.deck.warnAt = this.time.now;
        C.deck.fallAt = this.time.now + C.params.deckWarn;
        this.showFloat(this.hero.x, Math.max(80, C.deck.y - 40), '上层开始崩解！', '#5fd0e0', 17);
      }
      // 最后一块（出口所在块）开始预警 → 强制解锁兜底
      if (this.isLastCollapseBlock(i)) this.unlockCollapse(true);
    },
    /** 上层（双层）每帧推进：青裂纹预警 → 到点整块崩塌 */
  updateCollapseDeck: function (dt, time) {
      var C = this.collapse, D = C && C.deck;
      if (!D || D.fallen) return;
      var g = D.fx;
      if (g) {
        g.clear();
        if (D.warned) {
          var left = Math.max(0, D.fallAt - time);
          var k = 1 - left / Math.max(1, C.params.deckWarn);
          var a = 0.06 + 0.14 * k + 0.05 * Math.sin(time / 60);
          D.fx.setVisible(true);
          D.tiles.forEach(function (c) {
            // 青色裂纹：逐块描一圈，整体抖动靠相机
            g.lineStyle(2, 0x5fd0e0, Math.min(0.9, a + 0.35));
            g.strokeRect(c.x - 32, c.y - 32, 64, 64);
          });
        }
      }
      if (D.warned && time >= D.fallAt) this.collapseDeck();
    },
    /**
     * 双层：上层整块崩塌
     * 三条规则（方案 §5.4）：
     *   1. 玩家在上层 → 震落到当前安全块，**不扣血**，0.6s 无敌
     *   2. 上层没拿的钥匙 → 抛到下层右侧安全块
     *   3. 上层站着的怪 → 掉到下层，落地 0.5s 硬直（直接消失会让"清怪"太便宜）
     */
  collapseDeck: function () {
      var C = this.collapse, D = C && C.deck;
      if (!D || D.fallen) return;
      D.fallen = true;
      var now = this.time.now;
      D.tiles.forEach(function (t) { if (t && t.destroy) t.destroy(); });
      D.strips.forEach(function (s) { if (s && s.destroy) s.destroy(); });
      if (D.fx) { D.fx.clear(); D.fx.destroy(); D.fx = null; }
      this.platformTiles = this.platformTiles.filter(function (t) { return D.tiles.indexOf(t) < 0; });
      this.platformStrips = (this.platformStrips || []).filter(function (s) { return D.strips.indexOf(s) < 0; });
      this.platformPerches = this.platformPerches.filter(function (p) { return !p.deck; });
      // 支撑柱 / 段端侧壁必须跟着上层一起消失 —— 否则半空中会漂着几根柱子和两条侧壁，
      // 玩家会以为"上面还有东西"（实机第一眼就是这个观感）
      if (this.platformDecor && this.platformDecor.length) {
        this.platformDecor.forEach(function (o) { if (o && o.destroy) o.destroy(); });
        this.platformDecor = [];
      }

      // 1) 玩家在上层 → 震落（不扣血，不算掉落）
      var h = this.hero;
      if (!this.heroDead && h.y < D.y + 24) {
        this.teleportHeroTo(this.collapseRespawnX(), { invuln: 600, lock: 200 });
        this.showFloat(h.x, h.y - 80, '你被震落', '#5fd0e0', 16);
      }
      // 2) 上层还没拿的钥匙 → 抛到下层安全块
      var self = this;
      this.crystals.forEach(function (c) {
        if (!c || c.taken || !c.isKey) return;
        if (!c.core || c.core.y >= D.y + 30) return;
        self.relocateCollapseKey(c, self.nearestCollapseBlockIndex(c.core.x));
      });
      // 3) 上层站着的怪 → 掉到下层（飞行怪直接下移，否则悬空）
      this.enemies.forEach(function (e) {
        if (!e || !e.alive || !e.sprite) return;
        if (e.sprite.y >= D.y + 60) return;
        if (e.def && e.def.fly) {
          e.sprite.y = self.groundY - 130;
          e.sprite.setVelocity(0, 0);
        } else {
          e.sprite.setVelocityY(120);
        }
        e.hurtUntil = Math.max(e.hurtUntil || 0, now + 500);
      });

      // 时间轴缓冲 1.5s：让玩家落地站稳，再继续塌下层
      C.warnUntil += 1500;
      C.nextWarnAt += 1500;
      this.drawCollapseMask();
      sfx('collapseFall');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(360, 0.008);
      this.showCenter('上层崩塌 · 房间退化为平厅塌陷', '#5fd0e0');
    },
    /** 离 x 最近的「还要塌或还安全」的块下标（用于震落 / 抛钥匙） */
  nearestCollapseBlockIndex: function (x) {
      var C = this.collapse;
      if (!C) return 0;
      var best = -1, bestD = Infinity;
      for (var i = 0; i < C.groups.length; i++) {
        var g = C.groups[i];
        if (g.pre || g.state === 'fallen') continue;
        var d = (x >= g.x0 && x <= g.x1) ? 0 : Math.min(Math.abs(x - g.x0), Math.abs(x - g.x1));
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best < 0) {
        for (var j = 0; j < C.groups.length; j++) { if (C.groups[j].state !== 'fallen') return j; }
        return 0;
      }
      return best;
    },
    /** 遮罩：一条整地面 + 若干深色矩形盖住已塌的块（绘制次数不随块数增长） */
  drawCollapseMask: function () {
      var C = this.collapse, g = C && C.maskGfx;
      if (!g) return;
      g.clear();
      C.groups.forEach(function (grp) {
        if (grp.state !== 'fallen') return;
        // 断桥的天然缺口：更暗一档，和"刚塌的"区分开（一个是陈年，一个是正在发生）
        g.fillStyle(grp.pre ? 0x02040a : 0x04060d, 1);
        g.fillRect(grp.x0, this.groundY - 2, grp.x1 - grp.x0, 96);
      }, this);
      // 不再描紫色断面线：相邻已塌段之间会留下一条条竖线，看起来像地面被切开。
      // 深色遮罩本身就形成了清晰的断口，不需要额外描边。
    },
    /** 预警覆盖层（每帧重画，带呼吸） */
  drawCollapseWarn: function (time) {
      var C = this.collapse, g = C && C.warnGfx;
      if (!g) return;
      g.clear();
      if (!C || C.warnIndex < 0) return;
      var grp = C.groups[C.warnIndex];
      if (!grp) return;
      var left = Math.max(0, C.warnUntil - time);
      var k = 1 - left / Math.max(1, C.params.warn);
      var a = 0.10 + 0.16 * (0.5 + 0.5 * Math.sin(time / 70)) + k * 0.12;
      g.fillStyle(0xc83a4a, Math.min(0.5, a));
      // 预警层高度随视口（§2.10）：短屏上 72px 占 20% 屏高，太厚
      g.fillRect(grp.x0, this.groundY - 2, grp.x1 - grp.x0, Math.max(48, Math.round(72 * this.mechScale())));
      g.lineStyle(2, 0xff8a7a, 0.55 + 0.3 * k);
      g.beginPath(); g.moveTo(grp.x0, this.groundY - 2); g.lineTo(grp.x1, this.groundY - 2); g.strokePath();
      if (time - C.lastSparkAt > 120) {
        C.lastSparkAt = time;
        this.spark(rnd(grp.x0, grp.x1), this.groundY - 4, 0xc86a4a);
      }
    },
    /** 门上的 3 个符文凹槽 + 小字进度（不新增 HUD） */
  updateCollapseRunes: function (force) {
      var C = this.collapse;
      if (!C || !C.runeGfx || !this.portal) return;
      var got = (this.roomObjective && this.roomObjective.got) || 0;
      var key = got + '|' + (C.unlocked ? 1 : 0);
      if (!force && C.lastRuneGot === key) return;
      C.lastRuneGot = key;
      var g = C.runeGfx, px = this.portal.x, py = this.portal.y - 92;
      var slots = this.roomObjective ? Math.max(1, this.roomObjective.need) : 3;
      // 尺寸随视口（§2.10）：短屏收一档，但宽度不低于 10、高度不低于 12（施工清单 §9.3）
      var k = this.mechScale();
      var w = Math.max(10, Math.round((slots > 3 ? 10 : 12) * k));
      var gap = Math.max(4, Math.round((slots > 3 ? 5 : 7) * k));
      var hh = Math.max(12, Math.round(14 * k));
      var total = w * slots + gap * (slots - 1);
      g.clear();
      for (var i = 0; i < slots; i++) {
        var x = px - total / 2 + i * (w + gap);
        var lit = C.unlocked || i < got;
        g.fillStyle(lit ? 0x5fd0e0 : 0x3a1a4a, lit ? 0.95 : 0.8);
        g.fillRect(x, py, w, hh);
        g.lineStyle(1, lit ? 0xbff4ff : 0x6a3a8a, lit ? 0.9 : 0.5);
        g.strokeRect(x + 0.5, py + 0.5, w - 1, hh - 1);
      }
      if (!C.lockText) {
        C.lockText = this.add.text(px, py + 24, '', {
          fontFamily: FONT, fontSize: '12px', color: UI.accent, fontStyle: 'bold'
        }).setOrigin(0.5).setDepth(12);
        C.lockText.setShadow(0, 1, '#04060f', 4, false, true);
      }
      C.lockText.setPosition(px, py + 24);
      C.lockText.setText(C.unlocked ? '已解封' : ('封印 · ' + got + '/' + (this.roomObjective ? this.roomObjective.need : 3)));
      C.lockText.setColor(C.unlocked ? '#73f0b4' : (got > 0 ? '#8ad8ff' : '#c79aff'));
    },
    /** 右侧最近的安全块下标（没有就 -1） */
  nextSafeBlockAfter: function (x) {
      var C = this.collapse;
      if (!C) return -1;
      for (var i = 0; i < C.groups.length; i++) {
        var g = C.groups[i];
        if (g.pre || g.state === 'fallen') continue;
        if (g.x1 > x + 8) return i;
      }
      return -1;
    },
    /**
     * 掉进深渊后的落点：**坑右侧最近的安全块**
     * ------------------------------------------------------------
     * 平厅的坑都是"刚塌出来的"，所以「前沿 + 1」永远在右边，两者等价；
     * 但断桥的天然缺口在未塌区域 —— 玩家掉进去时前沿可能还在缺口左侧，
     * 用「前沿 + 1」会把人往左送（违反"不往回送"）。统一成"坑右侧最近安全块"就都对了。
     */
  collapseRespawnX: function () {
      var C = this.collapse;
      if (!C) return this.pitRespawnX(this.hero.x);
      var x = this.hero.x;
      var idx = this.nextSafeBlockAfter(x);
      if (idx >= 0) {
        var g = C.groups[idx];
        return Math.max(g.x0 + 70, Math.min(g.x1 - 40, x + 60));
      }
      // 右侧没有安全块（已经塌到出口段）→ 退回出口
      return Math.min(this.levelWidth - 150, this.portal ? this.portal.x - 40 : this.levelWidth - 160);
    },
    /** 掉进塌陷深渊：扣血 + 前沿 + 1（被困时可由机制改成不扣血） */
  collapseFallIntoPit: function () {
      var C = this.collapse, now = this.time.now;
      if (!C || C.ended) {
        this.teleportHeroTo(this.collapseRespawnX(), { invuln: 800 });
        return;
      }
      var h = this.hero;
      var pct = PIT.dmgPct[this.difficulty] || PIT.dmgPct.normal;
      var dmg = Math.max(1, Math.round(h.maxHp * pct));
      h.hp = Math.max(1, h.hp - dmg);
      C.stats.falls++;
      C.stats.damage += dmg;
      this._hurtAt = now;
      this.showFloat(h.x, h.y - 60, '深渊 · -' + dmg, '#ff8a7a', 18);
      this.teleportHeroTo(this.collapseRespawnX(), { invuln: PIT.invuln, lock: PIT.lock });
      this.cameras.main.flash(150, 120, 30, 40);
      sfx('land');
      this.refreshHud();
    },
    /** 塌陷房结束：最后一段塌了 → 在出口生成临时踏板，把玩家抛向出口 */
  endCollapse: function () {
      var C = this.collapse;
      if (!C || C.ended) return;
      C.ended = true;
      C.exitRemaining = 0;
      this.unlockCollapse(true);
      // 最后一段没了，门下面也没地面 —— 补两格临时踏板，避免"门开了却站不住"
      if (!C.exitLedge) {
        var px = (this.portal ? this.portal.x : this.levelWidth - 100);
        var ly = this.groundY - 10;
        for (var li = 0; li < 2; li++) {
          var lx = px - 144 + 32 + li * 64;
          C.exitLedge = this.solids.create(lx, ly, TEX.platform);
          C.exitLedge.setOrigin(0.5, 0.5).setVisible(false);
          C.exitLedge.refreshBody();
          C.exitLedge._solidDeck = true;
          this.skeletonParts.push(C.exitLedge);
        }
        C.exitLedgeStrip = this.add.tileSprite(px - 144, ly, 128, 64, TEX.platform).setOrigin(0, 0.5).setDepth(3);
        this.skeletonParts.push(C.exitLedgeStrip);
      }
      this.teleportHeroTo(Math.max(20, (this.portal ? this.portal.x : this.levelWidth - 100) - 96), { invuln: 1200 });
      this.showCenter('回廊塌陷 · 你被抛向出口（无速度奖励）', '#ff8a7a');
      this.finishCollapseRun('collapsed');
    },
    /** 完成一局：记录统计（预览页导出 / P5 验收用） */
  finishCollapseRun: function (reason) {
      var C = this.collapse;
      if (!C || C.recorded) return;
      C.recorded = true;
      C.ended = true;
      C.result = {
        reason: reason || 'exit',
        difficulty: this.difficulty || 'normal',
        time: Math.round(C.elapsed / 100) / 10,
        falls: C.stats.falls,
        collected: this.roomObjective ? this.roomObjective.got : 0,
        need: C.params.need,
        forced: !!C.forced,
        trappedMs: Math.round(C.stats.trappedMs),
        damage: C.stats.damage,
        kills: (this.kills || 0) - C.stats.killsStart,
        interrupts: C.stats.interrupts,
        exitCollapsed: C.exitRemaining != null ? C.exitRemaining : 0,
        freeEscapes: C.stats.freeEscapes,
        roomSkeleton: C.skeleton,
        params: JSON.parse(JSON.stringify(C.params))
      };
      if (!this.collapseRecords) this.collapseRecords = [];
      this.collapseRecords.push(C.result);
      if (this.collapseRecords.length > 300) this.collapseRecords.shift();
      if (this.previewMode) {
        this.previewEnded = true;
        // 预览房结算后定格：结果由页面侧栏展示，不再让敌人把"已完成"的玩家打死
        this.running = false;
        try { this.physics.world.pause(); } catch (e) { /* 忽略 */ }
        this.showCenter('房间结束 · 用时 ' + C.result.time + 's' + (C.result.forced ? '（强制解锁）' : ''), '#f0d06a');
      }
    },
    /** 预览模式：走进传送门 = 完成一局，不打开地图 */
  finishPreviewRun: function () {
      if (!this.previewMode) return false;
      this.finishCollapseRun('exit');
      return true;
    },
    /** 每帧推进塌陷时间轴 / 刷怪 / 被困检测 / 统计 */
  updateCollapse: function (dt, time) {
      var C = this.collapse;
      if (!C) return;
      if (!C.ended) C.elapsed += dt;
      this.drawCollapseWarn(time);
      this.updateCollapseRunes(false);

      // --- 时间轴（只走 order：缺口块开局就是已塌，不参与）---
      if (!C.ended) {
        if (C.warnIndex < 0) {
          if (C.nextOrder < C.order.length && time >= C.nextWarnAt) {
            var gi = C.order[C.nextOrder++];
            this.collapseWarnGroup(gi);
          }
        } else if (time >= C.warnUntil) {
          var fallIdx = C.warnIndex;
          C.warnIndex = -1;
          this.collapseFallGroup(fallIdx);
          C.nextWarnAt = time + C.params.interval;
        }
        this.updateCollapseDeck(dt, time);

        // --- 右侧持续刷怪（上限 3，解锁后停止）---
        if (!C.unlocked) {
          var alive = this.enemies.filter(function (e) { return e.alive; }).length;
          if (time >= C.spawnAt && alive < C.maxEnemies) {
            C.spawnAt = time + C.spawnCd;
            this.spawnCollapseEnemy();
          }
        }
      }

      // --- 被困在平台：3s 提示 / 8s 崩解 / 10s 无伤脱困 ---
      // 现在只有「双层」会触发：上层崩掉之后，玩家如果还站在别的残留物上、脚下那块地面已经塌了，
      // 才会被判为被困（平厅没有浮台，这段恒不触发）。
      var h = this.hero;
      var onPlatform = !this.heroDead && (h.body.blocked.down || h.body.touching.down) && h.y < this.groundY - 90;
      var deckAlive = !!(C.deck && !C.deck.fallen);
      var underFallen = false;
      if (onPlatform && !deckAlive) {
        var seg = C.groups.filter(function (g) { return h.x >= g.x0 && h.x < g.x1; })[0];
        underFallen = !!(seg && seg.state === 'fallen');
      }
      if (underFallen && !C.ended) {
        C.stuckMs += dt;
        C.stats.trappedMs += dt;
        if (C.stuckMs >= 3000 && !C.hintShown) {
          C.hintShown = true;
          this.showFloat(h.x, h.y - 110, '深渊会把你送回前方 · 跳下去', '#c79aff', 16);
        }
        if (C.stuckMs >= 8000 && !C.crackShown) {
          C.crackShown = true;
          this.showFloat(h.x, h.y - 110, '平台开始崩解！', '#ff8a7a', 17);
          if (state.settings.screenShake2D !== false) this.cameras.main.shake(400, 0.004);
          for (var s = 0; s < 5; s++) this.spark(h.x + rnd(-40, 40), h.y + 10, 0xc86a4a);
        }
        if (C.stuckMs >= 10000) {
          C.stats.freeEscapes++;
          this.teleportHeroTo(this.collapseRespawnX(), { invuln: 900, lock: 600 });
          this.showFloat(h.x, h.y - 90, '深渊吞噬了这块地面', '#c79aff', 16);
          sfx('collapseFall');
          C.stuckMs = 0; C.hintShown = false; C.crackShown = false;
        }
      } else {
        C.stuckMs = 0; C.hintShown = false; C.crackShown = false;
      }

      // --- 锁着的门：走近提示（3 秒冷却，不刷屏）---
      if (!C.unlocked && this.portal && !this.heroDead &&
        Math.abs(h.x - this.portal.x) < 70 && time >= (C.lockHintAt || 0)) {
        C.lockHintAt = time + 3000;
        var left = (this.roomObjective ? this.roomObjective.need - this.roomObjective.got : 0);
        this.showFloat(h.x, h.y - 110, '出口封印 · 还差 ' + Math.max(0, left) + ' 颗魂晶', '#c79aff', 16);
      }
    },
    /** 刷一只干扰怪：在"下一个还没塌的块"里出，不会一出生就在坑里 */
  spawnCollapseEnemy: function () {
      var C = this.collapse;
      var pool = poolForFloor(this.floor);
      // 双层：上层还没崩时，有概率把远程怪摆在上面（上层压制 + 崩落后掉下来）
      if (C.deck && !C.deck.fallen && this.platformPerches.length && Math.random() < 0.45) {
        var pc = this.platformPerches[ri(0, this.platformPerches.length - 1)];
        var pick = Math.random() < 0.5 ? 'necro' : 'skeleton';
        var de = this.spawnEnemy(pick, pc.x, pc.y - 4, this.floor);
        if (de) { de.collapseSpawn = true; de.onDeck = true; }
        return;
      }
      var key = pool[ri(0, pool.length - 1)];
      var idx = this.nextSafeBlockAfter(C.frontier >= 0 ? C.groups[C.frontier].x1 - 1 : 140);
      if (idx < 0) idx = this.nearestCollapseBlockIndex(this.hero.x);
      var seg = C.groups[idx];
      var x = seg ? clamp(seg.x0 + 90, 200, this.levelWidth - 160) : this.levelWidth - 240;
      var e = this.spawnEnemy(key, x, this.groundY - 100, this.floor);
      if (e) e.collapseSpawn = true;
    },
    /** 清理塌陷房的对象（换房 / 重开必须调用） */
  destroyCollapse: function () {
      var C = this.collapse;
      if (!C) return;
      if (C.maskGfx) C.maskGfx.destroy();
      if (C.warnGfx) C.warnGfx.destroy();
      if (C.runeGfx) C.runeGfx.destroy();
      if (C.lockText) C.lockText.destroy();
      if (C.exitLedgeStrip) C.exitLedgeStrip.destroy();
      if (C.deck && C.deck.fx) C.deck.fx.destroy();
      this.collapse = null;
    },
    /** 机制选择（与骨架正交；同一房最多 1 种） */
  pickMechanic: function (node) {
      if (!node || node.debugRoom || node.noMechanics) return null;
      if (MECHANIC.noMechanicRooms[node.type] || nonCombatRoom(node.type)) return null;
      if (this.floor < MECHANIC.minFloor) return null;
      if (node.mechanic) return node.mechanic;
      // ① 教学三连（2.9.2 F2）：第 3 / 4 / 5 层的第一个可挂机制的房间，固定教一种。
      //    关掉该机制的回退开关时跳过（否则关掉塌陷却还在教塌陷）。
      var teach = MECHANIC.teach[this.floor];
      if (teach && !(this._floorMechanicCount > 0) && this.mechanicEnabled[teach]) return teach;
      // ② 每层保底 1 间（2.9.2 F2）：本层还没有机制房 → 给一间。
      //    这一条取代了原来的「第 5 / 10 / 15… 层保底」—— 那是按 5 层算的，
      //    实测 0.74 间/层，玩家在 10 层里只碰得到 2~3 次机制。
      if (this.floor >= MECHANIC.guaranteeFromFloor && !(this._floorMechanicCount > 0)) {
        return this.pickGuaranteedMechanic();
      }
      var r = Math.random(), acc = 0;
      var order = ['collapse', 'hold', 'timed'];
      for (var i = 0; i < order.length; i++) {
        var k = order[i];
        if (!this.mechanicEnabled[k]) continue;
        acc += MECHANIC.rates[k] || 0;
        if (r < acc) return k;
      }
      return null;
    },
    /**
     * 保底机制的选择（2.9.2 · F2 第 2 条）
     * 优先本层还没出现过的机制 —— 一层里连着两间塌陷，等于把"每层保底"
     * 变成了"每层同一道题"。三种都出现过才回到随便挑。
     */
  pickGuaranteedMechanic: function () {
      var kinds = this._floorMechanicKinds || {};
      var all = ['collapse', 'hold', 'timed'];
      var self = this;
      var fresh = all.filter(function (k) { return !kinds[k] && self.mechanicEnabled[k]; });
      var pool = fresh.length ? fresh : all.filter(function (k) { return self.mechanicEnabled[k]; });
      if (!pool.length) return null;
      return pool[Math.floor(Math.random() * pool.length)];
    },
    /** 当前难度下的机制参数表（未知难度一律按普通） */
  mechTuning: function (kind) {
      var d = this.difficulty || 'normal';
      var table = MECH_DIFF[d] || MECH_DIFF.normal;
      return table[kind] || MECH_DIFF.normal[kind];
    },
    /**
     * 机制参数
     * 普通难度 = 预览页实测默认档（8 段 / 4.0s / 3 颗 / 0.8s 预警）；
     * 简单 / 困难 / 地狱在此基准上缩放（见 MECH_DIFF）。
     * 层数只用于奖励与敌人强度，不再改机制参数 —— 实测数据表明
     * 8/4.0/3 这一档在普通难度下节奏成立，先以难度为唯一缩放轴。
     */
  mechanicParams: function (kind, node) {
      var f = this.floor || 1;
      var tune = this.mechTuning(kind);
      if (kind === 'collapse') {
        return {
          floor: f, segments: tune.segments, interval: tune.interval, warn: tune.warn,
          need: tune.need, crystalCount: Math.max(5, tune.need + 2), maxEnemies: tune.enemies
        };
      }
      if (kind === 'hold') {
        var wc = CORE.waveCurve;
        var curveT = clamp((f - wc.floorLo) / (wc.floorHi - wc.floorLo), 0, 1);
        var base = wc.lo + (wc.hi - wc.lo) * curveT;
        var perWave = clamp(Math.round(base * tune.waveMul), 3, 24);
        var cap = clamp(Math.round(perWave * 0.8), 3, 14);
        return {
          floor: f, waves: tune.waves, waveMul: tune.waveMul, perWave: perWave, cap: cap,
          dur: tune.dur, hp: tune.hp, mul: tune.mul,
          // 核心血量 = 基准 + 层数 × 2（只随层数线性小涨；单次伤害才随层数放大）
          coreMax: Math.round(tune.hp + f * 2)
        };
      }
      if (kind === 'timed') {
        return { floor: f, need: tune.need };
      }
      return { floor: f };
    },
  startMechanic: function (node) {
      var k = this._roomMechanic;
      if (!k) return;
      var p = this.mechanicParams(k, node);
      if (k === 'collapse') {
        // 断桥：可站立面积比平厅小、跨缺口还要蓄力跳 —— 块数 −2、间隔 ×1.125（方案 §6.2）。
        // 只对这一格生效；断桥 × 守点 / 限时 不受影响。
        if (this.roomSkeleton === 'bridge') {
          p.segments = Math.max(4, p.segments - 2);
          p.interval = Math.round(p.interval * 1.125);
        }
        // 双层：上层整块崩塌的预警时长（方案 §5.1 的 2.0s，按难度缩放）
        p.deckWarn = Math.round(p.warn * 2.5);
        this.startCollapse(p);
      }
      else if (k === 'hold') this.startHold(p);
      else if (k === 'timed') this.startTimed(p);
    },
  startHold: function (opts) {
      this.destroyHoldZone();
      var p0 = opts || {};
      var tune = this.mechTuning('hold');
      var dur = p0.dur || tune.dur;
      var coreMax = p0.coreMax || Math.round((p0.hp || tune.hp) + this.floor * 2);
      // 圈半径随视口（§2.10）：同一间房在 360 和 720 上占屏比例差一倍，判定宽严也跟着变
      var r0 = Math.round(clamp(this.scale.height / 720 * 72, 58, 86));
      var spot = this.pickCoreSpot(r0);
      var x = spot.x, surface = spot.surface;
      // 圈心略高于地表：护罩是一顶罩子，圆心不该贴在地面线上
      var cy = surface - 24;
      var self = this;

      // ---------- 美术：核心 / 血条 / 护罩穹顶 ----------
      var sprite = this.add.image(x, surface + 4, TEX.coreOk).setOrigin(0.5, 1).setDepth(6);
      var barY = surface - 72;
      var barPlate = this.add.image(x, barY, TEX.coreBar).setOrigin(0.5, 0).setDepth(13);
      var barG = this.add.graphics().setDepth(13);
      var shield = this.add.image(x, cy, TEX.shieldCalm).setDepth(3).setAlpha(0.55);
      shield.setScale(r0 / 86);
      var warnRing = this.add.image(x, cy, TEX.warnRing).setDepth(12).setAlpha(0).setVisible(false);
      var gfx = this.add.graphics().setDepth(4);
      // 屏幕两侧裂纹：scrollFactor(0) 贴在画框上，跟房间内位置无关
      var mkCrack = function (tex, px) {
        var img = self.add.image(px, self.scale.height * 0.5, tex)
          .setScrollFactor(0).setDepth(900).setAlpha(0).setVisible(false);
        img.setOrigin(px < self.scale.width / 2 ? 0 : 1, 0.5);
        return img;
      };
      var crackL = mkCrack(TEX.warnCrackL, 0);
      var crackR = mkCrack(TEX.warnCrackR, this.scale.width);

      var text = this.add.text(x, barY - 14, '走近核心 · 未启动', {
        fontFamily: FONT, fontSize: '13px', color: '#5fd0e0', fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(14);
      text.setShadow(0, 1, '#04060f', 4, false, true);

      var waveAt = CORE.waveAt.map(function (v) { return Math.round(dur * v); });

      this.holdZone = {
        x: x, y: cy, surface: surface, r: r0, r0: r0,
        coreX: x, coreY: surface - 40,
        dur: dur, t: 0, prog: 0,
        // 2.9.4 H1-H3：第一次踏入护罩才启动计时、波次与核心仇恨
        started: false, startAt: 0,
        // 兼容字段：need = 总时长（进度弧用它），got = 已过去的毫秒
        need: dur, got: 0,
        coreHp: coreMax, coreMax: coreMax, coreAlive: true,
        waveIdx: 0, waveAt: waveAt, queue: [], nextSpawnAt: 0, spawnStartAt: 0,
        spawnSide: 1, waveSpawned: 0, forceRanged: !!spot.forceRanged, spotWhere: spot.where,
        mul: p0.mul || tune.mul,
        perWave: p0.perWave || this.mechanicParams('hold').perWave,
        cap: p0.cap || this.mechanicParams('hold').cap,
        ended: false, unlocked: false, outcome: null, goldMul: 1, frozen: false,
        sprite: sprite, barPlate: barPlate, barG: barG, barX: x, barY: barY,
        shield: shield, warnRing: warnRing, cracks: [crackL, crackR],
        gfx: gfx, text: text, lastHudAt: 0, nextHitAt: 0, hitFlashUntil: 0,
        lastInputAt: 0, idleAt: 0, critTween: null
      };
      this.roomObjective = { type: 'hold', need: dur, got: 0, done: false };
      this.portalOpen = false;
      if (this.portal) this.portal.setVisible(true).setAlpha(0.35);
      this.paintCoreState();
      this.paintCoreBar();
      this.showCenter('守点房 · 走进青色护罩，袭击才会开始', '#5fd0e0');
      this.refreshHud();
    },
    /**
     * 圈心选址（反馈 §3.5 —— "发呆"的根因就在这里）
     * 优先级：地面段 > 中低平台 > 高台（且强制远程/飞行）> 兜底地面中央。
     * 旧实现是「合格里取最高」，而圈=护罩之后，圈放在怪爬不上的高台上等于白给。
     */
  pickCoreSpot: function (r0) {
      var self = this;
      var safeTop = this.hudSafeTop();
      var needTop = safeTop + r0 + 30;      // 30 = 血条 + 文字 + 间隙
      var needW = r0 * 2 + 80;              // 圈所在的段至少要放得下圈 + 两侧留白
      var midX = this.levelWidth * 0.55;

      // ① 地面段：非缺口、离出口 ≥300px、可用宽度 ≥ 2r+80
      //    两端按"放得下圈"收边（左 200 / 右 300），而不是要求整段都落在这个区间 ——
      //    平厅的地面段本来就从 0 拉到关卡外，整段判会把所有平厅都排掉。
      var segs = (this.groundSegments && this.groundSegments.length)
        ? this.groundSegments : [{ x0: 0, x1: this.levelWidth }];
      var okSegs = [];
      segs.forEach(function (s) {
        var a = Math.max(200, s.x0);
        var b = Math.min(self.levelWidth - 300, s.x1);
        if (b - a >= needW) okSegs.push({ a: a, b: b });
      });
      if (okSegs.length) {
        okSegs.sort(function (a, b) {
          return Math.abs((a.a + a.b) / 2 - midX) - Math.abs((b.a + b.b) / 2 - midX);
        });
        var s0 = okSegs[0];
        var px = Math.round(clamp((s0.a + s0.b) / 2, s0.a + r0 + 40, s0.b - r0 - 40));
        return { x: px, surface: this.groundSurfaceAt(px), forceRanged: false, where: 'ground' };
      }

      // ② 中低平台（y ≥ groundY − 160）：低处才够得着、护罩才有意义
      var perches = (this.platformPerches || []).slice().filter(function (p) {
        return p.x > 260 && p.x < self.levelWidth - 260;
      });
      var low = perches.filter(function (p) {
        return p.y >= self.groundY - 160 && p.y - 6 >= needTop;
      });
      if (low.length) {
        low.sort(function (a, b) { return b.y - a.y; });   // 最低的优先
        return { x: Math.round(low[0].x), surface: low[0].y - 6, forceRanged: false, where: 'perch-low' };
      }

      // ③ 高台：只能用高台时，本波**强制**至少 2 远程 + 1 飞行（否则又是白给）
      var high = perches.filter(function (p) { return p.y - 6 >= needTop; });
      if (high.length) {
        high.sort(function (a, b) { return b.y - a.y; });
        return { x: Math.round(high[0].x), surface: high[0].y - 6, forceRanged: true, where: 'perch-high' };
      }

      // ④ 全都不合格：退到地面中央（不出屏优先）
      var fx = Math.round(midX);
      return { x: fx, surface: this.groundSurfaceAt(fx), forceRanged: false, where: 'fallback' };
    },
    /** 核心血量比例 0~1 */
  coreRatio: function () {
      var H = this.holdZone;
      return H ? clamp(H.coreHp / Math.max(1, H.coreMax), 0, 1) : 0;
    },
    /** 玩家是否站在护罩里（圈的唯一作用） */
  coreShielded: function () {
      var H = this.holdZone, h = this.hero;
      if (!H || !h || this.heroDead) return false;
      return Math.abs(h.x - H.x) <= H.r && Math.abs((h.y - 20) - H.y) <= H.r * 0.9;
    },
    /** 核心受击：同一核心 0.3s 内最多结算 1 次 */
  damageCore: function (amount, source) {
      var H = this.holdZone;
      if (!H || !H.coreAlive || H.ended || H.frozen) return 0;
      // 2.9.4 H2：进圈前的任何伤害来源都不能碰核心
      if (TOGGLES.holdGate && !H.started) return 0;
      var now = this.time.now;
      if (now < (H.nextHitAt || 0)) return 0;
      H.nextHitAt = now + CORE.hitCd;
      // 单次伤害 = 基础 × 难度系数 × (1 + 层数 × 0.03)；护罩内减半
      var mul = (H.mul || 1) * (1 + this.floor * 0.03);
      if (this.coreShielded()) mul *= CORE.shieldMul;
      var dmg = Math.max(1, Math.round(amount * mul));
      H.coreHp = Math.max(0, H.coreHp - dmg);
      H.hitFlashUntil = now + 150;
      this.showFloat(H.x + rnd(-12, 12), H.coreY - 30, '-' + dmg, '#ff8a7a', 16);
      this.cameras.main.flash(80, 110, 36, 46);
      this.paintCoreState();
      this.paintCoreBar();
      this.refreshHud();
      if (H.coreHp <= 0) this.breakCore();
      return dmg;
    },
    /** 核心碎裂 → 失守（不是死亡）：门照开，没有奖励 */
  breakCore: function () {
      var H = this.holdZone;
      if (!H || !H.coreAlive) return;
      H.coreAlive = false;
      this.finishHold('break');
    },
    /** 按血量比例换核心状态图 + 濒碎的红闪抖动 */
  paintCoreState: function () {
      var H = this.holdZone;
      if (!H || !H.sprite) return;
      var ratio = this.coreRatio();
      var key = ratio >= 0.7 ? TEX.coreOk
        : ratio >= 0.35 ? TEX.coreHurt
          : (H.coreHp > 0 ? TEX.coreCrit : TEX.coreBroken);
      if (H.sprite.texture.key !== key) H.sprite.setTexture(key);
      if (H.critTween) { H.critTween.stop(); H.critTween = null; H.sprite.setAlpha(1); }
      if (ratio < 0.35 && H.coreHp > 0) {
        H.critTween = this.tweens.add({
          targets: H.sprite, alpha: 0.62, duration: 210, yoyo: true, repeat: -1
        });
      }
    },
    /** 核心血条：就地画（不进 HUD），段位颜色按比例变 */
  paintCoreBar: function () {
      var H = this.holdZone;
      if (!H || !H.barG) return;
      var g = H.barG;
      g.clear();
      if (!H.barPlate || !H.barPlate.active) return;
      var ratio = this.coreRatio();
      var col = ratio >= 0.7 ? 0x73f0b4 : ratio >= 0.35 ? 0xffd76a : 0xff6a6a;
      var w = Math.round(62 * ratio);
      if (w <= 0) return;
      g.fillStyle(col, 0.95);
      g.fillRect(H.barX - 31, H.barY + 1, w, 8);
      g.fillStyle(0xffffff, 0.22);
      g.fillRect(H.barX - 31, H.barY + 1, w, 1);
    },
    /** 守点圈：圆 + 袭击进度弧 + 护罩穹顶。每帧重画（一个 Graphics，成本可忽略） */
  drawHoldZone: function (time) {
      var H = this.holdZone;
      if (!H || !H.gfx) return;
      var g = H.gfx;
      var shielded = this.coreShielded();
      var dormant = TOGGLES.holdGate && !H.started && !H.ended;
      var k = Math.min(1, H.t / H.dur);
      g.clear();
      g.fillStyle(0x5fd0e0, dormant ? 0.035 :
        (shielded ? 0.13 : 0.06) + 0.03 * (0.5 + 0.5 * Math.sin(time / 260)));
      g.fillCircle(H.x, H.y, H.r);
      g.lineStyle(2, shielded ? 0x73f0b4 : 0x5fd0e0, dormant ? 0.30 : (shielded ? 0.72 : 0.40));
      g.strokeCircle(H.x, H.y, H.r);
      // 未启动不画进度弧：圈是"走进去的开关"，不是已经在跑的计时器
      if (!dormant) {
        g.lineStyle(4, H.ended ? 0x73f0b4 : 0xffd76a, 0.9);
        g.beginPath();
        g.arc(H.x, H.y, H.r - 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k, false);
        g.strokePath();
      }
      // 穹顶格架：常态 / 收缩中 / 受击闪 三张图，随护罩半径缩放
      var sh = H.shield;
      if (sh && sh.active) {
        var key = time < (H.hitFlashUntil || 0) ? TEX.shieldHit
          : (H.r < H.r0 ? TEX.shieldTight : TEX.shieldCalm);
        if (sh.texture.key !== key) sh.setTexture(key);
        sh.setPosition(H.x, H.y).setScale(H.r / 86);
        if (dormant) {
          sh.setAlpha(0.28 + 0.07 * (0.5 + 0.5 * Math.sin(time / 1600 * Math.PI * 2)));
        } else {
          sh.setAlpha(shielded ? 0.95 : (H.r < H.r0 ? 0.70 : 0.55));
        }
      }
    },
    /** 2.9.4 H1：第一次踏进护罩，计时 / 波次 / 核心仇恨同时启动 */
  tryStartHold: function (H, time) {
      var h = this.hero;
      if (!H || H.started || !h || this.heroDead) return false;
      // 用 r0 与初始护罩同口径；启动后才允许收缩到 0.8r
      if (Math.abs(h.x - H.x) > H.r0) return false;
      if (Math.abs((h.y - 20) - H.y) > H.r0 * 0.9) return false;
      H.started = true;
      H.startAt = time;
      H.t = 0; H.prog = 0; H.got = 0;
      H.waveIdx = 0;
      H.lastInputAt = time; H.idleAt = 0;
      if (this.roomObjective) this.roomObjective.got = 0;
      this.showCenter('袭击开始 · 守住核心 ' + Math.round(H.dur / 1000) + ' 秒', '#ffd76a');
      sfx('holdStart');
      this.refreshHud();
      return true;
    },
  updateHold: function (dt, time) {
      var H = this.holdZone;
      if (!H) return;
      if (H.ended) { this.drawHoldZone(time); return; }

      // 没进圈：时间不走、波次不刷、核心不挨打、挂机不判定，只画休眠护罩
      if (TOGGLES.holdGate && !H.started) {
        this.tryStartHold(H, time);
        this.drawHoldZone(time);
        return;
      }

      // 时间轴推进：启动后不看玩家状态，跑出圈也不会暂停
      H.t = Math.min(H.dur, H.t + dt);
      H.prog = H.t / H.dur;
      H.got = H.t;
      if (this.roomObjective) this.roomObjective.got = H.t;

      // 波次：0% / 25% / 50% 各一波。上一波没清完也照刷 —— 压力叠加，只受同屏上限约束
      while (H.waveIdx < H.waveAt.length && H.t >= H.waveAt[H.waveIdx]) {
        H.waveIdx++;
        this.queueWave(H, time);
      }
      this.updateWaveQueue(H, time);

      // 护罩收缩（60% 进度起缩小 20%）：后期必须贴着核心打
      var want = H.prog >= CORE.shrinkAt ? Math.round(H.r0 * CORE.shrinkMul) : H.r0;
      if (want !== H.r) {
        H.r = want;
        if (H.warnRing) H.warnRing.setScale(H.r / 86);
      }

      // 挂机判定：读输入层，不读位移（原地攻击 / 喝药 / 放技能都不算挂机）
      this.checkHoldIdle(H, time);

      this.drawHoldZone(time);
      var pct = Math.round(this.coreRatio() * 100);
      H.text.setText('袭击 ' + Math.ceil((H.dur - H.t) / 1000) + 's · 核心 ' + pct + '%');
      H.text.setColor(this.coreShielded() ? '#73f0b4' : '#5fd0e0');
      // 濒碎：偶尔抖一下镜头（图给不了"快没了"的紧迫感，镜头可以）
      if (this.coreRatio() < 0.35 && Math.random() < 0.03) {
        this.cameras.main.shake(60, 0.002);
      }
      if (time - H.lastHudAt > 200) { H.lastHudAt = time; this.refreshHud(); }

      // 三个出口（反馈 §3.7）：时间到 / 核心碎 / 最后一波被清光
      if (H.t >= H.dur) { this.finishHold('time'); return; }
      if (H.waveIdx >= H.waveAt.length && !H.queue.length) {
        var alive = this.enemies.filter(function (e) { return e.alive; }).length;
        if (alive === 0) this.finishHold('clear');
      }
    },
    /** 一波的出场顺序：本波内洗牌，至少 2 只远程；第 6 层起带 1~2 只影 */
  rollWaveKinds: function (H) {
      var n = Math.max(1, H.perWave);
      var pool = poolForFloor(this.floor) || ['claw'];
      var ranged = ['necro', 'weaver'];
      var out = [];
      var wantRanged = Math.min(n, H.forceRanged ? 3 : 2);
      for (var i = 0; i < wantRanged; i++) out.push(ranged[i % ranged.length]);
      if (this.floor >= CORE.flyerFromFloor && out.length < n) {
        out.push('shade');
        if (Math.random() < 0.4 && out.length < n) out.push('shade');
      }
      var guard = 0;
      while (out.length < n && guard++ < 200) {
        var k = pool[ri(0, pool.length - 1)];
        // 相邻两只不同：连着两只一样的，玩家读不出"这是一波"
        if (out.length && out[out.length - 1] === k) continue;
        out.push(k);
      }
      // 洗牌：远程/飞行不该永远排在最前面（玩家会背位置而不是看场面）
      for (var s = out.length - 1; s > 0; s--) {
        var j = ri(0, s), tmp = out[s];
        out[s] = out[j]; out[j] = tmp;
      }
      return out;
    },
    /** 排队一波：先给 0.8s 预警（圈边闪 3 下 + 两侧裂纹 + 音效），再开始涌进来 */
  queueWave: function (H, time) {
      var kinds = this.rollWaveKinds(H);
      H.queue = H.queue.concat(kinds);
      H.spawnStartAt = time + CORE.waveWarn;
      H.nextSpawnAt = 0;
      this.warnWave(H, kinds.length);
    },
  warnWave: function (H, n) {
      var self = this;
      this.showCenter('袭击逼近 · 第 ' + H.waveIdx + ' 波 · ' + n + ' 只', '#ffd76a');
      sfx('holdStart');
      if (H.warnRing && H.warnRing.active) {
        H.warnRing.setVisible(true).setAlpha(0).setScale(H.r / 86).setPosition(H.x, H.y);
        this.tweens.killTweensOf(H.warnRing);
        this.tweens.add({
          targets: H.warnRing, alpha: 1, duration: 130, yoyo: true, repeat: 2,
          onComplete: function () { if (H.warnRing && H.warnRing.active) H.warnRing.setAlpha(0).setVisible(false); }
        });
      }
      (H.cracks || []).forEach(function (img) {
        if (!img || !img.active) return;
        img.setVisible(true).setAlpha(0);
        self.tweens.killTweensOf(img);
        self.tweens.add({
          targets: img, alpha: 0.9, duration: 150, yoyo: true, repeat: 2,
          onComplete: function () { if (img.active) img.setAlpha(0).setVisible(false); }
        });
      });
      if (state.settings.screenShake2D !== false) {
        self.cameras.main.shake(90, 0.003);
      }
    },
    /** 队列补怪：左右交替、260~520px、0.35s 一只、受同屏上限约束 */
  updateWaveQueue: function (H, time) {
      if (!H.queue.length || H.ended) return;
      if (!H.spawnStartAt) H.spawnStartAt = time + CORE.waveWarn;
      if (time < H.spawnStartAt) return;
      if (time < (H.nextSpawnAt || 0)) return;
      var alive = this.enemies.filter(function (e) { return e.alive; }).length;
      if (alive >= H.cap) return;      // 超出的排队：上限只限制同屏，不减少总压力

      var key = H.queue.shift();
      H.spawnSide = -(H.spawnSide || 1);
      var side = H.spawnSide;
      var dist = rnd(CORE.spawnMin, CORE.spawnMax);
      var sx = clamp(H.x + side * dist, 160, this.levelWidth - 160);
      // 不刷在圈里贴脸；也不刷在缺口上方（地面怪从上方落下）
      if (Math.abs(sx - H.x) < H.r + 80) sx = H.x + side * (H.r + 100);
      sx = clamp(sx, 160, this.levelWidth - 160);
      if (this.isOverGap(sx)) sx = this.adjustSpawnX(sx);
      var sy = this.groundSurfaceAt(sx) - 100;
      var e = this.spawnEnemy(key, sx, sy, this.floor);
      if (e) e._holdRoom = true;
      H.nextSpawnAt = time + CORE.queueCd;
      H.waveSpawned++;
      if (!H.queue.length) H.spawnStartAt = 0;
    },
    /** 挂机惩罚：每 3 秒判一次，没有输入就扣 1% 最大生命（不致死），并在头顶提示 */
  checkHoldIdle: function (H, time) {
      if (this.heroDead || !this.hero) return;
      if (this.inputActiveNow()) H.lastInputAt = time;
      if (!H.idleAt) H.idleAt = time + CORE.idleCheck;
      if (time < H.idleAt) return;
      H.idleAt = time + CORE.idleCheck;
      if (time - H.lastInputAt < CORE.idleCheck) return;
      var h = this.hero;
      var loss = Math.max(1, Math.round(h.maxHp * CORE.idlePct));
      var before = h.hp;
      h.hp = Math.max(1, h.hp - loss);          // 不致死：最低留 1 点
      if (h.hp !== before) {
        this.showFloat(h.x, h.y - 104, '请积极守护核心', '#8a9aa8', 13);
        this.refreshHud();
      }
    },
    /**
     * 结束袭击并结算（反馈 §3.7）
     * 时间到那一帧就冻结核心受伤 —— 否则"最后一帧被补刀"会把 80% 打成 79%
     * 档位抖一格，玩家会觉得奖励是随机的。
     */
  finishHold: function (reason) {
      var H = this.holdZone;
      if (!H || H.ended) return;
      H.ended = true;
      H.frozen = true;
      H.outcome = reason;
      var ratio = this.coreRatio();
      var pct = Math.round(ratio * 100);
      var band, goldMul = 0, crystal = 0;
      if (reason === 'break' || H.coreHp <= 0) {
        band = '失守'; goldMul = 0;
      } else if (ratio >= 0.8) {
        band = '完美守住'; goldMul = CORE.reward.perfect; crystal = 1;
      } else if (ratio >= 0.5) {
        band = '守住'; goldMul = CORE.reward.normal; crystal = Math.random() < 0.3 ? 1 : 0;
      } else {
        band = '惨胜'; goldMul = CORE.reward.narrow;
      }
      H.goldMul = goldMul;
      // 金币基准公式在宿主里（settleRoomGold），引擎只把倍率带过去，不重复发一份
      this._roomGoldMul = goldMul;
      this._roomHoldFailed = (reason === 'break');
      if (goldMul > 0) this.points += Math.round((10 + this.floor * 2) * goldMul);
      // 深渊魂晶直接落在核心旁，走既有拾取管线（不掉一件新的"待实现"奖励）
      for (var i = 0; i < crystal; i++) {
        this.spawnCrystal(H.x + (i ? 28 : -28), H.surface - 40, 'abyss');
      }
      if (goldMul > 0 && !this.heroDead && this.hero) {
        var heal = Math.max(1, Math.round(this.hero.maxHp * 0.1));
        this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + heal);
        this.showFloat(this.hero.x, this.hero.y - 112, '守住 · 回复 ' + heal + ' 生命', '#73f0b4', 15);
      }
      H.unlocked = true;
      this.paintCoreState();
      this.paintCoreBar();
      if (H.text) H.text.setText(reason === 'break' ? '核心碎裂' : '守住了 · ' + pct + '%');
      if (reason === 'break') {
        H.coreAlive = false;
        this.showCenter('核心碎裂 · 失守（门已开，无奖励）', '#ff8a7a');
        sfx('execute');
        this.cameras.main.shake(240, 0.008);
      } else {
        this.showCenter((reason === 'clear' ? '尸潮被清空 · ' : '袭击结束 · ') + band + ' · 核心 ' + pct + '%', '#73f0b4');
        sfx('doorUnlock');
      }
      if (this.roomObjective) {
        this.roomObjective.done = true;
        this.roomObjective.got = this.roomObjective.need;
      }
      // 走 openPortal：宿主靠 rt:room-cleared 发金币 / 经验 / 三选一（理由见 unlockCollapse）
      this.portalOpen = false;
      this.openPortal(true);
      this.refreshHud();
    },
    /** 兼容旧入口（调试 / 一键通过）：按当前核心血量结算并开门 */
  unlockHold: function () { this.finishHold('debug'); },
    /* ---------- 限时 ---------- */
  startTimed: function (opts) {
      this.destroyTimedRoom();
      var need = opts.need || 25000;
      var cx = this.scale.width / 2, cy = this.hudSafeTop() + 44;
      var barW = Math.round(clamp(this.scale.width * 0.30, 150, 260));
      var text = this.add.text(cx, cy, '', {
        fontFamily: FONT, fontSize: '15px', color: '#ffd76a', fontStyle: 'bold'
      }).setOrigin(0.5).setScrollFactor(0).setDepth(900);
      text.setShadow(0, 2, '#04060f', 5, false, true);
      var gfx = this.add.graphics().setScrollFactor(0).setDepth(900);
      // 入口蜡烛是"这房有时限"的第一眼信号；走远后由贴屏倒计时接手。
      // 放在角色前方而不是屏幕最左：最左会被触控摇杆压住，进门第一眼反而看不到。
      var candleX = Math.min(this.levelWidth - 80, (this.hero ? this.hero.x : 140) + 96);
      var candle = this.add.image(candleX, this.groundY + 2, TEX.candleFull)
        .setOrigin(0.5, 1).setDepth(5).setScale(1.08);
      this.timedRoom = {
        left: need, need: need, expired: false, unlocked: false,
        lastHudAt: 0, killsStart: this.kills || 0,
        text: text, gfx: gfx, candle: candle,
        barW: barW, barX: cx - barW / 2, barY: cy + 15, barWidth: barW,
        expiredAt: 0, lastTickSec: 0
      };
      this.roomObjective = { type: 'timed', need: need, got: 0, done: false };
      this.showCenter('限时房 · ' + Math.round(need / 1000) + ' 秒内清空', '#ffd76a');
      this.paintTimedRoom(this.time.now);
      this.refreshHud();
    },
    /** 限时房的贴屏倒计时 / 进度条 / 入口蜡烛三态 */
  paintTimedRoom: function (time) {
      var T = this.timedRoom;
      if (!T || !T.text || !T.gfx) return;
      if (T.unlocked) {
        T.text.setVisible(false); T.gfx.setVisible(false);
        return;
      }
      T.text.setVisible(true); T.gfx.setVisible(true);
      var left = Math.max(0, T.left);
      var ratio = clamp(left / T.need, 0, 1);
      var color = T.expired || left <= 5000 ? '#ff5d7a' : (left <= 10000 ? '#ffa25a' : '#ffd76a');
      var label = T.expired
        ? (time - T.expiredAt < 2500 ? '时间到 · 敌人强化' : '超时 · 敌人强化')
        : ('限时 ' + Math.ceil(left / 1000) + 's');
      T.text.setText(label).setColor(color);
      T.barWidth = Math.round(T.barW * (T.expired ? 0 : ratio));
      var col = parseInt(color.slice(1), 16);
      var g = T.gfx;
      g.clear();
      g.fillStyle(0x080c16, 0.86);
      g.fillRoundedRect(T.barX - 4, T.barY - 3, T.barW + 8, 12, 5);
      g.lineStyle(1, col, 0.42);
      g.strokeRoundedRect(T.barX - 4, T.barY - 3, T.barW + 8, 12, 5);
      if (T.barWidth > 0) {
        g.fillStyle(col, 0.94);
        g.fillRoundedRect(T.barX, T.barY, T.barWidth, 6, 3);
        g.fillStyle(0xffffff, 0.22);
        g.fillRect(T.barX + 2, T.barY + 1, Math.max(0, T.barWidth - 4), 1);
      }
      if (!T.expired && left > 0 && left <= 5000) {
        var tickSec = Math.ceil(left / 1000);
        if (tickSec !== T.lastTickSec) {
          T.lastTickSec = tickSec;
          this.tweens.killTweensOf(T.text);
          T.text.setScale(1.18);
          this.tweens.add({ targets: T.text, scale: 1, duration: 220, ease: 'Cubic.easeOut' });
          sfx('tick');
        }
      }
      if (T.candle && T.candle.active) {
        var key = T.expired ? TEX.candleOut : (ratio <= 0.34 ? TEX.candleLow : TEX.candleFull);
        if (T.candle.texture.key !== key) T.candle.setTexture(key);
        T.candle.setAlpha(T.expired ? 0.72 : 0.92 + 0.08 * Math.sin(time / 130));
      }
    },
  updateTimed: function (dt, time) {
      var T = this.timedRoom;
      if (!T) return;
      if (T.unlocked) { this.paintTimedRoom(time); return; }
      if (!T.expired) {
        T.left = Math.max(0, T.left - dt);
        if (T.left <= 0) {
          T.expired = true;
          T.expiredAt = time;
          this.empowerRoomEnemies();
          this.showCenter('时间到 · 敌人强化（仍可清空通关）', '#ff8a7a');
          this.cameras.main.flash(120, 120, 30, 40);
        }
      }
      var alive = this.enemies.filter(function (e) { return e.alive; }).length;
      if (alive === 0 && !this.roomObjective.done) {
        this.roomObjective.done = true;
        this.roomObjective.got = this.roomObjective.need;
        T.unlocked = true;
        if (!T.expired) {
          var bonus = Math.ceil(T.left / 1000) * 3 + ((this.kills || 0) - T.killsStart) * 2;
          this.points += bonus;
          this.showCenter('限时完成 · 奖励 +' + bonus, '#73f0b4');
        }
        this.checkFloorClear(true);
      }
      this.paintTimedRoom(time);
      if (time - T.lastHudAt > 220) { T.lastHudAt = time; this.refreshHud(); }
    },
    /* ---------- 机制清理 ---------- */
  destroyHoldZone: function () {
      var H = this.holdZone;
      if (!H) return;
      var kill = function (objs) {
        objs.forEach(function (o) { if (o && o.active !== false && o.destroy) o.destroy(); });
      };
      if (H.critTween) { H.critTween.stop(); H.critTween = null; }
      var all = [H.gfx, H.text, H.sprite, H.barPlate, H.barG, H.shield, H.warnRing];
      // 裂纹是 scrollFactor(0) 的画框元素：不拆掉会跟着玩家走进下一个房间
      if (H.cracks) all = all.concat(H.cracks);
      all.forEach(function (o) {
        if (!o) return;
        try { this.tweens.killTweensOf(o); } catch (e) { /* 忽略 */ }
      }, this);
      kill(all);
      this.holdZone = null;
    },
  destroyTimedRoom: function () {
      var T = this.timedRoom;
      if (!T) return;
      [T.text, T.gfx, T.candle].forEach(function (o) {
        if (!o) return;
        try { this.tweens.killTweensOf(o); } catch (e) { /* 忽略 */ }
        if (o.active !== false && o.destroy) o.destroy();
      }, this);
      this.timedRoom = null;
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.机制 = {
    TRAP: TRAP,
    MECHANIC: MECHANIC,
    MECH_DIFF: MECH_DIFF,
    MECH_BASE: MECH_BASE,
    CORE: CORE,
    方法集: 方法集
  };
  for (var __k in P["机制"]) {
    if (Object.prototype.hasOwnProperty.call(P["机制"], __k)) P._符号表[__k] = P["机制"][__k];
  }
  P._模块.push("机制");
  P._接线.push(function (表) {
    CHAIN = 表.CHAIN;
    DIVE = 表.DIVE;
    DODGE = 表.DODGE;
    FONT = 表.FONT;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    LINK = 表.LINK;
    PIT = 表.PIT;
    RANGED_ATTACK = 表.RANGED_ATTACK;
    STAMINA = 表.STAMINA;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    TOWER = 表.TOWER;
    UI = 表.UI;
    clamp = 表.clamp;
    nonCombatRoom = 表.nonCombatRoom;
    poolForFloor = 表.poolForFloor;
    ri = 表.ri;
    rnd = 表.rnd;
    sfx = 表.sfx;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
