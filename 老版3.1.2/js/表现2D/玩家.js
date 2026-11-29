// 模块：表现2D/玩家   职责：移动 / 蓄力跳 / 跳劈 / 防御与完美格挡 / 闪避 / 狂怒 / 英雄技能 / 体力
// 依赖：结算     暴露：深渊.表现2D.玩家
// 事件：订阅 意图 — 发布 攻击判定 / 技能释放

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CELL, ENV, PIT, RHYTHM, TEX, TOGGLES,
      UI, WEB, _rectA, _rectB, callBridge, clamp,
      hasBridge, hexOf, rnd, setBgmScene, sfx, state;
  P._外部["玩家"] = ["CELL","ENV","PIT","RHYTHM","TEX","TOGGLES","UI","WEB","_rectA","_rectB","callBridge","clamp","hasBridge","hexOf","rnd","setBgmScene","sfx","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CELL = 表.CELL;
    ENV = 表.ENV;
    PIT = 表.PIT;
    RHYTHM = 表.RHYTHM;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    WEB = 表.WEB;
    _rectA = 表._rectA;
    _rectB = 表._rectB;
    callBridge = 表.callBridge;
    clamp = 表.clamp;
    hasBridge = 表.hasBridge;
    hexOf = 表.hexOf;
    rnd = 表.rnd;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  // 蓄力跳参数：按住跳跃键蓄力，松开才起跳，蓄得越久跳越高
  // 跳跃高度 = 初速度² / (2 × 重力)，以此推算能上的平台高度
var CHARGE = {
    max: 620,        // 满蓄力所需时间(ms)
    minPower: 520,   // 轻点（最快松开）→ 约 80px 小跳
    maxPower: 1150,  // 满蓄力 → 约 390px 高跳（可上最高平台）
    coyote: 110      // 土狼时间(ms)：离开平台后仍可蓄力的宽限
  };

  // 跳劈（下落攻击）：滞空时挥砍触发，高速砸向地面
  // 命中敌人有蓄力倍率，落地产生范围冲击波
var DIVE = {
    speed: 960,        // 下坠速度（px/s）
    mult: 1.9,         // 下落斩命中倍率
    splashMult: 1.15,  // 落地冲击波倍率
    splashRadius: 130, // 落地冲击波半径
    cooldown: 360,     // 两次跳劈之间的最短间隔(ms)
    /* ---------- 3.0.2 · §1.2：竖塔的「穿得越深劈得越狠」----------
       文档 §2.10 ② 与 D2 都写「倍率随下落距离递增 1.9 → 2.3」，代码里一直是死值 1.9。
       这里补上，但只对**竖塔里的穿层下落**生效：
         fallSpan = 440（两层楼高），fallBonus = 0.4
         → 穿一层 (+220px)  = 1.9 + 0.2 = 2.1
         → 穿两层 (+440px)  = 1.9 + 0.4 = 2.3（封顶，与 D2 的上限一致）
       为什么不照文档的 220/0.4：那样穿一层就已经 2.3，"穿两层更狠"永远做不到 ——
       而文档注释本身要求"穿两层更狠"，两个数在文档里是自相矛盾的（§1.2 已记录）。
       横厅跳劈保持 1.9 不变（fallSpan 只认竖塔）。
       回退：API.setDiveOptions({ fallBonus: 0 }) → 退回固定 1.9。*/
    fallSpan: 440,
    fallBonus: 0.4,

    // 「把敌人砸进地里」——这是一条**刻意保留的特性**，不是 bug。
    // 以前它其实是物理事故的副产品：英雄以 960px/s 下坠，和敌人之间挂着 collider，
    // 一帧挤一点，最后把敌人压穿地面；而敌人真的沉到地面以下之后就打不到、
    // 也清不掉，变成死局。现在改成显式机制：
    //   · 跳劈命中时按概率触发，压扁 + 地裂 + 尘土，敌人被「钉」在地里一段时间
    //   · 只动视觉（缩放），**物理体一动不动** —— 玩家照样打得到，清得掉
    //   · 下坠期间临时关掉「英雄 ↔ 敌人」的碰撞，从根上不再挤压
    buryChance: 0.38,  // 跳劈命中时砸进地里的概率
    buryTime: 1300,    // 陷在地里的时长(ms)
    burySquash: 0.42   // 压扁到原本高度的比例
  };

  // 力量药水（3.0 批2 · B2）
  // ------------------------------------------------------------
  // 文字模式是「下一回合攻击 +3」（pendingAttackBoost），但 2D 一次挥砍只有 5~15 伤害、
  // 一场战斗 15~20 刀 —— "下一次 +3" 等于一次性 +3 总伤害，在实时战斗里等于没有。
  // 所以语义重译成「下一间战斗房，攻击 ×1.25」：进房自动喝一瓶，不需要新按键
  // （触摸端底部已经排了 8 个按钮，再加一个会挤爆）。
  // 数值校准（文档 §1.8）：18 金 / 一场约 18 刀 / 攻击 10 → 约 +45 总伤害，且不跨房间，
  // 与「锐利之刃 20 金永久 +2」（+36 且累积）同档。
var STRENGTH_POTION = {
    mult: 1.25
  };

  // 闪避（翻滚冲刺）：消耗体力换取短暂无敌。  // 在敌人攻击命中的瞬间闪避 → 完美闪避：体力全额返还 + 震开周围敌人 + 锐利强化
var DODGE = {
    cost: 30,           // 体力消耗
    speed: 520,         // 冲刺速度(px/s)
    time: 260,          // 冲刺时长(ms)
    invuln: 320,        // 无敌帧(ms)
    perfect: 150,       // 完美窗口(ms)：闪避起手后这段时间内挡下伤害即完美
    recover: 110,       // 收招(ms)：结束后才能再闪
    airDrag: 0.55,      // 空中闪避每帧保留的下坠速度（近滞空）
    radius: 175,        // 完美闪避影响半径
    stun: 900,          // 完美闪避：范围内敌人定身(ms)
    sharp: 3000,        // 锐利（完美闪避强化）持续(ms)
    sharpMult: 2.2      // 锐利伤害倍率
  };

  // 体力：闪避的唯一资源，停手后自动回复
var STAMINA = {
    max: 100,
    regen: 58,     // 每秒回复
    delay: 420     // 消耗后延迟(ms)才开始回复
  };

  // 英雄技能（实时化）：主动技能每层一次，被动常驻
  // 文字模式是回合制数值（+6 护盾、「下一次攻击 +5 伤害」），这里按实时战斗的尺度重做；
  // 技能名与语义与英雄图鉴（主程序.js 的 heroOptions）保持一致
var SKILL = {
    power: 3000,      // 「下一次攻击 +N」类技能在实时里的强化时长(ms)
    burstR: 210,      // 元素风暴半径
    arrowSpeed: 900,  // 精准射击：穿透箭速度
    arrowLife: 700,   // 穿透箭存活(ms)
    arrowMult: 2      // 穿透箭伤害倍率
  };

  /**
   * 远程英雄的普攻（按 J / 触摸攻击钮）
   * 游侠、法师、贤者的武器本来就是弓与杖，普攻改成专属远程攻击，不再挥砍。
   * 数值取向：三者互相拉开 —— 射速 / 单体威力 / 覆盖方式各不相同，
   * 谁上场都能一眼从弹道认出来。外观（外观 kind、颜色、招式名）取自 角色形象.RANGED。
   *   cd      攻击间隔(ms)
   *   speed   弹速 px/s
   *   dmg     伤害倍率（乘英雄攻击力）
   *   pierce  可命中敌人数（1 = 命中即消失）
   *   life    存活(ms) → 射程 ≈ speed × life
   *   homing  每秒向最近敌人转过的弧度（追踪强度）
   *   splash  命中后的溅射半径 / splashMult 溅射伤害倍率
   *   knock   命中造成的硬直(ms)
   */
var RANGED_ATTACK = {
    ranger: { cd: 300, speed: 780, dmg: 1.00, pierce: 2, life: 900, knock: 110, spin: false },
    mage:   { cd: 560, speed: 430, dmg: 1.15, pierce: 1, life: 1600, homing: 3.4, splash: 58, splashMult: 0.55, knock: 60, spin: true },
    sage:   { cd: 470, speed: 400, dmg: 0.85, pierce: 99, life: 1150, knock: 150, spin: false, wide: 34 }
  };

  /**
   * 防御（举盾）：按住 S / ↓
   * 文字模式的「防御」是一次 +3 护盾，实时里做成一个**姿态**：
   *   · 正前方减伤 75%，背后不减伤（鼓励转身顶着打）
   *   · 举盾持续消耗体力 —— 和闪避抢同一个资源池，形成「闪 or 挡」的抉择
   *   · 刚举起来的 200ms 内挡下 = **完美格挡**，完全免伤 + 反弹 + 护盾 + 盾反窗口
   *     （奖励只给时机，不给长按；一直举着只能减伤，还会把体力耗光）
   */
var GUARD = {
    drain: 14,           // 举盾每秒消耗体力
    minStamina: 12,      // 体力低于此值无法举盾
    reopen: 30,          // 因为体力不足放下盾后，要回到这个值才能再举（避免一放一举地抖）
    moveScale: 0.42,     // 举盾时的移动速度倍率
    front: 0.25,         // 正面减伤：只吃 25% 伤害
    raise: 70,           // 举盾起手(ms)：抬盾这段时间还没成型，不减免
    perfect: 200,        // 举盾成型后 200ms 内挡下 = 完美格挡
    shieldGain: 3,       // 完美格挡 +3 护盾（= 文字模式「防御」的数值）
    guardianBonus: 2,    // 守护者被动「坚壁防御」：每次防御额外 +2 护盾
    stun: 700,           // 完美格挡把攻击者顶住(ms)
    counter: 1200,       // 盾反窗口(ms)
    counterMult: 2,      // 盾反伤害倍率
    counterLunge: 210    // 盾反的前冲速度
  };

  /**
   * 连招：在窗口内接上下一击就有额外效果（近战：强化挥砍）
   * 窗口、优先级、按键时机与远程共用一套；远程的招式另见 RANGED_CHAIN
   */
var CHAIN = {
    window: 760,             // 连招衔接窗口(ms)
    sweepAt: 3,              // 第 3 段变「横扫」
    sweepMult: 1.4,
    sweepRange: 1.5,
    dodgeWindow: 900,        // 闪避结束后接攻击 = 突进斩
    dodgeMult: 1.5,
    dodgeLunge: 240,
    diveWindow: 700,         // 跳劈落地后接攻击 = 落地斩
    diveMult: 1.3,
    diveSplash: 0.6,         // 落地斩附带的小范围伤害比例
    diveSplashR: 96
  };

  /**
   * 远程英雄的连招（游侠 · 弓 / 法师 · 法杖 / 贤者 · 卷轴）
   * 触发时机、衔接窗口与优先级与近战**一模一样**（同一套 pickChain 分支），
   * 但招式本身必须换成远程该有的东西 —— 弓和法杖既挥不出「横扫」，
   * 也不需要为了打人把自己「突进」到怪脸上：
   *   完美格挡 → **反击箭**：拉满的一箭，穿透 3、必定暴击，靠强击退把怪推开（自己不冲）
   *   翻滚之后 → **连珠箭**：连续点射 3 发（间隔 80ms、几乎同一条线），
   *                每发重新瞄准最近的敌人 —— 目标是**单个硬目标**（精英 / 首领）的持续输出，
   *                与三连散（一次铺开好多个目标）正好互补
   *   空中射击落地 → **踏地箭**：远程没有跳劈，窗口改挂在「空中射击后落地」上；箭插地即炸一圈
   *   地面连按 J 第 3 下 → **三连散**：一次射出多支（多目标时一支锁一个），中近距离全覆盖
   * 招式名按英雄分开（弓 / 法杖 / 卷轴各一套，写在 角色形象.RANGED[id].chains），
   * 数值留在这里 —— 与 RANGED_ATTACK 的分工一致：形象归形象、手感归手感。
   */
var RANGED_CHAIN = {
    counter: {
      key: 'counter', name: '反击箭', mult: 2.0, forceCrit: true,
      pierce: 3, knock: 340, speedMult: 1.15, boost: 1.45, color: '#ffd76a'
    },
    roll: {
      key: 'roll', name: '连珠箭', mult: 0.8, burst: 3, burstGap: 80,
      speedMult: 1.2, boost: 1.2, color: '#8ad8ff'
    },
    land: {
      key: 'land', name: '踏地箭', mult: 1.3, blast: 96, blastMult: 0.6,
      grav: 900,          // 下坠弧线：朝地面瞄，插地即炸
      boost: 1.35, color: '#ff9a5a'
    },
    triple: {
      key: 'triple', name: '三连散', mult: 1.0, spread: 3, spreadDeg: 12,
      sideMult: 0.68, boost: 1.15, color: '#f0d06a'
    }
  };

  /**
   * 远程连招的招式名：先看英雄自己的名字（角色形象.RANGED[id].chains），
   * 没有就退回 RANGED_CHAIN 里的通用名 —— 弓 / 法杖 / 卷轴各叫各的，但逻辑只有一套。
   */
function rangedChainName(rg, key, fallback) {
    var A = global.角色形象;
    var ch = (A && A.RANGED && rg && A.RANGED[rg.id] && A.RANGED[rg.id].chains) || null;
    return (ch && ch[key]) || fallback;
  }

  /**
   * 狂怒（实时重做）
   * 文字版试炼的狂怒是「上限 10，攻击/防御/药水各 +1，满了手动爆发固定 10~14 伤害」。
   * 那套在实时里立不住：实时挥砍频率是回合制的几十倍，10 格会瞬间满；固定伤害在
   * 攻击力几十上百的实时尺度下也毫无意义。所以改成**一管进攻资源**：
   *   · 上限 100 —— 粒度够细，一根条就看得懂，节奏约等于「连续压制 3~5 秒攒满」
   *   · 攒怒靠**进攻**：命中 / 技巧命中 / 完美防御 / 击杀 / 挨打（越危险越怒）
   *     —— 举盾和走位不攒怒，所以它奖励的是"打得凶"，和体力（奖励会躲）形成一组对立
   *   · 满了按 R 进入**狂怒状态 6 秒**：攻速、伤害、移速全面拉满；代价是受到的伤害 +15%
   *     （狂暴而不设防）—— 保留原版"亲手按下爆发"的那个时刻，但把一次性伤害换成一段状态
   *   · **只手动触发**：满怒后不会自动爆发，一直存着等玩家按 R —— 什么时候用由玩家决定。
   *     （曾经有一条"满怒 12 秒没按就自动爆发"的兜底，用户要求去掉：自动触发会在玩家
   *       不想动手的时候把资源吞掉，攒怒的意义就没了。）
   */
var FURY = {
    max: 100,
    gainHit: { normal: 2, elite: 3, mirror: 3, boss: 4 },   // 命中敌人（按层级）
    gainChain: 3,        // 连招命中额外
    gainPerfect: 6,      // 完美闪避 / 完美格挡
    gainKill: 5,         // 击杀
    gainHurt: 4,         // 挨打（逆风也能翻）
    duration: 6000,      // 狂怒状态持续(ms)
    atkSpeed: 1.35,      // 攻击间隔缩短倍率
    dmgMult: 1.5,        // 伤害倍率
    moveMult: 1.25,      // 移动速度倍率
    takenMult: 1.15      // 代价：受到的伤害 +15%
  };

  /* 加速下坠：空中按住穿层键（空格 / 摇杆下推）→ 快速落向下一层 */
var FASTFALL = {
    speed: 940,      // 目标下坠速度
    accel: 4200      // 加速度(px/s²)：约 0.1 秒进入高速，手感干脆
  };

var LINK = {
    max: 3,          // 上限（遗物 linkMax 可抬）
    dmgMult: 1.6,    // 连携招式的伤害倍率（遗物 linkDmg 可抬）
    splash: 1.5,     // 跳劈带连携时，落地冲击波半径的倍率
    knock: 1.6       // 盾反带连携时，击退力度的倍率
  };

  // ============================================================
  //  遗物图标（v2.8.1）
  // ------------------------------------------------------------
  //  为什么要有这一套：2.7 把主画面换成 2D 画布之后，遗物在画面上**只剩一个数字**
  //  （菜单里「遗物 N 件」）。而 26 件遗物分四流派、同派互相放大，是这一版构筑的
  //  核心 —— 玩家看不见自己拿了什么、在凑哪一套，构筑这件事就不成立了。
  //
  //  设计约束（三条，都是为了让图标条不变成一撮噪点）：
  //   1) **符号只表达效果，颜色只表达流派**。符号一律用白色描边 + 运行时 tint，
  //      与 rt_ico_* 那 16 个按钮图标同一支笔（16×16 画布 / 2px 主笔宽），
  //      所以它们看上去是同一套东西，而不是贴上去的另一套素材。
  //   2) 外圈 1px 色环 + 内圈 8% 同色薄涂：色相是"我正在凑哪一套"在画面上的
  //      唯一载体，色环让它在外圈成一条连续的弧 —— 一排看过去先看到的是色带。
  //   3) 通用（无流派）用中性灰：它不参与成套，就不该抢流派的视觉位。
  //
  //  符号全部用"能读出来的做法"而不是抽象图形（镰刀就是镰刀、砖墙就是砖墙）：
  //  图标只有 16px，抽象图形在这个尺寸下必然退化成点。
  // ============================================================

  /** 遗物流派色（色相分离优先：玫红 / 金 / 绿 / 紫，通用为中性灰） */
var SCHOOL_COLOR = {
    blood:   0xff5a7a,   // 血怒：残血换输出
    perfect: 0xf0d06a,   // 完美：判定窗口与判定收益
    link:    0x73f0b4,   // 连携：新资源（攒 → 选 → 险）
    greed:   0xb07ae0,   // 贪婪：收益换风险
    '':      0x8f97ad    // 通用
  };

var SCHOOL_LABEL = { blood: '血怒', perfect: '完美', link: '连携', greed: '贪婪', '': '通用' };

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
  buildHero: function () {
      this.hero = this.physics.add.sprite(120, 200, 角色形象.ensureHeroTexture(this, this.heroLookId || 'warrior'), 0);
      this.hero.setOrigin(0.5, 1);
      this.hero.body.setSize(26, 46);
      this.hero.body.setOffset((CELL - 26) / 2, CELL - 46);
      this.hero.setDepth(10);
      this.hero.setCollideWorldBounds(true);

      this.hero.hp = 100; this.hero.maxHp = 100; this.hero.shield = 0;
      this.hero.attack = 10; this.hero.critRate = 0; this.hero.critDamage = 150;
      this.hero.dodge = 0; this.hero.thorn = 0; this.hero.vampire = 0;
      this.hero.combo = 0; this.hero.execute = 0;
      this.hero.potions = 0; this.hero.name = '冒险者';

      this.invulnUntil = 0;
      this.attackReadyAt = 0;
      this.coyoteUntil = 0;
      this.jumpBufferUntil = 0;
      this.heroDead = false;

      // 体力（闪避资源）
      this.hero.stamina = STAMINA.max;
      this.hero.maxStamina = STAMINA.max;
      this.hero.perfectCount = 0;

      // 闪避（翻滚）状态
      this.dodging = false;
      this.dodgeStartAt = 0;
      this.dodgeUntil = 0;
      this.dodgeReadyAt = 0;
      this.staminaHoldUntil = 0;
      this.perfectUntil = 0;
      this._lastPerfectAt = -9999;
      this._staminaShown = STAMINA.max;
      this._afterimageAt = 0;

      // 连携（技巧资源；设计说明见文件里 LINK 那一段）
      // 局内**跨房间保留**、只有挨打才清零 —— 这是"敢不敢攒"的赌注所在
      this.link = 0;
      this.linkPips = null;
      this._diveLinked = false;
      // 织网者的网（B 项）：缠身剩余时间与可视
      this.webUntil = 0;
      this.webFx = null;

      // 狂怒（举盾）
      this.guarding = false;
      this.guardStartAt = 0;
      this.guardReadyAt = 0;
      this.guardFlashAt = 0;
      this.guardBlocked = false;
      this.blockCount = 0;

      // 狂怒（实时重做）：一管进攻资源 + 满值后 6 秒狂怒状态（只手动触发）
      this.fury = 0;
      this.furyUntil = 0;
      this._furyFull = false;
      this._furyWasOn = false;

      // 连招（三连斩 / 盾反 / 突进斩 / 落地斩）
      this.chainCount = 0;
      this.chainUntil = 0;
      this.counterUntil = 0;
      this.dodgeCounterUntil = 0;
      this.diveCounterUntil = 0;

      // 平台上的魂晶
      this.crystals = [];
      this.platformPerches = [];

      // 诅咒 / 环境效果（实时化）与腐化脉冲
      this.curses = [];
      this.worldEnv = null;
      this.pulseAt = 0;
      this._baseAtk = null;
      this._baseDodge = null;

      // 英雄技能（主动每层一次 / 被动常驻）
      this.skill = null;
      this.skillId = '';
      this.skillUsed = false;
      this.skillPowerUntil = 0;
      this.skillPowerMult = 1;
      this.skillVampire = 0;
      this.guardUntil = 0;
      this.skillLockUntil = 0;
      this._roomFirstHit = false;
      this._roomFirstKill = false;
      this.skillProjectiles = [];
      this.skillButtons = [];

      // 蓄力跳状态
      this.isCharging = false;
      this.chargeStart = 0;
      this.chargeRatio = 0;
      // 蓄力指示光圈（跟随脚底，随蓄力放大变色）
      this.chargeRing = this.add.circle(0, 0, 16, 0xa8e6ff, 0.2).setDepth(9).setVisible(false);
      // 举盾盾光：身前一道弧（随朝向翻转，挡下时闪金）
      this.guardArc = this.add.arc(0, 0, 26, -62, 62, false, 0x8ad8ff, 0.26).setDepth(10).setVisible(false);
      this.guardArc.setStrokeStyle(3, 0xffffff, 0.35);
      // 连招提示：窗口开着时贴在主角头顶
      this.chainHint = this.add.text(0, 0, '', { fontSize: '13px', color: UI.gold, fontStyle: 'bold' })
        .setOrigin(0.5).setDepth(12).setVisible(false);
      this.chainHint.setShadow(0, 1, '#04060f', 4, false, true);
      // 魂晶提示：走近时贴在魂晶下方，告诉玩家"这东西能捡"
      this.crystalHint = this.add.text(0, 0, '拾取', { fontSize: '12px', color: UI.accent, fontStyle: 'bold' })
        .setOrigin(0.5, 0).setDepth(12).setVisible(false);
      this.crystalHint.setShadow(0, 1, '#04060f', 4, false, true);
      this.chargeRing.setStrokeStyle(2, 0xffffff, 0.55);

      this.hero.play('hero_idle');
    },
  applyPlayerStats: function (p) {
      if (!p) return;
      var h = this.hero;
      if (p.maxHp !== undefined) { var diff = p.maxHp - h.maxHp; h.maxHp = p.maxHp; if (diff > 0) h.hp += diff; }
      if (p.hp !== undefined) h.hp = Math.min(p.hp, h.maxHp);
      if (p.attack !== undefined) h.attack = p.attack;
      if (p.critRate !== undefined) h.critRate = p.critRate;
      if (p.critDamage !== undefined) h.critDamage = p.critDamage;
      if (p.dodge !== undefined) h.dodge = p.dodge;
      if (p.thorn !== undefined) h.thorn = p.thorn;
      if (p.vampire !== undefined) h.vampire = p.vampire;
      if (p.combo !== undefined) h.combo = p.combo;
      if (p.execute !== undefined) h.execute = p.execute;
      if (p.shield !== undefined) h.shield = p.shield;
      if (p.potions !== undefined) h.potions = p.potions;
      // 3.0 批2 · B2：力量药水瓶数（引擎在进战斗房时自己消耗）
      if (p.strength !== undefined) h.strength = Math.max(0, Math.round(p.strength));
      // 3.0 批2 · B4：生命护盾（每房间开始 +2 盾）—— 2D 没有"回合"，改成房间级语义
      if (p.lifeShield !== undefined) h.lifeShield = !!p.lifeShield;
      this.refreshHud();
    },
    // ---------- 英雄技能（主动每层一次 / 被动常驻） ----------
    /**
     * 主动技能：按键 E，或点 HUD 技能胶囊 / 触摸「技能」钮
     * 文字模式是回合制数值，这里按实时战斗的尺度重做，技能名与语义不变：
     *   护盾类 → 立刻获得护盾；「下一次攻击 +N」→ 数秒内的攻击强化；
     *   元素风暴 → 范围爆发；精准射击 → 穿透箭；暗影突袭 → 无敌 + 重击
     */
  useSkill: function () {
      var now = this.time.now, h = this.hero;
      if (!this.running || this.heroDead) return false;
      // 面板 / 被 DOM 全屏面板盖住期间战斗不推进，技能也不该生效
      if (this.mapOpen || this.shopOpen || this.codexOpen || this.deathOpen || this.confirmOpen || this._viewPaused) return false;
      if (!this.skill || !this.skill.activeName) {
        if (this.skill) this.showFloat(h.x, h.y - 70, '该英雄没有主动技能', UI.muted, 14);
        return false;
      }
      if (this.skillUsed) {
        this.showFloat(h.x, h.y - 70, '本层已使用', UI.muted, 14);
        sfx('error');
        return false;
      }
      if (now < this.skillLockUntil) return false;

      var id = this.skillId, name = this.skill.activeName, ok = true;
      switch (id) {
        case 'warrior':      // 战吼：6 点护盾 + 震退近身敌人
          this.addShield(6, '战吼');
          this.knockAround(150, 260, 0);
          break;
        case 'guardian':     // 护盾壁垒：6 点护盾 + 4 秒内受到的伤害减半
          this.addShield(6, '护盾壁垒');
          this.guardUntil = now + 4000;
          break;
        case 'paladin':      // 神圣审判：8 点护盾 + 回复 4 点生命
          this.addShield(8, '神圣审判');
          this.healHero(4, true);
          break;
        case 'rogue':        // 影舞突袭：3 秒内攻击 ×2
          this.grantPower(2, '影舞突袭');
          break;
        case 'ranger':       // 精准射击：射出一支穿透箭
          this.fireArrow(SKILL.arrowMult);
          break;
        case 'mage':         // 元素风暴：以自身为中心的元素爆发
          this.burstAround(SKILL.burstR, 2.5, 0x9a8ef0, '元素风暴');
          break;
        case 'berserker':    // 破釜沉舟：失去 15% 当前生命，8 秒内攻击 ×2.5 并吸血
          var cost = Math.max(1, Math.round(h.hp * 0.15));
          h.hp = Math.max(1, h.hp - cost);
          this.showFloat(h.x, h.y - 86, '-' + cost, '#ff6b6b', 15);
          this.grantPower(2.5, '破釜沉舟', 8000, 0.2);
          break;
        case 'sage':         // 法力灌注：回复 8 点生命 + 3 点护盾 + 3 秒内攻击 ×1.6
          this.healHero(8, true);
          this.addShield(3, '法力灌注');
          this.grantPower(1.6, '法力灌注');
          break;
        case 'shadow':       // 暗影突袭：1.2 秒无敌 + 下一次攻击 ×3
          this.invulnUntil = Math.max(this.invulnUntil, now + 1200);
          this.grantPower(3, '暗影突袭');
          break;
        default:
          ok = false;
          this.showFloat(h.x, h.y - 70, '该英雄的技能尚未适配实时战斗', UI.muted, 14);
          break;
      }
      if (!ok) return false;

      this.skillUsed = true;
      this.skillLockUntil = now + 320;
      this._skillFlashAt = now;
      if (hasBridge('skillUsed')) callBridge('skillUsed', true);

      // 施法表现：技能名飘字 + 绿色冲击环 + 轻微闪光
      this.showFloat(h.x, h.y - 100, name, UI.gold, 20);
      sfx('skill');
      this.cameras.main.flash(90, 235, 240, 200);
      var ring = this.add.circle(h.x, h.y - 24, 14, 0x73f0b4, 0.18).setDepth(11);
      ring.setStrokeStyle(3, 0x73f0b4, 0.9);
      this.tweens.add({
        targets: ring, radius: 120, alpha: 0, duration: 320,
        onComplete: function () { ring.destroy(); }
      });
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(80, 0.004);
      this.updateSkillHud();
      this.refreshHud();
      console.log('[战斗2D] 使用英雄技能：' + name + '（' + id + '）');
      return true;
    },
    /** 技能胶囊 / 触摸钮的状态（技能名 · 已用 / 无主动技能时隐藏） */
  updateSkillHud: function () {
      var b = this.skillBtn;
      if (!b) return;
      var has = !!(this.skill && this.skill.activeName);
      if (b.gfx && b.gfx.visible !== has) {
        b.gfx.setVisible(has);
        b.text.setVisible(has);
        if (b.icon) b.icon.setVisible(has);
      }
      if (this.touchInput && this.btnSkill) this.btnSkill.setVisible(!!this.isTouch && has);
      if (!has) return;
      var label = this.skillUsed ? (this.skill.activeName + ' · 已用') : this.skill.activeName;
      if (b.text.text !== label) {
        b.text.setText(label);
        b.w = Math.round(b.text.width + Math.max(10, Math.round(b.h * 0.5)) * 2 + (b.icon ? 23 : 0));
      }
      b.disabled = !!this.skillUsed;
      this.paintButton(b);
    },
    /** 每层一次：换层 / 开局时恢复主动技能 */
  resetSkill: function (silent) {
      this.skillUsed = false;
      if (!silent && hasBridge('skillUsed')) callBridge('skillUsed', false);
      this.updateSkillHud();
      if (!silent && this.skill && this.skill.activeName) {
        this.showFloat(this.hero.x, this.hero.y - 108, '技能就绪', UI.good, 14);
      }
    },
    /** 击退附近敌人（技能用；dmgMult > 0 时附带伤害） */
  knockAround: function (radius, force, dmgMult) {
      var h = this.hero, self = this;
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        if (Math.abs(e.sprite.x - h.x) > radius || Math.abs(e.sprite.y - h.y) > radius) return;
        var dir = e.sprite.x >= h.x ? 1 : -1;
        e.sprite.setVelocity(dir * force, -160);
        e.hurtUntil = self.time.now + 140;
        if (dmgMult > 0) self.damageEnemy(e, self.rollPlayerDamage(dmgMult, false, null, { noLink: true }), false);
        self.spark(e.sprite.x, e.sprite.y - 26, 0x8ad8ff);
      });
    },
    /** 以主角为中心的范围爆发（元素风暴） */
  burstAround: function (radius, mult, color, tag) {
      var h = this.hero, self = this;
      color = color || 0x9a8ef0;
      var ring = this.add.circle(h.x, h.y - 24, 20, color, 0.2).setDepth(11);
      ring.setStrokeStyle(4, color, 0.9);
      this.tweens.add({
        targets: ring, radius: radius, alpha: 0, duration: 340,
        onComplete: function () { ring.destroy(); }
      });
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(160, 0.009);
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        if (Math.abs(e.sprite.x - h.x) > radius || Math.abs(e.sprite.y - h.y) > radius) return;
        var dir = e.sprite.x >= h.x ? 1 : -1;
        e.sprite.setVelocity(dir * 220, -220);
        self.showFloat(e.sprite.x, e.sprite.y - 74, tag || '爆发', UI.gold, 15);
        self.damageEnemy(e, self.rollPlayerDamage(mult, false, null, { noLink: true }), false);
      });
      this.spark(h.x, h.y - 26, color);
    },
    /** 精准射击：穿透箭（命中多个敌人、命中后不消失） */
  fireArrow: function (mult) {
      var h = this.hero, dir = h.flipX ? -1 : 1;
      // 施放者是远程英雄时，用他自己的弹道画得更亮更长 —— 同一套视觉语言，一眼认得出是谁的技能
      var rg = this.heroRanged();
      var kind = rg ? (rg.kind === 'wave' ? 'orb' : rg.kind) : 'orb';
      var tex = rg ? 角色形象.ensureShotTexture(this, kind, rg.color) : TEX.projectile;
      var a = this.physics.add.sprite(h.x + dir * 26, h.y - 30, tex, 0);
      if (rg) {
        a.play(角色形象.ensureShotAnim(this, kind, rg.color, 16));
        a.setScale(1.35).setRotation(0);
        a.body.setSize(角色形象.shotSize(kind).bw * 1.35, 角色形象.shotSize(kind).bh * 1.35, true);
      } else {
        a.setTint(0x9fe0c0);
      }
      a.setDepth(9);
      a.body.setAllowGravity(false);
      a.setVelocityX(dir * SKILL.arrowSpeed);
      a._dmg = Math.round(h.attack * (mult || SKILL.arrowMult));
      a._friendly = true;
      a._hit = {};
      a._lifeUntil = this.time.now + SKILL.arrowLife;
      this.skillProjectiles.push(a);
      this.showFloat(h.x, h.y - 108, '精准射击', '#9fe0c0', 13);
      sfx('attack');
      this.spark(h.x + dir * 26, h.y - 30, 0x9fe0c0);
    },
    /** 穿透箭逐帧：飞行中命中每个敌人各结算一次 */
  updateSkillProjectiles: function () {
      if (!this.skillProjectiles || !this.skillProjectiles.length) return;
      var self = this, now = this.time.now;
      this.skillProjectiles = this.skillProjectiles.filter(function (a) {
        if (!a || !a.active) return false;
        if (now > a._lifeUntil || a.x < -60 || a.x > self.levelWidth + 60 ||
          a.body.blocked.left || a.body.blocked.right || a.body.blocked.down) {
          a.destroy(); return false;
        }
        var hit = false;
        self.enemies.forEach(function (e, idx) {
          if (!e.alive || a._hit[idx]) return;
          if (Phaser.Geom.Intersects.RectangleToRectangle(a.getBounds(), e.sprite.getBounds())) {
            a._hit[idx] = true;
            self.damageEnemy(e, { dmg: a._dmg, crit: true }, false);
            hit = true;
          }
        });
        if (hit) self.spark(a.x, a.y, 0x9fe0c0);
        return true;
      });
    },
    /** 被动：进入房间的「战斗开始」效果（战士 / 圣骑士） */
  applyRoomStartPassive: function () {
      if (this.skillId === 'warrior') this.addShield(3, '坚韧之盾');
      else if (this.skillId === 'paladin') this.addShield(4, '圣光护盾');
      // 3.0 批2 · B4：开局增益「生命护盾」。文字模式是"每回合 +2 护盾"，
      // 而 2D 没有回合 —— 重译成「每房间开始 +2 护盾」（文档定案 S3），
      // 语义等价（都是一场战斗里持续补盾），也不需要新的计时器。
      if (this.hero.lifeShield) this.addShield(2, '生命护盾');
    },
    /** 被动：伤害修正（首击 / 概率 / 低血，对应文字模式的首回合、30% 概率、生命低于 50%） */
  heroPassiveDamage: function () {
      var h = this.hero, id = this.skillId, flat = 0, forceCrit = false;
      if (id === 'mage' && Math.random() < 0.3) flat += 3;            // 奥术爆发
      if (id === 'berserker' && h.hp <= h.maxHp / 2) flat += 2;        // 嗜血狂暴
      if (!this._roomFirstHit) {
        if (id === 'rogue') flat += 2;                                // 迅捷突袭
        if (id === 'shadow') forceCrit = true;                        // 暗影步
      }
      return { flat: flat, forceCrit: forceCrit };
    },
    /** 被动：击杀触发的「战斗胜利」效果（贤者 / 游侠，每房间一次） */
  applyKillPassive: function () {
      if (this._roomFirstKill) return;
      this._roomFirstKill = true;
      if (this.skillId === 'sage') {
        this.healHero(2, true);
        this.showFloat(this.hero.x, this.hero.y - 96, '灵能回响', '#9fe0c0', 13);
      } else if (this.skillId === 'ranger') {
        this.points += 1;
        this.showFloat(this.hero.x, this.hero.y - 96, '寻宝天赋 +1 点', UI.gold, 13);
        this.refreshHud();
      }
    },
    /** 被动：守护者的「坚壁防御」——2D 里的防守动作是闪避，闪避成功即获得护盾 */
  onDodgeSuccess: function () {
      if (this.skillId !== 'guardian') return;
      this.addShield(2, '坚壁防御');
    },
    // ---------- 闪避与体力 ----------
    /** 闪避（翻滚冲刺）：消耗体力换取短时无敌；命中瞬间闪避 = 完美闪避 */
  tryDodge: function () {
      var now = this.time.now, h = this.hero;
      if (!this.running || this.heroDead || this.dodging || this.diving) return false;
      if (now < this.dodgeReadyAt) return false;
      if (h.stamina < DODGE.cost) {
        this.showFloat(h.x, h.y - 70, '体力不足', UI.accent, 15);
        sfx('error');
        this.staminaMeter.fill.setTint(0xff8a7a);
        return false;
      }

      // 滞空之羽：空中闪避不耗体力 —— 把"滞空机动"做成一条真能围绕它打的路线
      var airborne = !(h.body.blocked.down || h.body.touching.down);
      var freeAir = this.relicFx('airDodgeFree', 0) > 0 && airborne;
      if (!freeAir) h.stamina -= DODGE.cost;
      this.staminaHoldUntil = now + STAMINA.delay;
      this.dodging = true;
      this.dodgeStartAt = now;
      this.dodgeUntil = now + DODGE.time;
      this.dodgeReadyAt = now + DODGE.time + DODGE.recover;
      // 无敌帧：闪避的全部意义在这里
      this.invulnUntil = Math.max(this.invulnUntil, now + DODGE.invuln);
      this.dodgeFxUntil = now + DODGE.invuln;
      // 织网者：闪避把身上的网撕开 —— 这就是那一发网的解法。
      // 放在"闪避的收益"里，而不是让玩家去别处找说明。
      if (now < (this.webUntil || 0)) {
        this.webUntil = 0;
        this.showFloat(h.x, h.y - 120, '撕开蛛网', '#a8e88a', 17);
        this.spark(h.x, h.y - 30, 0xa8e88a);
      }
      // 闪避可取消攻击后摇与蓄力
      this.attacking = false;
      this.isCharging = false;
      this.chargeRatio = 0;
      if (this.chargeRing) this.chargeRing.setVisible(false);

      var dir = h.flipX ? -1 : 1;
      var onGround = h.body.blocked.down || h.body.touching.down;
      h.setVelocityX(dir * DODGE.speed);
      if (!onGround) h.setVelocityY(h.body.velocity.y * 0.3);   // 空中闪避：短暂滞空
      h.play('hero_roll', true);
      this._afterimageAt = 0;
      this.spawnAfterimage(h);
      sfx('dash');
      this.spark(h.x - dir * 12, h.y - 22, 0x8ae0ff);
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(60, 0.002);
      this.refreshHud();
      return true;
    },
    /** 闪避逐帧：冲刺位移 + 残影，结束后交还控制 */
  updateDodge: function (dt, onGround) {
      var now = this.time.now, h = this.hero;
      if (now < this.dodgeUntil) {
        var dir = h.flipX ? -1 : 1;
        if (Math.abs(h.body.velocity.x) < DODGE.speed * 0.5) h.setVelocityX(dir * DODGE.speed);
        if (!onGround) h.setVelocityY(h.body.velocity.y * DODGE.airDrag);
        if (now - this._afterimageAt > 45) {
          this._afterimageAt = now;
          this.spawnAfterimage(h);
        }
        h.play('hero_roll', true);
      } else {
        this.dodging = false;
        h.setVelocityX(h.body.velocity.x * 0.4);
        // 翻滚收招后的短暂窗口内接攻击 = 突进斩（连招）
        this.dodgeCounterUntil = Math.max(this.dodgeCounterUntil || 0, now + CHAIN.dodgeWindow);
      }
      h.setAlpha(this.invulnAlpha());
    },
    /**
     * 无敌帧的闪烁：闪避用柔和虚影（角色仍要看得清），受击无敌沿用快速闪烁
     */
  invulnAlpha: function () {
      var now = this.time.now;
      if (now >= this.invulnUntil) return 1;
      if (now < (this.dodgeFxUntil || 0)) return 0.62 + 0.22 * Math.sin(now / 55);
      return 0.45 + 0.35 * Math.sin(now / 60);
    },
    /**
     * 完美闪避：在敌人攻击命中的瞬间闪避成功
     * 奖励：体力全额返还 + 震开（定身）周围敌人 + 锐利（短时伤害强化）+ 化解逼近的弹幕
     */
  onPerfectDodge: function () {
      var now = this.time.now, h = this.hero;
      if (now - (this._lastPerfectAt || -9999) < 200) return;   // 同一次攻击只结算一次
      this._lastPerfectAt = now;
      this._perfectAt = now;

      h.stamina = h.maxStamina;
      this.perfectUntil = now + DODGE.sharp;
      h.perfectCount = (h.perfectCount || 0) + 1;
      this.perfectCount = h.perfectCount;
      this.addFury(FURY.gainPerfect);          // 完美闪避攒怒（技巧奖励）
      this.addLink(1);                         // 完美闪避攒连携（技巧 → 可消费的资源）

      this.showFloat(h.x, h.y - 96, '完美闪避!', UI.gold, 22);
      this.spark(h.x, h.y - 26, 0xffd76a);
      sfx('perfect');
      this.cameras.main.flash(120, 250, 226, 150);
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(90, 0.005);

      var ring = this.add.circle(h.x, h.y - 24, 16, 0xffd76a, 0.16).setDepth(11);
      ring.setStrokeStyle(3, 0xffd76a, 0.9);
      this.tweens.add({
        targets: ring, radius: DODGE.radius, alpha: 0, duration: 320,
        onComplete: function () { ring.destroy(); }
      });

      // 震开：范围内的敌人定身（正在冲锋的也会被打断）
      var self = this, r = DODGE.radius;
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        if (Math.abs(e.sprite.x - h.x) > r || Math.abs(e.sprite.y - h.y) > r) return;
        e.state = 'chase';
        e.stunUntil = now + DODGE.stun;
        e.sprite.setVelocity(0, 0);
        self.showFloat(e.sprite.x, e.sprite.y - 80, '定身', UI.gold, 14);
        self.spark(e.sprite.x, e.sprite.y - 26, 0xffd76a);
      });
      // 逼近的弹幕直接化解，避免完美闪避后立刻被同一波弹幕打中
      this.clearNearbyProjectiles(h.x, h.y, 150);
      this.refreshHud();
    },
    /** 化解范围内的敌方弹幕 */
  clearNearbyProjectiles: function (x, y, r) {
      var self = this;
      this.projectiles = this.projectiles.filter(function (p) {
        if (!p || !p.active || p._friendly) return !!p;
        if (Math.abs(p.x - x) > r || Math.abs(p.y - y) > r) return true;
        self.spark(p.x, p.y, 0xffd76a);
        p.destroy();
        return false;
      });
    },
    /** 体力回复 + 闪避提示（危险时机体力条发光 = 可完美闪避） */
  updateStamina: function (dt) {
      var h = this.hero, now = this.time.now;
      if (!this.staminaMeter || !h) return;
      if (!this.heroDead && now >= this.staminaHoldUntil && h.stamina < h.maxStamina) {
        h.stamina = Math.min(h.maxStamina, h.stamina + STAMINA.regen * dt / 1000);
      }
      this.setMeterValue(this.staminaMeter, h.stamina / h.maxStamina);
      this.updateMeter(this.staminaMeter, dt, now);

      var low = h.stamina < DODGE.cost;
      var sharpLeft = this.perfectUntil - now;
      var v = Math.round(h.stamina);
      if (v !== this._staminaShown || Math.abs(sharpLeft - (this._sharpLeftShown || 0)) > 90) {
        this._sharpLeftShown = sharpLeft;
        this.updateStaminaText();
      }
      // 体力不足：条体转红（还能不能再闪，一眼可读）
      var wantTint = low ? 0xff8a7a : 0xffffff;
      if (this.staminaMeter.fill.tintTopLeft !== wantTint) this.staminaMeter.fill.setTint(wantTint);

      var danger = !low && this.perfectWindowOpen();   // 体力不足时不再提示可完美闪避
      var tip = danger ? (0.2 + 0.18 * (0.5 + 0.5 * Math.sin(now / 130))) : 0;
      if (Math.abs((this.staminaTip.alpha || 0) - tip) > 0.012) this.staminaTip.setAlpha(tip);
      if (this.isTouch && this.btnDodge) {
        this.btnDodge.setFillStyle(0x5fd0e0, low ? 0.1 : (danger ? 0.44 : 0.24));
      }
    },
    /** 当前是否处于「可完美闪避」窗口：附近敌人在前摇 / 冲锋，或有弹幕正在逼近 */
  perfectWindowOpen: function () {
      var h = this.hero;
      if (!h) return false;
      var es = this.enemies || [];
      for (var i = 0; i < es.length; i++) {
        var e = es[i];
        if (!e.alive) continue;
        if (e.state !== 'windup' && e.state !== 'charge') continue;
        if (Math.abs(e.sprite.x - h.x) < 200 && Math.abs(e.sprite.y - h.y) < 150) return true;
      }
      var ps = this.projectiles || [];
      for (var j = 0; j < ps.length; j++) {
        var p = ps[j];
        if (!p || !p.active || p._friendly) continue;
        var dx = h.x - p.x;
        if (Math.abs(dx) < 170 && Math.abs((h.y - 30) - p.y) < 80 && dx * p.body.velocity.x > 0) return true;
      }
      return false;
    },
    /** 体力数值 + 锐利倒计时（只在数值变化时更新文本） */
  updateStaminaText: function () {
      if (!this.staminaText) return;
      var h = this.hero, now = this.time.now;
      var v = Math.round(h.stamina);
      this._staminaShown = v;
      this.staminaText.setText('体力 ' + v).setColor(h.stamina < DODGE.cost ? UI.danger : UI.accent);
      var x = this.meterTextX(this.staminaMeter, this._stamTextGap);
      if (x == null) x = 286;
      var y = this._stamTextY != null ? this._stamTextY : 56;
      this.staminaText.setPosition(x, y);

      var left = this.perfectUntil - now;
      var show = left > 0;
      if (this.sharpText.visible !== show) this.sharpText.setVisible(show);
      this.sharpText.setPosition(x + this.staminaText.width + 10, y);
      if (show) this.sharpText.setText('锐利 ' + (left / 1000).toFixed(1) + 's');
    },
  heroDie: function () {
      this.heroDead = true;
      this.attacking = false;
      this.diving = false;
      this.dodging = false;
      if (this.diveFx) this.diveFx.setVisible(false);
      this.hero.hp = 0;
      this.hero.play('hero_dead', true);
      this.hero.setVelocity(0, -200);
      this.hero.body.checkCollision.none = true;
      this.running = false;
      this.refreshHud();
      sfx('defeat');
      setBgmScene('explore');
      if (this.targetPanel) this.targetPanel.setVisible(false);
      // 稍等死亡动画再弹出结算面板
      var self = this;
      this.time.delayedCall(600, function () { if (self.heroDead) self.showDeathPanel(); });
    },
    /**
     * 3.0.2 · §1.2：这一次跳劈的倍率
     * ------------------------------------------------------------
     * 横厅 = DIVE.mult（固定 1.9，与 3.0 完全一致）；
     * 竖塔里从穿层的那一刻开始算下落距离：穿一层 2.1、穿两层 2.3（封顶）。
     * 判定依据只有两个：这一间是竖塔 + 这次下落是从 dropHeroThrough 起的
     * （空中按空格加速下坠**不**走这条路，所以不会白拿倍率）。
     */
  diveMultNow: function () {
      var base = DIVE.mult;
      if (!this._verticalRoom || !DIVE.fallBonus) return base;
      var y0 = this._dropStartY;
      if (!y0) return base;
      var drop = Math.max(0, this.hero.y - y0);
      var ratio = clamp(drop / Math.max(1, DIVE.fallSpan), 0, 1);
      return base + ratio * DIVE.fallBonus;
    },
    // ---------- 主角战斗 ----------
  tryAttack: function () {
      var now = this.time.now;
      if (!this.running || this.heroDead || now < this.attackReadyAt) return;
      // 举盾时攻击 = 先收盾再打（不阻断操作流，盾反就是这么接出来的）
      if (this.guarding) this.lowerGuard();
      // 连招判定：盾反 > 突进斩 > 落地斩 > 三连斩
      var chain = this.pickChain(now);
      // 远程英雄（游侠 / 法师 / 贤者）：普攻就是远程攻击，地空一致，不进入近战流程
      var rg = this.heroRanged();
      if (rg) { this.tryRangedAttack(now, rg, chain); return; }
      // 滞空挥砍 = 跳劈（下落攻击）
      if (!(this.hero.body.blocked.down || this.hero.body.touching.down)) { this.tryDiveAttack(now); return; }
      if (chain && chain.lunge) this.hero.setVelocityX((this.hero.flipX ? -1 : 1) * chain.lunge);
      // 狂怒状态：攻击间隔缩短 35%
      var rate = this.furyActive() ? FURY.atkSpeed : 1;
      this.attackReadyAt = now + (chain ? Math.max(240, 380 - 60) : 380) / rate;
      this.attacking = true;
      this.attackHits = {};
      this._swingLinkDone = false;   // 连携：新的这一挥可以再烧一点（见 rollPlayerDamage 的守卫）
      this.hero.play('hero_attack', true);

      var dir = this.hero.flipX ? -1 : 1;
      var span = chain ? (chain.range || 1) : 1;
      var slash = this.add.image(this.hero.x + dir * (36 * span), this.hero.y - 34, TEX.slash).setDepth(11);
      slash.setFlipX(dir < 0);
      slash.setAngle(dir < 0 ? -22 : 22);
      if (span > 1) slash.setScale(span);
      if (chain) slash.setTint(parseInt(chain.color.replace('#', ''), 16));
      this.tweens.add({
        targets: slash, alpha: { from: 0.95, to: 0 }, scaleX: 1.3 * span, scaleY: 1.3 * span,
        duration: 180, onComplete: function () { slash.destroy(); }
      });

      var self = this;
      this.time.delayedCall(70, function () {
        if (!self.attacking || !self.running) return;
        self.resolveMeleeHit(chain);
        self.chainSplash(chain);
      });
      this.time.delayedCall(220, function () { if (!self.diving) self.attacking = false; });
      if (chain) this.chainFeedback(chain);
      sfx(chain ? 'crit' : 'attack');
    },
    /**
     * 跳劈起手：滞空时挥砍 → 高速下坠，刀光跟随
     * 下落中命中敌人（1.9 倍伤害），落地产生范围冲击波
     */
  tryDiveAttack: function (now) {
      if (this.diving || now < this.diveReadyAt || !this.running || this.heroDead) return;
      this.diving = true;
      this.diveHits = {};
      this.attacking = true;
      this._swingLinkDone = false;   // 连携：新的这一次跳劈可以再烧一点
      this._diveLinked = false;      // 跳劈是否带连携（落地冲击波范围据此放大）
      this.attackReadyAt = now + 240;
      this.diveReadyAt = now + 240;
      this.isCharging = false;
      if (this.chargeRing) this.chargeRing.setVisible(false);

      var h = this.hero;
      h.play('hero_attack', true);
      h.setVelocityY(DIVE.speed);
      h.setVelocityX(h.body.velocity.x * 0.6);

      // 下坠期间关掉「英雄 ↔ 敌人」的碰撞。
      // Arcade 会把互相重叠的两个动态体推开：英雄 960px/s 砸下来时，这个推力方向
      // 正好朝下，一帧挤一点，最后把敌人**压穿地面** —— 而沉到地面以下的敌人打不到
      // 也清不掉，整局卡死。关掉之后英雄直接穿过敌人体，手感上也更像「砸穿」。
      if (this._heroEnemyCollider) this._heroEnemyCollider.active = false;

      if (!this.diveFx) this.diveFx = this.add.image(0, 0, TEX.slash).setDepth(11);
      this.diveFx.setVisible(true).setAngle(90).setAlpha(0.95).setScale(0.95);

      this.showFloat(h.x, h.y - 78, '跳劈!', '#ffd76a', 18);
      sfx('attack');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(70, 0.003);
    },
    /** 跳劈逐帧：下坠命中判定 → 落地冲击 */
  updateDive: function (onGround) {
      var h = this.hero;
      var self = this;
      if (this.diveFx) this.diveFx.setPosition(h.x + (h.flipX ? -18 : 18), h.y - 8);
      if (h.body.velocity.y < DIVE.speed * 0.5) h.setVelocityY(DIVE.speed);

      var rect = new Phaser.Geom.Rectangle(h.x - 46, h.y - 34, 92, 96);
      var hitAny = false;
      this.enemies.forEach(function (e, idx) {
        if (!e.alive || self.diveHits[idx]) return;
        if (Phaser.Geom.Intersects.RectangleToRectangle(rect, e.sprite.getBounds())) {
          self.diveHits[idx] = true;
          self.showFloat(e.sprite.x, e.sprite.y - 92, '下落斩', '#ff9a5a', 16);
          self.damageEnemy(e, self.rollPlayerDamage(self.diveMultNow(), false, null, { move: 'dive' }), false);
          // 砸进地里：刻意保留的特性（见 DIVE 里的说明）。
          // 排在伤害之后 —— 已经被打死的敌人不该再演一遍「陷进地里」。
          if (e.alive && self.buryEnemy(e)) {
            self.showFloat(e.sprite.x, e.sprite.y - 120, '砸进地里!', '#c9a06a', 17);
          }
          hitAny = true;
        }
      });
      if (hitAny && state.settings.screenShake2D !== false) this.cameras.main.shake(140, 0.009);
      if (onGround) this.diveImpact();
    },
    /** 跳劈落地：冲击波范围伤害 + 震屏 + 尘环 */
  diveImpact: function () {
      var h = this.hero;
      var self = this;
      this.diving = false;
      this.attacking = false;
      this._dropStartY = 0;        // 3.0.2：一次跳劈结束，下一次重新从落地处起算
      this.diveReadyAt = this.time.now + DIVE.cooldown;
      this._wasAirborne = false;
      if (this.diveFx) this.diveFx.setVisible(false);
      // 恢复「英雄 ↔ 敌人」的碰撞（下坠期间临时关掉了，见 tryDiveAttack）
      if (this._heroEnemyCollider) this._heroEnemyCollider.active = true;
      // 砸地姿势：定格在下坠帧上再起身
      this._landingUntil = this.time.now + 150;
      // 脚下地裂
      this.groundCrack(h.x, h.y + 2, 460);

      // 带连携的跳劈：冲击波一并放大 —— 让"用它清一群"和"留着打单体盾反"
      // 变成两个真的不一样的选择（倍率上的差别见 rollPlayerDamage）
      var splashR = DIVE.splashRadius * (this._diveLinked ? LINK.splash : 1);

      var ring = this.add.circle(h.x, h.y - 6, 18, 0xffd76a, 0.22).setDepth(11);
      ring.setStrokeStyle(3, 0xffd76a, 0.9);
      this.tweens.add({
        targets: ring, radius: splashR, alpha: 0, duration: 300,
        onComplete: function () { ring.destroy(); }
      });
      this.spark(h.x, h.y - 4, 0xffd76a);
      sfx('anvil');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(210, 0.013);

      // 冲击波：范围内尚未被下落斩命中的敌人补一次范围伤害
      var radius = splashR;
      this.enemies.forEach(function (e, idx) {
        if (!e.alive || self.diveHits[idx]) return;
        if (Math.abs(e.sprite.x - h.x) <= radius && Math.abs(e.sprite.y - h.y) <= radius * 0.9) {
          self.damageEnemy(e, self.rollPlayerDamage(DIVE.splashMult, false, null, { noLink: true }), false);
        }
      });
      this.showFloat(h.x, h.y - 72, '冲击波', '#ffd76a', 15);
      this._diveLinked = false;   // 这一次跳劈的连携结算完了，别带给下一次
      // 落地后的短暂窗口内接攻击 = 落地斩（连招）
      this.diveCounterUntil = this.time.now + CHAIN.diveWindow;
    },
    /**
     * 把敌人砸进地里（刻意保留的特性，不是 bug）
     * ------------------------------------------------------------
     * 只压扁**视觉**，物理体一动不动 —— 这样玩家照样打得到它、清得掉。
     * 以前「砸进地里」其实是物理事故的副产品：英雄下坠时和敌人之间挂着 collider，
     * 把敌人一帧一帧往地下挤，挤穿地面之后打不到也清不掉，整局就此卡住。
     * 现在换成显式机制：有概率触发、有固定时长、时间到自己拱出来。
     * 返回是否真的触发了。
     */
  buryEnemy: function (e) {
      if (!e || !e.alive || e.buried) return false;
      if (Math.random() >= DIVE.buryChance) return false;
      var spr = e.sprite;
      if (!spr || !spr.active) return false;
      var self = this;

      e.buried = true;
      e.buryUntil = this.time.now + DIVE.buryTime;
      // 陷在地里期间不行动：复用硬直通道（updateEnemies 里会直接 return）
      e.hurtUntil = Math.max(e.hurtUntil || 0, e.buryUntil);
      spr.setVelocity(0, 0);
      if (e._buryBaseScaleY == null) e._buryBaseScaleY = spr.scaleY;
      var baseY = e._buryBaseScaleY;

      this.tweens.add({ targets: spr, scaleY: baseY * DIVE.burySquash, duration: 90, ease: 'Quad.easeOut' });
      this.groundCrack(spr.x, spr.y + 2, DIVE.buryTime);
      this.spark(spr.x, spr.y - 12, 0xc9a06a);
      sfx('anvil');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(130, 0.007);

      // 时间到了自己从地里拱出来
      this.time.delayedCall(DIVE.buryTime, function () {
        if (!spr.active || !e.alive) return;
        e.buried = false;
        self.tweens.add({ targets: spr, scaleY: baseY, duration: 260, ease: 'Back.easeOut' });
        self.spark(spr.x, spr.y - 6, 0xc9a06a);
      });
      return true;
    },
    // ============================================================
    //  远程攻击（游侠 · 长弓 / 法师 · 法杖 / 贤者 · 卷轴）
    //  这三种武器本来就不是用来挥砍的：普攻改成各自的专属远程攻击。
    //  外观（弹道 kind、颜色、招式名）来自 角色形象.RANGED，
    //  数值来自 RANGED_ATTACK —— 形象与手感分开调，互不牵扯。
    // ============================================================
    /** 当前英雄的远程配置；近战英雄返回 null */
  heroRanged: function () {
      var A = 角色形象;
      var id = this.heroLookId;
      if (!A || !A.RANGED || !A.RANGED[id]) return null;
      var cfg = RANGED_ATTACK[id];
      if (!cfg) return null;
      var art = A.RANGED[id];
      var look = A.LOOKS[id] || {};
      return {
        id: id, kind: art.kind, name: art.name, cfg: cfg,
        color: (look.colors && look.colors.acc) || 0xffffff
      };
    },
    /**
     * 远程普攻：落地平射；滞空时自动朝最近的敌人射击（空战也打得中）
     * 连招（chain）走远程自己的一套：反击箭 / 连珠箭 / 踏地箭 / 三连散，见 RANGED_CHAIN
     */
  tryRangedAttack: function (now, rg, chain) {
      var h = this.hero, cfg = rg.cfg;
      var grounded = h.body.blocked.down || h.body.touching.down;
      if (now < this.attackReadyAt) return;
      // 连珠（2.9.2 F7 · 远程）：连射间隔 −12% 已经在 applyMechRelics 里按基准缩短，
      // 这里只处理「每第 3 发 +50%」——900ms 内连着按才算同一串。
      var thirdBoost = this.relicFx('thirdShotMult', 0);
      var shotBonus = 1;
      if (thirdBoost > 0) {
        if (now - (this._shotStreakAt || 0) > 900) this._shotStreak = 0;
        this._shotStreak = (this._shotStreak || 0) + 1;
        this._shotStreakAt = now;
        if (this._shotStreak >= 3) { this._shotStreak = 0; shotBonus = 1 + thirdBoost; }
      }
      // 狂怒状态：远程攻击间隔同样缩短
      this.attackReadyAt = now + cfg.cd / (this.furyActive() ? FURY.atkSpeed : 1);
      this.attacking = true;
      this.attackHits = {};
      this._swingLinkDone = false;   // 连携：新的一次射击可以再烧一点

      // 位移：近战连招是「自己冲上去」（lunge）；远程连招都不带位移 ——
      // 弓与法杖的收益在弹丸上，不在身位上（连珠箭是原地连射，见 RANGED_CHAIN.roll）
      var faceDir = h.flipX ? -1 : 1;
      if (chain && chain.lunge) h.setVelocityX(faceDir * chain.lunge);

      var aim = this.rangedAim(grounded);
      if (aim.dir !== faceDir) h.setFlipX(aim.dir < 0);
      h.play('hero_attack', true);

      // 滞空时射过一箭 → 落地打开踏地箭窗口（远程没有跳劈，用空中射击接同一套节奏）
      if (!grounded) this._airShotAt = now;
      if (!grounded) this.showFloat(h.x, h.y - 80, '空中射击', hexOf(rg.color), 14);
      if (chain) this.chainFeedback(chain);
      sfx(chain ? 'crit' : (cfg.spin ? 'magic' : 'shoot'));

      var self = this;
      // 拉弓 / 举杖需要一小段起手：起手帧先亮，弹丸 90ms 后离手。
      // 瞄准点在离手那一刻重算 —— 不然这 90ms 里主角自己移动/落地了，弹丸会飞歪。
      this.time.delayedCall(90, function () {
        if (!self.running || self.heroDead) return;
        var g2 = self.hero.body.blocked.down || self.hero.body.touching.down;

        // 三连散：一次射出多支。
        // 场上有多个敌人时**一支锁一个**（真·全覆盖，和近战横扫"扫开一整片"对应）；
        // 只剩一个敌人时退回按角度散开，仍然是一发三支的扇形。
        if (chain && chain.spread > 1) {
          var n = chain.spread, mid = (n - 1) / 2, deg = chain.spreadDeg || 12;
          var base = self.rangedAim(g2);
          var targets = self.nearestEnemies(n);
          for (var i = 0; i < n; i++) {
            var tgt = targets[i];
            var aimI = tgt
              ? { dir: (tgt.sprite.x >= self.hero.x ? 1 : -1), tx: tgt.sprite.x, ty: tgt.sprite.y - 26 }
              : base;
            self.fireShot(rg, aimI, chain, {
              angleDeg: tgt ? 0 : (i - mid) * deg,
              mult: (i === 0) ? shotBonus : (chain.sideMult || 0.7) * shotBonus,   // 主目标满伤，其余两支打折
              air: !g2
            });
          }
          return;
        }

        // 连珠箭：连续点射（间隔 burstGap），**每一发都重新锁定**最近的敌人 ——
        // 目标在跑、跳到高台，后面几发都会跟着改角度；总倍率靠打满三发换
        if (chain && chain.burst > 1) {
          var gap = chain.burstGap || 90;
          for (var b = 0; b < chain.burst; b++) {
            (function (idx) {
              self.time.delayedCall(idx * gap, function () {
                if (!self.running || self.heroDead) return;
                self.fireShot(rg, self.lockAim(ENV.lockRange), chain, { mult: shotBonus, air: !g2 });
              });
            })(b);
          }
          return;
        }

        // 踏地箭：瞄向地面（就近敌人的脚下 / 前方地面），箭带下坠弧线，插地即炸
        if (chain && chain.blast) {
          self.fireShot(rg, self.groundAim(), chain, { grav: RANGED_CHAIN.land.grav, mult: shotBonus, air: !g2 });
          return;
        }

        self.fireShot(rg, self.rangedAim(g2), chain, { mult: shotBonus, air: !g2 });
      });
      this.time.delayedCall(Math.min(cfg.cd - 40, 260), function () { self.attacking = false; });
    },
    /** 最近的 n 个敌人（三连散一支锁一个用） */
  nearestEnemies: function (n) {
      var h = this.hero;
      return this.enemies.filter(function (e) { return e.alive; })
        .map(function (e) {
          return { e: e, d: Math.abs(e.sprite.x - h.x) + Math.abs(e.sprite.y - h.y) * 0.5 };
        })
        .sort(function (a, b) { return a.d - b.d; })
        .slice(0, n)
        .map(function (o) { return o.e; });
    },
    /** 踏地箭的落点：优先瞄最近敌人的脚下，没有敌人就瞄前方地面 */
  groundAim: function () {
      var h = this.hero, dir = h.flipX ? -1 : 1;
      var best = null, bd = 1e9;
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        var d = Math.abs(e.sprite.x - h.x);
        if (d < bd) { bd = d; best = e; }
      });
      var tx = best ? best.sprite.x : (h.x + dir * 170);
      var ty = best ? (best.sprite.y - 4) : (this.groundY - 4);
      if (Math.abs(tx - h.x) > 12) dir = tx >= h.x ? 1 : -1;
      return { dir: dir, tx: tx, ty: ty };
    },
    /**
     * 锁定最近敌人的瞄准点（连珠箭每发重锁用）
     * 普攻落地时是**固定平射**（想打哪就打哪、也能空放），只有这招会锁人；
     * 超出 maxDist 就不锁，保持平射 —— 免得隔着半个房间拐弯。
     */
  lockAim: function (maxDist) {
      var h = this.hero;
      var best = null, bd = 1e9;
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        var d = Math.abs(e.sprite.x - h.x);
        if (d < bd) { bd = d; best = e; }
      });
      if (!best || (maxDist && bd > maxDist)) return this.rangedAim(true);
      return {
        dir: (best.sprite.x >= h.x) ? 1 : -1,
        tx: best.sprite.x,
        ty: best.sprite.y - 26
      };
    },
    /** 瞄准点：落地时朝正前方平射；滞空时朝最近的敌人（越近越优先） */
  rangedAim: function (grounded) {
      var h = this.hero;
      var dir = h.flipX ? -1 : 1;
      var tx = h.x + dir * 300, ty = h.y - 34;
      if (!grounded) {
        var best = null, bd = 1e9;
        this.enemies.forEach(function (e) {
          if (!e.alive) return;
          var d = Math.abs(e.sprite.x - h.x) + Math.abs(e.sprite.y - h.y) * 0.5;
          if (d < bd) { bd = d; best = e; }
        });
        if (best) {
          tx = best.sprite.x; ty = best.sprite.y - 26;
          if (Math.abs(tx - h.x) > 12) dir = tx >= h.x ? 1 : -1;
        }
      }
      return { dir: dir, tx: tx, ty: ty };
    },
    /**
     * 射出弹丸：箭矢 / 奥术弹 / 灵能波
     * extra（可选）是连招的额外参数：
     *   angleDeg  扇形偏角（三连散的左右两支）
     *   mult      这一发的伤害系数（三连散的两侧打折）
     *   grav      下坠加速度（踏地箭瞄地面）
     */
  fireShot: function (rg, aim, chain, e) {
      var h = this.hero, cfg = rg.cfg, A = 角色形象;
      var extra = e || {};
      var mult = (chain ? chain.mult : 1) * (extra.mult != null ? extra.mult : 1);
      // 坠星（2.9.2 F7 · 远程）：空中射击 +0.4 倍。溅射在下面挂到弹丸上。
      var airAdd = extra.air ? this.relicFx('airShotDmg', 0) : 0;
      if (airAdd > 0) mult *= (1 + airAdd);
      var tex = A.ensureShotTexture(this, rg.kind, rg.color);
      var anim = A.ensureShotAnim(this, rg.kind, rg.color, rg.kind === 'wave' ? 9 : 16);
      var size = A.shotSize(rg.kind);
      var mx = h.x + aim.dir * 26, my = h.y - 34;

      var s = this.physics.add.sprite(mx, my, tex, 0);
      s.setDepth(9);
      s.play(anim);
      s.body.setAllowGravity(false);
      s.body.setSize(size.bw, size.bh, true);         // 判定框贴着可见弹体
      var boost = chain ? (chain.boost || 1.25) : 1;   // 连招弹丸更大更亮
      if (boost > 1) { s.setScale(boost); s.body.setSize(size.bw * boost, size.bh * boost, true); }

      var dx = aim.tx - mx, dy = aim.ty - my;
      if (Math.abs(dx) < 8) dx = aim.dir * 8;                 // 正上/正下不成立：兜个方向
      var ang = Math.atan2(dy, dx) + (extra.angleDeg ? Phaser.Math.DegToRad(extra.angleDeg) : 0);
      var spd = cfg.speed * (chain && chain.speedMult ? chain.speedMult : 1);
      s.setVelocity(Math.cos(ang) * spd, Math.sin(ang) * spd);
      if (rg.kind !== 'orb') s.setRotation(ang);

      s._friendly = true;
      s._kind = rg.kind;
      s._color = rg.color;
      s._grav = extra.grav || 0;                       // 手动积分：弹丸不该吃满世界重力
      // 伤害在离手时定，吃到当下所有强化；连招额外乘倍率、盾反（反击箭）必定暴击
      s._roll = this.rollPlayerDamage(cfg.dmg * mult, chain && chain.forceCrit, chain && chain.name);
      s._pierce = Math.max(cfg.pierce || 1, (chain && chain.pierce) || 0);   // 取大值：反击箭不会把贤者的穿透 99 削弱
      s._counter = chain ? chain.name : null;          // 带上招式名，命中时飘字
      s._hit = {};
      s._lifeUntil = this.time.now + cfg.life;
      s._knock = Math.max(cfg.knock || 80, (chain && chain.knock) || 0);
      s._splash = cfg.splash || 0;
      s._splashMult = cfg.splashMult || 0;
      // 坠星：空中射击的弹丸命中时溅射 40px（不覆盖英雄自带的更大溅射）
      if (airAdd > 0) {
        s._splash = Math.max(s._splash, this.relicFx('airSplash', 0) || 40);
        s._splashMult = Math.max(s._splashMult, 0.55);
      }
      s._homing = cfg.homing || 0;
      // 踏地箭：命中会炸，落地 / 失效也会炸（blastShot）
      if (chain && chain.blast) { s._blast = chain.blast; s._blastMult = chain.blastMult || 0.6; }
      this.shots.push(s);

      // 出手表现：手上一点光 + 轻微后坐
      this.spark(mx, my, rg.color);
      var ring = this.add.circle(mx, my, 5, rg.color, 0.5).setDepth(11);
      this.tweens.add({ targets: ring, radius: 18, alpha: 0, duration: 150, onComplete: function () { ring.destroy(); } });
      return s;
    },
    /** 弹丸逐帧：追踪 → 命中 → 穿透 / 消失（踏地箭落地即炸） */
  updateShots: function (dt) {
      if (!this.shots || !this.shots.length) return;
      var self = this, now = this.time.now;
      this.shots = this.shots.filter(function (s) {
        if (!s || !s.active) return false;
        if (now > s._lifeUntil || s.x < -80 || s.x > self.levelWidth + 80 ||
          s.y < -240 || s.y > self.groundY + 800) {
          if (s._blast) self.blastShot(s);     // 飞到寿命尽头也要炸，不然踏地箭会静悄悄消失
          s.destroy(); return false;
        }
        if (s._grav) {                          // 踏地箭：手动积分出下坠弧线
          s.setVelocityY(s.body.velocity.y + s._grav * dt / 1000);
          if (s.body.blocked.down || self.projectileGroundY(s.x, s.y) !== null) {
            self.blastShot(s); s.destroy(); return false;
          }
        }
        if (s._homing) self.steerShot(s, dt);
        if (s._kind !== 'orb' && s.body) s.setRotation(Math.atan2(s.body.velocity.y, s.body.velocity.x));

        var hitAny = false;
        self.enemies.forEach(function (e, idx) {
          if (!e.alive || s._hit[idx]) return;
          if (!self.shotHitsBody(s, e)) return;
          s._hit[idx] = true;
          self.damageEnemy(e, s._roll, false);
          if (s._knock) e.hurtUntil = Math.max(e.hurtUntil, now + s._knock);   // 硬直 = 被弹丸顶住
          if (s._splash) self.splashShot(s, e, s._splash, s._splashMult);
          self.spark(s.x, s.y, s._color);
          hitAny = true;
          s._pierce -= 1;
        });
        if (hitAny && s._pierce <= 0) { s.destroy(); return false; }
        return true;
      });
    },
    /**
     * 弹丸是否打中敌人：拿判定框（body）比，而不是拿 64px 的贴图框比
     * 用贴图框会比视觉早约 40px 判中，看着像「还没碰到就炸了」。
     */
  shotHitsBody: function (s, e) {
      var sb = s.body, eb = e.sprite.body;
      if (!sb || !eb || !sb.enable || !eb.enable) return false;
      var a = _rectA.setTo(sb.x, sb.y, sb.width, sb.height);
      var b = _rectB.setTo(eb.x, eb.y, eb.width, eb.height);
      return Phaser.Geom.Intersects.RectangleToRectangle(a, b);
    },
    /** 追踪（奥术弹）：每秒朝最近敌人转过 homing 弧度，转不过来就擦身而过 */
  steerShot: function (s, dt) {
      var best = null, bd = 1e9;
      this.enemies.forEach(function (e) {
        if (!e.alive) return;
        var d = Math.abs(e.sprite.x - s.x) + Math.abs(e.sprite.y - s.y);
        if (d < bd) { bd = d; best = e; }
      });
      if (!best || !s.body) return;
      var cur = Math.atan2(s.body.velocity.y, s.body.velocity.x);
      var want = Math.atan2((best.sprite.y - 24) - s.y, best.sprite.x - s.x);
      var diff = Phaser.Math.Angle.Wrap(want - cur);
      var maxTurn = s._homing * dt / 1000;
      var next = cur + Phaser.Math.Clamp(diff, -maxTurn, maxTurn);
      var sp = Math.sqrt(s.body.velocity.x * s.body.velocity.x + s.body.velocity.y * s.body.velocity.y);
      s.setVelocity(Math.cos(next) * sp, Math.sin(next) * sp);
    },
    /**
     * 踏地箭：就地炸开一圈（命中敌人时由 _splash 走同一条路，这里管落地 / 失效那一下）
     * 与 splashShot 的区别：溅射中心是**弹丸自己所在的位置**，不是被打中的敌人。
     */
  blastShot: function (s) {
      var self = this, radius = s._blast || 96, cy = s.y - 6;
      var ring = this.add.circle(s.x, cy, 10, s._color, 0.26).setDepth(11);
      ring.setStrokeStyle(3, s._color, 0.9);
      this.tweens.add({
        targets: ring, radius: radius, alpha: 0, duration: 240,
        onComplete: function () { ring.destroy(); }
      });
      this.spark(s.x, cy, s._color);
      sfx('splash');
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(80, 0.004);
      var mult = s._blastMult || 0.6;
      this.enemies.forEach(function (e, idx) {
        if (!e.alive || s._hit[idx]) return;
        if (Math.abs(e.sprite.x - s.x) > radius || Math.abs((e.sprite.y - 22) - cy) > radius) return;
        s._hit[idx] = true;
        self.damageEnemy(e, {
          dmg: Math.max(1, Math.round(s._roll.dmg * mult)), crit: false, chain: s._counter
        }, false);
        e.hurtUntil = Math.max(e.hurtUntil, self.time.now + 120);
      });
    },
    /** 命中溅射（奥术弹）：以被打中的那只为中心，主目标不重复吃溅射，只扫周围 */
  splashShot: function (s, hit, radius, mult) {
      var self = this;
      // 溅射中心 = 被打中的敌人（不是弹丸擦到它的那个位置，否则范围会偏出去半个身位）
      var cx = hit.sprite.x, cy = hit.sprite.y - 22;
      var ring = this.add.circle(cx, cy, 8, s._color, 0.26).setDepth(11);
      ring.setStrokeStyle(3, s._color, 0.9);
      this.tweens.add({ targets: ring, radius: radius, alpha: 0, duration: 230, onComplete: function () { ring.destroy(); } });
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(70, 0.003);
      this.enemies.forEach(function (e, idx) {
        if (!e.alive || s._hit[idx]) return;
        if (Math.abs(e.sprite.x - cx) > radius || Math.abs((e.sprite.y - 22) - cy) > radius) return;
        self.damageEnemy(e, { dmg: Math.max(1, Math.round(s._roll.dmg * mult)), crit: false }, false);
        e.hurtUntil = Math.max(e.hurtUntil, self.time.now + 90);
      });
      sfx('splash');
    },
    // ---------- 防御（举盾）----------
    /** 举盾是否成立：按住键 + 体力够 + 不在翻滚/跳劈/挥砍中 */
  updateGuard: function (dt, onGround) {
      var h = this.hero, now = this.time.now;
      var ti = this.touchInput;
      // 3.0.1：↓ 回到举盾（穿层已改给空格）—— 触摸那边一直用的是「防御」按钮，不受影响
      var held = (this.keys.guard.isDown || this.keys.guard2.isDown || ti.guardHeld) &&
        !this.dodging && !this.diving && !this.attacking && !this.isCharging && !this.heroDead;
      // v2.9 P1：空中按下是「加速下坠」，不是举盾 —— 两个状态必须互斥，
      // 否则玩家想落下一层时会莫名其妙举着盾飘下去。
      if (!onGround) held = false;

      if (held && h.stamina < GUARD.minStamina) {
        if (this.guarding && now > (this._guardWarnAt || 0)) {
          this._guardWarnAt = now + 900;
          this.showFloat(h.x, h.y - 84, '体力不足', UI.danger, 14);
          sfx('error');
        }
        held = false;
        this.guardBlocked = true;      // 锁住：体力回到 reopen 之前不许再举
      } else if (this.guardBlocked) {
        if (h.stamina >= GUARD.reopen) this.guardBlocked = false;
        else held = false;
      }
      if (held && !this.guarding) {          // 刚举起来
        this.guarding = true;
        this.guardStartAt = now;
        this.guardReadyAt = now + GUARD.raise;   // 抬盾要一点时间
        this.chainCount = 0;                     // 举盾打断连招
      } else if (!held && this.guarding) {
        this.lowerGuard();
      }
      if (!this.guarding) return 0;

      // 持续消耗体力（和闪避共用资源池 → 闪 or 挡 是个真抉择）
      h.stamina = Math.max(0, h.stamina - GUARD.drain * dt / 1000);
      this.staminaHoldUntil = now + STAMINA.delay;   // 举盾期间不回体力
      if (h.stamina <= 0) {
        this.lowerGuard();
        this.guardBlocked = true;
        this.showFloat(h.x, h.y - 84, '体力耗尽', UI.danger, 14);
        return 0;
      }
      // 盾光：成型后亮起，完美窗口内更亮
      var ready = now >= this.guardReadyAt;
      var inWindow = ready && (now - this.guardStartAt) <= GUARD.perfect;
      var flash = Math.max(0, 1 - (now - this.guardFlashAt) / 220);
      if (this.guardArc) {
        this.guardArc.setVisible(true);
        this.guardArc.setPosition(h.x + (h.flipX ? -20 : 20), h.y - 34);
        this.guardArc.setScale(h.flipX ? -1 : 1, 1);
        var a = (ready ? (inWindow ? 0.5 : 0.26) : 0.1) + flash * 0.6;
        this.guardArc.setFillStyle(flash > 0.05 ? 0xffd76a : (inWindow ? 0xffe08a : 0x8ad8ff), Math.min(0.7, a));
      }
      if (!ready) return GUARD.front;        // 还在抬盾：不减免
      return inWindow ? -1 : GUARD.front;    // -1 = 完美格挡窗口
    },
  lowerGuard: function () {
      if (!this.guarding) return;
      this.guarding = false;
      this.guardReadyAt = 0;
      if (this.guardArc) this.guardArc.setVisible(false);
    },
    /**
     * 完美格挡：完全免伤 + 顶开攻击者 + 护盾 + 盾反窗口
     * 数字沿用文字模式的「防御 +3 护盾」，守护者的「坚壁防御」再 +2
     */
  onPerfectBlock: function (source) {
      var now = this.time.now, h = this.hero;
      this.guardFlashAt = now;
      this.blockCount = (this.blockCount || 0) + 1;
      this.counterUntil = now + GUARD.counter;
      this.addFury(FURY.gainPerfect);          // 完美格挡攒怒（技巧奖励）
      this.addLink(1);                         // 完美格挡攒连携（技巧 → 可消费的资源）
      this.guarding = true;                    // 格挡后保持举盾，等玩家决定是否盾反
      this.guardStartAt = now - GUARD.perfect; // 窗口已过：继续举着只减伤，不再连出完美
      this.showFloat(h.x, h.y - 96, '完美格挡!', '#ffd76a', 22);
      // 护盾共鸣：完美格挡额外给盾（与"任何来源 +2"分开算，见 RELIC_FX 的说明）
      this.addShield(GUARD.shieldGain + Math.round(this.relicFx('perfectShield', 0)), null);
      if (this.skillId === 'guardian') this.addShield(GUARD.guardianBonus, '坚壁防御');
      sfx('parry');
      this.cameras.main.flash(80, 255, 240, 200);
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(110, 0.006);

      // 反弹：把攻击者顶住并推开
      if (source && source.alive && source.sprite) {
        source.hurtUntil = now + GUARD.stun;
        var dir = (source.sprite.x >= h.x) ? 1 : -1;
        source.sprite.setVelocity(dir * 240, -130);
        this.showFloat(source.sprite.x, source.sprite.y - 84, '被挡开', '#ffd76a', 14);
      }
      // 正面的弹幕一并挡开（与完美闪避的「化解弹幕」对称）
      this.clearNearbyProjectiles(h.x, h.y, 130);
      var fx = this.add.circle(h.x + (h.flipX ? -22 : 22), h.y - 34, 14, 0xffd76a, 0.3).setDepth(11);
      fx.setStrokeStyle(3, 0xffd76a, 0.95);
      this.tweens.add({ targets: fx, radius: 64, alpha: 0, duration: 240, onComplete: function () { fx.destroy(); } });
      this.spark(h.x + (h.flipX ? -22 : 22), h.y - 34, 0xffd76a);
      this.refreshHud();
      return 'blocked';
    },
    // ---------- 连招 ----------
    /** 远程连招定义：RANGED_CHAIN 的数值 + 本英雄的招式名 */
  rangedChain: function (rg, key) {
      var c = RANGED_CHAIN[key];
      if (!c) return null;
      var out = {};
      for (var k in c) out[k] = c[k];
      out.name = rangedChainName(rg, key, c.name);
      out.ranged = key;
      return out;
    },
    /**
     * 攻击时先判定「接的是哪一招」，优先级：盾反 > 突进斩 > 落地斩 > 三连斩
     * 返回 null 表示这一下就是普通攻击。
     * 远程英雄（游侠 / 法师 / 贤者）走**完全相同**的判定与窗口，
     * 只是每一招换成了远程版本（反击箭 / 连珠箭 / 踏地箭 / 三连散）。
     */
  pickChain: function (now) {
      var rg = this.heroRanged();
      if (now < this.counterUntil) {
        this.counterUntil = 0; this.chainCount = 0; this.chainUntil = 0;
        return rg ? this.rangedChain(rg, 'counter')
          : { name: '盾反', mult: GUARD.counterMult, range: 1.15, lunge: GUARD.counterLunge, forceCrit: true, color: '#ffd76a' };
      }
      if (now < this.dodgeCounterUntil) {
        this.dodgeCounterUntil = 0; this.chainCount = 0; this.chainUntil = 0;
        return rg ? this.rangedChain(rg, 'roll')
          : { name: '突进斩', mult: CHAIN.dodgeMult, range: 1.2, lunge: CHAIN.dodgeLunge, color: '#8ad8ff' };
      }
      if (now < this.diveCounterUntil) {
        this.diveCounterUntil = 0; this.chainCount = 0; this.chainUntil = 0;
        return rg ? this.rangedChain(rg, 'land')
          : { name: '落地斩', mult: CHAIN.diveMult, range: 1.35, splash: true, color: '#ff9a5a' };
      }
      // 三连：窗口内连着按，第 3 下变招（近战横扫 / 远程三连散）
      if (now < this.chainUntil) this.chainCount = Math.min(this.chainCount + 1, CHAIN.sweepAt);
      else this.chainCount = 1;
      this.chainUntil = now + CHAIN.window;
      if (this.chainCount >= CHAIN.sweepAt) {
        this.chainCount = 0;
        return rg ? this.rangedChain(rg, 'triple')
          : { name: '横扫', mult: CHAIN.sweepMult, range: CHAIN.sweepRange, color: UI.gold };
      }
      return null;
    },
    /** 连招窗口开着时在主角头顶提示「接 J」 */
  updateChainHint: function () {
      var t = this.chainHint;
      if (!t) return;
      var now = this.time.now, label = '', color = UI.gold;
      var rg = this.heroRanged();
      var nm = function (key, fallback) { return rg ? rangedChainName(rg, key, fallback) : fallback; };
      if (now < this.counterUntil) { label = '接 J · ' + nm('counter', '盾反'); color = RANGED_CHAIN.counter.color; }
      else if (now < this.dodgeCounterUntil) { label = '接 J · ' + nm('roll', '突进斩'); color = RANGED_CHAIN.roll.color; }
      else if (now < this.diveCounterUntil) { label = '接 J · ' + nm('land', '落地斩'); color = RANGED_CHAIN.land.color; }
      else if (now < this.chainUntil && this.chainCount > 0) {
        label = '接 J · ' + (rg ? '连射 ' : '连斩 ') + this.chainCount + '/2';
        color = '#9fe0c0';
      }
      var show = !!label && this.running && !this.heroDead;
      if (t.visible !== show) t.setVisible(show);
      if (!show) return;
      t.setText(label).setColor(color);
      t.setPosition(this.hero.x, this.hero.y - 112);
    },
    /** 连招命中的表现：招式名 + 一圈对应色的冲击环 */
  chainFeedback: function (chain) {
      if (!chain) return;
      var h = this.hero;
      this.showFloat(h.x, h.y - 104, chain.name, chain.color, 20);
      var ring = this.add.circle(h.x, h.y - 34, 12, 0xffffff, 0.22).setDepth(11);
      var col = parseInt(chain.color.replace('#', ''), 16);
      ring.setFillStyle(col, 0.22); ring.setStrokeStyle(3, col, 0.9);
      this.tweens.add({ targets: ring, radius: 54, alpha: 0, duration: 240, onComplete: function () { ring.destroy(); } });
      sfx('crit');
    },
    // ---------- 狂怒（实时重做）----------
    /** 攒怒：clamp 到上限；满了只提示一次，不自动爆发（见 tryFury） */
  addFury: function (n, tag) {
      if (!this.running || this.heroDead || n <= 0) return 0;
      if (this.furyActive()) return 0;                 // 狂怒期间不再攒（避免自己喂自己）
      // 狂热之血：低血时攒得更快 —— 残血反打的手感支撑（血怒流的第三条腿）
      var lowBoost = this.relicFx('furyLowHp', 0);
      if (lowBoost > 0 && this.hero.hp <= this.hero.maxHp * 0.5) n *= 1 + lowBoost;
      var before = this.fury;
      this.fury = Math.min(FURY.max, this.fury + n);
      var gained = Math.round(this.fury - before);
      if (gained > 0) {
        if (this.fury >= FURY.max && !this._furyFull) {
          this._furyFull = true;
          this.showFloat(this.hero.x, this.hero.y - 118, '狂怒已满 · 按 R 爆发', '#ffd76a', 16);
          sfx('levelUp');
        }
        if (tag && gained >= 3) this.showFloat(this.hero.x + rnd(-16, 16), this.hero.y - 104, '+' + gained + ' 怒', '#ffb347', 12);
      }
      this.paintFuryMeter();
      return gained;
    },
    /** 攒连携：完美闪避 / 完美格挡各 +1，上限由遗物可抬 */
  addLink: function (n) {
      if (!this.running || this.heroDead) return 0;
      var cap = Math.max(1, LINK.max);
      var before = this.link || 0;
      this.link = Math.min(cap, before + (n || 1));
      var gained = this.link - before;
      if (gained > 0) {
        this.showFloat(this.hero.x, this.hero.y - 140, '连携 +' + gained, '#8ae8ff', 16);
        this.paintLinkMeter();
      }
      return gained;
    },
    /** 挨打即断：这是"攒着不用"的代价，也是这套系统唯一的惩罚 */
  breakLink: function () {
      if (!this.link) return 0;
      // 不屈意志：挨打只掉 1 点、不清零 —— 连携流的"安全带"。
      // 它的意义是让"攒到 5 点再一口气放"这种打法真的敢去打。
      if (this.hasPerk('unbroken')) {
        this.link -= 1;
        this.showFloat(this.hero.x, this.hero.y - 140, '连携 −1', '#ff9a5a', 15);
        this.paintLinkMeter();
        return 1;
      }
      var lost = this.link;
      this.link = 0;
      this.showFloat(this.hero.x, this.hero.y - 140, '连携中断 −' + lost, '#ff6b6b', 16);
      this.paintLinkMeter();
      return lost;
    },
  furyActive: function () { return this.furyUntil > this.time.now; },
  furyLeft: function () { return Math.max(0, this.furyUntil - this.time.now); },
    /** 按 R（或触摸「狂怒」钮）：满怒即可进入狂怒状态 */
  tryFury: function () {
      var now = this.time.now;
      if (!this.running || this.heroDead) return false;
      if (this.mapOpen || this.shopOpen || this.codexOpen || this.deathOpen || this.confirmOpen || this._viewPaused) return false;
      if (this.furyActive()) { this.showFloat(this.hero.x, this.hero.y - 84, '狂怒进行中', UI.gold, 14); return false; }
      if (this.fury < FURY.max) {
        this.showFloat(this.hero.x, this.hero.y - 84, '狂怒值未满 ' + Math.floor(this.fury) + '/' + FURY.max, UI.muted, 14);
        sfx('error');
        return false;
      }
      this.enterFury();
      return true;
    },
    /** 进入狂怒状态：清空狂怒值，换来 6 秒全面强化（唯一的入口是 tryFury —— 手动） */
  enterFury: function () {
      var now = this.time.now, h = this.hero;
      this.fury = 0;
      this._furyFull = false;
      this.furyUntil = now + FURY.duration;
      this.showCenter('狂怒爆发！', '#ffd76a');
      this.showFloat(h.x, h.y - 96, '狂怒 · 攻速 +35% 伤害 +50%', '#ffd76a', 15);
      sfx('skill');
      sfx('battleStart');
      this.cameras.main.flash(120, 255, 180, 90);
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(160, 0.008);
      var ring = this.add.circle(h.x, h.y - 30, 18, 0xffd76a, 0.3).setDepth(11);
      ring.setStrokeStyle(4, 0xffd76a, 0.95);
      this.tweens.add({ targets: ring, radius: 150, alpha: 0, duration: 380, onComplete: function () { ring.destroy(); } });
      this.spark(h.x, h.y - 30, 0xffd76a);
      this.paintFuryMeter();
      this.refreshHud();
    },
    /** 狂怒状态的逐帧表现与结束判定 */
  updateFury: function (dt) {
      var h = this.hero, now = this.time.now;
      var on = this.furyActive();
      if (on) {
        if (this._furyWasOn !== true) { this._furyWasOn = true; }
        // 金色怒焰：持续从脚边升起火星 + 身周金环
        if (Math.random() < 0.55) this.spark(h.x + rnd(-18, 18), h.y - rnd(0, 46), 0xffb347);
        if (this.furyRing) {
          this.furyRing.setVisible(true);
          this.furyRing.setPosition(h.x, h.y - 28);
          var pulse = 0.22 + 0.12 * Math.sin(now / 110);
          this.furyRing.setRadius(26 + 3 * Math.sin(now / 140));
          this.furyRing.setFillStyle(0xffd76a, pulse);
        }
      } else {
        if (this._furyWasOn === true) {
          this._furyWasOn = false;
          this.showFloat(h.x, h.y - 92, '狂怒结束', UI.muted, 14);
        }
        if (this.furyRing && this.furyRing.visible) this.furyRing.setVisible(false);
      }
      // 满怒不再自动进入（本版：去掉自动爆发，只保留手动按 R）
      this.paintFuryMeter();
    },
    /** 完美防御 / 连招 / 命中 / 击杀 / 挨打 的攒怒口 */
  furyOnHit: function (e, chain) {
      var tier = (e && e.tier) || 'normal';
      var g = FURY.gainHit[tier] || FURY.gainHit.normal;
      if (chain) g += FURY.gainChain;
      this.addFury(g, chain ? chain.name : null);
    },
  usePotion: function () {
      if (!this.running || this.heroDead) return;
      if (this.hero.potions <= 0) { this.showFloat(this.hero.x, this.hero.y - 68, '没有药水', '#ffb347', 15); sfx('error'); return; }
      this.hero.potions--;
      // 3.0 批1：药水是内核的商品，引擎喝了必须回写数量，否则下次 pushStats 又"补"回一瓶
      callBridge('consume', 'potions', 1);
      this.healHero(Math.round(this.hero.maxHp * 0.35), true, true);
      sfx('potion');
      this.refreshHud();
    },
  updateHero: function (dt) {
      var h = this.hero, k = this.keys;
      if (this.heroDead) return;

      // v2.9 P3：掉进断桥缺口 / 掉出地面 → 扣血 + 传送到缺口右侧安全段
      if (h.y > this.groundY + PIT.triggerY) { this.handlePitFall(); return; }

      var onGround = h.body.blocked.down || h.body.touching.down;

      // ===== 3.0 批9：陷阱硬直（夹击门 0.6s）=====
      // 这期间不接受任何操作，但重力照走 —— 它惩罚的是"贪刀"，不是"让你摔死"
      if (this.time.now < (this.heroStunUntil || 0)) {
        h.setVelocityX(h.body.velocity.x * 0.86);
        if (this.chargeRing) this.chargeRing.setVisible(false);
        this.isCharging = false;
        return;
      }

      // ===== 闪避（翻滚）：冲刺期间不接受其他操作 =====
      if (this.dodging) {
        this.updateDodge(dt, onGround);
        return;
      }
      if (!this.diving && Phaser.Input.Keyboard.JustDown(k.dodge)) {
        if (this.tryDodge()) return;
      }
      if (Phaser.Input.Keyboard.JustDown(k.skill)) this.useSkill();

      // ===== 跳劈：下落攻击（滞空挥砍触发），期间不接受其他操作 =====
      if (this.diving) {
        this.updateDive(onGround);
        h.setAlpha(this.invulnAlpha());
        return;
      }

      if (onGround) this.coyoteUntil = this.time.now + CHARGE.coyote;

      // 落地反馈：音效 + 扬尘
      if (onGround && this._wasAirborne) {
        this._wasAirborne = false;
        sfx('land');
        this.spark(h.x, h.y - 2, 0xb8c8d8);
        // 远程英雄没有跳劈，但「空中射击 → 落地」接得上同一套节奏：落地开踏地箭窗口
        if (this._airShotAt && this.heroRanged()) {
          this._airShotAt = 0;
          this.diveCounterUntil = this.time.now + CHAIN.diveWindow;
        }
      } else if (!onGround) {
        this._wasAirborne = true;
      }

      // ===== v2.9 P1 / 3.0.1：空中按下 = 加速下坠；站在薄板上按空格 = 穿一层 =====
      // 键位一共挪过两次，这里记清楚，后人不要再动：
      //   2.9     S / ↓        → 都举盾（两个键一个功能）
      //   3.0     S = 举盾，↓ = 穿层（为了竖塔"站着就能下一层"）
      //   3.0.1   空格 = 穿层，↓ = 举盾（玩家反馈：↓ 当穿层键不顺手）
      //          —— 空格原本只是 W 之外的第二个跳跃键，而跳还剩 W / ↑，换得出来。
      //   S  / ↓ / 触摸防御按钮        → 举盾
      //   空格 / 摇杆下推 / 触摸下推    → 穿脚下的单向平台（横厅）/ 下一层（竖塔）
      // 好处不只是竖塔：横厅里"从浮台上下去"原来得先跳一下再按 ↓，现在直接按空格就行，
      // 而且两边是**同一套逻辑**，不用写两份。
      var ti = this.touchInput;
      var dropHeld = k.drop.isDown || ti.downHeld;
      // 只认"按下的那一瞬间"（上升沿），不认"按住"——按住一路穿到底等于把 10 层楼板白做
      var dropJust = dropHeld && !this._dropHeldPrev;
      this._dropHeldPrev = dropHeld;

      if (dropJust && onGround && !this.diving && !this.dodging && !this.heroDead &&
          !this.isCharging && this.standingOnThin()) {
        this.startDropThrough();
      }
      // 穿层窗口到点 → 恢复碰撞；期间不要被别的分支提前恢复
      if (this._dropUntil && this.time.now > this._dropUntil) this._dropUntil = 0;
      // 3.0.2 · §1.2：已经落地了就不再算"这次穿层的下落距离"——
      // 否则玩家穿下来、走两步再起跳按 J，会白拿一段倍率。
      if (onGround && this._dropStartY && !this.diving) this._dropStartY = 0;

      // 加速下坠：空中按住穿层键（空格 / 摇杆下推）；竖塔里**不**开穿透，否则跳一下按住就一路穿到底
      var fastFall = !onGround && dropHeld && !this.diving && !this.dodging && !this.isCharging && !this.heroDead;
      if (fastFall) {
        h.setVelocityY(Math.min(FASTFALL.speed, Math.max(h.body.velocity.y, 0) + FASTFALL.accel * dt / 1000));
      }
      // 单向平台的穿透状态每帧统一裁决：穿层窗口内 / 加速下坠（横厅）时需要开，
      // 其余时刻必须关 —— 分成两处各改一次会打架（穿层刚结束就被 fastFall 的 else 关掉）
      var passNeeded = !!this._dropUntil || (fastFall && !this._verticalRoom);
      if (this._platformPass !== passNeeded) this.setPlatformPassThrough(passNeeded);

      // ===== 防御（举盾）：按住 S / ↓ =====
      var guardState = this.updateGuard(dt, onGround);
      var guarding = this.guarding;

      // ===== 蓄力跳输入（键盘 + 触摸）=====
      // 3.0.1：空格不再是跳跃键 —— 跳跃只剩 W / ↑（触摸是摇杆上推）。
      // 少一个键不会更难：蓄力跳本来就是"按住"，两个键来回切没有收益。
      var jumpDown = Phaser.Input.Keyboard.JustDown(k.jump) || Phaser.Input.Keyboard.JustDown(k.jump3)
        || ti.jumpPressed;
      var jumpHeld = k.jump.isDown || k.jump3.isDown || ti.jumpHeld || ti.joyJumpHeld;
      ti.jumpPressed = false;

      // 在地面（或土狼宽限内）按下 → 开始蓄力：此时不下蹲起跳，只积蓄力量
      // 举盾时不能起跳（要先收盾）—— 避免「举盾跳」这种既挡又躲的无脑操作
      if (jumpDown && !this.isCharging && !guarding && (onGround || this.time.now < this.coyoteUntil)) {
        this.isCharging = true;
        this.chargeStart = this.time.now;
        this.chargeRatio = 0;
      }

      var leftDown = k.left.isDown || k.left2.isDown || ti.left;
      var rightDown = k.right.isDown || k.right2.isDown || ti.right;
      var speed = 250;
      if (this.attacking) speed *= 0.45;
      if (guarding) speed *= GUARD.moveScale;
      if (this.furyActive()) speed *= FURY.moveMult;   // 狂怒：移动速度 +25%
      // 织网者：被网缠住时移动大减 —— 解法是**闪避**（tryDodge 里会切断），
      // 而不是硬扛着走完它
      if (this.time.now < (this.webUntil || 0)) speed *= WEB.moveScale;

      // ===== 蓄力中：放慢移动 + 视觉反馈；松开瞬间才起跳 =====
      if (this.isCharging) {
        if (jumpHeld) {
          // 持续蓄力（有上限，按住不放保持满蓄力）
          this.chargeRatio = clamp((this.time.now - this.chargeStart) / CHARGE.max, 0, 1);
          speed *= 0.5;
          if (onGround && Math.random() < 0.4) {
            this.spark(h.x + rnd(-14, 14), h.y - 2, this.chargeRatio > 0.75 ? 0xffd76a : 0x8ad8ff);
          }
        } else {
          // 松开 → 按蓄力量起跳（轻点也有小跳保底）
          var ratio = this.chargeRatio;
          var power = CHARGE.minPower + (CHARGE.maxPower - CHARGE.minPower) * ratio;
          h.setVelocityY(-power);
          this.isCharging = false;
          this.coyoteUntil = 0;
          this.spark(h.x, h.y - 4, ratio > 0.75 ? 0xffd76a : 0xa8e6ff);
          sfx('jump');
          if (ratio > 0.85 && state.settings.screenShake2D !== false) {
            this.cameras.main.shake(90, 0.004);
          }
        }
      }

      if (leftDown && !rightDown) { h.setVelocityX(-speed); h.setFlipX(true); }
      else if (rightDown && !leftDown) { h.setVelocityX(speed); h.setFlipX(false); }
      else h.setVelocityX(h.body.velocity.x * 0.72);

      // 蓄力光圈：半径与亮度随蓄力增长，满蓄力转金
      if (this.chargeRing) {
        if (this.isCharging) {
          this.chargeRing.setVisible(true);
          this.chargeRing.setPosition(h.x, h.y - 3);
          this.chargeRing.setRadius(16 + this.chargeRatio * 34);
          this.chargeRing.setFillStyle(this.chargeRatio >= 0.999 ? 0xffd76a : 0xa8e6ff,
            0.16 + this.chargeRatio * 0.34);
        } else if (this.chargeRing.visible) {
          this.chargeRing.setVisible(false);
        }
      }

      // 触摸跳按钮同步蓄力反馈（按钮或摇杆上推都会点亮）
      if (this.isTouch && this.btnJump) {
        if (this.isCharging) {
          this.btnJump.setFillStyle(this.chargeRatio >= 0.999 ? 0xffd76a : 0x8ad8ff, 0.55);
        } else if (this.touchInput && !(this.touchInput.jumpHeld || this.touchInput.joyJumpHeld)) {
          this.btnJump.setFillStyle(0x73f0b4, 0.26);
        }
      }

      if (this.attacking) { /* 攻击动画优先 */ }
      // 砸地姿势：落地后短暂定格在「下坠」帧上 —— 没有专门的落地帧，
      // 把 7 号 fall 帧当作蹲伏姿势顶一下，比落地瞬间就弹回待机有分量得多
      else if (this.time.now < (this._landingUntil || 0)) h.play('hero_fall', true);
      else if (guarding) h.play('hero_guard', true);
      else if (!onGround) h.play(h.body.velocity.y < 0 ? 'hero_jump' : 'hero_fall', true);
      else if (this.isCharging) h.play('hero_idle', true);
      else if (Math.abs(h.body.velocity.x) > 24) h.play('hero_run', true);
      else h.play('hero_idle', true);

      if (Phaser.Input.Keyboard.JustDown(k.attack)) this.tryAttack();
      if (Phaser.Input.Keyboard.JustDown(k.potion)) this.usePotion();
      if (Phaser.Input.Keyboard.JustDown(k.fury)) this.tryFury();
      this.updateChainHint();
      this.updateCrystals(dt);

      h.setAlpha(this.invulnAlpha());

      // 房间目标物（宝箱 / 祭坛）：走近即触发
      var goal = this.roomGoal;
      if (goal && !goal.done && Math.abs(h.x - goal.x) < 58 && Math.abs(h.y - goal.y) < 120) {
        this.resolveRoomGoal();
      }

      if (this.portalOpen && this.portal && Math.abs(h.x - this.portal.x) < 54 &&
        this.time.now >= (this._portalGraceUntil || 0)) this.nextFloor();

      // 记下这一帧开始时的下坠速度：踩头判定在物理碰撞回调里发生，
      // 而碰撞已经把速度归零了 —— 只能看"碰之前"的速度。
      this._prevVy = h.body.velocity.y;
    },
    /**
     * 主角 ↔ 敌人碰撞（P2 踩头弹跳）
     * ------------------------------------------------------------
     * 从上方砸到敌人头顶 → 弹起 + 重置空中攻击（跳劈 / 挥砍都可立刻再用）。
     * 判定用"碰撞前的下坠速度"（this._prevVy），因为 Arcade 分离后速度已经归零。
     * 同一只怪 400ms 内只触发一次，避免贴着敌人连续弹射。
     */
  onHeroEnemyContact: function (heroSprite, enemySprite) {
      if (!this.running || this.heroDead || this.diving) return;
      if (!TOGGLES.stomp) return;   // 回退：踩头不弹跳（2.8 手感）
      var now = this.time.now;
      if ((this._prevVy || 0) < RHYTHM.stompWindowVy) return;
      var e = null;
      for (var i = 0; i < this.enemies.length; i++) {
        var cand = this.enemies[i];
        if (cand && cand.alive && cand.sprite === enemySprite) { e = cand; break; }
      }
      if (!e) return;
      if (now < (e._stompAt || 0) + RHYTHM.stompCd) return;
      // 碰撞后英雄的中心要落在敌人头顶附近（防止从侧面擦过去也触发）。
      // 敌人 origin 是 (0.5, 1)：spr.y 是脚底，body 顶 = spr.y - def.h。
      var enemyTop = e.sprite.y - (e.def.h || 44);
      if (this.hero.y > enemyTop + 10) return;

      e._stompAt = now;
      this._stompCount = (this._stompCount || 0) + 1;
      this.hero.setVelocityY(-RHYTHM.stompBounce);
      this.attackReadyAt = now;          // 重置空中攻击
      this.diveReadyAt = now;
      this.attacking = false;
      var dmg = Math.max(1, Math.round(this.hero.attack * RHYTHM.stompDamage));
      this.damageEnemy(e, { dmg: dmg, crit: false }, false);
      this.showFloat(e.sprite.x, e.sprite.y - 80, '踩头!', '#ffd76a', 18);
      this.spark(e.sprite.x, e.sprite.y - 26, 0xffd76a);
      sfx('jump');
    },
    /** 是否在缺口上方（怪不能生成在这里） */
  isOverGap: function (x) {
      var segs = this.groundSegments;
      if (!segs || !segs.length) return false;
      for (var i = 0; i < segs.length; i++) {
        if (x >= segs[i].x0 - 8 && x <= segs[i].x1 + 8) return false;
      }
      return true;
    },
    /** 把英雄放到指定 x 的地面上（含 0.6s 无敌 + 防连触锁） */
  teleportHeroTo: function (x, opts) {
      var h = this.hero, now = this.time.now;
      opts = opts || {};
      // 3.0 批6：竖塔的"地面"不是 groundY 那一条线 —— 井底在很深的地方，
      // 掉出底部时把人送到井底等于让他从头再走一遍塔。所以纵向落点可由调用方指定。
      var y = (typeof opts.y === 'number') ? opts.y : (this.groundY - 80);
      h.body.reset(x, y);
      h.setVelocity(0, 0);
      this.invulnUntil = Math.max(this.invulnUntil || 0, now + (opts.invuln != null ? opts.invuln : PIT.invuln));
      this._pitLockUntil = now + (opts.lock != null ? opts.lock : PIT.lock);
      this._platformPass = false;
      this.diving = false;
      this.dodging = false;
      this.attacking = false;
      this.isCharging = false;
      if (this.chargeRing) this.chargeRing.setVisible(false);
      if (this.diveFx) this.diveFx.setVisible(false);
    },
    /**
     * 掉出地面：扣最大生命百分比（单次不致死）+ 传送回缺口右侧
     * P4 的塌陷回廊会接管这条路径（它有自己的"前沿 + 1"与"等崩解不扣血"）。
     */
  handlePitFall: function () {
      var now = this.time.now;
      if (now < (this._pitLockUntil || 0)) return;
      if (this.collapse && typeof this.collapse.onPitFall === 'function') {
        this.collapse.onPitFall();
        return;
      }
      var h = this.hero;
      var pct = PIT.dmgPct[this.difficulty] || PIT.dmgPct.normal;
      var dmg = Math.max(1, Math.round(h.maxHp * pct));
      h.hp = Math.max(1, h.hp - dmg);           // 单次不致死
      this._hurtAt = now;                        // 同时打断魂晶读条
      this.showFloat(h.x, h.y - 60, '坠落 -' + dmg + '（' + Math.round(pct * 100) + '%）', '#ff8a7a', 18);
      if (this._verticalRoom) {
        // 3.0 批6 · §2.9 第 8 项：竖塔的"掉出去"是纵向的 —— 送回**最近的楼板**，
        // 而不是送回井底（井底可能在几百像素之外，等于白走一遍塔）。
        var yDeck = this.nearestTowerDeckY(h.y);
        this.teleportHeroTo(clamp(h.x, 80, this.levelWidth - 80), { y: yDeck - 60 });
      } else {
        this.teleportHeroTo(this.pitRespawnX(h.x));
      }
      this.cameras.main.flash(140, 120, 30, 40);
      sfx('land');
      this.refreshHud();
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.玩家 = {
    CHARGE: CHARGE,
    DIVE: DIVE,
    STRENGTH_POTION: STRENGTH_POTION,
    DODGE: DODGE,
    STAMINA: STAMINA,
    SKILL: SKILL,
    RANGED_ATTACK: RANGED_ATTACK,
    GUARD: GUARD,
    CHAIN: CHAIN,
    RANGED_CHAIN: RANGED_CHAIN,
    FURY: FURY,
    LINK: LINK,
    FASTFALL: FASTFALL,
    SCHOOL_COLOR: SCHOOL_COLOR,
    SCHOOL_LABEL: SCHOOL_LABEL,
    rangedChainName: rangedChainName,
    方法集: 方法集
  };
  for (var __k in P["玩家"]) {
    if (Object.prototype.hasOwnProperty.call(P["玩家"], __k)) P._符号表[__k] = P["玩家"][__k];
  }
  P._模块.push("玩家");
  P._接线.push(function (表) {
    CELL = 表.CELL;
    ENV = 表.ENV;
    PIT = 表.PIT;
    RHYTHM = 表.RHYTHM;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    UI = 表.UI;
    WEB = 表.WEB;
    _rectA = 表._rectA;
    _rectB = 表._rectB;
    callBridge = 表.callBridge;
    clamp = 表.clamp;
    hasBridge = 表.hasBridge;
    hexOf = 表.hexOf;
    rnd = 表.rnd;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
