// 模块：内核   职责：英雄表 / 楼层推进 / 房间序列 / 经济 / 难度 / 结局 / 通关条件 / 战斗结算入口
// 依赖：无     暴露：深渊.内核
// 事件：订阅 — 发布 楼层推进 / 战斗结算 / 结局达成

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var DEV_MODE, addLog, getRandomEvent, playScreenShake, render, scheduleRender,
      showToast, spawnDamageFloat;
  ns._外部["内核"] = ["DEV_MODE","addLog","getRandomEvent","playScreenShake","render","scheduleRender","showToast","spawnDamageFloat"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

function notifyHostRunReset() {
    try {
        if (window.经典2D && typeof window.经典2D.reset === 'function') {
            window.经典2D.reset();
        }
    } catch (e) {
        console.warn('[2D] 重置宿主失败：', e);
    }
}

function ensureHostRoomMark() {
    try {
        var s = state;
        if (!s || s.currentRoom) return false;
        // 判据要与引擎的 shouldTakeOver() 对齐 —— 也就是"除了 currentRoom 之外，
        // 接管条件本来就都满足"。这里有三个坑：
        //  ① 不能拿 `mode === 'classic2d'` 当门票：'classic2d' 是**宿主自己的标记**，
        //     而引擎一旦判定不接管就会把它改回内核的 'event'（见 经典2D.js 的 render），
        //     于是"第一次没接上"之后，这个标记永远回不来 —— 修复本身被卡死。
        //     实测：一份正常存档里的 mode 就是 'event'。
        //  ② 内核自己的界面态（选英雄 / 选增益 / 开始 / 结算）确实不该补。
        //  ③ 必须真的在跑局：有房间表才算，否则可能是半截数据。
        if (!s.hero) return false;
        if (s.gameOver) return false;
        if (s.mode === 'heroSelect' || s.mode === 'bonusSelect' || s.mode === 'start' ||
            s.mode === 'gameover' || s.mode === 'finished') return false;
        if (!s.rooms || !s.rooms.length) return false;
        var idx = Math.max(0, Math.round(s.roomIndex || 0));
        var t = (s.rooms[idx] && s.rooms[idx].type) || 'enemy';
        s.currentRoom = { type: t };
        console.log('[存档] 换局后缺少入场标记（currentRoom=null），已按存档的房间表补上：第',
            (idx + 1), '间 ·', t, '· mode=' + s.mode);
        return true;
    } catch (e) {
        console.warn('[存档] 补入场标记失败：', e);
        return false;
    }
}

function ensureHostRunAlive() {
    try {
        var h = window.经典2D;
        if (!h || typeof h.debug !== 'function' || typeof h.start !== 'function') return false;
        var d = h.debug();
        if (!d.enabled || !d.takeOver) return false;   // 本来就不该由 2D 接管
        if (d.running || d.booting) return true;        // 已经在跑 / 正在启动
        var ok = !!h.start();
        console.log('[存档] 换局后 2D 未接管，已补拉一次：', ok ? '成功' : '失败',
            '· takeOverReason=' + (d.takeOverReason || 'ready-to-start'));
        return ok;
    } catch (e) {
        console.warn('[2D] 补拉 2D 失败：', e);
        return false;
    }
}

const roomTypeNames = {
  enemy: '敌袭',
  shop: '商店',
  rest: '休整点',
  treasure: '宝箱',
  event: '随机事件',
  elite: '精英战',
  boss: 'BOSS',
  mirror: '镜像',
  // ⚠️ shrine（祭坛）是 2.7 新增的房间类型（generateFloorRooms 会生成它），
  //    但这张表当时漏了它 —— 于是祭坛房在**事件标题**与**房间列表徽章**里
  //    显示成 "undefined · 第 N 层"（roomTypeNames['shrine'] === undefined）。
  //    用户反馈的"会出现 undefined 房间"就是这里。
  shrine: '祭坛',
};

const MAX_FLOOR = 999;

const heroOptions = [
  {
    id: 'warrior',
    name: '战士',
    description: '高生命，适合正面抗伤。',
    stats: { hp: 28, attack: 4, potions: 1, gold: 10 },
    skill: {
      name: '坚韧之盾',
      description: '每次战斗开始获得 3 点护盾。',
      onCombatStart: () => {
        state.player.shield += 3;
        addLog('你的坚韧之盾在战斗开始时出现，获得 3 点护盾。');
      },
      active: {
        name: '战吼',
        description: '立刻获得 6 点护盾，并且本回合可继续攻击。',
        execute: () => {
          state.player.shield += 6;
          addLog('你发动了战吼，立刻获得 6 点护盾。');
          return false;
        }
      }
    }
  },
  {
    id: 'rogue',
    name: '刺客',
    description: '高爆发，首回合伤害更高。',
    stats: { hp: 20, attack: 7, potions: 1, gold: 8 },
    skill: {
      name: '迅捷突袭',
      description: '首回合攻击额外造成 2 点伤害。',
      onAttack: (damage, turn) => {
        if (turn === 1) {
          addLog('你的迅捷突袭发挥作用，首回合造成额外伤害。');
          return damage + 2;
        }
        return damage;
      },
      active: {
        name: '影舞突袭',
        description: '下一次攻击额外造成 5 点伤害，并且本回合可继续攻击。',
        execute: () => {
          state.heroSkillBonus += 5;
          addLog('你准备了影舞突袭，下一次攻击将造成额外 5 点伤害。');
          return false;
        }
      }
    }
  },
  {
    id: 'sage',
    name: '贤者',
    description: '魔法与支持兼备，战胜后恢复生命。',
    stats: { hp: 22, attack: 5, potions: 2, gold: 6 },
    skill: {
      name: '灵能回响',
      description: '每次战斗胜利后恢复 2 点生命。',
      onVictory: () => {
        const heal = 2;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
        addLog(`灵能回响恢复了 ${heal} 点生命。`);
      },
      active: {
        name: '法力灌注',
        description: '下一次攻击额外造成 4 点伤害，并恢复 3 点生命，本回合可继续攻击。',
        execute: () => {
          state.heroSkillBonus += 4;
          state.heroPendingHeal = 3;
          addLog('你激发了法力灌注，下一次攻击将附带治疗效果。');
          return false;
        }
      }
    }
  },
  {
    id: 'guardian',
    name: '守护者',
    description: '擅长防守，反击时更难被击倒。',
    stats: { hp: 26, attack: 4, potions: 1, gold: 8 },
    skill: {
      name: '坚壁防御',
      description: '每次防御时额外获得 2 点护盾。',
      onDefend: () => {
        state.player.shield += 2;
        addLog('坚壁防御触发，额外获得 2 点护盾。');
      },
      active: {
        name: '护盾壁垒',
        description: '立刻获得 6 点护盾，本回合可继续攻击。',
        execute: () => {
          state.player.shield += 6;
          addLog('你构筑了护盾壁垒，立刻获得 6 点护盾。');
          return false;
        }
      }
    }
  },
  {
    id: 'ranger',
    name: '游侠',
    description: '灵活机动，善于搜刮宝藏。',
    stats: { hp: 24, attack: 6, potions: 1, gold: 12 },
    skill: {
      name: '寻宝天赋',
      description: '每次战斗胜利后额外获得 5 金币。',
      onVictory: () => {
        const bonusGold = 5;
        state.player.gold += bonusGold;
        addLog(`寻宝天赋为你带来了 ${bonusGold} 金币。`);
      },
      active: {
        name: '精准射击',
        description: '下一次攻击额外造成 4 点伤害，并且本回合可继续攻击。',
        execute: () => {
          state.heroSkillBonus += 4;
          addLog('你蓄力了一记精准射击，下一次攻击将造成额外 4 点伤害。');
          return false;
        }
      }
    }
  },
  {
    id: 'mage',
    name: '法师',
    description: '掌控元素，法术攻击更具破坏性。',
    stats: { hp: 20, attack: 6, potions: 2, gold: 6 },
    skill: {
      name: '奥术爆发',
      description: '每次攻击有 30% 概率造成额外 3 点伤害。',
      onAttack: (damage) => {
        if (Math.random() < 0.3) {
          addLog('奥术爆发命中，造成额外 3 点伤害。');
          return damage + 3;
        }
        return damage;
      },
      active: {
        name: '元素风暴',
        description: '下一次攻击额外造成 6 点伤害，并且本回合可继续攻击。',
        execute: () => {
          state.heroSkillBonus += 6;
          addLog('你召唤了元素风暴，下一次攻击将造成额外 6 点伤害。');
          return false;
        }
      }
    }
  },
  {
    id: 'berserker',
    name: '狂战士',
    description: '血气方刚，生命越低输出越高。',
    stats: { hp: 26, attack: 5, potions: 1, gold: 8 },
    skill: {
      name: '嗜血狂暴',
      description: '生命低于 50% 时攻击增加 2。',
      onAttack: (damage) => {
        if (state.player.hp <= state.player.maxHp / 2) {
          addLog('嗜血狂暴激活，攻击力额外提升。');
          return damage + 2;
        }
        return damage;
      },
      active: {
        name: '破釜沉舟',
        description: '下一次攻击额外造成 5 点伤害，并且本回合可继续攻击。',
        execute: () => {
          state.heroSkillBonus += 5;
          addLog('你进入破釜沉舟状态，下一次攻击额外造成 5 点伤害。');
          return false;
        }
      }
    }
  },
  {
    id: 'paladin',
    name: '圣骑士',
    description: '攻守兼备，自带护盾。',
    stats: { hp: 28, attack: 4, potions: 2, gold: 10 },
    skill: {
      name: '圣光护盾',
      description: '每次战斗开始获得 4 点护盾。',
      onCombatStart: () => {
        state.player.shield += 4;
        addLog('圣光护盾在战斗开始时出现，获得 4 点护盾。');
      },
      active: {
        name: '神圣审判',
        description: '立刻获得 8 点护盾并恢复 4 点生命，本回合可继续攻击。',
        execute: () => {
          state.player.shield += 8;
          state.player.hp = Math.min(state.player.maxHp, state.player.hp + 4);
          addLog('你发动了神圣审判，获得 8 点护盾并恢复 4 点生命。');
          return false;
        }
      }
    }
  },
  {
    id: 'shadow',
    name: '暗影',
    description: '高闪避，暴击率高。',
    stats: { hp: 18, attack: 8, potions: 1, gold: 12, dodge: 5},
    skill: {
      name: '暗影步',
      description: '首回合攻击必定暴击（150% 伤害）。',
      onAttack: (damage, turn) => {
        if (turn === 1) {
          const critMultiplier = (state.critDamage || 150) / 100;
          const critDamage = Math.round(damage * critMultiplier);
          addLog(`暗影步触发！暴击！造成 ${critDamage} 点伤害！`);
          return critDamage;
        }
        return damage;
      },
      active: {
        name: '暗影突袭',
        description: '下一次攻击额外造成 7 点伤害，本回合可继续攻击。',
        execute: () => {
          state.heroSkillBonus += 7;
          addLog('你遁入暗影，下一次攻击将造成额外 7 点伤害。');
          return false;
        }
      }
    }
  }
];

window.heroOptions = heroOptions;

const DEFAULT_CUSTOM_DIFFICULTY = {
  enabled: true,
  enemyHp: 1,
  enemyAtk: 1,
  goldReward: 1,
  shopCost: 0,
  restBonus: 0,
  enemyExtra: 1,
  environmentScale: 1,
  trialMaxRounds: 0,
  rewardCount: 3,
  fixedEnvironment: 'random',
  environmentPreset: 'random',
  roomCount: 3,
  floorCap: 0,
  dangerWarning: false,
  glassCannon: false,
  oneHitKill: false,
  escalatingPressure: false,
  enemyThornInject: 0,
  enemyDodgeInject: 0,
  enemyVampireInject: 0,
  enemyComboInject: 0,
  enemyCritInject: 0,
  enemyArmorInject: 0,
  gugugagaChance: 0,
  deadBodyChance: 0,
  eliteChance: 0,
  enemyGrowthCurve: 1,
  curseLevel: 0,
  commonWeight: 10,
  rareWeight: 5,
  legendaryWeight: 1,
  relicBlacklist: []
};

function clampCustomNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(num, min), max);
}

function normalizeCustomDifficulty(raw = {}) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const safe = { ...DEFAULT_CUSTOM_DIFFICULTY };
    safe.enabled = source.enabled === undefined ? true : Boolean(source.enabled);
    safe.enemyHp = clampCustomNumber(source.enemyHp, 0.1, 20, 1);
    safe.enemyAtk = clampCustomNumber(source.enemyAtk, 0.1, 20, 1);
    safe.goldReward = clampCustomNumber(source.goldReward, -10, 20, 1);
    safe.shopCost = clampCustomNumber(source.shopCost, -25, 50, 0);
    safe.restBonus = clampCustomNumber(source.restBonus, -20, 20, 0);
    safe.enemyExtra = clampCustomNumber(source.enemyExtra, 0.1, 20, 1);
    safe.environmentScale = clampCustomNumber(source.environmentScale, 0, 10, 1);
    safe.trialMaxRounds = clampCustomNumber(source.trialMaxRounds, 0, 200, 0);
    safe.rewardCount = Math.max(2, Math.min(5, Math.round(Number(source.rewardCount) || 3)));
    safe.fixedEnvironment = ['random', 'fixed', 'disabled'].includes(source.fixedEnvironment) ? source.fixedEnvironment : 'random';
    safe.environmentPreset = source.environmentPreset && typeof source.environmentPreset === 'string' && source.environmentPreset !== 'random' ? source.environmentPreset : 'random';
    const rawRoomCount = Number(source.roomCount);
    safe.roomCount = (!Number.isFinite(rawRoomCount) || rawRoomCount < 1)
        ? 3
        : Math.min(12, Math.round(rawRoomCount));
    safe.floorCap = clampCustomNumber(source.floorCap, 0, 200, 0);
    safe.dangerWarning = Boolean(source.dangerWarning);
    safe.glassCannon = Boolean(source.glassCannon);
    safe.oneHitKill = Boolean(source.oneHitKill);
    safe.escalatingPressure = Boolean(source.escalatingPressure);
    safe.enemyThornInject = clampCustomNumber(source.enemyThornInject, 0, 20, 0);
    safe.enemyDodgeInject = clampCustomNumber(source.enemyDodgeInject, 0, 50, 0);
    safe.enemyVampireInject = clampCustomNumber(source.enemyVampireInject, 0, 20, 0);
    safe.enemyComboInject = clampCustomNumber(source.enemyComboInject, 0, 40, 0);
    safe.enemyCritInject = clampCustomNumber(source.enemyCritInject, 0, 40, 0);
    safe.enemyArmorInject = clampCustomNumber(source.enemyArmorInject, 0, 99, 0);
    safe.gugugagaChance = clampCustomNumber(source.gugugagaChance, 0, 100, 0);
    safe.deadBodyChance = clampCustomNumber(source.deadBodyChance, 0, 100, 0);
    safe.eliteChance = clampCustomNumber(source.eliteChance, 0, 100, 0);
    safe.enemyGrowthCurve = clampCustomNumber(source.enemyGrowthCurve, 0.5, 3, 1);
    safe.curseLevel = clampCustomNumber(source.curseLevel, 0, 5, 0);
    safe.commonWeight = clampCustomNumber(source.commonWeight, 1, 30, 10);
    safe.rareWeight = clampCustomNumber(source.rareWeight, 1, 30, 5);
    safe.legendaryWeight = clampCustomNumber(source.legendaryWeight, 1, 30, 1);
    if (source.relicBlacklist && typeof source.relicBlacklist === 'string') {
        safe.relicBlacklist = source.relicBlacklist.split(/[，,;；|]/).map(item => item.trim()).filter(Boolean);
    } else if (Array.isArray(source.relicBlacklist)) {
        safe.relicBlacklist = source.relicBlacklist.map(item => String(item).trim()).filter(Boolean);
    } else {
        safe.relicBlacklist = [];
    }
    return safe;
}

function getCustomRelicWeights() {
  const custom = normalizeCustomDifficulty(state.customDifficulty || {});
  const weights = {
    common: custom.commonWeight || 10,
    rare: custom.rareWeight || 5,
    legendary: custom.legendaryWeight || 1
  };
  return weights;
}

function getCustomRelicBlacklist() {
  const custom = normalizeCustomDifficulty(state.customDifficulty || {});
  return Array.isArray(custom.relicBlacklist) ? custom.relicBlacklist : [];
}

function getCustomEnemyInjection() {
  const custom = normalizeCustomDifficulty(state.customDifficulty || {});
  if (!isCustomDifficultyEnabled()) {
    return { thorn: 0, dodge: 0, vampire: 0, combo: 0, crit: 0, armor: 0 };
  }
  return {
    thorn: custom.enemyThornInject || 0,
    dodge: custom.enemyDodgeInject || 0,
    vampire: custom.enemyVampireInject || 0,
    combo: custom.enemyComboInject || 0,
    crit: custom.enemyCritInject || 0,
    armor: custom.enemyArmorInject || 0
  };
}

function getCustomEnemyGrowthFactor(floor) {
  const custom = normalizeCustomDifficulty(state.customDifficulty || {});
  if (!isCustomDifficultyEnabled()) return 1;
  const curve = custom.enemyGrowthCurve || 1;
  const depth = Math.max(0, (floor || 1) - 1);
  return 1 + depth * (curve - 1) * 0.12;
}

function getCustomDifficultyRuleEffects() {
  const custom = normalizeCustomDifficulty(state.customDifficulty || {});
  if (!isCustomDifficultyEnabled()) {
    return {
      playerHpMultiplier: 1,
      enemyHpMultiplier: 1,
      playerAttackMultiplier: 1,
      enemyAttackMultiplier: 1,
      damageMultiplier: 1,
      pressureMultiplier: 1,
      glassCannon: false,
      oneHitKill: false,
      escalatingPressure: false
    };
  }

  let playerHpMultiplier = 1;
  let enemyHpMultiplier = 1;
  let playerAttackMultiplier = 1;
  let enemyAttackMultiplier = 1;
  let damageMultiplier = 1;
  let pressureMultiplier = 1;

  if (custom.glassCannon) {
    playerHpMultiplier *= 0.7;
    enemyHpMultiplier *= 0.7;
    playerAttackMultiplier *= 1.5;
    enemyAttackMultiplier *= 1.5;
    damageMultiplier *= 1.5;
  }

  if (custom.oneHitKill) {
    damageMultiplier *= 8;
  }

  if (custom.escalatingPressure) {
    pressureMultiplier = 1 + Math.max(0, (state.floor || 1) - 1) * 0.08;
    playerAttackMultiplier *= pressureMultiplier;
    enemyAttackMultiplier *= pressureMultiplier;
    damageMultiplier *= pressureMultiplier;
  }

  if (custom.curseLevel > 0) {
    const cursePressure = 1 + custom.curseLevel * 0.08;
    enemyHpMultiplier *= 1 + custom.curseLevel * 0.04;
    enemyAttackMultiplier *= cursePressure;
    pressureMultiplier *= cursePressure;
  }

  return {
    playerHpMultiplier,
    enemyHpMultiplier,
    playerAttackMultiplier,
    enemyAttackMultiplier,
    damageMultiplier,
    pressureMultiplier,
    glassCannon: custom.glassCannon,
    oneHitKill: custom.oneHitKill,
    escalatingPressure: custom.escalatingPressure,
    curseLevel: custom.curseLevel
  };
}

