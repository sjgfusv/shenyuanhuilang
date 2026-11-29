// 模块：开发者   职责：命令表 / 执行器 / 控制台 UI / 监控面板 / 快照
// 依赖：内核、作弊     暴露：深渊.开发者
// 事件：订阅 — 发布 开发者命令执行

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var ALL_EVENT_OPTIONS, MAX_FLOOR, addLog, advanceRoom, buildRewardOptions, clearTempCombatBonuses,
      difficultyModifiers, enterCurrentRoom, generateFloorRooms, getEndOptions, getRelicOptions, inRealtimeBattle,
      normalizeCustomDifficulty, pushRuntimeAll, pushRuntimeStats, rebuildEnvironmentFromTemplate, render, renderRelics,
      resolveEvent, restoreHeroSkillBinding, runtimeCheatApi, saveGame, spawnDamageFloat, startCombat,
      state;
  ns._外部["开发者"] = ["ALL_EVENT_OPTIONS","MAX_FLOOR","addLog","advanceRoom","buildRewardOptions","clearTempCombatBonuses","difficultyModifiers","enterCurrentRoom","generateFloorRooms","getEndOptions","getRelicOptions","inRealtimeBattle","normalizeCustomDifficulty","pushRuntimeAll","pushRuntimeStats","rebuildEnvironmentFromTemplate","render","renderRelics","resolveEvent","restoreHeroSkillBinding","runtimeCheatApi","saveGame","spawnDamageFloat","startCombat","state"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

const DEV_MODE = {
  enabled: false,
  consoleOpen: false,
  monitorOpen: false,
  toolbarOpen: false,
  debugLogs: false,
  godMode: false,
  speedMultiplier: 1,
  snapshots: [],
  maxSnapshots: 20,
  log: [],
  commands: {},
  lastCommand: null,
  renderTimes: [],
};

function checkDevMode() {
  // URL 参数 ?dev=true
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('dev') === 'true') {
    return true;
  }
  // localStorage 标记
  if (localStorage.getItem('abyss_dev_mode') === 'true') {
    return true;
  }
  return false;
}

function toggleDevMode() {
  DEV_MODE.enabled = !DEV_MODE.enabled;
  localStorage.setItem('abyss_dev_mode', String(DEV_MODE.enabled));
  
  if (DEV_MODE.enabled) {
    initDevMode();
    showDevToast('🛠️ 开发者模式已启用');
    devLog('开发者模式已启用', 'info');
  } else {
    destroyDevMode();
    showDevToast('🛠️ 开发者模式已禁用');
  }
}

function initDevMode() {
  // 创建开发者模式 UI
  createDevUI();
  
  // 注册命令
  registerDevCommands();
  
  // 绑定快捷键（只装一次、常驻；关闭开发者模式时**不**卸载，见 installDevKeyHandler）
  installDevKeyHandler();
  
  // 开始监控
  if (DEV_MODE.monitorOpen) {
    startDevMonitor();
  }
  
  // 显示指示器
  const indicator = document.createElement('div');
  indicator.className = 'dev-indicator';
  indicator.id = 'devIndicator';
  document.body.appendChild(indicator);
  
  const badge = document.createElement('div');
  badge.className = 'dev-badge';
  badge.id = 'devBadge';
  badge.textContent = '🛠 DEV';
  badge.style.cursor = 'pointer';
  badge.title = '点击打开控制台 (Ctrl+Shift+C)';
  badge.addEventListener('click', () => {
    toggleDevConsole();
  });
  document.body.appendChild(badge);
  
  // 更新侧边栏按钮状态
  updateDevButtonState();
}

function destroyDevMode() {
  // 移除 UI
  const consoleEl = document.getElementById('devConsole');
  if (consoleEl) consoleEl.remove();
  const monitorEl = document.getElementById('devMonitor');
  if (monitorEl) monitorEl.remove();
  const toolbarEl = document.getElementById('devToolbar');
  if (toolbarEl) toolbarEl.remove();
  const indicator = document.getElementById('devIndicator');
  if (indicator) indicator.remove();
  const badge = document.getElementById('devBadge');
  if (badge) badge.remove();
  
  // 键盘监听**不卸载**：Ctrl+Shift+D 要靠它把开发者模式重新打开（P2-3）。
  // 关闭之后由 devKeyHandler 自己判断"没启用时只认 Ctrl+Shift+D"。

  DEV_MODE.enabled = false;
  updateDevButtonState();
}

