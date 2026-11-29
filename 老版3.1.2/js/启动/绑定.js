// 模块：绑定   职责：统一事件绑定（只做"谁绑谁"，不含业务）+ 侧边栏 / 自定义难度输入 / 装载即绑
// 依赖：以上全部     暴露：深渊.绑定
// 事件：订阅 — 发布 无

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var ENVIRONMENT_EFFECTS, addLog, applyCheatStats, applyCustomDifficultyToCombat, bindAttributeClickEvents, bindCheatRealtimeEvents,
      cheatAddBonus, cheatAddRelic, closeChangelogModal, closeCheatModal, closeConditionsModal, closeEncyclopediaModal,
      closeSaveManager, handleAction, normalizeCustomDifficulty, openChangelogModal, openCheatModal, openConditionsModal,
      openEncyclopediaModal, openSaveManager, openSettingsModal, refs, render, renderEncyclopedia,
      restartCurrentRun, saveGame, startTutorial, state, verifyCheatPassword;
  ns._外部["绑定"] = ["ENVIRONMENT_EFFECTS","addLog","applyCheatStats","applyCustomDifficultyToCombat","bindAttributeClickEvents","bindCheatRealtimeEvents","cheatAddBonus","cheatAddRelic","closeChangelogModal","closeCheatModal","closeConditionsModal","closeEncyclopediaModal","closeSaveManager","handleAction","normalizeCustomDifficulty","openChangelogModal","openCheatModal","openConditionsModal","openEncyclopediaModal","openSaveManager","openSettingsModal","refs","render","renderEncyclopedia","restartCurrentRun","saveGame","startTutorial","state","verifyCheatPassword"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

function bindAllEvents() {
  if (window._allEventsBound) return;
  window._allEventsBound = true;
  if (!window._unloadBound) {
    window._unloadBound = true;
    window.addEventListener('beforeunload', () => { try { saveGame(); } catch (e) {} });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') { try { saveGame(); } catch (e) {} }
    });
  }

  // 存档管理模态框
  if (refs.saveManagerModal) {
      refs.saveManagerModal.addEventListener('click', function(e) {
          if (e.target.dataset.action === 'close-save-manager') {
              closeSaveManager();
          }
          if (e.target.classList.contains('modal-backdrop')) {
              closeSaveManager();
          }
      });
  }

  // ===== 图鉴返回按钮 =====
  if (refs.encyclopediaBackButton) {
    refs.encyclopediaBackButton.addEventListener('click', function backHandler() {
      if (state.encyclopediaState.viewMode === 'entries') {
        const list = refs.encyclopediaList;
        list.classList.add('fade-out');
        setTimeout(() => {
          state.encyclopediaState.viewMode = 'categories';
          state.encyclopediaState.currentCategory = null;
          renderEncyclopedia();
        }, 200);
      }
    });
  }

  // ===== 模式切换按钮 =====
  if (refs.modeToggle && !window._modeToggleBound) {
    refs.modeToggle.addEventListener('click', function modeHandler() {
      state.detailMode = !state.detailMode;
      addLog(state.detailMode ? '已切换到【详情模式】' : '已切换到【正常模式】');
      render();
    });
    window._modeToggleBound = true;
  }
  // ===== 教程按钮 =====
  // 入口位于侧边栏：点击时先关闭侧边栏，再启动新手引导
  if (refs.tutorialButton && !window._tutorialBtnBound) {
    window._tutorialBtnBound = true;
    refs.tutorialButton.addEventListener('click', function tutorialHandler() {
      if (window.sidebar && typeof window.sidebar.close === 'function') {
        window.sidebar.close();
      }
      startTutorial();
    });
  }

  // ===== 图鉴按钮 =====
  if (refs.encyclopediaButton) {
    refs.encyclopediaButton.addEventListener('click', openEncyclopediaModal);
  }

  // ===== 通关条件按钮 =====
  /*if (refs.conditionButton) {
    refs.conditionButton.addEventListener('click', openConditionsModal);
  }*/

  // ===== 更新日志按钮 =====
  if (refs.changelogButton) {
    refs.changelogButton.addEventListener('click', function changelogHandler(e) {
      e.stopPropagation();
      openChangelogModal();
    });
  }

  // ===== 手动存档按钮 =====
  if (refs.saveButton) {
    refs.saveButton.addEventListener('click', openSaveManager);
  }

  // ===== 难度选择下拉 =====
  if (refs.difficultySelect) {
    refs.difficultySelect.addEventListener('change', function diffHandler(event) {
      state.difficulty = event.target.value;
      const panel = document.getElementById('customDifficultyPanel');
      if (state.difficulty === 'custom') {
        panel.classList.remove('hidden');
      } else {
        panel.classList.add('hidden');
      }
      addLog(`难度调整为：${refs.difficultySelect.options[refs.difficultySelect.selectedIndex].text}`);
      render();
    });
  }

  // ===== 进入试炼按钮 =====
  // 试炼入口已关停（P5）：#trialButton 与它的绑定一并移除。
  // 注意这里没有留"兜底绑定"—— Trial.start 现在是空壳，绑上去只会多一个假入口。

  // ===== 模态框关闭事件 =====
  // 图鉴模态框
  if (refs.encyclopediaModal) {
    refs.encyclopediaModal.addEventListener('click', function encModalHandler(event) {
      if (event.target.dataset.action === 'close-encyclopedia') {
        closeEncyclopediaModal();
      }
      if (event.target.classList.contains('modal-backdrop')) {
        closeEncyclopediaModal();
      }
    });
  }

  // 通关条件模态框
  if (refs.conditionsModal) {
    refs.conditionsModal.addEventListener('click', function condModalHandler(event) {
      if (event.target.dataset.action === 'close-conditions') {
        closeConditionsModal();
      }
      if (event.target.classList.contains('modal-backdrop')) {
        closeConditionsModal();
      }
    });
  }

  // 更新日志模态框
  if (refs.changelogModal && !window._changelogEventsBound) {
    refs.changelogModal.addEventListener('click', function changelogModalHandler(event) {
      // 使用 closest 检测关闭按钮（兼容点击按钮内部文本的情况）
      const closeBtn = event.target.closest('[data-action="close-changelog"]');
      if (closeBtn) {
        closeChangelogModal();
        return;
      }
      if (event.target.classList.contains('modal-backdrop')) {
        closeChangelogModal();
        return;
      }
    });
    window._changelogEventsBound = true;
  }

  // 作弊模态框（内部按钮绑定在 openCheatModal 里，这里只处理关闭）
  if (refs.cheatModal) {
    refs.cheatModal.addEventListener('click', function cheatModalHandler(event) {
      if (event.target.dataset.action === 'close-cheat') {
        closeCheatModal();
      }
      if (event.target.classList.contains('modal-backdrop')) {
        closeCheatModal();
      }
    });
  }

  // ===== 侧边栏 =====
  initSidebar();

  // ===== 自定义难度折叠 =====
  initCustomDifficultyCollapse();

  // ===== 属性点击事件 =====
  bindAttributeClickEvents();

  // ===== 侧边栏中的作弊按钮 =====
  const sidebarCheatBtn = document.getElementById('cheatButton');
  if (sidebarCheatBtn) {
    sidebarCheatBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      // 关闭侧边栏
      if (window.sidebar && typeof window.sidebar.close === 'function') {
        window.sidebar.close();
      }
      // 打开作弊面板
      openCheatModal();
    });
  }
  // ===== 侧边栏中的通关条件按钮 =====
  const sidebarConditionBtn = document.getElementById('sidebarConditionButton');
  if (sidebarConditionBtn) {
    sidebarConditionBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (window.sidebar && typeof window.sidebar.close === 'function') {
        window.sidebar.close();
      }
      openConditionsModal();
    });
  }
  // ===== 侧边栏中的设置按钮 =====
  if (!window._settingsBtnBound) {
      window._settingsBtnBound = true;
      const sidebarSettingsBtn = document.getElementById('settingsButton');
      if (sidebarSettingsBtn) {
          sidebarSettingsBtn.addEventListener('click', function(e) {
              e.stopPropagation();
              if (window.sidebar && typeof window.sidebar.close === 'function') {
                  window.sidebar.close();
              }
              openSettingsModal();
          });
      }
  }

  // ===== 作弊面板：实时战斗区（P0-1）=====
  // 「开始游戏」走的是 initGame → bindAllEvents()，从不经过 rebindCheatEvents()，
  // 所以这两处"每次开局必经"的地方必须自己把实时区绑上（函数本身幂等，重复调无害）。
  bindCheatRealtimeEvents();
}

