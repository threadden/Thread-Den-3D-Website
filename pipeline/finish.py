"""Turns a draped .npz into a finished GLB: turned hems, pocket, drawcords, neck label, UVs, baked occlusion.
usage: python finish.py <in.npz> <kind> <out.glb>
UV0 = print atlas (front half | back half), UV1 = pattern metres, COLOR_0.r = ambient occlusion, .g = fold height (0 valley, .5 flat, 1 ridge)."""
import bpy, sys, json, struct, math, numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from scipy.interpolate import LinearNDInterpolator
src, kind, out = sys.argv[1:4]
d = np.load(src); V, T, P2, panel, tp = d['v'].astype(float), d['t'], d['p2'], d['panel'], d['tp']
ATLAS = dict(tee=(.47, .04, -.76), tank=(.47, .04, -.76), longsleeve=(.66, .04, -.78), crewneck=(.66, .04, -.78), hoodie=(.66, .04, -.78), tote=(.24, .04, -.46))
X, Z1, Z0 = ATLAS[kind]
def normals(V, T):
    fn = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); n = np.zeros_like(V)
    for k in range(3): np.add.at(n, T[:, k], fn)
    return n/(np.linalg.norm(n, axis=1, keepdims=True)+1e-12)
# Smoothing: seams first (they buckle in small scallops), then a light pass over everything
nb = [[] for _ in V]
E = np.unique(np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], axis=1), axis=0, return_counts=True); edges, cnt = E
bverts = np.zeros(len(V), bool); bverts[edges[cnt == 1].ravel()] = True
side = {}
for t, pn in zip(T, tp):
    for q in t: side.setdefault(q, set()).add(pn)
seam = np.array([len(side.get(i, ())) > 1 for i in range(len(V))])
if kind != 'tote':
    se = edges[seam[edges[:, 0]] & seam[edges[:, 1]]]
    def relax(mask_edges, movable, k, it):
        global V
        for _ in range(it):
            A = np.zeros_like(V); c = np.zeros(len(V))
            for a, b in ((mask_edges[:, 0], mask_edges[:, 1]), (mask_edges[:, 1], mask_edges[:, 0])): np.add.at(A, a, V[b]); np.add.at(c, a, 1)
            m = movable & (c > 1); V[m] += k*(A[m]/c[m, None]-V[m])
    shoulder = np.abs(P2[:, 0]) > .2
    relax(se, seam & shoulder & ~bverts, .5, 90)
    ring = np.zeros(len(V), bool)  # let the cloth next to the seam follow it
    ring[edges[seam[edges[:, 0]] | seam[edges[:, 1]]].ravel()] = True
    for _ in range(5): ring[edges[ring[edges[:, 0]] | ring[edges[:, 1]]].ravel()] = True
    relax(edges, ring & ~seam & ~bverts & shoulder, .5, 22)
for it, lam in enumerate((.5, -.52)*4+(.5,)):
    A = np.zeros_like(V); c = np.zeros(len(V))
    e = edges; bb = bverts[e[:, 0]] & bverts[e[:, 1]] & (cnt == 1)
    for a, b, m in ((e[:, 0], e[:, 1], bb | ~bverts[e[:, 0]]), (e[:, 1], e[:, 0], bb | ~bverts[e[:, 1]])):
        np.add.at(A, a[m], V[b[m]]); np.add.at(c, a[m], 1)
    c[c == 0] = 1; V = V+lam*(A/c[:, None]-V)*(c > 1)[:, None]
N = normals(V, T)
if kind != 'tote' and N[(panel == 0) & (np.abs(P2[:, 0]) < .1)][:, 1].mean() > 0: T = T[:, ::-1]; N = -N
if kind == 'tote' and N[panel == 0][:, 1].mean() > 0: T = T[:, ::-1]; N = -N
bvh = BVHTree.FromPolygons([Vector(v) for v in V], T.tolist())
rng = np.random.default_rng(1); D = rng.normal(size=(72, 3)); D /= np.linalg.norm(D, axis=1, keepdims=True)
def ao(P, Nn):
    r = np.zeros(len(P))
    for i, (p, n) in enumerate(zip(P, Nn)):
        o = Vector(p+n*.002); h = w = 0
        for q in D+n*1.02:
            q = q/np.linalg.norm(q); hit = bvh.ray_cast(o, Vector(q), .30)
            w += 1
            if hit[3] is not None: h += 1-(hit[3]/.30)**.6
        r[i] = 1-h/w
    return r
