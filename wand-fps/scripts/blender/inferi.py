"""Âm Binh. Same bone lengths as a living adult, starved radii, torn cloak. Faces +Y."""
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/anatomy.py", encoding="utf8").read())

new_coll('inferi')
hide_others('inferi')
f = frame(1.75, broad=0.86)
skin = mat('inf_skin', '#6a7568', rough=0.85)
rag = mat('inf_rag', '#2b231d', rough=1.0)
eye = mat('inf_eye', '#d7ecff', rough=0.3, emit='#cfe6ff', strength=5)
bone = mat('inf_bone', '#c4bfb2', rough=0.7)
dark = mat('inf_socket', '#1c221c', rough=0.8)
lip = mat('inf_lip', '#7d8478', rough=0.6)

root = tube('inferi', (0, 0, f['hip_z']), f['hip_r'] * 0.7, 0.08, rag, vertices=8)
chest = prim('sphere', 'ribs', loc=(0, 0, f['chest_z']), scale=(f['chest_r'] * 0.85, f['chest_r'] * 0.6, f['head'] * 0.7), m=skin, segments=12, ring_count=8)
parts = [
    prim('sphere', 'belly', loc=(0, 0.015, f['waist_z']), scale=(f['waist_r'], f['waist_r'] * 0.7, 0.06), m=skin, segments=10, ring_count=6),
    tube('spine', (0, -0.06, (f['chest_z'] + f['hip_z']) * 0.5), 0.012, f['chest_z'] - f['hip_z'], bone, vertices=5),
    tube('clav', (0, 0.02, f['shoulder_z']), 0.012, f['shoulder_x'] * 2.1, bone, vertices=5, rot=(0, 90, 0)),
    tube('neck', (0, 0.02, f['neck']), 0.032, f['chin'] - f['neck'], skin, vertices=8),
]
for i in range(4):
    z = f['waist_z'] + 0.05 + i * (f['chest_z'] - f['waist_z']) * 0.22
    parts.append(prim('torus', f'rib{i}', loc=(0, 0.01, z), scale=(1, 0.7, 1), m=bone,
                      major_radius=f['chest_r'] * (0.95 - i * 0.06), minor_radius=0.006, major_segments=12, minor_segments=4))
parts.extend(_open_cape(f, rag, rag, f['waist_z'] - 0.05, f['shoulder_x'] + 0.04))
for i, (x, y) in enumerate(((-0.08, 0.06), (0.1, 0.05), (0.0, -0.1), (0.12, -0.02))):
    parts.append(block(f'strip{i}', (x, y, f['hip_z'] - 0.12), (0.03, 0.008, 0.18), rag, rot=(12 if y > 0 else -12, 0, i * 15)))
body = join_into(chest, parts, 'body')
pivot(body, (0, 0, f['hip_z']))
set_parent(body, root)

cranium, face_bits = _face(f, skin, eye, dark, lip, y=0.01, ears=True)
face_bits.append(block('teeth', (0, f['head'] * 0.40, f['mouth'] - 0.008), (f['head'] * 0.16, 0.008, 0.01), bone))
for i in range(6):
    face_bits.append(block(f'hair{i}', (-0.06 + i * 0.024, -0.06, f['crown'] - 0.04), (0.01, 0.006, 0.07), rag, rot=(16, 0, (i - 3) * 8)))
head = join_into(cranium, face_bits, 'head')
pivot(head, (0, 0.02, f['chin'] - 0.01))
set_parent(head, body)

for side in (-1, 1):
    arm, joint = _arm(side, f, rag, rag, skin, sleeve=False)
    pivot(arm, (joint[0], 0.0, joint[1]))
    set_parent(arm, body)
    leg, hip = _leg(side, f, skin, skin, bare=True, slim=0.72)
    pivot(leg, (hip[0], 0.0, hip[1]))
    set_parent(leg, root)

print(report('inferi'))
export_rig('inferi', 'inferi.glb')
