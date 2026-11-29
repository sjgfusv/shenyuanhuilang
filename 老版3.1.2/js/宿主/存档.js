// 模块：存档   职责：5 槽位读写 / 自动存档 / 导入导出 / 槽位界面 / 外部同步
// 依赖：内核、设置、文字界面     暴露：深渊.存档
// 事件：订阅 楼层推进 — 发布 存档写入 / 读档完成

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var ALL_EVENT_OPTIONS, ENVIRONMENT_EFFECTS, addLog, advanceRoom, bindAllEvents, bindAttributeClickEvents,
      bindCustomDifficultyInputs, buildRewardOptions, closeCheatModal, ensureHostRoomMark, ensureHostRunAlive, generateEnvironmentEffect,
      generateFloorRooms, getBonusChoices, handleAction, heroOptions, initGame, initSidebar,
      initTestPanelCommunication, isSettingEnabled, normalizeCustomDifficulty, notifyHostRunReset, rebindCheatEvents, refs,
      render, renderLog, renderRelics, restoreHeroSkillBinding, showToast, state;
  ns._外部["存档"] = ["ALL_EVENT_OPTIONS","ENVIRONMENT_EFFECTS","addLog","advanceRoom","bindAllEvents","bindAttributeClickEvents","bindCustomDifficultyInputs","buildRewardOptions","closeCheatModal","ensureHostRoomMark","ensureHostRunAlive","generateEnvironmentEffect","generateFloorRooms","getBonusChoices","handleAction","heroOptions","initGame","initSidebar","initTestPanelCommunication","isSettingEnabled","normalizeCustomDifficulty","notifyHostRunReset","rebindCheatEvents","refs","render","renderLog","renderRelics","restoreHeroSkillBinding","showToast","state"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

const SLOT_COUNT = 5;                     // 槽位数量

const SAVE_NS = 'abyss312_';
const PREV_SAVE_NS = 'abyss312_prev_';
const SAVE_KEY_PREFIX = SAVE_NS + 'save_slot_';   // 槽位数据键名前缀
const META_KEY = SAVE_NS + 'save_meta';           // 元数据键名
const ACTIVE_SLOT_KEY = SAVE_NS + 'save_active';  // 当前活跃槽位键名
const LEGACY_SAVE_KEY = 'abyss312_autosave';         // 2.6 之前的单档键（用于迁移）
const NS_MIGRATED_FLAG = SAVE_NS + 'ns_migrated'; // 「已从老版命名空间复制过」标记

const KEEP_LEGACY_SINGLE_SAVE = true;

const DEFAULT_META = {};
for (let i = 1; i <= SLOT_COUNT; i++) {
    DEFAULT_META[`slot_${i}`] = null;
}

function getActiveSlot() {
    try {
        return localStorage.getItem(ACTIVE_SLOT_KEY) || null;
    } catch {
        return null;
    }
}

function setActiveSlot(slotId) {
    if (!slotId) {
        localStorage.removeItem(ACTIVE_SLOT_KEY);
        return;
    }
    localStorage.setItem(ACTIVE_SLOT_KEY, slotId);
}

function getMeta() {
    try {
        const data = localStorage.getItem(META_KEY);
        if (data) {
            const parsed = JSON.parse(data);
            // 确保所有槽位都存在
            for (let i = 1; i <= SLOT_COUNT; i++) {
                const key = `slot_${i}`;
                if (!(key in parsed)) {
                    parsed[key] = null;
                }
            }
            return parsed;
        }
    } catch (e) {
        console.warn('读取元数据失败:', e);
    }
    // 返回默认元数据
    return JSON.parse(JSON.stringify(DEFAULT_META));
}

function setMeta(meta) {
    try {
        localStorage.setItem(META_KEY, JSON.stringify(meta));
        console.log('[存档] 元数据已保存:', meta);
    } catch (e) {
        console.error('[存档] 保存元数据失败:', e);
    }
}

function getSlotData(slotId) {
    try {
        const data = localStorage.getItem(SAVE_KEY_PREFIX + slotId);
        if (data) {
            return JSON.parse(data);
        }
    } catch (e) {
        console.warn(`读取槽位 ${slotId} 失败:`, e);
    }
    return null;
}

function setSlotData(slotId, data) {
    localStorage.setItem(SAVE_KEY_PREFIX + slotId, JSON.stringify(data));
}

function deleteSlot(slotId) {
    localStorage.removeItem(SAVE_KEY_PREFIX + slotId);
    const meta = getMeta();
    if (meta[slotId]) {
        meta[slotId] = null;
        setMeta(meta);
    }
    // 如果当前活跃槽位被删除，清除活跃标记
    if (getActiveSlot() === slotId) {
        setActiveSlot(null);
    }
}

function renameSlot(slotId, newName) {
    const meta = getMeta();
    if (meta[slotId]) {
        meta[slotId].name = newName.trim() || '未命名存档';
        setMeta(meta);
    }
}

function getSlotInfo(slotId) {
    const meta = getMeta();
    const info = meta[slotId];
    if (!info) return null;
    // 尝试从实际存档中读取更详细的数据（用于展示）
    const data = getSlotData(slotId);
    if (data) {
        const heroName = data.hero?.name || '无英雄';
        const floor = data.floor || 1;
        const difficulty = data.difficulty || 'normal';
        const mode = data.trial?.active ? '试炼模式' : '经典模式';
        return {
            ...info,
            hero: heroName,
            floor: floor,
            difficulty: difficulty,
            mode: mode,
            hasData: true
        };
    }
    return {
        ...info,
        hasData: false
    };
}

function migrateOldSave() {
    const oldData = localStorage.getItem(LEGACY_SAVE_KEY);
    if (!oldData) return false;
    try {
        const parsed = JSON.parse(oldData);
        // 检查是否已经迁移过（已有元数据或任意槽位有数据）
        const meta = getMeta();
        let hasAnySlot = false;
        for (let i = 1; i <= SLOT_COUNT; i++) {
            if (meta[`slot_${i}`]) {
                hasAnySlot = true;
                break;
            }
        }
        if (hasAnySlot) {
            // 已经有存档，删除旧存档避免重复迁移
            if (!KEEP_LEGACY_SINGLE_SAVE) localStorage.removeItem(LEGACY_SAVE_KEY);
            return false;
        }
        // 保存到 slot_1
        const slotId = 'slot_1';
        setSlotData(slotId, parsed);
        // 生成元数据
        const heroName = parsed.hero?.name || '冒险者';
        const floor = parsed.floor || 1;
        const difficulty = parsed.difficulty || 'normal';
        const mode = parsed.trial?.active ? '试炼模式' : '经典模式';
        meta[slotId] = {
            name: `${heroName}的存档`,
            hero: heroName,
            floor: floor,
            difficulty: difficulty,
            mode: mode
        };
        setMeta(meta);
        setActiveSlot(slotId);
        // 删除旧存档
        if (!KEEP_LEGACY_SINGLE_SAVE) localStorage.removeItem(LEGACY_SAVE_KEY);
        console.log('✅ 旧存档已迁移到 slot_1');
        return true;
    } catch (e) {
        console.warn('旧存档迁移失败:', e);
        return false;
    }
}

function migrateFromLegacyNamespace() {
    try {
        if (localStorage.getItem(NS_MIGRATED_FLAG)) return 0;
        // 新版已经有槽位数据 → 玩家已经在新版里玩过，不覆盖
        for (let i = 1; i <= SLOT_COUNT; i++) {
            if (localStorage.getItem(SAVE_KEY_PREFIX + `slot_${i}`) !== null) {
                localStorage.setItem(NS_MIGRATED_FLAG, 'skip:already-has-data');
                return 0;
            }
        }
        const keys = [];
        for (let i = 1; i <= SLOT_COUNT; i++) keys.push('save_slot_' + `slot_${i}`);
        keys.push('save_meta', 'save_active');
        let copied = 0;
        for (const suffix of keys) {
            const v = localStorage.getItem(PREV_SAVE_NS + suffix);
            if (v === null) continue;
            localStorage.setItem(SAVE_NS + suffix, v);
            copied++;
        }
        localStorage.setItem(NS_MIGRATED_FLAG, copied > 0 ? `copied:${copied}` : 'empty');
        if (copied > 0) console.log(`✅ 已从老版（2.6）复制 ${copied} 项存档到新版命名空间 ${SAVE_NS}`);
        return copied;
    } catch (e) {
        console.warn('老版存档继承失败（不影响新版新开局）：', e);
        return 0;
    }
}

const NS_INHERITED_KEYS = migrateFromLegacyNamespace();
function getNewestSlotId() {
    let newestSlot = null, newestTime = -1;
    for (let i = 1; i <= SLOT_COUNT; i++) {
        const slotId = `slot_${i}`;
        const data = getSlotData(slotId);
        if (data && (data._savedAt || 0) > newestTime) {
            newestTime = data._savedAt || 0;
            newestSlot = slotId;
        }
    }
    // 兜底：没有槽位带时间戳（全是旧存档），取第一个有数据的
    if (!newestSlot) {
        for (let i = 1; i <= SLOT_COUNT; i++) {
            const slotId = `slot_${i}`;
            if (getSlotData(slotId)) { newestSlot = slotId; break; }
        }
    }
    return newestSlot;
}

function ensureDefaultSlot() {
    console.log('[存档] 执行 ensureDefaultSlot');
    const meta = getMeta();
    let hasAnySlot = false;
    for (let i = 1; i <= SLOT_COUNT; i++) {
        if (meta[`slot_${i}`]) { hasAnySlot = true; break; }
    }
    // ---- 分支A：元数据完好，只需检查活跃标记 ----
    if (hasAnySlot) {
        console.log('[存档] 元数据中存在槽位，检查活跃槽位');
        const activeSlot = getActiveSlot();
        if (!activeSlot) {
            const newest = getNewestSlotId();
            if (newest) {
                setActiveSlot(newest);
                console.log(`[存档] 活跃标记丢失，自动切换到最新槽位 ${newest}`);
            }
        }
        return;
    }
    // ---- 分支B：元数据丢失，从实际槽位数据重建 ----
    let hasData = false;
    for (let i = 1; i <= SLOT_COUNT; i++) {
        const slotId = `slot_${i}`;
        if (localStorage.getItem(SAVE_KEY_PREFIX + slotId) !== null) { hasData = true; break; }
    }
    if (hasData) {
        console.log('[存档] 检测到槽位数据但元数据丢失，正在重建...');
        for (let i = 1; i <= SLOT_COUNT; i++) {
            const slotId = `slot_${i}`;
            const data = getSlotData(slotId);
            if (data) {
                const heroName = data.hero?.name || '冒险者';
                const floor = data.floor || 1;
                const difficulty = data.difficulty || 'normal';
                const mode = data.trial?.active ? '试炼模式' : '经典模式';
                meta[slotId] = { name: `${heroName}的存档`, hero: heroName, floor: floor, difficulty: difficulty, mode: mode };
            }
        }
        setMeta(meta);
        console.log('[存档] 重建后的元数据:', meta);
        const currentActive = getActiveSlot();
        if (currentActive && meta[currentActive]) {
            // 活跃标记仍然指向有效槽位，直接恢复
            setActiveSlot(currentActive);
            console.log(`[存档] 恢复活跃槽位 ${currentActive}`);
        } else {
            const newest = getNewestSlotId();
            if (newest) {
                setActiveSlot(newest);
                console.log(`[存档] 切换到最新槽位 ${newest}`);
            }
        }
        return;
    }
    // ---- 分支C：完全没有任何数据，创建默认槽位 ----
    console.log('[存档] 无任何数据，创建默认槽位 slot_1');
    const slotId = 'slot_1';
    const heroName = state.hero?.name || '冒险者';
    const defaultName = `${heroName}的存档`;
    meta[slotId] = {
        name: defaultName,
        hero: heroName,
        floor: state.floor || 1,
        difficulty: state.difficulty || 'normal',
        mode: state.trial?.active ? '试炼模式' : '经典模式'
    };
    setMeta(meta);
    setActiveSlot(slotId);
    console.log('[存档] 元数据已写入，准备保存游戏');
    saveGame(); // 保存当前状态（saveGame 内部会写入 _savedAt 和 _sessionId）
    console.log('[存档] 默认槽位创建完成');
}

const SAVE_ID = 'abyss312_autosave';

function saveGame() {
    try {
        // 保存前截断日志
        if (state.log && state.log.length > 100) {
            state.log = state.log.slice(-100);
        }
        if (!state.player) {
            console.warn('保存失败: state.player 不存在');
            return;
        }
        // ⚠️ "还没开始的局"绝不写盘
        // ------------------------------------------------------------
        // 判据就是**有没有英雄**：一局的开始以"选定英雄"为准，此前的一切状态
        // （mode 可能是 start / heroSelect / bonusSelect，甚至被宿主标成别的）
        // 都不该落盘。旧版没有这道守卫，于是启动阶段任何一次 saveGame() 都会
        // 凭空写出一份"没有英雄"的空档；下次启动读到它，界面直接空白
        // （实测踩到：清空存档重启后必现）。
        // 规划里给「切换老版」按钮加的同类守卫只保护了那一个入口，saveGame 本身一直没有。
        if (!state.hero) {
            console.log('跳过保存：尚未选定英雄（不产生空存档）');
            return;
        }
        let activeSlot = getActiveSlot();
        if (!activeSlot) {
            // 尝试自动创建默认槽位
            ensureDefaultSlot();
            activeSlot = getActiveSlot();
            if (!activeSlot) {
                console.warn('没有活跃槽位，无法保存');
                return;
            }
        }
        // 写入保存时间与会话标记（必须在 setSlotData 之前，否则存进文件的是旧时间戳）
        state._savedAt = Date.now(); // 本次保存时间：供槽位选择排序与诊断日志使用
        if (window._sessionId) {
            state._sessionId = window._sessionId; // 会话标记：下次载入时若与本页不同，说明存档曾被其他标签页写过
        }
        // 保存到对应槽位
        setSlotData(activeSlot, state);
        // 同时更新元数据中的楼层/难度等信息（保持同步）
        const meta = getMeta();
        if (meta[activeSlot]) {
            const heroName = state.hero?.name || '冒险者';
            const floor = state.floor || 1;
            const difficulty = state.difficulty || 'normal';
            const mode = state.trial?.active ? '试炼模式' : '经典模式';
            meta[activeSlot] = { ...meta[activeSlot], hero: heroName, floor: floor, difficulty: difficulty, mode: mode };
            setMeta(meta);
        }
        console.log(`✅ 游戏已自动保存到 ${activeSlot}`);
    } catch (e) {
        console.warn('自动保存失败:', e);
    }
}

function manualSave() {
    openSaveManager();
}

function openSaveManager() {
    const modal = document.getElementById('saveManagerModal');
    if (!modal) return;

    // 检查元数据是否为空，若为空则强制重建
    const meta = getMeta();
    let hasAny = false;
    for (let i = 1; i <= SLOT_COUNT; i++) {
        if (meta[`slot_${i}`]) {
            hasAny = true;
            break;
        }
    }
    if (!hasAny) {
        console.log('[存档管理] 元数据为空，调用 ensureDefaultSlot 重建');
        ensureDefaultSlot();
    }

    modal.classList.remove('hidden');
    renderSaveManager();
}

function closeSaveManager() {
    const modal = document.getElementById('saveManagerModal');
    if (modal) modal.classList.add('hidden');
}

function renderSaveManager() {
    const container = document.getElementById('saveManagerList');
    if (!container) {
        console.warn('[存档管理] 未找到 saveManagerList');
        return;
    }

    // 移除旧的事件监听
    if (container._saveHandler) {
        container.removeEventListener('click', container._saveHandler);
        container._saveHandler = null;
    }

    const meta = getMeta();
    console.log('[存档管理] 当前元数据:', meta);

    const activeSlot = getActiveSlot();
    let html = '';
    for (let i = 1; i <= SLOT_COUNT; i++) {
        const slotId = `slot_${i}`;
        const info = meta[slotId];
        const isActive = activeSlot === slotId;
        if (info) {
            const displayName = info.name || `槽位 ${i}`;
            const hero = info.hero || '未知';
            const floor = info.floor || 1;
            const difficulty = info.difficulty || 'normal';
            const mode = info.mode || '经典模式';
            const diffLabel = { easy: '简单', normal: '普通', hard: '困难', hell: '地狱' }[difficulty] || difficulty;
            html += `
                <div class="save-slot-card ${isActive ? 'active' : ''}" data-slot="${slotId}">
                    <div class="save-slot-header">
                        <span class="save-slot-name">${displayName}</span>
                        <span class="save-slot-badge">${isActive ? '当前使用' : ''}</span>
                    </div>
                    <div class="save-slot-info">
                        ${hero} · 第${floor}层 · ${diffLabel} · ${mode}
                    </div>
                    <div class="save-slot-actions">
                        <button class="save-action-btn load" data-slot="${slotId}">加载</button>
                        <button class="save-action-btn save" data-slot="${slotId}">覆盖</button>
                        <button class="save-action-btn rename" data-slot="${slotId}">改名</button>
                        <button class="save-action-btn delete" data-slot="${slotId}">删除</button>
                    </div>
                </div>
            `;
        } else {
            html += `
                <div class="save-slot-card empty" data-slot="${slotId}">
                    <div class="save-slot-header">
                        <span class="save-slot-name">槽位 ${i} (空)</span>
                    </div>
                    <div class="save-slot-info" style="color:var(--muted);">暂无存档</div>
                    <div class="save-slot-actions">
                        <button class="save-action-btn create" data-slot="${slotId}">新建</button>
                    </div>
                </div>
            `;
        }
    }
    container.innerHTML = html;

    // 显示当前使用槽位
    const activeDisplay = document.getElementById('saveManagerActive');
    if (activeDisplay) {
        const activeInfo = activeSlot ? meta[activeSlot] : null;
        activeDisplay.textContent = activeInfo ? `当前使用：${activeInfo.name || activeSlot}` : '当前使用：无';
    }

    // ---- 绑定新的事件监听（只绑定一次） ----
    const handler = function(e) {
        const btn = e.target.closest('.save-action-btn');
        if (!btn) return;
        const slotId = btn.dataset.slot;
        if (!slotId) return;
        const action = btn.classList.contains('load') ? 'load' :
                       btn.classList.contains('save') ? 'save' :
                       btn.classList.contains('rename') ? 'rename' :
                       btn.classList.contains('delete') ? 'delete' :
                       btn.classList.contains('create') ? 'create' : null;
        if (!action) return;
        e.stopPropagation();
        handleSaveAction(action, slotId);
    };
    container._saveHandler = handler;
    container.addEventListener('click', handler);
}

function handleSaveAction(action, slotId) {
    switch (action) {
        case 'load':
            // 加载存档
            if (confirm(`确定要加载此存档吗？当前未保存的进度将丢失。`)) {
                const data = getSlotData(slotId);
                if (data) {
                    setActiveSlot(slotId);
                    // 换了存档 = 换了本局 → 先让 2D 宿主停掉旧局，再重开
                    notifyHostRunReset();
                    // 重新加载
                    if (loadGame()) {
                        showToast(`已加载存档 ${slotId}`);
                        closeSaveManager();
                        // 与导入路径同一套顺序：补标记 → render → 补拉
                        ensureHostRoomMark();
                        render();
                        ensureHostRunAlive();
                        renderLog();
                        renderRelics();
                    } else {
                        showToast('加载失败，存档数据损坏');
                    }
                } else {
                    showToast('该存档无数据');
                }
            }
            break;
        case 'save':
            // 覆盖存档
            if (confirm(`确定要覆盖此存档吗？`)) {
                const meta = getMeta();
                if (!meta[slotId]) {
                    // 如果元数据不存在（理论上不会），先创建
                    meta[slotId] = { name: `存档 ${slotId}` };
                }
                // 保存当前游戏状态到该槽位
                setActiveSlot(slotId);
                saveGame();
                // 更新元数据中的信息
                const info = meta[slotId];
                info.hero = state.hero?.name || '冒险者';
                info.floor = state.floor || 1;
                info.difficulty = state.difficulty || 'normal';
                info.mode = state.trial?.active ? '试炼模式' : '经典模式';
                setMeta(meta);
                showToast(`已保存到 ${slotId}`);
                renderSaveManager();
            }
            break;
        case 'rename':
            // 改名
            const meta = getMeta();
            const currentName = meta[slotId]?.name || `槽位 ${slotId}`;
            const newName = prompt(`请输入新的存档名称：`, currentName);
            if (newName !== null && newName.trim() !== '') {
                renameSlot(slotId, newName.trim());
                renderSaveManager();
                showToast('存档已重命名');
            }
            break;
        case 'delete':
            // 删除
            if (confirm(`确定要删除此存档吗？此操作不可恢复！`)) {
                deleteSlot(slotId);
                // 如果删除的是当前活跃槽位，清除状态
                if (getActiveSlot() === slotId) {
                    setActiveSlot(null);
                    // 重置游戏状态（回到初始界面）
                    initGame();
                }
                renderSaveManager();
                showToast(`已删除 ${slotId}`);
            }
            break;
        case 'create':
            // 新建：将当前游戏状态保存到空槽位
            const meta2 = getMeta();
            if (meta2[slotId]) {
                showToast('该槽位已有存档，请使用覆盖');
                return;
            }
            // 确保当前有游戏进度（如果处于初始界面，先创建默认进度）
            if (!state.hero || state.mode === 'heroSelect') {
                showToast('请先开始游戏再新建存档');
                return;
            }
            // 保存到该槽位
            setActiveSlot(slotId);
            // 设置默认名称
            const heroName = state.hero?.name || '冒险者';
            const defaultName = `${heroName}的存档`;
            const meta3 = getMeta();
            meta3[slotId] = {
                name: defaultName,
                hero: heroName,
                floor: state.floor || 1,
                difficulty: state.difficulty || 'normal',
                mode: state.trial?.active ? '试炼模式' : '经典模式'
            };
            setMeta(meta3);
            saveGame();
            showToast(`已创建新存档 ${slotId}`);
            renderSaveManager();
            break;
    }
}

let folderHandle = null;
let externalSaves = [];

async function restoreFolderHandle() {
  try {
    const request = indexedDB.open('AbyssSaveDB', 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('handles')) {
        db.createObjectStore('handles');
      }
    };
    return new Promise((resolve) => {
      request.onsuccess = (e) => {
        const db = e.target.result;
        const tx = db.transaction('handles', 'readonly');
        const store = tx.objectStore('handles');
        const get = store.get('folderHandle');
        get.onsuccess = () => {
          const handle = get.result;
          if (handle) {
            // 验证权限是否仍然有效
            handle.requestPermission({ mode: 'readwrite' }).then((perm) => {
              if (perm === 'granted') {
                folderHandle = handle;
                resolve(true);
              } else {
                resolve(false);
              }
            }).catch(() => resolve(false));
          } else {
            resolve(false);
          }
        };
        get.onerror = () => resolve(false);
      };
      request.onerror = () => resolve(false);
    });
  } catch (e) {
    console.warn('恢复文件夹句柄失败:', e);
    return false;
  }
}

