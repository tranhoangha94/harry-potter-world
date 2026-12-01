"""Every human character: real body, then face and hair, then clothes.

The source is the smoothed CC0 male base already in the open scene
(`male_faced`). Gryffindor colours are the public scarlet-and-gold pair.
Faces stay original: no scar, no actor likeness.
"""
import bpy
import math
import os
from mathutils import Matrix, Vector

MODELS = r"D:\GameProjects\HarryPotter\wand-fps\public\models"


def lin(c):
    c = c.lstrip('#')
    v = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


def mat(name, hexc, rough=0.6, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*lin(hexc), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def collection(name):
    old = bpy.data.collections.get(name)
    if old:
        for o in list(old.objects):
            mesh = o.data if o.type == 'MESH' else None
            bpy.data.objects.remove(o, do_unlink=True)
            if mesh and mesh.users == 0:
                bpy.data.meshes.remove(mesh)
        bpy.data.collections.remove(old)
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def drop_arms(obj):
    """T-pose arms hang beside the ribs. Pivot is the shoulder."""
    for v in obj.data.vertices:
        if abs(v.co.x) < 0.20:
            continue
        side = 1 if v.co.x > 0 else -1
        pivot = Vector((0.18 * side, 0.03, 1.40))
        rot = Matrix.Rotation(side * math.radians(80), 4, 'Y')
        v.co = pivot + rot @ (v.co - pivot)
    obj.data.update()


def shape_body(obj, muscle=1.0, age=0.0, thin=1.0):
    """A little chest and shoulder, then a readable nose, brow, lips and jaw."""
    for v in obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        if 1.16 < z < 1.38 and abs(x) < 0.13 and y > 0.02:
            v.co.y += 0.016 * muscle * (1 - abs(x) / 0.13)
        if 1.30 < z < 1.46 and 0.08 < abs(x) < 0.26:
            v.co.x += math.copysign(0.012 * muscle, x)
        if 0.45 < z < 0.95 and 0.03 < abs(x) < 0.16:
            v.co.x *= 1 + 0.05 * muscle
        v.co.x *= thin
        v.co.y *= 0.92 + 0.08 * thin
        # Nose, brow, lips. Age lengthens the nose and softens the jaw.
        if abs(x) < 0.016 and 1.54 < z < 1.66 and y > 0.03:
            along = 1 - abs(z - (1.585 - age * 0.02)) / 0.055
            v.co.y += 0.045 * max(0, along) * (1 + age * 0.35)
        if 0.018 < abs(x) < 0.055 and 1.615 < z < 1.65 and y > 0.03:
            v.co.y += 0.012
        for side in (-1, 1):
            dx = x - 0.033 * side
            dz = z - 1.60
            if dx * dx + dz * dz < 0.0008 and y > 0.04:
                v.co.y -= 0.014
        if abs(x) < 0.028 and 1.515 < z < 1.55 and y > 0.04:
            v.co.y += 0.018
        if 1.48 < z < 1.55 and abs(x) > 0.035:
            v.co.x *= 0.90 - age * 0.04
    obj.data.update()


def prim(kind, name, col, loc, scale, material, rot=(0, 0, 0)):
    if kind == 'uv':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, location=loc)
    elif kind == 'cone':
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=1, depth=1, location=loc)
    elif kind == 'cyl':
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=1, depth=1, location=loc)
    elif kind == 'torus':
        bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=1, location=loc)
    else:
        bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(rotation=True, scale=True)
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return link(o, col)


def hair(col, colour, kind):
    h = mat(f'{kind}_hair', colour, 0.72)
    cap = prim('uv', 'hair', col, (0, -0.015, 1.655), (0.096, 0.105, 0.085), h)
    # A short cap of hair. The middle of the forehead stays bare skin. No scar, no spikes.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(cap.data)
    drop = [v for v in bm.verts if v.co.z < 1.56 or (v.co.y > 0.04 and v.co.z < 1.64 and abs(v.co.x) < 0.022)]
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='VERTS')
    bm.to_mesh(cap.data)
    bm.free()
    prim('uv', 'lockL', col, (-0.075, -0.01, 1.58), (0.032, 0.036, 0.055), h)
    prim('uv', 'lockR', col, (0.075, -0.01, 1.58), (0.032, 0.036, 0.055), h)
    return cap


