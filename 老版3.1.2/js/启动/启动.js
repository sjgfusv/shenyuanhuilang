// 模块：启动   职责：依赖自检 / 模式判定 / 首屏 / 音频预载 / 测试面板通信
// 依赖：以上全部     暴露：深渊.启动
// 事件：订阅 — 发布 启动完成

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var NS_INHERITED_KEYS, SAVE_ID, addLog, applySettings, bindAllEvents, bindAttributeClickEvents,
      bindCustomDifficultyInputs, closeChangelogModal, ensureDefaultSlot, ensureHostRoomMark, formatEnvDescription, generateEnvironmentEffect,
      generateFloorRooms, heroOptions, initCustomDifficultyCollapse, initDevModeSystem, initExternalSync, initSidebar,
      initStartScreenFX, initVisualEffects, loadGame, loadSettings, migrateOldSave, openChangelogModal,
      rebindCheatEvents, render, renderLog, safeClone, saveGame, showToast,
      startGameDirectly, state;
  ns._外部["启动"] = ["NS_INHERITED_KEYS","SAVE_ID","addLog","applySettings","bindAllEvents","bindAttributeClickEvents","bindCustomDifficultyInputs","closeChangelogModal","ensureDefaultSlot","ensureHostRoomMark","formatEnvDescription","generateEnvironmentEffect","generateFloorRooms","heroOptions","initCustomDifficultyCollapse","initDevModeSystem","initExternalSync","initSidebar","initStartScreenFX","initVisualEffects","loadGame","loadSettings","migrateOldSave","openChangelogModal","rebindCheatEvents","render","renderLog","safeClone","saveGame","showToast","startGameDirectly","state"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

(function() {
  if (!window.AbyssAudio) {
    const script = document.createElement('script');
    script.src = 'AbyssAudio.js?t=' + Date.now();
    script.async = true;
    script.onload = function() {
      console.log('[音效] AbyssAudio.js 预加载完成');
    };
    script.onerror = function() {
      console.warn('[音效] AbyssAudio.js 预加载失败');
    };
    document.head.appendChild(script);
  }
})();

function loadAbyssAudio() {
  return new Promise((resolve, reject) => {
    // 检查是否已经加载
    if (window.AbyssAudio) {
      resolve();
      return;
    }
    
    // 检查是否已经有脚本正在加载
    if (window._abyssAudioLoading) {
      // 等待现有脚本加载完成
      const checkInterval = setInterval(() => {
        if (window.AbyssAudio) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 50);
      
      // 超时保护
      setTimeout(() => {
        clearInterval(checkInterval);
        resolve();
      }, 5000);
      return;
    }
    
    window._abyssAudioLoading = true;
    
    const script = document.createElement('script');
    script.src = 'AbyssAudio.js?t=' + Date.now(); // 添加时间戳避免缓存
    script.onload = () => {
      console.log('[音效] AbyssAudio.js 加载完成');
      window._abyssAudioLoading = false;
      resolve();
    };
    script.onerror = () => {
      console.warn('[音效] AbyssAudio.js 加载失败，将使用静音模式');
      window._abyssAudioLoading = false;
      resolve();
    };
    document.head.appendChild(script);
  });
}

function initGame() {
  window._sessionId = Math.random().toString(36).slice(2);// 多标签页防护
  // 强制重置雾气
  const fog = document.querySelector('.fog-layer');
  if (fog) fog.classList.remove('active');

  // 如果开始界面还在显示，不启动游戏
  const startScreen = document.getElementById('startScreen');
  if (startScreen && !startScreen.classList.contains('hidden')) {
      console.log('⏳ 等待开始界面...');
      return;
  }

  // ===== 2D 引擎预载（阶段3优化）=====
  // 能走到这里，说明玩家已经点了「开始游戏」。接下来不是进选英雄、就是读档直接进
  // 房间 —— 两种情况迟早都要 2D 引擎。现在就开始后台下载：不 await、不阻塞下面任何
  // 流程，首屏那 417 KB 早已渲染完毕，这 1467 KB 是白捡的时间。
  // 加载失败只在 console 留一行警告，游戏照旧走原有的文字界面降级路径。
  if (window.__加载2D引擎) {
      try { window.__加载2D引擎(); } catch (e) { console.warn('[2D] 预载启动失败：', e); }
  }

  // 尝试迁移旧存档
  migrateOldSave();

  // 首启提示：确实从老版（2.6）复制过存档才提示，且只提示一次（复制只发生一次）
  if (NS_INHERITED_KEYS > 0) {
    setTimeout(() => {
      showToast(`📂 已继承 2.6 存档（${NS_INHERITED_KEYS} 项）· 新版与老版进度各自独立`, 'info');
    }, 700);
  }

  // ===== 试炼模块已关停（P5）：不再需要注入依赖 =====

  // ===== 尝试加载当前活跃槽位 =====
  if (loadGame()) {
      // ⚠️ 读到的是"尚未开始"的档（没有英雄 / mode 还停在 start）→ **直接进选英雄**。
      //    不能就这么交给 render()：它对 'start' 没有任何渲染分支，结果是一片空白，
      //    玩家既看不到开始界面也进不了游戏（实测踩到）。
      //    这类档正是旧版 saveGame 没有守卫时写出来的空档。
      if (!state.hero || state.mode === 'start') {
          console.log('存档尚未开始 → 进入选英雄');
          state.mode = 'heroSelect';
          state.gameOver = false;
          state.endResult = null;
          state.currentRoom = null;
          state.rooms = [];
          render();
          renderLog();
          setTimeout(() => {
              bindCustomDifficultyInputs();
              initSidebar();
              bindAttributeClickEvents();
              bindAllEvents();
              rebindCheatEvents();
              initTestPanelCommunication();
          }, 50);
          return;
      }
      // ===== 存档已经开局 → 进来就是 2D 画面，必须等引擎就绪（阶段3优化）=====
      // 这条路径没有「选英雄 / 选增益」那段缓冲（玩家读的是打到一半的档），
      // 所以这里必须兜一道。引擎已就绪时 __确保2D引擎 会**同步**回调，
      // 走的还是原来那几行、行为完全一致；只有确实没下完时才显示「正在启动 2D…」。
      var _继续读档 = function () {
          // 补入场标记必须早于 render()：引擎一旦判定"不接管"，就会把 mode 改回
          // 内核的 'event' 并收起画布 —— 那之后再补也来不及，2D 起不来（详见函数注释）
          ensureHostRoomMark();
          render();
          renderLog();
          addLog('📂 已加载存档，继续冒险！');
          setTimeout(() => {
              bindCustomDifficultyInputs();
              initSidebar();
              bindAttributeClickEvents();
              bindAllEvents();
              rebindCheatEvents();
              initTestPanelCommunication();
          }, 50);
      };
      if (window.__确保2D引擎) { window.__确保2D引擎(_继续读档); } else { _继续读档(); }
      return;
  }

  // ===== 加载失败，先重置 state 到初始状态 =====
  // 重置玩家属性
  state.player.hp = 24;
  state.player.maxHp = 24;
  state.player.attack = 5;
  state.player.shield = 0;
  state.player.gold = 0;
  state.player.level = 1;
  state.player.potions = 1;
  state.player.strengthPotions = 0;
  state.player.xp = 0;
  state.floor = 1;
  state.roomIndex = 0;
  state.vampireLevel = 0;
  state.thornLevel = 0;
  state.hasLifeShield = false;
  state.hasDoubleGold = false;
  state.hasExpBoost = false;
  state.luckyLevel = 0;
  state.critDamage = 150;
  state.hasAncientBless = false;
  state.dodgeLevel = 0;
  state.comboLevel = 0;
  state.executeLevel = 0;
  state.comboDamageBonus = 0;
  state.executeThreshold = 0.3;
  state.hasFirstAttackCombo = false;
  state.hasKillScythe = false;
  state.hasTotem = false;
  state.hasFateWheel = false;
  state.hasShadowDeal = false;
  state.isFirstAttack = true;
  state.rooms = generateFloorRooms(1);
  state.environment = generateEnvironmentEffect(1, state.difficulty || 'normal');
  // 新开一局 = 诅咒也必须从零开始（第 1 条）：
  // 上面这一行只重掷了环境，而实时化诅咒挂在 state._rtCurses 上，
  // 漏掉它就会有「重开之后身上还带着上一局诅咒」。
  state._rtCurses = [];
  const envDesc = state.environment.displayValue ? 
    `${state.environment.name} - ${formatEnvDescription(state.environment)} (${state.environment.displayValue})` :
    `${state.environment.name} - ${formatEnvDescription(state.environment)}`;
  addLog(`当前楼层环境效果：${envDesc}`);
  state.currentRoom = null;
  state.combat = null;
  state.rewardOptions = [];
  state.eventOptions = [];
  state.shopOptions = [];
  state.relics = [];
  state.log = [];
  state.shopPurchaseCount = {};
  state.shopLimitBonus = 0;
  state.gameOver = false;
  state.hero = null;
  state.heroSkillUsed = false;
  state.heroSkillBonus = 0;
  state.heroPendingHeal = 0;
  state.availableBonuses = [];
  state.bonuses = [];
  state.endOptions = [];
  state.endResult = null;
  state.mode = 'heroSelect';
  state.gugugagaAttackCount = 0;
  state._pendingGugugaga = false;

  // 试炼已关停（P5）：原先这里要重新初始化试炼模块，现在整块移除。

  // ===== 然后创建默认槽位（此时 state 是全新的） =====
  ensureDefaultSlot();

  // ===== 再次尝试加载（应该成功） =====
  if (loadGame()) {
      render();
      renderLog();
      addLog('📂 已创建新存档，开始冒险！');
      setTimeout(() => {
          bindCustomDifficultyInputs();
          initSidebar();
          bindAttributeClickEvents();
          bindAllEvents();
          rebindCheatEvents();
          initTestPanelCommunication();
      }, 50);
      return;
  }

  // ===== 极少数情况：仍然失败，直接渲染新游戏 =====
  addLog('一条被遗忘的通道在你眼前打开了。');
  render();
  bindAttributeClickEvents();
  bindCustomDifficultyInputs();
  initCustomDifficultyCollapse();
  initExternalSync();
  initSidebar();
  bindAllEvents();
  // ⚠️ 原来这里还调了一次 createFogLayer()，但那个函数已随试炼一起在 P5 清理掉了，
  //    调用点漏删 —— 它会抛 ReferenceError **打断 initGame() 的收尾**，
  //    下面的 initTestPanelCommunication() 永远执行不到（实测：选完开局增益后进不了 2D）。
  //    雾层是试炼时代的氛围元素，新版不再需要，直接去掉调用。
  initTestPanelCommunication();
}

document.addEventListener('DOMContentLoaded', function() {
  document.body.style.overflow = 'hidden';

  // ===== 开始界面背景音乐：首次交互即解锁并播放菜单音乐 =====
  // 浏览器自动播放策略要求用户手势后才能出声，因此在开始界面绑定一次性手势监听：
  // 用户第一次点击/按键（任意位置）时立即解锁 AudioContext 并播放菜单场景 BGM，
  // 让标题画面停留期间就有背景音乐；已解锁后监听自动移除，不会重复绑定。
  if (!window._startMenuMusicBound) {
    window._startMenuMusicBound = true;
    const startMenuGesture = function() {
      if (window.AbyssAudio && typeof window.AbyssAudio.unlock === 'function') {
        try {
          window.AbyssAudio.unlock();
          window.AbyssAudio.setScene('menu');
          console.log('[音效] 开始界面背景音乐已启动');
        } catch (e) {
          console.warn('[音效] 开始界面背景音乐启动失败:', e);
        }
      }
      document.removeEventListener('pointerdown', startMenuGesture, true);
      document.removeEventListener('keydown', startMenuGesture, true);
      document.removeEventListener('touchstart', startMenuGesture, true);
    };
    document.addEventListener('pointerdown', startMenuGesture, true);
    document.addEventListener('keydown', startMenuGesture, true);
    document.addEventListener('touchstart', startMenuGesture, true);
  }
  
  // 延迟应用设置，确保音效系统完全加载
  const settings = loadSettings();
  
  // 延迟一段时间确保音效系统加载完成
  setTimeout(() => {
    applySettings(settings);
  }, 500);
  // ===== 版本切换：主版本 ⇄ 本快照（3.1.2 冻结版）=====
  // 本快照是 3.1.2 的冻结副本（自带 HTML/CSS/JS），点按钮跳回主版本（3D 开发中），
  // 两边 DOM 与脚本互不污染，也不需要在同一份代码里写 if(legacy) 分支。
  // 刻意不用 window.confirm：系统对话框会把页面顶出全屏，破坏主画面的横屏/全屏状态。
  (function bindVersionSwitch() {
    const btn = document.getElementById('versionSwitchButton');
    if (!btn || window._versionSwitchBound) return;
    window._versionSwitchBound = true;
    btn.addEventListener('click', function () {
      // 已经在玩就先存一次盘，别让这一次点击丢掉当前进度；
      // 还在开始界面（mode === 'start'）时绝不保存，否则会凭空写出一份空存档。
      try {
        if (state && state.mode && state.mode !== 'start') saveGame();
      } catch (e) { console.warn('[版本切换] 切换前保存失败：', e); }
      location.href = '../index.html';
    });
  })();

  const startScreen = document.getElementById('startScreen');
  const startBtn = document.getElementById('startGameBtn');
  const changelogBtn = document.getElementById('startChangelogBtn');
  const fxCanvas = document.getElementById('startFxCanvas');

  const topbar = document.querySelector('.topbar');
  if (topbar) topbar.style.display = 'none';
  if (!startScreen) return;

  // ===== 开始界面背景特效（Canvas 粒子引擎，可交互） =====
  // 深空星视差 + 萤火尘埃漂移 + 上浮光粒 + 流星 + 点击爆散/冲击波，
  // 鼠标移动产生视差与粒子斥力，点击任意处迸发粒子。
  // 屏幕隐藏（进入游戏）后引擎自动停止。
  if (fxCanvas) {
    try {
      initStartScreenFX(fxCanvas);
    } catch (err) {
      console.warn('[特效] 开始界面背景特效启动失败:', err);
    }
  }

  // ===== 开始按钮 =====
  if (startBtn) {
    const newBtn = startBtn.cloneNode(true);
    startBtn.parentNode.replaceChild(newBtn, startBtn);
    newBtn.addEventListener('click', function(e) {
      e.preventDefault();
      console.log('开始按钮被点击');
      // 解锁音频（满足浏览器自动播放策略），开始菜单音乐
      if (window.AbyssAudio && typeof window.AbyssAudio.unlock === 'function') {
        try {
            window.AbyssAudio.unlock();
            console.log('[音效] 音频解锁成功');
        } catch (error) {
            console.warn('[音效] 音频解锁失败:', error);
        }
      }
      const screen = document.getElementById('startScreen');
      if (screen) {
        screen.classList.add('hidden');
        console.log('开始界面已隐藏');
      }
      // ===== 恢复 body 滚动 =====
      document.body.style.overflow = '';
      // ===== 显示顶栏 =====
      const topbar = document.querySelector('.topbar');
      if (topbar) topbar.style.display = '';
      if (!window._gameInitialized) {
        window._gameInitialized = true;
        startGameDirectly();
      }
    });
  }

  // ===== 更新日志按钮 =====
  if (changelogBtn) {
    const newBtn = changelogBtn.cloneNode(true);
    changelogBtn.parentNode.replaceChild(newBtn, changelogBtn);
    
    newBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      e.preventDefault();
      openChangelogModal();  // 使用统一函数
    });
  }

  // ===== 绑定开始界面更新日志的关闭事件 =====
  const changelogModal = document.getElementById('changelogModal');
  if (changelogModal) {
    // 点击遮罩关闭
    changelogModal.addEventListener('click', function(e) {
      if (e.target.classList.contains('modal-backdrop')) {
        closeChangelogModal();
      }
    });
    // 点击关闭按钮关闭（使用 closest 兼容内部文本）
    changelogModal.addEventListener('click', function(e) {
      const closeBtn = e.target.closest('[data-action="close-changelog"]');
      if (closeBtn) {
        closeChangelogModal();
      }
    });
  }

  // ===== 键盘快捷键 =====
  document.addEventListener('keydown', function startKeyHandler(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      const screen = document.getElementById('startScreen');
      if (screen && !screen.classList.contains('hidden')) {
        e.preventDefault();
        const btn = document.getElementById('startGameBtn');
        if (btn) btn.click();
      }
    }
  });

    // ===== 移动设备检测与适配 =====
  function isMobileDevice() {
    return window.innerWidth <= 768 || ('ontouchstart' in window);
  }

  // 移动端侧边栏按钮自动关闭
  if (isMobileDevice()) {
    document.querySelectorAll('.sidebar-cheat-btn, .dev-toggle-btn, .ghost-button[data-action]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        if (window.sidebar && typeof window.sidebar.close === 'function') {
          // 延迟一点关闭，让点击事件先完成
          setTimeout(function() {
            window.sidebar.close();
          }, 150);
        }
      });
    });
  }

  // 窗口尺寸变化时重新检测
  window.addEventListener('resize', function() {
    const mobile = window.innerWidth <= 768;
    // 可以在这里添加其他响应式逻辑
  });

  console.log('✅ 移动端适配已加载');
  console.log('✅ 开始界面初始化完成');
});

