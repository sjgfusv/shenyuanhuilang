// 模块：引导   职责：新手引导步骤表 / 遮罩 / 进度持久化
// 依赖：设置     暴露：深渊.引导
// 事件：订阅 — 发布 引导进度

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var showToast;
  ns._外部["引导"] = ["showToast"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

let tutorialActive = false;
let tutorialStep = 0;
let tutorialKeyHandlerBound = null;

const tutorialSteps = [
  {
    title: '🎯 选择你的英雄',
    content: '从九位英雄中选择一位开始冒险。每位英雄都有独特的属性和技能，鼠标悬停&图鉴&详情模式均可查看技能详情。'
  },
  {
    title: '✨ 选择开局增益',
    content: '这个增益会伴随你整局游戏。吸血之刃让你攻击回血，荆棘护甲反弹伤害，生命护盾每回合加盾……选一个适合的！'
  },
  {
    title: '⚔️ 战斗开始！',
    content: '点击「攻击」按钮对敌人造成伤害，点击「防御」获得护盾，点击「治疗药水」恢复生命。击败敌人获得金币和经验！'
  },
  {
    title: '🎁 选择奖励',
    content: '每次战斗胜利后可以从三个奖励中选一个。攻击、生命上限、护盾、治疗药水……选择当前最需要的！'
  },
  {
    title: '🏪 商店',
    content: '每个商品可以用「金币」或「经验」购买。优先用金币，不足时自动用经验。稀有商品限购5次，普通商品限购20次。'
  },
  {
    title: '🛌 休整点',
    content: '在这里恢复生命，也可以使用治疗药水。每层只有有限的休整机会，合理规划路线！'
  },
  {
    title: '👑 Boss 击败！',
    content: '你战胜了层主！可以选择「继续冒险」挑战更深层，或选择一个「结局」结束游戏。深渊的深处还有更多秘密……'
  }
];

function startTutorial() {
  if (tutorialActive) return;
  tutorialActive = true;
  tutorialStep = 0;
  showTutorialStep();
}

function showTutorialStep() {
  if (tutorialStep >= tutorialSteps.length) {
    closeTutorial();
    return;
  }
  
  const step = tutorialSteps[tutorialStep];
  const existing = document.querySelector('.tutorial-overlay');
  if (existing) existing.remove();
  
  const overlay = document.createElement('div');
  overlay.className = 'tutorial-overlay';
  overlay.innerHTML = `
    <div class="tutorial-card">
      <div class="tutorial-progress">引导 ${tutorialStep + 1}/${tutorialSteps.length}</div>
      <div class="tutorial-title">${step.title}</div>
      <div class="tutorial-content">${step.content}</div>
      <div class="tutorial-actions">
        <button class="tutorial-skip" data-action="skip-tutorial">跳过引导</button>
        <button class="tutorial-next" data-action="next-tutorial">
          ${tutorialStep === tutorialSteps.length - 1 ? '知道了' : '下一步 →'}
        </button>
      </div>
    </div>
  `;
  
  // 绑定按钮事件
  overlay.querySelector('[data-action="next-tutorial"]').addEventListener('click', nextTutorialStep);
  overlay.querySelector('[data-action="skip-tutorial"]').addEventListener('click', closeTutorial);
  
  // 点击背景不关闭（防止误触）
  overlay.addEventListener('click', function(e) {
    if (e.target === overlay) return;
  });
  
  document.body.appendChild(overlay);
  
  // ESC 键关闭
  if (tutorialKeyHandlerBound) {
    document.removeEventListener('keydown', tutorialKeyHandlerBound);
  }
  tutorialKeyHandlerBound = function(e) {
    if (e.key === 'Escape') {
      closeTutorial();
    }
  };
  document.addEventListener('keydown', tutorialKeyHandlerBound);
}

function nextTutorialStep() {
  tutorialStep++;
  showTutorialStep();
}

function closeTutorial() {
  tutorialActive = false;
  if (tutorialKeyHandlerBound) {
    document.removeEventListener('keydown', tutorialKeyHandlerBound);
    tutorialKeyHandlerBound = null;
  }
  const overlay = document.querySelector('.tutorial-overlay');
  if (overlay) overlay.remove();
  showToast('已退出引导');
}

window.startTutorial = startTutorial;
window.nextTutorialStep = nextTutorialStep;
window.closeTutorial = closeTutorial;

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    showToast = 全部.showToast;
  });

  // ── 对外只暴露这一个对象 ──
  ns.引导 = {
    tutorialActive: tutorialActive,
    tutorialStep: tutorialStep,
    tutorialKeyHandlerBound: tutorialKeyHandlerBound,
    tutorialSteps: tutorialSteps,
    startTutorial: startTutorial,
    showTutorialStep: showTutorialStep,
    nextTutorialStep: nextTutorialStep,
    closeTutorial: closeTutorial
  };
})(window.深渊);
