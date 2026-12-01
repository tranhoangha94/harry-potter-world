"""School-wizard player for wand-fps.

Body mesh: "Human Basemeshes" by pistachio (male), CC0.
https://opengameart.org/content/human-basemeshes
Licence: https://creativecommons.org/publicdomain/zero/1.0/

The naked male basemesh is posed (arms down, feet under the hips), scaled to
1.72 m and faced +Y. Clothes, hair, glasses and the wand are added after that.
The face is sculpted on the blank head: no scar, no borrowed likeness.

Faces +Y in Blender. glTF +Y-up turns that into three.js -Z.
Rig: root at the feet; body origin at the feet; head / armL / armR children of
body; legL / legR children of root; wand and wandTip children of armR.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())

BLEND = r"D:\GameProjects\HarryPotter\wand-fps\scripts\blender\_src\basemeshes\Human Basemeshes.blend"
PREVIEW = r"D:\GameProjects\HarryPotter\wand-fps\scripts\blender\_src"

TARGET_H = 1.72


def world_co(obj, index):
    return obj.matrix_world @ obj.data.vertices[index].co


def bounds_of(obj):
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for v in obj.data.vertices:
        w = obj.matrix_world @ v.co
        lo = Vector(map(min, lo, w))
        hi = Vector(map(max, hi, w))
    return lo, hi


def dominant_names(obj):
    names = [g.name for g in obj.vertex_groups]
    out = []
    for v in obj.data.vertices:
        best_n, best_w = 'body', 0.0
        for g in v.groups:
            if g.weight > best_w:
                best_w = g.weight
                best_n = names[g.group]
        out.append(best_n)
    return out


def kind_of(name):
    if name in ('head',):
        return 'head'
    if name in ('neck',):
        return 'neck'
    if name.startswith(('f_', 'thumb', 'palm')):
        return 'arm'
    base = name.split('.')[0]
    if base in ('shoulder', 'upper_arm', 'forearm', 'hand'):
        return 'arm'
    if base in ('thigh', 'shin', 'foot', 'toe'):
        return 'leg'
    return 'body'


def side_of(name):
    if name.endswith('.L'):
        return 'L'
    if name.endswith('.R'):
        return 'R'
    return ''


def apply_active(obj):
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT')
    obj.hide_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def rotate_indices(obj, indices, pivot, angle, axis='Y'):
    """Rotate world-space vertices around a world pivot. Object transform stays put."""
    if not indices or abs(angle) < 1e-5:
        return
    rot = Matrix.Rotation(angle, 4, axis)
    mw = obj.matrix_world.copy()
    imw = mw.inverted()
    for i in indices:
        w = mw @ obj.data.vertices[i].co
        obj.data.vertices[i].co = imw @ (pivot + rot @ (w - pivot))
    obj.data.update()


def hang_limb(obj, indices, pivot, outward):
    """Swing a limb in the XZ plane until it points mostly down, a little outward."""
    if len(indices) < 3:
        return 0.0
    acc = Vector()
    mw = obj.matrix_world
    for i in indices:
        acc += mw @ obj.data.vertices[i].co
    center = acc / len(indices)
    cur = center - pivot
    cur_xz = Vector((cur.x, 0.0, cur.z))
    tgt = Vector((outward, 0.0, -1.0))
    if cur_xz.length < 1e-5:
        return 0.0
    # Signed angle from cur_xz to tgt around +Y.
    cross_y = cur_xz.x * tgt.z - cur_xz.z * tgt.x
    dot = cur_xz.normalized().dot(tgt.normalized())
    angle = math.atan2(cross_y, dot)
    # Matrix.Rotation uses the right-hand rule. atan2(cross, dot) is the angle
    # FROM cur TO tgt around +Y only if cross matches that rule.
    # R_y(θ): x' = x cos + z sin, z' = -x sin + z cos.
    # A positive θ takes +X toward -Z, which is what the left (+X) arm needs.
    # cross_y = cur.x * tgt.z - cur.z * tgt.x is NEGATIVE of the 2D cross that
    # matches R_y, so flip it.
    angle = -angle
    rotate_indices(obj, indices, pivot, angle, 'Y')
    return angle


def mesh_from_indices(src, indices, name):
    dup = src.copy()
    dup.data = src.data.copy()
    dup.name = name
    dup.data.name = name
    bpy.context.scene.collection.objects.link(dup)
    keep = set(indices)
    bm = bmesh.new()
    bm.from_mesh(dup.data)
    doomed = [v for v in bm.verts if v.index not in keep]
    bmesh.ops.delete(bm, geom=doomed, context='VERTS')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.normal_update()
    bm.to_mesh(dup.data)
    bm.free()
    dup.data.update()
    return dup


def fatten(obj, dist):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * dist
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def assign_mat(obj, m):
    obj.data.materials.clear()
    obj.data.materials.append(m)


def smooth(obj, angle=40):
    apply_active(obj)
    try:
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
    except Exception:
        bpy.ops.object.shade_smooth()


def robe_shell(samples, name, cloth):
    """One bridged tube. samples: list of (z, rx, ry, y_shift)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new()
    n = 16
    rings = []
    for z, rx, ry, y_shift in samples:
        ring = []
        for i in range(n):
            a = (2 * math.pi * i / n) - math.pi / 2
            # Slightly square the shoulders: extra width near the sides.
            widen = 1.0 + 0.18 * (abs(math.cos(a)) ** 2) * max(0.0, (z - 1.15) / 0.35)
            x = math.cos(a) * rx * widen
            y = math.sin(a) * ry + y_shift
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    bm.verts.ensure_lookup_table()
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    assign_mat(obj, cloth)
    smooth(obj, 35)
    return obj


