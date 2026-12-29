# Makes sample pictures, a numbered zip, icons and pretend programs for the app test.
import sys, os, shutil, io, math, random, zipfile
from PIL import Image, ImageDraw, ImageFilter
d = sys.argv[1]
for p in ('src', 'programs', 'src/icons'): os.makedirs(f'{d}/{p}', exist_ok=True)
random.seed(4)
PAL = [((14,20,48),(82,140,255),(255,120,90)),((30,10,40),(255,90,160),(255,200,120)),((6,30,34),(60,220,180),(240,240,180)),((40,16,10),(255,130,60),(255,220,150)),((12,12,30),(150,120,255),(100,220,255)),((10,24,20),(120,200,90),(250,230,130))]
def scene(i, w=1200, h=900):
    sky, glow, sun = PAL[i % len(PAL)]
    im = Image.new('RGB', (w, h), sky)
    g = Image.new('L', (w, h), 0); ImageDraw.Draw(g).ellipse([-200, h*.35, w+200, h*1.5], fill=210)
    im.paste(Image.new('RGB', (w, h), glow), (0, 0), g.filter(ImageFilter.GaussianBlur(150)))
    x, y, r = random.randint(250, w-250), random.randint(200, 430), random.randint(60, 130)
    s = Image.new('L', (w, h), 0); ImageDraw.Draw(s).ellipse([x-r, y-r, x+r, y+r], fill=255)
    im.paste(Image.new('RGB', (w, h), sun), (0, 0), s.filter(ImageFilter.GaussianBlur(3)))
    dr = ImageDraw.Draw(im)
    for k in range(4):
        base, a, f = h*(.58+.11*k), 90-14*k, random.uniform(1.5, 4)
        ph = random.random()*6
        pts = [(q, base+a*math.sin(q/w*f*math.pi+ph)+a*.4*math.sin(q/w*f*7+ph)) for q in range(0, w+20, 20)]
        dr.polygon(pts+[(w, h), (0, h)], fill=tuple(int(c1*(1-t)+c2*t) for c1, c2 in zip(sky, glow) for t in [.42-.13*k]))
    return im
with zipfile.ZipFile(f'{d}/src/Mountain trip.zip', 'w') as z:
    order = list(range(1, 13)); random.shuffle(order)
    for n in order:
        b = io.BytesIO(); scene(n).save(b, 'JPEG', quality=88); z.writestr(f'Mountain trip/view_{n}.jpg', b.getvalue())
scene(3).save(f'{d}/src/broadsword concept.png'); scene(8).save(f'{d}/src/Harbor.jpg')
def ic(name, c1, c2, fn):
    im = Image.new('RGB', (256, 256), c1); g = Image.new('L', (256, 256), 0); ImageDraw.Draw(g).ellipse([80, -60, 330, 190], fill=255)
    im.paste(Image.new('RGB', (256, 256), c2), (0, 0), g.filter(ImageFilter.GaussianBlur(50))); fn(ImageDraw.Draw(im)); im.save(f'{d}/src/icons/{name}.png')
W = (255, 255, 255)
ic('Sketchpad', (120, 30, 90), (255, 120, 170), lambda q: q.line([(60,190),(100,90),(150,160),(196,66)], fill=W, width=20, joint='curve'))
ic('Studio', (14, 70, 90), (70, 230, 210), lambda q: [q.rounded_rectangle([58+i*38, 128-h, 78+i*38, 128+h], 10, fill=W) for i, h in enumerate((26, 62, 40, 74))])
ic('Voxel', (40, 90, 30), (190, 240, 90), lambda q: (q.polygon([(128,52),(198,92),(128,132),(58,92)], fill=W), q.polygon([(58,104),(122,142),(122,212),(58,172)], fill=(220,240,200)), q.polygon([(198,104),(134,142),(134,212),(198,172)], fill=(180,215,150))))
ic('Orbit', (30, 30, 110), (130, 120, 255), lambda q: (q.ellipse([50,50,206,206], outline=W, width=16), q.ellipse([104,104,152,152], fill=W)))
ic('Ember', (130, 40, 10), (255, 180, 60), lambda q: q.polygon([(128,46),(186,140),(162,206),(94,206),(70,140)], fill=W))
for n in ('Calculator', 'Notepad', 'Paint', 'Sword of Ages', 'Uninstall Junk'): open(f'{d}/programs/{n}.lnk', 'w').write('x')
for n in ('Sketchpad', 'Studio', 'Voxel', 'Orbit', 'Ember', 'Writer', 'Mixer', 'Terminal'):
    p = f'{d}/src/{n}.exe'
    if os.name == 'nt': shutil.copy(shutil.which('node') if n == 'Terminal' else r'C:\Windows\System32\whoami.exe', p)
    else: open(p, 'w').write(f'#!/bin/sh\necho "$0 $@" >> "{d}/launched"\n'); os.chmod(p, 0o755)
