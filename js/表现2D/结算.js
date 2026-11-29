// 模块：表现2D/结算   职责：伤害 / 暴击 / 闪避 / 荆棘 / 吸血 / 连击 / 斩杀 / 护盾 / 弹丸命中
// 依赖：引擎壳     暴露：深渊.表现2D.结算
// 事件：订阅 攻击判定 — 发布 伤害结算

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CHAIN, CORE, DODGE, FURY, GUARD, HOST,
      LINK, RHYTHM, SKILL, UI, callBridge, fmt,
      rnd, sfx, state;
  P._外部["结算"] = ["CHAIN","CORE","DODGE","FURY","GUARD","HOST","LINK","RHYTHM","SKILL","UI","callBridge","fmt","rnd","sfx","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CHAIN = 表.CHAIN;
    CORE = 表.CORE;
    DODGE = 表.DODGE;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    HOST = 表.HOST;
    LINK = 表.LINK;
    RHYTHM = 表.RHYTHM;
    SKILL = 表.SKILL;
    UI = 表.UI;
    callBridge = 表.callBridge;
    fmt = 表.fmt;
    rnd = 表.rnd;
    sfx = 表.sfx;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

var WEB = {
    duration: 5200,     // 缠身时长
    moveScale: 0.45,    // 被缠住时的移动速度倍率
    cd: 2600,           // 同一只织网者的两次吐网间隔
    speed: 260,         // 网弹飞行速度
    radius: 560         // 吐网的最远距离
  };

var SHIELD_TURN = 700;

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /** 立刻获得护盾（叠加在生命条之上） */
  addShield: function (n, tag) {
      var h = this.hero;
      // 遗物：护盾共鸣 —— 任何来源获得的护盾都额外 +N（药水 / 技能 / 格挡 / 魂晶一并生效）
      var gain = n + (n > 0 ? this.relicFx('shieldGain', 0) : 0);
      h.shield += gain;
      // 3.0 批1 · A4（反向）：引擎加的盾也要让内核记账。
      // 战士开局「坚韧之盾」+3 / 魂晶回盾 / 完美格挡回盾都是引擎单方面加的，
      // 内核不知道 → 下一次 pushStats 就把它们抹掉，玩家会看到盾凭空消失。
      callBridge('gain', 'shield', gain);
      // 3.0.2 · §1.9：护盾获得进字幕（战士开局 / 完美格挡 / 魂晶回盾 / 技能共用这一个出口）
      if (gain > 0) this.pushGainFeed([{ text: '+' + Math.round(gain) + ' 护盾', color: '#5fd0e0' }]);
      this.showFloat(h.x, h.y - 80, '+' + gain + ' 护盾', UI.accent, 16);
      this.spark(h.x, h.y - 26, 0x5fd0e0);
      if (tag) this.showFloat(h.x, h.y - 102, tag, '#9fe0c0', 13);
      this.refreshHud();
    },
    /** 攻击强化（「下一次攻击 +N」的实时等价物） */
  grantPower: function (mult, tag, dur, vampire) {
      var now = this.time.now;
      this.skillPowerUntil = Math.max(this.skillPowerUntil || 0, now + (dur || SKILL.power));
      this.skillPowerMult = Math.max(this.skillPowerMult || 1, mult || 1);
      if (vampire) this.skillVampire = Math.max(this.skillVampire || 0, vampire);
      if (tag) this.showFloat(this.hero.x, this.hero.y - 108, tag, '#c79aff', 13);
    },
  resolveMeleeHit: function (chain) {
      var dir = this.hero.flipX ? -1 : 1;
      var span = chain ? (chain.range || 1) : 1;
      // 觅隙（2.9.2 F7 · 近战）：判定宽 +6px，刀光自动朝最近的敌人偏 12°
      var wExtra = this.relicFx('swingWidth', 0);
      var aimDeg = this.relicFx('swingAim', 0);
      var hx = this.hero.x + dir * 40 * span;
      var hy = this.hero.y - 36;
      if (aimDeg > 0) {
        // 轴对齐矩形不能旋转，所以"偏 12°"落在判定的**纵向落点**上：
        // 只朝面向那一侧 170px 内最近的敌人偏，偏移量 = tan(12°) × 水平距离，且不超过半高。
        var near = null, nd = 1e9, h0 = this.hero;
        this.enemies.forEach(function (e) {
          if (!e.alive || !e.sprite) return;
          var dx2 = (e.sprite.x - h0.x) * dir;
          if (dx2 < 8 || dx2 > 170) return;
          var d2 = Math.abs(dx2) + Math.abs(e.sprite.y - h0.y) * 0.5;
          if (d2 < nd) { nd = d2; near = e; }
        });
        if (near) {
          var maxOff = Math.min(36, Math.tan(Phaser.Math.DegToRad(aimDeg)) *
            Math.abs(near.sprite.x - this.hero.x));
          hy += Phaser.Math.Clamp((near.sprite.y - 24) - hy, -maxOff, maxOff);
        }
      }
      var rect = new Phaser.Geom.Rectangle(
        hx - (44 + wExtra / 2) * span, hy - 36, (88 + wExtra) * span, 72);
      var self = this;
      this.enemies.forEach(function (e, idx) {
        if (!e.alive || self.attackHits[idx]) return;
        if (Phaser.Geom.Intersects.RectangleToRectangle(rect, e.sprite.getBounds())) {
          self.attackHits[idx] = true;
          self.damageEnemy(e, self.rollPlayerDamage(chain ? chain.mult : 1, chain && chain.forceCrit, chain && chain.name), false);
          if (chain && chain.name === '盾反') {
            var kd = (e.sprite.x >= self.hero.x) ? 1 : -1;
            e.sprite.setVelocity(kd * 320, -180);
          }
        }
      });

      // 裂阵（2.9.2 F7 · 近战）：横扫额外把「判定外最近的一个」也扫进去。
      // 不加默认命中上限 —— 横扫本来就能扫一片，"多一个目标"应该做成纯增量，
      // 而不是先把默认值砍下来再卖回来。
      if (chain && chain.name === '横扫' && Math.round(this.relicFx('sweepExtra', 0)) > 0) {
        var best = null, bd = 1e9;
        this.enemies.forEach(function (e, idx) {
          if (!e.alive || self.attackHits[idx] || !e.sprite) return;
          var d = Math.abs(e.sprite.x - self.hero.x) + Math.abs(e.sprite.y - self.hero.y) * 0.5;
          if (d < bd && d < 180) { bd = d; best = { e: e, idx: idx }; }
        });
        if (best) {
          self.attackHits[best.idx] = true;
          self.damageEnemy(best.e, self.rollPlayerDamage(chain.mult * 0.8, false, '裂阵'), false);
          self.showFloat(best.e.sprite.x, best.e.sprite.y - 62, '裂阵', '#ffd76a', 14);
        }
      }
    },
    /**
     * 玩家伤害结算的唯一出口（普攻 / 连招 / 跳劈 / 技能都走这里）
     * @param {object} [opts] noLink: true = 这一下不吃连携（技能每段、跳劈溅射这类
     *                        "同一次挥击的附属段"，否则一次跳劈会连吃两点）
     *                        move: 招式类型（'dive' = 跳劈），给连携加招式专属效果
     */
  rollPlayerDamage: function (mult, forceCrit, chainName, opts) {
      var now = this.time.now;
      var sharp = now < this.perfectUntil;              // 完美闪避强化：锐利
      var power = now < (this.skillPowerUntil || 0) ? (this.skillPowerMult || 1) : 1;   // 英雄技能强化
      var pass = this.heroPassiveDamage();              // 英雄被动（首击 / 概率 / 低血）
      var env = this.envPlayerDamageMult();             // 环境：虚弱之雾 / 能量涌动
      var critEnv = this.envPlayerCrit();               // 环境：幸运 / 暴击共振
      var fury = this.furyActive() ? FURY.dmgMult : 1;  // 狂怒状态：伤害 ×1.5
      var base = this.hero.attack * env * fury * rnd(0.85, 1.15) * (mult || 1)
        * (sharp ? DODGE.sharpMult : 1) * power + pass.flat;
      // 3.0 批2 · B2：力量药水 —— 本房间攻击 ×1.25（进战斗房时自动喝一瓶，见 buildLevel）
      if (this._roomStrength && this._roomStrength !== 1) base *= this._roomStrength;
      if (this.hero.combo > 0 && this.comboCount > 0) {
        // 环境：连击风暴 —— 连击加成本身也被放大
        var comboRate = this.hero.combo + (this.hasEnv('连击风暴') ? this.envValue('comboBonus') * 100 : 0);
        base *= (1 + Math.min(this.comboCount, 8) * (comboRate / 100));
      }
      // 遗物：造成伤害的系数（表见 RELIC_FX）
      var relicDmg = 1 + this.relicFx('dmgMult', 0);
      // 破釜沉舟（血怒流核心）：伤害随**已损失的生命比例**连续上升。
      // 原来是"半血以下 +25%"的开关 —— 开关只让玩家"等到半血"，
      // 而曲线让玩家主动去够：再挨一下就能多打 7%，这个"要不要冒险"才是流派的玩法。
      var perMiss = this.relicFx('dmgPerMissingHp', 0);
      if (perMiss > 0 && this.hero.maxHp > 0) {
        var missRatio = Math.max(0, 1 - this.hero.hp / this.hero.maxHp);
        if (missRatio > 0) relicDmg *= 1 + Math.min(0.80, missRatio * perMiss * 10);
      }
      if (this.hasPerk('berserkLowHp') && this.hero.hp <= this.hero.maxHp * 0.5) {
        relicDmg *= 1 + this.relicFx('dmgLowHp', 0.25);
      }
      if (relicDmg !== 1) base *= relicDmg;

      // 连携：把点数烧在这一击上。
      // 这是整套系统**唯一**的消费点 —— 于是"这点数是留给盾反，还是现在就砍掉"
      // 这个决定，完全由玩家自己的出招时机做出来，不需要额外的按键。
      var linked = false;
      // _swingLinkDone 守卫：一次挥击只烧一点。
      // 近战 / 跳劈的命中都是"遍历敌人逐个结算"，没这个守卫的话
      // 一刀扫中 3 只怪就会把 3 点连携一口气吃光。
      if (!(opts && opts.noLink) && !this._swingLinkDone && this.link > 0 && this.running && !this.heroDead) {
        this._swingLinkDone = true;
        this.link--;
        linked = true;
        // 重击：跳劈吃连携时倍率再抬一截 —— 给"跳劈流"一个专属的连携用法
        var lkMult = LINK.dmgMult +
          ((opts && opts.move === 'dive') ? this.relicFx('diveLinkMult', 0) : 0);
        base *= lkMult;
        // 跳劈的连携不只加伤害，连落地冲击波一起放大 ——
        // 让"用它清一群"和"留着打单体盾反"变成两个真的不同的选择
        if (opts && opts.move === 'dive') this._diveLinked = true;
        this.showFloat(this.hero.x + rnd(-14, 14), this.hero.y - 118, '回响!', '#8ae8ff', 17);
        this.spark(this.hero.x, this.hero.y - 30, 0x8ae8ff);
        sfx('perfect');
        this.paintLinkMeter();
      }

      var crit = sharp || forceCrit || pass.forceCrit ||
        Math.random() < (this.hero.critRate / 100 + critEnv.rate);
      if (crit) base *= (this.hero.critDamage / 100) * critEnv.dmg;
      return { dmg: Math.max(1, Math.round(base)), crit: crit, chain: chainName || null, link: linked };
    },
    /**
     * 铁壁兵：这一下是不是砸在它的盾面上？
     * 用"敌人朝向 + 玩家站位"判定，并且**从上方来的攻击不算正面** ——
     * 跳劈正是设计好的解法，不能让盾把它也一并挡了（否则这只怪只剩"绕后"一条路）。
     */
  isFrontalHit: function (e) {
      var spr = e.sprite, h = this.hero;
      if (!spr || !h) return false;
      // ⚠️ 朝向必须读 e.faceDir，**不能读 sprite.flipX**：
      //    flipX 在受击硬直（spr.setFlipX(velocity.x < 0)）与冲锋期间会被**速度方向**覆写，
      //    挨了一下被打飞之后，它的"盾面"就跟着飞的方向翻过去了 —— 判定会整个错乱。
      //    faceDir 由 AI 单独维护，并带转身延迟（见 SHIELD_TURN）。
      var facing = e.faceDir || (spr.flipX ? -1 : 1);
      var playerSide = (h.x >= spr.x) ? 1 : -1;    // 玩家在它的哪一边
      if (facing !== playerSide) return false;     // 背后 → 不算正面
      if (h.y < spr.y - 34) return false;          // 明显高于它 = 跳劈 / 空中攻击，从上方压下来
      return true;
    },
    /**
     * 前摇后段霸体（P2）
     * 简单难度 / 前 3 层不启用 —— 新手区保留"怪被压着打"的沙包感。
     */
  armorActive: function (e, now) {
      if (!e || e.state !== 'windup' || !e.windupDur) return false;
      if (this.difficulty === 'easy' || this.floor < RHYTHM.armorMinFloor) return false;
      var start = e.windupStart || 0;
      if (!start) return false;
      return (now - start) >= e.windupDur * (1 - RHYTHM.armorRatio);
    },
  damageEnemy: function (e, roll, fromThorn) {
      if (!e.alive) return;
      var dmg = roll.dmg;

      // 守点房：打中它就把仇恨拉过来 1.5s（§3.4）—— 这是"站在核心前面把怪拉住"的根据。
      // 放在最前面：连被盾牌格挡的那一下也算"你惹到它了"，否则铁壁兵会永远无视玩家。
      if (this.holdZone && this.holdZone.coreAlive && !fromThorn) {
        e._aggroHeroUntil = this.time.now + 1500;
      }

      // ===== 机制型敌人（B 项）=====
      // ① 铁壁兵：正面免疫 —— 站桩平砍打不动它，必须跳劈（从上方）或绕到背后。
      //    它针对的是"无脑按 J"这条最省事的路径，所以反馈必须**立刻且明确**：
      //    飘「盾牌格挡」+ 金属音 + 把玩家推开，而不是默默把伤害吞掉。
      if (e.def.shieldFront && !fromThorn && this.isFrontalHit(e)) {
        this.showFloat(e.sprite.x, e.sprite.y - 76, '盾牌格挡', '#9fd8ff', 17);
        this.spark(e.sprite.x, e.sprite.y - 32, 0x9fd8ff);
        if (!e._blockSfxAt || this.time.now - e._blockSfxAt > 300) {
          e._blockSfxAt = this.time.now;
          sfx('parry');
        }
        // 反弹：给玩家一点后退力，让"这条路走不通"变成身体能感觉到的反馈
        var kb = (this.hero.x >= e.sprite.x) ? 1 : -1;
        this.hero.setVelocityX(kb * 220);
        this.showFloat(this.hero.x, this.hero.y - 104, '绕后或用跳劈', '#8a9aa8', 13);
        return;
      }

      // ② 献祭者给的护盾：优先吸收（与玩家护盾同一套语义，读起来不用重新学）
      if (e.shield > 0) {
        var abs = Math.min(e.shield, dmg);
        e.shield -= abs;
        dmg -= abs;
        this.showFloat(e.sprite.x, e.sprite.y - 92, '护盾 -' + Math.round(abs), '#5fd0e0', 14);
        this.spark(e.sprite.x, e.sprite.y - 30, 0x5fd0e0);
        this.refreshEnemyShieldRing(e);
        if (dmg <= 0) {
          e.hurtUntil = Math.max(e.hurtUntil || 0, this.time.now + 80);
          return;   // 这一下全被护盾吃掉
        }
      }

      // 环境：闪避领域（敌人有几率闪开，只有直接命中会闪，反伤/环境伤害不闪）
      if (!fromThorn && this.envEnemyDodge() > 0 && Math.random() < this.envEnemyDodge()) {
        this.showFloat(e.sprite.x, e.sprite.y - 74, '闪开', '#b8a8ff', 16);
        return;
      }

      // 狂怒状态：伤害加成已经算进 rollPlayerDamage，这里只做"怒焰灼烧"的表现
      if (this.furyActive() && Math.random() < 0.5) {
        this.spark(e.sprite.x + rnd(-12, 12), e.sprite.y - rnd(10, 40), 0xffb347);
      }

      // 斩杀：线上限 25%，遗物可以抬（处决者 +10%，猎杀标记直接设成 50%）
      var exeLine = this.relicFx('executeSet', 0) > 0
        ? this.relicFx('executeSet', 0)
        : (0.25 + this.relicFx('executeBonus', 0));
      if (!fromThorn && this.hero.execute > 0 && (e.hp / e.maxHp) <= exeLine && Math.random() < (this.hero.execute / 100)) {
        dmg = Math.max(dmg, Math.ceil(e.hp));
        this.showFloat(e.sprite.x, e.sprite.y - 74, '斩杀!', '#ff5555', 24);
        sfx('execute');
        // 处决者：斩杀成功回连携 —— 把"收割残血"接进连携循环，
        // 于是"先攒点、再收割"成为一条能自己滚起来的打法
        var exLink = Math.round(this.relicFx('executeLink', 0));
        if (exLink > 0) this.addLink(exLink);
      }

      this._roomFirstHit = true;   // 被动：首击类技能（刺客 / 暗影）只在本房间的第一次命中生效
      e.hp -= dmg;
      // ===== P2：前摇后段霸体 =====
      // 霸体不等于免疫：伤害照吃，但**不进硬直、不被击退、不打断起手**。
      // 于是「看到起手 → 必须闪」这条反馈才真正成立。
      var armored = this.armorActive(e, this.time.now);
      if (!armored) {
        // 用 max 而不是直接赋值：普通命中硬直只有 150ms，而「被砸进地里」是 1300ms ——
        // 直接覆盖会把长硬直砍短，怪就一边压扁着一边站起来乱跑了
        e.hurtUntil = Math.max(e.hurtUntil || 0, this.time.now + 150);
      }
      // 破釜沉舟的吸血
      if (this.skillVampire && this.time.now < (this.skillPowerUntil || 0)) {
        this.healHero(Math.max(1, Math.round(dmg * this.skillVampire)), false);
      }
      // 陷在地里的怪不该被打飞：它已经钉在土里了
      if (!armored && !e.buried) {
        var dir = (e.sprite.x >= this.hero.x) ? 1 : -1;
        e.sprite.setVelocity(dir * 180, -130);
      }
      if (armored) {
        if (!e._armorFloatAt || this.time.now - e._armorFloatAt > 600) {
          e._armorFloatAt = this.time.now;
          this.showFloat(e.sprite.x, e.sprite.y - 84, '霸体', '#9fd8ff', 14);
        }
      } else {
        e.sprite.play(this.mobAnimKey(e, 'hurt'), true);
      }

      this.showFloat(e.sprite.x, e.sprite.y - 56, '-' + fmt(dmg), roll.crit ? '#ffd700' : '#ffffff', roll.crit ? 23 : 17);
      this.spark(e.sprite.x, e.sprite.y - 30, roll.crit ? 0xffd700 : 0xff8a7a);
      if (roll.crit && state.settings.screenShake2D !== false) this.cameras.main.shake(90, 0.006);

      var vampLv = this.hero.vampire + this.relicFx('vampireExtra', 0);   // 遗物：血之饥渴
      // 血之饥渴：生命 ≤50% 时吸血翻倍 —— 与破釜沉舟同向，凑成"越残越能打"的一整套
      if (vampLv > 0 && this.relicFx('vampLowHpMult', 0) > 0 &&
          this.hero.hp <= this.hero.maxHp * 0.5) vampLv *= 2;
      if (vampLv > 0) {
        this.healHero(Math.max(1, Math.round(dmg * Math.min(0.5, vampLv * 0.05))), false);
        sfx('vampire');
      }

      this.comboCount++;
      this.comboTimer = 900;
      if (this.comboCount >= 3) {
        this.comboText.setText(this.comboCount + ' 连击').setAlpha(1);
        if (this.comboCount % 3 === 0) sfx('combo');
      }

      // 敌人自带荆棘反伤
      if (e.def.thorn && !fromThorn) { sfx('thorn'); this.damageHero(e.def.thorn, e, true); }

      // 狂怒：命中攒怒（按层级，连招命中额外加成）
      if (!fromThorn) this.furyOnHit(e, roll.chain ? { name: roll.chain } : null);

      // ===== 环境 / 诅咒：挂在「我打中敌人」这个动作上的效果 =====
      if (!fromThorn) {
        // 吸血诅咒：所有单位攻击时回血 → 我也回
        if (this.hasEnv('吸血诅咒')) {
          this.healHero(Math.max(1, Math.round(this.hero.maxHp * this.envValue('lifesteal'))), false);
        }
        // 荆棘之地：每次攻击时受到反弹（无视护盾）
        if (this.hasEnv('荆棘之地')) {
          var rb = Math.max(1, Math.round(this.hero.hp * this.envValue('rebound')));
          this.hero.hp = Math.max(1, this.hero.hp - rb);
          this.showFloat(this.hero.x, this.hero.y - 78, '荆棘 -' + rb, '#c8ff9a', 14);
        }
        // 吸血反噬：每次攻击后自身损失 1 点生命（无视护盾）
        if (this.hasCurse('吸血反噬')) {
          this.hero.hp = Math.max(1, this.hero.hp - 1);
          this.showFloat(this.hero.x, this.hero.y - 92, '反噬 -1', UI.danger, 13);
        }
        this.refreshHud();
        if (this.hero.hp <= 0) { this.heroDie(); return; }
      }

      if (e.hp <= 0) this.killEnemy(e);
      else sfx(roll.crit ? 'crit' : 'block');
    },
    /** 敌人脱离关卡：静默移除（不给金币），只保证房间能正常清空 */
  dropEnemy: function (e) {
      e.alive = false;
      e.hp = 0;
      if (e.throwFx) { e.throwFx.destroy(); e.throwFx = null; }
      if (e.sprite) { e.sprite.setVelocity(0, 0); e.sprite.destroy(); }
      if (e.meter) { this.destroyMeter(e.meter); e.meter = null; }
      if (e.nameLbl) e.nameLbl.destroy();
      if (e.atkLbl) e.atkLbl.destroy();
      if (e.shieldRing) { e.shieldRing.destroy(); e.shieldRing = null; }   // 献祭者的护盾环
      if (this.boss === e) {
        this.boss = null;
        this.setMeterVisible(this.bossMeter, false);
        this.bossName.setVisible(false);
        this.bossText.setVisible(false);
      }
      this.showFloat(this.hero.x, this.hero.y - 84, '敌人脱离战斗', UI.muted, 13);
      this.refreshHud();
      this.checkFloorClear();
    },
  killEnemy: function (e) {
      e.alive = false;
      e.hp = 0;
      // 被砸进地里时是压扁着的，死亡动画得先把缩放还原 —— 不然尸体会是扁的
      if (e.buried) {
        e.buried = false;
        if (e._buryBaseScaleY != null && e.sprite && e.sprite.active) {
          e.sprite.setScale(e.sprite.scaleX, e._buryBaseScaleY);
        }
      }
      e.sprite.setVelocity(0, -170);
      e.sprite.play(this.mobAnimKey(e, 'dead'), true);
      e.sprite.body.checkCollision.none = true;
      this.tweens.add({
        targets: e.sprite, alpha: 0, y: e.sprite.y + 12, duration: 620, delay: 140,
        onComplete: function () { e.sprite.setVisible(false); }
      });
      this.spark(e.sprite.x, e.sprite.y - 30, 0xffd76a);
      this.setMeterVisible(e.meter, false);
      if (e.nameLbl) e.nameLbl.setVisible(false);
      if (e.atkLbl) e.atkLbl.setVisible(false);
      if (e.shieldRing) { e.shieldRing.destroy(); e.shieldRing = null; }   // 献祭者的护盾环

      var gain = e.tier === 'boss' ? 12 : (e.tier === 'elite' ? 5 : 2);
      gain = Math.max(1, Math.round(gain * (1 + this.relicFx('goldGain', 0))));   // 遗物：金币获取
      if (this.hasCurse('贪婪')) gain = Math.max(1, Math.round(gain * 0.5));   // 诅咒：贪婪
      this.points += gain;
      // 3.0.2 · §1.9：击杀金币也要进右上角字幕（这是引擎侧最高频的来源）
      this.pushGainFeed([{ text: '+' + gain + ' 金币' + (e.tier === 'boss' ? '（层主）' : (e.tier === 'elite' ? '（精英）' : '')), color: '#ffd76a' }]);
      this.kills = (this.kills || 0) + 1;
      this.showFloat(e.sprite.x, e.sprite.y - 84, '+' + gain, '#73f0b4', 16);
      sfx(e.tier === 'boss' ? 'victory' : 'coin');

      // 环境：死亡回响 —— 敌人死亡时扣玩家最大生命的百分比（无视护盾）
      if (this.hasEnv('死亡回响') && !this.heroDead) {
        var de = Math.max(1, Math.round(this.hero.maxHp * this.envValue('deathDamage')));
        this.hero.hp = Math.max(1, this.hero.hp - de);
        this.showFloat(this.hero.x, this.hero.y - 76, '死亡回响 -' + de, '#b8a8ff', 15);
      }
      // 狂怒：击杀攒怒
      this.addFury(FURY.gainKill);
      // 遗物：击杀回复（汲魂者一类）
      var healKill = this.relicFx('healKill', 0);
      // 汲魂者：残血时回得更多 —— 低血不再只是等死，而是"再杀一个就能撑住"
      if (healKill > 0 && this.relicFx('healKillLowHp', 0) > 0 &&
          this.hero.hp <= this.hero.maxHp * 0.5) healKill += this.relicFx('healKillLowHp', 0);
      if (healKill > 0 && !this.heroDead) this.healHero(healKill, true);

      if (this.boss === e) {
        this.boss = null;
        this.setMeterVisible(this.bossMeter, false);
        this.bossName.setVisible(false);
        this.bossText.setVisible(false);
      }
      this.applyKillPassive();
      this.refreshHud();
      this.checkFloorClear();
    },
    /** 落地斩的小范围冲击（只补一次范围伤害） */
  chainSplash: function (chain) {
      if (!chain || !chain.splash) return;
      var h = this.hero, self = this;
      var radius = CHAIN.diveSplashR;
      var ring = this.add.circle(h.x, h.y - 8, 16, 0xff9a5a, 0.24).setDepth(11);
      ring.setStrokeStyle(3, 0xff9a5a, 0.9);
      this.tweens.add({ targets: ring, radius: radius, alpha: 0, duration: 260, onComplete: function () { ring.destroy(); } });
      this.enemies.forEach(function (e, idx) {
        if (!e.alive || (self.attackHits && self.attackHits[idx])) return;
        if (Math.abs(e.sprite.x - h.x) > radius || Math.abs(e.sprite.y - h.y) > radius * 0.9) return;
        if (self.attackHits) self.attackHits[idx] = true;
        self.damageEnemy(e, self.rollPlayerDamage(CHAIN.diveMult * CHAIN.diveSplash, false, null, { noLink: true }), false);
      });
    },
  damageHero: function (dmg, source, ignoreInvuln, fromX) {
      if (this.heroDead || !this.running) return false;
      if (HOST.godMode) return 'immune';   // 作弊面板 / 开发者命令的「无敌」
      var now = this.time.now;
      if (!ignoreInvuln && now < this.invulnUntil) {
        // 无敌帧挡下攻击：闪避起手 150ms 内的即是「完美闪避」
        if (this.dodging && now - this.dodgeStartAt <= DODGE.perfect) this.onPerfectDodge();
        return 'immune';
      }

      // 环境 / 诅咒对「承受伤害」的修正（厄运 ×、易伤 +2、荆棘诅咒 +1）
      if (!ignoreInvuln) {
        dmg = dmg * this.damageTakenMult() + this.damageTakenFlat();
        // 狂怒状态：狂暴而不设防 —— 受到的伤害 +15%
        if (this.furyActive()) dmg *= FURY.takenMult;
        // 遗物：承受伤害的系数（贪婪之心 +10% 这类，用乘法叠在诅咒 / 环境之后）
        dmg *= (1 + this.relicFx('takenMult', 0));
        // 敌人的暴击（幸运 / 暴击共振）
        if (source && source.sprite) {
          var ec = this.envEnemyCrit();
          if (ec > 1) {
            dmg *= ec;
            this.showFloat(source.sprite.x, source.sprite.y - 96, '环境暴击', '#b8a8ff', 14);
          }
        }
      }

      // 防御（举盾）：正面减伤、背后不减伤；刚举起来的窗口内挡下 = 完美格挡
      var blockedFront = false;
      if (!ignoreInvuln && this.guarding && now >= this.guardStartAt + GUARD.raise) {
        var ax = (fromX !== undefined && fromX !== null) ? fromX
          : (source && source.sprite ? source.sprite.x : null);
        var facing = this.hero.flipX ? -1 : 1;
        var frontal = (ax === null) ? true : ((ax - this.hero.x) * facing >= -14);
        if (frontal) {
          var g = this.updateGuard(16.7, true);
          if (g === -1) return this.onPerfectBlock(source);
          dmg = Math.max(1, dmg * GUARD.front);
          blockedFront = true;
        } else {
          this.showFloat(this.hero.x, this.hero.y - 88, '背后!', '#ff9a5a', 15);
        }
      }

      // 闪避
      if (!ignoreInvuln && this.hero.dodge > 0 && Math.random() < (this.hero.dodge / 100)) {
        this.showFloat(this.hero.x, this.hero.y - 62, '闪避', '#8ab8ff', 18);
        sfx('dodge');
        this.invulnUntil = now + 280;
        this.onDodgeSuccess();
        return 'dodged';
      }

      // 护盾壁垒：4 秒内受到的伤害减半
      if (this.guardUntil && now < this.guardUntil) dmg = Math.max(1, dmg * 0.5);
      // v2.9 P1：受击会打断魂晶读条（读条的风险窗口就来自这里）
      this._hurtAt = now;
      var remain = Math.round(dmg);
      if (this.hero.shield > 0) {
        var use = Math.min(this.hero.shield, remain);
        this.hero.shield -= use;
        // 3.0 批1 · A4：护盾是「引擎会消耗、内核不知道」的资源，必须实时回写。
        // 不回写的后果：下一次 pushStats（拿遗物 / 买商品 / 祭坛）把盾补回内核旧值，
        // 玩家会觉得"盾被打光了，捡件遗物又满了"。
        callBridge('consume', 'shield', use);
        remain -= use;
        this.showFloat(this.hero.x, this.hero.y - 80, '-' + fmt(use), '#5fd0e0', 16);
        sfx('shield');
      }
      if (remain > 0) {
        var hpBefore = this.hero.hp;
        this.hero.hp -= remain;
        // 遗物：不朽图腾 —— 致命伤保留 1 血，每层一次（与经典内核的 hasTotem 同语义）
        if (this.hero.hp <= 0 && this.hasPerk('totem') && !this._totemUsedFloor) {
          this.hero.hp = 1;
          this._totemUsedFloor = true;
          this.showFloat(this.hero.x, this.hero.y - 116, '不朽图腾 · 保留 1 血', '#ffd76a', 18);
          sfx('levelUp');
        }
        // 3.0 批1：扣血回写内核 —— 只报**实际损失**（图腾把血留住时就不能按 remain 扣）
        callBridge('consume', 'hp', Math.max(0, Math.round(hpBefore - this.hero.hp)));
        this.showFloat(this.hero.x, this.hero.y - 62, '-' + fmt(remain), '#ff6b6b', 18);
        // 挡下来的这一下不该把角色打得后仰 —— 盾还举着，人站着
        if (!blockedFront && !this.furyActive()) {
          this.hero.play('hero_hurt', true);
          this.hero.setTint(0xff8080);
          var self = this;
          this.time.delayedCall(140, function () { if (!self.heroDead) self.hero.clearTint(); });
        } else {
          this.spark(this.hero.x + (this.hero.flipX ? -22 : 22), this.hero.y - 34, blockedFront ? 0xffd76a : 0xffb347);
        }
      } else {
        this.showFloat(this.hero.x, this.hero.y - 80, blockedFront ? '格挡' : '护盾抵挡', blockedFront ? '#ffd76a' : '#5fd0e0', 15);
      }
      // 挡下的一下只给短促缓冲：举盾不是无敌，一直举着照样会被磨
      this.invulnUntil = now + (blockedFront ? 260 : 700);
      // 狂怒：挨打也攒怒（逆风翻盘的手感）
      if (remain > 0) this.addFury(FURY.gainHurt);
      // 连携：真掉血就全断。
      // 只认"实际掉血"（remain > 0）—— 被盾挡住 / 被护盾吃掉的那一下不断，
      // 因为"用护盾换连携"本身就是一个玩家可以做的交换，断了反而少一个选择。
      if (remain > 0) this.breakLink();
      if (state.settings.screenShake2D !== false) this.cameras.main.shake(140, 0.008);

      var thornVal = this.hero.thorn + this.relicFx('thornExtra', 0);   // 遗物：荆棘之心
      // 荆棘之心：生命 ≤50% 时反伤翻倍 —— 血怒流"故意挨打"的那一环
      if (this.relicFx('thornLowHpMult', 0) > 0 &&
          this.hero.hp <= this.hero.maxHp * 0.5) thornVal *= 2;
      if (thornVal > 0 && source) this.damageEnemy(source, { dmg: thornVal, crit: false }, true);
      if (remain > 0) sfx('hurt');

      // 环境：荆棘之地（敌人出手也要被反噬）+ 吸血诅咒（敌人回血）+ 连击风暴（敌人再补一下）
      if (source && source.alive && source.sprite) {
        if (this.hasEnv('荆棘之地')) {
          var rb = Math.max(1, Math.round(source.hp * this.envValue('rebound')));
          source.hp = Math.max(0, source.hp - rb);
          this.showFloat(source.sprite.x, source.sprite.y - 76, '荆棘反噬 -' + rb, '#c8ff9a', 14);
          if (source.hp <= 0) this.killEnemy(source);
        }
        if (this.hasEnv('吸血诅咒') && source.alive) {
          var ls = Math.max(1, Math.round(source.maxHp * this.envValue('lifesteal')));
          source.hp = Math.min(source.maxHp, source.hp + ls);
          this.showFloat(source.sprite.x, source.sprite.y - 92, '吸血 +' + ls, '#ff8ab0', 13);
        }
        if (this.hasEnv('连击风暴') && remain > 0 && Math.random() < this.envValue('comboBonus') && !this.heroDead) {
          this.showFloat(source.sprite.x, source.sprite.y - 108, '连击风暴', '#b8a8ff', 14);
          this.damageHero(Math.round(dmg * 0.6), null, false, source.sprite.x);
        }
      }

      this.refreshHud();
      if (this.hero.hp <= 0) this.heroDie();
      return remain > 0 ? 'hit' : 'shield';
    },
  healHero: function (amount, showText, isPotion) {
      if (this.heroDead) return 0;
      var m = this.healMult(isPotion);
      var before = this.hero.hp;
      this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + amount * m);
      var real = Math.round(this.hero.hp - before);
      // 3.0 批1：引擎回血同样要让内核知道（否则同一房间内任何 pushStats 都会把血压回去）
      if (real > 0) callBridge('gain', 'hp', real);
      // 3.0.2 · §1.9：生命回复进右上角字幕（吸血 / 汲魂者 / 魂晶 / 药水 / 祭坛共用这一个出口）
      if (real > 0) this.pushGainFeed([{ text: '+' + real + ' 生命', color: '#73f0b4' }]);
      if (real > 0 && showText !== false) this.showFloat(this.hero.x, this.hero.y - 68, '+' + real, '#7fd6a0', 17);
      else if (real <= 0 && m < 1 && showText !== false) this.showFloat(this.hero.x, this.hero.y - 68, '治疗被抑制', '#b8a8ff', 13);
      this.refreshHud();
      return real;
    },
  updateCombo: function (dt) {
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) { this.comboCount = 0; this.comboText.setAlpha(0); }
      }
    },
    /**
     * 投射物逐帧（敌方弹幕 / 投掷物）
     * 投掷物（长矛）自己算抛物线并朝速度方向旋转，落地或撞墙后插住，过一会儿消失。
     */
  updateProjectiles: function (dt) {
      var self = this, now = this.time.now;
      dt = dt || 16.7;
      this.projectiles = this.projectiles.filter(function (p) {
        if (!p || !p.active) return false;

        if (p._grounded) {
          if (now > p._stickUntil) { self.spark(p.x, p.y, 0xd8d8e8); p.destroy(); return false; }
          return true;                       // 插在地上：不再判伤害，只等消失
        }

        if (p._grav) {                       // 抛物线（手动积分：弹丸不该吃满世界重力）
          p.setVelocityY(p.body.velocity.y + p._grav * dt / 1000);
          if (p._spin) p.setRotation(Math.atan2(p.body.velocity.y, p.body.velocity.x));
        }
        if (p.x < -80 || p.x > self.levelWidth + 80 || p.y > self.groundY + 800 || p.y < -400) {
          p.destroy(); return false;
        }
        // 有寿命的弹丸（蛛网）：到点自己消失，不会一直飘在场上
        if (p._lifeUntil && now > p._lifeUntil) { p.destroy(); return false; }

        // 触地 / 撞墙 → 插住（不挂碰撞体，直接查静态砖块）
        // 3.0 批7 · §2.6：竖塔的远程怪弹丸**能穿 1 层楼板**。
        //   不做的话，站在上层的射手对下层玩家是"完全无威胁"，竖塔就少了一整类压力；
        //   但也不能无限穿 —— 一只射手站顶层就能打井底，玩家连躲的地方都没有。
        //   墙（左右边界）与井底地面**永远不穿**：边界是边界。
        var hit = self.projectileHitAt(p.x, p.y);
        var pierceOpen = !(p._deckPassUntil && now < p._deckPassUntil);
        var onDeck = !!(hit && hit.kind === 'deck' && pierceOpen);
        var onSolid = !!(hit && hit.kind !== 'deck') ||
          p.body.blocked.left || p.body.blocked.right || p.body.blocked.down;
        if (onDeck && (p._pierceFloors || 0) > 0) {
          p._pierceFloors -= 1;
          p._deckPassUntil = now + 160;      // 这段窗口内不再判这一层（否则每帧都"撞"）
          self.flashTowerDeck(p.x, hit.y);   // 楼板闪一下 = "这一发是从上面来的"
        } else if (onDeck || onSolid) {
          p._grounded = true;
          p.setVelocity(0, 0);
          p._stickUntil = now + (p._stick || 700);
          self.spark(p.x, p.y, 0xd8d8e8);
          return true;
        }

        // 守点房：打向核心的弹丸先判核心。核心不"格挡"弹道，只按 0.3s 的结算间隔吃伤害 ——
        // 所以远程怪是真实威胁，但不会在一帧里被几只同时打成 0。
        if (p._core) {
          var Hc = self.holdZone;
          if (Hc && Hc.coreAlive && !Hc.ended &&
            Phaser.Geom.Intersects.RectangleToRectangle(p.getBounds(),
              new Phaser.Geom.Rectangle(Hc.coreX - 24, Hc.coreY - 26, 48, 52))) {
            self.damageCore(p._dmg || CORE.dmgShooter, null);
            self.spark(p.x, p.y, 0xff8a7a);
            p.destroy();
            return false;
          }
        }

        if (!self.heroDead && Phaser.Geom.Intersects.RectangleToRectangle(p.getBounds(), self.hero.getBounds())) {
          // 织网者的网：不掉血、只缠人 —— 解法是闪避（见 tryDodge）
          if (p._web) {
            self.applyWeb(p.x, p.y);
            p.destroy();
            return false;
          }
          // 传弹丸的 x 进去：举盾时才知道这一下是从正面还是背后打来的
          self.damageHero(p._dmg || 6, null, false, p.x);
          self.spark(p.x, p.y, 0xd8b0ff);
          p.destroy();
          return false;
        }
        return true;
      });
    },
    /** 被织网者的网缠住：移动大减，直到**闪避**把它撕开或时间耗尽 */
  applyWeb: function (x, y) {
      var now = this.time.now;
      var already = now < (this.webUntil || 0);
      this.webUntil = now + WEB.duration;
      this.spark(x, y, 0xa8e88a);
      this.cameras.main.flash(90, 110, 190, 100);
      if (!already) {
        // 第一次被缠住时把"解法"直接写进飘字 —— 不指望玩家去图鉴里翻
        this.showFloat(this.hero.x, this.hero.y - 120, '被蛛网缠住 · 闪避可撕开', '#a8e88a', 17);
        sfx('thorn');
      }
    },
    /** 投掷物的落点：命中地面砖块 / 平台时返回台面 y，否则 null */
    /**
     * 弹丸在这个位置撞到了什么（3.0 批7）
     * 与 projectileGroundY 同一套判定，只是多回答"撞的是**哪一种**"：
     *   ground = 井底 / 横厅地面（不可穿）  deck = 塔内楼板（可穿 1 层）  solid = 墙 / 实体楼板（不可穿）
     * @returns {{kind:'ground'|'deck'|'solid', y:number, level:(number|null)}|null}
     */
  projectileHitAt: function (x, y) {
      var best = null;
      this.groundTiles.forEach(function (t) {
        if (!t.body || t.body.enable === false) return;
        if (Math.abs(t.x - x) > 32) return;
        var top = t.y - 32;
        if (y >= top - 2 && y <= top + 46 && (!best || top > best.y)) best = { kind: 'ground', y: top, level: null };
      });
      this.platformTiles.forEach(function (t) {
        if (!t.body) return;
        if (Math.abs(t.x - x) > 32) return;
        var top = t.y - 10;
        if (!(y >= top - 2 && y <= top + 16)) return;
        if (best && top <= best.y) return;
        best = {
          kind: t._solidDeck ? 'solid' : (t._towerDeck != null ? 'deck' : 'solid'),
          y: top, level: (t._towerDeck != null ? t._towerDeck : null)
        };
      });
      return best;
    },
  projectileGroundY: function (x, y) {
      var surf = null;
      this.groundTiles.forEach(function (t) {
        if (Math.abs(t.x - x) > 32) return;
        var top = t.y - 32;
        if (y >= top - 2 && y <= top + 46 && (surf === null || top > surf)) surf = top;
      });
      this.platformTiles.forEach(function (t) {
        if (Math.abs(t.x - x) > 32) return;
        var top = t.y - 10;
        if (y >= top - 2 && y <= top + 16 && (surf === null || top > surf)) surf = top;
      });
      return surf;
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.结算 = {
    WEB: WEB,
    SHIELD_TURN: SHIELD_TURN,
    方法集: 方法集
  };
  for (var __k in P["结算"]) {
    if (Object.prototype.hasOwnProperty.call(P["结算"], __k)) P._符号表[__k] = P["结算"][__k];
  }
  P._模块.push("结算");
  P._接线.push(function (表) {
    CHAIN = 表.CHAIN;
    CORE = 表.CORE;
    DODGE = 表.DODGE;
    FURY = 表.FURY;
    GUARD = 表.GUARD;
    HOST = 表.HOST;
    LINK = 表.LINK;
    RHYTHM = 表.RHYTHM;
    SKILL = 表.SKILL;
    UI = 表.UI;
    callBridge = 表.callBridge;
    fmt = 表.fmt;
    rnd = 表.rnd;
    sfx = 表.sfx;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