def sculpt_face(obj, head_ids):
    """Original student face on the blank head. Forehead is left bare."""
    pts = [(i, world_co(obj, i)) for i in head_ids]
    if len(pts) < 8:
        return
    lo = Vector((min(p.x for _, p in pts), min(p.y for _, p in pts), min(p.z for _, p in pts)))
    hi = Vector((max(p.x for _, p in pts), max(p.y for _, p in pts), max(p.z for _, p in pts)))
    mid = (lo + hi) * 0.5
    hx = max(1e-4, (hi.x - lo.x) * 0.5)
    hy = max(1e-4, (hi.y - lo.y) * 0.5)
    hz = max(1e-4, (hi.z - lo.z) * 0.5)
    mw = obj.matrix_world
    imw = mw.inverted()
    for i, p in pts:
        rel = p - mid
        nx = rel.x / hx
        ny = rel.y / hy
        nz = rel.z / hz
        # Narrower jaw, so the head reads as a thin teen rather than a heavy adult.
        if nz < -0.05:
            p.x = mid.x + rel.x * (1.0 - 0.10 * min(1.0, (-nz) / 0.8))
        front = ny > 0.15
        # Straight narrow nose. No forehead mark of any kind.
        if front and abs(nx) < 0.16 and -0.05 < nz < 0.28:
            p.y += 0.016 * (1.0 - abs(nx) / 0.16) * (1.0 - abs(nz - 0.08) / 0.34)
        # Eye sockets, slightly deep, not round cartoon discs.
        for sx in (-0.38, 0.38):
            if front and abs(nx - sx) < 0.20 and abs(nz - 0.12) < 0.16:
                p.y -= 0.007 * (1.0 - abs(nx - sx) / 0.20)
        # Soft brow, not a heavy ridge.
        if front and 0.18 < abs(nx) < 0.58 and abs(nz - 0.30) < 0.08:
            p.y += 0.004
        # Thin mouth.
        if front and abs(nx) < 0.28 and abs(nz + 0.28) < 0.07:
            p.y += 0.004
        # Small chin, not a square jaw.
        if front and nz < -0.48 and abs(nx) < 0.22:
            p.y += 0.005
        obj.data.vertices[i].co = imw @ p
    obj.data.update()


def add_ears(head_obj, skin, center, hx, hz):
    bits = []
    for s, tag in ((-1, 'L'), (1, 'R')):
        ear = prim('sphere', f'ear{tag}', loc=(center.x + s * hx * 1.02, center.y - 0.005, center.z - hz * 0.05),
                   scale=(0.012, 0.008, 0.028), m=skin, segments=8, ring_count=6)
        bits.append(ear)
    return bits


