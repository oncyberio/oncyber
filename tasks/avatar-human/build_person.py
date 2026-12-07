# Builds one person mesh from a head model and a body model: the head is
# laid over the body's own head, both are cut at the neck, and the gap is
# closed with a strip of triangles. The body is then stood in a T-pose
# with its skeleton and skin weights, the head takes the body's weights,
# and a set of named expressions is worked out. The layout is fixed, so
# the same numbers always give the same person.
#
#   python3 build_person.py inputs/ data/
#
# inputs/ holds gnm_head.npz, identity_decoder_model.h5 and
# expression_decoder_model.h5 (head), lod1.npz and rig.npz (body).
import json
import os
import sys

import h5py
import numpy as np

inputs, out = sys.argv[1], sys.argv[2]
head_file = f"{inputs}/gnm_head.npz"
body_file = f"{inputs}/lod1.npz"
os.makedirs(out, exist_ok=True)

# ---------------------------------------------------------------- head
h = np.load(head_file)
HT = h["template_vertex_positions"].astype(np.float64) * 100  # cm
HB = h["vertex_identity_basis"].astype(np.float64) * 100
h_tri = h["triangles"].astype(np.int64)
h_tuv = h["triangle_uvs"]
names = list(map(str, h["vertex_group_names"]))
vg = h["vertex_groups"]


def g(name):
    return vg[names.index(name)] > 0.5


n_head = len(HT)

# ---------------------------------------------------------------- body
b = np.load(body_file)
BT = b["base_shape"].astype(np.float64)  # cm, feet on the ground
BB = b["shape_vectors"][:45].astype(np.float64)
b_tri = b["faces"].astype(np.int64)
b_tuv = b["texcoord_faces"].astype(np.int64)
b_uv = b["texcoords"]
top = BT[:, 1].max()


# ------------------------------------------- lay the head over the body's
def similarity(src, dst):
    """Scale, rotation and shift that carry src onto dst."""
    ms, md = src.mean(0), dst.mean(0)
    a, c = src - ms, dst - md
    u, s, vt = np.linalg.svd(c.T @ a / len(src))
    d = np.sign(np.linalg.det(u @ vt))
    fix = np.diag([1, 1, d])
    r = u @ fix @ vt
    scale = (s * np.diag(fix)).sum() / (a**2).sum(1).mean()
    return scale, r, md - scale * r @ ms


def nearest(a, c):
    best = np.empty(len(a), np.int64)
    dist = np.empty(len(a))
    for i in range(0, len(a), 512):
        d = ((a[i : i + 512, None, :] - c[None, :, :]) ** 2).sum(2)
        best[i : i + 512] = d.argmin(1)
        dist[i : i + 512] = d.min(1)
    return best, dist


chin = HT[g("chin_region"), 1].min()
h_fit = np.where(g("skin_exterior") & (HT[:, 1] > chin))[0]
b_fit = np.where((BT[:, 1] > top - 22.5) & (np.abs(BT[:, 0]) < 12))[0]
P = HT[h_fit]
Q = BT[b_fit]
scale, rot, shift = 1.0, np.eye(3), Q.mean(0) - P.mean(0)
shift = shift + np.array([0, Q[:, 1].max() - (P[:, 1].max() + shift[1]), 0])
for it in range(40):
    moved = scale * P @ rot.T + shift
    j, d = nearest(moved, Q)
    keep = d < np.quantile(d, 0.8)
    scale, rot, shift = similarity(P[keep], Q[j[keep]])
print("head onto body: scale %.3f, shift %s, fit %.2f cm" % (scale, np.round(shift, 2), np.sqrt(d[keep].mean())))
# No lean to either side: keep the turn about the side-to-side axis only.
HT = scale * HT @ rot.T + shift
HB = scale * HB @ rot.T

