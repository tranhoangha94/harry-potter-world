"""Âm Binh. A hunched corpse: sunken skull, open jaw, ribs under torn flesh, clawed hands.

Not a person made of tubes. Faces +Y. Legs stay on the root so the game's hunch
only pitches the torso. Arms hang, because the game swings them forward.
"""
import bmesh

exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/anatomy.py", encoding="utf8").read())

new_coll('inferi')
hide_others('inferi')

skin = mat('inf_skin', '#6e7b58', rough=0.92)
rot = mat('inf_rot', '#3c4634', rough=1.0)
rag = mat('inf_rag', '#3a2c22', rough=1.0)
eye = mat('inf_eye', '#e4ff7a', rough=0.25, emit='#d6f25a', strength=4.5)
bone = mat('inf_bone', '#ddd4c2', rough=0.55)
socket = mat('inf_socket', '#141612', rough=0.9)
flesh = mat('inf_flesh', '#6a5348', rough=0.8)

HIP = 0.90
SHOULDER = 1.34
CHIN = 1.46


def lump(name, loc, scale, m, seed, amt=0.01, subdiv=2):
    o = prim('ico', name, loc=loc, scale=scale, m=m, subdivisions=subdiv)
    jitter(o, amt, seed=seed)
    o.data.update()
    return o


def front_rib(name, z, radius):
    """A chest arc, not a hoop around the body."""
    rib = prim('torus', name, loc=(0, 0.035, z), scale=(1, 0.62, 1), m=bone,
               major_radius=radius, minor_radius=0.009, major_segments=16, minor_segments=4)
    bm = bmesh.new()
    bm.from_mesh(rib.data)
    bm.verts.ensure_lookup_table()
    for v in list(bm.verts):
        if v.co.y < 0.0:
            bm.verts.remove(v)
    bm.to_mesh(rib.data)
    bm.free()
    rib.data.update()
    return rib


def claw(name, loc, length, rot):
    return prim('cone', name, loc=loc, rot=rot, m=bone, vertices=5, depth=length, radius1=0.013, radius2=0.002)


root = lump('inferi', (0, 0, HIP), (0.11, 0.08, 0.06), bone, seed=1, amt=0.006, subdiv=1)

torso = lump('torso', (0, 0.04, 1.16), (0.15, 0.10, 0.22), skin, seed=4, amt=0.014, subdiv=2)
parts = [
    lump('belly', (0, 0.05, 0.98), (0.11, 0.08, 0.08), rot, seed=5, amt=0.01, subdiv=1),
    lump('hump', (0, -0.06, 1.30), (0.10, 0.07, 0.08), skin, seed=6, amt=0.008, subdiv=1),
    tube('neck', (0, 0.05, 1.40), 0.038, 0.10, skin, vertices=8),
    prim('sphere', 'wound', loc=(-0.08, 0.06, 1.12), scale=(0.045, 0.03, 0.05), m=socket, segments=8, ring_count=5),
]
for i in range(5):
    parts.append(front_rib(f'rib{i}', 1.02 + i * 0.055, 0.145 - i * 0.012))
for i in range(4):
    parts.append(prim('sphere', f'vert{i}', loc=(0, -0.07, 0.96 + i * 0.09), scale=(0.018, 0.016, 0.02), m=bone, segments=6, ring_count=4))
cloth = prim('cone', 'loin', loc=(0, 0.02, 0.74), m=rag, vertices=9, depth=0.34, radius1=0.16, radius2=0.10)
for v in cloth.data.vertices:
    if v.co.y > 0.01:
        v.co.y *= 0.12
    if v.co.z < 0.64:
        v.co.z -= (hash(v.index) % 5) * 0.012
cloth.data.update()
parts.append(cloth)
for i, x in enumerate((-0.06, 0.02, 0.08)):
    parts.append(prim('cone', f'tatter{i}', loc=(x, 0.08, 0.58), rot=(188, 0, (i - 1) * 8), m=rag,
                      vertices=4, depth=0.22 + i * 0.04, radius1=0.02, radius2=0.004))
body = join_into(torso, parts, 'body')
pivot(body, (0, 0, HIP))
set_parent(body, root)

