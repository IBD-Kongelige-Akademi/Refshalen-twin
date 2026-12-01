// js/harbour-bus.js
// Copenhagen's harbour buses (Movia lines 991 south / 992 north, data/city/ferry-lines.json from tools/geodata/bus_lines.py build_ferries):
// boats that sail the real sailing line through the district, slow down for each stop (Refshaleøen, Nordre Toldbod, Operaen,
// Nyhavn), lie alongside for a while and sail on. A boat that reaches the end of its line inside the district turns into the
// other line and sails back, so the district always has boats in both directions.
//
// The boat is a simple model of Movia's electric harbour bus after photographs (about 23 x 6.5 m), not a measured model. The motion is js/harbour-bus-motion.js.

import * as THREE from 'three/webgpu';
import { makePath, harbourBusMotion } from './harbour-bus-motion.js';

const LENGTH = 23, BEAM = 6.5;
export const DECK_Y = 1.5; // m over the waterline

export function boatModel() {
  // After photographs of Movia's electric harbour buses: a charcoal hull, Movia-yellow topsides with a black band, a long saloon with
  // big dark windows in yellow frames, the wheelhouse raised over its forward end with a raked windscreen, and the open bow deck
  // where people stand: white bulwarks inside with a black handrail on top, black bollards, the boarding ramp folded up at the
  // stem between two white rounded lockers (a searchlight on one), a bike stand at the saloon front. A small stern deck with the flag.
  // Local +z is the bow; y 0 is the waterline; the deck is at DECK_Y.
  const g = new THREE.Group();
  g.name = 'harbour-bus';
  const mat = (c, r = 0.6, m = 0) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: r, metalness: m });
  const M = {
    hull: mat(0x1d2023, 0.55, 0.2), yellow: mat(0xf3b20c, 0.45, 0.05), black: mat(0x15171a, 0.5), glass: mat(0x10161c, 0.08, 0.7),
    deck: mat(0x6b6e71, 0.9), white: mat(0xeceeed, 0.6), ramp: mat(0x7d8387, 0.7, 0.4), rail: mat(0x1a1c1e, 0.4, 0.5),
    hatch: mat(0x8a8f93, 0.6, 0.2), green: mat(0x3fae49, 0.6), red: mat(0xc8102e, 0.6), steel: mat(0xb9bec2, 0.35, 0.8)
  };
  const box = (w, h, l, x, y, z, m, rx = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    b.position.set(x, y + h / 2, z);
    b.rotation.x = rx;
    b.castShadow = true;
    g.add(b);
    return b;
  };
  const cyl = (r, h, x, y, z, m, n = 10) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, n), m);
    c.position.set(x, y + h / 2, z);
    g.add(c);
    return c;
  };
  const tube = (a, b, r, m) => { // a straight tube between two points
    const pa = new THREE.Vector3(...a), pb = new THREE.Vector3(...b);
    const d = new THREE.Vector3().subVectors(pb, pa);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), m);
    c.position.copy(pa).addScaledVector(d, 0.5);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(c);
  };
  const L = LENGTH, B = BEAM, half = L / 2, D = DECK_Y, hw = B / 2;
  const bowZ = half - 1.2;                 // where the straight sides end and the stem begins
  // hull and topsides with tapered ends
  box(B, 1.0, L - 2.4, 0, -0.6, 0, M.hull);
  box(B, D - 0.4, L - 2.4, 0, 0.4, 0, M.yellow);
  box(B + 0.04, 0.16, L - 2.4, 0, 0.62, 0, M.black);
  box(B + 0.08, 0.14, L - 2.3, 0, 0.36, 0, M.black);
  const wedge = new THREE.CylinderGeometry(hw, hw, 1.0, 3, 1, false, Math.PI / 2, Math.PI);
  const wedgeY = new THREE.CylinderGeometry(hw, hw, D - 0.4, 3, 1, false, Math.PI / 2, Math.PI);
  const wedgeD = new THREE.CylinderGeometry(hw - 0.05, hw - 0.05, 0.08, 3, 1, false, Math.PI / 2, Math.PI);
  for (const [z, sz, rot] of [[bowZ, 0.42, Math.PI], [-half + 1.2, 0.3, 0]]) {
    const a = new THREE.Mesh(wedge, M.hull); a.scale.set(1, 1, sz); a.position.set(0, -0.1, z); a.rotation.y = rot; g.add(a);
    const b = new THREE.Mesh(wedgeY, M.yellow); b.scale.set(1, 1, sz); b.position.set(0, 0.4 + (D - 0.4) / 2, z); b.rotation.y = rot; g.add(b);
    const c = new THREE.Mesh(wedgeD, M.deck); c.scale.set(1, 1, sz); c.position.set(0, D + 0.04, z); c.rotation.y = rot; g.add(c);
  }
  box(B - 0.1, 0.08, L - 2.4, 0, D, 0, M.deck);

  // ---- the saloon: yellow, big dark windows in yellow frames, roof
  const s0 = -half + 1.8, s1 = half - 4.8, sl = s1 - s0, sc = (s0 + s1) / 2, sTop = D + 2.55;
  box(B - 0.4, sTop - D, sl, 0, D, sc, M.yellow);
  box(B - 0.36, 1.45, sl - 1.0, 0, D + 0.6, sc - 0.2, M.glass);
  for (let z = s0 + 0.7; z <= s1 - 0.6; z += 1.75) for (const x of [-1, 1]) box(0.05, 1.45, 0.12, x * (hw - 0.17), D + 0.6, z, M.yellow);
  box(B - 0.2, 0.12, sl + 0.3, 0, sTop, sc, M.yellow);
  box(B - 0.18, 0.06, sl + 0.32, 0, sTop - 0.05, sc, M.black);
  for (const z of [s0 + 2.5, s0 + 6.0, s0 + 9.5]) box(1.6, 0.2, 1.8, 0, sTop + 0.1, z, M.hatch);
  // the saloon front (facing the bow deck): a door on the port side, a window, the bike stand and a lifebuoy box
  box(1.0, 2.0, 0.05, -1.6, D + 0.05, s1 + 0.01, M.glass);
  box(2.0, 0.9, 0.05, 1.0, D + 1.2, s1 + 0.01, M.glass);
  box(0.6, 0.8, 0.35, 2.3, D + 0.4, s1 + 0.2, M.red);
  for (const x of [0.4, 1.0, 1.6]) tube([x, D, s1 + 0.6], [x, D + 0.7, s1 + 0.6], 0.025, M.steel);
  tube([0.2, D + 0.7, s1 + 0.6], [1.8, D + 0.7, s1 + 0.6], 0.025, M.steel);
  // the green "Vi sejler på el" panel aft, both sides
  for (const x of [-1, 1]) box(0.04, 1.6, 1.6, x * (hw - 0.18), D + 0.5, s0 + 1.6, M.green);

  // ---- the wheelhouse over the saloon's forward end, its raked windscreen and side windows
  const w1 = s1 + 0.4, w0 = s1 - 4.2;
  box(B - 1.4, 1.25, w1 - w0, 0, sTop, (w0 + w1) / 2, M.yellow);
  box(B - 1.36, 0.65, w1 - w0 - 1.0, 0, sTop + 0.35, (w0 + w1) / 2 - 0.3, M.glass);
  box(B - 1.6, 0.9, 0.08, 0, sTop + 0.2, w1 + 0.12, M.glass, -0.35);
  box(B - 1.2, 0.1, w1 - w0 + 0.7, 0, sTop + 1.25, (w0 + w1) / 2 + 0.2, M.yellow);
  cyl(0.06, 1.3, 0.8, sTop + 1.35, w0 + 1.0, M.steel, 6);
  cyl(0.18, 0.2, 0.8, sTop + 2.65, w0 + 1.0, M.white, 8);

  // ---- the open bow deck: bulwarks (yellow outside, white inside) with a black handrail, the stem with the folded ramp
  const fz0 = s1, fz1 = bowZ;
  const bwH = 1.05;                                         // bulwark height over the deck
  for (const x of [-1, 1]) {
    box(0.12, bwH, fz1 - fz0, x * (hw - 0.06), D, (fz0 + fz1) / 2, M.yellow);
    box(0.04, bwH - 0.05, fz1 - fz0, x * (hw - 0.14), D, (fz0 + fz1) / 2, M.white);
    tube([x * (hw - 0.1), D + bwH + 0.12, fz0], [x * (hw - 0.1), D + bwH + 0.12, fz1 + 0.3], 0.035, M.rail);
    for (const z of [fz0 + 0.4, (fz0 + fz1) / 2, fz1 - 0.2]) tube([x * (hw - 0.1), D + bwH, z], [x * (hw - 0.1), D + bwH + 0.12, z], 0.03, M.rail);
    // the stem's raking bulwarks, from the end of the side to the ramp opening
    const a = new THREE.Vector3(x * (hw - 0.06), 0, fz1), b = new THREE.Vector3(x * 1.05, 0, fz1 + 1.45);
    const d = new THREE.Vector3().subVectors(b, a);
    const seg = box(0.12, bwH, d.length(), (a.x + b.x) / 2, D, (a.z + b.z) / 2, M.yellow);
    seg.rotation.y = Math.atan2(d.x, d.z);
    const segW = box(0.04, bwH - 0.05, d.length(), (a.x + b.x) / 2 - x * 0.08, D, (a.z + b.z) / 2 - 0.04, M.white);
    segW.rotation.y = Math.atan2(d.x, d.z);
    tube([a.x, D + bwH + 0.12, a.z], [b.x, D + bwH + 0.12, b.z], 0.035, M.rail);
    // bollards at the corners and amidships
    cyl(0.14, 0.4, x * (hw - 0.55), D, fz1 - 0.3, M.rail);
    cyl(0.14, 0.4, x * (hw - 0.55), D, fz0 + 0.8, M.rail);
    // the white rounded lockers either side of the ramp
    const lx = x * 1.75;
    box(1.3, 0.85, 1.4, lx, D, fz1 - 0.45, M.white);
    const top = box(1.3, 0.12, 1.5, lx, D + 0.85, fz1 - 0.5, M.white, 0.28);   // the lid, sloping up towards the stem
    top.position.y += 0.18;
    // the black frames that guide the ramp
    tube([x * 1.0, D, fz1 + 0.75], [x * 1.0, D + 1.9, fz1 + 0.75], 0.035, M.rail);
    tube([x * 1.0, D + 1.9, fz1 + 0.75], [x * 1.0, D + 1.9, fz1 + 1.3], 0.035, M.rail);
    tube([x * 1.0, D + 1.9, fz1 + 1.3], [x * 1.0, D + 0.6, fz1 + 1.3], 0.035, M.rail);
  }
  // the boarding ramp, folded up between the lockers, with its grating rungs on top
  box(1.8, 1.8, 0.14, 0, D, fz1 + 1.2, M.ramp, -0.08);
  for (let k = 0; k < 4; k++) box(1.8, 0.05, 0.08, 0, D + 1.82 + k * 0.07, fz1 + 1.12 + k * 0.05, M.rail);
  box(1.6, 0.03, 0.9, 0, D + 0.01, fz1 - 0.2, M.ramp);            // the ramp's well in the deck
  cyl(0.2, 0.3, 1.9, D + 1.2, fz1 - 0.3, M.white, 10);               // the searchlight on the starboard locker

  // ---- the stern deck: a low rail, the flag
  for (const x of [-1, 1]) tube([x * (hw - 0.1), D + 1.1, -half + 0.6], [x * (hw - 0.1), D + 1.1, s0], 0.03, M.rail);
  tube([-(hw - 0.4), D + 1.1, -half + 0.6], [hw - 0.4, D + 1.1, -half + 0.6], 0.03, M.rail);
  box(0.05, 2.0, 0.05, 0, D, -half + 0.5, M.steel);
  box(0.02, 0.6, 0.9, 0, D + 1.4, -half + 0.05, M.red);
  box(0.03, 0.1, 0.92, 0, D + 1.65, -half + 0.05, M.white);
  box(0.03, 0.62, 0.1, 0, D + 1.39, -half + 0.2, M.white);
  return g;
}