# ----------------------------------------------------------- the neck cut
c = np.array([0.0, top - 23.9, 0.25])
nrm = np.array([0.0, 0.968, 0.251])
nrm /= np.linalg.norm(nrm)
dh = (HT - c) @ nrm
db = (BT - c) @ nrm
near_axis = (np.abs(BT[:, 0]) < 14) & (BT[:, 1] > top - 33)
b_above = (db > -0.3) & near_axis
skin = g("skin")
outer = g("skin_exterior")
h_below = skin & (dh < 0.3)
BAND = 3.6
weight = np.where(outer, 1 - np.clip((dh - 0.9) / (BAND - 0.9), 0, 1), 0.0)
weight = weight * weight * (3 - 2 * weight)
weight[~skin] = 0


# -------------------------------------------- bind the band to the body
def closest_on_triangles(pts, tri_pts):
    """For each point, the nearest triangle and the weights of its corners."""
    a, bb, cc = tri_pts[:, 0], tri_pts[:, 1], tri_pts[:, 2]
    out_t = np.empty(len(pts), np.int64)
    out_w = np.empty((len(pts), 3))
    for i, p in enumerate(pts):
        ab, ac, ap = bb - a, cc - a, p - a
        d1 = (ab * ap).sum(1)
        d2 = (ac * ap).sum(1)
        bp = p - bb
        d3 = (ab * bp).sum(1)
        d4 = (ac * bp).sum(1)
        cp = p - cc
        d5 = (ab * cp).sum(1)
        d6 = (ac * cp).sum(1)
        va = d3 * d6 - d5 * d4
        vb = d5 * d2 - d1 * d6
        vc = d1 * d4 - d3 * d2
        den = va + vb + vc
        den = np.where(np.abs(den) < 1e-12, 1e-12, den)
        v = vb / den
        w = vc / den
        u = 1 - v - w
        # Outside the triangle: clamp to the nearest edge or corner.
        bad = (u < 0) | (v < 0) | (w < 0)
        if bad.any():
            best_d = np.full(bad.sum(), 1e18)
            best = np.zeros((bad.sum(), 3))
            for (s0, s1, k0, k1) in ((a, bb, 0, 1), (bb, cc, 1, 2), (cc, a, 2, 0)):
                e = (s1 - s0)[bad]
                t = np.clip(((p - s0[bad]) * e).sum(1) / (e * e).sum(1), 0, 1)
                q = s0[bad] + e * t[:, None]
                dd = ((p - q) ** 2).sum(1)
                better = dd < best_d
                cand = np.zeros((bad.sum(), 3))
                cand[:, k0] = 1 - t
                cand[:, k1] = t
                best[better] = cand[better]
                best_d[better] = dd[better]
            u[bad], v[bad], w[bad] = best[:, 0], best[:, 1], best[:, 2]
        q = a * u[:, None] + bb * v[:, None] + cc * w[:, None]
        dd = ((p - q) ** 2).sum(1)
        t = dd.argmin()
        out_t[i] = t
        out_w[i] = (u[t], v[t], w[t])
    return out_t, out_w


zone = np.where(near_axis[b_tri].all(1) & (np.abs(db[b_tri]).max(1) < 12))[0]
band = np.where(weight > 0)[0]
bt, bw = closest_on_triangles(HT[band], BT[b_tri[zone]])
band_tri = b_tri[zone][bt]
bound = (BT[band_tri] * bw[:, :, None]).sum(1)
print("band: %d head vertices, moved %.2f cm at most" % (len(band), np.sqrt(((bound - HT[band]) ** 2).sum(1)).max()))
blended = HT.copy()
blended[band] += (bound - HT[band]) * weight[band, None]

# ------------------------------------------------------ cut both meshes
h_keep = ~h_below[h_tri].any(1)
b_keep = ~b_above[b_tri].any(1)


def loops(tris, select):
    """Boundary loops of a triangle list, each as vertices in order."""
    count = {}
    for t in tris:
        for k in range(3):
            e = (int(t[k]), int(t[(k + 1) % 3]))
            count[e] = count.get(e, 0) + 1
    nxt = {}
    for (x, y) in count:
        if (y, x) not in count and select[x] and select[y]:
            nxt.setdefault(x, []).append(y)
    found = []
    while nxt:
        start = next(iter(nxt))
        loop = [start]
        cur = start
        while True:
            options = nxt.get(cur)
            if not options:
                break
            step = options.pop()
            if not options:
                del nxt[cur]
            if step == start:
                break
            loop.append(step)
            cur = step
        found.append(loop)
    return found