function createDevUI() {
  // 控制台
  if (!document.getElementById('devConsole')) {
    const consoleHTML = `
      <div class="dev-console" id="devConsole">
        <div class="dev-console-header">
          <span>🛠 开发者控制台</span>
          <button class="dev-console-close" id="devConsoleClose">✕</button>
        </div>
        <div class="dev-log-area" id="devLogArea"></div>
        <div class="dev-command-line">
          <span class="dev-prompt">❯</span>
          <input type="text" id="devCommandInput" placeholder="输入命令... (输入 help 查看帮助)" autofocus>
          <span class="dev-command-hint">Ctrl+Shift+D 切换</span>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', consoleHTML);
    
    document.getElementById('devConsoleClose').addEventListener('click', () => {
      toggleDevConsole(false);
    });
    
    document.getElementById('devCommandInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        executeDevCommand(e.target.value);
        e.target.value = '';
      }
    });
  }
  
  // 监控面板
  if (!document.getElementById('devMonitor')) {
    const monitorHTML = `
      <div class="dev-monitor" id="devMonitor">
        <div class="dev-monitor-header">
          <span>📊 实时监控</span>
          <button class="dev-monitor-close" id="devMonitorClose">✕</button>
        </div>
        <div class="dev-monitor-grid" id="devMonitorGrid">
          <div class="dev-monitor-item"><span class="dev-monitor-label">FPS</span><span class="dev-monitor-value" id="devFps">--</span></div>
          <div class="dev-monitor-item"><span class="dev-monitor-label">内存</span><span class="dev-monitor-value" id="devMemory">--</span></div>
          <div class="dev-monitor-item"><span class="dev-monitor-label">玩家 HP</span><span class="dev-monitor-value" id="devPlayerHp">--</span></div>
          <div class="dev-monitor-item"><span class="dev-monitor-label">玩家 攻击</span><span class="dev-monitor-value" id="devPlayerAtk">--</span></div>
          <div class="dev-monitor-item"><span class="dev-monitor-label">敌人 HP</span><span class="dev-monitor-value" id="devEnemyHp">--</span></div>
          <div class="dev-monitor-item"><span class="dev-monitor-label">层数</span><span class="dev-monitor-value" id="devFloor">--</span></div>
          <div class="dev-monitor-item"><span class="dev-monitor-label">遗物数</span><span class="dev-monitor-value" id="devRelicCount">--</span></div>
          <div class="dev-monitor-item"><span class="dev-monitor-label">增益数</span><span class="dev-monitor-value" id="devBonusCount">--</span></div>
          <div class="dev-monitor-item" style="grid-column: 1 / -1; margin-top: 4px; padding-top: 4px; border-top: 1px solid rgba(247,166,35,0.08);">
            <span class="dev-monitor-label">渲染耗时</span>
            <span class="dev-monitor-value" id="devRenderTime">--</span>
          </div>
        </div>
        <div class="dev-snapshot-list" id="devSnapshotList"></div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', monitorHTML);
    
    document.getElementById('devMonitorClose').addEventListener('click', () => {
      toggleDevMonitor(false);
    });
  }
  
  // 快速操作工具栏
  if (!document.getElementById('devToolbar')) {
    // P1-2：「秒杀」按钮已移除 —— 它走的是回合制的 state.combat，2D 里必然无效，
    //        留着只会让人以为"点了没反应"。满血 / 无敌 / 回1层 在 2D 里都走真引擎接口。
    const toolbarHTML = `
      <div class="dev-toolbar" id="devToolbar">
        <button class="success" data-cmd="heal">❤️ 满血</button>
        <button data-cmd="god">🛡️ 无敌</button>
        <button data-cmd="monitor">📊 监控</button>
        <button data-cmd="console">💻 控制台</button>
        <button data-cmd="tp 1">⬆ 回1层</button>
        <button data-cmd="speed 2">⏩ 加速</button>
        <button data-cmd="snapshot">📸 快照</button>
        <button data-cmd="rollback">⏪ 回滚</button>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', toolbarHTML);
    
    document.getElementById('devToolbar').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const cmd = btn.dataset.cmd;
      if (cmd) {
        // 特殊处理：如果是命令按钮，直接执行
        if (cmd === 'monitor') {
          toggleDevMonitor();
        } else if (cmd === 'console') {
          toggleDevConsole();
        } else if (cmd === 'god') {
          executeDevCommand('god');
        } else if (cmd === 'heal') {
          executeDevCommand('heal');
        } else if (cmd === 'snapshot') {
          executeDevCommand('snapshot');
        } else if (cmd === 'rollback') {
          executeDevCommand('rollback');
        } else {
          executeDevCommand(cmd);
        }
      }
    });
  }
}

function toggleDevConsole(open) {
  const consoleEl = document.getElementById('devConsole');
  if (!consoleEl) return;
  
  if (open !== undefined) {
    DEV_MODE.consoleOpen = open;
  } else {
    DEV_MODE.consoleOpen = !DEV_MODE.consoleOpen;
  }
  
  consoleEl.classList.toggle('open', DEV_MODE.consoleOpen);
  
  if (DEV_MODE.consoleOpen) {
    document.getElementById('devCommandInput').focus();
  }
  
  updateDevToolbar();
}

function toggleDevMonitor(open) {
  const monitorEl = document.getElementById('devMonitor');
  if (!monitorEl) return;
  
  if (open !== undefined) {
    DEV_MODE.monitorOpen = open;
  } else {
    DEV_MODE.monitorOpen = !DEV_MODE.monitorOpen;
  }
  
  monitorEl.classList.toggle('open', DEV_MODE.monitorOpen);
  
  if (DEV_MODE.monitorOpen) {
    startDevMonitor();
  }
  
  updateDevToolbar();
}

function updateDevToolbar() {
  const toolbar = document.getElementById('devToolbar');
  if (!toolbar) return;
  toolbar.classList.toggle('open', DEV_MODE.toolbarOpen);
}

function toggleDevToolbar() {
  DEV_MODE.toolbarOpen = !DEV_MODE.toolbarOpen;
  updateDevToolbar();
}

function updateDevButtonState() {
  const btn = document.getElementById('devModeButton');
  if (btn) {
    btn.classList.toggle('active', DEV_MODE.enabled);
    btn.textContent = DEV_MODE.enabled ? '🛠 开发者模式 (开)' : '🛠 开发者模式';
  }
  
  const consoleBtn = document.getElementById('devConsoleBtn');
  if (consoleBtn) {
    consoleBtn.style.display = DEV_MODE.enabled ? 'block' : 'none';
  }
  
  // ===== 监控按钮状态同步 =====
  const monitorBtn = document.getElementById('devMonitorBtn');
  if (monitorBtn) {
    monitorBtn.style.display = DEV_MODE.enabled ? 'block' : 'none';
    // 监控面板打开时高亮
    monitorBtn.classList.toggle('active', DEV_MODE.monitorOpen);
  }
}

function devLog(message, level = 'info') {
  const time = new Date().toLocaleTimeString();
  DEV_MODE.log.push({ time, message, level });
  if (DEV_MODE.log.length > 1000) DEV_MODE.log.shift();
  
  // 判断是否需要显示这条日志
  // command、warn、error、state 始终显示
  const alwaysShow = ['command', 'warn', 'error', 'state'].includes(level);
  const debugShow = DEV_MODE.debugLogs && (level === 'info' || level === 'debug');
  
  if (!alwaysShow && !debugShow) {
    return;  // 不显示，但日志已存储
  }
  
  renderDevLog();
}

function renderDevLog() {
  const area = document.getElementById('devLogArea');
  if (!area) return;
  
  // 只显示最近 100 条
  const entries = DEV_MODE.log.slice(-100);
  area.innerHTML = entries.map(entry => `
    <div class="dev-log-entry">
      <span class="dev-log-time">[${entry.time}]</span>
      <span class="dev-log-level ${entry.level}">${entry.level.toUpperCase()}</span>
      ${entry.message}
    </div>
  `).join('');
  
  area.scrollTop = area.scrollHeight;
}

function registerDevCommands() {
  // help - 显示帮助
  registerDevCommand('help', '显示所有命令', () => {
    const cmds = Object.keys(DEV_MODE.commands);
    // P2-1：命令列表原来是 info 级，被日志开关过滤掉了 —— 敲完 help 只看到自己的回显，
    // 后面某条命令触发重绘时才"一次性涌出来"。改成 command 级（始终显示）。
    devLog('可用命令:', 'command');
    cmds.forEach(name => {
      const cmd = DEV_MODE.commands[name];
      devLog(`  ${name} ${cmd.usage || ''} - ${cmd.description}`, 'command');
    });
  });

  // tp <层数> - 跳转到指定层
  registerDevCommand('tp', '跳转到指定层: tp <层数>', (args) => {
    const floor = parseInt(args[0]);
    if (isNaN(floor) || floor < 1 || floor > MAX_FLOOR) {
      devLog('❌ 请输入有效层数 (1-999)', 'error');
      return;
    }

    // ===== 2D 实时战斗：委托给宿主的 gotoFloor（P1-1）=====
    // 原来这里走的是回合制那套（state.floor + generateFloorRooms + enterCurrentRoom），
    // 2D 里画面由引擎接管，内核改完数据什么都不动 —— 日志"已跳转到第 5 层"、
    // 引擎 floor 仍 1、怪还是原来那批。和 `floor` 命令合并成同一条实现。
    const c = runtimeCheatApi();
    if (c && inRealtimeBattle()) {
      if (!c.gotoFloor(floor)) {
        devLog('❌ 跳层失败：实时战斗未就绪（引擎还没接管画面）', 'error');
        return;
      }
      devLog(`✅ 已跳转到第 ${floor} 层（房间已重建）`, 'command');
      render();
      return;
    }

    // 重置楼层相关状态
    state.floor = floor;
    state.roomIndex = 0;
    state.rooms = generateFloorRooms(floor);
    state.currentRoom = null;
    state.combat = null;
    state.rewardOptions = [];
    state.eventOptions = [];
    state.shopOptions = [];
    state.heroSkillUsed = false;
    state.mode = 'event';
    state.gameOver = false;
    
    // 清除任何残留的选项
    state.endOptions = [];
    state.endResult = null;
    
    // 重新进入当前房间
    enterCurrentRoom();
    
    devLog(`✅ 已跳转到第 ${floor} 层`, 'command');
    render();
  });
  
    // spawn <类型> <层数> - 生成敌人，可指定层数
  registerDevCommand('spawn', '生成敌人（仅回合制）: spawn <类型> [层数] (支持: 黑暗爪牙,骷髅骑兵,精英守卫,死尸,岩浆行者,影窃,影附身,影魅,死灵法师,层主,影之皇,镜像怪,复制法师,咕咕嘎嘎)', (args) => {
      // ===== 2D 实时战斗：明确不支持（P1-2）=====
      // 这条命令生成的是**回合制**敌人（state.combat 那套数据结构），而 2D 的敌人活在引擎里，
      // 引擎目前没对外开"刷怪"接口。原来它会打一句"✅ 已生成"，然后场上数量一动不动 ——
      // 假成功比报错更难查。这里直接说清楚，别再造幽灵敌人。
      if (inRealtimeBattle()) {
          devLog('❌ spawn 只对回合制有效：实时战斗的敌人由引擎按房间规划生成，目前没有对外开放的刷怪接口。换房 / 换层请用 room / floor。', 'error');
          return;
      }
      const typeInput = args[0] || 'enemy';
      const floorArg = parseInt(args[1]);
      const targetFloor = !isNaN(floorArg) && floorArg >= 1 ? floorArg : state.floor;

      // 保存当前层数
      const originalFloor = state.floor;
      state.floor = targetFloor;

      // 获取难度修正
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

      // ===== 辅助函数：生成基础敌人属性 =====
      function generateBaseEnemy(hpBase, atkBase, isBoss, isElite) {
          const hp = Math.max(1, Math.round(hpBase * modifier.enemyHp));
          const atk = Math.max(1, Math.round(atkBase * modifier.enemyAtk));
          const extraMult = isBoss ? 0.8 : (isElite ? 0.5 : 0.3);
          const armorMult = (difficultyModifiers[state.difficulty]?.enemyArmor ?? 1);
          const thorn = Math.min(5, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
          const dodge = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.8));
          const vampire = Math.min(3, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.3));
          const combo = Math.min(25, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.6));
          const crit = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.7));
          const critDamage = 150 + Math.min(50, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
          const armor = Math.min(99, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * armorMult * 0.5));
          return { hp, atk, thorn, dodge, vampire, combo, crit, critDamage, armor };
      }

      // ===== 怪物类型映射 =====
      // 返回值: { type: 'enemy'|'elite'|'boss'|'mirror'|'gugugaga', name: string, custom: function }
      function getMonsterConfig(input) {
          const map = {
              // 普通敌人
              '黑暗爪牙': { type: 'enemy', name: '黑暗爪牙', custom: null },
              '爪牙': { type: 'enemy', name: '黑暗爪牙', custom: null },
              'dark_claw': { type: 'enemy', name: '黑暗爪牙', custom: null },
              '骷髅骑兵': { type: 'enemy', name: '骷髅骑兵', custom: (enemy) => { enemy.dodge = 50; enemy.combo = 40; enemy.crit = 40; enemy.critDamage = 150; } },
              '骷髅': { type: 'enemy', name: '骷髅骑兵', custom: (enemy) => { enemy.dodge = 50; enemy.combo = 40; enemy.crit = 40; enemy.critDamage = 150; } },
              'skeleton': { type: 'enemy', name: '骷髅骑兵', custom: (enemy) => { enemy.dodge = 50; enemy.combo = 40; enemy.crit = 40; enemy.critDamage = 150; } },
              // 精英敌人
              '精英守卫': { type: 'elite', name: '精英守卫', custom: null },
              '守卫': { type: 'elite', name: '精英守卫', custom: null },
              'elite_guard': { type: 'elite', name: '精英守卫', custom: null },
              '死尸': { type: 'elite', name: '死尸', custom: (enemy) => { enemy.isDeadBody = true; enemy.thorn = 1; } },
              '尸体': { type: 'elite', name: '死尸', custom: (enemy) => { enemy.isDeadBody = true; enemy.thorn = 1; } },
              'dead_body': { type: 'elite', name: '死尸', custom: (enemy) => { enemy.isDeadBody = true; enemy.thorn = 1; } },
              '岩浆行者': { type: 'elite', name: '岩浆行者', custom: (enemy) => { enemy.isLavaWalker = true; } },
              '岩浆': { type: 'elite', name: '岩浆行者', custom: (enemy) => { enemy.isLavaWalker = true; } },
              'lava_walker': { type: 'elite', name: '岩浆行者', custom: (enemy) => { enemy.isLavaWalker = true; } },
              '影（窃）': { type: 'elite', name: '影（窃）', custom: (enemy) => { enemy.isShadowThief = true; } },
              '影窃': { type: 'elite', name: '影（窃）', custom: (enemy) => { enemy.isShadowThief = true; } },
              'shadow_thief': { type: 'elite', name: '影（窃）', custom: (enemy) => { enemy.isShadowThief = true; } },
              '影（附身）': { type: 'elite', name: '影（附身）', custom: (enemy) => { enemy.isShadowPossess = true; } },
              '影附身': { type: 'elite', name: '影（附身）', custom: (enemy) => { enemy.isShadowPossess = true; } },
              'shadow_possess': { type: 'elite', name: '影（附身）', custom: (enemy) => { enemy.isShadowPossess = true; } },
              '影（魅）': { type: 'elite', name: '影（魅）', custom: (enemy) => { enemy.isShadowCharm = true; } },
              '影魅': { type: 'elite', name: '影（魅）', custom: (enemy) => { enemy.isShadowCharm = true; } },
              'shadow_charm': { type: 'elite', name: '影（魅）', custom: (enemy) => { enemy.isShadowCharm = true; } },
              '死灵法师': { type: 'elite', name: '死灵法师', custom: (enemy) => { enemy.isNecromancer = true; } },
              'necromancer': { type: 'elite', name: '死灵法师', custom: (enemy) => { enemy.isNecromancer = true; } },
              // Boss
              '层主': { type: 'boss', name: '层主', custom: null },
              'floor_boss': { type: 'boss', name: '层主', custom: null },
              '影之皇': { type: 'boss', name: '影之皇', custom: (enemy) => { enemy.isShadowKing = true; } },
              'shadow_king': { type: 'boss', name: '影之皇', custom: (enemy) => { enemy.isShadowKing = true; } },
              '皇': { type: 'boss', name: '影之皇', custom: (enemy) => { enemy.isShadowKing = true; } },
              // 镜像
              '镜像怪': { type: 'mirror', name: '镜像怪', custom: null },
              '镜像': { type: 'mirror', name: '镜像怪', custom: null },
              'mirror': { type: 'mirror', name: '镜像怪', custom: null },
              '复制法师': { type: 'mirror', name: '复制法师', custom: null },
              '复制': { type: 'mirror', name: '复制法师', custom: null },
              'copy_mage': { type: 'mirror', name: '复制法师', custom: null },
              // 特殊
              '咕咕嘎嘎': { type: 'gugugaga', name: '咕咕嘎嘎', custom: null },
              'gugugaga': { type: 'gugugaga', name: '咕咕嘎嘎', custom: null },
              '嘎嘎': { type: 'gugugaga', name: '咕咕嘎嘎', custom: null },
          };

          // 检查通用类型
          if (input === 'boss' || input === 'Boss') {
              // 随机生成Boss（70%层主，30%影之皇）
              const isShadowKing = Math.random() < 0.3;
              return isShadowKing ? map['影之皇'] : map['层主'];
          }
          if (input === 'elite' || input === '精英') {
              // 随机生成精英
              const pool = ['精英守卫', '死尸', '岩浆行者', '影（窃）', '影（附身）', '影（魅）', '死灵法师'];
              const chosen = pool[Math.floor(Math.random() * pool.length)];
              return map[chosen];
          }
          if (input === 'enemy' || input === '敌袭') {
              // 随机生成普通敌人（50%黑暗爪牙，50%骷髅骑兵）
              const isSkeleton = Math.random() < 0.5;
              return isSkeleton ? map['骷髅骑兵'] : map['黑暗爪牙'];
          }

          // 精确匹配
          const matched = map[input];
          if (matched) return matched;

          // 尝试模糊匹配
          for (const [key, config] of Object.entries(map)) {
              if (key.includes(input) || input.includes(key)) {
                  return config;
              }
          }

          return null;
      }

      const config = getMonsterConfig(typeInput);
      if (!config) {
          devLog(`❌ 未知怪物类型: "${typeInput}"`, 'error');
          state.floor = originalFloor;
          return;
      }

      // ===== 根据配置生成敌人 =====
      let enemy = null;
      let isShadowKingTriggered = false;

      // 如果是随机类型（用户输入的是boss/elite/enemy），直接调用startCombat
      if (typeInput === 'boss' || typeInput === 'Boss' ||
          typeInput === 'elite' || typeInput === '精英' ||
          typeInput === 'enemy' || typeInput === '敌袭') {
          // 调用startCombat
          const isElite = (typeInput === 'elite' || typeInput === '精英');
          const forceType = (typeInput === 'boss' || typeInput === 'Boss') ? 'boss' : null;
          // 对于enemy，forceType为null
          startCombat(isElite, forceType);
          state.floor = originalFloor;
          // 如果是Boss且生成的是影之皇，需要触发进场效果（已在startCombat中处理）
          devLog(`✅ 已生成 ${typeInput} (第 ${targetFloor} 层)`, 'command');
          render();
          return;
      }

      // ===== 具体怪物：直接构造 =====
      const name = config.name;
      const type = config.type;

      if (type === 'gugugaga') {
          // 咕咕嘎嘎特殊处理
          const hp = Math.max(1, Math.round(40 * modifier.enemyHp));
          const atk = Math.max(1, Math.round(3 * modifier.enemyAtk));
          const extraMult = 0.3;
          const thorn = Math.min(5, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
          const dodge = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.8));
          const vampire = Math.min(3, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.3));
          const combo = Math.min(25, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.6));
          const crit = Math.min(30, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.7));
          const critDamage = 150 + Math.min(50, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * 0.5));
          const armorMult = (difficultyModifiers[state.difficulty]?.enemyArmor ?? 1);
          const armor = Math.min(99, Math.round(extraLevel * extraMult * (modifier.enemyExtra || 1) * armorMult * 0.5));
          enemy = {
              name: '咕咕嘎嘎',
              hp: hp,
              maxHp: hp,
              attack: atk,
              thorn: thorn,
              dodge: dodge,
              vampire: vampire,
              combo: combo,
              crit: crit,
              critDamage: critDamage,
              armor: armor,
              firstStrikeReduction: 0,
              tempAttackBonus: 0,
              dodgeBonus: 0,
              critBonus: 0,
              critDamageBonus: 0,
              comboBonus: 0,
              attackPercentMod: 1,
              isGugugaga: true,
          };
      } else if (type === 'mirror') {
          // 镜像怪物
          const isMirror = (name === '镜像怪');
          const attackPercent = isMirror ? 0.4 : 0.75;
          const hpPercent = isMirror ? 0.5 : 0.9;
          const baseAtk = Math.max(1, Math.round(state.player.attack * attackPercent));
          const baseHp = Math.max(1, Math.round(state.player.hp * hpPercent));
          const baseStats = generateBaseEnemy(baseHp, baseAtk, false, false);
          enemy = {
              name: name,
              hp: baseStats.hp,
              maxHp: baseStats.hp,
              attack: baseStats.atk,
              thorn: baseStats.thorn,
              dodge: baseStats.dodge,
              vampire: baseStats.vampire,
              combo: baseStats.combo,
              crit: baseStats.crit,
              critDamage: baseStats.critDamage,
              armor: baseStats.armor,
              firstStrikeReduction: 0,
              tempAttackBonus: 0,
              dodgeBonus: 0,
              critBonus: 0,
              critDamageBonus: 0,
              comboBonus: 0,
              attackPercentMod: 1,
              isMirror: true,
          };
      } else if (type === 'boss') {
          // Boss（层主或影之皇）
          const hpBase = base + 10;
          const atkBase = 5 + Math.floor(floor / 2);
          const baseStats = generateBaseEnemy(hpBase, atkBase, true, false);
          enemy = {
              name: name,
              hp: baseStats.hp,
              maxHp: baseStats.hp,
              attack: baseStats.atk,
              thorn: baseStats.thorn,
              dodge: baseStats.dodge,
              vampire: baseStats.vampire,
              combo: baseStats.combo,
              crit: baseStats.crit,
              critDamage: baseStats.critDamage,
              armor: baseStats.armor,
              firstStrikeReduction: 0,
              tempAttackBonus: 0,
              dodgeBonus: 0,
              critBonus: 0,
              critDamageBonus: 0,
              comboBonus: 0,
              attackPercentMod: 1,
          };
          if (name === '影之皇') {
              enemy.isShadowKing = true;
              // 触发影之皇进场效果
              const roll = Math.random();
              if (roll < 0.3) {
                  state.nextDamageIncrease = 40;
                  addLog('你被影之皇的深渊能量污染，下次受到的伤害增加40%');
              } else if (roll < 0.6) {
                  state.player.shield = 0;
                  addLog('你被影之皇的深渊能量污染，护盾值归零');
              } else if (roll < 0.9) {
                  const backup = {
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
                  state.shadowKingSealBackup = backup;
                  addLog('你被影之皇的深渊能量污染，部分力量被影之皇封印');
              }
              isShadowKingTriggered = true;
          }
      } else if (type === 'elite') {
          // 精英
          let hpBase, atkBase;
          switch (name) {
              case '精英守卫':
                  hpBase = base + 6;
                  atkBase = 4 + Math.floor(floor / 2);
                  break;
              case '死尸':
                  hpBase = base + 6;
                  atkBase = 4 + Math.floor(floor / 2);
                  break;
              case '岩浆行者':
                  hpBase = base + 6;
                  atkBase = 4 + Math.floor(floor / 2);
                  break;
              case '影（窃）':
                  hpBase = 9;
                  atkBase = 4;
                  break;
              case '影（附身）':
                  hpBase = 5;
                  atkBase = 8;
                  break;
              case '影（魅）':
                  hpBase = 8;
                  atkBase = 4;
                  break;
              case '死灵法师':
                  hpBase = 7;
                  atkBase = 8;
                  break;
              default:
                  hpBase = base + 6;
                  atkBase = 4 + Math.floor(floor / 2);
          }
          const baseStats = generateBaseEnemy(hpBase, atkBase, false, true);
          enemy = {
              name: name,
              hp: baseStats.hp,
              maxHp: baseStats.hp,
              attack: baseStats.atk,
              thorn: baseStats.thorn,
              dodge: baseStats.dodge,
              vampire: baseStats.vampire,
              combo: baseStats.combo,
              crit: baseStats.crit,
              critDamage: baseStats.critDamage,
              armor: baseStats.armor,
              firstStrikeReduction: 0,
              tempAttackBonus: 0,
              dodgeBonus: 0,
              critBonus: 0,
              critDamageBonus: 0,
              comboBonus: 0,
              attackPercentMod: 1,
          };
          // 应用自定义修改
          if (config.custom) {
              config.custom(enemy);
          }
      } else {
          // 普通敌人
          const isSkeleton = (name === '骷髅骑兵');
          const hpBase = isSkeleton ? 8 : base;
          const atkBase = isSkeleton ? 4 : (3 + Math.floor(floor / 2));
          const baseStats = generateBaseEnemy(hpBase, atkBase, false, false);
          enemy = {
              name: name,
              hp: baseStats.hp,
              maxHp: baseStats.hp,
              attack: baseStats.atk,
              thorn: baseStats.thorn,
              dodge: isSkeleton ? 50 : baseStats.dodge,
              vampire: baseStats.vampire,
              combo: isSkeleton ? 40 : baseStats.combo,
              crit: isSkeleton ? 40 : baseStats.crit,
              critDamage: isSkeleton ? 150 : baseStats.critDamage,
              armor: baseStats.armor,
              firstStrikeReduction: 0,
              tempAttackBonus: 0,
              dodgeBonus: 0,
              critBonus: 0,
              critDamageBonus: 0,
              comboBonus: 0,
              attackPercentMod: 1,
          };
          // 应用自定义修改
          if (config.custom) {
              config.custom(enemy);
          }
      }

      // ===== 设置战斗 =====
      state.combat = { enemy, turn: 1 };
      state.combat.playerMaxHpSnapshot = state.player.maxHp;
      state.combat.environment = state.environment
          ? rebuildEnvironmentFromTemplate(state.environment, state.floor)
          : null;

      state.player.attackPercentMod = 1;
      enemy.attackPercentMod = 1;

      const env = state.combat.environment;
      if (env && typeof env.onCombatStart === 'function') {
          env.onCombatStart(state.player, enemy);
      }

      state.mode = 'combat';
      state.heroSkillBonus = 0;
      state.heroPendingHeal = 0;
      state.isFirstAttack = true;
      state.comboCount = 0;
      state.executeCount = 0;
      state.dodgeCount = 0;
      state.critCount = 0;

      if (state.hero?.skill?.onCombatStart) {
          state.hero.skill.onCombatStart();
      }

      // 命运轮盘效果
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

      // 恢复层数
      state.floor = originalFloor;

      const shadowKingMsg = isShadowKingTriggered ? ' (已触发进场效果)' : '';
      devLog(`✅ 已生成 ${name} (第 ${targetFloor} 层)${shadowKingMsg}`, 'command');
      render();
  });
  
  // add <遗物名> - 添加遗物
  registerDevCommand('add', '添加遗物: add <遗物名>（2D 与 relic 同一条实现）', (args) => {
    const name = args.join(' ').trim();
    if (!name) {
      devLog('❌ 请指定遗物名称', 'error');
      return;
    }
    // name 允许逗号分隔多件（与 relic 命令一致）
    const names = name.split(/[，,;；|]/).map(x => x.trim()).filter(Boolean);

    // ===== 2D 实时战斗（P1-3）=====
    // 原来 add 用的是**旧遗物池**（getRelicOptions），只往 state.relics 里塞一条并调
    // relic.apply() —— 2D 里遗物效果由引擎按 id 折算，于是"同一个东西两个命令，
    // relic 真、add 假"。这里直接和 relic 命令合并成同一条实现。
    const c = runtimeCheatApi();
    if (inRealtimeBattle() && c && typeof c.addRelic === 'function') {
      let ok = 0;
      names.forEach(n => { if (c.addRelic(n)) ok += 1; });
      if (ok) {
        devLog(`✅ 添加遗物 ${ok}/${names.length} 件（引擎已生效）`, 'command');
        render();
        renderRelics();
      } else {
        devLog(`❌ 未找到遗物: "${name}"（检查名称是否正确，或该遗物已拥有）`, 'error');
      }
      return;
    }

    // ===== 回合制界面：沿用旧池 =====
    const relics = getRelicOptions();
    let ok = 0;
    names.forEach(n => {
      const matched = relics.find(r => r.label.includes(n));
      if (matched) {
        state.relics.push(matched);
        matched.apply();
        ok += 1;
      }
    });
    if (ok) {
      devLog(`✅ 添加遗物 ${ok}/${names.length} 件`, 'command');
      render();
      renderRelics();
    } else {
      devLog(`❌ 未找到遗物: "${name}"`, 'error');
    }
  });
  
  // clear - 清空日志
  registerDevCommand('clear', '清空开发者日志', () => {
    DEV_MODE.log = [];
    renderDevLog();
    devLog('✅ 日志已清空', 'command');
  });
  
  // state - 打印状态
  registerDevCommand('state', '打印完整游戏状态', () => {
    const stateStr = JSON.stringify(state, (key, value) => {
      if (typeof value === 'function') return '[Function]';
      return value;
    }, 2);
    devLog('📊 当前游戏状态:', 'state');
    console.log('📊 游戏状态:', state);
    // 截断显示，避免日志过多
    const shortState = stateStr.length > 5000 ? stateStr.slice(0, 5000) + '... (截断)' : stateStr;
    devLog(shortState, 'state');
  });
  
  // debug <on|off> - 切换调试日志
  registerDevCommand('debug', '切换调试日志: debug <on|off>', (args) => {
    const mode = args[0];
    if (mode === 'on') {
      DEV_MODE.debugLogs = true;
      devLog('✅ 调试日志已开启 - 现在会显示所有 info 级别日志', 'command');
    } else if (mode === 'off') {
      DEV_MODE.debugLogs = false;
      devLog('✅ 调试日志已关闭 - 只显示命令和错误信息', 'command');
    } else {
      DEV_MODE.debugLogs = !DEV_MODE.debugLogs;
      devLog(`✅ 调试日志已${DEV_MODE.debugLogs ? '开启' : '关闭'}`, 'command');
    }
    renderDevLog();
  });
  
  // speed <倍数> - 动画加速
  registerDevCommand('speed', '动画加速（仅回合制）: speed <倍数> (0.5-5)', (args) => {
    const speed = parseFloat(args[0]);
    if (isNaN(speed) || speed < 0.5 || speed > 5) {
      devLog('❌ 请输入有效倍数 (0.5-5)', 'error');
      return;
    }
    // P1-7：这条命令改的是 DOM 里飘字 / 横幅 / 徽章的动画时长，2D 里这些元素一个都没有
    //（实测 0 个），所以原来那句"✅ 已设为 3x"是无法验证的假成功。实时战斗的节拍
    // 由引擎自己的脉冲曲线控制，没有开放时间缩放。
    if (inRealtimeBattle()) {
      devLog('⚠️ 实时战斗的节拍由引擎自己控制（脉冲曲线），动画加速只对回合制界面生效。', 'warn');
      return;
    }
    DEV_MODE.speedMultiplier = speed;
    // 修改 CSS 动画速度
    document.querySelectorAll('.damage-float, .floor-banner, .relic-badge').forEach(el => {
      el.style.animationDuration = `${0.9 / speed}s`;
    });
    devLog(`✅ 动画速度已设为 ${speed}x`, 'command');
  });
  
  // kill - 秒杀当前敌人
  registerDevCommand('kill', '秒杀当前敌人（仅回合制）', () => {
      // P1-2：2D 的敌人活在引擎里，没有 state.combat；原来这里只会说"没有进行中的战斗"，
      // 而 spawn 之后又能"秒杀"一个只存在于数据里的幽灵敌人 —— 现在直接说清楚。
      if (inRealtimeBattle()) {
          devLog('❌ kill 只对回合制有效：实时战斗里没有 state.combat。引擎暂未开放"秒杀 / 刷怪"的调试接口。', 'error');
          return;
      }
      if (!state.combat || !state.combat.enemy) {
          devLog('❌ 没有进行中的战斗', 'error');
          return;
      }
      state.combat.enemy.hp = 0;
      devLog('💀 已秒杀敌人', 'command');
      if (state.combat.enemy.hp <= 0) {
          const enemy = state.combat.enemy;
          let goldGain = Math.max(1, Math.round((8 + state.floor) * (difficultyModifiers[state.difficulty]?.goldReward || 1)));
          if (state.hasDoubleGold) goldGain = Math.round(goldGain * 1.5);
          state.player.gold += goldGain;
          let xpGain = Math.max(1, Math.round((5 + state.floor) * (state.hasExpBoost ? 1.5 : 1)));
          state.player.xp = (state.player.xp || 0) + xpGain;
          if (state.hero?.skill?.onVictory) state.hero.skill.onVictory();
          clearTempCombatBonuses();   // ← 出口清理（开发者秒杀）
          if (state.currentRoom.type === 'boss') {
              state.endOptions = getEndOptions();
              state.rewardOptions = buildRewardOptions();
              state.mode = 'bossVictory';
          } else {
              state.mode = 'reward';
              state.rewardOptions = buildRewardOptions();
          }
          render();
      }
  });

  
  // heal - 满血
  registerDevCommand('heal', '恢复满血', () => {
    state.player.hp = state.player.maxHp;
    // P0-3：2D 里血条读的是引擎里的英雄对象，只写内核 → 日志成功、画面不动。
    pushRuntimeStats();
    devLog(`✅ 已恢复满血`, 'command');
    render();
    saveGame();
  });
  
  // god - 无敌模式
  registerDevCommand('god', '切换无敌模式', () => {
    // ===== 2D 实时战斗：委托引擎的真无敌（P0-3）=====
    // 原来的做法是把内核写成 9999/999 —— 而内核是**存档来源**，一旦保存，
    // 下次读档会把 9999 灌进引擎。引擎本来就有真正的无敌开关（god2d 用的同一个），
    // 所以 2D 下这里只切那个开关，一个数值都不改。
    const engine = window.战斗2D;
    if (inRealtimeBattle() && engine && typeof engine.setGodMode === 'function') {
      const on = !(typeof engine.isGodMode === 'function' && engine.isGodMode());
      engine.setGodMode(on);
      DEV_MODE.godMode = on;    // 老标记跟着走，免得监控面板 / 别处读到不一致的值
      devLog(`✅ 实时战斗无敌已${on ? '开启' : '关闭'}（与 god2d 同一条路，不改数值）`, 'command');
      const box = document.getElementById('cheatRtGod');
      if (box) box.checked = on;
      return;
    }

    // ===== 回合制界面（回退路径）=====
    // 没有 2D 引擎时只能靠数值兜底 —— 这也是老行为，保留但不再假装"2D 也有效"。
    DEV_MODE.godMode = !DEV_MODE.godMode;
    devLog(`✅ 无敌模式已${DEV_MODE.godMode ? '开启' : '关闭'}（回合制数值兜底）`, 'command');
    if (DEV_MODE.godMode) {
      state.player.maxHp = 9999;
      state.player.hp = 9999;
      state.player.attack = 999;
      render();
    } else {
      // 恢复正常数值（需要重新计算）
      if (state.hero) {
        state.player.maxHp = state.hero.stats.hp;
        state.player.hp = state.hero.stats.hp;
        state.player.attack = state.hero.stats.attack;
      } else {
        state.player.maxHp = 24;
        state.player.hp = 24;
        state.player.attack = 5;
      }
      render();
    }
  });
  
  // snapshot - 保存快照
  registerDevCommand('snapshot', '保存当前状态快照', () => {
    const snapshot = {
      id: Date.now(),
      time: new Date().toLocaleTimeString(),
      state: JSON.parse(JSON.stringify(state, (key, value) => {
        if (typeof value === 'function') return undefined;
        return value;
      }))
    };
    DEV_MODE.snapshots.push(snapshot);
    if (DEV_MODE.snapshots.length > DEV_MODE.maxSnapshots) {
      DEV_MODE.snapshots.shift();
    }
    devLog(`📸 已保存快照 #${DEV_MODE.snapshots.length} (${snapshot.time})`, 'command');
    renderDevSnapshots();
  });
  
  // rollback - 回滚到最新快照
  registerDevCommand('rollback', '回滚到最新快照', () => {
    if (DEV_MODE.snapshots.length === 0) {
      devLog('❌ 没有可用的快照', 'error');
      return;
    }
    const snapshot = DEV_MODE.snapshots[DEV_MODE.snapshots.length - 1];
    Object.assign(state, snapshot.state);
    // 快照是 JSON 深拷贝，函数在里面同样会丢
    restoreHeroSkillBinding(state.hero);
    restoreHeroSkillBinding(state.trial && state.trial.hero);
    // P1-4：回滚只覆盖了内核，2D 的战场数值活在引擎里 —— 不补下发的话
    // "已回滚到快照 #1"而画面里血 / 攻 / 遗物 / 诅咒全是回滚前那份。
    pushRuntimeAll();
    devLog(`⏪ 已回滚到快照 #${DEV_MODE.snapshots.length} (${snapshot.time})`, 'command');
    render();
    renderRelics();
  });
  
  // event <关键词> [auto] 命令
  registerDevCommand('event', '触发指定事件或房间（仅回合制）: event <关键词> [auto] (支持: 事件名, rest, treasure, shop)', (args) => {
    const keyword = args[0];
    const auto = args[1] === 'auto';
    // P1-6：2D 的休整 / 商店 / 宝箱由引擎自己的房间目标处理，回合制的 resolveEvent() 在那边
    // 完全没入口 —— 原来会打一句"✅ 已触发 rest 房间"而房间纹丝不动。明确说不支持。
    if (inRealtimeBattle()) {
      devLog('❌ event 只对回合制有效：实时战斗的房间类型由楼层规划决定。换房请用 room <序号>，换层用 floor <层数>。', 'error');
      return;
    }
    if (!keyword) {
      devLog('❌ 请输入事件关键词或房间类型 (rest, treasure, shop)', 'error');
      return;
    }

    // 先检查是否为特殊房间类型
    const roomTypes = ['rest', 'treasure', 'shop'];
    if (roomTypes.includes(keyword)) {
      if (!state.currentRoom) {
        devLog('❌ 当前没有房间，无法触发', 'error');
        return;
      }
      // 修改当前房间类型
      state.currentRoom.type = keyword;
      // 重置模式为 event，以便 resolveEvent 处理
      state.mode = 'event';
      resolveEvent();
      render();
      devLog(`✅ 已触发 ${keyword} 房间`, 'command');
      return;
    }

    // 否则按原有逻辑匹配事件
    const matched = ALL_EVENT_OPTIONS.find(e => e.label.includes(keyword));
    if (!matched) {
      devLog(`❌ 未找到匹配的事件: "${keyword}"`, 'error');
      return;
    }
    if (auto) {
      devLog(`自动执行事件: ${matched.label}`, 'command');
      matched.apply();
      if (state.mode === 'event') {
        advanceRoom();
      }
      render();
    } else {
      state.eventOptions = [matched];
      state.mode = 'eventChoice';
      render();
      devLog(`✅ 已触发事件: ${matched.label}，点击按钮执行`, 'command');
    }
  });
  
  // battle <生命> <攻击> ...- 设置敌人属性
  registerDevCommand('battle', '设置敌人属性（仅回合制）: battle <生命> <攻击> <荆棘> <闪避> <吸血> <连击> <暴击率> <暴击伤害> [减伤]', (args) => {
    // P1-2：改的是 state.combat.enemy（回合制战斗对象）。2D 的敌人活在引擎里，
    // 原来那句"❌ 没有进行中的战斗"会让人以为是自己没进战斗，其实是命令不适用。
    if (inRealtimeBattle()) {
      devLog('❌ battle 只对回合制有效：实时战斗的敌人属性由引擎按难度 / 层数下发。查当前数值请用 rtdebug。', 'error');
      return;
    }
    if (!state.combat || !state.combat.enemy) {
      devLog('❌ 没有进行中的战斗', 'error');
      return;
    }
    const enemy = state.combat.enemy;
    const hp = parseInt(args[0]);
    const atk = parseInt(args[1]);
    const thorn = parseInt(args[2]);
    const dodge = parseInt(args[3]);
    const vampire = parseInt(args[4]);
    const combo = parseInt(args[5]);
    const crit = parseInt(args[6]);
    const critDamage = parseInt(args[7]);
    const armor = parseInt(args[8]);
    
    if (!isNaN(hp) && hp > 0) {
      enemy.hp = hp;
      enemy.maxHp = hp;
    }
    if (!isNaN(atk) && atk >= 0) {
      enemy.attack = atk;
    }
    if (!isNaN(thorn) && thorn >= 0) {
      enemy.thorn = Math.min(thorn, 5);
    }
    if (!isNaN(dodge) && dodge >= 0) {
      enemy.dodge = Math.min(dodge, 30);
    }
    if (!isNaN(vampire) && vampire >= 0) {
      enemy.vampire = Math.min(vampire, 3);
    }
    if (!isNaN(combo) && combo >= 0) {
      enemy.combo = Math.min(combo, 25);
    }
    if (!isNaN(crit) && crit >= 0) {
      enemy.crit = Math.min(crit, 30);
    }
    if (!isNaN(critDamage) && critDamage >= 100) {
      enemy.critDamage = Math.min(critDamage, 300);
    }
    if (!isNaN(armor) && armor >= 0) {
      enemy.armor = Math.min(armor, 99);
    }

    devLog(`✅ 敌人属性已设置: HP ${enemy.hp}, 攻击 ${enemy.attack}, 荆棘 ${enemy.thorn}, 闪避 ${enemy.dodge}%, 吸血 ${enemy.vampire}, 连击 ${enemy.combo}%, 暴击 ${enemy.crit}%, 暴击伤害 ${enemy.critDamage}%, 减伤 ${enemy.armor}%`, 'command');
    render();
  });
  
  // monitor - 切换监控面板
  registerDevCommand('monitor', '切换监控面板', () => {
    toggleDevMonitor();
  });
  
  // console - 切换控制台
  registerDevCommand('console', '切换控制台', () => {
    toggleDevConsole();
  });
  
  // toolbar - 切换工具栏
  registerDevCommand('toolbar', '切换快速工具栏', () => {
    toggleDevToolbar();
  });
  
  // trial - 试炼相关命令
  // 试炼相关的开发者命令已随试炼关停一并移除（P5）。
  // 想看老版的战斗调试：切到 老版3.1.2/ 用那边的开发者模式。
  /* ===== 实时战斗（2D）专用命令（P4）=====
   * 全部委托给 window.经典2D.cheat —— 与作弊面板同一套实现，
   * 保证「面板上能改的」与「命令里能改的」永远一致。 */
  registerDevCommand('room', '跳到本层指定房间: room <序号，从 0 起>', (args) => {
    const c = window.经典2D && window.经典2D.cheat;
    if (!c) return devLog('实时战斗未启动（当前是回合制界面）');
    const i = Number(args[0]);
    if (!isFinite(i)) return devLog('用法: room <序号>');
    c.gotoRoom(i);
    devLog(`已跳到本层第 ${i} 间`);
  });

  registerDevCommand('floor', '跳到指定层: floor <层数>', (args) => {
    const c = window.经典2D && window.经典2D.cheat;
    if (!c) return devLog('实时战斗未启动（当前是回合制界面）');
    const n = Number(args[0]);
    if (!isFinite(n) || n < 1) return devLog('用法: floor <层数>');
    c.gotoFloor(n);
    devLog(`已跳到第 ${n} 层`);
  });

  registerDevCommand('relic', '添加遗物: relic <id|中文名>', (args) => {
    const c = window.经典2D && window.经典2D.cheat;
    if (!c) return devLog('实时战斗未启动（当前是回合制界面）');
    if (!args.length) return devLog('用法: relic <id|中文名>，多个用逗号分隔');
    // 命令行按空格切参数，所以「relic A,B」到这里是一整段 —— 再按逗号拆一次
    const names = args.join(' ').split(/[，,;；|]/).map(x => x.trim()).filter(Boolean);
    let ok = 0;
    names.forEach(n => { if (c.addRelic(n)) ok += 1; });
    devLog(`已获得 ${ok}/${names.length} 件遗物` + (ok ? '' : '（检查名称是否正确）'));
  });

  registerDevCommand('curse', '诅咒: curse <名称...> | curse clear', (args) => {
    const c = window.经典2D && window.经典2D.cheat;
    if (!c) return devLog('实时战斗未启动（当前是回合制界面）');
    if (!args.length) return devLog('用法: curse <名称...> 或 curse clear');
    if (args[0] === 'clear') { c.clearCurses(); return devLog('已清除所有诅咒'); }
    const names = args.join(' ').split(/[，,;；|]/).map(x => x.trim()).filter(Boolean);
    let ok = 0;
    names.forEach(n => { if (c.addCurse(n)) ok += 1; });
    devLog(`已施加 ${ok}/${names.length} 条诅咒（表外名字会被忽略）`);
  });

  registerDevCommand('rtdebug', '打印实时战斗引擎状态（含机制常量与遗物系数）', () => {
    const e = window.战斗2D;
    if (!e) return devLog('2D 引擎未加载');
    const d = e.debug();
    devLog(`2D: ready=${d.ready} running=${d.running} floor=${d.floor} room=${d.room ? d.room.type : '-'} `
      + `hp=${d.hero ? d.hero.hp : '-'} 敌=${d.enemiesAlive}/${d.enemiesTotal} 面板=${d.choiceOpen ? d.choiceKind : '-'}`);
    if (d.mech) devLog('mech: ' + JSON.stringify(d.mech));
    if (d.relicFx) devLog('遗物系数: ' + JSON.stringify(d.relicFx));
    if (d.pulse) devLog('脉冲: 间隔 ' + d.pulse.interval + 'ms · 剩余 ' + d.pulse.leftMs + 'ms');
    console.log('[DevMode.rtdebug]', d);
  });

  registerDevCommand('god2d', '实时战斗无敌: god2d [on|off]', (args) => {
    const e = window.战斗2D;
    if (!e || typeof e.setGodMode !== 'function') return devLog('2D 引擎未加载');
    const want = args[0] === 'off' ? false : (args[0] === 'on' ? true : !e.isGodMode());
    e.setGodMode(want);
    devLog('实时战斗无敌：' + (want ? '开' : '关'));
  });

  registerDevCommand('ending', '直接触发结局面板（不看楼层上限）', () => {
    const h = window.经典2D;
    if (!h || typeof h.checkEnding !== 'function') return devLog('❌ 宿主未加载（实时战斗未启动）', 'error');
    if (h.checkEnding()) return devLog('✅ 已打开结局面板', 'command');
    // P2-2：没达标时原来一行提示都没有（提示是 info 级被过滤）。现在说清缺什么、怎么补。
    const limit = (typeof h.getFloorLimit === 'function') ? h.getFloorLimit() : null;
    const cur = state.floor || 1;
    devLog(`⚠️ 当前条件不满足：结局面板需要打到第 ${limit != null ? limit : '?'} 层（现在第 ${cur} 层）。`
      + (limit != null && cur < limit ? `可先 floor ${limit} 再试。` : ''), 'warn');
  });

  registerDevCommand('relics', '列出本局已有遗物与诅咒', () => {
    const c = window.经典2D && window.经典2D.cheat;
    if (!c) return devLog('实时战斗未启动（当前是回合制界面）');
    const s0 = c.snapshot();
    devLog('遗物：' + (s0.relics.length ? s0.relics.join('、') : '（无）'));
    devLog('诅咒：' + (s0.curses.length ? s0.curses.join('、') : '（无）'));
  });

  registerDevCommand('open', '打开指定页面: open <路径> (支持: 测试面板, 音频测试)', (args) => {
    const target = args[0];
    if (!target) {
      devLog('❌ 请指定要打开的页面: open 测试面板 | open 音频测试', 'error');
      return;
    }
    // 页面路径映射（测试/ 表示 测试文件夹下）
    const pageMap = {
      '测试面板': '测试/测试面板.html',
      '音频测试': '测试/音频测试.html',
      // 兼容旧指令
      '测试': '测试/测试面板.html',
      'test': '测试/测试面板.html'
    };
    if (pageMap[target]) {
      window.open(pageMap[target], '_blank');
      devLog(`✅ 已打开${target}`, 'command');
    } else {
      devLog(`❌ 未知页面: "${target}"，当前仅支持: 测试面板, 音频测试`, 'error');
    }
  });
  // 1 - 重复上一条指令
  registerDevCommand('1', '重复上一条指令: 1 [次数] (默认1次)', (args) => {
    let repeatCount = 1;
    if (args.length > 0) {
      const parsed = parseInt(args[0]);
      if (!isNaN(parsed) && parsed > 0) {
        repeatCount = parsed;
      } else {
        devLog(`❌ 无效的重复次数: "${args[0]}"，使用默认值1`, 'error');
      }
    }
    // 限制最大重复次数为100，防止意外死循环
    if (repeatCount > 100) {
      devLog(`⚠️ 重复次数超过上限100，已自动调整为100`, 'warn');
      repeatCount = 100;
    }

    if (!DEV_MODE.lastCommand || DEV_MODE.lastCommand.trim() === '') {
      devLog('输入 "help" 查看帮助', 'info');
      return;
    }

    const lastInput = DEV_MODE.lastCommand;
    const parts = lastInput.trim().split(/\s+/);
    const cmdName = parts[0].toLowerCase();
    const cmdArgs = parts.slice(1);
    const cmd = DEV_MODE.commands[cmdName];

    if (!cmd) {
      devLog(`❌ 上一条指令 "${cmdName}" 已失效`, 'error');
      return;
    }

    let successCount = 0;
    for (let i = 0; i < repeatCount; i++) {
      try {
        cmd.fn(cmdArgs);
        successCount++;
      } catch (e) {
        devLog(`❌ 第 ${i+1} 次执行失败: ${e.message}`, 'error');
        console.error('命令执行错误:', e);
        break;
      }
    }

    if (successCount > 0 && successCount !== repeatCount) {
      devLog(`⚠️ 执行了 ${successCount}/${repeatCount} 次后停止`, 'warn');
    } else if (successCount > 1) {
      // 仅在成功执行多次时输出汇总信息，避免刷屏
      devLog(`✅ 已重复执行 ${successCount} 次`, 'command');
    }
  });
}

