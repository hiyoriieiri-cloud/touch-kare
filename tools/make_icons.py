"""ホーム画面用のアイコンを作る。

    .venv/bin/python touch-kare/tools/make_icons.py

videos/still.png があれば、その上のほう(顔のあたり)を正方形に切り抜いて使う。
なければ黄色の仮アイコンを作る。切り抜く位置は --top(上端)と --cx(中心の横位置)で変えられる(0〜1の割合)。
"""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG = (0xFF, 0xE8, 0x06)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=float, default=0.0, help="切り抜きの上端(画像の高さに対する割合)")
    ap.add_argument("--cx", type=float, default=0.6, help="切り抜きの中心の横位置(画像の幅に対する割合)")
    ap.add_argument("--size", type=float, default=0.6, help="切り抜く正方形の一辺(画像の幅に対する割合)")
    args = ap.parse_args()

    still = ROOT / "videos" / "still.png"
    if still.exists():
        im = Image.open(still).convert("RGB")
        w, h = im.size
        side = int(w * args.size)
        left = min(max(0, int(w * args.cx - side / 2)), w - side)
        top = int(h * args.top)
        base = im.crop((left, top, left + side, top + side))
    else:
        base = Image.new("RGB", (512, 512), BG)
        d = ImageDraw.Draw(base)
        d.ellipse((156, 156, 356, 356), outline=(34, 34, 34), width=16)
        print("still.png がないので仮アイコンを作りました")

    out = ROOT / "icons"
    out.mkdir(exist_ok=True)
    for s in (180, 512):
        base.resize((s, s), Image.LANCZOS).save(out / f"icon-{s}.png")
    print("作成:", out / "icon-180.png", out / "icon-512.png")


if __name__ == "__main__":
    main()
