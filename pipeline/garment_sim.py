"""Cuts a flat garment pattern, sews it, and drapes it on a hanger with the XPBD solver in cloth.c (build: gcc -O3 -march=native -ffast-math -shared -fPIC cloth.c -o cloth.so -lm).
usage: python garment_sim.py <tee|tank|longsleeve|crewneck|hoodie|tote> <out_dir> [spacing_m] [frames]
Writes <out_dir>/<kind>.npz : draped vertices, triangles, pattern coords, panel ids."""
import sys, math, ctypes, os, numpy as np, time
from scipy.spatial import Delaunay, cKDTree
from shapely.geometry import Polygon, LineString, Point
from shapely import contains_xy, distance as sdist, points as spoints
kind, out = sys.argv[1], sys.argv[2]
H = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0095
FR = int(sys.argv[4]) if len(sys.argv) > 4 else 260

def bez(p0, p1, p2, p3, n=24):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = map(np.array, (p0, p1, p2, p3))
    return (1-t)**3*p0 + 3*(1-t)**2*t*p1 + 3*(1-t)*t*t*p2 + t**3*p3
def line(*pts): return np.array(pts, float)
def resample(c, h=H):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    n = max(2, int(round(s[-1]/h))+1); q = np.linspace(0, s[-1], n)
    return np.c_[np.interp(q, s, c[:, 0]), np.interp(q, s, c[:, 1])]
mir = lambda c: np.c_[-c[::-1, 0], c[::-1, 1]]

# Right-half pattern in metres. Neck includes the rib band (inner edge is the opening).
S = {
 'tee':       dict(neck=.082, nf=.088, nb=.012, sh=(.455,-.150), cuff=(.405,-.345), arm=(.305,-.300), hem=(.305,-.735), bend=.03),
 'tank':      dict(neck=.092, nf=.105, nb=.018, sh=(.235,-.062), cuff=None, arm=(.290,-.300), hem=(.295,-.720), bend=.0),
 'longsleeve':dict(neck=.082, nf=.088, nb=.012, sh=(.640,-.500), cuff=(.560,-.560), arm=(.292,-.290), hem=(.295,-.735), bend=.03),
 'crewneck':  dict(neck=.084, nf=.085, nb=.010, sh=(.640,-.500), cuff=(.565,-.565), arm=(.315,-.320), hem=(.300,-.700), bend=.04),
 'hoodie':    dict(neck=.098, nf=.075, nb=.012, sh=(.645,-.500), cuff=(.570,-.565), arm=(.325,-.330), hem=(.305,-.710), bend=.04),
}
def curves(k):
    s = S[k]; n = s['neck']
    hps = (n, 0.)
    front = bez((0, -s['nf']), (n*.62, -s['nf']), (n*.97, -s['nf']*.55), hps)
    back = bez((0, -s['nb']), (n*.55, -s['nb']), (n*.85, -s['nb']*.6), hps)
    if s['cuff'] is None:
        shoulder = line(hps, s['sh'])
        side = np.r_[bez(s['sh'], (s['sh'][0]-.012, -.17), (s['arm'][0]-.045, -.27), s['arm'])]
        weld_top, open_side, weld_side = shoulder, side, line(s['arm'], s['hem'])
    elif k == 'tee':
        weld_top = bez(hps, (.2, -.045), (.34, -.085), s['sh'])
        open_side = line(s['sh'], s['cuff'])
        weld_side = np.r_[bez(s['cuff'], (.36, -.325), (.315, -.305), (.305, -.335), 16), line(s['hem'])]
    else:
        a = s['arm']; c = s['cuff']
        weld_top = bez(hps, (.22, -.05), (.34, -.12), s['sh'], 40)
        open_side = line(s['sh'], c)
        weld_side = np.r_[bez(c, (c[0]-.11, c[1]+.075), (a[0]+.045, a[1]-.03), (a[0]-.002, a[1]-.09), 40), line(s['hem'])]
    hem = line(s['hem'], (0, s['hem'][1]-.004))
    return front, back, weld_top, open_side, weld_side, hem