function registerDevCommand(name, description, fn, usage = '') {
  DEV_MODE.commands[name] = { description, fn, usage };
}

function executeDevCommand(input) {
  if (!input || input.trim() === '') return;
  
  const parts = input.trim().split(/\s+/);
  const cmdName = parts[0].toLowerCase();
  const args = parts.slice(1);
  
  devLog(`❯ ${input}`, 'command');
  
  const cmd = DEV_MODE.commands[cmdName];
  if (cmd) {
    try {
      cmd.fn(args);
      // 记录上一条指令（排除自身）
      if (cmdName !== '1') {
        DEV_MODE.lastCommand = input;
      }
    } catch (e) {
      devLog(`❌ 命令执行错误: ${e.message}`, 'error');
      console.error('命令执行错误:', e);
    }
  } else {
    devLog(`❌ 未知命令: "${cmdName}" (输入 help 查看帮助)`, 'error');
  }
}

function installDevKeyHandler() {
  if (window._devKeyBound) return;
  window._devKeyBound = true;
  document.addEventListener('keydown', devKeyHandler);
}

function devKeyHandler(e) {
  // Ctrl+Shift+D 切换开发者模式（常驻，见 installDevKeyHandler）
  if (e.ctrlKey && e.shiftKey && (e.key === 'd' || e.key === 'D')) {
    e.preventDefault();
    // 从侧边栏触发切换（没有按钮时兜底直接切）
    const btn = document.getElementById('devModeButton');
    if (btn) btn.click();
    else toggleDevMode();
    return;
  }

  // 其余快捷键只在开发者模式启用时生效：
  // 控制台 / 监控面板的元素在关闭时已被移除，此时按快捷键只会制造空转。
  if (!DEV_MODE.enabled) return;
  
  // Ctrl+Shift+C 切换控制台
  if (e.ctrlKey && e.shiftKey && (e.key === 'c' || e.key === 'C')) {
    e.preventDefault();
    toggleDevConsole();
    return;
  }
  
  // Ctrl+Shift+M 切换监控
  if (e.ctrlKey && e.shiftKey && (e.key === 'm' || e.key === 'M')) {
    e.preventDefault();
    toggleDevMonitor();
    return;
  }
  
  // 控制台打开时，ESC 关闭
  if (e.key === 'Escape' && DEV_MODE.consoleOpen) {
    toggleDevConsole(false);
    return;
  }
}