def eyes(col, colour, y=0.105):
    e = mat(f'{col.name}_eye', colour, 0.25)
    for side, tag in ((-1, 'L'), (1, 'R')):
        prim('uv', f'eye{tag}', col, (0.033 * side, y, 1.60), (0.012, 0.009, 0.011), e)


def glasses(col, colour, y=0.118, kind='round'):
    g = mat(f'{col.name}_glass', colour, 0.25, 0.8)
    for side in (-1, 1):
        o = ring(f'lens{side}', col, (0.033 * side, y, 1.60), 0.020, 0.0025, g)
        o.rotation_euler.x = math.radians(90)
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(rotation=True)
    prim('cyl', 'bridge', col, (0, y, 1.605), (0.003, 0.003, 0.018), g, rot=(0, math.radians(90), 0))


def robe_shell(src, col, name, colour, z0, z1, inflate, open_front):
    mesh = src.data.copy()
    o = bpy.data.objects.new(name, mesh)
    link(o, col)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    drop = []
    for v in bm.verts:
        if v.co.z < z0 or v.co.z > z1:
            drop.append(v)
            continue
        if open_front and v.co.y > 0.06 and v.co.z > 1.05 and abs(v.co.x) < 0.07:
            drop.append(v)
            continue
        # Hands stay skin: low and out to the side after the arms drop.
        if v.co.z < 0.82 and abs(v.co.x) > 0.16:
            drop.append(v)
    bmesh.ops.delete(bm, geom=drop, context='VERTS')
    for v in bm.verts:
        out = Vector((v.co.x, v.co.y, 0))
        if out.length > 1e-5:
            v.co += out.normalized() * inflate
        else:
            v.co.y += inflate
    bm.to_mesh(mesh)
    bm.free()
    o.data.materials.clear()
    o.data.materials.append(mat(f'{name}_cloth', colour, 0.84))
    return o


def ring(name, col, loc, major, minor, material):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=20, minor_segments=6, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    return link(o, col)


def coat(col, body, name, colour, flare=0.04, open_front=True):
    """Cloak from the neck to the ankles, with sleeves that meet the shoulders."""
    import bmesh
    s = max(stature(body), 0.2) / 1.72
    hem_r = (0.22 + flare) * s
    shoulder_r = 0.17 * s
    bottom = 0.04 * s
    shoulder_z = 1.46 * s
    length = shoulder_z - bottom
    bpy.ops.mesh.primitive_cone_add(
        vertices=28, radius1=hem_r, radius2=shoulder_r, depth=length,
        location=(0.0, 0.0, (shoulder_z + bottom) / 2),
    )
    o = bpy.context.active_object
    o.name = name
    cloth = mat(f'{name}_cloth', colour, 0.86)
    o.data.materials.append(cloth)
    if open_front:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        drop = [v for v in bm.verts if v.co.y > 0.02 * s and v.co.z > 1.16 * s and abs(v.co.x) < 0.032 * s]
        if drop:
            bmesh.ops.delete(bm, geom=drop, context='VERTS')
        bm.to_mesh(o.data)
        bm.free()
    # Collar so the head sits on the cloak instead of floating above it.
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.062 * s, depth=0.16 * s,
        location=(0.0, 0.01 * s, 1.52 * s),
    )
    collar = bpy.context.active_object
    collar.name = 'collar'
    collar.data.materials.append(cloth)
    link(collar, col)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(
            vertices=14, radius1=0.045 * s, radius2=0.075 * s, depth=0.76 * s,
            location=(0.16 * s * side, 0.02 * s, 1.08 * s),
        )
        sleeve = bpy.context.active_object
        sleeve.name = f'sleeve{side}'
        sleeve.data.materials.append(cloth)
        link(sleeve, col)
    return link(o, col)


