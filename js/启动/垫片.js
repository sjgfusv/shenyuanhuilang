// 模块：垫片   职责：把拆分后的符号按"老名字"挂回 window；重建经典2D宿主窄接口
// 依赖：以上全部（接线之后才能取到值）     暴露：无（本文件只写 window）
// 事件：订阅 — 发布 无
//
// 这是 D4 决定的"垫片留一版"：拆分后会有一批老调用点直接摸全局
// （经典2D.js、战斗2D.js、测试/ 下的验证台、还有浏览器控制台里的手敲命令）。
// 本版不动它们，只把名字接回去；3.1.3 按墓碑表逐条清理。
//
// 垫片不是技术债，是分批施工的安全绳 —— 没有它，拆分就必然变成一次性大爆炸。

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';

  ns._装垫片 = function () {
    var 表 = ns._符号表;

    // ── 1) 原 主程序.js 的全局函数 / 常量：名字一个不变，只是现在由符号表提供 ──
    //     拆分前它们是顶层声明，天然挂在 window 上；拆分后必须显式挂回去，
    //     否则 window.openSettingsModal 这类调用会静默变成 undefined。
    for (var k in 表) {
      if (!Object.prototype.hasOwnProperty.call(表, k)) continue;
      window[k] = 表[k];
    }

    // ── 2) 经典 2D 宿主用的窄接口 ──
    //     原来在主程序.js 里就地定义（同一作用域，随便抓）；现在必须按模块取，
    //     而且要等接线完成 —— 所以它从模块里搬到了这一步。
    //     ⚠️ 字段一个都没有增减；改这里之前先看 经典2D.js 的调用点。
    var 内核 = ns.内核;
    var 事件池 = ns.事件池;
    var 存档 = ns.存档;
    var 文字 = ns.文字界面;

    window.经典2D内核 = {
      state: function () { return 内核.state; },
      difficultyModifiers: function () { return 内核.difficultyModifiers; },
      heroOptions: function () { return 内核.heroOptions; },
      generateFloorRooms: 内核.generateFloorRooms,
      generateEnvironmentEffect: 内核.generateEnvironmentEffect,
      formatEnvDescription: 内核.formatEnvDescription,
      rebuildEnvironmentFromTemplate: 内核.rebuildEnvironmentFromTemplate,
      buildRewardOptions: 内核.buildRewardOptions,
      buildShopOptions: 内核.buildShopOptions,
      getShopItemCost: 内核.getShopItemCost,
      getRandomEvent: 事件池.getRandomEvent,
      getEndOptions: 内核.getEndOptions,
      getRandomRelicByRarity: 内核.getRandomRelicByRarity,
      // 选英雄 / 选增益（把这两个界面搬进 2D 画布后，由宿主调用）
      chooseHero: 内核.chooseHero,
      chooseBonus: 内核.chooseBonus,
      getBonusChoices: 内核.getBonusChoices,
      getRelicOptions: 内核.getRelicOptions,
      countRelic: 内核.countRelic,
      normalizeCustomDifficulty: 内核.normalizeCustomDifficulty,
      addLog: 文字.addLog,
      showToast: 文字.showToast,
      spawnDamageFloat: 文字.spawnDamageFloat,
      addPotion: 内核.addPotion,
      saveGame: 存档.saveGame,
      updateRecords: 内核.updateRecords,

      /* ---- 图鉴数据（2.7.4：把画内图鉴从 6 类补到 10 类，与文字界面图鉴对齐）----
         全部现算、只读，不复制一份常量 —— 图鉴因此不可能和实现漂移。 */
      shopCatalog: function () {
        return 内核.SHOP_ITEMS_COMMON.concat(内核.SHOP_ITEMS_RARE).map(function (it) {
          return { label: it.label, cost: it.cost, rarity: it.rarity, desc: it.desc || '' };
        });
      },
      bonusPool: function () {
        // 全量池（getBonusChoices 是"随机抽 3 个"，图鉴要的是全部）
        return 内核.BONUS_POOL.map(function (b) { return { title: b.title, description: b.description }; });
      },
      eventPool: function () {
        return 事件池.ALL_EVENT_OPTIONS.map(function (e) { return { label: e.label, description: e.description || '' }; });
      }
    };

    ns._垫片已装 = true;
  };
})(window.深渊);
