"""Giáo sư, tạo hình cụ Dumbledore: ông già cao, râu bạc dài, kính nửa vành, mũ chóp lệch.

Mặt là khuôn phù thủy già tự vẽ (mũi dài, mày rậm, mắt xanh nhạt), không phải mặt diễn viên.
Faces +Y. Rig: body, head, armL, armR, legL, legR. Head turns from the chin; the book stays on armR.
"""
import bmesh

exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/anatomy.py", encoding="utf8").read())

f = frame(1.86, broad=0.94)
robe = mat('pr_robe', '#3c206c', rough=0.82)
inner = mat('pr_inner', '#17263f', rough=0.8)
trim = mat('pr_trim', '#e0b85a', rough=0.28, metal=0.9)
skin = mat('pr_skin', '#e6c2a2', rough=0.58)
hair = mat('pr_hair', '#f4f1ea', rough=0.72)
book = mat('pr_book', '#5c3a22', rough=0.65)
page = mat('pr_page', '#efe4c6', rough=0.9)
glass = mat('pr_glass', '#e0b85a', rough=0.22, metal=0.92)
eye = mat('pr_eye', '#6aafd4', rough=0.3)
pupil = mat('pr_pupil', '#1a1c22', rough=0.35)
brow = mat('pr_brow', '#2a241c', rough=0.7)
lip = mat('pr_lip', '#b07a72', rough=0.45)
boot = mat('pr_boot', '#241c18', rough=0.55)
head_h = f['head']


def half_lens(name, loc):
    """Gold half-moon: the lower arc only, so the eye looks over the frame."""
    lens = prim('torus', name, loc=loc, rot=(80, 0, 0), m=glass,
                major_radius=0.028, minor_radius=0.0034, major_segments=14, minor_segments=4)
    bm = bmesh.new()
    bm.from_mesh(lens.data)
    bm.verts.ensure_lookup_table()
    for v in list(bm.verts):
        if v.co.z > 0.002:
            bm.verts.remove(v)
    bm.to_mesh(lens.data)
    bm.free()
    lens.data.update()
    return lens


new_coll('professor')
hide_others('professor')

root = tube('professor', (0, 0, 0.01), 0.05, 0.02, inner, vertices=6)
chest = prim('sphere', 'ribs', loc=(0, 0.03, f['chest_z']), scale=(f['chest_r'], f['chest_r'] * 0.8, head_h * 0.62), m=robe, segments=14, ring_count=8)
parts = [
    prim('sphere', 'hips', loc=(0, 0, f['hip_z']), scale=(f['hip_r'], f['hip_r'] * 0.78, 0.07), m=inner, segments=12, ring_count=6),
    tube('waist', (0, 0.02, f['waist_z']), f['waist_r'], 0.1, robe, vertices=12),
    prim('sphere', 'shoulders', loc=(0, 0.02, f['shoulder_z']), scale=(f['shoulder_x'] + 0.02, 0.1, 0.045), m=robe, segments=12, ring_count=6),
    tube('neck', (0, 0.04, f['neck']), 0.042, f['chin'] - f['neck'], skin, vertices=8),
    prim('cone', 'skirt', loc=(0, 0.02, (f['waist_z'] + 0.06) * 0.5), scale=(1, 0.82, 1), m=inner,
         vertices=14, depth=f['waist_z'] - 0.04, radius1=f['hip_r'] + 0.08, radius2=f['waist_r']),
    prim('cone', 'placket', loc=(0, 0.06, f['chest_z'] - 0.04), scale=(1, 0.65, 1), m=inner,
         vertices=8, depth=0.46, radius1=0.07, radius2=0.04),
    prim('torus', 'belt', loc=(0, 0.025, f['waist_z']), scale=(1, 0.82, 1), m=trim,
         major_radius=f['waist_r'] + 0.014, minor_radius=0.011, major_segments=14, minor_segments=5),
    block('buckle', (0, f['waist_r'] + 0.04, f['waist_z']), (0.05, 0.014, 0.038), trim),
]
parts.extend(_open_cape(f, robe, trim, 0.04, f['shoulder_x'] + 0.12))
# A small moon and a few stars on the chest — the robe's own pattern, not a copied print.
parts.append(prim('torus', 'moon', loc=(0.06, f['chest_r'] * 0.85, f['chest_z'] + 0.04), rot=(80, 0, 0), m=trim,
                  major_radius=0.018, minor_radius=0.0035, major_segments=10, minor_segments=4))
for i, (x, z) in enumerate(((-0.05, 0.08), (0.02, 0.1), (-0.02, 0.0), (0.07, -0.02), (-0.06, -0.06))):
    parts.append(prim('sphere', f'star{i}', loc=(x, f['chest_r'] + 0.01, f['chest_z'] + z),
                      scale=(0.008, 0.006, 0.008), m=trim, segments=6, ring_count=4))
body = join_into(chest, parts, 'body')
pivot(body, (0, 0, f['waist_z']))
set_parent(body, root)

cranium, face_bits = _face(f, skin, eye, brow, lip, y=0.025, ears=True)
gap = head_h * 0.16
beard_top = f['mouth'] - 0.01
beard_tip = f['waist_z'] - 0.08
beard = prim('cone', 'beard', loc=(0, 0.2, (beard_top + beard_tip) * 0.5), rot=(180, 0, 0), m=hair,
             vertices=12, depth=beard_top - beard_tip, radius1=0.1, radius2=0.02)
