"""Vector logo + original print artwork. Prints are single-ink masks (white on transparent) tinted per colourway."""
import numpy as np, math, random, sys, base64, os
from PIL import Image
import potrace
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); PUB = ROOT+'/public'
LOGO = sys.argv[1]
# ---------- logo
im = Image.open(LOGO).convert('L'); S = 3
def trace(box):
    c = im.crop(box); c = c.resize((c.width*S, c.height*S), Image.LANCZOS); a = np.array(c) < 128
    p = potrace.Bitmap(a).trace(turdsize=60, alphamax=1.05, opttolerance=.35); o = []
    f = lambda q: f'{q.x/S:.1f} {q.y/S:.1f}'
    for cu in p:
        o.append('M'+f(cu.start_point))
        for s in cu.segments: o.append(f'L{f(s.c)}L{f(s.end_point)}' if s.is_corner else f'C{f(s.c1)} {f(s.c2)} {f(s.end_point)}')
        o.append('Z')
    return ''.join(o), box[2]-box[0], box[3]-box[1]
mono = trace((310, 285, 962, 750)); word = trace((175, 785, 1095, 875))
open(ROOT+'/src/components/brand/paths.ts', 'w').write('// Traced from the supplied Thread Den logo by pipeline/artwork.py\n'+''.join(f'export const {n} = {{ w: {q[1]}, h: {q[2]}, d: "{q[0]}" }};\n' for n, q in (('MONOGRAM', mono), ('WORDMARK', word))))
M = f'<path fill-rule="evenodd" d="{mono[0]}"/>'
for n, fg, bg in (('icon', '#fff', '#000'),): open(ROOT+'/src/app/icon.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 652 652"><rect width="652" height="652" fill="{bg}"/><g transform="translate(65 140) scale(.8)" fill="{fg}">{M}</g></svg>')
font = base64.b64encode(open(ROOT+'/node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2', 'rb').read()).decode()
CSS = f"@font-face{{font-family:A;src:url(data:font/woff2;base64,{font});font-weight:100 900;font-stretch:62% 125%}}*{{margin:0;box-sizing:border-box}}body{{background:transparent;color:#fff;font-family:A}}"
# ---------- kolam: one unbroken line
ORDER = {}
def kolam(n, seed0):
    c = n//2; dots = {(i, j) for i in range(n) for j in range(n) if abs(i-c)+abs(j-c) <= c}
    side = [(1, 0), (0, 1), (-1, 0), (0, -1)]
    for seed in range(seed0, seed0+200000):
        r = random.Random(seed); P_ = r.uniform(.6, .95)
        def key(i, j, s):
            dx, dy = side[s]; mx, my = 2*(i-c)+dx, 2*(j-c)+dy; return min((mx, my), (-my, mx), (-mx, -my), (my, -mx))
        cache = {}
        def is_open(i, j, s):
            dx, dy = side[s]
            if (i+dx, j+dy) not in dots: return False
            k = key(i, j, s)
            if k not in cache: cache[k] = r.random() < P_
            return cache[k]
        par = {}
        def fd(x):
            while par.setdefault(x, x) != x: x = par[x]
            return x
        for (i, j) in dots:
            for s in range(4):
                a, b = (i, j, (s-1) % 4), (i, j, s)
                if is_open(i, j, s):
                    dx, dy = side[s]; o = (s+2) % 4
                    par[fd(a)] = fd((i+dx, j+dy, o)); par[fd(b)] = fd((i+dx, j+dy, (o-1) % 4))
                else: par[fd(a)] = fd(b)
        if any(not any(is_open(i, j, s) for s in range(4)) for i, j in dots): continue
        if len({fd((i, j, s)) for (i, j) in dots for s in range(4)}) == 1 and sum(cache.values()) < len(cache): break
    p = ''; R = .36; K = .30
    for (i, j) in dots:
        for s in range(4):
            q = []
            for ss, sgn in ((s, 1), ((s+1) % 4, -1)):
                dx, dy = side[ss]; tx, ty = -dy, dx
                if is_open(i, j, ss): P = (i+dx*.5, j+dy*.5); t = (tx*sgn-dx, ty*sgn-dy); k = K*.62
                else: P = (i+dx*R, j+dy*R); t = (tx*sgn, ty*sgn); k = K*.62
                q.append((P, (P[0]+t[0]*k, P[1]+t[1]*k)))
            (a, b), (d, e) = q; p += f'M{a[0]:.3f} {a[1]:.3f}C{b[0]:.3f} {b[1]:.3f} {e[0]:.3f} {e[1]:.3f} {d[0]:.3f} {d[1]:.3f}'
    # the same curve in drawing order, for the scroll-drawn version on the site
    seg = {}
    st = (min(dots), 0); cur = st; path = ''; cnt = 0
    while True:
        (i, j), k = cur; e = (k+1) % 4; pts = []
        for ss, sgn in ((k, 1), (e, -1)):
            dx, dy = side[ss]; tx, ty = -dy, dx
            if is_open(i, j, ss): P = (i+dx*.5, j+dy*.5); t = (tx*sgn-dx, ty*sgn-dy)
            else: P = (i+dx*R, j+dy*R); t = (tx*sgn, ty*sgn)
            pts.append((P, (P[0]+t[0]*K*.62, P[1]+t[1]*K*.62)))
        (a, b), (q, r_) = pts; path += (f'M{a[0]:.2f} {a[1]:.2f}' if not cnt else '')+f'C{b[0]:.2f} {b[1]:.2f} {r_[0]:.2f} {r_[1]:.2f} {q[0]:.2f} {q[1]:.2f}'; cnt += 1
        cur = ((i+side[e][0], j+side[e][1]), (e+2) % 4) if is_open(i, j, e) else ((i, j), e)
        if cur == st: break
    print('ordered segments', cnt, 'of', 4*len(dots)); ORDER[n] = (path, sorted(dots))
    d = ''.join(f'<circle cx="{i}" cy="{j}" r=".065"/>' for i, j in dots); print('kolam', n, 'seed', seed, 'dots', len(dots)); return p, d
