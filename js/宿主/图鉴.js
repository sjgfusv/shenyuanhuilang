// 模块：图鉴   职责：分类数据 / 条目渲染 / 属性说明 / 通关条件面板
// 依赖：内核、事件池     暴露：深渊.图鉴
// 事件：订阅 — 发布 图鉴打开

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var BONUS_POOL, CUSTOM_DIFFICULTY_HELP, ENVIRONMENT_EFFECTS, SHOP_ITEMS_COMMON, SHOP_ITEMS_RARE, getConditionEntries,
      heroOptions, refs, state;
  ns._外部["图鉴"] = ["BONUS_POOL","CUSTOM_DIFFICULTY_HELP","ENVIRONMENT_EFFECTS","SHOP_ITEMS_COMMON","SHOP_ITEMS_RARE","getConditionEntries","heroOptions","refs","state"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

function getEncyclopediaData() {
  return {
    '怪物': [
      { title: '黑暗爪牙', description: '普通敌人，生命和攻击随层数增长。' },
      { title: '骷髅骑兵', description: '普通敌人，拥有高额连击、闪避和暴击率。' },
      { title: '精英守卫', description: '更强的精英敌人，击败后可获得更多奖励。' },
      { title: '死尸', description: '腐朽的尸骸，攻击时75%概率扣除玩家2点生命上限和1点攻击，25%概率给予100金币。' },
      { title: '岩浆行者', description: '精英敌人，被击败后玩家将受到3回合的灼烧，每回合损失3生命和1生命上限。' },
      { title: '影（窃）', description: '精英敌人，被击败后窃取玩家15%的金币。' },
      { title: '影（附身）', description: '精英敌人，被击败后使玩家下次受到的伤害增加30%。' },
      { title: '影（魅）', description: '精英敌人，被击败后使玩家接下来3回合伤害减少10%。' },
      { title: '死灵法师', description: '精英敌人，被击败后将下一个房间变为敌袭或精英战（50%概率各半）。' },
      { title: '层主', description: '每层 Boss，通关后可选择多个结局。' },
      { title: '影之皇', description: 'Boss，30%概率出现。进场时随机触发：下次受伤+40%/护盾归零/封印属性/无事发生。击败后全属性+5%。' },
      { title: '镜像怪', description: '镜像房间出现，攻击力为玩家的40%，血量为玩家的50%。' },
      { title: '复制法师', description: '镜像房间出现，攻击力为玩家的75%，血量为玩家的90%。' },
      { title: '咕咕嘎嘎', description: '神秘的怪物，血量40攻击3。若两次攻击后未死，则会诅咒下一间房间也变成它。' },
    ],
    '遗物': (() => {
      // 数据源 = 宿主的 24 件池（唯一实现），图鉴不再手抄 ——
      // 之前那份硬编码 17 条是旧遗物，早就和实现脱节了（还漏了 2 条条件遗物）。
      const QUAL = { common: '普通', rare: '稀有', legendary: '传说' };
      const pool = (window.经典2D && typeof window.经典2D.relicPool === 'function')
        ? window.经典2D.relicPool() : [];
      if (!pool.length) {
        // 宿主没加载（理论上不会发生）：给一句说明，而不是显示一份过期的假数据
        return [{ title: '（实时战斗未加载）', description: '遗物数据来自 经典2D.js，请在游戏内查看。' }];
      }
      return pool.map(r => ({
        // 双套遗物（2.9.2 F7）：图鉴标题两套都列，描述给"近战版"——
        // 文字模式没有"当前英雄"的概念，两套都写清楚才算说明白
        title: (r.rangedLabel ? (r.label + ' / ' + r.rangedLabel) : r.label) +
          '（' + (QUAL[r.quality] || '普通') + '）',
        description: r.rangedDesc
          ? ('近战：' + r.desc + '　｜　远程：' + r.rangedDesc)
          : r.desc
      }));
    })(),
    '道具&商品': (() => {
      // 与商店共用同一份目录（SHOP_ITEMS_COMMON / SHOP_ITEMS_RARE）——
      // 以前这里是手抄的，抄出了商店里并不存在的「强化武器」。
      const list = (typeof SHOP_ITEMS_COMMON !== 'undefined' ? SHOP_ITEMS_COMMON : [])
        .concat(typeof SHOP_ITEMS_RARE !== 'undefined' ? SHOP_ITEMS_RARE : []);
      return list.map(it => ({
        title: it.label + '（' + it.cost + ' 金币）',
        description: (it.desc || '') + (it.rarity === 'rare' ? '　· 稀有' : '')
      }));
    })(),
    '增益': (() => {
      // 3.0 批3：数据源 = BONUS_POOL（开局增益的**唯一实现**），不再手抄。
      // 之前这里抄了 13 条，而池子里有 30 项 —— 图鉴既漏了 17 项，
      // 描述也停在文字模式（"每回合获得 2 点护盾"），而 2D 里那已经改成
      // "每房间开始 +2 护盾"了（批2 的语义重译）。手抄一份迟早说谎，
      // 与「遗物」「道具&商品」两条用的是同一个原则（产品约束 5：图鉴与运行时同源）。
      return BONUS_POOL.map(b => ({ title: b.title, description: b.description }));
    })(),
    '英雄技能': heroOptions.map(hero => ({
      title: `${hero.name}：${hero.skill.name}`,
      description: `${hero.skill.description}` + (hero.skill.active ? ` 主动技能：${hero.skill.active.name} - ${hero.skill.active.description}` : '')
    })),
    '随机事件': [
      { title: '古老祭坛', description: '献祭 6 点生命获得一件遗物。古神眷顾可免扣血或获得双倍/四倍遗物。' },
      { title: '隐秘宝箱', description: '60% 获得 18 金币，40% 受到 4 点伤害。' },
      { title: '暗影洞穴', description: '50% 获得 1 瓶治疗药水，50% 受到 5 点伤害。' },
      { title: '古树祝福', description: '恢复 7 点生命并获得 2 点护盾。' },
      { title: '商队劫掠', description: '获得 20 金币，但损失 3 点生命。' },
      { title: '神秘商人', description: '花费 30 金币购买一件随机遗物（按稀有度权重）。' },
      { title: '诅咒之井', description: '献祭 10 点生命获得 40 金币。生命不足时改为献祭 3 点生命获得 12 金币。' },
      { title: '智慧圣殿', description: '随机获得 攻击+1 或 生命上限+3。' },
      { title: '治疗之泉', description: '恢复 8-12 点生命（随机）。' },
      { title: '幸运骰子', description: '50% 获得 20 金币，50% 损失 10 金币。' },
      { title: '附魔铁砧', description: '花费 12 金币，50% 攻击+1，50% 护盾+4。' },
      { title: '幽灵低语', description: '随机获得：暴击率+5%、吸血+1 或 荆棘+1。暴击率满时自动排除该选项。' },
      { title: '暗影交易', description: '支付 20 点生命换取 5 件随机遗物（出现概率极低）。' },
      { title: '许愿池', description: '花费 20 金币，随机获得一项属性提升（含随机遗物）。' },
      { title: '知识祭坛', description: '献祭 20 点经验获得一件遗物。古神眷顾可免消耗或获得双倍/四倍遗物。' },
      { title: '战斗导师', description: '消耗经验提升属性：消耗15经验，45%概率获得攻击+1，45%概率获得生命上限+3，10%概率两者都获得' },
      { title: '恶魔低语', description: '50% 金币-10、生命-8；50% 金币+10、生命上限+8。' },
      { title: '破败祭坛', description: '50% 攻击-1；50% 获得一件随机遗物。' },
    ],
    '诅咒': (() => {
      // 数据源与玩法一致：诅咒只在「深渊裂隙」里主动换取，分轻 / 重两档（规划 §3.5）。
      // 不再读试炼的 TRIAL_CURSES —— 那套「每回合」的描述在实时里已经不成立了。
      const light = ['脆弱', '护甲腐蚀', '药水衰减', '迟钝'];
      const heavy = ['荆棘诅咒', '易伤', '生命流失', '虚弱', '吸血反噬', '贪婪'];
      const desc = {
        '脆弱': '每 5 秒失去 2 点护盾',
        '护甲腐蚀': '每 5 秒失去 1 点护盾',
        '药水衰减': '所有治疗效果减半（药水 / 祭坛 / 技能）',
        '迟钝': '每 5 秒闪避 −5%（最低 0）；清空房间后恢复',
        '荆棘诅咒': '每次被命中额外承受 1 点伤害',
        '易伤': '每次被命中额外承受 2 点伤害',
        '生命流失': '每 5 秒失去 1 点生命（无视护盾）',
        '虚弱': '每 5 秒攻击 −1（最低 1）；清空房间后恢复',
        '吸血反噬': '每次命中敌人后自身失去 1 点生命（无视护盾）',
        '贪婪': '击杀与开箱获得的金币减半'
      };
      return light.map(n => ({ title: '轻 · ' + n, description: desc[n] || '' }))
        .concat(heavy.map(n => ({ title: '重 · ' + n, description: desc[n] || '' })));
    })(),
    '地形与机制': (() => {
      // 与引擎运行时常量同源：2.9 的骨架 / 机制 / 魂晶 / 怪物节奏说明由
      // 战斗2D.getCodexData() 现拼，主程序不再手抄一份（改数值图鉴会跟着变）。
      if (!(window.战斗2D && typeof window.战斗2D.getCodexData === 'function')) {
        return [{
          title: '（进入战斗后可用）',
          description: '2.9 的地形骨架、机制房、魂晶与怪物节奏说明由 战斗2D.js 的运行时常量生成；进入一局后即可在「地形与机制」里查看。'
        }];
      }
      try {
        const data = window.战斗2D.getCodexData();
        return (data && data.entries ? data.entries : []).map(e => ({
          title: e.title, description: e.description
        }));
      } catch (err) {
        console.warn('[图鉴] 读取 2.9 地形与机制数据失败：', err);
        return [];
      }
    })(),
    '实时战斗技巧': [
      { title: '菜单与快捷键', description: 'HUD 的「菜单」按钮或 Esc 键打开本局中枢：左边是本局状态（生命 / 护盾 / 体力 / 金币 / 遗物 / 诅咒明细），右边是通关条件 / 图鉴 / 教程 / 设置 / 存档管理 / 作弊 / 切换老版 2.6 与难度切换，底部是继续战斗 / 结束本局。再按一次 Esc 收起。' },
      { title: '完美闪避', description: '敌人攻击命中的瞬间闪避 → 体力全额返还、震开周围敌人，并进入「锐利」状态（伤害 ×2.2）。' },
      { title: '完美格挡', description: '举盾成型后的短窗口内挡下攻击 → 完全免伤并反弹，同时获得护盾与盾反窗口。' },
      { title: '盾反', description: '完美格挡后的窗口内出手 → 伤害翻倍的前冲反击。' },
      { title: '跳劈', description: '滞空时挥砍 → 高速下坠斩；命中与落地都会造成范围冲击，还有概率把敌人砸进地里。' },
      { title: '狂怒', description: '挨打、连招、完美操作与击杀都会攒怒；满槽后爆发：伤害 ×1.5、移速与攻速提升，代价是受伤 +15%。' },
      { title: '连携（技巧资源）', description: '完美闪避 / 完美格挡各攒 1 点，显示在主角头顶的菱形点上（上限 3）。点数会被下一次主动攻击吃掉：伤害 ×1.6，跳劈还会连带放大落地冲击波。真掉血就全部清零 —— 所以「先攒着」本身就是一个赌注。' },
      { title: '机制型敌人', description: '三种怪各针对一种省事的打法：铁壁兵正面免疫（跳劈或绕后才行）、织网者吐网减速（闪避可撕开）、献祭者给同伴套血盾（得先点掉它，中盾的怪身上有青色环）。' },
      { title: '遗物流派', description: '遗物分血怒 / 完美 / 连携 / 贪婪四派，效果都挂在能主动去创造的状态上（残血、连携、完美判定），同派之间互相放大 —— 三选一卡片上的标签就是流派名，照着凑就是一套构筑。' },
      { title: '腐化脉冲', description: '所有「每回合」类诅咒与环境效果按固定节拍结算（默认 5 秒，越深入越快）。HUD 会显示当前节拍。' },
      { title: '深渊裂隙', description: '每层打完层主后出现：以诅咒为代价换取遗物与金币。可在商店买「净化」、或在祭坛献祭生命来解除。' },
      { title: '遗物', description: '挂在引擎既有机制上的永久强化（完美窗口 / 盾反倍率 / 连招窗口 / 跳劈倍率 / 体力 / 狂怒获取…）。精英与层主必掉。' },
    ],
    '环境效果': (() => {
      if (typeof ENVIRONMENT_EFFECTS === 'undefined') return [];
      return ENVIRONMENT_EFFECTS.map(e => ({
        title: e.name,
        description: e.description.replace(/\{[^}]+\}/g, '随楼层与难度变化')
      }));
    })(),
    '自定义难度': (() => {
      const labels = {
          customDifficultyEnabled: '启用自定义规则（总开关）',
          customEnemyHp: '敌人生命倍率', customEnemyAtk: '敌人攻击倍率',
          customGoldReward: '金币获取', customShopCost: '商店价格',
          customRestBonus: '休息恢复', customEnemyExtra: '敌人属性强度',
          customEnvironmentScale: '环境强度', customTrialRounds: '试炼回合上限',
          customRewardCount: '奖励选项数',
          customGlassCannon: '规则：玻璃大炮', customOneHitKill: '规则：一击必杀',
          customEscalatingPressure: '规则：递增压迫', customCurseLevel: '规则：诅咒层级',
          customRoomCount: '规则：每层房间数', customFloorCap: '规则：楼层上限',
          customEnemyThornInject: '规则：荆棘注入', customEnemyDodgeInject: '规则：闪避注入',
          customEnemyVampireInject: '规则：吸血注入', customEnemyComboInject: '规则：连击注入',
          customEnemyCritInject: '规则：暴击注入',
          customGugugagaChance: '规则：咕咕嘎嘎概率', customDeadBodyChance: '规则：死尸概率',
          customEliteChance: '规则：精英化概率', customEnemyGrowthCurve: '规则：敌人成长曲线',
          customCommonWeight: '规则：普通权重', customRareWeight: '规则：稀有权重',
          customLegendaryWeight: '规则：传说权重', customRelicBlacklist: '规则：遗物黑名单',
          customEnvironmentPreset: '规则：固定环境'
      };
      return Object.entries(CUSTOM_DIFFICULTY_HELP).map(([id, text]) => ({
          title: labels[id] || id,
          description: text.replace(/^【[^】]+】/, '')
      }));
    })(),
  };
}

