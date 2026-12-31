"""Per-garment construction maps (R = shade, G = height) in the print atlas + tileable jersey normal map + hanger."""
import re, math, os, sys, json, struct, numpy as np, cairocffi as cairo
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); PUB = here+'/../public'
src = open(here+'/garment_sim.py').read(); src = src[src.index('def bez'):src.index('def mesh_panel')].replace('h=H', 'h=.004'); H = .004; exec(src)
fs = open(here+'/finish.py').read(); exec(re.search(r'ATLAS = .*', fs).group(0))
os.makedirs(PUB+'/textures', exist_ok=True)
def off(c, d):  # offset polyline to its left
    t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)+1e-9; return c+np.c_[-t[:, 1], t[:, 0]]*d
for kind, (X, Z1, Z0) in ATLAS.items():
    W = 3072; HH = int(round(W/2*(Z1-Z0)/(2*X)/4)*4); px = W/2/(2*X)
    layers = []
    for chan in ('shade', 'height'):
        sf = cairo.ImageSurface(cairo.FORMAT_RGB24, W, HH); c = cairo.Context(sf); base = 1. if chan == 'shade' else .5; c.set_source_rgb(base, base, base); c.paint()
        def stroke(p, w, v, dash=None, a=1):
            c.set_line_width(w); c.set_dash(dash or []); c.set_source_rgba(v, v, v, a); c.move_to(*p[0]); [c.line_to(*q) for q in p[1:]]; c.stroke()
        for back in (0, 1):
            for sg in (1, -1):
                c.save(); c.rectangle(back*W/2, 0, W/2, HH); c.clip()
                c.translate(W/4+back*W/2, Z1*px); c.scale(px*(-1 if back else 1)*sg, -px); c.set_line_cap(cairo.LINE_CAP_BUTT)
                def seam(p, dbl=True):
                    if chan == 'shade': stroke(p, .0016, .62)
                    else: stroke(p, .006, .75, a=.35); stroke(p, .0018, .05)
                def stitch(p):
                    if chan == 'shade': stroke(p, .0009, .72, [.0026, .0011])
                    else: stroke(p, .0022, .3, a=.6); stroke(p, .0009, .7, [.0026, .0011])
                def ribs(p, depth, sp=.0036):
                    p = resample(p, sp); q = off(p, depth)
                    for a, b in zip(p, q): stroke(np.array([a, b]), sp*.42, .80 if chan == 'shade' else .12)
                if kind == 'tote':
                    for z in (-.028,): stitch(line((0, z), (.19, z)))
                    for x in (.075, .105): stitch(line((x, 0), (x, -.045)))
                    stitch(line((.075, -.045), (.105, -.045))); stitch(line((.075, -.005), (.105, -.04))); c.restore(); continue
                s = S[kind]; f, b, wt, os_, ws, hem = curves(kind); neck = b if back else f; heavy = kind in ('crewneck', 'hoodie'); bw = .017 if kind == 'tank' else .022
                if kind != 'hoodie':
                    ribs(neck, -bw, .0030); e = off(neck, -bw); seam(e); stitch(off(e, -.004)); stitch(off(e, -.0075))
                else: seam(off(neck, -.003)); stitch(off(neck, -.009))
                hz = hem[0, 1]; hw = s['hem'][0]
                if heavy:
                    p = line((0, hz-.004), (hw+.01, hz-.002)); ribs(p, .062, .0042); q = line((0, hz+.060), (hw+.01, hz+.060)); seam(q); stitch(line((0, hz+.065), (hw+.01, hz+.065)))
                else:
                    for z in (.0185, .024): stitch(line((0, hz+z-.004), (hw+.01, hz+z)))
                if s['cuff'] is not None:
                    a, b_ = os_[0], os_[-1]; d = b_-a; ln = np.linalg.norm(d); d /= ln; n = np.array([d[1], -d[0]]); n *= -1 if n[0] > 0 else 1; a = a-d*.01; b2 = b_+d*.01; p = np.array([a, b2])
                    if heavy: p3 = np.array([b2, a]); ribs(p3 if (off(resample(p3), .01)-resample(p3))[0]@n > 0 else p, .058, .0040); q = p+n*.058; seam(q); stitch(p+n*.063)
                    elif kind == 'longsleeve': ribs(np.array([b2, a]) if (off(resample(np.array([b2, a])), .01)-resample(np.array([b2, a])))[0]@n > 0 else p, .05, .0034); seam(p+n*.05)
                    else: stitch(p+n*.021); stitch(p+n*.0265)
                    arm = s['arm']; sx = .262 if kind == 'tee' else .245; top = (sx, np.interp(sx, wt[:, 0], wt[:, 1])); arc = bez(top, (sx-.022, top[1]-.08), (sx-.012, arm[1]+.07), (arm[0]+.002, arm[1]-.012)); seam(arc); stitch(off(arc, -.005))
                else:
                    stitch(off(os_, -.012)); stitch(off(os_, -.017))
                c.restore()
        sf.flush(); layers.append(np.frombuffer(sf.get_data(), np.uint8).reshape(HH, sf.get_stride()//4, 4)[:, :W, 0].copy())
    Image.fromarray(np.dstack([layers[0], layers[1], np.full_like(layers[0], 128)])).save(f'{PUB}/textures/detail-{kind}.webp', quality=82, method=6); print(kind, W, HH)
# jersey knit: columns of V stitches
N = 256; k = 8; y, x = np.mgrid[0:N, 0:N]/N; u = x*k; v = y*k*1.33333*.75; u_ = u % 1; s = np.where(u_ < .5, u_*2, 2-u_*2)
h = np.abs(np.sin(np.pi*u_*2))**.8*.6+.4*(.5+.5*np.cos(2*np.pi*(v-.55*s*1.0))); h *= .55+.45*np.abs(np.sin(np.pi*u_*2))
gx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*9*.35; gy = (np.roll(h, -1, 0)-np.roll(h, 1, 0))*9*.35
n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True); Image.fromarray(((n*.5+.5)*255).astype(np.uint8)).save(PUB+'/textures/knit-normal.webp', lossless=True); Image.fromarray((h/h.max()*255).astype(np.uint8)).save('/tmp/knit-h.png')
# hanger
def tube(path, rx, ry, seg=16, up=(0, 1, 0)):
    path = np.array(path, float); vs, ns, t = [], [], []; up = np.array(up, float)
    for i, p in enumerate(path):
        tg = path[min(i+1, len(path)-1)]-path[max(i-1, 0)]; tg /= np.linalg.norm(tg); b = up; a = np.cross(tg, b); a /= np.linalg.norm(a)
        for s in range(seg): w = 2*math.pi*s/seg; vs.append(p+a*math.cos(w)*rx[i]+b*math.sin(w)*ry[i]); q = a*math.cos(w)/rx[i]+b*math.sin(w)/ry[i]; ns.append(q/np.linalg.norm(q))
    for i in range(len(path)-1):
        for s in range(seg): q = [i*seg+s, i*seg+(s+1) % seg, (i+1)*seg+(s+1) % seg, (i+1)*seg+s]; t += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    for e, i in ((0, 0), (1, len(path)-1)):
        c = len(vs); tg = path[0]-path[1] if not e else path[-1]-path[-2]; vs.append(path[i]+tg/np.linalg.norm(tg)*min(rx[i], ry[i])*.5); ns.append(tg/np.linalg.norm(tg))
        for s in range(seg): t.append((c, i*seg+(s+1) % seg, i*seg+s) if not e else (c, i*seg+s, i*seg+(s+1) % seg))
    uv = np.r_[np.c_[np.repeat(path[:, 0]*3, seg), np.tile(np.arange(seg)/seg, len(path))], [[0, 0], [0, 0]]]
    return np.array(vs), np.array(ns), uv, np.array(t)
x = np.linspace(-1, 1, 61); L = .225; z = -.004-.072*np.abs(x)**1.35+.012*np.exp(-(x/.07)**2)
wood = tube(np.c_[x*L, 0*x, z], .0072+.004*np.abs(x)+.006*np.exp(-(x/.08)**2), .0085+.013*np.abs(x)**1.5)
a = np.linspace(-.5*math.pi*.55, 1.12*math.pi, 40); r = .0225; cz = .118; hk = np.r_[np.c_[np.zeros(10), np.zeros(10), np.linspace(.008, .078, 10)], [[.008, 0, .090]], np.c_[r*np.cos(a), 0*a, cz+r*np.sin(a)]]
hook = tube(hk, np.full(len(hk), .0024), np.full(len(hk), .0024), 12)
J = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[0, 1])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[]); buf = b''
def acc(a, typ, ct, mm=0):
    global buf; b = a.tobytes(); b += b'\0'*(-len(b) % 4); J['bufferViews'].append(dict(buffer=0, byteOffset=len(buf), byteLength=len(b))); buf += b; q = dict(bufferView=len(J['bufferViews'])-1, componentType=ct, count=len(a), type=typ)
    if mm: q.update(min=a.min(0).tolist(), max=a.max(0).tolist())
    J['accessors'].append(q); return len(J['accessors'])-1
