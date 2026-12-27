"""生成「月费小账本」小程序头像（1024 / 512 / 144）。"""
from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"
S = 2  # 2× 超采样
W = 1024 * S


def px(v):
    return int(round(v * S))


def box(x0, y0, x1, y1):
    return (px(x0), px(y0), px(x1), px(y1))


def make_background():
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32) / W
    t = np.clip(0.58 * xx + 0.42 * yy, 0, 1)[..., None]
    c0 = np.array([84, 67, 229], dtype=np.float32)  # #5443E5
    c1 = np.array([147, 124, 255], dtype=np.float32)  # #937CFF
    arr = c0 * (1 - t) + c1 * t

    # 右上角柔光，让纯色背景有层次
    glow = np.exp(-(((xx - 0.78) ** 2 + (yy - 0.18) ** 2) / 0.16))
    arr = arr + (255 - arr) * 0.16 * glow[..., None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def rounded(draw, coords, radius, **kwargs):
    draw.rounded_rectangle(box(*coords), radius=px(radius), **kwargs)


base = make_background()

# 后层卡片：微微旋转的半透明卡片，暗示「多张订阅」
back = Image.new("RGBA", (W, W), (0, 0, 0, 0))
bd = ImageDraw.Draw(back)
rounded(bd, (256, 240, 786, 646), 92, fill=(255, 255, 255, 52))
back = back.rotate(-8, resample=Image.Resampling.BICUBIC, center=(px(512), px(512)))
base = Image.alpha_composite(base, back)

# 前层卡片投影
shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
sd = ImageDraw.Draw(shadow)
rounded(sd, (226, 300, 798, 716), 98, fill=(35, 24, 120, 92))
shadow = shadow.filter(ImageFilter.GaussianBlur(px(26)))
base = Image.alpha_composite(base, shadow)

# 前层白卡片
card = Image.new("RGBA", (W, W), (0, 0, 0, 0))
cd = ImageDraw.Draw(card)
rounded(cd, (228, 294, 796, 704), 98, fill=(255, 255, 255, 255))

# 卡片顶部：小圆点与装饰条
purple = (108, 92, 231, 255)
lavender = (174, 160, 255, 255)
pale = (222, 215, 255, 255)
cd.ellipse(box(300, 350, 330, 380), fill=(108, 92, 231, 255))
cd.ellipse(box(344, 350, 374, 380), fill=(168, 152, 255, 255))
rounded(cd, (608, 350, 724, 378), 14, fill=(238, 234, 255, 255))

# 左侧：循环/续费箭头
cx, cy, r = 378, 512, 68
cd.arc(box(cx - r, cy - r, cx + r, cy + r), start=42, end=300, fill=purple, width=px(25))
# 圆弧起点圆帽
a0 = math.radians(42)
sx, sy = cx + r * math.cos(a0), cy + r * math.sin(a0)
cd.ellipse(box(sx - 12.5, sy - 12.5, sx + 12.5, sy + 12.5), fill=purple)
# 顺时针箭头：尖端沿切线，底边沿法线展开
ae = math.radians(300)
ex, ey = cx + r * math.cos(ae), cy + r * math.sin(ae)
tx, ty = -math.sin(ae), math.cos(ae)
nx, ny = math.cos(ae), math.sin(ae)
tip = (ex + tx * 38, ey + ty * 38)
base_c = (ex - tx * 8, ey - ty * 8)
p1 = (base_c[0] + nx * 37, base_c[1] + ny * 37)
p2 = (base_c[0] - nx * 37, base_c[1] - ny * 37)
cd.polygon([(px(tip[0]), px(tip[1])), (px(p1[0]), px(p1[1])), (px(p2[0]), px(p2[1]))], fill=purple)

# 右侧：三行订阅清单
rounded(cd, (516, 450, 712, 486), 18, fill=(108, 92, 231, 255))
rounded(cd, (516, 520, 684, 556), 18, fill=(164, 149, 255, 255))
rounded(cd, (516, 590, 648, 626), 18, fill=(220, 213, 255, 255))

base = Image.alpha_composite(base, card).convert("RGB")

# 输出：主文件 1024，另有 512（展示）与 144（后台上传）
OUT.mkdir(parents=True, exist_ok=True)
sizes = {1024: "avatar-1024.png", 512: "avatar-512.png", 144: "avatar-144.png"}
for size, name in sizes.items():
    img = base.resize((size, size), Image.Resampling.LANCZOS)
    path = OUT / name
    img.save(path, "PNG", optimize=True)
    print(f"{path}  {size}x{size}  {path.stat().st_size} bytes")
