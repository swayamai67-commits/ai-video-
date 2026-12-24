"""50% overlay of the render on a reference image.
usage: python3 scripts/overlay.py [photo.jpg]   (default: the style reference)"""
import sys
from pathlib import Path
from PIL import Image
root = Path(__file__).resolve().parent.parent
ref = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'reference/style-reference.jpg'
r = Image.open(root / 'out/day.png').convert('RGB').resize((1080, 1920), Image.LANCZOS)
p = Image.open(ref).convert('RGB').resize((1080, 1920), Image.LANCZOS)
Image.blend(p, r, 0.5).save(root / 'out/overlay-50.jpg', quality=92)