def kol(n, seed, sw=.085):
    p, d = kolam(n, seed); return f'<svg viewBox="-.7 -.7 {n+.4} {n+.4}" width="100%" height="100%"><path d="{p}" fill="none" stroke="#fff" stroke-width="{sw}" stroke-linecap="round"/><g fill="#fff">{d}</g></svg>'
def noise(seed, n=6):
    r = np.random.default_rng(seed); f = [(r.normal(0, 1.9, 2), r.uniform(0, 6.28), r.uniform(.4, 1)) for _ in range(n)]
    return lambda x, y: sum(a*np.sin(k[0]*x*2.2+k[1]*y*2.2+p) for k, p, a in f)
def contours():
    import contourpy
    x = np.linspace(-1, 1, 260); X, Y = np.meshgrid(x, x); Z = noise(11, 5)(X, Y)*.8+1.6*np.exp(-((X-.15)**2+(Y+.1)**2)*4); g = contourpy.contour_generator(X, Y, Z); o = ''
    for lv in np.arange(-3, 4, .22):
        for l in g.lines(lv):
            if len(l) < 30: continue
            o += '<path d="M'+'L'.join(f'{a:.3f} {b:.3f}' for a, b in l[::2])+'"/>'
    return f'<svg viewBox="-1 -1 2 2" width="100%" height="100%"><g fill="none" stroke="#fff" stroke-width=".013" stroke-dasharray=".045 .02" stroke-linecap="round">{o}</g></svg>'
def monsoon():
    r = np.random.default_rng(5); o = ''; W = 1000; H = 1240
    f = noise(3, 5)
    for i in range(76):
        x = 10+i*13; y = 0
        while y < 900+90*math.sin(i*.12):
            ln = r.uniform(30, 190); v = f(x/500-1, y/500-1); w = 1.2+4.6/(1+math.exp(-1.5*v)); o += f'<rect x="{x-w/2:.1f}" y="{y:.0f}" width="{w:.1f}" height="{ln:.0f}" rx="{w/2:.1f}"/>'; y += ln+r.uniform(8, 60)
    e = ''
    for k in range(44):
        cx, cy = r.uniform(80, 920), 985+r.uniform(0, 210); s = .5+(cy-985)/210
        for q in range(1, r.integers(2, 5)): e += f'<ellipse cx="{cx:.0f}" cy="{cy:.0f}" rx="{q*26*s:.0f}" ry="{q*6.5*s:.1f}"/>'
    return f'<svg viewBox="0 0 {W} {H}" width="100%" height="100%"><g fill="#fff">{o}</g><g fill="none" stroke="#fff" stroke-width="3">{e}</g></svg>'
def tangle():
    t = np.linspace(0, 1, 5200); r = np.random.default_rng(8); x = y = 0
    for k in range(1, 15):
        a, b, p, q = r.normal(0, 1/k**.62, 2).tolist()+r.uniform(0, 6.28, 2).tolist(); x = x+a*np.sin(2*np.pi*k*t*1.6+p); y = y+b*np.sin(2*np.pi*k*t*1.6+q)
    rr = np.hypot(x, y)/np.percentile(np.hypot(x, y), 60); th = np.arctan2(y, x)+t*2*np.pi*9; rr = np.tanh(rr*.8); x = 500+rr*np.cos(th)*420; y = 440+rr*np.sin(th)*400; env = np.clip((1-t)/.16, 0, 1)**.7
    x = x*env+(500)*(1-env); y = y*env+(980)*(1-env)
    d = 'M'+'L'.join(f'{a:.1f} {b:.1f}' for a, b in zip(x, y))
    return f'''<svg viewBox="0 0 1000 1300" width="100%" height="100%"><path d="{d}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
    <path fill="#fff" fill-rule="evenodd" d="M500 940c14 0 19 14 19 40l-9 270-10 45-10-45-9-270c0-26 5-40 19-40zm0 16c-6 0-8 10-8 24v34c0 10 3 16 8 16s8-6 8-16v-34c0-14-2-24-8-24z"/></svg>'''