function initCustomDifficultyCollapse() {
  const body = document.getElementById('customDifficultyBody');
  const btn = document.getElementById('customDifficultyToggle') || document.getElementById('customDifficultyCollapseBtn');
  const panel = document.getElementById('customDifficultyPanel');

  if (!body || !btn || !panel) return;

  // ⚠️ 这颗按钮原来是「收起 / 展开」——只折叠面板的**主体**，把面板外壳永远留在屏幕上。
  //    在文字界面里还凑合（外壳不挡内容），但 2D 画面里这个面板是浮层
  //    （position: fixed + z-index 9500，见 主样式.css 末尾），
  //    于是它**挡住整个战场、而且怎么也关不掉**（用户反馈）。
  //    现在改成真正的「关闭」：整块面板收起来。
  function closePanel() {
    panel.classList.add('hidden');
    body.classList.remove('collapsed');   // 下次打开时是展开状态，不留上次的折叠记忆
    body.style.maxHeight = '';
  }

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    closePanel();
  });

  // 把面板叫回来的两条路：
  //   ① 把难度切到「自定义」（内核的 change 处理里会 remove('hidden')）；
  //   ② 值**已经是**「自定义」时再点一次下拉 —— change 在值没变时不触发，
  //      所以这里补一个 click 兜底，否则关掉之后就再也打不开了。
  ['difficultySelect', 'sidebarDifficultySelect'].forEach(function (id) {
    const sel = document.getElementById(id);
    if (!sel || sel.dataset.customReopen === '1') return;
    sel.dataset.customReopen = '1';
    sel.addEventListener('click', function () {
      if (sel.value === 'custom') panel.classList.remove('hidden');
    });
  });

  // 面板标题栏不再整条可点：浮层形态下"点标题就折叠"极易误触。
}

function initSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const toggle = document.getElementById('sidebarToggle');
  const close = document.getElementById('sidebarClose');
  
  console.log('initSidebar 被调用', { sidebar, overlay, toggle, close });
  
  if (!sidebar || !overlay || !toggle || !close) {
    console.warn('侧边栏元素未找到');
    return;
  }
  
  let isOpen = false;
  
  function openSidebar() {
    console.log('打开侧边栏');
    isOpen = true;
    sidebar.classList.add('open');
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
    // 侧边栏里的难度下拉与顶栏共用同一份状态：每次打开都同步一次，
    // 否则玩家在顶栏改过难度后，侧边栏里显示的还是打开前的旧值（第 11 条）。
    try {
      const ds = document.getElementById('sidebarDifficultySelect');
      if (ds && refs && refs.difficultySelect) ds.value = refs.difficultySelect.value;
    } catch (e) { /* 忽略 */ }
  }
  
  function closeSidebar() {
    console.log('关闭侧边栏');
    isOpen = false;
    sidebar.classList.remove('open');
    overlay.classList.remove('active');
    document.body.style.overflow = '';
  }
  
  function toggleSidebar(e) {
    e.stopPropagation();
    console.log('切换侧边栏, 当前状态:', isOpen);
    isOpen ? closeSidebar() : openSidebar();
  }
  
  toggle.addEventListener('click', toggleSidebar);
  close.addEventListener('click', closeSidebar);
  overlay.addEventListener('click', closeSidebar);
  
  // ESC 键关闭
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      closeSidebar();
    }
  });
  
  // 暴露到全局
  window.sidebar = { open: openSidebar, close: closeSidebar, toggle: toggleSidebar };

  // ===== 侧边栏里新增的三个入口（第 8 / 11 条）=====
  // 图鉴 / 存档管理 / 难度：它们原来只在顶栏，而 2D 画面里顶栏被画布整个盖住，
  // 等于够不着。这里把它们接进侧边栏 —— 于是开始界面 / 文字界面用侧边栏时，
  // 与顶栏是**同一批按钮、同一套逻辑**（不是复制一份实现）。
  // （2D 画面走的是另一条路：那些功能画在画布内的「菜单」里，由 bridge.openPanel
  //   直接调下面的函数，不经过侧边栏，也不需要先"收侧边栏"。）
  // 绑定与其它侧边栏按钮一致：先收侧边栏，再开目标面板。
  (function bindSidebarExtras() {
    const sbEnc = document.getElementById('sidebarEncyclopediaButton');
    if (sbEnc && !window._sbEncBound) {
      window._sbEncBound = true;
      sbEnc.addEventListener('click', function () {
        closeSidebar();
        openEncyclopediaModal();
      });
    }
    const sbSave = document.getElementById('sidebarSaveButton');
    if (sbSave && !window._sbSaveBound) {
      window._sbSaveBound = true;
      sbSave.addEventListener('click', function () {
        closeSidebar();
        openSaveManager();
      });
    }
    const sbDiff = document.getElementById('sidebarDifficultySelect');
    if (sbDiff && !window._sbDiffBound) {
      window._sbDiffBound = true;
      sbDiff.addEventListener('change', function (ev) {
        // 不改写状态，直接驱动顶栏那个 select 走它原有的 change 逻辑 ——
        // "难度怎么变"只有一个实现，两边不可能漂移。
        if (!refs.difficultySelect) return;
        refs.difficultySelect.value = ev.target.value;
        refs.difficultySelect.dispatchEvent(new Event('change'));
      });
    }
  })();
  
  console.log('侧边栏初始化完成');
}