function isCustomDifficultyEnabled() {
  if (!state || state.difficulty !== 'custom') return false;
  return normalizeCustomDifficulty(state.customDifficulty).enabled;
}

function applyCustomDifficultyDefaults() {
  state.customDifficulty = normalizeCustomDifficulty(state.customDifficulty || {});
  if (state.difficulty === 'custom' && !state.customDifficulty.enabled) {
    state.customDifficulty.enabled = false;
  }
}

function getEffectiveCustomDifficulty() {
  const obj = state && state.customDifficulty ? state.customDifficulty : {};
  return normalizeCustomDifficulty(obj);
}

const difficultyModifiers = {
  easy: { enemyHp: 1.10, enemyAtk: 1.00, goldReward: 1.2, shopCost: -2, restBonus: 1, enemyArmor: 0.6,
    enemyAi: { speed: 1.02, windup: 0.98, recover: 0.96, detect: 1.10 } },
  normal: { enemyHp: 1.30, enemyAtk: 1.22, goldReward: 1, shopCost: 0, restBonus: 0, enemyArmor: 0.8,
    enemyAi: { speed: 1.08, windup: 0.94, recover: 0.90, detect: 1.22 } },
  hard: { enemyHp: 1.55, enemyAtk: 1.50, goldReward: 0.9, shopCost: 2, restBonus: -1, enemyArmor: 1.0,
    enemyAi: { speed: 1.16, windup: 0.88, recover: 0.82, detect: 1.36 } },
  hell: { enemyHp: 1.85, enemyAtk: 1.80, goldReward: 0.8, shopCost: 4, restBonus: -2, enemyArmor: 1.2,
    enemyAi: { speed: 1.24, windup: 0.82, recover: 0.76, detect: 1.50 } },
  // 自定义难度：敌人强度完全由玩家那几张滑杆决定，这里不给额外加成
  custom: { enemyHp: 1, enemyAtk: 1, goldReward: 1, shopCost: 0, restBonus: 0, enemyExtra: 1, enemyArmor: 1,
    enemyAi: { speed: 1, windup: 1, recover: 1, detect: 1 } }
};

const ENVIRONMENT_EFFECTS = [
  {
    name: '荆棘之地',
    description: '每次攻击时受到 {value} 当前生命的反弹伤害（无视护盾）',
    create: function(floor, diffScale) {
      const value = Math.min(0.05 + floor * 0.005, 0.15) * diffScale;
      const display = (value * 100).toFixed(1) + '%';
      return {
        values: { rebound: value },
        display: display,
        damageModifier: 0,
        onPlayerAttack: function(player, enemy) {
          const dmg = Math.max(1, Math.round(player.hp * this.values.rebound));
          if (typeof DEV_MODE !== 'undefined' && DEV_MODE.godMode) return; // 无敌模式免疫反弹
          player.hp = Math.max(1, player.hp - dmg);
        },
        onEnemyTurn: function(player, enemy) {
          if (enemy.attack > 0) {
            const dmg = Math.max(1, Math.round(enemy.hp * this.values.rebound));
            enemy.hp = Math.max(0, enemy.hp - dmg);
          }
        }
      };
    }
  },
  {
    name: '虚弱之雾',
    description: '所有单位攻击力 {value}（最低1）',
    create: function(floor, diffScale) {
      const value = Math.min(0.15 + floor * 0.005, 0.30) * diffScale;
      const display = '-' + (value * 100).toFixed(1) + '%';
      return {
        values: { attackReduction: value },
        display: display,
        damageModifier: 0,
        applyTurnEffects: function(player, enemy) {
          const reduction = this.values.attackReduction;
          if (player.tempAttackBonus === undefined) player.tempAttackBonus = 0;
          if (enemy.tempAttackBonus === undefined) enemy.tempAttackBonus = 0;
          // 使用临时加成来模拟百分比削减（在攻击计算时应用）
          player.attackPercentMod = (player.attackPercentMod || 1) * (1 - reduction);
          enemy.attackPercentMod = (enemy.attackPercentMod || 1) * (1 - reduction);
        }
      };
    }
  },
  {
    name: '护盾崩坏',
    description: '每回合失去 {value} 当前护盾（至少1点）',
    create: function(floor, diffScale) {
      const value = Math.min(0.20 + floor * 0.005, 0.50) * diffScale;
      const display = (value * 100).toFixed(1) + '%';
      return {
        values: { shieldLoss: value },
        display: display,
        damageModifier: 0,
        applyTurnEffects: function(player, enemy) {
          if (player.shield > 0) {
            const loss = Math.max(1, Math.round(player.shield * this.values.shieldLoss));
            player.shield = Math.max(0, player.shield - loss);
          }
        }
      };
    }
  },
  {
    name: '治疗抑制',
    description: '所有治疗效果 {value}（治疗药水、吸血、技能）',
    create: function(floor, diffScale) {
      const value = Math.min(0.30 + floor * 0.005, 0.60) * diffScale;
      const display = '-' + (value * 100).toFixed(1) + '%';
      return {
        values: { healReduction: value },
        display: display,
        damageModifier: 0,
        onHeal: function(amount) {
          const reduction = this.values.healReduction;
          return Math.floor(amount * (1 - reduction));
        }
      };
    }
  },
  {
    name: '能量涌动',
    description: '攻击力 {attackBonus}，每回合自伤 {selfDamage} 最大生命',
    create: function(floor, diffScale) {
      const attackBonus = Math.min(0.20 + floor * 0.005, 0.40) * diffScale;
      const selfDmg = Math.min(0.03 + floor * 0.005, 0.08) * diffScale;
      const display = '+' + (attackBonus * 100).toFixed(1) + '% / -' + (selfDmg * 100).toFixed(1) + '%';
      return {
        values: { attackBonus: attackBonus, selfDamage: selfDmg },
        display: display,
        damageModifier: 0,
        onCombatStart: function(player, enemy) {
          if (player.tempAttackBonus === undefined) player.tempAttackBonus = 0;
          if (enemy.tempAttackBonus === undefined) enemy.tempAttackBonus = 0;
          // 用临时加成存储百分比修正
          player.attackPercentMod = (player.attackPercentMod || 1) * (1 + this.values.attackBonus);
          enemy.attackPercentMod = (enemy.attackPercentMod || 1) * (1 + this.values.attackBonus);
        },
        applyTurnEffects: function(player, enemy) {
          const dmg = Math.max(1, Math.round(player.maxHp * this.values.selfDamage));
          if (typeof DEV_MODE === 'undefined' || !DEV_MODE.godMode) {
            player.hp = Math.max(1, player.hp - dmg);
          }
          if (enemy.hp > 0) {
            const eDmg = Math.max(1, Math.round(enemy.maxHp * this.values.selfDamage));
            enemy.hp = Math.max(0, enemy.hp - eDmg);
          }
        }
      };
    }
  },
  {
    name: '闪避领域',
    description: '所有单位闪避率 {value}（上限50%）',
    create: function(floor, diffScale) {
      const value = Math.min(0.15 + floor * 0.005, 0.30) * diffScale;
      const display = '+' + (value * 100).toFixed(1) + '%';
      return {
        values: { dodgeBonus: value },
        display: display,
        damageModifier: 0,
        onCombatStart: function(player, enemy) {
          if (player.dodgeBonus === undefined) player.dodgeBonus = 0;
          if (enemy.dodgeBonus === undefined) enemy.dodgeBonus = 0;
          player.dodgeBonus += this.values.dodgeBonus * 100;
          enemy.dodgeBonus += this.values.dodgeBonus * 100;
        }
      };
    }
  },
  {
    name: '暴击共振',
    description: '所有单位暴击伤害 {value}',
    create: function(floor, diffScale) {
      const value = Math.min(0.30 + floor * 0.005, 0.60) * diffScale;
      const display = '+' + (value * 100).toFixed(1) + '%';
      return {
        values: { critDamageBonus: value },
        display: display,
        damageModifier: 0,
        onCombatStart: function(player, enemy) {
          if (player.critDamageBonus === undefined) player.critDamageBonus = 0;
          if (enemy.critDamageBonus === undefined) enemy.critDamageBonus = 0;
          player.critDamageBonus += this.values.critDamageBonus * 100;
          enemy.critDamageBonus += this.values.critDamageBonus * 100;
        }
      };
    }
  },
  {
    name: '连击风暴',
    description: '所有单位连击率 {value}（上限40%）',
    create: function(floor, diffScale) {
      const value = Math.min(0.15 + floor * 0.005, 0.30) * diffScale;
      const display = '+' + (value * 100).toFixed(1) + '%';
      return {
        values: { comboBonus: value },
        display: display,
        damageModifier: 0,
        onCombatStart: function(player, enemy) {
          if (player.comboBonus === undefined) player.comboBonus = 0;
          if (enemy.comboBonus === undefined) enemy.comboBonus = 0;
          player.comboBonus += this.values.comboBonus * 100;
          enemy.comboBonus += this.values.comboBonus * 100;
        }
      };
    }
  },
  {
    name: '死亡回响',
    description: '敌人死亡时，对玩家造成 {value} 最大生命的伤害（无视护盾）',
    create: function(floor, diffScale) {
      const value = Math.min(0.08 + floor * 0.005, 0.15) * diffScale;
      const display = (value * 100).toFixed(1) + '%';
      return {
        values: { deathDamage: value },
        display: display,
        damageModifier: 0,
        onVictory: function(player, enemy) {
          const dmg = Math.max(1, Math.round(player.maxHp * this.values.deathDamage));
          player.hp = Math.max(1, player.hp - dmg);
        }
      };
    }
  },
  {
    name: '吸血诅咒',
    description: '所有单位攻击时恢复 {value} 最大生命（至少1点）',
    create: function(floor, diffScale) {
      const value = Math.min(0.02 + floor * 0.005, 0.05) * diffScale;
      const display = (value * 100).toFixed(1) + '%';
      return {
        values: { lifesteal: value },
        display: display,
        damageModifier: 0,
        onPlayerAttack: function(player, enemy) {
          const heal = Math.max(1, Math.round(player.maxHp * this.values.lifesteal));
          player.hp = Math.min(player.maxHp, player.hp + heal);
        },
        onEnemyTurn: function(player, enemy) {
          if (enemy.attack > 0) {
            const heal = Math.max(1, Math.round(enemy.maxHp * this.values.lifesteal));
            enemy.hp = Math.min(enemy.maxHp, enemy.hp + heal);
          }
        }
      };
    }
  },
  {
    name: '缓慢凋零',
    description: '每回合所有单位失去 {value} 最大生命（至少1点）',
    create: function(floor, diffScale) {
      const value = Math.min(0.03 + floor * 0.005, 0.08) * diffScale;
      const display = (value * 100).toFixed(1) + '%';
      return {
        values: { decay: value },
        display: display,
        damageModifier: 0,
        applyTurnEffects: function(player, enemy) {
          const pLoss = Math.max(1, Math.round(player.maxHp * this.values.decay));
          if (typeof DEV_MODE === 'undefined' || !DEV_MODE.godMode) {
            player.maxHp = Math.max(1, player.maxHp - pLoss);
            player.hp = Math.min(player.hp, player.maxHp);
          }
          if (enemy.hp > 0) {
            const eLoss = Math.max(1, Math.round(enemy.maxHp * this.values.decay));
            enemy.maxHp = Math.max(1, enemy.maxHp - eLoss);
            enemy.hp = Math.min(enemy.hp, enemy.maxHp);
          }
        }
      };
    }
  },
  {
    name: '能量导管',
    description: '每回合所有单位获得 {value} 最大生命的护盾（至少1点）',
    create: function(floor, diffScale) {
      const value = Math.min(0.10 + floor * 0.005, 0.20) * diffScale;
      const display = (value * 100).toFixed(1) + '%';
      return {
        values: { shieldGain: value },
        display: display,
        damageModifier: 0,
        applyTurnEffects: function(player, enemy) {
          const gain = Math.max(1, Math.round(player.maxHp * this.values.shieldGain));
          player.shield += gain;
        }
      };
    }
  },
  {
    name: '厄运',
    description: '所有单位受到伤害 {value}',
    create: function(floor, diffScale) {
      const value = Math.min(0.20 + floor * 0.005, 0.40) * diffScale;
      const display = '+' + (value * 100).toFixed(1) + '%';
      return {
        values: { extraDamage: value },
        display: display,
        damageModifier: value,
        onCombatStart: function(player, enemy) {
          // 无额外逻辑，damageModifier 已设置
        }
      };
    }
  },
  {
    name: '幸运',
    description: '所有单位暴击率 {value}',
    create: function(floor, diffScale) {
      const value = Math.min(0.15 + floor * 0.005, 0.30) * diffScale;
      const display = '+' + (value * 100).toFixed(1) + '%';
      return {
        values: { luckyBonus: value },
        display: display,
        damageModifier: 0,
        onCombatStart: function(player, enemy) {
          if (player.luckyBonus === undefined) player.luckyBonus = 0;
          if (enemy.luckyBonus === undefined) enemy.luckyBonus = 0;
          player.luckyBonus += this.values.luckyBonus * 100;
          enemy.luckyBonus += this.values.luckyBonus * 100;
        }
      };
    }
  },
  {
    name: '时间扭曲',
    description: '每回合所有单位额外消耗 {value} 当前生命（无视护盾）',
    create: function(floor, diffScale) {
      const value = Math.min(0.02 + floor * 0.005, 0.05) * diffScale;
      const display = (value * 100).toFixed(1) + '%';
      return {
        values: { timeLoss: value },
        display: display,
        damageModifier: 0,
        applyTurnEffects: function(player, enemy) {
          const pLoss = Math.max(1, Math.round(player.hp * this.values.timeLoss));
          player.hp = Math.max(1, player.hp - pLoss);
          if (enemy.hp > 0) {
            const eLoss = Math.max(1, Math.round(enemy.hp * this.values.timeLoss));
            enemy.hp = Math.max(0, enemy.hp - eLoss);
          }
        }
      };
    }
  }
];

function formatEnvDescription(env) {
  let desc = env.description || '';
  if (env.values) {
    desc = desc.replace(/\{(\w+)\}/g, (m, k) => {
      let v = env.values[k];
      // 兼容 {value} 占位符：若 values 中没有名为 value 的键，取唯一数值字段
      if ((v === undefined || v === null) && k === 'value') {
        const keys = Object.keys(env.values);
        if (keys.length === 1) v = env.values[keys[0]];
      }
      if (v === undefined || v === null) return m;
      if (typeof v === 'number') {
        // 绝对值小于1的数值按百分比显示
        return Math.abs(v) < 1 ? (v * 100).toFixed(1) + '%' : String(v);
      }
      return String(v);
    });
  }
  return desc;
}

let lastEnvironment = null;
function generateEnvironmentEffect(floor, difficulty, forceName) {
  floor = floor || state.floor || 1;
  difficulty = difficulty || state.difficulty || 'normal';

  let diffScale = 1.0;
  if (difficulty === 'easy') diffScale = 0.8;
  else if (difficulty === 'normal') diffScale = 1.0;
  else if (difficulty === 'hard') diffScale = 1.15;
  else if (difficulty === 'hell') diffScale = 1.25;
  else if (difficulty === 'custom') {
    const custom = normalizeCustomDifficulty(state.customDifficulty);
    diffScale = custom.environmentScale || 1.0;
    if (custom.fixedEnvironment === 'disabled' && isCustomDifficultyEnabled()) {
      const silentEnv = {
        name: '静谧空间',
        description: '本层环境效果已关闭。',
        values: {},
        displayValue: '无',
        damageModifier: 0,
        onCombatStart: null,
        onPlayerAttack: null,
        onEnemyTurn: null,
        applyTurnEffects: null,
        onHeal: null,
        onVictory: null,
        onPlayerDefend: null,
        _floor: floor,
        _diffScale: diffScale
      };
      lastEnvironment = silentEnv;
      return silentEnv;
    }
    if (isCustomDifficultyEnabled() && custom.fixedEnvironment === 'fixed' && custom.environmentPreset && custom.environmentPreset !== 'random') {
      const template = ENVIRONMENT_EFFECTS.find(e => e.name === custom.environmentPreset);
      if (template) {
        const envData = template.create(floor, diffScale);
        const env = {
          name: template.name,
          description: template.description.replace('{value}', envData.display),
          values: envData.values,
          displayValue: envData.display,
          damageModifier: envData.damageModifier || 0,
          onCombatStart: envData.onCombatStart || null,
          onPlayerAttack: envData.onPlayerAttack || null,
          onEnemyTurn: envData.onEnemyTurn || null,
          applyTurnEffects: envData.applyTurnEffects || null,
          onHeal: envData.onHeal || null,
          onVictory: envData.onVictory || null,
          onPlayerDefend: envData.onPlayerDefend || null,
          _floor: floor,
          _diffScale: diffScale
        };
        lastEnvironment = env;
        return env;
      }
    }
  }

  // 候选池：默认全池；forceName 命中时收窄成那一个（试炼 2D 的房间级袋抽用它点单）
  let pool = ENVIRONMENT_EFFECTS;
  if (forceName) {
    const forced = ENVIRONMENT_EFFECTS.find(e => e.name === forceName);
    if (forced) pool = [forced];
  }

  // 过滤掉上次出现的效果，避免连续重复
  let available = pool.filter(function(e) {
    return e.name !== lastEnvironment?.name;
  });
  if (available.length === 0) available = pool;

  const chosen = available[Math.floor(Math.random() * available.length)];
  const envData = chosen.create(floor, diffScale);

  // 构建完整的环境对象
  const env = {
    name: chosen.name,
    description: chosen.description.replace('{value}', envData.display),
    values: envData.values,
    displayValue: envData.display,
    damageModifier: envData.damageModifier || 0,
    onCombatStart: envData.onCombatStart || null,
    onPlayerAttack: envData.onPlayerAttack || null,
    onEnemyTurn: envData.onEnemyTurn || null,
    applyTurnEffects: envData.applyTurnEffects || null,
    onHeal: envData.onHeal || null,
    onVictory: envData.onVictory || null,
    onPlayerDefend: envData.onPlayerDefend || null,
    _floor: floor,
    _diffScale: diffScale
  };

  lastEnvironment = chosen;
  return env;
}