function openConditionsModal() {
  if (!refs.conditionsModal || !refs.conditionsList) return;
  refs.conditionsList.innerHTML = '';
  getConditionEntries().forEach(entry => {
    const item = document.createElement('div');
    item.className = `condition-item${entry.achieved ? ' achieved' : ''}`;
    item.innerHTML = `<strong>${entry.title}</strong><p>${entry.description}</p><p class="condition-progress">${entry.progress}</p>`;
    refs.conditionsList.appendChild(item);
  });
  refs.conditionsModal.classList.remove('hidden');
}

function closeConditionsModal() {
  if (!refs.conditionsModal) return;
  refs.conditionsModal.classList.add('hidden');
}

function openEncyclopediaModal() {
  if (!refs.encyclopediaModal || !refs.encyclopediaList) return;
  
  state.encyclopediaState.viewMode = 'categories';
  state.encyclopediaState.currentCategory = null;
  
  const modalContent = refs.encyclopediaModal.querySelector('.modal-content');
  const backdrop = refs.encyclopediaModal.querySelector('.modal-backdrop');
  if (modalContent) {
    modalContent.style.animation = '';
  }
  if (backdrop) {
    backdrop.style.animation = '';
  }
  
  refs.encyclopediaModal.classList.remove('hidden');
  renderEncyclopedia();
}

