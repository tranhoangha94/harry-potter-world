"""Ashen Circle cultist and Mordrake. Real stature, face, hands, boots and an open cloak. Faces +Y."""
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/helpers.py", encoding="utf8").read())
exec(open(r"D:/GameProjects/HarryPotter/wand-fps/scripts/blender/anatomy.py", encoding="utf8").read())


def build_wizard(name, boss=False):
    new_coll(name)
    hide_others(name)
    H = 1.96 if boss else 1.78
    f = frame(H, broad=1.12 if boss else 1.0)
    robe = mat(f"{name}_robe", "#2a0a12" if boss else "#141419", rough=0.9)
    lining = mat(f"{name}_lining", "#5a0e1a" if boss else "#1f3a26", rough=0.8)
    trim = mat(f"{name}_trim", "#b08a3a" if boss else "#6b7a70", rough=0.35, metal=0.8)
    mask = mat(f"{name}_mask", "#d8d8de", rough=0.25, metal=0.9)
    skin = mat(f"{name}_skin", "#c4a890", rough=0.55)
    boot = mat(f"{name}_boot", "#121010", rough=0.5)
    wood = mat(f"{name}_wood", "#e2dbc8" if boss else "#3a2416", rough=0.5)
    dark = mat(f"{name}_dark", "#1a1214", rough=0.6)
    eyes = mat(f"{name}_eyes", "#ff3a2a" if boss else "#80ff9a", emit="#ff3a2a" if boss else "#80ff9a", strength=5)
    gem = mat(f"{name}_gem", "#a040ff" if boss else "#40ff80", rough=0.2, emit="#a040ff" if boss else "#40ff80", strength=4)
    lip = mat(f"{name}_lip", "#8a8e96", rough=0.35, metal=0.6)

    root = tube(name, (0, 0, 0.01), 0.06, 0.02, boot, vertices=6)

    chest = prim('sphere', 'ribs', loc=(0, 0.02, f['chest_z']), scale=(f['chest_r'], f['chest_r'] * 0.75, f['head'] * 0.7), m=robe, segments=14, ring_count=8)
    parts = [
        prim('sphere', 'hips', loc=(0, 0, f['hip_z']), scale=(f['hip_r'], f['hip_r'] * 0.75, 0.07), m=robe, segments=12, ring_count=6),
        tube('waist', (0, 0.01, f['waist_z']), f['waist_r'], 0.10, robe, vertices=12),
        prim('sphere', 'shoulders', loc=(0, 0, f['shoulder_z']), scale=(f['shoulder_x'] + 0.03, 0.10, 0.045), m=robe, segments=12, ring_count=6),
        tube('neck', (0, 0.015, f['neck']), 0.045, f['chin'] - f['neck'], skin, vertices=8),
        prim('cone', 'skirt', loc=(0, 0.02, (f['waist_z'] + f['ankle'] + 0.04) * 0.5), scale=(1, 0.78, 1), m=robe,
             vertices=14, depth=f['waist_z'] - f['ankle'] - 0.02, radius1=f['hip_r'] + 0.08, radius2=f['waist_r']),
        prim('torus', 'belt', loc=(0, 0.02, f['waist_z']), scale=(1, 0.8, 1), m=trim,
             major_radius=f['waist_r'] + 0.015, minor_radius=0.012, major_segments=16, minor_segments=5),
        block('buckle', (0, f['waist_r'] + 0.04, f['waist_z']), (0.06, 0.016, 0.045), trim),
        block('ventL', (-0.045, f['chest_r'] * 0.55, f['chest_z'] - 0.05), (0.02, 0.012, 0.42), lining),
        block('ventR', (0.045, f['chest_r'] * 0.55, f['chest_z'] - 0.05), (0.02, 0.012, 0.42), lining),
    ]
    parts.extend(_open_cape(f, lining, robe, f['knee'] - 0.02, f['shoulder_x'] + 0.08))
    for i in range(4):
        parts.append(block(f'clasp{i}', (0, f['chest_r'] + 0.02, f['chest_z'] - 0.08 + i * 0.045), (0.022, 0.01, 0.018), trim))
    body = join_into(chest, parts, 'body')
    pivot(body, (0, 0, f['waist_z']))
    set_parent(body, root)

    cranium, face_bits = _face(f, skin, eyes, dark, lip, y=0.02, ears=False, mask=mask)
    hood = prim('sphere', 'hood', loc=(0, -0.06, f['eye']), scale=(f['head'] * 0.50, f['head'] * 0.34, f['head'] * 0.48), m=robe, segments=14, ring_count=8)
    face_bits.append(hood)
    # Pointed hood, the student-robe shape: tall peak, house-coloured lining around the face.
    face_bits.append(prim('cone', 'hoodpeak', loc=(0, -0.04, f['crown'] + 0.08), rot=(-18, 0, 0), scale=(1, 1, 1), m=robe,
                          vertices=12, depth=0.32, radius1=f['head'] * 0.46, radius2=0.0))
    face_bits.append(prim('torus', 'hoodline', loc=(0, 0.06, f['eye']), rot=(75, 0, 0), scale=(1, 1, 1), m=lining,
                         major_radius=f['head'] * 0.40, minor_radius=0.014, major_segments=14, minor_segments=5))
    if boss:
        for i in range(7):
            a = math.radians(-70 + i * 23)
            face_bits.append(prim('cone', f'spike{i}', loc=(math.sin(a) * 0.11, -0.04, f['crown'] + 0.04),
                                  rot=(-20, math.degrees(a), 0), scale=(1, 1, 1), m=wood, vertices=5, depth=0.12, radius1=0.02, radius2=0))
        face_bits.append(prim('torus', 'crown', loc=(0, -0.02, f['crown'] - 0.02), scale=(1, 1, 1), m=trim,
                              major_radius=f['head'] * 0.42, minor_radius=0.01, major_segments=14, minor_segments=5))
    head = join_into(cranium, face_bits, 'head')
    pivot(head, (0, 0.02, f['chin'] - 0.01))
    set_parent(head, body)

    arm_r = None
    for side in (-1, 1):
        arm, joint = _arm(side, f, robe, lining, skin, sleeve=True, bell=True)
        pivot(arm, (joint[0], 0.0, joint[1]))
        set_parent(arm, body)
        leg, hip = _leg(side, f, skin, boot, bare=False, slim=0.9)
        pivot(leg, (hip[0], 0.0, hip[1]))
        set_parent(leg, body)
        if side > 0:
            arm_r = arm
    length = 0.36 if not boss else 0.42
    wrist_z = f['shoulder_z'] - f['upper'] - f['fore']
    x = f['shoulder_x']
    wand = tube('wand', (x, 0.08 + length * 0.5, wrist_z), 0.008, length, wood, vertices=6, rot=(-90, 0, 0))
    knob = prim('sphere', 'knob', loc=(x, 0.06, wrist_z), scale=(0.016, 0.016, 0.016), m=trim, segments=8, ring_count=5)
    wand = join_into(wand, [knob], 'wand')
    set_parent(wand, arm_r)
    tip = prim('ico', 'wandTip', loc=(x, 0.08 + length, wrist_z), scale=(0.018, 0.018, 0.018), m=gem, subdivisions=1)
    pivot(tip, (x, 0.08 + length, wrist_z))
    set_parent(tip, arm_r)

    info = report(name)
    export_rig(name, f'{name}.glb')
    return info


build_wizard('wizard', boss=False)
build_wizard('boss', boss=True)