const state = {
  player: {
    name: '冒险者',            // 玩家名称
    hp: 24,                    // 当前生命值
    maxHp: 24,                 // 生命上限
    attack: 5,                 // 基础攻击力
    shield: 0,                 // 当前护盾值
    gold: 0,                   // 金币数量
    level: 1,                  // 等级（暂未使用）
    potions: 1,                // 治疗药水数量
    strengthPotions: 0,        // 力量药水数量
    xp: 0                      // 当前经验值
  },
  pendingAttackBoost: 0,       // 待生效的攻击加成（力量药水）
  heroSkillUsed: false,        // 本层是否已使用英雄主动技能
  heroSkillBonus: 0,           // 英雄主动技能提供的攻击加成
  heroPendingHeal: 0,          // 英雄主动技能待回复的生命值
  floor: 1,                    // 当前所在层数
  roomIndex: 0,                // 当前房间在该层房间列表中的索引
  rooms: [],                   // 当前层的房间列表
  currentRoom: null,           // 当前房间对象
  mode: 'start',               // 游戏模式（start / heroSelect / combat / event / shop / rest / reward / bossVictory / victoryChoice / finished / gameover 等）
  combat: null,                // 战斗状态对象
  rewardOptions: [],           // 战斗胜利后的奖励选项列表
  eventOptions: [],            // 随机事件的选项列表
  shopOptions: [],             // 商店商品列表
  relics: [],                  // 已获得的遗物列表
  log: [],                     // 战斗日志（字符串数组）
  gameOver: false,             // 是否游戏结束
  difficulty: 'normal',        // 当前难度（easy / normal / hard / hell / custom）
  hero: null,                  // 当前选择的英雄对象
  endOptions: [],              // 通关后可选的结局列表
  endResult: null,             // 玩家选择的结局结果
  bonuses: [],                 // 本局已获得的开局增益列表
  availableBonuses: [],        // 开局时待选择的增益列表
  unlockedBonuses: [],         // 已解锁的增益（暂未使用）
  environment: null,           // 当前楼层环境效果对象
  // 实时化诅咒（经典 2D 模式）：由 经典2D.js 读写，纯字符串数组、可安全存档。
  // ⚠️ 必须在这里声明：它原先只由 经典2D.js 在第一次中诅咒时**随手挂到 state 上**，
  //    于是「重新开始」那条路（resetCurrentSlot）根本不知道有这个字段，
  //    重置后旧诅咒原样留在 state 里 → 新一局开局就带着上一局的诅咒。
  _rtCurses: [],
  records: {                   // 各难度记录
    easy: { bestFloor: 0, clears: 0, deaths: 0 },   // 简单难度
    normal: { bestFloor: 0, clears: 0, deaths: 0 }, // 普通难度
    hard: { bestFloor: 0, clears: 0, deaths: 0 },   // 困难难度
    hell: { bestFloor: 0, clears: 0, deaths: 0 }    // 地狱难度
  },
  vampireLevel: 0,             // 吸血等级（每次攻击回复生命值）
  thornLevel: 0,               // 荆棘等级（反弹伤害）
  hasLifeShield: false,        // 是否拥有生命护盾（每回合+2护盾）
  hasDoubleGold: false,        // 是否拥有双倍金币（战斗金币+50%）
  hasExpBoost: false,          // 是否拥有经验加成（战斗经验+50%）
  luckyLevel: 0,               // 暴击率等级（每级+10%，上限100%）
  critDamage: 150,             // 暴击伤害百分比（默认150%）
  hasAncientBless: false,      // 是否拥有古神眷顾（祭坛事件特殊效果）
  dodgeLevel: 0,               // 闪避等级（每级+5%，上限50%）
  comboLevel: 0,               // 连击等级（每级+5%，上限40%）
  executeLevel: 0,             // 斩杀等级（每级+5%，上限40%）
  comboDamageBonus: 0,         // 连击伤害额外加成（百分比）
  executeThreshold: 0.3,       // 斩杀触发阈值（默认30%血量）
  isFirstAttack: true,         // 是否为本场战斗首次攻击
  hasTotem: false,             // 是否拥有不死图腾（致命伤保留1血）
  detailMode: false,           // 是否开启详情模式（点击按钮显示详情）
  hasFirstAttackCombo: false,  // 首次攻击是否必定连击（双刃匕首）
  encyclopediaState: {         // 图鉴界面状态
    currentCategory: null,     // 当前查看的分类
    viewMode: 'categories'     // 视图模式（categories / entries）
  },
  comboCount: 0,               // 本场战斗连击触发次数
  executeCount: 0,             // 本场战斗斩杀触发次数
  dodgeCount: 0,               // 本场战斗闪避触发次数
  critCount: 0,                // 本场战斗暴击触发次数
  enemyThorn: 0,               // 当前敌人荆棘值（战斗中）
  enemyDodge: 0,               // 当前敌人闪避率（战斗中）
  enemyVampire: 0,             // 当前敌人吸血值（战斗中）
  enemyCombo: 0,               // 当前敌人连击率（战斗中）
  enemyCrit: 0,                // 当前敌人暴击率（战斗中）
  enemyCritDamage: 150,        // 当前敌人暴击伤害（战斗中）
  hasKillScythe: false,        // 是否拥有斩杀之镰（斩杀成功+1攻击）
  hasFateWheel: false,         // 是否拥有命运轮盘（战斗开始随机效果）
  hasShadowDeal: false,        // 是否拥有暗影交易（事件触发）
  customDifficulty: normalizeCustomDifficulty({ enabled: true }),
  shopLimitBonus: 0,           // 商店限购次数额外加成（商队护送事件）
  // 试炼模式状态

  // 跨战斗 debuff 状态（经典模式和试炼模式共用）
  burnRounds: 0,               // 灼烧剩余回合数（岩浆行者）
  charmRounds: 0,              // 魅惑剩余回合数（影·魅）
  nextDamageIncrease: 0,       // 下次受伤增加百分比（整数，如 30 表示 30%）
  damageReduction: 0,          // 伤害减免百分比（魅惑效果，整数，如 10 表示 10%）
  shadowKingSealBackup: null   // 影之皇封印前的其他数值备份
};

window.state = state;
window.heroOptions = heroOptions;

function countRelic(label) {
  return state.relics.filter(r => r.label === label).length;
}

function addLuckyLevel(amount, source = '') {
  const currentChance = (state.luckyLevel || 0) * 10;
  if (currentChance >= 100) {
    const sourceText = source ? `（${source}）` : '';
    addLog(`⚠️ 暴击率已达 100%${sourceText}，无法继续提升。`);
    return false;
  }
  const newLevel = Math.min((state.luckyLevel || 0) + amount, 10);
  const added = newLevel - (state.luckyLevel || 0);
  state.luckyLevel = newLevel;
  addLog(`🎯 暴击率提升 ${(added * 10).toFixed(1)}%，当前 ${(state.luckyLevel * 10).toFixed(1)}%`);
  spawnDamageFloat((added * 10).toFixed(1)+'%', 'lucky');
  return true;
}

function addDodgeLevel(amount, source = '') {
  const currentChance = Math.min((state.dodgeLevel || 0) * 5, 50);
  if (currentChance >= 50) {
    const sourceText = source ? `（${source}）` : '';
    addLog(`⚠️ 闪避率已达 50%${sourceText}，无法继续提升。`);
    return false;
  }
  const newLevel = Math.min((state.dodgeLevel || 0) + amount, 10);
  const added = newLevel - (state.dodgeLevel || 0);
  state.dodgeLevel = newLevel;
  addLog(`💨 闪避率提升 ${(added * 5).toFixed(0)}%，当前 ${(state.dodgeLevel * 5).toFixed(0)}%`);
  spawnDamageFloat(`+${(added * 5).toFixed(0)}%`, 'dodge');
  return true;
}

function addComboLevel(amount, source = '') {
  const currentChance = Math.min((state.comboLevel || 0) * 5, 40);
  if (currentChance >= 40) {
    const sourceText = source ? `（${source}）` : '';
    addLog(`⚠️ 连击率已达 40%${sourceText}，无法继续提升。`);
    return false;
  }
  const newLevel = Math.min((state.comboLevel || 0) + amount, 8);
  const added = newLevel - (state.comboLevel || 0);
  state.comboLevel = newLevel;
  addLog(`⚡ 连击率提升 ${(added * 5).toFixed(0)}%，当前 ${(state.comboLevel * 5).toFixed(0)}%`);
  spawnDamageFloat(`+${(added * 5).toFixed(0)}%`, 'combo');
  return true;
}

function addExecuteLevel(amount, source = '') {
  const currentChance = Math.min((state.executeLevel || 0) * 5, 40);
  if (currentChance >= 40) {
    const sourceText = source ? `（${source}）` : '';
    addLog(`⚠️ 斩杀率已达 40%${sourceText}，无法继续提升。`);
    return false;
  }
  const newLevel = Math.min((state.executeLevel || 0) + amount, 8);
  const added = newLevel - (state.executeLevel || 0);
  state.executeLevel = newLevel;
  addLog(`🗡️ 斩杀率提升 ${(added * 5).toFixed(0)}%，当前 ${(state.executeLevel * 5).toFixed(0)}%`);
  spawnDamageFloat(`+${(added * 5).toFixed(0)}%`, 'execute');
  return true;
}

function applyCustomDifficultyToCombat() {
    if (state.mode !== 'combat' || !state.combat || !state.combat.enemy) return;
    const c = state.customDifficulty;
    const enemy = state.combat.enemy;
    const name = enemy.name || '';
    const isBoss = name.includes('层主') || state.currentRoom?.type === 'boss';
    const isElite = name.includes('精英') || state.currentRoom?.type === 'elite';
    const base = state.floor * 2 + 4;
    const extraLevel = Math.max(0, state.floor - 10);
    const extraPerLevel = (isBoss ? 0.8 : (isElite ? 0.5 : 0.3)) * (c.enemyExtra || 1);
    const growthFactor = getCustomEnemyGrowthFactor(state.floor);
    enemy.hp = Math.max(1, Math.round(((isBoss ? base + 10 : isElite ? base + 6 : base) * growthFactor) * (c.enemyHp || 1)));
    enemy.maxHp = enemy.hp;
    enemy.attack = Math.max(1, Math.round(((isBoss ? 5 + Math.floor(state.floor / 2) : isElite ? 4 + Math.floor(state.floor / 2) : 3 + Math.floor(state.floor / 2)) * growthFactor) * (c.enemyAtk || 1)));
    const inj = isCustomDifficultyEnabled() ? c : {};
    enemy.thorn = Math.min(5, Math.max(Math.round(extraLevel * extraPerLevel * 0.5), inj.enemyThornInject || 0));
    enemy.dodge = Math.min(30, Math.max(Math.round(extraLevel * extraPerLevel * 0.8), inj.enemyDodgeInject || 0));
    enemy.vampire = Math.min(3, Math.max(Math.round(extraLevel * extraPerLevel * 0.3), inj.enemyVampireInject || 0));
    enemy.combo = Math.min(25, Math.max(Math.round(extraLevel * extraPerLevel * 0.6), inj.enemyComboInject || 0));
    enemy.crit = Math.min(30, Math.max(Math.round(extraLevel * extraPerLevel * 0.7), inj.enemyCritInject || 0));
    enemy.critDamage = 150 + Math.min(50, Math.round(extraLevel * extraPerLevel * 0.5));
    enemy.armor = Math.min(99, Math.max(Math.round(extraLevel * extraPerLevel * 0.5), inj.enemyArmorInject || 0));
}

function loadRecordsFromStorage() {
  try {
    const stored = localStorage.getItem('abyss312_records');
    if (!stored) return;
    const parsed = JSON.parse(stored);
    if (parsed && typeof parsed === 'object') {
      const difficulties = ['easy', 'normal', 'hard', 'hell'];
      difficulties.forEach(diff => {
        if (!parsed[diff]) {
          parsed[diff] = { bestFloor: 0, clears: 0, deaths: 0 };
        } else if (parsed[diff].deaths === undefined) {
          parsed[diff].deaths = 0;
        }
      });
      state.records = parsed;
    }
  } catch (error) {
    console.warn('读取记录失败：', error);
  }
}

function saveRecordsToStorage() {
  try {
    localStorage.setItem('abyss312_records', JSON.stringify(state.records));
  } catch (error) {
    console.warn('保存记录失败：', error);
  }
}

function addPotion(type, amount = 1) {
  if (type === 'strength') {
    state.player.strengthPotions += amount;
    addLog(`你获得了 ${amount} 瓶力量药水。`);
  } else {
    state.player.potions += amount;
    addLog(`你获得了 ${amount} 瓶治疗药水。`);
  }
  return amount;
}

function generateFloorRooms(floor) {
  const rooms = [];
  const custom = state && state.difficulty === 'custom' && isCustomDifficultyEnabled()
    ? normalizeCustomDifficulty(state.customDifficulty)
    : null;
  const defaultCount = 4 + Math.min(2, floor - 1);
  const count = custom && custom.roomCount > 0 ? custom.roomCount : defaultCount;

  for (let i = 0; i < count; i += 1) {
    if (i === count - 1) {
      rooms.push({ type: 'boss' });
    } else {
      const previousType = rooms[rooms.length - 1]?.type;
      // shrine（祭坛）：2.7 新增。经典原本没有祭坛房，但 2D 引擎有现成的祭坛，
      // 而诅咒系统需要一条「献祭生命解除诅咒」的解除途径（规划 §3.5）。
      const pool = ['enemy', 'mirror', 'rest', 'treasure', 'shop', 'event', 'shrine'];
      if (floor > 1) pool.push('elite');
      let available = pool.filter(type => !(type === 'shop' && previousType === 'shop'));
      if (floor === 1 && i === 0) {
        available = available.filter(type => type !== 'shop' && type !== 'rest');
      }
      const picked = available[Math.floor(Math.random() * available.length)];
      rooms.push({ type: picked });
    }
  }
  return rooms;
}

function enterCurrentRoom() {
  state.currentRoom = state.rooms[state.roomIndex];
  if (!state.currentRoom) {
    advanceRoom();
    return;
  }

  if (state._pendingGugugaga) {
    state._pendingGugugaga = false;
    state.currentRoom.type = 'enemy';
    state.currentRoom.isGugugaga = true;
    addLog('咕咕嘎嘎发力了，下一间变成了咕咕嘎嘎！');
  }

  if (state.currentRoom.type === 'boss') {
    state.mode = 'bossPrep';
    state.combat = null;
    return;
  }

  if (state.currentRoom.type === 'enemy' || state.currentRoom.type === 'mirror') {
    startCombat();
  } else {
    state.mode = 'event';
    state.combat = null;
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('door'); } catch (e) { console.warn('[音效] 开门音效播放失败:', e); }
    }
  }
}

function rebuildEnvironmentFromTemplate(env, fallbackFloor) {
    if (!env || !env.name) return null;
    const template = ENVIRONMENT_EFFECTS.find(e => e.name === env.name);
    if (!template) return env;
    const floor = env._floor || fallbackFloor || state.floor || 1;
    const diffScale = env._diffScale || 1;
    const d = template.create(floor, diffScale);
    return {
        name: template.name,
        description: template.description.replace('{value}', d.display),
        values: d.values, displayValue: d.display,
        damageModifier: d.damageModifier || 0,
        onCombatStart: d.onCombatStart || null, onPlayerAttack: d.onPlayerAttack || null,
        onEnemyTurn: d.onEnemyTurn || null, applyTurnEffects: d.applyTurnEffects || null,
        onHeal: d.onHeal || null, onVictory: d.onVictory || null,
        onPlayerDefend: d.onPlayerDefend || null,
        _floor: floor, _diffScale: diffScale
    };
}

function clearTempCombatBonuses() {
    // 玩家侧临时加成清零
    if (state.player) {
        state.player.tempAttackBonus = 0;
        state.player.luckyBonus = 0;
        state.player.critDamageBonus = 0;
        state.player.comboBonus = 0;
        state.player.dodgeBonus = 0;
        state.player.attackPercentMod = 1;
        // 缓慢凋零：恢复战斗开始时的生命上限
        if (state.combat && state.combat.playerMaxHpSnapshot != null) {
            state.player.maxHp = state.combat.playerMaxHpSnapshot;
            state.player.hp = Math.min(state.player.hp, state.player.maxHp);
            state.combat.glassCannonHpSnapshot = null;
        }
    }
    // 敌人侧（敌人对象随战斗销毁，保险起见一并清零）
    if (state.combat && state.combat.enemy) {
        const e = state.combat.enemy;
        e.tempAttackBonus = 0;
        e.dodgeBonus = 0;
        e.critBonus = 0;
        e.critDamageBonus = 0;
        e.comboBonus = 0;
        e.attackPercentMod = 1;
    }
}

