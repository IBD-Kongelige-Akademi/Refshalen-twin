#!/usr/bin/env python3
"""B&W Hallerne on Refshaleøen (the shipyard's big building halls, 1960-62; GeoDanmark gdk:1234037309, the tall hall, and gdk:1234037308,
the lower hall beside it): a detail override after photographs (Detalje Bygninger/B&W).

Two massive boxes of pale precast concrete panels, almost without openings: tall vertical panels with fine joints and rain streaks, a
flat roof behind a plain parapet, giant hangar gates at the foot of the east gables. Over the tall hall's gate a huge black framed field
fills the gable (the festival's mural field); the lower hall's gable carries a dark sliding screen. The mural itself (Victor Ash,
"Fenrisulven", 2015) is a protected artwork and is not reproduced: the field carries an original motif instead, a ship's propeller in
white line work, after the yard's own history (B&W built ships and their engines here). Heights are the twin's measured eaves.

    uv run --no-project --with numpy,pillow python tools/overrides/bw_hallerne.py
"""
from __future__ import annotations

import argparse
import hashlib
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from override_model import Model, albedo, model_to_glb, periodic_noise, to_image  # noqa: E402
from overrides_lib import SOURCE_FORMAT, TwinFrame, srgb_to_linear, write_json  # noqa: E402

SET = 'bw-hallerne'
TALL, LOW = 'gdk:1234037309', 'gdk:1234037308'
ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = Path.home() / '.local/share/cph-twin/overrides' / SET

PANEL = (0.88, 0.88, 0.85)      # the pale concrete
ROOF = (0.42, 0.43, 0.43)
GATE = (0.36, 0.37, 0.38)
SCREEN = (0.11, 0.12, 0.13)     # the dark sliding screen of the lower hall
FRAME = (0.86, 0.86, 0.83)
FIELD = (0.05, 0.05, 0.055)    # the black field on the tall hall's east gable
TALL_END = 21.0                # m: the tall hall's higher end block at the east gable (point cloud)

ATTRIBUTION = {
    'bw-photos': {'text': 'B&W Hallerne: form read from photographs, roof pitches from the DHM point cloud; the mural is not reproduced',
                  'licence': 'measurements only', 'url': 'https://da.wikipedia.org/wiki/B%26W_Hallerne'},
    'geodanmark': {'text': 'GeoDanmark Bygning (the footprints the model is placed on), Klimadatastyrelsen', 'licence': 'CC BY 4.0',
                   'url': 'https://dataforsyningen.dk'},
}


def rgb(c):
    return tuple(float(v) for v in srgb_to_linear(np.array(c))) + (1.0,)


