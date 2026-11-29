# -*- coding: utf-8 -*-
"""
3.1.1 素材静态自检（一次性工具，不是产品的一部分）

不依赖浏览器：把"尺寸 / 同源 / 确定性 / 清单完整性"这四件可以在文本层面证明的
事情全部静态验证一遍。浏览器（四套测试台 + 截图）不稳定的日子里，这个脚本至少
能保证"不会因为尺寸或两边不同源而红"。

跑法：python 其他/工具/_311自检.py
"""
import io
import os
import re
import sys

# Windows 控制台默认 GBK：本脚本会打印 ×/→ 等符号，统一改成 UTF-8（失败就退化成 replace）
try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# 3.1.2 起 战斗2D.js 拆成 17 块：纹理与背景绘制都在 场景美术.js
ENGINE = os.path.join(ROOT, 'js', '表现2D', '场景美术.js')
PREVIEW = os.path.join(ROOT, '其他', '工具', '游戏素材预览.html')

# 尺寸表：尺寸就是碰撞 / 判定，任何一项变了都要在这里红
EXPECT = {
    'rt_ground': (64, 64), 'rt_platform': (64, 20),
    'rt_plat_thin': (64, 28), 'rt_plat_deck': (64, 64), 'rt_pillar': (8, 64),
    'rt_core_ok': (64, 64), 'rt_core_hurt': (64, 64), 'rt_core_crit': (64, 64),
    'rt_core_broken': (64, 64), 'rt_corebar': (64, 10),
    'rt_shield_calm': (192, 192), 'rt_shield_tight': (192, 192), 'rt_shield_hit': (192, 192),
    'rt_warn_ring': (192, 192), 'rt_warn_crack_l': (128, 256), 'rt_warn_crack_r': (128, 256),
    'rt_gap_l': (48, 112), 'rt_gap_r': (48, 112),
    'rt_abyss': (64, 160), 'rt_fog': (32, 32), 'rt_fog_band': (8, 256),
    'rt_pier': (16, 64), 'rt_land_crack': (48, 20),
    'rt_plank_ok': (56, 14), 'rt_plank_loose': (56, 14), 'rt_plank_falling': (56, 14),
    'rt_rockfall': (26, 26),
    'rt_slash': (60, 68), 'rt_spark': (8, 8), 'rt_spark_hit': (8, 8),
    'rt_portal': (56, 90), 'rt_proj': (18, 18),
}

# 预览页的键名 → 引擎的 TEX 键
PREVIEW_MAP = {
    'ground': 'rt_ground', 'platform': 'rt_platform', 'platThin': 'rt_plat_thin',
    'platDeck': 'rt_plat_deck', 'pillar': 'rt_pillar',
    'coreOk': 'rt_core_ok', 'coreHurt': 'rt_core_hurt', 'coreCrit': 'rt_core_crit',
    'coreBroken': 'rt_core_broken', 'coreBar': 'rt_corebar',
    'shield0': 'rt_shield_calm', 'shield1': 'rt_shield_tight', 'shield2': 'rt_shield_hit',
    'warnRing': 'rt_warn_ring', 'warnCrackL': 'rt_warn_crack_l', 'warnCrackR': 'rt_warn_crack_r',
    'gapL': 'rt_gap_l', 'gapR': 'rt_gap_r', 'abyss': 'rt_abyss', 'fog': 'rt_fog',
    'pier': 'rt_pier', 'landCrack': 'rt_land_crack',
    'plankOk': 'rt_plank_ok', 'plankLoose': 'rt_plank_loose', 'plankFalling': 'rt_plank_falling',
    'rockfall': 'rt_rockfall', 'slash': 'rt_slash', 'spark': 'rt_spark',
    'sparkHit': 'rt_spark_hit', 'portal': 'rt_portal', 'projectile': 'rt_proj',
}


def read(p):
    return io.open(p, encoding='utf-8').read()


