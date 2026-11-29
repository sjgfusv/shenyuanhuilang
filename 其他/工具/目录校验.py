# -*- coding: utf-8 -*-
"""深渊回廊 · 目录校验（只读，不改任何文件）

用法：
    python 其他/工具/目录校验.py
    （失败退出码 1；发布前跑一次）

检查的是规划 §3.1 的四条规则与 D6 的红线：
  1. 根目录**文件**数 ≤ 12（只数文件，不数目录）
  2. 根目录只允许出现"入口 / 图标 / 许可 / PWA 清单 / 配置 / 说明 / 忽略规则"
  3. `js/` `css/` `游戏素材/` `其他/` 下的规定子目录都在
  4. `其他/` 根层只剩"两不像"（更新日志正本、目录参考）
  5. 已经被搬走的旧路径不能再出现（主程序.js / 主界面.html / 根目录样式…）
"""
import io
import os
import sys

try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

# 根目录允许的文件（白名单，不是黑名单 —— 新增根目录文件必须先改这张表）
根目录允许 = {
    'index.html', 'favicon.ico', 'logo.png', 'LICENSE',
    'README.md', 'README.en.md', 'manifest.webmanifest',
    'jsconfig.json', '.gitignore',
}
根目录上限 = 12

必需目录 = [
    'js', 'js/内核', 'js/宿主', 'js/表现2D', 'js/表现3D', 'js/资源', 'js/启动',
    'css', '游戏素材', '游戏素材/模型', '游戏素材/贴图', '游戏素材/源文件', '游戏素材/音频',
    '其他/文档', '其他/工具', '其他/归档', '测试',
]
必需文件 = [
    'js/表现3D/README.md',
    '游戏素材/清单.json',
    '其他/更新日志.md',
    '其他/文档/垫片与墓碑表.md',
    '其他/工具/本地服务器.py',
    '其他/工具/更新日志校验.py',
]
旧路径不该存在 = [
    '主程序.js', '主界面.html', '主样式.css', '战斗2D.js', '经典2D.js',
    '角色形象.js', 'AbyssAudio.js', '试炼程序.js', 'DESIGN.md', 'PRODUCT.md',
]
其他根层允许 = {'更新日志.md', '临时_优化后的文件目录参考.md'}


def main():
    errors = []
    warns = []

    # ── 1/2 根目录 ──
    文件 = sorted(f for f in os.listdir(ROOT) if os.path.isfile(os.path.join(ROOT, f)))
    多出 = [f for f in 文件 if f not in 根目录允许]
    if len(文件) > 根目录上限:
        errors.append('根目录文件数 %d > %d：%s' % (len(文件), 根目录上限, '、'.join(文件)))
    if 多出:
        errors.append('根目录出现白名单之外的文件：' + '、'.join(多出))

    # ── 3 目录与关键文件 ──
    for d in 必需目录:
        if not os.path.isdir(os.path.join(ROOT, d)):
            errors.append('缺目录：' + d)
    for f in 必需文件:
        if not os.path.isfile(os.path.join(ROOT, f)):
            errors.append('缺文件：' + f)

    # ── 4 其他/ 根层 ──
    其他根 = set(os.listdir(os.path.join(ROOT, '其他')))
    散落 = {x for x in 其他根
            if os.path.isfile(os.path.join(ROOT, '其他', x)) and x not in 其他根层允许}
    if 散落:
        errors.append('其他/ 根层还有散落文件：' + '、'.join(sorted(散落)))
    缺子 = {'文档', '工具', '归档'} - 其他根
    if 缺子:
        errors.append('其他/ 缺子目录：' + '、'.join(sorted(缺子)))

    # ── 5 旧路径 ──
    for f in 旧路径不该存在:
        if os.path.exists(os.path.join(ROOT, f)):
            errors.append('旧路径还在：' + f)

    # ── 提示（不算失败）──
    js文件数 = sum(len(fs) for _, _, fs in os.walk(os.path.join(ROOT, 'js')))
    print('根目录文件：%d 个（上限 %d）' % (len(文件), 根目录上限))
    print('js/ 下脚本：%d 个' % js文件数)
    print('其他/ 根层：' + '、'.join(sorted(其他根)))
    for w in warns:
        print('[!] ' + w)
    if errors:
        print('\n[X] 校验失败（%d 项）：' % len(errors))
        for e in errors:
            print('   · ' + e)
        return 1
    print('[OK] 目录校验通过')
    return 0


if __name__ == '__main__':
    sys.exit(main())