def mesh_panel(outline):
    poly = Polygon(outline)
    x0, y0, x1, y1 = poly.bounds
    ys = np.arange(y0, y1, H*.866); P = []
    for j, y in enumerate(ys):
        xs = np.arange(x0-(j % 2)*H*.5, x1, H); P.append(np.c_[xs, np.full(len(xs), y)])
    P = np.concatenate(P)
    P = P[contains_xy(poly, P[:, 0], P[:, 1])]
    d = sdist(spoints(P), poly.exterior); P = P[d > H*.55]
    A = np.r_[outline, P]; T = Delaunay(A).simplices
    c = A[T].mean(1); T = T[contains_xy(poly.buffer(-1e-6), c[:, 0], c[:, 1])]
    # orient counter-clockwise
    a, b, d_ = A[T[:, 0]], A[T[:, 1]], A[T[:, 2]]
    area = (b[:, 0]-a[:, 0])*(d_[:, 1]-a[:, 1])-(b[:, 1]-a[:, 1])*(d_[:, 0]-a[:, 0])
    T[area < 0] = T[area < 0][:, ::-1]; T = T[np.abs(area) > 1e-9]
    return A, T

def build_top(k):
    f, b, wt, os_, ws, hem = [resample(c) for c in curves(k)]
    def outline(neck):
        r = [neck, wt[1:], os_[1:], ws[1:], hem[1:]]
        R = np.concatenate(r); L = mir(R)[1:-1]
        return np.r_[R, L]
    Of, Ob = outline(f), outline(b)
    Af, Tf = mesh_panel(Of); Ab, Tb = mesh_panel(Ob)
    # weld by position on the shared seam lines
    seams = [wt, ws, mir(wt), mir(ws)]
    seam_pts = np.concatenate(seams)
    kt = cKDTree(Af[:len(Of)])
    m = np.zeros(len(Ab), int)-1
    st = cKDTree(seam_pts)
    for i in range(len(Ob)):
        if st.query(Ab[i])[0] < 1e-7:
            d, j = kt.query(Ab[i]); assert d < 1e-7; m[i] = j
    nf = len(Af); new = np.where(m < 0)[0]; m[new] = nf+np.arange(len(new))
    P2 = np.r_[Af, Ab[new]]; panel = np.r_[np.zeros(nf, int), np.ones(len(new), int)]
    T = np.r_[Tf, m[Tb][:, ::-1]]; tp = np.r_[np.zeros(len(Tf), int), np.ones(len(Tb), int)]
    lines = [LineString(s) for s in seams]
    d = np.min([sdist(spoints(P2), l) for l in lines], axis=0)
    y = np.minimum(d, .09)*.55*np.where(panel == 0, -1, 1)
    seam = d < 1e-6; y[seam] = 0
    P3 = np.c_[P2[:, 0], y, P2[:, 1]]; R3 = np.c_[P2[:, 0], np.zeros(len(P2)), P2[:, 1]]
    return P2, P3, R3, T, panel, tp, dict(front=f, back=b)

P2, P3, R3, T, panel, tp = [None]*6
if kind != 'tote':
    P2, P3, R3, T, panel, tp, nk = build_top(kind)
    s = S[kind]
    # rib bands pull in: shrink rest shape near cuffs and hem
    if kind in ('crewneck', 'hoodie'):
        z = P2[:, 1]; w = np.clip(((s['hem'][1]+.075)-z)/.02, 0, 1)*(np.abs(P2[:, 0]) < .315)
        R3[:, 0] *= 1-.13*w
        c0 = (np.array(s['sh'])+np.array(s['cuff']))/2
        ax = np.array([.64-.30, -.5+.18]); ax /= np.linalg.norm(ax); pr = np.array([-ax[1], ax[0]])
        for sg in (1, -1):
            q = np.c_[P2[:, 0]*sg, P2[:, 1]]-c0; al = q@ax; pe = q@pr
            w = np.clip((al+.075)/.02, 0, 1)*(np.linalg.norm(q, axis=1) < .16)
            dlt = -.22*w*pe; R3[:, 0] += sg*dlt*pr[0]; R3[:, 2] += dlt*pr[1]
