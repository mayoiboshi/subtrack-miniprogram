#!/usr/bin/env python3
"""下载官方品牌图标并压缩为 128×128、≤4 KB 的小程序资源。

来源：
- App Store 官方应用图标（通过 Apple iTunes Lookup API 获取 artworkUrl512）
- 品牌官方网站图标，以及 Wikimedia Commons 托管的官方标志

依赖：Python 3 + Pillow（本机用 /usr/bin/python3 运行）。
用法：/usr/bin/python3 scripts/fetch_brand_icons.py
"""
from __future__ import annotations

import io
import json
import os
import urllib.parse
import urllib.request

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "brands")
SOURCE_MANIFEST = os.path.join(ROOT, "BRAND_SOURCES.md")
UA = {"User-Agent": "Mozilla/5.0"}

# 选定的是各品牌方在对应区 App Store 上架的官方应用，不使用同名第三方应用。
APP_STORE_APPS = {
    "openai": (6448311069, "us"),
    "claude": (6473753684, "us"),
    "gemini": (6477489729, "us"),
    "perplexity": (1668000334, "us"),
    "kimi": (6474233312, "cn"),
    "doubao": (6459478672, "cn"),
    "deepseek": (6737597349, "cn"),
    "tencent-video": (458318329, "cn"),
    "iqiyi": (393765873, "cn"),
    "youku": (336141475, "cn"),
    "bilibili": (736536022, "cn"),
    "mango-tv": (629774477, "cn"),
    "netflix": (363590051, "us"),
    "youtube": (544007664, "us"),
    "disneyplus": (1446075923, "us"),
    "prime-video": (545519333, "us"),
    "qq-music": (414603431, "cn"),
    "netease-music": (590338362, "cn"),
    "apple-music": (1108187390, "us"),
    "spotify": (324684580, "us"),
    "kugou": (472208016, "cn"),
    "soundcloud": (336353151, "us"),
    "baidu-netdisk": (547166701, "us"),
    "aliyun-drive": (1494661473, "cn"),
    "quark": (6755949705, "cn"),
    "google-one": (1451784328, "us"),
    "onedrive": (477537958, "us"),
    "notion": (1232780281, "us"),
    "canva": (897446215, "us"),
    "figma": (1152747299, "us"),
    "github": (1477376905, "us"),
    "wps": (599852710, "cn"),
    "1password": (1511601750, "us"),
    "wechat-read": (952059546, "us"),
    "zhihu": (432274380, "us"),
    "dedao": (1016323413, "us"),
    "kindle": (302584613, "us"),
}

# 没有独立官方 App 图标或官网有 Cloudflare 拦截时，使用官方站点图标或官方标志文件。
OTHER_SOURCES = {
    "midjourney": {
        "url": "https://commons.wikimedia.org/wiki/Special:FilePath/Midjourney_Emblem_(in-colour).png",
        "page": "https://commons.wikimedia.org/wiki/File:Midjourney_Emblem_(in-colour).png",
        "label": "Midjourney Emblem（Wikimedia Commons 托管的官方标志）",
    },
    "microsoft365": {
        "url": "https://commons.wikimedia.org/wiki/Special:FilePath/Microsoft_365_(2022).svg?width=512",
        "page": "https://commons.wikimedia.org/wiki/File:Microsoft_365_(2022).svg",
        "label": "Microsoft 365 官方标志（Wikimedia Commons 矢量文件）",
    },
    "adobe": {
        "url": "https://www.adobe.com/favicon.ico",
        "page": "https://www.adobe.com/",
        "label": "Adobe 官网 favicon",
    },
    "icloud": {
        "url": "https://www.icloud.com/system/icloud.com/2646Build26/favicons/default-favicon-light-180x180.png",
        "page": "https://www.icloud.com/",
        "label": "iCloud 官网 apple-touch-icon",
    },
}


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def lookup_app(app_id: int, country: str) -> dict:
    url = "https://itunes.apple.com/lookup?" + urllib.parse.urlencode(
        {"id": app_id, "country": country}
    )
    data = json.loads(fetch(url).decode("utf-8"))
    results = data.get("results") or []
    if len(results) != 1:
        raise RuntimeError(f"App Store lookup 未找到唯一应用：{app_id} / {country}")
    return results[0]


