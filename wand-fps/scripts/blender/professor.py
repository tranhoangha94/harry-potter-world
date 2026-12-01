"""Giáo sư Aurelia Vance — quest giver. Faces +Y. Rig parts: body, head, armL, armR."""
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())

new_coll('professor')
hide_others('professor')
robe = mat('pr_robe', '#3a2462', rough=0.85)
inner = mat('pr_inner', '#1e1630', rough=0.8)
trim = mat('pr_trim', '#d0aa4c', rough=0.3, metal=0.85)
skin = mat('pr_skin', '#dcb59a', rough=0.55)
hair = mat('pr_hair', '#c4c2c0', rough=0.75)
book = mat('pr_book', '#5a1a1a', rough=0.6)
page = mat('pr_page', '#efe4c6', rough=0.9)
glass = mat('pr_glass', '#d0aa4c', rough=0.25, metal=0.9)

root = prim('cyl', 'professor', loc=(0, 0, 0.03), scale=(0.5, 0.45, 0.03), m=inner, vertices=20)

skirt = prim('cone', 'skirt', loc=(0, 0, 0.66), scale=(0.5, 0.45, 1.3), m=robe, vertices=22, depth=1, radius1=1, radius2=0.42)
jitter(skirt, 0.008, 2, zmin=-0.45)
bp = [
    prim('cone', 'front', loc=(0, 0.06, 0.6), scale=(0.2, 0.42, 1.15), m=inner, vertices=12, depth=1, radius1=1, radius2=0.35),
    prim('cyl', 'chest', loc=(0, 0, 1.36), scale=(0.2, 0.15, 0.3), m=robe, vertices=14),
    prim('sphere', 'shoulders', loc=(0, 0, 1.58), scale=(0.27, 0.18, 0.09), m=robe, segments=14, ring_count=8),
    prim('torus', 'collar', loc=(0, 0.01, 1.63), scale=(0.15, 0.13, 0.4), m=trim, major_radius=1, minor_radius=0.18, major_segments=18, minor_segments=4),
    prim('cyl', 'neck', loc=(0, 0.01, 1.68), scale=(0.05, 0.05, 0.05), m=skin, vertices=10),
    prim('torus', 'belt', loc=(0, 0, 1.08), scale=(0.215, 0.17, 0.4), m=trim, major_radius=1, minor_radius=0.12, major_segments=18, minor_segments=4),
]
for i in range(4):
    bp.append(prim('sphere', f'btn{i}', loc=(0, 0.155, 1.2 + i * 0.1), scale=(0.015, 0.01, 0.015), m=trim, segments=8, ring_count=6))
body = join_into(skirt, bp, 'body')
pivot(body, (0, 0, 1.0))
set_parent(body, root)

face = prim('sphere', 'face', loc=(0, 0.01, 1.82), scale=(0.11, 0.12, 0.13), m=skin, segments=16, ring_count=12)
hp = [
    prim('sphere', 'nose', loc=(0, 0.125, 1.8), scale=(0.015, 0.025, 0.025), m=skin, segments=8, ring_count=6),
    prim('sphere', 'hairback', loc=(0, -0.05, 1.87), scale=(0.12, 0.1, 0.115), m=hair, segments=14, ring_count=10),
    prim('sphere', 'bun', loc=(0, -0.13, 1.84), scale=(0.07, 0.06, 0.07), m=hair, segments=12, ring_count=8),
    prim('torus', 'lensL', loc=(-0.042, 0.115, 1.835), rot=(90, 0, 0), scale=(0.026, 0.026, 0.026), m=glass, major_radius=1, minor_radius=0.15, major_segments=12, minor_segments=4),
    prim('torus', 'lensR', loc=(0.042, 0.115, 1.835), rot=(90, 0, 0), scale=(0.026, 0.026, 0.026), m=glass, major_radius=1, minor_radius=0.15, major_segments=12, minor_segments=4),
    prim('cyl', 'brim', loc=(0, 0, 1.94), scale=(0.33, 0.33, 0.012), m=robe, vertices=24),
    prim('torus', 'band', loc=(0, 0, 1.975), scale=(0.155, 0.155, 0.25), m=trim, major_radius=1, minor_radius=0.15, major_segments=18, minor_segments=4),
]
hat = prim('cone', 'hat', loc=(0, 0, 2.22), scale=(0.16, 0.16, 0.56), m=robe, vertices=16, depth=1)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.subdivide(number_cuts=4)
bpy.ops.object.mode_set(mode='OBJECT')
for v in hat.data.vertices:
    t = max(0.0, (v.co.z - 2.15) / 0.35)
    v.co.y -= t * t * 0.18  # tip droops backwards
hp.append(hat)
head = join_into(face, hp, 'head')
pivot(head, (0, 0.01, 1.7))
set_parent(head, body)

for side in (-1, 1):
    x = 0.27 * side
    sl = prim('cone', 'sleeve', loc=(x, 0.0, 1.36), scale=(0.075, 0.075, 0.48), m=robe, vertices=12, depth=1, radius1=1.6, radius2=0.9)
    ap = [
        prim('torus', 'cuff', loc=(x, 0, 1.12), scale=(0.12, 0.12, 0.4), m=trim, major_radius=1, minor_radius=0.12, major_segments=14, minor_segments=4),
        prim('sphere', 'hand', loc=(x, 0.01, 1.04), scale=(0.04, 0.05, 0.055), m=skin, segments=10, ring_count=6),
    ]
    if side > 0:
        ap.append(prim('cube', 'book', loc=(x, 0.09, 1.0), scale=(0.09, 0.12, 0.025), rot=(0, 70, 0), m=book))
        ap.append(prim('cube', 'pages', loc=(x + 0.004, 0.09, 1.0), scale=(0.08, 0.11, 0.02), rot=(0, 70, 0), m=page))
    arm = join_into(sl, ap, 'armL' if side < 0 else 'armR')
    pivot(arm, (x, 0, 1.58))
    set_parent(arm, body)

print(report('professor'))
export_rig('professor', 'professor.glb')