function startCombat(isElite = false, forceType = null) {
    // ===== 初始化玩家临时加成（每场战斗前清零） =====
    state.player.tempAttackBonus = 0;
    state.player.luckyBonus = 0;
    state.player.critDamageBonus = 0;
    state.player.comboBonus = 0;
    state.player.dodgeBonus = 0;

    // ===== 获取当前房间类型 =====
    let roomType = state.currentRoom ? state.currentRoom.type : 'enemy';
    const customRuleEffects = getCustomDifficultyRuleEffects();

    // 如果 forceType 指定，覆盖 roomType（用于特殊召唤）
    if (forceType) {
        if (forceType === 'boss') roomType = 'boss';
        else if (forceType === 'elite') roomType = 'elite';
        else if (forceType === 'gugugaga') roomType = 'gugugaga';
        else if (forceType === 'enemy') roomType = 'enemy';
    }

    // ===== 判断是否为咕咕嘎嘎（特殊处理） =====
    let isGugugaga = false;
    if (forceType === 'gugugaga' || (state.currentRoom && state.currentRoom.isGugugaga)) {
        isGugugaga = true;
    }

    // ===== 获取难度修正 =====
    let modifier = difficultyModifiers[state.difficulty] || difficultyModifiers.normal;
    if (state.difficulty === 'custom') {
        const c = normalizeCustomDifficulty(state.customDifficulty);
        modifier = {
            enemyHp: c.enemyHp || 1,
            enemyAtk: c.enemyAtk || 1,
            goldReward: c.goldReward || 1,
            shopCost: c.shopCost || 0,
            restBonus: c.restBonus || 0,
            enemyExtra: c.enemyExtra || 1
        };
    }

    const floor = state.floor;
    const base = floor * 2 + 4;
    const extraLevel = Math.max(0, floor - 10);
    const extraPerLevel = 0.3 * (modifier.enemyExtra || 1);

    // ===== 辅助函数：生成基础敌人属性（与黑暗爪牙一致） =====
    function generateBaseEnemy(hpBase, atkBase, isBoss, isElite) {
        const growthFactor = getCustomEnemyGrowthFactor(floor);
        const hp = Math.max(1, Math.round((hpBase * growthFactor) * modifier.enemyHp * (customRuleEffects.enemyHpMultiplier || 1)));
        const atk = Math.max(1, Math.round((atkBase * growthFactor) * modifier.enemyAtk));
        const extraMult = isBoss ? 0.8 : (isElite ? 0.5 : 0.3);
        const armorMult = (difficultyModifiers[state.difficulty]?.enemyArmor ?? 1);
        const thorn = Math.min(5, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
        const dodge = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.8));
        const vampire = Math.min(3, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.3));
        const combo = Math.min(25, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.6));
        const crit = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.7));
        const critDamage = 150 + Math.min(50, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
        const armor = Math.min(99, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * armorMult * 0.5));
        const injections = getCustomEnemyInjection();
        return {
            hp, atk,
            thorn: Math.max(thorn, injections.thorn),
            dodge: Math.max(dodge, injections.dodge),
            vampire: Math.max(vampire, injections.vampire),
            combo: Math.max(combo, injections.combo),
            crit: Math.max(crit, injections.crit),
            critDamage,
            armor: Math.max(armor, injections.armor)
        };
    }

    // ===== 概率掷骰：必须在生成敌人之前执行 =====
    // 精英化概率 → 咕咕嘎嘎概率，普通敌人房间依次判定
    const custom = state && state.difficulty === 'custom' && isCustomDifficultyEnabled() ? normalizeCustomDifficulty(state.customDifficulty) : null;
    if (!isGugugaga && roomType === 'enemy' && custom && custom.eliteChance > 0 && Math.random() < custom.eliteChance / 100) {
        roomType = 'elite';
    }
    if (!isGugugaga && roomType === 'enemy' && custom && custom.gugugagaChance > 0 && Math.random() < custom.gugugagaChance / 100) {
        isGugugaga = true;
    }

    // ===== 根据房间类型生成敌人 =====
    let enemy = null;
    let isShadowKing = false;
    let shadowKingSealBackup = null; // 用于临时存储被封印的属性

    if (isGugugaga) {
        const gStats = generateBaseEnemy(40, 3, false, false);
        enemy = {
            name: '咕咕嘎嘎',
            hp: gStats.hp, maxHp: gStats.hp, attack: gStats.atk,
            thorn: gStats.thorn, dodge: gStats.dodge, vampire: gStats.vampire,
            combo: gStats.combo, crit: gStats.crit, critDamage: gStats.critDamage,
            armor: gStats.armor,
            firstStrikeReduction: 0, tempAttackBonus: 0, dodgeBonus: 0,
            critBonus: 0, critDamageBonus: 0, comboBonus: 0, attackPercentMod: 1,
            isGugugaga: true
        };
    }

    if (!enemy && roomType === 'mirror') {
      // ----- 镜像房间 -----
      const isMirror = Math.random() < 0.8; // 80% 镜像怪，20% 复制法师
      const attackPercent = isMirror ? 0.4 : 0.75;
      const hpPercent = isMirror ? 0.5 : 0.9;
      const mirrorScale = customRuleEffects.glassCannon ? 0.7 : 1;
      const baseAtk = Math.max(1, Math.round(state.player.attack * attackPercent * (customRuleEffects.glassCannon ? 1.5 : 1)));
      const baseHp = Math.max(1, Math.round(state.player.hp * hpPercent * mirrorScale));
      const injections = getCustomEnemyInjection();
      const extraMult = 0.3;
      const armorMult = (difficultyModifiers[state.difficulty]?.enemyArmor ?? 1);
      const thorn = Math.min(5, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
      const dodge = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.8));
      const vampire = Math.min(3, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.3));
      const combo = Math.min(25, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.6));
      const crit = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.7));
      const critDamage = 150 + Math.min(50, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
      const armor = Math.min(99, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * armorMult * 0.5));
      const name = isMirror ? '镜像怪' : '复制法师';
      enemy = {
          name: name,
          hp: baseHp, maxHp: baseHp, attack: baseAtk,
          thorn: Math.max(thorn, injections.thorn), dodge: Math.max(dodge, injections.dodge),
          vampire: Math.max(vampire, injections.vampire), combo: Math.max(combo, injections.combo),
          crit: Math.max(crit, injections.crit), critDamage,
          armor: Math.max(armor, injections.armor),
          firstStrikeReduction: 0, tempAttackBonus: 0, dodgeBonus: 0,
          critBonus: 0, critDamageBonus: 0, comboBonus: 0, attackPercentMod: 1,
          isMirror: true,
      };
    } else if (roomType === 'boss') {
        // ----- Boss 房间 -----
        const isShadowKing = Math.random() < 0.3; // 30% 影之皇
        if (isShadowKing) {
            const hpBase = base + 10;
            const atkBase = 5 + Math.floor(floor / 2);
            const baseStats = generateBaseEnemy(hpBase, atkBase, true, false);
            enemy = {
                name: '影之皇',
                hp: baseStats.hp, maxHp: baseStats.hp, attack: baseStats.atk,
                thorn: baseStats.thorn, dodge: baseStats.dodge, vampire: baseStats.vampire,
                combo: baseStats.combo, crit: baseStats.crit, critDamage: baseStats.critDamage,
                armor: baseStats.armor,
                firstStrikeReduction: 0, tempAttackBonus: 0, dodgeBonus: 0,
                critBonus: 0, critDamageBonus: 0, comboBonus: 0, attackPercentMod: 1,
                isShadowKing: true,
            };
            // 触发影之皇进场效果
            const roll = Math.random();
            if (roll < 0.3) {
                state.nextDamageIncrease = 40;
                addLog('你被影之皇的深渊能量污染，下次受到的伤害增加40%');
            } else if (roll < 0.6) {
                state.player.shield = 0;
                addLog('你被影之皇的深渊能量污染，护盾值归零');
            } else if (roll < 0.9) {
                shadowKingSealBackup = {
                    luckyLevel: state.luckyLevel || 0,
                    critDamage: state.critDamage || 150,
                    thornLevel: state.thornLevel || 0,
                    vampireLevel: state.vampireLevel || 0,
                    dodgeLevel: state.dodgeLevel || 0,
                    comboLevel: state.comboLevel || 0,
                    executeLevel: state.executeLevel || 0,
                };
                state.luckyLevel = 0;
                state.critDamage = 150;
                state.thornLevel = 0;
                state.vampireLevel = 0;
                state.dodgeLevel = 0;
                state.comboLevel = 0;
                state.executeLevel = 0;
                state.shadowKingSealBackup = shadowKingSealBackup;
                addLog('你被影之皇的深渊能量污染，部分力量被影之皇封印');
            } else {
                addLog('无事发生');
            }
        } else {
            // 正常层主
            const hpBase = base + 10;
            const atkBase = 5 + Math.floor(floor / 2);
            const baseStats = generateBaseEnemy(hpBase, atkBase, true, false);
            enemy = {
                name: `层主 ${floor}`,
                hp: baseStats.hp, maxHp: baseStats.hp, attack: baseStats.atk,
                thorn: baseStats.thorn, dodge: baseStats.dodge, vampire: baseStats.vampire,
                combo: baseStats.combo, crit: baseStats.crit, critDamage: baseStats.critDamage,
                armor: baseStats.armor,
                firstStrikeReduction: 0, tempAttackBonus: 0, dodgeBonus: 0,
                critBonus: 0, critDamageBonus: 0, comboBonus: 0, attackPercentMod: 1,
            };
        }
    } else if (roomType === 'elite') {
        // ----- 精英战 -----
        const elitePool = ['精英守卫', '死尸', '岩浆行者', '影（窃）', '影（附身）', '影（魅）', '死灵法师'];
        let chosen = elitePool[Math.floor(Math.random() * elitePool.length)];
        if (custom && custom.deadBodyChance > 0 && Math.random() < custom.deadBodyChance / 100) {
            chosen = '死尸';
        }
        let hpBase, atkBase;
        switch (chosen) {
            case '精英守卫': hpBase = base + 6; atkBase = 4 + Math.floor(floor / 2); break;
            case '死尸': hpBase = base + 6; atkBase = 4 + Math.floor(floor / 2); break;
            case '岩浆行者': hpBase = base + 6; atkBase = 4 + Math.floor(floor / 2); break;
            case '影（窃）': hpBase = base + 3; atkBase = 3 + Math.floor(floor / 2); break;
            case '影（附身）': hpBase = base - 1; atkBase = 5 + Math.floor(floor / 2) + 2; break;
            case '影（魅）': hpBase = base + 2; atkBase = 3 + Math.floor(floor / 2); break;
            case '死灵法师': hpBase = base + 1; atkBase = 5 + Math.floor(floor / 2) + 2; break;
        }
        const baseStats = generateBaseEnemy(hpBase, atkBase, false, true);
        enemy = {
            name: chosen,
            hp: baseStats.hp, maxHp: baseStats.hp, attack: baseStats.atk,
            thorn: baseStats.thorn, dodge: baseStats.dodge, vampire: baseStats.vampire,
            combo: baseStats.combo, crit: baseStats.crit, critDamage: baseStats.critDamage,
            armor: baseStats.armor,
            firstStrikeReduction: 0, tempAttackBonus: 0, dodgeBonus: 0,
            critBonus: 0, critDamageBonus: 0, comboBonus: 0, attackPercentMod: 1,
        };
        if (chosen === '死尸') { enemy.isDeadBody = true; enemy.thorn = 1; }
        else if (chosen === '岩浆行者') { enemy.isLavaWalker = true; }
        else if (chosen === '影（窃）') { enemy.isShadowThief = true; }
        else if (chosen === '影（附身）') { enemy.isShadowPossess = true; }
        else if (chosen === '影（魅）') { enemy.isShadowCharm = true; }
        else if (chosen === '死灵法师') { enemy.isNecromancer = true; }
    } else if (!enemy) {
        // ----- 普通敌袭（enemy） -----
        const isSkeleton = Math.random() < 0.5; // 50% 骷髅骑兵
        if (isSkeleton) {
            const hpBase = base;
            const atkBase = 3 + Math.floor(floor / 2);
            const baseStats = generateBaseEnemy(hpBase, atkBase, false, false);
            enemy = {
                name: '骷髅骑兵',
                hp: baseStats.hp, maxHp: baseStats.hp, attack: baseStats.atk,
                thorn: baseStats.thorn, dodge: 50, vampire: baseStats.vampire,
                combo: 40, crit: 40, critDamage: 150,
                armor: baseStats.armor,
                firstStrikeReduction: 0, tempAttackBonus: 0, dodgeBonus: 0,
                critBonus: 0, critDamageBonus: 0, comboBonus: 0, attackPercentMod: 1,
            };
        } else {
            const hpBase = base;
            const atkBase = 3 + Math.floor(floor / 2);
            const baseStats = generateBaseEnemy(hpBase, atkBase, false, false);
            enemy = {
                name: '黑暗爪牙',
                hp: baseStats.hp, maxHp: baseStats.hp, attack: baseStats.atk,
                thorn: baseStats.thorn, dodge: baseStats.dodge, vampire: baseStats.vampire,
                combo: baseStats.combo, crit: baseStats.crit, critDamage: baseStats.critDamage,
                armor: baseStats.armor,
                firstStrikeReduction: 0, tempAttackBonus: 0, dodgeBonus: 0,
                critBonus: 0, critDamageBonus: 0, comboBonus: 0, attackPercentMod: 1,
            };
        }
    }

    // ===== 设置战斗环境 =====
    state.combat = { enemy, turn: 1 };
    state.combat.playerMaxHpSnapshot = state.player.maxHp;
    if (customRuleEffects.glassCannon) {
        state.combat.glassCannonHpSnapshot = state.player.maxHp;
        state.player.maxHp = Math.max(1, Math.round(state.player.maxHp * 0.7));
        state.player.hp = Math.min(state.player.hp, state.player.maxHp);
    }
    state.combat.environment = state.environment ? rebuildEnvironmentFromTemplate(state.environment, state.floor) : null;

    // 初始化攻击百分比修正
    state.player.attackPercentMod = 1;
    enemy.attackPercentMod = 1;
    const env = state.combat.environment;
    if (env && typeof env.onCombatStart === 'function') {
        env.onCombatStart(state.player, enemy);
        if (env.values) {
            const bonusText = Object.entries(env.values)
                .filter(([k, v]) => v !== 0)
                .map(([k, v]) => `${k}: +${(v * 100).toFixed(0)}%`)
                .join(', ');
            if (bonusText) {
                console.log(`环境效果“${env.name}”已生效：${bonusText}`);
            }
        }
    }

    // 玩家闪避：上限 50%
    state.player.dodge = Math.min(50, ((state.dodgeLevel || 0) * 5) + (state.player.dodgeBonus || 0));
    state.player.dodgeBonus = 0;
    // 玩家暴击率：上限 100%
    state.player.lucky = Math.min(100, ((state.luckyLevel || 0) * 10) + (state.player.luckyBonus || 0));
    state.player.luckyBonus = 0;
    // 玩家连击：上限 40%
    state.player.combo = Math.min(40, ((state.comboLevel || 0) * 5) + (state.player.comboBonus || 0));
    state.player.comboBonus = 0;
    // 敌人闪避：上限 30%
    enemy.dodge = Math.min(30, (enemy.dodge || 0) + (enemy.dodgeBonus || 0));
    enemy.dodgeBonus = 0;
    // 敌人暴击率：上限 30%
    enemy.crit = Math.min(30, (enemy.crit || 0) + (enemy.critBonus || 0));
    enemy.critBonus = 0;
    // 敌人连击：上限 25%
    enemy.combo = Math.min(25, (enemy.combo || 0) + (enemy.comboBonus || 0));
    enemy.comboBonus = 0;
    // 敌人减伤：上限 99%（百分比，受到的攻击按此比例减免）
    enemy.armor = Math.min(99, (enemy.armor || 0) + (enemy.armorBonus || 0));
    enemy.armorBonus = 0;

    state.mode = 'combat';
    state.heroSkillBonus = 0;
    state.heroPendingHeal = 0;
    state.isFirstAttack = true;
    state.comboCount = 0;
    state.executeCount = 0;
    state.dodgeCount = 0;
    state.critCount = 0;

    addLog(`${enemy.name} 出现在你面前。`);

    // 战斗开始音效：Boss 专属号角 / 精英战鼓 / 镜像诡异音 / 普通战鼓号角
    // （战斗 BGM 场景由 render() 内 syncScene 按房间类型自动切换）
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try {
        if (roomType === 'boss') AbyssAudio.sfx('boss');
        else if (roomType === 'elite') AbyssAudio.sfx('elite');
        else if (roomType === 'mirror') AbyssAudio.sfx('mirror');
        else AbyssAudio.sfx('battleStart');
      } catch (error) {
        console.warn('[音效] 战斗开始音效播放失败:', error);
      }
    }

    if (state.hero?.skill?.onCombatStart) {
        state.hero.skill.onCombatStart();
    }

    // 命运轮盘效果（保留）
    if (state.hasFateWheel) {
        if (Math.random() < 0.5) {
            state.player.shield += 20;
            addLog(`🎡 命运轮盘：获得 20 点护盾！`);
            spawnDamageFloat(20, 'shield');
        } else {
            state.player.hp = Math.max(1, state.player.hp - 5);
            addLog(`🎡 命运轮盘：扣除 5 点生命...`);
            spawnDamageFloat(5, 'damage');
        }
        state.hasFateWheel = false;
    }

    render();
}

function applyCombatDebuffs() {
    // 灼烧（岩浆行者）
    if (state.burnRounds > 0) {
        const damage = 3;
        const maxHpLoss = 1;
        state.player.hp = Math.max(1, state.player.hp - damage);
        state.player.maxHp = Math.max(1, state.player.maxHp - maxHpLoss);
        if (state.player.hp > state.player.maxHp) state.player.hp = state.player.maxHp;
        addLog(`你被岩浆行者残留的灼烧所伤，生命-${damage}，生命上限-${maxHpLoss}`);
        state.burnRounds--;
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('burn'); } catch (e) { console.warn('[音效] 灼烧音效播放失败:', e); }
        }
    }
    // 魅惑（影·魅）
    if (state.charmRounds > 0) {
        state.charmRounds--;
        if (state.charmRounds === 0) {
            state.damageReduction = 0;
            addLog('魅惑效果已消失');
        }
    }
}