skull = lump('skull', (0, 0.02, 1.60), (0.115, 0.125, 0.135), skin, seed=9, amt=0.008, subdiv=2)
face = [
    lump('jaw', (0, 0.075, 1.40), (0.075, 0.055, 0.042), skin, seed=10, amt=0.004, subdiv=1),
    prim('sphere', 'brow', loc=(0, 0.09, 1.66), scale=(0.09, 0.03, 0.018), m=bone, segments=8, ring_count=4),
    prim('sphere', 'socketL', loc=(-0.045, 0.07, 1.60), scale=(0.028, 0.02, 0.022), m=socket, segments=8, ring_count=5),
    prim('sphere', 'socketR', loc=(0.045, 0.07, 1.60), scale=(0.028, 0.02, 0.022), m=socket, segments=8, ring_count=5),
    prim('sphere', 'eyeL', loc=(-0.045, 0.085, 1.605), scale=(0.014, 0.010, 0.012), m=eye, segments=8, ring_count=5),
    prim('sphere', 'eyeR', loc=(0.045, 0.085, 1.605), scale=(0.014, 0.010, 0.012), m=eye, segments=8, ring_count=5),
    block('nosehole', (0, 0.10, 1.53), (0.028, 0.012, 0.032), socket),
    prim('sphere', 'cheekL', loc=(-0.07, 0.04, 1.50), scale=(0.02, 0.015, 0.025), m=socket, segments=6, ring_count=4),
    prim('sphere', 'cheekR', loc=(0.07, 0.04, 1.50), scale=(0.02, 0.015, 0.025), m=socket, segments=6, ring_count=4),
    lump('earL', (-0.11, 0.0, 1.55), (0.012, 0.008, 0.028), flesh, seed=11, amt=0.002, subdiv=1),
    lump('earR', (0.11, 0.0, 1.55), (0.012, 0.008, 0.028), flesh, seed=12, amt=0.002, subdiv=1),
]
for i in range(6):
    face.append(claw(f'uptooth{i}', ((i - 2.5) * 0.016, 0.12, 1.45), 0.03, (188, 0, 0)))
for i in range(5):
    face.append(claw(f'lotooth{i}', ((i - 2) * 0.016, 0.10, 1.40), 0.026, (172, 0, 0)))
face.append(prim('sphere', 'maw', loc=(0, 0.06, 1.44), scale=(0.04, 0.03, 0.028), m=socket, segments=8, ring_count=5))
head = join_into(skull, face, 'head')
pivot(head, (0, 0.04, CHIN))
set_parent(head, body)


def zombie_arm(side):
    x = (0.22 if side < 0 else 0.20) * side
    shoulder = SHOULDER - (0.04 if side < 0 else 0)
    upper_len = 0.34 if side < 0 else 0.30
    fore_len = 0.30 if side < 0 else 0.27
    elbow = shoulder - upper_len
    wrist = elbow - fore_len
    upper = prim('cone', 'upper', loc=(x, 0.02, (shoulder + elbow) * 0.5), rot=(180, 0, 0), m=skin,
                 vertices=8, depth=upper_len * 0.92, radius1=0.048, radius2=0.03)
    bits = [
        prim('sphere', 'elbow', loc=(x, 0.025, elbow), scale=(0.032, 0.028, 0.03), m=bone, segments=8, ring_count=5),
        prim('cone', 'fore', loc=(x, 0.03, (elbow + wrist) * 0.5), rot=(180, 0, 0), m=flesh,
             vertices=7, depth=fore_len * 0.9, radius1=0.032, radius2=0.02),
        prim('sphere', 'palm', loc=(x, 0.05, wrist - 0.03), scale=(0.04, 0.025, 0.038), m=flesh, segments=8, ring_count=5),
    ]
    for i in range(3):
        bits.append(claw(f'c{i}', (x + (i - 1) * 0.026, 0.07, wrist - 0.11), 0.13, (205, 0, (i - 1) * 10 * side)))
    bits.append(claw('thumb', (x - side * 0.04, 0.06, wrist - 0.05), 0.08, (160, 30 * side, 40 * side)))
    arm = join_into(upper, bits, 'armL' if side < 0 else 'armR')
    pivot(arm, (x, 0.0, shoulder))
    set_parent(arm, body)


def zombie_leg(side):
    x = 0.09 * side
    knee = 0.46
    ankle = 0.07
    thigh = prim('cone', 'thigh', loc=(x, 0.01, (HIP + knee) * 0.5), rot=(180, 0, 0), m=skin,
                 vertices=8, depth=(HIP - knee) * 0.9, radius1=0.055, radius2=0.032)
    bits = [
        prim('sphere', 'knee', loc=(x, 0.02, knee), scale=(0.04, 0.035, 0.038), m=bone, segments=8, ring_count=5),
        prim('cone', 'shin', loc=(x, 0.015, (knee + ankle) * 0.5), rot=(180, 0, 0), m=bone,
             vertices=6, depth=(knee - ankle) * 0.85, radius1=0.028, radius2=0.016),
        lump('foot', (x, 0.08, 0.03), (0.035, 0.09, 0.02), flesh, seed=20 + side, amt=0.003, subdiv=1),
    ]
    for i in range(3):
        bits.append(claw(f'toe{i}', (x + (i - 1) * 0.018, 0.15, 0.025), 0.045, (-80, 0, 0)))
    leg = join_into(thigh, bits, 'legL' if side < 0 else 'legR')
    pivot(leg, (x, 0.0, HIP))
    set_parent(leg, root)


for side in (-1, 1):
    zombie_arm(side)
    zombie_leg(side)

print(report('inferi'))
export_rig('inferi', 'inferi.glb')
