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

export function boatModel() {
  // After photos of Movia's electric harbour buses (PAS 80): a low charcoal hull, Movia-yellow sides with a black band, a long yellow
  // saloon with a dark window band, the raised wheelhouse at the bow end with its wide windscreen, open decks with railings at both
  // ends (the aft one where people stand), roof hatches and a Danish flag astern. Local +z is the bow; y 0 is the waterline.
  const g = new THREE.Group();
  g.name = 'harbour-bus';
  const mat = (c, r = 0.6, m = 0) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: r, metalness: m });
  const M = {
    hull: mat(0x1d2023, 0.55, 0.2), yellow: mat(0xf3b20c, 0.45, 0.05), black: mat(0x15171a, 0.5), glass: mat(0x10161c, 0.08, 0.7),
    deck: mat(0x6d7074, 0.85), rail: mat(0xb9bec2, 0.35, 0.8), hatch: mat(0x8a8f93, 0.6, 0.2), green: mat(0x3fae49, 0.6),
    white: mat(0xf2f2f2, 0.6), red: mat(0xc8102e, 0.6)
  };
  const box = (w, h, l, x, y, z, m) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    b.position.set(x, y + h / 2, z);
    b.castShadow = true;
    g.add(b);
    return b;
  };
  const L = LENGTH, B = BEAM, half = L / 2;
  // hull below the waterline band and the yellow topsides, with tapered ends
  box(B, 1.0, L - 2.4, 0, -0.6, 0, M.hull);
  box(B, 1.1, L - 2.4, 0, 0.4, 0, M.yellow);
  box(B + 0.04, 0.16, L - 2.4, 0, 0.62, 0, M.black);           // the black band
  box(B + 0.08, 0.14, L - 2.3, 0, 0.36, 0, M.black);           // the rubbing strake
  const wedge = new THREE.CylinderGeometry(B / 2, B / 2, 1.0, 3, 1, false, Math.PI / 2, Math.PI);
  const wedgeY = new THREE.CylinderGeometry(B / 2, B / 2, 1.1, 3, 1, false, Math.PI / 2, Math.PI);
  for (const [z, sz, rot] of [[half - 1.2, 0.42, Math.PI], [-half + 1.2, 0.3, 0]]) {
    const a = new THREE.Mesh(wedge, M.hull); a.scale.set(1, 1, sz); a.position.set(0, -0.1, z); a.rotation.y = rot; g.add(a);
    const b = new THREE.Mesh(wedgeY, M.yellow); b.scale.set(1, 1, sz); b.position.set(0, 0.95, z); b.rotation.y = rot; g.add(b);
  }
  box(B - 0.1, 0.08, L - 2.4, 0, 1.5, 0, M.deck);
  // the saloon: yellow, a dark window band all round, yellow roof
  const s0 = -half + 6.2, s1 = half - 3.6, sl = s1 - s0, sc = (s0 + s1) / 2;
  box(B - 0.5, 2.5, sl, 0, 1.5, sc, M.yellow);
  box(B - 0.46, 1.25, sl - 1.2, 0, 2.2, sc - 0.3, M.glass);
  box(B - 0.3, 0.14, sl + 0.3, 0, 4.0, sc, M.yellow);
  // the raised wheelhouse at the bow end, its windscreen and side windows
  const w0 = s1 - 4.4;
  box(B - 1.6, 1.3, 4.0, 0, 4.1, w0 + 2.0, M.yellow);
  box(B - 1.56, 0.7, 3.2, 0, 4.4, w0 + 1.9, M.glass);
  const screen = box(B - 1.8, 0.8, 0.1, 0, 4.35, w0 + 4.02, M.glass);
  screen.rotation.x = -0.25;
  box(B - 1.4, 0.1, 4.4, 0, 5.4, w0 + 2.0, M.yellow);
  box(0.12, 1.4, 0.12, 0, 5.5, w0 + 1.0, M.rail);              // the light mast
  box(0.3, 0.2, 0.3, 0, 6.9, w0 + 1.0, M.white);
  // roof hatches
  for (const z of [s0 + 2.2, s0 + 5.2, s0 + 8.2]) box(1.6, 0.22, 1.8, 0, 4.14, z, M.hatch);
  // the green "Vi sejler på el" panel at the aft end of the saloon, both sides
  for (const x of [-1, 1]) box(0.04, 1.6, 1.6, x * (B / 2 - 0.23), 2.0, s0 + 1.0, M.green);
  // railings round the open decks: posts and a top rail, 1.1 m high
  const rail = (za, zb) => {
    for (const x of [-1, 1]) {
      box(0.06, 0.06, zb - za, x * (B / 2 - 0.08), 2.55, (za + zb) / 2, M.rail);
      box(0.04, 0.04, zb - za, x * (B / 2 - 0.08), 2.0, (za + zb) / 2, M.rail);
      for (let z = za; z <= zb + 0.01; z += 1.2) box(0.06, 1.1, 0.06, x * (B / 2 - 0.08), 1.5, z, M.rail);
    }
  };
  rail(-half + 0.6, s0);
  rail(s1, half - 0.6);
  box(B - 0.4, 0.06, 0.06, 0, 2.55, -half + 0.6, M.rail);
  box(B - 1.0, 0.06, 0.06, 0, 2.55, half - 0.6, M.rail);
  // a life ring on the aft saloon wall and the flag astern
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 6, 14), M.red);
  ring.position.set(B / 2 - 0.7, 2.6, s0 - 0.02); g.add(ring);
  box(0.05, 2.0, 0.05, 0, 1.5, -half + 0.5, M.rail);
  box(0.02, 0.6, 0.9, 0, 2.9, -half + 0.05, M.red);
  box(0.03, 0.1, 0.92, 0, 3.15, -half + 0.05, M.white);
  box(0.03, 0.62, 0.1, 0, 2.89, -half + 0.2, M.white);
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