function handleEnemyDefeat(enemy) {
    const env = state.combat && state.combat.environment ? state.combat.environment : {};
    addLog(`${enemy.name} 被击败。`);
    // 击败音效：Boss 用号角，普通敌人用胜利动机
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try {
        const sfxType = state.currentRoom?.type === 'boss' ? 'boss' : 'victory';
        AbyssAudio.sfx(sfxType);
      } catch (error) {
        console.warn('[音效] 胜利音效播放失败:', error);
      }
    }
    if (env && typeof env.onVictory === 'function') {
        env.onVictory(state.player, enemy);
    }
    clearTempCombatBonuses();   // ← 出口清理（胜利）

    // 影之皇特殊处理（仅在击败时触发）
    if (state.combat && state.combat.enemy && state.combat.enemy.isShadowKing) {
        // 1. 如果有封印备份，恢复原值
        if (state.shadowKingSealBackup) {
            const backup = state.shadowKingSealBackup;
            state.luckyLevel = backup.luckyLevel;
            state.critDamage = backup.critDamage;
            state.thornLevel = backup.thornLevel;
            state.vampireLevel = backup.vampireLevel;
            state.dodgeLevel = backup.dodgeLevel;
            state.comboLevel = backup.comboLevel;
            state.executeLevel = backup.executeLevel;
            state.shadowKingSealBackup = null;
            addLog('能力反还');
        }
        // 2. 全属性 +5%（至少+1 或 +5%）
        const applyPercent = 1.05;
        
        // 数值型属性：至少+1
        function applyMin1(value) {
            const result = Math.round(value * applyPercent);
            return value === 0 ? 1 : Math.max(result, value + 1);
        }
        // 百分比型属性：至少+5%（按等级计算，1级=5%）
        function applyMin5(value, max) {
            const result = Math.round(value * applyPercent);
            return value === 0 ? 1 : Math.min(Math.max(result, value + 1), max);
        }
        
        state.player.hp = Math.min(applyMin1(state.player.hp), state.player.maxHp * 2);
        state.player.maxHp = applyMin1(state.player.maxHp);
        state.player.attack = applyMin1(state.player.attack);
        state.player.shield = applyMin1(state.player.shield);
        state.player.gold = applyMin1(state.player.gold);
        state.player.xp = applyMin1(state.player.xp || 0);
        
        state.luckyLevel = Math.min(applyMin5(state.luckyLevel || 0, 10), 10);
        state.critDamage = Math.round((state.critDamage || 150) * applyPercent);
        if (state.critDamage === 150) state.critDamage = 155; // 保底+5
        state.thornLevel = applyMin1(state.thornLevel || 0);
        state.vampireLevel = applyMin1(state.vampireLevel || 0);
        state.dodgeLevel = Math.min(applyMin5(state.dodgeLevel || 0, 10), 10);
        state.comboLevel = Math.min(applyMin5(state.comboLevel || 0, 8), 8);
        state.executeLevel = Math.min(applyMin5(state.executeLevel || 0, 8), 8);

        state.player.hp = Math.min(state.player.hp, state.player.maxHp);
        addLog('影之皇被击败，深渊回应了你，全属性提升5%！');
    }

    // ===== 精英怪物技能（击败后触发） =====
    // 岩浆行者：灼烧
    if (enemy.isLavaWalker) {
        state.burnRounds = 3;
        addLog('击败岩浆行者，你被灼烧缠身，接下来3回合每回合损失3生命和1生命上限');
    }
    // 影（窃）：窃取金币
    if (enemy.isShadowThief && state.player.gold > 0) {
        const lost = Math.floor(state.player.gold * 0.15);
        state.player.gold -= lost;
        addLog(`你击败了影(窃)，但失去了 ${lost} 金币`);
    }
    // 影（附身）：下次受伤增加
    if (enemy.isShadowPossess) {
        state.nextDamageIncrease = 30;
        addLog('你击败了影（附身），但被其附身，下次受到的伤害增加30%');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('curse'); } catch (e) { console.warn('[音效] 诅咒音效播放失败:', e); }
        }
    }
    // 影（魅）：魅惑
    if (enemy.isShadowCharm) {
        state.charmRounds = 3;
        state.damageReduction = 10;
        addLog('你击败了影（魅），但被其魅惑，之后3回合伤害减少10%');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('curse'); } catch (e) { console.warn('[音效] 诅咒音效播放失败:', e); }
        }
    }

    // 死灵法师：影响下一个房间（移到死亡判断内部）
    if (state.combat && state.combat.enemy && state.combat.enemy.isNecromancer) {
        const nextIndex = state.roomIndex + 1;
        if (nextIndex < state.rooms.length) {
            const nextRoom = state.rooms[nextIndex];
            if (nextRoom.type !== 'enemy' && nextRoom.type !== 'elite') {
                nextRoom.type = Math.random() < 0.5 ? 'enemy' : 'elite';
            }
            addLog('下一个房间被死灵法师影响');
        }
    }

    let goldMultiplier = difficultyModifiers[state.difficulty]?.goldReward || 1;
    if (state.difficulty === 'custom') {
        goldMultiplier = normalizeCustomDifficulty(state.customDifficulty).goldReward || 1;
    }
    let goldGain = Math.max(1, Math.round((8 + state.floor) * goldMultiplier));
    if (state.hasDoubleGold) {
        goldGain = Math.round(goldGain * 1.5);
        addLog('💰 双倍金币生效！');
    }
    state.player.gold += goldGain;
    addLog(`你获得了 ${goldGain} 金币。`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('coin'); } catch (e) { console.warn('[音效] 金币音效播放失败:', e); }
    }
    if (state.hero?.skill?.onVictory) {
        state.hero.skill.onVictory();
    }
    let xpGain = Math.max(1, Math.round((5 + state.floor) * (state.hasExpBoost ? 1.5 : 1)));
    state.player.xp = (state.player.xp || 0) + xpGain;
    addLog(`⭐ 你获得了 ${xpGain} 点经验。`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('xp'); } catch (e) { console.warn('[音效] 经验音效播放失败:', e); }
    }
    if (state.currentRoom.type === 'boss') {
        state.endOptions = getEndOptions();
        state.rewardOptions = buildRewardOptions();
        state.mode = 'bossVictory';
        addLog('你击败了 Boss，先选择一个奖励。');
    } else {
        state.mode = 'reward';
        state.rewardOptions = buildRewardOptions();
    }
    render();
}

function attackEnemy() {
    if (state.mode !== 'combat' || !state.combat) return;
    const env = state.combat.environment || {};
    const enemy = state.combat.enemy;
    const customRuleEffects = getCustomDifficultyRuleEffects();

    // 计算基础伤害
    let damage = Math.max(1, state.player.attack
        + Math.floor(Math.random() * 3)
        + (state.player.tempAttackBonus || 0));
    damage = Math.max(1, Math.round(damage * (customRuleEffects.playerAttackMultiplier || 1)));
    // 魅惑减伤（影·魅）
    if (state.damageReduction > 0) {
        damage = Math.max(1, Math.round(damage * (1 - state.damageReduction / 100)));
        // 注：damageReduction 为整数百分比，如 10 表示减少 10%
    }
    // 应用攻击百分比修正（虚弱之雾、能量涌动等）
    if (state.environment) {
      // 检查是否有攻击百分比修正（由环境效果的 applyTurnEffects 设置）
      if (state.player.attackPercentMod !== undefined && state.player.attackPercentMod !== 1) {
        damage = Math.max(1, Math.round(damage * state.player.attackPercentMod));
      }
    }

    // 敌人闪避（基础 + 环境加成，读 enemy.dodgeBonus）
    const enemyDodge = (enemy.dodge || 0) + (enemy.dodgeBonus || 0);
    if (enemyDodge > 0 && Math.random() < enemyDodge / 100) {
        addLog(`💨 ${enemy.name} 闪避了你的攻击！`);
        spawnDamageFloat('闪避!', 'dodge');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('dodge');
          } catch (error) {
            console.warn('[音效] 闪避音效播放失败:', error);
          }
        }
        enemyTurn();
        return;
    }

    let usedHeroSkillBonus = false;

    // 玩家暴击（基础 + 环境加成，读 player.luckyBonus / player.critDamageBonus）
    const luckyChance = Math.min((state.luckyLevel || 0) * 10 + (state.player.luckyBonus || 0), 100);
    if (luckyChance > 0 && Math.random() < luckyChance / 100) {
        const critMultiplier = ((state.critDamage || 150) + (state.player.critDamageBonus || 0)) / 100;
        damage = Math.round(damage * critMultiplier);
        state.critCount = (state.critCount || 0) + 1;
        addLog(`💥 暴击！造成 ${damage} 点伤害！（${(state.critDamage || 150) + (state.player.critDamageBonus || 0)}% 伤害）`);
        spawnDamageFloat('暴击!', 'crit');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('crit');
          } catch (error) {
            console.warn('[音效] 暴击音效播放失败:', error);
          }
        }
    }

    // 敌人减伤：受到的攻击按百分比减免（与闪避、荆棘同源，上限 99%）
    const enemyArmor = (enemy.armor || 0) + (enemy.armorBonus || 0);
    if (enemyArmor > 0 && damage > 1) {
        const reduced = Math.max(1, Math.round(damage * (1 - enemyArmor / 100)));
        if (reduced < damage) {
            addLog(`🛡️ ${enemy.name} 的减伤抵消了 ${damage - reduced} 点伤害！`);
            damage = reduced;
        }
    }

    if (customRuleEffects.oneHitKill) {
        damage = Math.max(damage, enemy.hp + 1);
        addLog(`💥 一击必杀：本次攻击直接压至 ${damage} 点，足以击穿敌人防线。`);
    }

    if (state.pendingAttackBoost > 0) {
        damage += state.pendingAttackBoost;
        addLog(`力量药水的效果增强了本次攻击，额外造成 ${state.pendingAttackBoost} 点伤害。`);
        state.pendingAttackBoost = 0;
    }

    if (state.heroSkillBonus > 0) {
        const bonusAmount = state.heroSkillBonus;
        damage += bonusAmount;
        addLog(`英雄主动技能生效，额外造成 ${bonusAmount} 点伤害。`);
        usedHeroSkillBonus = true;
        state.heroSkillBonus = 0;
        state.heroSkillUsed = true;
    }

    if (state.hero?.skill?.onAttack) {
        damage = state.hero.skill.onAttack(damage, state.combat.turn);
    }

    if (state.heroPendingHeal > 0) {
      let healAmount = state.heroPendingHeal;
      const env = state.combat.environment;
      if (env && typeof env.onHeal === 'function') {
          healAmount = env.onHeal(healAmount);
      }
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + healAmount);
      addLog(`英雄技能恢复了 ${healAmount} 点生命。`);
      state.heroPendingHeal = 0;
    }

    // 应用环境伤害修正（厄运等）
    if (state.environment && state.environment.damageModifier) {
      const mod = state.environment.damageModifier;
      damage = Math.round(damage * (1 + mod));
      if (mod !== 0) {
        addLog(`环境效果使伤害 ${mod > 0 ? '增加' : '减少'} ${Math.abs(mod * 100).toFixed(1)}%`);
      }
    }

    enemy.hp -= damage;
    addLog(`你挥出 ${damage} 点伤害。`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try {
        AbyssAudio.sfx('attack');
      } catch (error) {
        console.warn('[音效] 攻击音效播放失败:', error);
      }
    }

    if (enemy.isGugugaga && enemy.hp > 0) {
        state.gugugagaAttackCount = (state.gugugagaAttackCount || 0) + 1;
        if (state.gugugagaAttackCount >= 2) {
            state._pendingGugugaga = true;
            addLog('咕咕嘎嘎发力了，下一间房间将被替换为咕咕嘎嘎！');
            spawnDamageFloat('咕咕嘎嘎!', 'relic');
        }
    }

    // 敌人荆棘反弹
    const enemyThorn = enemy.thorn || 0;
    if (enemyThorn > 0 && damage > 0) {
        const thornDamage = Math.min(enemyThorn, Math.max(1, Math.round(damage * 0.3)));
        if (DEV_MODE.godMode) {
            addLog(`🛡️ 无敌模式：免疫 ${enemy.name} 的荆棘反弹 ${thornDamage} 点伤害！`);
        } else {
            state.player.hp -= thornDamage;
            state.player.hp = Math.max(0, state.player.hp);
            addLog(`🌿 ${enemy.name} 的荆棘反弹 ${thornDamage} 点伤害！`);
        }
        spawnDamageFloat(thornDamage, 'damage');
        if (state.player.hp <= 0 && state.hasTotem) {
            state.player.hp = 1;
            state.hasTotem = false;
            addLog(`🪬 不死图腾触发！你以 1 点生命存活下来！`);
            spawnDamageFloat('🪬 不死!', 'heal');
            if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
              try { AbyssAudio.sfx('revive'); } catch (e) { console.warn('[音效] 图腾音效播放失败:', e); }
            }
        }
        if (state.player.hp <= 0) {
            state.gameOver = true;
            state.mode = 'gameover';
            addLog('你在深渊中倒下了。');
            clearTempCombatBonuses();   // ← 出口清理
            updateRecords(false);
            render();
            return;
        }
    }

    // 连击判定（基础 + 环境加成，读 player.comboBonus）
    const comboChance = Math.min((state.comboLevel || 0) * 5 + (state.player.comboBonus || 0), 40);
    let isCombo = false;
    if (state.isFirstAttack && state.hasFirstAttackCombo) {
        isCombo = true;
        state.isFirstAttack = false;
        addLog(`⚡ 双刃匕首效果触发！首次攻击必定连击！`);
    } else if (comboChance > 0 && Math.random() < comboChance / 100) {
        isCombo = true;
    }
    if (isCombo) {
        let comboDamagePercent = 0.5 + (state.comboDamageBonus || 0) / 100;
        const comboDamage = Math.max(1, Math.round(damage * comboDamagePercent));
        enemy.hp -= comboDamage;
        state.comboCount = (state.comboCount || 0) + 1;
        addLog(`⚡ 连击！额外造成 ${comboDamage} 点伤害！（${Math.round(comboDamagePercent * 100)}% 伤害）`);
        spawnDamageFloat(comboDamage, 'combo');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('combo'); } catch (e) { console.warn('[音效] 连击音效播放失败:', e); }
        }
    }
    if (state.isFirstAttack) {
        state.isFirstAttack = false;
    }

    // 敌人连击反击
    const enemyCombo = enemy.combo || 0;
    if (enemyCombo > 0 && enemy.hp > 0 && Math.random() < enemyCombo / 100) {
        const comboCounterDmg = Math.max(1, Math.round(enemy.attack * 0.4));
        if (DEV_MODE.godMode) {
            addLog(`🛡️ 无敌模式：免疫 ${enemy.name} 的连击反击 ${comboCounterDmg} 点伤害！`);
        } else {
            state.player.hp -= comboCounterDmg;
            state.player.hp = Math.max(0, state.player.hp);
            addLog(`⚡ ${enemy.name} 连击反击！造成 ${comboCounterDmg} 点伤害！`);
        }
        spawnDamageFloat(comboCounterDmg, 'damage');
        if (state.player.hp <= 0 && state.hasTotem) {
            state.player.hp = 1;
            state.hasTotem = false;
            addLog(`🪬 不死图腾触发！你以 1 点生命存活下来！`);
            spawnDamageFloat('🪬 不死!', 'heal');
            if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
              try { AbyssAudio.sfx('revive'); } catch (e) { console.warn('[音效] 图腾音效播放失败:', e); }
            }
        }
        if (state.player.hp <= 0) {
            state.gameOver = true;
            state.mode = 'gameover';
            addLog('你在深渊中倒下了。');
            clearTempCombatBonuses();   // ← 出口清理
            updateRecords(false);
            render();
            return;
        }
    }

    // 斩杀判定
    const executeChance = Math.min((state.executeLevel || 0) * 5, 40);
    const threshold = state.executeThreshold || 0.3;
    const enemyHpPercent = enemy.hp / (enemy.maxHp || enemy.hp + 1);
    if (executeChance > 0 && enemy.hp > 0 && enemyHpPercent <= threshold) {
        if (Math.random() < executeChance / 100) {
            enemy.hp = 0;
            state.executeCount = (state.executeCount || 0) + 1;
            addLog(`🗡️ 斩杀触发！秒杀了 ${enemy.name}！（斩杀线 ${Math.round(threshold * 100)}%）`);
            spawnDamageFloat('💀斩杀!', 'execute');
            if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
              try { AbyssAudio.sfx('execute'); } catch (e) { console.warn('[音效] 斩杀音效播放失败:', e); }
            }
            if (state.hasKillScythe) {
                state.player.attack += 1;
                addLog(`🗡️ 斩杀之镰：攻击力 +1，当前攻击 ${state.player.attack}`);
                spawnDamageFloat(1, 'attack');
            }
        }
    }

    // 玩家吸血
    if ((state.vampireLevel || 0) > 0) {
      let heal = state.vampireLevel;
      const env = state.combat.environment;
      if (env && typeof env.onHeal === 'function') {
          heal = env.onHeal(heal);
      }
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      addLog(`🩸 吸血恢复 ${heal} 点生命。`);
      spawnDamageFloat(heal, 'heal');
    }

    if (usedHeroSkillBonus) {
        state.heroSkillBonus = 0;
        state.heroSkillUsed = true;
    }

    spawnDamageFloat(damage, 'attack');
    const btns = document.querySelectorAll('.action-button');
    btns.forEach(btn => {
        if (btn.textContent.includes('攻击')) {
            btn.classList.add('hit-flash');
            setTimeout(() => btn.classList.remove('hit-flash'), 300);
        }
    });

    // ===== 环境：玩家攻击钩子 =====
    if (env && typeof env.onPlayerAttack === 'function') {
        env.onPlayerAttack(state.player, enemy);
    }

    // 死尸·尸变（攻击触发）
    if (enemy.isDeadBody && damage > 0 && enemy.hp > 0) {
        if (Math.random() < 0.75) {
            // 扣属性（单局内）
            state.player.maxHp = Math.max(1, state.player.maxHp - 2);
            state.player.hp = Math.min(state.player.hp, state.player.maxHp);
            state.player.attack = Math.max(0, state.player.attack - 1);
            addLog('💀 尸变！生命上限 -2，攻击 -1！');
            spawnDamageFloat('💀 -2HP -1ATK', 'damage');
        } else {
            state.player.gold += 100;
            addLog('💰 这么幸运？你获得了 100 金币！');
            spawnDamageFloat('💰 +100', 'gold');
        }
    }
    // 应用跨战斗 debuff（灼烧、魅惑）
    applyCombatDebuffs();
    // ===== 检查敌人是否死亡 =====
    if (enemy.hp <= 0) {
        handleEnemyDefeat(enemy);
        return;
    }

    enemyTurn();
}

function defend() {
  if (state.mode !== 'combat' || !state.combat) return;
  state.player.shield += 3;
  const env = state.combat.environment;
  if (env && typeof env.onPlayerDefend === 'function') {
    env.onPlayerDefend(state.player);
  }
  if (state.hero?.skill?.onDefend) {
    state.hero.skill.onDefend();
  }
  addLog('你举盾防御，护盾增加。');
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('block');
    } catch (error) {
      console.warn('[音效] 格挡音效播放失败:', error);
    }
  }
  
  setTimeout(() => {
    spawnDamageFloat(3, 'shield');
  }, 50);
  // 死尸·尸变（防御触发）
  if (state.combat && state.combat.enemy && state.combat.enemy.isDeadBody) {
      if (Math.random() < 0.5) {
          state.player.maxHp = Math.max(1, state.player.maxHp - 2);
          state.player.hp = Math.min(state.player.hp, state.player.maxHp);
          state.player.attack = Math.max(0, state.player.attack - 1);
          addLog('💀 尸变触发！生命上限 -2，攻击 -1！');
          spawnDamageFloat('💀 -2HP -1ATK', 'damage');
      } else {
          state.player.gold += 100;
          addLog('💰 尸变反噬：你获得了 100 金币！');
          spawnDamageFloat('💰 +100', 'gold');
      }
  }

  enemyTurn();
}

function usePotion() {
  if (state.mode !== 'combat' || !state.combat) return;
  if (state.player.potions <= 0) {
    addLog('你没有治疗药水了。');
    return;
  }
  state.player.potions -= 1;
  let healAmount = 8;
  const env = state.combat.environment;
  if (env && typeof env.onHeal === 'function') {
    healAmount = env.onHeal(healAmount);
  }
  state.player.hp = Math.min(state.player.maxHp, state.player.hp + healAmount);
  addLog(`你喝下治疗药水，恢复了 ${healAmount} 点生命。`);
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('potion');
    } catch (error) {
      console.warn('[音效] 药水音效播放失败:', error);
    }
  }
  
  document.getElementById('playerHp').classList.remove('low');
  
  setTimeout(() => {
    spawnDamageFloat(healAmount, 'heal');
  }, 50);
  
  enemyTurn();
}

