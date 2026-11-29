// 模块：事件池   职责：随机事件完整列表 / 权重抽取 / 事件结算
// 依赖：内核     暴露：深渊.事件池
// 事件：订阅 — 发布 事件触发 / 事件结算

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var addComboLevel, addDodgeLevel, addExecuteLevel, addLog, addLuckyLevel, addPotion,
      advanceRoom, buildShopOptions, chooseRelicByRarity, getRandomRelicByRarity, playScreenShake, relicDisplayName,
      spawnDamageFloat, startCombat, state;
  ns._外部["事件池"] = ["addComboLevel","addDodgeLevel","addExecuteLevel","addLog","addLuckyLevel","addPotion","advanceRoom","buildShopOptions","chooseRelicByRarity","getRandomRelicByRarity","playScreenShake","relicDisplayName","spawnDamageFloat","startCombat","state"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

const ALL_EVENT_OPTIONS = [
  {
    label: '古老祭坛',
    description: '向祭坛献上一部分生命，获得一件遗物。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('sacrifice'); } catch (e) { console.warn('[音效] 献祭音效播放失败:', e); }
      }
      let shouldPayHp = true;
      let relicCount = 1;
      
      if (state.hasAncientBless && Math.random() < 0.25) {
        shouldPayHp = false;
        addLog('🙏 古神眷顾触发！这次献祭不扣血！');
      }
      
      if (shouldPayHp) {
        const hpCost = 6;
        state.player.hp = Math.max(1, state.player.hp - hpCost);
        addLog(`献祭 ${hpCost} 点生命`);
        spawnDamageFloat(hpCost, 'damage');
        playScreenShake();
        if (state.player.hp <= state.player.maxHp * 0.3) {
          document.getElementById('playerHp').classList.add('low');
        }
      }
      
      if (state.hasAncientBless) {
        if (Math.random() < 0.01) {
          relicCount = 4;
          addLog('🌟 古神大显灵！获得四倍遗物！！');
        } else if (Math.random() < 0.15) {
          relicCount = 2;
          addLog('✨ 古神眷顾触发！获得双倍遗物！');
        }
      }
      
      for (let i = 0; i < relicCount; i++) {
        chooseRelicByRarity();
      }
    }
  },
  {
    label: '隐秘宝箱',
    description: '打开宝箱，获得金币或受伤。',
    apply: () => {
      if (Math.random() < 0.6) {
        const gold = 18;
        state.player.gold += gold;
        addLog(`你找到了 ${gold} 金币。`);
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('chest'); } catch (e) { console.warn('[音效] 宝箱音效播放失败:', e); }
        }
      } else {
        state.player.hp = Math.max(1, state.player.hp - 4);
        addLog('你触发了陷阱，受到了 4 点伤害。');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('trap'); } catch (e) { console.warn('[音效] 陷阱音效播放失败:', e); }
        }
      }
      advanceRoom();
    }
  },
  {
    label: '暗影洞穴',
    description: '深入洞穴后，你要么找到珍贵补给，要么被毒烟侵蚀。',
    apply: () => {
      if (Math.random() < 0.5) {
        addPotion('heal', 1);
        addLog('你在洞穴深处找到了珍贵的治疗药水！');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('potion'); } catch (e) { console.warn('[音效] 药水音效播放失败:', e); }
        }
      } else {
        state.player.hp = Math.max(1, state.player.hp - 5);
        addLog('你吸入了毒烟，受到了 5 点伤害。');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('poison'); } catch (e) { console.warn('[音效] 毒烟音效播放失败:', e); }
        }
      }
      advanceRoom();
    }
  },
  {
    label: '古树祝福',
    description: '古树的力量恢复你部分生命，并赐予你短暂的守护。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('buff'); } catch (e) { console.warn('[音效] 祝福音效播放失败:', e); }
      }
      const heal = 7;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      state.player.shield += 2;
      addLog(`古树祝福你，恢复 ${heal} 点生命并获得 2 点护盾。`);
      spawnDamageFloat(heal, 'heal');
      spawnDamageFloat(2, 'shield');
      advanceRoom();
    }
  },
  {
    label: '商队劫掠',
    description: '你截获一支商队，获得金币但消耗体力。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('attack'); } catch (e) { console.warn('[音效] 劫掠音效播放失败:', e); }
      }
      const gain = 20;
      state.player.gold += gain;
      state.player.hp = Math.max(1, state.player.hp - 3);
      addLog(`你抢到了 ${gain} 金币，但损失 3 点生命。`);
      spawnDamageFloat(gain, 'gold');
      spawnDamageFloat(3, 'damage');
      advanceRoom();
    }
  },
  {
    label: '神秘商人',
    description: '用 30 金币购买一件随机遗物。',
    apply: () => {
      if (state.player.gold >= 30) {
        state.player.gold -= 30;
        addLog('支付 30 金币，获得一件遗物。');
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('buy'); } catch (e) { console.warn('[音效] 购买音效播放失败:', e); }
        }
        chooseRelicByRarity();
      } else {
        addLog('金币不足，神秘商人消失了。');
        advanceRoom();
      }
    }
  },
  {
    label: '诅咒之井',
    description: '献祭 10 点生命，获得 40 金币。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('sacrifice'); } catch (e) { console.warn('[音效] 献祭音效播放失败:', e); }
      }
      if (state.player.hp > 10) {
        state.player.hp -= 10;
        state.player.gold += 40;
        addLog('献祭 10 点生命，获得 40 金币。');
        spawnDamageFloat(10, 'damage');
        spawnDamageFloat(40, 'gold');
        playScreenShake();
      } else {
        state.player.hp = Math.max(1, state.player.hp - 3);
        state.player.gold += 12;
        addLog('生命不足，勉强献祭 3 点生命，获得 12 金币。');
        spawnDamageFloat(3, 'damage');
        spawnDamageFloat(12, 'gold');
      }
      if (state.player.hp <= state.player.maxHp * 0.3) {
        document.getElementById('playerHp').classList.add('low');
      }
      advanceRoom();
    }
  },
  {
    label: '智慧圣殿',
    description: '随机获得 攻击+1 或 生命上限+3。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('buff'); } catch (e) { console.warn('[音效] 圣殿音效播放失败:', e); }
      }
      if (Math.random() < 0.5) {
        state.player.attack += 1;
        addLog('智慧圣殿赐予你力量，攻击+1！');
        spawnDamageFloat(1, 'attack');
      } else {
        state.player.maxHp += 3;
        state.player.hp += 3;
        addLog('智慧圣殿赐予你生命，生命上限+3！');
        spawnDamageFloat(3, 'heal');
      }
      advanceRoom();
    }
  },
  {
    label: '治疗之泉',
    description: '恢复 8-12 点生命。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('splash'); } catch (e) { console.warn('[音效] 泉水音效播放失败:', e); }
      }
      const heal = 8 + Math.floor(Math.random() * 5);
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      addLog(`治疗之泉恢复了 ${heal} 点生命。`);
      spawnDamageFloat(heal, 'heal');
      advanceRoom();
    }
  },
  {
    label: '幸运骰子',
    description: '掷骰子：50% 获得 20 金币，50% 损失 10 金币。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('dice'); } catch (e) { console.warn('[音效] 骰子音效播放失败:', e); }
      }
      if (Math.random() < 0.5) {
        state.player.gold += 20;
        addLog('🎲 骰子点数大！获得 20 金币！');
        spawnDamageFloat(20, 'gold');
      } else {
        if (state.player.gold > 0) {
          const lost = Math.min(10, state.player.gold);
          state.player.gold -= lost;
          addLog(`🎲 骰子点数小...损失 ${lost} 金币。`);
          spawnDamageFloat(lost, 'goldLose');
        } else {
          addLog('🎲 骰子点数小...但你已经没有金币可输了。');
        }
      }
      advanceRoom();
    }
  },
  {
    label: '附魔铁砧',
    description: '支付 12 金币，随机提升攻击或护盾。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('anvil'); } catch (e) { console.warn('[音效] 铁砧音效播放失败:', e); }
      }
      if (state.player.gold >= 12) {
        state.player.gold -= 12;
        if (Math.random() < 0.5) {
          state.player.attack += 1;
          addLog('铁砧强化了武器，攻击+1！');
          spawnDamageFloat(1, 'attack');
        } else {
          state.player.shield += 4;
          addLog('铁砧强化了护甲，护盾+4！');
          spawnDamageFloat(4, 'shield');
        }
      } else {
        addLog('金币不足，铁砧碎了...');
      }
      advanceRoom();
    }
  },
  {
    label: '幽灵低语',
    description: '获得一个随机增益效果（暴击率+5% 或 吸血+1 或 荆棘+1）。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('whisper'); } catch (e) { console.warn('[音效] 低语音效播放失败:', e); }
      }
      const availableEffects = [];
      
      const currentChance = (state.luckyLevel || 0) * 10;
      if (currentChance < 100) {
        availableEffects.push(() => { 
          addLuckyLevel(0.5, '幽灵低语'); 
          spawnDamageFloat('+5%', 'lucky');
        });
      }
      
      availableEffects.push(() => { 
        state.vampireLevel = (state.vampireLevel || 0) + 1; 
        addLog('🩸 幽灵低语赐予你吸血+1！'); 
        spawnDamageFloat(1, 'vampire')
      });
      availableEffects.push(() => { 
        state.thornLevel = (state.thornLevel || 0) + 1; 
        addLog('🌿 幽灵低语赐予你荆棘+1！'); 
        spawnDamageFloat(1, 'thorn')
      });
      
      if (availableEffects.length > 0) {
        const effect = availableEffects[Math.floor(Math.random() * availableEffects.length)];
        effect();
      } else {
        addLog('幽灵低语在你耳边呢喃...但什么也没发生。');
      }
      advanceRoom();
    }
  },
  {
    label: '暗影交易',
    description: '用 20 生命换取 5 件随机遗物（出现概率极低）。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('whisper'); } catch (e) { console.warn('[音效] 暗影音效播放失败:', e); }
      }
      if (state.player.hp > 20) {
        state.player.hp -= 20;
        addLog(`你支付了 20 点生命进行暗影交易...`);
        spawnDamageFloat(20, 'damage');
        for (let i = 0; i < 5; i++) {
          const relic = getRandomRelicByRarity();
          if (!relic || typeof relic.apply !== 'function') continue;
          state.relics.push(relic);
          relic.apply();
          addLog(`获得遗物：${relicDisplayName(relic.label)}`);
        }
        addLog(`暗影交易完成！获得 5 件遗物！`);
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('reward'); } catch (e) { console.warn('[音效] 暗影交易音效播放失败:', e); }
        }
      } else {
        addLog(`生命不足 20 点，暗影交易失败...`);
      }
      advanceRoom();
    }
  },
  {
    label: '许愿池',
    description: '花费 20 金币，随机获得一项属性提升。',
    apply: () => {
      if (state.player.gold < 20) {
        addLog('金币不足 20，许愿池对你无动于衷...');
        advanceRoom();
        return;
      }
      
      state.player.gold -= 20;
      addLog('你向许愿池投入了 20 金币...');
      spawnDamageFloat(20, 'goldLose');
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('wish'); } catch (e) { console.warn('[音效] 许愿音效播放失败:', e); }
      }
      
      const rewards = [
        { label: '生命上限 +5', weight: 15, apply: () => { state.player.maxHp += 5; state.player.hp += 5; addLog('❤️ 许愿池回应了你：生命上限 +5！'); spawnDamageFloat(5, 'heal'); } },
        { label: '攻击 +1', weight: 12, apply: () => { state.player.attack += 1; addLog('⚔️ 许愿池回应了你：攻击 +1！'); spawnDamageFloat(1, 'attack'); } },
        { label: '护盾 +5', weight: 12, apply: () => { state.player.shield += 5; addLog('🛡️ 许愿池回应了你：护盾 +5！'); spawnDamageFloat(5, 'shield'); } },
        { label: '金币 +30', weight: 10, apply: () => { state.player.gold += 30; addLog('💰 许愿池回应了你：金币 +30！'); spawnDamageFloat(30, 'gold'); } },
        { label: '治疗药水 +2', weight: 10, apply: () => { addPotion('heal', 2); addLog('🧪 许愿池回应了你：治疗药水 +2！'); spawnDamageFloat(2, 'heal'); } },
        { label: '暴击率 +10%', weight: 8, apply: () => { addLuckyLevel(1, '许愿池'); } },
        { label: '暴击伤害 +10%', weight: 8, apply: () => { state.critDamage = (state.critDamage || 150) + 10; addLog(`💢 许愿池回应了你：暴击伤害 +10%！当前 ${state.critDamage}%`); spawnDamageFloat('+10%', 'crit'); } },
        { label: '荆棘 +1', weight: 8, apply: () => { state.thornLevel = (state.thornLevel || 0) + 1; addLog('🌿 许愿池回应了你：荆棘 +1！'); spawnDamageFloat(1, 'thorn'); } },
        { label: '吸血 +1', weight: 8, apply: () => { state.vampireLevel = (state.vampireLevel || 0) + 1; addLog('🩸 许愿池回应了你：吸血 +1！'); spawnDamageFloat(1, 'vampire'); } },
        { label: '闪避 +5%', weight: 5, apply: () => { addDodgeLevel(1, '许愿池'); } },
        { label: '连击 +5%', weight: 5, apply: () => { addComboLevel(1, '许愿池'); } },
        { label: '斩杀 +5%', weight: 5, apply: () => { addExecuteLevel(1, '许愿池'); } },
        { label: '力量药水 +1', weight: 6, apply: () => { addPotion('strength', 1); addLog('🧪 许愿池回应了你：力量药水 +1！'); spawnDamageFloat(1, 'heal'); } },
        { label: '随机遗物', weight: 3, apply: () => { chooseRelicByRarity(false); addLog('✨ 许愿池回应了你：获得一件随机遗物！'); } },
      ];
      
      let totalWeight = 0;
      rewards.forEach(r => totalWeight += r.weight);
      
      let random = Math.random() * totalWeight;
      let selected = rewards[0];
      for (const reward of rewards) {
        random -= reward.weight;
        if (random <= 0) {
          selected = reward;
          break;
        }
      }
      
      if (selected.label === '随机遗物') {
        if (!window._wishPoolAdvance) {
          window._wishPoolAdvance = true;
          selected.apply();
          if (selected.label !== '随机遗物') {
            advanceRoom();
          }
          window._wishPoolAdvance = false;
        }
      } else {
        selected.apply();
        advanceRoom();
      }
    }
  },
  {
    label: '知识祭坛',
    description: '向祭坛献上经验，获得遗物。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('sacrifice'); } catch (e) { console.warn('[音效] 献祭音效播放失败:', e); }
      }
      let expCost = 20;
      let relicCount = 1;
      
      if (state.hasAncientBless) {
        if (Math.random() < 0.25) {
          expCost = 0;
          addLog('🙏 古神眷顾触发！这次献祭不消耗经验！');
        } else if (Math.random() < 0.15) {
          relicCount = 2;
          addLog('✨ 古神眷顾触发！获得双倍遗物！');
        } else if (Math.random() < 0.01) {
          relicCount = 4;
          addLog('🌟 古神大显灵！获得四倍遗物！！');
        }
      }
      
      if (state.player.xp < expCost) {
        addLog(`经验不足（需 ${expCost}），知识祭坛没有回应...`);
        advanceRoom();
        return;
      }
      
      if (expCost > 0) {
        state.player.xp -= expCost;
        addLog(`献祭 ${expCost} 点经验`);
        spawnDamageFloat(expCost, 'xp');
      }
      
      for (let i = 0; i < relicCount; i++) {
        chooseRelicByRarity();
      }
    }
  },
  {
    label: '战斗导师',
    description: '一位神秘的战士愿意指点你，消耗15经验随机获得属性提升。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('buff'); } catch (e) { console.warn('[音效] 指导音效播放失败:', e); }
      }
      const cost = 15;
      if (state.player.xp < cost) {
        addLog(`经验不足（需 ${cost}），战斗导师摇头离去。`);
        advanceRoom();
        return;
      }
      state.player.xp -= cost;
      const rand = Math.random();
      let msg = '';
      if (rand < 0.45) {
        state.player.attack += 1;
        msg = '攻击 +1！';
        spawnDamageFloat(1, 'attack');
      } else if (rand < 0.90) {
        state.player.maxHp += 3;
        state.player.hp += 3;
        msg = '生命上限 +3！';
        spawnDamageFloat(3, 'heal');
      } else {
        state.player.attack += 1;
        state.player.maxHp += 3;
        state.player.hp += 3;
        msg = '两者都获得！攻击 +1，生命上限 +3！';
        spawnDamageFloat(1, 'attack');
        spawnDamageFloat(3, 'heal');
      }
      addLog(`战斗导师指导你，${msg}`);
      advanceRoom();
    }
  },
  {
    label: '恶魔低语',
    description: '聆听恶魔的低语，风险与收益并存。',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('whisper'); } catch (e) { console.warn('[音效] 低语音效播放失败:', e); }
      }
      if (Math.random() < 0.5) {
        state.player.gold = Math.max(0, state.player.gold - 10);
        state.player.hp = Math.max(1, state.player.hp - 8);
        addLog('你聆听了恶魔的低语，头脑一阵眩晕，晕了过去，金币-10，生命-8');
        spawnDamageFloat(8, 'damage');
        spawnDamageFloat(10, 'goldLose');
      } else {
        state.player.gold += 10;
        state.player.maxHp += 8;
        state.player.hp += 8;
        addLog('你聆听了恶魔的低语，通过了恶魔的考验，金币+10，生命上限+8');
        spawnDamageFloat(10, 'gold');
        spawnDamageFloat(8, 'heal');
      }
      advanceRoom();
    }
  },
  {
    label: '破败祭坛',
    description: '一个荒废百年的祭坛，会不会有遗物呢？',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('debuff'); } catch (e) { console.warn('[音效] 祭坛音效播放失败:', e); }
      }
      if (Math.random() < 0.5) {
        state.player.attack = Math.max(0, state.player.attack - 1);
        addLog('你踏入了这片破败之地，长时间的探索让你十分疲倦，攻击力-1');
        spawnDamageFloat(1, 'attack');
      } else {
        const relic = getRandomRelicByRarity();
        state.relics.push(relic);
        relic.apply();
        addLog(`你踏入了这片破败之地，长时间的探索后，你发现了一件遗物：${relicDisplayName(relic.label)}`);
        spawnDamageFloat('✨', 'relic');
      }
      advanceRoom();
    }
  },
  {
    label: '商队护送',
    description: '你遇到了一支商队，要不要帮忙呢？',
    apply: () => {
      if (Math.random() < 0.4) {
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('buff'); } catch (e) { console.warn('[音效] 护送成功音效播放失败:', e); }
        }
        state.shopLimitBonus = (state.shopLimitBonus || 0) + 2;
        addLog('你成功保全商队，获得了一张会员卡，所有商品限购次数+2！');
        spawnDamageFloat(2, 'relic');
      } else {
        if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
          try { AbyssAudio.sfx('trap'); } catch (e) { console.warn('[音效] 护送失败音效播放失败:', e); }
        }
        const lost = Math.floor(state.player.gold * 0.1);
        if (lost > 0) {
          state.player.gold -= lost;
          addLog(`你在护送途中遇到了一大群咕咕嘎嘎，任务失败，失去 ${lost} 金币`);
          spawnDamageFloat(lost, 'goldLose');
        } else {
          addLog('你在护送途中遇到了一大群咕咕嘎嘎，但你身无分文，它们失望地离开了。');
        }
      }
      advanceRoom();
    }
  },
  {
    label: '打抱不平',
    description: '你遇到了一个奸商，要不要讲讲价？',
    apply: () => {
      if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
        try { AbyssAudio.sfx('coin'); } catch (e) { console.warn('[音效] 讲价音效播放失败:', e); }
      }
      if (Math.random() < 0.5) {
        if (state.player.gold >= 1) {
          state.player.gold -= 1;
          addPotion('heal', 1);
          addLog('你用你惊人的口才说服了他，以1金币购买了1瓶治疗药水');
          spawnDamageFloat(1, 'goldLose');
          spawnDamageFloat(1, 'heal');
        } else {
          addLog('金币不足，你被奸商赶走了');
        }
      } else {
        if (state.player.gold >= 25) {
          state.player.gold -= 25;
          addPotion('heal', 1);
          addLog('你没有说服他，还被反将一军，以25金币购买了1瓶治疗药水');
          spawnDamageFloat(25, 'goldLose');
          spawnDamageFloat(1, 'heal');
        } else {
          addLog('金币不足，你被奸商赶走了');
        }
      }
      advanceRoom();
    }
  },
];