/**
 * The boats in the scene: setLines(doc) builds them from ferry-lines.json, update(dt, t) moves them.
 * `waterLevel` is the local y of the sea (js/tile-grid.js SEA_LEVEL_LOCAL).
 */
export function createHarbourBuses(scene, { waterLevel = 0, perLine = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'harbour-buses';
  scene.add(group);
  const boats = [];
  const stats = { boats: 0, lines: 0 };
  function setLines(doc) {
    for (const b of boats) group.remove(b.mesh);
    boats.length = 0;
    const lines = [];
    for (const line of doc?.lines || []) {
      for (const d of line.directions || []) {
        if (!d.path || d.path.length < 4) continue;
        lines.push({ ref: line.ref, path: makePath(d.path), stops: (d.stops || []).map((s) => s.s) });
      }
    }
    stats.lines = lines.length;
    if (!lines.length) return;
    // one boat per line, half-way along it, so the two directions are not in step
    for (let k = 0; k < lines.length; k++) {
      for (let j = 0; j < perLine; j++) {
        const motion = harbourBusMotion(lines, { line: k, s: lines[k].path.total * ((j + 0.45) / (perLine + 0.5)) });
        const mesh = boatModel();
        group.add(mesh);
        boats.push({ motion, mesh, phase: k * 1.7 + j });
      }
    }
    stats.boats = boats.length;
  }
  function update(dt, t = 0) {
    const step = Math.min(dt, 0.1);
    for (const b of boats) {
      b.motion.step(step);
      const p = b.motion.pose();
      b.mesh.position.set(p.x, waterLevel + 0.05 * Math.sin(t * 0.9 + b.phase), p.z);
      b.mesh.rotation.set(0.006 * Math.sin(t * 0.7 + b.phase), p.heading, 0.01 * Math.sin(t * 0.6 + b.phase));
    }
  }
  return { group, setLines, update, boats, stats };
}