function restoreHeroSkillBinding(hero) {
  const h = hero || state.hero;
  if (!h || !h.id) return false;
  const src = (window.heroOptions || []).find(x => x.id === h.id);
  if (!src || !src.skill) return false;
  // 直接引用英雄表里的 skill：英雄表是常量，代码里从不就地修改它，
  // 现有各处的手写重绑也都是这么赋值的。
  h.skill = src.skill;
  return true;
}

function activateHeroSkill() {
  if (state.mode !== 'combat' || !state.combat) {
    addLog('只能在战斗中使用主动技能。');
    render();
    return;
  }
  if (!state.hero?.skill?.active) {
    addLog('当前英雄没有可用的主动技能。');
    render();
    return;
  }
  if (state.heroSkillUsed) {
    addLog('本层战斗主动技能已使用。');
    render();
    return;
  }
  // 兜底：哪条恢复路径漏了重绑，都在这里补一次
  if (typeof state.hero.skill.active.execute !== 'function') restoreHeroSkillBinding();
  if (typeof state.hero.skill.active.execute !== 'function') {
    // 以前这里没有 else，直接掉到函数末尾 —— 按钮在、点了没反应、日志也没有。
    // 宁可明说一句，也不要让玩家对着一个死按钮猜。
    addLog(`「${state.hero.skill.active.name || '主动技能'}」的技能数据丢失了（存档不保存函数），请重新选择英雄。`);
    render();
    return;
  }
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('skill');
    } catch (error) {
      console.warn('[音效] 技能音效播放失败:', error);
    }
  }
  const consumeTurn = state.hero.skill.active.execute() !== false;
  state.heroSkillUsed = true;
  render();
  if (consumeTurn) {
    enemyTurn();
  }
}

function prepareStrengthPotion() {
  if (state.mode !== 'bossPrep') return;
  // 3.0 批2 · B3：2D 接管时不存在「Boss 前界面」，也不存在「下一回合」——
  // 力量药水在 2D 里是**进战斗房自动喝一瓶、本房间攻击 ×1.25**（见 战斗2D.js 的 buildLevel）。
  // 所以这条回合制路径直接返回：不再写 pendingAttackBoost（引擎从不读它，写进去就是死字段）。
  try {
    if (window.经典2D && typeof window.经典2D.active === 'function' && window.经典2D.active()) return;
  } catch (e) { /* 忽略 */ }
  if (state.player.strengthPotions <= 0) {
    addLog('你没有力量药水可使用。');
    return;
  }
  if (state.pendingAttackBoost > 0) {
    addLog('力量药水已经准备，无法再次使用。');
    return;
  }
  state.player.strengthPotions -= 1;
  state.pendingAttackBoost = 3;
  addLog('你在开战前饮下了力量药水，下一回合攻击力将提升。');
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try { AbyssAudio.sfx('potion'); } catch (e) { console.warn('[音效] 药水音效播放失败:', e); }
  }
}

function enemyTurn() {
    const enemy = state.combat.enemy;
    const env = state.combat.environment || {};
    const customRuleEffects = getCustomDifficultyRuleEffects();

    // 玩家闪避（基础 + 环境加成，读 player.dodgeBonus）
    const dodgeChance = Math.min((state.dodgeLevel || 0) * 5 + (state.player.dodgeBonus || 0), 50);
    if (dodgeChance > 0 && Math.random() < dodgeChance / 100) {
        state.dodgeCount = (state.dodgeCount || 0) + 1;
        addLog(`💨 你闪避了 ${enemy.name} 的攻击！`);
        spawnDamageFloat('闪避!', 'dodge');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('dodge');
          } catch (error) {
            console.warn('[音效] 闪避音效播放失败:', error);
          }
        }
        state.combat.turn += 1;
        render();
        return;
    }
    // 重置攻击百分比修正，由 applyTurnEffects 重新设置
    state.player.attackPercentMod = 1;
    if (enemy) enemy.attackPercentMod = 1;
    // 环境回合效果
    if (env && typeof env.applyTurnEffects === 'function') {
        env.applyTurnEffects(state.player, enemy);
    }
    if (env && typeof env.onEnemyTurn === 'function') {
        env.onEnemyTurn(state.player, enemy);
    }

    // ===== 环境效果可能将敌人生命降至0，立即判定死亡 =====
    if (enemy.hp <= 0) {
        addLog(`${enemy.name} 被环境之力击溃。`);
        handleEnemyDefeat(enemy);
        return;
    }

    // 基础攻击力 + 环境临时加成（虚弱之雾最低1）
    let adjustedAttack = Math.max(1, enemy.attack + (enemy.tempAttackBonus || 0));
    adjustedAttack = Math.max(1, Math.round(adjustedAttack * (customRuleEffects.enemyAttackMultiplier || 1)));

    // 应用攻击百分比修正（虚弱之雾、能量涌动等）
    if (state.environment && state.combat && state.combat.enemy) {
      if (state.combat.enemy.attackPercentMod !== undefined && state.combat.enemy.attackPercentMod !== 1) {
        adjustedAttack = Math.max(1, Math.round(adjustedAttack * state.combat.enemy.attackPercentMod));
      }
    }

    // 猎人本能减伤（首回合）
    if (enemy.firstStrikeReduction > 0 && state.combat.turn === 1) {
        adjustedAttack = Math.max(1, adjustedAttack - enemy.firstStrikeReduction);
    }

    if (customRuleEffects.oneHitKill) {
        adjustedAttack = Math.max(adjustedAttack, state.player.hp + 1);
        addLog(`💥 一击必杀：敌人以 ${adjustedAttack} 点伤害直接压制你。`);
    }

    // 敌人暴击（基础 + 环境加成，读 enemy.critBonus / enemy.critDamageBonus）
    const enemyCrit = (enemy.crit || 0) + (enemy.critBonus || 0);
    if (enemyCrit > 0 && Math.random() < enemyCrit / 100) {
        const critMultiplier = ((enemy.critDamage || 150) + (enemy.critDamageBonus || 0)) / 100;
        adjustedAttack = Math.round(adjustedAttack * critMultiplier);
        addLog(`💥 ${enemy.name} 暴击！造成 ${adjustedAttack} 点伤害！（${Math.round((enemy.critDamage || 150) + (enemy.critDamageBonus || 0))}% 伤害）`);
        spawnDamageFloat('暴击!', 'crit');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('crit');
          } catch (error) {
            console.warn('[音效] 暴击音效播放失败:', error);
          }
        }
    }

    // 护盾减伤
    let remainingAttack = adjustedAttack;
    let shieldAbsorbed = 0;
    if (state.player.shield > 0) {
        shieldAbsorbed = Math.min(state.player.shield, remainingAttack);
        state.player.shield -= shieldAbsorbed;
        remainingAttack -= shieldAbsorbed;
        addLog(`🛡️ 护盾吸收了 ${shieldAbsorbed} 点伤害。`);
    }

    // 应用环境伤害修正（厄运等）
    let damage = 0;
    if (remainingAttack > 0) {
        damage = remainingAttack;
        if (state.environment && state.environment.damageModifier) {
          const mod = state.environment.damageModifier;
          damage = Math.round(damage * (1 + mod));
          if (mod !== 0) {
            addLog(`环境效果使伤害 ${mod > 0 ? '增加' : '减少'} ${Math.abs(mod * 100).toFixed(1)}%`);
          }
        }
        if (DEV_MODE.godMode) {
            // 无敌模式：免疫所有伤害
            addLog(`🛡️ 无敌模式：免疫 ${enemy.name} 的 ${damage} 点伤害！`);
        } else {
            state.player.hp -= damage;
            state.player.hp = Math.max(0, state.player.hp);
            addLog(`${enemy.name} 攻击了你，造成 ${damage} 点伤害。`);
        }
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('hurt');
          } catch (error) {
            console.warn('[音效] 受伤音效播放失败:', error);
          }
        }
    } else {
        addLog(`${enemy.name} 的攻击被护盾完全抵挡！`);
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('block');
    } catch (error) {
      console.warn('[音效] 格挡音效播放失败:', error);
    }
  }
    }

    // 敌人吸血
    if (enemy.vampire && enemy.vampire > 0 && damage > 0) {
        const healAmount = enemy.vampire;
        enemy.hp = Math.min(enemy.maxHp, enemy.hp + healAmount);
        addLog(`🩸 ${enemy.name} 吸血恢复了 ${healAmount} 点生命！`);
        spawnDamageFloat(healAmount, 'heal');
    }

    // 不死图腾判定
    if (state.player.hp <= 0 && state.hasTotem) {
        state.player.hp = 1;
        state.hasTotem = false;
        addLog(`🪬 不死图腾触发！你以 1 点生命存活下来！`);
        spawnDamageFloat('🪬 不死!', 'heal');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('revive'); } catch (e) { console.warn('[音效] 图腾音效播放失败:', e); }
        }
    }

    // 玩家荆棘反伤
    if ((state.thornLevel || 0) > 0 && remainingAttack > 0) {
        const thornDmg = state.thornLevel;
        state.combat.enemy.hp -= thornDmg;
        addLog(`🌿 荆棘反弹 ${thornDmg} 点伤害！`);
        spawnDamageFloat(thornDmg, 'thorn');
        if (state.combat.enemy.hp <= 0) {
            addLog(`${state.combat.enemy.name} 被荆棘反伤击败！`);
            handleEnemyDefeat(state.combat.enemy);
            return;
        }
    }

    // 生命护盾
    if (state.hasLifeShield) {
        state.player.shield += 2;
        addLog('🛡️ 生命护盾获得 2 点护盾。');
    }

    playScreenShake();

    if (damage > 0) {
        spawnDamageFloat(damage, 'damage');
    }
    if (shieldAbsorbed > 0 && damage === 0) {
        spawnDamageFloat(shieldAbsorbed, 'shield');
    }

    if (state.player.hp <= state.player.maxHp * 0.3) {
        document.getElementById('playerHp').classList.add('low');
    }

    // 玩家死亡判定
    if (state.player.hp <= 0) {
        state.gameOver = true;
        state.mode = 'gameover';
        addLog('你在深渊中倒下了。');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('defeat');
          } catch (error) {
            console.warn('[音效] 失败音效播放失败:', error);
          }
        }
        clearTempCombatBonuses();   // ← 出口清理（死亡）
        updateRecords(false);
        document.querySelector('.app-shell').style.background = 'rgba(255,0,0,0.1)';
        setTimeout(() => document.querySelector('.app-shell').style.background = '', 500);
        render();
        return;
    }

    state.combat.turn += 1;
    render();
}

function chooseReward(index) {
  if (state.mode !== 'reward' && state.mode !== 'bossVictory') return;
  const reward = state.rewardOptions[index];
  if (!reward) return;
  reward.apply();
  addLog(`你选择了：${reward.label}`);
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('reward');
    } catch (error) {
      console.warn('[音效] 奖励音效播放失败:', error);
    }
  }

  const label = reward.label;
  setTimeout(() => {
    if (label.includes('生命上限')) {
      spawnDamageFloat(4, 'heal');
    } else if (label.includes('护盾')) {
      spawnDamageFloat(3, 'shield');
    } else if (label.includes('攻击')) {
      spawnDamageFloat(1, 'attack');
    } else if (label.includes('金币')) {
      spawnDamageFloat(12, 'gold');
    } else if (label.includes('药水')) {
      spawnDamageFloat(1, 'heal');
    }
  }, 50);

  const healFromRecover = countRelic('恢复之心') * 2 + countRelic('回声之环') * 1;
  if (healFromRecover > 0) {
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + healFromRecover);
    addLog(`战斗胜利触发的恢复效果，额外恢复 ${healFromRecover} 点生命。`);
  }
  if (state.mode === 'bossVictory') {
    state.rewardOptions = [];
    if (state.endOptions.length > 0) {
      render();
      return;
    }
    state.mode = 'event';
    advanceRoom();
    return;
  }
  state.rewardOptions = [];
  state.mode = 'event';
  advanceRoom();
}

function chooseEvent(index) {
  if (state.mode !== 'eventChoice') return;
  const eventOption = state.eventOptions[index];
  if (!eventOption) {
    console.warn('事件选项不存在');
    state.eventOptions = [];
    state.mode = 'event';
    advanceRoom();
    return;
  }
  
  // 安全检查：如果 apply 不存在，尝试重新绑定
  if (typeof eventOption.apply !== 'function') {
    console.warn('事件选项缺少 apply 方法，尝试重新绑定:', eventOption.label);
    const allEvents = getRandomEvent();
    const matched = allEvents.find(e => e.label === eventOption.label);
    if (matched && typeof matched.apply === 'function') {
      eventOption.apply = matched.apply;
    } else {
      // 无法修复，跳过
      addLog(`⚠️ 事件 "${eventOption.label}" 无法执行，继续前进`);
      state.eventOptions = [];
      state.mode = 'event';
      advanceRoom();
      return;
    }
  }
  
  try {
    eventOption.apply();
  } catch (err) {
    console.error(`事件 "${eventOption.label}" 执行失败:`, err);
    addLog(`⚠️ 事件 "${eventOption.label}" 执行出错，继续前进。`);
  }
  state.eventOptions = [];
  if (state.mode === 'eventChoice') {
    state.mode = 'event';
  }
}

function buildRewardOptions() {
  const custom = state && state.difficulty === 'custom' ? normalizeCustomDifficulty(state.customDifficulty) : null;
  const desiredCount = custom ? custom.rewardCount : 3;

  const pool = [
    { label: '攻击 +1', apply: () => { state.player.attack += 1; } },
    { label: '生命上限 +4', apply: () => { state.player.maxHp += 4; state.player.hp += 4; } },
    { label: '护盾 +3', apply: () => { state.player.shield += 3; } },
    { label: '治疗药水 +1', apply: () => { addPotion('heal', 1); } },
    { label: '力量药水', apply: () => { addPotion('strength', 1); } },
    { label: '金币 +12', apply: () => { state.player.gold += 12; } },
    { label: '暴击 +10%', apply: () => { addLuckyLevel(1, '战斗奖励'); }, 
      available: () => (state.luckyLevel || 0) < 10 },
    { label: '暴击伤害 +5%', apply: () => { state.critDamage = (state.critDamage || 150) + 5; addLog(`💢 暴击伤害提升至 ${state.critDamage}%`); spawnDamageFloat('+5%', 'crit'); } },
    { label: '荆棘 +1', apply: () => { state.thornLevel = (state.thornLevel || 0) + 1; addLog('荆棘+1'); } },
    { label: '吸血 +1', apply: () => { state.vampireLevel = (state.vampireLevel || 0) + 1; addLog('吸血+1'); } },
    { label: '闪避 +5%', apply: () => { addDodgeLevel(1, '战斗奖励'); },
      available: () => (state.dodgeLevel || 0) < 10 },
    { label: '连击 +5%', apply: () => { addComboLevel(1, '战斗奖励'); },
      available: () => (state.comboLevel || 0) < 8 },
    { label: '斩杀 +5%', apply: () => { addExecuteLevel(1, '战斗奖励'); },
      available: () => (state.executeLevel || 0) < 8 },
  ];
  
  const availablePool = pool.filter(item => {
    if (item.available) return item.available();
    return true;
  });
  
  const options = [];
  // 从可用池补位;若所有候选都已选中,无法凑满,直接退出(防止死循环卡死)
  while (options.length < Math.max(2, desiredCount) && availablePool.length > 0) {
    const missing = availablePool.filter(item => !options.some(o => o.label === item.label));
    if (missing.length === 0) break;
    const candidate = missing[Math.floor(Math.random() * missing.length)];
    options.push(candidate);
  }
  return options;
}

const SHOP_ITEMS_COMMON = [
  { label: '治疗药水', cost: 10, rarity: 'common', maxPurchase: 20, desc: '立刻获得 1 瓶治疗药水，随时按 L 回复生命。', apply: () => { addPotion('heal', 1); } },
  { label: '力量药水', cost: 18, rarity: 'common', maxPurchase: 20, desc: '立刻获得 1 瓶力量药水，下一场战斗攻击大幅提升。', apply: () => { addPotion('strength', 1); } },
  { label: '护盾药剂', cost: 12, rarity: 'common', maxPurchase: 20, desc: '获得 4 点护盾，优先抵扣伤害。', apply: () => { state.player.shield += 4; addLog('你喝下护盾药剂，获得 4 点护盾。'); } },
  { label: '锐利之刃', cost: 20, rarity: 'common', maxPurchase: 20, desc: '攻击力永久 +2。', apply: () => { state.player.attack += 2; addLog('你磨砺了武器，攻击力提高 2。'); } },
  { label: '生命宝石', cost: 22, rarity: 'common', maxPurchase: 20, desc: '生命上限 +3 并立刻回复 3 点。', apply: () => { state.player.maxHp += 3; state.player.hp += 3; addLog('生命宝石提升了你的生命上限 3 点。'); } },
];

const SHOP_ITEMS_RARE = [
  { label: '巨力药剂', cost: 25, rarity: 'rare', maxPurchase: 5, desc: '攻击 +2，并回复 5 点生命。', apply: () => { state.player.attack += 2; state.player.hp = Math.min(state.player.maxHp, state.player.hp + 5); addLog('你使用了巨力药剂，攻击提高 2 并恢复 5 点生命。'); } },
  { label: '勇者铠甲', cost: 30, rarity: 'rare', maxPurchase: 5, desc: '生命上限 +8 并立刻回复 8 点。', apply: () => { state.player.maxHp += 8; state.player.hp += 8; addLog('你装备了勇者铠甲，生命上限提高 8 点。'); } },
  { label: '灵能徽章', cost: 28, rarity: 'rare', maxPurchase: 5, desc: '攻击 +1，并获得 3 点护盾。', apply: () => { state.player.attack += 1; state.player.shield += 3; addLog('你戴上了灵能徽章，攻击提高 1 并获得 3 点护盾。'); } },
  { label: '龙鳞护盾', cost: 35, rarity: 'rare', maxPurchase: 5, desc: '获得 10 点护盾。', apply: () => { state.player.shield += 10; addLog('你举起了龙鳞护盾，获得 10 点护盾！'); } },
  { label: '暗影披风', cost: 32, rarity: 'rare', maxPurchase: 5, desc: '护盾 +5，攻击 +1。', apply: () => { state.player.shield += 5; state.player.attack += 1; addLog('你披上了暗影披风，护盾+5，攻击+1。'); } },
  { label: '生命之源', cost: 38, rarity: 'rare', maxPurchase: 5, desc: '生命上限 +10 并立刻回复 10 点。', apply: () => { state.player.maxHp += 10; state.player.hp += 10; addLog('你融合了生命之源，生命上限+10！'); } },
  { label: '治愈圣典', cost: 36, rarity: 'rare', maxPurchase: 5, desc: '生命上限 +5，并回复 12 点生命。', apply: () => { state.player.maxHp += 5; state.player.hp = Math.min(state.player.maxHp, state.player.hp + 12); addLog('你阅读了治愈圣典，生命上限+5，恢复 12 点生命。'); } },
];

