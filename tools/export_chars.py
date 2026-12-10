import bpy, sys
args = sys.argv[sys.argv.index('--')+1:]
out, pairs = args[0], args[1:]   # pairs: MeshName=outfile
for p in pairs:
    mesh, fn = p.split('=')
    bpy.ops.object.select_all(action='DESELECT')
    m = bpy.data.objects[mesh]; m.select_set(True)
    if m.parent: m.parent.select_set(True)
    bpy.context.view_layer.objects.active = m.parent or m
    bpy.ops.export_scene.gltf(filepath=f'{out}/{fn}', use_selection=True, export_format='GLB',
        export_animations=True, export_animation_mode='ACTIONS', export_image_format='AUTO', export_yup=True)
    print("EXPORTED", fn)
