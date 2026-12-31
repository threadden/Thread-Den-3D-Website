"""usage: render_editorial.py [scene ...] -> public/media/editorial/<scene>.webp"""
import sys, time; from studio import *
R = math.radians
def plaster(c=(.62, .57, .50), rough=.95, bump=.25, scale=3.):
    m = simple('plaster', (*c, 1), rough); nt = m.node_tree; b = nt.nodes['Principled BSDF']; n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 9; g = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Position'], n.inputs['Vector'])
    r = nt.nodes.new('ShaderNodeMapRange'); r.inputs[3].default_value = .86; r.inputs[4].default_value = 1.08; nt.links.new(n.outputs[0], r.inputs[0]); v = nt.nodes.new('ShaderNodeVectorMath'); v.operation = 'SCALE'; v.inputs[0].default_value = c; nt.links.new(r.outputs[0], v.inputs['Scale']); nt.links.new(v.outputs[0], b.inputs['Base Color'])
    u = nt.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .02; nt.links.new(n.outputs[0], u.inputs['Height']); nt.links.new(u.outputs[0], b.inputs['Normal']); return m
def box(c, s, m, rot=(0, 0, 0)): bpy.ops.mesh.primitive_cube_add(size=1, location=c, rotation=rot); o = bpy.context.object; o.scale = s; o.data.materials.append(m); return o
def cyl(a, b, r, m): a, b = Vector(a), Vector(b); bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=(b-a).length, location=(a+b)/2, vertices=20); o = bpy.context.object; o.rotation_euler = (b-a).to_track_quat('Z', 'Y').to_euler(); o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def room(wall=(.62, .57, .50), floor=(.50, .47, .42), z=-1.35, y=1.0): box((0, y+.05, 0), (14, .1, 8), plaster(wall)); box((0, 0, z-.05), (14, 12, .1), plaster(floor, .8, .15, 2.))
def gobo(c, w, h, nx, nz, m, rot):  # window frame that breaks the sun into panes
    e = bpy.data.objects.new('g', None); bpy.context.scene.collection.objects.link(e); T = .05
    L = [((0, 0, h/2+2), (w+8, .02, 4)), ((0, 0, -h/2-2), (w+8, .02, 4)), ((-w/2-2, 0, 0), (4, .02, h)), ((w/2+2, 0, 0), (4, .02, h))]+[((-w/2+w*i/nx, 0, 0), (T, .02, h)) for i in range(1, nx)]+[((0, 0, -h/2+h*i/nz), (w, .02, T)) for i in range(1, nz)]
    for a, s in L: o = box(a, s, m); o.parent = e; o.visible_camera = False
    e.location = c; e.rotation_euler = rot
def rail():
    sc = reset(); world((1, .97, .92), .5); room(); st = simple('steel', (.02, .02, .02, 1), .35, 1.); H = .118
    cyl((-2.3, 0, H), (2.3, 0, H), .011, st)
    for x in (-2.0, 2.0): cyl((x, 0, H), (x, 0, 1.9), .008, st)
    items = [('heavyweight-blank-tee', 0, 82), ('den-crewneck', 0, 74), ('monsoon-tee', 0, 80), ('unbroken-kolam-tee', 2, 66), ('den-hoodie', 0, 78), ('running-stitch-tee', 0, 38), ('heavyweight-blank-tee', 2, 84), ('loose-thread-tee', 1, 72), ('wear-your-story-tee', 0, 80), ('kolam-long-sleeve', 1, 76), ('monsoon-hoodie', 0, 70)]
    x = -1.62
    for s, c, a in items: garment(s, c, 'hanger', (x, 0, 0), (0, 0, R(a))); x += .30 if a > 60 else .42
    sun((-3, -4, 3.1), (0, 0, 0), 5.2, .012); gobo((-2.0, -2.7, 1.45), 2.6, 2.6, 3, 3, st, (0, 0, R(-37))); camera((.35, -4.4, -.18), (.12, 0, -.36), 47); return 1800, 1000
def trio():
    sc = reset(); world((.96, .97, 1), .55); room((.66, .60, .52), (.55, .50, .44), -1.0, .75)
    garment('unbroken-kolam-tee', 0, 'worn', (-.52, .1, .10), (0, 0, R(162))); garment('den-hoodie', 2, 'worn', (.10, -.25, -.08), (0, 0, R(-14))); garment('heavyweight-blank-tee', 0, 'worn', (.68, .22, .22), (0, 0, R(28)))
    sun((-3, -2.2, 2.5), (0, 0, 0), 6, .008); camera((.1, -4.1, -.25), (.08, 0, -.34), 72); return 1200, 1500