def uv_atlas(p2, back):
    u = (p2[:, 0]+X)/(2*X)*.5; ub = .5+(X-p2[:, 0])/(2*X)*.5
    return np.c_[np.where(back, ub, u), (Z1-p2[:, 1])/(Z1-Z0)]
prim = {}
def add(name, v, n, uv0, uv1, a, t):
    q = prim.setdefault(name, dict(v=[], n=[], uv0=[], uv1=[], a=[], t=[], c=0))
    q['t'].append(np.asarray(t)+q['c']); q['c'] += len(v)
    for k, x in zip(('v', 'n', 'uv0', 'uv1', 'a'), (v, n, uv0, uv1, a)): q[k].append(np.asarray(x, complex if k == 'a' else float))
A = ao(V, N)
def fold_height():
    o = np.zeros(len(V))
    for its, k, w in ((14, .0022, .5), (70, .0075, .5)):  # small creases, then broad folds
        S_ = V.copy()
        for _ in range(its):
            a = np.zeros_like(V); c = np.zeros(len(V))
            for p, q in ((edges[:, 0], edges[:, 1]), (edges[:, 1], edges[:, 0])):
                m = ~bverts[p] | bverts[q]; np.add.at(a, p[m], S_[q[m]]); np.add.at(c, p[m], 1)
            S_ = S_+.6*(a/np.maximum(c, 1)[:, None]-S_)*(c > 0)[:, None]
        o += w*np.tanh(((V-S_)*N).sum(1)/k)
    return np.clip(o*.5+.5, 0, 1)
FH = fold_height(); A = A+1j*FH  # carried through every add() as one value
# split seam vertices per panel so the atlas has no smear across side seams
for pn in np.unique(tp):
    tt = T[tp == pn]; u, inv = np.unique(tt, return_inverse=True); p2 = P2[u].copy()
    uv0 = uv_atlas(p2, np.full(len(u), pn == 1)) if pn <= 1 else np.full((len(u), 2), .001)
    if pn > 1: # hood / straps: intrinsic coords per corner
        tc = d['tc'][tp == pn]; p2 = np.zeros((len(u), 2)); 
        if (d['t'][tp == pn] != tt).any(): tc = tc[:, ::-1]
        p2[inv.reshape(-1)] = tc.reshape(-1, 2)
    add('fabric', V[u], N[u], uv0, p2, A[u], inv.reshape(-1, 3))
# turned hems along every open edge
bd = {}
for ti, t in enumerate(T):
    for k in range(3):
        a, b = t[k], t[(k+1) % 3]; bd.setdefault((min(a, b), max(a, b)), []).append((a, b, ti))
be = [v[0] for v in bd.values() if len(v) == 1]
nxt = {}; inward = np.zeros_like(V); cnt = np.zeros(len(V))
for a, b, ti in be:
    c = V[T[ti]].mean(0)-(V[a]+V[b])/2; t = V[b]-V[a]; t /= np.linalg.norm(t)+1e-9; c -= t*(c@t); c /= np.linalg.norm(c)+1e-9
    for q in (a, b): inward[q] += c; cnt[q] += 1
ids = np.where(cnt > 0)[0]; remap = {q: i for i, q in enumerate(ids)}
I = inward[ids]; I /= np.linalg.norm(I, axis=1, keepdims=True)+1e-9; n0 = N[ids]; p0 = V[ids]
th = .0026 if kind in ('tee', 'tank', 'longsleeve') else .0042; m = len(ids)
near = seam & (np.abs(P2[:, 0]) > .2)  # where a hem crosses a seam the cloth is folded sharply: keep the turned edge tiny there so it can't poke through
for _ in range(5): near[edges[near[edges[:, 0]] | near[edges[:, 1]]].ravel()] = True
k_ = np.where(near[ids], .04, 1.)[:, None] if kind != 'tote' else np.ones((m, 1))
rows = [p0, p0-(I*.0012+n0*th*.5)*k_, p0-n0*th*k_, p0+(I*.010-n0*th*.9)*k_]; rn = [n0, -I, -n0, -n0]
tr = []
for a, b, ti in be:
    i, j = remap[a], remap[b]
    for r in range(3): tr += [(r*m+j, r*m+i, (r+1)*m+i), (r*m+j, (r+1)*m+i, (r+1)*m+j)]
