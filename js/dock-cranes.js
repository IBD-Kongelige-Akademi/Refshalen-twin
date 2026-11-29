// js/dock-cranes.js
// The two listed portal cranes on Dokøen, beside the opera: grey lattice crane tracks on tapering trestle legs, each carrying a
// level-luffing crane (a machine house with its A-frame and a lattice jib). Positions and lengths are the OpenStreetMap crane ways
// (man_made=crane, crane:type=portal_crane: ways 465697552 and 465700627, © OpenStreetMap contributors, ODbL); the form is read from
// photographs. A simple model, not a measured one: deck about 9.5 m up, a 2 m deep truss each side of the track, a 24 m jib.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// centrelines (twin local x, z) and track width, from the OSM ways; craneAt: where the crane stands along the track (0..1);
// jibTo: the side its jib points to (+1 / -1: left / right of a -> b), towards the old dry dock between the two tracks
export const DOCK_CRANES = [
  { id: 'osm:way/465697552', a: [-544.35, 793.9], b: [-616.65, 763.55], width: 4.0, craneAt: 0.32, jibTo: 1 },
  { id: 'osm:way/465700627', a: [-598.4, 715.7], b: [-478.55, 768.0], width: 4.4, craneAt: 0.6, jibTo: 1 }
];

const DECK = 9.5;          // m over the ground: top of the track girders
const TRUSS = 2.0;         // girder depth
const LEG_SPACING = 26;    // m between trestles
const END_CANTILEVER = 6;  // m the track runs on past the last trestle
const JIB = 24;            // m
const JIB_ANGLE = 0.85;    // rad over the horizontal

const _z = new THREE.Vector3(0, 0, 1);

/** A square member from p to q (Vector3s), half-section r, as a BufferGeometry in world coordinates. */
function member(p, q, r) {
  const d = new THREE.Vector3().subVectors(q, p);
  const len = d.length();
  const g = new THREE.BoxGeometry(r * 2, r * 2, len);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3().addVectors(p, q).multiplyScalar(0.5),
    new THREE.Quaternion().setFromUnitVectors(_z, d.normalize()),
    new THREE.Vector3(1, 1, 1)
  );
  g.applyMatrix4(m);
  return g;
}

function block(c, size, rotY) {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  g.applyMatrix4(new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(1, 1, 1)));
  return g;
}

