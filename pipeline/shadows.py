"""Soft wall-shadow silhouettes, one per garment and pose. usage: shadows.py <dir with draped npz>"""
import sys, numpy as np, os
from PIL import Image, ImageDraw, ImageFilter
D = sys.argv[1]; OUT = os.path.dirname(os.path.abspath(__file__))+'/../public/textures'; W, H = 256, 288
# picture covers x -0.55..0.55 m, height 0.25..-0.9875 m
for k in ('tee', 'tank', 'longsleeve', 'crewneck', 'hoodie', 'tote'):
    for pose in ('hanger', 'worn'):
        if k == 'tote' and pose == 'worn': continue
        d = np.load(f"{D}/{k}{'_body' if pose == 'worn' else ''}.npz"); v = d['v']; p = np.c_[(v[:, 0]+.55)/1.1*W, (.25-v[:, 2])/1.2375*H]*4
        im = Image.new('L', (W*4, H*4)); dr = ImageDraw.Draw(im)
        for t in d['t']: dr.polygon([tuple(p[i]) for i in t], fill=255)
        im = im.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3.2)); o = Image.new('RGBA', (W, H), (0, 0, 0, 0)); o.putalpha(im); o.save(f'{OUT}/shadow-{k}-{pose}.webp', quality=60, method=6)
