// 模块：作弊   职责：面板 / 密码层 / 改数值 / 选遗物与增益 / 跳层 / 无敌 / 实时战斗区下发
// 依赖：内核、存档、文字界面     暴露：深渊.作弊
// 事件：订阅 — 发布 作弊改数值

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var addLog, addLuckyLevel, addPotion, chooseRelic, getBonusChoices, getRelicOptions,
      refs, render, renderBonusAndStats, renderLog, renderRelics, saveGame,
      showToast, spawnDamageFloat, state;
  ns._外部["作弊"] = ["addLog","addLuckyLevel","addPotion","chooseRelic","getBonusChoices","getRelicOptions","refs","render","renderBonusAndStats","renderLog","renderRelics","saveGame","showToast","spawnDamageFloat","state"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

const CHEAT_PASSWORD = '114514';  // 作弊密码
let cheatUnlocked = false;        // 是否已解锁

function runtimeHost() {
  return window.经典2D || null;
}

function inRealtimeBattle() {
  const h = runtimeHost();
  return !!(h && typeof h.active === 'function' && h.active());
}

function runtimeCheatApi() {
  const h = runtimeHost();
  return (h && h.cheat) ? h.cheat : null;
}

function pushRuntimeStats() {
  const h = runtimeHost();
  if (!h || typeof h.pushStats !== 'function') return false;
  try { return h.pushStats() !== false; } catch (e) { return false; }
}

function pushRuntimeAll() {
  const h = runtimeHost();
  if (!h) return false;
  try {
    if (typeof h.pushStats === 'function') h.pushStats();
    if (typeof h.pushRelics === 'function') h.pushRelics();
    if (typeof h.pushCursesEnv === 'function') h.pushCursesEnv();
    if (typeof h.syncPoints === 'function') h.syncPoints();
    return true;
  } catch (e) { return false; }
}

function openCheatModal() {
  if (!refs.cheatModal) return;
  // 重置状态
  cheatUnlocked = false;
  refs.cheatPasswordLayer.style.display = 'block';
  refs.cheatContentLayer.style.display = 'none';
  refs.cheatPasswordInput.value = '';
  refs.cheatPasswordError.style.display = 'none';
  
  // 填充当前数值到输入框（提前填充好，解锁后直接显示）
  const p = state.trial?.active ? state.trial.player : state.player;
  refs.cheatHp.value = p.hp;
  refs.cheatMaxHp.value = p.maxHp;
  refs.cheatAttack.value = p.attack;
  refs.cheatShield.value = p.shield;
  refs.cheatGold.value = p.gold;
  refs.cheatPotions.value = p.potions;
  refs.cheatStrengthPotions.value = p.strengthPotions;
  refs.cheatLucky.value = Math.min((state.luckyLevel || 0) * 10, 100);
  refs.cheatCritDamage.value = state.critDamage || 150;
  refs.cheatThorn.value = state.thornLevel || 0;
  refs.cheatVampire.value = state.vampireLevel || 0;
  refs.cheatDodge.value = Math.min((state.dodgeLevel || 0) * 5, 50);
  refs.cheatCombo.value = Math.min((state.comboLevel || 0) * 5, 40);
  refs.cheatExecute.value = Math.min((state.executeLevel || 0) * 5, 40);
  refs.cheatXp.value = state.player.xp || 0;
  
  // 试炼修改输入框填充
  const trialPointsInput = document.getElementById('cheatTrialPoints');
  const trialRoundsInput = document.getElementById('cheatTrialRounds');
  const trialFuryInput = document.getElementById('cheatTrialFury');
  if (state.trial?.active) {
    const t = state.trial;
    if (trialPointsInput) trialPointsInput.value = t.points;
    if (trialRoundsInput) trialRoundsInput.value = t.rounds;
    if (trialFuryInput) trialFuryInput.value = t.fury;
  }

  // 填充遗物下拉
  populateCheatRelicSelect();
  populateCheatBonusSelect();

  // ⚠️ 这里原来还有一段「填充永久解锁数据」（loadTrialUnlocks + cheatPermAttack 等 6 个输入框）。
  //    那两块内容在 P4-1 就已经从 DOM 里删掉了（试炼关停），但**这段填充代码当时漏删** ——
  //    后果不是"少填几个框"，而是 openCheatModal() 一进来就抛 ReferenceError，
  //    后面那句 `refs.cheatModal.classList.remove('hidden')` 永远执行不到 →
  //    **新版作弊面板根本打不开**。这正是第 8 条"作弊没有正确完整合并"的真身。

  // ===== 实时战斗区（P0-1）=====
  // 绑定（幂等：元素已绑过就跳过）+ 用引擎里的真实数值预填，
  // 免得"打开面板看到空框、不知道当前是多少"。两条都必须在显示面板之前做完。
  bindCheatRealtimeEvents();
  fillCheatRealtimeInputs();

  refs.cheatModal.classList.remove('hidden');
  refs.cheatPasswordInput.focus();
}

function verifyCheatPassword() {
  const input = refs.cheatPasswordInput;
  const error = refs.cheatPasswordError;
  
  if (input.value === CHEAT_PASSWORD) {
    cheatUnlocked = true;
    refs.cheatPasswordLayer.style.display = 'none';
    refs.cheatContentLayer.style.display = 'block';
    error.style.display = 'none';
    addLog('🔓 作弊面板已解锁');
  } else {
    error.style.display = 'block';
    input.value = '';
    input.focus();
    // 3秒后自动隐藏错误提示
    setTimeout(() => {
      error.style.display = 'none';
    }, 3000);
  }
}

function closeCheatModal() {
  if (!refs.cheatModal) return;
  
  // 获取模态框内容元素
  const modalContent = refs.cheatModal.querySelector('.modal-content');
  const backdrop = refs.cheatModal.querySelector('.modal-backdrop');
  
  // 添加淡出动画（和打开时相反）
  if (modalContent) {
    modalContent.style.animation = 'contentOut 0.3s ease forwards';
  }
  if (backdrop) {
    backdrop.style.animation = 'backdropOut 0.3s ease forwards';
  }
  
  // 延迟真正的关闭，让动画完成
  setTimeout(() => {
    refs.cheatModal.classList.add('hidden');
    // 重置动画，以便下次打开
    if (modalContent) {
      modalContent.style.animation = '';
    }
    if (backdrop) {
      backdrop.style.animation = '';
    }
  }, 300);
}

let cheatRelicPool = [];

function populateCheatRelicSelect() {
  const select = refs.cheatRelicSelect;
  if (!select) return;
  select.innerHTML = '';
  const h = runtimeHost();
  let pool = null;
  // 只有**真的在 2D 实时战斗里**才切到宿主的池：回合制回退界面没有引擎，
  // 那边能生效的是内核旧池（每件带 apply()），混用会让"加了没效果"换个地方重演。
  if (inRealtimeBattle() && h && typeof h.relicPool === 'function') {
    try { pool = h.relicPool(); } catch (e) { pool = null; }
  }
  if (Array.isArray(pool) && pool.length) {
    cheatRelicPool = pool.map(r => ({ id: r.id, label: r.label, quality: r.quality, desc: r.desc }));
  } else {
    cheatRelicPool = getRelicOptions().slice();   // 回合制界面：沿用旧池
  }
  cheatRelicPool.forEach((relic, index) => {
    const option = document.createElement('option');
    option.value = index;
    const q = relic.quality === 'rare' ? '稀有'
      : relic.quality === 'legendary' ? '传说'
      : relic.quality === 'common' ? '普通' : '普通';
    option.textContent = `${relic.label} (${q})`;
    select.appendChild(option);
  });
}

function populateCheatBonusSelect() {
  const select = refs.cheatBonusSelect;
  if (!select) return;
  select.innerHTML = '';
  const allBonuses = getBonusChoices();
  // 获取完整的增益列表
  const fullBonuses = [
    { id: 'start_shield', title: '初始护盾', description: '开局获得 5 点额外护盾' },
    { id: 'start_hp', title: '生命强化', description: '开局生命上限 +5' },
    { id: 'start_attack', title: '攻击强化', description: '开局攻击 +2' },
    { id: 'start_potion', title: '药水优势', description: '开局获得 1 瓶额外治疗药水' },
    { id: 'start_gold', title: '财富起点', description: '开局获得 15 金币' },
    { id: 'start_relic', title: '遗物预感', description: '开局获得一件随机遗物' },
    { id: 'start_potions2', title: '药剂充足', description: '开局获得 2 瓶额外治疗药水' },
    { id: 'start_luck', title: '幸运开端', description: '开局获得 20 金币' },
    { id: 'start_toughness', title: '铁血体质', description: '开局生命上限 +8' },
    { id: 'start_relic2', title: '遗物侥幸', description: '开局获得两件随机遗物' },
    { id: 'start_shield2', title: '坚韧护盾', description: '开局获得 8 点护盾' },
    { id: 'start_heal', title: '活力冲刺', description: '开局恢复 10 点生命' },
    { id: 'start_power', title: '战斗冲锋', description: '开局攻击 +3' },
    { id: 'start_explorer', title: '探索者', description: '开局获得 10 金币和 1 瓶治疗药水' },
    { id: 'start_fortify', title: '防御强化', description: '开局获得 3 点额外护盾和 2 点攻击' },
    { id: 'start_vigor', title: '生命活力', description: '开局生命上限 +6 并恢复 6 点生命' },
    { id: 'crit_damage', title: '致命打击', description: '暴击伤害 +20%' },
    { id: 'vampire', title: '吸血之刃', description: '攻击时恢复 2 点生命' },
    { id: 'thorn', title: '荆棘护甲', description: '受到攻击反弹 2 点伤害' },
    { id: 'life_shield', title: '生命护盾', description: '每间战斗房开始获得 2 点护盾' },
    { id: 'double_gold', title: '双倍金币', description: '战斗金币 +50%' },
    { id: 'exp_boost', title: '经验加成', description: '获得额外经验' },
    { id: 'lucky', title: '会心一击', description: '暴击率 +10%' },
    { id: 'ancient_bless', title: '古神眷顾', description: '古老祭坛25%不扣血,15%双倍遗物,1%四倍遗物' },
    { id: 'lucky2', title: '暴击强化', description: '暴击率 +10%' },
    { id: 'thorn2', title: '荆棘强化', description: '反弹伤害 +1' },
    { id: 'vampire2', title: '吸血强化', description: '吸血 +1' },
  ];
  fullBonuses.forEach((bonus) => {
    const option = document.createElement('option');
    option.value = bonus.id;
    option.textContent = `${bonus.title} (${bonus.description})`;
    select.appendChild(option);
  });
}

function applyCheatStats() {
  // 判断试炼模式
  if (state.trial?.active) {
    const tp = state.trial.player;
    // 读取输入框值，修改 trial.player
    tp.hp = Math.max(1, parseInt(refs.cheatHp.value) || tp.hp);
    tp.maxHp = Math.max(1, parseInt(refs.cheatMaxHp.value) || tp.maxHp);
    tp.attack = Math.max(0, parseInt(refs.cheatAttack.value) || tp.attack);
    tp.shield = Math.max(0, parseInt(refs.cheatShield.value) || tp.shield);
    tp.gold = Math.max(0, parseInt(refs.cheatGold.value) || tp.gold);
    tp.potions = Math.max(0, parseInt(refs.cheatPotions.value) || tp.potions);
    tp.strengthPotions = Math.max(0, parseInt(refs.cheatStrengthPotions.value) || tp.strengthPotions);
    tp.xp = Math.max(0, parseInt(refs.cheatXp.value) || 0);

    const luckyVal = Math.min(100, Math.max(0, parseInt(refs.cheatLucky.value) || 0));
    state.trial.luckyLevel = luckyVal / 10;
    const dodgeVal = Math.min(50, Math.max(0, parseInt(refs.cheatDodge.value) || 0));
    state.trial.dodgeLevel = dodgeVal / 5;
    const comboVal = Math.min(40, Math.max(0, parseInt(refs.cheatCombo.value) || 0));
    state.trial.comboLevel = comboVal / 5;
    const executeVal = Math.min(40, Math.max(0, parseInt(refs.cheatExecute.value) || 0));
    state.trial.executeLevel = executeVal / 5;

    state.trial.critDamage = Math.max(100, parseInt(refs.cheatCritDamage.value) || 150);
    state.trial.thornLevel = Math.max(0, parseInt(refs.cheatThorn.value) || 0);
    state.trial.vampireLevel = Math.max(0, parseInt(refs.cheatVampire.value) || 0);

    tp.hp = Math.min(tp.hp, tp.maxHp);

    addLog('🔧 已通过作弊修改试炼数值');
    showToast('✅ 试炼数值已修改！');
    if (state.trial?.active && state.environment) {
      const envEl = document.getElementById('trialEnvironment');
      if (envEl && state.environment.displayValue) {
        envEl.textContent = `环境：${state.environment.name} (${state.environment.displayValue})`;
      }
    }
    saveGame();
    return; // 结束
  }

  // ===== 经典模式 =====
  const p = state.player;
  p.hp = Math.max(1, parseInt(refs.cheatHp.value) || p.hp);
  p.maxHp = Math.max(1, parseInt(refs.cheatMaxHp.value) || p.maxHp);
  p.attack = Math.max(0, parseInt(refs.cheatAttack.value) || p.attack);
  p.shield = Math.max(0, parseInt(refs.cheatShield.value) || p.shield);
  p.gold = Math.max(0, parseInt(refs.cheatGold.value) || p.gold);
  p.potions = Math.max(0, parseInt(refs.cheatPotions.value) || p.potions);
  p.strengthPotions = Math.max(0, parseInt(refs.cheatStrengthPotions.value) || p.strengthPotions);
  p.xp = Math.max(0, parseInt(refs.cheatXp.value) || 0);

  const luckyVal = Math.min(100, Math.max(0, parseInt(refs.cheatLucky.value) || 0));
  state.luckyLevel = luckyVal / 10;
  const dodgeVal = Math.min(50, Math.max(0, parseInt(refs.cheatDodge.value) || 0));
  state.dodgeLevel = dodgeVal / 5;
  const comboVal = Math.min(40, Math.max(0, parseInt(refs.cheatCombo.value) || 0));
  state.comboLevel = comboVal / 5;
  const executeVal = Math.min(40, Math.max(0, parseInt(refs.cheatExecute.value) || 0));
  state.executeLevel = executeVal / 5;

  state.critDamage = Math.max(100, parseInt(refs.cheatCritDamage.value) || 150);
  state.thornLevel = Math.max(0, parseInt(refs.cheatThorn.value) || 0);
  state.vampireLevel = Math.max(0, parseInt(refs.cheatVampire.value) || 0);

  p.hp = Math.min(p.hp, p.maxHp);

  // ===== 2D 实时战斗：必须下发（P0-2）=====
  // 2D 里血条 / 攻击 / 护盾读的是**引擎侧英雄对象**，只写内核的话：
  // 左上角 DOM 的 HUD 变了、战斗画面一点没变（实测 1.2s / 2.5s / 换房后都一样）。
  // pushStats 会把整份数值交给引擎（内部先应用 maxHp 再应用 hp，不会被旧上限截掉）。
  pushRuntimeStats();

  addLog('🔧 已通过作弊修改数值');
  showToast('✅ 数值已修改！');
  render();
  saveGame();
}

function cheatClearCurses() {
  if (!state.trial?.active) return;
  state.trial.curses = [];
  addLog('🔧 已清除所有诅咒');
  renderTrialUI();
  showToast('✅ 诅咒已清除');
  saveGame();
}

function applyCheatTrial() {
  if (!state.trial?.active) {
    showToast('⚠️ 当前未处于试炼模式');
    return;
  }

  const t = state.trial;

  const pointsInput = document.getElementById('cheatTrialPoints');
  const roundsInput = document.getElementById('cheatTrialRounds');
  const furyInput = document.getElementById('cheatTrialFury');
  const curseInput = document.getElementById('cheatTrialCurseInput');

  if (pointsInput) {
    const val = parseInt(pointsInput.value);
    if (!isNaN(val) && val >= 0) t.points = val;
  }
  if (roundsInput) {
    const val = parseInt(roundsInput.value);
    if (!isNaN(val) && val >= 0) t.rounds = val;
  }
  if (furyInput) {
    const val = parseInt(furyInput.value);
    if (!isNaN(val) && val >= 0 && val <= t.furyMax) t.fury = val;
  }
  if (curseInput) {
    const curseNames = curseInput.value.split(',').map(s => s.trim()).filter(Boolean);
    curseNames.forEach(name => {
      const curse = window.TRIAL_CURSES.find(c => c.name === name);
      if (curse && !t.curses.some(c => c.name === name)) {
        t.curses.push({ ...curse });
        addLog(`作弊添加诅咒：${name}`);
      }
    });
    applyTrialCurses();
  }

  renderTrialUI();
  showToast('✅ 试炼修改已应用');
  saveGame();
}

function applyTrialRelicEffect(relic) {
  const t = state.trial;
  const label = relic.label;
  switch (label) {
    case '战斗怒火':
      t.player.attack += 1;
      break;
    case '幸运硬币':
      t.player.gold += 10;
      addLog('幸运硬币给予了你 10 金币。');
      break;
    case '坚固护符':
      t.player.shield += 3;
      addLog('坚固护符为你提供了 3 点护盾。');
      break;
    case '生命结晶':
      t.player.maxHp += 6;
      t.player.hp = Math.min(t.player.maxHp, t.player.hp + 6);
      addLog('生命结晶提升了你的生命上限并恢复生命。');
      break;
    case '铁卫纹章':
      t.player.attack += 1;
      addLog('铁卫纹章使你的攻击力提升。');
      break;
    case '狂战之心':
      if ((t.comboLevel || 0) < 8) {
        t.comboLevel = Math.min((t.comboLevel || 0) + 1, 8);
        t.comboDamageBonus = (t.comboDamageBonus || 0) + 10;
        addLog(`狂战之心：连击率+5%，连击伤害+10%，当前连击伤害 ${50 + (t.comboDamageBonus || 0)}%`);
      } else {
        addLog('连击率已达上限40%，狂战之心无法生效。');
      }
      break;
    case '双刃匕首':
      if ((t.comboLevel || 0) < 8) {
        t.comboLevel = Math.min((t.comboLevel || 0) + 1, 8);
      }
      t.hasFirstAttackCombo = true;
      addLog(`双刃匕首：连击率+5%，首次攻击必定连击！`);
      break;
    case '猎杀标记':
      t.executeThreshold = 0.5;
      addLog(`猎杀标记：斩杀线提升至 50%！`);
      break;
    case '完美之刃':
      let anyApplied = false;
      if ((t.dodgeLevel || 0) < 10) {
        t.dodgeLevel = Math.min((t.dodgeLevel || 0) + 2, 10);
        anyApplied = true;
      }
      if ((t.comboLevel || 0) < 8) {
        t.comboLevel = Math.min((t.comboLevel || 0) + 2, 8);
        anyApplied = true;
      }
      if ((t.executeLevel || 0) < 8) {
        t.executeLevel = Math.min((t.executeLevel || 0) + 2, 8);
        anyApplied = true;
      }
      if (anyApplied) {
        addLog(`完美之刃：属性全面提升！`);
      } else {
        addLog('完美之刃：所有属性均已达到上限，遗物无效。');
      }
      break;
    case '不死图腾':
      t.hasTotem = true;
      addLog(`不死图腾：你获得了一次免死机会！`);
      break;
    case '斩杀之镰':
      t.hasKillScythe = true;
      addLog(`斩杀之镰：斩杀成功后攻击 +1！`);
      break;
    case '命运轮盘':
      t.hasFateWheel = true;
      addLog(`命运轮盘已装备！`);
      break;
    case '试炼护盾':
      t.hasTrialShield = true;
      break;
    case '试炼印记':
      t.hasTrialPoint = true;
      break;
    case '试炼生命':
      t.hasTrialHeal = true;
      break;
    case '试炼利刃':
      t.player.attack += 1;
      break;
    case '试炼幸运':
      if ((t.luckyLevel || 0) < 10) {
        t.luckyLevel = Math.min((t.luckyLevel || 0) + 0.5, 10); // +5% 暴击
        addLog(`试炼幸运：暴击率提升 5%，当前 ${(t.luckyLevel * 10).toFixed(0)}%`);
      } else {
        addLog('暴击率已达 100%，试炼幸运无效');
      }
      break;
    case '丰饶印记':
      t.hasTrialSeed = true;
      break;
    case '契约印记':
      t.hasFloorContract = true;
      break;
    default:
      // 若未匹配，可尝试调用原始 apply
      addLog(`试炼模式暂未适配遗物 "${label}" 的直接效果，但已添加到遗物列表。`);
      break;
  }
}

function cheatAddRelic() {
  const select = refs.cheatRelicSelect;
  if (!select) return;
  const index = parseInt(select.value);
  const relic = cheatRelicPool[index];
  if (!relic) return;

  // ---------- 2D 实时战斗（P1-3）----------
  // 遗物的效果活在引擎里（按 id 折算系数），所以必须委托宿主的 cheat.addRelic，
  // 不能只往内核旧列表里塞一条 —— 那样只会"列表多了个名字、战斗里毫无变化"。
  const c = runtimeCheatApi();
  if (inRealtimeBattle() && c && typeof c.addRelic === 'function') {
    const key = relic.label || relic.id;
    if (c.addRelic(key)) {
      addLog(`🔧 通过作弊获得遗物：${key}`);
      showToast(`✅ 获得遗物：${key}`);
      render();
      renderRelics();
      saveGame();
    } else {
      showToast(`⚠️ 没有获得「${key}」（已拥有，或引擎不认识这件遗物）`);
    }
    return;
  }

  if (state.trial?.active) {
    // 试炼模式：添加到 trial.relics 并手动应用效果
    state.trial.relics.push({ ...relic });
    applyTrialRelicEffect(relic);
    addLog(`🔧 通过作弊获得遗物：${relic.label}（试炼）`);
    showToast(`✅ 获得遗物：${relic.label}`);
      saveGame();
    return;
  }

  // ---------- 经典回合制 ----------
  state.relics.push(relic);
  relic.apply();
  addLog(`🔧 通过作弊获得遗物：${relic.label}`);
  showToast(`✅ 获得遗物：${relic.label}`);
  render();
  renderRelics();
  saveGame();
}

function applyTrialBonusEffect(bonusId) {
  const t = state.trial;
  switch (bonusId) {
    case 'start_shield':
      t.player.shield += 5;
      break;
    case 'start_hp':
      t.player.maxHp += 5;
      t.player.hp += 5;
      break;
    case 'start_attack':
      t.player.attack += 2;
      break;
    case 'start_potion':
      t.player.potions += 1;
      break;
    case 'start_gold':
      t.player.gold += 15;
      break;
    case 'start_relic':
      // 遗物预感：添加一件随机遗物（试炼版本）
      // 由于遗物添加逻辑较复杂，这里简单提示，或可调用通用遗物添加
      addLog('试炼模式暂不支持通过增益“遗物预感”添加遗物，请使用遗物作弊。');
      break;
    case 'start_potions2':
      t.player.potions += 2;
      break;
    case 'start_luck':
      t.player.gold += 20;
      break;
    case 'start_toughness':
      t.player.maxHp += 8;
      t.player.hp += 8;
      break;
    case 'start_relic2':
      addLog('试炼模式暂不支持通过增益“遗物侥幸”添加遗物，请使用遗物作弊。');
      break;
    case 'start_shield2':
      t.player.shield += 8;
      break;
    case 'start_heal':
      t.player.hp = Math.min(t.player.maxHp, t.player.hp + 10);
      break;
    case 'start_power':
      t.player.attack += 3;
      break;
    case 'start_explorer':
      t.player.gold += 10;
      t.player.potions += 1;
      break;
    case 'start_fortify':
      t.player.shield += 3;
      t.player.attack += 2;
      break;
    case 'start_vigor':
      t.player.maxHp += 6;
      t.player.hp += 6;
      break;
    case 'crit_damage':
      t.critDamage = (t.critDamage || 150) + 20;
      addLog(`💢 暴击伤害提升至 ${t.critDamage}%`);
      break;
    case 'vampire':
      t.vampireLevel = (t.vampireLevel || 0) + 1;
      addLog('获得吸血之刃，攻击恢复2点生命');
      break;
    case 'thorn':
      t.thornLevel = (t.thornLevel || 0) + 1;
      addLog('获得荆棘护甲，反弹2点伤害');
      break;
    case 'life_shield':
      t.hasLifeShield = true;
      addLog('获得生命护盾，每间战斗房开始 +2 护盾');
      break;
    case 'double_gold':
      t.hasDoubleGold = true;
      addLog('获得双倍金币');
      break;
    case 'exp_boost':
      t.hasExpBoost = true;
      addLog('获得经验加成');
      break;
    case 'lucky':
      if ((t.luckyLevel || 0) < 10) {
        t.luckyLevel = Math.min((t.luckyLevel || 0) + 1, 10);
        addLog(`🎯 暴击率提升 10%，当前 ${(t.luckyLevel * 10).toFixed(1)}%`);
      } else {
        addLog('暴击率已达100%，无法继续提升。');
      }
      break;
    case 'ancient_bless':
      t.hasAncientBless = true;
      addLog('获得古神眷顾');
      break;
    case 'lucky2':
      if ((t.luckyLevel || 0) < 10) {
        t.luckyLevel = Math.min((t.luckyLevel || 0) + 1, 10);
        addLog(`🎯 暴击率提升 10%，当前 ${(t.luckyLevel * 10).toFixed(1)}%`);
      } else {
        addLog('暴击率已达100%，无法继续提升。');
      }
      break;
    case 'thorn2':
      t.thornLevel = (t.thornLevel || 0) + 1;
      addLog('反弹伤害+1');
      break;
    case 'vampire2':
      t.vampireLevel = (t.vampireLevel || 0) + 1;
      addLog('吸血+1');
      break;
    case 'dodge':
      if ((t.dodgeLevel || 0) < 10) {
        t.dodgeLevel = Math.min((t.dodgeLevel || 0) + 1, 10);
        addLog(`💨 闪避率提升 5%，当前 ${(t.dodgeLevel * 5).toFixed(0)}%`);
      } else {
        addLog('闪避率已达50%，无法继续提升。');
      }
      break;
    case 'combo':
      if ((t.comboLevel || 0) < 8) {
        t.comboLevel = Math.min((t.comboLevel || 0) + 1, 8);
        addLog(`⚡ 连击率提升 5%，当前 ${(t.comboLevel * 5).toFixed(0)}%`);
      } else {
        addLog('连击率已达40%，无法继续提升。');
      }
      break;
    case 'execute':
      if ((t.executeLevel || 0) < 8) {
        t.executeLevel = Math.min((t.executeLevel || 0) + 1, 8);
        addLog(`🗡️ 斩杀率提升 5%，当前 ${(t.executeLevel * 5).toFixed(0)}%`);
      } else {
        addLog('斩杀率已达40%，无法继续提升。');
      }
      break;
    default:
      addLog(`试炼模式未适配增益 "${bonusId}"`);
      break;
  }
}

function cheatAddBonus() {
  const select = refs.cheatBonusSelect;
  if (!select) return;
  const bonusId = select.value;

  // ===== 试炼模式分支 =====
  if (state.trial?.active) {
    // 应用效果
    applyTrialBonusEffect(bonusId);
    
    // 查找增益标题（用于显示）
    const fullBonuses = [
      { id: 'start_shield', title: '初始护盾' },
      { id: 'start_hp', title: '生命强化' },
      { id: 'start_attack', title: '攻击强化' },
      { id: 'start_potion', title: '药水优势' },
      { id: 'start_gold', title: '财富起点' },
      { id: 'start_relic', title: '遗物预感' },
      { id: 'start_potions2', title: '药剂充足' },
      { id: 'start_luck', title: '幸运开端' },
      { id: 'start_toughness', title: '铁血体质' },
      { id: 'start_relic2', title: '遗物侥幸' },
      { id: 'start_shield2', title: '坚韧护盾' },
      { id: 'start_heal', title: '活力冲刺' },
      { id: 'start_power', title: '战斗冲锋' },
      { id: 'start_explorer', title: '探索者' },
      { id: 'start_fortify', title: '防御强化' },
      { id: 'start_vigor', title: '生命活力' },
      { id: 'crit_damage', title: '致命打击' },
      { id: 'vampire', title: '吸血之刃' },
      { id: 'thorn', title: '荆棘护甲' },
      { id: 'life_shield', title: '生命护盾' },
      { id: 'double_gold', title: '双倍金币' },
      { id: 'exp_boost', title: '经验加成' },
      { id: 'lucky', title: '会心一击' },
      { id: 'ancient_bless', title: '古神眷顾' },
      { id: 'lucky2', title: '暴击强化' },
      { id: 'thorn2', title: '荆棘强化' },
      { id: 'vampire2', title: '吸血强化' },
      { id: 'dodge', title: '闪避之舞' },
      { id: 'combo', title: '连击之刃' },
      { id: 'execute', title: '斩杀之心' },
    ];
    const bonusInfo = fullBonuses.find(b => b.id === bonusId);
    const title = bonusInfo ? bonusInfo.title : bonusId;
    
    // 添加到 trial.bonuses 以便显示
    if (!state.trial.bonuses.some(b => b.title === title)) {
      state.trial.bonuses.push({ title, description: '' });
    }
    addLog(`🔧 通过作弊获得增益：${title}（试炼）`);
    showToast(`✅ 获得增益：${title}`);
    saveGame();
    return;
  }

  // ===== 经典模式 =====
  const fullBonuses = [
    { id: 'start_shield', title: '初始护盾', apply: () => { state.player.shield += 5; } },
    { id: 'start_hp', title: '生命强化', apply: () => { state.player.maxHp += 5; state.player.hp += 5; } },
    { id: 'start_attack', title: '攻击强化', apply: () => { state.player.attack += 2; } },
    { id: 'start_potion', title: '药水优势', apply: () => { addPotion('heal', 1); } },
    { id: 'start_gold', title: '财富起点', apply: () => { state.player.gold += 15; } },
    { id: 'start_relic', title: '遗物预感', apply: () => { chooseRelic(Math.floor(Math.random() * getRelicOptions().length), false); } },
    { id: 'start_potions2', title: '药剂充足', apply: () => { addPotion('heal', 2); } },
    { id: 'start_luck', title: '幸运开端', apply: () => { state.player.gold += 20; } },
    { id: 'start_toughness', title: '铁血体质', apply: () => { state.player.maxHp += 8; state.player.hp += 8; } },
    { id: 'start_relic2', title: '遗物侥幸', apply: () => { chooseRelic(Math.floor(Math.random() * getRelicOptions().length), false); chooseRelic(Math.floor(Math.random() * getRelicOptions().length), false); } },
    { id: 'start_shield2', title: '坚韧护盾', apply: () => { state.player.shield += 8; } },
    { id: 'start_heal', title: '活力冲刺', apply: () => { state.player.hp = Math.min(state.player.maxHp, state.player.hp + 10); } },
    { id: 'start_power', title: '战斗冲锋', apply: () => { state.player.attack += 3; } },
    { id: 'start_explorer', title: '探索者', apply: () => { state.player.gold += 10; addPotion('heal', 1); } },
    { id: 'start_fortify', title: '防御强化', apply: () => { state.player.shield += 3; state.player.attack += 2; } },
    { id: 'start_vigor', title: '生命活力', apply: () => { state.player.maxHp += 6; state.player.hp += 6; } },
    { id: 'crit_damage', title: '致命打击', apply: () => { state.critDamage = (state.critDamage || 150) + 20; addLog(`💢 暴击伤害提升至 ${state.critDamage}%`); spawnDamageFloat('+20%', 'crit'); } },
    { id: 'vampire', title: '吸血之刃', apply: () => { state.vampireLevel = (state.vampireLevel || 0) + 1; addLog('获得吸血之刃，攻击恢复2点生命'); spawnDamageFloat(2, 'vampire'); } },
    { id: 'thorn', title: '荆棘护甲', apply: () => { state.thornLevel = (state.thornLevel || 0) + 1; addLog('获得荆棘护甲，反弹2点伤害'); spawnDamageFloat(2, 'thorn'); } },
    { id: 'life_shield', title: '生命护盾', apply: () => { state.hasLifeShield = true; addLog('获得生命护盾，每间战斗房开始 +2 护盾'); } },
    { id: 'double_gold', title: '双倍金币', apply: () => { state.hasDoubleGold = true; addLog('获得双倍金币'); } },
    { id: 'exp_boost', title: '经验加成', apply: () => { state.hasExpBoost = true; addLog('获得经验加成'); } },
    { id: 'lucky', title: '会心一击', apply: () => { addLuckyLevel(1, '开局增益'); } },
    { id: 'ancient_bless', title: '古神眷顾', apply: () => { state.hasAncientBless = true; addLog('获得古神眷顾'); } },
    { id: 'lucky2', title: '暴击强化', apply: () => { addLuckyLevel(1, '开局增益'); } },
    { id: 'thorn2', title: '荆棘强化', apply: () => { state.thornLevel = (state.thornLevel || 0) + 1; addLog('反弹伤害+1'); spawnDamageFloat(1, 'thorn'); } },
    { id: 'vampire2', title: '吸血强化', apply: () => { state.vampireLevel = (state.vampireLevel || 0) + 1; addLog('吸血+1'); spawnDamageFloat(1, 'vampire'); } },
    // { id: 'dodge', title: '闪避之舞', apply: () => { addDodgeLevel(1, '开局增益'); } },
    // { id: 'combo', title: '连击之刃', apply: () => { addComboLevel(1, '开局增益'); } },
    // { id: 'execute', title: '斩杀之心', apply: () => { addExecuteLevel(1, '开局增益'); } },
  ];
  const bonus = fullBonuses.find(b => b.id === bonusId);
  if (bonus) {
    // 创建一个模拟的 bonus 对象并应用
    const mockBonus = {
      title: bonus.title,
      description: bonus.description || '',
      apply: bonus.apply
    };
    bonus.apply();
    // 添加到 bonuses 列表以便显示
    if (!state.bonuses.some(b => b.title === bonus.title)) {
      state.bonuses.push(mockBonus);
    }
    // 2D 里增益改的也是内核数值，必须补一次下发，否则"有 toast、画面没变化"（P0-2 同源）
    pushRuntimeStats();
    addLog(`🔧 通过作弊获得增益：${bonus.title}`);
    showToast(`✅ 获得增益：${bonus.title}`);
    render();
    renderBonusAndStats();
    saveGame();
  }
}

function applyCheatPerm() {
  showToast('永久解锁修改已随试炼模式关停');
}

function resetCheatPerm() {
  showToast('永久解锁修改已随试炼模式关停');
}

function rebindCheatEvents() {
  // 密码确认按钮
  if (refs.cheatPasswordConfirm) {
    // 移除旧监听器（通过替换整个元素或使用新的监听器）
    const newBtn = refs.cheatPasswordConfirm.cloneNode(true);
    refs.cheatPasswordConfirm.parentNode.replaceChild(newBtn, refs.cheatPasswordConfirm);
    refs.cheatPasswordConfirm = newBtn;
    refs.cheatPasswordConfirm.addEventListener('click', verifyCheatPassword);
  }
  
  // 密码输入框
  if (refs.cheatPasswordInput) {
    const newInput = refs.cheatPasswordInput.cloneNode(true);
    refs.cheatPasswordInput.parentNode.replaceChild(newInput, refs.cheatPasswordInput);
    refs.cheatPasswordInput = newInput;
    refs.cheatPasswordInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        verifyCheatPassword();
      }
    });
  }
  
  // 密码显示切换按钮
  if (refs.cheatPasswordToggle) {
    const newToggle = refs.cheatPasswordToggle.cloneNode(true);
    refs.cheatPasswordToggle.parentNode.replaceChild(newToggle, refs.cheatPasswordToggle);
    refs.cheatPasswordToggle = newToggle;
    refs.cheatPasswordToggle.addEventListener('click', () => {
      const input = refs.cheatPasswordInput;
      if (input.type === 'password') {
        input.type = 'text';
        refs.cheatPasswordToggle.textContent = '🙈';
      } else {
        input.type = 'password';
        refs.cheatPasswordToggle.textContent = '👁';
      }
    });
  }
  
  // 应用数值按钮
  if (refs.cheatApplyStats) {
    const newBtn = refs.cheatApplyStats.cloneNode(true);
    refs.cheatApplyStats.parentNode.replaceChild(newBtn, refs.cheatApplyStats);
    refs.cheatApplyStats = newBtn;
    refs.cheatApplyStats.addEventListener('click', applyCheatStats);
  }
  
  // 添加遗物按钮
  if (refs.cheatAddRelic) {
    const newBtn = refs.cheatAddRelic.cloneNode(true);
    refs.cheatAddRelic.parentNode.replaceChild(newBtn, refs.cheatAddRelic);
    refs.cheatAddRelic = newBtn;
    refs.cheatAddRelic.addEventListener('click', cheatAddRelic);
  }
  
  // 添加增益按钮
  if (refs.cheatAddBonus) {
    const newBtn = refs.cheatAddBonus.cloneNode(true);
    refs.cheatAddBonus.parentNode.replaceChild(newBtn, refs.cheatAddBonus);
    refs.cheatAddBonus = newBtn;
    refs.cheatAddBonus.addEventListener('click', cheatAddBonus);
  }

  // 应用试炼修改按钮
  const applyTrialBtn = document.getElementById('cheatApplyTrial');
  if (applyTrialBtn) {
    const newBtn = applyTrialBtn.cloneNode(true);
    applyTrialBtn.parentNode.replaceChild(newBtn, applyTrialBtn);
    newBtn.addEventListener('click', applyCheatTrial);
  }

  // 清除试炼诅咒按钮
  const clearCursesBtn = document.getElementById('cheatClearCurses');
  if (clearCursesBtn) {
    const newBtn = clearCursesBtn.cloneNode(true);
    clearCursesBtn.parentNode.replaceChild(newBtn, clearCursesBtn);
    newBtn.addEventListener('click', cheatClearCurses);
  }

  // 应用永久修改按钮
  const applyPermBtn = document.getElementById('cheatApplyPerm');
  if (applyPermBtn) {
    const newBtn = applyPermBtn.cloneNode(true);
    applyPermBtn.parentNode.replaceChild(newBtn, applyPermBtn);
    newBtn.addEventListener('click', applyCheatPerm);
  }

  // 重置永久修改按钮（元素已在 P4 移除 → 这里的 if 会静默跳过，留着不碍事）
  const resetPermBtn = document.getElementById('cheatResetPerm');
  if (resetPermBtn) {
    const newBtn = resetPermBtn.cloneNode(true);
    resetPermBtn.parentNode.replaceChild(newBtn, resetPermBtn);
    newBtn.addEventListener('click', resetCheatPerm);
  }

  // ===== 实时战斗区（P4：替代原「试炼修改 / 永久解锁修改」两块）=====
  bindCheatRealtimeEvents();
}