const CUSTOM_DIFFICULTY_HELP = {
    customDifficultyEnabled: '【开关】自定义规则总开关：关闭时仅"参数"类数值生效，所有"规则"类参数失效。',
    customEnemyHp: '【参数】敌人生命倍率：1.00为原版，2.0=敌人生成时生命翻倍，0.5=减半。无需打开总开关即生效；战斗中修改会按新倍率重算当前敌人生命。',
    customEnemyAtk: '【参数】敌人攻击倍率：1.00为原版，1.5=敌人攻击提高50%。无需打开总开关即生效。',
    customGoldReward: '【参数】金币奖励倍率：战斗胜利获得的金币按此倍率结算，0.5=金币减半。',
    customShopCost: '【参数】商店价格修正：正数为全体商品加价，负数为降价；实际价格=原价+此值-商人眼光×2，最低为0（免费）。',
    customRestBonus: '【参数】休整加成：在休息点休息时额外恢复的生命值，负数则减少恢复。',
    customEnemyExtra: '【参数】敌人属性强度：10层后敌人随机附加属性（荆棘/闪避/吸血/减伤等）的强度倍率。',
    customEnvironmentScale: '【参数】环境强度：环境效果数值的缩放倍率，2.0=环境数值翻倍。下一层生效。',
    customTrialRounds: '【参数】试炼回合上限：试炼模式的最大回合数，0=随难度默认。下次进入试炼生效。',
    customRewardCount: '【参数】奖励数量：战斗胜利后的奖励选项数量，默认3。',
    customGlassCannon: '【规则】玻璃大炮：开战瞬间双方生命上限降至70%、攻击提升50%，战斗结束恢复。只在开战瞬间生效。',
    customOneHitKill: '【规则】一击必杀：双方每次攻击伤害都压至足以致命，先手方几乎必胜。每次攻击实时判定。',
    customEscalatingPressure: '【规则】递增压迫：每深入一层，双方伤害放大8%，越往后越容易互秒。按当前层数实时计算。',
    customCurseLevel: '【规则】诅咒层级：全体敌人生命+4%/级、攻击+8%/级。实时读取，修改后下一次敌方行动即生效。',
    customRoomCount: '【规则】每层房间数：默认3间（最后一间固定为 Boss）。固定为该值，修改后从下一层开始生效。',
    customFloorCap: '【规则】楼层上限：到达该层后无法继续深入。下一次推进房间时生效。',
    customEnemyThornInject: '【规则】荆棘注入：给所有敌人固定附加反伤（与原版随机属性取较高者）。下一场战斗生效。',
    customEnemyDodgeInject: '【规则】闪避注入：给所有敌人固定附加闪避率。下一场战斗生效。',
    customEnemyVampireInject: '【规则】吸血注入：给所有敌人固定附加吸血等级。下一场战斗生效。',
    customEnemyComboInject: '【规则】连击注入：给所有敌人固定附加连击率。下一场战斗生效。',
    customEnemyCritInject: '【规则】暴击注入：给所有敌人固定附加暴击率。下一场战斗生效。',
    customEnemyArmorInject: '【规则】减伤注入：给所有敌人固定附加减伤（受到的攻击按百分比减免，上限99%）。下一场战斗生效。',
    customGugugagaChance: '【规则】咕咕嘎嘎概率：每个敌袭房间有该概率变成咕咕嘎嘎；对它攻击两刀未死时，下一间也会强制生成咕咕嘎嘎。',
    customDeadBodyChance: '【规则】死尸概率：精英战生成时有该概率变成死尸。下一场精英战生效。',
    customEliteChance: '【规则】精英化概率：普通敌人房间有该概率升级为精英战。下一场战斗生效。',
    customEnemyGrowthCurve: '【规则】敌人成长曲线：敌人属性随楼层数增长的速度倍率，2.0=成长速度翻倍。只影响新生成的敌人。',
    customCommonWeight: '【规则】普通权重：调高后抽遗物时更容易出现普通品质。',
    customRareWeight: '【规则】稀有权重：调高后更容易出现稀有品质。',
    customLegendaryWeight: '【规则】传说权重：调高后更容易出现传说品质。',
    customRelicBlacklist: '【规则】遗物黑名单：填写遗物名（逗号分隔），名单中的遗物不会出现在任何遗物选项里。仅总开关开启时过滤。',
    customEnvironmentPreset: '【规则】固定环境：选"随机"则每层随机环境；选定具体环境后，每层都固定为该环境。下一层生效。'
};

