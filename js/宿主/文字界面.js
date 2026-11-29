// 模块：文字界面   职责：文字界面的 DOM 渲染与交互（render / 日志 / 遗物 / 增益 / 动作）
// 依赖：内核     暴露：深渊.文字界面
// 事件：订阅 状态变化 — 发布 玩家操作

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var activateHeroSkill, advanceRoom, attackEnemy, buyFromShop, cheatAddBonus, cheatAddRelic,
      chooseBonus, chooseEnding, chooseEvent, chooseHero, chooseReward, closeAttributeDetail,
      closeChangelogModal, closeCheatModal, closeConditionsModal, closeEncyclopediaModal, continueAdventure, countRelic,
      defend, difficultyModifiers, formatEnvDescription, getShopItemCost, heroOptions, isSettingEnabled,
      leaveShop, normalizeCustomDifficulty, prepareStrengthPotion, resolveEvent, restartCurrentRun, restoreHeroSkillBinding,
      roomTypeNames, saveGame, startCombat, state, updateRecords, usePotion;
  ns._外部["文字界面"] = ["activateHeroSkill","advanceRoom","attackEnemy","buyFromShop","cheatAddBonus","cheatAddRelic","chooseBonus","chooseEnding","chooseEvent","chooseHero","chooseReward","closeAttributeDetail","closeChangelogModal","closeCheatModal","closeConditionsModal","closeEncyclopediaModal","continueAdventure","countRelic","defend","difficultyModifiers","formatEnvDescription","getShopItemCost","heroOptions","isSettingEnabled","leaveShop","normalizeCustomDifficulty","prepareStrengthPotion","resolveEvent","restartCurrentRun","restoreHeroSkillBinding","roomTypeNames","saveGame","startCombat","state","updateRecords","usePotion"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

const refs = {
  playerName: document.getElementById('playerName'),
  playerHp: document.getElementById('playerHp'),
  playerAttack: document.getElementById('playerAttack'),
  playerShield: document.getElementById('playerShield'),
  playerGold: document.getElementById('playerGold'),
  playerPotions: document.getElementById('playerPotions'),
  heroSkill: document.getElementById('heroSkill'),
  floorLabel: document.getElementById('floorLabel'),
  roomProgress: document.getElementById('roomProgress'),
  roomList: document.getElementById('roomList'),
  eventTitle: document.getElementById('eventTitle'),
  difficultySelect: document.getElementById('difficultySelect'),
  encyclopediaButton: document.getElementById('encyclopediaButton'),
  conditionButton: document.getElementById('conditionButton'),
  conditionsModal: document.getElementById('conditionsModal'),
  conditionsList: document.getElementById('conditionsList'),
  encyclopediaModal: document.getElementById('encyclopediaModal'),
  encyclopediaList: document.getElementById('encyclopediaList'),
  encyclopediaCategories: document.getElementById('encyclopediaCategories'),
  encyclopediaBackButton: document.getElementById('encyclopediaBackButton'),
  bonusList: document.getElementById('bonusList'),
  difficultyStats: document.getElementById('difficultyStats'),
  eventText: document.getElementById('eventText'),
  actionArea: document.getElementById('actionArea'),
  logList: document.getElementById('logList'),
  restartButton: document.getElementById('restartButton'),
  changelogButton: document.getElementById('changelogButton'),
  changelogModal: document.getElementById('changelogModal'),
  changelogList: document.getElementById('changelogList'),
  modeToggle: document.getElementById('modeToggle'),
  saveButton: document.getElementById('saveButton'),
  cheatButton: document.getElementById('cheatButton'),
  cheatModal: document.getElementById('cheatModal'),
  cheatPasswordLayer: document.getElementById('cheatPasswordLayer'),
  cheatContentLayer: document.getElementById('cheatContentLayer'),
  cheatPasswordInput: document.getElementById('cheatPasswordInput'),
  cheatPasswordConfirm: document.getElementById('cheatPasswordConfirm'),
  cheatPasswordError: document.getElementById('cheatPasswordError'),
  cheatHp: document.getElementById('cheatHp'),
  cheatMaxHp: document.getElementById('cheatMaxHp'),
  cheatAttack: document.getElementById('cheatAttack'),
  cheatShield: document.getElementById('cheatShield'),
  cheatGold: document.getElementById('cheatGold'),
  cheatPotions: document.getElementById('cheatPotions'),
  cheatStrengthPotions: document.getElementById('cheatStrengthPotions'),
  cheatLucky: document.getElementById('cheatLucky'),
  cheatCritDamage: document.getElementById('cheatCritDamage'),
  cheatThorn: document.getElementById('cheatThorn'),
  cheatVampire: document.getElementById('cheatVampire'),
  cheatRelicSelect: document.getElementById('cheatRelicSelect'),
  cheatBonusSelect: document.getElementById('cheatBonusSelect'),
  cheatApplyStats: document.getElementById('cheatApplyStats'),
  cheatAddRelic: document.getElementById('cheatAddRelic'),
  cheatAddBonus: document.getElementById('cheatAddBonus'),
  cheatPasswordToggle: document.getElementById('cheatPasswordToggle'),
  tutorialButton: document.getElementById('tutorialButton'),
  cheatDodge: document.getElementById('cheatDodge'),
  cheatCombo: document.getElementById('cheatCombo'),
  cheatExecute: document.getElementById('cheatExecute'),
  cheatXp: document.getElementById('cheatXp'),
  saveManagerModal: document.getElementById('saveManagerModal'),
  saveManagerList: document.getElementById('saveManagerList'),
  saveManagerActive: document.getElementById('saveManagerActive'),
};

let renderPending = false;
function scheduleRender() {
  if (!renderPending) {
    renderPending = true;
    requestAnimationFrame(function() {
      renderPending = false;
      render();
    });
  }
}

function updateLowHpFog() {
  let fog = document.querySelector('.fog-layer');
  if (!fog) {
    fog = document.createElement('div');
    fog.className = 'fog-layer';
    document.body.appendChild(fog);
    console.log('雾层已在 updateLowHpFog 中重新创建');
  }

  let hp, maxHp;
  if (state.trial && state.trial?.active && state.trial.player) {
    hp = state.trial.player.hp;
    maxHp = state.trial.player.maxHp;
  } else if (state.player) {
    hp = state.player.hp;
    maxHp = state.player.maxHp;
  } else {
    // 玩家不存在时强制隐藏雾气
    fog.classList.remove('active');
    return;
  }

  if (maxHp > 0 && hp / maxHp <= 0.3) {
    fog.classList.add('active');
  } else {
    fog.classList.remove('active');
  }
}

function render() {
  // ===== 经典 2D 实时模式（经典2D.js）=====
  // 必须留在函数体最前面：scheduleRender 会在商店/事件路径高频调用 render。
  // 宿主返回 true = 本次 DOM 渲染由它接管（画布全屏盖在上面）；
  // 返回 false = 未接管（选英雄/选增益/死亡结算/引擎不可用回退）→ 照常走下面的回合制渲染。
  // 想临时关掉 2D：URL 加 ?classic2d=0，或 localStorage.abyss27_classic2d = '0'
  if (window.经典2D && window.经典2D.render()) return;
  // ===== BGM 场景同步（跟随游戏模式切换战斗/探索音乐） =====
  if (window.AbyssAudio && typeof window.AbyssAudio.syncScene === 'function') {
    try {
      AbyssAudio.syncScene(state);
    } catch (error) {
      console.warn('[音效] 场景同步失败:', error);
    }
  }
  updateLowHpFog();

  // ===== 环境显示更新 =====
  const envEl = document.getElementById('floorEnvironment');
  if (envEl) {
    if (state.environment) {
      // 移动端显示简短版本，完整描述放在 title 中
      const isMobile = window.innerWidth <= 768;
      const display = state.environment.displayValue ? ` (${state.environment.displayValue})` : '';
      // 移动端截断过长的环境名称
      let envName = state.environment.name;
      if (isMobile && envName.length > 6) {
        envName = envName.slice(0, 6) + '…';
      }
      envEl.textContent = `环境：${envName}${display}`;
      envEl.title = formatEnvDescription(state.environment) + (state.environment.displayValue ? ` (当前值：${state.environment.displayValue})` : '');
      envEl.style.display = 'inline-block';
      envEl.style.visibility = 'visible';
      envEl.style.opacity = '1';
    } else {
      envEl.textContent = '';
      envEl.style.display = '';
    }
  }

  // ===== 隐藏试炼信息条（确保非试炼模式下不显示） =====
  const trialInfo = document.getElementById('trialInfo');
  if (trialInfo) trialInfo.style.display = 'none';

  const trialBtn = document.getElementById('trialButton');
  if (trialBtn) {
    trialBtn.style.display = 'inline-block';
    // 入口常驻展示最深记录 —— 让试炼在经典模式里始终「有存在感」，
    // 而不是一个点进去就与主线无关的按钮
    if (typeof renderTrialEntryInfo === 'function') renderTrialEntryInfo();
  }
  const p = state.player;
  const actionArea = refs.actionArea || document.getElementById('actionArea');

  // ===== 同步模式切换按钮状态 =====
  if (refs.modeToggle) {
    refs.modeToggle.textContent = state.detailMode ? '详情模式' : '正常模式';
    refs.modeToggle.style.borderColor = state.detailMode ? 'var(--danger)' : 'var(--accent)';
  }

  refs.playerName.textContent = p.name;
  refs.playerHp.textContent = `${p.hp} / ${p.maxHp}`;
  if (p.hp <= p.maxHp * 0.3) {
    refs.playerHp.classList.add('low');
  } else {
    refs.playerHp.classList.remove('low');
  }
  const attackBonusParts = [];
  if (state.pendingAttackBoost > 0) attackBonusParts.push(`力量 +${state.pendingAttackBoost}`);
  if (state.heroSkillBonus > 0) attackBonusParts.push(`技能 +${state.heroSkillBonus}`);
  refs.playerAttack.textContent = attackBonusParts.length > 0
    ? `${p.attack} (${attackBonusParts.join('，')} 下一次)`
    : p.attack;
  refs.playerShield.textContent = p.shield;
  refs.playerGold.textContent = p.gold;
  refs.playerPotions.textContent = `治疗 ${p.potions}，力量 ${p.strengthPotions}`;
  document.querySelectorAll('#heroSkillStatus').forEach(el => {
    let skillText = state.hero?.skill?.name || '无';
    if (state.hero?.skill?.active) {
        skillText += ` | 主动: ${state.hero.skill.active.name}`;
    }
    el.textContent = skillText;
  });

  // 暴击率（含环境加成）
  const luckyText = document.getElementById('playerLucky');
  if (luckyText) {
    const baseLucky = (state.luckyLevel || 0) * 10;
    const bonusLucky = state.player.luckyBonus || 0;
    const chance = Math.min(baseLucky + bonusLucky, 100);
    luckyText.textContent = `${chance}%`;
    if (chance >= 100) {
      luckyText.style.color = '#f7b731';
      luckyText.style.textShadow = '0 0 20px rgba(247,183,49,0.3)';
    } else {
      luckyText.style.color = '';
      luckyText.style.textShadow = '';
    }
  }

  // 暴击伤害（含环境加成）
  const critDamageText = document.getElementById('playerCritDamage');
  if (critDamageText) {
    const baseCrit = state.critDamage || 150;
    const bonusCrit = state.player.critDamageBonus || 0;
    critDamageText.textContent = `${baseCrit + bonusCrit}%`;
  }

  // 荆棘（含环境加成）
  const thornText = document.getElementById('playerThorn');
  if (thornText) {
    const baseThorn = state.thornLevel || 0;
    const bonusThorn = state.player.thornBonus || 0;
    thornText.textContent = baseThorn + bonusThorn;
  }

  // 吸血（含环境加成）
  const vampireText = document.getElementById('playerVampire');
  if (vampireText) {
    const baseVampire = state.vampireLevel || 0;
    const bonusVampire = state.player.vampireBonus || 0;
    vampireText.textContent = baseVampire + bonusVampire;
  }

  document.querySelectorAll('#lifeShieldStatus').forEach(el => {
    el.textContent = state.hasLifeShield ? '✅ 已拥有' : '❌ 未拥有';
    el.style.color = state.hasLifeShield ? '#73f0b4' : '#666';
  });

  document.querySelectorAll('#doubleGoldStatus').forEach(el => {
    el.textContent = state.hasDoubleGold ? '✅ 已拥有' : '❌ 未拥有';
    el.style.color = state.hasDoubleGold ? '#f7b731' : '#666';
  });

  document.querySelectorAll('#ancientBlessStatus').forEach(el => {
    el.textContent = state.hasAncientBless ? '✅ 已拥有' : '❌ 未拥有';
    el.style.color = state.hasAncientBless ? '#ff6bff' : '#666';
  });

  // 闪避（含环境加成）
  const dodgeText = document.getElementById('playerDodge');
  if (dodgeText) {
    const baseDodge = (state.dodgeLevel || 0) * 5;
    const bonusDodge = state.player.dodgeBonus || 0;
    const chance = Math.min(baseDodge + bonusDodge, 50);
    dodgeText.textContent = `${chance}%`;
    if (chance >= 50) {
      dodgeText.style.color = '#f7b731';
      dodgeText.style.textShadow = '0 0 20px rgba(247,183,49,0.3)';
    } else {
      dodgeText.style.color = '';
      dodgeText.style.textShadow = '';
    }
  }

  // 连击（含环境加成）
  const comboText = document.getElementById('playerCombo');
  if (comboText) {
    const baseCombo = (state.comboLevel || 0) * 5;
    const bonusCombo = state.player.comboBonus || 0;
    const chance = Math.min(baseCombo + bonusCombo, 40);
    comboText.textContent = `${chance}%`;
    if (chance >= 40) {
      comboText.style.color = '#f7b731';
      comboText.style.textShadow = '0 0 20px rgba(247,183,49,0.3)';
    } else {
      comboText.style.color = '';
      comboText.style.textShadow = '';
    }
  }

  // 斩杀（暂不包含环境加成，但保留）
  const executeText = document.getElementById('playerExecute');
  if (executeText) {
    const chance = Math.min((state.executeLevel || 0) * 5, 40);
    executeText.textContent = `${chance}%`;
    if (chance >= 40) {
      executeText.style.color = '#ff6b6b';
      executeText.style.textShadow = '0 0 20px rgba(255,107,107,0.3)';
    } else {
      executeText.style.color = '';
      executeText.style.textShadow = '';
    }
  }

  if (refs.difficultySelect) {
    refs.difficultySelect.value = state.difficulty;
  }

  refs.floorLabel.textContent = `第 ${state.floor} 层 · ${state.roomIndex + 1}/${state.rooms.length} 间`;
  refs.roomProgress.textContent = `已抵达：${state.roomIndex} / ${state.rooms.length - 1}`;
  refs.roomList.innerHTML = '';
  renderRelics();
  state.rooms.forEach((room, index) => {
    const badge = document.createElement('div');
    badge.className = `room-badge${index === state.roomIndex ? ' current' : ''}`;
    badge.textContent = `${index + 1}. ${roomTypeNames[room.type]}`;
    refs.roomList.appendChild(badge);
  });

  renderBonusAndStats();
  const room = state.currentRoom;

  // ===== 游戏结束 =====
  if (state.mode === 'gameover') {
    refs.eventTitle.textContent = '战斗失败';
    refs.eventText.textContent = '你被深渊吞没，再试一次吧。';
    if (actionArea) {
      actionArea.innerHTML = '<button class="action-button danger" data-action="restart">重新开始</button>';
    }
    updateLowHpFog();
    return;
  }

  // ===== Boss 准备 =====
  if (state.mode === 'bossPrep' && state.currentRoom) {
    refs.eventTitle.textContent = `层主 ${state.floor}`;
    refs.eventText.textContent = `此刻你站在 Boss 之前，可以选择使用力量药水，效果仅持续下一回合。当前力量药水：${state.player.strengthPotions}`;
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    const canUseStrength = state.player.strengthPotions > 0 && state.pendingAttackBoost === 0;
    const strengthButton = document.createElement('button');
    strengthButton.className = 'action-button';
    strengthButton.textContent = '使用力量药水';
    strengthButton.dataset.action = 'strength-potion';
    if (!canUseStrength) {
      strengthButton.disabled = true;
      strengthButton.title = state.pendingAttackBoost > 0 ? '力量药水已准备，无法再次使用。' : '你没有力量药水可使用。';
    }
    if (actionArea) {
      actionArea.appendChild(strengthButton);
    }
    const startButton = document.createElement('button');
    startButton.className = 'action-button secondary';
    startButton.textContent = state.pendingAttackBoost > 0 ? '开始战斗（已准备）' : '开始战斗';
    startButton.dataset.action = 'boss-fight';
    if (actionArea) {
      actionArea.appendChild(startButton);
    }
    updateLowHpFog();
    return;
  }

  // ===== 战斗模式（新增/修正） =====
  if (state.mode === 'combat' && state.combat) {
    const enemy = state.combat.enemy;
    refs.eventTitle.textContent = enemy.name;

    // 计算敌人实际属性（基础 + 环境加成），显示时统一四舍五入为整数
    const actualCritDamage = Math.round((enemy.critDamage || 150) + (enemy.critDamageBonus || 0));
    const displayThorn = Math.round((enemy.thorn || 0) + (enemy.thornBonus || 0));
    const displayDodge = Math.round((enemy.dodge || 0) + (enemy.dodgeBonus || 0));
    const displayVampire = Math.round((enemy.vampire || 0) + (enemy.vampireBonus || 0));
    const displayCombo = Math.round((enemy.combo || 0) + (enemy.comboBonus || 0));
    const displayCrit = Math.round((enemy.crit || 0) + (enemy.critBonus || 0));
    const displayArmor = Math.round((enemy.armor || 0) + (enemy.armorBonus || 0));

    let enemyStatsText = `生命 ${Math.round(enemy.hp)} · 攻击 ${Math.round(enemy.attack)}`;
    if (displayThorn > 0) enemyStatsText += ` · 荆棘 ${displayThorn}`;
    if (displayDodge > 0) enemyStatsText += ` · 闪避 ${displayDodge}%`;
    if (displayVampire > 0) enemyStatsText += ` · 吸血 ${displayVampire}`;
    if (displayCombo > 0) enemyStatsText += ` · 连击 ${displayCombo}%`;
    if (displayCrit > 0) enemyStatsText += ` · 暴击 ${displayCrit}% (${actualCritDamage}%)`;
    if (displayArmor > 0) enemyStatsText += ` · 减伤 ${displayArmor}%`;

    // 玩家战斗统计
    const statText = `⚔️ 暴击 ${state.critCount||0}次 · ⚡ 连击 ${state.comboCount||0}次 · 💨 闪避 ${state.dodgeCount||0}次`;
    refs.eventText.innerHTML = `${enemyStatsText}<br><span style="color:var(--muted);font-size:0.85rem;">${statText}</span>`;

    // 技能函数可能在存档 / 快照 / 试炼备份里被 JSON 序列化丢掉：这里顺手接回来。
    // 不接的话按钮会因为「没有 execute」而根本不生成 —— 玩家连点都点不到，
    // 那比「点了没反应」更难排查。只在真的缺函数时才调用，平时零开销。
    if (state.hero && state.hero.id && state.hero.skill && state.hero.skill.active &&
        typeof state.hero.skill.active.execute !== 'function') {
      restoreHeroSkillBinding(state.hero);
    }

    // 生成操作按钮
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    const buttons = [
      { label: '攻击', action: 'attack', className: 'action-button' },
      { label: '防御', action: 'defend', className: 'action-button secondary' },
      { label: '治疗药水', action: 'potion', className: 'action-button' }
    ];
    // 条件里带上 execute：只有 active 对象、没有函数时，按钮就是个点了没反应的死按钮
    if (state.hero?.skill?.active && typeof state.hero.skill.active.execute === 'function' && !state.heroSkillUsed) {
      buttons.splice(1, 0, {
        label: state.hero.skill.active.name,
        action: 'hero-skill',
        className: 'action-button warning',
        title: state.hero.skill.active.description
      });
    }
    buttons.forEach(btn => {
      const button = document.createElement('button');
      button.className = btn.className;
      button.textContent = btn.label;
      button.dataset.action = btn.action;
      if (btn.title) {
        button.title = btn.title;
      }
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    updateLowHpFog();
    return;
  }

  // ===== 休整点 =====
  if (state.mode === 'rest') {
    refs.eventTitle.textContent = '休整点';
    refs.eventText.textContent = '你可以使用治疗药水恢复生命，或继续前进。';
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    if (state.player.potions > 0) {
      const usePotionBtn = document.createElement('button');
      usePotionBtn.className = 'action-button';
      usePotionBtn.textContent = '使用治疗药水';
      usePotionBtn.dataset.action = 'rest-use-potion';
      actionArea.appendChild(usePotionBtn);
    }
    const continueBtn = document.createElement('button');
    continueBtn.className = 'action-button secondary';
    continueBtn.textContent = '继续前进';
    continueBtn.dataset.action = 'rest-continue';
    actionArea.appendChild(continueBtn);
    return;
  }

  // ===== 随机事件选择 =====
  if (state.mode === 'eventChoice') {
    refs.eventTitle.textContent = '随机事件';
    refs.eventText.textContent = '选择一项结果，事件结束后继续前进。';
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    state.eventOptions.forEach((option, index) => {
      const button = document.createElement('button');
      button.className = 'action-button';
      button.textContent = `${option.label}`;
      button.title = option.description;
      button.dataset.action = `event-${index}`;
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    return;
  }

  // ===== 奖励选择 =====
  if (state.mode === 'reward') {
    refs.eventTitle.textContent = '选择奖励';
    refs.eventText.textContent = '从以下奖励中挑选一个，继续向前推进。';
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    state.rewardOptions.forEach((option, index) => {
      const button = document.createElement('button');
      button.className = 'action-button';
      button.textContent = option.label;
      button.dataset.action = `reward-${index}`;
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    return;
  }

  // ===== Boss 胜利 =====
  if (state.mode === 'bossVictory') {
    refs.eventTitle.textContent = 'Boss 胜利';
    refs.eventText.textContent = '你击败了Boss，可先选择一个奖励，之后再选择是否结束冒险。';
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    if (state.rewardOptions.length > 0) {
      state.rewardOptions.forEach((option, index) => {
        const button = document.createElement('button');
        button.className = 'action-button';
        button.textContent = option.label;
        button.dataset.action = `reward-${index}`;
        if (actionArea) {
          actionArea.appendChild(button);
        }
      });
    }
    const continueButton = document.createElement('button');
    continueButton.className = 'action-button secondary';
    continueButton.textContent = '继续冒险';
    continueButton.dataset.action = 'continue-adventure';
    if (actionArea) {
      actionArea.appendChild(continueButton);
    }
    state.endOptions.forEach((option, index) => {
      const button = document.createElement('button');
      button.className = 'action-button secondary';
      button.textContent = option.title;
      button.title = option.description;
      button.dataset.action = `end-${index}`;
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    return;
  }

  // ===== 通关选择 =====
  if (state.mode === 'victoryChoice') {
    refs.eventTitle.textContent = '通关选择';
    refs.eventText.textContent = '你可以选择结束冒险，或继续闯荡更深的深渊。';
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    state.endOptions.forEach((option, index) => {
      const button = document.createElement('button');
      button.className = 'action-button';
      button.textContent = option.title;
      button.title = option.description;
      button.dataset.action = `end-${index}`;
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    const continueButton = document.createElement('button');
    continueButton.className = 'action-button secondary';
    continueButton.textContent = '继续冒险';
    continueButton.dataset.action = 'continue-adventure';
    if (actionArea) {
      actionArea.appendChild(continueButton);
    }
    return;
  }

  // ===== 结局展示 =====
  if (state.mode === 'finished' && state.endResult) {
    refs.eventTitle.textContent = `结局：${state.endResult.title}`;
    refs.eventText.textContent = state.endResult.description;
    if (actionArea) {
      actionArea.innerHTML = '';
      const continueButton = document.createElement('button');
      continueButton.className = 'action-button secondary';
      continueButton.textContent = '继续冒险';
      continueButton.dataset.action = 'continue-adventure';
      actionArea.appendChild(continueButton);

      const restartButton = document.createElement('button');
      restartButton.className = 'action-button';
      restartButton.textContent = '重新开始';
      restartButton.dataset.action = 'restart';
      actionArea.appendChild(restartButton);
    }
    return;
  }

  // ===== 选择英雄 =====
  if (state.mode === 'heroSelect') {
    refs.eventTitle.textContent = '选择英雄';
    // 英雄数量按 heroOptions 实数走：这里原来写死“十一位”，早就和实际对不上了
    refs.eventText.textContent = `从 ${heroOptions.length} 位英雄中选择一位，每个英雄拥有专属属性与技能。` +
      '选完英雄和增益后才能进入实时战斗哦。';
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    heroOptions.forEach((hero, index) => {
      const button = document.createElement('button');
      button.className = 'action-button';
      button.textContent = `${hero.name}`;
      button.title = `${hero.description} 技能：${hero.skill.name} - ${hero.skill.description}` +
        (hero.skill.active ? `\n主动技能：${hero.skill.active.name} - ${hero.skill.active.description}` : '');
      button.dataset.action = 'choose-hero';
      button.dataset.index = String(index);
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    return;
  }

  // ===== 商店 =====
  if (state.mode === 'shop') {
    refs.eventTitle.textContent = '商店';

    let totalRemaining = 0;
    state.shopOptions.forEach(option => {
      const count = state.shopPurchaseCount?.[option.label] || 0;
      const max = option.maxPurchase || (option.rarity === 'rare' ? 5 : 20);
      totalRemaining += max - count;
    });

    refs.eventText.textContent = `${state.player.gold} 金币 | ${state.player.xp || 0} 经验。商店中还有 ${totalRemaining} 件商品可购买。`;

    if (actionArea) {
      actionArea.innerHTML = '';
    }
    state.shopOptions.forEach((option, index) => {
      const goldCost = getShopItemCost(option);
      const expCost = option.expCost || option.cost;
      const count = state.shopPurchaseCount?.[option.label] || 0;
      const max = option.maxPurchase || (option.rarity === 'rare' ? 5 : 20);
      const remaining = max - count;

      const canBuyGold = state.player.gold >= goldCost;
      const canBuyExp = state.player.xp >= expCost;
      const canBuy = canBuyGold || canBuyExp;

      const button = document.createElement('button');
      button.className = `action-button${option.rarity === 'rare' ? ' rare' : ''}`;
      let priceDisplay = '';
      if (goldCost === 0) {
        priceDisplay = '免费';
      } else if (canBuyGold) {
        priceDisplay = `💰${goldCost}`;
      } else if (canBuyExp) {
        priceDisplay = `⭐${expCost}`;
      } else {
        priceDisplay = `💰${goldCost}/⭐${expCost}`;
      }
      button.textContent = `${option.label} (${priceDisplay}) ${remaining > 0 ? `[剩余${remaining}次]` : '[已售罄]'}`;
      if (remaining <= 0 || !canBuy) {
        button.disabled = true;
        button.style.opacity = '0.4';
      }
      button.dataset.action = `shop-${index}`;
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    const skipButton = document.createElement('button');
    skipButton.className = 'action-button secondary';
    skipButton.textContent = '离开商店';
    skipButton.dataset.action = 'skip-shop';
    if (actionArea) {
      actionArea.appendChild(skipButton);
    }
    return;
  }

  // ===== 开局增益选择 =====
  if (state.mode === 'bonusSelect') {
    refs.eventTitle.textContent = '选择开局增益';
    refs.eventText.textContent = '从三种开局增益中选择一个。选完这一项就进入实时战斗哦。';
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    state.availableBonuses.forEach((bonus, index) => {
      const button = document.createElement('button');
      button.className = 'action-button';
      button.textContent = bonus.title;
      button.title = bonus.description;
      button.dataset.action = 'choose-bonus';
      button.dataset.index = String(index);
      if (actionArea) {
        actionArea.appendChild(button);
      }
    });
    return;
  }

  // ===== 普通事件房间（如宝箱、精英等） =====
  if (room) {
    refs.eventTitle.textContent = `${roomTypeNames[room.type]} · 第 ${state.floor} 层`;
    refs.eventText.textContent = getRoomDescription(room);
    if (actionArea) {
      actionArea.innerHTML = '';
    }
    if (state.mode === 'event') {
      const button = document.createElement('button');
      button.className = 'action-button';
      button.textContent = room.type === 'shop' ? '浏览商店' : '继续前进';
      button.dataset.action = 'resolve';
      if (actionArea) {
        actionArea.appendChild(button);
      }
    }
  }

  // 经验值显示
  const xpText = document.getElementById('playerXp');
  if (xpText) {
    xpText.textContent = state.player.xp || 0;
  }

  renderBonusAndStats();
  renderLog();
  updateLowHpFog();

  // ===== 自动保存 =====
  if (state.mode !== 'heroSelect' && state.mode !== 'start' && state.mode !== 'bonusSelect') {
    if (!window._saveCounter) window._saveCounter = 0;
    window._saveCounter++;
    if (window._saveCounter % 3 === 0) {
      saveGame();
    }
  }
}

function renderLog() {
  const list = refs.logList;
  if (!list) return;
  
  // 用 hash 判断是否需要更新
  const logHash = state.log.slice(-10).join('|');
  if (window._lastLogHash === logHash && !window._forceLogRender) return;
  window._lastLogHash = logHash;
  window._forceLogRender = false;
  
  const fragment = document.createDocumentFragment();
  const entries = state.log.slice(-10).reverse();
  for (const entry of entries) {
    const li = document.createElement('li');
    li.textContent = entry;
    fragment.appendChild(li);
  }
  list.innerHTML = '';
  list.appendChild(fragment);
}

function renderRelics() {
  const relicList = document.getElementById('relicList');
  if (!relicList) return;
  
  const relicHash = state.relics.map(r => r.label).join(',');
  if (window._lastRelicHash === relicHash) return;
  window._lastRelicHash = relicHash;
  
  relicList.innerHTML = '';
  if (state.relics.length === 0) {
    relicList.textContent = '暂无遗物';
    return;
  }
  
  const fragment = document.createDocumentFragment();
  for (const relic of state.relics) {
    const badge = document.createElement('div');
    badge.className = `relic-badge${relic.rarity === 'rare' ? ' rare' : ''}`;
    badge.textContent = relic.label;
    badge.title = relic.description || '';
    fragment.appendChild(badge);
  }
  relicList.appendChild(fragment);
}

function renderRoomList() {
  const container = refs.roomList;
  if (!container) return;
  
  container.innerHTML = '';
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < state.rooms.length; i++) {
    const room = state.rooms[i];
    const badge = document.createElement('div');
    badge.className = `room-badge${i === state.roomIndex ? ' current' : ''}`;
    badge.textContent = `${i + 1}. ${roomTypeNames[room.type]}`;
    fragment.appendChild(badge);
  }
  container.appendChild(fragment);
}

function renderBonusAndStats() {
  if (refs.bonusList) {
    const bonusHash = state.bonuses.map(b => b.title).join(',');
    if (window._lastBonusHash !== bonusHash) {
      window._lastBonusHash = bonusHash;
      refs.bonusList.innerHTML = '';
      if (state.bonuses.length === 0) {
        refs.bonusList.textContent = '暂无增益';
      } else {
        const fragment = document.createDocumentFragment();
        for (const bonus of state.bonuses) {
          const badge = document.createElement('div');
          badge.className = 'relic-badge';
          badge.textContent = bonus.title;
          badge.title = bonus.description;
          fragment.appendChild(badge);
        }
        refs.bonusList.appendChild(fragment);
      }
    }
  }

  if (refs.difficultyStats) {
    const record = state.records[state.difficulty] || { bestFloor: 0, clears: 0, deaths: 0 };
    const heroName = state.hero?.name || '未选择';
    const skillName = state.hero?.skill?.name || '无';
    const diffName = state.difficulty === 'hell' ? '地狱' : state.difficulty;
    const bonusNames = state.bonuses.length > 0 ? state.bonuses.map(b => b.title).join('，') : '无';
    
    // 用数据 hash 判断是否需要更新
    const statsHash = `${heroName}|${skillName}|${diffName}|${record.bestFloor}|${record.clears}|${record.deaths}|${bonusNames}`;
    if (window._lastStatsHash === statsHash) return;
    window._lastStatsHash = statsHash;
    
    refs.difficultyStats.innerHTML = `
      <div><span>当前英雄</span><strong>${heroName}</strong></div>
      <div><span>英雄技能</span><strong>${skillName}</strong></div>
      <div><span>当前难度</span><strong>${diffName}</strong></div>
      <div><span>最深层数</span><strong>${record.bestFloor}</strong></div>
      <div><span>通关次数</span><strong>${record.clears}</strong></div>
      <div><span>失败次数</span><strong>${record.deaths}</strong></div>
      <div><span>当前增益</span><strong>${bonusNames}</strong></div>
    `;
  }
}

function getRoomDescription(room) {
  switch (room.type) {
    case 'enemy':
      return '一群黑暗生物挡住了去路。准备迎战。';
    case 'shop':
      return '一个小型商贩在裂隙边缘摆摊，似乎懂得如何帮助你。';
    case 'rest':
      return '这里有一块被遗忘的石台，能让你短暂喘息。';
    case 'treasure':
      return '一只封存多年的宝箱静静地躺在角落。';
    case 'event':
      return '前方出现了奇异的场景，可能带来奖励或危险。';
    case 'elite':
      return '一名更强的守卫正等着你，这是一场精英战。';
    case 'boss':
      return '深渊的主人正在此地等待你的到来。';
    default:
      return '新的房间在你面前展开。';
  }
}

function addLog(message) {
  state.log.push(message);
  // ===== 限制日志数量，防止内存泄漏 =====
  if (state.log.length > 200) {
    state.log.splice(0, 50); // 保留最近 150 条，删除最旧的 50 条
  }
  renderLog();
}

function handleAction(event) {
  const btn = event.target.closest('button');
  if (!btn) return;
  const action = btn.dataset.action;
  if (!action) return;

  // 经典 2D 实时模式：先问宿主是否消费这个动作。
  // 必须放在 state.detailMode 拦截（下一段）之前，否则详情模式会吞掉 2D 操作。
  // 宿主默认放行（返回 false），顶栏的图鉴/设置/存档管理等照常由内核处理。
  if (window.经典2D && window.经典2D.handleAction(action)) return;

  // ===== 详情模式拦截（放行战斗操作） =====
  if (state.detailMode) {
    const isModalButton = btn.closest('.modal-content') !== null;
    const combatActions = ['attack', 'defend', 'potion', 'hero-skill', 'boss-fight', 'strength-potion'];
    if (!isModalButton && !combatActions.includes(action)) {
      const detail = btn.dataset.detail || btn.title || `按钮：${btn.textContent}`;
      showToast(detail);
      addLog(`ℹ️ ${detail}`);
      return;
    }
  }

  // ===== 涟漪效果 =====
  const rect = btn.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;
  btn.style.setProperty('--ripple-x', x + '%');
  btn.style.setProperty('--ripple-y', y + '%');

  let isModalCloseAction = false;

  if (action === 'attack') {
    attackEnemy();
  } else if (action === 'defend') {
    defend();
  } else if (action === 'potion') {
    usePotion();
  } else if (action === 'resolve') {
    resolveEvent();
  } else if (action === 'restart') {
    restartCurrentRun();
    return;
  } else if (action === 'skip-shop') {
    leaveShop();
  } else if (action.startsWith('shop-')) {
    buyFromShop(Number(action.split('-')[1]));
  } else if (action.startsWith('event-')) {
    chooseEvent(Number(action.split('-')[1]));
  } else if (action.startsWith('reward-')) {
    chooseReward(Number(action.split('-')[1]));
  } else if (action.startsWith('end-')) {
    chooseEnding(Number(action.split('-')[1]));
  } else if (action === 'choose-hero') {
    chooseHero(Number(event.target.dataset.index));
  } else if (action === 'choose-bonus') {
    chooseBonus(Number(event.target.dataset.index));
  } else if (action === 'strength-potion') {
    prepareStrengthPotion();
  } else if (action === 'boss-fight') {
    startCombat();
  } else if (action === 'rest-use-potion') {
    if (state.mode === 'rest') {
      if (state.player.potions <= 0) {
        addLog('你没有治疗药水可用。');
      } else {
        state.player.potions -= 1;
        const healAmount = 8;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + healAmount);
        addLog(`你在休整点使用了治疗药水，恢复了 ${healAmount} 点生命。`);
        spawnDamageFloat(healAmount, 'heal');
        render();
      }
    }
  } else if (action === 'rest-continue') {
    if (state.mode === 'rest') {
      let modifier = difficultyModifiers[state.difficulty] || difficultyModifiers.normal;
      if (state.difficulty === 'custom') {
        modifier = { restBonus: normalizeCustomDifficulty(state.customDifficulty).restBonus };
      }
      const extra = countRelic('神圣庇护') * 2;
      const restore = 5 + extra + (modifier.restBonus || 0);
      
      if (restore >= 0) {
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + restore);
        addLog(`你在休整点恢复了 ${restore} 点生命。`);
        spawnDamageFloat(restore, 'heal');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('heal');
          } catch (error) {
            console.warn('[音效] 音效播放失败:', error);
          }
        }
      } else {
        const damage = Math.abs(restore);
        state.player.hp = Math.max(1, state.player.hp - damage);
        addLog(`⚠️ 休整点环境恶劣，你受到了 ${damage} 点伤害！`);
        spawnDamageFloat(damage, 'damage');
        
        if (state.player.hp <= 0) {
          state.gameOver = true;
          state.mode = 'gameover';
          addLog('你在休整点倒下了...');
          if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try {
            AbyssAudio.sfx('defeat');
          } catch (error) {
            console.warn('[音效] 失败音效播放失败:', error);
          }
        }
          updateRecords(false);
          render();
          return;
        }
      }
      
      state.mode = 'event';
      advanceRoom();
      render();
      return;
    }
  } else if (action === 'hero-skill') {
    activateHeroSkill();
  } else if (action === 'continue-adventure') {
    continueAdventure();
  } else if (action === 'close-conditions') {
    closeConditionsModal();
    isModalCloseAction = true;
  } else if (action === 'close-encyclopedia') {
    closeEncyclopediaModal();
    isModalCloseAction = true;
  } else if (action === 'close-changelog') {
    closeChangelogModal();
    isModalCloseAction = true;
  } else if (action === 'close-attribute-detail') {
    closeAttributeDetail();
    isModalCloseAction = true;
  } else if (action === 'close-cheat') {
    closeCheatModal();
    isModalCloseAction = true;
  } else if (action === 'close-trial-shop') {
    closeTrialShop();
    isModalCloseAction = true;
  }

  if (!isModalCloseAction) {
    render();
    if (!window._saveCounter) window._saveCounter = 0;
    window._saveCounter++;
    if (window._saveCounter % 2 === 0) {
      saveGame();
    }
  }
}

function playScreenShake() {
    if (!isSettingEnabled('screenShake')) return;
    const shell = document.querySelector('.app-shell');
    if (!shell) return;
    shell.classList.add('shake');
    setTimeout(() => shell.classList.remove('shake'), 300);
}

function spawnDamageFloat(value, type = 'damage') {
  // ===== 飘字音效：所有类型的数值飘字都伴随对应音效 =====
  const FLOAT_SFX = {
    damage: 'hurt',
    attack: 'attack',
    heal: 'heal',
    shield: 'shield',
    gold: 'coin',
    relic: 'reward',
    lucky: 'lucky',
    thorn: 'thorn',
    vampire: 'vampire',
    crit: 'crit',
    dodge: 'dodge',
    combo: 'combo',
    execute: 'execute',
    xp: 'xp',
    buff: 'buff',
    debuff: 'debuff',
    levelUp: 'levelUp',
    goldLose: 'goldLose',
    wish: 'wish',
    whisper: 'whisper',
    anvil: 'anvil',
    dice: 'dice',
    splash: 'splash',
    sacrifice: 'sacrifice',
    door: 'door',
  };
  const sfxName = FLOAT_SFX[type] || 'hurt';
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      AbyssAudio.sfx(sfxName);
    } catch (e) {
      console.warn('[音效] 飘字音效播放失败:', e);
    }
  }
  if (!isSettingEnabled('floatText')) return;
  const el = document.createElement('div');
  el.className = `damage-float ${type}`;
  
  let color, prefix, size, left, top;
  
  if (type === 'attack') {
    color = '#f7b731';
    prefix = '⚔️ +';
    size = '2.2rem';
    left = 50 + Math.random() * 25;
    top = 25 + Math.random() * 25;
  } else if (type === 'heal') {
    color = '#73f0b4';
    prefix = '+';
    size = '2.4rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'shield') {
    color = '#6fc3ff';
    prefix = '+';
    size = '2.4rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'gold') {
    color = '#f7b731';
    prefix = '💰 +';
    size = '2rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'relic') {
    color = '#ff6bff';
    prefix = '✦ ';
    size = '2.6rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'lucky') {
    color = '#ff6b6b';
    prefix = '🎯 +';
    size = '2rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'thorn') {
    color = '#6fc3ff';
    prefix = '🌿 +';
    size = '2rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'vampire') {
    color = '#ff6b6b';
    prefix = '🩸 +';
    size = '2rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'crit') {
    color = '#ff6b6b';
    prefix = '💢 +';
    size = '2rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'dodge') {
    color = '#6fc3ff';
    prefix = '💨 ';
    size = '2.2rem';
    left = 40 + Math.random() * 20;
    top = 25 + Math.random() * 25;
  } else if (type === 'combo') {
    color = '#f7b731';
    prefix = '⚡ ';
    size = '2.2rem';
    left = 50 + Math.random() * 25;
    top = 25 + Math.random() * 25;
  } else if (type === 'execute') {
    color = '#ff3b3b';
    prefix = '💀 ';
    size = '2.6rem';
    left = 40 + Math.random() * 20;
    top = 20 + Math.random() * 20;
  } else if (type === 'xp') {
    color = '#a78bfa';
    prefix = '⭐ -';
    size = '2rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  } else if (type === 'goldLose') {
    color = '#f7b731';
    prefix = '💰 -';
    size = '2rem';
    left = 40 + Math.random() * 20;
    top = 30 + Math.random() * 20;
  }
    else {
    color = '#ff3b3b';
    prefix = '💀 -';
    size = '2.4rem';
    left = 15 + Math.random() * 20;
    top = 25 + Math.random() * 25;
  }
  
  el.textContent = `${prefix}${value}`;
  el.style.color = color;
  el.style.fontSize = size;
  el.style.left = left + '%';
  el.style.top = top + '%';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function showToast(message, type) {
  // 移除旧 Toast
  const oldContainer = document.querySelector('.toast-container');
  if (oldContainer) oldContainer.remove();

  // 如果消息为空，直接返回
  if (!message) return;

  // 类型映射：info / success / warning / error
  type = type || 'info';
  // 提示音效：错误蜂鸣 / 成功星辉
  if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
    try {
      if (type === 'error') AbyssAudio.sfx('error');
      else if (type === 'success') AbyssAudio.sfx('reward');
    } catch (error) {
      console.warn('[音效] 提示音效播放失败:', error);
    }
  }
  const iconMap = {
    info: 'ℹ',
    success: '✅',
    warning: '⚠️',
    error: '❌'
  };
  const icon = iconMap[type] || 'ℹ';

  // 创建容器
  const container = document.createElement('div');
  container.className = 'toast-container';

  // 创建 Toast 主体
  const toast = document.createElement('div');
  toast.className = `toast-message ${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${icon}</span>
    <span class="toast-text">${message}</span>
  `;

  // 点击 Toast 主体关闭
  toast.addEventListener('click', function closeToast() {
    toast.style.animation = 'toastSlideOut 0.25s ease forwards';
    setTimeout(() => {
      if (container.parentNode) container.remove();
    }, 300);
  });

  // 悬停暂停自动关闭计时器
  let autoCloseTimer = null;
  const autoCloseDelay = 2800;

  function startAutoClose() {
    if (autoCloseTimer) clearTimeout(autoCloseTimer);
    autoCloseTimer = setTimeout(() => {
      toast.style.animation = 'toastSlideOut 0.25s ease forwards';
      setTimeout(() => {
        if (container.parentNode) container.remove();
      }, 300);
    }, autoCloseDelay);
  }

  toast.addEventListener('mouseenter', () => {
    if (autoCloseTimer) {
      clearTimeout(autoCloseTimer);
      autoCloseTimer = null;
    }
  });

  toast.addEventListener('mouseleave', startAutoClose);

  container.appendChild(toast);
  document.body.appendChild(container);

  // 启动自动关闭
  startAutoClose();
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    activateHeroSkill = 全部.activateHeroSkill;
    advanceRoom = 全部.advanceRoom;
    attackEnemy = 全部.attackEnemy;
    buyFromShop = 全部.buyFromShop;
    cheatAddBonus = 全部.cheatAddBonus;
    cheatAddRelic = 全部.cheatAddRelic;
    chooseBonus = 全部.chooseBonus;
    chooseEnding = 全部.chooseEnding;
    chooseEvent = 全部.chooseEvent;
    chooseHero = 全部.chooseHero;
    chooseReward = 全部.chooseReward;
    closeAttributeDetail = 全部.closeAttributeDetail;
    closeChangelogModal = 全部.closeChangelogModal;
    closeCheatModal = 全部.closeCheatModal;
    closeConditionsModal = 全部.closeConditionsModal;
    closeEncyclopediaModal = 全部.closeEncyclopediaModal;
    continueAdventure = 全部.continueAdventure;
    countRelic = 全部.countRelic;
    defend = 全部.defend;
    difficultyModifiers = 全部.difficultyModifiers;
    formatEnvDescription = 全部.formatEnvDescription;
    getShopItemCost = 全部.getShopItemCost;
    heroOptions = 全部.heroOptions;
    isSettingEnabled = 全部.isSettingEnabled;
    leaveShop = 全部.leaveShop;
    normalizeCustomDifficulty = 全部.normalizeCustomDifficulty;
    prepareStrengthPotion = 全部.prepareStrengthPotion;
    resolveEvent = 全部.resolveEvent;
    restartCurrentRun = 全部.restartCurrentRun;
    restoreHeroSkillBinding = 全部.restoreHeroSkillBinding;
    roomTypeNames = 全部.roomTypeNames;
    saveGame = 全部.saveGame;
    startCombat = 全部.startCombat;
    state = 全部.state;
    updateRecords = 全部.updateRecords;
    usePotion = 全部.usePotion;
  });

  // ── 对外只暴露这一个对象 ──
  ns.文字界面 = {
    refs: refs,
    renderPending: renderPending,
    scheduleRender: scheduleRender,
    render: render,
    renderLog: renderLog,
    renderRelics: renderRelics,
    renderRoomList: renderRoomList,
    renderBonusAndStats: renderBonusAndStats,
    getRoomDescription: getRoomDescription,
    addLog: addLog,
    handleAction: handleAction,
    playScreenShake: playScreenShake,
    spawnDamageFloat: spawnDamageFloat,
    showToast: showToast,
    updateLowHpFog: updateLowHpFog
  };
})(window.深渊);
