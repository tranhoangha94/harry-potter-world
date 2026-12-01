"""Real adult landmarks, in metres. Stature is floor to crown, 7.5 heads.

Eyes sit on the midline of the head. Nose base and mouth divide the lower face
into thirds. Shoulder, elbow, wrist, hip, knee and ankle use measured limb ratios.
A cloak is clothing over that body, not a replacement for it.
"""


def block(name, loc, size, m, rot=(0, 0, 0)):
    return prim('cube', name, loc=loc, scale=(size[0] / 2, size[1] / 2, size[2] / 2), rot=rot, m=m, smooth=False)


def tube(name, loc, radius, depth, m, vertices=8, rot=(0, 0, 0)):
    return prim('cyl', name, loc=loc, rot=rot, scale=(1, 1, 1), m=m, vertices=vertices, depth=depth, radius=radius)


def frame(H, female=False, broad=1.0):
    head = H / 7.5
    chin = H - head
    shoulder_z = H * 0.818
    return {
        'H': H,
        'head': head,
        'crown': H,
        'chin': chin,
        'eye': chin + head * 0.50,
        'brow': chin + head * 0.62,
        'nose': chin + head * 0.28,
        'mouth': chin + head * 0.15,
        'neck': chin - head * 0.15,
        'shoulder_z': shoulder_z,
        'shoulder_x': (0.108 if female else 0.118) * H * broad,
        'chest_z': H * 0.72,
        'waist_z': H * 0.605,
        'hip_z': H * 0.530,
        'hip_x': 0.052 * H,
        'knee': H * 0.285,
        'ankle': H * 0.039,
        'foot': H * 0.152,
        'hand': H * 0.108,
        'upper': H * 0.186,
        'fore': H * 0.146,
        'chest_r': (0.074 if female else 0.086) * H * broad,
        'waist_r': (0.058 if female else 0.070) * H,
        'hip_r': (0.090 if female else 0.078) * H,
        'female': female,
    }


def _face(f, skin, eye_m, brow_m, lip_m, y=0.0, ears=True, mask=None):
    """Features at anatomical marks. `mask` recolors the surface but keeps the same points."""
    surf = mask or skin
    head = f['head']
    eye = f['eye']
    chin = f['chin']
    crown = f['crown']
    mid = (crown + chin) * 0.5
    parts = [
        prim('sphere', 'jaw', loc=(0, y + 0.015, chin + head * 0.10), scale=(head * 0.30, head * 0.28, head * 0.22), m=surf, segments=12, ring_count=8),
        block('brow', (0, y + head * 0.34, f['brow']), (head * 0.55, 0.012, 0.014), brow_m),
        block('nosebridge', (0, y + head * 0.38, (f['brow'] + f['nose']) * 0.5), (0.014, 0.016, head * 0.22), surf),
        prim('sphere', 'nosetip', loc=(0, y + head * 0.46, f['nose']), scale=(0.012, 0.014, 0.012), m=surf, segments=8, ring_count=6),
        block('nostL', (-0.012, y + head * 0.40, f['nose'] - 0.008), (0.012, 0.01, 0.008), surf),
        block('nostR', (0.012, y + head * 0.40, f['nose'] - 0.008), (0.012, 0.01, 0.008), surf),
        block('lip', (0, y + head * 0.40, f['mouth']), (head * 0.22, 0.012, 0.012), lip_m),
        block('chin', (0, y + head * 0.32, chin + 0.012), (head * 0.22, 0.016, 0.016), surf),
    ]
    gap = head * 0.16
    for side, tag in ((-1, 'L'), (1, 'R')):
        parts.append(block(f'sock{tag}', (gap * side, y + head * 0.36, eye), (0.028, 0.012, 0.016), brow_m))
        parts.append(prim('sphere', f'eye{tag}', loc=(gap * side, y + head * 0.40, eye), scale=(0.012, 0.008, 0.010), m=eye_m, segments=8, ring_count=6))
        parts.append(block(f'brow{tag}', (gap * side, y + head * 0.38, eye + 0.018), (0.032, 0.008, 0.008), brow_m, rot=(0, 0, -8 * side)))
        if ears:
            parts.append(prim('sphere', f'ear{tag}', loc=(head * 0.38 * side, y + 0.01, (eye + f['nose']) * 0.5),
                              scale=(0.012, 0.008, head * 0.16), m=surf, segments=8, ring_count=6))
        parts.append(prim('sphere', f'cheek{tag}', loc=(head * 0.22 * side, y + head * 0.30, f['nose']),
                          scale=(0.028, 0.02, 0.03), m=surf, segments=8, ring_count=6))
    cranium = prim('sphere', 'cranium', loc=(0, y, mid + 0.01), scale=(head * 0.36, head * 0.40, head * 0.46), m=surf, segments=16, ring_count=10)
    return cranium, parts


def _hand(side, f, skin, wrist):
    """Palm and five digits. Fingers point down; the thumb sits on the front-inner edge."""
    x, y, z = wrist
    hand = f['hand']
    palm_h = hand * 0.52
    palm_w = hand * 0.46
    bits = [block('palm', (x, y + 0.012, z - palm_h * 0.45), (palm_w, 0.028, palm_h), skin)]
    lengths = (0.90, 1.0, 0.92, 0.72)
    finger = hand * 0.46
    for i, k in enumerate(lengths):
        length = finger * k
        fx = x + (i - 1.5) * palm_w * 0.22
        bits.append(tube(f'd{i}', (fx, y + 0.016, z - palm_h - length * 0.28), 0.008, length * 0.55, skin, vertices=5))
        bits.append(tube(f't{i}', (fx, y + 0.020, z - palm_h - length * 0.72), 0.006, length * 0.42, skin, vertices=5))
    bits.append(block('thu', (x - side * palm_w * 0.42, y + 0.03, z - palm_h * 0.35), (0.016, 0.02, hand * 0.22), skin, rot=(35, 0, 30 * side)))
    bits.append(block('thu2', (x - side * palm_w * 0.55, y + 0.045, z - palm_h * 0.55), (0.014, 0.016, hand * 0.16), skin, rot=(55, 0, 20 * side)))
    return bits


