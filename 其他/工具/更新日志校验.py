# -*- coding: utf-8 -*-
"""深渊回廊 · 更新日志校验（只读，不修改任何文件）

用法：
    python 其他/工具/更新日志校验.py
    （失败退出码 1；发布前跑一次，不过就不许打标签）

检查项：
  1. 文件存在，且能解析出至少一条版本
  2. 版本号严格**倒序**（最新在最上面）
  3. 每条版本至少有一条 `- 条目`
  4. **3.1.2 及之后的版本**必须写全三件事：条目 + `- 为什么：` + `- 回退：`
     （3.1.2 之前的条目是历史原文，不回补，因此不强制）
  5. 与游戏内解析器同一套语法：只认 `## 版本号 — 标题` 与 `- 条目`
"""
import io
import os
import re
import sys

# Windows 控制台默认 GBK，打印中文/符号前先切成 UTF-8
try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
LOG = os.path.join(ROOT, '其他', '更新日志.md')

# 三件事从哪个版本开始强制（含）
STRICT_FROM = (3, 1, 2)

版本行 = re.compile(r'^##\s+(.+?)\s*$')
条目行 = re.compile(r'^\s*[-*]\s+(.+?)\s*$')
版本号 = re.compile(r'^v?(\d+)\.(\d+)(?:\.(\d+))?')


def parse(text):
    versions = []
    cur = None
    for line in text.split('\n'):
        m = 版本行.match(line)
        if m:
            cur = {'标题': m.group(1), '条目': []}
            versions.append(cur)
            continue
        m2 = 条目行.match(line)
        if m2 and cur is not None:
            cur['条目'].append(m2.group(1))
    return versions


def ver_key(title):
    m = 版本号.match(title.strip())
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3) or 0))


def main():
    errors = []
    warns = []

    if not os.path.exists(LOG):
        print('[X] 找不到更新日志正本：' + LOG)
        return 1

    text = io.open(LOG, encoding='utf-8').read()
    versions = parse(text)

    if not versions:
        errors.append('一条版本都没解析出来（语法只认 `## 版本号 — 标题` 与 `- 条目`）')

    总条目 = 0
    上一个 = None
    for v in versions:
        标题 = v['标题']
        键 = ver_key(标题)
        总条目 += len(v['条目'])

        if 键 is None:
            errors.append('版本号解析不出来：' + 标题)
            continue

        if not v['条目']:
            errors.append('版本没有条目：' + 标题)

        if 上一个 is not None and 键 >= 上一个:
            errors.append('版本号没有严格倒序：%s 排在 %s 之后' % (标题, 上一个标题))
        上一个, 上一个标题 = 键, 标题

        if 键 >= STRICT_FROM:
            正文 = '\n'.join(v['条目'])
            if '为什么' not in 正文:
                errors.append('缺「为什么」：' + 标题)
            if '回退' not in 正文:
                errors.append('缺「回退」：' + 标题)

    # 摘要
    print('更新日志：%d 个版本 / %d 条条目' % (len(versions), 总条目))
    print('最新版本：' + (versions[0]['标题'] if versions else '(无)'))
    for w in warns:
        print('[!] ' + w)
    if errors:
        print('\n✗ 校验失败（%d 项）：' % len(errors))
        for e in errors:
            print('   · ' + e)
        return 1
    print('[OK] 校验通过')
    return 0


if __name__ == '__main__':
    sys.exit(main())