def trim(tris, keep, select):
    """Drops triangles until the cut's edge is one clean loop."""
    for _ in range(20):
        ls = loops(tris[keep], select)
        ls.sort(key=len, reverse=True)
        main = ls[0]
        seen = {}
        for v in main:
            seen[v] = seen.get(v, 0) + 1
        pinched = {v for v, k in seen.items() if k > 1}
        stray = {v for l in ls[1:] for v in l}
        if not pinched and not stray:
            return keep, main
        bad = np.zeros(select.shape, bool)
        bad[list(pinched | stray)] = True
        keep = keep & ~bad[tris].any(1)
    raise SystemExit("the cut would not come clean")


h_skin_tri = skin[h_tri].all(1)
h_select = skin & (dh < BAND + 2)
h_keep_skin, h_loop = trim(h_tri, h_keep & h_skin_tri, h_select)
h_keep = h_keep & (~h_skin_tri | h_keep_skin)
b_keep, b_loop = trim(b_tri, b_keep, near_axis & (db > -6))
print("cut: head loop %d, body loop %d" % (len(h_loop), len(b_loop)))

# ---------------------------------------------------- close the gap
A = np.array(h_loop)
B = np.array(b_loop) + n_head
ALL = np.vstack([blended, BT])
# Both loops the same way round, seen from above.
u_axis = np.array([1.0, 0, 0])
v_axis = np.cross(nrm, u_axis)


def turn(loop):
    q = ALL[loop] - c
    ang = np.unwrap(np.arctan2(q @ v_axis, q @ u_axis))
    return ang[-1] - ang[0]


if turn(A) < 0:
    A = A[::-1]
if turn(B) < 0:
    B = B[::-1]
start = ((ALL[B] - ALL[A[0]]) ** 2).sum(1).argmin()
B = np.roll(B, -start)
strip = []
i = j = 0
while i < len(A) or j < len(B):
    a0, b0 = A[i % len(A)], B[j % len(B)]
    a1, b1 = A[(i + 1) % len(A)], B[(j + 1) % len(B)]
    go_a = j >= len(B) or (i < len(A) and ((ALL[a1] - ALL[b0]) ** 2).sum() <= ((ALL[a0] - ALL[b1]) ** 2).sum())
    if go_a:
        strip.append((a0, b0, a1))
        i += 1
    else:
        strip.append((a0, b0, b1))
        j += 1
strip = np.array(strip)
# Faces outward.
e1 = ALL[strip[:, 1]] - ALL[strip[:, 0]]
e2 = ALL[strip[:, 2]] - ALL[strip[:, 0]]
mid = ALL[strip].mean(1) - c
radial = mid - np.outer(mid @ nrm, nrm)
if (np.cross(e1, e2) * radial).sum() < 0:
    strip = strip[:, [0, 2, 1]]
print("strip: %d triangles" % len(strip))

# ------------------------------------------------------- the skeleton
rig = np.load(f"{inputs}/rig.npz")
joint_names = list(map(str, rig["joint_names"]))
joint_parents = rig["joint_parents"].astype(np.int64)
n_joints = len(joint_names)


def quat_matrix(q):
    x, y, z, w = q
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )


# Where each joint rests: the bind pose undone.
bind = rig["inverse_bind_pose"].astype(np.float64)
joint_at = np.array([-(quat_matrix(row[3:7]).T @ row[:3]) / row[7] for row in bind])
J = joint_names.index


def subtree(j):
    inside = np.zeros(n_joints, bool)
    inside[j] = True
    for k in range(n_joints):
        if joint_parents[k] >= 0 and inside[joint_parents[k]]:
            inside[k] = True
    return inside