def _boot(tag, x, f, leather):
    length = f['foot']
    heel = -0.05
    ankle = f['ankle']
    return [
        block(f'sole{tag}', (x, heel + length * 0.48, 0.015), (0.09, length, 0.028), leather),
        block(f'heel{tag}', (x, heel + 0.035, 0.04), (0.075, 0.08, 0.05), leather),
        block(f'toe{tag}', (x, heel + length * 0.82, 0.035), (0.085, length * 0.28, 0.045), leather),
        tube(f'shaft{tag}', (x, 0.0, ankle + 0.07), 0.055, 0.16, leather, vertices=8),
    ]


def _bare_foot(tag, x, f, skin):
    length = f['foot']
    heel = -0.045
    bits = [
        block(f'sole{tag}', (x, heel + length * 0.45, 0.015), (0.08, length * 0.85, 0.025), skin),
        prim('sphere', f'heel{tag}', loc=(x, heel + 0.02, 0.03), scale=(0.035, 0.04, 0.025), m=skin, segments=8, ring_count=5),
    ]
    for i in range(3):
        bits.append(block(f'toe{tag}{i}', (x + (i - 1) * 0.02, heel + length * 0.92, 0.018), (0.016, 0.035, 0.016), skin))
    return bits


def _open_cape(f, cloth, lining, hem_z, flare):
    top = f['shoulder_z'] + 0.02
    mid = (top + hem_z) * 0.5
    depth = top - hem_z
    cape = prim('cone', 'cape', loc=(0, -0.07, mid), scale=(1, 0.7, 1), m=cloth,
                vertices=14, depth=depth, radius1=flare, radius2=flare * 0.62)
    for v in cape.data.vertices:
        if v.co.y > 0.0:
            v.co.y *= 0.08
        v.co.y -= 0.02
    cape.data.update()
    collar = prim('torus', 'collar', loc=(0, 0.02, f['neck'] + 0.02), rot=(75, 0, 0), scale=(1, 1, 1), m=lining,
                  major_radius=f['head'] * 0.42, minor_radius=0.012, major_segments=14, minor_segments=5)
    return [cape, collar]


def _arm(side, f, cloth, cuff, skin, sleeve=True, bell=False):
    """Bell sleeves are the wide wizard cut: about 25 cm across the cuff, lining showing."""
    x = f['shoulder_x'] * side
    shoulder = f['shoulder_z']
    elbow = shoulder - f['upper']
    wrist = elbow - f['fore']
    slim = 0.85 if f['female'] else 1.0
    upper = tube('upper', (x + 0.012 * side, 0.0, (shoulder + elbow) * 0.5), 0.040 * slim, f['upper'] * 0.92, cloth if sleeve else skin, vertices=8)
    bits = [
        prim('sphere', 'elbow', loc=(x + 0.02 * side, 0.02, elbow), scale=(0.042 * slim, 0.04, 0.04), m=cloth if sleeve else skin, segments=8, ring_count=5),
        tube('fore', (x + 0.02 * side, 0.035, (elbow + wrist) * 0.5), 0.034 * slim, f['fore'] * 0.92, cloth if sleeve else skin, vertices=8),
    ]
    if sleeve and bell:
        bits.append(prim('cone', 'bell', loc=(x + 0.02 * side, 0.04, (elbow + wrist) * 0.5 - 0.03), scale=(1, 1, 1), m=cloth,
                         vertices=10, depth=f['fore'] * 0.95, radius1=0.12, radius2=0.05))
        bits.append(prim('torus', 'bellline', loc=(x + 0.02 * side, 0.055, wrist - 0.04), rot=(80, 0, 0), scale=(1, 1, 1), m=cuff,
                         major_radius=0.105, minor_radius=0.012, major_segments=12, minor_segments=5))
    elif sleeve:
        bits.append(prim('torus', 'cuff', loc=(x + 0.02 * side, 0.05, wrist), rot=(80, 0, 0), scale=(1, 1, 1), m=cuff,
                         major_radius=0.048, minor_radius=0.01, major_segments=10, minor_segments=5))
    bits.extend(_hand(side, f, skin, (x + 0.02 * side, 0.06, wrist - 0.02)))
    return join_into(upper, bits, 'armL' if side < 0 else 'armR'), (x, shoulder)


def _leg(side, f, skin, leather, bare=False, slim=1.0):
    x = f['hip_x'] * side
    hip = f['hip_z']
    knee = f['knee']
    ankle = f['ankle']
    thigh = tube('thigh', (x, 0, (hip + knee) * 0.5), 0.062 * slim, (hip - knee) * 0.92, skin, vertices=8)
    bits = [
        prim('sphere', 'knee', loc=(x, 0.015, knee), scale=(0.05 * slim, 0.048, 0.05), m=skin, segments=8, ring_count=5),
        tube('shin', (x, 0.01, (knee + ankle) * 0.5), 0.042 * slim, (knee - ankle) * 0.9, skin, vertices=8),
    ]
    bits.extend(_bare_foot('L' if side < 0 else 'R', x, f, skin) if bare else _boot('L' if side < 0 else 'R', x, f, leather))
    return join_into(thigh, bits, 'legL' if side < 0 else 'legR'), (x, hip)
