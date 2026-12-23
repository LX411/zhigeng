from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"
OUT.mkdir(exist_ok=True)
SCALE = 4
S = 512 * SCALE


def s(*values):
    return tuple(int(v * SCALE) for v in values)


img = Image.new("RGB", (S, S), "#e8623a")
draw = ImageDraw.Draw(img)

# warm paper disc + a soft offset highlight
draw.ellipse(s(44, 44, 468, 468), fill="#fff5df")
draw.ellipse(s(86, 76, 330, 320), fill="#ffe6c6")

# stylised robin: round body, wing, beak and eye
draw.ellipse(s(128, 158, 390, 430), fill="#e8623a")
draw.ellipse(s(172, 232, 348, 402), fill="#d4512e")
draw.pieslice(s(156, 188, 360, 392), 200, 330, fill="#f28a58")
draw.ellipse(s(300, 248, 411, 359), fill="#e8623a")
draw.ellipse(s(338, 280, 356, 298), fill="#1b2823")
draw.ellipse(s(344, 285, 349, 290), fill="#fff5df")
draw.polygon([s(400, 312), s(462, 332), s(400, 352)], fill="#ffc85a")
draw.arc(s(126, 190, 390, 434), 32, 148, fill="#fff5df", width=int(8 * SCALE))

# small dawn sparkle
draw.ellipse(s(372, 98, 394, 120), fill="#e8623a")
draw.ellipse(s(412, 144, 424, 156), fill="#e8623a")

for size in (192, 512):
    resized = img.resize((size, size), Image.Resampling.LANCZOS)
    resized.save(OUT / f"icon-{size}.png", optimize=True)
print("wrote", OUT / "icon-192.png", "and", OUT / "icon-512.png")
