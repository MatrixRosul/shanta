"""Turn friends' photos into game-style meme stickers.

Usage:  uv run --with pillow --with opencv-python-headless --with numpy \
            python scripts/make_memes.py ../assets/memes/memes.json ../assets/memes/out

memes.json (kept private, gitignored):
  [{"id": "poputav", "src": "src/xxx.jpg", "caption": "...", "cx": 0.78, "cy": 0.45, "size": 0.5}]
  cx, cy — face centre (0..1 of width/height), size — crop side as a fraction of the shorter side.

Style: cartoon smoothing + bold dusk outlines + palette grade (dusk shadows, amber mids,
cream highlights) + rounded "sticker" frame with a cream border. Captions are rendered by the
app (same ribbon as the sticker pack), so they stay editable.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageFilter, ImageOps

OUT = 384
DUSK = np.array([0x25, 0x26, 0x4A], np.float32)
AMBER = np.array([0xFF, 0xC4, 0x77], np.float32)
CREAM = np.array([0xFF, 0xFA, 0xF2], np.float32)


def crop(im: Image.Image, cx: float, cy: float, size: float) -> Image.Image:
    w, h = im.size
    side = int(min(w, h) * size)
    x0 = int(min(max(cx * w - side / 2, 0), w - side))
    y0 = int(min(max(cy * h - side / 2, 0), h - side))
    return im.crop((x0, y0, x0 + side, y0 + side)).resize((OUT, OUT), Image.LANCZOS)


def cartoonize(rgb: np.ndarray) -> np.ndarray:
    smooth = rgb
    for _ in range(4):
        smooth = cv2.bilateralFilter(smooth, 9, 60, 9)
    # posterize a little: k-means to 10 colours
    z = smooth.reshape(-1, 3).astype(np.float32)
    _, labels, centers = cv2.kmeans(z, 10, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 12, 1.0), 3, cv2.KMEANS_PP_CENTERS)
    poster = centers[labels.flatten()].reshape(rgb.shape)
    out = 0.55 * poster + 0.45 * smooth.astype(np.float32)

    # palette grade: map luminance to dusk -> amber -> cream and blend
    lum = (0.299 * out[..., 0] + 0.587 * out[..., 1] + 0.114 * out[..., 2])[..., None] / 255.0
    lo = DUSK + (AMBER - DUSK) * np.clip(lum / 0.6, 0, 1)
    grade = np.where(lum < 0.6, lo, AMBER + (CREAM - AMBER) * np.clip((lum - 0.6) / 0.4, 0, 1))
    out = 0.8 * out + 0.2 * grade
    # keep colours punchy (blood, drinks, felt…): boost saturation
    hsv = cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.35, 0, 255)
    out = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB).astype(np.float32)

    # keep small vivid details (blood, drinks, balls) that posterizing would wash out
    s_hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    vivid = np.clip((s_hsv[..., 1] - 120) / 50, 0, 1) * np.clip((s_hsv[..., 2] - 60) / 40, 0, 1)
    vivid = cv2.dilate(vivid, np.ones((3, 3), np.uint8))
    vivid = cv2.GaussianBlur(vivid, (5, 5), 0)[..., None]
    boosted = rgb.astype(np.float32)
    out = out * (1 - vivid) + boosted * vivid

    # bold outlines
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    gray = cv2.medianBlur(gray, 7)
    edges = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 9, 6)
    edges = cv2.erode(255 - edges, np.ones((2, 2), np.uint8))  # lines = 255
    alpha = (cv2.GaussianBlur(edges, (3, 3), 0).astype(np.float32) / 255.0)[..., None] * 0.85
    alpha = alpha * (1 - vivid)  # don't draw outlines over vivid details
    out = out * (1 - alpha) + DUSK * alpha
    return np.clip(out, 0, 255).astype(np.uint8)


def frame(img: Image.Image) -> Image.Image:
    """Rounded square with a thick cream border and a soft shadow (transparent background)."""
    pad, border, r = 18, 12, 64
    size = OUT + 2 * (pad + border)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    def rounded(box_size: int, radius: int) -> Image.Image:
        m = Image.new("L", (box_size * 4, box_size * 4), 0)
        from PIL import ImageDraw

        ImageDraw.Draw(m).rounded_rectangle((0, 0, box_size * 4 - 1, box_size * 4 - 1), radius * 4, fill=255)
        return m.resize((box_size, box_size), Image.LANCZOS)

    outer = OUT + 2 * border
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    shadow.paste((20, 20, 50, 110), (pad, pad + 6), rounded(outer, r + border))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(8)))
    canvas.paste((255, 250, 242, 255), (pad, pad), rounded(outer, r + border))
    canvas.paste(img.convert("RGBA"), (pad + border, pad + border), rounded(OUT, r))
    return canvas


def main(meta_path: str, out_dir: str) -> None:
    meta_file = Path(meta_path)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for m in json.loads(meta_file.read_text(encoding="utf-8")):
        im = ImageOps.exif_transpose(Image.open(meta_file.parent / m["src"])).convert("RGB")
        im = crop(im, m.get("cx", 0.5), m.get("cy", 0.45), m.get("size", 0.9))
        styled = Image.fromarray(cartoonize(np.array(im)))
        frame(styled).save(out / f"{m['id']}.webp", "WEBP", quality=88)
        print("ok", m["id"])


if __name__ == "__main__":
    main(*sys.argv[1:3])