function startDevMonitor() {
  if (!DEV_MODE.monitorOpen) return;
  
  // 更新监控数据
  updateDevMonitor();
  
  // 每 500ms 更新一次
  if (window._devMonitorInterval) {
    clearInterval(window._devMonitorInterval);
  }
  window._devMonitorInterval = setInterval(updateDevMonitor, 500);
}

function updateDevMonitor() {
  const p = state.player;
  const enemy = state.combat?.enemy;
  
  const elements = {
    'devFps': '--',
    'devMemory': '--',
    'devPlayerHp': p ? `${p.hp}/${p.maxHp}` : '--',
    'devPlayerAtk': p ? p.attack : '--',
    'devEnemyHp': enemy ? `${enemy.hp}/${enemy.maxHp}` : '--',
    'devFloor': state.floor || '--',
    'devRelicCount': state.relics?.length || 0,
    'devBonusCount': state.bonuses?.length || 0,
    'devRenderTime': '--'
  };
  
  // FPS 计算
  if (window._devFrameCount === undefined) {
    window._devFrameCount = 0;
    window._devFrameTime = performance.now();
  }
  window._devFrameCount++;
  const now = performance.now();
  if (now - window._devFrameTime > 1000) {
    elements.devFps = window._devFrameCount;
    window._devFrameCount = 0;
    window._devFrameTime = now;
  }
  
  // 内存估算（粗略）
  try {
    if (performance.memory) {
      const memMB = (performance.memory.usedJSHeapSize / 1024 / 1024).toFixed(1);
      elements.devMemory = `${memMB}MB`;
    } else {
      elements.devMemory = 'N/A';
    }
  } catch (e) {
    elements.devMemory = 'N/A';
  }
  
  // 渲染耗时
  if (DEV_MODE.renderTimes.length > 0) {
    const avg = DEV_MODE.renderTimes.reduce((a, b) => a + b, 0) / DEV_MODE.renderTimes.length;
    elements.devRenderTime = `${avg.toFixed(1)}ms`;
  }
  
  // 更新 DOM
  Object.keys(elements).forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      const value = elements[id];
      el.textContent = String(value);
      
      // 特殊样式
      if (id === 'devPlayerHp' && p) {
        const ratio = p.hp / p.maxHp;
        el.className = 'dev-monitor-value ' + (ratio > 0.5 ? 'good' : ratio > 0.2 ? 'warn' : 'bad');
      }
      if (id === 'devEnemyHp' && enemy) {
        const ratio = enemy.hp / enemy.maxHp;
        el.className = 'dev-monitor-value ' + (ratio > 0.5 ? 'good' : ratio > 0.2 ? 'warn' : 'bad');
      }
    }
  });
}