/** One track with its crane -> { steel: [geometries], house: [...], glass: [...] } */
function trackParts(spec, ground) {
  const steel = [], house = [], glass = [];
  const [ax, az] = spec.a, [bx, bz] = spec.b;
  const L = Math.hypot(bx - ax, bz - az);
  const t = new THREE.Vector3((bx - ax) / L, 0, (bz - az) / L);    // along the track
  const n = new THREE.Vector3(-t.z, 0, t.x);                          // across it (left of a -> b)
  const g = (s) => ground(ax + t.x * s, az + t.z * s);
  const base = Math.min(g(0), g(L / 2), g(L));
  const P = (s, side, y) => new THREE.Vector3(ax + t.x * s + n.x * side, base + y, az + t.z * s + n.z * side);
  const hw = spec.width / 2;
  // the two girders: top and bottom chords, verticals and diagonals every 2.5 m, a deck and a railing
  for (const side of [-hw, hw]) {
    steel.push(member(P(0, side, DECK), P(L, side, DECK), 0.16));
    steel.push(member(P(0, side, DECK - TRUSS), P(L, side, DECK - TRUSS), 0.14));
    steel.push(member(P(0, side * 1.08, DECK + 1.1), P(L, side * 1.08, DECK + 1.1), 0.03));
    const bays = Math.max(2, Math.round(L / 2.5));
    for (let k = 0; k <= bays; k++) {
      const s = (L * k) / bays;
      steel.push(member(P(s, side, DECK - TRUSS), P(s, side, DECK), 0.07));
      steel.push(member(P(s, side * 1.08, DECK), P(s, side * 1.08, DECK + 1.1), 0.025));
      if (k < bays) {
        const s1 = (L * (k + 1)) / bays;
        steel.push(k % 2 ? member(P(s, side, DECK), P(s1, side, DECK - TRUSS), 0.06) : member(P(s, side, DECK - TRUSS), P(s1, side, DECK), 0.06));
      }
    }
  }
  // cross ties under the deck and a walkway grating
  for (let s = 0; s <= L; s += 5) steel.push(member(P(s, -hw, DECK - TRUSS), P(s, hw, DECK - TRUSS), 0.06));
  const deckGeo = block(P(L / 2, 0, DECK - 0.05), [spec.width + 0.4, 0.1, L], Math.atan2(t.x, t.z));
  steel.push(deckGeo);
  // trestles: from a narrow foot, two raking legs up to the girders either side, braced
  const inner = Math.max(L - 2 * END_CANTILEVER, 1);
  const nLegs = Math.max(2, Math.round(inner / LEG_SPACING) + 1);
  for (let k = 0; k < nLegs; k++) {
    const s = END_CANTILEVER + (inner * k) / (nLegs - 1);
    const sp = Math.min(5.5, s - 0.5, L - s - 0.5);
    for (const side of [-hw, hw]) {
      const foot = P(s, side * 0.55, 0);
      steel.push(member(foot, P(s - sp, side, DECK - TRUSS), 0.18));
      steel.push(member(foot, P(s + sp, side, DECK - TRUSS), 0.18));
      steel.push(member(P(s, side * 0.7, 3.5), P(s, side, DECK - TRUSS), 0.12));
      steel.push(member(P(s - sp * 0.45, side * 0.8, 4.5), P(s + sp * 0.45, side * 0.8, 4.5), 0.08));
    }
    steel.push(member(P(s, -hw * 0.55, 0.3), P(s, hw * 0.55, 0.3), 0.15));
    steel.push(member(P(s, -hw * 0.75, 5.0), P(s, hw * 0.75, 5.0), 0.08));
  }
  // the crane: a low portal on the rails, the machine house across the track, its A-frame and the luffed lattice jib
  const s0 = L * spec.craneAt;
  const jd = n.clone().multiplyScalar(spec.jibTo);                 // the jib's direction (horizontal)
  const rot = Math.atan2(jd.x, jd.z);
  const c = P(s0, 0, DECK);
  house.push(block(c.clone().add(new THREE.Vector3(0, 0.6, 0)), [5.0, 1.2, 5.0], rot));
  const hc = c.clone().add(new THREE.Vector3(0, 1.2 + 1.8, 0)).addScaledVector(jd, -0.8);
  house.push(block(hc, [4.6, 3.6, 7.2], rot));
  house.push(block(hc.clone().add(new THREE.Vector3(0, 1.85, 0)), [4.9, 0.12, 7.5], rot));
  // windows: a band on both long sides and the cab front
  for (const sd of [-1, 1]) {
    const side = new THREE.Vector3(jd.z, 0, -jd.x).multiplyScalar(sd * 2.32);
    for (const off of [-2.2, 0.2, 2.4]) glass.push(block(hc.clone().add(side).addScaledVector(jd, off).add(new THREE.Vector3(0, 0.5, 0)), [0.05, 0.9, 1.2], rot));
  }
  glass.push(block(hc.clone().addScaledVector(jd, 3.62).add(new THREE.Vector3(0, 0.4, 0)), [3.4, 1.0, 0.05], rot));
  // the A-frame over the house
  const top = hc.clone().add(new THREE.Vector3(0, 1.8 + 3.2, 0)).addScaledVector(jd, -1.0);
  const sideV = new THREE.Vector3(jd.z, 0, -jd.x);
  for (const sd of [-1.9, 1.9]) {
    steel.push(member(hc.clone().add(new THREE.Vector3(0, 1.8, 0)).addScaledVector(sideV, sd).addScaledVector(jd, 2.6), top, 0.1));
    steel.push(member(hc.clone().add(new THREE.Vector3(0, 1.8, 0)).addScaledVector(sideV, sd).addScaledVector(jd, -3.4), top, 0.1));
  }
  // the jib: four chords from its heel at the house front to the tip, laced
  const heel = hc.clone().add(new THREE.Vector3(0, -0.6, 0)).addScaledVector(jd, 3.7);
  const dir = jd.clone().multiplyScalar(Math.cos(JIB_ANGLE)).add(new THREE.Vector3(0, Math.sin(JIB_ANGLE), 0));
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
  const tip = heel.clone().addScaledVector(dir, JIB);
  const chord = (u, v, f) => heel.clone().addScaledVector(dir, f * JIB).addScaledVector(sideV, u * (1 - 0.6 * f)).addScaledVector(up, v * (1 - 0.6 * f));
  const corners = [[-0.7, -0.5], [0.7, -0.5], [0.7, 0.5], [-0.7, 0.5]];
  for (const [u, v] of corners) steel.push(member(chord(u, v, 0), chord(u, v, 1), 0.07));
  const lace = 16;
  for (let k = 0; k < lace; k++) {
    const f0 = k / lace, f1 = (k + 1) / lace;
    for (let i = 0; i < 4; i++) {
      const [u0, v0] = corners[i], [u1, v1] = corners[(i + 1) % 4];
      steel.push(member(chord(u0, v0, f0), chord(u1, v1, f1), 0.035));
    }
  }
  // the luffing ties from the A-frame to the tip, the hoist rope and the hook block
  steel.push(member(top, tip, 0.04));
  const hookY = Math.max(DECK + 2, tip.y - base - 11);
  steel.push(member(tip, new THREE.Vector3(tip.x, base + hookY, tip.z), 0.02));
  house.push(block(new THREE.Vector3(tip.x, base + hookY - 0.3, tip.z), [0.45, 0.6, 0.35], rot));
  return { steel, house, glass };
}

/**
 * The cranes in the scene. `ground(x, z)` -> the terrain's local y there (default 0.9, Dokøen's quay).
 * Returns { group }; static, so built once.
 */
export function createDockCranes(scene, { ground = () => 0.9 } = {}) {
  const group = new THREE.Group();
  group.name = 'dock-cranes';
  const parts = { steel: [], house: [], glass: [] };
  const safeGround = (x, z) => {
    const y = ground(x, z);
    return Number.isFinite(y) ? y : 0.9;
  };
  for (const spec of DOCK_CRANES) {
    const p = trackParts(spec, safeGround);
    for (const k of Object.keys(parts)) parts[k].push(...p[k]);
  }
  const mats = {
    steel: new THREE.MeshStandardNodeMaterial({ color: 0xb9c0c6, roughness: 0.55, metalness: 0.4 }),
    house: new THREE.MeshStandardNodeMaterial({ color: 0xc6ccd1, roughness: 0.6, metalness: 0.25 }),
    glass: new THREE.MeshStandardNodeMaterial({ color: 0x1a232b, roughness: 0.1, metalness: 0.6 })
  };
  for (const [k, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list.map((g) => g.toNonIndexed())), mats[k]);
    mesh.name = `dock-cranes-${k}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    for (const g of list) g.dispose();
  }
  scene.add(group);
  return { group };
}