if kind == 'hoodie':
    # hood: open tube welded to the neckline, joined along the crown
    kt = cKDTree(np.c_[P2, panel*10.])
    f, b = resample(curves(kind)[0]), resample(curves(kind)[1])
    ring = [(p, 0) for p in f]+[(p, 1) for p in b[::-1][1:]]
    ids = [kt.query([p[0], p[1], q*10.])[1] for p, q in ring]     # front centre -> back centre (right side)
    idsL = [kt.query([-p[0], p[1], q*10.])[1] for p, q in ring]
    n = len(ids); L = np.r_[0, np.cumsum([np.linalg.norm(np.subtract(ring[i+1][0], ring[i][0])) for i in range(n-1)])]
    Ht = .36; rows = int(Ht/H); V3, VR, VP, VN = list(P3), list(R3), list(P2), list(panel); F = []; Fp = []; FC = []
    base = np.array(P3)
    def grid(idr, sg, shared_back, shared_top):
        G = [list(idr)]
        for r in range(1, rows+1):
            row = []; t = r/rows
            for i in range(n):
                if shared_back is not None and i == n-1: row.append(shared_back[r][i]); continue
                if shared_top is not None and r == rows: row.append(shared_top[r][i]); continue
                u = L[i]/L[-1]
                h = r*H; b0 = base[idr[i]]
                # head-shaped start pose leaning back
                wid = .105*math.sin(math.pi*min(1, .12+.88*(1-max(0, u-.55)/.45*1.0)) / 2) if u > .55 else .105
                xx = sg*wid*math.sqrt(max(0, 1-max(0, (t-.55)/.45)**2)) if i < n-1 else 0
                if r == rows: xx = 0
                yy = -.085+u*.21+.02*t; zz = .02+h*.93
                if True:  # start folded back over the shoulders
                    tt = max(0, (t-.12)/.88); e = math.sin(min(1, tt*1.6)*math.pi/2)
                    xx = sg*((1-e)*abs(b0[0])+e*(.03+.11*math.sin(math.pi*min(1, tt+.12)))*(1-.55*u)) if i < n-1 and r < rows else 0
                    yy = b0[1]*(1-e)+e*(.075+.055*(1-u)+.02*tt); zz = b0[2]*(1-e)+e*(.03-.20*tt*(.55+.45*u))+.05*math.sin(math.pi*min(1, t*1.4))
                k = min(1, r/5); p = b0*(1-k)+np.array([xx, yy, zz])*k
                V3.append(p); VR.append([sg*1e-4+L[i]-3, 0, h]); VP.append([L[i], h]); VN.append(2 if sg > 0 else 3); row.append(len(V3)-1)
            G.append(row)
        return G
    GR = grid(ids, 1, None, None); GL = grid(idsL, -1, GR, GR)
    for G, sg in ((GR, 1), (GL, -1)):
        for r in range(rows):
            for i in range(n-1):
                a, b_, c, d = G[r][i], G[r][i+1], G[r+1][i+1], G[r+1][i]
                q = [(a, b_, c), (a, c, d)] if (r+i) % 2 else [(a, b_, d), (b_, c, d)]
                for t3 in q:
                    F.append(t3 if sg > 0 else t3[::-1]); Fp.append(2 if sg > 0 else 3)
                    look = {G[rr][ii]: (L[ii], rr*H) for rr in (r, r+1) for ii in (i, i+1)}
                    FC.append([look[q_] for q_ in F[-1]])
    P3, R3, P2, panel = map(np.array, (V3, VR, VP, VN)); T = np.r_[T, np.array(F)]; tp = np.r_[tp, Fp]
    hood = True