def rotation_between(a, b):
    a = a / np.linalg.norm(a)
    b = b / np.linalg.norm(b)
    v = np.cross(a, b)
    cosine = a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + cosine)


# Arms out level, palms down: what a VRM file's rest pose is.
turn = np.tile(np.eye(3), (n_joints, 1, 1))
move = np.zeros((n_joints, 3))


def rotate_about(j, r):
    """Turns joint j's whole limb by r about where j rests now."""
    pivot = joint_at[j].copy()
    for k in np.where(subtree(j))[0]:
        turn[k] = r @ turn[k]
        move[k] = r @ (move[k] - pivot) + pivot
        joint_at[k] = r @ (joint_at[k] - pivot) + pivot


for side, sign in (("l", 1.0), ("r", -1.0)):
    out_x = np.array([sign, 0.0, 0.0])
    up, low, wrist = J(f"{side}_uparm"), J(f"{side}_lowarm"), J(f"{side}_wrist")
    rotate_about(up, rotation_between(joint_at[low] - joint_at[up], out_x))
    rotate_about(low, rotation_between(joint_at[wrist] - joint_at[low], out_x))
    # Thumb side forward, so the palm faces the ground.
    across = joint_at[J(f"{side}_index1")] - joint_at[J(f"{side}_pinky1")]
    angle = np.arctan2(across[1], across[2])
    c, s_ = np.cos(angle * sign), np.sin(angle * sign)
    twist = np.array([[1, 0, 0], [0, c, -s_], [0, s_, c]]) if sign > 0 else np.array([[1, 0, 0], [0, c, s_], [0, -s_, c]])
    rotate_about(up, twist)
    across = joint_at[J(f"{side}_index1")] - joint_at[J(f"{side}_pinky1")]
    print("%s arm: palm twist %.0f degrees, thumb side now %s" % (side, np.degrees(angle), np.round(across / np.linalg.norm(across), 2)))

# The body's vertices and shape modes follow, by its own skin weights.
si = b["skin_indices"].astype(np.int64)
sw = b["skin_weights"].astype(np.float64)
sw = sw / sw.sum(1, keepdims=True)
body_weights = np.zeros((len(BT), n_joints))
np.add.at(body_weights, (np.arange(len(BT))[:, None], si), sw)
blend = np.einsum("vj,jab->vab", body_weights, turn)
BT_posed = np.einsum("vab,vb->va", blend, BT) + body_weights @ move
BB_posed = np.einsum("vab,kvb->kva", blend, BB)

# The head takes the body's weights from the place nearest it on the
# body's own head; eyes, teeth and tongue go with their joints.
head_zone = np.where(((BT[:, 1] > top - 40) & (np.abs(BT[:, 0]) < 24))[b_tri].all(1))[0]
skin_idx = np.where(skin)[0]
ht, hw = closest_on_triangles(HT[skin_idx], BT[b_tri[head_zone]])
head_weights = np.zeros((n_head, n_joints))
head_weights[skin_idx] = (body_weights[b_tri[head_zone][ht]] * hw[:, :, None]).sum(1)
band_w = np.zeros(n_head)
band_w[band] = weight[band]
ride = (body_weights[band_tri] * bw[:, :, None]).sum(1)
head_weights[band] = head_weights[band] * (1 - band_w[band, None]) + ride * band_w[band, None]


def all_to(mask, name):
    head_weights[mask] = 0
    head_weights[mask, J(name)] = 1


all_to(g("left_eye"), "l_eye")
all_to(g("right_eye"), "r_eye")
all_to(g("upper_teeth_and_gums"), "c_head")
all_to(g("lower_teeth_and_gums") | g("tongue"), "c_jaw")
weights = np.vstack([head_weights, body_weights])
# The eye joints sit at the middle of this head's eyeballs.
for name, group in (("l_eye", "left_eye"), ("r_eye", "right_eye")):
    ball = HT[g(group) & g("eye_exteriors")]
    joint_at[J(name)] = (ball.max(0) + ball.min(0)) / 2