async function saveFolderHandle(handle) {
  try {
    const request = indexedDB.open('AbyssSaveDB', 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('handles')) {
        db.createObjectStore('handles');
      }
    };
    return new Promise((resolve) => {
      request.onsuccess = (e) => {
        const db = e.target.result;
        const tx = db.transaction('handles', 'readwrite');
        const store = tx.objectStore('handles');
        const put = store.put(handle, 'folderHandle');
        put.onsuccess = () => resolve(true);
        put.onerror = () => resolve(false);
      };
      request.onerror = () => resolve(false);
    });
  } catch (e) {
    console.warn('保存文件夹句柄失败:', e);
    return false;
  }
}

async function bindFolder() {
  if (!window.showDirectoryPicker) {
    showToast('当前浏览器或系统不支持文件夹绑定，请使用下载与导入按钮');
    return;
  }
  try {
    const handle = await window.showDirectoryPicker();
    // 请求读写权限
    const perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm === 'granted') {
      folderHandle = handle;
      await saveFolderHandle(handle);
      showToast('文件夹绑定成功');
      refreshExternalSaves();
    } else {
      showToast('权限被拒绝，无法绑定');
    }
  } catch (e) {
    if (e.name !== 'AbortError') {
      console.warn('绑定文件夹失败:', e);
      showToast('绑定取消或失败');
    }
  }
}

