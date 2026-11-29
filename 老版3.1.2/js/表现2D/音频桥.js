// 模块：表现2D/音频桥   职责：BGM 场景切换 / 音效触发（与资源模块之间的唯一通道）
// 依赖：无     暴露：深渊.表现2D.音频桥
// 事件：订阅 场景变化 — 发布 无

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  // ============================================================
  //  音频（接入 AbyssAudio 程序化合成，无外部音频资源）
  // ============================================================
function sfx(name) {
    var a = global.AbyssAudio;
    if (!a || typeof a.sfx !== 'function') return;
    try { a.sfx(name); } catch (e) { /* 音频失败不影响游戏 */ }
  }

function setBgmScene(scene) {
    var a = global.AbyssAudio;
    if (!a || typeof a.setScene !== 'function') return;
    try { a.setScene(scene); } catch (e) { /* 忽略 */ }
  }

  /** 房间类型 → BGM 场景（战斗/精英/镜像/Boss/宝箱/祭坛各用不同氛围） */
function bgmForRoom(type) {
    if (type === 'boss') return 'boss';
    if (type === 'elite') return 'elite';
    if (type === 'mirror') return 'mirror';
    if (type === 'treasure') return 'explore';
    if (type === 'shrine') return 'rest';
    if (type === 'shop' || type === 'rest') return 'rest';
    if (type === 'event') return 'explore';
    return 'battle';
  }

  /**
   * 非战斗房间：没有敌人，清空条件 = 完成房间目标
   * 宝箱 / 祭坛是原本就有的；商店 / 休整点 / 随机事件是本次接入经典模式时新增的三种。
   */
function nonCombatRoom(type) {
    return type === 'treasure' || type === 'shrine' ||
      type === 'shop' || type === 'rest' || type === 'event';
  }

  // ── 对外只暴露这一个对象 ──
  P.音频桥 = {
    sfx: sfx,
    setBgmScene: setBgmScene,
    bgmForRoom: bgmForRoom,
    nonCombatRoom: nonCombatRoom
  };
  for (var __k in P["音频桥"]) {
    if (Object.prototype.hasOwnProperty.call(P["音频桥"], __k)) P._符号表[__k] = P["音频桥"][__k];
  }
  P._模块.push("音频桥");

})(window.深渊, window.深渊.表现2D);