def build():
    if not bpy.data.filepath.replace('\\', '/').endswith('Human Basemeshes.blend'):
        bpy.ops.wm.open_mainfile(filepath=BLEND)

    for name in ('basemesh_female', 'basemesh_female_rig', 'Camera', 'Light'):
        o = bpy.data.objects.get(name)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)

    src = bpy.data.objects['basemesh_male']
    apply_active(src)
    if src.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True)
    for mod in list(src.modifiers):
        if mod.type == 'ARMATURE':
            bpy.ops.object.modifier_apply(modifier=mod.name)
    rig = bpy.data.objects.get('basemesh_male_rig')
    if rig:
        bpy.data.objects.remove(rig, do_unlink=True)

    names = dominant_names(src)
    arm_l, arm_r, leg_l, leg_r = [], [], [], []
    for i, name in enumerate(names):
        k = kind_of(name)
        s = side_of(name)
        if k == 'arm' and s == 'L':
            arm_l.append(i)
        elif k == 'arm' and s == 'R':
            arm_r.append(i)
        elif k == 'leg' and s == 'L':
            leg_l.append(i)
        elif k == 'leg' and s == 'R':
            leg_r.append(i)

    def centroid(ids):
        acc = Vector()
        for i in ids:
            acc += world_co(src, i)
        return acc / max(1, len(ids))

    # Shoulder / hip pivots from the bone-end verts (highest arm verts, highest leg verts).
    def top_point(ids, n=8):
        ranked = sorted(ids, key=lambda i: world_co(src, i).z, reverse=True)[:n]
        return centroid(ranked)

    sh_l, sh_r = top_point(arm_l), top_point(arm_r)
    hip_l, hip_r = top_point(leg_l), top_point(leg_r)
    print('BEFORE hang shoulders', [round(c, 3) for c in sh_l], [round(c, 3) for c in sh_r])
    print('BEFORE hands', [round(c, 3) for c in centroid(arm_l)], [round(c, 3) for c in centroid(arm_r)])
    a_l = hang_limb(src, arm_l, sh_l, outward=0.045)
    a_r = hang_limb(src, arm_r, sh_r, outward=-0.045)
    b_l = hang_limb(src, leg_l, hip_l, outward=0.035)
    b_r = hang_limb(src, leg_r, hip_r, outward=-0.035)
    print('ANGLES arm', round(math.degrees(a_l), 1), round(math.degrees(a_r), 1),
          'leg', round(math.degrees(b_l), 1), round(math.degrees(b_r), 1))
    print('AFTER hands', [round(c, 3) for c in centroid(arm_l)], [round(c, 3) for c in centroid(arm_r)])
    print('AFTER feet', [round(c, 3) for c in centroid(leg_l)], [round(c, 3) for c in centroid(leg_r)])

    # Face was -Y. Turn the whole body to +Y, then fit 1.72 m with feet on z = 0.
    apply_active(src)
    src.rotation_euler.z += math.pi
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    lo, hi = bounds_of(src)
    height = hi.z - lo.z
    factor = TARGET_H / height
    src.scale = (factor, factor, factor)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    lo, hi = bounds_of(src)
    shift = Vector((-(lo.x + hi.x) * 0.5, -(lo.y + hi.y) * 0.5, -lo.z))
    for v in src.data.vertices:
        v.co += shift
    src.data.update()
    # Thin the torso and limbs a little. Leave the head so it stays a full teen head.
    names = dominant_names(src)
    head_ids = [i for i, n in enumerate(names) if kind_of(n) == 'head']
    head_z = min(world_co(src, i).z for i in head_ids)
    for v in src.data.vertices:
        if v.co.z < head_z - 0.02:
            v.co.x *= 0.94
    src.data.update()

    apply_active(src)
    sub = src.modifiers.new('sub', 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.modifier_apply(modifier=sub.name)

    names = dominant_names(src)
    head_ids = [i for i, n in enumerate(names) if kind_of(n) == 'head']
    sculpt_face(src, head_ids)

    lo, hi = bounds_of(src)
    print('BODY', [round(c, 3) for c in lo], [round(c, 3) for c in hi],
          'size', [round(c, 3) for c in (hi - lo)], 'verts', len(src.data.vertices))

    # Recompute groups after the transforms. .L is the character's left (-X) now.
    def ids_where(pred):
        return [i for i, n in enumerate(names) if pred(n)]

    head_ids = ids_where(lambda n: kind_of(n) == 'head')
    neck_ids = ids_where(lambda n: kind_of(n) == 'neck')
    arm_l = ids_where(lambda n: kind_of(n) == 'arm' and side_of(n) == 'L')
    arm_r = ids_where(lambda n: kind_of(n) == 'arm' and side_of(n) == 'R')
    leg_l = ids_where(lambda n: kind_of(n) == 'leg' and side_of(n) == 'L')
    leg_r = ids_where(lambda n: kind_of(n) == 'leg' and side_of(n) == 'R')
    body_ids = ids_where(lambda n: kind_of(n) == 'body')

    def cent(ids):
        acc = Vector()
        for i in ids:
            acc += src.data.vertices[i].co
        return acc / max(1, len(ids))

    def highest(ids, n=12):
        ranked = sorted(ids, key=lambda i: src.data.vertices[i].co.z, reverse=True)[:n]
        return cent(ranked)

    neck_pt = highest(neck_ids, 16)
    # Head pivots where the neck meets the skull, and the mesh hangs a few cm below that.
    head_join = max(neck_ids, key=lambda i: src.data.vertices[i].co.z)
    neck_top = src.data.vertices[head_join].co.copy()
    sh_l = highest(arm_l)
    sh_r = highest(arm_r)
    hip_l = highest(leg_l)
    hip_r = highest(leg_r)
    print('JOINTS neck', [round(c, 3) for c in neck_top],
          'shL', [round(c, 3) for c in sh_l], 'shR', [round(c, 3) for c in sh_r],
          'hipL', [round(c, 3) for c in hip_l], 'hipR', [round(c, 3) for c in hip_r])

    skin = mat('player_skin', '#e7c3a4', rough=0.55)
    robe = mat('player_robe', '#1a1822', rough=0.88)
    tie_m = mat('player_tie', '#6e2430', rough=0.75)
    shirt = mat('player_shirt', '#efe8dc', rough=0.7)
    hair_m = mat('player_hair', '#0b0b10', rough=0.72)
    eye_m = mat('player_eye', '#1f6b3a', rough=0.28, emit='#143d22', strength=0.45)
    pupil_m = mat('player_pupil', '#0c0d10', rough=0.3)
    wire = mat('player_wire', '#d5d8e0', rough=0.22, metal=0.85)
    wood = mat('player_wood', '#6b4228', rough=0.55)
    shoe_m = mat('player_shoe', '#141418', rough=0.62)
    lip_m = mat('player_lip', '#a86b62', rough=0.55)
    brow_m = mat('player_brow', '#0b0b10', rough=0.7)
    trouser = mat('player_trouser', '#221f28', rough=0.8)

    # Head overlaps the neck by ~4 cm. Body keeps the whole neck.
    head_keep = set(head_ids)
    for i in neck_ids:
        if src.data.vertices[i].co.z > neck_top.z - 0.045:
            head_keep.add(i)
    head = mesh_from_indices(src, head_keep, 'head')
    assign_mat(head, skin)

    def arm_keep(ids, shoulder):
        keep = set(ids)
        # Pull the sleeve start a few centimetres into the shoulder cap.
        inward = -1 if shoulder.x > 0 else 1
        for i in body_ids + neck_ids:
            p = src.data.vertices[i].co
            if (p - shoulder).length < 0.07 and (p.x - shoulder.x) * inward > -0.01:
                keep.add(i)
        return keep

    arm_l_obj = mesh_from_indices(src, arm_keep(arm_l, sh_l), 'armL')
    arm_r_obj = mesh_from_indices(src, arm_keep(arm_r, sh_r), 'armR')
    assign_mat(arm_l_obj, skin)
    assign_mat(arm_r_obj, skin)

    leg_l_obj = mesh_from_indices(src, leg_l, 'legL')
    leg_r_obj = mesh_from_indices(src, leg_r, 'legR')
    for leg in (leg_l_obj, leg_r_obj):
        assign_mat(leg, trouser)
        shoe = leg.data.materials.append(shoe_m) or 1
        # faces whose verts are all near the ground become the shoe
        for poly in leg.data.polygons:
            zs = [leg.data.vertices[vi].co.z for vi in poly.vertices]
            if max(zs) < 0.09:
                poly.material_index = 1

    neck_keep = set(neck_ids)
    for i in body_ids:
        if src.data.vertices[i].co.z > neck_top.z - 0.08:
            neck_keep.add(i)
    neck = mesh_from_indices(src, neck_keep, 'neck')
    assign_mat(neck, skin)

    # Sleeves: arm shell without the fingers, fattened, tucked into the shoulder.
    def sleeve_ids(ids):
        keep = []
        for i in ids:
            n = names[i]
            if n.startswith(('f_', 'thumb')):
                continue
            keep.append(i)
        return keep

    sleeve_l = mesh_from_indices(src, sleeve_ids(arm_l) + [i for i in arm_keep(arm_l, sh_l) if i not in arm_l], 'sleeveL')
    sleeve_r = mesh_from_indices(src, sleeve_ids(arm_r) + [i for i in arm_keep(arm_r, sh_r) if i not in arm_r], 'sleeveR')
    # The list sum above may have duplicated indices; mesh_from_indices uses a set. Fine.
    fatten(sleeve_l, 0.014)
    fatten(sleeve_r, 0.014)
    assign_mat(sleeve_l, robe)
    assign_mat(sleeve_r, robe)

    # Robe sized from the real body so the shoulders swallow the sleeves.
    def band(z, dz=0.03):
        pts = [src.data.vertices[i].co for i in range(len(src.data.vertices)) if abs(src.data.vertices[i].co.z - z) < dz]
        if len(pts) < 4:
            return None
        return (max(abs(p.x) for p in pts), max(p.y for p in pts), min(p.y for p in pts))

    chest_z = (sh_l.z + hip_l.z) * 0.55 + sh_l.z * 0.0
    chest_z = sh_l.z - 0.18
    waist_z = (sh_l.z + hip_l.z) * 0.5
    chest = band(chest_z) or (0.14, 0.08, -0.08)
    waist = band(waist_z) or (0.12, 0.07, -0.07)
    shoulder_x = max(abs(sh_l.x), abs(sh_r.x)) + 0.07
    samples = [
        (0.105, 0.24, 0.15, 0.01),
        (0.32, 0.20, 0.13, 0.01),
        (hip_l.z, max(0.15, waist[0] + 0.04), 0.12, 0.015),
        (waist_z, waist[0] + 0.025, 0.105, 0.02),
        (chest_z, chest[0] + 0.03, 0.115, 0.025),
        (sh_l.z - 0.02, shoulder_x, 0.12, 0.02),
        (neck_top.z - 0.06, 0.075, 0.065, 0.01),
    ]
    # Keep the tube monotonic in z.
    samples = sorted(samples, key=lambda s: s[0])
    robe_obj = robe_shell(samples, 'robe', robe)

    # White collar, shirt panel, red tie — clothes on the chest, not a second body.
    collar = prim('torus', 'collar', loc=(0, 0.01, neck_top.z - 0.03), scale=(1.05, 0.9, 1),
                  m=shirt, major_radius=0.062, minor_radius=0.012, major_segments=16, minor_segments=5)
    shirt_panel = prim('cube', 'shirt', loc=(0, chest[1] + 0.02, chest_z + 0.02),
                       scale=(0.032, 0.006, 0.045), m=shirt, smooth=False)
    knot = prim('cube', 'knot', loc=(0, chest[1] + 0.028, chest_z + 0.055),
                scale=(0.016, 0.007, 0.012), m=tie_m, smooth=False)
    tie = prim('cube', 'tie', loc=(0, chest[1] + 0.03, chest_z - 0.01),
               scale=(0.012, 0.006, 0.055), m=tie_m, smooth=False)

    # Hair shell over the cranium only. The forehead skin stays visible.
    hair = mesh_from_indices(src, head_ids, 'hair')
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    hlo = Vector((1e9,) * 3)
    hhi = Vector((-1e9,) * 3)
    for v in bm.verts:
        hlo = Vector(map(min, hlo, v.co))
        hhi = Vector(map(max, hhi, v.co))
    hmid = (hlo + hhi) * 0.5
    doomed = []
    for v in bm.verts:
        rel = v.co - hmid
        # Drop the face and the forehead so bare skin shows. Keep the skull and the back.
        if rel.y > 0.01 and rel.z < hhi.z - 0.045:
            doomed.append(v)
        else:
            v.co = hmid + rel * Vector((1.08, 1.10, 1.06))
            if rel.z > 0.02:
                v.co.z += 0.012
    bmesh.ops.delete(bm, geom=doomed, context='VERTS')
    bm.normal_update()
    bm.to_mesh(hair.data)
    bm.free()
    assign_mat(hair, hair_m)

    tufts = []
    tuft_specs = [
        (0.00, 0.01, 0.10, -0.5, 0.0),
        (-0.045, -0.01, 0.09, -0.3, 0.5),
        (0.05, 0.00, 0.09, -0.25, -0.55),
        (0.02, -0.04, 0.095, 0.35, 0.2),
        (-0.03, 0.035, 0.07, -0.9, 0.15),
        (0.035, 0.03, 0.065, -0.85, -0.25),
        (0.0, -0.05, 0.08, 0.6, 0.1),
        (-0.06, -0.02, 0.05, 0.2, 0.8),
    ]
    for i, (x, y, z, rx, rz) in enumerate(tuft_specs):
        tufts.append(prim('cone', f'tuft{i}', loc=(hmid.x + x, hmid.y + y, hmid.z + z),
                          rot=(math.degrees(rx), 0, math.degrees(rz)),
                          scale=(1, 1, 1), m=hair_m, vertices=5, depth=0.09, radius1=0.022, radius2=0))

    # Eyes sit in the sockets. Round wire glasses. No scar on the forehead.
    eye_z = hmid.z + (hhi.z - hlo.z) * 0.06
    eye_y = hhi.y + 0.004
    eye_x = (hhi.x - hlo.x) * 0.18
    features = []
    for s, tag in ((-1, 'L'), (1, 'R')):
        features.append(prim('sphere', f'eye{tag}', loc=(s * eye_x, eye_y, eye_z),
                             scale=(0.011, 0.008, 0.010), m=eye_m, segments=10, ring_count=8))
        features.append(prim('sphere', f'pupil{tag}', loc=(s * eye_x, eye_y + 0.006, eye_z),
                             scale=(0.005, 0.004, 0.005), m=pupil_m, segments=8, ring_count=6))
        features.append(prim('torus', f'lens{tag}', loc=(s * eye_x, eye_y + 0.004, eye_z),
                             rot=(90, 0, 0), scale=(1, 1, 1), m=wire,
                             major_radius=0.024, minor_radius=0.0022, major_segments=16, minor_segments=5))
        features.append(prim('cube', f'temple{tag}', loc=(s * (eye_x + 0.028), eye_y - 0.03, eye_z + 0.004),
                             scale=(0.002, 0.028, 0.002), m=wire, smooth=False))
        features.append(prim('cube', f'brow{tag}', loc=(s * eye_x, eye_y - 0.002, eye_z + 0.02),
                             rot=(0, 0, -8 * s), scale=(0.016, 0.003, 0.003), m=brow_m, smooth=False))
    features.append(prim('cube', 'bridge', loc=(0, eye_y + 0.002, eye_z + 0.002),
                         scale=(0.012, 0.002, 0.002), m=wire, smooth=False))
    features.append(prim('cube', 'mouth', loc=(0, hhi.y + 0.002, hmid.z - (hhi.z - hlo.z) * 0.22),
                         scale=(0.014, 0.004, 0.004), m=lip_m, smooth=False))
    features.extend(add_ears(head, skin, hmid, (hhi.x - hlo.x) * 0.5, (hhi.z - hlo.z) * 0.5))

    # Right hand holds the wand. armR is +X (character's right, three.js +X).
    hand_r = [i for i in arm_r if names[i].startswith(('hand', 'palm', 'f_', 'thumb')) or names[i].startswith('hand')]
    if not hand_r:
        hand_r = sorted(arm_r, key=lambda i: src.data.vertices[i].co.z)[:20]
    hand_c = cent(hand_r)
    # Rest pose: wand continues out of the lowered hand, a little forward (+Y).
    # The game raises the whole arm with rotation.x; do not pre-rotate armR.
    direction = Vector((0.02, 0.28, -0.96)).normalized()
    length = 0.34
    grip = hand_c + Vector((0.0, 0.02, -0.02))
    euler = Vector((0, 0, 1)).rotation_difference(direction).to_euler()
    rot = tuple(math.degrees(a) for a in euler)
    wand = tube('wand', grip + direction * (length * 0.45), 0.007, length, wood, vertices=6, rot=rot)
    knob = prim('sphere', 'knob', loc=grip, scale=(0.014, 0.014, 0.014), m=wood, segments=8, ring_count=6)
    tip_pos = grip + direction * length
    tip = prim('ico', 'wandTip', loc=tip_pos, scale=(0.008, 0.008, 0.008), m=wood, subdivisions=1)

    # Assemble. Body origin stays at the feet until pivot confirms it.
    body = join_into(robe_obj, [neck, collar, shirt_panel, knot, tie], 'body')
    assign_parts_smooth = [body]
    head = join_into(head, [hair, *tufts, *features], 'head')
    arm_l_obj = join_into(arm_l_obj, [sleeve_l], 'armL')
    arm_r_obj = join_into(arm_r_obj, [sleeve_r, wand, knob], 'armR')
    # wandTip stays its own node.
    for o in (body, head, arm_l_obj, arm_r_obj, leg_l_obj, leg_r_obj, tip):
        smooth(o, 40)

    new_coll('player')
    root = tube('root', (0, 0, 0.02), 0.02, 0.012, robe, vertices=6)
    for o in (root, body, head, arm_l_obj, arm_r_obj, leg_l_obj, leg_r_obj, tip):
        _link(o)

    pivot(body, Vector((0, 0, 0)))
    set_parent(body, root)
    pivot(head, Vector((neck_top.x, neck_top.y, neck_top.z)))
    set_parent(head, body)
    pivot(arm_l_obj, Vector((sh_l.x, sh_l.y, sh_l.z)))
    set_parent(arm_l_obj, body)
    pivot(arm_r_obj, Vector((sh_r.x, sh_r.y, sh_r.z)))
    set_parent(arm_r_obj, body)
    pivot(leg_l_obj, Vector((hip_l.x, hip_l.y, hip_l.z)))
    set_parent(leg_l_obj, root)
    pivot(leg_r_obj, Vector((hip_r.x, hip_r.y, hip_r.z)))
    set_parent(leg_r_obj, root)
    pivot(tip, tip_pos)
    set_parent(tip, arm_r_obj)

    src.hide_set(True)
    src.hide_render = True

    # Rest rotations must be identity so the game's rotation.x is not doubled.
    for o in (body, head, arm_l_obj, arm_r_obj, leg_l_obj, leg_r_obj):
        print(o.name, 'loc', [round(c, 3) for c in o.location],
              'rot', [round(math.degrees(a), 2) for a in o.rotation_euler])

    hide_others('player')
    snap(os.path.join(PREVIEW, 'preview_front.png'), (0, 2.7, 0.95), (0, 0, 0.9))
    snap(os.path.join(PREVIEW, 'preview_back.png'), (0, -2.7, 0.95), (0, 0, 0.9))
    snap(os.path.join(PREVIEW, 'preview_side.png'), (2.5, 0.3, 0.95), (0, 0, 0.9))

    info = report('player')
    export_rig('player', 'player.glb')
    lo, hi = _bounds(_objects('player'))
    print('DIMS_M', [round(c, 3) for c in (hi - lo)], 'min', [round(c, 3) for c in lo], 'max', [round(c, 3) for c in hi])
    print('REPORT', info)
    return info


def snap(path, loc, target):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x = 640
    scene.render.resolution_y = 800
    scene.render.filepath = path
    scene.render.film_transparent = False
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    try:
        scene.display.shading.background_type = 'WORLD'
    except Exception:
        pass
    world = scene.world or bpy.data.worlds.new('PreviewWorld')
    scene.world = world
    if world.use_nodes:
        bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None)
        if bg:
            bg.inputs[0].default_value = (0.55, 0.58, 0.54, 1)
    cam_data = bpy.data.cameras.new('PreviewCam')
    cam_data.lens = 50
    cam = bpy.data.objects.new('PreviewCam', cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    print('SNAP', path)


build()