function bindCheatRealtimeEvents() {
  function once(id, ev, fn) {
    const el = document.getElementById(id);
    if (!el || el.dataset.cheatBound === '1') return;
    el.dataset.cheatBound = '1';
    el.addEventListener(ev, fn);
  }
  once('cheatRtApply', 'click', applyCheatRealtime);
  once('cheatRtClearCurses', 'click', function () {
    const c = realtimeCheat();
    if (!c) return;
    c.clearCurses();
    addLog('（作弊）已清除所有诅咒');
    renderLog();
    showToast('已清除所有诅咒');
  });
  once('cheatRtGod', 'change', function () {
    const c = realtimeCheat();
    if (!c) {
      this.checked = false;   // 实时战斗没开：别让勾选框显示"已开"骗人
      return;
    }
    const on = c.god(this.checked);
    addLog('（作弊）无敌：' + (on ? '开' : '关'));
    renderLog();
  });
}

function realtimeCheat() {
  if (window.经典2D && window.经典2D.cheat) return window.经典2D.cheat;
  showToast('实时战斗尚未启动（当前是回合制界面）');
  return null;
}

function applyCheatRealtime() {
  const c = realtimeCheat();
  if (!c) return;
  const num = (id) => {
    const el = document.getElementById(id);
    if (!el || el.value === '') return null;
    const v = Number(el.value);
    return isFinite(v) ? v : null;
  };
  const hp = num('cheatRtHp');
  const maxHp = num('cheatRtMaxHp');
  const shield = num('cheatRtShield');
  const attack = num('cheatRtAttack');
  const floor = num('cheatRtFloor');
  const room = num('cheatRtRoom');
  // 先提上限再设当前值，否则「把血设成 999」会被旧上限截掉
  if (maxHp != null) c.setMaxHp(maxHp);
  if (hp != null) c.setHp(hp);
  if (shield != null) c.setShield(shield);
  if (attack != null) c.setAttack(attack);
  const relicInput = document.getElementById('cheatRtRelicInput');
  if (relicInput && relicInput.value.trim()) {
    const names = relicInput.value.split(/[，,;；|]/).map(x => x.trim()).filter(Boolean);
    let ok = 0;
    names.forEach(n => { if (c.addRelic(n)) ok += 1; });
    addLog(`（作弊）添加遗物 ${ok}/${names.length} 件`);
  }
  const curseInput = document.getElementById('cheatRtCurseInput');
  if (curseInput && curseInput.value.trim()) {
    const names = curseInput.value.split(/[，,;；|]/).map(x => x.trim()).filter(Boolean);
    let ok = 0;
    names.forEach(n => { if (c.addCurse(n)) ok += 1; });
    addLog(`（作弊）添加诅咒 ${ok}/${names.length} 条`);
  }
  if (floor != null) c.gotoFloor(floor);
  if (room != null) c.gotoRoom(room);
  renderLog();
  render();
  saveGame();
  // 应用后把勾选框与引擎对齐（无敌可能被 god2d / 别处改过）
  fillCheatRealtimeInputs();
  showToast('实时战斗改动已应用');
}

