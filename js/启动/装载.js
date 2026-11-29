// 模块：装载   职责：按序执行 链接 → 垫片 → 自检 → 装载后初始化（入口页最后一行）
// 依赖：以上全部     暴露：无（本文件只驱动）
// 事件：订阅 — 发布 启动完成
//
// 这是整个装载流程的**唯一收口**：入口页（index.html）的 <script> 顺序就是装载清单，
// 顺序旁边写注释说明为什么这么排；而"谁引用了谁"由各模块自己声明（ns._外部），
// 本文件负责把两头的账对上 —— 缺一个就抛中文错误，而不是让某个按钮点了没反应。

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';

  if (!ns._待接线) {
    throw new Error('[深渊] 装载.js 在任何模块之前执行了 —— 检查 index.html 的 <script> 顺序（它必须是最后一个）');
  }

  // ── 1) 汇总符号表：每个模块导出的键 → 老名字 ────────────────
  var 表 = ns._符号表;
  var 归属 = Object.create(null);
  ns._重名 = [];

  (ns._模块键 || []).forEach(function (键) {
    var 模块 = ns[键];
    if (!模块) return;                       // 缺失由自检统一报
    for (var k in 模块) {
      if (!Object.prototype.hasOwnProperty.call(模块, k)) continue;
      if (Object.prototype.hasOwnProperty.call(表, k)) {
        ns._重名.push(k + '（' + 归属[k] + ' 与 ' + 键 + '）');
        continue;
      }
      表[k] = 模块[k];
      归属[k] = 键;
    }
  });

  // ── 2) 两阶段接线：所有模块都已就位，现在才把外部符号填进各自的闭包 ──
  for (var i = 0; i < ns._待接线.length; i++) {
    ns._待接线[i](表);
  }
  ns._已链接 = true;
  ns._待接线.length = 0;                     // 接线只做一次；重复装载会立刻暴露

  // ── 3) 垫片（老名字回挂 window + 经典2D 窄接口）──────────────
  ns._装垫片();

  // ── 4) 自检（缺模块 / 缺符号 / 重名 —— 都抛中文错误）──────────
  ns._装自检();

  // ── 5) 装载后初始化：事件绑定、开发者模式、特效、音频 ──────────
  //     这些原来散在 主程序.js 的顶层（依赖同作用域的函数声明提升），
  //     拆分后必须等接线完成才能跑，所以统一收到这里、按注册顺序执行。
  for (var j = 0; j < ns._启动.length; j++) {
    try {
      ns._启动[j]();
    } catch (e) {
      console.error('[深渊] 装载后初始化出错（第 ' + (j + 1) + ' 段）：', e);
    }
  }

  ns._启动.length = 0;
  ns._已装载 = true;
  if (window.console && console.log) {
    console.log('[深渊] 装载完成：' + (ns._模块键 || []).length + ' 个模块 / ' + Object.keys(表).length + ' 个符号。');
  }
})(window.深渊);