uvh = uv_atlas(P2[ids], panel[ids] == 1); uvh[panel[ids] > 1] = .001
add('fabric', np.concatenate(rows), np.concatenate(rn), np.tile(uvh, (4, 1)), np.tile(P2[ids], (4, 1)), np.r_[A[ids], A[ids].real*.9+.5j, A[ids].real*.6+.5j, A[ids].real*.4+.5j], tr)
# helper: map pattern points on a panel to 3D
def mapper(pn):
    u = np.unique(T[tp == pn]); return LinearNDInterpolator(P2[u], np.c_[V[u], N[u], A[u].real, A[u].imag])
def patch(name, pn, xs, zs, inside, off, uvf=None, flip=False):
    M = mapper(pn); gx, gz = np.meshgrid(xs, zs); q = np.c_[gx.ravel(), gz.ravel()]; r = M(q); ok = inside(q) & ~np.isnan(r[:, 0])
    p, n, a = r[:, :3], r[:, 3:6], r[:, 6]+1j*r[:, 7]; n = n/(np.linalg.norm(n, axis=1, keepdims=True)+1e-9); w = len(xs); t = []
    for i in range(len(zs)-1):
        for j in range(w-1):
            c = [i*w+j, i*w+j+1, (i+1)*w+j+1, (i+1)*w+j]
            if ok[c].all(): t += [(c[0], c[3], c[2]), (c[0], c[2], c[1])]
    t = np.array(t); 
    f = np.cross(p[t[:, 1]]-p[t[:, 0]], p[t[:, 2]]-p[t[:, 0]]); sg = np.sign((f*n[t[:, 0]]).sum(1).mean()); 
    nn = n*(-1 if flip else 1)
    if (sg < 0) != flip: t = t[:, ::-1]
    p = np.nan_to_num(p+n*off if np.isscalar(off) else p+n*off(q)[:, None]); uv0 = uv_atlas(q, np.full(len(q), pn == 1)) if uvf is None else uvf(q)
    add(name, p, np.nan_to_num(nn), uv0, q, np.nan_to_num(a), t)
if kind == 'hoodie':
    def inside(q):
        z = q[:, 1]; hw = np.where(z > -.545, .112+(-.455-z)/.09*.058, .170); return (np.abs(q[:, 0]) <= hw+.0045) & (z <= -.455) & (z >= -.632)
    def off(q):
        z = q[:, 1]; hw = np.where(z > -.545, .112+(-.455-z)/.09*.058, .170); e = np.minimum.reduce([hw-np.abs(q[:, 0])+.004, -.455-z+.002, z+.634]); return .0015+.0045*np.clip(e/.012, 0, 1)**.6
    patch('fabric', 0, np.arange(-.176, .1761, .004), np.arange(-.455, -.634, -.004), inside, off)
    M = mapper(0)
    for sg, ln in ((1, .235), (-1, .215)):
        z = np.linspace(-.088, -.088-ln, 40); x = sg*(.036+.012*np.sin(np.linspace(0, 2.2, 40)))+sg*.004*np.sin(np.linspace(0, 9, 40)); r = M(np.c_[x, z]); c = r[:, :3]+r[:, 3:6]*(.004+.003*np.sin(np.linspace(0, 3, 40)))[:, None]
        c = np.r_[[c[0]-r[0, 3:6]*.008], c]; seg = 10
        for name, cc, rad in (('cord', c[:-3], .0026), ('metal', c[-4:], .0031)):
            vs, ns, t = [], [], []
            for i, p in enumerate(cc):
                tg = cc[min(i+1, len(cc)-1)]-cc[max(i-1, 0)]; tg /= np.linalg.norm(tg); a = np.cross(tg, [0, 1, 0]); a /= np.linalg.norm(a); b = np.cross(tg, a)
                for s in range(seg): w = 2*math.pi*s/seg; n = a*math.cos(w)+b*math.sin(w); vs.append(p+n*rad); ns.append(n)
            for i in range(len(cc)-1):
                for s in range(seg): q = [i*seg+s, i*seg+(s+1) % seg, (i+1)*seg+(s+1) % seg, (i+1)*seg+s]; t += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
            k = len(vs)//seg*seg; vs.append(cc[-1]); ns.append(tg); t += [((len(cc)-1)*seg+s, (len(cc)-1)*seg+(s+1) % seg, k) for s in range(seg)]
            uv = np.c_[np.tile(np.arange(seg)/seg, len(cc)), np.repeat(np.arange(len(cc))/8, seg)]; uv = np.r_[uv, [[0, 0]]]
            add(name, vs, ns, uv, uv, np.ones(len(vs)), t)
