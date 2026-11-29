// 模块：表现2D/房间生成   职责：分支地图 / 四种地形骨架 / 出生点与门 / 平台与地形
// 依赖：引擎壳     暴露：深渊.表现2D.房间生成
// 事件：订阅 楼层下发 — 发布 房间装配完成

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var CHARGE, GRAVITY, HOST, MECHANIC, STRENGTH_POTION, TEX,
      TOGGLES, bgmForRoom, callBridge, clamp, nonCombatRoom, ri,
      rnd, setBgmScene, sfx, state;
  P._外部["房间生成"] = ["CHARGE","GRAVITY","HOST","MECHANIC","STRENGTH_POTION","TEX","TOGGLES","bgmForRoom","callBridge","clamp","nonCombatRoom","ri","rnd","setBgmScene","sfx","state"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    CHARGE = 表.CHARGE;
    GRAVITY = 表.GRAVITY;
    HOST = 表.HOST;
    MECHANIC = 表.MECHANIC;
    STRENGTH_POTION = 表.STRENGTH_POTION;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    bgmForRoom = 表.bgmForRoom;
    callBridge = 表.callBridge;
    clamp = 表.clamp;
    nonCombatRoom = 表.nonCombatRoom;
    ri = 表.ri;
    rnd = 表.rnd;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
    state = 表.state;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

  // 竖塔（3.0 议题二 · §2.4「把房间转 90°」）
  // ------------------------------------------------------------
  // 横厅：房间是横向长条、只有一层地面、相机横向滚。
  // 竖塔：宽度锁**一屏**（横向完全不滚）、长度搬到 y 轴（roomDepth）、
  //       每 220px 一层**完整楼板**、相机纵向滚、左右两面真墙。
  // 这不是"多堆几个浮台"，是把整个关卡坐标系旋转 90°。
  //
  // 为什么层距是 220（§2.5 的验算，实测参数在下面）：
  //   手机横屏可用战斗区只有 H − hudSafeTop ≈ 200px，层距超过 240 就是"盲跳下一层"；
  //   满蓄力跳高 = 1150² / (2 × 1700) ≈ 389px > 220 → 能一层层往上爬回去，
  //   但 389 < 440（两层）→ 一次只能爬一层，这正是"能回头补漏"的前提。
  //   层间净空 = 220 − 28（楼板视觉厚）= 192px > 玩家 64 + 守卫 60 = 124 ✓
var TOWER = {
    step: 220,        // 层距：相邻楼板顶面（= 碰撞面）的间距
    topPad: 200,      // 第 1 层楼板之上留的空白（出生点 + HUD 下沿）
    wallPx: 24,       // 左右墙厚度
    dropVy: 120,      // 穿层初速：220ms 内约下落 67px，刚穿楼板、远不到下一层
    dropMs: 220,      // 穿层窗口（到点强制恢复碰撞 = "一次只下一层"）
    depthBase: 1400,  // 房间深 = min(depthBase + floor × depthStep, depthMax)
    depthStep: 90,
    depthMax: 2200,
    // 批7：敌人穿层追击 —— 回退开关 towerEnemyChase:false 即整条关掉（§2.11）
    enemyChase: true,
    dropCooldown: 1200,   // 同一只怪两次穿层之间的冷却（错开落地，井底不堆叠）
    /* 3.0.2 · §1.7：竖塔的远程比例
       作者实机：法师站上一层用「闪避 + 普攻」能无伤清完整座塔 —— 因为近战的扑击
       跳不到 220 的上一层（见 RHYTHM.pounceSpeedYTower 的验算）。
       只把扑击垫高还不够：怪站下层起跳的这段时间，远程英雄正好在打它。
       所以竖塔里让**每层那只怪**有 30% 概率是远程 / 投掷单位 —— 站着不动
       永远有弹道压力，而不只是"它跳上来才危险"。 */
    rangedChance: 0.30,
  };

var PIT = {
    dmgPct: { easy: 0.04, normal: 0.07, hard: 0.10, hell: 0.12, custom: 0.07 },
    triggerY: 220,    // 掉到 groundY + 220 以下 → 判定坠落
    invuln: 600,      // 传送后无敌
    lock: 500         // 防连续触发的锁
  };

var SKELETON = {
    mode: 'skeleton',
    // 已启用的骨架：P0 只有平厅；P3 加入双层 / 断桥；3.0 批9 加入竖塔
    enabled: ['flat', 'double', 'bridge', 'vertical'],
    // 目标分布（第 16 层以后）。真正的分布按层数走 skeletonWeightTable()
    // 3.0.2 · §1.6：35/30/20/15 → 30/25/17/28（竖塔从"偶尔"变成"常见"）
    weights: { flat: 30, double: 25, bridge: 17, vertical: 28 },
    names: { flat: '平厅', double: '双层', bridge: '断桥', vertical: '竖塔' },
    // 3.0 批9 的回退开关（§2.11 / §3.x）：把 vertical 从 enabled 里摘掉即"不出现竖塔"
    vertical: 'on',     // 'on' | 'off'
    /* 3.0.2 · §1.6：竖塔保底
       作者实机打到第 15 层只见过 1 次竖塔。查了权重表：第 6~15 层 8% × 10 层
       = 期望 0.8 次 —— **"只遇到 1 次"完全符合设计值，是这个值本来就低**，不是 bug。
       所以两件事一起做：调权重（见 skeletonWeightTable）+ 保底。
       保底 = 连续 verticalPity 次"本来可以抽竖塔却没抽到"，下一次强制给。
       0 = 关闭（只靠权重）。
       ⚠️ 只对真实建房生效：pickSkeleton 的**抽样统计**不传 params.pity，
          否则测试页连抽 600 次会被保底接管（比例全变成 100%）。 */
    verticalPity: 4,
    last: null,        // 调试：最近一次抽签结果
    samples: 0         // 调试：累计抽签次数
  };

var ROOM_OBJECTIVE_TYPES = ['clear', 'arrive', 'collect', 'hold', 'timed'];

  /**
   * 平厅骨架：**纯布局计算**，不创建任何显示对象 / 物理体
   * ------------------------------------------------------------
   * 从原 spawnPlatforms 里原样抽出来的，算法一个字没改：
   *   · 平台数量 = 4 + min(5, floor/2)，非战斗房固定 2 段
   *   · 高度带 = [max(groundY-350, H*0.14), groundY-110]
   *   · 槽位内随机 → 冲突（GAP_X / GAP_Y）就重掷 → 放不下就少一段
   * 抽出来的目的（P0 §3.1）：骨架选择层和骨架实现层解耦，
   * 并且让「分布统计」能脱离 Phaser 直接跑（测试/P0结构地基验证.html）。
   *
   * @param {object} p { floor, nonCombat, viewW, viewH, levelWidth, groundY }
   * @returns {{count:number, topY:number, lowY:number, minLen:number, maxLen:number,
   *            platforms:Array<{x0:number,x1:number,y:number,len:number}>}}
   */
function flatSkeletonLayout(p) {
    var nonCombat = !!p.nonCombat;
    var count = (p.countOverride != null) ? p.countOverride
      : (nonCombat ? 2 : (4 + Math.min(5, Math.floor(p.floor / 2))));
    var H = p.viewH;
    // 平台高度限制在满蓄力跳跃可及范围内（离地约 100~350px）
    // 上限为什么是 H*0.14 而不是 H*0.3：手机横屏 H 只有 360，groundY - 350 早就在屏幕
    // 外面了，真正的上限由 H 决定 —— 写死像素会在最小视口下把平台顶进 HUD。
    var topY = Math.max(p.groundY - 350, H * 0.14);
    var lowY = p.groundY - 110;
    if (lowY < topY + 30) lowY = topY + 30;   // 极矮视口的兜底，别让 rnd(topY, lowY) 反向

    var xMin = p.viewW * 0.35;
    var xMax = Math.max(p.viewW * 0.5, p.levelWidth - 260);
    var span = Math.max(120, xMax - xMin);
    var perSlot = span / Math.max(1, count);
    // 平台长度跟着可用空间伸缩：手机横屏水平方向也紧张，
    // 固定 3~6 格时 4 段平均宽度已经超过整段跨度，一样会互相压上来。
    var usable = Math.floor((perSlot - 20) / 64);
    var maxLen = Math.max(2, Math.min(6, usable));
    var minLen = Math.max(2, Math.min(maxLen, 3));

    // 摆放规则：两段平台只要「水平投影挨着」，高度就必须拉开 GAP_Y，
    // 否则玩家看到的是一个台阶、实际是两层碰撞体，踩上去的位置全靠运气。
    // GAP_Y 必须大于「敌人身高 + 平台厚度」：怪物高约 48、平台体厚 20，净空要够 48，
    // 所以中心间距至少要 68 —— 不然会有一只怪卡在两层平台之间，打不到也出不来。
    var GAP_X = 56;
    var GAP_Y = 68;
    var placed = [];

    for (var i = 0; i < count; i++) {
      var spot = null;
      for (var tries = 0; tries < 48 && !spot; tries++) {
        var len = ri(minLen, maxLen);
        var w = len * 64;
        var y = rnd(topY, lowY);
        var left;
        if (tries < 28) {
          // 前大半数尝试限制在自己的槽位里：先保证水平方向自然散开，
          // 而不是等到冲突了再满地图乱找
          var slotStart = xMin + perSlot * i;
          var slotEnd = Math.max(slotStart, slotStart + perSlot - w);
          left = rnd(slotStart, slotEnd);
        } else {
          // 槽里实在放不下（前一段太长，或者槽太窄）才放开全局
          left = rnd(xMin, Math.max(xMin, xMax - w));
        }
        var hit = false;
        for (var k = 0; k < placed.length; k++) {
          var q = placed[k];
          if (left < q.x1 + GAP_X && q.x0 < left + w + GAP_X &&
              Math.abs(y - q.y) < GAP_Y) { hit = true; break; }
        }
        if (!hit) spot = { x0: left, x1: left + w, y: y, len: len };
      }
      // 挤不下就少放一段 —— 叠成一坨比少一段难看得多，跳上去的判定也说不清
      if (!spot) continue;
      placed.push(spot);
    }

    return { count: count, topY: topY, lowY: lowY, minLen: minLen, maxLen: maxLen, platforms: placed };
  }

var ROOM_TYPES = {
    start:    { name: '入口',     icon: '⌂', fill: 0x3a3a48, line: 0xd8d8e8, center: '#d8d8e8', desc: '本层入口，少量敌人' },
    enemy:    { name: '普通房间', icon: '×', fill: 0x44444f, line: 0x9aa0b0, center: '#c8cede', desc: '普通敌人把守' },
    elite:    { name: '精英房间', icon: '★', fill: 0x24406a, line: 0x4a8ad0, center: '#7ab8ff', desc: '精英守卫 · 金币更多' },
    mirror:   { name: '镜像房间', icon: '◇', fill: 0x412a63, line: 0x9a5ad0, center: '#c79aff', desc: '镜像怪复制你的属性' },
    boss:     { name: 'Boss房间', icon: '☠', fill: 0x661a22, line: 0xd02a3a, center: '#ff8a7a', desc: '层主坐镇 · 击败后深入下一层' },
    treasure: { name: '宝箱房间', icon: '▣', fill: 0x63501c, line: 0xd4a02a, center: '#ffd76a', desc: '无战斗 · 开箱获得金币' },
    shrine:   { name: '祭坛房间', icon: '✚', fill: 0x17524c, line: 0x4ad0c0, center: '#7fe8d8', desc: '无战斗 · 祭坛恢复生命' },
    // --- 并入经典模式时新增的三种（无战斗，走近目标物开画内面板）---
    shop:     { name: '商店房间', icon: '$', fill: 0x1c4a2a, line: 0x4ad07a, center: '#8ae8a8', desc: '无战斗 · 用金币换取补给' },
    rest:     { name: '休整房间', icon: '☾', fill: 0x2a3150, line: 0x6a8ad0, center: '#a8c0ff', desc: '无战斗 · 恢复生命与状态' },
    event:    { name: '事件房间', icon: '?', fill: 0x4a3a1c, line: 0xd0b04a, center: '#ffe8a0', desc: '无战斗 · 未知的际遇' }
  };

var MAP_COLS = 4;

var MAP_ROWS = 3;

  /** 按列分配房间类型（第 1 列偏普通/镜像，第 2 列偏精英） */
function pickRoomType(col) {
    var r = Math.random();
    if (col <= 1) {
      if (r < 0.46) return 'enemy';
      if (r < 0.68) return 'mirror';
      if (r < 0.87) return 'treasure';
      return 'shrine';
    }
    if (r < 0.32) return 'enemy';
    if (r < 0.58) return 'elite';
    if (r < 0.76) return 'mirror';
    if (r < 0.89) return 'treasure';
    return 'shrine';
  }

  /**
   * 生成一层的地图：分支网格 + 相邻连线
   * 保证：入口只有一个、最右列必为 Boss、每个房间都有入口与出路
   */
function generateFloorMap(floor) {
    var nodes = [];
    var cols = [];
    var id = 0;
    function mk(col, row, type) {
      var n = { id: id++, col: col, row: row, type: type, links: [], visited: false, cleared: false };
      nodes.push(n);
      return n;
    }

    var start = mk(0, 1, 'start');
    start.visited = true;
    cols.push([start]);

    var prev = [start];
    for (var c = 1; c < MAP_COLS; c++) {
      var isBossCol = (c === MAP_COLS - 1);
      var rows = [];
      if (isBossCol) {
        rows = [prev[ri(0, prev.length - 1)].row];
      } else {
        prev.forEach(function (n) {
          if (rows.indexOf(n.row) < 0) rows.push(n.row);
          // 每个房间有 55% 概率再分出一条支路
          if (Math.random() < 0.55) {
            var r2 = n.row + (Math.random() < 0.5 ? -1 : 1);
            if (r2 >= 0 && r2 < MAP_ROWS && rows.indexOf(r2) < 0) rows.push(r2);
          }
        });
        if (rows.length > MAP_ROWS) rows = rows.slice(0, MAP_ROWS);
      }
      rows.sort(function (a, b) { return a - b; });
      var col = rows.map(function (r) { return mk(c, r, isBossCol ? 'boss' : pickRoomType(c, floor)); });
      cols.push(col);

      // 连接：上一列每个房间至少有一条出路，且只连相邻行
      prev.forEach(function (n) {
        var cands = col.filter(function (m) { return Math.abs(m.row - n.row) <= 1; });
        if (!cands.length) cands = [col[0]];
        n.links.push(cands[ri(0, cands.length - 1)].id);
      });
      // 本列每个房间都要有人能走到
      col.forEach(function (m) {
        var reachable = prev.some(function (n) { return n.links.indexOf(m.id) >= 0; });
        if (!reachable) {
          var best = prev.slice().sort(function (a, b) {
            return Math.abs(a.row - m.row) - Math.abs(b.row - m.row);
          })[0];
          best.links.push(m.id);
        }
      });
      prev = col;
    }

    // 保底：本层至少要有一个真正的战斗房间
    var mid = cols[1].concat(cols[2] || []);
    var hasFight = mid.some(function (n) {
      return n.type === 'enemy' || n.type === 'elite' || n.type === 'mirror';
    });
    if (!hasFight && mid.length) mid[0].type = 'enemy';

    return { floor: floor, cols: cols, nodes: nodes, current: start };
  }

  /**
   * 给一组列连线（cols = 二维节点数组）
   * 与 generateFloorMap 内联的规则完全一致：相邻列、行号相差 ≤1 才可互通，
   * 且保证「每个房间都有出路」与「每个房间都走得到」。
   * 抽出来是为了让**宿主下发的规划**与原自造地图走同一套连线，不出现两套手感。
   */
function linkCols(cols) {
    for (var c = 1; c < cols.length; c++) {
      var prev = cols[c - 1], col = cols[c];
      if (!prev.length || !col.length) continue;

      // ⚠️ 连线**必须是有约束的**，不能全连
      // ------------------------------------------------------------
      // 全连（每个节点通往下一列的所有房间）看起来"分支很多"，实际上
      // 每一条路都通向同一批房间 —— 玩家选哪条都一样，等于没有选择（用户反馈：
      // "不要把每个房间都连上啊，要让玩家有选择，比如选完敌袭下一个就只能进精英，
      //   不能选择进另一个宝箱房间"）。
      // 正确做法：**每个节点只连 1~2 条出边**，于是"打了哪一间"会真正决定
      // "接下来能去哪一间"——这才是 roguelike 地图的取舍感。
      //
      // 具体规则：
      //   · 每个节点默认只有 **1 条**出边（"进了这间，下一间就定了"）；
      //   · 但**每一列至少有一个节点给 2 条** —— 否则整层一个选择点都没有，
      //     又变回一条直线（起点列只有 1 个节点，所以它天然就是这个分叉点，
      //     玩家一开局就能选方向）；
      //   · 上一列里"哪个节点是分叉点"是随机的 —— 于是"刚才选了哪一间"
      //     会直接影响"这一列还有没有得选"，选择因此有了后果。
      var forkIdx = ri(0, prev.length - 1);
      prev.forEach(function (n, ni) {
        var cands = col.filter(function (m) { return Math.abs(m.row - n.row) <= 1; });
        if (!cands.length) cands = [col[0]];
        var want = (ni === forkIdx && cands.length > 1) ? 2 : 1;
        var pool = cands.slice().sort(function () { return Math.random() - 0.5; });
        for (var i = 0; i < want && i < pool.length; i++) {
          if (n.links.indexOf(pool[i].id) < 0) n.links.push(pool[i].id);
        }
      });

      // 兜底：后一列每个房间**至少要有一个入口**，否则地图上会出现永远进不去的门
      col.forEach(function (m) {
        var reachable = prev.some(function (n) { return n.links.indexOf(m.id) >= 0; });
        if (!reachable) {
          var best = prev.slice().sort(function (a, b) {
            return Math.abs(a.row - m.row) - Math.abs(b.row - m.row);
          })[0];
          best.links.push(m.id);
        }
      });
    }
    return cols;
  }

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
  buildLevel: function (room) {
      this.clearLevel();
      if (room) this.roomNode = room;
      var node = this.roomNode || { type: 'enemy', row: 1, col: 1 };
      if (this.floorMap) this.floor = this.floorMap.floor;
      // 预览模式跟着**这一间房**走，不能只由 buildDebugRoom 打开：
      // 原来从调试房切回正式流程时 previewMode 还是 true，nextFloor 会去走「结算本局」而不是开地图。
      this.previewMode = !!(node && node.debugRoom);

      var W = this.scale.width, H = this.scale.height;
      this._builtH = H;
      // ===== 3.0 批9：先抽签，再定坐标系 =====
      // 竖塔和横厅是两套 groundY / levelWidth / 相机边界，必须在地形铺开之前
      // 就知道"这一间是不是竖塔"。所以抽签提前到这里做一次，结果缓存给 buildTerrain
      // （那里不能再抽一次 —— 两次随机会抽出不同的骨架）。
      this._pickedSkeleton = null;
      this._towerPicked = false;
      this._pickedMechanic = undefined;
      // 3.0.2 · §1.6：**先决定"这一间有没有机制"，再抽骨架**
      // ------------------------------------------------------------
      // 原来是"先抽骨架、抽到竖塔就不挂机制"。于是竖塔权重一提高（8% → 18%/28%），
      // 它就开始**吃掉机制房**：机制本该 35% 出现，实测只剩 ~25%
      // （P5 投放回归 100 房抽样：none 92 / collapse 5 / timed 3 / hold 0）。
      // 这正是 3.0.2 工作清单 §1.6 警告的那一条 —— 原文担心的是"挤占"，核对时
      // 我一度以为带 mechanic 的房根本不进抽签表，实际上顺序决定了它一定会挤占。
      // 现在反过来：机制优先，竖塔只在"没机制"的房里抽。
      if (!this._forceSkeleton && SKELETON.mode !== 'legacy') {
        this._pickedMechanic = node.mechanic || this.pickMechanic(node);
      }
      if (!this._forceSkeleton && SKELETON.mode !== 'legacy' && !this._pickedMechanic) {
        var preParams = this.skeletonParams(node);
        preParams.pity = true;                 // 3.0.2 · §1.6：真实建房才吃保底
        var preSk = this.pickSkeleton(preParams);
        this._pickedSkeleton = preSk;
        if (preSk === 'vertical') this._towerPicked = true;
        // 保底计数：只有"这一间本来就有资格抽竖塔"才计（层主 / 非战斗房不算）
        if (SKELETON.verticalPity > 0 && preParams.roomType === 'enemy' && !preParams.nonCombat) {
          this._verticalGap = (preSk === 'vertical') ? 0 : ((this._verticalGap || 0) + 1);
        }
      }
      // ===== 3.0 批5：竖塔 = 把房间转 90°（§2.4）=====
      var vertical = this.isVerticalRoom(node);
      this._verticalRoom = vertical;
      // 房间长度：Boss 房间更宽阔；宝箱 / 祭坛房间「拿完就走」，只留一屏出头
      //
      // ⚠️ 封顶（用户反馈："后期房间长的根本跑不完"）
      // ------------------------------------------------------------
      // 原式 `base = 1400 + floor * 140` **没有上限**：层 50 = 8400px，
      // 而普通房敌人数在层 10 就封顶到 7 只 → 密度崩到每 1000px 一只。
      // 现在改为随层数温和增长（每层 +90）并在 2200 封顶。
      var base = Math.min(TOWER.depthBase + this.floor * TOWER.depthStep, TOWER.depthMax);
      var nonCombat = nonCombatRoom(node.type);
      if (node.type === 'boss') base += 380;
      if (nonCombat) base = Math.round(W * 0.95) + 260;
      if (vertical) {
        // 宽度锁一屏 → 相机横向无处可滚（scrollX 恒 0，这是"转 90°"的定义）
        this.levelWidth = W;
        // 层数直接复用横厅的房间长度公式，只是搬到 y 轴：第 1 层 7 层、第 15 层 10 层
        this.roomDepth = Math.min(TOWER.depthBase + this.floor * TOWER.depthStep, TOWER.depthMax);
        this.towerSteps = Math.max(4, Math.round(this.roomDepth / TOWER.step));
        // 第 1 层楼板必须落在 **HUD 之下**：手机横屏 hudSafeTop ≈ 157，而 topPad 定值 200
        // 只留出 43px —— 玩家刚出生时头顶就缩在 HUD 后面（实测截图确认）。
        // 所以取 max(200, hudSafeTop + 96)：桌面不变，手机上第一层整体下移。
        this.towerTopPad = Math.max(TOWER.topPad, this.hudSafeTop() + 96);
        // 井底：第 N 层就是**原来的地面**（掉坑判定 / groundSurfaceAt 全部照旧可用）
        this.groundY = this.towerTopPad + (this.towerSteps - 1) * TOWER.step;
      } else {
        this.roomDepth = 0;
        this.towerSteps = 0;
        this.groundY = H - 96;
        this.levelWidth = Math.max(nonCombat ? Math.round(W * 0.85) : W * 2, base);
      }

      // 相机边界与纵向余量：见 applyCameraBounds 的说明（短屏修「跳上台阶看不见」）
      this.applyCameraBounds();
      // 3.1 · B2：小地图的尺寸取决于"这一间是不是竖塔"→ 世界矩形变了就得重排
      this.layoutMinimap();
      // 3.0.1：雾层的滚动方式跟着坐标系走（竖塔纵向滚 1000+，雾不能跟着滚进来）
      this.syncBackdropScroll();

      // ===== P4：机制挂载（与骨架正交）=====
      // 3.0 批5：竖塔**不挂机制** —— 塌陷 / 守点 / 限时全部是按"横向单层地面"设计的
      // （塌陷按 x 分段、守点圈在地面、限时时限按跑步距离给），直接搬进竖塔会同时坏两套。
      // 3.0.2 · §1.6：机制在上面已经先抽好了（_pickedMechanic），这里直接取用 ——
      // 抽签只做一次，否则"先看到有没有机制"与"真正挂哪个"会不一致。
      var mech = this._verticalRoom ? null
        : (this._pickedMechanic !== undefined ? this._pickedMechanic : this.pickMechanic(node));
      this._roomMechanic = mech;
      if (mech) {
        node.mechanic = mech;
        if (!node._mechCounted) {
          node._mechCounted = true;
          this._floorMechanicCount = (this._floorMechanicCount || 0) + 1;
          // 本层出现过的机制种类（2.9.2 F2）：保底时优先挑没出现过的
          this._floorMechanicKinds = this._floorMechanicKinds || {};
          this._floorMechanicKinds[mech] = true;
        }
      }
      if (mech === 'collapse') { node.noEnemies = true; node.noCrystals = true; }
      else if (mech === 'hold') { node.noEnemies = true; }
      // 3.1 · A6：背景按「房型 + 机制 + 是否竖塔」切（只换纹理，不重建对象）
      this.applyRoomBackground();
      // 塌陷房：平厅不放浮台（浮台 = 安全岛，站上去等地面塌完机制就失效）。
      // 双层 / 断桥从 2.9.1 起保留自己的骨架 —— 上层有寿命（半程崩），缺口算已塌块。
      this._noPlatforms = (mech === 'collapse') || !!node.noPlatforms;

      // 地形：P0 起走骨架入口（legacy 模式内部直接平厅，行为与 2.8 一致）
      this.buildTerrain(node);
      this._forceSkeleton = null;
      this._pickedSkeleton = null;
      this._noPlatforms = false;
      this.initRoomObjective(node.type);
      // 机制房（塌陷/守点/限时）自己控制刷怪节奏；调试单房间也可以先不放敌人
      // 3.0 批5 的"壳"：只验坐标系 —— 先不刷怪、不投放魂晶（批6 改成沿 y 分布）
      if (!node.noEnemies) this.spawnEnemies(node.type);
      this.spawnRoomGoal(node.type);
      this.spawnPortal();

      // 竖塔的进房点 = **房间顶部左侧**（140, 第 1 层楼板之上）；
      // 横厅仍是"左端地面上方"。这是"转 90°"最直观的一处：出生点跟着坐标系走。
      // 3.0 批8：机关陷阱（只在竖塔）。放在地形之后、人物就位之前 ——
      // 陷阱要读 towerDecks 的层号与 y，而人物位置不该被陷阱影响。
      this.buildTraps();
      if (this._verticalRoom) {
        // 竖塔的出生点比横厅**更靠右**：屏幕左侧那一列常驻 HUD（血条 / 属性 / 按钮行 /
        // 目标敌人面板）在竖塔里正好压住"顶部左侧"—— 实测截图里玩家被目标面板整块挡住。
        // 取 0.30W 仍保持"左边进、右下出"的对角线意图，但让开了那一列（约 300px 宽）。
        this.hero.setPosition(Math.max(180, Math.round(W * 0.30)),
          ((this.towerTopPad != null) ? this.towerTopPad : TOWER.topPad) - 80);
      }
      else this.hero.setPosition(140, this.groundY - 80);
      this.hero.setVelocity(0, 0);
      this.hero.setAlpha(1).setAngle(0).setVisible(true);
      this.hero.body.checkCollision.none = false;
      this.heroDead = false;
      this.portalOpen = false;
      // 2.9.4：每间房只结算一次；过门后等待宿主奖励流程回话
      this._roomSettled = false;
      this._awaitClearAck = false;
      this._awaitClearAckUntil = 0;
      // 重置蓄力状态
      this.isCharging = false;
      this.chargeRatio = 0;
      this.coyoteUntil = 0;
      // 进房重置闪避状态（体力保留）
      this.dodging = false;
      this.dodgeReadyAt = 0;
      // 英雄被动：首击 / 首杀每房间各一次；开战护盾类被动在此生效
      this._roomFirstHit = false;
      this._roomFirstKill = false;
      // 诅咒「虚弱 / 迟钝」在同一房间内累积，进新房间时恢复到本局的基础值
      if (this.curses && (this.curses.indexOf('虚弱') >= 0 || this.curses.indexOf('迟钝') >= 0)) {
        if (this._baseAtk == null) { this._baseAtk = this.hero.attack; this._baseDodge = this.hero.dodge; }
        this.hero.attack = this._baseAtk;
        this.hero.dodge = this._baseDodge;
      }
      this._baseAtk = this.hero.attack;
      this._baseDodge = this.hero.dodge;
      // 腐化脉冲从进房开始重新计时
      this.pulseAt = this.time.now + this.pulseInterval();
      if (this.skillProjectiles && this.skillProjectiles.length) {
        this.skillProjectiles.forEach(function (a) { if (a) a.destroy(); });
        this.skillProjectiles = [];
      }
      if (this.shots && this.shots.length) {
        this.shots.forEach(function (a) { if (a) a.destroy(); });
        this.shots = [];
      }
      // ===== 3.0 批2 · B2：力量药水（进战斗房自动喝一瓶）=====
      // 非战斗房（商店 / 休整 / 事件 / 宝箱 / 祭坛）不触发 —— 否则进商店就白喝一瓶。
      // 消耗量通过 bridge.consume('strength') 回写内核，房间结束后瓶数会真的少 1。
      this._roomStrength = 1;
      if (!nonCombatRoom(node.type) && (this.hero.strength || 0) > 0 && !this.heroDead) {
        this.hero.strength -= 1;
        this._roomStrength = STRENGTH_POTION.mult;
        callBridge('consume', 'strength', 1);
        this.showFloat(this.hero.x, this.hero.y - 108,
          '力量药水 · 攻击 ×' + STRENGTH_POTION.mult, '#ff6b6b', 15);
        sfx('potion');
      }
      this.applyRoomStartPassive();
      if (this.chargeRing) this.chargeRing.setVisible(false);
      // 相机：横向 0.12 平滑跟随；纵向**同样跟随**（lerpY 也是 0.12），
      // 再叠加 applyCameraFollow 的死区 + 跟随偏移，让他在跟随范围内不缩到 HUD 后面。
      //
      // ⚠️ roundPixels 保持 **true**（曾经试过 false，已回退）
      // ------------------------------------------------------------
      // 试 false 的理由是"lerp 收敛期的小数速度被取整成 0,0,1,0,0,1 的跳步"，
      // 但实机反馈是**更抽了**：相机落在半像素上之后，程序化生成的纹理
      // （渐变 + 抗锯齿边缘）每帧都在不同的采样位置上重采样 ——
      // 那不是"移动更连续"，而是整幅画面在**闪烁/蠕动**，比取整跳步难看得多。
      // 取整跳步最多让移动看起来"一格格"，而半像素采样是**全屏都在抖**。
      // 竖塔：相机**手动**纵向滚（横向恒 0）
      if (this._verticalRoom) {
        var cam0 = this.cameras.main;
        cam0.stopFollow();
        cam0.setDeadzone(0, 0);
        cam0.setFollowOffset(0, 0);
        cam0.scrollX = 0;
        this.updateTowerCamera(1);   // 进房立刻把这个镜头对好（lerp=1 = 直接到位）
      } else {
        this.cameras.main.startFollow(this.hero, true, 0.12, 0.12);
        this.applyCameraFollow();
        // 进房立刻对齐到主角，别把上一房间的镜头偏移带过来
        this.cameras.main.centerOn(this.hero.x, this.hero.y);
      }
      this.refreshHud();
      // 机制房：地形 / 门都已就位，最后挂机制（它会接管目标、钥匙、刷怪与门锁）
      this.startMechanic(node);
      // 无战斗房间（宝箱/祭坛）：直接判定清空条件
      var self = this;
      this.time.delayedCall(400, function () { if (self.running) self.checkFloorClear(); });
      // 进房过渡：从暗处淡入
      this.cameras.main.fadeIn(240, 4, 4, 14);
    },
  clearLevel: function () {
      var self = this;
      // 3.1 · B1：进房流程会重设相机 —— 拖动状态必须先清掉（否则会带着上一间的基准）
      this.cancelDrag(false);
      // 「深渊魂晶强化」是本房间内的状态：换房必须清掉，否则下一个房间的怪一出生就被放大
      this._roomEmpower = 0;
      this.enemies.forEach(function (e) {
        if (!e) return;
        if (e.throwFx) { e.throwFx.destroy(); e.throwFx = null; }
        if (e.sprite) e.sprite.destroy();
        if (e.meter) self.destroyMeter(e.meter);
        if (e.nameLbl) e.nameLbl.destroy();
        if (e.atkLbl) e.atkLbl.destroy();
      });
      this.enemies = [];
      this.nearestEnemy = null;
      if (this.targetPanel) this.targetPanel.setVisible(false);
      this.projectiles.forEach(function (p) { if (p) p.destroy(); });
      this.projectiles = [];
      if (this.skillProjectiles) {
        this.skillProjectiles.forEach(function (a) { if (a) a.destroy(); });
        this.skillProjectiles = [];
      }
      if (this.shots) {
        this.shots.forEach(function (a) { if (a) a.destroy(); });
        this.shots = [];
      }
      this.clearCrystals();
      this.platformPerches = [];
      if (this.groundStrips) {
        this.groundStrips.forEach(function (s) { s.destroy(); });
        this.groundStrips = [];
      }
      this.groundStrip = null;
      this.groundSegments = [];
      this.platformTiles.forEach(function (t) { t.destroy(); });
      this.platformTiles = [];
      if (this.platformStrips) {
        this.platformStrips.forEach(function (s) { s.destroy(); });
        this.platformStrips = [];
      }
      // 平台的附属视觉（支撑柱 / 侧壁）一起清 —— 漏掉就是"房间里漂着几根柱子"
      if (this.platformDecor) {
        this.platformDecor.forEach(function (s) { if (s && s.destroy) s.destroy(); });
        this.platformDecor = [];
      }
      // 飘字归还对象池（不残留到下一个房间）
      if (this.floats) {
        var pool = this.floatPool;
        this.floats.forEach(function (t) {
          t.setVisible(false);
          if (pool.length < 60) pool.push(t); else t.destroy();
        });
        this.floats = [];
      }
      if (this.portal) { this.portal.destroy(); this.portal = null; }
      if (this.roomGoal) {
        // ⚠️ 必须连 **extra** 一起销毁：它是"目标物的第二个部件"
        //    （宝箱盖 / 祭坛光球 / 商店遮阳篷 / 篝火木柴 / 裂隙辉光），
        //    原来只销毁了 obj 与 label，extra 就永久留在场景里 ——
        //    玩家离开非战斗房间后，在后面的房间里会看到**漂浮的方块与光点**
        //    （用户反馈的"进其他房间还会有残留"就是这个）。
        if (this.roomGoal.obj) this.roomGoal.obj.destroy();
        if (this.roomGoal.extra) this.roomGoal.extra.destroy();
        if (this.roomGoal.label) this.roomGoal.label.destroy();
        // 目标物可能带一组附属图形（重画后的装饰部件），一并清掉
        if (this.roomGoal.parts) {
          this.roomGoal.parts.forEach(function (p) { if (p && p.destroy) p.destroy(); });
        }
        this.roomGoal = null;
      }
      // ===== 2.9 P4：机制房的临时对象 / 状态 =====
      this.destroyCollapse();
      this.destroyHoldZone();
      this.destroyTimedRoom();
      // ===== 2.9 P0：清掉本房间的骨架 / 目标临时状态 =====
      // 骨架在进房时算一次，出房必须整体丢弃；P3 的骨架对象（上层地板、
      // 缺口遮罩等）统一挂在 skeletonParts 里，由这里一次销毁。
      if (this.skeletonParts && this.skeletonParts.length) {
        this.skeletonParts.forEach(function (p) { if (p && p.destroy) p.destroy(); });
        this.skeletonParts = [];
      }
      this.platformSpots = [];
      this._platformPass = false;
      this.roomObjective = null;
      this.roomSkeleton = null;
      // 3.0 批5：竖塔的坐标系状态必须跟着房间一起清（否则下一间平厅会沿用地窖的 groundY）
      this._verticalRoom = false;
      this.towerTopPad = 0;
      this.roomDepth = 0;
      this.towerSteps = 0;
      this.towerDecks = [];
      this._dropUntil = 0;
      this._dropHeldPrev = false;
      this._dropStartY = 0;        // 3.0.2：跳劈倍率的起算点跟着房间一起清
      this._pickedSkeleton = null;
      this._towerPicked = false;
      this._pickedMechanic = undefined;   // 3.0.2：本房间预先抽好的机制（机制优先于竖塔）
      this.heroStunUntil = 0;
      this.clearTraps();
      this._terrainParams = null;
      this._flatLayout = null;
      this.deckY = null;
      this.deckGaps = [];
      this.bridgeGaps = [];
      this._pitLockUntil = 0;
      // 2.9.2：断桥的活体装饰 + 守点（守住核心）的结算倍率
      this._bridgeActive = false;
      this._bridgeFog = null;
      this._bridgeHazards = null;
      this._bridgeRocks = null;
      this._plank = null;
      this._roomGoldMul = 1;
      this._roomHoldFailed = false;
      this.boss = null;
      this.setMeterVisible(this.bossMeter, false);
      this.bossName.setVisible(false);
      this.bossText.setVisible(false);
    },
    /**
     * 铺地面
     * @param {Array<{x0:number,x1:number}>|null} segments 地面段；不传 = 整条（平厅）
     * ------------------------------------------------------------
     * v2.9 P3：从「一整条」重构成「若干段」——断桥的缺口就是段与段之间。
     * 碰撞体仍然按 64px 一格复用同一个池（不在缺口处新建 / 销毁对象），
     * 只是把缺口里的格子移出关卡并关掉 body；视觉按段各一条 TileSprite。
     */
  layoutFloor: function (segments) {
      var y = this.groundY + 32;
      if (!segments || !segments.length) segments = [{ x0: 0, x1: this.levelWidth + 128 }];
      // 2.9.2 §4.2：断桥允许每段 ±32px 的落差。dy 是**该段地面相对 groundY 的偏移**，
      // 碰撞体、视觉条、出生点、掉落判定全部读同一个 dy（不另建一套坐标）。
      this.groundSegments = segments.map(function (s) {
        return {
          x0: Math.max(0, s.x0), x1: Math.min(s.x1, this.levelWidth + 256),
          dy: s.dy || 0
        };
      }, this);

      var need = Math.ceil(this.levelWidth / 64) + 4;
      while (this.groundTiles.length < need) {
        var t = this.solids.create(this.groundTiles.length * 64 + 32, 0, TEX.ground);
        t.setOrigin(0.5, 0.5);
        t.setVisible(false);   // 只作碰撞体，视觉由地砖条承担（降低绘制调用）
        t.refreshBody();
        this.groundTiles.push(t);
      }
      var self = this;
      this.groundTiles.forEach(function (t, i) {
        var cx = i * 64 + 32;
        // 只保留**中心落在段内**的格子：段的边界都对齐到 64，
        // 这样视觉缺口与碰撞缺口完全重合（多留半格会出现"看得见坑、踩得着地"）。
        var seg = null;
        for (var k = 0; k < self.groundSegments.length; k++) {
          var s = self.groundSegments[k];
          if (cx >= s.x0 && cx <= s.x1) { seg = s; break; }
        }
        if (seg) {
          t.setPosition(cx, y + (seg.dy || 0));
          if (t.body) t.body.enable = true;
          t.refreshBody();
        } else {
          // 缺口：移出关卡 + 关掉碰撞（不是销毁，换房时再放回来）
          t.setPosition(cx, self.groundY + 3000);
          if (t.body) t.body.enable = false;
        }
      });

      // 视觉地板：每段一条 TileSprite（断桥 2~3 段 = 2~3 次绘制，仍然很低）
      if (this.groundStrips) {
        this.groundStrips.forEach(function (s) { s.destroy(); });
      }
      this.groundStrips = this.groundSegments.map(function (s) {
        var w = Math.max(64, s.x1 - s.x0);
        return self.add.tileSprite(s.x0, y + (s.dy || 0), w, 64, TEX.ground).setOrigin(0, 0.5).setDepth(1);
      });
      this.groundStrip = this.groundStrips[0] || null;
      this._mmStaticDirty = true;   // 3.1：地面段变了 → 小地图静态层要重画
    },
    /** 骨架参数入口：层数 / 视口 / 房间类型 / 房间宽度（施工清单 §3.1 第 2 条） */
  skeletonParams: function (node) {
      var n = node || this.roomNode || {};
      return {
        floor: this.floor,
        roomType: n.type || 'enemy',
        nonCombat: nonCombatRoom(n.type),
        viewW: this.scale.width,
        viewH: this.scale.height,
        levelWidth: this.levelWidth,
        groundY: this.groundY,
        col: (n.col != null ? n.col : 0)
      };
    },
    /**
     * 骨架选择（只选、不建）
     * 层数渐进表来自初步设想 §2.1：地形认知一层一层长出来，而不是第一层就扔进断桥。
     * 层主房与第 1 层固定平厅；非战斗房也固定平厅（没有战斗空间需求）。
     * 起点房（2.9.1）：同样固定平厅 —— 它是进层的缓冲房，只有 1~3 只杂兵；
     * 放个坑或上层没有玩法收益，反而会让"刚进层就被迫处理地形"。
     * 这跟 pickMechanic 排除 start 是同一个判断，两处必须一致。
     */
  pickSkeleton: function (params) {
      if (params.nonCombat || params.roomType === 'boss' || params.roomType === 'start' || params.floor <= 1) return 'flat';
      var table = this.skeletonWeightTable(params.floor);
      // 3.0 批9：竖塔只做**普通战斗房**，且受回退开关控制。
      // 这个判断必须和 isVerticalRoom() 一字不差 —— 否则会出现
      // "抽到了竖塔、坐标系却没转"的半成品房间（楼板铺在横厅的 groundY 上）。
      var allowVertical = (params.roomType === 'enemy') && SKELETON.vertical !== 'off' &&
        !params.noVertical;
      // 3.0.2 · §1.6 保底：连黑 verticalPity 次之后，这一次必须有
      if (params.pity === true && SKELETON.verticalPity > 0 && allowVertical &&
          (this._verticalGap || 0) >= SKELETON.verticalPity) {
        return 'vertical';
      }
      var pool = [];
      var total = 0;
      for (var i = 0; i < SKELETON.enabled.length; i++) {
        var k = SKELETON.enabled[i];
        if (k === 'vertical' && !allowVertical) continue;
        var w = table[k] || 0;
        if (w > 0) { pool.push({ key: k, w: w }); total += w; }
      }
      if (!pool.length) return 'flat';
      if (pool.length === 1) return pool[0].key;
      var r = Math.random() * total;
      for (var j = 0; j < pool.length; j++) {
        r -= pool[j].w;
        if (r <= 0) return pool[j].key;
      }
      return pool[pool.length - 1].key;
    },
    /**
     * 层数 → 骨架权重（百分比，不必加起来等于 100，抽签会归一化）
     *   1     平厅 100                     教学：先学会跑跳
     *   2     平厅 75 / 双层 25            引入"上层"（这一层还没有坑）
     *   3~5   平厅 70 / 双层 15 / 断桥 15   2.9.2 F2：断桥提前到第 3 层
     *   6~15  平厅 40 / 双层 25 / 断桥 17 / 竖塔 18   引入"脚下有坑" + 竖塔
     *   16+   平厅 30 / 双层 25 / 断桥 17 / 竖塔 28   目标分布（3.0.2 提权重后）
     *
     * ⚠️ 第 2 层刻意**不进**断桥：那是玩家第一次见到"上层"的一层，
     *    同时出现坑会让两个新概念互相遮蔽（反馈文档给的是"3 层起进池子"）。
     */
  skeletonWeightTable: function (floor) {
      if (floor <= 1) return { flat: 100 };
      if (floor === 2) return { flat: 75, double: 25 };
      if (floor <= 5) return { flat: 70, double: 15, bridge: 15 };
      // 3.0 批9：**第 6 层起**才出现竖塔（§3 批9 的验收）。
      // 为什么不是更早：竖塔要玩家先接受三件新东西（一屏宽 / 按 ↓ 逐层 / 能往上爬），
      // 前 5 层已经在教"上层"与"脚下有坑"，再叠一层会互相遮蔽。
      //
      // 3.0.2 · §1.6：竖塔权重从 8% 提到 18%（6~15 层）/ 15% 提到 28%（16 层起）。
      // 原值 8% × 10 层 = 期望 0.8 次 —— 玩家打完 15 层只见过 1 次是**正常的**，
      // 但"主打玩法"这么稀有等于没做。提高后 6~15 层期望 1.8 次。
      // 被挤掉的是平厅与双层（不是断桥）：断桥 19 → 17 只让出 2 个点。
      // ⚠️ 带 mechanic 的房根本不进这张表（buildLevel 的条件是 !node.mechanic），
      //    所以提权重**不会**挤压塌陷 / 守点 / 限时那三类房的出现率 ——
      //    这一点与 §1.6 原文的担心相反，已核对（见 3.0.2 工作清单的纠正）。
      if (floor <= 15) return { flat: 40, double: 25, bridge: 17, vertical: 18 };
      return { flat: 30, double: 25, bridge: 17, vertical: 28 };
    },
    /**
     * 骨架实现：按骨架类型铺地形
     * @returns {string} 实际落成的骨架（double/bridge 放不下时会退回 flat）
     */
  applySkeleton: function (sk, params) {
      if (sk === 'vertical') {
        if (this.buildVerticalSkeleton(params)) return 'vertical';
        console.warn('[战斗2D] 竖塔骨架生成失败，退回平厅');
        this.buildFlatSkeleton(params);
        return 'flat';
      }
      if (sk === 'double') {
        if (this.buildDoubleSkeleton(params)) return 'double';
        console.warn('[战斗2D] 双层骨架在当前视口放不下，退回平厅');
        this.buildFlatSkeleton(params);
        return 'flat';
      }
      if (sk === 'bridge') {
        if (this.buildBridgeSkeleton(params)) return 'bridge';
        console.warn('[战斗2D] 断桥骨架生成失败，退回平厅');
        this.buildFlatSkeleton(params);
        return 'flat';
      }
      this.buildFlatSkeleton(params);
      return 'flat';
    },
    /**
     * 是不是竖塔（3.0 · §2.4「把房间转 90°」）
     * ------------------------------------------------------------
     * 批5 只认强制开关（`_forceSkeleton === 'vertical'` / 调试入口）；
     * 批9 会接进 pickSkeleton 的抽签表，那时这里再加 "抽签结果" 的分支。
     */
  isVerticalRoom: function (node) {
      // 竖塔只做**普通战斗房**：商店 / 祭坛那种"拿完就走"的房间做成 7 层深没有意义；
      // 层主房要用的是一屏宽的大平厅；镜像房照抄玩家站位、精英房要 3 只同场。
      var type = (node && node.type) || 'enemy';
      if (nonCombatRoom(type) || type === 'boss' || type === 'start' ||
          type === 'mirror' || type === 'elite') return false;
      // 带机制的房一律不做竖塔：塌陷按 x 分段、守点圈在地面、限时按跑步距离给时间，
      // 三套机制全部基于"横向单层地面"。抽到竖塔就等于让这间房失去机制
      // （实测：调试指定 mechanic:'collapse' 的房有 8% 概率抽成竖塔 → 塌陷房打不开门）。
      if (node && node.mechanic) return false;
      // 强制开关（调试 / 验收）：_forceSkeleton = 'vertical'
      if (this._forceSkeleton === 'vertical') return true;
      // 批9：抽签结果 —— buildTerrain 里 pickSkeleton 抽到 'vertical' 时，
      // 会把结果提前写进 _towerPicked，于是这里和骨架实现走同一个决定。
      return this._towerPicked === true;
    },
    /**
     * 竖塔骨架（3.0 批5 · §2.5 参数表）
     * ------------------------------------------------------------
     *   房间宽  = W（一屏，横向完全不滚）
     *   房间深  = roomDepth（1500~2200，直接复用横厅的长度公式）
     *   层距    = 220px，每层一条**完整楼板**（0 ~ W，不设缺口）
     *   楼板    = **必须可穿**（走 spawnPlatformAt 的单向薄板，不设 `_solidDeck`）
     *   井底    = 原来的 groundY 一行地面（掉坑判定 / groundSurfaceAt 照旧可用）
     *   墙体    = 左右两面，从顶部到井底，实心
     *   出口    = 底部右端（复用 spawnPortal，零改动）
     *
     * 为什么楼板必须走 `spawnPlatformAt` 而不是 `layoutFloor`：地面碰撞体是
     * **按 x 索引的一行**（一个 x 只有一个格子），天生不能上下重叠；竖塔每层的
     * 楼板是"同一个 x 上有很多个 y"，只能走另一套碰撞池（platformTiles）。
     * @returns {boolean} 是否建成
     */
  buildVerticalSkeleton: function (params) {
      var W = this.levelWidth, steps = this.towerSteps;
      if (!W || !steps || steps < 3) return false;
      // 井底：仍是原来的一行地面
      this.layoutFloor();

      // 每 220px 一层整条楼板。第 1 层是玩家出生站的那层（顶部留 TOP_PAD），
      // 第 steps 层就是井底本身（它由 layoutFloor 铺好，不再铺楼板）。
      this.towerDecks = [];
      var topPad = (this.towerTopPad != null) ? this.towerTopPad : TOWER.topPad;
      for (var k = 1; k <= steps - 1; k++) {
        var y = topPad + (k - 1) * TOWER.step;
        if (y >= this.groundY - 20) break;
        this.spawnTowerDeck(y, k);
        this.towerDecks.push({ level: k, y: y });
      }
      this.buildTowerWalls();
      this.paintTowerDepth();
      return true;
    },
    /**
     * 一层楼板：整条（0 ~ W）+ 层号刻痕
     * 走 spawnPlatformAt → 单向薄板（能上穿、能踩住、能按 ↓ 穿下去）。
     * ⚠️ **不要**设 `_solidDeck`：setPlatformPassThrough 会跳过带它的格子，
     *    竖塔的楼板必须可穿，否则"按 ↓ 下一层"就整个不成立。
     */
  spawnTowerDeck: function (y, levelNo) {
      var len = Math.max(1, Math.round(this.levelWidth / 64));
      this.spawnPlatformAt(0, y, len);
      // 这层楼板标记：回归 / 陷阱 / 敌人沿 y 分布都要认它
      for (var i = 0; i < this.platformTiles.length; i++) {
        var t = this.platformTiles[i];
        if (t && t.body && Math.abs(t.y - y) < 4) t._towerDeck = levelNo;
      }
      this.paintTowerDeckMark(y, levelNo);
    },
    /**
     * 层号刻痕（§2.5「怎么让玩家知道自己在第几层」）
     * ------------------------------------------------------------
     * 作者已定：**不加 HUD 层数**，靠视觉判断。但如果每层楼板长得一模一样，
     * 视觉判断就是不可能的 —— 所以必须给楼层一个环境标记。
     * 这里在右侧墙边竖排小横线：**第 N 层画 N 道**（像电梯楼层显示），
     * 玩家扫一眼就知道"我在第 6 层"，而且不需要看别处 —— 它就在脚下的楼板上。
     * 代价只是一次 Graphics 绘制，不加任何 UI、不占 HUD。
     */
  paintTowerDeckMark: function (y, levelNo) {
      var g = this.add.graphics().setDepth(3.4);
      var n = Math.min(levelNo, 10);
      var x = this.levelWidth - 40;
      var gap = 2.8, top = y - 24;
      g.fillStyle(0x9fb2d8, 0.66);
      for (var i = 0; i < n; i++) g.fillRect(x, top + i * gap, 18, 2);
      this.skeletonParts.push(g);
    },
    /** 左右两面真墙（横厅的"墙"是隐形边界，竖塔的墙是新东西） */
  buildTowerWalls: function () {
      var H = this.groundY + 96, w = TOWER.wallPx, self = this;
      [{ x: w / 2 }, { x: this.levelWidth - w / 2 }].forEach(function (p) {
        var t = self.solids.create(p.x, H / 2, TEX.ground);
        t.setDisplaySize(w, H);
        t.setVisible(false);
        if (t.body) t.refreshBody();
        // _solidDeck 在这里只用来让 setPlatformPassThrough 跳过它（墙不可穿）
        t._solidDeck = true;
        t._towerWall = true;
        self.platformTiles.push(t);
        // 视觉：一道竖着的石壁（比地板暗、带 1px 描边，与既有"有厚度"的语言一致）
        var strip = self.add.rectangle(p.x, H / 2, w, H, 0x141a2e, 1)
          .setDepth(3.1).setStrokeStyle(1, 0x3a4466, 0.55);
        self.platformStrips.push(strip);
      });
    },
    /**
     * 深度渐变（§2.5「墙面随深度变暗：越往下越暗，井底最黑」）
     * 给"往下走"的氛围；层号刻痕给精确读数 —— 两者都只用 Graphics，不加 UI。
     */
  paintTowerDepth: function () {
      var H = this.groundY + 96, bands = 24;
      var g = this.add.graphics().setDepth(0.6);
      for (var i = 0; i < bands; i++) {
        g.fillStyle(0x02030a, (i / bands) * 0.42);
        g.fillRect(0, (H / bands) * i, this.levelWidth, H / bands + 1);
      }
      this.skeletonParts.push(g);
    },
    /**
     * 平厅骨架实现：连续地面 + 浮台
     * 布局数值全部来自 flatSkeletonLayout（纯函数），这里只负责"落成对象"。
     */
  buildFlatSkeleton: function (params) {
      this.layoutFloor();
      // 塌陷回廊：地面就是全部地形。有任何浮台都会让"站在上面等塌完"变成无解安全区，
      // 所以这里支持无平台变体（施工反馈：塌陷房间不要浮台）。
      if (params && params.noPlatforms) {
        this.platformSpots = [];
        this._flatLayout = null;
        return;
      }
      var layout = flatSkeletonLayout(params);
      this.platformSpots = layout.platforms.slice();
      this._flatLayout = layout;          // 调试：最近一次平厅布局（含高度上下限）
      for (var i = 0; i < layout.platforms.length; i++) {
        var spot = layout.platforms[i];
        this.spawnPlatformAt(spot.x0, spot.y, spot.len);
      }
    },
    /**
     * 双层骨架（P3.1）
     * ------------------------------------------------------------
     * 上层：一条横跨 55% 房间长度的实体地板，带 1~2 个「连通口」（缺口）。
     * 下层：主战场，出口仍在地面右端（**不改出口位置** —— 2.9 的边界）。
     * 上层放远程怪（复用 platformPerches），于是「站高台的远程怪」从偶尔出现
     * 变成结构性存在。
     *
     * 两条硬约束（不满足就退回平厅，宁可这一间还是平地，也不要出一个不可玩的房间）：
     *   ① 上层不能压进 HUD：deckY >= hudSafeTop + 44
     *   ② 上层必须留出 110px 净空，且在满蓄力跳跃范围内
     * 高度一律按视口 / 地面算，不写死像素（手机 H≈360 会自动压缩）。
     * @returns {boolean} 是否建成
     */
  buildDoubleSkeleton: function (params) {
      var groundY = this.groundY;
      var deckY = Math.max(groundY - 210, this.hudSafeTop() + 44);
      var minClear = 110;
      if (deckY > groundY - minClear) return false;                  // 视口太矮：放不下两层
      var jumpH = (CHARGE.maxPower * CHARGE.maxPower) / (2 * GRAVITY);
      if (groundY - deckY > jumpH - 10) return false;                // 满蓄力也上不去

      this.layoutFloor();
      this.deckY = deckY;

      var edge = 120;
      var spanW = Math.round(this.levelWidth * 0.55);
      var maxStart = Math.max(edge, this.levelWidth - spanW - 160);
      // 起点与所有分段边界都吸附到 64px 地砖网格：
      // 原来 spawnDeckSegment 会 floor((x1-x0)/64)，上层地板比设计短 0~63px，
      // 于是「128px 的连通口」看起来比 128 宽一截。对齐之后缺口就是精确的 128。
      var grid = function (v) { return Math.round(v / 64) * 64; };
      var startX = grid(clamp(rnd(edge, maxStart), edge, maxStart));
      var gapCount = (this.levelWidth > 2200 && Math.random() < 0.35) ? 2 : 1;
      var gapW = 128;
      var segs = [];
      var mk = function (a, b) {
        var x0 = grid(a), x1 = grid(b);
        if (x1 - x0 >= 64) segs.push({ x0: x0, x1: x1 });
      };

      if (gapCount === 1) {
        var gx = startX + Math.round(spanW * rnd(0.38, 0.58));
        if (gx - startX >= 192 && startX + spanW - (gx + gapW) >= 192) {
          mk(startX, gx); mk(gx + gapW, startX + spanW);
        }
      } else {
        var g1 = startX + Math.round(spanW * 0.30);
        var g2 = startX + Math.round(spanW * 0.68);
        if (g1 - startX >= 160 && g2 - (g1 + gapW) >= 160 && startX + spanW - (g2 + gapW) >= 160) {
          mk(startX, g1); mk(g1 + gapW, g2); mk(g2 + gapW, startX + spanW);
        }
      }
      if (!segs.length) mk(startX, startX + spanW);

      this.deckGaps = [];
      for (var i = 1; i < segs.length; i++) {
        this.deckGaps.push({ x0: segs[i - 1].x1, x1: segs[i].x0 });
      }
      var self = this;
      segs.forEach(function (seg) { self.spawnDeckSegment(seg.x0, seg.x1, deckY); });
      return true;
    },
    /** 上层地板的一段：实体碰撞（不是单向）+ 一条视觉条 + 站台点 */
  spawnDeckSegment: function (x0, x1, y) {
      // 向下取整：宁可少铺半格，也不能让上层地板盖进连通口
      var len = Math.max(1, Math.floor((x1 - x0) / 64));
      var w = len * 64;
      for (var j = 0; j < len; j++) {
        var t = this.solids.create(x0 + 32 + j * 64, y, TEX.platform);
        t.setOrigin(0.5, 0.5);
        t.setVisible(false);
        t.refreshBody();
        t._solidDeck = true;    // 实体层：加速下坠不能穿过它（与单向平台相反）
        this.platformTiles.push(t);
      }
      // 视觉顶面 = 碰撞面（y − 10）：原来 tileSprite 以 y 为中心、高 64，
      // 顶面比碰撞面高 22px —— 英雄看起来是"陷进"地板里的。这次一起对齐。
      var topY = y - 10;
      var strip = this.add.tileSprite(x0, topY, w, 64, TEX.platDeck)
        .setOrigin(0, 0).setDepth(3);
      strip._solidDeck = true;   // 和碰撞体同一个标记：塌陷房开工时靠它保住上层
      this.platformStrips.push(strip);

      // 两端侧壁：让"这一段有端点"看得出来 —— 双层的连通口就靠这两个竖条被找到
      for (var e = 0; e < 2; e++) {
        var ex = (e === 0) ? x0 + 3 : x0 + w - 3;
        var edge = this.add.rectangle(ex, topY + 32, 6, 64, 0x8a6550, 0.85).setDepth(3.2);
        edge._solidDeck = true;
        edge._deckEdge = true;   // 回归用：段端侧壁（帮助玩家找到连通口）
        this.platformDecor.push(edge);
      }

      // 支撑柱：每 256px 一根，从楼板底面连到地面 —— 这是"一层楼"最直接的读法，
      // 也是和"悬浮薄板"区分开的那一笔（薄板下面什么都没有）
      var deckBottom = topY + 64;
      var pillarH = this.groundY - deckBottom + 6;   // 多 6px 插进地面，不留一道缝
      if (pillarH > 34) {
        var pn = Math.max(1, Math.round(w / 256));
        for (var k = 0; k < pn; k++) {
          var px = x0 + (w / pn) * (k + 0.5);
          var pil = this.add.image(px, deckBottom + pillarH / 2 - 3, 'rt_pillar')
            .setDisplaySize(14, pillarH).setDepth(1.5);
          pil._solidDeck = true;
          pil._deckPillar = true;   // 回归用
          this.platformDecor.push(pil);
        }
      }
      // 上层站台点：中段必有，长段再加一个靠左的（远程怪分布更自然）
      this.platformPerches.push({ x: x0 + w / 2, y: y - 20, len: len, crystal: false, deck: true });
      if (w >= 420) {
        this.platformPerches.push({ x: x0 + w * 0.24, y: y - 20, len: len, crystal: false, deck: true });
      }
      // 记进平台摆位：调试面板 / 分布统计按它算「几段平台」，双层原来是空的（显示 0 段）
      this.platformSpots.push({ x0: x0, x1: x0 + w, y: y, len: len, deck: true });
    },
    /**
     * 断桥骨架（P3.2）
     * ------------------------------------------------------------
     * 地面断 1~2 处，缺口下是坑。缺口宽度按「轻点跳」的横向射程算（96~128px，
     * 轻点跳约 153px），不逼玩家满蓄力；缺口离出生点 / 出口都留足余量。
     * 掉出地面 → 扣最大生命百分比 + 传送到**缺口右侧最近**的安全段（不往回送）。
     * @returns {boolean} 是否建成
     */
  buildBridgeSkeleton: function (params) {
      var lw = this.levelWidth;
      // 挂塌陷时缺口固定 1 处（方案 §6.2）：2 个缺口 + 塌陷会把地面碎成"只能连跳的走廊"。
      var mechHint = this._roomMechanic || this._mechGapCap;
      var mechGapCap = (mechHint === 'collapse') ? 1 : 0;
      // 2.9.2 §4.4：缺口宽度分层。旧实现所有层都是 128 —— 同一道题从第 6 层做到第 99 层。
      //   ≤10 层：2 格（128）轻点跳（轻点射程约 153）
      //   11–15 ：3 格（192）必须蓄力跳
      //   16+   ：3 格 + 允许 2 处缺口（选路线）
      // 宽度必须取 64 的整数倍：地面碰撞按 64 格复用，非对齐宽度会出现「看得见坑、踩得着地」。
      var wide = this.floor >= 11;
      var gapW = wide ? 192 : 128;
      var twoGapChance = this.floor >= 16 ? 0.55 : (this.floor >= 8 ? 0.4 : 0);
      var gapCount = (Math.random() < twoGapChance) ? 2 : 1;
      if (mechGapCap) gapCount = Math.min(gapCount, mechGapCap);
      var marginL = Math.max(320, Math.round(lw * 0.16));
      var marginR = Math.max(360, Math.round(lw * 0.14));
      var usable = Math.max(220, lw - marginL - marginR);
      var gaps = [];
      for (var i = 0; i < gapCount; i++) {
        var a = marginL + usable * (i / gapCount);
        var b = marginL + usable * ((i + 1) / gapCount) - gapW;
        if (b <= a) continue;
        var gx = Math.round(rnd(a, b) / 64) * 64;
        gaps.push({ x0: gx, x1: gx + gapW, w: gapW });
      }
      if (!gaps.length) return false;
      gaps.sort(function (a, b) { return a.x0 - b.x0; });

      // 缺口之间留出至少 3 格落脚点，否则断桥会碎成"只能连着跳"的走廊
      var segs = [];
      var cursor = 0;
      for (var g = 0; g < gaps.length; g++) {
        if (gaps[g].x0 - cursor < 192) continue;
        segs.push({ x0: cursor, x1: gaps[g].x0 });
        cursor = gaps[g].x1;
      }
      segs.push({ x0: cursor, x1: lw + 128 });
      if (segs.length < 2) return false;

      // 2.9.2 §4.2：三段桥面允许 ±32px 落差 —— 全平的三段只是"地面缺了几块"，
      // 有落差的断桥才像断桥。第一段永远是 0（出生点不动），相邻差 ≤ 32（一步跳得上去）。
      var steps = [0, 32, -32];
      var prevDy = 0;
      for (var s2 = 1; s2 < segs.length; s2++) {
        var pick = steps[ri(0, steps.length - 1)];
        // 相邻落差太大就退成"同高"，宁可平一段也不要出现跳不上去的台阶
        if (Math.abs(pick - prevDy) > 40) pick = prevDy;
        segs[s2].dy = pick;
        prevDy = pick;
      }
      segs[0].dy = 0;

      this.layoutFloor(segs);
      this.bridgeGaps = gaps;

      // 少而精的浮台：3 段。断桥的重点是"脚下有坑"，不是又摆一地台阶
      var layout = flatSkeletonLayout({
        floor: params.floor, nonCombat: false,
        viewW: params.viewW, viewH: params.viewH,
        levelWidth: params.levelWidth, groundY: params.groundY,
        countOverride: 3
      });
      this.platformSpots = layout.platforms.slice();
      this._flatLayout = layout;
      for (var p = 0; p < layout.platforms.length; p++) {
        var spot = layout.platforms[p];
        this.spawnPlatformAt(spot.x0, spot.y, spot.len);
      }
      // 断桥加料开关：塌陷房不加（它有自己的一套压力，加料会互相打架）、
      // 精英 / 层主房不加（一只额外的对岸射手能把精英房直接变成不可玩）
      var rt = (this.roomNode && this.roomNode.type) || 'enemy';
      this.decorateBridge(gaps, segs, {
        sniper: rt === 'enemy' && !this._roomMechanic && this.floor >= 8,
        plank: !this._roomMechanic && rt !== 'boss',
        rocks: rt !== 'boss'
      });
      return true;
    },
  decorateBridge: function (gaps, segs, opts) {
      var self = this;
      opts = opts || {};
      var parts = this.skeletonParts;
      var push = function (o) { if (o) parts.push(o); return o; };
      this._bridgeActive = true;
      this._bridgeFog = [];
      this._bridgeHazards = [];
      this._bridgeRocks = [];
      this._plank = null;

      var segOf = function (x) {
        for (var i = 0; i < segs.length; i++) {
          if (x >= segs[i].x0 - 4 && x <= segs[i].x1 + 4) return segs[i];
        }
        return segs[segs.length - 1];
      };

      // ---------- 桥面：结构缝（每 256px 一道）----------
      segs.forEach(function (s) {
        var topY = self.groundY + (s.dy || 0);
        for (var px = s.x0 + 128; px < s.x1 - 64; px += 256) {
          push(self.add.image(px, topY + 32, TEX.pier).setOrigin(0.5, 0.5).setDepth(2));
        }
      });

      // ---------- 每个缺口：断面 + 深渊 + 雾 + 落点裂纹 ----------
      gaps.forEach(function (g, gi) {
        var leftSeg = segOf(g.x0 - 8);
        var rightSeg = segOf(g.x1 + 8);
        var yL = self.groundY + ((leftSeg && leftSeg.dy) || 0);
        var yR = self.groundY + ((rightSeg && rightSeg.dy) || 0);

        // 断面：左侧岸的右缘 / 右侧岸的左缘（两张镜像的图，一图一用途）
        push(self.add.image(g.x0 - 48, yL, TEX.gapL).setOrigin(0, 0).setDepth(2));
        push(self.add.image(g.x1, yR, TEX.gapR).setOrigin(0, 0).setDepth(2));

        // 深渊渐隐：铺满缺口（宽度是 128 或 192，用 tileSprite 平铺到实际宽度）
        var abyss = push(self.add.tileSprite(g.x0, Math.max(yL, yR) + 2, g.x1 - g.x0, 160, TEX.abyss)
          .setOrigin(0, 0).setDepth(0));
        // TileSprite 的 texture 是它内部生成的画布（key 是 uuid），验收要用标记位认它
        abyss._isAbyss = true;

        // 雾气粒子：缓慢上浮 + 左右轻摆（不走 tween —— 换房销毁对象时容易留下空 tween）
        for (var f = 0; f < 7; f++) {
          var fog = push(self.add.image(
            g.x0 + 14 + Math.random() * Math.max(20, (g.x1 - g.x0) - 28),
            yL + 40 + Math.random() * 80, TEX.fog
          ).setDepth(1).setAlpha(0));
          self._bridgeFog.push({
            img: fog, top: Math.min(yL, yR) - 6,
            speed: rnd(9, 20), phase: Math.random() * 6.28, amp: rnd(3, 8), span: 120
          });
        }

        // 落点撞击裂纹：缺口右侧的落脚点（暗示"有人从对面跳过来砸在这儿"）
        push(self.add.image(g.x1 + 54, yR, TEX.landCrack).setOrigin(0.5, 0).setDepth(2).setAlpha(0.85));

        // ---------- §4.3 ② 落石：只在玩家靠近缺口前后 300px 时触发 ----------
        if (opts.rocks) {
          self._bridgeHazards.push({ x0: g.x0, x1: g.x1, y: Math.min(yL, yR), nextAt: 0 });
        }

        // ---------- §4.3 ③ 残板：缺口中央一块悬空板，站上去 0.8 秒后掉 ----------
        if (opts.plank && gi === 0 && (g.x1 - g.x0) >= 160) {
          self.spawnResidualPlank((g.x0 + g.x1) / 2, Math.max(yL, yR) - 96);
        }

        // ---------- §4.3 ① 对岸射手：缺口右侧固定 1 只远程（复用常规刷怪）----------
        if (opts.sniper && gi === 0) {
          var sx = Math.min(self.levelWidth - 200, g.x1 + 220);
          var e = self.spawnEnemy(self.floor >= 14 ? 'necro' : 'weaver', sx, yR - 120, self.floor);
          if (e) e._bridgeSniper = true;    // 调试用标记：缺口旁"守桥"的那一只
        }
      });
    },
    /** §4.3 ③ 残板：一块可站的单向板，站满 0.8s 就掉 */
  spawnResidualPlank: function (x, y) {
      var t = this.solids.create(x, y, TEX.platform);
      t.setOrigin(0.5, 0.5);
      t.setVisible(false);
      t.refreshBody();
      if (t.body && TOGGLES.oneWay) {
        t.body.checkCollision.down = false;
        t.body.checkCollision.left = false;
        t.body.checkCollision.right = false;
      }
      this.platformTiles.push(t);
      var vis = this.add.image(x, y - 10, TEX.plankOk).setOrigin(0.5, 0).setDepth(3);
      this.skeletonParts.push(vis);
      this._plank = {
        x: x, y: y, tile: t, vis: vis, standMs: 0, dropped: false, fallVy: 0
      };
    },
    /**
     * 断桥的活体装饰：雾 / 落石 / 残板（2.9.2 §4.2–§4.3）
     * ------------------------------------------------------------
     * 走主 update 而不是 tween / timer：换房会销毁这些对象，
     * 而 tween 与 timedEvent 不跟着消失 —— 留下的空回调是这类
     * 「只在特定房间出现」的功能最常见的坑（也是本项目出现过的 bug 类型）。
     */
  updateBridgeFx: function (dt, time) {
      // ---------- 雾：缓慢上浮，升到顶回到底部 ----------
      var fog = this._bridgeFog;
      if (fog && fog.length) {
        for (var i = 0; i < fog.length; i++) {
          var f = fog[i];
          if (!f.img || !f.img.active) continue;
          f.img.y -= f.speed * dt / 1000;
          if (f.img.y < f.top) f.img.y = f.top + f.span;
          f.img.x += Math.sin(time / 900 + f.phase) * f.amp * dt / 1000;
          // 中间最浓、两头最淡：雾不该在缺口边缘画出一条硬线
          var k = clamp((f.img.y - f.top) / f.span, 0, 1);
          f.img.setAlpha(0.52 * Math.sin(Math.PI * k));
        }
      }

      // ---------- 落石：玩家进缺口前后 300px 才开始计时 ----------
      var hz = this._bridgeHazards;
      if (hz && hz.length && this.running && !this.heroDead) {
        for (var h = 0; h < hz.length; h++) {
          var z = hz[h];
          if (this.hero.x < z.x0 - 300 || this.hero.x > z.x1 + 300) continue;
          if (!z.nextAt) z.nextAt = time + rnd(700, 1300);
          if (time < z.nextAt) continue;
          z.nextAt = time + rnd(2400, 3600);
          this.spawnRockfall((z.x0 + z.x1) / 2 + rnd(-40, 40), z.y);
        }
      }
      var rocks = this._bridgeRocks;
      if (rocks && rocks.length) {
        for (var r = rocks.length - 1; r >= 0; r--) {
          var rk = rocks[r];
          rk.t += dt;
          if (rk.phase === 'warn') {
            // 0.6s 地面阴影预警：没这一步就是抽奖（可以闪，前提是看得见）
            var p = clamp(rk.t / rk.warnMs, 0, 1);
            if (rk.shadow && rk.shadow.active) {
              rk.shadow.setScale(0.7 + p * 1.5);
              rk.shadow.setAlpha(0.16 + p * 0.34);
            }
            if (rk.t >= rk.warnMs) {
              rk.phase = 'fall';
              rk.t = 0;
              if (rk.shadow) { rk.shadow.destroy(); rk.shadow = null; }
              rk.rock = this.add.image(rk.x, this.hudSafeTop(), TEX.rockfall).setDepth(9);
              rk.vy = 0;
            }
            continue;
          }
          var rock = rk.rock;
          if (!rock || !rock.active) { rocks.splice(r, 1); continue; }
          rk.vy += 1900 * dt / 1000;
          rock.y += rk.vy * dt / 1000;
          rock.rotation += dt / 240;
          var hb = this.hero;
          if (!this.heroDead && hb && Math.abs(rock.x - hb.x) < 32 && Math.abs(rock.y - (hb.y - 40)) < 44) {
            this.damageHero(Math.max(6, Math.round(8 + this.floor * 0.6)), null, false, rock.x);
            this.showFloat(hb.x, hb.y - 96, '落石!', '#c8b8a0', 15);
            if (state.settings.screenShake2D !== false) {
              this.cameras.main.shake(120, 0.005);
            }
            rock.destroy();
            rocks.splice(r, 1);
            continue;
          }
          if (rock.y >= rk.y) {
            this.spark(rock.x, rk.y, 0x9a90b0);
            this.showFloat(rock.x, rk.y - 26, '落石', '#9a90b0', 12);
            if (state.settings.screenShake2D !== false) {
              this.cameras.main.shake(80, 0.003);
            }
            rock.destroy();
            rocks.splice(r, 1);
          }
        }
      }

      // ---------- 残板：站 0.8s 掉，离开就恢复（不惩罚"只是路过"）----------
      var pl = this._plank;
      if (pl && !pl.dropped) {
        var ph = this.hero;
        var standing = !this.heroDead && ph && ph.body && ph.body.blocked.down &&
          Math.abs(ph.x - pl.x) < 30 && Math.abs(ph.y - (pl.y - 10)) < 14;
        if (standing) {
          pl.standMs += dt;
          if (pl.standMs > 240 && pl.vis && pl.vis.texture.key !== TEX.plankLoose) {
            pl.vis.setTexture(TEX.plankLoose);     // 先"松"一下，再掉
          }
          if (pl.standMs >= 800) {
            pl.dropped = true;
            if (pl.tile) { pl.tile.destroy(); pl.tile = null; }
            if (pl.vis) pl.vis.setTexture(TEX.plankFalling).setAlpha(0.85);
            pl.fallVy = 40;
            this.showFloat(pl.x, pl.y - 46, '残板碎了', '#c8b0a0', 14);
            this.spark(pl.x, pl.y, 0x8a6a52);
            sfx('thorn');
          }
        } else {
          pl.standMs = Math.max(0, pl.standMs - dt * 1.6);
          if (pl.vis && pl.standMs < 200 && pl.vis.texture.key !== TEX.plankOk) {
            pl.vis.setTexture(TEX.plankOk);
          }
        }
      }
      if (pl && pl.dropped && pl.vis && pl.vis.active) {
        pl.fallVy += 1600 * dt / 1000;
        pl.vis.y += pl.fallVy * dt / 1000;
        pl.vis.setAlpha(Math.max(0, 0.85 - (pl.vis.y - pl.y) / 240));
        if (pl.vis.y > this.groundY + 420 || pl.vis.alpha <= 0.02) {
          pl.vis.destroy();
          pl.vis = null;
        }
      }
    },
    /** 落石预警：地面阴影（0.6s 后石头落下，见 updateBridgeFx） */
  spawnRockfall: function (x, surfaceY) {
      var shadow = this.add.ellipse(x, surfaceY + 2, 8, 4, 0x000000, 0.35).setDepth(2);
      if (!this._bridgeRocks) this._bridgeRocks = [];
      this._bridgeRocks.push({
        x: x, y: surfaceY, phase: 'warn', t: 0, warnMs: 600,
        shadow: shadow, rock: null, vy: 0
      });
      this.showFloat(x, surfaceY - 30, '落石!', '#ffd76a', 13);
      sfx('spearwind');
    },
    /**
     * 铺一个房间的地形（buildLevel 的唯一地形入口）
     * legacy 模式绕过骨架选择，直接平厅 —— 即 2.8 行为。
     */
  buildTerrain: function (node) {
      var params = this.skeletonParams(node);
      params.noPlatforms = !!this._noPlatforms;
      // 3.0.2 · §1.6：机制房不抽竖塔（机制优先）。这一条与 buildLevel 里的顺序改动配套 ——
      // 少了它，被"机制优先"跳过抽签的机制房会在 buildTerrain 里再抽一次，
      // 抽到 vertical 就会得到"骨架是竖塔、坐标系还是横厅"的半成品。
      params.noVertical = !!this._roomMechanic || !!this._verticalRoom;
      var sk = this._forceSkeleton || this._pickedSkeleton ||
        ((SKELETON.mode === 'legacy') ? 'flat' : this.pickSkeleton(params));
      // 回退开关：塌陷房抽到双层 / 断桥时，若对应开关关掉就退回平厅（方案 §11）
      if (!this._forceSkeleton && this._roomMechanic === 'collapse') {
        if (sk === 'double' && !MECHANIC.collapseOnDouble) sk = 'flat';
        if (sk === 'bridge' && !MECHANIC.collapseOnBridge) sk = 'flat';
      }
      this._terrainParams = params;
      SKELETON.samples++;
      // applySkeleton 会返回**实际落成**的骨架：双层/断桥在窄视口放不下时会退回平厅，
      // 调试与图鉴必须看到真实结果，而不是抽签结果。
      var actual = this.applySkeleton(sk, params);
      this.roomSkeleton = actual;
      SKELETON.last = {
        mode: SKELETON.mode, skeleton: actual, picked: sk,
        floor: params.floor, roomType: params.roomType
      };
      // 地形铺完再放魂晶：数量/位置/颜色是"房间级"决策，不能跟着单段平台走。
      // 机制房（塌陷回廊）自己放钥匙，用 noCrystals 跳过常规投放。
      if (!(node && node.noCrystals)) this.populateRoomCrystals();
    },
    /** 旧入口保留：外部 / 调试直接调用时等价于"平厅骨架" */
  spawnPlatforms: function (floor) {
      var params = this.skeletonParams(this.roomNode);
      params.floor = floor;
      this.buildFlatSkeleton(params);
    },
    /**
     * 在指定位置铺一段平台
     * left 是平台左边缘（TileSprite 的 x），y 是平台中线。
     * 碰撞体按 64px 一格铺，视觉交给一整条 TileSprite（9 段平台 = 9 次绘制，
     * 而不是 40+ 个精灵）。
     */
  spawnPlatformAt: function (left, y, len) {
      var w = len * 64;
      for (var j = 0; j < len; j++) {
        var t = this.solids.create(left + 32 + j * 64, y, TEX.platform);
        t.setOrigin(0.5, 0.5);
        t.setVisible(false);   // 碰撞体不可见，视觉交给整段 TileSprite
        t.refreshBody();
        // ===== v2.9 P1：单向平台 =====
        // 只保留「从上方踩住」这一面（body.up），其余三面关闭：
        //   · 从下往上跳 → 不再被顶住（原来最常见的"跳不上去、卡一下"）
        //   · 左右不再挡人 → 贴边跑不会被平台侧面挂住
        //   · 从上面落下仍然踩得住（up 面照旧）
        // 加速下坠时再把 up 临时关掉，就能直接穿过平台落到下一层。
        if (t.body && TOGGLES.oneWay) {
          t.body.checkCollision.down = false;
          t.body.checkCollision.left = false;
          t.body.checkCollision.right = false;
        }
        this.platformTiles.push(t);
      }
      // 2.9.1 F1：可穿的浮台画成"薄、冷、下缘化掉"的光片。
      // 顶面对齐碰撞面（y−10），底面用 28px 的渐变收成透明 —— 玩家看底面就知道能穿。
      var strip = this.add.tileSprite(left, y - 10, w, 28, TEX.platThin)
        .setOrigin(0, 0).setDepth(2);
      strip._thin = true;    // 调试 / 回归用：这是"可穿的薄浮台"，不是实体楼板
      this.platformStrips.push(strip);

      // 平台不再自己长魂晶：v2.9 P1 改成"房间级投放"（保底 1 + 30% 第二颗），
      // 由 populateRoomCrystals 统一决定数量、位置与颜色。
      var midX = left + w / 2;
      var topY2 = y - 20;
      this.platformPerches.push({ x: midX, y: topY2, len: len, crystal: false });
    },
    /**
     * 玩家 ↔ 地形：要不要碰撞（3.0 批7）
     * ------------------------------------------------------------
     * 返回 false = 这一帧放行（穿过去）。
     *  **只放行薄板**（塔内楼板 / 浮台）：墙与实体楼板永远挡 —— 边界是边界。
     * 竖塔的"按 ↓ 下一层"走这一层过滤，**不去改平台 body**：
     * 那个 body 是所有实体共用的，关了它同层敌人会跟着掉下去。
     * 横厅的加速下坠仍走 `setPlatformPassThrough`（tile 级、既有行为，回归在验它）。
     */
  heroTileFilter: function (spr, tile) {
      if (!tile) return true;
      if (tile._solidDeck) return true;
      if (this._dropUntil && this.time.now <= this._dropUntil) return false;
      if (this._platformPass) return false;
      return true;
    },
    /**
     * 敌人 ↔ 地形：要不要碰撞（3.0 批7 · §2.6）
     * 只有"这只怪自己在穿层窗口里"才放行 —— 旁边那几只照旧站着。
     * 飞行怪根本不走这条（`checkCollision.none = true`），墙与井底照旧挡它。
     */
  enemyTileFilter: function (spr, tile) {
      if (!spr || !tile) return true;
      if (tile._solidDeck) return true;
      if (spr._deckPassUntil && this.time.now < spr._deckPassUntil) return false;
      return true;
    },
    /**
     * 加速下坠期间临时关掉「单向平台的上表面」
     * 松键 / 落地立刻恢复；进房时新平台的 up 面默认是开的。
     * ⚠️ 3.0 批7 之后它只负责**横厅的加速下坠**：竖塔里禁掉空中连穿（§2.5），
     *    玩家的「按 ↓ 下一层」改走 heroTileFilter（单方级别，不影响敌人）。
     */
  setPlatformPassThrough: function (on) {
      on = !!on;
      if (this._platformPass === on) return;
      this._platformPass = on;
      for (var i = 0; i < this.platformTiles.length; i++) {
        var t = this.platformTiles[i];
        if (!t || !t.body || t._solidDeck) continue;   // 双层骨架的实体上层 / 竖塔的墙：不可穿
        t.body.checkCollision.up = !on;
      }
    },
    /**
     * 脚下踩的是不是**可穿的薄板**（3.0 批5）
     * 只有站在它上面时按 ↓ 才有意义；站在井底地面上按 ↓ 什么都不该发生。
     */
  standingOnThin: function () {
      var h = this.hero;
      if (!h || !h.body) return false;
      if (!(h.body.blocked.down || h.body.touching.down)) return false;
      var footY = h.y;                      // origin(0.5, 1) → hero.y 就是脚底
      for (var i = 0; i < this.platformTiles.length; i++) {
        var t = this.platformTiles[i];
        if (!t || !t.body || t._solidDeck) continue;
        var top = t.body.top;
        if (Math.abs(top - footY) <= 6 && h.x >= t.body.left - 8 && h.x <= t.body.right + 8) return true;
      }
      return false;
    },
    /**
     * 开始穿一层（3.0 批5 · §2.5）
     * ------------------------------------------------------------
     * 关掉单向平台的上表面 + 给一个向下的初速让脚离开楼板，
     * 220ms 后**强制**恢复碰撞。为什么是 220ms：楼板视觉厚 28px，
     * 按 120 初速 + 1700 重力算，220ms 内下落约 67px —— 刚好穿过楼板，
     * 但远不到下一层（220px 下方），所以"穿一层就停"。
     * **这条不是手感参数，是设计红线**：允许一路穿到底，
     * 10 层楼板就退化成装饰，玩家 5 秒到井底，每层"要不要停"的决定全部消失。
     */
  startDropThrough: function () {
      this.dropHeroThrough(TOWER.dropVy);
      sfx('jump');
    },
    /**
     * 直接跳到本层第 index 个房间（不走地图连线，作弊 / 调试用）
     * 与 enterRoom 的区别：不做「只能走相邻房间」的校验 ——
     * 但后面的收尾（buildLevel / 环境重掷 / 事件）与正常进房完全一致。
     */
  gotoRoomByIndex: function (index) {
      if (!this.running || !this.floorMap || !this.floorMap.nodes) return false;
      var n = this.floorMap.nodes[index];
      if (!n) return false;
      if (this.mapOpen) this.closeMap();
      this.floorMap.current = n;
      n.visited = true;
      this.cameras.main.flash(300, 6, 6, 18);
      this.buildLevel(n);
      var def = ROOM_TYPES[n.type] || ROOM_TYPES.enemy;
      this.showCenter('第 ' + this.floor + ' 层 · ' + def.name, def.center || '#ffd76a');
      this.rollRoomEnv(n.type);
      sfx('door');
      setBgmScene(bgmForRoom(n.type));
      return true;
    },
    /**
     * 直接跳到第 floor 层（作弊面板 / 开发者命令的「跳层」）
     * ------------------------------------------------------------
     * 与 gotoRoomByIndex 的区别：那个只换房间、层数原样；这个连**层**一起换。
     * 宿主必须先把该层的房间规划下发（setFloorPlan），这里按新规划重取本层地图。
     * 不做 nextFloor 的结算（不加金币、不扣深渊侵蚀）—— 调试用，别改玩家数值。
     */
  gotoFloorByIndex: function (floor) {
      if (!this.running) return false;
      var n = Math.max(1, Math.round(floor));
      var map = this.makeFloorMap(n);
      if (!map || !map.nodes || !map.nodes.length) return false;
      this.floorMap = map;
      this.floor = n;
      this.roomNode = map.current;
      // 与 nextFloor 对齐的本层状态（不清的话脉冲节拍 / 机制保底会带着旧层计数）
      this._floorRoomsCleared = 0;
      this._floorMechanicCount = 0;
      this._floorMechanicKinds = {};
      this._totemUsedFloor = false;
      this.resetSkill(false);
      this.pulseAt = this.time.now + this.pulseInterval();
      this.refreshHud();
      // 真正重建战场：落在第 0 间（buildLevel 会把 this.floor 对齐到 floorMap.floor）
      if (this.mapOpen) this.closeMap();
      return this.gotoRoomByIndex(0);
    },
  spawnPortal: function () {
      this.portal = this.add.image(this.levelWidth - 100, this.groundY - 45, TEX.portal)
        .setDepth(5).setAlpha(0.25).setVisible(false);
      this.physics.add.existing(this.portal, true);
    },
    /** 把出生点挪到最近的安全地面（缺口右侧优先，保持"向前"） */
  adjustSpawnX: function (x) {
      if (!this.isOverGap(x)) return x;
      var segs = this.groundSegments;
      for (var i = 0; i < segs.length; i++) {
        if (x < segs[i].x0) return segs[i].x0 + 60;
      }
      return Math.max(0, this.levelWidth - 160);
    },
    /**
     * 某个横坐标处的地面**上表面** y
     * ------------------------------------------------------------
     * 断桥允许三段桥面 ±32px 落差（反馈 §4.2"有落差的断桥才像断桥"），
     * 于是「地面高度」不再是全局常量 groundY。凡是"把东西放到地上 / 判断谁沉到地底"
     * 的地方都要走这里，否则差一段就会把怪吸到上一层或者判它掉出关卡。
     */
  groundSurfaceAt: function (x) {
      var segs = this.groundSegments;
      if (segs && segs.length) {
        for (var i = 0; i < segs.length; i++) {
          if (x >= segs[i].x0 - 8 && x <= segs[i].x1 + 8) {
            return this.groundY + (segs[i].dy || 0);
          }
        }
      }
      return this.groundY;
    },
    /** 竖塔里离某个 y 最近的楼板（含井底）：掉落回传 / 批7 的穿层判定共用 */
  nearestTowerDeckY: function (y) {
      var best = this.groundY, bd = Math.abs(y - this.groundY);
      var decks = this.towerDecks || [];
      for (var i = 0; i < decks.length; i++) {
        var dd = Math.abs(y - decks[i].y);
        if (dd < bd) { bd = dd; best = decks[i].y; }
      }
      return best;
    },
    /** 掉落传送目标：缺口**右侧**最近的安全段（不往回送） */
  pitRespawnX: function (x) {
      var segs = (this.groundSegments && this.groundSegments.length)
        ? this.groundSegments : [{ x0: 0, x1: this.levelWidth }];
      for (var i = 0; i < segs.length; i++) {
        if (x < segs[i].x0) return segs[i].x0 + 70;
      }
      return Math.min(this.levelWidth - 140, Math.max(segs[segs.length - 1].x0 + 70, x));
    },
    /**
     * 调试入口：直接起一个房间（不走楼层序列）
     * 预览页与自动化验收共用。调用前需要引擎已 startRun。
     */
  buildDebugRoom: function (opts) {
      opts = opts || {};
      if (!this.ready) return false;
      var floor = opts.floor || 10;
      this.floor = floor;
      if (this.floorMap) this.floorMap.floor = floor;
      this.levelWidth = opts.levelWidth || Math.max(2200, Math.round(this.scale.width * 2));
      this.groundY = this.scale.height - 96;
      this.applyCameraBounds();
      this.previewMode = true;
      // 骨架可由调试入口指定（预览页的「骨架」下拉）：flat / double / bridge
      var sk = opts.skeleton || 'flat';
      this._forceSkeleton = (sk === 'double' || sk === 'bridge') ? sk : 'flat';
      // 断桥生成时靠它把缺口固定成 1 处（方案 §6.2）—— 调试房走 buildLevel 之外的路，
      // 所以单独给一个提示位，buildLevel 里会被清掉。
      this._mechGapCap = opts.mechanic || 'collapse';
      var node = {
        type: 'enemy', col: 1, row: 1, visited: true, links: [],
        noEnemies: true, noCrystals: true, noPlatforms: true, debugRoom: true,
        mechanic: opts.mechanic || 'collapse'
      };
      this.roomNode = node;
      if (this.floorMap) this.floorMap.current = node;
      this.running = true;
      this.heroDead = false;
      // 调试重开必须干净：上一局可能死在死亡面板里，死亡状态不清掉 updateHero 会直接返回，
      // 表现为"人站着不动、魂晶读条永远 0%"。
      this.deathOpen = false; this.mapOpen = false; this.shopOpen = false;
      this.confirmOpen = false; this.pauseOpen = false; this.choiceOpen = false;
      this.codexOpen = false; this.relicOpen = false;
      var layers = ['deathLayer', 'mapLayer', 'shopLayer', 'confirmLayer', 'pauseLayer', 'choiceLayer', 'codexLayer'];
      for (var li = 0; li < layers.length; li++) {
        if (this[layers[li]]) { try { this.destroyLayer(layers[li]); } catch (e) { /* 忽略 */ } }
      }
      try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      this.hero.setAlpha(1).setAngle(0).setVisible(true);
      if (this.hero.body) this.hero.body.checkCollision.none = false;
      this.hero.hp = this.hero.maxHp;
      this.buildLevel(node);          // clearLevel → buildTerrain（强制骨架）→ portal
      this._forceSkeleton = null;
      this._mechGapCap = null;
      this._roomMechanic = opts.mechanic || 'collapse';   // 调试房默认就是塌陷（样板房叫「塌陷回廊」）
      // 每次预览都从干净的一局开始（否则上一局的护盾 / 狂怒 / 金币会污染对照数据）
      this.points = 0; this.kills = 0; this.roomsCleared = 0;
      this.hero.hp = this.hero.maxHp;
      this.hero.shield = 0;
      this.hero.stamina = this.hero.maxStamina;
      this.fury = 0; this.furyUntil = 0; this.link = 0;
      this.invulnUntil = 0; this._hurtAt = 0; this._pitLockUntil = 0;
      this.startCollapse(opts);
      return true;
    },
    /** 开放传送门（门对象丢失时补建，保证界面状态与场景一致） */
  openPortal: function (quiet) {
      if (!this.portal) this.spawnPortal();
      if (!this.portal) return false;
      var first = !this.portalOpen;
      var settleNow = !TOGGLES.settleAtDoor || this._roomMechanic === 'hold';
      this.portalOpen = true;
      this.portal.setVisible(true).setAlpha(1);
      if (!quiet && first) {
        var def = this.roomNode ? (ROOM_TYPES[this.roomNode.type] || ROOM_TYPES.enemy) : ROOM_TYPES.enemy;
        this.showCenter(def.name + (settleNow ? '已清空 · 领取奖励后打开地图' : '已清空 · 走向右方传送门'), '#73f0b4');
      }
      // 2.9.4：守点房达成即结算（选完奖励由宿主直接开地图）；其他房型仍过门结算。
      // 门始终亮着，所以守点房关掉地图后也能走门兜底。
      if (first && settleNow) this.settleRoomClear();
      this.refreshHud();
      return true;
    },
    /** 选完奖励后是否由宿主直接开地图：只有守点房走这条捷径 */
  shouldAutoMapAfterChoice: function () {
      return this._roomMechanic === 'hold' && !!this._roomSettled;
    },
    /** 房间目标初始化（buildLevel 调用） */
  initRoomObjective: function (roomType) {
      if (nonCombatRoom(roomType)) { this.roomObjective = null; return; }
      this.roomObjective = { type: 'clear', need: 1, got: 0, done: false };
    },
    /** 推进房间目标；返回 true 表示"刚刚完成"（P4 的表现层会用） */
  updateRoomObjective: function () {
      var o = this.roomObjective;
      if (!o || o.done) return false;
      if (o.type === 'clear') {
        var alive = 0;
        for (var i = 0; i < this.enemies.length; i++) {
          var e = this.enemies[i];
          if (e && e.alive) alive++;
        }
        o.got = alive === 0 ? o.need : 0;
        if (alive === 0) { o.done = true; return true; }
      }
      if (o.type === 'collect') {
        // got 由 takeCrystal 累加（塌陷回廊的钥匙）
        if (o.got >= o.need) { o.done = true; return true; }
      }
      // P4.2 / P4.3：hold / timed 在各自控制器里推进 got
      return false;
    },
    /** 房间是否已达成目标（统一目标 + 非战斗房目标物） */
  isRoomCleared: function () {
      this.updateRoomObjective();
      if (this.roomObjective && !this.roomObjective.done) return false;
      // 没有 objective（非战斗房 / 旧存档路径）：退回"敌人全灭"的旧判定
      if (!this.roomObjective) {
        var alive = this.enemies.filter(function (e) { return e.alive; }).length;
        if (alive > 0) return false;
      }
      if (this.roomGoal && !this.roomGoal.done) return false;
      return true;
    },
  checkFloorClear: function (quiet) {
      if (!this.isRoomCleared()) return;
      // 塌陷回廊：目标达成不等于门自己开 —— 要由控制器播完解封表现再开门
      if (this.collapse && !this.collapse.unlocked) { this.unlockCollapse(false); return; }
      if (this.portalOpen && this.portal) return;
      this.openPortal(quiet);
    },
    /** 走进传送门：打开地图选择下一个房间；Boss 房间则深入下一层 */
  nextFloor: function () {
      if (!this.portalOpen || this.mapOpen) return;
      // 调试单房间（塌陷回廊预览页）：没有宿主回话，必须排在等待 ack 之前
      if (this.previewMode) { if (this.finishPreviewRun()) return; }
      // 守点房已在开门时结算，过门只负责开地图；其他房型在这里结算并等宿主回话。
      var settleAtDoor = TOGGLES.settleAtDoor && this._roomMechanic !== 'hold';
      if (settleAtDoor && !this._roomSettled) {
        // 先立门闩再发事件：失守 / 非战斗房会在事件里同步 ack，不能发生重入后又被盖回 true
        this._awaitClearAck = true;
        this._awaitClearAckUntil = this.time.now + 3000;
        this.settleRoomClear();
        return;
      }
      // updateHero 每帧都会尝试过门；奖励面板没处理完时停在这里
      if (settleAtDoor && this._awaitClearAck) return;
      this.portalOpen = false;
      var node = this.roomNode;
      if (node) { node.visited = true; node.cleared = true; }
      this.roomsCleared = (this.roomsCleared || 0) + 1;

      if (node && node.type === 'boss') {
        this.points += 8;
        var next = this.floor + 1;
        this.floor = next;
        this.floorMap = this.makeFloorMap(next);
        this._floorRoomsCleared = 0;   // 新一层：脉冲节拍从头计
        this._floorMechanicCount = 0;  // 新一层：机制房保底计数重置
        this._floorMechanicKinds = {}; // 新一层：机制种类也重置（保底优先挑没出现过的）
        this._totemUsedFloor = false;  // 不朽图腾：每层一次
        this.resetSkill(false);   // 每层一次：深入下一层后技能可再次使用
        // 深渊侵蚀：每深入一层扣 3 点生命（文字版试炼的规则，实时里同样保留）
        var erode = 3;
        this.hero.hp = Math.max(1, this.hero.hp - erode);
        this.showFloat(this.hero.x, this.hero.y - 96, '深渊侵蚀 -' + erode, '#c79aff', 16);
        // 诅咒与环境效果换层重掷：交给宿主（它持有内核的诅咒池与环境池），
        // 掷完会通过 setCursesEnv 回传，保证 2D 与内核（文字模式）用的是同一份数据
        if (this.game && this.game.events) this.game.events.emit('trial2d:floor', { floor: next });
        this.emitRt('rt:floor', {
          floor: next, points: Math.round(this.points),
          roomsCleared: this.roomsCleared || 0,
          rooms: this.floorMap.nodes.length,
          plan: !!this.floorMap.fromPlan
        });
        this.roomNode = this.floorMap.current;
        this.refreshHud();
        this.showCenter('层主已陨落 · 深入第 ' + next + ' 层', '#ffd76a');
        sfx('floor');
        setBgmScene('explore');
        console.log('[战斗2D] Boss 击败，进入第 ' + next + ' 层 · 金币 ' + this.points);
        // ⚠️ 换层存档必须放在**这里**，不能放在上面（原来就在 rt:floor 之前）
        // ------------------------------------------------------------
        // 上面那句 `rt:floor` 会让宿主：生成新层的房间序列 → 重掷环境 → 下发新规划
        // → 让引擎按新规划重建地图。在那之前存盘，写进去的是
        // 「新层数 + **旧层**的房间序列 + 旧环境」这种自相矛盾的组合 ——
        // 读档后地图与房间类型会整个错位（"2D 存档有问题"的另一面）。
        // 放到这里，state 与引擎都已经是新层的一致状态。
        this.notifyCheckpoint('floor');
        // 击败层主后：先在画面内打开商店，关闭后再进入地图选下一个房间
        this.pendingMapAfterShop = true;
        this.openShop();
        return;
      }
      this.openMap();
    },
    /** 点击地图上的房间进入 */
  enterRoom: function (n) {
      if (!this.mapOpen || !n || !this.floorMap) return;
      var cur = this.floorMap.current;
      if (!cur || cur.links.indexOf(n.id) < 0) return;   // 只能走进相邻房间

      this.floorMap.current = n;
      n.visited = true;
      this.closeMap();
      this.cameras.main.flash(300, 6, 6, 18);
      this.buildLevel(n);

      var def = ROOM_TYPES[n.type] || ROOM_TYPES.enemy;
      this.showCenter('第 ' + this.floor + ' 层 · ' + def.name, def.center || '#ffd76a');
      console.log('[战斗2D] 进入房间：' + def.name + '（第 ' + this.floor + ' 层 · 第 ' + (n.col + 1) + ' 列 第 ' + (n.row + 1) + ' 行）');

      // 环境效果：每进一个房间重掷一次（宿主用袋抽发牌，掷完通过 setCursesEnv 回传）
      this.rollRoomEnv(n.type);

      // 音效：开门 + 按房间类型切 BGM 与登场音
      sfx('door');
      setBgmScene(bgmForRoom(n.type));
      if (n.type === 'elite') sfx('elite');
      else if (n.type === 'mirror') sfx('mirror');
      else if (n.type === 'boss') sfx('boss');
      else if (n.type === 'shop') sfx('coin');
      else if (n.type === 'rest') sfx('heal');
      else if (n.type === 'event') sfx('door');
      // 进房存档：中途刷新 / 崩溃只回退到房间入口，不丢整层
      this.notifyCheckpoint('room');
    },
    /**
     * 把宿主下发的楼层规划铺成一张地图
     * ------------------------------------------------------------
     * 两种写法：
     *   { rooms: ['enemy','elite','treasure'] }            简写：引擎自动补入口与 Boss
     *   { cols: [['start'],['enemy','mirror'],['boss']] }  全权控制（引擎只负责连线）
     * 元素既可以是类型名，也可以是 { type, name, desc, payload }；
     * payload 会原样带到 rt:room 事件与 debug() 里，供宿主携带商店目录 / 事件数据。
     * 返回 null 表示规划不可用，调用方退回内置自造地图（不会把玩家困住）。
     */
  floorMapFromPlan: function (plan, floor) {
      if (!plan) return null;
      var spec = plan.cols;
      if (!spec && plan.rooms && plan.rooms.length) {
        spec = [[{ type: 'start' }]].concat(plan.rooms.map(function (r) { return [r]; }));
        var tail = spec[spec.length - 1][0];
        var tailType = (typeof tail === 'string') ? tail : (tail && tail.type);
        if (tailType !== 'boss') spec.push([{ type: 'boss' }]);
      }
      if (!spec || !spec.length) return null;

      var nodes = [], cols = [], id = 0;
      spec.forEach(function (colSpec, c) {
        var list = (colSpec instanceof Array) ? colSpec : [colSpec];
        var col = list.map(function (s0, i) {
          var o = (typeof s0 === 'string') ? { type: s0 } : (s0 || {});
          var n = {
            id: id++, col: c, row: i,
            type: ROOM_TYPES[o.type] ? o.type : 'enemy',
            links: [], visited: false, cleared: false,
            name: o.name || null, desc: o.desc || null,
            payload: (o.payload !== undefined) ? o.payload : null
          };
          nodes.push(n);
          return n;
        });
        if (col.length) cols.push(col);
      });
      if (!cols.length) return null;
      linkCols(cols);
      var start = cols[0][0];
      start.visited = true;
      return { floor: floor, cols: cols, nodes: nodes, current: start, fromPlan: true };
    },
    /** 取本层的房间图：宿主下发过规划就用宿主的，否则退回内置自造地图 */
  makeFloorMap: function (floor) {
      var m = this.floorMapFromPlan(HOST.floorPlan, floor);
      return m || generateFloorMap(floor);
    },
    /**
     * 用**当前下发的规划**重取本层地图（宿主换层后调用）
     * ------------------------------------------------------------
     * 为什么需要它：nextFloor() 的顺序是「先 makeFloorMap(next) → 再 emit rt:floor
     * → 最后 roomNode = floorMap.current」。宿主只有在收到 rt:floor 时才知道层数变了、
     * 才能生成并下发新一层的房间序列 —— 那时地图已经用旧规划造好了。
     * 于是宿主在该事件里调本函数替换 floorMap，后面那句 roomNode = floorMap.current
     * 自然就指到新地图的入口，不需要引擎再做任何协调。
     */
  rebuildFloorMap: function () {
      if (!this.running || !this.floorMap) return false;
      var m = this.makeFloorMap(this.floor);
      if (!m) return false;
      this.floorMap = m;
      this.roomNode = m.current;
      this.refreshHud();
      return true;
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.房间生成 = {
    TOWER: TOWER,
    PIT: PIT,
    SKELETON: SKELETON,
    ROOM_TYPES: ROOM_TYPES,
    MAP_COLS: MAP_COLS,
    MAP_ROWS: MAP_ROWS,
    ROOM_OBJECTIVE_TYPES: ROOM_OBJECTIVE_TYPES,
    flatSkeletonLayout: flatSkeletonLayout,
    pickRoomType: pickRoomType,
    generateFloorMap: generateFloorMap,
    linkCols: linkCols,
    方法集: 方法集
  };
  for (var __k in P["房间生成"]) {
    if (Object.prototype.hasOwnProperty.call(P["房间生成"], __k)) P._符号表[__k] = P["房间生成"][__k];
  }
  P._模块.push("房间生成");
  P._接线.push(function (表) {
    CHARGE = 表.CHARGE;
    GRAVITY = 表.GRAVITY;
    HOST = 表.HOST;
    MECHANIC = 表.MECHANIC;
    STRENGTH_POTION = 表.STRENGTH_POTION;
    TEX = 表.TEX;
    TOGGLES = 表.TOGGLES;
    bgmForRoom = 表.bgmForRoom;
    callBridge = 表.callBridge;
    clamp = 表.clamp;
    nonCombatRoom = 表.nonCombatRoom;
    ri = 表.ri;
    rnd = 表.rnd;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
    state = 表.state;
  });

})(window.深渊, window.深渊.表现2D);
