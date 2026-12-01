"""Giám Ngục (wraith) and Nhện Khổng Lồ (giant spider). Face +Y."""
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())


def build_wraith():
    new_coll('wraith')
    hide_others('wraith')
    cloth = mat('wr_cloth', '#0b0b10', rough=1.0)
    rot = mat('wr_rot', '#4a4c52', rough=0.9)
    voidm = mat('wr_void', '#000000', rough=1.0)
    glow = mat('wr_glow', '#8ab0ff', emit='#8ab0ff', strength=2.5)

    root = prim('ico', 'wraith', loc=(0, 0, 0.15), scale=(0.08, 0.08, 0.08), m=cloth, subdivisions=1)
    # tattered cloak: high-res cone with ragged, flaring hem
    cloak = prim('cone', 'cloak', loc=(0, 0, 1.25), scale=(0.78, 0.7, 2.3), m=cloth, vertices=28, depth=1, radius1=1, radius2=0.18, end_fill_type='NOTHING')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.subdivide(number_cuts=5)
    bpy.ops.object.mode_set(mode='OBJECT')
    for v in cloak.data.vertices:
        a = math.atan2(v.co.y, v.co.x)
        t = (1.25 + 1.15 - (v.co.z + 1.25)) / 2.3  # 0 at top .. 1 at hem (local coords centred)
        h = max(0.0, -v.co.z / 1.15)  # lower half weight
        v.co.x *= 1 + 0.25 * h
        v.co.y *= 1 + 0.25 * h
        v.co.z -= h * (abs(math.sin(a * 6)) * 0.35 + abs(math.sin(a * 13 + 1)) * 0.15)
        v.co.x += math.sin(v.co.z * 6 + a * 3) * 0.03
    jitter(cloak, 0.015, 9)
    rags = []
    for i in range(10):
        a = i / 10 * math.tau
        rags.append(prim('cube', f'rag{i}', loc=(math.cos(a) * 0.62, math.sin(a) * 0.55, 0.15), rot=(0, 0, math.degrees(a)),
                         scale=(0.08, 0.008, 0.28 + (i % 3) * 0.08), m=cloth, smooth=False))
    body = join_into(cloak, rags, 'body')
    pivot(body, (0, 0, 0.1))
    set_parent(body, root)

    hood = prim('sphere', 'hood', loc=(0, 0, 2.3), scale=(0.3, 0.32, 0.36), m=cloth, segments=18, ring_count=12)
    hp = [
        prim('cone', 'hoodpeak', loc=(0, 0.06, 2.55), rot=(-20, 0, 0), scale=(0.2, 0.22, 0.38), m=cloth, vertices=12, depth=1),
        prim('sphere', 'void', loc=(0, 0.2, 2.25), scale=(0.19, 0.12, 0.24), m=voidm, segments=14, ring_count=8),
        prim('sphere', 'g1', loc=(-0.06, 0.28, 2.27), scale=(0.018, 0.01, 0.012), m=glow, segments=8, ring_count=4),
        prim('sphere', 'g2', loc=(0.06, 0.28, 2.27), scale=(0.018, 0.01, 0.012), m=glow, segments=8, ring_count=4),
    ]
    head = join_into(hood, hp, 'head')
    pivot(head, (0, 0, 2.05))
    set_parent(head, body)

    for side in (-1, 1):
        x = 0.38 * side
        sl = prim('cone', 'sleeve', loc=(x, 0, 1.55), scale=(0.11, 0.1, 0.75), m=cloth, vertices=10, depth=1, radius1=1.3, radius2=0.7)
        jitter(sl, 0.02, 3 + side)
        ap = [prim('cyl', 'wrist', loc=(x, 0, 1.15), scale=(0.025, 0.025, 0.08), m=rot, vertices=6)]
        for f in range(4):
            ap.append(prim('cone', f'claw{f}', loc=(x + (f - 1.5) * 0.025, 0.02, 1.0), rot=(170, 0, (f - 1.5) * 8), scale=(0.012, 0.012, 0.16), m=rot, vertices=5, depth=1))
        arm = join_into(sl, ap, 'armL' if side < 0 else 'armR')
        pivot(arm, (x, 0, 1.92))
        set_parent(arm, body)
    return report('wraith')