if kind == 'tote':
    W, HT = .19, .42
    P2o = np.r_[resample(line((-W, 0), (W, 0)))[:-1], resample(line((W, 0), (W, -HT)))[:-1], resample(line((W, -HT), (-W, -HT)))[:-1], resample(line((-W, -HT), (-W, 0)))[:-1]]
    A, Tt = mesh_panel(P2o); nA = len(A)
    seam = (np.abs(np.abs(A[:, 0])-W) < 1e-7) | (np.abs(A[:, 1]+HT) < 1e-7)
    m = np.arange(nA); new = np.where(~seam)[0]; m[new] = nA+np.arange(len(new))
    P2 = np.r_[A, A[new]]; panel = np.r_[np.zeros(nA, int), np.ones(len(new), int)]
    T = np.r_[Tt, m[Tt][:, ::-1]]; tp = np.r_[np.zeros(len(Tt), int), np.ones(len(Tt), int)]
    d = np.minimum(W-np.abs(P2[:, 0]), P2[:, 1]+HT); y = np.minimum(d, .07)*.45*np.where(panel == 0, -1, 1)
    P3 = np.c_[P2[:, 0], y, P2[:, 1]]; R3 = np.c_[P2[:, 0], 0*y, P2[:, 1]]
    top = np.abs(P2[:, 1]) < 1e-7
    V3, VR, VP, VN = list(P3), list(R3), list(P2), list(panel); F = []; Fp = []; FC = []
    for pn, sg in ((0, -1), (1, 1)):
        ii = [i for i in np.where(top & (panel == pn))[0]] if pn == 1 else [i for i in np.where(top & (panel == 0))[0]]
        ii = sorted(ii, key=lambda i: P2[i, 0]); xs = np.array([P2[i, 0] for i in ii])
        lft = [i for i, x in zip(ii, xs) if -.105 <= x <= -.075]; rgt = [i for i, x in zip(ii, xs) if .075 <= x <= .105]
        k = min(len(lft), len(rgt)); lft = lft[:k]; rgt = rgt[-k:]
        Ln = .60; nr = int(Ln/H); prev = lft; y0 = sg*.03
        for r in range(1, nr+1):
            t = r/nr; ang = math.pi*t
            if r == nr: row = rgt[::-1]
            else:
                row = []
                for j in range(k):
                    off = (j-(k-1)/2)*H; rad = .09-off
                    cx, cz = -math.cos(ang)*rad, .245*math.sin(ang)*(rad/.09)
                    V3.append([cx, y0*(1-.8*math.sin(ang)), cz+.0]); VR.append([5+pn+off, 0, r*Ln/nr]); VP.append([off, r*Ln/nr]); VN.append(4); row.append(len(V3)-1)
            for j in range(k-1):
                a, b_, c, d_ = prev[j], prev[j+1], row[j+1], row[j]
                for t3 in ((a, b_, c), (a, c, d_)): 
                    F.append(t3 if sg < 0 else t3[::-1]); Fp.append(4)
                    look = {q_: (jj*H, rr*Ln/nr) for rr, rw in ((r-1, prev), (r, row)) for jj, q_ in enumerate(rw) if jj in (j, j+1)}
                    FC.append([look[q_] for q_ in F[-1]])
            prev = row
    P3, R3, P2, panel = map(np.array, (V3, VR, VP, VN)); T = np.r_[T, np.array(F)]; tp = np.r_[tp, Fp]


n0 = len(T)-(len(F) if kind in ('hoodie', 'tote') else 0)
TC = np.zeros((len(T), 3, 2)); TC[:n0] = R3[T[:n0]][:, :, [0, 2]]
if n0 < len(T): TC[n0:] = np.array(FC)
N = len(P3); print(kind, 'verts', N, 'tris', len(T), flush=True)
ed = {}; hinge = {}
for ti, tr in enumerate(T):
    for k in range(3):
        a, b = tr[k], tr[(k+1) % 3]; key = (min(a, b), max(a, b)); l = np.linalg.norm(TC[ti, k]-TC[ti, (k+1) % 3])
        ed.setdefault(key, []).append(l); hinge.setdefault(key, []).append((ti, k))
