// 模块：更新日志   职责：更新日志面板：读 其他/更新日志.md 并渲染（不持有第二份副本）
// 依赖：无     暴露：深渊.更新日志
// 事件：订阅 — 发布 无

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var refs;
  ns._外部["更新日志"] = ["refs"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

function openChangelogModal() {
  if (!refs.changelogModal || !refs.changelogList) return;
  
  const modalContent = refs.changelogModal.querySelector('.modal-content');
  const backdrop = refs.changelogModal.querySelector('.modal-backdrop');
  
  // 重置所有样式，避免残留动画
  if (modalContent) {
    modalContent.style.animation = '';
    modalContent.style.pointerEvents = '';
  }
  if (backdrop) {
    backdrop.style.animation = '';
  }
  
  // 确保模态框可见
  refs.changelogModal.classList.remove('hidden');
  refs.changelogModal.style.zIndex = '114514';
  renderChangelog();
}

function closeChangelogModal() {
  if (!refs.changelogModal) return;
  
  const modal = refs.changelogModal;
  const modalContent = modal.querySelector('.modal-content');
  const backdrop = modal.querySelector('.modal-backdrop');
  
  // 如果已经隐藏，直接返回
  if (modal.classList.contains('hidden')) return;
  
  // 播放关闭动画
  if (modalContent) {
    modalContent.style.animation = 'fadeOut 0.25s ease forwards';
  }
  if (backdrop) {
    backdrop.style.animation = 'fadeOut 0.25s ease forwards';
  }
  
  // 动画结束后真正隐藏
  setTimeout(() => {
    modal.classList.add('hidden');
    // 重置动画样式，以便下次打开
    if (modalContent) {
      modalContent.style.animation = '';
      modalContent.style.pointerEvents = '';
    }
    if (backdrop) {
      backdrop.style.animation = '';
    }
  }, 300);
}

function renderChangelog() {
  const list = refs.changelogList;
  if (!list) return;

  // ===== 更新日志：单一来源 = 其他/更新日志.md（3.1.2 起不再硬编码）=====
  //  · 双击作废之后运行环境一定是 http，fetch 一定可用 —— 所以不需要快照、
  //    不需要哈希、也不存在"忘了同步"这回事。改 md → 刷新页面 → 游戏里就是新的。
  //  · 中文路径必须 encodeURI：文件名里的括号 / # / 空格都可能让请求打到别处。
  //  · 解析失败只影响本面板，绝不把异常抛到全局（日志面板坏掉是小事，带崩开局是大事）。
  list.innerHTML = '<div style="text-align:center;padding:20px;color:var(--muted);">正在读取更新日志…</div>';

  fetch(encodeURI('其他/更新日志.md'), { cache: 'no-store' })
    .then(function (resp) {
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      return resp.text();
    })
    .then(function (text) {
      renderChangelogMarkdown(text);
    })
    .catch(function (err) {
      console.warn('[更新日志] 读取失败：', err);
      if (!refs.changelogList) return;
      refs.changelogList.innerHTML = '<div style="text-align:center;padding:20px;color:var(--muted);">日志读取失败（检查更新日志文件 其他/更新日志.md 是否存在）</div>';
    });
}

function renderChangelogMarkdown(text) {
  const list = refs.changelogList;
  if (!list) return;

  const 版本行 = /^##\s+(.+?)\s*$/;
  const 条目行 = /^\s*[-*]\s+(.+?)\s*$/;
  const 版本们 = [];
  let 当前 = null;

  String(text || '').split(/\r?\n/).forEach(function (line) {
    const m = 版本行.exec(line);
    if (m) {
      当前 = { 标题: m[1], 条目: [] };
      版本们.push(当前);
      return;
    }
    const m2 = 条目行.exec(line);
    if (m2 && 当前) 当前.条目.push(m2[1]);
  });

  list.innerHTML = '';
  if (!版本们.length) {
    list.innerHTML = '<div style="text-align:center;padding:20px;color:var(--muted);">📖 暂无更新日志</div>';
    return;
  }

  // 用 DOM 节点拼，不拼 HTML 字符串：日志是手写文件，不该有被当成标签解析的机会
  const frag = document.createDocumentFragment();
  版本们.forEach(function (ver) {
    const div = document.createElement('div');
    div.className = 'changelog-item';
    const span = document.createElement('span');
    span.className = 'version';
    span.textContent = ver.标题;
    div.appendChild(span);
    const ul = document.createElement('ul');
    ver.条目.forEach(function (条目) {
      const li = document.createElement('li');
      li.textContent = 条目.replace(/`/g, '');
      ul.appendChild(li);
    });
    div.appendChild(ul);
    frag.appendChild(div);
  });
  list.appendChild(frag);
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    refs = 全部.refs;
  });

  // ── 对外只暴露这一个对象 ──
  ns.更新日志 = {
    openChangelogModal: openChangelogModal,
    closeChangelogModal: closeChangelogModal,
    renderChangelog: renderChangelog,
    renderChangelogMarkdown: renderChangelogMarkdown
  };
})(window.深渊);