def kolam():
    sc = reset(); world((.95, .97, 1), .5); z = -1.12; room((.33, .30, .27), (.20, .185, .17), z, 1.9)
    m = bpy.data.materials.new('chalk'); m.use_nodes = True; nt = m.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(PUB+'/prints/kolam.png'); b = nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.86, .83, .76, 1); b.inputs['Roughness'].default_value = 1
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 160; g = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Position'], n.inputs[0]); r = nt.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value = .36; r.inputs[2].default_value = .56; nt.links.new(n.outputs[0], r.inputs[0]); q = nt.nodes.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; nt.links.new(r.outputs[0], q.inputs[0]); nt.links.new(t.outputs[1], q.inputs[1]); nt.links.new(q.outputs[0], b.inputs['Alpha'])
    bpy.ops.mesh.primitive_plane_add(size=3.7, location=(0, -.05, z+.004), rotation=(0, 0, R(0))); bpy.context.object.data.materials.append(m)
    garment('unbroken-kolam-tee', 1, 'worn', (0, 0, -.10), (0, 0, R(180-12))); garment('kolam-long-sleeve', 0, 'worn', (-1.02, .55, -.06), (0, 0, R(150))); garment('unbroken-kolam-tee', 2, 'worn', (1.05, .62, -.14), (0, 0, R(-152)))
    sun((3.2, -2.4, 3.0), (0, 0, -.5), 5.5, .01); camera((0, -4.3, .55), (0, 0, -.52), 56); return 1800, 1000
def monsoon():
    sc = reset(); world((.80, .88, 1), .38); room((.24, .28, .31), (.12, .14, .155), -1.05, 1.5); wh = simple('thread', (.75, .77, .78, 1), .7); rng = np.random.default_rng(4)
    for i in range(210):
        x, y = rng.uniform(-1.7, 1.7), rng.uniform(-1.6, 1.3)
        if abs(x) < .36 and -.3 < y < .3: continue
        cyl((x, y, rng.uniform(-1.0, -.1)), (x, y, 2.5), rng.uniform(.0008, .0022), wh)
    garment('monsoon-hoodie', 0, 'worn', (0, 0, 0), (0, 0, R(180-16))); area((-2.6, -1.4, 1.2), (0, 0, -.3), 1.2, 130, (.88, .94, 1)); area((1.8, 1.2, 1.2), (0, 0, -.3), .7, 70, (1, .93, .85)); camera((0, -3.6, -.2), (0, 0, -.30), 86, 2.2, 3.5); return 1200, 1500
def night():
    sc = reset(); world((0, 0, 0), 0); bk = simple('bk', (.006, .006, .006, 1), .9); box((0, 1.6, 0), (12, .1, 8), bk)
    garment('den-hoodie', 0, 'worn', (0, 0, 0), (0, 0, R(24))); area((-1.5, .9, .5), (0, 0, -.25), .5, 130, (1, .95, .88), 1.6); area((1.5, .7, .4), (0, 0, -.3), .4, 80, (.9, .95, 1), 1.6); area((-.4, -2.4, 1.6), (0, 0, -.2), 1.2, 22); camera((0, -3.6, -.2), (0.02, 0, -.32), 100); return 1200, 1500
def fall():
    sc = reset(); world((1, .97, .93), .75); room((.70, .665, .61), (.70, .665, .61), -4, 1.6)
    for s, c, l, r in (('wear-your-story-tee', 1, (-.62, .2, .95), (R(-12), R(28), R(-20))), ('care-label-tee', 0, (.50, .0, .62), (R(10), R(-22), R(196))), ('loose-thread-tee', 0, (-.42, -.15, -.02), (R(-8), R(-14), R(18))), ('den-tank', 0, (.62, .25, -.28), (R(14), R(24), R(-24))), ('heavyweight-blank-tee', 4, (-.12, .5, -.72), (R(-14), R(-30), R(8)))): garment(s, c, 'worn', l, r)
    sun((-2.5, -3, 3), (0, 0, 0), 4.6, .03); camera((0, -5, -.05), (0, 0, -.05), 70); return 1200, 1500
def tote():
    sc = reset(); world((1, .97, .92), .45); room((.60, .55, .48), (.5, .47, .42), -2, .16); st = simple('steel', (.02, .02, .02, 1), .35, 1.)
    cyl((-.16, .16, .272), (-.16, -.06, .272), .006, st); cyl((.24, .16, .222), (.24, -.06, .222), .006, st)
    garment('kolam-tote', 1, loc=(-.16, 0, 0), rot=(0, 0, R(8))); garment('care-label-tote', 1, loc=(.24, 0, -.05), rot=(0, 0, R(-10)))
    sun((-3, -3.2, 2.7), (0, 0, 0), 5.5, .008); gobo((-1.35, -1.45, 1.15), 1.0, 1.25, 2, 3, st, (0, 0, R(-43))); camera((.04, -2.6, -.02), (.04, 0, -.06), 80); return 1200, 1500
for n in sys.argv[1:] or ('rail', 'kolam', 'trio', 'monsoon', 'night', 'fall', 'tote'):
    out = f'{PUB}/media/editorial/{n}.webp'; t = time.time()
    if os.path.exists(out) and not os.environ.get('FORCE'): continue
    SUB[0] = n in ('night', 'monsoon', 'tote'); w, h = globals()[n](); k = float(os.environ.get('K', 1)); bpy.context.scene.cycles.max_bounces = 4; shoot(out if k == 1 else f'/tmp/ed/{n}.webp', int(w*k), int(h*k), int(os.environ.get('SPP', 28))); print(n, round(time.time()-t, 1), flush=True)