async function scanExternalFolder() {
  if (!folderHandle) return [];
  const saves = [];
  try {
    const entries = [];
    for await (const entry of folderHandle.values()) {
      if (entry.kind === 'file' && entry.name.endsWith('.json')) {
        entries.push(entry);
      }
    }
    // 按修改时间排序（降序）
    for (const entry of entries) {
      try {
        const file = await entry.getFile();
        const lastModified = file.lastModified;
        saves.push({ name: entry.name, handle: entry, lastModified });
      } catch (e) {
        console.warn('读取文件信息失败:', entry.name);
      }
    }
    saves.sort((a, b) => b.lastModified - a.lastModified);
    return saves;
  } catch (e) {
    console.warn('扫描文件夹失败:', e);
    return [];
  }
}

async function refreshExternalSaves() {
  const listContainer = document.getElementById('externalSaveList');
  const infoEl = document.getElementById('externalSaveInfo');
  if (!listContainer) return;

  if (!folderHandle) {
    listContainer.innerHTML = '';
    infoEl.textContent = '未绑定文件夹';
    return;
  }

  try {
    const saves = await scanExternalFolder();
    externalSaves = saves;
    if (saves.length === 0) {
      listContainer.innerHTML = '<div style="color:var(--muted);font-size:0.75rem;padding:4px 0;">文件夹内无 JSON 存档</div>';
      infoEl.textContent = `已绑定：${folderHandle.name}（0 个存档）`;
    } else {
      let html = '';
      saves.forEach((item, index) => {
        const date = new Date(item.lastModified).toLocaleString();
        html += `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 6px; background:rgba(255,255,255,0.03); border-radius:6px; font-size:0.75rem;">
            <span style="color:var(--text-secondary);">${item.name} (${date})</span>
            <div style="display:flex; gap:6px;">
              <button class="external-load-btn" data-index="${index}" style="background:rgba(115,240,180,0.15); border:none; color:var(--accent); padding:2px 10px; border-radius:4px; cursor:pointer; font-size:0.7rem;">加载</button>
              <button class="external-delete-btn" data-index="${index}" style="background:rgba(232,104,120,0.15); border:none; color:var(--danger); padding:2px 10px; border-radius:4px; cursor:pointer; font-size:0.7rem;">删除</button>
            </div>
          </div>
        `;
      });
      listContainer.innerHTML = html;
      infoEl.textContent = `已绑定：${folderHandle.name}（${saves.length} 个存档）`;

      // 绑定按钮事件（委托方式，避免多次绑定）
      listContainer.querySelectorAll('.external-load-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const idx = parseInt(btn.dataset.index);
          loadExternalSave(idx);
        });
      });
      listContainer.querySelectorAll('.external-delete-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const idx = parseInt(btn.dataset.index);
          deleteExternalSave(idx);
        });
      });
    }
  } catch (e) {
    console.warn('刷新外部存档失败:', e);
    listContainer.innerHTML = '<div style="color:var(--danger);font-size:0.75rem;">读取失败，请重新绑定</div>';
    infoEl.textContent = '读取失败';
  }
}

