#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把直白翻译版网页打包成 zip，并核对包里的文件齐全。

用法: python pack.py --site course-translation [--zip 课程名.zip]

解压后是一个以 zip 名命名的文件夹，双击里面的 index.html 即可离线打开。
"""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
from pathlib import Path

STORED = {".jpg", ".jpeg", ".png", ".pdf", ".pptx", ".woff2", ".woff"}  # 本来就压缩过
JUNK = {".DS_Store", "Thumbs.db"}


def main() -> int:
    ap = argparse.ArgumentParser(description="打包直白翻译版网页")
    ap.add_argument("--site", default="course-translation")
    ap.add_argument("--zip", default="")
    args = ap.parse_args()
    site = Path(args.site).resolve()
    data = site / "assets" / "data.js"
    if not data.exists():
        print(f"{site} 里没有 assets/data.js，先运行 build.js")
        return 2
    course = json.loads(data.read_text(encoding="utf-8").removeprefix("window.COURSE=").rstrip().rstrip(";"))
    need = {"index.html", "assets/app.js", "assets/app.css", "assets/data.js", "assets/katex/katex.min.js", "assets/katex/katex.min.css"}
    need |= {p["img"] for p in course["pages"]} | {f["orig"] for f in course["files"] if f["orig"]}

    name = "".join("-" if c in '\\/:*?"<>|' else c for c in course["course"]).strip(" .") or "课程"
    dest = Path(args.zip).resolve() if args.zip else site.parent / f"{name}-课件对照.zip"
    if site in dest.parents:
        print("zip 不能放在网页文件夹里面")
        return 2
    root = dest.stem
    files = {p.relative_to(site).as_posix(): p for p in sorted(site.rglob("*")) if p.is_file() and p.name not in JUNK}
    missing = sorted(need - files.keys())
    if missing:
        print(f"网页缺 {len(missing)} 个文件，没有打包：" + "、".join(missing[:8]))
        return 1
    tmp = dest.with_name(dest.name + ".part")
    with zipfile.ZipFile(tmp, "w") as z:
        for rel, p in files.items():
            z.write(p, f"{root}/{rel}", zipfile.ZIP_STORED if p.suffix.lower() in STORED else zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(tmp) as z:
        bad = z.testzip()
        ok = bad is None and set(z.namelist()) == {f"{root}/{r}" for r in files}
    if not ok:
        tmp.unlink()
        print(f"打包后核对失败：{bad or '文件数不一致'}")
        return 1
    tmp.replace(dest)
    undone = sum(1 for p in course["pages"] if not p["done"])
    print(f"已打包并核对：{dest}（{len(files)} 个文件，{dest.stat().st_size / 1e6:.0f} MB，{len(course['pages'])} 页）")
    if undone:
        print(f"注意：还有 {undone} 页没写")
    return 0


if __name__ == "__main__":
    sys.exit(main())
