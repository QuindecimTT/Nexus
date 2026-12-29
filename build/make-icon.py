# Draws the app icon: a glowing core with two orbits and satellites.
import math, sys
from PIL import Image, ImageDraw, ImageFilter
S = 1024
def mask(draw_fn, s=S):
    m = Image.new('L', (s, s), 0); draw_fn(ImageDraw.Draw(m)); return m
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
bg = Image.new('RGBA', (S, S), (10, 13, 20, 255))
for (x, y, r, c, a) in [(300, 120, 420, (52, 140, 255), 190), (900, 960, 380, (255, 106, 77), 130)]:
    g = mask(lambda d: d.ellipse([x-r, y-r, x+r, y+r], fill=a)).filter(ImageFilter.GaussianBlur(150))
    bg.paste(Image.new('RGBA', (S, S), c + (255,)), (0, 0), g)
img.paste(bg, (0, 0), mask(lambda d: d.rounded_rectangle([32, 32, S-32, S-32], 230, fill=255)))
def orbit(angle):
    layer = Image.new('L', (S, S), 0)
    ImageDraw.Draw(layer).ellipse([152, 352, 872, 672], outline=255, width=26)
    return layer.rotate(angle, resample=Image.BICUBIC)
for a in (32, -32):
    img.paste(Image.new('RGBA', (S, S), (214, 228, 250, 255)), (0, 0), orbit(a).point(lambda v: v * 0.62))
glow = mask(lambda d: d.ellipse([362, 362, 662, 662], fill=230)).filter(ImageFilter.GaussianBlur(56))
img.paste(Image.new('RGBA', (S, S), (92, 200, 255, 255)), (0, 0), glow)
d = ImageDraw.Draw(img)
d.ellipse([396, 396, 628, 628], fill=(124, 214, 255, 255))
for sx in (-1, 1):
    x, y = 512 + sx * 360 * math.cos(math.radians(32)), 512 - 360 * math.sin(math.radians(32))
    d.ellipse([x-54, y-54, x+54, y+54], fill=(255, 255, 255, 255))
img = img.resize((512, 512), Image.LANCZOS)
img.save('public/icon.png'); img.save('build/icon.png')
img.save('build/icon.ico', sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
