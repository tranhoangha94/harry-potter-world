"""First-person viewmodel: robed forearm, gripping hand and a carved wand.
Origin = centre of the grip. Wand points +Y (=> -Z in three.js, away from the camera);
the sleeve runs back toward -Y (=> toward the camera)."""
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())

new_coll('viewmodel')
hide_others('viewmodel')
robe = mat('vm_robe', '#16161d', rough=0.85)
cuff = mat('vm_cuff', '#7a1518', rough=0.6)
gold = mat('vm_gold', '#c9a24a', rough=0.3, metal=0.9)
skin = mat('vm_skin', '#d3a284', rough=0.55)
wood = mat('vm_wood', '#6b4429', rough=0.45)
dark = mat('vm_dark', '#24150c', rough=0.4)
pearl = mat('vm_pearl', '#f2efe6', rough=0.15, metal=0.3)

# ── wand (along +Y) ──
handle = prim('cyl', 'handle', loc=(0, 0.0, 0), rot=(-90, 0, 0), scale=(0.0145, 0.0145, 0.065), m=dark, vertices=12)
wp = [
    prim('sphere', 'pommel', loc=(0, -0.075, 0), scale=(0.019, 0.022, 0.019), m=pearl, segments=12, ring_count=8),
    prim('torus', 'ringA', loc=(0, -0.06, 0), rot=(90, 0, 0), scale=(0.0165, 0.0165, 0.0165), m=gold, major_radius=1, minor_radius=0.22, major_segments=14, minor_segments=5),
    prim('torus', 'ringB', loc=(0, 0.066, 0), rot=(90, 0, 0), scale=(0.0155, 0.0155, 0.0155), m=gold, major_radius=1, minor_radius=0.22, major_segments=14, minor_segments=5),
    prim('cone', 'shaft', loc=(0, 0.24, 0), rot=(-90, 0, 0), scale=(0.0125, 0.0125, 0.175), m=wood, vertices=10, depth=2, radius1=1, radius2=0.38),
]
# spiral grip grooves
for i in range(7):
    wp.append(prim('torus', f'groove{i}', loc=(0, -0.045 + i * 0.016, 0), rot=(90, 12, 0), scale=(0.0152, 0.0152, 0.0152), m=wood,
                   major_radius=1, minor_radius=0.12, major_segments=12, minor_segments=4))
# knots along the shaft
for i in range(3):
    y = 0.13 + i * 0.085
    wp.append(prim('sphere', f'knot{i}', loc=(0.004 * (1 if i % 2 else -1), y, 0.003), scale=(0.0115 - i * 0.002, 0.016, 0.011 - i * 0.002), m=wood, segments=8, ring_count=6))
wand = join_into(handle, wp, 'wandMesh')
tip = prim('sphere', 'wandTip', loc=(0, 0.418, 0), scale=(0.0045, 0.0045, 0.0045), m=pearl, segments=8, ring_count=6)

# ── hand gripping the handle (right hand: back of hand faces +X/up) ──
palm = prim('sphere', 'palm', loc=(0.024, -0.008, 0.006), scale=(0.022, 0.048, 0.032), m=skin, segments=14, ring_count=10)
hp = [prim('sphere', 'heel', loc=(0.02, -0.042, 0.0), scale=(0.028, 0.025, 0.034), m=skin, segments=10, ring_count=8)]
# four curled fingers wrapping under/around the handle
for i in range(4):
    y = 0.03 - i * 0.02
    r = 0.023 - abs(i - 1) * 0.0015
    hp.append(prim('torus', f'finger{i}', loc=(0.002, y, 0.0), rot=(90, 0, 0), scale=(r, r, r * 1.1), m=skin,
                   major_radius=1, minor_radius=0.45, major_segments=16, minor_segments=8))
# knuckles
for i in range(4):
    hp.append(prim('sphere', f'knuckle{i}', loc=(0.032, 0.03 - i * 0.02, 0.018), scale=(0.011, 0.01, 0.01), m=skin, segments=8, ring_count=6))
# thumb along the top of the handle pointing at the tip
hp.append(prim('cyl', 'thumb1', loc=(-0.006, 0.018, 0.02), rot=(-78, 0, 18), scale=(0.0095, 0.0095, 0.022), m=skin, vertices=8))
hp.append(prim('sphere', 'thumbtip', loc=(-0.011, 0.04, 0.022), scale=(0.01, 0.013, 0.009), m=skin, segments=8, ring_count=6))
# wrist
hp.append(prim('cyl', 'wrist', loc=(0.014, -0.07, 0.0), rot=(-90, 0, 0), scale=(0.028, 0.03, 0.03), m=skin, vertices=12))
hand = join_into(palm, hp, 'hand')

# ── sleeve: tapered robe sleeve with a red, gold-piped cuff ──
sleeve = prim('cone', 'sleeve', loc=(0.012, -0.235, -0.005), rot=(-90, 0, 0), scale=(0.075, 0.07, 0.23), m=robe, vertices=16, depth=1, radius1=1.25, radius2=0.66)
jitter(sleeve, 0.0025, 4)
sp = [
    prim('cyl', 'cuff', loc=(0.012, -0.112, -0.003), rot=(90, 0, 0), scale=(0.052, 0.05, 0.02), m=cuff, vertices=16),
    prim('torus', 'piping', loc=(0.012, -0.088, -0.003), rot=(90, 0, 0), scale=(0.05, 0.048, 0.05), m=gold, major_radius=1, minor_radius=0.07, major_segments=16, minor_segments=4),
]
sleeve = join_into(sleeve, sp, 'sleeve')

root = join_into(wand, [hand, sleeve], 'viewmodel')
set_parent(tip, root)
print(report('viewmodel'))