function closeEncyclopediaModal() {
  if (!refs.encyclopediaModal) return;
  
  const modalContent = refs.encyclopediaModal.querySelector('.modal-content');
  const backdrop = refs.encyclopediaModal.querySelector('.modal-backdrop');
  
  if (modalContent) {
    modalContent.style.animation = 'fadeOut 0.3s ease forwards';
  }
  if (backdrop) {
    backdrop.style.animation = 'fadeOut 0.3s ease forwards';
  }
  
  setTimeout(() => {
    refs.encyclopediaModal.classList.add('hidden');
    if (modalContent) {
      modalContent.style.animation = '';
    }
    if (backdrop) {
      backdrop.style.animation = '';
    }
  }, 300);
}

function openAttributeDetail(attrKey) {
  const modal = document.getElementById('attributeDetailModal');
  const title = document.getElementById('attributeDetailTitle');
  const content = document.getElementById('attributeDetailContent');
  
  if (!modal || !title || !content) return;
  
  const details = getAttributeDetails(attrKey);
  title.textContent = details.title;
  content.innerHTML = details.content;
  
  modal.classList.remove('hidden');
}

function closeAttributeDetail() {
  const modal = document.getElementById('attributeDetailModal');
  if (modal) modal.classList.add('hidden');
}

function getAttributeDetails(attrKey) {
  const p = state.player;
  const details = {
    '生命': {
      title: '生命',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">当前生命</span> <strong style="color:var(--danger);float:right;">${p.hp}</strong></div>
          <div><span style="color:var(--muted);">最大生命</span> <strong style="color:var(--text);float:right;">${p.maxHp}</strong></div>
          <div><span style="color:var(--muted);">生命比例</span> <strong style="color:${p.hp/p.maxHp > 0.3 ? 'var(--accent)' : 'var(--danger)'};float:right;">${Math.round(p.hp/p.maxHp*100)}%</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">生命值归零时游戏结束。可通过治疗药水、休息、遗物等方式恢复。</div>
        </div>
      `
    },
    '攻击': {
      title: '攻击',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">基础攻击</span> <strong style="color:var(--text);float:right;">${p.attack}</strong></div>
          ${state.pendingAttackBoost > 0 ? `<div><span style="color:var(--muted);">力量药水加成</span> <strong style="color:#f7b731;float:right;">+${state.pendingAttackBoost}</strong></div>` : ''}
          ${state.heroSkillBonus > 0 ? `<div><span style="color:var(--muted);">技能加成</span> <strong style="color:#ff6bff;float:right;">+${state.heroSkillBonus}</strong></div>` : ''}
          ${state.hasKillScythe ? `<div><span style="color:var(--muted);">斩杀之镰</span> <strong style="color:#ff6b6b;float:right;">已装备</strong></div>` : ''}
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">攻击力影响每次普通攻击的伤害。可通过升级、遗物、药水等方式提升。</div>
        </div>
      `
    },
    '护盾': {
      title: '护盾',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">当前护盾</span> <strong style="color:#6fc3ff;float:right;">${p.shield}</strong></div>
          <div><span style="color:var(--muted);">生命护盾</span> <strong style="color:${state.hasLifeShield ? '#73f0b4' : '#666'};float:right;">${state.hasLifeShield ? '✅ 每回合+2' : '❌ 未拥有'}</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">护盾可抵消敌人造成的伤害。每回合结束时，护盾不会自动恢复（除非有生命护盾）。</div>
        </div>
      `
    },
    '金币': {
      title: '金币',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">当前金币</span> <strong style="color:#f7b731;float:right;">${p.gold}</strong></div>
          <div><span style="color:var(--muted);">双倍金币</span> <strong style="color:${state.hasDoubleGold ? '#f7b731' : '#666'};float:right;">${state.hasDoubleGold ? '✅ 战斗金币+50%' : '❌ 未拥有'}</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">金币可在商店购买道具，也是部分结局的解锁条件。</div>
        </div>
      `
    },
    '药水': {
      title: '治疗药水',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">治疗药水</span> <strong style="color:#73f0b4;float:right;">${p.potions} 瓶</strong></div>
          <div><span style="color:var(--muted);">力量药水</span> <strong style="color:#ff6b6b;float:right;">${p.strengthPotions} 瓶</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">治疗药水：战斗中恢复 8 点生命。力量药水：Boss战前使用，下一攻击 +3。</div>
        </div>
      `
    },
    '暴击率': {
      title: '暴击率',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">暴击率</span> <strong style="color:#ff6b6b;float:right;">${Math.min((state.luckyLevel||0)*10, 100).toFixed(0)}%</strong></div>
          <div><span style="color:var(--muted);">暴击伤害</span> <strong style="color:#ff6b6b;float:right;">${state.critDamage||150}%</strong></div>
          <div><span style="color:var(--muted);">本场暴击次数</span> <strong style="color:#f7b731;float:right;">${state.critCount||0} 次</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">暴击时造成 ${state.critDamage||150}% 伤害。暴击率上限 100%。</div>
        </div>
      `
    },
    '暴击伤害': {
      title: '暴击伤害',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">暴击伤害</span> <strong style="color:#ff6b6b;float:right;">${state.critDamage||150}%</strong></div>
          <div><span style="color:var(--muted);">暴击率</span> <strong style="color:#ff6b6b;float:right;">${Math.min((state.luckyLevel||0)*10, 100).toFixed(0)}%</strong></div>
          <div><span style="color:var(--muted);">本场暴击次数</span> <strong style="color:#f7b731;float:right;">${state.critCount||0} 次</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">暴击时额外造成 ${(state.critDamage||150)-100}% 伤害。</div>
        </div>
      `
    },
    '荆棘': {
      title: '荆棘',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">荆棘等级</span> <strong style="color:#6fc3ff;float:right;">${state.thornLevel||0}</strong></div>
          <div><span style="color:var(--muted);">反弹伤害</span> <strong style="color:#6fc3ff;float:right;">${state.thornLevel||0} 点/次</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">受到敌人攻击时，反弹 ${state.thornLevel||0} 点伤害给敌人。</div>
        </div>
      `
    },
    '吸血': {
      title: '吸血',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">吸血等级</span> <strong style="color:#ff6b6b;float:right;">${state.vampireLevel||0}</strong></div>
          <div><span style="color:var(--muted);">每次攻击恢复</span> <strong style="color:#ff6b6b;float:right;">${state.vampireLevel||0} 点</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">每次攻击命中敌人时，恢复 ${state.vampireLevel||0} 点生命。</div>
        </div>
      `
    },
    '闪避': {
      title: '闪避',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">闪避率</span> <strong style="color:#6fc3ff;float:right;">${Math.min((state.dodgeLevel||0)*5, 50).toFixed(0)}%</strong></div>
          <div><span style="color:var(--muted);">本场闪避次数</span> <strong style="color:#f7b731;float:right;">${state.dodgeCount||0} 次</strong></div>
          <div><span style="color:var(--muted);">闪避上限</span> <strong style="color:var(--muted);float:right;">50%</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">闪避敌人攻击时，完全免疫该次伤害。闪避率上限 50%。</div>
        </div>
      `
    },
    '连击': {
      title: '连击',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">连击率</span> <strong style="color:#f7b731;float:right;">${Math.min((state.comboLevel||0)*5, 40).toFixed(0)}%</strong></div>
          <div><span style="color:var(--muted);">连击伤害</span> <strong style="color:#f7b731;float:right;">${(50 + (state.comboDamageBonus||0))}%</strong></div>
          <div><span style="color:var(--muted);">本场连击次数</span> <strong style="color:#f7b731;float:right;">${state.comboCount||0} 次</strong></div>
          ${state.hasFirstAttackCombo ? `<div><span style="color:var(--muted);">双刃匕首</span> <strong style="color:#ff6bff;float:right;">✅ 首次攻击必连击</strong></div>` : ''}
          <div><span style="color:var(--muted);">连击上限</span> <strong style="color:var(--muted);float:right;">40%</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">连击时额外造成 ${(50 + (state.comboDamageBonus||0))}% 伤害。连击率上限 40%。</div>
        </div>
      `
    },
    '斩杀': {
      title: '斩杀',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">斩杀率</span> <strong style="color:#ff3b3b;float:right;">${Math.min((state.executeLevel||0)*5, 40).toFixed(0)}%</strong></div>
          <div><span style="color:var(--muted);">斩杀线</span> <strong style="color:#ff3b3b;float:right;">${Math.round((state.executeThreshold||0.3)*100)}%</strong></div>
          <div><span style="color:var(--muted);">本场斩杀次数</span> <strong style="color:#f7b731;float:right;">${state.executeCount||0} 次</strong></div>
          ${state.hasKillScythe ? `<div><span style="color:var(--muted);">斩杀之镰</span> <strong style="color:#ff6b6b;float:right;">✅ 斩杀+1攻击</strong></div>` : ''}
          <div><span style="color:var(--muted);">斩杀上限</span> <strong style="color:var(--muted);float:right;">40%</strong></div>
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">当敌人生命低于 ${Math.round((state.executeThreshold||0.3)*100)}% 时，斩杀成功直接秒杀。斩杀率上限 40%。</div>
        </div>
      `
    },
    '英雄技能': {
      title: '英雄技能',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">英雄</span> <strong style="color:var(--text);float:right;">${state.hero?.name || '未选择'}</strong></div>
          <div><span style="color:var(--muted);">被动技能</span> <strong style="color:var(--accent);float:right;">${state.hero?.skill?.name || '无'}</strong></div>
          <div style="font-size:0.85rem;color:var(--muted);">${state.hero?.skill?.description || '选择英雄后解锁被动技能'}</div>
          ${state.hero?.skill?.active ? `
            <hr style="border-color:rgba(255,255,255,0.06);">
            <div><span style="color:var(--muted);">主动技能</span> <strong style="color:#ff6bff;float:right;">${state.hero.skill.active.name}</strong></div>
            <div style="font-size:0.85rem;color:var(--muted);">${state.hero.skill.active.description}</div>
            <div><span style="color:var(--muted);">本场已使用</span> <strong style="color:${state.heroSkillUsed ? '#ff6b6b' : '#73f0b4'};float:right;">${state.heroSkillUsed ? '✅ 已使用' : '❌ 未使用'}</strong></div>
          ` : ''}
        </div>
      `
    },
    '生命护盾': {
      title: '生命护盾',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">状态</span> <strong style="color:${state.hasLifeShield ? '#73f0b4' : '#666'};float:right;">${state.hasLifeShield ? '✅ 已激活' : '❌ 未拥有'}</strong></div>
          ${state.hasLifeShield ? `<div><span style="color:var(--muted);">效果</span> <strong style="color:#73f0b4;float:right;">每回合 +2 护盾</strong></div>` : ''}
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">每回合结束时自动获得 2 点护盾。可通过开局增益或作弊获取。</div>
        </div>
      `
    },
    '双倍金币': {
      title: '双倍金币',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">状态</span> <strong style="color:${state.hasDoubleGold ? '#f7b731' : '#666'};float:right;">${state.hasDoubleGold ? '✅ 已激活' : '❌ 未拥有'}</strong></div>
          ${state.hasDoubleGold ? `<div><span style="color:var(--muted);">效果</span> <strong style="color:#f7b731;float:right;">战斗金币 +50%</strong></div>` : ''}
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">战斗胜利时获得的金币增加 50%。可通过开局增益或作弊获取。</div>
        </div>
      `
    },
    '古神眷顾': {
      title: '古神眷顾',
      content: `
        <div style="display:grid;gap:8px;">
          <div><span style="color:var(--muted);">状态</span> <strong style="color:${state.hasAncientBless ? '#ff6bff' : '#666'};float:right;">${state.hasAncientBless ? '✅ 已激活' : '❌ 未拥有'}</strong></div>
          ${state.hasAncientBless ? `
            <div><span style="color:var(--muted);">效果1</span> <strong style="color:#73f0b4;float:right;">祭坛 25% 不扣血</strong></div>
            <div><span style="color:var(--muted);">效果2</span> <strong style="color:#f7b731;float:right;">15% 双倍遗物</strong></div>
            <div><span style="color:var(--muted);">效果3</span> <strong style="color:#ff6b6b;float:right;">1% 四倍遗物</strong></div>
          ` : ''}
          <hr style="border-color:rgba(255,255,255,0.06);">
          <div style="font-size:0.85rem;color:var(--muted);">古老祭坛事件中获得特殊加成。可通过开局增益或作弊获取。</div>
        </div>
      `
    }
  };
  
  // 默认详情
  const defaultDetail = {
    title: '属性详情',
    content: `
      <div style="color:var(--muted);text-align:center;padding:20px 0;">
        点击属性名称查看详细信息
      </div>
    `
  };
  
  return details[attrKey] || defaultDetail;
}

function renderEncyclopedia() {
  const list = refs.encyclopediaList;
  const categoriesContainer = refs.encyclopediaCategories;
  const backButton = refs.encyclopediaBackButton;
  
  if (!list) return;
  
  const currentContent = list.querySelector('.condition-item') ? list : categoriesContainer;
  if (currentContent.children.length > 0) {
    currentContent.classList.add('fade-out');
  }
  
  setTimeout(() => {
    list.innerHTML = '';
    categoriesContainer.innerHTML = '';
    
    const data = getEncyclopediaData();
    const categories = Object.keys(data);
    const encState = state.encyclopediaState;
    
    if (encState.viewMode === 'categories') {
      backButton.style.display = 'none';
      categories.forEach(cat => {
        const btn = document.createElement('button');
        btn.className = 'category-btn';
        btn.textContent = cat;
        btn.dataset.category = cat;
        btn.addEventListener('click', () => {
          list.classList.add('fade-out');
          setTimeout(() => {
            encState.currentCategory = cat;
            encState.viewMode = 'entries';
            renderEncyclopedia();
          }, 200);
        });
        categoriesContainer.appendChild(btn);
      });
      const hint = document.createElement('p');
      hint.style.cssText = 'color: var(--muted); text-align: center; padding: 20px 0;';
      hint.textContent = '选择一个分类查看详细信息';
      list.appendChild(hint);
      
      categoriesContainer.classList.remove('fade-out');
      categoriesContainer.classList.add('fade-in');
      setTimeout(() => {
        categoriesContainer.classList.remove('fade-in');
      }, 300);
      
    } else {
      backButton.style.display = 'inline-block';
      const entries = data[encState.currentCategory] || [];
      entries.forEach(entry => {
        const item = document.createElement('div');
        item.className = 'condition-item';
        item.innerHTML = `<strong>${entry.title}</strong><p>${entry.description}</p>`;
        list.appendChild(item);
      });
      if (entries.length === 0) {
        const empty = document.createElement('p');
        empty.style.cssText = 'color: var(--muted); text-align: center; padding: 20px 0;';
        empty.textContent = '该分类暂无条目';
        list.appendChild(empty);
      }
      
      list.classList.remove('fade-out');
      list.classList.add('fade-in');
      setTimeout(() => {
        list.classList.remove('fade-in');
      }, 350);
    }
    
    currentContent.classList.remove('fade-out');
    
  }, 200);
}

function bindAttributeClickEvents() {
  const attrMap = {
    'playerName': '英雄技能',
    'playerHp': '生命',
    'playerAttack': '攻击',
    'playerShield': '护盾',
    'playerGold': '金币',
    'playerPotions': '药水',
    'playerLucky': '暴击率',
    'playerCritDamage': '暴击伤害',
    'playerThorn': '荆棘',
    'playerVampire': '吸血',
    'playerDodge': '闪避',
    'playerCombo': '连击',
    'playerExecute': '斩杀',
    'heroSkillStatus': '英雄技能',
    'lifeShieldStatus': '生命护盾',
    'doubleGoldStatus': '双倍金币',
    'ancientBlessStatus': '古神眷顾',
  };

  Object.keys(attrMap).forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      // 如果已经绑定过，跳过
      if (el.dataset.bound === 'true') return;
      
      const attrKey = attrMap[id];
      el.style.cursor = 'pointer';
      el.style.transition = 'all 0.2s ease';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openAttributeDetail(attrKey);
      });
      el.addEventListener('mouseenter', () => {
        el.style.textShadow = '0 0 20px rgba(115,240,180,0.2)';
      });
      el.addEventListener('mouseleave', () => {
        el.style.textShadow = '';
      });
      el.dataset.bound = 'true';
    }
  });
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    BONUS_POOL = 全部.BONUS_POOL;
    CUSTOM_DIFFICULTY_HELP = 全部.CUSTOM_DIFFICULTY_HELP;
    ENVIRONMENT_EFFECTS = 全部.ENVIRONMENT_EFFECTS;
    SHOP_ITEMS_COMMON = 全部.SHOP_ITEMS_COMMON;
    SHOP_ITEMS_RARE = 全部.SHOP_ITEMS_RARE;
    getConditionEntries = 全部.getConditionEntries;
    heroOptions = 全部.heroOptions;
    refs = 全部.refs;
    state = 全部.state;
  });

  // ── 对外只暴露这一个对象 ──
  ns.图鉴 = {
    getEncyclopediaData: getEncyclopediaData,
    openConditionsModal: openConditionsModal,
    closeConditionsModal: closeConditionsModal,
    openEncyclopediaModal: openEncyclopediaModal,
    closeEncyclopediaModal: closeEncyclopediaModal,
    openAttributeDetail: openAttributeDetail,
    closeAttributeDetail: closeAttributeDetail,
    getAttributeDetails: getAttributeDetails,
    renderEncyclopedia: renderEncyclopedia,
    bindAttributeClickEvents: bindAttributeClickEvents
  };
})(window.深渊);
