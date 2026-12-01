"""Shared bpy helpers for building the game's characters.

Load at the top of every execute_blender_code call:
    exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())

Conventions: metres, +Z up, characters FACE +Y in Blender (glTF turns that into -Z in three.js,
which is the game's forward). Rig parts are separate named objects with their origin at the joint:
body, head, armL, armR, legL, legR (humanoids); legs are named leg0..leg7 for the spider.
"""
import bpy, math, os, random
from mathutils import Vector

exec(open(r"C:/Users/ADMIN/.claude/skills/blender-threejs-assets/scripts/check_and_fix.py", encoding="utf8").read(), globals())

MODELS = r"D:/GameProjects/HarryPotter/wand-fps/public/models"
os.makedirs(MODELS, exist_ok=True)


def lin(c):
    c = c.lstrip('#')
    v = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


def mat(name, hexc, rough=0.7, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*lin(hexc), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = strength
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    return m


_STATE = {'coll': None}


def new_coll(name):
    old = bpy.data.collections.get(name)
    if old:
        for o in list(old.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(old)
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    _STATE['coll'] = c
    return c


def _link(o):
    for c in list(o.users_collection):
        c.objects.unlink(o)
    _STATE['coll'].objects.link(o)


_OPS = {
    'cube': lambda **k: bpy.ops.mesh.primitive_cube_add(**k),
    'sphere': lambda **k: bpy.ops.mesh.primitive_uv_sphere_add(**k),
    'ico': lambda **k: bpy.ops.mesh.primitive_ico_sphere_add(**k),
    'cyl': lambda **k: bpy.ops.mesh.primitive_cylinder_add(**k),
    'cone': lambda **k: bpy.ops.mesh.primitive_cone_add(**k),
    'torus': lambda **k: bpy.ops.mesh.primitive_torus_add(**k),
    'plane': lambda **k: bpy.ops.mesh.primitive_plane_add(**k),
}


def prim(kind, name, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), m=None, parent=None, smooth=True, **kw):
    _OPS[kind](location=loc, rotation=[math.radians(r) for r in rot], **kw)
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    o.scale = scale
    _link(o)
    if m:
        o.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    if smooth:
        try:
            bpy.ops.object.shade_auto_smooth(angle=math.radians(40))
        except Exception:
            bpy.ops.object.shade_smooth()
    else:
        bpy.ops.object.shade_flat()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if parent:
        set_parent(o, parent)
    return o


def set_parent(o, p):
    mw = o.matrix_world.copy()
    o.parent = p
    o.matrix_world = mw


def pivot(o, at):
    """Move an object's origin to a world point (its joint) without moving the geometry."""
    sc = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = at
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = sc


def join_into(target, others, name=None):
    bpy.ops.object.select_all(action='DESELECT')
    for x in others:
        x.select_set(True)
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    if others:
        bpy.ops.object.join()
    if name:
        target.name = name
        target.data.name = name
    return target


def jitter(o, amt, seed=1, zmin=-1e9):
    r = random.Random(seed)
    for v in o.data.vertices:
        if v.co.z >= zmin:
            v.co += Vector((r.uniform(-amt, amt), r.uniform(-amt, amt), r.uniform(-amt, amt)))


def tri_count(coll_name):
    return _tris([o for o in bpy.data.collections[coll_name].all_objects if o.type == 'MESH'])


def export_rig(coll_name, file_name):
    """Export a collection (keeping the part hierarchy) as GLB into public/models."""
    coll = bpy.data.collections[coll_name]
    coll.hide_viewport = False
    coll.hide_render = False
    bpy.context.view_layer.update()
    objs = [o for o in coll.all_objects if o.type == 'MESH']
    if not objs:
        raise RuntimeError(f'{coll_name} has no meshes')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(MODELS, file_name)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_draco_mesh_compression_enable=False,
        export_cameras=False,
        export_lights=False,
    )
    kb = round(os.path.getsize(path) / 1024, 1)
    print({'file': path, 'kb': kb, 'tris': tri_count(coll_name)})
    return kb


def hide_others(keep):
    for c in bpy.context.scene.collection.children:
        c.hide_viewport = c.name != keep
        c.hide_render = c.name != keep
