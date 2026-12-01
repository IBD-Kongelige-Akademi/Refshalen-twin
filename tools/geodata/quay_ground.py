"""The ground behind the quays brought up to the quay's top.

The terrain is a 2 m raster of the DHM; along a quay the last land cells mix in the water surface (and the 2019 terrain predates some of the
new quays), so the ground slopes down a metre or two towards the harbour while the quay wall (js/water-tiles.js, the `walls` of the water
layer, with its measured `top`) stands at the quay's real height. Seen from the land the wall's coping then floated in the air over a
sloping bank. Two steps, both idempotent (max, never lowered):

- a harbour quay (a run 'q' of a body at the sea level) stands at least QUAY_MIN over the water: almost half the measured tops were
  taken from that sloping ground (0.3-1 m over the water, where Copenhagen's quays are 1.5-2.3 m); the water layer's `top` is raised,
- land cells within REACH metres of a quay are raised to the quay's top there, fully up to FULL metres and fading out to REACH (the
  2019 terrain behind newer quays, e.g. Papirøen's, lies a metre or two low); water cells and the banks / beaches are left as they are.

    python3 tools/geodata/quay_ground.py            # data/tiles/*/water.json and terrain.json in place
"""
from __future__ import annotations

import base64
import json
import math
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REACH = 15.0     # m behind the quay line where the ground is still brought up (fading)
FULL = 8.0       # m behind it the ground is brought fully up to the quay
QUAY_MIN = 1.5   # m: the lowest a harbour quay stands over the sea
MAX_LIFT = 2.5   # m: more than this is a real hollow (a slipway, a sunken yard), left alone
STEP = 0.5       # m between the sample points along a wall
SEA_LEVEL = -2.0 # local y of 0 m DVR90 (js/tile-grid.js SEA_LEVEL_LOCAL)


def raise_quays(tiles_dir: Path, write=None):
    """Harbour quays at least QUAY_MIN over the water (the water layers' `top`, in place) -> [(tile, vertices raised)]."""
    done = []
    for p in sorted(Path(tiles_dir).glob("*/water.json")):
        doc = json.loads(p.read_text(encoding="utf-8"))
        n = 0
        for b in doc.get("bodies", []):
            if b.get("pond") or abs(b.get("level", 0) - SEA_LEVEL) > 0.05:
                continue
            floor = round(b["level"] + QUAY_MIN, 2)
            for run in b.get("walls") or []:
                if run.get("s") != "q":
                    continue
                for k, y in enumerate(run["top"]):
                    if y < floor:
                        run["top"][k] = floor
                        n += 1
        if n:
            (write or (lambda path, s_: path.write_text(s_, encoding="utf-8")))(p, json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
            done.append((p.parent.name, n))
    return done


def _runs(tiles_dir: Path):
    """(points (N, 2), tops (N,)) densified along every quay run, and the water rings of every body."""
    pts, tops, rings = [], [], []
    seen = set()
    for p in sorted(tiles_dir.glob("*/water.json")):
        for b in json.loads(p.read_text(encoding="utf-8")).get("bodies", []):
            for poly in b.get("polys") or []:
                rings.append(np.array(poly["ring"], float).reshape(-1, 2))
                for h in poly.get("holes") or []:
                    rings.append(np.array(h, float).reshape(-1, 2))
            for run in b.get("walls") or []:
                if run.get("s") != "q":
                    continue
                xy = np.array(run["pts"], float).reshape(-1, 2)
                top = np.array(run["top"], float)
                key = (round(xy[0, 0], 2), round(xy[0, 1], 2), round(xy[-1, 0], 2), round(xy[-1, 1], 2))
                if key in seen:
                    continue
                seen.add(key)
                for k in range(len(xy) - 1):
                    a, c = xy[k], xy[k + 1]
                    n = max(1, int(math.ceil(np.linalg.norm(c - a) / STEP)))
                    f = np.arange(n) / n
                    pts.append(a + (c - a) * f[:, None])
                    tops.append(top[k] + (top[k + 1] - top[k]) * f)
                pts.append(xy[-1:])
                tops.append(top[-1:])
    if not pts:
        return np.zeros((0, 2)), np.zeros(0), rings
    return np.vstack(pts), np.concatenate(tops), rings


def apply(tiles_dir: Path, write=None):
    from matplotlib.path import Path as MPath
    from scipy.spatial import cKDTree

    pts, tops, rings = _runs(Path(tiles_dir))
    if not len(pts):
        return []
    tree = cKDTree(pts)
    paths = [MPath(r) for r in rings if len(r) >= 3]
    done = []
    for p in sorted(Path(tiles_dir).glob("*/terrain.json")):
        doc = json.loads(p.read_text(encoding="utf-8"))
        c = doc.get("chunk")
        if not c:
            continue
        g = np.frombuffer(base64.b64decode(c["data"]), dtype="<i2").reshape(c["h"], c["w"]).astype(np.int32)
        jj, ii = np.mgrid[0:c["h"], 0:c["w"]]
        xs = c["x0"] + (ii + 0.5) * c["cell"]
        zs = c["z0"] + (jj + 0.5) * c["cell"]
        q = np.column_stack([xs.ravel(), zs.ravel()])
        d, idx = tree.query(q, distance_upper_bound=REACH)
        near = np.isfinite(d)
        if not near.any():
            continue
        cand = np.nonzero(near)[0]
        wet = np.zeros(len(cand), bool)
        for mp in paths:
            wet ^= mp.contains_points(q[cand])            # even-odd: holes (islands) count back as land
        cand = cand[~wet]
        flat = g.ravel().copy()
        top = np.round(tops[idx[cand]] * 100)
        w = np.clip((REACH - d[cand]) / (REACH - FULL), 0.0, 1.0)
        want = np.round(flat[cand] + (top - flat[cand]) * w).astype(np.int32)
        low = (flat[cand] < want) & (top - flat[cand] <= MAX_LIFT * 100)
        if not low.any():
            continue
        lift = (want[low] - flat[cand][low]) / 100.0
        flat[cand[low]] = want[low]
        c["data"] = base64.b64encode(flat.astype("<i2").tobytes()).decode("ascii")
        txt = json.dumps(doc, separators=(",", ":"), ensure_ascii=False)
        (write or (lambda path, s: path.write_text(s, encoding="utf-8")))(p, txt)
        done.append((p.parent.name, int(low.sum()), float(lift.max()), float(np.median(lift))))
    return done


if __name__ == "__main__":
    for tid, n in raise_quays(HERE.parents[1] / "data" / "tiles"):
        print(f"{tid}: {n} quay vertices raised to {QUAY_MIN} m over the sea")
    for tid, n, mx, med in apply(HERE.parents[1] / "data" / "tiles"):
        print(f"{tid}: {n} cells raised (median {med:.2f} m, max {mx:.2f} m)")
