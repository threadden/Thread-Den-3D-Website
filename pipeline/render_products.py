"""usage: render_products.py [slug ...]  -> public/media/products/<slug>/<colour>-{front,back}.webp + detail.webp (transparent)"""
import sys, time; from studio import *
from PIL import Image, ImageFilter
def wall_shadow(f):
    im = Image.open(f).convert('RGBA'); a = im.split()[3]; w, h = im.size; bg = Image.new('L', (w, h), 0)
    from PIL import ImageChops
    for dx, dy, bl, k in ((.012, .012, .010, .30), (.045, .05, .045, .26)):
        sh = Image.new('L', (w, h), 0); sh.paste(a, (int(dx*w), int(dy*w))); sh = sh.filter(ImageFilter.GaussianBlur(bl*w)).point(lambda v: int(v*k)); bg = ImageChops.lighter(bg, sh) if False else ImageChops.add(bg, sh)
    m = np.ones((h, w)); e = int(w*.07); r = np.linspace(0, 1, e)
    m[:, :e] *= r; m[:, -e:] *= r[::-1]; m[:e] *= r[:, None]; m[-e:] *= r[::-1][:, None]
    if 'detail' in f: m[:] = 0
    s_ = Image.merge('RGBA', [Image.new('L', (w, h), v) for v in (26, 23, 19)]+[Image.fromarray((np.array(bg)*m).astype(np.uint8))]); Image.alpha_composite(s_, im).save(f, quality=84, method=6)
slugs = sys.argv[1:] or list(CAT); os.environ.setdefault('Q', '1')
for sl in slugs:
    p = CAT[sl]; PRI = os.environ.get('PRI')
    for ci, c in enumerate(p['colors']):
        if PRI == '1' and ci > 0: continue
        for side in ('front', 'back')+(('detail',) if ci == 0 else ()):
            out = f"{PUB}/media/products/{sl}/{'detail' if side == 'detail' else c['name'].lower()+'-'+side}.webp"
            if os.path.exists(out) and not os.environ.get('FORCE'): continue
            t = time.time(); sc = reset(); tote = p['kind'] == 'tote'; e = garment(sl, ci, 'worn', rot=(0, 0, math.pi if side == 'back' else 0))
            world((1, .97, .93), .62); z = -.07 if tote else -.34
            area((-1.7, -1.6, .9), (0, 0, z), 1.3, 66, (1, .955, .90)); area((1.9, -1.0, .1), (0, 0, z), 1.6, 20, (1, .98, .95)); area((.6, 1.5, 1.2), (0, 0, z), .8, 34)
            if side == 'detail': a = p['front'] or p['back']; bk = not p['front']; e.rotation_euler[2] = (math.pi if bk else 0)+.35; x = a['x'] if a else 0; y = (a['y'] if a else -.12)+.03; camera((x*.8-.12, -1.15, y+.12), (x*.8, 0, y), 78, 2.8, 1.07)
            else: camera((0, -3.6, z+.10), (0, 0, z), 150 if tote else (152 if p['kind'] in ('tee','tank') else 126))
            shoot(out, 720, 960, 16, True); wall_shadow(out); print(out.split('products/')[1], round(time.time()-t, 1), flush=True)