let _testPanelWindow = null;
let _testTimeoutTimer = null;

function initTestPanelCommunication() {
  console.log('🔄 初始化测试面板通信...');
  // 移除旧的监听器，避免重复绑定
  if (window._testPanelHandler) {
    window.removeEventListener('message', window._testPanelHandler);
    console.log('🔄 已移除旧监听器');
  }

  window._testPanelHandler = function handler(event) {
    const data = event.data;
    if (!data) return;

    // ---------- 请求游戏上下文 ----------
    if (data.type === 'GET_GAME_CONTEXT') {
      try {
        const rawCurses = window.TRIAL_CURSES || [];
        const cursesData = rawCurses.map(c => ({
          name: c.name,
          description: c.description
        }));

        const context = {
          TRIAL_CURSES: cursesData,
          SAVE_ID: window.SAVE_ID,
          state: safeClone(window.state),
          heroOptions: safeClone(window.heroOptions),
          trialCursesCount: rawCurses.length,
        };

        event.source.postMessage({
          type: 'GAME_CONTEXT',
          payload: context
        }, '*');
        console.log('📤 已向测试面板发送游戏上下文（仅数据，已移除函数）');
      } catch (e) {
        event.source.postMessage({
          type: 'GAME_CONTEXT_ERROR',
          message: e.message
        }, '*');
        console.error('发送游戏上下文失败:', e);
      }
      return;
    }

    // ---------- 运行测试 ----------
    if (data.type === 'RUN_CURSE_TESTS' || data.type === 'RUN_TEST') {
      const testId = data.testId || 'curse';
      let scriptPath = data.scriptPath || data.testFile || '测试/诅咒测试.js';
      // 如果路径不包含斜杠，默认在 测试/ 目录下
      if (!scriptPath.includes('/') && !scriptPath.startsWith('测试/')) {
        scriptPath = '测试/' + scriptPath;
      }
      _testPanelWindow = event.source;
      runTestInGame(testId, scriptPath);
      return;
    }
  };

  window.addEventListener('message', window._testPanelHandler);
  console.log('✅ 测试面板通信已启用');
}

