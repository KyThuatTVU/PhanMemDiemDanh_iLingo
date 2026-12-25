"""
Tối ưu ảnh logo thương hiệu trong src/frontend/images/logo.png
và đóng gói thành biến CSS trong src/frontend/styles/BrandAssets.html.
"""
import base64
import io
import os
from PIL import Image

ROOT = os.getcwd()
IMG_DIR = os.path.join(ROOT, "src", "frontend", "images")
OUT_HTML = os.path.join(ROOT, "src", "frontend", "styles", "BrandAssets.html")


def trim_transparent(img):
    rgba = img.convert("RGBA")
    bbox = rgba.getbbox()
    return rgba.crop(bbox) if bbox else rgba


def encode_webp(img, max_size, quality=90):
    copy = img.copy()
    copy.thumbnail(max_size, Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    copy.save(buf, format="WEBP", quality=quality, method=6)
    raw = buf.getvalue()
    return base64.b64encode(raw).decode("ascii"), len(raw), copy.size


def main():
    logo_path = os.path.join(IMG_DIR, "logo.png")
    img = trim_transparent(Image.open(logo_path))

    logo_b64, logo_bytes, logo_dim = encode_webp(img, (360, 120), quality=90)

    html = (
        "<style>\n"
        "  /* Tự động sinh bởi scripts/sync_assets.py từ src/frontend/images/logo.png */\n"
        "  :root {\n"
        f"    --brand-logo-url: url('data:image/webp;base64,{logo_b64}');\n"
        "  }\n"
        "</style>\n"
    )
    with open(OUT_HTML, "w", encoding="utf-8") as f:
        f.write(html)

    print(f"Web logo (WEBP): {logo_dim} -> {logo_bytes/1024:.1f} KB")


if __name__ == "__main__":
    main()