def build_spider():
    new_coll('spider')
    hide_others('spider')
    chitin = mat('sp_chitin', '#16120f', rough=0.35, metal=0.15)
    hair = mat('sp_hair', '#3b2b20', rough=1.0)
    red = mat('sp_mark', '#7a1010', rough=0.5, emit='#5a0808', strength=1.0)
    eye = mat('sp_eye', '#ff2a1a', emit='#ff2a1a', strength=5)
    fang = mat('sp_fang', '#d8cfb4', rough=0.4)
    Z = 0.75

    root = prim('ico', 'spider', loc=(0, 0, Z - 0.3), scale=(0.05, 0.05, 0.05), m=chitin, subdivisions=1)
    # body pivot at thorax centre
    abdomen = prim('sphere', 'abdomen', loc=(0, -0.78, Z + 0.12), scale=(0.62, 0.78, 0.5), m=hair, segments=18, ring_count=12)
    jitter(abdomen, 0.02, 21)
    bp = [
        prim('sphere', 'mark', loc=(0, -0.72, Z + 0.58), scale=(0.18, 0.34, 0.06), m=red, segments=12, ring_count=6),
        prim('sphere', 'mark2', loc=(0, -1.05, Z + 0.5), scale=(0.1, 0.12, 0.05), m=red, segments=10, ring_count=6),
        prim('sphere', 'thorax', loc=(0, 0, Z), scale=(0.38, 0.42, 0.28), m=chitin, segments=16, ring_count=10),
        prim('sphere', 'headc', loc=(0, 0.42, Z + 0.02), scale=(0.22, 0.2, 0.18), m=chitin, segments=14, ring_count=8),
    ]
    for i, (ex, ez, r) in enumerate([(-0.07, 0.1, 0.04), (0.07, 0.1, 0.04), (-0.13, 0.06, 0.028), (0.13, 0.06, 0.028),
                                     (-0.04, 0.16, 0.024), (0.04, 0.16, 0.024), (-0.15, 0.0, 0.02), (0.15, 0.0, 0.02)]):
        bp.append(prim('sphere', f'eye{i}', loc=(ex, 0.58, Z + ez), scale=(r, r, r), m=eye, segments=8, ring_count=6))
    for s in (-1, 1):
        bp.append(prim('cone', 'fang', loc=(s * 0.07, 0.6, Z - 0.14), rot=(160, 0, s * 10), scale=(0.035, 0.035, 0.2), m=fang, vertices=6, depth=1))
        bp.append(prim('cyl', 'palp', loc=(s * 0.14, 0.58, Z - 0.05), rot=(-50, 0, 0), scale=(0.025, 0.025, 0.12), m=hair, vertices=6))
    body = join_into(abdomen, bp, 'body')
    pivot(body, (0, 0, Z))
    set_parent(body, root)

    # 8 legs, each a hip-pivoted object: femur up and out, tibia down to the ground
    for i in range(8):
        side = -1 if i < 4 else 1
        k = i % 4
        yaw = (0.75 - k * 0.5)  # spread front..back
        hip = Vector((side * 0.3, 0.22 - k * 0.15, Z))
        out = Vector((side * math.cos(yaw), math.sin(yaw), 0))
        knee = hip + out * 0.62 + Vector((0, 0, 0.45))
        foot = hip + out * 1.35 + Vector((0, 0, -Z))
        segs = []
        for a, b, r0, m_ in ((hip, knee, 0.045, hair), (knee, foot, 0.032, chitin)):
            mid = (a + b) / 2
            d = b - a
            o = prim('cyl', 'seg', loc=mid, scale=(r0, r0, d.length / 2), m=m_, vertices=6)
            o.rotation_mode = 'QUATERNION'
            o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
            segs.append(o)
        segs.append(prim('sphere', 'kneeb', loc=knee, scale=(0.05, 0.05, 0.05), m=chitin, segments=8, ring_count=6))
        leg = join_into(segs[0], segs[1:], f'leg{i}')
        pivot(leg, hip)
        set_parent(leg, body)
    return report('spider')


build_wraith()
build_spider()