def to_icon(raw: bytes) -> tuple[bytes, int]:
    """居中放到白底正方形，缩到 128×128，并按 64→24 色自适应压缩到 ≤4 KB。"""
    image = Image.open(io.BytesIO(raw)).convert("RGBA")
    white = Image.new("RGBA", image.size, "white")
    white.alpha_composite(image)
    image = white.convert("RGB")
    width, height = image.size
    side = max(width, height)
    square = Image.new("RGB", (side, side), "white")
    square.paste(image, ((side - width) // 2, (side - height) // 2))
    square = square.resize((128, 128), Image.Resampling.LANCZOS)
    for colors in (64, 48, 40, 32, 24):
        out = io.BytesIO()
        square.quantize(
            colors=colors,
            method=Image.Quantize.FASTOCTREE,
            dither=Image.Dither.NONE,
        ).save(out, "PNG", optimize=True)
        payload = out.getvalue()
        if len(payload) <= 4096:
            return payload, colors
    raise RuntimeError("图标压缩后仍超过 4 KB")


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    rows = []
    total = 0
    for brand_id, (app_id, country) in APP_STORE_APPS.items():
        app = lookup_app(app_id, country)
        raw = fetch(app["artworkUrl512"])
        payload, colors = to_icon(raw)
        with open(os.path.join(OUT, brand_id + ".png"), "wb") as handle:
            handle.write(payload)
        total += len(payload)
        rows.append(
            {
                "id": brand_id,
                "title": app["trackName"],
                "owner": app["sellerName"],
                "url": app["trackViewUrl"],
                "colors": colors,
                "bytes": len(payload),
                "note": f"App Store 官方图标（{country.upper()}，{app['bundleId']}）",
            }
        )
    for brand_id, source in OTHER_SOURCES.items():
        payload, colors = to_icon(fetch(source["url"]))
        with open(os.path.join(OUT, brand_id + ".png"), "wb") as handle:
            handle.write(payload)
        total += len(payload)
        rows.append(
            {
                "id": brand_id,
                "title": source["label"],
                "owner": "",
                "url": source["page"],
                "colors": colors,
                "bytes": len(payload),
                "note": "官网 / Wikimedia Commons 官方标志",
            }
        )
    order = [
        "openai", "claude", "gemini", "midjourney", "perplexity", "kimi", "doubao", "deepseek", "microsoft365",
        "tencent-video", "iqiyi", "youku", "bilibili", "mango-tv", "netflix", "youtube", "disneyplus", "prime-video",
        "qq-music", "netease-music", "apple-music", "spotify", "kugou", "soundcloud",
        "baidu-netdisk", "aliyun-drive", "quark", "icloud", "google-one", "onedrive",
        "notion", "adobe", "canva", "figma", "github", "wps", "1password",
        "wechat-read", "zhihu", "dedao", "kindle",
    ]
    by_id = {row["id"]: row for row in rows}
    lines = [
        "# 品牌图标来源",
        "",
        "本目录下的 41 张图标为各品牌官方应用图标或官方标志，由 `scripts/fetch_brand_icons.py` 下载后统一压缩为 128×128、64 色以内、单张不超过 4 KB 的 PNG。",
        "图标仅用于在用户手动记录订阅时帮助识别对应服务；各品牌标志与图标的商标权归各品牌方所有。",
        "",
        "| 目录 ID | 来源 / 应用名称 | 开发者或来源 | 原始链接 | 压缩后 |",
        "| --- | --- | --- | --- | --- |",
    ]
    for brand_id in order:
        row = by_id[brand_id]
        lines.append(
            f"| `{brand_id}.png` | {row['title']} | {row['owner'] or '—'} | {row['url']} | {row['colors']} 色 / {row['bytes']} B |"
        )
    lines += ["", f"合计：{len(order)} 张，{total} 字节。", ""]
    with open(SOURCE_MANIFEST, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines))
    print(f"downloaded {len(order)} official icons, {total} bytes -> {OUT}")


if __name__ == "__main__":
    main()
