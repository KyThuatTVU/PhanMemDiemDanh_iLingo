"""
Tối ưu ảnh thương hiệu trong src/frontend/images/ (logo.webp, nen.png)
và đóng gói thành biến CSS trong src/frontend/styles/BrandAssets.html
để Google Apps Script Web App tải siêu nhanh mà không cần máy chủ ảnh ngoài.
"""
import base64
import io
import os
from PIL import Image

ROOT = os.getcwd()
IMG_DIR = os.path.join(ROOT, "src", "frontend", "images")
OUT_HTML = os.path.join(ROOT, "src", "frontend", "styles", "BrandAssets.html")


def encode_webp(src_path, max_size, quality=85):
    img = Image.open(src_path)
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA")
    img.thumbnail(max_size, Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=6)
    raw = buf.getvalue()
    b64 = base64.b64encode(raw).decode("ascii")
    return b64, len(raw), img.size


def main():
    logo_path = os.path.join(IMG_DIR, "logo.webp")
    bg_path = os.path.join(IMG_DIR, "nen.png")

    logo_b64, logo_bytes, logo_dim = encode_webp(logo_path, (192, 192), quality=88)
    bg_b64, bg_bytes, bg_dim = encode_webp(bg_path, (1600, 900), quality=82)

    html = (
        "<style>\n"
        "  /* Tự động sinh bởi scripts/sync_assets.py từ src/frontend/images/ */\n"
        "  :root {\n"
        f"    --brand-logo-url: url('data:image/webp;base64,{logo_b64}');\n"
        f"    --brand-bg-url: url('data:image/webp;base64,{bg_b64}');\n"
        "  }\n"
        "</style>\n"
    )

    with open(OUT_HTML, "w", encoding="utf-8") as f:
        f.write(html)

    print(f"Logo optimized: {logo_dim} -> {logo_bytes/1024:.1f} KB")
    print(f"Background optimized: {bg_dim} -> {bg_bytes/1024:.1f} KB")
    print(f"Written: {OUT_HTML} ({len(html)/1024:.1f} KB)")


if __name__ == "__main__":
    main()