function renderDevSnapshots() {
  const list = document.getElementById('devSnapshotList');
  if (!list) return;
  
  if (DEV_MODE.snapshots.length === 0) {
    list.innerHTML = '<div style="color:var(--dev-muted);font-size:0.65rem;text-align:center;padding:4px 0;">暂无快照</div>';
    return;
  }
  
  list.innerHTML = DEV_MODE.snapshots.map((s, i) => `
    <div class="dev-snapshot-item">
      <span class="snapshot-time">#${i+1} ${s.time}</span>
      <span class="snapshot-actions">
        <button onclick="restoreDevSnapshot(${i})">↺</button>
        <button onclick="deleteDevSnapshot(${i})" style="color:var(--dev-danger);">✕</button>
      </span>
    </div>
  `).join('');
}

function restoreDevSnapshot(index) {
  const snapshot = DEV_MODE.snapshots[index];
  if (!snapshot) return;
  Object.assign(state, snapshot.state);
  // 快照是 JSON 深拷贝，函数在里面同样会丢
  restoreHeroSkillBinding(state.hero);
  restoreHeroSkillBinding(state.trial && state.trial.hero);
  // 与 rollback 命令同一条理：回滚只覆盖内核，2D 的战场要补一次下发（P1-4）
  pushRuntimeAll();
  devLog(`⏪ 已回滚到快照 #${index+1} (${snapshot.time})`, 'command');
  render();
  renderRelics();
}