function buildShopOptions() {
  if (!state.shopPurchaseCount) {
    state.shopPurchaseCount = {};
  }

  // 从模块级目录现算：expCost 与 cost 同值（内核既有规则），限购加上运行时加成
  const withBonus = (it) => Object.assign({}, it, {
    expCost: it.cost,
    maxPurchase: it.maxPurchase + (state.shopLimitBonus || 0)
  });
  const common = SHOP_ITEMS_COMMON.map(withBonus);
  const rare = SHOP_ITEMS_RARE.map(withBonus);

  const availableCommon = common.filter(item => {
    const count = state.shopPurchaseCount[item.label] || 0;
    return count < item.maxPurchase;
  });

  const availableRare = rare.filter(item => {
    const count = state.shopPurchaseCount[item.label] || 0;
    return count < item.maxPurchase;
  });

  const options = [];

  if (availableRare.length > 0) {
    const shuffledRare = [...availableRare].sort(() => Math.random() - 0.5);
    const rareCount = Math.min(2, shuffledRare.length);
    for (let i = 0; i < rareCount; i++) {
      options.push(shuffledRare[i]);
    }
  }

  if (availableCommon.length > 0) {
    const shuffledCommon = [...availableCommon].sort(() => Math.random() - 0.5);
    let commonAdded = 0;
    for (let i = 0; i < shuffledCommon.length && commonAdded < 2; i++) {
      if (!options.some(item => item.label === shuffledCommon[i].label)) {
        options.push(shuffledCommon[i]);
        commonAdded++;
      }
    }
  }

  // 补位到 4 个商品;若剩余可购商品全部已上架,无法凑满 4 个,直接退出(防止死循环卡死)
  while (options.length < 4) {
    const allAvailable = [...availableCommon, ...availableRare];
    if (allAvailable.length === 0) break;
    const missing = allAvailable.filter(item => !options.some(o => o.label === item.label));
    if (missing.length === 0) break;
    const fallback = missing[Math.floor(Math.random() * missing.length)];
    options.push(fallback);
  }

  return options.sort((a, b) => (a.rarity === 'rare' ? -1 : 1));
}

function getShopItemCost(option) {
  let modifier = difficultyModifiers[state.difficulty] || difficultyModifiers.normal;
  if (state.difficulty === 'custom') {
    modifier = { shopCost: normalizeCustomDifficulty(state.customDifficulty).shopCost };
  }
  const discount = countRelic('商人眼光') * 2;
  const cost = option.cost + (modifier.shopCost || 0) - discount;
  return Math.max(0, cost); // 最低为0（免费），但不低于0
}

function getEndOptions() {
  const options = [];
  if (state.floor >= 3) {
    options.push({
      id: 'normal',
      title: '普通结局',
      description: '在胜利后结束冒险，带着战利品离开深渊。'
    });
  }
  if (state.relics.length >= 5) {
    options.push({
      id: 'relic',
      title: '遗物结局',
      description: '凭借手中遗物封印深渊，获得特殊结局。'
    });
  }
  if (state.difficulty === 'hell' && state.floor >= 3) {
    options.push({
      id: 'hell',
      title: '地狱结局',
      description: '在地狱难度下通关 3 层后获得最高难度结局。'
    });
  }
  if (state.player.gold >= 120) {
    options.push({
      id: 'rich',
      title: '富豪结局',
      description: '积累大量财富后，你选择带走黄金与荣耀，离开深渊。'
    });
  }
  if (state.floor >= 4) {
    options.push({
      id: 'conqueror',
      title: '征服者结局',
      description: '深渊已被你征服，证明你的无上勇气。'
    });
  }
  if (state.hero?.id === 'sage' && state.relics.length >= 3) {
    options.push({
      id: 'sage',
      title: '贤者结局',
      description: '你以智慧与魔力战胜深渊，成为传说中的贤者。'
    });
  }
  if (state.hero?.id === 'guardian' && countRelic('神圣庇护') > 0) {
    options.push({
      id: 'guardian',
      title: '守护者结局',
      description: '你守护深渊，成为坚不可摧的存在。'
    });
  }
  if (state.hero?.id === 'ranger' && state.player.gold >= 80) {
    options.push({
      id: 'ranger',
      title: '游侠结局',
      description: '你带着战利品与故事离开深渊，成为传说中的游侠。'
    });
  }
  if (state.hero?.id === 'mage' && state.floor >= 3) {
    options.push({
      id: 'mage',
      title: '法师结局',
      description: '你以奥术力量征服深渊，成为传说中的法师。'
    });
  }
  if (state.hero?.id === 'berserker' && state.player.hp <= state.player.maxHp / 2) {
    options.push({
      id: 'berserker',
      title: '狂战士结局',
      description: '你在半血状态下爆发，成为无法阻挡的狂战士。'
    });
  }
  // ⚠️ 门槛从 100 层下调到 10 层：实时战斗下 100 层几乎不可能达到，
  //    这条"策略大师"实际上等于永远解锁不了（第 5 条"没有胜利感"的元凶之一）。
  //    10 层是一个中期强度玩家能摸到的目标 —— 与 getConditionEntries() 必须同步改。
  if (state.floor >= 10) {
    options.push({
      id: 'strategy_master',
      title: '策略大师',
      description: '通关第 10 层后，你成为深渊中的策略大师。'
    });
  }
  if (state.player.gold >= 150) {
    options.push({
      id: 'treasure',
      title: '宝藏结局',
      description: '你在深渊中发现无尽宝藏，选择带走一切财富。'
    });
  }
  if (countRelic('恢复之心') > 0 && countRelic('商人眼光') > 0) {
    options.push({
      id: '双生结局',
      title: '双生结局',
      description: '你不仅善战还能善于交易，成为深渊传说。'
    });
  }
  return options;
}

function getConditionEntries() {
  return [
    {
      title: '第 3 层通关',
      description: '击败第 3 层 Boss 后即可选择结束冒险。',
      progress: `当前层：第 ${state.floor} 层`,
      achieved: state.floor >= 3
    },
    {
      title: '遗物结局',
      description: '收集 5 件遗物后可选择特殊遗物结局。',
      progress: `已收集遗物：${state.relics.length} / 5`, 
      achieved: state.relics.length >= 5
    },
    {
      title: '地狱结局',
      description: '在地狱难度下通关 3 层后可达成最高难度结局。',
      progress: `当前进度：${state.difficulty === 'hell' ? `第 ${state.floor} 层` : state.difficulty}`,
      achieved: state.difficulty === 'hell' && state.floor >= 3
    },
    {
      title: '富豪结局',
      description: '累计金币达到 120 后，可选择带着财富离开深渊。',
      progress: `当前金币：${state.player.gold} / 120`,
      achieved: state.player.gold >= 120
    },
    {
      title: '征服者结局',
      description: '闯过第 4 层后，可选择成为深渊的征服者。',
      progress: `当前层：第 ${state.floor} 层`,
      achieved: state.floor >= 4
    },
    {
      title: '贤者结局',
      description: '贤者在深渊中以智慧与魔力成就传说。',
      progress: `当前英雄：${state.hero?.name || '无'}`,
      achieved: state.hero?.id === 'sage' && state.relics.length >= 3
    },
    {
      title: '守护者结局',
      description: '守护者在深渊中巩固防御，成为坚不可摧的存在。',
      progress: `当前英雄：${state.hero?.name || '无'}`,
      achieved: state.hero?.id === 'guardian' && countRelic('神圣庇护') > 0
    },
    {
      title: '游侠结局',
      description: '游侠在深渊中搜刮财富，带着传奇归来。',
      progress: `当前英雄：${state.hero?.name || '无'} · 当前金币：${state.player.gold} / 80`,
      achieved: state.hero?.id === 'ranger' && state.player.gold >= 80
    },
    {
      title: '法师结局',
      description: '法师通过奥术力量征服深渊，成为传奇。',
      progress: `当前英雄：${state.hero?.name || '无'}`,
      achieved: state.hero?.id === 'mage' && state.floor >= 3
    },
    {
      title: '狂战士结局',
      description: '在濒死边缘爆发，成为深渊中的狂战士。',
      progress: `当前英雄：${state.hero?.name || '无'} · 生命低于 50%：${state.player.hp <= state.player.maxHp / 2 ? '是' : '否'}`,
      achieved: state.hero?.id === 'berserker' && state.player.hp <= state.player.maxHp / 2
    },
    {
      title: '宝藏结局',
      description: '你带着巨额宝藏离开深渊。',
      progress: `当前金币：${state.player.gold} / 150`,
      achieved: state.player.gold >= 150
    },
    {
      title: '策略大师',
      description: '通关第 10 层后，可解锁策略大师结局。',
      progress: `当前层：第 ${state.floor} 层 / 10`,
      achieved: state.floor >= 10
    },
    {
      title: '双生结局',
      description: '同时拥有恢复之心和商人眼光时，可触发独特结局。',
      progress: `已拥有：${countRelic('恢复之心') ? '恢复之心' : ''}${countRelic('恢复之心') && countRelic('商人眼光') ? '，' : ''}${countRelic('商人眼光') ? '商人眼光' : ''}`,
      achieved: countRelic('恢复之心') > 0 && countRelic('商人眼光') > 0
    }
  ];
}

function getRelicOptions(ignoreBlacklist = false) {
  // ⚠️ 这里原来调 loadTrialUnlocks() —— 试炼关停（P5）时那个函数已被删除，
  //    但调用点漏了，于是**任何抽取遗物的路径都会抛 ReferenceError**：
  //    选增益「遗物侥幸」、精英/Boss 房掉遗物，玩家看到的是"点了没反应"。
  //    试炼专属的两件遗物（试炼之刃 / 深渊之心）按规划 §3.4 在新版一并移除，
  //    所以正确的修法是**删掉这段解锁依赖**，而不是把函数补回来。
  const customBlacklist = getCustomRelicBlacklist();
  // 基础遗物列表
  const baseRelics = [
    { label: '战斗怒火', description: '每次攻击造成额外 1 点伤害。', rarity: 'common', apply: () => { state.player.attack += 1; } },
    { label: '恢复之心', description: '战斗胜利后恢复 2 点生命（可叠加）。', rarity: 'common', apply: () => { /* effect handled separately */ } },
    { label: '商人眼光', description: '商店商品价格降低 2 金币（可叠加）。', rarity: 'rare', apply: () => { /* effect handled separately */ } },
    { label: '猎人本能', description: '敌人首回合伤害降低 1 点（可叠加）。', rarity: 'rare', apply: () => { /* effect handled separately */ } },
    { label: '神圣庇护', description: '每次休整回复额外 2 点生命（可叠加）。', rarity: 'rare', apply: () => { /* effect handled separately */ } },
    { label: '幸运硬币', description: '获得时立刻获得 10 金币。', rarity: 'common', apply: () => { state.player.gold += 10; addLog('幸运硬币给予了你 10 金币。'); } },
    { label: '坚固护符', description: '获得时立刻获得 3 点护盾。', rarity: 'common', apply: () => { state.player.shield += 3; addLog('坚固护符为你提供了 3 点护盾。'); } },
    { label: '生命结晶', description: '获得时永久增加 6 点生命上限并恢复 6 点生命。', rarity: 'rare', apply: () => { state.player.maxHp += 6; state.player.hp = Math.min(state.player.maxHp, state.player.hp + 6); addLog('生命结晶提升了你的生命上限并恢复生命。'); } },
    { label: '铁卫纹章', description: '获得时永久增加 1 点攻击。', rarity: 'rare', apply: () => { state.player.attack += 1; addLog('铁卫纹章使你的攻击力提升。'); } },
    { label: '回声之环', description: '每次战斗胜利后额外恢复 1 点生命（可叠加）。', rarity: 'rare', apply: () => { /* effect handled separately */ } },
    { label: '狂战之心',description: '连击率 +5%，连击伤害 +10%（可叠加）。',rarity: 'rare',apply: () => { if ((state.comboLevel || 0) >= 8) {addLog('连击率已达上限40%，狂战之心无法生效。');return;}addComboLevel(1, '遗物：狂战之心');state.comboDamageBonus = (state.comboDamageBonus || 0) + 10;addLog(`狂战之心：连击伤害 +10%，当前连击伤害 ${(50 + (state.comboDamageBonus || 0))}%`);}},
    { label: '双刃匕首', description: '连击率 +5%，首次攻击必定连击（可叠加）。', rarity: 'rare', apply: () => { addComboLevel(1, '遗物：双刃匕首');state.hasFirstAttackCombo = true;addLog(`双刃匕首：首次攻击必定连击！`);} },
    { label: '猎杀标记', description: '斩杀线提升至 50%（不可叠加，出现概率低）。', rarity: 'legendary', apply: () => { state.executeThreshold = 0.5;addLog(`猎杀标记：斩杀线提升至 50%！`);} },
    { label: '完美之刃', description: '闪避 +10%，连击 +10%，斩杀 +10%（出现概率低）。',rarity: 'legendary', apply: () => { let anyApplied = false;if ((state.dodgeLevel || 0) < 10) {addDodgeLevel(2, '遗物：完美之刃');anyApplied = true;} else {addLog('闪避率已达上限50%');}if ((state.comboLevel || 0) < 8) {addComboLevel(2, '遗物：完美之刃');anyApplied = true;} else {addLog('连击率已达上限40%');}if ((state.executeLevel || 0) < 8) {const currentExecuteLevel = state.executeLevel || 0;const newLevel = Math.min(currentExecuteLevel + 2, 8);const added = newLevel - currentExecuteLevel;state.executeLevel = newLevel;addLog(`斩杀率提升 ${(added * 5).toFixed(0)}%，当前 ${(state.executeLevel * 5).toFixed(0)}%`);} else {addLog('斩杀率已达上限40%');}if (anyApplied) {addLog(`完美之刃：属性全面提升！`);} else {addLog('完美之刃：所有属性均已达到上限，遗物无效。');}}},
    { label: '不死图腾', description: '致命伤害保留 1 血（触发后消失，需重新获取，出现概率低）。',rarity: 'legendary',apply: () => { state.hasTotem = true; addLog(`不死图腾：你获得了一次免死机会！`);} },
    { label: '斩杀之镰', description: '斩杀成功后，本场战斗攻击 +1（可叠加）。', rarity: 'rare', apply: () => { state.hasKillScythe = true;addLog(`斩杀之镰：斩杀成功后攻击 +1！`);} },
    { label: '命运轮盘', description: '战斗开始时 50% 获得 20 护盾，50% 扣除 5 生命（出现概率低）。',  rarity: 'legendary', apply: () => { state.hasFateWheel = true;addLog(`命运轮盘已装备！`);}},
  ];

  // （试炼永久解锁在 P5 已随试炼关停整体移除：原来的
  //   `if (unlocks.unlockedRelics.includes('trial_blade'))` 与 `'abyss_heart'`
  //   两个分支连带删除 —— 它们依赖的 loadTrialUnlocks 已不存在，
  //   而这两件遗物本身就是"试炼专属"，新版不再产出。）

  if (!ignoreBlacklist && customBlacklist.length && isCustomDifficultyEnabled()) {
    return baseRelics.filter(relic => {
      const label = String(relic.label || '').toLowerCase();
      return !customBlacklist.some(name => label.includes(String(name).toLowerCase()));
    });
  }
  return baseRelics;
}

function relicDisplayName(label) {
  try {
    if (window.经典2D && typeof window.经典2D.relicDisplayName === 'function') {
      return window.经典2D.relicDisplayName(label) || label;
    }
  } catch (e) { /* 忽略：翻译失败就退回原名，绝不因为翻译问题丢遗物 */ }
  return label;
}

function chooseRelic(index, advance = true) {
  const relic = getRelicOptions()[index];
  if (!relic) return;
  state.relics.push(relic);
  addLog(`你获得了遗物：${relicDisplayName(relic.label)}`);
  relic.apply();

  setTimeout(() => {
    const label = relic.label;
    if (label === '生命结晶' || label === '勇者铠甲') {
      spawnDamageFloat(6, 'heal');
    } else if (label === '坚固护符' || label === '灵能徽章') {
      spawnDamageFloat(3, 'shield');
    } else if (label === '战斗怒火' || label === '铁卫纹章') {
      spawnDamageFloat(1, 'attack');
    } else if (label === '幸运硬币') {
      spawnDamageFloat(10, 'gold');
    } else {
      spawnDamageFloat('✨', 'relic');
    }
  }, 50);

  if (advance) {
    advanceRoom();
  }
}

function getRandomRelicByRarity() {
  const relics = getRelicOptions();
  const custom = state && state.difficulty === 'custom' && isCustomDifficultyEnabled()
    ? normalizeCustomDifficulty(state.customDifficulty)
    : null;

  // 稀有度权重配置
  const weights = {
    'common': custom ? (custom.commonWeight || 10) : 10,
    'rare': custom ? (custom.rareWeight || 5) : 5,
    'legendary': custom ? (custom.legendaryWeight || 1) : 1
  };

  const blacklist = custom ? getCustomRelicBlacklist() : [];
  const available = relics.filter(relic => {
    if (!blacklist.length) return true;
    const label = String(relic.label || '').toLowerCase();
    return !blacklist.some(name => label.includes(String(name).toLowerCase()));
  });

  const pool = available.length > 0 ? available : relics;
  if (pool.length === 0) {
    // 遗物池为空（如自定义难度黑名单清空）：兜底返回基础遗物列表，避免返回 undefined
    return getRelicOptions(false)[0] || { label: '未知遗物', rarity: 'common', apply: () => {} };
  }
  let totalWeight = 0;
  pool.forEach(r => {
    totalWeight += weights[r.rarity] || 5;
  });

  let random = Math.random() * totalWeight;
  for (const relic of pool) {
    const w = weights[relic.rarity] || 5;
    random -= w;
    if (random <= 0) {
      return relic;
    }
  }
  return pool[pool.length - 1];
}

function chooseRelicByRarity(advance = true) {
  const relic = getRandomRelicByRarity();
  if (!relic) return;

  state.relics.push(relic);
  addLog(`你获得了遗物：${relicDisplayName(relic.label)}`);
  relic.apply();
  
  setTimeout(() => {
    const label = relic.label;
    if (label === '生命结晶' || label === '勇者铠甲') {
      spawnDamageFloat(6, 'heal');
    } else if (label === '坚固护符' || label === '灵能徽章') {
      spawnDamageFloat(3, 'shield');
    } else if (label === '战斗怒火' || label === '铁卫纹章') {
      spawnDamageFloat(1, 'attack');
    } else if (label === '幸运硬币') {
      spawnDamageFloat(10, 'gold');
    } else {
      spawnDamageFloat('✨', 'relic');
    }
  }, 50);
  
  if (advance) {
    advanceRoom();
  }
}