async function loadExternalSave(index) {
  if (!folderHandle || index < 0 || index >= externalSaves.length) return;
  const item = externalSaves[index];
  try {
    const file = await item.handle.getFile();
    const text = await file.text();
    const data = JSON.parse(text);
    // 覆盖当前 state
    Object.assign(state, data);
    // 重新绑定英雄技能等
    restoreHeroSkillBinding(state.hero);
    restoreHeroSkillBinding(state.trial && state.trial.hero);
    // 刷新界面
    render();
    renderLog();
    renderRelics();
    showToast(`已加载外部存档：${item.name}`);
    // 同时保存到当前槽位（覆盖）
    saveGame();
    // 关闭存档管理
    closeSaveManager();
  } catch (e) {
    console.warn('加载外部存档失败:', e);
    showToast('加载失败，文件可能已损坏');
  }
}

async function deleteExternalSave(index) {
  if (!folderHandle || index < 0 || index >= externalSaves.length) return;
  if (!confirm(`确定要删除 ${externalSaves[index].name} 吗？`)) return;
  try {
    await folderHandle.removeEntry(externalSaves[index].name);
    showToast(`已删除 ${externalSaves[index].name}`);
    await refreshExternalSaves();
  } catch (e) {
    console.warn('删除外部存档失败:', e);
    showToast('删除失败，请检查权限');
  }
}