# Joints nothing outside this model drives are folded into their parents.
GONE = ("body_world", "talocrural", "subtalar", "transversetarsal", "wrist_twist", "teeth", "tongue")
kept = [j for j, name in enumerate(joint_names) if not name.endswith(("_proc", "_null")) and not any(x in name for x in GONE)]
to_kept = np.full(n_joints, -1)
for j in range(n_joints):
    k = j
    while k not in kept:
        k = joint_parents[k] if joint_parents[k] >= 0 else J("root")
    to_kept[j] = kept.index(k)
folded = np.zeros((len(weights), len(kept)))
np.add.at(folded.T, to_kept, weights.T)
top4 = np.argsort(-folded, axis=1)[:, :4]
top4_w = np.take_along_axis(folded, top4, axis=1)
top4_w = top4_w / top4_w.sum(1, keepdims=True)
HUMANOID = {
    "root": "hips", "c_spine0": "spine", "c_spine1": "chest", "c_spine2": "upperChest", "c_neck": "neck",
    "c_head": "head", "c_jaw": "jaw", "l_eye": "leftEye", "r_eye": "rightEye",
}
for side, word in (("l", "left"), ("r", "right")):
    HUMANOID.update({
        f"{side}_clavicle": f"{word}Shoulder", f"{side}_uparm": f"{word}UpperArm", f"{side}_lowarm": f"{word}LowerArm",
        f"{side}_wrist": f"{word}Hand", f"{side}_upleg": f"{word}UpperLeg", f"{side}_lowleg": f"{word}LowerLeg",
        f"{side}_foot": f"{word}Foot", f"{side}_ball": f"{word}Toes",
        f"{side}_thumb1": f"{word}ThumbMetacarpal", f"{side}_thumb2": f"{word}ThumbProximal", f"{side}_thumb3": f"{word}ThumbDistal",
    })
    for finger, vrm in (("index", "Index"), ("middle", "Middle"), ("ring", "Ring"), ("pinky", "Little")):
        for k, part in ((1, "Proximal"), (2, "Intermediate"), (3, "Distal")):
            HUMANOID[f"{side}_{finger}{k}"] = f"{word}{vrm}{part}"
joints = []
for j in kept:
    p = joint_parents[j]
    while p >= 0 and p not in kept:
        p = joint_parents[p]
    joints.append({
        "name": joint_names[j],
        "parent": kept.index(p) if p >= 0 else -1,
        "at": [round(float(x), 4) for x in joint_at[j]],
        **({"humanoid": HUMANOID[joint_names[j]]} if joint_names[j] in HUMANOID else {}),
    })
print("skeleton: %d joints kept of %d, %d named for VRM" % (len(kept), n_joints, sum("humanoid" in x for x in joints)))

# ------------------------------------------------------ expressions
def decoder(name):
    f = h5py.File(f"{inputs}/{name}_decoder_model.h5", "r")
    config = json.loads(f.attrs["model_config"])
    layers = [l["config"]["name"] for l in config["config"]["layers"] if l["class_name"] == "Dense"]
    return [(np.array(f["model_weights"][n][n]["kernel:0"]), np.array(f["model_weights"][n][n]["bias:0"])) for n in layers]


def decode(net, latent, label):
    x = np.concatenate([latent, label])
    for i, (kernel, bias) in enumerate(net):
        x = x @ kernel + bias
        if i < len(net) - 1:
            x = np.maximum(x, 0)
    return x


expression_net = decoder("expression")
E = h["expression_basis"].astype(np.float64).reshape(len(h["expression_names"]), -1) * 100
e_names = list(map(str, h["expression_names"]))
LEFT = np.array([n.startswith("left_eye") for n in e_names])
RIGHT = np.array([n.startswith("right_eye") for n in e_names])
LOWER = np.array([n.startswith(("lower_face", "tongue")) for n in e_names])
EVERY = np.ones(len(e_names), bool)
SHOWN = ["surprise", "disgust", "suck", "compress_face", "stretch_face", "happy", "squint", "platysma", "blow", "funneler",
         "smile_wide", "corners_down", "pucker", "wink_left", "wink_right", "mouth_left", "mouth_right", "lips_roll_in",
         "snarl", "tongue_center"]