E = np.array(list(ed)); EL = np.array([np.mean(v) for v in ed.values()], np.float32)
B, BW = [], []
for key, hs in hinge.items():
    if len(hs) != 2: continue
    a, b = key; L0 = np.mean(ed[key]); q = []
    for ti, k in hs:
        c = TC[ti]; tr = T[ti]; ia, ib = list(tr).index(a), list(tr).index(b); ic = 3-ia-ib
        ab = c[ib]-c[ia]; ac = c[ic]-c[ia]; t_ = ac@ab/(ab@ab); hgt = abs(ab[0]*ac[1]-ab[1]*ac[0])/np.linalg.norm(ab); q.append((tr[ic], t_, max(hgt, 1e-4)))
    (c1, t1, h1), (c2, t2, h2) = q
    # point where c1-c2 crosses the hinge line in the flat state
    f_ = h1/(h1+h2); t_ = t1+(t2-t1)*f_
    B.append((c1, c2, a, b)); BW.append((1-f_, f_, -(1-t_), -t_, (h1+h2)**3/L0/27))
B = np.array(B, np.int32); BW = np.array(BW, np.float32)
if kind in ('tee', 'tank', 'longsleeve', 'crewneck'):  # neck rib is cut shorter than the opening
    bnd = np.array([len(ed[tuple(e)]) == 1 for e in E]); mid = P2[E].mean(1); nb_ = bnd & (np.abs(mid[:, 0]) < S[kind]['neck']+.002) & (mid[:, 1] > -.12)
    EL[nb_] *= .95
rng = np.random.default_rng(3); p_ = rng.permutation(len(E)); E, EL = E[p_], EL[p_]; p_ = rng.permutation(len(B)); B, BW = B[p_], BW[p_]
heavy = kind in ('crewneck', 'hoodie', 'tote')
w = np.ones(N, np.float32); 
BODY = os.environ.get('BODY') == '1' and kind != 'tote'
def hanger_curve():
    L_ = .225 if kind != 'tank' else .195
    x = np.linspace(-1, 1, 41); z = -.004-.072*np.abs(x)**1.35; return np.c_[x*L_, 0*x, z], np.array([(.0075+.004*abs(a), .010+.013*abs(a)**1.5) for a in x])
hc, hr = hanger_curve(); cap = []; cap1 = None
x = P3.astype(np.float32).copy()
if kind == 'tote': cap += [(-.13, 0, -zz, .13, 0, -zz, rr, rr, 1.) for zz, rr in ((.06, .020), (.13, .027), (.20, .033), (.27, .038), (.34, .036))]; m_ = (panel == 4) & (np.abs(P2[:, 1]-.30) < .035); w[m_] = 0
elif BODY:
    def body(ang, fore):
        r = []; A = lambda a, b, ra, rb, ry: r.append((*a, *b, ra, rb, ra/ry))
        A((0, .012, -.05), (0, .0, .06), .054, .050, .056)
        for sg in (1, -1):
            A((sg*.045, .012, -.028), (sg*.165, .008, -.082), .034, .044, .050)
            A((sg*.085, -.004, -.185), (sg*.075, -.002, -.42), .098, .090, .098)
            A((sg*.075, -.002, -.42), (sg*.085, 0, -.66), .090, .100, .095)
            sh = np.array([sg*.170, .008, -.092]); d = np.array([sg*math.cos(ang), 0, -math.sin(ang)]); el = sh+d*.27
            d2 = np.array([sg*math.cos(ang+fore), -.25*(fore > 0), -math.sin(ang+fore)]); d2 /= np.linalg.norm(d2)
            A(sh, el, .046, .038, .048); A(el, el+d2*.36, .040, .030, .038)
        A((-.09, -.012, -.20), (.09, -.012, -.20), .10, .10, .108)
        return np.array(r, np.float32)
    a0 = .40 if kind in ('tee', 'tank') else .72
    cap = body(a0, 0.); cap1 = body(1.12 if kind in ('tee', 'tank') else 1.22, .10)
    x[:, 2] += .004
    nk_ = S[kind]['neck']; m_ = (np.abs(P3[:, 1]) < 1e-9) & (np.abs(P2[:, 0]) < nk_+.035) & (P2[:, 1] > -.05) & (panel < 2)
    ax = np.abs(x[m_, 0]); x[m_, 2] = -.006-.45*(ax-.09); x[m_, 1] = .010; w[m_] = 0
