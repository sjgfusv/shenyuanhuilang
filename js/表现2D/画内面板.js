// 模块：表现2D/画内面板   职责：商店 / 奖励三选一 / 诅咒抉择 / 事件 / 休整 / 死亡结算 / 暂停菜单 / 图鉴 / 地图
// 依赖：HUD     暴露：深渊.表现2D.画内面板
// 事件：订阅 宿主给选项 — 发布 玩家选择

window.深渊 = window.深渊 || {};
window.深渊.表现2D = window.深渊.表现2D || {};
(function (ns, P) {
  'use strict';
  // 原文件是 (function (global) {…})(window)，块内大量 global.xxx 引用；
  // 这里不改那些引用，只把同名别名补上（纯搬迁，一个字符都不动）。
  var global = window;

  // ── 外部符号前向声明（值由 js/表现2D/桥.js 在全部块就位后统一填入）──
  var BEHAVIOR_NAMES, CHAIN, CHARGE, CORE, CRYSTAL, DIFF_CN,
      ENEMY_TYPES, ENV, FURY, GRAVITY, GUARD, MECH_DIFF,
      PIT, QUALITY_STYLE, RANGED_CHAIN, RHYTHM, ROOM_TYPES, RT_CURSES,
      SKELETON, TOWER, TRAP, UI, WORLD_ENVS, bgmForRoom,
      callBridge, envByName, envPlaceholderText, fixCanvasSize, fmtTime, ri,
      setBgmScene, sfx, state, wrapCN;
  P._外部["画内面板"] = ["BEHAVIOR_NAMES","CHAIN","CHARGE","CORE","CRYSTAL","DIFF_CN","ENEMY_TYPES","ENV","FURY","GRAVITY","GUARD","MECH_DIFF","PIT","QUALITY_STYLE","RANGED_CHAIN","RHYTHM","ROOM_TYPES","RT_CURSES","SKELETON","TOWER","TRAP","UI","WORLD_ENVS","bgmForRoom","callBridge","envByName","envPlaceholderText","fixCanvasSize","fmtTime","ri","setBgmScene","sfx","state","wrapCN"];

  // 先接一次线：本块若在**常量求值时**就用到别的块（如 MECH_BASE 读 STAMINA），
  // 依赖的块此时已经装载完毕（顺序即依赖）。后向依赖由 桥.js 末尾再补一遍。
  (function (表) {
    BEHAVIOR_NAMES = 表.BEHAVIOR_NAMES;
    CHAIN = 表.CHAIN;
    CHARGE = 表.CHARGE;
    CORE = 表.CORE;
    CRYSTAL = 表.CRYSTAL;
    DIFF_CN = 表.DIFF_CN;
    ENEMY_TYPES = 表.ENEMY_TYPES;
    ENV = 表.ENV;
    FURY = 表.FURY;
    GRAVITY = 表.GRAVITY;
    GUARD = 表.GUARD;
    MECH_DIFF = 表.MECH_DIFF;
    PIT = 表.PIT;
    QUALITY_STYLE = 表.QUALITY_STYLE;
    RANGED_CHAIN = 表.RANGED_CHAIN;
    RHYTHM = 表.RHYTHM;
    ROOM_TYPES = 表.ROOM_TYPES;
    RT_CURSES = 表.RT_CURSES;
    SKELETON = 表.SKELETON;
    TOWER = 表.TOWER;
    TRAP = 表.TRAP;
    UI = 表.UI;
    WORLD_ENVS = 表.WORLD_ENVS;
    bgmForRoom = 表.bgmForRoom;
    callBridge = 表.callBridge;
    envByName = 表.envByName;
    envPlaceholderText = 表.envPlaceholderText;
    fixCanvasSize = 表.fixCanvasSize;
    fmtTime = 表.fmtTime;
    ri = 表.ri;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
    state = 表.state;
    wrapCN = 表.wrapCN;
  })(P._符号表);

  /* ===== 以下为 战斗2D.js 原文逐字搬迁（纯搬迁，未改一个字符）===== */

function codexTerrainEntries() {
    var cE = MECH_DIFF.easy, cN = MECH_DIFF.normal, cH = MECH_DIFF.hard, cX = MECH_DIFF.hell;
    var pit = Math.round(PIT.dmgPct.normal * 100);
    var sec = function (ms) { return (ms / 1000) + 's'; };
    return [
      {
        title: '地形骨架：平厅 / 双层 / 断桥 / 竖塔',
        rows: [
          ['平厅', '一整条地面 + 2~3 个单向平台；平台能从下方跳上去，也能靠踩头弹跳借力。'],
          ['双层', '实体上层 + 1~2 个连通口，上层常驻远程怪；视口太矮放不下时自动退回平厅。'],
          ['断桥', '地面断 1~2 处，掉下去扣最大生命 ' + pit + '%（普通），传送到缺口右侧最近的安全地面，不往回送。'],
          ['竖塔', '房间转了 90°：宽度锁一屏（横向不滚）、向下延伸 ' + (TOWER.depthBase / 1000).toFixed(1) + '~' + (TOWER.depthMax / 1000).toFixed(1) + ' 千像素、每 ' + TOWER.step + 'px 一层完整楼板，左右两面真墙。'],
          ['抽签', '第 1 层固定平厅；第 6 层起进池子；第 16 层以后平厅 ' + SKELETON.weights.flat + ' / 双层 ' + SKELETON.weights.double + ' / 断桥 ' + SKELETON.weights.bridge + ' / 竖塔 ' + SKELETON.weights.vertical + '。层主房 / 非战斗房 / 起点房 / 精英房 / 镜像房固定平厅。']
        ],
        note: '骨架是每个战斗房的必选维度，和机制是两件事：先看脚下长什么样，再看这间房要你干什么。竖塔是目前唯一不挂机制的骨架（塌陷按横排分段、守点圈在地面）。'
      },
      {
        title: '竖塔怎么走：S 防御 · 空格穿一层',
        rows: [
          ['下行', '站在楼板上按**空格**的瞬间（按住不算）穿到下一层。一次只下一层 —— 能一路穿到底的话 10 层楼板就等于装饰。'],
          ['上行', '满蓄力跳高约 ' + Math.round(CHARGE.maxPower * CHARGE.maxPower / (2 * GRAVITY)) + 'px，比层距 ' + TOWER.step + 'px 高、但不到两层的 ' + (TOWER.step * 2) + 'px，所以能一层层跳回去、一次只爬一层。'],
          ['防御', 'S / ↓ / 触摸防御按钮 = 举盾；空格 / 摇杆下推 = 穿层。两个功能拆开了，不再共用一个键。'],
          ['空中的空格', '加速下坠，但**不**穿楼板 —— 否则跳一下按住空格就一路穿到底。'],
          ['跳劈', '穿层下落时按 J 就是跳劈（非着地即跳劈）—— 竖塔的主力输出是"掉下去砸"，不是"跳起来砸"。'],
          ['楼层读数', '右侧墙边竖排刻痕，第 N 层画 N 道；墙面越往下越暗。HUD 不加层数。']
        ],
        note: '竖塔里每个敌人也会穿层追下来（一次一层、冷却 1.2s），所以跳过的层不会永远空着；井底层不放怪，那是汇合决战的地方。'
      },
      {
        title: '机关陷阱（只在竖塔）',
        rows: [
          ['密度', '每层 ' + Math.round(TRAP.chance * 100) + '% 有陷阱，其中 ' + Math.round(TRAP.doubleChance * 100) + '% 是两个；井底层没有；同层最多两个，且不会出现"无解组合"。'],
          ['穿刺', '脚下刺上来（预览 ' + (TRAP.kinds.spike.warn / 1000).toFixed(2) + 's）：楼板先出现小孔 + 金属声，横向走出 ' + TRAP.kinds.spike.w + 'px 或跳起来就能躲。要在上面站 ' + (TRAP.kinds.spike.stay / 1000).toFixed(1) + 's 才触发。'],
          ['坠物', '头顶砸下来（' + (TRAP.kinds.fall.warn / 1000).toFixed(2) + 's）：**只有声音**、没有地面阴影 —— 你看不到上一层的楼板后面。横向走开 ' + TRAP.kinds.fall.w + 'px 或举盾。'],
          ['落板', '站久了会塌（累计 ' + (TRAP.kinds.plate.stay / 1000).toFixed(1) + 's 开始裂）：不伤害，但把你掉到下一层。它惩罚的是犹豫。'],
          ['夹击门', '上下合拢（' + (TRAP.kinds.press.warn / 1000).toFixed(2) + 's 抖动预警）：攻击力 100% + 硬直 0.6s。宽度 ' + TRAP.kinds.press.w + 'px，跑得出去；也能跳上沿躲开。'],
          ['暗箭', '侧墙射出来（' + (TRAP.kinds.arrow.warn / 1000).toFixed(2) + 's）：箭贴楼板上方飞过，**跳起来**就能躲。每层最多触发一次。']
        ],
        note: '红线：不做纯随机伤害。每个陷阱都有可学习的征兆，第一次只是藏在视野盲区里。闪避的无敌帧期间不结算。'
      },
      {
        title: '塌陷',
        rows: [
          ['玩法', '出口锁着，收满 ' + cN.collapse.need + ' 颗魂晶解封；地面每 ' + sec(cN.collapse.interval) + ' 塌一段（简单 ' + sec(cE.collapse.interval) + ' / 地狱 ' + sec(cX.collapse.interval) + '）。'],
          ['钥匙', '地面钥匙要停下来读条，浮空钥匙跳跃触碰即收；地面塌掉时还没拿的钥匙会被抛到前方安全段。'],
          ['兜底', '最后一段开始预警就强制解锁（没有速度奖励）；掉进深渊扣最大生命 ' + pit + '%，传送到前沿 + 1。'],
          ['难度', '段数 ' + cE.collapse.segments + '/' + cN.collapse.segments + '/' + cH.collapse.segments + '/' + cX.collapse.segments + '，需求 ' + cE.collapse.need + '/' + cN.collapse.need + '/' + cH.collapse.need + '/' + cX.collapse.need + ' 颗（简单 / 普通 / 困难 / 地狱）。']
        ],
        note: '没有浮台 —— 任何能站着等地面塌完的地方都会让这个机制失效。样板房与调参页里它叫「塌陷回廊」，正式局叫「塌陷」。'
      },
      {
        title: '守点 · 守住核心',
        rows: [
          ['玩法', '圈心立着一颗核心。撑到袭击结束（简单 ' + sec(cE.hold.dur) + ' / 普通 ' + sec(cN.hold.dur) + ' / 地狱 ' + sec(cX.hold.dur) + '）即算守住，按核心剩余血量发奖 —— 不看你在圈里站了多久。'],
          ['核心', '不还手、不移动、不能被打；不会自己掉血，只有被打中才掉，同一核心 0.3s 内只结算一次。怪默认打核心，被玩家打中后 ' + (1.5) + 's 内才转火。'],
          ['护罩', '站在圈内 → 核心受伤减半。袭击后半段（' + Math.round(CORE.shrinkAt * 100) + '% 起）护罩收缩 ' + Math.round((1 - CORE.shrinkMul) * 100) + '%，后期得贴着核心打。'],
          ['奖励', '核心 ≥80% 完美（金币 ×' + CORE.reward.perfect + ' + 1 颗深渊魂晶）/ ≥50% 守住（×' + CORE.reward.normal + '，30% 魂晶）/ 1–49% 惨胜（×' + CORE.reward.narrow + '）/ 碎裂：无奖励但门照开。']
        ],
        note: '失守只会少拿奖励，不会卡关。挂机也不算：' + sec(CORE.idleCheck) + ' 内没有任何输入就扣 ' + Math.round(CORE.idlePct * 100) + '% 最大生命（不致死）。'
      },
      {
        title: '限时',
        rows: [
          ['玩法', '在 ' + sec(cN.timed.need) + ' 内清空房间（简单 ' + sec(cE.timed.need) + ' / 地狱 ' + sec(cX.timed.need) + '）。'],
          ['超时', '敌人强化，但仍可清空通关，不会死锁。'],
          ['奖励', '剩余秒数 × 3 + 击杀 × 2；超时完成没有速度奖励。']
        ],
        note: ''
      },
      {
        title: '三色魂晶',
        rows: [
          ['蓝', '金币 ' + CRYSTAL.points + ' + 层数，或护盾 ' + CRYSTAL.shield + '。'],
          ['深渊', '大量金币 + 强效护盾，代价是本房间敌人强化。'],
          ['腐化', '1 件遗物 + 1 条诅咒。'],
          ['读条', '靠近后站住 ' + sec(CRYSTAL.stayMs) + ' 开始、' + sec(CRYSTAL.channelMs) + ' 读完；移动 / 受击 / 怪贴近会打断，快速跑过不触发。']
        ],
        note: ''
      },
      {
        title: '低血急救',
        rows: [
          ['触发', '生命低于 ' + Math.round(CRYSTAL.lowHpAt * 100) + '% 时，蓝色魂晶核心与光晕转绿、提示改成「救命」。'],
          ['效果', '拾取必定回复 ' + Math.round(CRYSTAL.healPct * 100) + '% 最大生命（至少 ' + CRYSTAL.healMin + ' 点）。'],
          ['本色', '深渊 / 腐化魂晶保留本色，只多一圈绿色急救环。']
        ],
        note: ''
      },
      {
        title: '单向平台 · 加速下坠 · 穿一层',
        rows: [
          ['平台', '只能从上方踩住，从下往上可以直接穿过。'],
          ['空格（穿层）', '站在薄板上按空格的瞬间穿下去（一次一层，220ms 后恢复碰撞）；空中按住空格是加速下坠。'],
          ['S / ↓（防御）', '举盾。3.0.1 起穿层改给空格，↓ 又回到了举盾这一个功能上：站着按 ↓ 是挡，按空格才是往下走。'],
          ['横厅', '同一套逻辑：站在浮台上按空格就能下来，不用再"跳一下再按 ↓"。']
        ],
        note: ''
      },
      {
        title: '踩头弹跳',
        rows: [
          ['触发', '从上方落到敌人头顶（下坠速度够快才算踩），自己弹起。'],
          ['收益', '重置空中攻击：跳劈 / 挥砍可以立刻再接。'],
          ['代价', '踩头不是无敌 —— 近战怪第 4 层起会对滞空的你起跳扑击。']
        ],
        note: ''
      },
      {
        title: '怪物节奏',
        rows: [
          ['前摇', '计时不因受击重置：你打它，它照样打你。'],
          ['霸体', '第 4 层起普通 / 困难 / 地狱的前摇后 ' + Math.round(RHYTHM.armorRatio * 100) + '% 不可打断、不被击退（简单与前 3 层保留沙包感）。'],
          ['扑击', '近战怪在你滞空时会起跳扑击（前摇 ' + RHYTHM.pounceWindup + 'ms，可闪）；charger 冲锋的纵向判定加高。']
        ],
        note: ''
      }
    ];
  }

  /* ===== BattleScene 的方法原文逐字搬迁（由 桥.js 装配到 prototype）===== */
  var 方法集 = {
    /** 常驻功能按钮（属性 / 商店 / 图鉴 / 设置 / 菜单） */
  onHudAction: function (id) {
      if (id === 'stats') {
        // 「属性」= 属性明细页（8 项数值 + 说明）。属性面板收起时这是它唯一的出口，
        // 属性面板显示时它仍然是"看完整说明"的入口 —— 所以两颗常驻，不按状态隐藏。
        sfx('click');
        this.openRelicStatsPage();
        return;
      }
      if (id === 'shop') {
        if (this.shopOpen) this.closeShop(); else this.openShop();
        return;
      }
      if (id === 'codex') {
        if (this.codexOpen) this.closeCodex(); else this.openCodex();
        return;
      }
      if (id === 'settings') {
        sfx('click');
        if (typeof window.openSettingsModal !== 'function') {
          this.showCenter('设置不可用', '#ffd76a');
          return;
        }
        // 设置面板是全屏模态（z-index 114514，盖在画布上），所以必须冻结战斗 ——
        // 否则玩家在调设置时会被看不见的敌人打死。
        // freezeForDom 同时会停掉物理世界（老写法只设 _viewPaused，
        // 场景 update 虽然返回了，但 Arcade 物理仍在推着敌人滑）。
        this.freezeForDom();
        window.openSettingsModal();
        this.watchSettingsClosed();
        return;
      }
      if (id === 'menu') {
        // 菜单 = 本局中枢，就地开在画布内（宿主的 Esc 键走同一个入口，两条路径行为一致）。
        // 打开后玩家能继续 / 结束本局，也能进设置 / 作弊 / 图鉴 / 存档等一整套系统功能。
        // 已经倒下 / 正在结算时 openPauseMenu 会返回 false，落到下面的原逻辑兜底。
        if (this.openPauseMenu()) return;
        // 撤离确认要说清「现在走能拿到什么」—— 这是「稳 vs 贪」那个抉择的决策依据，
        // 不说清玩家只会觉得退出=放弃
        if (this.heroDead) {
          this.askQuit('已倒下，确认结束本局？');
        } else {
          var rw = callBridge('rewardPreview', {
            floor: this.floor, points: this.points, kills: this.kills || 0, extracted: true
          });
          this.askQuit(rw
            ? '主动撤离 ×1.25 结算：\n本次带回 ' + rw.totalGold + ' 金币 · ' + rw.totalXp + ' 经验\n继续深入产出更高，但战死只有基础倍率'
            : '确认结束本局？本局进度将结束');
        }
        return;
      }
    },
    /**
     * 是否有全屏面板正占用画面
     * ------------------------------------------------------------
     * 这些面板都是画布内的独立图层：地图 2000 / 商店 2200 / 死亡结算 2200 /
     * 图鉴 2310 / 撤离确认 2400；而常驻功能按钮行 uiBar 的层级是 2600 ——
     * 比它们全都高，于是看图鉴、看结算时这排按钮横在面板正上方，把内容盖住。
     * _viewPaused 时画面被 DOM 全屏模态（设置面板）盖住，同样让它让位。
     */
  panelOverlayOpen: function () {
      return !!(this.mapOpen || this.shopOpen || this.codexOpen ||
                this.deathOpen || this.confirmOpen ||
                this.choiceOpen || this.pauseOpen || this.relicOpen || this._viewPaused);
    },
    /** 遮罩层（对齐 .modal-backdrop：暗场让面板成为唯一焦点） */
  addDim: function (layer, W, H, alpha) {
      var r = this.add.rectangle(W / 2, H / 2, W, H, UI.dim, alpha != null ? alpha : UI.dimAlpha);
      layer.add(r);
      return r;
    },
    /**
     * 面板底板：圆角 + 1px 细描边 + 顶部内高光
     * 对齐 .modal-content（18px 圆角 / 白 12% 描边）与 .trial-player-panel（10px / 白 7%）
     */
  addPanel: function (layer, x, y, w, h, opts) {
      opts = opts || {};
      var r = Math.max(2, opts.radius != null ? opts.radius : UI.panelR);
      var g = this.add.graphics();
      g.fillStyle(opts.fill != null ? opts.fill : UI.panel,
        opts.fillAlpha != null ? opts.fillAlpha : UI.panelAlpha);
      g.fillRoundedRect(x, y, w, h, r);
      // 顶部内高光：让圆角面板有厚度的暗示（与胶囊、血条的高光同源）
      g.fillStyle(0xffffff, 0.03);
      g.fillRoundedRect(x + 1, y + 1, w - 2, Math.max(2, h * 0.16), Math.max(1, r - 1));
      g.lineStyle(1, opts.line != null ? opts.line : UI.panelLine,
        opts.lineAlpha != null ? opts.lineAlpha : UI.panelLineAlpha);
      g.strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, r - 0.5);
      layer.add(g);
      return g;
    },
    /** 销毁某个界面层（含其中的补间） */
  destroyLayer: function (name) {
      var layer = this[name];
      if (!layer) return;
      var self = this;
      try { this.tweens.killTweensOf(layer); } catch (e) { /* 忽略 */ }
      if (layer.list) layer.list.forEach(function (c) { self.tweens.killTweensOf(c); });
      layer.destroy(true);
      this[name] = null;
      this._hoverBtn = null;   // 层被销毁后不能继续持有悬停按钮引用
      this._hoverRow = null;
      // 菜单层额外持有「难度胶囊」的引用（切难度只重画它们，不整层重建）——
      // 层没了就必须一起清，否则下次刷新会 paint 到已经销毁的显示对象上。
      // 统一放在这里而不是各调用点：销毁路径有四条（关闭 / 重画 / 重排 / 转屏），
      // 分散写迟早漏一条。
      if (name === 'pauseLayer') this._menuDiffBtns = null;
    },
  showDeathPanel: function () {
      if (this.deathOpen || !this.ready) return;
      this.deathOpen = true;
      if (this.mapOpen) this.destroyLayer('mapLayer');
      this.confirmOpen = false;
      this.destroyLayer('confirmLayer');
      if (this.touchUI) this.touchUI.setVisible(false);
      this.buildDeathLayer();
      if (this.deathLayer) {
        this.deathLayer.setAlpha(0);
        this.tweens.add({ targets: this.deathLayer, alpha: 1, duration: 280 });
      }
    },
  buildDeathLayer: function (sizeW, sizeH) {
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) return null;
      var mini = W < 700;
      var L = this.add.container(0, 0).setDepth(2200).setScrollFactor(0);
      this.deathLayer = L;
      this.panelButtons.death = [];

      this.addDim(L, W, H);
      L.add(this.add.text(W / 2, H * 0.18, '你倒下了', {
        fontSize: (mini ? 28 : 42) + 'px', color: UI.danger, fontStyle: 'bold', letterSpacing: 4
      }).setOrigin(0.5));
      var roomName = this.roomNode ? ((ROOM_TYPES[this.roomNode.type] || ROOM_TYPES.enemy).name) : '深渊';
      L.add(this.add.text(W / 2, H * 0.18 + (mini ? 26 : 38), '深渊回廊 · 第 ' + this.floor + ' 层 · ' + roomName, {
        fontSize: (mini ? 12 : 15) + 'px', color: UI.muted
      }).setOrigin(0.5));

      var boxW = Math.min(W * 0.84, 460), boxH = mini ? 200 : 232;
      var boxY = H * 0.5;
      this.addPanel(L, W / 2 - boxW / 2, boxY - boxH / 2, boxW, boxH, {});

      var lines = [
        ['到达层数', '第 ' + this.floor + ' 层'],
        ['金币', '' + this.points],
        ['击败敌人', (this.kills || 0) + ' 个'],
        ['通过房间', (this.roomsCleared || 0) + ' 个'],
        ['存活时间', fmtTime(this.time.now - this.runStartedAt)]
      ];
      // 深渊回响：把「这一局能带回经典模式什么」直接摆在结算面板上。
      // ⚠️ 原文案是"活着撤离可多得 25%（撤离结算 ×1.25）"——那是**试炼时代**的机制，
      //    并入经典模式后已经没有"撤离结算"了（宿主的 rewardPreview 恒为 null，
      //    这段本来也永远不会显示）。这句留在死亡面板上只会误导玩家，已换成实际规则。
      var rw = callBridge('rewardPreview', {
        floor: this.floor, points: this.points, kills: this.kills || 0, extracted: false
      });
      if (rw) {
        lines.push(['深渊回响', '+' + rw.totalGold + ' 金币 / +' + rw.totalXp + ' 经验']);
      }
      var self = this;
      var top = boxY - boxH / 2 + (mini ? 20 : 26);
      var step = mini ? 25 : 29;
      lines.forEach(function (ln, i) {
        var y = top + i * step;
        L.add(self.add.text(W / 2 - boxW / 2 + 24, y, ln[0], {
          fontSize: (mini ? 12 : 14) + 'px', color: UI.muted
        }).setOrigin(0, 0.5));
        L.add(self.add.text(W / 2 + boxW / 2 - 24, y, ln[1], {
          fontSize: (mini ? 14 : 17) + 'px', color: UI.title, fontStyle: 'bold'
        }).setOrigin(1, 0.5));
      });

      L.add(this.add.text(W / 2, boxY + boxH / 2 + (mini ? 22 : 28),
        '本局成绩已计入记录 · 金币可在商店换成下一局的实力', {
          fontSize: (mini ? 11 : 13) + 'px', color: UI.accent
        }).setOrigin(0.5));

      var bw = Math.min(200, W * 0.37), bh = mini ? 38 : 44;
      var gap = Math.min(28, W * 0.04);
      var by = Math.min(H - (mini ? 54 : 70), boxY + boxH / 2 + (mini ? 62 : 80));
      var bx = W / 2 - (bw * 2 + gap) / 2;
      this.uiButton(L, this.panelButtons.death, 'shop', '商店', bx, by, bw, bh, true);
      this.uiButton(L, this.panelButtons.death, 'exit', '结束本局', bx + bw + gap, by, bw, bh, false);
      return L;
    },
  onDeathAction: function (action) {
      if (action === 'shop') { this.openShop({ returnToDeath: true }); return; }
      if (action === 'exit') { this.finishRun('dead'); return; }
    },
    // ---------- 商店（画面内）----------
  openShop: function (opts) {
      if (this.shopOpen) return;
      this.shopOpen = true;
      this.shopReturnToDeath = !!(opts && opts.returnToDeath);
      this.dodging = false;
      this.dodgeReadyAt = 0;
      this.shopTab = 0;
      this.shopPage = 0;
      // 商店盖在地图之上：先收起地图层（逻辑状态保留，关闭时重建）
      if (this.mapOpen) this.destroyLayer('mapLayer');
      this._pausedForShop = !this.mapOpen && !this.deathOpen;
      if (this._pausedForShop) { try { this.physics.world.pause(); } catch (e) { /* 忽略 */ } }
      this.attacking = false;
      this.diving = false;
      this.isCharging = false;
      if (this.chargeRing) this.chargeRing.setVisible(false);
      if (this.diveFx) this.diveFx.setVisible(false);
      if (this.hero) this.hero.setVelocity(0, 0);
      if (this.touchUI) this.touchUI.setVisible(false);
      this.shopData = callBridge('shopData', this.points);
      this.buildShopLayer();
      if (this.shopLayer) {
        this.shopLayer.setAlpha(0);
        this.tweens.add({ targets: this.shopLayer, alpha: 1, duration: 200 });
      }
      setBgmScene('shop');
      sfx('shop');
      this.setHudButtonOn('shop', true);
    },
  closeShop: function () {
      if (!this.shopOpen) return;
      this.shopOpen = false;
      this.destroyLayer('shopLayer');
      this.shopItemRects = [];
      if (this.panelButtons) this.panelButtons.shop = [];
      this.setHudButtonOn('shop', false);      setBgmScene(bgmForRoom(this.roomNode ? this.roomNode.type : 'enemy'));
      sfx('click');

      // 结束 Boss 房间后打开过商店：关闭后继续选房间
      if (this.pendingMapAfterShop && !this.deathOpen) {
        this.pendingMapAfterShop = false;
        this.openMap();
        return;
      }
      // 从地图界面打开的商店：关闭后回到地图
      if (this.mapOpen) {
        this.buildMapLayer();
        if (this.mapLayer) {
          this.mapLayer.setAlpha(0);
          this.tweens.add({ targets: this.mapLayer, alpha: 1, duration: 180 });
        }
        return;
      }
      if (this._pausedForShop) {
        this._pausedForShop = false;
        try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      }
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
    },
  onShopAction: function (action) {
      if (action === 'close') { this.closeShop(); return; }
      if (action === 'prev') { this.shopPage = Math.max(0, this.shopPage - 1); this.rebuildShop(); return; }
      if (action === 'next') { this.shopPage = this.shopPage + 1; this.rebuildShop(); return; }
      if (action.indexOf('tab') === 0) {
        this.shopTab = parseInt(action.slice(3), 10) || 0;
        this.shopPage = 0;
        this.rebuildShop();
        return;
      }
    },
  rebuildShop: function () {
      if (!this.shopOpen) return;
      this.destroyLayer('shopLayer');
      this.buildShopLayer();
    },
    /** 购买：金币与解锁由宿主处理，2D 层只负责展示与反馈 */
  buyShopItem: function (id) {
      var res = callBridge('shopBuy', id, this.points);
      if (!res) { sfx('error'); this.showCenter('商店数据不可用', '#ff8a7a'); return; }
      if (res.ok) {
        sfx('buy');
        if (typeof res.points === 'number') this.points = res.points;
        this.showCenter(res.name ? ('已购买 · ' + res.name) : '购买成功', '#73f0b4');
        this.refreshHud();
      } else {
        sfx('error');
        this.showCenter(res.msg || '无法购买', '#ff8a7a');
      }
      this.shopData = callBridge('shopData', this.points) || this.shopData;
      this.rebuildShop();
    },
    // ---------- 图鉴（画面内）----------
    /**
     * 深渊图鉴：只讲 **2D 试炼** 里真实成立的规则
     *   · 内容全部从运行中的表里现算（英雄 / 怪物 / 技巧 / 连招 / 诅咒 / 环境），
     *     所以改数值不会让图鉴说谎
     *   · 形象直接用 角色形象.js 生成的同一张精灵（与战场完全一致）
     *   · 诅咒与环境写清「文字模式原描述 → 在 2D 里实际变成什么」
     */
  codexEntries: function (section) {
      var A = 角色形象, self = this, out = [];
      // 图鉴补充数据（遗物 / 商品 / 增益 / 事件）来自宿主，**按需取一次**。
      // 没有宿主时（单独打开 2D 层）这四个分类只是空的，不会抛错。
      var _extra = null;
      function extra(key) {
        if (_extra === null) _extra = callBridge('codexExtra') || {};
        return (_extra && _extra[key]) ? _extra[key] : [];
      }

      if (section === 'hero') {
        var HERO_INFO = {
          warrior:   { tag: '重甲长剑 · 正面硬吃', atk: '长剑挥砍（近战 · 380ms · ×1.0）', ult: '战吼 —— 立刻 +6 护盾，震退 150px 内的敌人', pas: '开战 +3 护盾（进入每个房间时）', tip: '举盾顶住正面、蓄力跳追高台；血厚，适合先手探房。' },
          guardian:  { tag: '塔盾壁垒 · 举盾换命', atk: '塔盾撞击（近战 · 380ms · ×1.0）', ult: '护盾壁垒 —— +6 护盾，4 秒内受到的伤害减半', pas: '坚壁防御 —— 每次完美格挡 +2 护盾', tip: '全场最吃「完美格挡」的人：挡一下就多 5 点护盾，还会顶开敌人。' },
          paladin:   { tag: '圣光剑 · 越打越稳', atk: '圣光剑（近战 · 380ms · ×1.0）', ult: '神圣审判 —— +8 护盾并回复 4 点生命', pas: '开战 +4 护盾（进入每个房间时）', tip: '开房先存护盾，用护盾换走位，血线始终比对手高一截。' },
          ranger:    { tag: '长弓 · 放风筝（远程）', atk: '疾风箭（远程 · 300ms · ×1.0 · 可穿 2 个）', ult: '精准射击 —— 射出强化箭（×2，穿透到底）', pas: '寻宝天赋 —— 每房间首次击杀 +1 金币', tip: '全场射速最快；滞空按 J 会自动朝最近敌人射击，边跳边打。' },
          rogue:     { tag: '双匕 · 爆发窗口（最瘦）', atk: '双匕连刺（近战 · 380ms · ×1.0）', ult: '影舞突袭 —— 3 秒内攻击 ×2', pas: '迅捷突袭 —— 房间内首次命中 +2 伤害', tip: '突进斩（翻滚后接 J）命中后开技能，3 秒 ×2 能秒掉普通怪。' },
          shadow:    { tag: '长镰 · 高风险爆发', atk: '长镰横扫（近战 · 380ms · ×1.0）', ult: '暗影突袭 —— 1.2 秒无敌，3 秒内攻击 ×3', pas: '暗影步 —— 房间内首次命中必定暴击', tip: '无敌帧里硬穿弹幕，落地接盾反/横扫把爆发一次倒出去。' },
          mage:      { tag: '法杖 · 控场（远程）', atk: '奥术弹（远程 · 560ms · ×1.15 · 追踪 + 溅射）', ult: '元素风暴 —— 以自身为中心 210px 爆发（×2.5 + 击退）', pas: '奥术爆发 —— 每次命中 30% 概率 +3 伤害', tip: '弹丸会转弯，对着人堆放；被围住时元素风暴是解围牌。' },
          sage:      { tag: '卷轴法杖 · 续航（远程）', atk: '灵能波（远程 · 470ms · ×0.85 · 穿透全场）', ult: '法力灌注 —— +8 生命 +3 护盾，3 秒内攻击 ×1.6', pas: '灵能回响 —— 每房间首次击杀回复 2 生命', tip: '一道波穿一条线，适合站在平台边缘往走廊里推。' },
          berserker: { tag: '双斧 · 残血更凶（最宽）', atk: '双斧劈砍（近战 · 380ms · ×1.0）', ult: '破釜沉舟 —— 失去 15% 当前生命，8 秒攻击 ×2.5 且吸血 20%', pas: '嗜血狂暴 —— 生命 ≤50% 时 +2 伤害', tip: '先挨到半血再开技能，吸血叠加后能靠打伤害回血。' }
        };
        var LEGS_CN = { legs: '双腿', robe: '长袍', wisp: '黑雾下摆', lava: '熔岩底座', beast: '四足', bones: '骨腿' };
        var GEAR_CN = {
          sword: '长剑', glowSword: '圣光剑', bow: '长弓', dagger: '匕首', scythe: '长镰',
          staff: '法杖', axe: '战斧', claws: '利爪', spear: '长矛', arm: '腐臂',
          fist: '巨拳', mirror: '镜像兵器', halberd: '重戟', greatsword: '巨剑',
          roundShield: '圆盾', towerShield: '塔盾'
        };
        Object.keys(A.LOOKS).forEach(function (id) {
          var L = A.LOOKS[id];
          if (L.kind !== 'hero') return;
          var info = HERO_INFO[id] || {};
          // ⚠️ name 原来直接写内部 id（'warrior' / 'guardian' …），而图鉴列表会把
          //    name 当作副标题显示出来 —— 玩家看到的就是一串英文（用户反馈的
          //    "该显示中文的地方显示了英文"）。改成完整中文名，
          //    并让列表的副标题改用 tag（真正有信息量的那一行，见 buildCodexRow）。
          var cn = (L.className || '').split(' · ')[0];
          out.push({
            id: id, name: L.className || cn || id, cn: cn, tag: info.tag || '',
            portrait: { kind: 'hero', key: id },
            rows: [
              ['普攻', info.atk || '—'],
              ['主动技能', info.ult || '—'],
              ['被动', info.pas || '—'],
              // 装备原来拼的是内部素材名（sword + roundShield）→ 换成中文
              ['装备', [GEAR_CN[L.weapon] || L.weapon, GEAR_CN[L.offhand] || L.offhand]
                .filter(Boolean).join(' + ') +
                (L.legs ? ' · ' + (LEGS_CN[L.legs] || L.legs) : '')],
              ['体型', '宽 ' + L.build.bw + ' × 高 ' + L.build.bh]
            ],
            note: info.tip || ''
          });
        });

      } else if (section === 'mob') {
        var TIER = { normal: '普通', elite: '精英', mirror: '镜像', boss: '首领' };
        var MOB_EXTRA = {
          skeleton: '中远距离（96~380px）每 1.4 秒判定一次，35% 概率改掷长矛；长矛走抛物线、落地插住，看得见也闪得掉。',
          mimic: '完全照当前玩家：体型、装备、攻击方式全都一样 —— 你远程它就远程（换镜像紫），你近战它就贴身。镜像房里它会按你的属性成长。',
          guard: '举盾冲锋，被打断会立刻再冲；重戟横扫范围比看上去宽。',
          necro: '保持 220px 距离远程放弹幕，被逼近会后撤；平台上那只就是它。',
          magma: '先蓄力再高速冲锋，冲锋命中是 1.5 倍伤害；贴身后改用巨拳。',
          zombie: '走得最慢，但自带 1 点荆棘反伤 —— 打得越急自己越疼。',
          shade: '会飞，能绕过地形直线追你；近身突进快但没有远程手段。',
          lord: '每 2.8~4.4 秒跳起来砸地，落点半径 160px，落地前有影子可读。',
          shadowking: '层主的强化版：更宽、更抗打，砸地频率相同但伤害更高。',
          claw: '最快的普通怪之一，纯贴身扑击，没有远程手段。',
          // B 项三只机制型敌人（2.8 新增）：图鉴里那一行蓝字说明的就是"怎么破它"。
          // 不写清解法的话，玩家只会觉得"这怪打不动/怎么突然走不动了"，机制等于没做。
          bulwark: '正面免疫：站在地上平砍打不动，只能跳劈（从上方砸）或绕到背后。它转身有 700ms 延迟 —— 那个延迟就是绕后的窗口，硬拼是打不动的。',
          weaver: '保持 240px 距离吐网（最远 560px）：网不掉血，只把移动压到 45%、缠身 5.2 秒，而闪避可以直接把网撕开。贴上去它没有别的攻击手段。',
          sacrificer: '自己不追也不打，每 3~4 秒给 320px 内的同伴套一层血盾（6 + 层数 × 1.2，中盾的怪身上有青色环），自己也拿一半 —— 先点掉它，否则每一下伤害都被分摊。'
        };
        Object.keys(ENEMY_TYPES).forEach(function (key) {
          var d = ENEMY_TYPES[key];
          if (key === 'mimic' && !A.LOOKS[key]) return;
          out.push({
            // name 同上：原来写的是内部 key（claw / skeleton / lord …），
            // 而列表会把它当副标题显示 —— 换成中文名，副标题交给 tag。
            id: key, name: d.name, cn: d.name, tag: TIER[d.tier] + ' · ' + (BEHAVIOR_NAMES[d.behavior] || '追击'),
            tier: d.tier,
            portrait: { kind: 'mob', key: key },
            rows: [
              ['层级', TIER[d.tier] || d.tier],
              ['行为', (BEHAVIOR_NAMES[d.behavior] || '追击') + (d.behavior === 'shooter' ? '（保持 ' + (d.keepDist || 200) + 'px）' : '')],
              ['生命 / 攻击', d.hp + ' / ' + d.atk + '（每层 +20% / +15%）'],
              ['移动速度', d.speed + ' px/s'],
              ['攻击距离', d.attackRange + 'px · 前摇 ' + d.windup + 'ms · 后摇 ' + d.recover + 'ms'],
              ['动画帧率', '×' + (A.animRateOf ? A.animRateOf(key) : 1) + (A.animRateOf && A.animRateOf(key) > 1 ? '（动作多，帧率更高）' : '')]
            ],
            note: MOB_EXTRA[key] || ''
          });
        });

      } else if (section === 'skill') {
        out = [
          { id: 'charge', name: '蓄力跳', tag: '按住 W / ↑，松开起跳', rows: [['跳跃高度', '轻点 520（约 80px）· 半蓄力 835（约 205px）· 满蓄力 1150（约 380px）'], ['满蓄力耗时', '620ms'], ['代价', '蓄力期间移动速度减半'], ['宽限', '走出平台边缘后仍有约 120ms 可起跳（土狼时间）']], note: '平台都是按满蓄力可及范围生成的，够不到就再多蓄一点。' },
          { id: 'dive', name: '跳劈', tag: '滞空时按 J（近战英雄）', rows: [['下坠速度', '960 px/s'], ['下坠命中', '×1.9 伤害 + 额外击退'], ['落地冲击', '半径 130px 范围 ×1.15'], ['限制', '同一敌人一次只结算一次；两次跳劈间隔 360ms']], note: '补刀、清群、突围的主力；空中先蓄力跳再按 J 就能连续跳劈。' },
          { id: 'airshot', name: '空中射击', tag: '滞空时按 J（游侠 / 法师 / 贤者）', rows: [['行为', '自动朝最近的敌人射击'], ['区别', '落地是平射，滞空带俯角'], ['注意', '远程英雄没有跳劈']], note: '三人普攻本来就是远程，空中攻击换成射击而不是下落斩。' },
          { id: 'dodge', name: '闪避（翻滚）', tag: 'K', rows: [['体力消耗', '30 / 100'], ['无敌时间', '320ms'], ['翻滚速度', '520 px/s，持续 260ms'], ['可以取消', '攻击后摇、蓄力']], note: '空中闪避会把下坠速度压到 30% 并逐帧衰减，等于半滞空。' },
          { id: 'perfectDodge', name: '完美闪避', tag: '在敌人命中的瞬间按 K', rows: [['判定窗口', '闪避起手 150ms 内挡下伤害'], ['奖励', '体力全额返还 · 定身 0.9s（半径 175px）· 锐利 3 秒（伤害 ×2.2 且必暴）'], ['附带', '化解 150px 内逼近的弹幕']], note: '体力条在可以完美闪避时会亮起金色呼吸光 —— 看到就按下。' },
          { id: 'guard', name: '防御（举盾）', tag: '按住 S / ↓', rows: [['正面减伤', '只吃 25% 伤害'], ['背后', '不减伤（会提示「背后!」）—— 要转身顶着打'], ['体力消耗', '14 / 秒，与闪避共用同一个体力池'], ['代价', '移动速度 ×0.42、不能起跳'], ['自动收盾', '体力低于 12；回到 30 才能再举']], note: '按 J 会先收盾再攻击，所以「举盾 → 格挡 → 盾反」可以一口气接出来。' },
          { id: 'perfectBlock', name: '完美格挡', tag: '抬盾成型后 200ms 内挡下正面攻击', rows: [['免伤', '完全不掉血'], ['反弹', '攻击者被顶开并定身 0.7s'], ['奖励', '+3 护盾；守护者额外 +2'], ['附带', '化解 130px 内的弹幕，并打开 1.2 秒盾反窗口']], note: '奖励只给时机不给长按：一直举着盾只能减伤，还拿不到护盾。' },
          { id: 'potion', name: '治疗药水', tag: 'L', rows: [['回复量', '最大生命的 35%'], ['来源', '开局携带 + 宝箱 45% 概率掉落 + 商店购买']], note: '遇到「治疗抑制」环境或「药水衰减」诅咒时回复会打折。' },
          { id: 'fury', name: '狂怒（重做）', tag: '满值后按 R', color: '#ffd76a', rows: [
            ['原版（文字试炼）', '上限 10，攻击 / 防御 / 药水各 +1，满后手动「爆发」造成 10~14 点固定伤害；商店有「狂怒燃料」'],
            ['为什么重做', '实时挥砍的频率是回合制的几十倍，10 格瞬间就满；固定伤害在攻击力几十上百的实时尺度下也读不出来'],
            ['现在是什么', '一管进攻资源，上限 ' + FURY.max + '，攒满按 R 进入 ' + (FURY.duration / 1000) + ' 秒狂怒状态'],
            ['攒怒来源', '命中敌人（普通 +2 / 精英与镜像 +3 / 首领 +4）· 连招命中额外 +3 · 完美闪避与完美格挡各 +6 · 击杀 +5 · 挨打 +4'],
            ['为什么不给防御', '举盾与走位不攒怒 —— 它奖励的是"打得凶"，正好和奖励"会躲"的体力形成一组对立'],
            ['狂怒状态', '攻击间隔 ÷1.35 · 伤害 ×1.5 · 移动速度 ×1.25 · 不再被后仰打断'],
            ['代价', '受到的伤害 +15%（狂暴而不设防）'],
            ['不会浪费', '满怒后不会自动爆发，一直存着等你按 R —— 什么时候用由你决定']
          ], note: '节奏感：体力管「活下来」，狂怒管「打得进去」——两者都靠打得好，但一个奖励规避、一个奖励压制。' }
        ];

      } else if (section === 'chain') {
        // 连招有两套招式：近战（挥砍）与远程（弹丸），触发时机完全一样，只换招式本身
        var rc = RANGED_CHAIN;
        out = [
          {
            id: 'sweep', name: '横扫 / ' + rc.triple.name, tag: '地面连按 J 的第 3 下（' + CHAIN.window + 'ms 内）', color: UI.gold,
            rows: [
              ['近战 · 横扫', '伤害 ×' + CHAIN.sweepMult + '、范围 ×' + CHAIN.sweepRange + '（实测 118px 外普通够不到、横扫打得到）'],
              ['远程 · ' + rc.triple.name, '一次射出 ' + rc.triple.spread + ' 支扇形弹（偏角 ±' + rc.triple.spreadDeg + '°），中间 ×1.0、两侧 ×' + rc.triple.sideMult],
              ['提示', '主角头顶显示「接 J · 连斩 1/2 → 2/2」，远程显示「连射 1/2 → 2/2」']
            ],
            note: '近战是一下把身前一整片扫开；远程是同一时间把三支弹铺成一个扇面 —— 都是清小怪的主力。'
          },
          {
            id: 'counter', name: '盾反 / ' + rc.counter.name, tag: '完美格挡后 1.2 秒内按 J', color: '#ffd76a',
            rows: [
              ['近战 · 盾反', '伤害 ×' + GUARD.counterMult + '、必定暴击，把敌人推开，附带短促前冲'],
              ['远程 · ' + rc.counter.name, '伤害 ×' + rc.counter.mult + '、必定暴击、穿透 ' + rc.counter.pierce + '、击退 ' + rc.counter.knock + ' —— 靠击退把人推开，自己不冲'],
              ['前提', '必须先成功完美格挡']
            ],
            note: '全场收益最高的连招：挡一下再打，伤害能到普通攻击的三倍。'
          },
          {
            id: 'roll', name: '突进斩 / ' + rc.roll.name, tag: '翻滚结束后 0.9 秒内按 J', color: '#8ad8ff',
            rows: [
              ['近战 · 突进斩', '伤害 ×' + CHAIN.dodgeMult + '、前冲 ' + CHAIN.dodgeLunge + ' px/s'],
              ['远程 · ' + rc.roll.name, '连续点射 ' + rc.roll.burst + ' 发（间隔 ' + rc.roll.burstGap + 'ms、几乎同一条线），每发 ×' + rc.roll.mult + '、速度 ×' + rc.roll.speedMult + '，三发全中合计 ×' + (rc.roll.mult * rc.roll.burst).toFixed(2)],
              ['每发重新锁定', '连射期间每一发都重新锁定最近的敌人（' + ENV.lockRange + 'px 内）—— 目标在跑、跳上高台，后面几发都会跟着改角度'],
              ['定位', '打「单个硬目标」（精英 / 首领）的持续输出；和三连散（一次铺开好多个目标）正好互补']
            ],
            note: '近战是「翻滚穿过敌人 → 回头一刀」；远程是「翻滚拉开 → 连续点射」，把闪避的无敌帧换成一轮实打实的输出。'
          },
          {
            id: 'landing', name: '落地斩 / ' + rc.land.name, tag: '近战：跳劈落地后 0.7 秒内按 J ｜ 远程：空中射击后落地', color: '#ff9a5a',
            rows: [
              ['近战 · 落地斩', '伤害 ×' + CHAIN.diveMult + '、半径 ' + CHAIN.diveSplashR + 'px 的二次范围伤害'],
              ['远程 · ' + rc.land.name, '伤害 ×' + rc.land.mult + '，弹丸带下坠弧线瞄向地面，命中或插地都会炸开半径 ' + rc.land.blast + 'px（溅射 ×' + rc.land.blastMult + '）'],
              ['窗口来源', '远程没有跳劈，窗口改挂在「空中射击后落地」上 —— 节奏与近战一致']
            ],
            note: '把单点爆发铺成一片：近战靠落地冲击，远程靠插在地上的那一炸。'
          }
        ];
        out.push({
          id: 'rule', name: '连招规则', tag: '窗口、优先级与消耗', color: UI.accent,
          rows: [
            ['优先级', '盾反（反击箭）> 突进斩（连珠箭）> 落地斩（踏地箭）> 三连斩（三连散）'],
            ['窗口', '每个窗口独立计时、各自消耗，不会叠成一次超大伤害'],
            ['打断', '举盾会清空连招计数'],
            ['两套招式', '触发时机、衔接窗口、优先级对近战与远程完全一样；差别只在招式本身 —— 近战靠冲上去挥砍，远程靠弹丸的形态（穿透 / 连射 / 落点 / 多目标）'],
            ['远程招式名', '游侠（弓）/ 法师（法杖）/ 贤者（卷轴）各有自己的四个招式名，见本页各条目的「远程」一行']
          ],
          note: '窗口开着时主角头顶会提示「接 J · XX」，照着按就是收益。'
        });

      } else if (section === 'curse') {
        out = RT_CURSES.map(function (c) {
          return {
            id: c.name, name: c.name, cn: '', tag: '每层深入时随机获得，不重复',
            active: self.hasCurse(c.name),
            rows: [['文字模式', c.desc], ['2D 实时里', c.rt]],
            note: ''
          };
        });
        out.unshift({
          id: 'about', name: '诅咒总则', tag: '文字版试炼的诅咒，在 2D 里怎么生效', rows: [
            ['来源', '每深入一层随机获得一条，全 pool 不重复'],
            ['「每回合」译成', '每 5 秒一次的**腐化脉冲**（屏幕右上角有倒计时，最后 1.5 秒转红）'],
            ['两类改成每房间', '虚弱（攻击 -1）、迟钝（闪避 -5%）在同一房间内累积，清空房间后恢复到本局基础值'],
            ['为什么这么改', '实时战斗没有「回合」，脉冲是能看懂也能预期的等价物；永久削人的两条若按脉冲累积，一层打完角色就废了']
          ], note: ''
        });

      } else if (section === 'env') {
        var cur = this.worldEnv;
        if (cur) {
          out.push({
            id: '__cur', name: '当前环境 · ' + cur.name, tag: '当前生效' + (cur.displayValue ? ' · ' + cur.displayValue : ''), active: true,
            rows: [['原描述', envPlaceholderText((envByName(cur.name) || {}).desc || cur.description || '')], ['2D 实时里', this.envSummaryText() || envPlaceholderText((envByName(cur.name) || {}).rt) || ''], ['当前数值', cur.displayValue || '—']],
            note: '环境每进入一个房间重掷一次（袋抽发牌，15 种都会轮到），对双方同时生效 —— 它既是压力也是机会。'
          });
        }
        out = out.concat(WORLD_ENVS.map(function (e) {
          return {
            id: e.name, name: e.name, cn: '', tag: '每房间随机 · 对双方生效', active: !!(cur && cur.name === e.name),
            // 非当前环境拿不到本层的真实数值，占位符写成「<数值>」，免得图鉴里直接印出 {value}
            rows: [['文字模式（经典）', envPlaceholderText(e.desc)], ['2D 实时里', envPlaceholderText(e.rt)], ['结算位置', e.hook]],
            note: ''
          };
        }));
      } else if (section === 'terrain') {
        // 2.9 地形 / 机制 / 魂晶：与 DOM 图鉴同源（codexTerrainEntries 一处维护）
        out = codexTerrainEntries().map(function (e, i) {
          return {
            id: 'terrain_' + i, name: e.title, cn: e.title, tag: '',
            rows: e.rows, note: e.note
          };
        });
      } else if (section === 'relic') {
        // 遗物：数据来自宿主的池子（现算，因此图鉴永远与实现一致）
        var rl = extra('relics');
        out = rl.map(function (r, i) {
          return {
            id: 'relic_' + i, name: r.name, cn: r.name, tag: r.quality || '遗物',
            rows: [['品质', r.quality || '—'], ['效果', r.desc || '—']],
            note: '精英与层主必掉；宝箱有概率、商店可买、深渊裂隙也会给。'
          };
        });
      } else if (section === 'shop') {
        // 商品：内核的商店目录（与商店里真正上架的是同一份数据）
        var sp = extra('shop');
        out = sp.map(function (it, i) {
          return {
            id: 'shop_' + i, name: it.label, cn: it.label,
            tag: (it.rarity === 'rare' ? '稀有' : '普通') + ' · ' + (it.cost != null ? it.cost + ' 金币' : '—'),
            rows: [['价格', (it.cost != null ? it.cost + ' 金币' : '—')],
                   ['限购', it.maxPurchase ? String(it.maxPurchase) : '不限'],
                   ['说明', it.desc || '—']],
            note: ''
          };
        });
      } else if (section === 'bonus') {
        // 开局增益：内核的全量池（getBonusChoices 只随机抽 3 个，图鉴要全量）
        var bp = extra('bonus');
        out = bp.map(function (b, i) {
          return {
            id: 'bonus_' + i, name: b.title, cn: b.title, tag: '开局三选一',
            rows: [['效果', b.description || '—']],
            note: ''
          };
        });
      } else if (section === 'event') {
        // 随机事件：内核的事件池
        var ev = extra('events');
        out = ev.map(function (e, i) {
          return {
            id: 'event_' + i, name: e.label, cn: e.label, tag: '随机事件',
            rows: [['说明', e.description || '—']],
            note: '事件房里随机抽 3 个备选。'
          };
        });
      }
      return out;
    },
  codexTabs: function () {
      // 11 类 —— 与文字界面的图鉴对齐（原来只有 6 类：英雄/怪物/技巧/连招/诅咒/环境，
      // 缺了遗物 / 商品 / 增益 / 事件这四类最常被查阅的内容）。
      // 2.9 再加「地形」：骨架 / 机制房 / 三色魂晶 / 读条 / 踩头 —— 否则玩家在一局里
      // 按「菜单 → 图鉴」查不到塌陷房怎么开门（DOM 图鉴有，画布内没有）。
      return [
        { id: 'hero', label: '英雄' }, { id: 'mob', label: '怪物' },
        { id: 'relic', label: '遗物' }, { id: 'shop', label: '商品' },
        { id: 'bonus', label: '增益' }, { id: 'event', label: '事件' },
        { id: 'skill', label: '技巧' }, { id: 'chain', label: '连招' },
        { id: 'curse', label: '诅咒' }, { id: 'env', label: '环境' },
        { id: 'terrain', label: '地形' }
      ];
    },
  openCodex: function (opts) {
      if (this.codexOpen) return;
      this.codexOpen = true;
      this.codexReturnToDeath = !!(opts && opts.returnToDeath);
      this.dodging = false; this.dodgeReadyAt = 0;
      this.lowerGuard();
      this.codexTab = opts && opts.tab ? opts.tab : (this.codexTab || 'hero');
      this.codexPage = 0;
      this.codexIndex = 0;
      if (this.mapOpen) this.destroyLayer('mapLayer');
      if (this.shopOpen) { this.shopOpen = false; this.destroyLayer('shopLayer'); this.setHudButtonOn('shop', false); }
      this._pausedForCodex = !this.mapOpen && !this.deathOpen;
      if (this._pausedForCodex) { try { this.physics.world.pause(); } catch (e) { /* 忽略 */ } }
      this.attacking = false; this.diving = false; this.isCharging = false;
      if (this.chargeRing) this.chargeRing.setVisible(false);
      if (this.diveFx) this.diveFx.setVisible(false);
      if (this.hero) this.hero.setVelocity(0, 0);
      if (this.touchUI) this.touchUI.setVisible(false);
      this.buildCodexLayer();
      if (this.codexLayer) {
        this.codexLayer.setAlpha(0);
        this.tweens.add({ targets: this.codexLayer, alpha: 1, duration: 200 });
      }
      sfx('click');
      this.setHudButtonOn('codex', true);
    },
  closeCodex: function () {
      if (!this.codexOpen) return;
      this.codexOpen = false;
      this.destroyLayer('codexLayer');
      this.panelButtons.codex = [];
      this.codexRects = [];
      this.setHudButtonOn('codex', false);
      sfx('click');
      if (this._pausedForCodex) {
        this._pausedForCodex = false;
        try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      }
      if (this.mapOpen) { this.buildMapLayer(); return; }
      if (this.deathOpen) { return; }
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
    },
  rebuildCodex: function () {
      if (!this.codexOpen) return;
      this.destroyLayer('codexLayer');
      this.buildCodexLayer();
    },
  onCodexAction: function (action) {
      if (action === 'close') { this.closeCodex(); return; }
      if (action === 'prev') { this.codexPage = Math.max(0, this.codexPage - 1); this.codexIndex = this.codexPage * this.codexPerPage(); this.rebuildCodex(); return; }
      if (action === 'next') { this.codexPage = this.codexPage + 1; this.codexIndex = this.codexPage * this.codexPerPage(); this.rebuildCodex(); return; }
      if (action.indexOf('tab:') === 0) {
        this.codexTab = action.slice(4);
        this.codexPage = 0; this.codexIndex = 0;
        this.rebuildCodex();
        return;
      }
    },
  codexPerPage: function () { return this._codexPerPage || 8; },
  selectCodexEntry: function (i) {
      var list = this.codexEntries(this.codexTab);
      if (i < 0 || i >= list.length) return;
      this.codexIndex = i;
      this.codexPage = Math.floor(i / this.codexPerPage());
      this.rebuildCodex();
    },
  buildCodexLayer: function (sizeW, sizeH) {
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) { fixCanvasSize(); return null; }
      // mini  = 真的窄：宽度摆不下「左栏列表 + 右栏详情」，只能单栏；
      // tight = 不窄但很矮（手机横屏 800×360：宽度够、高度只有 360）——
      //   它照样能用双栏，只是所有尺寸都得收一档。
      // 原来只有 mini 一个开关，手机横屏落进「不是 mini」的分支、直接套桌面尺寸：
      // 22px 内边距、138 高的形象卡、300px 侧栏，内容被挤出面板，和页脚文字叠成一团。
      var mini = W < 760;
      var tight = !mini && H < 520;
      var compact = mini || tight;   // 字号 / 间距走哪一档
      var self = this;
      var L = this.add.container(0, 0).setDepth(2310).setScrollFactor(0);
      this.codexLayer = L;
      this.panelButtons.codex = [];
      this.codexRects = [];

      this.addDim(L, W, H);

      var tabs = this.codexTabs();
      var list = this.codexEntries(this.codexTab);
      var panelW = Math.min(W * 0.94, 1040), panelH = Math.min(H * 0.92, 660);
      var panelX = W / 2 - panelW / 2, panelY = H / 2 - panelH / 2;
      this.addPanel(L, panelX, panelY, panelW, panelH, {});
      var pad = compact ? 14 : 22;

      // ---- 页眉：标题 + 收录条数 ----
      var headY = panelY + pad + (compact ? 2 : 6);
      L.add(this.add.text(panelX + pad, headY, '深渊图鉴', {
        fontSize: (compact ? 19 : 25) + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: 3
      }).setOrigin(0, 0.5));
      L.add(this.add.text(panelX + pad + (compact ? 108 : 148), headY + 3, '实时战斗', {
        fontSize: (compact ? 11 : 12) + 'px', color: UI.muted, letterSpacing: 1
      }).setOrigin(0, 0.5));
      // 收录统计（30 来个字）在单栏（真窄屏）下不画：360px 宽的面板里它会一路顶到
      // 左边，和「2D 试炼」副标题叠在一起。这一行信息价值最低，先让它让位 ——
      // 空出来的位置正好给「第 N / M 条」用（单栏没有列表可点，玩家得知道自己在哪）。
      if (!mini) {
        L.add(this.add.text(panelX + panelW - pad, headY,
          '收录 ' + this.codexEntries('hero').length + ' 英雄 · ' + this.codexEntries('mob').length + ' 怪物 · ' + this.codexEntries('curse').length + ' 诅咒 · ' + this.codexEntries('env').length + ' 环境', {
            fontSize: (compact ? 11 : 12) + 'px', color: UI.sub
          }).setOrigin(1, 0.5));
      } else {
        L.add(this.add.text(panelX + panelW - pad, headY, (this.codexIndex + 1) + ' / ' + list.length, {
          fontSize: '11px', color: UI.muted
        }).setOrigin(1, 0.5));
      }

      // ---- 分页签 ----
      var tabY = headY + (compact ? 26 : 34), tabH = compact ? 26 : 30;
      var availW = panelW - pad * 2;
      var tabW = Math.min(compact ? 58 : 74, Math.floor((availW - (tabs.length - 1) * 6) / Math.max(1, tabs.length)));
      var tx = panelX + pad;
      tabs.forEach(function (t) {
        var on = t.id === self.codexTab;
        self.uiButton(L, self.panelButtons.codex, 'tab:' + t.id, t.label, tx, tabY, tabW, tabH, on);
        tx += tabW + 6;
      });

      // ---- 主体 ----
      var bodyTop = tabY + tabH / 2 + (compact ? 10 : 14);
      var footH = compact ? 40 : 48;
      var bodyBottom = panelY + panelH - pad - footH;
      // 侧栏宽度：矮屏再收一档，把宽度让给右侧详情 —— 详情里字段行少换一行就省一行高度
      var railW = mini ? 0
        : (tight ? Math.min(168, Math.max(132, panelW * 0.22))
                 : Math.min(300, Math.max(224, panelW * 0.29)));
      // 单栏时一页只放一条：翻页按钮的语义是「翻一页」，而单栏没有列表可以点，
      // 一页塞 5 条的话按一下「下一页」会直接跳过 4 条。
      var pageSize = mini ? 1 : (tight ? 5 : 8);
      this._codexPerPage = pageSize;
      var perPage = pageSize;
      var pageCount = Math.max(1, Math.ceil(list.length / perPage));
      if (this.codexPage >= pageCount) this.codexPage = 0;
      if (this.codexIndex >= list.length) this.codexIndex = 0;
      var cur = list[this.codexIndex] || list[0] || null;

      if (!mini) {
        // 左栏：词条列表（与右栏同高，选中项用绿胶囊）
        var railX = panelX + pad, railY = bodyTop;
        var railH = bodyBottom - bodyTop;
        this.addPanel(L, railX, railY, railW, railH, {
          fill: UI.box, fillAlpha: 0.42, radius: Math.max(8, UI.boxR), lineAlpha: 0.06
        });
        // 底部留 24px 给「第 N / M 页」提示：只留 16 的话提示会顶到最后一行上
        var rowH = (railH - 24) / perPage;
        var start = this.codexPage * perPage;
        for (var i = 0; i < perPage; i++) {
          var it = list[start + i];
          if (!it) break;
          var ry = railY + 8 + i * rowH;
          this.codexRow(L, railX + 8, ry, railW - 16, rowH - 4, it, start + i === this.codexIndex);
        }
        // 翻页提示
        if (pageCount > 1) {
          // 位置必须在左栏**内部**：原来写在 bodyBottom + 12，而那正好是页脚按钮所在的那一行，
          // 提示文字直接压在「‹ 上一页 / 下一页 ›」上面
          L.add(this.add.text(railX + railW / 2, railY + railH - 8,
            '第 ' + (this.codexPage + 1) + ' / ' + pageCount + ' 页 · 共 ' + list.length + ' 条', {
              fontSize: '11px', color: UI.muted
            }).setOrigin(0.5));
        }
      }

      // ---- 右栏 / 单栏：当前词条详情 ----
      var detailX = mini ? panelX + pad : panelX + pad + railW + 16;
      var detailW = mini ? panelW - pad * 2 : panelW - pad * 2 - railW - 16;
      // 传进去的是「紧凑档」而不是「单栏」：矮屏（手机横屏）走双栏，但尺寸必须收小
      this.codexDetail(L, detailX, bodyTop, detailW, bodyBottom - bodyTop, cur, compact);

      // ---- 页脚 ----
      var fy = panelY + panelH - pad - footH / 2;
      var bw = compact ? 92 : 108, bh = compact ? 32 : 36;
      if (pageCount > 1) {
        var pw = compact ? 74 : 88;
        this.uiButton(L, this.panelButtons.codex, 'prev', '‹ 上一页', panelX + pad, fy, pw, bh, false);
        this.uiButton(L, this.panelButtons.codex, 'next', '下一页 ›', panelX + pad + pw + 8, fy, pw, bh, false);
      }
      this.uiButton(L, this.panelButtons.codex, 'close', '返回战斗', panelX + panelW - pad - bw, fy, bw, bh, true);

      return L;
    },
    /** 图鉴左栏条目：中文名 + 英文 id/副标题，选中态用语义色描边 + 左侧色条 */
  codexRow: function (L, x, y, w, h, it, on) {
      var accent = it.color || (it.tier ? UI.tierHex[it.tier] : UI.cPrimary);
      var r = {
        x: x, y: y, w: w, h: h, i: this.codexRects.length, accent: accent, on: !!on, gfx: null
      };
      var g = this.add.graphics();
      r.g = g;
      L.add(g);
      this.codexRects.push(r);
      this.paintCodexRow(r, false);
      var name = it.cn || it.name;
      L.add(this.add.text(x + 14, y + h / 2 - (it.tag ? 7 : 0), name, {
        fontSize: '13px', color: on ? UI.text : UI.sub, fontStyle: on ? 'bold' : 'normal'
      }).setOrigin(0, 0.5));
      // 副标题：原来显示的是**内部 id**（warrior / claw / skeleton …）——
      // 对玩家没有意义，而且全是英文（用户反馈"该显示中文的地方显示了英文"）。
      // 换成条目自身的 tag（"重甲长剑 · 正面硬吃" / "精英 · 冲锋"），
      // 这才是图鉴列表里有信息量的那一行。
      var sub = it.tag || '';
      if (sub && sub !== name) {
        L.add(this.add.text(x + 14, y + h / 2 + 8, sub, {
          fontSize: '10px', color: UI.muted
        }).setOrigin(0, 0.5));
      }
      if (it.active) L.add(this.add.circle(x + w - 14, y + 12, 3.5, UI.cGold, 1));
      return r;
    },
    /** 重画一条图鉴条目（选中 / 悬停 / 常态三态） */
  paintCodexRow: function (r, hover) {
      var g = r && r.g;
      if (!g || !g.scene) return;
      var rad = Math.max(4, UI.boxR - 4);
      g.clear();
      g.fillStyle(r.on ? r.accent : UI.box, r.on ? 0.16 : (hover ? 0.78 : 0.5));
      g.fillRoundedRect(r.x, r.y, r.w, r.h, rad);
      g.lineStyle(1, r.on ? r.accent : UI.panelLine, r.on ? 0.85 : (hover ? 0.2 : 0.06));
      g.strokeRoundedRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, rad);
      if (r.on) {   // 左侧 3px 色条：当前这一条的定位标记
        g.fillStyle(r.accent, 1);
        g.fillRoundedRect(r.x + 2, r.y + 4, 3, r.h - 8, 1.5);
      }
    },
    /** 图鉴右栏详情：形象（真实精灵）+ 名称 + 字段行 + 备注 */
  codexDetail: function (L, x, y, w, h, it, compact) {
      if (!it) return;
      var self = this;
      var A = 角色形象;
      var hasArt = !!(it.portrait && A);
      var artW = compact ? Math.min(150, w * 0.4) : 168;
      var artH = compact ? 118 : 138;
      // 详情区本身就很矮时，形象卡再收一档，把高度让给字段行
      if (h < 190) artH = Math.round(artH * 0.78);

      // ---- 形象卡：直接用战场上的那张精灵（idle + 出手两帧）----
      if (hasArt) {
        this.addPanel(L, x, y, artW, artH, { fill: UI.box, fillAlpha: 0.5, radius: Math.max(8, UI.boxR), lineAlpha: 0.07 });
        var tex = null, frames = [0, 9];
        try {
          if (it.portrait.kind === 'hero') {
            tex = A.ensureHeroTexture(this, it.portrait.key);
            frames = [0, 9];
          } else {
            tex = A.ensureMobTexture(this, it.portrait.key, this.heroLookId);
            frames = [0, 2];
          }
        } catch (e) { tex = null; }
        if (tex) {
          var sc = compact ? 0.86 : 1.0;
          var cx1 = x + artW * 0.32, cx2 = x + artW * 0.72, cy1 = y + artH * 0.62;
          L.add(this.add.image(cx1, cy1, tex, frames[0]).setOrigin(0.5, 1).setScale(sc));
          L.add(this.add.image(cx2, cy1, tex, frames[1]).setOrigin(0.5, 1).setScale(sc));
          // 地面线：两帧站在同一条线上，不然形象会"飘"
          var gl = this.add.graphics();
          gl.lineStyle(1, UI.panelLine, 0.16);
          gl.beginPath(); gl.moveTo(x + 12, cy1 + 1); gl.lineTo(x + artW - 12, cy1 + 1); gl.strokePath();
          L.add(gl);
          L.add(this.add.text(cx1, cy1 + 6, '待机', { fontSize: '10px', color: UI.muted }).setOrigin(0.5, 0));
          L.add(this.add.text(cx2, cy1 + 6, it.portrait.kind === 'hero' ? '出手' : '出手', { fontSize: '10px', color: UI.muted }).setOrigin(0.5, 0));
        }
      }

      // ---- 名称块 ----
      var textX = hasArt ? x + artW + 16 : x;
      var textW = hasArt ? w - artW - 16 : w;
      var nameColor = it.tier ? UI.tier[it.tier] : (it.color || UI.title);
      L.add(this.add.text(textX, y + 4, it.cn || it.name, {
        fontSize: (compact ? 17 : 20) + 'px', color: nameColor, fontStyle: 'bold'
      }).setOrigin(0, 0));
      if (it.cn && it.cn !== it.name) {
        L.add(this.add.text(textX, y + (compact ? 26 : 30), it.name, {
          fontSize: '11px', color: UI.muted
        }).setOrigin(0, 0));
      }
      if (it.tag) {
        L.add(this.add.text(textX, y + (compact ? 42 : 50), it.tag, {
          fontSize: (compact ? 11 : 12) + 'px', color: UI.sub, wordWrap: wrapCN(textW)
        }).setOrigin(0, 0));
      }
      if (it.active) {
        var ab = this.add.text(textX + textW, y + 6, '● 本层生效中', { fontSize: '11px', color: UI.gold, fontStyle: 'bold' }).setOrigin(1, 0);
        L.add(ab);
      }

      // ---- 字段行：标签（沉色，右对齐） + 值（正文色），与死亡结算面板同一套节奏 ----
      // 字段行是并排画在形象卡**右边**的（textX = x + artW + 16），所以不该按形象卡的高度
      // 往下推。原来推了整整 138px，而手机横屏下整个详情区只有 212px 高 —— 字段行直接被
      // 推到面板外面，叠在页脚按钮上，这就是「文字叠在一起」的由来。
      // 真正需要避开的只是上面那三行标题块。
      var listTop = y + (compact ? 74 : 86) + 12;
      var bottom = y + h;                          // 详情区下沿：任何内容都不该越过它
      // 标签列宽按这一条里最长的标签现算：原来固定 64px，遇到 7 个字的「两类改成每房间」
      // 就被撑破，标签直接压到右边的值上（这也是「文字叠在一起」的一种）。
      var labelFont = (compact ? 11 : 12) + 'px';
      var labelW = compact ? 64 : 78;
      (it.rows || []).forEach(function (r) {
        // make.text 且不加入显示列表：只为量一次宽度，不会闪一下
        var probe = self.make.text({ x: 0, y: 0, text: r[0], style: { fontSize: labelFont } }, false);
        var wpx = probe.width;
        probe.destroy();
        labelW = Math.max(labelW, Math.min(Math.round(wpx + 10), Math.round(textW * 0.45)));
      });
      var cy = listTop;
      (it.rows || []).forEach(function (r) {
        // 万一还是放不下，宁可少画一行，也不要画到面板外和页脚叠在一起
        if (cy + 18 > bottom) return;
        var lab = self.add.text(textX, cy, r[0], {
          fontSize: labelFont, color: UI.muted, wordWrap: wrapCN(labelW - 6)
        }).setOrigin(0, 0);
        L.add(lab);
        var val = self.add.text(textX + labelW, cy - 1, r[1], {
          fontSize: (compact ? 12 : 13) + 'px', color: UI.text, lineSpacing: 4,
          wordWrap: wrapCN(textW - labelW)
        }).setOrigin(0, 0);
        L.add(val);
        // 行高取标签和值里更高的那个：标签换行成两行时，行高只算值会把下一行压上来
        cy += Math.max(20, Math.max(val.height, lab.height) + 7);
      });

      // ---- 备注 ----
      if (it.note) {
        var noteY = cy + 6;
        var room = bottom - noteY;
        // 留不下两行就干脆不画：画一半会越过面板下沿盖住页脚
        if (room >= 34) {
          var bar = this.add.graphics();
          bar.fillStyle(UI.cAccentLine || 0x5fd0e0, 0.5);
          bar.fillRoundedRect(textX, noteY + 2, 2, Math.max(12, Math.min(56, room - 8)), 1);
          L.add(bar);
          var note = this.add.text(textX + 10, noteY, it.note, {
            fontSize: (compact ? 11 : 12) + 'px', color: UI.accent, lineSpacing: 5,
            wordWrap: wrapCN(textW - 14)
          }).setOrigin(0, 0);
          // 长备注整体缩一点，而不是溢出去 —— 缩放比截断保留的信息多
          if (note.height > room - 4) note.setScale(Math.max(0.74, (room - 4) / note.height));
          L.add(note);
        }
      }
    },
    /** 图鉴条目行的命中（悬停反馈用：返回该行的矩形） */
  hitCodexRow: function (p) {
      if (!this.codexRects) return null;
      for (var i = 0; i < this.codexRects.length; i++) {
        var r = this.codexRects[i];
        if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return r;
      }
      return null;
    },
    /** 图鉴层内的条目点击（与面板按钮共用一套命中） */
  handleCodexClick: function (p) {
      if (!this.codexRects || !this.codexRects.length) return false;
      for (var i = 0; i < this.codexRects.length; i++) {
        var r = this.codexRects[i];
        if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
          var list = this.codexEntries(this.codexTab);
          var idx = this.codexPage * this.codexPerPage() + r.i;
          if (list[idx]) { sfx('click'); this.selectCodexEntry(idx); return true; }
        }
      }
      return false;
    },
  buildShopLayer: function (sizeW, sizeH) {
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) {
        // 尺寸异常（画布被压成 0）：先校正尺寸，下一帧重试
        fixCanvasSize();
        return null;
      }
      // 只看宽度是不够的：手机横屏 800×360 宽度过关、高度只有 360，于是套用桌面尺寸
      // （24px 内边距 + 3 行 70px 的商品格），cellH 被压到 37px，而商品名 / 描述 /
      // 备注叠起来要 40px 以上 —— 文字就叠在一起了。高度也得算进来。
      var mini = W < 700 || H < 520;
      var self = this;
      var L = this.add.container(0, 0).setDepth(2300).setScrollFactor(0);
      this.shopLayer = L;
      this.panelButtons.shop = [];
      this.shopItemRects = [];

      this.addDim(L, W, H);

      var data = this.shopData || { points: this.points, groups: [] };      var groups = data.groups || [];
      if (this.shopTab >= groups.length) this.shopTab = 0;

      var panelW = Math.min(W * 0.92, 920), panelH = Math.min(H * 0.9, 620);
      var panelX = W / 2 - panelW / 2, panelY = H / 2 - panelH / 2;
      this.addPanel(L, panelX, panelY, panelW, panelH, {});

      var pad = mini ? 14 : 24;
      var headY = panelY + pad + (mini ? 4 : 8);
      L.add(this.add.text(panelX + pad, headY, '商店', {
        fontSize: (mini ? 18 : 24) + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0, 0.5));
      L.add(this.add.text(panelX + panelW - pad, headY,
        '金币 ' + (data.points != null ? data.points : Math.round(this.points)), {
          fontSize: (mini ? 14 : 18) + 'px', color: UI.gold, fontStyle: 'bold'
        }).setOrigin(1, 0.5));

      if (!groups.length) {
        L.add(this.add.text(W / 2, H / 2, '商店数据不可用（宿主未提供商品目录）', {
          fontSize: '15px', color: UI.danger
        }).setOrigin(0.5));
        var cw0 = mini ? 100 : 130;
        this.uiButton(L, this.panelButtons.shop, 'close', '返回', W / 2 - cw0 / 2, H / 2 + 60, cw0, mini ? 34 : 40, true);
        return L;
      }

      // 分组标签
      var tabY = headY + (mini ? 30 : 42);
      var tabH = mini ? 28 : 34;
      var tabW = Math.min(mini ? 100 : 136, (panelW - pad * 2 - 16) / Math.max(1, groups.length));
      var tx = panelX + pad;
      groups.forEach(function (g, i) {
        self.uiButton(L, self.panelButtons.shop, 'tab' + i, g.title || ('分组' + (i + 1)), tx, tabY, tabW, tabH, i === self.shopTab);
        tx += tabW + 8;
      });

      var listTop = tabY + tabH / 2 + (mini ? 12 : 18);
      var listBottom = panelY + panelH - pad - (mini ? 44 : 56);
      var cols = mini ? 1 : 2;
      var rows = mini ? 4 : 3;
      var perPage = cols * rows;
      var items = (groups[this.shopTab] && groups[this.shopTab].items) ? groups[this.shopTab].items : [];
      var pageCount = Math.max(1, Math.ceil(items.length / perPage));
      if (this.shopPage >= pageCount) this.shopPage = 0;
      var pageItems = items.slice(this.shopPage * perPage, this.shopPage * perPage + perPage);
      var gapX = 12, gapY = mini ? 8 : 12;
      var cellW = (panelW - pad * 2 - gapX * (cols - 1)) / cols;
      var cellH = Math.min(mini ? 54 : 70, ((listBottom - listTop) - gapY * (rows - 1)) / rows);

      pageItems.forEach(function (it, i) {
        var c = i % cols, r = Math.floor(i / cols);
        var x = panelX + pad + c * (cellW + gapX);
        var y = listTop + r * (cellH + gapY);
        var canBuy = !!it.affordable;
        var owned = !!it.owned;
        self.addPanel(L, x, y, cellW, cellH, {
          radius: UI.boxR,
          fill: owned ? 0x12201a : UI.box,
          fillAlpha: owned ? 0.95 : (canBuy ? 0.96 : 0.72),
          line: owned ? 0x2f5a48 : (canBuy ? UI.cPrimary : 0xffffff),
          lineAlpha: owned ? 0.85 : (canBuy ? 0.32 : 0.08)
        });
        L.add(self.add.text(x + 12, y + (mini ? 13 : 17), it.label || '—', {
          fontSize: (mini ? 12 : 15) + 'px', fontStyle: 'bold',
          color: owned ? '#8fd8b0' : (canBuy ? '#ffffff' : '#9aa0b0')
        }).setOrigin(0, 0.5));
        L.add(self.add.text(x + 12, y + (mini ? 30 : 38), it.desc || '', {
          fontSize: (mini ? 10 : 12) + 'px', color: UI.muted
        }).setOrigin(0, 0.5));
        // ⚠️ 这里原来写 `it.price`，而宿主 bridge 给的是 **`cost`** ——
        //    于是商店里每一格商品右侧都显示 "undefined 点"
        //    （用户反馈的"该显示具体数字的地方显示的是英文"，指的就是它）。
        //    三层兜底：宿主给的 tag（可购买 / 金币不足 / 已售罄）→ 已拥有 → cost。
        //    全都没有就**不显示**，绝不再吐一个 undefined 出来。
        var priceTxt = it.tag || (owned ? '已拥有' : (it.cost != null ? (it.cost + ' 点') : ''));
        if (priceTxt) {
          L.add(self.add.text(x + cellW - 12, y + (mini ? 13 : 17), priceTxt, {
            fontSize: (mini ? 12 : 15) + 'px', fontStyle: 'bold',
            color: owned ? '#8fd8b0' : (canBuy ? UI.gold : UI.muted)
          }).setOrigin(1, 0.5));
        }
        if (it.note) {
          L.add(self.add.text(x + cellW - 12, y + (mini ? 31 : 39), it.note, {
            fontSize: (mini ? 9 : 11) + 'px', color: UI.muted
          }).setOrigin(1, 0.5));
        }
        self.shopItemRects.push({ id: it.id, x: x, y: y + cellH / 2, w: cellW, h: cellH, pad: 0 });
      });

      if (!pageItems.length) {
        L.add(this.add.text(W / 2, (listTop + listBottom) / 2, '该分组暂无可购买的商品', {
          fontSize: '14px', color: UI.muted
        }).setOrigin(0.5));
      }

      var ctrlY = panelY + panelH - pad - (mini ? 8 : 10);
      if (pageCount > 1) {
        var pw = mini ? 36 : 44, ph = mini ? 26 : 32;
        this.uiButton(L, this.panelButtons.shop, 'prev', '◀', panelX + pad, ctrlY, pw, ph, false);
        this.uiButton(L, this.panelButtons.shop, 'next', '▶', panelX + pad + pw + 8, ctrlY, pw, ph, false);
        L.add(this.add.text(panelX + pad + pw * 2 + 22, ctrlY,
          '第 ' + (this.shopPage + 1) + ' / ' + pageCount + ' 页 · 共 ' + items.length + ' 项', {
            fontSize: (mini ? 11 : 13) + 'px', color: UI.muted
          }).setOrigin(0, 0.5));
      }
      var closeW = mini ? 96 : 130, closeH = mini ? 32 : 38;
      this.uiButton(L, this.panelButtons.shop, 'close',
        this.deathOpen ? '返回结算' : (this.mapOpen ? '返回地图' : '返回战斗'),
        panelX + panelW - pad - closeW, ctrlY, closeW, closeH, true);
      return L;
    },
    // ---------- 确认框（结束本局二次确认）----------
  askQuit: function (msg) {
      if (this.confirmOpen) return;
      this.confirmOpen = true;
      this._confirmMsg = msg || '确认结束本局？';
      if (this.running) {
        this._pausedForConfirm = true;
        try { this.physics.world.pause(); } catch (e) { /* 忽略 */ }
        this.attacking = false;
        this.diving = false;
        this.isCharging = false;
        if (this.chargeRing) this.chargeRing.setVisible(false);
        if (this.hero) this.hero.setVelocity(0, 0);
      }
      if (this.touchUI) this.touchUI.setVisible(false);
      this.buildConfirmLayer();
      sfx('click');
    },
  buildConfirmLayer: function (sizeW, sizeH) {
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) return null;
      var mini = W < 700;
      // ⚠️ depth 必须高于暂停层（2480）：确认框是**严格模态**，任何时候都不该被别的
      //    画内图层压住 —— 被压住的表现是"框看得见、按钮点不到"，玩家只能先关掉
      //    下面那层再回来点（实测反馈过）。这里给到 2520，并且暂停层的结束本局
      //    分支已经改成"先关暂停菜单再弹确认框"，两道保险。
      var L = this.add.container(0, 0).setDepth(2520).setScrollFactor(0);
      this.confirmLayer = L;
      this.panelButtons.confirm = [];

      this.addDim(L, W, H, 0.78);
      var bw = Math.min(W * 0.86, 420), bh = mini ? 158 : 176;
      this.addPanel(L, W / 2 - bw / 2, H / 2 - bh / 2, bw, bh, {});
      L.add(this.add.text(W / 2, H / 2 - (mini ? 44 : 50), '结束本局', {
        fontSize: (mini ? 18 : 21) + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0.5));
      L.add(this.add.text(W / 2, H / 2 - (mini ? 12 : 14), this._confirmMsg || '', {
        fontSize: (mini ? 12 : 14) + 'px', color: UI.text, align: 'center',
        wordWrap: wrapCN(bw - 40)
      }).setOrigin(0.5));

      var btnW = mini ? 116 : 140, btnH = mini ? 36 : 42, gap = 18;
      var by = H / 2 + (mini ? 44 : 52);
      this.uiButton(L, this.panelButtons.confirm, 'no', '继续战斗', W / 2 - btnW - gap / 2, by, btnW, btnH, true);
      this.uiButton(L, this.panelButtons.confirm, 'yes', '确认结束', W / 2 + gap / 2, by, btnW, btnH, false);
      return L;
    },
  confirmYes: function () {
      var wasDead = this.heroDead;
      this.closeConfirm();
      this.finishRun(wasDead ? 'dead' : 'manual');
    },
  confirmNo: function () { this.closeConfirm(); },
  closeConfirm: function () {
      this.confirmOpen = false;
      this.destroyLayer('confirmLayer');
      if (this.panelButtons) this.panelButtons.confirm = [];
      if (this._pausedForConfirm) {
        this._pausedForConfirm = false;
        this._resumeFromPanelPause();
      }
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
    },
    // ============================================================
    //  菜单（画内 · 本局中枢）
    //  ------------------------------------------------------------
    //  与 pauseForView 的区别：那个会 `scene.pause()`（整场景停更，宿主让 2D
    //  彻底停住时用，见它的说明）；
    //  这个是**就地暂停** —— 画面照旧、不通知宿主，玩家在战场原地看着菜单继续 / 结束 / 调设置。
    //
    //  v2.8：入口与内容都重做过。原来 HUD 上是「更多」（开 DOM 侧边栏）与
    //  「退出」（其实是开暂停菜单）两颗，名字和行为还对不上；现在合并成一颗
    //  「菜单」，打开的就是下面这个中枢界面，Esc 走同一个入口。
    // ============================================================
  openPauseMenu: function () {
      if (this.pauseOpen || this._finished || this.heroDead) return false;
      if (this.panelOverlayOpen()) return false;   // 别的面板开着时不叠上来
      this.pauseOpen = true;
      this._pausedForPause = !!this.running;
      if (this.running) {
        try { this.physics.world.pause(); } catch (e) { /* 忽略 */ }
        this.attacking = false;
        this.diving = false;
        this.isCharging = false;
        this.dodging = false;
        if (this.chargeRing) this.chargeRing.setVisible(false);
        if (this.hero) this.hero.setVelocity(0, 0);
      }
      if (this.touchUI) this.touchUI.setVisible(false);
      this.buildPauseLayer();
      sfx('click');
      this.emitRt('rt:pause', { open: true, floor: this.floor });
      return true;
    },
  closePauseMenu: function () {
      if (!this.pauseOpen) return false;
      this.pauseOpen = false;
      this._pausedForPause = false;
      // destroyLayer 会顺手清掉 _menuDiffBtns（见那里的说明）
      this.destroyLayer('pauseLayer');
      if (this.panelButtons) this.panelButtons.pause = [];
      this._resumeFromPanelPause();
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
      this.emitRt('rt:pause', { open: false, floor: this.floor });
      return true;
    },
    /** 菜单里的系统功能项（顺序 = 玩家排查问题的常见顺序：先看条件，再改设置，最后才是作弊） */
  menuEntries: function () {
      return [
        { id: 'condition', label: '通关条件', icon: 'condition' },
        { id: 'codex', label: '图鉴', icon: 'codex' },
        { id: 'tutorial', label: '教程', icon: 'tutorial' },
        { id: 'settings', label: '设置', icon: 'settings' },
        { id: 'save', label: '存档管理', icon: 'save' },
        { id: 'cheat', label: '作弊', icon: 'cheat' },
        { id: 'legacy', label: '切换老版 2.6', icon: 'legacy' }
      ];
    },
    /**
     * 菜单主体：本局中枢
     * ------------------------------------------------------------
     * v2.8 重绘。原来是「已暂停 + 两颗按钮」的小窗，而侧边栏那 8 项功能
     * （作弊 / 通关条件 / 设置 / 教程 / 图鉴 / 存档管理 / 难度 / 切换老版）
     * 得先点 HUD「更多」打开 DOM 侧边栏才够得着 —— 同一块屏幕上两套入口、两种风格。
     * 现在合并成一个中枢：左边「你现在的处境」、右边「你能做的事」、
     * 底部两颗决策按钮。全部画布内绘制，DOM 只保留本身就是 DOM 的重面板。
     *
     * 尺寸**由内容算出来**（先量几何再画）：窄屏上固定高度必然顶出画面。
     */
  buildPauseLayer: function (sizeW, sizeH) {
      var self = this;
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) return null;
      // ⚠️ 重画前必须先销毁旧层。
      //    这条路径会被「在菜单里切难度」走到（换完难度要重画一次刷新高亮），
      //    不销毁的话每切一次就**叠一层**：dim 越叠越黑、旧层的按钮仍然留在
      //    场景里被渲染，而 closePauseMenu / 重排都只认最后建的那一层 ——
      //    前面几层永远回收不掉。实测连点几次难度之后画面就拖不动了。
      if (this.pauseLayer) this.destroyLayer('pauseLayer');
      // 紧凑模式：手机横屏（≈800×360）与任何偏矮的窗口 —— 那两种尺寸下双栏会挤成一条缝
      var mini = W < 880 || H < 560;
      var pad = mini ? 16 : 28;
      var gapG = mini ? 8 : 12;
      var cellH = mini ? 40 : 46;
      var diffH = mini ? 30 : 34;
      var headH = mini ? 54 : 64;
      var footH = mini ? 54 : 66;
      var stripH = mini ? 30 : 0;

      // ---------- 先量几何，再画 ----------
      var pw = Math.min(W - (mini ? 20 : 120), 940);
      // 左栏宽只依赖 pw（不依赖高度）—— 所以不会和下面的 ph 互为因果
      var lw = mini ? 0 : Math.round(Math.min(296, pw * 0.34));
      var rw = pw - pad * 2 - lw - (mini ? 0 : 25);
      var cols = rw >= 640 ? 4 : (rw >= 460 ? 3 : (rw >= 320 ? 2 : 1));
      var entries = this.menuEntries();
      var rows = Math.max(1, Math.ceil(entries.length / cols));
      var gridH = rows * cellH + (rows - 1) * gapG;
      var contentH = gridH + (mini ? 12 : 16) + diffH;
      // 左栏要留出「诅咒明细」的地方：只留计数的话，中诅咒的玩家在菜单里
      // 看到的还是个说不清代价的数字（而那正是最该看清楚的时候）。
      // 上限 4 行 —— 再多就交给「…另有 N 条」，不能让诅咒把面板撑出屏幕。
      var curseLines = mini ? 0 : Math.min((this.curses || []).length, 4);
      var ph = Math.min(
        headH + stripH + contentH + footH + (mini ? 16 : 28) + (curseLines ? 24 + curseLines * 18 : 0),
        H - 24);

      var px = Math.round((W - pw) / 2), py = Math.round((H - ph) / 2);

      var L = this.add.container(0, 0).setDepth(2480).setScrollFactor(0);
      this.pauseLayer = L;
      this.panelButtons.pause = [];
      this.addDim(L, W, H, 0.82);
      this.addPanel(L, px, py, pw, ph, {});

      // ---------- 面板头：标题 + 一行元信息 + Esc 提示 ----------
      var titleFs = mini ? 16 : 21;
      var metaFs = mini ? 10 : 12;
      var headY = py + (mini ? 12 : 20);
      L.add(this.add.text(px + pad, headY, '深渊回廊', {
        fontSize: titleFs + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: mini ? 3 : 5
      }).setOrigin(0, 0));
      var diffName = DIFF_CN[this.difficulty] || '';
      L.add(this.add.text(px + pad, headY + titleFs + (mini ? 4 : 7),
        '已暂停 · 第 ' + this.floor + ' 层' + (diffName ? ' · ' + diffName : '') +
        ' · 击杀 ' + (this.kills || 0), {
          fontSize: metaFs + 'px', color: UI.sub
        }).setOrigin(0, 0));
      // 键盘用户的返回路径。刻意不做成右上角的 ✕：底部「继续战斗」已经是同一件事，
      // 一个动作摆两个控件只会让玩家犹豫按哪个。
      if (!mini) {
        L.add(this.add.text(px + pw - pad, headY + 6, 'Esc 返回战场', {
          fontSize: metaFs + 'px', color: UI.muted
        }).setOrigin(1, 0));
      }

      var bodyTop = headY + titleFs + metaFs + (mini ? 18 : 30);
      var footTop = py + ph - footH;

      // ---------- 主体 ----------
      if (!mini) {
        this.menuStatusCard(L, px + pad, bodyTop, lw, footTop - bodyTop - 6);
        this.menuFunctionGrid(L, px + pad + lw + 25, bodyTop, rw, footTop - bodyTop - 6,
          entries, cols, cellH, gapG, diffH);
      } else {
        this.menuStatusStrip(L, px + pad, bodyTop);
        var gridTop = bodyTop + stripH - 4;
        this.menuFunctionGrid(L, px + pad, gridTop, pw - pad * 2, footTop - gridTop - 6,
          entries, cols, cellH, gapG, diffH);
      }

      // ---------- 底部决策：继续 / 结束 ----------
      var bw = mini ? 152 : 180, bh = mini ? 36 : 42, gapB = 16;
      var bx0 = Math.round(W / 2 - (bw * 2 + gapB) / 2);
      var by = footTop + (footH - 8) / 2;
      this.craftButton(L, this.panelButtons.pause, {
        action: 'resume', label: '继续战斗', shape: 'card', variant: 'primary',
        x: bx0, y: by, w: bw, h: bh
      });
      this.craftButton(L, this.panelButtons.pause, {
        action: 'quit', label: '结束本局', shape: 'card', variant: 'danger',
        x: bx0 + bw + gapB, y: by, w: bw, h: bh
      });
      return L;
    },
    /**
     * 左栏：本局状态卡
     * ------------------------------------------------------------
     * 「暂停」这个动作本身就该带信息量 —— 玩家按下 Esc 的动机往往正是
     * 「我得停下来看清自己现在的处境」。所以这里不只报数，还把**诅咒明细**列出来：
     * 诅咒在持续结算（腐化脉冲），只给一个计数说不清代价，而诅咒恰是 v2.8 里
     * 「重新开始没清干净」那个 bug 的现场，摆在菜单里也便于玩家自己发现异常。
     */
  menuStatusCard: function (L, x, y, w, h) {
      var self = this;
      if (w < 60 || h < 80) return;
      this.addPanel(L, x, y, w, h, {
        fill: UI.box, fillAlpha: UI.boxAlpha, radius: UI.boxR,
        line: UI.boxLine, lineAlpha: UI.boxLineAlpha
      });
      var pad = 16;
      L.add(this.add.text(x + pad, y + 13, '本局', {
        fontSize: '12px', color: UI.muted, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0, 0));

      var curses = this.curses || [];
      var rows = [
        { k: '生命', v: Math.round(this.hero.hp) + ' / ' + this.hero.maxHp, c: UI.hpFrom },
        { k: '护盾', v: String(Math.round(this.hero.shield || 0)), c: UI.shieldFrom },
        { k: '体力', v: Math.round(this.hero.stamina) + ' / ' + this.hero.maxStamina, c: UI.stamFrom },
        { k: '金币', v: String(Math.round(this.points)), c: UI.gold },
        { k: '遗物', v: (this.relics || []).length + ' 件', c: UI.accent },
        { k: '诅咒', v: curses.length + ' 条', c: curses.length ? UI.danger : UI.muted }
      ];
      var ry = y + 40, rh = 24;
      rows.forEach(function (r) {
        L.add(self.add.text(x + pad, ry, r.k, { fontSize: '12px', color: UI.sub }).setOrigin(0, 0.5));
        L.add(self.add.text(x + w - pad, ry, r.v, {
          fontSize: '13px', color: r.c, fontStyle: 'bold'
        }).setOrigin(1, 0.5));
        ry += rh;
      });

      if (!curses.length) return;
      ry += 4;
      L.add(this.add.text(x + pad, ry, '诅咒明细', {
        fontSize: '11px', color: UI.muted, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0, 0.5));
      ry += 19;
      var room = Math.floor((y + h - 16 - ry) / 18);
      var show = Math.max(0, Math.min(curses.length, room));
      for (var i = 0; i < show; i++) {
        L.add(this.add.text(x + pad + 6, ry, '· ' + curses[i], {
          fontSize: '12px', color: UI.danger
        }).setOrigin(0, 0.5));
        ry += 18;
      }
      if (show < curses.length) {
        L.add(this.add.text(x + pad + 6, ry, '…另有 ' + (curses.length - show) + ' 条', {
          fontSize: '11px', color: UI.muted
        }).setOrigin(0, 0.5));
      }
    },
    /** 紧凑模式的一行状态摘要（没有左栏时用） */
  menuStatusStrip: function (L, x, y) {
      var curses = this.curses || [];
      var txt = '生命 ' + Math.round(this.hero.hp) + '/' + this.hero.maxHp +
        '   护盾 ' + Math.round(this.hero.shield || 0) +
        '   体力 ' + Math.round(this.hero.stamina) + '/' + this.hero.maxStamina +
        '   金币 ' + Math.round(this.points) +
        '   遗物 ' + (this.relics || []).length +
        '   诅咒 ' + curses.length;
      L.add(this.add.text(x, y + 12, txt, {
        fontSize: '12px', color: UI.sub
      }).setOrigin(0, 0.5));
    },
    /**
     * 右栏：系统功能网格 + 难度行
     * ------------------------------------------------------------
     * 全部是画布内控件（craftButton 的 card 形状，与商店 / 图鉴 / 死亡结算同一套），
     * 图标用 ensureIconTextures 新画的那一批（同一笔宽，不用 emoji）。
     * 整块在给定高度里**垂直居中**，于是同一个函数在桌面（矮而宽）和手机（高而窄）
     * 上都不会把内容顶出面板。
     */
  menuFunctionGrid: function (L, x, y, w, h, entries, cols, cellH, gapG, diffH) {
      var self = this;
      var rows = Math.max(1, Math.ceil(entries.length / cols));
      var gridH = rows * cellH + (rows - 1) * gapG;
      var blockH = gridH + (diffH ? 16 + diffH : 0);
      var top = y + Math.max(0, Math.round((h - blockH) / 2));
      var gapX = 10;
      var cw = (w - (cols - 1) * gapX) / cols;

      entries.forEach(function (e, i) {
        var r = Math.floor(i / cols), c = i % cols;
        self.craftButton(L, self.panelButtons.pause, {
          action: e.id, label: e.label, icon: e.icon, shape: 'card', variant: 'ghost',
          x: Math.round(x + c * (cw + gapX)), y: Math.round(top + r * (cellH + gapG) + cellH / 2),
          w: Math.round(cw), h: cellH
        });
      });

      if (!diffH) return;
      L.add(this.add.text(x, top + gridH + 10, '难度', {
        fontSize: '11px', color: UI.muted, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0, 0.5));
      var diffs = [['easy', '简单'], ['normal', '普通'], ['hard', '困难'], ['hell', '地狱'], ['custom', '自定义']];
      var gapD = 6;
      var dw = (w - (diffs.length - 1) * gapD) / diffs.length;
      var dy = top + gridH + 16 + diffH / 2;
      var diffBtns = [];
      diffs.forEach(function (d, i) {
        diffBtns.push(self.craftButton(L, self.panelButtons.pause, {
          action: 'diff:' + d[0], label: d[1], shape: 'card',
          // 当前难度用 primary 高亮。与「继续战斗」同色是刻意的：
          // 它表示「现在生效的状态」，而不是一个待点的动作
          variant: (self.difficulty === d[0]) ? 'primary' : 'plain',
          x: Math.round(x + i * (dw + gapD)), y: Math.round(dy),
          w: Math.round(dw), h: diffH
        }));
      });
      // 留住这排胶囊的引用：切难度只重画它们，不整层重建（见 refreshMenuDifficulty）
      this._menuDiffBtns = diffBtns;
    },
    /**
     * 切难度后只刷新那排胶囊的高亮
     * ------------------------------------------------------------
     * 原来这里直接 buildPauseLayer() 整层重建 —— 菜单有 55 个显示对象
     * （14 颗按钮 × 底板/图标/文字 + 面板 + 各处文字），实测一次 **17.95ms**，
     * 比一帧预算还长：点一下难度就掉一帧，连点就是一串可见的卡顿。
     * 而这件事真正变的只有 5 颗胶囊的语义色，重建其余 50 个对象纯属白做。
     *
     * 注意三个字段要一起改：craftButton 建立时按 variant 定了底板 tint
     * 与文字颜色，只改 variant 的话重绘出来的还是旧色。
     */
  refreshMenuDifficulty: function () {
      var self = this;
      (this._menuDiffBtns || []).forEach(function (b) {
        if (!b || !b.gfx || !b.gfx.scene) return;
        var on = (b.action === 'diff:' + self.difficulty);
        var want = on ? 'primary' : 'plain';
        b.variant = want;
        b.tint = on ? UI.cPrimary : UI.cPlain;
        if (b.text) b.text.setColor(on ? '#d8fff0' : UI.sub);
        self.paintButton(b);
      });
    },
  onPauseAction: function (action) {
      if (!action) return;
      if (action === 'resume') { this.closePauseMenu(); return; }
      if (action === 'quit') {
        // ⚠️ 顺序不能反：**必须先关掉菜单，再弹结束确认框**。
        //    两个都是画内图层，菜单层 depth 2480、确认层 2520 —— 即使 depth 已经
        //    够了，留着菜单层也意味着"玩家点确认结束后，回退路径上还压着一个
        //    已经没意义的菜单窗"。
        this.closePauseMenu();
        this.askQuit('确认结束本局？');
        return;
      }
      // 难度：交给宿主换（只有宿主知道难度怎么生效、怎么落存档），换完只刷新
      // 那排胶囊的高亮。与侧边栏那个下拉是同一条路径，不会出现两套难度逻辑。
      if (action.indexOf('diff:') === 0) {
        var v = action.slice(5);
        if (callBridge('setDifficulty', v)) {
          // 立刻把引擎侧的难度标记也改掉再刷新：引擎真正的难度系数由宿主的
          // 难度签名比对异步下发，这里若不等，刷新读到的还是旧值 ——
          // 表现就是"点了困难，高亮还停在普通上"。
          this.difficulty = v;
          this.refreshMenuDifficulty();
        } else {
          this.showCenter('难度切换不可用', '#ffd76a');
        }
        return;
      }
      // 其余功能（通关条件 / 图鉴 / 教程 / 设置 / 存档管理 / 作弊 / 切换老版）本身就是
      // DOM 面板，引擎不认识它们 —— 只把 id 交给宿主，由宿主打开对应界面，并在它
      // 关闭后解冻战斗（经典2D.js 的 anyDomPanelOpen + MutationObserver 负责这一对）。
      // 这样"引擎只画界面、宿主管业务"的边界没有被打破。
      if (!callBridge('openPanel', action)) {
        this.showCenter('该功能暂不可用', '#ffd76a');
      }
    },
    // ============================================================
    //  决策面板（奖励三选一 / 诅咒抉择 / 事件 / 休整）
    //  ------------------------------------------------------------
    //  内容**全部由宿主给**，引擎只负责画与回传：
    //    { title, desc, cards: [{ id, name, desc, quality, tag, disabled }],
    //      actions: [{ id, label, primary }] }
    //  选完 → bridge.choiceResult({ kind, action, id, card, index }) + emit 'rt:choice'。
    //  与其它画内面板一样登记进 panelOverlayOpen，打开时冻结战斗。
    // ============================================================
  openChoicePanel: function (kind, data) {
      if (this.choiceOpen) this.closeChoicePanel(null);
      var W = this.scale.width, H = this.scale.height;
      if (W < 40 || H < 40) return false;
      data = data || {};
      this.choiceOpen = true;
      this.choiceKind = kind || 'reward';
      this.choiceData = data;
      // 上限 12：商店 5 张 / 遗物 4 张 / **英雄选择 9 张**（搬进画布后要用）。
      // 原来写死 4，第 5 张（净化）会被静默截掉；写死 6 又装不下 9 位英雄。
      this.choiceCards = (data.cards || []).slice(0, 12);
      this._pausedForChoice = !!this.running;
      if (this.running) {
        try { this.physics.world.pause(); } catch (e) { /* 忽略 */ }
        this.attacking = false;
        this.diving = false;
        this.isCharging = false;
        if (this.chargeRing) this.chargeRing.setVisible(false);
        if (this.hero) this.hero.setVelocity(0, 0);
      }
      if (this.touchUI) this.touchUI.setVisible(false);
      this.buildChoiceLayer();
      sfx('click');
      this.emitRt('rt:choice-open', { kind: this.choiceKind, cards: this.choiceCards.length });
      return true;
    },
    /** 关面板并把玩家的选择回传宿主（result 为 null 表示只是收起，没有选择） */
  closeChoicePanel: function (result) {
      if (!this.choiceOpen) return false;
      this.choiceOpen = false;
      this._pausedForChoice = false;
      this.destroyLayer('choiceLayer');
      if (this.panelButtons) this.panelButtons.choice = [];
      this.choiceRects = [];
      this.choiceCards = [];   // 顺手清掉：否则 debug() 会读到上一块面板的卡片，排查时误导
      this.choiceData = null;
      this._resumeFromPanelPause();
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
      if (result) {
        this.emitRt('rt:choice', result);
        callBridge('choiceResult', result);
      }
      return true;
    },
  buildChoiceLayer: function (sizeW, sizeH) {
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) return null;
      var self = this;
      var data = this.choiceData || {};
      var cards = this.choiceCards || [];
      var actions = (data.actions || []).slice(0, 3);
      var mini = W < 700;
      var L = this.add.container(0, 0).setDepth(2450).setScrollFactor(0);
      this.choiceLayer = L;
      this.panelButtons.choice = [];
      this.choiceRects = [];

      this.addDim(L, W, H, 0.84);
      var pw = Math.min(W - 20, mini ? 660 : 780);
      var ph = Math.min(H - 16, mini ? 268 : 322);
      var px = Math.round(W / 2 - pw / 2), py = Math.round(H / 2 - ph / 2);
      this.addPanel(L, px, py, pw, ph, {});

      L.add(this.add.text(W / 2, py + (mini ? 14 : 20), data.title || '请选择', {
        fontSize: (mini ? 16 : 20) + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0.5, 0));
      if (data.desc) {
        L.add(this.add.text(W / 2, py + (mini ? 38 : 50), data.desc, {
          fontSize: (mini ? 11 : 13) + 'px', color: UI.sub, align: 'center',
          wordWrap: wrapCN(pw - 48)
        }).setOrigin(0.5, 0));
      }

      var n = Math.max(1, cards.length);
      var gap = mini ? 10 : 14;
      var padX = mini ? 16 : 26;
      var cardTop = py + (mini ? 76 : 96);
      var actH = actions.length ? (mini ? 34 : 40) : 0;
      var bottomPad = (mini ? 14 : 20);
      // 卡片区可用高度（动作按钮与内边距先扣掉）
      var areaH = py + ph - bottomPad - (actH ? actH + (mini ? 12 : 16) : 0) - cardTop;
      // 一行最多 5 张，超了就换行 —— 选英雄有 9 位，挤一行每张只有 68px，字全糊在一起
      var cols = Math.min(n, 5);
      var rows = Math.ceil(n / cols);
      var cardW = Math.min(mini ? 142 : 168,
        Math.floor((pw - padX * 2 - gap * (cols - 1)) / cols));
      var cardH = Math.max(52, Math.min(mini ? 126 : 150,
        Math.floor((areaH - gap * (rows - 1)) / rows)));
      // 每行各自居中：末行不满时（9 位英雄 = 5 + 4）左边对齐会显得缺一块
      var rowX0 = [];
      for (var ri = 0; ri < rows; ri++) {
        var inRow = Math.min(cols, n - ri * cols);
        var rowW = cardW * inRow + gap * (inRow - 1);
        rowX0.push(Math.round(W / 2 - rowW / 2));
      }

      cards.forEach(function (card, i) {
        var c = i % cols, r = Math.floor(i / cols);
        self.craftChoiceCard(L, card, rowX0[r] + c * (cardW + gap), cardTop + r * (cardH + gap), cardW, cardH, mini);
      });

      if (actions.length) {
        var bh = mini ? 34 : 40;
        var gapA = 12;
        var availA = pw - padX * 2;
        var perMax = Math.floor((availA - gapA * (actions.length - 1)) / actions.length);
        // 按**最长的那一条**文案给够宽度：中文按 1em、英文数字按 0.56em 估宽。
        // 原来这里写死上限 130/156，与文案长度无关 —— 于是"献祭 4 生命 · 解除一条诅咒"
        // 这类长按钮文字直接冲出底板（用户反馈）。
        // 上限是"每个按钮实际能分到的宽度"，实在放不下就交给 paintButton 的字号自适应兜底。
        var fsA = mini ? 13 : 15;
        var needA = 0;
        actions.forEach(function (a) {
          var t = String(a.label || a.id || '');
          var em = 0;
          for (var ci = 0; ci < t.length; ci++) em += (t.charCodeAt(ci) > 255 ? 1 : 0.56);
          needA = Math.max(needA, Math.ceil(em * fsA) + 28);
        });
        var bw = Math.max(mini ? 84 : 96, Math.min(needA, perMax, mini ? 210 : 280));
        var tW = bw * actions.length + gapA * (actions.length - 1);
        var bx = Math.round(W / 2 - tW / 2);
        var by = py + ph - bottomPad - bh / 2;
        actions.forEach(function (a, i) {
          self.uiButton(L, self.panelButtons.choice, 'act:' + a.id, a.label || a.id,
            bx + i * (bw + gapA), by, bw, bh, !!a.primary);
        });
      }
      return L;
    },
    /**
     * 一张可选卡（品质色条 / 名字 / 品质 / 说明）
     * 命中登记进 panelButtons.choice，与其它按钮共用同一套矩形命中。
     */
  craftChoiceCard: function (layer, card, x, y, w, h, mini) {
      var q = QUALITY_STYLE[card.quality] || QUALITY_STYLE.common;
      var off = !!card.disabled;
      this.addPanel(layer, x, y, w, h, {
        radius: UI.boxR, fill: UI.box, fillAlpha: off ? 0.5 : 0.9,
        line: q.tint, lineAlpha: off ? 0.18 : 0.55
      });
      layer.add(this.add.rectangle(x + w / 2, y + 3, w - 10, 3, q.tint, off ? 0.3 : 0.9).setOrigin(0.5, 0));
      layer.add(this.add.text(x + w / 2, y + (mini ? 12 : 16), card.name || '—', {
        fontSize: (mini ? 13 : 15) + 'px', color: off ? UI.muted : q.color, fontStyle: 'bold'
      }).setOrigin(0.5, 0));
      layer.add(this.add.text(x + w / 2, y + (mini ? 30 : 37), card.tag || q.name, {
        fontSize: (mini ? 10 : 11) + 'px', color: UI.muted
      }).setOrigin(0.5, 0));
      layer.add(this.add.text(x + w / 2, y + (mini ? 46 : 56), card.desc || '', {
        fontSize: (mini ? 10 : 12) + 'px', color: UI.sub, align: 'center',
        wordWrap: wrapCN(w - 16), lineSpacing: 2
      }).setOrigin(0.5, 0));

      var btn = {
        action: 'card', id: card.id, label: card.name, card: card, disabled: off,
        x: x, y: y + h / 2, w: w, h: h, pad: 0, shape: 'card', variant: 'plain', state: 'normal'
      };
      this.choiceRects.push(btn);
      if (!off) this.panelButtons.choice.push(btn);
      return btn;
    },
    /** 决策面板的点击结果：卡片 → { action:'card', id, card }；按钮 → { action:'act:<id>' } */
  onChoiceAction: function (btn) {
      if (!btn) return;
      var action = btn.action || '';
      var isCard = (action === 'card');
      var result = {
        kind: this.choiceKind,
        action: isCard ? 'card' : action,
        id: isCard ? btn.id : (action.indexOf('act:') === 0 ? action.slice(4) : action),
        card: btn.card || null,
        index: isCard ? (this.choiceCards || []).indexOf(btn.card) : -1
      };
      this.closeChoicePanel(result);
    },
    // ---------- 地图界面（房间网格 / 悬停信息 / 点击进入）----------
  openMap: function () {
      if (this.mapOpen || !this.floorMap) return;
      this.mapOpen = true;
      this.attacking = false;
      this.isCharging = false;
      this.dodging = false;
      this.dodgeReadyAt = 0;
      if (this.chargeRing) this.chargeRing.setVisible(false);
      this.hero.setVelocity(0, 0);
      if (this.touchInput) { this.touchInput.left = false; this.touchInput.right = false; this.touchInput.downHeld = false; this.touchInput.jumpHeld = false; this.touchInput.joyJumpHeld = false; }
      if (this.touchUI) this.touchUI.setVisible(false);
      try { this.physics.world.pause(); } catch (e) { /* 忽略 */ }
      this.buildMapLayer();
      if (this.mapLayer) {
        this.mapLayer.setAlpha(0);
        this.tweens.add({ targets: this.mapLayer, alpha: 1, duration: 200 });
      }
      sfx('click');
    },
  closeMap: function () {
      this.mapOpen = false;
      this.destroyLayer('mapLayer');
      if (this.panelButtons) this.panelButtons.map = [];
      try { this.physics.world.resume(); } catch (e) { /* 忽略 */ }
      if (this.touchUI) this.touchUI.setVisible(this._lastInputWasTouch === true);
      // 关上地图后：房间已清空就要能再次进入传送门，否则玩家会被困在房间里
      this.checkFloorClear(true);
      this._portalGraceUntil = this.time.now + 500;   // 站在门口时不要立刻又弹开地图
      this.syncUiBarVisibility();
    },
    /** 地图界面的按钮（目前只有一颗「返回房间」） */
  onMapAction: function (action) {
      if (action === 'close') { sfx('click'); this.closeMap(); }
    },
  buildMapLayer: function (sizeW, sizeH) {
      var W = (sizeW && sizeW >= 40) ? sizeW : this.scale.width;
      var H = (sizeH && sizeH >= 40) ? sizeH : this.scale.height;
      if (W < 40 || H < 40) { fixCanvasSize(); return null; }
      var map = this.floorMap;
      var self = this;

      this.mapLayer = this.add.container(0, 0).setDepth(2000).setScrollFactor(0);
      if (!this.panelButtons) this.panelButtons = { confirm: [], shop: [], death: [], map: [], choice: [], pause: [] };
      this.panelButtons.map = [];

      var dim = this.add.rectangle(W / 2, H / 2, W, H, UI.dim, UI.dimAlpha);
      var mini = W < 620;
      var title = this.add.text(W / 2, mini ? 34 : 48, '第 ' + map.floor + ' 层 · 深渊地图', {
        fontSize: (mini ? 19 : 26) + 'px', color: UI.title, fontStyle: 'bold', letterSpacing: 2
      }).setOrigin(0.5);
      var status = this.add.text(W / 2, mini ? 58 : 78,
        '生命 ' + Math.max(0, Math.round(this.hero.hp)) + '/' + this.hero.maxHp +
        '　金币 ' + this.points + '　药水 ×' + this.hero.potions, {
        fontSize: (mini ? 11 : 14) + 'px', color: UI.good
      }).setOrigin(0.5);
      this.mapLayer.add([dim, title, status]);

      // 网格坐标：列 → x，行 → y（小屏自动收紧间距并缩小方块）
      this._mapCompact = W < 620;
      var compact = this._mapCompact;
      // ⚠️ 列间距与方块尺寸必须按**实际用到的列数**算，不能写死 MAP_COLS
      // ------------------------------------------------------------
      // MAP_COLS=4 是引擎"自造地图"时代的固定列数；而经典模式是用 `cols` 形式把
      // 内核的房间序列**整份下发**的 —— 第 1 层 4 间、第 2 层 5 间、第 3 层起 6 间
      //（自定义难度「每层房间数」还能到 12）。
      // 写死 4 的话 colGap 只按 3 段来分，从**第 2 层**开始节点就一路排到屏幕外：
      // 玩家既看不到也点不到 → 进不了下一间房 → 整局卡死。
      // 这正是用户反馈的"小地图有问题"。
      var maxCol = 0;
      map.nodes.forEach(function (n) { if (n.col > maxCol) maxCol = n.col; });
      var cols = Math.max(1, maxCol + 1);
      var padX = compact ? 28 : Math.min(W * 0.42, Math.max(56, W * 0.08));
      var colGap = cols > 1 ? (W - padX * 2) / (cols - 1) : 0;
      // 方块尺寸随列数自适应：列多时缩小，保证相邻节点间留得下间隙、且末端不出画
      var nodeSize = Math.round(Math.max(28, Math.min(compact ? 44 : 56, colGap * 0.62)));
      this._mapNodeSize = nodeSize;
      var rowGap = compact ? Math.min(96, H * 0.16) : Math.min(120, H * 0.18);
      var gridTop = H * 0.52 - rowGap;
      var pos = {};
      map.nodes.forEach(function (n) {
        pos[n.id] = { x: padX + n.col * colGap, y: gridTop + n.row * rowGap };
      });

      // 连线（当前房间的出路高亮）
      var g = this.add.graphics();
      map.nodes.forEach(function (n) {
        var active = map.current && n.id === map.current.id;
        n.links.forEach(function (tid) {
          var t = map.nodes[tid];
          if (!t) return;
          g.lineStyle(active ? 4 : 2, active ? 0x73f0b4 : 0x3a3a4a, active ? 0.95 : 0.55);
          g.beginPath();
          g.moveTo(pos[n.id].x, pos[n.id].y);
          g.lineTo(pos[t.id].x, pos[t.id].y);
          g.strokePath();
        });
      });
      this.mapLayer.add(g);

      // 房间节点
      map.nodes.forEach(function (n) {
        self.buildRoomNode(n, pos[n.id].x, pos[n.id].y,
          !!(map.current && n.id === map.current.id),
          !!(map.current && map.current.links.indexOf(n.id) >= 0));
      });

      // 悬停信息 + 图例（小屏只留色块，避免文字重叠）
      this.mapDefaultInfo = mini ? '点击发光房间继续深入' : '点击发光的房间继续深入　·　绿色勾选表示已通过';
      // 手机横屏（宽而不高，800×360）时地图格子从 y≈100 一直排到 y≈275，底部提示原来在 272：
      // 上面撞第一行格子的图标，下面撞最后一行的房间名。唯一空着的地方是图例下面那条 ——
      // 所以矮屏时把提示压到最底部，而不是硬塞在两行格子中间。
      var tight = H < 520;
      this.mapInfo = this.add.text(W / 2, tight ? H - 22 : (mini ? H - 74 : H - 88), this.mapDefaultInfo, {
        fontSize: (mini ? 11 : 15) + 'px', color: '#c8cede'
      }).setOrigin(0.5);

      // 图例：把并入经典模式时新增的三种房间（商店 / 休整 / 事件）也补上 ——
      // 它们在地图上会出现，却不在图例里，玩家只能靠图标猜。
      var legendKeys = ['start', 'enemy', 'elite', 'mirror', 'boss', 'treasure', 'shrine', 'shop', 'rest', 'event'];
      var step = Math.min(mini ? 42 : 122, (W - 60) / legendKeys.length);
      var lx = W / 2 - step * (legendKeys.length - 1) / 2;
      var legend = [this.mapInfo];
      legendKeys.forEach(function (k, i) {
        var d = ROOM_TYPES[k];
        var x = lx + i * step;
        if (mini) {
          legend.push(self.add.rectangle(x, H - 40, 12, 12, d.fill, 1).setStrokeStyle(2, d.line, 1));
        } else {
          legend.push(self.add.rectangle(x - 26, H - 52, 12, 12, d.fill, 1).setStrokeStyle(2, d.line, 1));
          legend.push(self.add.text(x - 16, H - 52, d.name.replace('房间', ''), {
            fontSize: '11px', color: '#a8b0c0'
          }).setOrigin(0, 0.5));
        }
      });
      this.mapLayer.add(legend);

      // 右上角「返回房间」
      // ------------------------------------------------------------
      // 常驻功能按钮行（uiBar）现在只要面板一打开就整行收起，地图也不例外 ——
      // 而地图原来没有任何自己的退出口，玩家不点房间就走不了。补这一颗，
      // 不想深入时可以先退出去买点东西 / 看状态，再回来走传送门。
      var backW = mini ? 80 : 100, backH = mini ? 26 : 30;
      // uiButton 的 x 是**左边缘**，不是中心 —— 这里原来写的是 W - 12 - backW / 2
      // （中心坐标），按钮整个右移了半个宽度，在 800 宽的手机横屏上会溢出画布 13px。
      this.uiButton(this.mapLayer, this.panelButtons.map, 'close', '返回房间',
        W - 12 - backW, mini ? 34 : 48, backW, backH, false);

      return this.mapLayer;
    },
  buildRoomNode: function (n, px, py, isCurrent, selectable) {
      var def = ROOM_TYPES[n.type] || ROOM_TYPES.enemy;
      var self = this;
      // 方块尺寸由 buildMapLayer 按**实际列数**算好（见那里的说明）；
      // 图标与字号跟着方块等比缩放，列多时不会挤成一团。
      var compact = !!this._mapCompact;
      var size = this._mapNodeSize || (compact ? 44 : 56);
      var iconFont = Math.max(11, Math.round(size * 0.36));
      var nameFont = Math.max(8, Math.round(size * 0.19));

      var box = this.add.rectangle(px, py, size, size, def.fill, selectable ? 1 : (n.visited ? 0.8 : 0.5));
      box.setStrokeStyle(isCurrent ? 3 : 2, isCurrent ? 0xffffff : def.line, isCurrent ? 1 : (selectable ? 1 : 0.45));
      // 无滚动因子：地图随屏幕固定；也是点击命中判定所必需的
      box.setScrollFactor(0);
      var icon = this.add.text(px, py - size * 0.16, def.icon, { fontSize: iconFont + 'px', color: '#ffffff' }).setOrigin(0.5);
      var name = this.add.text(px, py + size * 0.3, def.name.replace('房间', ''), {
        fontSize: nameFont + 'px', color: '#e8ecf6'
      }).setOrigin(0.5);
      this.mapLayer.add([box, icon, name]);

      if (n.cleared) {
        var mark = this.add.text(px + size / 2 - 9, py - size / 2 + 9, '✓', {
          fontSize: '14px', color: '#73f0b4', fontStyle: 'bold'
        }).setOrigin(0.5);
        this.mapLayer.add(mark);
      }

      if (isCurrent) {
        var glow = this.add.rectangle(px, py, size + 16, size + 16).setStrokeStyle(2, 0xffd76a, 0.9);
        this.mapLayer.add(glow);
        this.tweens.add({ targets: glow, alpha: { from: 0.95, to: 0.3 }, duration: 900, yoyo: true, repeat: -1 });
      }

      if (selectable) {
        box.setInteractive({ useHandCursor: true });
        this.tweens.add({ targets: [box, icon], scaleX: 1.09, scaleY: 1.09, duration: 660, yoyo: true, repeat: -1 });
        var info = def.name + '　' + def.desc;
        box.on('pointerover', function () {
          self.mapInfo.setText(info).setColor(def.center || '#ffffff');
        });
        box.on('pointerout', function () {
          self.mapInfo.setText(self.mapDefaultInfo).setColor('#c8cede');
        });
        box.on('pointerdown', function () { self.enterRoom(n); });
      }
      return box;
    },
  };

  // ── 对外只暴露这一个对象 ──
  P.画内面板 = {
    codexTerrainEntries: codexTerrainEntries,
    方法集: 方法集
  };
  for (var __k in P["画内面板"]) {
    if (Object.prototype.hasOwnProperty.call(P["画内面板"], __k)) P._符号表[__k] = P["画内面板"][__k];
  }
  P._模块.push("画内面板");
  P._接线.push(function (表) {
    BEHAVIOR_NAMES = 表.BEHAVIOR_NAMES;
    CHAIN = 表.CHAIN;
    CHARGE = 表.CHARGE;
    CORE = 表.CORE;
    CRYSTAL = 表.CRYSTAL;
    DIFF_CN = 表.DIFF_CN;
    ENEMY_TYPES = 表.ENEMY_TYPES;
    ENV = 表.ENV;
    FURY = 表.FURY;
    GRAVITY = 表.GRAVITY;
    GUARD = 表.GUARD;
    MECH_DIFF = 表.MECH_DIFF;
    PIT = 表.PIT;
    QUALITY_STYLE = 表.QUALITY_STYLE;
    RANGED_CHAIN = 表.RANGED_CHAIN;
    RHYTHM = 表.RHYTHM;
    ROOM_TYPES = 表.ROOM_TYPES;
    RT_CURSES = 表.RT_CURSES;
    SKELETON = 表.SKELETON;
    TOWER = 表.TOWER;
    TRAP = 表.TRAP;
    UI = 表.UI;
    WORLD_ENVS = 表.WORLD_ENVS;
    bgmForRoom = 表.bgmForRoom;
    callBridge = 表.callBridge;
    envByName = 表.envByName;
    envPlaceholderText = 表.envPlaceholderText;
    fixCanvasSize = 表.fixCanvasSize;
    fmtTime = 表.fmtTime;
    ri = 表.ri;
    setBgmScene = 表.setBgmScene;
    sfx = 表.sfx;
    state = 表.state;
    wrapCN = 表.wrapCN;
  });

})(window.深渊, window.深渊.表现2D);