if kind == 'tote':
    lx, lz, w, h, pn, fl, of = 0, -.05, .05, .03, 1, True, -.003
else:
    lx, lz, w, h, pn, fl, of = 0, {'tee': -.052, 'tank': -.058, 'longsleeve': -.052, 'crewneck': -.052, 'hoodie': -.05}[kind], .056, .034, 1, True, -.0035
patch('label', pn, np.linspace(-w/2, w/2, 9)+lx, np.linspace(lz+h/2, lz-h/2, 6), lambda q: np.ones(len(q), bool), of, lambda q: np.c_[(q[:, 0]-lx)/w+.5, (lz+h/2-q[:, 1])/h], flip=True)

# ---- GLB (Y up)
J = dict(asset=dict(version='2.0', generator='Thread Den garment pipeline'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], buffers=[], extras=None); J.pop('extras')
buf = b''
def acc(a, typ, ct, tgt, mm=False):
    global buf
    b = a.tobytes(); b += b'\0'*(-len(b) % 4); J['bufferViews'].append(dict(buffer=0, byteOffset=len(buf), byteLength=len(b), target=tgt)); buf += b
    q = dict(bufferView=len(J['bufferViews'])-1, componentType=ct, count=len(a), type=typ)
    if mm: q.update(min=a.min(0).tolist(), max=a.max(0).tolist())
    if ct == 5121: q['normalized'] = True
    J['accessors'].append(q); return len(J['accessors'])-1
yup = lambda v: np.c_[v[:, 0], v[:, 2], -v[:, 1]].astype(np.float32)
tot = 0
for name, q in prim.items():
    v, n, u0, u1, a = [np.concatenate(q[k]) for k in ('v', 'n', 'uv0', 'uv1', 'a')]; t = np.concatenate(q['t']).astype(np.uint32); tot += len(t)
    n /= np.linalg.norm(n, axis=1, keepdims=True)+1e-9; bad = np.linalg.norm(n, axis=1) < .5; n[bad] = (0, 0, 1)
    c = np.clip(a.real*255, 0, 255).astype(np.uint8); g_ = np.clip(np.where(a.imag == 0, .5, a.imag)*255, 0, 255).astype(np.uint8); col = np.c_[c, g_, c, np.full(len(c), 255, np.uint8)]
    J['materials'].append(dict(name=name, doubleSided=True, pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, 1], metallicFactor=0, roughnessFactor=.9)))
    at = dict(POSITION=acc(yup(v), 'VEC3', 5126, 34962, True), NORMAL=acc(yup(n), 'VEC3', 5126, 34962), TEXCOORD_0=acc(u0.astype(np.float32), 'VEC2', 5126, 34962), TEXCOORD_1=acc(u1.astype(np.float32), 'VEC2', 5126, 34962), COLOR_0=acc(col, 'VEC4', 5121, 34962))
    J['meshes'].append(dict(name=name, primitives=[dict(attributes=at, indices=acc(t.reshape(-1, 1), 'SCALAR', 5125, 34963), material=len(J['materials'])-1)])); J['nodes'].append(dict(name=name, mesh=len(J['meshes'])-1)); J['scenes'][0]['nodes'].append(len(J['nodes'])-1)
J['buffers'] = [dict(byteLength=len(buf))]
for x in J['accessors']:
    if x['type'] == 'SCALAR' and 'min' in x: x.pop('min'); x.pop('max')
js = json.dumps(J).encode(); js += b' '*(-len(js) % 4)
open(out, 'wb').write(struct.pack('<4sII', b'glTF', 2, 12+8+len(js)+8+len(buf))+struct.pack('<I4s', len(js), b'JSON')+js+struct.pack('<I4s', len(buf), b'BIN\0')+buf)
print(out, 'tris', tot, 'AO', np.percentile(A.real, [5, 50, 95]).round(2))
