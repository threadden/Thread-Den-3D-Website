"""Blender studio: loads garment GLBs with fabric + print shading. Used by render_products.py and render_editorial.py."""
import bpy, math, os, json, numpy as np
from mathutils import Vector, Euler
import warnings; warnings.filterwarnings('ignore')
HERE = os.path.dirname(os.path.abspath(__file__)); PUB = HERE+'/../public'; GLB = os.environ.get('GLB', HERE+'/../../work/glb')
CAT = {p['slug']: p for p in json.load(open(HERE+'/../src/db/catalog.json'))}
def lin(h): return [(((int(h[i:i+2], 16)/255)+.055)/1.055)**2.4 if int(h[i:i+2], 16) > 10 else int(h[i:i+2], 16)/255/12.92 for i in (1, 3, 5)]+[1]
SUB = [True]
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3; sc.cycles.diffuse_bounces = 2; sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = .03; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.render.use_persistent_data = True; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; return sc
def world(c, s): b = bpy.context.scene.world.node_tree.nodes['Background']; b.inputs[0].default_value = (*c, 1); b.inputs[1].default_value = s
def fabric(p, col, wash=0.):
    m = bpy.data.materials.new('fab'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links; bs = N['Principled BSDF']; bs.inputs['Roughness'].default_value = .93; bs.inputs['Specular IOR Level'].default_value = .18; bs.inputs['Sheen Weight'].default_value = .22; bs.inputs['Sheen Roughness'].default_value = .5
    u0 = N.new('ShaderNodeUVMap'); u0.uv_map = 'UVMap'; u1 = N.new('ShaderNodeUVMap'); u1.uv_map = 'UVMap.001'
    s0 = N.new('ShaderNodeSeparateXYZ'); L.new(u0.outputs[0], s0.inputs[0]); s1 = N.new('ShaderNodeSeparateXYZ'); L.new(u1.outputs[0], s1.inputs[0])
    def M(op, a, b=None, c=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    pz = M('SUBTRACT', 1., s1.outputs[1]); isback = M('GREATER_THAN', s0.outputs[0], .5); geo = N.new('ShaderNodeNewGeometry'); front = M('SUBTRACT', 1., geo.outputs['Backfacing'])
    det = N.new('ShaderNodeTexImage'); det.image = bpy.data.images.load(f"{PUB}/textures/detail-{p['kind']}.webp", check_existing=True); det.image.colorspace_settings.name = 'Non-Color'; L.new(u0.outputs[0], det.inputs[0]); sd = N.new('ShaderNodeSeparateColor'); L.new(det.outputs[0], sd.inputs[0])
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9; L.new(u1.outputs[0], nz.inputs['Vector']); var = M('MULTIPLY_ADD', nz.outputs[0], .12+wash, .94-wash/2)
    base = N.new('ShaderNodeRGB'); base.outputs[0].default_value = [v*(.6 if col['name'] == 'Madder' else 1) for v in lin(col['hex'])[:3]]+[1]; cur = base.outputs[0]
    mul = N.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'; L.new(cur, mul.inputs[0]); L.new(M('MULTIPLY', sd.outputs[0], var), mul.inputs['Scale']); cur = mul.outputs[0]
    for side in ('front', 'back'):
        a = p[side]
        if not a: continue
        im = bpy.data.images.load(f"{PUB}/prints/{a['art']}.png", check_existing=True); asp = im.size[1]/im.size[0]; sx = M('SUBTRACT', s1.outputs[0], a['x']) if side == 'front' else M('SUBTRACT', a['x'], s1.outputs[0])
        cx = N.new('ShaderNodeCombineXYZ'); L.new(M('MULTIPLY_ADD', sx, 1/a['w'], .5), cx.inputs[0]); L.new(M('MULTIPLY_ADD', M('SUBTRACT', pz, a['y']), 1/(a['w']*asp), .5), cx.inputs[1])
        t = N.new('ShaderNodeTexImage'); t.image = im; t.extension = 'CLIP'; L.new(cx.outputs[0], t.inputs[0])
        on = M('MULTIPLY', M('MULTIPLY', t.outputs[1], front), isback if side == 'back' else M('SUBTRACT', 1., isback)); mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L.new(M('MULTIPLY', on, .95), mx.inputs[0]); L.new(cur, mx.inputs[6]); mx.inputs[7].default_value = lin(col['ink']); cur = mx.outputs[2]
    L.new(cur, bs.inputs['Base Color'])
    kn = N.new('ShaderNodeTexImage'); kn.image = bpy.data.images.load('/tmp/knit-h.png', check_existing=True); kn.image.colorspace_settings.name = 'Non-Color'; mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (62, 62, 1); L.new(u1.outputs[0], mp.inputs[0]); L.new(mp.outputs[0], kn.inputs[0])
    b1 = N.new('ShaderNodeBump'); b1.inputs['Strength'].default_value = .5; b1.inputs['Distance'].default_value = .0008; L.new(kn.outputs[0], b1.inputs['Height']); b2 = N.new('ShaderNodeBump'); b2.inputs['Strength'].default_value = .8; b2.inputs['Distance'].default_value = .0022; L.new(sd.outputs[1], b2.inputs['Height']); L.new(b1.outputs[0], b2.inputs['Normal']); L.new(b2.outputs[0], bs.inputs['Normal']); return m
def simple(n, c, r, me=0.):
    m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = c; b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = me; return m
def label():
    m = simple('label', (0, 0, 0, 1), .7); t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(PUB+'/textures/label.png', check_existing=True); m.node_tree.links.new(t.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Base Color']); return m
def garment(slug, ci=0, pose='worn', loc=(0, 0, 0), rot=(0, 0, 0), hanger=None):
    p = CAT[slug]; col = p['colors'][ci]; pose = 'hanger' if p['kind'] == 'tote' else pose; e = bpy.data.objects.new('e', None); bpy.context.scene.collection.objects.link(e); objs = []
    files = [f"{GLB}/{p['kind']}-{pose}.glb"]+([GLB+'/hanger.glb'] if (hanger if hanger is not None else pose == 'hanger' and p['kind'] != 'tote') else [])
    for f in files:
        bpy.ops.import_scene.gltf(filepath=f)
        for o in list(bpy.context.selected_objects):
            o.parent = e; objs.append(o); n = o.data.name.split('.')[0]
            mt = {'fabric': lambda: fabric(p, col), 'label': label, 'cord': lambda: simple('cord', lin(col['ink'] if col['name'] != 'Stone' else '#E9E4D8'), .9), 'metal': lambda: simple('met', (.7, .68, .64, 1), .25, 1.), 'wood': lambda: simple('wood', (.17, .085, .045, 1), .4), 'hook': lambda: simple('hook', (.7, .7, .7, 1), .2, 1.)}[n]()
            o.data.materials.clear(); o.data.materials.append(mt); o.data.shade_smooth() if False else None
            if n in ('wood', 'hook'): o.scale[0] *= .88; o.scale[2] *= .8
            if n == 'fabric' and SUB[0]: s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1
    e.location = loc; e.rotation_euler = rot; return e
def area(loc, tgt, size, energy, c=(1, 1, 1), sy=None):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = energy; l.color = c; l.size = size
    if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    o = bpy.data.objects.new('a', l); o.location = loc; o.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o
def sun(loc, tgt, e, ang=.02, c=(1, .93, .84)):
    l = bpy.data.lights.new('s', 'SUN'); l.energy = e; l.angle = ang; l.color = c; o = bpy.data.objects.new('s', l); o.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o
def camera(loc, tgt, lens=70, f=None, focus=None):
    c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); o.location = loc; o.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera = o
    if f: c.dof.use_dof = True; c.dof.aperture_fstop = f; c.dof.focus_distance = focus or (Vector(tgt)-Vector(loc)).length
    return o
def shoot(path, w, h, s, alpha=False):
    sc = bpy.context.scene; sc.render.resolution_x = w; sc.render.resolution_y = h; sc.cycles.samples = s; sc.render.film_transparent = alpha; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'; sc.render.filepath = '/tmp/shot_%d.png' % os.getpid(); bpy.ops.render.render(write_still=True)
    from PIL import Image; os.makedirs(os.path.dirname(path), exist_ok=True); Image.open(sc.render.filepath).save(path, quality=84, method=6)