for v in beard.data.vertices:
    v.co.x *= 0.88
beard.data.update()
face_bits.append(beard)
for i in range(4):
    face_bits.append(prim(
        'cone', f'strand{i}',
        loc=((i - 1.5) * 0.022, 0.22, beard_tip + 0.22),
        rot=(172, 0, (i - 1.5) * 5), m=hair,
        vertices=5, depth=0.4, radius1=0.012, radius2=0.003,
    ))
face_bits.extend([
    prim('sphere', 'moustL', loc=(-0.016, head_h * 0.46, f['mouth'] + 0.006), scale=(0.022, 0.014, 0.012), m=hair, segments=8, ring_count=5),
    prim('sphere', 'moustR', loc=(0.016, head_h * 0.46, f['mouth'] + 0.006), scale=(0.022, 0.014, 0.012), m=hair, segments=8, ring_count=5),
    block('longnose', (0, head_h * 0.5, (f['brow'] + f['nose']) * 0.5), (0.012, 0.014, head_h * 0.26), skin),
    prim('sphere', 'droop', loc=(0, head_h * 0.54, f['nose'] - 0.012), scale=(0.014, 0.016, 0.013), m=skin, segments=8, ring_count=5),
    block('wbrowL', (-gap, head_h * 0.42, f['eye'] + 0.02), (0.055, 0.014, 0.014), hair, rot=(0, 0, -14)),
    block('wbrowR', (gap, head_h * 0.42, f['eye'] + 0.02), (0.055, 0.014, 0.014), hair, rot=(0, 0, 14)),
    prim('sphere', 'pupL', loc=(-gap, head_h * 0.44, f['eye']), scale=(0.006, 0.004, 0.006), m=pupil, segments=6, ring_count=4),
    prim('sphere', 'pupR', loc=(gap, head_h * 0.44, f['eye']), scale=(0.006, 0.004, 0.006), m=pupil, segments=6, ring_count=4),
    prim('sphere', 'haircap', loc=(0, -0.01, f['crown'] - head_h * 0.2), scale=(head_h * 0.42, head_h * 0.4, head_h * 0.26), m=hair, segments=12, ring_count=8),
    prim('sphere', 'sideL', loc=(-head_h * 0.3, 0.0, f['eye'] - 0.02), scale=(0.02, 0.025, 0.07), m=hair, segments=8, ring_count=5),
    prim('sphere', 'sideR', loc=(head_h * 0.3, 0.0, f['eye'] - 0.02), scale=(0.02, 0.025, 0.07), m=hair, segments=8, ring_count=5),
])
for i, x in enumerate((-0.055, -0.02, 0.02, 0.055)):
    face_bits.append(prim(
        'cone', f'lock{i}',
        loc=(x, -0.07, f['crown'] - 0.2), rot=(12, 0, 0), m=hair,
        vertices=5, depth=0.36, radius1=0.008, radius2=0.02,
    ))
face_bits.append(half_lens('lensL', (-gap, 0.158, f['eye'] - 0.034)))
face_bits.append(half_lens('lensR', (gap, 0.158, f['eye'] - 0.034)))
face_bits.extend([
    block('bridge', (0, 0.166, f['eye'] - 0.012), (gap * 1.15, 0.005, 0.004), glass),
    block('templeL', (-head_h * 0.34, 0.08, f['eye'] - 0.002), (0.08, 0.006, 0.005), glass),
    block('templeR', (head_h * 0.34, 0.08, f['eye'] - 0.002), (0.08, 0.006, 0.005), glass),
    prim('cyl', 'brim', loc=(0, 0, f['crown'] + 0.01), m=robe, vertices=16, depth=0.016, radius=0.26),
    prim('torus', 'band', loc=(0, 0, f['crown'] + 0.04), m=trim,
         major_radius=0.1, minor_radius=0.012, major_segments=14, minor_segments=4),
])
hat = prim('cone', 'hat', loc=(0, -0.015, f['crown'] + 0.3), m=robe, vertices=12, depth=0.52, radius1=0.13, radius2=0)
tip = max(v.co.z for v in hat.data.vertices)
for v in hat.data.vertices:
    t = max(0.0, (v.co.z - (tip - 0.14)) / 0.14)
    v.co.y -= t * t * 0.12
    v.co.x += t * t * 0.05
hat.data.update()
face_bits.append(hat)
head = join_into(cranium, face_bits, 'head')
pivot(head, (0, 0.02, f['chin']))
set_parent(head, body)

for side in (-1, 1):
    arm, joint = _arm(side, f, robe, trim, skin, sleeve=True, bell=True)
    if side > 0:
        wrist = f['shoulder_z'] - f['upper'] - f['fore']
        book_m = block('book', (joint[0], 0.11, wrist - f['hand'] * 0.35), (0.16, 0.028, 0.23), book)
        pages = block('pages', (joint[0], 0.124, wrist - f['hand'] * 0.35), (0.14, 0.01, 0.2), page)
        arm = join_into(arm, [book_m, pages], 'armR')
    pivot(arm, (joint[0], 0.0, joint[1]))
    set_parent(arm, body)
    leg, hip = _leg(side, f, skin, boot, bare=False, slim=0.92)
    pivot(leg, (hip[0], 0.0, hip[1]))
    set_parent(leg, body)

print(report('professor'))
export_rig('professor', 'professor.glb')
