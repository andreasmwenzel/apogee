"""Bake land coverage from the globe for headless flight. Run with Python 3 and Pillow."""
import base64
import json
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
atlas = Image.open(root / 'public/terra.png').convert('RGB')
width = 384
height = width // 2
land = [0] * (width * height)
weight = [0] * len(land)

# Neutral cloud and snowy pixels give little evidence either way. Weight
# saturated vegetation and deep blue sea more heavily than haze.
for y in range(atlas.height):
    for x in range(atlas.width):
        r, g, b = atlas.getpixel((x, y))
        i = x * width // atlas.width + width * (y * height // atlas.height)
        vote = max(g - b, r - b)
        confidence = min(50, abs(vote))
        weight[i] += confidence
        if vote > 0:
            land[i] += confidence

# Average over neighbouring cells to bridge clouds. Longitude wraps.
coverage = bytearray()
for y in range(height):
    for x in range(width):
        votes = total = 0
        for j in range(max(y - 1, 0), min(y + 2, height)):
            for dx in (-1, 0, 1):
                i = j * width + (x + dx) % width
                k = (2 if j == y else 1) * (2 if not dx else 1)
                votes += k * land[i]
                total += k * weight[i]
        coverage.append(round(255 * votes / max(1, total)))
rows = [base64.b64encode(coverage[i:i + width]).decode() for i in range(0, len(coverage), width)]
(root / 'src/world/terra-coast.json').write_text(json.dumps(rows, indent=2) + '\n')