async function exportToExternalFolder() {
  if (!folderHandle) {
    showToast('请先绑定文件夹');
    return;
  }

  // 获取当前存档名称
  const activeSlot = getActiveSlot();
  let slotName = '';
  if (activeSlot) {
    const meta = getMeta();
    if (meta[activeSlot] && meta[activeSlot].name) {
      slotName = meta[activeSlot].name;
    }
  }

  // 生成时间戳
  const now = new Date();
  const ts = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0') +
              '_' + String(now.getHours()).padStart(2,'0') + '-' + String(now.getMinutes()).padStart(2,'0');

  // 构建文件名
  let fileName = `深渊回廊_存档_${ts}.json`;
  if (slotName) {
    // 移除 Windows/Linux 文件名中的非法字符（保留中文和空格）
    const safeName = slotName.replace(/[\\/:*?"<>|]/g, '').trim();
    if (safeName) {
      fileName = `深渊回廊_存档_${safeName}_${ts}.json`;
    }
  }

  try {
    const exportData = safeClone(state);
    const jsonStr = JSON.stringify(exportData, null, 2);
    const fileHandle = await folderHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(jsonStr);
    await writable.close();
    showToast(`存档已导出至外部文件夹：${fileName}`);
    if (window.AbyssAudio && typeof window.AbyssAudio.sfx === 'function') {
      try { AbyssAudio.sfx('save'); } catch (e) { console.warn('[音效] 存档音效播放失败:', e); }
    }
    await refreshExternalSaves();
  } catch (e) {
    console.warn('导出到外部文件夹失败:', e);
    showToast('导出失败，请检查文件夹权限');
  }
}

function isFileSystemAccessSupported() {
  return !!window.showDirectoryPicker;
}

async function initExternalSync() {
  const restored = await restoreFolderHandle();
  if (restored) {
    await refreshExternalSaves();
  } else {
    const infoEl = document.getElementById('externalSaveInfo');
    if (infoEl) infoEl.textContent = '未绑定（点击绑定文件夹）';
  }
  // 绑定按钮事件
  const bindBtn = document.getElementById('bindFolderBtn');
  if (bindBtn) bindBtn.addEventListener('click', bindFolder);
  const exportBtn = document.getElementById('exportToFolderBtn');
  if (exportBtn) exportBtn.addEventListener('click', exportToExternalFolder);

  // ===== 传统导入绑定 =====
  const importBtn = document.getElementById('legacyImportBtn');
  const fileInput = document.getElementById('legacyFileInput');
  if (importBtn && fileInput) {
    importBtn.addEventListener('click', function(e) {
      fileInput.click();
    });
    fileInput.addEventListener('change', function(e) {
      const file = this.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(ev) {
        try {
          const data = JSON.parse(ev.target.result);
          Object.assign(state, data);
          // 与 loadGame() 同一个坑：浅合并不会删掉旧键，外来档没有的字段会留下
          // 上一局的残留（最容易看出来的就是诅咒）。
          if (!Object.prototype.hasOwnProperty.call(data, '_rtCurses')) {
            state._rtCurses = [];
          }
          // 重新绑定英雄技能
          restoreHeroSkillBinding(state.hero);
          restoreHeroSkillBinding(state.trial && state.trial.hero);
          // 换了存档 = 换了本局 → 先让 2D 宿主停掉旧局（否则画布上还是旧战场）
          notifyHostRunReset();
          // ⚠️ 顺序不能动：补标记 → render → 补拉。
          //    补标记必须早于 render()，否则 render() 会因 currentRoom 为空而
          //    判定"不接管"，改写 mode 并收起画布（2D 就再也回不来了）。
          ensureHostRoomMark();
          render();
          ensureHostRunAlive();
          renderLog();
          renderRelics();
                showToast(`已成功导入存档：${file.name}`);
          saveGame();
          closeSaveManager();
        } catch (err) {
          console.warn('导入失败:', err);
          showToast('导入失败，文件格式不正确或已损坏');
        }
      };
      reader.onerror = function() {
        showToast('读取文件失败');
      };
      reader.readAsText(file);
      this.value = '';
    });
  }
  // ===== 下载存档（直接触发浏览器下载） =====
  const downloadBtn = document.getElementById('downloadArchiveBtn');
  if (downloadBtn) {
    downloadBtn.addEventListener('click', async function(e) {
      // 获取选中的导出格式
      const formatRadios = document.querySelectorAll('input[name="exportFormat"]');
      let format = 'json';
      for (const radio of formatRadios) {
        if (radio.checked) {
          format = radio.value;
          break;
        }
      }

      const activeSlot = getActiveSlot();
      let slotName = '';
      if (activeSlot) {
        const meta = getMeta();
        if (meta[activeSlot] && meta[activeSlot].name) {
          slotName = meta[activeSlot].name;
        }
      }
      const now = new Date();
      const ts = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0') +
                  '_' + String(now.getHours()).padStart(2,'0') + '-' + String(now.getMinutes()).padStart(2,'0');
      let fileName = `深渊回廊_存档_${ts}.${format}`;
      if (slotName) {
        const safeName = slotName.replace(/[\\/:*?"<>|]/g, '').trim();
        if (safeName) {
          fileName = `深渊回廊_存档_${safeName}_${ts}.${format}`;
        }
      }

      try {
        const exportData = safeClone(state);
        const jsonStr = JSON.stringify(exportData, null, 2);
        const blob = new Blob([jsonStr], { type: format === 'txt' ? 'text/plain' : 'application/json' });

        if (window.showSaveFilePicker) {
          try {
            const handle = await window.showSaveFilePicker({
              suggestedName: fileName,
              types: [{
                description: format === 'txt' ? '文本文件' : 'JSON 存档',
                accept: { [format === 'txt' ? 'text/plain' : 'application/json']: ['.' + format] }
              }]
            });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            showToast('✅ 存档已保存到您选择的位置');
            return;
          } catch (err) {
            if (err.name === 'AbortError') return;
            console.warn('showSaveFilePicker 失败，回退到下载:', err);
          }
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        const extMsg = format === 'txt' ? '' : '';
        showToast(`✅ 存档下载触发：${fileName} ${extMsg}`);
      } catch (e) {
        console.warn('导出存档失败:', e);
        showToast('❌ 导出失败，请重试');
      }
    });
  }
}

function loadGame() {
    const activeSlot = getActiveSlot();
    if (!activeSlot) {
        console.log('没有活跃槽位，无法加载');
        return false;
    }
    const savedData = getSlotData(activeSlot);
    if (!savedData) {
        console.log(`槽位 ${activeSlot} 无数据`);
        return false;
    }
    try {
        Object.assign(state, savedData);
        // ⚠️ Object.assign 是**浅合并**：它只覆盖存进去有的键，**不会删除** state 上
        //    已有的键。于是"旧版本导出的档"（没有某些新字段）会把上一局的残留留下 ——
        //    与「重新开始后诅咒还在」是同一类问题，只是入口不同。
        //    这里对已知的本局性字段做一次兜底：档里没有就归零，而不是沿用旧值。
        if (!Object.prototype.hasOwnProperty.call(savedData, '_rtCurses')) {
            state._rtCurses = [];
        }
        // ===== 复活存档兼容：角色有生命值则视为存活 =====
        if (state.player && state.player.hp > 0) {
            state.gameOver = false;
        }
        state.customDifficulty = normalizeCustomDifficulty(state.customDifficulty || {});
        
        // 恢复试炼中的英雄技能
        if (state.trial && state.trial?.active && state.trial.hero && state.trial.hero.id) {
            restoreHeroSkillBinding(state.trial.hero);
        }
        
        // 恢复经典模式的英雄技能
        if (state.hero && state.hero.id) {
            const matchedHero = heroOptions.find(h => h.id === state.hero.id);
            if (matchedHero) {
                state.hero.name = matchedHero.name;
                state.hero.description = matchedHero.description;
                state.hero.stats = matchedHero.stats;
            }
            restoreHeroSkillBinding(state.hero);
        }
        
        // ===== 恢复 environment 钩子 =====
        if (state.environment && state.environment.name) {
        // 使用当前楼层和难度重新生成环境，但保持相同的 name
        const floor = state.floor || 1;
        const diff = state.difficulty || 'normal';
        // 重新生成环境
        const newEnv = generateEnvironmentEffect(floor, diff);
        // 如果新生成的环境名称与存档中的不同，则使用存档中的名称强制生成
        if (newEnv.name !== state.environment.name) {
            // 从 ENVIRONMENT_EFFECTS 中找到对应的模板
            const template = ENVIRONMENT_EFFECTS.find(e => e.name === state.environment.name);
            if (template) {
                const diffScale = (function() {
                    if (diff === 'easy') return 0.8;
                    if (diff === 'normal') return 1.0;
                    if (diff === 'hard') return 1.15;
                    if (diff === 'hell') return 1.25;
                    if (diff === 'custom') return state.customDifficulty.environmentScale || 1.0;
                    return 1.0;
                })();
                const envData = template.create(floor, diffScale);
                const restoredEnv = {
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
                state.environment = restoredEnv;
                console.log('✅ 环境效果已恢复（强制匹配）:', state.environment.name);
            } else {
                // 找不到对应模板，使用新生成的
                state.environment = newEnv;
                console.log('✅ 环境效果已恢复（使用新生成）:', state.environment.name);
            }
        } else {
            // 名称匹配，直接使用新生成的
            state.environment = newEnv;
            console.log('✅ 环境效果已恢复:', state.environment.name);
        }
      }
        
        // 恢复战斗中的环境
        if (state.combat && state.combat.environment && state.combat.environment.name) {
            const original = ENVIRONMENT_EFFECTS.find(e => e.name === state.combat.environment.name);
            if (original) {
                const floor = state.combat.environment._floor || state.floor || 1;
                const diffScale = state.combat.environment._diffScale || 1;
                const envData = original.create(floor, diffScale);
                const restoredEnv = {
                    name: original.name,
                    description: original.description.replace('{value}', envData.display),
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
                state.combat.environment = restoredEnv;
            }
        }

        // ===== 非战斗状态下清除残留的临时加成 =====
        if (state.mode !== 'combat') {
            if (state.player) {
                state.player.tempAttackBonus = 0;
                state.player.luckyBonus = 0;
                state.player.critDamageBonus = 0;
                state.player.comboBonus = 0;
                state.player.dodgeBonus = 0;
            }
        }

        state.records = state.records || {
            easy: { bestFloor: 0, clears: 0, deaths: 0 },
            normal: { bestFloor: 0, clears: 0, deaths: 0 },
            hard: { bestFloor: 0, clears: 0, deaths: 0 },
            hell: { bestFloor: 0, clears: 0, deaths: 0 }
        };
        state.log = state.log || [];
        state.shopPurchaseCount = state.shopPurchaseCount || {};
        state.shopLimitBonus = state.shopLimitBonus || 0;
        
        // 恢复 bonusSelect 界面
        if (state.mode === 'bonusSelect' && state.availableBonuses && state.availableBonuses.length > 0) {
            getBonusChoices();
            const allBonuses = window.__ALL_BONUSES || [];
            state.availableBonuses = state.availableBonuses.map(saved => {
                const matched = allBonuses.find(b => b.id === saved.id || b.title === saved.title);
                return matched || saved;
            }).filter(b => typeof b.apply === 'function');
            if (state.availableBonuses.length === 0) {
                addLog('⚠️ 存档中的增益选项已失效，已重新抽取。');
                state.availableBonuses = getBonusChoices();
            }
        }
        
        // 恢复 eventChoice 界面
        if (state.mode === 'eventChoice' && state.eventOptions && state.eventOptions.length > 0) {
            state.eventOptions = state.eventOptions.map(savedEvent => {
                const matched = ALL_EVENT_OPTIONS.find(e => e.label === savedEvent.label);
                if (matched && typeof matched.apply === 'function') {
                    return {
                        label: savedEvent.label,
                        description: savedEvent.description || matched.description,
                        apply: matched.apply
                    };
                }
                return {
                    ...savedEvent,
                    apply: () => {
                        addLog(`⚠️ 事件 "${savedEvent.label}" 无法恢复，已跳过`);
                        state.eventOptions = [];
                        state.mode = 'event';
                        advanceRoom();
                    }
                };
            });
        }
        
        // 恢复 reward 界面
        if (state.mode === 'reward' && state.rewardOptions && state.rewardOptions.length > 0) {
            const allRewards = buildRewardOptions();
            const savedLabels = state.rewardOptions.map(r => r.label === '药水 +1' ? '治疗药水 +1' : r.label);
            const matchedRewards = allRewards.filter(r => savedLabels.includes(r.label));
            if (matchedRewards.length === savedLabels.length) {
                state.rewardOptions = matchedRewards;
            } else {
                state.rewardOptions = state.rewardOptions.map(savedReward => {
                    const matched = allRewards.find(r => r.label === (savedReward.label === '药水 +1' ? '治疗药水 +1' : savedReward.label));
                    if (matched) {
                        return {
                            label: savedReward.label,
                            apply: matched.apply
                        };
                    }
                    return {
                        label: savedReward.label,
                        apply: () => {
                            addLog(`⚠️ 奖励 "${savedReward.label}" 已失效，跳过`);
                            state.rewardOptions = [];
                            state.mode = 'event';
                            advanceRoom();
                        }
                    };
                });
            }
        }
        
        // 恢复 bossVictory 界面
        if (state.mode === 'bossVictory' && state.rewardOptions && state.rewardOptions.length > 0) {
            const allRewards = buildRewardOptions();
            const savedLabels = state.rewardOptions.map(r => r.label === '药水 +1' ? '治疗药水 +1' : r.label);
            const matchedRewards = allRewards.filter(r => savedLabels.includes(r.label));
            if (matchedRewards.length === savedLabels.length) {
                state.rewardOptions = matchedRewards;
            } else {
                state.rewardOptions = state.rewardOptions.map(savedReward => {
                    const matched = allRewards.find(r => r.label === (savedReward.label === '药水 +1' ? '治疗药水 +1' : savedReward.label));
                    if (matched) {
                        return {
                            label: savedReward.label,
                            apply: matched.apply
                        };
                    }
                    return {
                        label: savedReward.label,
                        apply: () => {
                            addLog(`⚠️ 奖励 "${savedReward.label}" 已失效，跳过`);
                            state.rewardOptions = [];
                            if (state.endOptions && state.endOptions.length > 0) {
                                render();
                            } else {
                                state.mode = 'event';
                                advanceRoom();
                            }
                        }
                    };
                });
            }
        }
        
        // 加载后重新绑定界面功能
        setTimeout(() => {
            bindCustomDifficultyInputs();
            initSidebar();
            bindAttributeClickEvents();
            bindAllEvents();
            rebindCheatEvents();
            // 强制重新绑定 actionArea
            if (refs.actionArea) {
                const newActionArea = refs.actionArea.cloneNode(true);
                refs.actionArea.parentNode.replaceChild(newActionArea, refs.actionArea);
                refs.actionArea = newActionArea;
                refs.actionArea.addEventListener('click', handleAction);
            }
            render();
            renderLog();
            renderRelics();
            initTestPanelCommunication();
            initExternalSync();
        }, 100);
        if (state._savedAt) {
          console.log(`📥 存档时间：${new Date(state._savedAt).toLocaleString()}，槽位：${activeSlot}`);
        }
        if (state._sessionId && state._sessionId !== window._sessionId) {
          showToast('⚠️ 此存档曾被其他页面/标签页修改过，可能存在进度覆盖');
        }
        return true;
    } catch (e) {
        console.warn(`加载槽位 ${activeSlot} 失败:`, e);
        return false;
    }
}

function deleteSave() {
    const activeSlot = getActiveSlot();
    if (activeSlot) {
        deleteSlot(activeSlot);
        setActiveSlot(null);
    }
    // 同时也清除旧存档（兼容）
    localStorage.removeItem(LEGACY_SAVE_KEY);
}

function restartCurrentRun() {
    const s = getActiveSlot();
    const info = s ? getMeta()[s] : null;
    const desc = info
        ? `【${info.name || s}】${info.hero || '无英雄'} · 第 ${info.floor || 1} 层 ·${info.difficulty || 'normal'} · ${info.mode || '经典模式'}`
        : (s || '当前槽位');
    if (isSettingEnabled('restartConfirm')) {
      if (!confirm(`即将重置当前槽位 ${desc}\n\n其他存档槽不会受影响，确定继续？`)) return;
    }
    resetCurrentSlot();
}

function resetCurrentSlot() {
    const activeSlot = getActiveSlot();
    if (!activeSlot) {
        showToast('没有活跃存档可重置');
        return;
    }
    // 强制重置雾气
    const fog = document.querySelector('.fog-layer');
    if (fog) fog.classList.remove('active');
    // 重置 state 到初始状态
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
    state.difficulty = 'normal';
    state.currentRoom = null;
    state.combat = null;
    state.rewardOptions = [];
    state.eventOptions = [];
    state.shopOptions = [];
    state.relics = [];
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
    state.log = [];
    state.pendingAttackBoost = 0;
    state.comboCount = 0;
    state.executeCount = 0;
    state.dodgeCount = 0;
    state.critCount = 0;
    state.enemyThorn = 0;
    state.enemyDodge = 0;
    state.enemyVampire = 0;
    state.enemyCombo = 0;
    state.enemyCrit = 0;
    state.enemyCritDamage = 150;
    state.hasKillScythe = false;
    state.hasFateWheel = false;
    state.hasShadowDeal = false;
    state.detailMode = false;
    state.encyclopediaState = { currentCategory: null, viewMode: 'categories' };
    state.environment = generateEnvironmentEffect(1, 'normal');
    // 实时化诅咒一并清空（第 1 条）：只重置 environment 不够 ——
    // 诅咒存在 state._rtCurses 里，不清的话「重新开始」之后新一局开局
    // 会把上一局的诅咒原样带进引擎（startRun 的 curses: rtCurses(s)）。
    state._rtCurses = [];
    state.customDifficulty = normalizeCustomDifficulty({ enabled: true });
    // 试炼状态重置


    // 更新元数据中的信息（保留名称，重置其他字段）
    const meta = getMeta();
    if (meta[activeSlot]) {
        meta[activeSlot].hero = '无';
        meta[activeSlot].floor = 1;
        meta[activeSlot].difficulty = 'normal';
        meta[activeSlot].mode = '经典模式';
        setMeta(meta);
    }

    // 保存新状态到当前槽位
    saveGame();

    // 重置试炼模块的依赖 —— 试炼已关停（P5），整块移除。

    // ⚠️ 本局已被重置（回到选英雄）→ 必须让 2D 宿主停掉旧局，
    //    否则画布还盖在最上面、显示着上一局的战场，玩家点不到下面的英雄按钮。
    notifyHostRunReset();

    // 关闭所有模态框
    closeSaveManager();
    closeCheatModal();
    // 隐藏试炼界面
    const trialScreen = document.getElementById('trialScreen');
    if (trialScreen) trialScreen.classList.add('hidden');
    // 显示经典界面
    const appShell = document.querySelector('.app-shell');
    if (appShell) appShell.style.display = '';
    const classicTopbar = document.querySelector('.topbar');
    if (classicTopbar) classicTopbar.style.display = '';

    // 强制刷新界面到英雄选择
    render();
    renderLog();
    renderRelics();

    // 同步难度下拉
    if (refs.difficultySelect) {
        refs.difficultySelect.value = 'normal';
    }
    // 隐藏自定义难度面板
    const customPanel = document.getElementById('customDifficultyPanel');
    if (customPanel) customPanel.classList.add('hidden');

    showToast('存档已重置，请选择英雄开始新游戏');
    addLog('🔄 当前存档已重置');
}

function safeClone(obj) {
  if (obj === undefined || obj === null) return {};
  try {
    return JSON.parse(JSON.stringify(obj, (key, value) => {
      if (typeof value === 'function' || typeof value === 'symbol') return undefined;
      return value;
    }));
  } catch (e) {
    console.warn('安全克隆失败:', e);
    if (typeof obj === 'string') return '';
    if (typeof obj === 'number') return 0;
    if (typeof obj === 'boolean') return false;
    if (Array.isArray(obj)) return [];
    return {};
  }
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    ALL_EVENT_OPTIONS = 全部.ALL_EVENT_OPTIONS;
    ENVIRONMENT_EFFECTS = 全部.ENVIRONMENT_EFFECTS;
    addLog = 全部.addLog;
    advanceRoom = 全部.advanceRoom;
    bindAllEvents = 全部.bindAllEvents;
    bindAttributeClickEvents = 全部.bindAttributeClickEvents;
    bindCustomDifficultyInputs = 全部.bindCustomDifficultyInputs;
    buildRewardOptions = 全部.buildRewardOptions;
    closeCheatModal = 全部.closeCheatModal;
    ensureHostRoomMark = 全部.ensureHostRoomMark;
    ensureHostRunAlive = 全部.ensureHostRunAlive;
    generateEnvironmentEffect = 全部.generateEnvironmentEffect;
    generateFloorRooms = 全部.generateFloorRooms;
    getBonusChoices = 全部.getBonusChoices;
    handleAction = 全部.handleAction;
    heroOptions = 全部.heroOptions;
    initGame = 全部.initGame;
    initSidebar = 全部.initSidebar;
    initTestPanelCommunication = 全部.initTestPanelCommunication;
    isSettingEnabled = 全部.isSettingEnabled;
    normalizeCustomDifficulty = 全部.normalizeCustomDifficulty;
    notifyHostRunReset = 全部.notifyHostRunReset;
    rebindCheatEvents = 全部.rebindCheatEvents;
    refs = 全部.refs;
    render = 全部.render;
    renderLog = 全部.renderLog;
    renderRelics = 全部.renderRelics;
    restoreHeroSkillBinding = 全部.restoreHeroSkillBinding;
    showToast = 全部.showToast;
    state = 全部.state;
  });

  // ── 对外只暴露这一个对象 ──
  ns.存档 = {
    SLOT_COUNT: SLOT_COUNT,
    SAVE_NS: SAVE_NS,
    PREV_SAVE_NS: PREV_SAVE_NS,
    SAVE_KEY_PREFIX: SAVE_KEY_PREFIX,
    META_KEY: META_KEY,
    ACTIVE_SLOT_KEY: ACTIVE_SLOT_KEY,
    LEGACY_SAVE_KEY: LEGACY_SAVE_KEY,
    NS_MIGRATED_FLAG: NS_MIGRATED_FLAG,
    KEEP_LEGACY_SINGLE_SAVE: KEEP_LEGACY_SINGLE_SAVE,
    DEFAULT_META: DEFAULT_META,
    getActiveSlot: getActiveSlot,
    setActiveSlot: setActiveSlot,
    getMeta: getMeta,
    setMeta: setMeta,
    getSlotData: getSlotData,
    setSlotData: setSlotData,
    deleteSlot: deleteSlot,
    renameSlot: renameSlot,
    getSlotInfo: getSlotInfo,
    migrateOldSave: migrateOldSave,
    migrateFromLegacyNamespace: migrateFromLegacyNamespace,
    NS_INHERITED_KEYS: NS_INHERITED_KEYS,
    getNewestSlotId: getNewestSlotId,
    ensureDefaultSlot: ensureDefaultSlot,
    SAVE_ID: SAVE_ID,
    saveGame: saveGame,
    manualSave: manualSave,
    openSaveManager: openSaveManager,
    closeSaveManager: closeSaveManager,
    renderSaveManager: renderSaveManager,
    handleSaveAction: handleSaveAction,
    folderHandle: folderHandle,
    externalSaves: externalSaves,
    restoreFolderHandle: restoreFolderHandle,
    saveFolderHandle: saveFolderHandle,
    bindFolder: bindFolder,
    scanExternalFolder: scanExternalFolder,
    refreshExternalSaves: refreshExternalSaves,
    loadExternalSave: loadExternalSave,
    deleteExternalSave: deleteExternalSave,
    exportToExternalFolder: exportToExternalFolder,
    isFileSystemAccessSupported: isFileSystemAccessSupported,
    initExternalSync: initExternalSync,
    loadGame: loadGame,
    deleteSave: deleteSave,
    restartCurrentRun: restartCurrentRun,
    resetCurrentSlot: resetCurrentSlot,
    safeClone: safeClone
  };
})(window.深渊);