def main():
    fails = []

    def ok(cond, msg, extra=''):
        extra = str(extra)
        extra = ''.join(ch if ord(ch) < 128 or ch in '×→·「」（）' else '?' for ch in extra)
        if cond:
            print('  [OK]   ' + msg + (('  ' + str(extra)) if extra else ''))
        else:
            print('  [FAIL] ' + msg + (('  -> ' + str(extra)) if extra else ''))
            fails.append(msg)

    eng = read(ENGINE)
    pv = read(PREVIEW)

    print('\n== 1. 世界与地形 / 特效：尺寸表 ==')
    # 引擎：canvasTex(scene, TEX.xxx, W, H, ...) 里的 W/H
    eng_sizes = {}
    for m in re.finditer(r'canvasTex\(scene,\s*TEX\.(\w+),\s*(\d+),\s*(\d+)', eng):
        eng_sizes['TEX.' + m.group(1)] = (int(m.group(2)), int(m.group(3)))
    tex_body = re.search(r'var TEX = \{(.*?)\n  \};', eng, re.S).group(1)
    keymap = dict(re.findall(r'(\w+):\s*[\'"](\w+)[\'"]', tex_body))
    bad = []
    for tk, (w, h) in EXPECT.items():
        # 找到对应的 TEX.xxx 名
        name = None
        for k, v in keymap.items():
            if v == tk:
                name = k
                break
        got = eng_sizes.get('TEX.' + name) if name else None
        if got != (w, h):
            bad.append('%s(%s) 期望 %d×%d 实际 %s' % (tk, name, w, h, got))
    # platform 是"碰撞占位"，引擎用 Phaser Graphics 生成（不走 canvasTex）
    if 'TEX.platform' in eng_sizes: pass
    else:
        m2 = re.search(r'g\.generateTexture\(TEX\.platform,\s*(\d+),\s*(\d+)\)', eng)
        if m2:
            eng_sizes['TEX.platform'] = (int(m2.group(1)), int(m2.group(2)))
    bad = [x for x in bad if 'rt_platform' not in x or eng_sizes.get('TEX.platform') != (64, 20)]
    ok(not bad, '引擎 %d 张纹理尺寸全部符合判定常量' % len(EXPECT), ' / '.join(bad))

    # 预览页：tex('key', W, H, ...)
    pv_sizes = {}
    for m in re.finditer(r"tex\('(\w+)',\s*(\d+),\s*(\d+)", pv):
        pv_sizes[m.group(1)] = (int(m.group(2)), int(m.group(3)))
    bad2 = []
    for name, engkey in PREVIEW_MAP.items():
        want = EXPECT.get(engkey)
        got = pv_sizes.get(name)
        if want and got != want:
            bad2.append('%s 期望 %s 实际 %s' % (name, want, got))
    ok(not bad2, '预览页 %d 张纹理尺寸与引擎一致' % len(PREVIEW_MAP), ' / '.join(bad2))

    print('\n== 2. 同源块（引擎 -> 预览页）==')
    import subprocess
    r = subprocess.run([sys.executable, os.path.join(ROOT, '其他', '工具', '_311同步素材.py'), '--check'],
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    ok(r.returncode == 0, '所有同源块逐字一致', (r.stdout or '').strip().replace('\n', ' | '))

    print('\n== 3. 确定性（不许 Math.random）==')
    i = eng.index('var W31 = (function () {')
    j = eng.index(')();', i)
    block = eng[i:j]
    ok('Math.random' not in block, 'W31 同源块里没有 Math.random')
    ok('new Date' not in block and 'Date.now' not in block, 'W31 同源块里没有时间相关调用')
    ti = eng.index('function bgTower(ctx, W, H) {')
    tj = eng.index('\n  }\n', ti)
    ok('Math.random' not in eng[ti:tj], 'bgTower 里没有 Math.random')

    print('\n== 4. W31 导出完整性 ==')
    need = ['ground', 'platThin', 'platDeck', 'pillar', 'coreOk', 'coreHurt', 'coreCrit',
            'coreBroken', 'coreBar', 'shieldCalm', 'shieldTight', 'shieldHit', 'warnRing',
            'warnCrackL', 'warnCrackR', 'gapL', 'gapR', 'abyss', 'fog', 'fogBand', 'pier',
            'landCrack', 'plankOk', 'plankLoose', 'plankFalling', 'rockfall',
            'slash', 'spark', 'sparkHit', 'portal', 'projectile',
            'decalRubble', 'decalMoss', 'decalPuddle', 'decalCrack', 'decalWeb', 'decalWax']
    ret = block[block.rindex('return {'):]
    miss = [k for k in need if not re.search(r'\b' + k + r':', ret)]
    ok(not miss, 'W31 导出了全部 %d 个绘制函数' % len(need), '缺 ' + ','.join(miss) if miss else '')

    print('\n== 5. 26 项清单 ==')
    n = len(re.findall(r"\['\w+', '[^']+', '[^']*'(?:, true)?\]", pv[
        pv.index('var WORLD_GROUPS = ['):pv.index('var secWorld = section(')]))
    ok(n == 26, '「世界与地形」清单 = 26 项', n)

    print('\n== 6. 背景分档 / 地平线 ==')
    tiers = ['1024, h: 576', '1280, h: 720', '1600, h: 900', '1920, h: 1080']
    ok(all(t in eng for t in tiers), 'bgSize 四档（1024/1280/1600/1920）都在')
    ok('bgSize(this)' in eng, 'applyRoomBackground 传的是场景（按视口分档）')
    ok('bgHorizon(realSize)' in eng, '地平线按真实纹理高度现算（不再写死 566）')
    ok('var dyD' in eng and 'ctx.scale(SX, SY)' in eng, 'bgDraw 外层有设计坐标 scale')
    ok('bgSize(this)' in eng and 'bgSz = bgSize()' in pv,
       '预览页的 bgSize 不传 scene（→1280×720），引擎传 this（按视口分档）')

    print('\n== 7. TEX 键 ↔ 使用 ==')
    keys = set(re.findall(r'(\w+):\s*[\'"]', tex_body))
    used = set(re.findall(r'TEX\.(\w+)', eng))
    ok(not (used - keys), 'TEX.* 用到的键都有定义', sorted(used - keys))

    print('\n结果：%s（失败 %d 项）' % ('全部通过' if not fails else '有失败', len(fails)))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
