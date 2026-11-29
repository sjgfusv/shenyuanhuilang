# -*- coding: utf-8 -*-
"""
3.1.1 素材同源同步（一次性工具，不是产品的一部分）

用途：把 `战斗2D.js` 里的**同源绘制块 / 背景块**原样切片写入
      `其他/游戏素材预览.html`。两边跑同一份代码，3.1 验证台 §8 的逐像素
      比对检验的才是"内容一致"，而不是"谁抄得像"。

同步哪些块（START 是起点文本，END 有三种收尾方式）：
  1. W31 同源块        —— 世界与地形 26 项 + 战斗特效 5 项（40+ 个绘制函数）
  2. BG 常量 + bgHorizon + bgSize —— 纹理分档与地平线定义（唯一来源）
  3. bgTower           —— 竖井（作者点名重画的那一族）
  4. bgDraw            —— 背景装配（设计坐标 1024×576 的外层 scale）
  5. bgFinish          —— 噪点（纹理像素空间）+ 暗角

用法：
    python 其他/工具/_311同步素材.py            # 引擎 → 预览页
    python 其他/工具/_311同步素材.py --check    # 只比对，不写（改完两边没同步会红）
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# 3.1.2 起 战斗2D.js 拆成 17 块：纹理与背景绘制都在 场景美术.js
ENGINE = os.path.join(ROOT, 'js', '表现2D', '场景美术.js')
PREVIEW = os.path.join(ROOT, '其他', '工具', '游戏素材预览.html')

# (名字, 起点文本, 收尾方式)  —— 收尾方式：('func', 函数名) 或 ('iife',) 或 ('call',)
REGIONS = [
    ('W31 同源块', 'var W31 = (function () {', ('iife',)),
    ('BG / bgHorizon / bgSize', 'var BG = {', ('func', 'bgSize')),
    ('bgTower', 'function bgTower(ctx, W, H) {', ('func', 'bgTower')),
    ('bgDraw', 'function bgDraw(type, mech) {', ('func', 'bgDraw')),
    ('bgFinish', 'function bgFinish(ctx, W, H) {', ('func', 'bgFinish')),
]


def read(p):
    return io.open(p, encoding='utf-8').read()


def write(p, s):
    io.open(p, 'w', encoding='utf-8', newline='\r\n').write(s)


def brace_match(src, i):
    """i 指向 '{'，返回配对 '}' 之后的下标"""
    depth = 0
    q = i
    while q < len(src):
        ch = src[q]
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return q + 1
        q += 1
    raise SystemExit('括号不配对')


def extract(src, start_text, end):
    i = src.index(start_text)
    if end[0] == 'iife':
        j = i
        depth = 0
        while j < len(src):
            if src[j] == '{':
                depth += 1
            elif src[j] == '}':
                depth -= 1
                if depth == 0:
                    k = src.index(')();', j) + len(')();')
                    return i, k, src[i:k]
            j += 1
        raise SystemExit('IIFE 没收尾')
    name = end[1]
    m = re.search(r'(?m)^\s*function ' + re.escape(name) + r'\s*\(', src)
    if not m:
        raise SystemExit('找不到函数 ' + name)
    j = src.index('{', m.end())
    k = brace_match(src, j)
    return i, k, src[i:k]


def main():
    check = '--check' in sys.argv
    eng = read(ENGINE)
    pv = read(PREVIEW)
    bad = 0
    for name, start, end in REGIONS:
        a, b, eng_block = extract(eng, start, end)
        c, d, pv_block = extract(pv, start, end)
        if eng_block == pv_block:
            print('[same] %-26s %5d lines' % (name, eng_block.count('\n') + 1))
            continue
        if check:
            bad += 1
            print('[DIFF] %-26s 引擎 %d 字节 / 预览页 %d 字节' %
                  (name, len(eng_block.encode('utf-8')), len(pv_block.encode('utf-8'))))
            continue
        pv = pv[:c] + eng_block + pv[d:]
        print('[sync] %-26s %5d lines' % (name, eng_block.count('\n') + 1))
    if not check and pv != read(PREVIEW):
        write(PREVIEW, pv)
        print('[OK] 已写回 其他/游戏素材预览.html')
    if check and bad:
        print('[FAIL] %d 个块不一致 —— 跑一次不带 --check 的同步' % bad)
        return 1
    if check:
        print('[OK] 全部一致')
    return 0


if __name__ == '__main__':
    sys.exit(main())