const BONUS_POOL = [
    { id: 'start_shield', title: '初始护盾', description: '开局获得 5 点额外护盾', apply: () => { state.player.shield += 5; } },
    { id: 'start_hp', title: '生命强化', description: '开局生命上限 +5', apply: () => { state.player.maxHp += 5; state.player.hp += 5; } },
    { id: 'start_attack', title: '攻击强化', description: '开局攻击 +2', apply: () => { state.player.attack += 2; } },
    { id: 'start_potion', title: '药水优势', description: '开局获得 1 瓶额外治疗药水', apply: () => { addPotion('heal', 1); } },
    { id: 'start_gold', title: '财富起点', description: '开局获得 15 金币', apply: () => { state.player.gold += 15; } },
    { id: 'start_relic', title: '遗物预感', description: '开局获得一件随机遗物', apply: () => { chooseRelicByRarity(false); } },
    { id: 'start_potions2', title: '药剂充足', description: '开局获得 2 瓶额外治疗药水', apply: () => { addPotion('heal', 2); } },
    { id: 'start_luck', title: '幸运开端', description: '开局获得 20 金币', apply: () => { state.player.gold += 20; } },
    { id: 'start_toughness', title: '铁血体质', description: '开局生命上限 +8', apply: () => { state.player.maxHp += 8; state.player.hp += 8; } },
    { id: 'start_relic2', title: '遗物侥幸', description: '开局获得两件随机遗物', apply: () => { chooseRelicByRarity(false); chooseRelicByRarity(false); } },
    { id: 'start_shield2', title: '坚韧护盾', description: '开局获得 8 点护盾', apply: () => { state.player.shield += 8; } },
    { id: 'start_heal', title: '活力冲刺', description: '开局恢复 10 点生命', apply: () => { state.player.hp = Math.min(state.player.maxHp, state.player.hp + 10); } },
    { id: 'start_power', title: '战斗冲锋', description: '开局攻击 +3', apply: () => { state.player.attack += 3; } },
    { id: 'start_explorer', title: '探索者', description: '开局获得 10 金币和 1 瓶治疗药水', apply: () => { state.player.gold += 10; addPotion('heal', 1); } },
    { id: 'start_fortify', title: '防御强化', description: '开局获得 3 点额外护盾和 2 点攻击', apply: () => { state.player.shield += 3; state.player.attack += 2; } },
    { id: 'start_vigor', title: '生命活力', description: '开局生命上限 +6 并恢复 6 点生命', apply: () => { state.player.maxHp += 6; state.player.hp += 6; } },
    { id: 'crit_damage', title: '致命打击', description: '暴击伤害 +20%', apply: () => { state.critDamage = (state.critDamage || 150) + 20; addLog(`💢 暴击伤害提升至 ${state.critDamage}%`); spawnDamageFloat('+20%', 'crit'); } },
    { id: 'vampire', title: '吸血之刃', description: '攻击时恢复 2 点生命', apply: () => { state.vampireLevel = (state.vampireLevel || 0) + 1; addLog('获得吸血之刃，攻击恢复2点生命'); spawnDamageFloat(2, 'vampire'); } },
    { id: 'thorn', title: '荆棘护甲', description: '受到攻击反弹 2 点伤害', apply: () => { state.thornLevel = (state.thornLevel || 0) + 1; addLog('获得荆棘护甲，反弹2点伤害'); spawnDamageFloat(2, 'thorn'); } },
    { id: 'life_shield', title: '生命护盾', description: '每间战斗房开始获得 2 点护盾', apply: () => { state.hasLifeShield = true; addLog('获得生命护盾，每间战斗房开始 +2 护盾'); } },
    { id: 'double_gold', title: '双倍金币', description: '战斗金币 +50%', apply: () => { state.hasDoubleGold = true; addLog('获得双倍金币'); } },
    { id: 'exp_boost', title: '经验加成', description: '获得额外经验', apply: () => { state.hasExpBoost = true; addLog('获得经验加成'); } },
    { id: 'lucky', title: '会心一击', description: '暴击率 +10%', apply: () => { addLuckyLevel(1, '开局增益'); } },
    { id: 'ancient_bless', title: '古神眷顾', description: '古老祭坛25%不扣血,15%双倍遗物,1%四倍遗物', apply: () => { state.hasAncientBless = true; addLog('获得古神眷顾'); } },
    { id: 'lucky2', title: '暴击强化', description: '暴击率 +10%', apply: () => { addLuckyLevel(1, '开局增益'); } },
    { id: 'thorn2', title: '荆棘强化', description: '反弹伤害 +1', apply: () => { state.thornLevel = (state.thornLevel || 0) + 1; addLog('反弹伤害+1'); spawnDamageFloat(1, 'thorn'); } },
    { id: 'vampire2', title: '吸血强化', description: '吸血 +1', apply: () => { state.vampireLevel = (state.vampireLevel || 0) + 1; addLog('吸血+1'); spawnDamageFloat(1, 'vampire'); } },
    { id: 'dodge', title: '闪避之舞', description: '闪避率 +5%', apply: () => { addDodgeLevel(1, '开局增益'); } },
    { id: 'combo', title: '连击之刃', description: '连击率 +5%', apply: () => { addComboLevel(1, '开局增益'); } },
    { id: 'execute', title: '斩杀之心', description: '斩杀率 +5%', apply: () => { addExecuteLevel(1, '开局增益'); } },
];

function getBonusChoices() {
  // ⚠️ 必须 copy 再打乱：BONUS_POOL 现在是模块级常量，原地 sort 会把它永久打乱
  //    （图鉴按这个池子列条目，顺序会跟着乱跳）。
  const allBonuses = BONUS_POOL.slice();
  const shuffled = allBonuses.sort(() => Math.random() - 0.5);

  // ==== 暴露全量列表供测试使用 ====
  window.__ALL_BONUSES = allBonuses;

  return shuffled.slice(0, 3);
}

function buyFromShop(index) {
  if (state.mode !== 'shop') return;
  const option = state.shopOptions[index];
  if (!option) return;
  
  if (!state.shopPurchaseCount) {
    state.shopPurchaseCount = {};
  }

  const purchaseCount = state.shopPurchaseCount[option.label] || 0;
  const maxPurchase = option.maxPurchase || (option.rarity === 'rare' ? 5 : 20);
  
  if (purchaseCount >= maxPurchase) {
    addLog(`⚠️ ${option.label} 已售罄！（限购 ${maxPurchase} 次）`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try {
        AbyssAudio.sfx('error');
      } catch (error) {
        console.warn('[音效] 音效播放失败:', error);
      }
    }
    state.shopOptions = buildShopOptions();
    scheduleRender();
    return;
  }

  const goldCost = getShopItemCost(option);
  const expCost = option.expCost || option.cost;
  
  if (goldCost < 0) {
    const refund = Math.abs(goldCost);
    state.player.gold += refund;
    addLog(`💰 商店倒贴你 ${refund} 金币！${option.label} 白送还赚钱！`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try {
        AbyssAudio.sfx('coin');
      } catch (error) {
        console.warn('[音效] 音效播放失败:', error);
      }
    }
    option.apply();
    state.shopPurchaseCount[option.label] = purchaseCount + 1;
    state.shopOptions = buildShopOptions();
    scheduleRender();
    return;
  }
  
  if (goldCost === 0) {
    addLog(`${option.label} 免费获得！`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('reward');
    } catch (error) {
      console.warn('[音效] 奖励音效播放失败:', error);
    }
  }
    option.apply();
    state.shopPurchaseCount[option.label] = purchaseCount + 1;
    state.shopOptions = buildShopOptions();
    scheduleRender();
    return;
  }
  
  let payWithGold = false;
  let payWithExp = false;
  
  if (state.player.gold >= goldCost) {
    payWithGold = true;
  } else if (state.player.xp >= expCost) {
    payWithExp = true;
  } else {
    addLog(`金币不足（需 ${goldCost}），经验也不足（需 ${expCost}），无法购买。`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try {
        AbyssAudio.sfx('error');
      } catch (error) {
        console.warn('[音效] 音效播放失败:', error);
      }
    }
    return;
  }

  if (payWithGold) {
    state.player.gold -= goldCost;
    addLog(`你花费 ${goldCost} 金币购买了 ${option.label}。`);
  } else {
    state.player.xp -= expCost;
    addLog(`你花费 ${expCost} 经验购买了 ${option.label}。`);
  }
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('buy');
    } catch (error) {
      console.warn('[音效] 音效播放失败:', error);
    }
  }
  
  if (typeof option.apply === 'function') {
    option.apply();
  } else {
    addLog(`⚠️ 商品 "${option.label}" 的 apply 方法丢失，无法购买`);
    showToast('购买失败，请刷新重试');
    state.shopOptions = buildShopOptions();
    scheduleRender();
    return;
  }
  state.shopPurchaseCount[option.label] = purchaseCount + 1;
  
  const remaining = maxPurchase - (purchaseCount + 1);
  addLog(`（剩余可购 ${remaining} 次）`);
  
  state.shopOptions = buildShopOptions();
  scheduleRender();
}

function leaveShop() {
  if (state.mode !== 'shop') return;
  state.shopOptions = [];
  addLog('你离开了商店。');
  advanceRoom();
}

function advanceRoom() {
  const oldFloor = state.floor;
  const custom = state && state.difficulty === 'custom' && isCustomDifficultyEnabled()
    ? normalizeCustomDifficulty(state.customDifficulty)
    : null;
  const customFloorCap = custom && custom.floorCap > 0 ? custom.floorCap : 0;

  state.roomIndex += 1;
  if (state.roomIndex >= state.rooms.length) {
    const canContinue = customFloorCap > 0 ? state.floor < customFloorCap : state.floor < MAX_FLOOR;
    if (canContinue) {
      state.floor += 1;
      state.environment = generateEnvironmentEffect(state.floor, state.difficulty);
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try {
          AbyssAudio.sfx('floor');
        } catch (error) {
          console.warn('[音效] 音效播放失败:', error);
        }
      }
      const envDesc = state.environment.displayValue ? 
        `${state.environment.name} - ${formatEnvDescription(state.environment)} (${state.environment.displayValue})` :
        `${state.environment.name} - ${formatEnvDescription(state.environment)}`;
      addLog(`当前楼层环境效果：${envDesc}`);
      state.roomIndex = 0;
      state.rooms = generateFloorRooms(state.floor);
      state.heroSkillUsed = false;
      addLog(`你闯入了第 ${state.floor} 层。`);
      
      if (state.floor > oldFloor) {
        const banner = document.createElement('div');
        banner.className = 'floor-banner';
        banner.textContent = `⬇ 第 ${state.floor} 层 ⬇`;
        document.querySelector('.app-shell').prepend(banner);
        setTimeout(() => banner.remove(), 1500);
      }
    } else {
      addLog(customFloorCap > 0 ? `已达到自定义楼层上限：第 ${customFloorCap} 层。` : '你已经到达了深渊的最深层。');
      state.mode = 'victoryChoice';
      state.endOptions = getEndOptions();
      return;
    }
  }
  enterCurrentRoom();
}

function chooseEnding(index) {
  const choice = state.endOptions[index];
  if (!choice) return;
  state.endResult = choice;
  state.mode = 'finished';
  completeRun();
  addLog(`你选择了结局：${choice.title}`);
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('finale');
    } catch (error) {
      console.warn('[音效] 音效播放失败:', error);
    }
  }
}

function continueAdventure() {
  state.endOptions = [];
  state.endResult = null;
  state.mode = 'event';
  advanceRoom();
}

function chooseHero(index) {
  const hero = heroOptions[index];
  if (!hero) return;
  state.hero = hero;
  state.player.name = hero.name;
  state.player.maxHp = hero.stats.hp;
  state.player.hp = hero.stats.hp;
  state.player.attack = hero.stats.attack;
  state.player.potions = hero.stats.potions;
  state.player.gold = hero.stats.gold;
  state.player.shield = 0;
  state.heroSkillUsed = false;
  state.heroSkillBonus = 0;
  state.heroPendingHeal = 0;
  state.bonuses = [];
  state.availableBonuses = getBonusChoices();
  state.mode = 'bonusSelect';
  if (hero.stats.dodge !== undefined) {
    state.dodgeLevel = hero.stats.dodge / 5;
  }
  addLog(`你选择了英雄：${hero.name}。${hero.description}`);
  render();
}

function chooseBonus(index) {
  let bonus = state.availableBonuses[index];
  if (!bonus) return;
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx('reward');
    } catch (error) {
      console.warn('[音效] 奖励音效播放失败:', error);
    }
  }
  if (typeof bonus.apply !== 'function') {
    getBonusChoices();
    const matched = (window.__ALL_BONUSES || []).find(
        b => b.id === bonus.id || b.title === bonus.title
    );
    if (matched) {
        bonus = matched;
        state.availableBonuses[index] = matched;
    } else {
        addLog(`⚠️ 增益"${bonus.title}"已失效，已重新抽取选项。`);
        state.availableBonuses = getBonusChoices();
        render();
        return;
    }
  }
  // ===== 2D 引擎门控（阶段3优化）=====
  // 选完增益紧接着 enterCurrentRoom()，之后画面就归 2D 了。
  // 引擎已就绪时 __确保2D引擎 会**同步**回调，走的就是下面原来那四行，行为不变；
  // 只有还没下完时才显示「正在启动 2D 实时战斗…」并等它 —— 不这么做的话，
  // 玩家会先落进文字界面、甚至在里面误操作，然后才被 2D 接管。
  var _继续进房 = function () {
    bonus.apply();
    state.bonuses.push(bonus);
    state.availableBonuses = [];
    addLog(`你获得了开局增益：${bonus.title}`);
    enterCurrentRoom();
  };
  if (window.__确保2D引擎) { window.__确保2D引擎(_继续进房); } else { _继续进房(); }
}

function updateRecords(isClear = false) {
    if (!state.records[state.difficulty]) {
        state.records[state.difficulty] = { bestFloor: 0, clears: 0, deaths: 0 };
    }
    const current = state.records[state.difficulty];
    if (state.floor > current.bestFloor) {
        current.bestFloor = state.floor;
    }
    if (isClear) { current.clears += 1; }
    else { current.deaths += 1; }
    saveRecordsToStorage();
}

function completeRun() {
  const current = state.records[state.difficulty];
  current.clears += 1;
  updateRecords(true);
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    DEV_MODE = 全部.DEV_MODE;
    addLog = 全部.addLog;
    getRandomEvent = 全部.getRandomEvent;
    playScreenShake = 全部.playScreenShake;
    render = 全部.render;
    scheduleRender = 全部.scheduleRender;
    showToast = 全部.showToast;
    spawnDamageFloat = 全部.spawnDamageFloat;
  });

  // ── 对外只暴露这一个对象 ──
  ns.内核 = {
    roomTypeNames: roomTypeNames,
    MAX_FLOOR: MAX_FLOOR,
    heroOptions: heroOptions,
    DEFAULT_CUSTOM_DIFFICULTY: DEFAULT_CUSTOM_DIFFICULTY,
    clampCustomNumber: clampCustomNumber,
    normalizeCustomDifficulty: normalizeCustomDifficulty,
    getCustomRelicWeights: getCustomRelicWeights,
    getCustomRelicBlacklist: getCustomRelicBlacklist,
    getCustomEnemyInjection: getCustomEnemyInjection,
    getCustomEnemyGrowthFactor: getCustomEnemyGrowthFactor,
    getCustomDifficultyRuleEffects: getCustomDifficultyRuleEffects,
    isCustomDifficultyEnabled: isCustomDifficultyEnabled,
    applyCustomDifficultyDefaults: applyCustomDifficultyDefaults,
    getEffectiveCustomDifficulty: getEffectiveCustomDifficulty,
    difficultyModifiers: difficultyModifiers,
    ENVIRONMENT_EFFECTS: ENVIRONMENT_EFFECTS,
    formatEnvDescription: formatEnvDescription,
    lastEnvironment: lastEnvironment,
    generateEnvironmentEffect: generateEnvironmentEffect,
    state: state,
    countRelic: countRelic,
    addLuckyLevel: addLuckyLevel,
    addDodgeLevel: addDodgeLevel,
    addComboLevel: addComboLevel,
    addExecuteLevel: addExecuteLevel,
    applyCustomDifficultyToCombat: applyCustomDifficultyToCombat,
    loadRecordsFromStorage: loadRecordsFromStorage,
    saveRecordsToStorage: saveRecordsToStorage,
    addPotion: addPotion,
    generateFloorRooms: generateFloorRooms,
    enterCurrentRoom: enterCurrentRoom,
    rebuildEnvironmentFromTemplate: rebuildEnvironmentFromTemplate,
    clearTempCombatBonuses: clearTempCombatBonuses,
    startCombat: startCombat,
    applyCombatDebuffs: applyCombatDebuffs,
    handleEnemyDefeat: handleEnemyDefeat,
    attackEnemy: attackEnemy,
    defend: defend,
    usePotion: usePotion,
    restoreHeroSkillBinding: restoreHeroSkillBinding,
    activateHeroSkill: activateHeroSkill,
    prepareStrengthPotion: prepareStrengthPotion,
    enemyTurn: enemyTurn,
    chooseReward: chooseReward,
    chooseEvent: chooseEvent,
    buildRewardOptions: buildRewardOptions,
    SHOP_ITEMS_COMMON: SHOP_ITEMS_COMMON,
    SHOP_ITEMS_RARE: SHOP_ITEMS_RARE,
    buildShopOptions: buildShopOptions,
    getShopItemCost: getShopItemCost,
    getEndOptions: getEndOptions,
    getConditionEntries: getConditionEntries,
    getRelicOptions: getRelicOptions,
    relicDisplayName: relicDisplayName,
    chooseRelic: chooseRelic,
    getRandomRelicByRarity: getRandomRelicByRarity,
    chooseRelicByRarity: chooseRelicByRarity,
    BONUS_POOL: BONUS_POOL,
    getBonusChoices: getBonusChoices,
    buyFromShop: buyFromShop,
    leaveShop: leaveShop,
    advanceRoom: advanceRoom,
    chooseEnding: chooseEnding,
    continueAdventure: continueAdventure,
    chooseHero: chooseHero,
    chooseBonus: chooseBonus,
    updateRecords: updateRecords,
    completeRun: completeRun,
    notifyHostRunReset: notifyHostRunReset,
    ensureHostRoomMark: ensureHostRoomMark,
    ensureHostRunAlive: ensureHostRunAlive
  };
})(window.深渊);