else:
    for i in range(len(hc)-1): cap.append((*hc[i], *hc[i+1], hr[i, 0], hr[i+1, 0], (hr[i, 0]+hr[i+1, 0])/(hr[i, 1]+hr[i+1, 1])))
    cap.append((0, 0, 0, 0, 0, .08, .012, .012, 1.))
    s_ = S[kind]
    m_ = (np.abs(P3[:, 1]) < 1e-9) & (np.abs(P2[:, 0]) > s_['neck']+.004) & (np.abs(P2[:, 0]) < (.185 if kind != 'tank' else .17)) & (P2[:, 1] > -.13) & (panel < 2)
    x[m_, 2] = np.interp(np.abs(x[m_, 0]), hc[20:, 0], hc[20:, 2]+hr[20:, 0])+.003; w[m_] = 0
cap = np.array(cap, np.float32); cap1 = cap if cap1 is None else cap1; cbuf = cap.copy()
cfg = dict(tee=(3e-7, 1.0), tank=(3e-7, 1.0), longsleeve=(4e-7, 1.0), crewneck=(4e-7, .16), hoodie=(4e-7, .16), tote=(1e-7, .08))[kind]
ec = np.full(len(E), cfg[0], np.float32); bc = np.float32(float(os.environ.get('BC', cfg[1])))
pr = np.linspace(1, 0, FR)**1.0*float(os.environ.get('PR', (2.5 if not heavy else 4) if os.environ.get('BODY') != '1' else 1.2))+float(os.environ.get('PE', 1.2 if os.environ.get('BODY') == '1' else .4 if not heavy else .7)); pr = pr.astype(np.float32)
rest4 = np.c_[P2, np.where(panel <= 1, panel, panel+2)*1., np.zeros(N)].astype(np.float32)
P_ = lambda a, t=ctypes.c_float: a.ctypes.data_as(ctypes.POINTER(t)); I = ctypes.c_int; f_ = ctypes.c_float
E = E.astype(np.int32); T32 = T.astype(np.int32).copy(); tp32 = tp.astype(np.int32).copy(); w = w.copy()
lib = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cloth.so'))
acc = np.zeros((N, 3), np.float32)
if kind == 'hoodie': acc[panel >= 2, 1] = 10; acc[panel >= 2, 2] = -4
t0 = time.time()
lib.sim(I(N), P_(x), P_(w), I(len(E)), P_(E, I), P_(EL), P_(ec), I(len(B)), P_(B, I), P_(BW), f_(bc*1e3*float(os.environ.get('BS', '150' if kind == 'tote' else {(0, 0): 22, (0, 1): 40, (1, 0): 30, (1, 1): 55}[(int(heavy), int(BODY))]))), I(len(cap)), P_(cap), P_(cap1), P_(cbuf), I(45 if BODY else 0), I(70), I(150 if BODY else 0), f_(.8 if not BODY else .35), f_(.002 if not heavy else .003),
        P_(rest4), f_(H*.8), I(len(T32)), P_(T32, I), P_(tp32, I), P_(pr), P_(acc), I(110), I(FR), I(24 if kind != 'tote' else 40), f_(2.2), f_(9.8))
L1 = np.linalg.norm(x[E[:, 0]]-x[E[:, 1]], axis=1)/EL
print('time', round(time.time()-t0, 1), 'stretch', np.percentile(L1, [1, 50, 99]).round(3), 'bbox', x.min(0).round(3), x.max(0).round(3))
np.savez(f"{out}/{kind}{'_body' if BODY else ''}.npz", v=x, t=T, tc=TC, p2=P2, panel=panel, tp=tp, hanger=hc, hr=hr)