def bare_head_and_hands(body):
    """The robe covers the body. Only the head, neck and hands stay visible skin."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(body.data)
    drop = [v for v in bm.verts if not (v.co.z > 1.50 or (v.co.z < 0.70 and abs(v.co.x) > 0.12))]
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='VERTS')
    bm.to_mesh(body.data)
    bm.free()


def gryffindor(col, body):
    """Black wizard robe. Gryffindor is only the scarf and the red tie."""
    bare_head_and_hands(body)
    coat(col, body, 'robe', '#141418', flare=0.038, open_front=True)
    white = mat('gryf_shirt', '#f4f0e6', 0.7)
    red = mat('gryf_tie', '#ae0001', 0.6)
    gold = mat('gryf_gold', '#d4a017', 0.4, 0.55)
    prim('cube', 'shirt', col, (0, 0.15, 1.26), (0.04, 0.006, 0.10), white)
    prim('cube', 'tie', col, (0, 0.162, 1.24), (0.016, 0.005, 0.12), red)
    prim('cube', 'knot', col, (0, 0.166, 1.31), (0.024, 0.006, 0.018), red)
    # The scarf wraps the neck. Short tails hang on the chest, beside the tie.
    ring('scarf', col, (0, 0.03, 1.50), 0.08, 0.016, red)
    ring('scarf_gold', col, (0, 0.03, 1.518), 0.082, 0.004, gold)
    for i, x in enumerate((-0.036, 0.036)):
        prim('cube', f'tail{i}', col, (x, 0.185, 1.32), (0.016, 0.006, 0.16), red)
        prim('cube', f'tail_g{i}', col, (x, 0.190, 1.30), (0.018, 0.004, 0.016), gold)
    shoe = mat('gryf_shoe', '#121214', 0.55)
    for side in (-1, 1):
        prim('cube', f'shoe{side}', col, (0.08 * side, 0.05, 0.03), (0.05, 0.11, 0.04), shoe)


def stature(body):
    return max(v.co.z for v in body.data.vertices)


def fit_face(col, body):
    """Hair and glasses are built for a 1.72 m head. Taller bodies shift them up."""
    delta = stature(body) / 1.72
    if abs(delta - 1) < 0.04:
        return
    for o in col.objects:
        if o == body or o.type != 'MESH':
            continue
        for v in o.data.vertices:
            v.co *= delta
        o.location *= delta
        o.data.update()


def wizard_robes(col, body, colour, lining, hem=0.42):
    top = stature(body)
    coat(col, body, 'robe', colour, flare=0.05, open_front=False)
    prim('cone', 'hood', col, (0, -0.02, top * 0.96), (0.13, 0.12, 0.16), mat(f'{col.name}_hood', colour, 0.85))
    ring('trim', col, (0, 0, top * 0.05), 0.16, 0.008, mat(f'{col.name}_trim', lining, 0.4, 0.5))


def professor_clothes(col, body):
    top = stature(body)
    coat(col, body, 'robe', '#3c206c', flare=0.055, open_front=False)
    gold = mat('pr_gold', '#e0b85a', 0.35, 0.75)
    ring('trim', col, (0, 0, top * 0.04), 0.20, 0.01, gold)
    beard = mat('pr_beard', '#f4f1ea', 0.75)
    prim('cone', 'beard', col, (0, 0.10, top * 0.72), (0.09, 0.08, top * 0.32), beard, rot=(math.radians(8), 0, 0))
    hat = mat('pr_hat', '#3c206c', 0.8)
    prim('cyl', 'brim', col, (0, 0, top + 0.01), (0.20, 0.20, 0.018), hat)
    peak = prim('cone', 'peak', col, (0.04, -0.05, top + 0.28), (0.09, 0.08, 0.46), hat)
    for v in peak.data.vertices:
        if v.co.z > top + 0.38:
            v.co.x += 0.07
            v.co.y -= 0.12


def hunch(body):
    for v in body.data.vertices:
        if v.co.z > 1.05:
            v.co.y += (v.co.z - 1.05) * 0.18
            v.co.z -= (v.co.z - 1.05) * 0.06
    body.data.update()


def inferi_rags(col, body):
    top = stature(body)
    coat(col, body, 'rag', '#3a4038', flare=0.012, open_front=True)


def paint(obj, colour):
    obj.data.materials.clear()
    obj.data.materials.append(mat(f'{obj.name}_skin', colour, 0.55))


def finish(col, file_name, decimate=None):
    meshes = [o for o in col.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.active_object
    body.name = 'body'
    body.data.name = 'body'
    if decimate:
        mod = body.modifiers.new('budget', 'DECIMATE')
        mod.ratio = decimate
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for p in body.data.polygons:
        p.use_smooth = True
    path = os.path.join(MODELS, file_name)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
    )
    print({'file': file_name, 'kb': round(os.path.getsize(path) / 1024, 1), 'faces': len(body.data.polygons)})
    return body


def posed_copy(scale=1.0, muscle=1.0, age=0.0, thin=1.0):
    src = bpy.data.objects['male_faced']
    mesh = src.data.copy()
    obj = bpy.data.objects.new('posed', mesh)
    col = collection('_work')
    link(obj, col)
    obj.location = (0, 0, 0)
    drop_arms(obj)
    shape_body(obj, muscle=muscle, age=age, thin=thin)
    zs = [v.co.z for v in obj.data.vertices]
    drop = min(zs)
    height = max(zs) - drop
    factor = (1.72 * scale) / height if height else 1
    for v in obj.data.vertices:
        v.co = ((v.co.x - 0) * factor, v.co.y * factor, (v.co.z - drop) * factor)
    obj.data.update()
    return obj


def build_player():
    col = collection('player')
    body = posed_copy(1.0, muscle=0.85, age=0.0, thin=0.96)
    # posed_copy parked the mesh in _work. Move the object.
    link(body, col)
    paint(body, '#f0c2a0')
    hair(col, '#0b0b10', 'player')
    eyes(col, '#1f6b3a')
    glasses(col, '#d5d8e0')
    fit_face(col, body)
    gryffindor(col, body)
    return finish(col, 'player.glb')


def build_professor():
    col = collection('professor')
    body = posed_copy(1.08, muscle=0.4, age=0.85, thin=0.9)
    link(body, col)
    paint(body, '#e6c2a2')
    hair(col, '#f3f0e8', 'professor')
    eyes(col, '#6a8f9a')
    glasses(col, '#e0b85a', y=0.13)
    fit_face(col, body)
    professor_clothes(col, body)
    return finish(col, 'professor.glb', decimate=0.55)


def build_wizard():
    col = collection('wizard')
    body = posed_copy(1.02, muscle=0.7, age=0.3, thin=0.94)
    link(body, col)
    paint(body, '#c4a890')
    eyes(col, '#80ff9a')
    fit_face(col, body)
    wizard_robes(col, body, '#141419', '#1f3a26')
    return finish(col, 'wizard.glb', decimate=0.55)


def build_boss():
    col = collection('boss')
    body = posed_copy(1.12, muscle=1.25, age=0.45, thin=1.05)
    link(body, col)
    paint(body, '#b09080')
    eyes(col, '#ff3a2a')
    fit_face(col, body)
    wizard_robes(col, body, '#2a0a12', '#b08a3a', hem=0.48)
    return finish(col, 'boss.glb', decimate=0.55)


def build_inferi():
    col = collection('inferi')
    body = posed_copy(1.0, muscle=0.15, age=0.2, thin=0.82)
    link(body, col)
    paint(body, '#6e7a68')
    eyes(col, '#c6e070')
    fit_face(col, body)
    inferi_rags(col, body)
    return finish(col, 'inferi.glb', decimate=0.55)


# Keep the source body out of the collections this script rebuilds.
src = bpy.data.objects['male_faced']
hold = bpy.data.collections.get('human_source') or bpy.data.collections.new('human_source')
if hold.name not in [c.name for c in bpy.context.scene.collection.children]:
    bpy.context.scene.collection.children.link(hold)
for c in list(src.users_collection):
    c.objects.unlink(src)
hold.objects.link(src)

for ob in bpy.data.objects:
    if ob.type == 'MESH' and ob.name != 'male_faced':
        ob.hide_set(True)

build_player()
build_professor()
build_wizard()
build_boss()
build_inferi()
print('PIPELINE DONE')
