// 模块：表现2D/敌人AI   职责：十余种敌人行为 / 前摇霸体 / 对空扑击 / 掷矛与吐丝
// 依赖：结算     暴露：深渊.表现2D.敌人AI
// 事件：订阅 帧 — 发布 敌人出手

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CELL, CORE, HOST, SHIELD_TURN, TEX, TOGGLES,
      TOWER, UI, WEB, clamp, nonCombatRoom, ri,
      rnd, sfx, state;
  P._外部["敌人AI"] = ["CELL","CORE","HOST","SHIELD_TURN","TEX","TOGGLES","TOWER","UI","WEB","clamp","nonCombatRoom","ri","rnd","sfx","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CELL = 表.CELL;
    CORE = 表.CORE;
    HOST = 表.HOST;
    SHIELD_TURN = 表.SHIELD_TURN;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    TOWER = 表.TOWER;
    UI = 表.UI;
    WEB = 表.WEB;
    clamp = 表.clamp;
    nonCombatRoom = 表.nonCombatRoom;
    ri = 表.ri;
    rnd = 表.rnd;
    sfx = 表.sfx;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

var RHYTHM = {
    armorRatio: 0.40,     // 前摇后 40% 霸体
    armorMinFloor: 4,     // 前 3 层不霸体（教学区）
    pounceWindup: 300,    // 近战怪对空扑击的前摇（可闪）
    pounceSpeedX: 250,
    pounceSpeedY: 700,    // 横厅：跳高 700²/(2×1700) ≈ 144px（够平台，不够一层楼）
    /* 3.0.2 · §1.7：竖塔专用起跳速度
       层距 220，而 GRAVITY = 1700 → 够到 220 需要 v ≥ √(2×1700×220) ≈ 865。
       取 900 → 跳高 ≈ 238px，比层距多 18px 的余量（踩准楼板边缘也够）。
       ⚠️ 只给竖塔用：横厅的 pounce 保持 700，否则怪会跳得更高、把
          "站双层平台就安全"的节奏整个改掉（那是 3.0 之前的平衡）。 */
    pounceSpeedYTower: 900,
    pounceTime: 900,
    pounceCd: 2600,
    pounceMinFloor: 4,
    pounceRange: 280,
    pounceRise: 70,       // 玩家必须比怪高这么多，才值得起跳扑
    stompBounce: 720,     // 踩头弹起速度
    stompDamage: 0.6,     // 踩头伤害 = 攻击力 × 0.6
    stompWindowVy: 160,   // 下坠速度达到它才算"踩"
    stompCd: 400          // 同一只怪的连续踩头间隔
  };

  /** 骷髅骑兵：近战为主，中远距离有概率改掷长矛（长矛带抛物线，看得见、闪得掉） */
var MOB_THROW = {
    cd: 1400,         // 每隔这么久掷一次「要不要掷矛」的判定（不是每帧都掷，否则等于必掷）
    chance: 0.35,     // 每次判定的掷矛概率
    minDist: 96,      // 比这更近就老实近战（贴脸掷矛不合理）
    maxDist: 380,     // 超出这个距离它还没进入攻击距离，自然不会起手
    speed: 470,       // 出手速度
    gravity: 340,     // 抛物线重力（比玩家重力轻，飞得更平）
    mult: 1.1,        // 伤害倍率
    stick: 900        // 落地插在地上到消失(ms)
  };

  // ============================================================
  //  敌人图鉴（类型 → 属性与行为）
  // ============================================================
var ENEMY_TYPES = {
    claw:     { name: '黑暗爪牙',   tier: 'normal', behavior: 'chaser',  hp: 24,  atk: 4,  speed: 72,  w: 30, h: 44, scale: 1.0,  tex: 'enemy', color: 0x8a2a5a, attackRange: 58,  windup: 340, recover: 420, detect: 430 },
    skeleton: { name: '骷髅骑兵',   tier: 'normal', behavior: 'chaser',  hp: 32,  atk: 5,  speed: 98,  w: 30, h: 44, scale: 1.0,  tex: 'enemy', color: 0x8a8a9a, attackRange: 62,  windup: 300, recover: 460, detect: 470, throw: true },
    zombie:   { name: '死尸',       tier: 'normal', behavior: 'chaser',  hp: 44,  atk: 6,  speed: 52,  w: 32, h: 46, scale: 1.05, tex: 'enemy', color: 0x4a7a4a, attackRange: 58,  windup: 520, recover: 560, detect: 380, thorn: 1 },
    magma:    { name: '岩浆行者',   tier: 'normal', behavior: 'charger', hp: 36,  atk: 7,  speed: 86,  w: 32, h: 46, scale: 1.05, tex: 'enemy', color: 0xb04a1a, attackRange: 72,  windup: 430, recover: 540, detect: 520 },
    shade:    { name: '影（附身）', tier: 'normal', behavior: 'flyer',   hp: 28,  atk: 6,  speed: 112, w: 30, h: 30, scale: 0.95, tex: 'enemy', color: 0x2a2a4a, attackRange: 52,  windup: 300, recover: 380, detect: 540, fly: true },
    mimic:    { name: '镜像怪',     tier: 'mirror', behavior: 'chaser',  hp: 42,  atk: 8,  speed: 106, w: 30, h: 44, scale: 1.0,  tex: 'enemy', color: 0x6a3ab0, attackRange: 64,  windup: 300, recover: 400, detect: 480, tint: 0xd0b0ff },
    guard:    { name: '精英守卫',   tier: 'elite',  behavior: 'charger', hp: 72,  atk: 11, speed: 94,  w: 34, h: 50, scale: 1.2,  tex: 'enemy', color: 0xd4a02a, attackRange: 78,  windup: 450, recover: 540, detect: 580, tint: 0xfff0c0 },
    necro:    { name: '死灵法师',   tier: 'elite',  behavior: 'shooter', hp: 56,  atk: 9,  speed: 66,  w: 32, h: 48, scale: 1.15, tex: 'enemy', color: 0x5a3a8a, attackRange: 340, windup: 540, recover: 700, detect: 560, keepDist: 220 },
    lord:     { name: '层主',       tier: 'boss',   behavior: 'boss',    hp: 160, atk: 14, speed: 84,  w: 42, h: 60, scale: 1.5,  tex: 'boss',  color: 0xb0182a, attackRange: 92,  windup: 520, recover: 620, detect: 720 },
    shadowking:{ name: '影之皇',    tier: 'boss',   behavior: 'boss',    hp: 240, atk: 18, speed: 100, w: 44, h: 64, scale: 1.7,  tex: 'boss',  color: 0x3a0a2a, attackRange: 100, windup: 460, recover: 520, detect: 820, tint: 0xe0c0ff },

    /* ---------------- 机制型敌人（B 项）----------------
       为什么加它们：原来 10 种敌人的区别只有"血量 / 速度 / 行为"，
       而行为又只有追击 / 冲锋 / 飞行 / 远程四种 —— **打法完全一样**：
       靠近、按 J、躲开。加数量不会改变这件事。
       这三只各自封掉一条玩家最省事的路径，逼你动用工具箱里的某一件：
         bulwark  铁壁兵  → 正面免疫：不许站桩平砍，必须跳劈（从上方）或绕后
         weaver   织网者  → 织网减速：不许硬吃远程，必须用闪避切断
         sacrificer 献祭者 → 给同伴套盾：不许按"最近的先打"，必须换目标
       三只都刻意配了"能看出来的解法"，而不是纯数值压制。 */
    bulwark:  { name: '铁壁兵',   tier: 'normal', behavior: 'bulwark', hp: 40,  atk: 6,  speed: 68,  w: 34, h: 48, scale: 1.1,  tex: 'enemy', color: 0x4a6a8a, attackRange: 68,  windup: 480, recover: 560, detect: 520, shieldFront: true },
    weaver:   { name: '织网者',   tier: 'normal', behavior: 'shooter', hp: 30,  atk: 4,  speed: 74,  w: 32, h: 44, scale: 1.0,  tex: 'enemy', color: 0x3a5a4a, attackRange: 300, windup: 620, recover: 820, detect: 540, keepDist: 240, web: true },
    sacrificer:{ name: '献祭者',  tier: 'elite',  behavior: 'support', hp: 48,  atk: 6,  speed: 72,  w: 30, h: 48, scale: 1.1,  tex: 'enemy', color: 0x7a1a2a, attackRange: 320, windup: 560, recover: 700, detect: 620, keepDist: 260, auraShield: true }
  };

function poolForFloor(floor) {
    var pool = ['claw', 'skeleton'];
    if (floor >= 2) pool.push('zombie');
    if (floor >= 3) pool.push('magma');
    if (floor >= 4) pool.push('shade');
    // 机制型敌人从第 5 层开始逐个登场：给玩家足够时间先学会基本操作，
    // 再让"某一种打法被针对"成为压力来源 —— 它们的作用是制造变化，不是制造难度墙
    if (floor >= 5) pool.push('bulwark');
    if (floor >= 6) pool.push('necro');
    if (floor >= 7) pool.push('weaver');
    if (floor >= 9) pool.push('sacrificer');
    return pool;
  }

  // 敌人属性显示用的中文标签
var TIER_NAMES = { normal: '普通', elite: '精英', mirror: '镜像', boss: '首领' };

var BEHAVIOR_NAMES = { chaser: '追击', charger: '冲锋', flyer: '飞行', shooter: '远程', boss: '首领', bulwark: '持盾', support: '辅助' };

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /** 按房间类型决定敌人编成 */
  spawnEnemies: function (roomType) {
      // 3.0 批6：竖塔的敌人**沿 y 分布**（每层 1 只），不再是"沿 x 均分 + 从最高面往下掉"。
      // 原来那套在竖塔里会把所有怪一起落到井底 —— 玩家下到第 3 层会发现整座塔已经空了。
      if (this._verticalRoom) return this.spawnTowerEnemies(roomType);
      var floor = this.floor;
      var pool = poolForFloor(floor);
      var list = [];
      var i, n;
      var nonCombat = nonCombatRoom(roomType);

      if (nonCombat) {
        // 非战斗房间：没有敌人
      } else if (roomType === 'boss') {
        list.push((floor >= 3 && Math.random() < 0.35) ? 'shadowking' : 'lord');
        if (floor >= 2) list.push(pool[ri(0, pool.length - 1)]);
      } else if (roomType === 'elite') {
        list.push(Math.random() < 0.5 ? 'guard' : 'necro');
        list.push(Math.random() < 0.5 ? 'guard' : 'necro');
        list.push(pool[ri(0, pool.length - 1)]);
      } else if (roomType === 'mirror') {
        n = clamp(1 + Math.floor(floor / 3), 1, 3);
        for (i = 0; i < n; i++) list.push('mimic');
      } else if (roomType === 'start') {
        n = clamp(1 + Math.floor(floor / 3), 1, 3);
        for (i = 0; i < n; i++) list.push(pool[ri(0, pool.length - 1)]);
      } else {
        // 敌人数：原式 `clamp(2 + floor/2 + ri(0,2), 2, 7)` 在**层 10 就封顶 7 只**，
        // 而房间长度那时还在随层数上涨 → 后期房间越宽、里面反而越空。
        //
        // 现在数量同时受两条约束、取较大者（上限 want 也按房间长度给）：
        //   · byFloor —— 层数强度（原有成长曲线，前期手感不变）
        //   · bySize  —— 把房间铺满所需（每 ~700px 一只）
        // 加了 bySize 是必须的：桌面房间长度有 `W×2` 这个下限（1920 屏 → 3840px），
        // 只按层数给 2~4 只的话，把敌人摊开反而比原来"挤在第二屏"更空 ——
        // 首怪是近了，但打完第一只要跑 900px 才见下一只。
        var want = clamp(Math.round(this.levelWidth / 240), 4, 9);
        var byFloor = 2 + Math.floor(floor / 2);
        var bySize = Math.round(this.levelWidth / 700);
        n = clamp(Math.max(byFloor, bySize) + ri(0, 2), 2, want);
        for (i = 0; i < n; i++) list.push(pool[ri(0, pool.length - 1)]);
        if (floor >= 2 && Math.random() < 0.35) list.push(Math.random() < 0.5 ? 'guard' : 'necro');
      }

      var self = this;

      // 出生点必须在**所有平台之上**。
      // 地面敌人原来固定用 groundY - 80，而这个高度正好落在平台的碰撞层里：敌人一出生
      // 就嵌在平台中间 —— 卡住不动、打不到、也不掉下来，于是「剩余敌人」永远清不了零。
      // 从平台上方落下，结果只有两种：站在平台顶面，或者落回地面，都正常。
      var platformTopY = self.groundY;
      self.platformTiles.forEach(function (t) { if (t.y < platformTopY) platformTopY = t.y; });
      var dropY = Math.min(self.groundY - 80, platformTopY - 60);

      // 水平铺开：原来 x 是「上一只 + 150~260」累加出来的，idx 越大越容易越过关卡右端，
      // 一旦越过就被塞回同一段区间 —— 几只敌人会叠在同一个点上，看起来像一个怪，
      // 实际是两个，打死一个还有一个。
      //
      // ⚠️ 出生区间前移（用户反馈："跑好几分钟才能打一两只怪"）
      // ------------------------------------------------------------
      // 原来 `spanStart = 屏宽 + 60`、且第 0 只固定钉在 `屏宽 + 140` ——
      // 意味着**进房后的整块第一屏永远没有敌人**，每次都得先白跑一屏才见到第一只怪；
      // 房间被拉长到 2200 后这段空跑更长。改成从屏幕中段（0.45W）起铺：
      // 玩家从 x=140 出发，几步之内就接触，进房即有仗打。
      var spanStart = Math.round(self.scale.width * 0.45);
      var spanEnd = Math.max(spanStart + 40, self.levelWidth - 120);
      var step = (spanEnd - spanStart) / Math.max(1, list.length);

      list.forEach(function (key, idx) {
        var def = ENEMY_TYPES[key];
        if (!def) return;
        var x = spanStart + step * (idx + 0.5) + rnd(-step * 0.22, step * 0.22);
        x = clamp(x, spanStart, spanEnd);
        // P3：断桥的缺口上方不刷怪（掉进坑里会被判"脱离战斗"，房间反而更好清）
        x = self.adjustSpawnX(x);
        // 飞行怪的高度随便放都行（它们不与地形碰撞，见 spawnEnemy），
        // 地面怪则从平台上方落下
        var y = def.fly ? rnd(self.scale.height * 0.3, self.groundY - 130) : dropY;
        var e = self.spawnEnemy(key, x, y, floor);
        // 镜像房间：镜像怪按玩家属性成长（越强越难打）
        if (e && key === 'mimic' && roomType === 'mirror') {
          // 数值：宿主接了 enemyScaler 就由它算（tier==='mirror' 分支按玩家属性定标），
          // 这里的硬覆写只在没有宿主时兜底 —— 否则会把宿主算好的数值又盖回去。
          // 名字与标签始终照旧（那是"镜像"的表现，与数值来源无关）。
          if (!HOST.enemyScaler) {
            e.maxHp = Math.round(Math.max(36, self.hero.attack * 3 + self.hero.maxHp * 0.45));
            e.hp = e.maxHp;
            e.atk = Math.max(6, Math.round(self.hero.attack * 0.6));
          }
          // ⚠️ 基底必须是 **e.def**，不是原始表 def（2.9.1 F5）
          // spawnEnemy 已经按 heroRanged() 把镜像怪改成了 shooter（mimicDef，同弹道 / 同射程），
          // 这里若用 ENEMY_TYPES 的原始 chaser 覆盖，shooter 配置会被整份丢掉 ——
          // 表现就是"玩远程英雄进镜像房，镜像怪照样贴脸挥砍"。
          e.def = Object.assign({}, e.def, { name: '镜像·' + self.hero.name });
          e.name = e.def.name;
          if (e.nameLbl) e.nameLbl.setText(e.name);
          if (e.atkLbl) e.atkLbl.setText('攻 ' + e.atk);
        }
      });

      // 平台上站远程敌人：平台从「路过」变成「必须处理的战术地形」
      if (!nonCombat && this.platformPerches.length && list.length) {
        var perches = this.platformPerches.slice();
        var want = (this.floor >= 3 && Math.random() < 0.4) ? 2 : (Math.random() < 0.6 ? 1 : 0);
        for (var pi = 0; pi < want && perches.length; pi++) {
          var spot = perches.splice(ri(0, perches.length - 1), 1)[0];
          var pk = Math.random() < 0.5 ? 'necro' : 'skeleton';
          var pe = this.spawnEnemy(pk, spot.x, spot.y, this.floor);
          if (pe) {
            pe.name = pe.name + ' · 高台';
            pe.onPerch = true;
            if (pe.nameLbl) pe.nameLbl.setText(pe.name);
          }
        }
      }
    },
    /**
     * 竖塔的敌人投放（3.0 批6 · §2.6 / S6）
     * ------------------------------------------------------------
     * 规则：**每层 1 只**（层距 220 只够 1v1），井底那层不放 ——
     * 井底是"被追下来的怪汇合、决战"的地方，一进去就被围死就没人愿意往下走了。
     * 位置：每层的 x 随机，但避开左端（玩家出生点 / 走位区），
     * 高度直接落在该层楼板顶面上方 —— 不再"从最高面往下掉"。
     * 第 1 层也放：玩家一下来就得处理它，这就是"每层都要停一下"的第一个决定。
     */
  spawnTowerEnemies: function (roomType) {
      var floor = this.floor;
      var pool = poolForFloor(floor);
      var decks = (this.towerDecks || []).slice();
      if (!decks.length) return;
      var W = this.levelWidth;
      var self = this;
      var count = 0;
      // 3.0.2 · §1.7：竖塔的远程配额
      // ------------------------------------------------------------
      // 池子里的远程 / 投掷单位只要已经解锁，就有 TOWER.rangedChance 的概率被优先抽中。
      // 为什么不是"每层固定一只远程"：那会让整座塔的节奏变成可背板的
      // （第 2 层必是一只远程），而作者要的是"站着不动就有人打你"的压力感。
      var rangedKeys = pool.filter(function (key) {
        var def = ENEMY_TYPES[key];
        return def && (def.behavior === 'shooter' || def.throw);
      });
      function pickKey() {
        if (rangedKeys.length && Math.random() < TOWER.rangedChance) {
          return rangedKeys[ri(0, rangedKeys.length - 1)];
        }
        return pool[ri(0, pool.length - 1)];
      }
      decks.forEach(function (d) {
        var key = pickKey();
        // x：右半部分的随机位置（左端留给出生与走位，墙上还有层号刻痕）
        // 下限 0.45W：出生点在 0.30W，留出 ~190px 的缓冲，不会一进房就贴脸
        var x = Math.round(rnd(W * 0.45, W * 0.86));
        var y = d.y - 30;
        var e = self.spawnEnemy(key, x, y, floor);
        if (!e) return;
        count++;
        e._towerLevel = d.level;
        e.spawnLevel = d.level;
      });
      // 与横厅同档的总量（6~10 只）：竖塔层数就是它的敌人上限，不再额外加。
      if (this.floor >= 2 && count > 0 && Math.random() < 0.35) {
        // 额外一只精英，压在第 2 层的另一侧（同一层两只 = 1v2，练走位）
        var d2 = decks[Math.min(1, decks.length - 1)];
        var key2 = Math.random() < 0.5 ? 'guard' : 'necro';
        var e2 = this.spawnEnemy(key2, Math.round(rnd(W * 0.30, W * 0.58)), d2.y - 30, floor);
        if (e2) { e2._towerLevel = d2.level; e2.spawnLevel = d2.level; }
      }
      // 远程怪的"高台"在竖塔里就是它自己那一层：把它们标记出来，批7 的弹丸穿层要用
      this.enemies.forEach(function (e) {
        if (e && e.alive && e.behavior === 'shooter') e.onTowerDeck = true;
      });
    },
    /**
     * 敌人属性：优先问宿主（经典公式），宿主没接就退回引擎内置曲线
     * 内置曲线保留原样：hp = def.hp×(1+0.2(f−1))、atk = def.atk×(1+0.15(f−1))
     *
     * 宿主还可以顺带回一个可选的 `ai` 倍率包（移速 / 前摇 / 后摇 / 索敌），
     * 用来做「不只是更肉更痛，而是更主动」的那一层加强 —— 见 boostEnemyDef。
     */
  enemyStats: function (def, floor, key) {
      if (HOST.enemyScaler) {
        try {
          var r = HOST.enemyScaler({
            key: key, tier: def.tier, baseHp: def.hp, baseAtk: def.atk,
            floor: floor,
            roomType: this.roomNode ? this.roomNode.type : null
          });
          if (r && r.hp > 0) {
            return {
              hp: Math.round(r.hp),
              atk: Math.max(1, Math.round(r.atk > 0 ? r.atk : def.atk)),
              ai: r.ai || null
            };
          }
        } catch (e) {
          console.warn('[战斗2D] 宿主的敌人属性函数出错，退回内置曲线：', e);
        }
      }
      var scale = 1 + (floor - 1) * 0.2;
      return {
        hp: Math.round(def.hp * scale),
        atk: Math.round(def.atk * (1 + (floor - 1) * 0.15)),
        ai: null
      };
    },
    /**
     * 把 AI 缩放应用到 def 的**副本**上
     * ------------------------------------------------------------
     * 敌人的移速 / 前摇 / 后摇 / 索敌范围在 AI 状态机里是被 `def.xxx` 直接读的
     * （十几处），所以不去改那些读取点，而是**换掉 def 本身** —— `e.def` 跟着换，
     * 后面所有读取自然生效。和 mimicDef 是同一个套路。
     *
     * ⚠️ 前摇有下限（200ms）：完美闪避的窗口是固定的 150ms，玩家要"看到起手 →
     *    在命中瞬间闪"；前摇一旦压到窗口附近，这一击就变成没法反应的抽奖，
     *    那不是变强、是变坏。后摇下限 140ms 同理（留出反击的缝）。
     */
  boostEnemyDef: function (def, ai) {
      if (!ai) return def;
      var out = {};
      for (var k in def) out[k] = def[k];
      if (ai.speed) out.speed = Math.max(12, Math.round(def.speed * ai.speed));
      if (ai.windup) out.windup = Math.max(200, Math.round(def.windup * ai.windup));
      if (ai.recover) out.recover = Math.max(140, Math.round(def.recover * ai.recover));
      if (ai.detect) out.detect = Math.round(def.detect * ai.detect);
      if (ai.attackRange) out.attackRange = Math.round(def.attackRange * ai.attackRange);
      return out;
    },
  spawnEnemy: function (key, x, y, floor) {
      var def = ENEMY_TYPES[key];
      if (!def) return null;
      // 镜像怪照玩家英雄：造型一致，攻击方式也一致（玩家远程，它就远程）
      if (key === 'mimic') def = this.mimicDef(def);
      var tex = 角色形象.ensureMobTexture(this, key, this.heroLookId);
      this.ensureMobAnims(key, tex);
      var spr = this.physics.add.sprite(x, y, tex, 0);
      spr.setOrigin(0.5, 1);
      spr.setScale(def.scale || 1);
      spr.setDepth(8);
      this.enemyGroup.add(spr);
      spr.body.setSize(def.w, def.h);
      // 偏移要按**这一帧的真实尺寸**算。原来写死 CELL(=64)，而各角色的精灵帧并不都是
      // 64 高（实测约 52）—— 碰撞体整体上移了十几像素：高台上的远程敌人一出生就嵌进
      // 平台、卡在那儿清不掉（「怪都打完了还显示剩余敌人 1」），玩家打它时的判定也偏上。
      var frameW = (spr.frame && spr.frame.realWidth) || CELL;
      var frameH = (spr.frame && spr.frame.realHeight) || CELL;
      spr.body.setOffset((frameW - def.w) / 2, frameH - def.h);
      spr.body.setAllowGravity(!def.fly);
      // 飞行怪不与地形碰撞：它们的悬浮高度必然和平台层重叠（手机横屏时平台几乎占满了
      // 地面以上的空间，没有能避开的空档），不穿过去就会被平台顶住 —— 卡在那儿不动、
      // 打不到、也不掉下来，于是「剩余敌人」永远清不了零。
      // 玩家打飞行怪靠的是距离判定而不是物理接触，所以关掉碰撞没有副作用。
      if (def.fly) spr.body.checkCollision.none = true;
      // 世界边界：不设的话，被击退时敌人会带着速度一路飞出关卡，直到 updateEnemies
      // 里那个「x < -120 或 x > levelWidth + 120」的兜底把它判成「脱离战斗」直接抹掉 ——
      // 玩家看到的就是「怪被打飞到屏幕外面，然后凭空消失」。
      // 主角一直有这条边界（hero.setCollideWorldBounds），敌人漏了。
      spr.setCollideWorldBounds(true);
      if (def.fly) spr.setVelocityY(0);
      if (def.tint) spr.setTint(def.tint);

      var stats = this.enemyStats(def, floor, key);
      // 敌人强化（AI 层）：宿主给了 ai 倍率包就换一份 def 副本 ——
      // e.def 之后读到的就是缩放后的移速 / 前摇 / 后摇 / 索敌。
      // 必须在 e = {...} 之前换，因为 e.def 存的就是这个引用。
      if (stats.ai) def = this.boostEnemyDef(def, stats.ai);
      var hp = stats.hp;

      var e = {
        // 3.0 批7：稳定 id —— 验收脚本要能跟住"这一只怪是不是追下来了"
        id: (this._enemySeq = (this._enemySeq || 0) + 1),
        key: key, def: def, sprite: spr, name: def.name, tier: def.tier, behavior: def.behavior,
        hp: hp, maxHp: hp, atk: stats.atk,
        alive: true, state: 'patrol', dir: Math.random() < 0.5 ? -1 : 1,
        hurtUntil: 0, attackAt: 0, didHit: false, patrolUntil: 0,
        windupUntil: 0, recoverUntil: 0, nextSpecial: 0, chargeUntil: 0
      };
      // 本房间被深渊魂晶强化过 → 之后刷出来的怪吃同一份加成（见 empowerRoomEnemies）
      if (this._roomEmpower > 0) {
        var hpF = Math.pow(1.2, this._roomEmpower), atkF = Math.pow(1.15, this._roomEmpower);
        e.maxHp = Math.round(e.maxHp * hpF);
        e.hp = e.maxHp;
        e.atk = Math.round(e.atk * atkF);
      }
      spr.play(角色形象.mobAnimKeys(key).walk);
      this.enemies.push(e);

      // 头顶血条 + 名字/攻击标签（敌人属性显示）
      // 条宽贴着精灵本体，不再固定比精灵宽一截
      // 血条贴住该角色的实际体型（各角色视觉宽度差得很多，不再按 64px 单元算）
      var inkW = 角色形象.visualWidth(key, this.heroLookId) * (def.scale || 1);
      e.barW = Math.round(clamp(inkW * 1.15 + 8, 32, 76));
      e.meter = this.createMeter({ key: 'hp', h: 7 });
      e.nameLbl = this.add.text(0, 0, def.name, {
        fontSize: '11px', color: UI.tier[def.tier] || UI.tier.normal, fontStyle: 'bold'
      }).setOrigin(1, 0.5).setDepth(9).setVisible(false);
      e.nameLbl.setShadow(0, 1, '#04060f', 4, false, true);
      e.atkLbl = this.add.text(0, 0, '攻 ' + e.atk, {
        fontSize: '11px', color: UI.sub
      }).setOrigin(0, 0.5).setDepth(9).setVisible(false);
      e.atkLbl.setShadow(0, 1, '#04060f', 4, false, true);
      this.meterParts(e.meter).forEach(function (o) { o.setDepth(9); });
      this.setMeterVisible(e.meter, false);

      if (def.tier === 'boss') {
        this.boss = e;
        this.setMeterVisible(this.bossMeter, true);
        this.bossName.setVisible(true);
        this.bossText.setVisible(true);
        this.bossName.setText(def.name);
        this.bossText.setText('生命 ' + hp + ' / ' + hp);
        this.setMeterValue(this.bossMeter, 1);
      }
      return e;
    },
    /**
     * 镜像怪的运行时配置：照当前英雄切换近战 / 远程
     * 玩家是游侠 / 法师 / 贤者时，它改用「同一种弹道 + 镜像紫」远距离放风筝；
     * 玩家是近战英雄时维持原样。改的是副本，不动 ENEMY_TYPES 原表。
     */
  mimicDef: function (base) {
      var def = {};
      for (var k in base) def[k] = base[k];
      var rg = this.heroRanged();
      if (rg) {
        def.behavior = 'shooter';
        def.rangedKind = rg.kind;
        def.rangedSpeed = Math.round(rg.cfg.speed * 0.72);   // 比玩家慢一档：看得见、闪得掉
        def.attackRange = 330;
        def.keepDist = 200;
        def.name = '镜像怪 · ' + rg.name;
      } else {
        def.rangedKind = null;
      }
      return def;
    },
    /** 敌人身上的护盾环（献祭者给的）—— 没有这个环，玩家看不出"该先打谁" */
  refreshEnemyShieldRing: function (e) {
      if (!e || !e.sprite || !e.sprite.active) return;
      if (e.shield > 0) {
        if (!e.shieldRing) {
          e.shieldRing = this.add.circle(0, 0, 24, 0x5fd0e0, 0.14).setDepth(10);
          e.shieldRing.setStrokeStyle(2, 0x5fd0e0, 0.75);
        }
        e.shieldRing.setVisible(true);
        e.shieldRing.setPosition(e.sprite.x, e.sprite.y - 26);
      } else if (e.shieldRing) {
        e.shieldRing.setVisible(false);
      }
    },
    // ---------- 敌人属性显示 ----------
    /** 头顶血条 + 名字/攻击标签 + 目标面板（最近敌人：生命 / 攻击 / 速度 / 行为） */
  updateEnemyMeters: function () {
      var h = this.hero;
      var dt = this._dt || 16.7, now = this.time.now;
      var nearest = null, nd = 1e9;
      var self = this;
      var cam = this.cameras.main;
      var viewL = cam.scrollX - 80, viewR = cam.scrollX + this.scale.width + 80;
      // 3.0：竖塔的视野是**纵向**受限的 —— 只判 x 会把"下面几层的那只怪"当成最近敌人，
      // 于是左下角的目标面板一直亮着、还正好盖在出生点上（实测截图里玩家被它挡住）。
      var viewT = cam.scrollY - 80, viewB = cam.scrollY + this.scale.height + 80;

      this.enemies.forEach(function (e) {
        if (!e.alive || !e.meter) return;
        var onScreen = e.sprite.x > viewL && e.sprite.x < viewR &&
                       e.sprite.y > viewT && e.sprite.y < viewB;
        var d = Math.abs(e.sprite.x - h.x);
        // 最近敌人只在**屏内**的里面挑：屏外的怪不该抢走目标面板
        if (onScreen && d < nd) { nd = d; nearest = e; }
        var show = onScreen && (e.tier !== 'normal' || e === nearest || e.hp < e.maxHp);
        // 3.0：竖塔里血条会跟着敌人一起卷到 HUD 后面 —— 那一段本来就读不到，
        // 画上去只会压在按钮行上变成噪音（横厅里因为房间只有一层，几乎没有机会发生）
        if (show && (e.sprite.y - e.sprite.displayHeight - 13) < self.hudSafeTop()) show = false;
        self.setMeterValue(e.meter, e.hp / e.maxHp);
        if (show) {
          var bw = e.barW;
          var by = e.sprite.y - e.sprite.displayHeight - 13;
          self.placeMeter(e.meter, Math.round(e.sprite.x - bw / 2), Math.round(by), bw);
          self.updateMeter(e.meter, dt, now);
          // 名字 + 攻击：两段不同语义色，合起来在血条上方居中
          var mid = e.sprite.x;
          var nw = e.nameLbl.width, aw = e.atkLbl.width, gap = 6;
          var start = mid - (nw + aw + gap) / 2;
          e.nameLbl.setPosition(Math.round(start + nw), Math.round(by - 10));
          e.atkLbl.setPosition(Math.round(start + nw + gap), Math.round(by - 10));
          e.nameLbl.setVisible(e === nearest || e.tier !== 'normal' || e.hp < e.maxHp);
          e.atkLbl.setVisible(e.nameLbl.visible);
        } else if (e.meter.visible !== false) {
          e.nameLbl.setVisible(false);
          e.atkLbl.setVisible(false);
        }
        self.setMeterVisible(e.meter, !!show);
      });
      this.nearestEnemy = nearest;

      if (!this.targetPanel) return;
      if (!nearest || this.heroDead) {
        if (this.targetPanel.visible) this.targetPanel.setVisible(false);
        return;
      }
      this.targetPanel.setVisible(true);
      this.setMeterValue(this.targetMeter, nearest.hp / nearest.maxHp);
      this.updateMeter(this.targetMeter, dt, now);

      // 内容变化才重排（避免逐帧重算文字与胶囊宽度）
      var hpNow = Math.max(0, Math.round(nearest.hp));
      var key = nearest.name + '|' + nearest.tier + '|' + nearest.atk + '|' + nearest.def.speed +
        '|' + nearest.behavior + '|' + nearest.maxHp + '|' + hpNow;
      if (this._targetKey !== key) {
        this._targetKey = key;
        var tierColor = UI.tier[nearest.tier] || UI.tier.normal;
        this.targetName.setText(nearest.name).setColor(tierColor);
        this.targetTier.setText(TIER_NAMES[nearest.tier] || '普通').setColor(tierColor);
        this.targetHp.setText(hpNow + ' / ' + nearest.maxHp);
        this._targetTags = [
          { text: '攻 ' + Math.round(nearest.atk), color: UI.danger },
          { text: '速 ' + nearest.def.speed, color: UI.sub },
          { text: BEHAVIOR_NAMES[nearest.behavior] || '追击', color: UI.accent }
        ];
        this.layoutTargetPanel();
      }
    },
    /**
     * 让一只敌人穿一层楼板（3.0 批7）
     * ------------------------------------------------------------
     * 和玩家用的是同一套机构：给它一个向下的初速 + 一个 220ms 的"放行窗口"，
     * 窗口内 enemyTileFilter 只放行**它自己**（旁边那几只照旧站着），
     * 窗口结束碰撞恢复 —— 于是它落到下一层楼板上，而不是一路穿到底。
     */
  startEnemyDrop: function (e) {
      if (!e || !e.sprite) return false;
      var now = this.time.now;
      e.state = 'drop';
      e.dropUntil = now + TOWER.dropMs;
      e.dropReadyAt = now + TOWER.dropCooldown;
      e.sprite._deckPassUntil = now + TOWER.dropMs;
      e.sprite.setVelocityY(TOWER.dropVy);
      this.showFloat(e.sprite.x, e.sprite.y - 70, '追!', '#ff9a5a', 12);
      return true;
    },
    // ---------- 敌人 AI ----------
    /**
     * 敌人的当前目标（2.9.2 §3.4）
     * 核心优先；被玩家打中（_aggroHeroUntil）后 1.5s 内转火玩家。
     * 袭击结束 / 核心已碎 → 全部回到玩家身上，残留的怪不会对着空地挥空。
     */
  enemyAim: function (e, time) {
      var H = this.holdZone, h = this.hero;
      if (!H || !H.coreAlive || H.ended || this.heroDead || !h) {
        return { x: h ? h.x : 0, y: h ? h.y : 0, core: false };
      }
      // 2.9.4 H2：袭击未启动时完全退回原来的玩家索敌
      if (TOGGLES.holdGate && !H.started) return { x: h.x, y: h.y, core: false };
      if (time < (e._aggroHeroUntil || 0)) return { x: h.x, y: h.y, core: false };
      return { x: H.coreX, y: H.coreY, core: true };
    },
  updateEnemies: function (dt, time) {
      var self = this;
      this.enemies.forEach(function (e) {
        if (!e.alive) {
          if (e.throwFx) { e.throwFx.destroy(); e.throwFx = null; }
          return;
        }
        var spr = e.sprite, def = e.def;
        // 本帧是否处于"追击"状态：只有追击分支会写飞行怪的垂直速度，
        // 其余状态（巡逻 / 前摇 / 攻击 / 受击 / 玩家死亡）都要把 vy 清零（F4，见 fixFlyers）
        e._flyChase = false;

        // 献祭者给的护盾环跟着它走（不跟随的话环会留在原地，看不出谁有盾）
        if (e.shieldRing && e.shieldRing.visible) e.shieldRing.setPosition(spr.x, spr.y - 26);

        // 兜底：万一它还是被挤进了地面（物理意外、穿模）。
        // 沉在地面以下的敌人打不到、也清不掉 —— 整局卡死；而且它还在视野里，
        // 连方向箭头都不会给，玩家只能看着「剩余敌人 1」发呆。
        // 所以这里拉回地面，而不是判它「脱离战斗」把房间草草清空。
        // 兜底判据按**这一格真实的地面高度**算：断桥的段落有 ±32px 落差，
        // 用全局 groundY 会把站在低一段的怪吸回上一层，或者把正常打斗判成掉出地面。
        var surfY = self.groundSurfaceAt(spr.x);
        if (spr.y > surfY + 40 && spr.y <= self.groundY + 700) {
          spr.y = surfY;
          if (spr.body) { try { spr.body.reset(spr.x, surfY); } catch (err) { /* 忽略 */ } }
          spr.setVelocityY(0);
        }

        // 掉出关卡范围（被击退甩出去 / 从边缘坠落）→ 视为脱离战斗，避免房间永远清不空。
        // 这一条必须排在硬直检查**之前**：硬直期间敌人不受控地飞，等硬直结束再查，
        // 它已经飞出去很远了。阈值也跟着从 ±400 收到 ±120 —— 那是「已经离开关卡」，
        // 而不是「跑出去两个屏幕」。正常情况下有 world bounds 兜着，这里只接住坠落。
        if (spr.y > self.groundY + 700 || spr.x < -120 || spr.x > self.levelWidth + 120) {
          self.dropEnemy(e);
          return;
        }

        // 受击硬直期间不受控
        if (time < e.hurtUntil) {
          spr.setFlipX(spr.body.velocity.x < 0);
          return;
        }

        // 完美闪避定身：完全静止（与受击硬直区分，不吃惯性）
        if (time < e.stunUntil) {
          spr.setVelocityX(0);
          if (def.fly) spr.setVelocityY(0);
          return;
        }

        // ===== 目标选择（2.9.2 §3.4 围攻核心）=====
        // 守点房里默认目标就是核心；被玩家打中后 1.5s 内转火玩家（"打怪会拉仇恨"）。
        // 下游所有分支用的都是 dx/dy/dist/dirToHero 这四个数 —— 换目标只需要换这四个，
        // 不必在每个 behavior 里各写一遍"如果守点房则……"。
        var tgt = self.enemyAim(e, time);
        e._aimCore = !!tgt.core;
        var dx = tgt.x - spr.x;
        var dy = tgt.y - spr.y;
        var dist = Math.abs(dx);
        var dirToHero = dx >= 0 ? 1 : -1;

        if (!self.running || self.heroDead) {
          spr.setVelocityX(0);
          spr.play(self.mobAnimKey(e, 'walk'), true);
          return;
        }

        // --- 穿层下落中（3.0 批7）：这段时间它不能出手，和玩家穿层时不能举盾对称 ---
        if (e.state === 'drop') {
          spr.setVelocityX(0);
          spr.play(self.mobAnimKey(e, 'walk'), true);
          if (time >= e.dropUntil) e.state = 'chase';
          return;
        }

        // --- 攻击后摇 / 判定 ---
        if (e.state === 'attack') {
          spr.setVelocityX(0);
          if (time >= e.attackAt && !e.didHit) { e.didHit = true; self.enemyStrike(e); }
          if (time >= e.recoverUntil) { e.state = 'chase'; e.attackAt = time + 300; }
          return;
        }

        // --- 起手（前摇）---
        if (e.state === 'windup') {
          spr.setVelocityX(0);
          if (e.willThrow) {
            // 掷矛：定在「后仰蓄力」帧不动，出手瞬间才切到「前倾发力」帧（动作读得出蓄与发）
            spr.setFlipX(dirToHero < 0);
            spr.anims.stop();
            spr.setFrame(角色形象.actionFrames('mob').attack[0]);
          } else {
            spr.play(self.mobAnimKey(e, 'attack'), true);
          }
          // 掷矛前摇：手里多一支矛，出手前一直看得见（给玩家闪避的余地）
          if (e.throwFx && e.throwFx.active) {
            var flip = spr.flipX;
            e.throwFx.setPosition(spr.x + (flip ? -12 : 12), spr.y - 42);
            e.throwFx.setFlipX(flip);
            e.throwFx.setRotation(flip ? 0.6 : -0.6);
          }
          if (time >= e.windupUntil) {
            if (e.pounce) {
              // 对空扑击：起手结束 → 朝玩家方向起跳（不是瞬移，轨迹看得见、可以闪）
              e.pounce = false;
              e.state = 'pounce';
              e.pounceUntil = time + RHYTHM.pounceTime;
              e.didHit = false;
              spr.setVelocityX(dirToHero * RHYTHM.pounceSpeedX);
              // 3.0.2 · §1.7：竖塔里要够得着上一层（跳高 238 > 层距 220）
              spr.setVelocityY(-(self._verticalRoom ? RHYTHM.pounceSpeedYTower : RHYTHM.pounceSpeedY));
              spr.play(self.mobAnimKey(e, 'attack'), true);
            } else if (e.willThrow) {
              e.willThrow = false;
              self.enemyThrowSpear(e);
              e.state = 'attack'; e.attackAt = time; e.didHit = true; e.recoverUntil = time + def.recover;
            } else if (def.behavior === 'shooter') {
              self.enemyShoot(e);
              e.state = 'attack'; e.attackAt = time; e.didHit = true; e.recoverUntil = time + def.recover;
            } else if (def.behavior === 'charger' && !e._aimCore) {
              spr.setVelocityX(dirToHero * def.speed * 3.1);
              e.state = 'charge'; e.chargeUntil = time + 420; e.didHit = false;
            } else if (def.behavior === 'charger') {
              // 打核心时冲锋没意义：核心不会躲，冲过去只会穿过它。
              // 改成一次普通挥击，让「岩浆行者 / 精英守卫进守点房」也有真实压力。
              e.state = 'attack'; e.attackAt = time + 90; e.didHit = false; e.recoverUntil = time + 90 + def.recover;
            } else {
              e.state = 'attack'; e.attackAt = time + 90; e.didHit = false; e.recoverUntil = time + 90 + def.recover;
            }
          }
          return;
        }

        // --- 冲锋 ---
        if (e.state === 'charge') {
          spr.setFlipX(spr.body.velocity.x < 0);
          // P2：冲锋的纵向判定加高 —— 玩家"跳过去"不再是无条件安全。
          // 注意只加高判定，不加速度、不改前摇，命中窗口仍是看得见的冲撞。
          // ⚠️ 敌人精灵 origin 是 (0.5, 1)，spr.y 是脚底：判定要从脚底往上算。
          var eh = def.h || 46;
          var chargeRect = (def.behavior === 'charger')
            ? new Phaser.Geom.Rectangle(spr.x - 32, spr.y - eh - 90, 64, eh + 100)
            : spr.getBounds();
          if (!e.didHit && Phaser.Geom.Intersects.RectangleToRectangle(chargeRect, self.hero.getBounds())) {
            e.didHit = true;
            self.damageHero(Math.round(def.atk * 1.5), e, false);
          }
          if (time >= e.chargeUntil || spr.body.blocked.left || spr.body.blocked.right) {
            e.state = 'chase'; spr.setVelocityX(0); e.attackAt = time + 500;
          }
          return;
        }

        // --- 对空扑击（滞空扑一次，落地/超时结束）---
        if (e.state === 'pounce') {
          spr.setFlipX(spr.body.velocity.x < 0);
          if (!e.didHit && Phaser.Geom.Intersects.RectangleToRectangle(spr.getBounds(), self.hero.getBounds())) {
            e.didHit = true;
            self.damageHero(Math.round(def.atk * 1.2), e, false);
            self.showFloat(spr.x, spr.y - 80, '扑中!', '#ff9a5a', 15);
          }
          if (spr.body.blocked.down || time >= e.pounceUntil) {
            e.state = 'chase'; spr.setVelocityX(0); e.attackAt = time + 400;
          }
          return;
        }

        // ===== 3.0 批7 · 穿层追击（§2.6）=====
        // 玩家跳到 / 下穿到下方超过 120px，而自己还站在楼板上 → 穿一层追下去。
        // 为什么必须做：门锁是 clear，而竖塔有 6~10 层。玩家冲到第 8 层发现第 2 层
        // 漏了一只，要爬 6 层回去 —— 那是"很烦"，不是"很难"。
        // 一次只穿一层（和玩家同规则）；冷却 1.2s 让它们**错开落地**，
        // 否则一群怪同时灌下来，井底直接变成围殴（§2.6 的副作用）。
        // 只做 chaser / charger：远程怪不下楼（它的弹丸能穿层），辅助怪不动。
        var canDropBehavior = (def.behavior === 'chaser' || def.behavior === 'charger');
        if (self._verticalRoom && TOWER.enemyChase && canDropBehavior && !def.fly &&
            time >= (e.dropReadyAt || 0) &&
            (spr.body.blocked.down || spr.body.touching.down) &&
            self.hero.y > spr.y + 120 && !e._aimCore) {
          self.startEnemyDrop(e);
          return;
        }

        // 索敌的纵向窗口：原来 240 太窄 —— 玩家站在高台上时，飞在下面的影
        // 对他是"隐身"的（永远不进入追击，只能乱飘）。放宽到 320（2.9.1 F4）。
        var aware = dist < def.detect && Math.abs(dy) < 320;

        // --- 远程 / 辅助单位保持距离 ---
        if (aware && (def.behavior === 'shooter' || def.behavior === 'support') && dist < (def.keepDist || 200)) {
          spr.setVelocityX(-dirToHero * def.speed);
          spr.setFlipX(dirToHero < 0);
          spr.play(self.mobAnimKey(e, 'walk'), true);
          return;
        }

        if (aware) {
          e.state = 'chase';
          spr.setFlipX(dirToHero < 0);

          // 铁壁兵：盾面朝向独立维护 + **转身慢半拍**。
          // 少了这段延迟，它每帧都转向玩家 → 永远正面 → "绕后"这条解法等于不存在
          // （只剩跳劈一条路，而设计意图是两条解法）。这段延迟窗口就是绕后的机会。
          if (def.shieldFront) {
            if (!e.faceDir) e.faceDir = spr.flipX ? -1 : 1;
            if (e.faceDir !== dirToHero) {
              if (!e._turnAt) e._turnAt = time + SHIELD_TURN;
              else if (time >= e._turnAt) { e.faceDir = dirToHero; e._turnAt = 0; }
            } else {
              e._turnAt = 0;
            }
            spr.setFlipX(e.faceDir < 0);   // 视觉与判定用同一个值，否则玩家看不懂
          }

          // 骷髅骑兵：中远距离有概率改掷长矛（贴脸不掷；每次决策只掷一次判定）
          if (def.throw && dist >= MOB_THROW.minDist && dist <= MOB_THROW.maxDist &&
            Math.abs(dy) < 150 && time >= (e.throwAt || 0)) {
            e.throwAt = time + MOB_THROW.cd;
            if (Math.random() < MOB_THROW.chance) {
              e.willThrow = true;
              e.state = 'windup';
              e.windupUntil = time + def.windup;
              e.windupStart = time; e.windupDur = def.windup;
              spr.setVelocityX(0);
              spr.setFlipX(dirToHero < 0);
              self.showThrowWindup(e);
              return;
            }
          }

          // ===== P2：近战怪对空手段 =====
          // 玩家能踩头反复滞空之后，chaser 类必须能把人从空中打下来，否则就是无解打法。
          // 起跳前有 300ms 前摇 + 头顶「扑击!」提示，可闪、可走位躲开。
          if (def.behavior === 'chaser' && !def.fly && !tgt.core && spr.body.blocked.down &&
            self.floor >= RHYTHM.pounceMinFloor && self.difficulty !== 'easy' &&
            dy < -RHYTHM.pounceRise && dy > -360 && dist <= RHYTHM.pounceRange &&
            time >= (e.pounceAt || 0)) {
            e.pounceAt = time + RHYTHM.pounceCd;
            e.pounce = true;
            e.willThrow = false;
            e.state = 'windup';
            e.windupUntil = time + RHYTHM.pounceWindup;
            e.windupStart = time; e.windupDur = RHYTHM.pounceWindup;
            spr.setVelocityX(0);
            spr.setFlipX(dirToHero < 0);
            self.showFloat(spr.x, spr.y - 88, '扑击!', '#ffd76a', 15);
            sfx('spearwind');
            return;
          }

          if (dist <= def.attackRange && Math.abs(dy) < 90 && time >= (e.attackAt || 0)) {
            e.willThrow = false;
            e.state = 'windup';
            e.windupUntil = time + def.windup;
            e.windupStart = time; e.windupDur = def.windup;
            spr.setVelocityX(0);
            return;
          }

          var vx = dirToHero * def.speed;
          if (def.fly) {
            spr.setVelocityY(clamp(dy * 1.7, -170, 170));
            e._flyChase = true;          // 本帧唯一允许改飞行怪 vy 的地方
          } else if (spr.body.blocked.left || spr.body.blocked.right) {
            spr.setVelocityY(-560);
          }
          spr.setVelocityX(vx);
          spr.play(self.mobAnimKey(e, 'walk'), true);
        } else {
          // 巡逻
          if (time > e.patrolUntil) {
            e.patrolUntil = time + ri(900, 2200);
            e.dir = Math.random() < 0.5 ? -1 : 1;
          }
          if (spr.body.blocked.left) e.dir = 1;
          if (spr.body.blocked.right) e.dir = -1;
          if (!def.fly && spr.body.blocked.down && !self.groundAhead(spr, e.dir)) e.dir *= -1;
          spr.setVelocityX(e.dir * def.speed * 0.5);
          spr.setFlipX(e.dir < 0);
          spr.play(self.mobAnimKey(e, 'walk'), true);
        }

        // --- 献祭者：周期性给周围同伴套血盾（它自己不追不打）---
        //     它制造的不是伤害压力，而是"你打不动别的怪了" —— 逼玩家换目标。
        //     排在这里（而不是塞进 windup）是因为它**不攻击**，只是周期施法。
        if (def.auraShield && aware) {
          if (!e.nextSpecial) e.nextSpecial = time + ri(2400, 3600);
          if (time >= e.nextSpecial) {
            e.nextSpecial = time + ri(3000, 4200);
            self.sacrificeShield(e);
          }
        }

        // --- Boss 特殊：周期性跳跃砸地 ---
        if (def.behavior === 'boss' && aware) {
          if (!e.nextSpecial) e.nextSpecial = time + ri(2800, 4400);
          if (time >= e.nextSpecial && spr.body.blocked.down) {
            e.nextSpecial = time + ri(2800, 4400);
            self.bossSlam(e);
          }
        }
      });

      // 飞行怪的垂直收敛 / 位置夹取 / 离屏回追（2.9.1 F4）
      // 必须放在 forEach **之后**：上面有一半分支是裸 return，逐条补 setVelocityY(0)
      // 早晚会漏掉以后新加的那一种。
      this.fixFlyers(time);
    },
    /**
     * 飞行怪的垂直收敛 + 位置夹取 + 离屏回追（2.9.1 F4）
     * ------------------------------------------------------------
     * 现象：影偶尔飞出画面，远程也打不到，房间清不掉 → 卡关。
     * 根因：飞行怪的**垂直速度只在追击分支里写**，而它 setAllowGravity(false) ——
     *      没有重力，残留的 vy 会永久生效。一旦它比玩家高出检索窗口，
     *      就永远进不了追击状态，只能继续巡逻；巡逻也不改 vy，于是永久停在画面外。
     * 三道闸（顺序即优先级）：
     *   ① 非追击状态把 vy 归零 —— 从源头掐死"惯性飞走"；
     *   ② 每帧夹进 [hudSafeTop+20, groundY-16] × [40, levelWidth-40] —— 兜底，
     *      任何漏掉的分支都翻不出去；
     *   ③ 连续 2 秒不在可视区 → 送回玩家附近并淡入 —— 兜底之上再兜一层。
     */
  fixFlyers: function (time) {
      var cam = this.cameras && this.cameras.main;
      var view = cam ? cam.worldView : null;
      var top = this.hudSafeTop() + 20;
      var bot = this.groundY - 16;
      for (var i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i];
        if (!e || !e.alive) continue;
        var spr = e.sprite, def = e.def;
        if (!spr || !spr.active || !spr.body || !def || !def.fly) continue;

        // ① 非追击 → 垂直速度归零
        if (!e._flyChase) spr.setVelocityY(0);

        // ② 硬夹取（越界那一帧直接搬回来，不让它在墙外积累速度）
        var x = spr.x, y = spr.y, moved = false;
        if (y < top) { y = top; moved = true; }
        else if (y > bot) { y = bot; moved = true; }
        if (x < 40) { x = 40; moved = true; }
        else if (x > this.levelWidth - 40) { x = this.levelWidth - 40; moved = true; }
        if (moved) {
          spr.body.reset(x, y);
          if (e._flyChase && y === top) spr.setVelocityY(0);   // 贴上沿就不要再往上顶
        }

        // ③ 离屏 2 秒 → 回追
        if (view && view.width > 0) {
          var inView = x > view.x - 120 && x < view.right + 120 &&
            y > view.y - 120 && y < view.bottom + 120;
          if (inView) {
            e._offscreenSince = 0;
          } else if (!e._offscreenSince) {
            e._offscreenSince = time;
          } else if (time - e._offscreenSince > 2000) {
            this.recallFlyer(e);
          }
        }
      }
    },
    /** 把卡在画面外的飞行怪送回玩家附近（带 0.4s 淡入，避免突然贴脸） */
  recallFlyer: function (e) {
      var spr = e.sprite;
      if (!spr || !spr.body || !spr.active) return;
      var dir = Math.random() < 0.5 ? -1 : 1;
      var x = clamp(this.hero.x + dir * rnd(220, 340), 60, this.levelWidth - 60);
      var y = clamp(this.groundY - 200, this.hudSafeTop() + 30, this.groundY - 40);
      // body.reset 同时搬 body 与 sprite 并清零速度，比 setPosition 可靠
      spr.body.reset(x, y);
      spr.setAlpha(0);
      this.tweens.add({ targets: spr, alpha: 1, duration: 400, ease: 'Quad.easeOut' });
      e.state = 'chase';
      e.attackAt = this.time.now + 300;
      e._offscreenSince = 0;
    },
    /** 前方是否有落脚点（防止走下悬崖） */
  groundAhead: function (spr, dir) {
      var probeX = spr.x + dir * 42;
      var probeY = spr.y + 14;
      var found = false;
      this.groundTiles.forEach(function (t) {
        if (!found && Math.abs(t.x - probeX) < 42 && Math.abs(t.y - probeY) < 70) found = true;
      });
      if (!found) {
        this.platformTiles.forEach(function (t) {
          if (!found && Math.abs(t.x - probeX) < 46 && Math.abs(t.y - probeY) < 40) found = true;
        });
      }
      return found;
    },
  enemyStrike: function (e) {
      var spr = e.sprite, def = e.def;
      // 守点房：目标是核心时挥向核心（核心不还手、不移动，但会被打掉血）
      var H = this.holdZone;
      if (e._aimCore && H && H.coreAlive && !H.ended) {
        var cdir = H.coreX >= spr.x ? 1 : -1;
        var creach = def.attackRange + 20;
        var cx = spr.x + cdir * (def.attackRange * 0.55);
        var crect = new Phaser.Geom.Rectangle(cx - creach / 2, spr.y - 54, creach, 64);
        var coreRect = new Phaser.Geom.Rectangle(H.coreX - 24, H.coreY - 26, 48, 52);
        if (Phaser.Geom.Intersects.RectangleToRectangle(crect, coreRect)) {
          this.damageCore(def.tier === 'elite' ? CORE.dmgElite : CORE.dmgNormal, e);
        } else {
          this.showFloat(spr.x + cdir * 30, spr.y - 48, '落空', '#8a8a9a', 14);
        }
        return;
      }
      var dir = this.hero.x >= spr.x ? 1 : -1;
      var reach = def.attackRange + 20;
      var hx = spr.x + dir * (def.attackRange * 0.55);
      var rect = new Phaser.Geom.Rectangle(hx - reach / 2, spr.y - 54, reach, 64);
      if (Phaser.Geom.Intersects.RectangleToRectangle(rect, this.hero.getBounds())) {
        this.damageHero(e.atk, e, false);
      } else {
        this.showFloat(spr.x + dir * 30, spr.y - 48, '落空', '#8a8a9a', 14);
      }
    },
    /** 掷矛前摇：手里亮出长矛 + 一声提示（玩家有时间闪避） */
  showThrowWindup: function (e) {
      var spr = e.sprite;
      var color = this.throwColor();
      var tex = 角色形象.ensureShotTexture(this, 'spear', color);
      if (e.throwFx) e.throwFx.destroy();
      e.throwFx = this.add.image(spr.x, spr.y - 42, tex).setDepth(10).setFrame(0);
      e.throwFx.setFlipX(spr.flipX);
      e.throwFx.setRotation(spr.flipX ? 0.6 : -0.6);
      this.showFloat(spr.x, spr.y - 96, '掷矛!', '#ffd76a', 15);
      sfx('spearwind');
    },
    /** 骷髅骑兵的长矛颜色（骨头白，取自形象表） */
  throwColor: function () {
      var m = 角色形象.MOB_SHOTS && 角色形象.MOB_SHOTS.skeleton;
      return (m && m.color) || 0xd8d8e8;
    },
    /**
     * 骷髅骑兵：掷出长矛
     * 自己算抛物线（世界重力对弹丸太重），落点按玩家当前位置解算 —— 不做提前量，
     * 所以「看到矛 → 按 K 闪开」永远有效。
     */
  enemyThrowSpear: function (e) {
      var spr = e.sprite;
      if (e.throwFx) { e.throwFx.destroy(); e.throwFx = null; }
      // 3.1：4 帧攻击里的第 3 帧才是"发力"（起手1 / 起手2 / 扑击1 / 扑击2）
      spr.setFrame(角色形象.actionFrames('mob').attack[2]);
      var color = this.throwColor();
      var tex = 角色形象.ensureShotTexture(this, 'spear', color);
      var anim = 角色形象.ensureShotAnim(this, 'spear', color, 10);
      // 守点房：矛也掷向核心（骷髅骑兵进了守点房不该只对着墙扔）
      var H = this.holdZone;
      var aimCore = !!(e._aimCore && H && H.coreAlive && !H.ended && !this.heroDead);
      var tx = aimCore ? H.coreX : this.hero.x;
      var ty = aimCore ? H.coreY : (this.hero.y - 34);
      var dir = tx >= spr.x ? 1 : -1;
      var mx = spr.x + dir * 18, my = spr.y - 40;

      var p = this.physics.add.sprite(mx, my, tex, 0);
      p.setDepth(9);
      p.play(anim);
      p.body.setAllowGravity(false);
      var szs = 角色形象.shotSize('spear');
      p.body.setSize(szs.bw, szs.bh, true);

      var dx = tx - mx;
      var dy = ty - my;
      var t = clamp(Math.abs(dx) / MOB_THROW.speed, 0.3, 1.1);        // 飞行时间
      var vx = dx / t;
      var vy = (dy - 0.5 * MOB_THROW.gravity * t * t) / t;            // 抛物线解算
      p.setVelocity(vx, vy);
      p.setRotation(Math.atan2(vy, vx));

      p._dmg = aimCore ? CORE.dmgNormal : Math.round(e.atk * MOB_THROW.mult);
      p._core = aimCore;
      p._grav = MOB_THROW.gravity;
      p._stick = MOB_THROW.stick;
      p._spin = true;
      /* 3.0.2 · §1.7 补漏：掷矛也要穿一层楼板
         ------------------------------------------------------------
         原来只有 enemyShoot 的弹丸设了 _pierceFloors，掷矛与蛛网漏了。
         updateProjectiles 里是 `if (onDeck && (p._pierceFloors || 0) > 0) { 穿 } else { 插住 }`，
         所以漏了就等于"撞到楼板就停"：上层的投掷兵往下打会被自家楼板挡住，
         而且不会触发 flashTowerDeck 的"这一发从上面来"读招提示。
         往上打不受影响（矛的出生点本来就在楼板线之上），所以这不是"打不到人"，
         是"往下打打不到 + 没有读招线索"。抛物线的 _grav 手动积分与穿层互不影响。*/
      p._pierceFloors = this.pierceFloorsFor(e);
      this.projectiles.push(p);
      this.spark(mx, my, color);
      sfx('spear');
    },
    /**
     * 织网者吐网：一张缓慢的、不打伤害的网 —— 命中后把玩家缠住（移动掉到 45%）。
     * 刻意做得比伤害弹**更慢、更大、更亮**：它不负责掉血，
     * 负责逼玩家在"闪掉这一发"和"先吃一下换个输出窗口"之间做选择。
     */
  enemyWeave: function (e) {
      var spr = e.sprite;
      var dir = this.hero.x >= spr.x ? 1 : -1;
      var mx = spr.x + dir * 26, my = spr.y - 34;
      var p = this.add.circle(mx, my, 10, 0xa8e88a, 0.45).setDepth(9);
      p.setStrokeStyle(2, 0xd8ff9a, 0.9);
      this.physics.add.existing(p);
      p.body.setAllowGravity(false);
      try { p.body.setCircle(12); } catch (err) { /* 忽略 */ }
      // Arc（Shape）没有 setVelocity，而 updateProjectiles 是按"有 setVelocity 的弹丸"
      // 写的（触地插住、抛物线积分都会调它）—— 在这里补一个同名方法，
      // 整条弹丸管线就不必为蛛网开特例。
      p.setVelocity = function (vx, vy) { if (this.body) this.body.setVelocity(vx, vy); return this; };
      var ang = Math.atan2((this.hero.y - 30) - my, this.hero.x - mx);
      p.setVelocity(Math.cos(ang) * WEB.speed, Math.sin(ang) * WEB.speed);
      p._web = true;
      p._dmg = 0;
      p._lifeUntil = this.time.now + 3600;
      /* 3.0.2 · §1.7 补漏：蛛网同样穿一层楼板 —— 和掷矛保持一致。
         网不造成伤害（_dmg 0），它只是"从上面来的一发"：楼板闪一下同样是读招线索。
         反过来说，网要是被楼板挡住，上层的织网者对下层玩家就完全无效，
         与掷矛割裂成两套规则。上限仍是 1 层（pierceFloorsFor 定的）。*/
      p._pierceFloors = this.pierceFloorsFor(e);
      this.projectiles.push(p);
      this.showFloat(spr.x, spr.y - 86, '吐网', '#a8e88a', 15);
      sfx('shot');
    },
    /**
     * 献祭者：给周围同伴套一层"血盾"（吸伤），自己也吃一半。
     * 关键设计：它自己**几乎不构成威胁**，威胁是"你打不动别的怪了"。
     * 所以必须同时满足两条，否则它只是烦躁来源而不是机制：
     *   · 看得见 —— 每个中盾的怪身上有青色环 + 飘字
     *   · 杀得掉 —— 血量不高，而且它自己不还手
     */
  sacrificeShield: function (e) {
      var self = this;
      var amount = Math.round(6 + this.floor * 1.2);
      var radius = 320;
      var n = 0;
      this.enemies.forEach(function (o) {
        if (!o.alive || o === e) return;
        if (Math.abs(o.sprite.x - e.sprite.x) > radius) return;
        o.shield = Math.max(o.shield || 0, amount);
        self.refreshEnemyShieldRing(o);
        self.showFloat(o.sprite.x, o.sprite.y - 88, '血盾 +' + amount, '#ff8aa0', 14);
        n++;
      });
      // 自己也吃一半：完全不给，它一被集火就没了、机制撑不到玩家做决定；
      // 给满又会让"优先击杀"变成纯耗时间
      e.shield = Math.max(e.shield || 0, Math.round(amount * 0.5));
      this.refreshEnemyShieldRing(e);

      var ring = this.add.circle(e.sprite.x, e.sprite.y - 26, 16, 0xff8aa0, 0.22).setDepth(11);
      ring.setStrokeStyle(3, 0xff8aa0, 0.9);
      this.tweens.add({ targets: ring, radius: radius, alpha: 0, duration: 380, onComplete: function () { ring.destroy(); } });
      this.showFloat(e.sprite.x, e.sprite.y - 106, '血祭 · 护佑 ' + n + ' 名同伴', '#ff8aa0', 16);
      sfx('levelUp');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(80, 0.003);
    },
    /**
     * 敌方弹丸在竖塔里能穿几层楼板（3.0 批7 · §2.6）
     * 只跟"是不是竖塔"有关：横厅没有楼层，穿了也没意义。
     * 1 层是刻意的上限 —— 和玩家/近战怪的"一次一层"对齐。
     */
  pierceFloorsFor: function (e) {
      if (!this._verticalRoom) return 0;
      if (!e) return 0;
      return 1;
    },
  enemyShoot: function (e) {
      var spr = e.sprite, def = e.def;
      // 守点房：朝核心射击（§3.4 "站 260–340px 外朝核心射击；弹道不做格挡"）
      var H = this.holdZone;
      var aimCore = !!(e._aimCore && H && H.coreAlive && !H.ended && !this.heroDead);
      var tx = aimCore ? H.coreX : this.hero.x;
      var ty = aimCore ? H.coreY : (this.hero.y - 30);
      var dir = tx >= spr.x ? 1 : -1;

      // 织网者不发普通弹：它的"攻击"是一张网（见上）。网永远缠玩家 —— 核心不会走位
      if (def.web) { this.enemyWeave(e); return; }

      // 镜像怪：用玩家英雄的同一种弹道（颜色换成镜像紫），慢一档，看得见、闪得掉
      if (def.rangedKind && 角色形象.SHOTS[def.rangedKind]) {
        var kind = def.rangedKind;
        var color = 角色形象.LOOKS.mimic.colors.acc;
        var tex = 角色形象.ensureShotTexture(this, kind, color);
        var anim = 角色形象.ensureShotAnim(this, kind, color, kind === 'wave' ? 9 : 16);
        var mx = spr.x + dir * 26, my = spr.y - 34;
        var s = this.physics.add.sprite(mx, my, tex, 0);
        s.setDepth(9);
        s.play(anim);
        s.body.setAllowGravity(false);
        var sz = 角色形象.shotSize(kind);
        s.body.setSize(sz.bw, sz.bh, true);
        var dx = tx - mx, dy = ty - my;
        if (Math.abs(dx) < 8) dx = dir * 8;
        var ang = Math.atan2(dy, dx);
        var sp = def.rangedSpeed || 520;
        s.setVelocity(Math.cos(ang) * sp, Math.sin(ang) * sp);
        if (kind !== 'orb') s.setRotation(ang);
        s._dmg = Math.round(e.atk * 0.9);
        s._core = aimCore;
        s._pierceFloors = this.pierceFloorsFor(e);   // 3.0 批7：竖塔弹丸穿 1 层楼板
        this.projectiles.push(s);
        this.spark(mx, my, color);
        return;
      }

      var p = this.physics.add.image(spr.x + dir * 24, spr.y - 34, TEX.projectile);
      p.setDepth(9);
      p.body.setAllowGravity(false);
      p.setVelocity(dir * 330, clamp((ty - (spr.y - 34)) * 0.9, -170, 170));
      p._dmg = aimCore ? CORE.dmgShooter : Math.round(e.atk * 0.9);
      p._core = aimCore;
      p._pierceFloors = this.pierceFloorsFor(e);     // 3.0 批7：竖塔弹丸穿 1 层楼板
      this.projectiles.push(p);
      this.spark(spr.x + dir * 24, spr.y - 34, 0xd8b0ff);
    },
  bossSlam: function (e) {
      var spr = e.sprite;
      spr.setVelocityY(-820);
      var self = this;
      this.tweens.add({ targets: spr, angle: 12, duration: 200, yoyo: true });
      this.showFloat(spr.x, spr.y - 96, '砸地!', '#ff8a7a', 18);
      var check = this.time.addEvent({
        delay: 60, repeat: 34, callback: function () {
          if (!spr.active) { check.remove(); return; }
          if (spr.body.blocked.down && spr.body.velocity.y >= 0) {
            check.remove();
            self.cameras.main.shake(260, 0.014);
            self.spark(spr.x, spr.y, 0xff8a7a);
            if (Math.abs(self.hero.x - spr.x) < 160 && self.hero.body.blocked.down) {
              self.damageHero(Math.round(e.atk * 1.2), e, false);
            }
          }
        }
      });
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.敌人AI = {
    ENEMY_TYPES: ENEMY_TYPES,
    TIER_NAMES: TIER_NAMES,
    BEHAVIOR_NAMES: BEHAVIOR_NAMES,
    MOB_THROW: MOB_THROW,
    RHYTHM: RHYTHM,
    poolForFloor: poolForFloor,
    方法集: 方法集
  };
  for (var __k in P["敌人AI"]) {
    if (Object.prototype.hasOwnProperty.call(P["敌人AI"], __k)) P._符号表[__k] = P["敌人AI"][__k];
  }
  P._模块.push("敌人AI");
  P._接线.push(function (表) {
    CELL = 表.CELL;
    CORE = 表.CORE;
    HOST = 表.HOST;
    SHIELD_TURN = 表.SHIELD_TURN;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    TOWER = 表.TOWER;
    UI = 表.UI;
    WEB = 表.WEB;
    clamp = 表.clamp;
    nonCombatRoom = 表.nonCombatRoom;
    ri = 表.ri;
    rnd = 表.rnd;
    sfx = 表.sfx;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
