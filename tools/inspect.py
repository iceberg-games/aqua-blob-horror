import bpy
from collections import Counter
print("=== FILE", bpy.data.filepath)
c=Counter()
for o in bpy.data.objects:
    c[o.type]+=1
print(c)
mats=Counter()
for o in bpy.data.objects:
    if o.type=='MESH':
        for s in o.material_slots:
            if s.material: mats[s.material.name]+=1
print("mats",mats)
for o in bpy.data.objects:
    if o.type in ('ARMATURE',) or (o.type=='MESH' and len(bpy.data.objects)<40) or o.type=='EMPTY' and len(bpy.data.objects)<40:
        print(o.name,o.type,tuple(round(v,2) for v in o.dimensions), o.parent.name if o.parent else None, [m.type for m in o.modifiers])
print("actions",[(a.name, a.frame_range[:]) for a in bpy.data.actions])
print("images",[(i.name,i.filepath,i.size[:]) for i in bpy.data.images])
print("collections",[(cl.name,len(cl.objects)) for cl in bpy.data.collections])
print("scene fps",bpy.context.scene.render.fps)
