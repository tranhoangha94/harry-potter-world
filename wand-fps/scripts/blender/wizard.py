"""Hooded dark wizards: the Ashen Circle cultist and the boss Mordrake. Face +Y."""
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())


def build_wizard(name, boss=False):
    new_coll(name)
    hide_others(name)
    s = 1.0
    robe = mat(f"{name}_robe", "#2a0a12" if boss else "#141419", rough=0.9)
    lining = mat(f"{name}_lining", "#5a0e1a" if boss else "#1f3a26", rough=0.8)
    trim = mat(f"{name}_trim", "#b08a3a" if boss else "#6b7a70", rough=0.35, metal=0.8)
    mask = mat(f"{name}_mask", "#d8d8de", rough=0.22, metal=0.95)
    skin = mat(f"{name}_skin", "#b9a090", rough=0.6)
    boot = mat(f"{name}_boot", "#121010", rough=0.5)
    wood = mat(f"{name}_wood", "#e2dbc8" if boss else "#3a2416", rough=0.5)
    gem = mat(f"{name}_gem", "#a040ff" if boss else "#40ff80", rough=0.2, emit="#a040ff" if boss else "#40ff80", strength=4)
    eyes = mat(f"{name}_eyes", "#ff3a2a" if boss else "#80ff9a", emit="#ff3a2a" if boss else "#80ff9a", strength=5)

    root = prim('cube', name, loc=(0, 0.02, 0.05), scale=(0.24, 0.16, 0.05), m=boot)
    root_parts = [
        prim('sphere', 'toeL', loc=(-0.1, 0.12, 0.05), scale=(0.07, 0.09, 0.05), m=boot, segments=10, ring_count=6),
        prim('sphere', 'toeR', loc=(0.1, 0.12, 0.05), scale=(0.07, 0.09, 0.05), m=boot, segments=10, ring_count=6),
    ]
    root = join_into(root, root_parts, name)

    # Body: long flared robe, chest, cape, belt, collar
    skirt = prim('cone', 'skirt', loc=(0, 0, 0.62), scale=(0.52, 0.46, 1.25), m=robe, vertices=20, depth=1, radius1=1, radius2=0.42)
    jitter(skirt, 0.012, 11, zmin=-0.4)
    bp = [
        prim('cone', 'hem', loc=(0, 0, 0.08), scale=(0.535, 0.475, 0.08), m=lining, vertices=20, depth=1, radius1=1, radius2=0.98),
        prim('cyl', 'chest', loc=(0, 0, 1.38), scale=(0.24, 0.17, 0.32), m=robe, vertices=14),
        prim('sphere', 'shoulders', loc=(0, 0, 1.62), scale=(0.31, 0.2, 0.1), m=robe, segments=14, ring_count=8),
        prim('torus', 'belt', loc=(0, 0, 1.08), scale=(0.235, 0.19, 0.5), m=trim, major_radius=1, minor_radius=0.12, major_segments=20, minor_segments=4),
        prim('cube', 'buckle', loc=(0, 0.2, 1.08), scale=(0.05, 0.015, 0.04), m=trim),
        prim('cone', 'cape', loc=(0, -0.12, 1.0), scale=(0.42, 0.22, 1.25), m=lining, vertices=16, depth=1, radius1=1, radius2=0.55),
        prim('cube', 'sash', loc=(0, 0.17, 0.62), scale=(0.06, 0.02, 0.42), rot=(-6, 0, 0), m=lining),
    ]
    for i in range(3):
        bp.append(prim('cube', f'clasp{i}', loc=(0, 0.175, 1.25 + i * 0.12), scale=(0.025, 0.01, 0.025), rot=(0, 45, 0), m=trim))
    body = join_into(skirt, bp, 'body')
    pivot(body, (0, 0, 1.0))
    set_parent(body, root)

    # Head: deep hood + silver mask with glowing eye slits
    hood = prim('sphere', 'hood', loc=(0, -0.02, 1.83), scale=(0.2, 0.22, 0.22), m=robe, segments=16, ring_count=10)
    hp = [
        prim('cone', 'hoodtip', loc=(0, -0.12, 1.98), rot=(-35, 0, 0), scale=(0.15, 0.15, 0.3), m=robe, vertices=12, depth=1),
        prim('sphere', 'mask', loc=(0, 0.11, 1.8), scale=(0.12, 0.08, 0.15), m=mask, segments=14, ring_count=10),
        prim('cube', 'eyeL', loc=(-0.045, 0.19, 1.83), scale=(0.03, 0.01, 0.008), rot=(0, 0, -12), m=eyes),
        prim('cube', 'eyeR', loc=(0.045, 0.19, 1.83), scale=(0.03, 0.01, 0.008), rot=(0, 0, 12), m=eyes),
        prim('torus', 'hoodrim', loc=(0, 0.1, 1.8), rot=(90, 0, 0), scale=(0.16, 0.19, 0.6), m=lining, major_radius=1, minor_radius=0.12, major_segments=18, minor_segments=4),
    ]
    if boss:
        for i in range(9):
            a = math.radians(-80 + i * 20)
            hp.append(prim('cone', f'spike{i}', loc=(math.sin(a) * 0.16, 0.02 + math.cos(a) * 0.08, 2.04 + math.cos(a) * 0.05),
                           rot=(-math.degrees(math.cos(a) * 0.4), math.degrees(a) * 0.5, 0), scale=(0.03, 0.03, 0.16 + 0.1 * math.cos(a)),
                           m=wood, vertices=5, depth=1))
        hp.append(prim('torus', 'crown', loc=(0, 0.02, 2.0), scale=(0.19, 0.17, 0.5), m=trim, major_radius=1, minor_radius=0.12, major_segments=18, minor_segments=4))
    head = join_into(hood, hp, 'head')
    pivot(head, (0, 0, 1.68))
    set_parent(head, body)

    # Arms: wide bell sleeves, hands; right hand holds the wand
    for side in (-1, 1):
        x = 0.3 * side
        sl = prim('cone', 'sleeve', loc=(x, 0, 1.36), scale=(0.08, 0.08, 0.5), m=robe, vertices=10, depth=1, radius1=1.7, radius2=0.9)
        ap = [
            prim('torus', 'cuff', loc=(x, 0, 1.11), scale=(0.135, 0.135, 0.4), m=lining, major_radius=1, minor_radius=0.18, major_segments=12, minor_segments=4),
            prim('sphere', 'hand', loc=(x, 0.02, 1.02), scale=(0.045, 0.055, 0.06), m=skin, segments=10, ring_count=6),
        ]
        arm = join_into(sl, ap, 'armL' if side < 0 else 'armR')
        pivot(arm, (x, 0, 1.6))
        set_parent(arm, body)
        if side > 0:
            L = 0.85 if boss else 0.36
            wand = prim('cyl', 'wand', loc=(x, 0.03 + L / 2, 1.0), rot=(-90, 0, 0), scale=(0.012, 0.012, L / 2), m=wood, vertices=6)
            knob = prim('sphere', 'knob', loc=(x, 0.0, 1.0), scale=(0.022, 0.022, 0.022), m=trim, segments=8, ring_count=6)
            wand = join_into(wand, [knob], 'wand')
            set_parent(wand, arm)
            tip = prim('ico', 'wandTip', loc=(x, 0.03 + L + 0.02, 1.0), scale=(0.03, 0.03, 0.03), m=gem, subdivisions=1)
            pivot(tip, (x, 0.03 + L + 0.02, 1.0))
            set_parent(tip, arm)

    if boss:
        # boss is a head taller and broader
        root.scale = (1.22, 1.22, 1.22)
        bpy.context.view_layer.update()
    return report(name)


build_wizard('wizard', boss=False)
build_wizard('boss', boss=True)
