"""Âm Binh (inferi) — gaunt reanimated corpse, ~1.8 m, faces +Y."""
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())

new_coll("inferi")
hide_others("inferi")
skin = mat("inf_skin", "#5f6b5e", rough=0.85)
rag = mat("inf_rag", "#2b231d", rough=1.0)
eye = mat("inf_eye", "#cfe6ff", rough=0.3, emit="#bfe0ff", strength=6)
bone = mat("inf_bone", "#8f887a", rough=0.75)
HIP = 0.98

root = prim('cyl', 'inferi', loc=(0, 0, HIP), scale=(0.17, 0.12, 0.09), m=rag, vertices=10)

# body, pivot at hip
torso = prim('sphere', 'torso', loc=(0, 0, 1.32), scale=(0.19, 0.13, 0.3), m=skin, segments=14, ring_count=10)
jitter(torso, 0.008, 3)
parts = [
    prim('sphere', 'belly', loc=(0, 0.01, 1.1), scale=(0.15, 0.11, 0.12), m=skin, segments=12, ring_count=8),
    prim('cyl', 'spine', loc=(0, -0.12, 1.3), scale=(0.025, 0.025, 0.28), m=bone, vertices=6),
    prim('sphere', 'shL', loc=(-0.2, 0, 1.53), scale=(0.07, 0.06, 0.055), m=skin, segments=10, ring_count=6),
    prim('sphere', 'shR', loc=(0.2, 0, 1.53), scale=(0.07, 0.06, 0.055), m=skin, segments=10, ring_count=6),
    prim('cyl', 'clav', loc=(0, 0.03, 1.55), rot=(0, 90, 0), scale=(0.025, 0.025, 0.2), m=bone, vertices=6),
    prim('cyl', 'neck', loc=(0, 0.02, 1.62), scale=(0.045, 0.045, 0.07), m=skin, vertices=8),
]
import math as _m
for i in range(4):
    z = 1.26 + i * 0.065
    # radius of the torso ellipsoid at this height, ribs sit just proud of the skin
    k = _m.sqrt(max(0.0, 1 - ((z - 1.32) / 0.3) ** 2))
    parts.append(prim('torus', f'rib{i}', loc=(0, 0.004, z), scale=(0.188 * k, 0.131 * k, 0.35), m=bone,
                      major_radius=1.0, minor_radius=0.06, major_segments=18, minor_segments=4))
loin = prim('cone', 'loin', loc=(0, 0, 0.9), scale=(0.24, 0.18, 0.26), m=rag, vertices=12, depth=1, radius1=1, radius2=0.7)
jitter(loin, 0.02, 5)
parts.append(loin)
for i, (x, y) in enumerate([(-0.15, 0.08), (0.12, 0.1), (0.0, -0.16), (0.17, -0.06), (-0.12, -0.12)]):
    parts.append(prim('cube', f'strip{i}', loc=(x, y, 0.7), scale=(0.035, 0.01, 0.15), rot=(8 * (1 if y > 0 else -1), 0, i * 20), m=rag, smooth=False))
body = join_into(torso, parts, 'body')
pivot(body, (0, 0, HIP))
set_parent(body, root)

# head, pivot at neck
skull = prim('sphere', 'skull', loc=(0, 0, 1.79), scale=(0.115, 0.135, 0.135), m=skin, segments=14, ring_count=10)
jitter(skull, 0.006, 7)
hp = [
    prim('cube', 'brow', loc=(0, 0.1, 1.82), scale=(0.1, 0.03, 0.02), m=skin),
    prim('sphere', 'cheek', loc=(0, 0.07, 1.72), scale=(0.09, 0.07, 0.05), m=skin, segments=10, ring_count=6),
    prim('cube', 'jaw', loc=(0, 0.07, 1.665), scale=(0.07, 0.06, 0.025), rot=(-15, 0, 0), m=skin),
    prim('cube', 'teeth', loc=(0, 0.125, 1.69), scale=(0.05, 0.008, 0.012), m=bone, smooth=False),
    prim('sphere', 'eyeL', loc=(-0.045, 0.115, 1.79), scale=(0.022, 0.012, 0.018), m=eye, segments=8, ring_count=6),
    prim('sphere', 'eyeR', loc=(0.045, 0.115, 1.79), scale=(0.022, 0.012, 0.018), m=eye, segments=8, ring_count=6),
]
for i in range(9):
    hp.append(prim('cube', f'hair{i}', loc=(-0.1 + i * 0.025, -0.1, 1.76 - (i % 3) * 0.02), rot=(12, 0, (i - 4) * 6),
                   scale=(0.01, 0.006, 0.09), m=rag, smooth=False))
head = join_into(skull, hp, 'head')
pivot(head, (0, 0.02, 1.66))
set_parent(head, body)


def arm(side):
    x = 0.27 * side
    up = prim('cyl', 'u', loc=(x, 0, 1.43), scale=(0.038, 0.038, 0.13), m=skin, vertices=8)
    rest = [
        prim('sphere', 'e', loc=(x, 0, 1.3), scale=(0.042, 0.042, 0.042), m=skin, segments=8, ring_count=6),
        prim('cyl', 'l', loc=(x, 0, 1.16), scale=(0.03, 0.03, 0.14), m=skin, vertices=8),
        prim('cube', 'h', loc=(x, 0, 0.99), scale=(0.03, 0.045, 0.04), m=skin),
        prim('cyl', 'sl', loc=(x, 0, 1.5), scale=(0.055, 0.05, 0.07), m=rag, vertices=8),
    ]
    for k in range(4):
        rest.append(prim('cone', f'f{k}', loc=(x, -0.03 + k * 0.02, 0.91), scale=(0.008, 0.008, 0.07), rot=(180, 0, 0), m=bone, vertices=4, depth=1))
    a = join_into(up, rest, 'armL' if side < 0 else 'armR')
    pivot(a, (x, 0, 1.56))
    set_parent(a, body)


def leg(side):
    x = 0.1 * side
    th = prim('cyl', 't', loc=(x, 0, 0.76), scale=(0.055, 0.055, 0.2), m=skin, vertices=8)
    rest = [
        prim('sphere', 'k', loc=(x, 0.01, 0.53), scale=(0.05, 0.05, 0.05), m=skin, segments=8, ring_count=6),
        prim('cyl', 's', loc=(x, 0, 0.3), scale=(0.04, 0.04, 0.22), m=skin, vertices=8),
        prim('cube', 'f', loc=(x, 0.05, 0.03), scale=(0.045, 0.11, 0.03), m=skin),
    ]
    l = join_into(th, rest, 'legL' if side < 0 else 'legR')
    pivot(l, (x, 0, HIP))
    set_parent(l, root)


arm(-1)
arm(1)
leg(-1)
leg(1)
print(report('inferi'))
