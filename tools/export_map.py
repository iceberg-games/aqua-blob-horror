import bpy, json, sys
out = sys.argv[sys.argv.index('--')+1]
COLLIDE = {'M_white','M_floor','M_ceiling','M_trimblue','M_chrome','M_glass','M_window','M_sheet','M_dark','M_base'}
NOCOLLIDE_PREFIX = ('Prop_Cables','Prop_Kelp','Prop_Sand','Prop_Monstera','Glass_Bubbles','Decal_','Prop_Cushions')
scn = bpy.context.scene
# remove lights + markers
for o in list(bpy.data.objects):
    if o.type != 'MESH' or any(s.material and s.material.name.startswith('M_marker') for s in o.material_slots):
        bpy.data.objects.remove(o, do_unlink=True)
# apply modifiers -> mesh
dg = bpy.context.evaluated_depsgraph_get()
for o in bpy.data.objects:
    if o.modifiers:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear(); o.data = me
fish = [o for o in bpy.data.objects if o.users_collection and o.users_collection[0].name=='Fish']
# collision copies
col_objs=[]
for o in bpy.data.objects:
    if o in fish: continue
    mats={s.material.name for s in o.material_slots if s.material}
    if mats and mats <= COLLIDE and not o.name.startswith(NOCOLLIDE_PREFIX) and not o.name.startswith('Ceiling'):
        c=o.copy(); c.data=o.data.copy(); scn.collection.objects.link(c); col_objs.append(c)
def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    bpy.ops.object.join(); j=bpy.context.view_layer.objects.active; j.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    return j
colm = join(col_objs,'COLLISION')
colm.data.materials.clear()
# group visual by material (single-material objects; multi -> split by first mat)
groups={}
for o in list(bpy.data.objects):
    if o in fish or o==colm: continue
    m = o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else 'none'
    if o.name.startswith('OutsideView'): m='OUTSIDE'   # keep windows' outside panes grouped separately
    groups.setdefault(m,[]).append(o)
for m,objs in groups.items():
    join(objs,'VIS_'+m)
for f in fish:
    f.name='FISH_'+f.name
for o in bpy.data.objects: o.select_set(o != colm)
bpy.ops.export_scene.gltf(filepath=out+'/map.glb', use_selection=True, export_format='GLB', export_materials='EXPORT', export_image_format='NONE', export_apply=True, export_yup=True)
bpy.ops.object.select_all(action='DESELECT'); colm.select_set(True)
bpy.ops.export_scene.gltf(filepath=out+'/map_collision.glb', use_selection=True, export_format='GLB', export_materials='NONE', export_normals=False, export_texcoords=False, export_yup=True)
print("GROUPS",{k:len(v) for k,v in groups.items()}, "fish",len(fish),"col tris",sum(len(p.vertices)-2 for p in colm.data.polygons))