function bindCustomDifficultyInputs() {
    const isFirstBind = !window._customDifficultyInputsBound;
    window._customDifficultyInputsBound = true;

    const inputs = [
        { id: 'customEnemyHp', key: 'enemyHp', display: 'customEnemyHpValue', format: (v) => parseFloat(v).toFixed(2) + 'x' },
        { id: 'customEnemyAtk', key: 'enemyAtk', display: 'customEnemyAtkValue', format: (v) => parseFloat(v).toFixed(2) + 'x' },
        { id: 'customGoldReward', key: 'goldReward', display: 'customGoldRewardValue', format: (v) => parseFloat(v).toFixed(2) + 'x' },
        { id: 'customShopCost', key: 'shopCost', display: 'customShopCostValue', format: (v) => (parseFloat(v) >= 0 ? '+' : '') + v },
        { id: 'customRestBonus', key: 'restBonus', display: 'customRestBonusValue', format: (v) => (parseFloat(v) >= 0 ? '+' : '') + v },
        { id: 'customEnemyExtra', key: 'enemyExtra', display: 'customEnemyExtraValue', format: (v) => parseFloat(v).toFixed(2) + 'x' },
        { id: 'customEnvironmentScale', key: 'environmentScale', display: 'customEnvironmentScaleValue', format: (v) => parseFloat(v).toFixed(2) + 'x' },
        { id: 'customTrialRounds', key: 'trialMaxRounds', display: 'customTrialRoundsValue', format: (v) => v > 0 ? `${v} 回合` : '随难度' },
        { id: 'customRewardCount', key: 'rewardCount', display: 'customRewardCountValue', format: (v) => `${v} 选 1` },
        { id: 'customRoomCount', key: 'roomCount', display: 'customRoomCountValue', format: (v) => `${v} 间` },
        { id: 'customFloorCap', key: 'floorCap', display: 'customFloorCapValue', format: (v) => v > 0 ? `第 ${v} 层` : '无上限' },
        { id: 'customEnemyThornInject', key: 'enemyThornInject', display: 'customEnemyThornInjectValue', format: (v) => `${v}` },
        { id: 'customEnemyDodgeInject', key: 'enemyDodgeInject', display: 'customEnemyDodgeInjectValue', format: (v) => `${v}%` },
        { id: 'customEnemyVampireInject', key: 'enemyVampireInject', display: 'customEnemyVampireInjectValue', format: (v) => `${v}` },
        { id: 'customEnemyComboInject', key: 'enemyComboInject', display: 'customEnemyComboInjectValue', format: (v) => `${v}%` },
        { id: 'customEnemyCritInject', key: 'enemyCritInject', display: 'customEnemyCritInjectValue', format: (v) => `${v}%` },
        { id: 'customEnemyArmorInject', key: 'enemyArmorInject', display: 'customEnemyArmorInjectValue', format: (v) => `${v}%` },
        { id: 'customGugugagaChance', key: 'gugugagaChance', display: 'customGugugagaChanceValue', format: (v) => `${v}%` },
        { id: 'customDeadBodyChance', key: 'deadBodyChance', display: 'customDeadBodyChanceValue', format: (v) => `${v}%` },
        { id: 'customEliteChance', key: 'eliteChance', display: 'customEliteChanceValue', format: (v) => `${v}%` },
        { id: 'customEnemyGrowthCurve', key: 'enemyGrowthCurve', display: 'customEnemyGrowthCurveValue', format: (v) => parseFloat(v).toFixed(2) + 'x' },
        { id: 'customCurseLevel', key: 'curseLevel', display: 'customCurseLevelValue', format: (v) => `${v} 级` },
        { id: 'customCommonWeight', key: 'commonWeight', display: 'customCommonWeightValue', format: (v) => `${v}` },
        { id: 'customRareWeight', key: 'rareWeight', display: 'customRareWeightValue', format: (v) => `${v}` },
        { id: 'customLegendaryWeight', key: 'legendaryWeight', display: 'customLegendaryWeightValue', format: (v) => `${v}` },
    ];

    const enabledToggle = document.getElementById('customDifficultyEnabled');
    const resetBtn = document.getElementById('resetCustomDifficultyBtn');
    const warningEl = document.getElementById('customDifficultyWarning');
    let warningTimer = null;
    let hasShownWarning = false;

    const ruleToggles = [
        { id: 'customGlassCannon', key: 'glassCannon' },
        { id: 'customOneHitKill', key: 'oneHitKill' },
        { id: 'customEscalatingPressure', key: 'escalatingPressure' }
    ];

    const advancedSettings = document.getElementById('customAdvancedSettings');

    // 给所有输入框/开关/下拉及其所在行挂上 title 提示。
    Object.keys(CUSTOM_DIFFICULTY_HELP).forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        const text = CUSTOM_DIFFICULTY_HELP[id];
        el.title = text;
        const row = el.closest('.custom-diff-item')
                 || el.closest('.custom-rule-item')
                 || el.closest('label')
                 || el.closest('div');
        if (row && row !== el) row.title = text;
    });

    // 输入框：每次调用同步当前值（保证重开/载入后输入框与 state 一致），监听只挂一次
    inputs.forEach(({ id, key, display, format }) => {
        const input = document.getElementById(id);
        const displayEl = document.getElementById(display);
        if (!input || !displayEl) return;

        // 值同步（幂等，每次执行）
        state.customDifficulty = normalizeCustomDifficulty(state.customDifficulty);
        const val0 = state.customDifficulty[key] ?? 0;
        input.value = val0;
        displayEl.textContent = format(val0);

        if (!isFirstBind) return; // 监听绑定（仅首次）

        // 输入中：实时更新数值显示 + 应用到战斗中的敌人
        input.addEventListener('input', function() {
            let val = parseFloat(this.value);
            if (this.value === '' || isNaN(val)) {
                displayEl.textContent = format(0);
                state.customDifficulty[key] = 0;
                if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                    render();
                }
                return;
            }
            displayEl.textContent = format(val);
            state.customDifficulty[key] = val;
            applyCustomDifficultyToCombat();
            if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                render();
            }
            showWarningOnce();
        });

        // 失焦：规范化数值并写回输入框
        input.addEventListener('blur', function() {
            let val = parseFloat(this.value);
            if (this.value === '' || isNaN(val)) val = 0;
            this.value = val;
            displayEl.textContent = format(val);
            state.customDifficulty[key] = val;
            if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                render();
            }
            showWarningOnce();
        });

        // change：兜底同步（应对拖动 number 输入框步进按钮等场景）
        input.addEventListener('change', function() {
            let val = parseFloat(this.value);
            if (this.value === '' || isNaN(val)) val = 0;
            this.value = val;
            displayEl.textContent = format(val);
            state.customDifficulty[key] = val;
            applyCustomDifficultyToCombat();
            if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                render();
            }
        });
    });

    // 刷新输入框可用状态
    const NEW_INPUT_IDS = new Set([
        'customRoomCount', 'customFloorCap',
        'customEnemyThornInject', 'customEnemyDodgeInject', 'customEnemyVampireInject',
        'customEnemyComboInject', 'customEnemyCritInject', 'customEnemyArmorInject',
        'customGugugagaChance', 'customDeadBodyChance', 'customEliteChance',
        'customEnemyGrowthCurve', 'customCurseLevel',
        'customCommonWeight', 'customRareWeight', 'customLegendaryWeight'
    ]);

    function refreshInputsState() {
        const enabled = normalizeCustomDifficulty(state.customDifficulty).enabled;
        inputs.forEach(({ id }) => {
            const input = document.getElementById(id);
            if (input) input.disabled = !enabled && NEW_INPUT_IDS.has(id);
        });
        const envPreset = document.getElementById('customEnvironmentPreset');
        if (envPreset) envPreset.disabled = !enabled;
        ruleToggles.forEach(({ id }) => {
            const checkbox = document.getElementById(id);
            if (checkbox) checkbox.disabled = !enabled;
        });
        const blacklistInput = document.getElementById('customRelicBlacklist');
        if (blacklistInput) blacklistInput.disabled = !enabled;
        if (advancedSettings) {
            advancedSettings.classList.toggle('collapsed', !enabled);
            advancedSettings.style.display = enabled ? '' : 'none';
        }
        if (enabledToggle) enabledToggle.checked = enabled;
    }

    function checkAllValues() {
        let hasLargeValue = false;
        inputs.forEach(({ id }) => {
            const input = document.getElementById(id);
            if (input) {
                const val = parseFloat(input.value);
                if (!isNaN(val) && Math.abs(val) > 999) {
                    hasLargeValue = true;
                }
            }
        });
        return hasLargeValue;
    }

    function showWarningOnce() {
        if (!warningEl) return;
        if (hasShownWarning) return;
        if (warningTimer) {
            clearTimeout(warningTimer);
            warningTimer = null;
        }
        if (checkAllValues()) {
            hasShownWarning = true;
            warningEl.classList.remove('hidden');
            warningTimer = setTimeout(() => {
                warningEl.classList.add('hidden');
                warningTimer = null;
            }, 3000);
        }
    }

    // 总开关
    if (enabledToggle && isFirstBind) {
        enabledToggle.addEventListener('change', function() {
            state.customDifficulty.enabled = this.checked;
            state.customDifficulty = normalizeCustomDifficulty(state.customDifficulty);
            refreshInputsState();
            if (!this.checked && advancedSettings) {
                advancedSettings.classList.add('collapsed');
                advancedSettings.style.display = 'none';
            }
            if (!this.checked) {
                if (warningEl) warningEl.classList.add('hidden');
            }
            if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                render();
            }
        });
    }

    // 重置按钮
    if (resetBtn) {
        if (isFirstBind) {
            resetBtn.addEventListener('click', function() {
                state.customDifficulty = normalizeCustomDifficulty({ enabled: state.customDifficulty.enabled !== false });
                const envPresetEl = document.getElementById('customEnvironmentPreset');
                if (envPresetEl) {
                    envPresetEl.value = state.customDifficulty.environmentPreset || 'random';
                }
                const blInput = document.getElementById('customRelicBlacklist');
                if (blInput) {
                    blInput.value = (state.customDifficulty.relicBlacklist || []).join(', ');
                }
                ruleToggles.forEach(({ id, key }) => {
                    const checkbox = document.getElementById(id);
                    if (checkbox) {
                        checkbox.checked = Boolean(state.customDifficulty[key]);
                    }
                });
                inputs.forEach(({ id, display, format, key }) => {
                    const input = document.getElementById(id);
                    const displayEl = document.getElementById(display);
                    if (!input || !displayEl) return;
                    const value = state.customDifficulty[key];
                    input.value = value;
                    displayEl.textContent = format(value);
                });
                refreshInputsState();
                applyCustomDifficultyToCombat();
                render();
            });
        }
    }

    // 固定环境下拉：每次调用重建选项并同步值，监听只挂一次
    const environmentPreset = document.getElementById('customEnvironmentPreset');
    if (environmentPreset) {
        const names = ['random', ...ENVIRONMENT_EFFECTS.map(env => env.name)];
        environmentPreset.innerHTML = names.map(name => `<option value="${name}">${name === 'random' ? '随机' : name}</option>`).join('');
        environmentPreset.value = normalizeCustomDifficulty(state.customDifficulty).environmentPreset || 'random';
        if (isFirstBind) {
            environmentPreset.addEventListener('change', function() {
                state.customDifficulty.environmentPreset = this.value;
                if (this.value !== 'random') {
                    state.customDifficulty.fixedEnvironment = 'fixed';
                } else {
                    state.customDifficulty.fixedEnvironment = 'random';
                }
                state.customDifficulty = normalizeCustomDifficulty(state.customDifficulty);
                if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                    render();
                }
            });
        }
    }

    // 遗物黑名单：每次调用同步值，监听只挂一次
    const blacklistInput = document.getElementById('customRelicBlacklist');
    if (blacklistInput) {
        blacklistInput.value = (normalizeCustomDifficulty(state.customDifficulty).relicBlacklist || []).join(', ');
        if (isFirstBind) {
            blacklistInput.addEventListener('input', function() {
                state.customDifficulty.relicBlacklist = String(this.value)
                    .split(/[，,;；|]/)
                    .map(item => item.trim())
                    .filter(Boolean);
                state.customDifficulty = normalizeCustomDifficulty(state.customDifficulty);
                if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                    render();
                }
            });
        }
    }

    // 规则开关（玻璃大炮/一击必杀/递增压迫）：每次调用同步勾选，监听只挂一次
    ruleToggles.forEach(({ id, key }) => {
        const checkbox = document.getElementById(id);
        if (!checkbox) return;
        checkbox.checked = Boolean(normalizeCustomDifficulty(state.customDifficulty)[key]);
        if (isFirstBind) {
            checkbox.addEventListener('change', function() {
                state.customDifficulty[key] = this.checked;
                state.customDifficulty = normalizeCustomDifficulty(state.customDifficulty);
                if (state.mode !== 'heroSelect' && state.mode !== 'bonusSelect' && state.mode !== 'start') {
                    render();
                }
            });
        }
    });

    refreshInputsState();
}