def panel_texture(n=512):
    """6 x 12 m of precast panels: 2 m wide, joints every 2 m across and 6 m up, rain streaks running down from the top."""
    rs = np.random.default_rng(1962)
    img = np.ones((n, n, 3)) * np.array(albedo(PANEL))
    cols = 3
    for c in range(cols):
        x0, x1 = c * n // cols, (c + 1) * n // cols
        img[:, x0:x1] *= 1 + rs.normal(0, 0.025)
        img[:, x0] *= 0.7
    for r in (0, n // 2):
        img[r, :] *= 0.75
    streak = np.ones(n)
    for _ in range(40):
        x = int(rs.integers(0, n))
        w = int(rs.integers(1, 4))
        streak[x:x + w] *= 1 - rs.uniform(0.03, 0.10)
    fade = np.linspace(1.0, 0.0, n)[:, None] ** 0.6            # the streaks start at the top of each repeat and fade down
    img *= (1 - (1 - streak[None, :]) * fade)[..., None]
    img *= (1 + 0.05 * periodic_noise(n, 1.8, 17, low=2))[..., None]
    return to_image(np.clip(img, 0, 1))


def min_rect(ring):
    """Corners of the minimum-area rectangle around the ring (counter-clockwise from above, x east z south)."""
    best = None
    for i in range(len(ring)):
        e = ring[(i + 1) % len(ring)] - ring[i]
        if np.linalg.norm(e) < 1e-6:
            continue
        a = math.atan2(e[1], e[0])
        U, V = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
        pu, pv = ring @ U, ring @ V
        area = (pu.max() - pu.min()) * (pv.max() - pv.min())
        if best is None or area < best[0]:
            best = (area, U, V, pu.min(), pu.max(), pv.min(), pv.max())
    _, U, V, u0, u1, v0, v1 = best
    return [U * u0 + V * v0, U * u1 + V * v0, U * u1 + V * v1, U * u0 + V * v1]


def frame_of(ring):
    """The hall's frame: corner a, unit U along its length, unit V across, length L, width W."""
    q = min_rect(ring)
    e = [(q[k], q[(k + 1) % 4]) for k in range(4)]
    k = int(np.argmax([np.linalg.norm(b - a) for a, b in e]))
    a, b = e[k]
    L = float(np.linalg.norm(b - a))
    c, d = e[(k + 1) % 4]
    W = float(np.linalg.norm(d - c))
    U = (b - a) / L
    V = (d - c) / W
    return a, U, V, L, W


def quad(m, mat, pts, hint, color):
    m.poly(mat, pts, hint, color=color)


def gabled(m, F, u0, u1, low, wall, ridge, ledge=None, ends=(True, True), mat='panel'):
    """A gabled section of the hall between u0 and u1: long walls up to `wall`, an optional ledge (width, inner eave) where the walls step
    in and up, a pitched roof to `ridge` along the hall, the end walls (pentagons, split into convex pieces) where `ends` says."""
    a, U, V, L, W = F
    P = lambda u, v, y: (a[0] + U[0] * u + V[0] * v, y, a[1] + U[1] * u + V[1] * v)
    out_v0, out_v1 = (-V[0], 0, -V[1]), (V[0], 0, V[1])
    w, eave = ledge if ledge else (0.0, wall)
    white = rgb((1, 1, 1))
    # long walls
    quad(m, mat, [P(u0, 0, low), P(u1, 0, low), P(u1, 0, wall), P(u0, 0, wall)], out_v0, white)
    quad(m, mat, [P(u0, W, low), P(u1, W, low), P(u1, W, wall), P(u0, W, wall)], out_v1, white)
    if ledge:
        quad(m, 'roof', [P(u0, 0, wall), P(u1, 0, wall), P(u1, w, wall), P(u0, w, wall)], (0, 1, 0), rgb(ROOF))
        quad(m, 'roof', [P(u0, W - w, wall), P(u1, W - w, wall), P(u1, W, wall), P(u0, W, wall)], (0, 1, 0), rgb(ROOF))
        quad(m, mat, [P(u0, w, wall), P(u1, w, wall), P(u1, w, eave), P(u0, w, eave)], out_v0, white)
        quad(m, mat, [P(u0, W - w, wall), P(u1, W - w, wall), P(u1, W - w, eave), P(u0, W - w, eave)], out_v1, white)
    # roof planes and a coping on the eaves
    quad(m, 'roof', [P(u0, w, eave), P(u1, w, eave), P(u1, W / 2, ridge), P(u0, W / 2, ridge)], (-V[0], 3, -V[1]), rgb(ROOF))
    quad(m, 'roof', [P(u0, W - w, eave), P(u1, W - w, eave), P(u1, W / 2, ridge), P(u0, W / 2, ridge)], (V[0], 3, V[1]), rgb(ROOF))
    for v, o in ((0, out_v0), (W, out_v1)):
        vv = v + (-0.25 if v == 0 else 0.25)
        quad(m, 'painted', [P(u0, vv, wall - 0.6), P(u1, vv, wall - 0.6), P(u1, vv, wall), P(u0, vv, wall)], o, rgb(FRAME))
    # end walls
    for u, on, sgn in ((u0, ends[0], -1), (u1, ends[1], 1)):
        if not on:
            continue
        o = (U[0] * sgn, 0, U[1] * sgn)
        quad(m, mat, [P(u, 0, low), P(u, W, low), P(u, W, wall), P(u, 0, wall)], o, white)
        if ledge:
            quad(m, mat, [P(u, w, wall), P(u, W - w, wall), P(u, W - w, eave), P(u, w, eave)], o, white)
        m.poly(mat, [P(u, w, eave), P(u, W - w, eave), P(u, W / 2, ridge)], o, color=white)


def gable_features(m, F, u, sgn, g, wall, kind):
    """The east gable at u: the hangar gate at its foot and over it the black field (tall hall) or the dark screen (lower hall)."""
    a, U, V, L, W = F
    out = np.array([U[0] * sgn, U[1] * sgn])
    hint = (out[0], 0, out[1])
    P = lambda v, y, d: (a[0] + U[0] * u + V[0] * v + out[0] * d, y, a[1] + U[1] * u + V[1] * v + out[1] * d)
    H = wall - g
    gw, gh = 0.55 * W, 0.26 * H
    v0 = (W - gw) / 2
    quad(m, 'painted', [P(v0, g, 0.12), P(v0 + gw, g, 0.12), P(v0 + gw, g + gh, 0.12), P(v0, g + gh, 0.12)], hint, rgb(GATE))
    for y in np.arange(g + 1.2, g + gh, 1.2):
        quad(m, 'painted', [P(v0, y, 0.16), P(v0 + gw, y, 0.16), P(v0 + gw, y + 0.12, 0.16), P(v0, y + 0.12, 0.16)], hint, rgb((0.28, 0.29, 0.30)))
    quad(m, 'painted', [P(v0 - 0.8, g + gh, 0.2), P(v0 + gw + 0.8, g + gh, 0.2), P(v0 + gw + 0.8, g + gh + 0.8, 0.2), P(v0 - 0.8, g + gh + 0.8, 0.2)], hint, rgb(FRAME))
    if kind == 'field':
        fw, f0, f1 = 0.62 * W, g + 0.34 * H, g + 0.86 * H
        v1 = (W - fw) / 2
        quad(m, 'painted', [P(v1 - 1.2, f0 - 1.2, 0.2), P(v1 + fw + 1.2, f0 - 1.2, 0.2), P(v1 + fw + 1.2, f1 + 1.2, 0.2), P(v1 - 1.2, f1 + 1.2, 0.2)], hint, rgb(FRAME))
        quad(m, 'painted', [P(v1, f0, 0.3), P(v1 + fw, f0, 0.3), P(v1 + fw, f1, 0.3), P(v1, f1, 0.3)], hint, rgb(FIELD))
    else:
        fw, f0, f1 = 0.86 * W, g + 0.30 * H, g + 0.84 * H
        v1 = (W - fw) / 2
        quad(m, 'painted', [P(v1, f0, 0.2), P(v1 + fw, f0, 0.2), P(v1 + fw, f1, 0.2), P(v1, f1, 0.2)], hint, rgb(SCREEN))
        for v in np.arange(v1 + 4, v1 + fw, 4.0):
            quad(m, 'painted', [P(v - 0.06, f0, 0.24), P(v + 0.06, f0, 0.24), P(v + 0.06, f1, 0.24), P(v - 0.06, f1, 0.24)], hint, rgb((0.2, 0.21, 0.22)))


def east_end(F):
    """(u, sign) of the hall's east end: the end with the larger x."""
    a, U, V, L, W = F
    return (0.0, -1) if U[0] < 0 else (L, 1)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--data', default=str(ROOT / 'data'))
    ap.add_argument('--out', default=str(DEFAULT_OUT))
    a = ap.parse_args()
    data, out = Path(a.data), Path(a.out)
    frame = TwinFrame(data)
    recs, tile = {}, None
    for tid in frame.index['tiles']:
        for gid in (TALL, LOW):
            if gid in frame.buildings(tid):
                recs[gid] = frame.buildings(tid)[gid]
                if gid == TALL:
                    tile = tid
    m = Model()
    low = min(frame.ground_low(r) for r in recs.values()) - 0.25
    # the tall hall (point cloud 2019): a 21 m end block at the east gable, eaves 54.5, ridge 60; the main hall behind it with 4 m
    # ledges at 47 along both sides, the inner walls up to 50 and a ridge at 57 (about 13.5 degrees)
    r = recs[TALL]
    g = r['ground']
    F = frame_of(np.array(r['ring'], float).reshape(-1, 2))
    a, U, V, L, W = F
    ue, sgn = east_end(F)
    if sgn < 0:     # east at u = 0
        gabled(m, F, 0.0, TALL_END, low, g + 54.4, g + 59.9)
        gabled(m, F, TALL_END, L, low, g + 46.9, g + 56.9, ledge=(4.0, g + 49.9), ends=(False, True))
    else:
        gabled(m, F, L - TALL_END, L, low, g + 54.4, g + 59.9)
        gabled(m, F, 0.0, L - TALL_END, low, g + 46.9, g + 56.9, ledge=(4.0, g + 49.9), ends=(True, False))
    gable_features(m, F, ue, sgn, g, g + 54.4, 'field')
    print(f'{TALL}: {L:.0f} x {W:.0f} m, east end at u={ue:.0f}')
    # the lower hall: eaves 35.8, ridge 40 (about 9 degrees), a roof lantern to 43.5 over its middle
    r = recs[LOW]
    g = r['ground']
    F = frame_of(np.array(r['ring'], float).reshape(-1, 2))
    a, U, V, L, W = F
    ue, sgn = east_end(F)
    gabled(m, F, 0.0, L, low, g + 35.6, g + 39.8)
    lan = (a + V * (W / 2 - 4.0), U, V, L, 8.0)
    gabled(m, lan, 16.0, L - 14.0, g + 39.0, g + 41.8, g + 43.3)
    gable_features(m, F, ue, sgn, g, g + 35.6, 'screen')
    print(f'{LOW}: {L:.0f} x {W:.0f} m, east end at u={ue:.0f}')
    materials = {'panel': dict(tile=(6.0, 12.0), roughness=0.92), 'roof': dict(roughness=0.9),
                 'painted': dict(roughness=0.8)}
    textures = {'panel': panel_texture}
    body, mesh, lo, hi = model_to_glb(m, 0.0, (0.0, 0.0, 0.0), materials, textures, SET,
                                      root_extras={'building_id': TALL, 'source_ids': ['bw-photos'], 'attribution': list(ATTRIBUTION),
                                                   'confidence': 'inferred'},
                                      asset_extras={'frame': 'twin local: x east, y up, z south', 'attribution': ATTRIBUTION},
                                      attribution=list(ATTRIBUTION), generator='tools/overrides/bw_hallerne.py')
    rel = f'meshes/{TALL.replace(":", "_")}.glb'
    (out / 'meshes').mkdir(parents=True, exist_ok=True)
    (out / rel).write_bytes(body)
    entry = {
        'tile': tile, 'mode': 'replace', 'covers': [TALL, LOW], 'footprint': {'use': 'gdk'},
        'match': {'kind': 'split', 'iou': None, 'hausdorff': None},
        'source': {'ids': ['bw-photos'], 'kind': 'photographs', 'reconstruction': 'tools/overrides/bw_hallerne.py'},
        'confidence': 'inferred', 'attribution': list(ATTRIBUTION),
        'bounds': [round(float(v), 2) for v in (*lo, *hi)], 'ground': recs[TALL]['ground'], 'low': round(low, 2), 'sunk': 0.25,
        'mesh': {'path': rel, 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()[:16], **mesh},
    }
    write_json(out / 'overrides.json', {'format': SOURCE_FORMAT, 'name': SET, 'attribution': ATTRIBUTION, 'buildings': {TALL: entry}})
    print(f'{out}: {mesh["triangles"]} triangles, {len(body) / 1e6:.2f} MB GLB, {mesh["textureBytes"] / 1e6:.1f} MB textures, top {hi[1]:.2f}')


if __name__ == '__main__':
    main()
