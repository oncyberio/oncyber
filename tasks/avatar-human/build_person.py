# Builds one person mesh from a head model and a body model: the head is
# laid over the body's own head, both are cut at the neck, and the gap is
# closed with a strip of triangles. The layout is fixed, so the same
# numbers always give the same person.
#
#   python3 -I build_person.py head.npz body.npz out/ [head modes]
import json
import os
import sys

import numpy as np

head_file, body_file, out = sys.argv[1], sys.argv[2], sys.argv[3]
HEAD_MODES = int(sys.argv[4]) if len(sys.argv) > 4 else 80
os.makedirs(out, exist_ok=True)

# ---------------------------------------------------------------- head
h = np.load(head_file)
HT = h["template_vertex_positions"].astype(np.float64) * 100  # cm
HB = h["vertex_identity_basis"][:HEAD_MODES].astype(np.float64) * 100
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

# --------------------------------------------------------- write it out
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
        for k in range(3):
            u = (float(h_tuv[t, k, 0]), float(h_tuv[t, k, 1]))
            index.append(corner(int(h_tri[t, k]), ("h", gi) + u, u))
    if gi == 0:
        for t in np.where(b_keep)[0]:
            for k in range(3):
                u = b_uv[b_tuv[t, k]]
                index.append(corner(int(b_tri[t, k]) + n_head, ("b", int(b_tuv[t, k])), (float(u[0]), float(u[1]))))
        for t in strip:
            for v in t:
                index.append(first[int(v)])
    groups.append({"name": name, "start": begin, "count": len(index) - begin})

# The body's own head is not drawn, but some of it is kept to say where
# the head sits and how large it is for a given body.
anchors = b_fit[::7] + n_head
regions = np.zeros((len(names), len(ALL)), np.float32)
regions[:, :n_head] = vg

ALL.astype(np.float32).tofile(f"{out}/neutral.bin")
np.array(src, np.uint32).tofile(f"{out}/src.bin")
np.array(uv, np.float32).tofile(f"{out}/uv.bin")
np.array(index, np.uint32).tofile(f"{out}/index.bin")
HB.astype(np.float32).tofile(f"{out}/head_identity.bin")
BB.astype(np.float32).tofile(f"{out}/body_identity.bin")
regions.tofile(f"{out}/regions.bin")
np.hstack([band[:, None], band_tri + n_head]).astype(np.uint32).tofile(f"{out}/band.bin")
np.hstack([bw, weight[band, None]]).astype(np.float32).tofile(f"{out}/band_weights.bin")
anchors.astype(np.uint32).tofile(f"{out}/anchors.bin")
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
    },
    open(f"{out}/meta.json", "w"),
)
print("person: %d vertices, %d drawn, %d triangles (%s)" % (len(ALL), len(src), len(index) // 3, ", ".join("%s %d" % (x["name"], x["count"] // 3) for x in groups)))