function deleteDevSnapshot(index) {
  DEV_MODE.snapshots.splice(index, 1);
  renderDevSnapshots();
  devLog(`🗑️ 已删除快照 #${index+1}`, 'command');
}

function showDevToast(message) {
  const oldToast = document.querySelector('.dev-toast');
  if (oldToast) oldToast.remove();
  
  const toast = document.createElement('div');
  toast.className = 'dev-toast';
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed;
    top: 60px;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(15, 22, 44, 0.95);
    color: var(--dev-primary);
    padding: 10px 24px;
    border-radius: 10px;
    border: 1px solid var(--dev-border);
    box-shadow: 0 8px 40px rgba(0,0,0,0.5);
    z-index: 999999;
    font-size: 0.9rem;
    animation: devToastIn 0.3s ease;
    backdrop-filter: blur(8px);
    font-family: "Microsoft YaHei", sans-serif;
    max-width: 90vw;
  `;
  
  const style = document.createElement('style');
  style.textContent = `
    @keyframes devToastIn {
      from { opacity: 0; transform: translateX(-50%) translateY(-20px) scale(0.95); }
      to { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
    }
    @keyframes devToastOut {
      from { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
      to { opacity: 0; transform: translateX(-50%) translateY(-20px) scale(0.95); }
    }
  `;
  document.head.appendChild(style);
  
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.style.animation = 'devToastOut 0.3s ease forwards';
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

function addDevModeButton() {
  const sidebarBody = document.querySelector('.sidebar-body');
  if (!sidebarBody) return;
  
  // 检查是否已存在
  if (document.getElementById('devModeButton')) return;
  
  // 开发者模式切换按钮
  const btn = document.createElement('button');
  btn.id = 'devModeButton';
  btn.className = 'dev-toggle-btn';
  btn.textContent = DEV_MODE.enabled ? '🛠 开发者模式 (开)' : '🛠 开发者模式';
  btn.addEventListener('click', () => {
    toggleDevMode();
  });
  
  // 控制台快捷按钮（仅在开发者模式启用时显示）
  const consoleBtn = document.createElement('button');
  consoleBtn.id = 'devConsoleBtn';
  consoleBtn.className = 'dev-toggle-btn';
  consoleBtn.textContent = '💻 打开控制台';
  consoleBtn.style.display = DEV_MODE.enabled ? 'block' : 'none';
  consoleBtn.addEventListener('click', () => {
    if (!DEV_MODE.enabled) {
      showDevToast('⚠️ 请先启用开发者模式');
      return;
    }
    
    if (window.sidebar && typeof window.sidebar.close === 'function') {
      window.sidebar.close();
    }
    toggleDevConsole();
  });
  
  // ===== 监控面板按钮（新增） =====
  const monitorBtn = document.createElement('button');
  monitorBtn.id = 'devMonitorBtn';
  monitorBtn.className = 'dev-toggle-btn';
  monitorBtn.textContent = '📊 监控面板';
  monitorBtn.style.display = DEV_MODE.enabled ? 'block' : 'none';
  monitorBtn.addEventListener('click', () => {
    if (!DEV_MODE.enabled) {
      showDevToast('⚠️ 请先启用开发者模式');
      return;
    }
    
    if (window.sidebar && typeof window.sidebar.close === 'function') {
      window.sidebar.close();
    }
    toggleDevMonitor();
  });
  
  // 插入到作弊按钮之后
  const cheatBtn = sidebarBody.querySelector('#cheatButton');
  if (cheatBtn) {
    cheatBtn.after(btn);
    btn.after(consoleBtn);
    consoleBtn.after(monitorBtn);
  } else {
    sidebarBody.prepend(btn);
    btn.after(consoleBtn);
    consoleBtn.after(monitorBtn);
  }
}

function initDevEasterEgg() {
  let clickCount = 0;
  let timer = null;
  
  const versionEl = document.querySelector('.start-version');
  if (!versionEl) return;
  
  versionEl.addEventListener('click', () => {
    clickCount++;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { clickCount = 0; }, 2000);
    
    if (clickCount >= 5) {
      clickCount = 0;
      if (!DEV_MODE.enabled) {
        toggleDevMode();
        showDevToast('🎉 开发者模式已激活！');
      } else {
        showDevToast('🛠 开发者模式已开启');
      }
    }
  });
}

function initDevRenderMonitor() {
  const origRender = window.render;
  if (!origRender) return;
  
  window.render = function() {
    const start = performance.now();
    origRender.apply(this, arguments);
    const end = performance.now();
    DEV_MODE.renderTimes.push(end - start);
    if (DEV_MODE.renderTimes.length > 120) {
      DEV_MODE.renderTimes.splice(0, 60);
    }
  };
}

window.DevMode = {
  enabled: () => DEV_MODE.enabled,
  toggle: toggleDevMode,
  log: devLog,
  execute: executeDevCommand,
  snapshot: () => executeDevCommand('snapshot'),
  rollback: () => executeDevCommand('rollback'),
  state: () => executeDevCommand('state'),
};

function initDevModeSystem() {
  // 检查是否启用
  if (checkDevMode()) {
    DEV_MODE.enabled = true;
    // 延迟初始化，确保 DOM 已加载
    setTimeout(() => {
      initDevMode();
      showDevToast('🛠 开发者模式已自动启用');
    }, 500);
  }
  
  // 添加侧边栏按钮
  addDevModeButton();
  
  // 开始界面彩蛋
  initDevEasterEgg();
  
  // 监控渲染性能
  initDevRenderMonitor();
  
  // 暴露 toggle 到全局
  window.toggleDevMode = toggleDevMode;
  
  // 渲染快照列表
  renderDevSnapshots();
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    ALL_EVENT_OPTIONS = 全部.ALL_EVENT_OPTIONS;
    MAX_FLOOR = 全部.MAX_FLOOR;
    addLog = 全部.addLog;
    advanceRoom = 全部.advanceRoom;
    buildRewardOptions = 全部.buildRewardOptions;
    clearTempCombatBonuses = 全部.clearTempCombatBonuses;
    difficultyModifiers = 全部.difficultyModifiers;
    enterCurrentRoom = 全部.enterCurrentRoom;
    generateFloorRooms = 全部.generateFloorRooms;
    getEndOptions = 全部.getEndOptions;
    getRelicOptions = 全部.getRelicOptions;
    inRealtimeBattle = 全部.inRealtimeBattle;
    normalizeCustomDifficulty = 全部.normalizeCustomDifficulty;
    pushRuntimeAll = 全部.pushRuntimeAll;
    pushRuntimeStats = 全部.pushRuntimeStats;
    rebuildEnvironmentFromTemplate = 全部.rebuildEnvironmentFromTemplate;
    render = 全部.render;
    renderRelics = 全部.renderRelics;
    resolveEvent = 全部.resolveEvent;
    restoreHeroSkillBinding = 全部.restoreHeroSkillBinding;
    runtimeCheatApi = 全部.runtimeCheatApi;
    saveGame = 全部.saveGame;
    spawnDamageFloat = 全部.spawnDamageFloat;
    startCombat = 全部.startCombat;
    state = 全部.state;
  });

  // ── 对外只暴露这一个对象 ──
  ns.开发者 = {
    DEV_MODE: DEV_MODE,
    checkDevMode: checkDevMode,
    toggleDevMode: toggleDevMode,
    initDevMode: initDevMode,
    destroyDevMode: destroyDevMode,
    createDevUI: createDevUI,
    toggleDevConsole: toggleDevConsole,
    toggleDevMonitor: toggleDevMonitor,
    updateDevToolbar: updateDevToolbar,
    toggleDevToolbar: toggleDevToolbar,
    updateDevButtonState: updateDevButtonState,
    devLog: devLog,
    renderDevLog: renderDevLog,
    registerDevCommands: registerDevCommands,
    registerDevCommand: registerDevCommand,
    executeDevCommand: executeDevCommand,
    installDevKeyHandler: installDevKeyHandler,
    devKeyHandler: devKeyHandler,
    startDevMonitor: startDevMonitor,
    updateDevMonitor: updateDevMonitor,
    renderDevSnapshots: renderDevSnapshots,
    restoreDevSnapshot: restoreDevSnapshot,
    deleteDevSnapshot: deleteDevSnapshot,
    showDevToast: showDevToast,
    addDevModeButton: addDevModeButton,
    initDevEasterEgg: initDevEasterEgg,
    initDevRenderMonitor: initDevRenderMonitor,
    initDevModeSystem: initDevModeSystem
  };
})(window.深渊);
