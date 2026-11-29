// 模块：表现2D/相机   职责：跟随 / 拖动 / 边界夹取 / 横厅与竖塔两套
// 依赖：无     暴露：深渊.表现2D.相机
// 事件：订阅 — 发布 无

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var TOGGLES, clamp;
  P._外部["相机"] = ["TOGGLES","clamp"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    TOGGLES = 表.TOGGLES;
    clamp = 表.clamp;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /** 这个指针该不该进入拖动（面板 / 编辑模式 / 小地图上都不要） */
  canStartDrag: function () {
      if (TOGGLES.dragView === 'off') return false;
      if (this.editMode) return false;
      if (this.panelOverlayOpen()) return false;
      if (!this.running) return false;
      return true;
    },
  beginDragCandidate: function (p) {
      if (!this.canStartDrag()) return false;
      // 同一时间只允许一个拖动会话：第二根手指按在空白处不该抢走第一根的会话
      // （否则第一根的 pointermove 会因为 id 不匹配而失效，表现是"拖一半不动了"）
      if (this.drag) return false;
      // 只认左键（触摸没有 button）：右键 / 中键拖动不做视角平移
      if (p.pointerType !== 'touch' && p.button !== undefined && p.button !== 0) return false;
      // 触摸端：摇杆容错半径内一律不算空白（与 hitTouchButton 的判定一致）
      if (this.isTouch && this.hitTouchButton(p)) return false;
      // 小地图上按下不拖（它是显示件，不是拖拽把手；避免"抓着地图把镜头拖跑"）
      if (this.minimapWrap && this.minimapWrap.visible && this.hitMinimapRect(p)) return false;
      if (this.hitStaticHudPanel(p)) return false;
      var cam = this.cameras.main;
      if (!cam) return false;
      var touch = (p.pointerType === 'touch') || (p.pointerType === undefined && p.wasTouch);
      this.drag = {
        id: p.id, touch: !!touch,
        sx: p.x, sy: p.y, cx: p.x, cy: p.y,
        // 基准 = 按下时的滚动量（不是激活时的：激活前的 8px 位移属于这次拖动）
        baseX: cam.scrollX, baseY: cam.scrollY,
        active: false,
        threshold: touch ? 14 : 8
      };
      return true;
    },
    /** 超过阈值 → 真正进入拖动：把相机从"跟随"手里接过来 */
  activateDrag: function () {
      var dg = this.drag, cam = this.cameras.main;
      if (!dg || dg.active || !cam) return;
      dg.active = true;
      this._dragActive = true;
      cam.stopFollow();
      cam.setDeadzone(0, 0);          // 拖动期间死区没有意义（相机只听指针）
      cam.setFollowOffset(0, 0);
      this.updateDragScroll();
      if (typeof this.showMinimap === 'function') this.showMinimap();
    },
    /**
     * 拖动位移 → 相机滚动量（每帧都调：指针不动时也要保证相机不被跟随抢回）
     * 贴边时修正基准，等价于"贴着墙走"。
     */
  updateDragScroll: function () {
      var dg = this.drag, cam = this.cameras.main;
      if (!dg || !dg.active || !cam) return;
      var W = this.scale.width, H = this.scale.height;
      var rect = this.camBoundsRect();
      var minX = rect.x, maxX = Math.max(minX, rect.x + rect.w - W);
      var minY = rect.y, maxY = Math.max(minY, rect.y + rect.h - H);
      if (this._verticalRoom) { minX = 0; maxX = 0; }   // 竖塔横向无处可滚
      var ddx = dg.cx - dg.sx, ddy = dg.cy - dg.sy;
      var wantX = dg.baseX + ddx, wantY = dg.baseY + ddy;
      var sx = clamp(wantX, minX, maxX);
      var sy = clamp(wantY, minY, maxY);
      if (sx !== wantX) dg.baseX = sx - ddx;
      if (sy !== wantY) dg.baseY = sy - ddy;
      cam.scrollX = sx;
      cam.scrollY = sy;
    },
    /** 松手：260ms 内平滑回到跟随（横厅用更大的跟随 lerp，竖塔交给手动插值） */
  beginCameraReturn: function () {
      this._dragActive = false;
      var cam = this.cameras.main;
      if (!cam) return;
      var now = this.time.now;
      this._dragReturn = { until: now + 260 };
      // 3.1 · B2：松手 900ms 后小地图淡出（拖动是临时查看，不是常驻面板）
      if (typeof this.hideMinimap === 'function') this.hideMinimap(900);
      if (this._verticalRoom) return;   // updateTowerCamera 每帧收敛，本身就是回位
      if (this.hero) cam.startFollow(this.hero, true, 0.32, 0.32);
    },
    /** 清掉拖动状态；restoreCamera=true 时把相机还回跟随 / 竖塔插值 */
  cancelDrag: function (restoreCamera) {
      this.drag = null;
      this._dragActive = false;
      this._dragReturn = null;
      if (typeof this.hideMinimap === 'function') this.hideMinimap(0);
      if (!restoreCamera) return;
      var cam = this.cameras.main;
      if (!cam || !this.ready) return;
      if (this._verticalRoom) { this.updateTowerCamera(1); return; }
      // 横厅：无论 running 是什么状态都要把跟随装回去 —— 只在 running 时恢复的话，
      // 在"暂停 / 死亡面板"里取消拖动会留下一个 stopFollow 的相机，松手后再也不跟随
      if (this.hero) {
        cam.startFollow(this.hero, true, 0.12, 0.12);
        this.applyCameraFollow();
      }
    },
    /**
     * 相机边界：纵向留出跟随余量
     * ------------------------------------------------------------
     * 原来写死 setBounds(0, 0, levelWidth, H)：边界高度 == 视口高度 → scrollY 恒为 0，
     * 相机纵向一点都不能动（既谈不上"跟随"，跳上台阶也看不见人）。
     * 现在留「安全线 + 大半个屏高」的余量，纵向跟随（含满蓄力跳）都有空间走。
     */
  applyCameraBounds: function () {
      var H = this.scale.height;
      var head = this.hudSafeTop() + Math.round(H * 0.8);
      this._camHeadroom = head;
      // 竖塔：纵向余量**不需要**（那套 −head … +head 是给横厅"往上跳也看得见"的），
      // 竖塔的每一个像素纵向空间都是有效房间 —— 世界从 0 到井底，相机滚完整个深度。
      if (this._verticalRoom) {
        var bottom = this.groundY + 96;
        this.physics.world.setBounds(0, -200, this.levelWidth, bottom + 400);
        this.cameras.main.setBounds(0, 0, this.levelWidth, bottom);
        // 3.1：拖动夹取 / 小地图的世界矩形都读这一份（"能拖到哪"与"画到哪"必须一致）
        this._camBoundsRect = { x: 0, y: 0, w: this.levelWidth, h: bottom };
        return;
      }
      this.physics.world.setBounds(0, -600, this.levelWidth, H + 1200);
      this.cameras.main.setBounds(0, -head, this.levelWidth, H + head);
      this._camBoundsRect = { x: 0, y: -head, w: this.levelWidth, h: H + head };
    },
    /** 当前相机边界的纯数据矩形（拖动夹取 / 小地图映射的唯一来源） */
  camBoundsRect: function () {
      if (this._camBoundsRect) return this._camBoundsRect;
      var H = this.scale.height;
      return { x: 0, y: 0, w: this.levelWidth || this.scale.width, h: H };
    },
    /**
     * 竖塔相机（3.0 批5 · §2.9 第 4 项）
     * ------------------------------------------------------------
     * 横厅是"横纵都跟、带死区、带跟随偏移"；竖塔要的是**横向锁定 + 纵向跟随**。
     * 横向锁定的实现不是特判 —— 而是 `levelWidth === 视口宽`，
     * 相机在 x 方向**无处可滚**（scrollX 恒 0），这就是"转 90°"的定义。
     * 纵向则手动 lerp：把主角固定放在屏幕的 anchor 处（手机上约 50%，
     * 也就是 HUD 下沿再往下一点），于是下方总是多看得见一截 —— 那是前进方向。
     * @param {number} [lerp] 省略时用 0.16（每帧收敛）；传 1 = 立刻到位
     */
  updateTowerCamera: function (lerp) {
      var cam = this.cameras.main, h = this.hero;
      if (!cam || !h || !this._verticalRoom) return;
      var H = this.scale.height;
      // anchor：主角在屏幕上的固定高度。手机 H=360 时 hudSafeTop≈157，
      // 取 max(安全线下 60, 50%) —— 再往上就钻 HUD，再往下就看不见脚下。
      var anchor = Math.max(this.hudSafeTop() + 60, Math.round(H * 0.5));
      anchor = Math.min(anchor, H - 90);
      var top = 0;
      var bottom = Math.max(top, this.groundY + 96 - H);
      var target = clamp(h.y - anchor, top, bottom);
      var k = (typeof lerp === 'number') ? lerp : 0.16;
      cam.scrollX = 0;
      cam.scrollY = (k >= 1) ? target : cam.scrollY + (target - cam.scrollY) * k;
    },
    /**
     * 相机跟随参数：纵向死区 + 跟随偏移
     * ------------------------------------------------------------
     * 目标：相机跟着主角上下左右动，而主角**始终整段落在屏幕里、且不缩到 HUD 后面**。
     *
     * 死区是居中于屏幕的（上沿 = H/2 − dz/2），小屏上做不到「上沿 ≥ 安全线 + 身高」
     * （H=360 时居中上沿最多到 180，而需要 221）——所以叠加**跟随偏移**：
     * setFollowOffset(0, offY) 让「参与死区判定的点」比主角高 offY，
     * 于是主角实际被允许出现的屏幕区间整体下移。合成后：
     *     可站区间 = [ offY + H/2 − dz/2 , offY + H/2 + dz/2 ]
     * 两条硬约束：
     *   ① 上沿 ≥ 安全线 + 可视身高 + 4   → 头顶永远不在 HUD 后面
     *   ② 下沿 ≤ 屏幕高 − 28             → **脚底永远在屏幕内**
     * ② 是第一版漏掉的，真机上被它坑得很惨：区间下沿跑到屏幕外（370 > 334）时，
     * 死区失去"把镜头拉回来"的能力 —— 镜头被台阶顶上去后，人落地了镜头也不下来，
     * 表现为「站在地上只能看到头以上的画面，身体和地面全在屏幕外」（实测 scrollY=−132）。
     * 所以先把 dz 压到「整段区间放得进屏幕」，再据此反算 offY。
     */
  applyCameraFollow: function () {
      var cam = this.cameras.main;
      if (!cam) return;
      var H = this.scale.height;
      var hh = ((this.hero && this.hero.displayHeight) || 64) * 0.82;
      var bandTop = Math.round(this.hudSafeTop() + hh + 4);   // 约束①
      var bandBottomMax = H - 28;                              // 约束②
      var dz = Math.max(60, Math.min(Math.round(H * 0.45), bandBottomMax - bandTop));
      var offY = Math.round(bandTop - (H / 2 - dz / 2));
      // 横向死区（第 12 条："走起来画面一抽一抽的"）
      // ------------------------------------------------------------
      // 原来写死 `this.scale.width * 0.3`：桌面 1908 宽时死区有 **572px**，
      // 主角可以在屏幕上"自由滑动"近 300px 而相机纹丝不动；一碰死区边缘，相机才以
      // lerp 0.12 开始追。于是持续行走时是「相机不动 → 突然启动 → 追上 → 又不动」
      // 的循环，视觉上就是画面一顿一顿地抽。
      // 收窄到 ~6%（并夹在 24~90px）：既能吸收攻击 / 受击时的微小位移，
      // 又让持续行走时相机**连续**跟随。
      // ⚠️ 纵向死区 dz 一个字都不动 —— P0 那套结论解决的是"人躲进 HUD / 脚底出画"，
      //    与横向无关；用户也明确要求"不影响相机现有跟随功能"。
      var dzX = Math.max(24, Math.min(Math.round(this.scale.width * 0.06), 90));
      cam.setDeadzone(dzX, dz);
      cam.setFollowOffset(0, offY);
      this._camFollowOffsetY = offY;
      this._camBand = [bandTop, Math.round(offY + H / 2 + dz / 2)];
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.相机 = {
    方法集: 方法集
  };
  for (var __k in P["相机"]) {
    if (Object.prototype.hasOwnProperty.call(P["相机"], __k)) P._符号表[__k] = P["相机"][__k];
  }
  P._模块.push("相机");
  P._接线.push(function (表) {
    TOGGLES = 表.TOGGLES;
    clamp = 表.clamp;
  });

})(window.深渊, window.深渊.表现2D);