def shown(name, part=EVERY, amount=1.0):
    label = np.zeros(len(SHOWN))
    label[SHOWN.index(name)] = 1
    return decode(expression_net, np.zeros(expression_net[0][0].shape[0] - len(SHOWN)), label) * part * amount


# VRM's own names, each built from what the head model knows how to show.
EXPRESSIONS = {
    "blinkLeft": shown("wink_left", LEFT, 1.1),
    "blinkRight": shown("wink_right", RIGHT, 1.1),
    "aa": shown("stretch_face", LOWER, 0.75),
    "ih": shown("surprise", LOWER, 1.0),
    "ou": shown("pucker", LOWER, 1.0),
    "ee": shown("happy", LOWER, 0.7),
    "oh": shown("funneler", LOWER, 1.0),
    "happy": shown("happy"),
    "angry": shown("snarl") + shown("squint", LEFT | RIGHT, 0.6),
    "sad": shown("corners_down") + shown("squint", LEFT | RIGHT, 0.3),
    "relaxed": shown("happy", LOWER, 0.35) + shown("squint", LEFT | RIGHT, 0.35),
    "surprised": shown("surprise", EVERY, 1.25),
}
moves = np.stack([(c @ E).reshape(-1, 3) for c in EXPRESSIONS.values()])
moves = scale * moves @ rot.T
print("expressions: %s; largest move %.1f cm" % (", ".join(EXPRESSIONS), np.abs(moves).max()))

# --------------------------------------------------------- write it out
# One picture holds every surface: the body on the left half, the head's
# skin top right, and eyes, teeth, gums and tongue in quarters below it.
TILES = {"body": (0.0, 0.0, 0.5, 1.0), "M_Face": (0.5, 0.0, 0.5, 0.5), "eyes": (0.5, 0.5, 0.25, 0.25),
         "M_Teeth": (0.75, 0.5, 0.25, 0.25), "gums": (0.5, 0.75, 0.25, 0.25), "tongue": (0.75, 0.75, 0.25, 0.25)}


def place(tile, u, v):
    x, y, w, hgt = TILES[tile]
    return (x + w * (0.01 + 0.98 * u), y + hgt * (0.01 + 0.98 * v))


masks = {
    "M_ScleraLeft": g("left_eye") & g("eye_exteriors"),
    "M_ScleraRight": g("right_eye") & g("eye_exteriors"),
    "M_IrisLeft": g("left_eye") & g("eye_interiors"),
    "M_IrisRight": g("right_eye") & g("eye_interiors"),
    "M_Teeth": g("teeth"),
    "M_GumsTongue": g("gums") | g("tongue"),
    "M_Face": skin,
}
order = ["M_Face", "M_GumsTongue", "M_Teeth", "M_ScleraLeft", "M_IrisLeft", "M_ScleraRight", "M_IrisRight"]
tri_group = np.full(len(h_tri), -1)
for gi, name in enumerate(order):
    inside = masks[name][h_tri].all(1) & (tri_group < 0)
    tri_group[inside] = gi
for t in np.where(tri_group < 0)[0]:
    for gi, name in enumerate(order):
        if masks[name][h_tri[t]].any():
            tri_group[t] = gi
            break
tongue = g("tongue")

key = {}
src = []
uv = []
index = []
groups = []
first = {}


def corner(v, uv_key, uvs):
    k = (v, uv_key)
    i = key.get(k)
    if i is None:
        i = len(src)
        key[k] = i
        src.append(v)
        uv.extend(uvs)
        first.setdefault(v, i)
    return i