window.ALL_EVENT_OPTIONS = ALL_EVENT_OPTIONS;

function getRandomEvent() {
  // 拷贝后再打乱，避免原地修改全局 ALL_EVENT_OPTIONS 数组
  const shuffled = ALL_EVENT_OPTIONS.slice().sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 3);
}

function resolveEvent() {
  if (state.gameOver || state.mode === 'combat' || state.mode === 'reward') return;
  const room = state.currentRoom;
  if (!room) return;
  if (room.type === 'shop') {
    state.shopOptions = buildShopOptions();
    state.mode = 'shop';
    addLog('商店里出现了稀有商品。');
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('shop'); } catch (e) { console.warn('[音效] 商店音效播放失败:', e); }
    }
    return;
  }

  if (room.type === 'event') {
    state.eventOptions = getRandomEvent();
    state.mode = 'eventChoice';
    addLog('你遇到了一个随机事件。');
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('event'); } catch (e) { console.warn('[音效] 随机事件音效播放失败:', e); }
    }
    return;
  }

  if (room.type === 'rest') {
    state.mode = 'rest';
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('rest'); } catch (e) { console.warn('[音效] 休整音效播放失败:', e); }
    }
    return;
  }

  if (room.type === 'treasure') {
    state.player.gold += 15;
    addLog('你在宝箱中找到了 15 金币。');
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('chest'); } catch (e) { console.warn('[音效] 宝箱音效播放失败:', e); }
    }
    spawnDamageFloat(15, 'gold');
  }

  if (room.type === 'boss') {
    addLog('你终于走到了最后一关。');
  }

  if (room.type === 'elite') {
    startCombat(true);
    return;
  }

  advanceRoom();
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    addComboLevel = 全部.addComboLevel;
    addDodgeLevel = 全部.addDodgeLevel;
    addExecuteLevel = 全部.addExecuteLevel;
    addLog = 全部.addLog;
    addLuckyLevel = 全部.addLuckyLevel;
    addPotion = 全部.addPotion;
    advanceRoom = 全部.advanceRoom;
    buildShopOptions = 全部.buildShopOptions;
    chooseRelicByRarity = 全部.chooseRelicByRarity;
    getRandomRelicByRarity = 全部.getRandomRelicByRarity;
    playScreenShake = 全部.playScreenShake;
    relicDisplayName = 全部.relicDisplayName;
    spawnDamageFloat = 全部.spawnDamageFloat;
    startCombat = 全部.startCombat;
    state = 全部.state;
  });

  // ── 对外只暴露这一个对象 ──
  ns.事件池 = {
    ALL_EVENT_OPTIONS: ALL_EVENT_OPTIONS,
    getRandomEvent: getRandomEvent,
    resolveEvent: resolveEvent
  };
})(window.深渊);