function openCustomDifficultyHelp() {
    let overlay = document.getElementById('customHelpOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'customHelpOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
        overlay.innerHTML = '<div id="customHelpBox" style="background:#1a1f2e;color:#dfe6f5;border-radius:12px;max-width:560px;width:100%;max-height:80vh;overflow-y:auto;padding:20px;box-shadow:0 8px 30px rgba(0,0,0,.5);"></div>';
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
    }
    const groups = [
      ['开关', (t) => t.startsWith('【开关】')],
      ['基础数值（无需打开开关，始终生效）', (t) => t.startsWith('【参数】')],
      ['自定义规则（需打开总开关）', (t) => t.startsWith('【规则】')]
    ];
    const html = groups.map(([title, match]) => {
        const items = Object.entries(CUSTOM_DIFFICULTY_HELP)
            .filter(([, t]) => match(t))
            .map(([, t]) => '<li style="margin:6px 0;line-height:1.55;">'
                + t.replace('【', '<b>【').replace('】', '】</b>') + '</li>')
            .join('');
        return items ? '<h4 style="margin:14px 0 6px;">' + title + '</h4><ul style="padding-left:18px;margin:0;">' + items + '</ul>' : '';
    }).join('');
    overlay.querySelector('#customHelpBox').innerHTML =
        '<h3 style="margin:0 0 4px;">自定义难度说明</h3>'
        + '<p style="margin:0 0 8px;font-size:0.8rem;opacity:.7;">点击弹窗外部空白处关闭</p>' + html;
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    ENVIRONMENT_EFFECTS = 全部.ENVIRONMENT_EFFECTS;
    addLog = 全部.addLog;
    applyCheatStats = 全部.applyCheatStats;
    applyCustomDifficultyToCombat = 全部.applyCustomDifficultyToCombat;
    bindAttributeClickEvents = 全部.bindAttributeClickEvents;
    bindCheatRealtimeEvents = 全部.bindCheatRealtimeEvents;
    cheatAddBonus = 全部.cheatAddBonus;
    cheatAddRelic = 全部.cheatAddRelic;
    closeChangelogModal = 全部.closeChangelogModal;
    closeCheatModal = 全部.closeCheatModal;
    closeConditionsModal = 全部.closeConditionsModal;
    closeEncyclopediaModal = 全部.closeEncyclopediaModal;
    closeSaveManager = 全部.closeSaveManager;
    handleAction = 全部.handleAction;
    normalizeCustomDifficulty = 全部.normalizeCustomDifficulty;
    openChangelogModal = 全部.openChangelogModal;
    openCheatModal = 全部.openCheatModal;
    openConditionsModal = 全部.openConditionsModal;
    openEncyclopediaModal = 全部.openEncyclopediaModal;
    openSaveManager = 全部.openSaveManager;
    openSettingsModal = 全部.openSettingsModal;
    refs = 全部.refs;
    render = 全部.render;
    renderEncyclopedia = 全部.renderEncyclopedia;
    restartCurrentRun = 全部.restartCurrentRun;
    saveGame = 全部.saveGame;
    startTutorial = 全部.startTutorial;
    state = 全部.state;
    verifyCheatPassword = 全部.verifyCheatPassword;
  });

  // ── 装载后立即执行的绑定 / 初始化（原文位置在模块顶层，拆分后必须等接线完成）──
  ns._启动.push(function () {
    refs.actionArea.addEventListener('click', handleAction);

    if (refs.cheatPasswordConfirm) {
      refs.cheatPasswordConfirm.addEventListener('click', verifyCheatPassword);
    }
    if (refs.cheatPasswordInput) {
      refs.cheatPasswordInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          verifyCheatPassword();
        }
      });
    }

    if (refs.cheatPasswordToggle) {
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

    if (refs.cheatApplyStats) {
      refs.cheatApplyStats.addEventListener('click', applyCheatStats);
    }
    if (refs.cheatAddRelic) {
      refs.cheatAddRelic.addEventListener('click', cheatAddRelic);
    }
    if (refs.cheatAddBonus) {
      refs.cheatAddBonus.addEventListener('click', cheatAddBonus);
    }

    if (refs.cheatPasswordConfirm) {
      refs.cheatPasswordConfirm.addEventListener('click', verifyCheatPassword);
    }
    if (refs.cheatPasswordInput) {
      refs.cheatPasswordInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          verifyCheatPassword();
        }
      });
    }
    if (refs.cheatPasswordToggle) {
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
    if (refs.cheatApplyStats) {
      refs.cheatApplyStats.addEventListener('click', applyCheatStats);
    }
    if (refs.cheatAddRelic) {
      refs.cheatAddRelic.addEventListener('click', cheatAddRelic);
    }
    if (refs.cheatAddBonus) {
      refs.cheatAddBonus.addEventListener('click', cheatAddBonus);
    }

    refs.actionArea.addEventListener('click', handleAction);

    refs.restartButton.addEventListener('click', restartCurrentRun);
  });

  // ── 对外只暴露这一个对象 ──
  ns.绑定 = {
    bindAllEvents: bindAllEvents,
    initSidebar: initSidebar,
    initCustomDifficultyCollapse: initCustomDifficultyCollapse,
    bindCustomDifficultyInputs: bindCustomDifficultyInputs,
    openCustomDifficultyHelp: openCustomDifficultyHelp,
    CUSTOM_DIFFICULTY_HELP: CUSTOM_DIFFICULTY_HELP
  };
})(window.深渊);