function runTestInGame(testId, scriptPath) {
  // 清除旧的回调和定时器
  if (window.__testCallback) {
    delete window.__testCallback;
  }
  if (_testTimeoutTimer) {
    clearTimeout(_testTimeoutTimer);
    _testTimeoutTimer = null;
  }

  // 设置超时保护（60秒）
  _testTimeoutTimer = setTimeout(() => {
    console.warn(`测试 "${testId}" 超时（60秒）`);
    if (_testPanelWindow) {
      try {
        _testPanelWindow.postMessage({
          type: 'TEST_RESULT',
          testId: testId,
          result: {
            passed: false,
            error: '测试超时（60秒）',
            logs: ['❌ 测试执行超时，请检查游戏是否卡死']
          }
        }, '*');
      } catch (e) {}
    }
    delete window.__testCallback;
    _testPanelWindow = null;
    _testTimeoutTimer = null;
  }, 60000);

  window.__testCallback = function(result) {
    console.log('📥 __testCallback 被调用，testId:', testId);
    if (_testTimeoutTimer) {
      clearTimeout(_testTimeoutTimer);
      _testTimeoutTimer = null;
    }
    if (_testPanelWindow) {
      try {
        _testPanelWindow.postMessage({
          type: 'TEST_RESULT',
          testId: testId,
          result: result
        }, '*');
        console.log(`📤 测试结果已发送至测试面板 (${testId})`);
      } catch (e) {
        console.error('发送测试结果失败:', e);
      }
    }
    delete window.__testCallback;
    _testPanelWindow = null;
  };

  // 首先加载公共模块（如果尚未加载）
  function loadCommonModule(callback) {
    // 检查是否已加载
    if (window.__Test) {
      callback();
      return;
    }
    const commonScript = document.createElement('script');
    commonScript.src = '测试/公共.js?t=' + Date.now();
    commonScript.onload = function() {
      commonScript.remove();
      // 加载后再次检查
      if (!window.__Test) {
        // 极少数情况下，脚本执行可能因缓存问题未完成，再次尝试
        const retryScript = document.createElement('script');
        retryScript.src = '测试/公共.js?t=' + Date.now() + '_retry';
        retryScript.onload = function() {
          retryScript.remove();
          callback();
        };
        retryScript.onerror = function() {
          retryScript.remove();
          callback();
        };
        document.head.appendChild(retryScript);
      } else {
        callback();
      }
    };
    commonScript.onerror = function() {
      commonScript.remove();
      // 加载失败，但继续执行测试（可能会报错，但至少不阻塞）
      console.warn('⚠️ 公共模块加载失败，测试可能无法正常运行');
      callback();
    };
    document.head.appendChild(commonScript);
  }

  // 加载公共模块后再加载测试脚本
  loadCommonModule(function() {
    const script = document.createElement('script');
    const fullPath = scriptPath.startsWith('测试/') ? scriptPath : '测试/' + scriptPath;
    script.src = fullPath + '?t=' + Date.now();
    script.onload = function() {
      console.log(`📥 测试脚本已加载: ${fullPath}`);
      script.remove();
    };
    script.onerror = function() {
      console.error(`❌ 测试脚本加载失败: ${fullPath}`);
      if (window.__testCallback) {
        window.__testCallback({
          passed: false,
          error: '脚本加载失败',
          logs: [`❌ 无法加载 ${fullPath}`]
        });
      }
      if (_testTimeoutTimer) {
        clearTimeout(_testTimeoutTimer);
        _testTimeoutTimer = null;
      }
      delete window.__testCallback;
      _testPanelWindow = null;
      script.remove();
    };
    document.head.appendChild(script);
  });
}