for gi, name in enumerate(order):
    begin = len(index)
    for t in np.where((tri_group == gi) & h_keep)[0]:
        tile = name
        if name == "M_GumsTongue":
            tile = "tongue" if tongue[h_tri[t]].all() else "gums"
        elif name not in ("M_Face", "M_Teeth"):
            tile = "eyes"
        for k in range(3):
            u = place(tile, float(h_tuv[t, k, 0]), float(h_tuv[t, k, 1]))
            index.append(corner(int(h_tri[t, k]), ("h", gi) + u, u))
    if gi == 0:
        for t in np.where(b_keep)[0]:
            for k in range(3):
                u = b_uv[b_tuv[t, k]]
                index.append(corner(int(b_tri[t, k]) + n_head, ("b", int(b_tuv[t, k])), place("body", float(u[0]), float(u[1]))))
        for t in strip:
            for v in t:
                index.append(first[int(v)])
    groups.append({"name": name, "start": begin, "count": len(index) - begin})

# The body's own head is not drawn, but some of it is kept to say where
# the head sits and how large it is for a given body.
anchors = b_fit[::7] + n_head
ALL = np.vstack([blended, BT_posed])
regions = np.zeros((len(names), len(ALL)), np.float32)
regions[:, :n_head] = vg

ALL.astype(np.float32).tofile(f"{out}/neutral.bin")
np.array(src, np.uint32).tofile(f"{out}/src.bin")
np.array(uv, np.float32).tofile(f"{out}/uv.bin")
np.array(index, np.uint32).tofile(f"{out}/index.bin")
# Head modes as 16-bit steps of each mode's own largest move.
head_scale = np.abs(HB).reshape(len(HB), -1).max(1) / 32767
np.round(HB / head_scale[:, None, None]).astype(np.int16).tofile(f"{out}/head_identity.bin")
head_scale.astype(np.float32).tofile(f"{out}/head_identity_scale.bin")
BB_posed.astype(np.float32).tofile(f"{out}/body_identity.bin")
regions.tofile(f"{out}/regions.bin")
np.hstack([band[:, None], band_tri + n_head]).astype(np.uint32).tofile(f"{out}/band.bin")
np.hstack([bw, weight[band, None]]).astype(np.float32).tofile(f"{out}/band_weights.bin")
anchors.astype(np.uint32).tofile(f"{out}/anchors.bin")
top4.astype(np.uint8).tofile(f"{out}/skin_joints.bin")
top4_w.astype(np.float32).tofile(f"{out}/skin_weights.bin")
moves.astype(np.float32).tofile(f"{out}/expressions.bin")
identity_net = decoder("identity")
np.concatenate([np.concatenate([k.ravel(), bias]) for k, bias in identity_net]).astype(np.float32).tofile(f"{out}/identity_decoder.bin")
eyes = {}
for side in ("Left", "Right"):
    m = np.where(masks["M_Sclera" + side])[0]
    assert np.all(np.diff(m) == 1)
    eyes[side.lower()] = [int(m.min()), int(m.max()) + 1]
json.dump(
    {
        "nSrc": len(ALL),
        "nRender": len(src),
        "nHead": n_head,
        "groups": groups,
        "identities": {"head": int(HB.shape[0]), "body": int(BB.shape[0])},
        "regions": names,
        "eyes": eyes,
        "band": int(len(band)),
        "anchors": int(len(anchors)),
        "height": float(top),
        "joints": joints,
        "expressions": list(EXPRESSIONS),
        "identityDecoder": {
            "latent": 64,
            "genders": ["female", "male"],
            "ancestries": ["middleEastern", "asian", "white", "black"],
            "layers": [[int(k.shape[0]), int(k.shape[1])] for k, _ in identity_net],
        },
        # Free room in the picture: a patch for the lashes, and cells for
        # the triangles that join head to body.
        "hairTile": [0.75, 0.75 + 0.25 * 0.7, 0.25, 0.25 * 0.28],
        "stripTile": [0.01, 0.01, 0.23, 0.19],
    },
    open(f"{out}/meta.json", "w"),
)
print("person: %d vertices, %d drawn, %d triangles (%s)" % (len(ALL), len(src), len(index) // 3, ", ".join("%s %d" % (x["name"], x["count"] // 3) for x in groups)))
