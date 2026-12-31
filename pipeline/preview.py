import sys,numpy as np,bpy,math
# quick clay preview: preview.py out.png a.npz b.npz ...
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
for i,f in enumerate(sys.argv[2:]):
    d=np.load(f)
    for j,(rot) in enumerate((0,math.pi,math.pi/3)):
        me=bpy.data.meshes.new('m');me.from_pydata(d['v'].tolist(),[],d['t'].tolist());me.shade_smooth();o=bpy.data.objects.new('m',me);sc.collection.objects.link(o)
        o.location=((i*3+j)*1.0,0,0);o.rotation_euler[2]=rot
        s=o.modifiers.new('s','SOLIDIFY');s.thickness=.002
        m=bpy.data.materials.new('c');m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.5,.48,.45,1);m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.9;me.materials.append(m)
N=len(sys.argv[2:])*3
c=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',c);sc.collection.objects.link(co);c.type='ORTHO';c.ortho_scale=N*1.0;co.location=((N-1)/2,-5,-.33);co.rotation_euler=(math.pi/2,0,0);sc.camera=co
l=bpy.data.lights.new('k','AREA');l.size=2;l.energy=500;lo=bpy.data.objects.new('k',l);lo.location=(-3,-3,2.5);lo.rotation_euler=(math.radians(55),0,math.radians(-50));sc.collection.objects.link(lo)
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.35,.35,1)
sc.render.engine='CYCLES';sc.cycles.samples=16;sc.cycles.use_denoising=True;sc.view_settings.view_transform='Standard'
sc.render.resolution_x=min(2000,600*N);sc.render.resolution_y=int(sc.render.resolution_x*1.05/N);sc.render.filepath=sys.argv[1];bpy.ops.render.render(write_still=True)