function runCurseTestsInGame() {
  runTestInGame('curse', '测试/诅咒测试.js');
}

async function initAudioSystem() {
  try {
    // 先加载音效系统
    await loadAbyssAudio();
    
    // 等待用户交互后初始化音频（解决浏览器自动播放限制）
    function initAudioAfterUserInteraction() {
      // 初始化音效系统
      if (window.AbyssAudio) {
        console.log('[音效] 音效系统已初始化');
        
        // 设置初始场景音乐
        if (state && state.mode === 'heroSelect') {
          window.AbyssAudio.setScene('explore');
        }
      }
    }
    
    // 监听用户交互事件
    document.addEventListener('click', initAudioAfterUserInteraction, { once: true });
    document.addEventListener('keydown', initAudioAfterUserInteraction, { once: true });
    document.addEventListener('touchstart', initAudioAfterUserInteraction, { once: true });
    
    // 如果已经有过用户交互，立即初始化
    if (document.readyState !== 'loading' && document.hasInteractiveElement) {
      initAudioAfterUserInteraction();
    }
  } catch (error) {
    console.warn('[音效] 音效系统初始化失败:', error);
  }
}

async function ensureAudioReady() {
  await loadAbyssAudio();
  return window.AbyssAudio && typeof window.AbyssAudio.applySettings === 'function';
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    NS_INHERITED_KEYS = 全部.NS_INHERITED_KEYS;
    SAVE_ID = 全部.SAVE_ID;
    addLog = 全部.addLog;
    applySettings = 全部.applySettings;
    bindAllEvents = 全部.bindAllEvents;
    bindAttributeClickEvents = 全部.bindAttributeClickEvents;
    bindCustomDifficultyInputs = 全部.bindCustomDifficultyInputs;
    closeChangelogModal = 全部.closeChangelogModal;
    ensureDefaultSlot = 全部.ensureDefaultSlot;
    ensureHostRoomMark = 全部.ensureHostRoomMark;
    formatEnvDescription = 全部.formatEnvDescription;
    generateEnvironmentEffect = 全部.generateEnvironmentEffect;
    generateFloorRooms = 全部.generateFloorRooms;
    heroOptions = 全部.heroOptions;
    initCustomDifficultyCollapse = 全部.initCustomDifficultyCollapse;
    initDevModeSystem = 全部.initDevModeSystem;
    initExternalSync = 全部.initExternalSync;
    initSidebar = 全部.initSidebar;
    initStartScreenFX = 全部.initStartScreenFX;
    initVisualEffects = 全部.initVisualEffects;
    loadGame = 全部.loadGame;
    loadSettings = 全部.loadSettings;
    migrateOldSave = 全部.migrateOldSave;
    openChangelogModal = 全部.openChangelogModal;
    rebindCheatEvents = 全部.rebindCheatEvents;
    render = 全部.render;
    renderLog = 全部.renderLog;
    safeClone = 全部.safeClone;
    saveGame = 全部.saveGame;
    showToast = 全部.showToast;
    startGameDirectly = 全部.startGameDirectly;
    state = 全部.state;
  });

  // ── 装载后立即执行的绑定 / 初始化（原文位置在模块顶层，拆分后必须等接线完成）──
  ns._启动.push(function () {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDevModeSystem);
    } else {
      initDevModeSystem();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function() {
        initVisualEffects();
        initAudioSystem();
      });
    } else {
      initVisualEffects();
      initAudioSystem();
    }
  });

  // ── 对外只暴露这一个对象 ──
  ns.启动 = {
    loadAbyssAudio: loadAbyssAudio,
    initGame: initGame,
    initTestPanelCommunication: initTestPanelCommunication,
    runTestInGame: runTestInGame,
    runCurseTestsInGame: runCurseTestsInGame,
    initAudioSystem: initAudioSystem,
    ensureAudioReady: ensureAudioReady,
    _testPanelWindow: _testPanelWindow,
    _testTimeoutTimer: _testTimeoutTimer
  };
})(window.深渊);