T = lambda s, w, sz, st, tr=0: f'<div style="font-weight:{w};font-size:{sz}px;font-stretch:{st}%;letter-spacing:{tr}em;line-height:.8;white-space:nowrap">{s}</div>'
def fit(lines, W=1000):  # each line stretched to the same measure
    return f'<div style="display:flex;flex-direction:column;gap:22px;width:{W}px">'+''.join(f'<svg width="{W}" height="{h}" style="overflow:visible"><text x="0" y="{h}" textLength="{W}" lengthAdjust="spacingAndGlyphs" font-family="A" fill="#fff" style="font-weight:{w};font-stretch:{s}%;font-size:{h/.688}px">{t}</text></svg>' for t, w, s, h in lines)+'</div>'
care = ''.join(f'<g transform="translate({i*150} 0)" fill="none" stroke="#000" stroke-width="7" stroke-linejoin="round">{g}</g>' for i, g in enumerate([
 '<path d="M0 20l14 74h84l14-74M4 40c14-12 26-12 38 0s26 12 38 0 20-8 28-4"/>', '<path d="M56 8l54 88H2z"/>', '<rect x="4" y="8" width="104" height="88"/><circle cx="56" cy="52" r="30"/>', '<path d="M8 88h98l-10-46H42C24 42 12 60 8 88zM40 42V22h50"/>', '<circle cx="56" cy="52" r="42"/><path d="M8 4l96 96M104 4L8 100"/>']))
label = f'''<div style="width:1000px;height:1300px;background:#fff;-webkit-mask-image:none;color:#000;padding:70px 72px;display:flex;flex-direction:column;justify-content:space-between">
<svg viewBox="0 0 652 465" width="330" fill="#000">{M}</svg>
<div style="font-size:74px;font-weight:600;font-stretch:110%;line-height:1.02;letter-spacing:-.02em">Wash with strangers.<br>Dry in good company.<br>Do not iron out<br>the interesting parts.<br>Repeat until it fits<br>your story.</div>
<svg viewBox="-4 0 730 106" width="740">{care}</svg></div>'''
stitchnum = ''
prints = {
 'kolam': (1400, 1400, kol(11, 40)), 'kolam-small': (700, 700, kol(5, 3, .1)), 'contour': (1400, 1400, contours()), 'monsoon': (1100, 1364, monsoon()), 'tangle': (1100, 1430, tangle()),
 'story': (1100, 1430, '<div style="padding:50px">'+fit([('WEAR', 900, 125, 210), ('YOUR', 800, 62, 420), ('STORY', 900, 125, 170), ('ONE THREAD AT A TIME', 600, 100, 52)])+'</div>'),
 'care': (1000, 1300, label), 'mark': (652, 465, f'<svg viewBox="0 0 652 465" width="652" fill="#fff">{M}</svg>'),
 'word': (1000, 200, '<div style="padding:30px 0">'+fit([('THREAD DEN', 700, 125, 110)])+'</div>'),
 'den': (1200, 760, '<div style="padding:50px 40px">'+fit([('DEN', 900, 125, 560)], 1120)+'</div>'),
}
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page()
    for k, (w, h, html) in prints.items():
        pg.set_viewport_size(dict(width=w, height=h)); pg.set_content(f'<style>{CSS}</style><body style="width:{w}px;height:{h}px">{html}'); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(150)
        pg.screenshot(path='/tmp/x.png', omit_background=True); a = np.array(Image.open('/tmp/x.png').convert('RGBA')).astype(float)
        al = a[..., 3]*(a[..., :3].mean(2)/255) if k in ('care',) else a[..., 3]
        if k in ('den', 'word', 'story'):  # screen-print wear
            r = np.random.default_rng(2); n = np.array(Image.fromarray((r.random((h//3+1, w//3+1))*255).astype(np.uint8)).resize((w, h), Image.BICUBIC)).astype(float)/255; al = al*np.where(n > .93, .25, 1)
        o = np.zeros((h, w, 4), np.uint8); o[..., :3] = 255; o[..., 3] = al; Image.fromarray(o).save(f'{PUB}/prints/{k}.png')
        if k in ('den',): pass
    # woven neck label
    pg.set_viewport_size(dict(width=560, height=340)); pg.set_content(f'<style>{CSS}</style><body style="background:#0a0a0a;width:560px;height:340px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px"><svg viewBox="0 0 652 465" width="230" fill="#efece4">{M}</svg><svg viewBox="0 0 920 90" width="300" fill="#efece4"><path fill-rule="evenodd" d="{word[0]}"/></svg>'); pg.screenshot(path=PUB+'/textures/label.png'); b.close()
open(ROOT+'/src/components/brand/kolam.ts', 'w').write(f'// One closed curve around 61 dots, in drawing order. Generated by pipeline/artwork.py\nexport const KOLAM = {{ size: 11, d: "{ORDER[11][0]}", dots: {[list(p) for p in ORDER[11][1]]} }};\n')
