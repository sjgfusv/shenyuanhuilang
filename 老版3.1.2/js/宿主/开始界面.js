// 模块：开始界面   职责：开始 / 继续 / 难度选择 / Canvas 粒子背景 / 全局视觉特效
// 依赖：设置、存档     暴露：深渊.开始界面
// 事件：订阅 — 发布 开局

window.深渊 = window.深渊 || {};
(function (ns) {
  'use strict';
  // ── 外部符号前向声明：值由 js/启动/装载.js 在全部模块就位后统一填入 ──
  var initGame;
  ns._外部["开始界面"] = ["initGame"];

  /* ===== 以下为 主程序.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

function initStartScreenFX(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  if (canvas._abyssFxInited) return;
  canvas._abyssFxInited = true;

  const ctx = canvas.getContext('2d');
  const startScreen = document.getElementById('startScreen');
  const glow = document.getElementById('startCursorGlow');
  const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  let W = 0, H = 0, DPR = 1;
  let rafId = 0;
  let lastT = 0;
  let running = false;
  let shootingTimer = 3;
  let shooting = null;
  let hiddenSince = -1;

  // 指针位置（平滑值用于粒子力场，原始值用于光晕瞬移）
  const pointer = { x: -9999, y: -9999, active: false };
  const pointerRaw = { x: -9999, y: -9999 };

  // 颜色统一存 rgb 三元组字符串，便于拼 rgba()
  const C = {
    cyan: '95,208,224',
    purple: '154,142,240',
    gold: '240,208,106',
    white: '255,255,255'
  };
  const COLORS = [C.cyan, C.purple, C.gold, '143,227,240', '185,175,247'];

  const stars = [];
  const dusts = [];
  const rises = [];
  const bursts = [];
  const rings = [];

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function wrap(v, max, pad) { return v < -pad ? v + max + pad * 2 : (v > max + pad ? v - max - pad * 2 : v); }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function makeStar() {
    return {
      x: rand(0, W), y: rand(0, H),
      r: rand(0.6, 1.9),
      tw: rand(0.5, 2.5),
      ph: rand(0, Math.PI * 2),
      alpha: rand(0.3, 0.9),
      parallax: rand(0.03, 0.14),
      color: Math.random() < 0.72 ? C.white : pick([C.cyan, C.purple])
    };
  }

  function makeDust() {
    return {
      x: rand(0, W), y: rand(0, H),
      r: rand(1.6, 4.6),
      vx: rand(-10, 10), vy: rand(-8, 8),
      alpha: rand(0.15, 0.45),
      parallax: rand(0.2, 0.4),
      color: pick(COLORS),
      pulse: rand(0.6, 1.8),
      pulsePh: rand(0, Math.PI * 2)
    };
  }

  function makeRise() {
    return {
      x: rand(0, W), y: rand(H + 20, H + 80),
      r: rand(1, 2.8),
      speed: rand(16, 55),
      sway: rand(0.4, 1.4),
      swayPh: rand(0, Math.PI * 2),
      alpha: rand(0.3, 0.75),
      parallax: rand(0.05, 0.15),
      color: pick(COLORS)
    };
  }

  const STAR_N = isTouch ? 70 : 130;
  const DUST_N = isTouch ? 18 : 38;
  const RISE_N = isTouch ? 12 : 24;

  function seed() {
    stars.length = 0; dusts.length = 0; rises.length = 0;
    for (let i = 0; i < STAR_N; i++) stars.push(makeStar());
    for (let i = 0; i < DUST_N; i++) dusts.push(makeDust());
    for (let i = 0; i < RISE_N; i++) rises.push(makeRise());
  }

  // ===== 交互 =====
  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    pointerRaw.x = e.clientX - rect.left;
    pointerRaw.y = e.clientY - rect.top;
    if (!pointer.active) { pointer.x = pointerRaw.x; pointer.y = pointerRaw.y; }
    pointer.active = true;
  }

  function onPointerLeave() {
    pointer.active = false;
    pointer.x = -9999; pointer.y = -9999;
  }

  function onPointerDown(e) {
    if (!startScreen || startScreen.classList.contains('hidden')) return;
    const rect = canvas.getBoundingClientRect();
    burstAt(e.clientX - rect.left, e.clientY - rect.top);
  }

  // 点击处迸发彩色粒子 + 扩散冲击波
  function burstAt(x, y) {
    const n = isTouch ? 8 : 14;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(60, 240);
      bursts.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        r: rand(1, 2.6),
        life: 1,
        decay: rand(1.2, 2.2),
        color: pick(COLORS)
      });
    }
    rings.push({ x: x, y: y, r: 6, life: 1, decay: 1.1, color: pick([C.cyan, C.purple]) });
  }

  // ===== 主循环 =====
  function updatePointer(dt) {
    if (!pointer.active) return;
    pointer.x += (pointerRaw.x - pointer.x) * Math.min(1, dt * 12);
    pointer.y += (pointerRaw.y - pointer.y) * Math.min(1, dt * 12);
    if (glow) {
      glow.classList.add('visible');
      glow.style.transform = 'translate(' + (pointerRaw.x - 210) + 'px,' + (pointerRaw.y - 210) + 'px)';
    }
  }

  function step(now) {
    if (!running) return;
    rafId = requestAnimationFrame(step);

    // 屏幕隐藏：让爆散动画播完再彻底停止
    if (startScreen && startScreen.classList.contains('hidden')) {
      if (hiddenSince < 0) hiddenSince = now;
      if (now - hiddenSince > 600) { stop(); return; }
    } else {
      hiddenSince = -1;
    }

    const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0.016);
    lastT = now;
    const t = now / 1000;

    updatePointer(dt);
    ctx.clearRect(0, 0, W, H);
    const px = pointer.active ? (pointer.x - W / 2) : 0;
    const py = pointer.active ? (pointer.y - H / 2) : 0;

    // ---- 深空星（视差闪烁） ----
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const tw = reduceMotion ? 1 : (0.55 + 0.45 * Math.sin(t * s.tw + s.ph));
      const x = wrap(s.x + px * s.parallax, W, 4);
      const y = wrap(s.y + py * s.parallax, H, 4);
      ctx.globalAlpha = s.alpha * tw;
      ctx.fillStyle = 'rgb(' + s.color + ')';
      ctx.beginPath();
      ctx.arc(x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ---- 萤火尘埃（漂移 + 鼠标斥力） ----
    for (let i = 0; i < dusts.length; i++) {
      const d = dusts[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const dx = d.x - pointer.x, dy = d.y - pointer.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const repel = 90;
      if (pointer.active && dist < repel && dist > 0.01) {
        const f = (1 - dist / repel) * 260 * dt;
        d.x += (dx / dist) * f;
        d.y += (dy / dist) * f;
      }
      d.x = wrap(d.x, W, 20);
      d.y = wrap(d.y, H, 20);
      const ox = px * d.parallax, oy = py * d.parallax;
      const a = d.alpha * (reduceMotion ? 1 : 0.55 + 0.45 * Math.sin(t * d.pulse + d.pulsePh));
      const g = ctx.createRadialGradient(d.x + ox, d.y + oy, 0, d.x + ox, d.y + oy, d.r * 3);
      g.addColorStop(0, 'rgba(' + d.color + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + d.color + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(d.x + ox, d.y + oy, d.r * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- 上浮光粒（保留原有上浮感，带发光与斥力） ----
    ctx.shadowBlur = 8;
    for (let i = 0; i < rises.length; i++) {
      const r = rises[i];
      r.swayPh += dt * r.sway;
      r.y -= r.speed * dt;
      r.x += Math.sin(r.swayPh) * 18 * dt;
      if (r.y < -12) { r.y = H + 12; r.x = rand(0, W); }
      const dx = r.x - pointer.x, dy = r.y - pointer.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const repel = 80;
      if (pointer.active && dist < repel && dist > 0.01) {
        const f = (1 - dist / repel) * 300 * dt;
        r.x += (dx / dist) * f;
        r.y += (dy / dist) * f;
      }
      const ox = px * r.parallax, oy = py * r.parallax;
      const a = r.alpha * (reduceMotion ? 1 : 0.6 + 0.4 * Math.sin(t * 1.6 + r.swayPh));
      ctx.shadowColor = 'rgba(' + r.color + ',0.85)';
      ctx.fillStyle = 'rgba(' + r.color + ',' + a.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(r.x + ox, r.y + oy, r.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    // ---- 流星（随机划过：终点固定在屏幕内，全程可见，长时间渐隐熄灭） ----
    if (!reduceMotion) {
      shootingTimer -= dt;
      if (!shooting && shootingTimer <= 0) {
        // 起点：屏幕外上方或侧边（缓缓滑入画面）
        const sx = Math.random() < 0.5 ? rand(-140, W * 0.25) : rand(W * 0.75, W + 140);
        const sy = rand(-140, H * 0.2);
        // 终点：屏幕内随机点 → 流星必然在画面内滑完全程并完成熄灭，
        // 速度由 (终点-起点)/总时长 决定，不可能滑出屏幕“骤然消失”。
        const ex = rand(W * 0.2, W * 0.8);
        const ey = rand(Math.max(sy, H * 0.2), H * 0.85);
        const dur = rand(5.5, 7);        // 完整生命周期 5.5-7 秒
        shooting = {
          x: sx, y: sy,
          vx: (ex - sx) / dur, vy: (ey - sy) / dur,
          dur: dur, age: 0,
          fadeIn: 0.5,                   // 淡入 0.5 秒渐亮
          fadeStart: 0.55                // 滑行进度超过 55% 后开始熄灭，占后 45%（约 2.5-3 秒）
        };
        shootingTimer = rand(2.5, 6);
      }
      if (shooting) {
        shooting.age += dt;
        shooting.x += shooting.vx * dt;
        shooting.y += shooting.vy * dt;
        // alpha 包络：0.5s 淡入 → 全亮 → 后 45% 时间平滑熄灭（移除时 alpha 已为 0，无消失感）
        let alpha = 1;
        if (shooting.age < shooting.fadeIn) {
          alpha = shooting.age / shooting.fadeIn;
        } else {
          const prog = (shooting.age - shooting.fadeIn) / (shooting.dur - shooting.fadeIn);
          if (prog > shooting.fadeStart) {
            alpha = Math.max(0, (1 - prog) / (1 - shooting.fadeStart));
          }
        }
        const sx = shooting.x - shooting.vx * 0.32;
        const sy = shooting.y - shooting.vy * 0.32;
        const lg = ctx.createLinearGradient(sx, sy, shooting.x, shooting.y);
        lg.addColorStop(0, 'rgba(185,220,255,0)');
        lg.addColorStop(1, 'rgba(235,248,255,' + (0.95 * alpha).toFixed(3) + ')');
        ctx.strokeStyle = lg;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(shooting.x, shooting.y);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * alpha).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(shooting.x, shooting.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
        // 生命周期结束移除（此刻 alpha 已降到 0，完全透明）
        if (shooting.age >= shooting.dur) shooting = null;
      }
    }

    // ---- 点击爆散 ----
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.life -= b.decay * dt;
      if (b.life <= 0) { bursts.splice(i, 1); continue; }
      b.vy += 90 * dt;
      b.vx *= (1 - 1.8 * dt);
      b.vy *= (1 - 1.8 * dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const a = Math.min(1, b.life * 1.6);
      ctx.shadowBlur = 10;
      ctx.shadowColor = 'rgba(' + b.color + ',0.9)';
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(' + b.color + ',1)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (1 + (1 - b.life) * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }

    // ---- 冲击波光晕（点击扩散：内部柔光 + 宽光晕环 + 亮核环） ----
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i];
      rg.life -= rg.decay * dt;
      if (rg.life <= 0) { rings.splice(i, 1); continue; }
      rg.r += 280 * dt;
      const a = Math.max(0, Math.min(1, rg.life * 1.3));   // 亮度随寿命平滑淡出
      // 1) 内部柔光：扩散波内部淡淡的填充，增加体积感
      const inner = ctx.createRadialGradient(rg.x, rg.y, 0, rg.x, rg.y, rg.r * 1.1);
      inner.addColorStop(0, 'rgba(' + rg.color + ',' + (a * 0.10).toFixed(3) + ')');
      inner.addColorStop(0.75, 'rgba(' + rg.color + ',' + (a * 0.06).toFixed(3) + ')');
      inner.addColorStop(1, 'rgba(' + rg.color + ',0)');
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r * 1.1, 0, Math.PI * 2);
      ctx.fill();
      // 2) 外层光晕环：宽、淡，形成厚实的光圈
      ctx.globalAlpha = a * 0.30;
      ctx.strokeStyle = 'rgba(' + rg.color + ',1)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
      // 3) 亮核环：窄、亮，轮廓清晰
      ctx.globalAlpha = a;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastT = 0;
    resize();
    if (!reduceMotion) shootingTimer = rand(1.5, 3);
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    if (startScreen) {
      startScreen.removeEventListener('mousemove', onPointerMove);
      startScreen.removeEventListener('mouseleave', onPointerLeave);
      startScreen.removeEventListener('pointerdown', onPointerDown);
    }
    if (glow) glow.classList.remove('visible');
    // 清空粒子，释放内存
    stars.length = 0; dusts.length = 0; rises.length = 0;
    bursts.length = 0; rings.length = 0; shooting = null;
  }

  // ===== 绑定事件 =====
  if (!isTouch && startScreen) {
    startScreen.addEventListener('mousemove', onPointerMove, { passive: true });
    startScreen.addEventListener('mouseleave', onPointerLeave);
  }
  if (startScreen) startScreen.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('resize', resize);

  seed();
  start();
  // 暴露调试/测试句柄
  canvas._abyssFx = {
    isRunning: function() { return running; },
    stop: stop,
    start: start
  };
}

function startGameDirectly() {
  console.log('🚀 直接启动游戏');
  // 直接调用 initGame，它会处理存档加载、迁移和初始化
  initGame();
}

function initVisualEffects() {
  // --- 1. 生成星星（180颗） ---
  const starsLayer = document.getElementById('starsLayer');
  if (starsLayer) {
    const starCount = 180;
    for (let i = 0; i < starCount; i++) {
      const star = document.createElement('div');
      const sizeClass = Math.random() < 0.6 ? 'small' : (Math.random() < 0.7 ? 'medium' : 'large');
      star.className = `star ${sizeClass}`;
      star.style.left = Math.random() * 100 + '%';
      star.style.top = Math.random() * 100 + '%';
      star.style.setProperty('--duration', (2 + Math.random() * 4) + 's');
      star.style.setProperty('--min-opacity', (0.1 + Math.random() * 0.3));
      star.style.setProperty('--max-opacity', (0.6 + Math.random() * 0.4));
      star.style.animationDelay = (Math.random() * 6) + 's';
      starsLayer.appendChild(star);
    }
  }

  // --- 2. 生成漂浮粒子（25个） ---
  const particleContainer = document.getElementById('particleContainer');
  if (particleContainer) {
    const particleCount = 25;
    for (let i = 0; i < particleCount; i++) {
      const particle = document.createElement('div');
      particle.className = 'float-particle';
      const size = 4 + Math.random() * 10;
      particle.style.width = size + 'px';
      particle.style.height = size + 'px';
      particle.style.left = Math.random() * 100 + '%';
      particle.style.top = Math.random() * 100 + '%';
      particle.style.setProperty('--float-duration', (12 + Math.random() * 18) + 's');
      particle.style.setProperty('--float-delay', (Math.random() * 15) + 's');
      particle.style.setProperty('--fx', (50 + Math.random() * 200) * (Math.random() > 0.5 ? 1 : -1) + 'px');
      particle.style.setProperty('--fy', (50 + Math.random() * 200) * (Math.random() > 0.5 ? 1 : -1) + 'px');
      particleContainer.appendChild(particle);
    }
  }

  // --- 3. 鼠标辉光 ---
  let glow = document.getElementById('mouseGlow');
  if (!glow) {
    glow = document.createElement('div');
    glow.id = 'mouseGlow';
    document.body.appendChild(glow);
  }
  let mouseX = -9999,
      mouseY = -9999;

  const updateGlow = (x, y) => {
    mouseX = x;
    mouseY = y;
    glow.style.left = mouseX + 'px';
    glow.style.top = mouseY + 'px';
  };

  document.addEventListener('mousemove', (e) => {
    updateGlow(e.clientX, e.clientY);
  });

  document.addEventListener('touchmove', (e) => {
    const touch = e.touches[0];
    if (touch) {
      updateGlow(touch.clientX, touch.clientY);
    }
  }, { passive: true });

  // 鼠标离开窗口时淡出辉光
  document.addEventListener('mouseleave', () => {
    glow.style.opacity = '0';
  });
  document.addEventListener('mouseenter', () => {
    glow.style.opacity = '1';
  });

  console.log('视觉特效已加载');
}

  // ── 外部符号接线（两阶段：全部模块装载完成后由 js/启动/装载.js 统一调用）──
  ns._待接线.push(function (全部) {
    initGame = 全部.initGame;
  });

  // ── 对外只暴露这一个对象 ──
  ns.开始界面 = {
    initStartScreenFX: initStartScreenFX,
    startGameDirectly: startGameDirectly,
    initVisualEffects: initVisualEffects
  };
})(window.深渊);