function fillCheatRealtimeInputs() {
  const c = runtimeCheatApi();
  if (!c) return;
  let s = null;
  try { s = c.snapshot(); } catch (e) { s = null; }
  if (!s) return;
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el && v != null) el.value = v;
  };
  set('cheatRtHp', s.hp);
  set('cheatRtMaxHp', s.maxHp);
  set('cheatRtShield', s.shield);
  set('cheatRtAttack', s.attack);
  const god = document.getElementById('cheatRtGod');
  if (god) god.checked = !!s.god;
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    addLog = 全部.addLog;
    addLuckyLevel = 全部.addLuckyLevel;
    addPotion = 全部.addPotion;
    chooseRelic = 全部.chooseRelic;
    getBonusChoices = 全部.getBonusChoices;
    getRelicOptions = 全部.getRelicOptions;
    refs = 全部.refs;
    render = 全部.render;
    renderBonusAndStats = 全部.renderBonusAndStats;
    renderLog = 全部.renderLog;
    renderRelics = 全部.renderRelics;
    saveGame = 全部.saveGame;
    showToast = 全部.showToast;
    spawnDamageFloat = 全部.spawnDamageFloat;
    state = 全部.state;
  });

  // ── 对外只暴露这一个对象 ──
  ns.作弊 = {
    CHEAT_PASSWORD: CHEAT_PASSWORD,
    cheatUnlocked: cheatUnlocked,
    runtimeHost: runtimeHost,
    inRealtimeBattle: inRealtimeBattle,
    runtimeCheatApi: runtimeCheatApi,
    pushRuntimeStats: pushRuntimeStats,
    pushRuntimeAll: pushRuntimeAll,
    openCheatModal: openCheatModal,
    verifyCheatPassword: verifyCheatPassword,
    closeCheatModal: closeCheatModal,
    cheatRelicPool: cheatRelicPool,
    populateCheatRelicSelect: populateCheatRelicSelect,
    populateCheatBonusSelect: populateCheatBonusSelect,
    applyCheatStats: applyCheatStats,
    cheatClearCurses: cheatClearCurses,
    applyCheatTrial: applyCheatTrial,
    applyTrialRelicEffect: applyTrialRelicEffect,
    cheatAddRelic: cheatAddRelic,
    applyTrialBonusEffect: applyTrialBonusEffect,
    cheatAddBonus: cheatAddBonus,
    applyCheatPerm: applyCheatPerm,
    resetCheatPerm: resetCheatPerm,
    rebindCheatEvents: rebindCheatEvents,
    bindCheatRealtimeEvents: bindCheatRealtimeEvents,
    realtimeCheat: realtimeCheat,
    applyCheatRealtime: applyCheatRealtime,
    fillCheatRealtimeInputs: fillCheatRealtimeInputs
  };
})(window.深渊);