yup = lambda v: np.c_[v[:, 0], v[:, 2], -v[:, 1]].astype(np.float32)
for n, (v, nn, uv, t), m in (('wood', wood, dict(baseColorFactor=[.20, .105, .055, 1], roughnessFactor=.38, metallicFactor=0)), ('hook', hook, dict(baseColorFactor=[.46, .45, .43, 1], roughnessFactor=.26, metallicFactor=1))):
    fn = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); t = np.where(((fn*nn[t[:, 0]]).sum(1) < 0)[:, None], t[:, ::-1], t)
    J['materials'].append(dict(name=n, pbrMetallicRoughness=m, doubleSided=True)); J['meshes'].append(dict(name=n, primitives=[dict(attributes=dict(POSITION=acc(yup(v), 'VEC3', 5126, 1), NORMAL=acc(yup(nn), 'VEC3', 5126), TEXCOORD_0=acc(uv.astype(np.float32), 'VEC2', 5126)), indices=acc(t.astype(np.uint32).reshape(-1, 1), 'SCALAR', 5125), material=len(J['materials'])-1)])); J['nodes'].append(dict(name=n, mesh=len(J['meshes'])-1))
J['buffers'] = [dict(byteLength=len(buf))]; js = json.dumps(J).encode(); js += b' '*(-len(js) % 4)
open(sys.argv[1]+'/hanger.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 28+len(js)+len(buf))+struct.pack('<I4s', len(js), b'JSON')+js+struct.pack('<I4s', len(buf), b'BIN\0')+buf)
