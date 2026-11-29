// 模块：设置   职责：开关定义表 / 默认值 / 持久化 / 应用副作用
// 依赖：无     暴露：深渊.设置
// 事件：订阅 — 发布 设置变更

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var showToast;
  ns._外部["设置"] = ["showToast"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

const SETTINGS_KEY = 'abyss312_settings';

const DEFAULT_SETTINGS = {
  screenShake: true,
  floatText: true,
  backgroundEffects: true,
  glowEffect: true,
  restartConfirm: true,
  bgm: true,        // 背景音乐
  sfx: true,        // 游戏音效
  bgmVolume: 100,   // 背景音乐音量（1~200）
  sfxVolume: 100,   // 音效音量（1~200）
  // v2.8.1：删掉了 battleAnimation / animationSpeed 两个键。
  //   它们只在 2.6 的 试炼程序.js 里被读过，而那份代码从 2.7 起就不再加载
  //   （主界面.html 里已经没有任何地方引用它）—— 也就是说这两个开关在
  //   设置面板里拨了**不会影响任何东西**。留着键只会让"设置能改变游戏"
  //   这件事变得不可信，所以键与界面项一起删。
  //   旧存档里存着的这两个值读进来也不会报错（loadSettings 只回填已知键）。
  fontSize: 'normal',       // 文字大小: small | normal | large
  // 3.1 · D7：房间小地图（拖动视角时在角落显示本房间的实时小地图）
  //   与 战斗2D.js 的 TOGGLES.minimap 同源 —— 引擎读同一个 key，不在引擎里另存一份
  minimap: true,
};

function loadSettings() {
  try {
    const data = localStorage.getItem(SETTINGS_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch (e) {}
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function applySettings(settings) {
  // 1. 背景特效
  const nebula = document.querySelector('.nebula-layer');
  const stars = document.getElementById('starsLayer');
  const particles = document.getElementById('particleContainer');
  const bgElements = [nebula, stars, particles];
  bgElements.forEach(el => {
    if (el) {
      el.style.display = settings.backgroundEffects ? '' : 'none';
    }
  });

  // 2. 光晕
  const glow = document.getElementById('mouseGlow');
  if (glow) {
    glow.style.display = settings.glowEffect ? '' : 'none';
  }

  // 2.5 文字大小（缩放根字号，rem 单位整体跟随）
  const fs = settings.fontSize;
  document.documentElement.style.fontSize =
      fs === 'small' ? '15px' : (fs === 'large' ? '17px' : '');

  // 3. 窗口抖动 - 通过全局变量控制
  window._settings = settings;

  // 4. 音频（背景音乐 / 音效开关）
  if (window.AbyssAudio && typeof window.AbyssAudio.applySettings === 'function') {
    try {
      window.AbyssAudio.applySettings(settings);
    } catch (error) {
      console.warn('[音效] 应用设置失败:', error);
    }
  } else {
    console.warn('[音效] 音效系统未完全加载，设置将延迟应用');
    // 延迟应用设置
    setTimeout(() => {
      if (window.AbyssAudio && typeof window.AbyssAudio.applySettings === 'function') {
        try {
          window.AbyssAudio.applySettings(settings);
          console.log('[音效] 音效设置已延迟应用');
        } catch (error) {
          console.warn('[音效] 延迟应用设置失败:', error);
        }
      }
    }, 1000);
  }

  // 5. 试炼模式 2D 实时战斗（试炼即 2D，始终启用）
  if (window.试炼2D && typeof window.试炼2D.setSettings === 'function') {
    try {
      window.试炼2D.setSettings({
        enabled: true,
        particles: settings.trial2DParticles !== false,
        screenShake2D: settings.screenShake !== false,
        floatText: settings.floatText !== false,
        // HUD 密度：战斗画面上"常驻多少信息"由它决定（遗物条 / 属性面板是否显示）。
        // 它属于 2D 引擎的设置域，而 SETTINGS_DEFS 住在主程序这边 ——
        // 不显式转交的话，引擎那边永远是默认值，设置里切了也看不出变化。
        hudDensity: settings.hudDensity || 'auto',
        // 3.1：房间小地图同理（引擎侧 TOGGLES.minimap 与它同源）
        minimap: settings.minimap !== false
      });
    } catch (error) {
      console.warn('[试炼2D] 应用设置失败:', error);
    }
  }
}

function isSettingEnabled(key) {
  if (!window._settings) {
    window._settings = loadSettings();
  }
  return window._settings[key] !== false;
}

const SETTINGS_DEFS = [
    { key: 'screenShake',       label: '窗口抖动', desc: '战斗受击时窗口轻微震动' },
    { key: 'floatText',         label: '飘字特效', desc: '伤害、治疗等数字从屏幕飘出' },
    { key: 'backgroundEffects', label: '背景特效', desc: '背景中闪烁漂移的光点与星云' },
    { key: 'glowEffect',        label: '光晕',     desc: '跟随鼠标指针移动的柔光' },
    { key: 'restartConfirm',    label: '重开提示', desc: '点击重新开始时弹出二次确认框' },
    { key: 'bgm',               label: '背景音乐', desc: '随场景变化的程序生成环境音乐' },
    { key: 'sfx',               label: '游戏音效', desc: '攻击、受伤、金币、按钮等反馈音效' },
    { key: 'bgmVolume',         label: '背景音乐音量', type: 'number', min: 1, max: 200 },
    { key: 'sfxVolume',         label: '音效音量', type: 'number', min: 1, max: 200 },
    { key: 'trial2DParticles',  label: '2D粒子特效', desc: '实时战斗中的暴击、技能粒子与光效' },
    { key: 'minimap',          label: '房间小地图', desc: '拖动视角时在角落显示本房间的实时小地图（拖动本身不受影响）' },
    { key: 'fontSize',          label: '文字大小', desc: '界面文字整体缩放（小/标准/大）', type: 'segmented', options: [['small', '小'], ['normal', '标准'], ['large', '大']] },
    // v2.8.1：战斗画面的信息密度。遗物栏与属性面板是否常驻由它决定 ——
    // 「想看更多信息」和「要画面干净」是一对真实矛盾，交给玩家自己选，
    // 而不是替他拍板。
    //
    // layout:'cards' —— 这一项不走「左文字右一排胶囊」的标准排版，理由见
    //   主样式.css 的 .settings-item-cards：四档各档含义差得远，光给四个词
    //   玩家选不出来，得把「每档常驻什么」写在选项里面；而四张卡片需要整行
    //   宽度才排得开，塞进右半边只会让文字被压成两行、按钮那条窄带空得发慌。
    // notes 里的文案与 战斗2D.js 的 applyHudDensity / relicStripWanted 实际
    //   行为逐条对应，改行为时这里要一起改（否则设置界面会开始说谎）。
    { key: 'hudDensity',        label: 'HUD 密度', desc: '战斗中常驻多少信息。收起的内容仍可点画面里的「属性」按钮查看', type: 'segmented', layout: 'cards',
      options: [['auto', '自动'], ['full', '完整'], ['compact', '精简'], ['minimal', '极简']],
      notes: {
        auto: '按屏幕尺寸自动挑一档',
        full: '属性面板与遗物栏都常驻，信息最全',
        compact: '收起属性面板，保留遗物栏',
        minimal: '只留生命 / 体力 / 狂怒三条'
      } },
];

function openSettingsModal() {
    const modal = document.getElementById('settingsModal');
    if (!modal) {
        console.warn('[设置] 未找到设置模态框元素');
        return;
    }

    const contentEl = modal.querySelector('.modal-content');

    // 渲染开关列表（复用现有 CSS：.settings-list / .setting-item / .toggle-switch）
    let listHost = modal.querySelector('.settings-list');
    if (!listHost && contentEl) {
        listHost = document.createElement('div');
        listHost.className = 'settings-list';
        // 插到关闭按钮的后面
        const closeBtn = modal.querySelector('.modal-close');
        if (closeBtn && closeBtn.parentNode) {
            closeBtn.parentNode.insertBefore(listHost, closeBtn.nextSibling);
        } else {
            contentEl.appendChild(listHost);
        }
    }

    const current = loadSettings();
    listHost.innerHTML = '';

    // ===== 横版排版：按类别分列 =====
    // 14 项平铺成一列会变成一条又窄又长的竖条（原来 max-width 440px）：
    // 一屏看不全、还得滚动，而这里面全是"一眼扫过就调完"的开关。
    // 按类别分成 3 列之后弹窗变成「宽而扁」的一块，与 2D 画面的横版布局同构。
    //
    // 分类**只是呈现**：SETTINGS_DEFS 仍是唯一数据源，这里只声明"哪个 key 落在哪一列"。
    // 漏写的 key 会被兜底逻辑收进「其他」列 —— 宁可多显示一列，
    // 也不能让某一项设置因为没人给它归类就从界面上消失。
    const SETTINGS_GROUPS = [
      { id: 'visual', title: '画面', keys: ['screenShake', 'floatText', 'backgroundEffects', 'glowEffect', 'trial2DParticles', 'minimap'] },
      { id: 'audio', title: '音频', keys: ['bgm', 'sfx', 'bgmVolume', 'sfxVolume'] },
      { id: 'system', title: '系统与操作', keys: ['restartConfirm', 'fontSize', 'hudDensity'] }
    ];
    const groupOf = {};
    const groupEls = {};
    SETTINGS_GROUPS.forEach(g => {
      g.keys.forEach(k => { groupOf[k] = g.id; });
      const col = document.createElement('div');
      col.className = 'settings-group';
      const title = document.createElement('div');
      title.className = 'settings-group-title';
      title.textContent = g.title;
      col.appendChild(title);
      listHost.appendChild(col);
      groupEls[g.id] = col;
    });
    /** 某一项该进哪一列；没归类的落到「其他」 */
    const hostFor = key => {
      const gid = groupOf[key];
      if (gid && groupEls[gid]) return groupEls[gid];
      if (!groupEls.__rest) {
        const col = document.createElement('div');
        col.className = 'settings-group';
        const title = document.createElement('div');
        title.className = 'settings-group-title';
        title.textContent = '其他';
        col.appendChild(title);
        listHost.appendChild(col);
        groupEls.__rest = col;
      }
      return groupEls.__rest;
    };

    SETTINGS_DEFS.forEach(def => {
        // 卡片式选择（多档 + 每档含义不同）：纵向铺满整行，理由见 SETTINGS_DEFS 里
        // hudDensity 的注释与 主样式.css 的 .settings-item-cards
        if (def.type === 'segmented' && def.layout === 'cards') {
            const item = document.createElement('div');
            item.className = 'setting-item settings-item-cards';
            const currentVal = current[def.key] !== undefined ? current[def.key] : def.options[0][0];
            const info = document.createElement('div');
            info.className = 'setting-info';
            info.innerHTML = `<span class="setting-label">${def.label}</span>
                <span class="setting-desc">${def.desc || ''}</span>`;
            item.appendChild(info);
            const group = document.createElement('div');
            group.className = 'card-choice';
            def.options.forEach(opt => {
                const [val, label] = opt;
                const note = (def.notes && def.notes[val]) || '';
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'card-choice-option' + (currentVal === val ? ' active' : '');
                card.dataset.settingKey = def.key;
                card.dataset.settingValue = val;
                // 档位名与说明都在按钮里 —— 玩家读的是「这一档会发生什么」，
                // 不是一个代号
                card.innerHTML = `<span class="card-choice-label">${label}</span>` +
                    (note ? `<span class="card-choice-note">${note}</span>` : '');
                group.appendChild(card);
            });
            item.appendChild(group);
            // 这一项**不放进任何一列**，而是作为 .settings-list 的直接子项独占一行。
            // 原因：四张卡片挤在三列布局的其中一列里，会变成一条又窄又高的竖条
            // （实测每列只有 268px、卡片 171px 宽）。
            // ⚠️ 跨列（grid-column: 1/-1）只对 .settings-list 的直接子元素生效 ——
            //    加在列上会把**整列**撑成整行，把别的设置全挤到下面去。
            item.classList.add('settings-item-wide');
            listHost.appendChild(item);
            return;
        }
        // 分段选择型设置（动画速度 / 文字大小）
        if (def.type === 'segmented') {
            const item = document.createElement('div');
            item.className = 'setting-item setting-item-segmented';
            const currentVal = current[def.key] !== undefined ? current[def.key] : def.options[1][0];
            let segHtml = '';
            def.options.forEach(opt => {
                const [val, label] = opt;
                const active = currentVal === val ? ' active' : '';
                segHtml += `<button type="button" class="seg-option${active}" data-setting-key="${def.key}" data-setting-value="${val}">${label}</button>`;
            });
            item.innerHTML =
                `<div class="setting-info">
                    <span class="setting-label">${def.label}</span>
                    <span class="setting-desc">${def.desc}</span>
                </div>
                <div class="seg-control">${segHtml}</div>`;
            hostFor(def.key).appendChild(item);
            return;
        }
        // 数字输入框型设置（音量）：范围提示以小字形式悬浮在输入框内右侧
        if (def.type === 'number') {
            const item = document.createElement('div');
            item.className = 'setting-item';
            const currentVal = current[def.key] !== undefined ? current[def.key] : 100;
            item.innerHTML =
                `<div class="setting-info">
                    <span class="setting-label">${def.label}</span>
                    ${def.desc ? `<span class="setting-desc">${def.desc}</span>` : ''}
                </div>
                <div class="number-control">
                    <input type="number" data-setting-key="${def.key}" value="${currentVal}" min="${def.min}" max="${def.max}" inputmode="numeric">
                    <span class="number-range-hint">${def.min}~${def.max}</span>
                </div>`;
            hostFor(def.key).appendChild(item);
            return;
        }
        const item = document.createElement('label');
        item.className = 'setting-item';
        item.innerHTML =
            `<div class="setting-info">
                <span class="setting-label">${def.label}</span>
                <span class="setting-desc">${def.desc}</span>
            </div>
            <div class="toggle-switch">
                <input type="checkbox" data-setting-key="${def.key}" ${current[def.key] !== false ? 'checked' : ''}>
                <div class="toggle-slider"></div>
            </div>`;
        hostFor(def.key).appendChild(item);
    });

    // ===== 2D 试炼布局自定义（独立入口）=====
    // 它不是「开/关」一项，而是一整块编辑器（拖动 + 缩放 + 显隐），
    // 所以不塞进 SETTINGS_DEFS，单独渲染一个入口。
    {
        const layoutItem = document.createElement('div');
        layoutItem.className = 'setting-item';
        layoutItem.innerHTML =
            `<div class="setting-info">
                <span class="setting-label">2D 战斗按键自定义</span>
                <span class="setting-desc">拖动移动任意面板与按钮，可缩放 / 调透明度 / 隐藏（数值变化字幕也在里面）</span>
            </div>
            <button type="button" class="action-button secondary" id="open2DLayoutEditorBtn" style="flex:0 0 auto;padding:8px 14px;">打开编辑器</button>`;
        // 布局编辑器是"一整块工具"，不是开关 —— 放进「系统与操作」列
        groupEls.system.appendChild(layoutItem);
        const layoutBtn = layoutItem.querySelector('#open2DLayoutEditorBtn');
        if (layoutBtn) {
            layoutBtn.addEventListener('click', function () {
                const t2d = window.试炼2D;
                if (!t2d || !t2d.enterLayoutEdit) {
                    showToast('2D 模块未加载，无法打开布局编辑器');
                    return;
                }
                if (!t2d.isReady || !t2d.isReady()) {
                    // 编辑器必须挂在运行中的 2D 场景上：它要按真实布局算基准位置
                    showToast('请先进入 2D 试炼（试炼 → 2D 画面），再回来打开编辑器');
                    return;
                }
                modal.classList.add('hidden');
                const ok = t2d.enterLayoutEdit();
                showToast(ok ? '编辑模式：拖动面板或按钮即可移动' : '进入编辑模式失败');
            });
        }
    }

    // 绑定开关切换（每次打开重绑前先摘除旧的，防止叠加监听）
    if (listHost._settingsHandler) {
        listHost.removeEventListener('change', listHost._settingsHandler);
        listHost.removeEventListener('click', listHost._settingsHandler);
    }
    listHost._settingsHandler = function(e) {
        // 分段选择按钮
        const segBtn = e.target.closest('button[data-setting-key][data-setting-value]');
        if (segBtn) {
            const key = segBtn.dataset.settingKey;
            const val = segBtn.dataset.settingValue;
            const settings = loadSettings();
            settings[key] = val;
            saveSettings(settings);
            applySettings(settings);
            window._settings = settings;
            listHost.querySelectorAll(`button[data-setting-key="${key}"]`).forEach(b => {
                b.classList.toggle('active', b.dataset.settingValue === val);
            });
            const def = SETTINGS_DEFS.find(d => d.key === key) || {};
            showToast(`✅ 已切换「${def.label}」为「${segBtn.textContent}」`);
            return;
        }
        const input = e.target.closest('input[data-setting-key]');
        if (!input) return;
        const key = input.dataset.settingKey;
        const def = SETTINGS_DEFS.find(d => d.key === key) || {};

        // 数字输入框型设置：仅在 change（失焦/回车）时提交，避免点击输入框就触发
        if (def.type === 'number') {
            if (e.type !== 'change') return;
            const settings = loadSettings();
            let val = parseInt(input.value, 10);
            if (isNaN(val)) val = settings[key] !== undefined ? settings[key] : 100;
            // 验证范围并回写，输入框始终显示合法值
            if (val < def.min) val = def.min;
            if (val > def.max) val = def.max;
            input.value = val;
            settings[key] = val;
            saveSettings(settings);
            applySettings(settings);
            window._settings = settings;
            showToast(`✅ 已设置「${def.label}」为 ${val}`);
            return;
        }

        // 复选框开关只处理 change 事件，避免 click+change 双触发导致重复提示
        if (e.type !== 'change') return;
        const settings = loadSettings();
        settings[input.dataset.settingKey] = input.checked;
        saveSettings(settings);
        applySettings(settings);      // 背景/光晕立即生效
        window._settings = settings;
        showToast(`✅ 已${input.checked ? '开启' : '关闭'}「${def.label}」`);
    };
    listHost.addEventListener('change', listHost._settingsHandler);
    listHost.addEventListener('click', listHost._settingsHandler);

    // 关闭绑定（用标记防重复挂载）
    if (!modal.dataset.settingsBound) {
        modal.dataset.settingsBound = 'true';
        modal.addEventListener('click', function(e) {
            if (e.target.closest('.modal-close') ||
                e.target.dataset.action === 'close-settings' ||
                e.target.classList.contains('modal-backdrop')) {
                modal.classList.add('hidden');
            }
        });
    }

    modal.classList.remove('hidden');
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    showToast = 全部.showToast;
  });

  // ── 对外只暴露这一个对象 ──
  ns.设置 = {
    SETTINGS_KEY: SETTINGS_KEY,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    SETTINGS_DEFS: SETTINGS_DEFS,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    applySettings: applySettings,
    isSettingEnabled: isSettingEnabled,
    openSettingsModal: openSettingsModal
  };
})(window.深渊);
