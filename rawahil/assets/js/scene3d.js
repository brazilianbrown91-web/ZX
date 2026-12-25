/* Rawahil — 3D yard scene (three.js r160). Everything is modelled in code: no external assets. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const C = { blue: 0x2f5bea, blueDeep: 0x2349cc, white: 0xf6f7fb, ground: 0xe3e6f3, pad: 0xeceef8, road: 0xd3d8ec, yellow: 0xf2b630,
  orange: 0xf0862b, green: 0x4cb86a, greenDark: 0x3a9a55, trunk: 0x8a5a3c, card: 0xd4a066, glass: 0x1d2440, tyre: 0x22252f, grey: 0x9aa1b8 };

/* ---------- procedural textures ---------- */
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); return t;
}
const ribs = (base, dark, n = 16, vertical = true) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const p = (i / n) * (vertical ? w : h), s = (vertical ? w : h) / n;
    const gr = vertical ? g.createLinearGradient(p, 0, p + s, 0) : g.createLinearGradient(0, p, 0, p + s);
    gr.addColorStop(0, dark); gr.addColorStop(.18, base); gr.addColorStop(.6, base); gr.addColorStop(.85, dark); gr.addColorStop(1, base);
    g.fillStyle = gr; vertical ? g.fillRect(p, 0, s, h) : g.fillRect(0, p, w, s); }
};
const T = {};
function buildTextures() {
  T.roof = canvasTex(256, 64, ribs("#2f5bea", "#2449c4", 18));
  T.wallW = canvasTex(256, 64, ribs("#f4f5fa", "#d9dced", 20));
  T.wallB = canvasTex(256, 64, ribs("#2f5bea", "#284fd0", 20));
  T.door = canvasTex(64, 128, (g, w, h) => { g.fillStyle = "#eef0f6"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = "#cfd3e2"; g.fillRect(0, y, w, 1.5); }
    g.fillStyle = "#3a4064"; g.fillRect(w * .1, h * .22, w * .8, h * .07); });
  T.container = canvasTex(256, 64, ribs("#2f9a6a", "#25805a", 24));
  T.box = canvasTex(64, 64, (g, w, h) => { g.fillStyle = "#d6a36b"; g.fillRect(0, 0, w, h); g.fillStyle = "#c08a52"; g.fillRect(w * .44, 0, w * .12, h);
    g.fillStyle = "rgba(0,0,0,.06)"; g.fillRect(0, h - 4, w, 4); g.fillStyle = "#fff"; g.fillRect(w * .1, h * .62, w * .22, h * .14); });
  T.badge = canvasTex(256, 256, (g, w) => { g.fillStyle = "#fff"; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 4, 0, 7); g.fill();
    g.strokeStyle = "#dfe5ff"; g.lineWidth = 10; g.stroke(); g.fillStyle = "#2f5bea";
    g.beginPath(); g.moveTo(128, 46); g.lineTo(190, 80); g.lineTo(190, 150); g.lineTo(128, 184); g.lineTo(66, 150); g.lineTo(66, 80); g.closePath(); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(128, 70); g.lineTo(168, 92); g.lineTo(128, 114); g.lineTo(88, 92); g.closePath(); g.fill();
    g.font = "700 30px Inter, system-ui, sans-serif"; g.textAlign = "center"; g.fillStyle = "#2f5bea"; g.fillText("RUH-01", 128, 224); }, [1, 1]);
  T.trailer = (brand, color) => canvasTex(512, 128, (g, w, h) => { g.fillStyle = "#f7f8fc"; g.fillRect(0, 0, w, h);
    g.fillStyle = color; g.fillRect(0, h - 22, w, 22); g.fillRect(w * .06, h * .28, 54, 54);
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(w * .06 + 27, h * .28 + 8); g.lineTo(w * .06 + 46, h * .28 + 18); g.lineTo(w * .06 + 46, h * .28 + 38); g.lineTo(w * .06 + 27, h * .28 + 48); g.lineTo(w * .06 + 8, h * .28 + 38); g.lineTo(w * .06 + 8, h * .28 + 18); g.closePath(); g.fill();
    g.fillStyle = color; g.font = "700 46px 'IBM Plex Sans Arabic', system-ui, sans-serif"; g.textBaseline = "middle"; g.fillText(brand, w * .06 + 70, h * .28 + 28);
    for (let x = 0; x < w; x += 64) { g.fillStyle = "rgba(20,25,53,.05)"; g.fillRect(x, 0, 2, h - 22); } });
  T.label = (txt) => canvasTex(128, 64, (g, w, h) => { g.fillStyle = "#2f5bea"; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.font = "700 40px Inter, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, w / 2, h / 2 + 2); });
}

const M = {};
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .72, metalness: 0, ...o });
function buildMaterials() {
  Object.assign(M, { blue: std(C.blue, { roughness: .55 }), blueDeep: std(C.blueDeep), white: std(C.white, { roughness: .6 }), grey: std(C.grey, { roughness: .5, metalness: .3 }),
    dark: std(0x2b3045, { roughness: .6 }), tyre: std(C.tyre, { roughness: .9 }), hub: std(0xc8ccd8, { metalness: .6, roughness: .35 }),
    glass: std(C.glass, { roughness: .15, metalness: .4 }), orange: std(C.orange), yellow: std(C.yellow, { roughness: .5 }), wood: std(0xb58456, { roughness: .9 }),
    box: std(0xffffff, { map: T.box }), leaf: std(C.green, { roughness: .8 }), leaf2: std(C.greenDark, { roughness: .8 }), trunk: std(C.trunk), skin: std(0xd9a37a), navy: std(0x27315c),
    vest: std(0xf28a2e), helmet: std(0xffffff, { roughness: .4 }), helmetY: std(0xf5c04a, { roughness: .4 }), light: std(0xfff6d8, { emissive: 0xfff2c6, emissiveIntensity: .6 }),
    red: std(0xe5484d), redLight: std(0xff5a5a, { emissive: 0xff2020, emissiveIntensity: .4 }) });
}

/* ---------- builders ---------- */
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const rbox = (w, h, d, r, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const cyl = (rt, rb, h, m, seg = 20) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.castShadow = true; return o; };
const flat = (w, d, color, x, z, y = .02) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color, roughness: 1 })); o.rotation.x = -Math.PI / 2; o.position.set(x, y, z); o.receiveShadow = true; return o; };

function texMat(tex, rx, ry, extra = {}) { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return std(0xffffff, { map: t, ...extra }); }

function building({ x0, x1, z0, z1, h, rise, wall, roofRepeat }) {
  const g = new THREE.Group(), w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const wf = texMat(wall, w / 3, 1), ws = texMat(wall, d / 3, 1);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [ws, ws, M.blue, M.blue, wf, wf]); body.position.set(cx, h / 2, cz); body.castShadow = body.receiveShadow = true; g.add(body);
  g.add(box(w + .1, .45, d + .1, M.blue, cx, .22, cz));
  [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(([x, z]) => g.add(box(.35, h, .35, M.blue, x, h / 2, z)));
  const half = d / 2 + .6, slope = Math.hypot(half, rise), ang = Math.atan2(rise, half), rm = texMat(T.roof, (w + 1.4) / 2.2, 1);
  [-1, 1].forEach((s) => { const r = box(w + 1.4, .25, slope, rm, cx, h + rise / 2, cz + s * half / 2); r.rotation.x = s * ang; g.add(r); });
  const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.closePath();
  [x0 - .01, x1 + .01].forEach((x, i) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(tri), M.blue); m.position.set(x, h, cz); m.rotation.y = i ? Math.PI / 2 : -Math.PI / 2; m.castShadow = true; g.add(m); });
  g.add(box(w + 1.5, .3, .35, M.blueDeep, cx, h + rise + .05, cz));
  g.userData = { cx, cz, h, rise, half, ang, z1 };
  return g;
}

function tree(x, z, s = 1) {
  const g = new THREE.Group(); const t = cyl(.18 * s, .26 * s, 2 * s, M.trunk, 8); t.position.y = s; g.add(t);
  const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 * s, 2), M.leaf); c.position.y = 2.9 * s; c.scale.y = 1.15; c.castShadow = true; g.add(c);
  const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(.8 * s, 1), M.leaf2); c2.position.set(.6 * s, 2.3 * s, .5 * s); c2.castShadow = true; g.add(c2);
  g.position.set(x, 0, z); return g;
}
function pallet(x, z, layers = 2, rot = 0) {
  const g = new THREE.Group(); g.add(box(1.3, .18, 1.3, M.wood, 0, .09, 0));
  for (let l = 0; l < layers; l++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) g.add(box(.6, .5, .6, M.box, -.31 + i * .62, .44 + l * .51, -.31 + j * .62));
  g.position.set(x, 0, z); g.rotation.y = rot; return g;
}
function rack(x, z, len = 8, rot = 0) {
  const g = new THREE.Group(), bays = Math.round(len / 2.4);
  for (let i = 0; i <= bays; i++) [-.6, .6].forEach((dz) => g.add(box(.14, 4.4, .14, M.blue, -len / 2 + i * (len / bays), 2.2, dz)));
  [1.25, 2.5, 3.75].forEach((y, li) => { [-.6, .6].forEach((dz) => g.add(box(len, .16, .1, M.orange, 0, y, dz)));
    for (let i = 0; i < bays; i++) if ((i + li) % 3 !== 2) { const bx = -len / 2 + (i + .5) * (len / bays); g.add(box(1.6, .1, 1.1, M.wood, bx, y + .13, 0)); g.add(box(.7, .6, .9, M.box, bx - .4, y + .48, 0)); g.add(box(.7, .6, .9, M.box, bx + .4, y + .48, 0)); } });
  g.position.set(x, 0, z); g.rotation.y = rot; return g;
}
function lamp(x, z, rot = 0) {
  const g = new THREE.Group(); const p = cyl(.08, .12, 7, M.grey, 8); p.position.y = 3.5; g.add(p);
  g.add(box(2, .1, .12, M.grey, .95, 7, 0)); g.add(box(.7, .16, .4, M.light, 1.8, 6.9, 0)); g.position.set(x, 0, z); g.rotation.y = rot; return g;
}
function person(vest = M.vest, hat = M.helmet) {
  const g = new THREE.Group();
  const legs = [-.13, .13].map((dx) => { const l = cyl(.09, .09, .8, M.navy, 8); l.position.set(dx, .4, 0); g.add(l); return l; });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.24, .45, 4, 10), vest); body.position.y = 1.15; body.castShadow = true; g.add(body);
  const arms = [-.32, .32].map((dx) => { const a = cyl(.07, .07, .62, vest, 6); a.position.set(dx, 1.12, 0); g.add(a); return a; });
  const head = new THREE.Mesh(new THREE.SphereGeometry(.17, 14, 12), M.skin); head.position.y = 1.67; head.castShadow = true; g.add(head);
  const hh = new THREE.Mesh(new THREE.SphereGeometry(.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat); hh.position.y = 1.72; g.add(hh);
  const brim = cyl(.25, .25, .03, hat, 14); brim.position.y = 1.73; g.add(brim);
  g.userData.walk = (t) => { const s = Math.sin(t * 6) * .35; legs[0].rotation.x = s; legs[1].rotation.x = -s; arms[0].rotation.x = -s; arms[1].rotation.x = s; };
  return g;
}
function wheel(r = .5, w = .38) { const g = new THREE.Group(); const t = cyl(r, r, w, M.tyre, 22); t.rotation.z = Math.PI / 2; g.add(t); const h = cyl(r * .55, r * .55, w + .02, M.hub, 14); h.rotation.z = Math.PI / 2; g.add(h); return g; }

/* truck: local +Z is forward (cab). Rear of trailer at z=0. */
function truck({ cab = C.blue, brand = "رواحل", brandColor = "#2f5bea", reefer = false }) {
  const g = new THREE.Group(), cabM = std(cab, { roughness: .45, metalness: .15 }), W = 2.5, TL = 7.4;
  g.add(box(1.1, .35, TL + 2.4, M.dark, 0, .75, (TL + 2.4) / 2));
  const side = texMat(T.trailer(brand, brandColor), 1, 1), sideFlip = side.clone(); sideFlip.map = side.map.clone(); sideFlip.map.repeat.set(-1, 1); sideFlip.map.offset.set(1, 0); sideFlip.map.needsUpdate = true;
  const solid = [side, sideFlip, M.white, M.white, M.white, M.white];
  const ghostM = new THREE.MeshStandardMaterial({ color: 0xaebdff, transparent: true, opacity: .18, roughness: .2, depthWrite: false });
  const trailer = new THREE.Mesh(new THREE.BoxGeometry(W, 3, TL), solid); trailer.position.set(0, 2.45, TL / 2); trailer.castShadow = trailer.receiveShadow = true; g.add(trailer);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(trailer.geometry), new THREE.LineBasicMaterial({ color: 0x2f5bea, transparent: true, opacity: .75 }));
  edges.position.copy(trailer.position); edges.visible = false; g.add(edges);
  const cargo = new THREE.Group(); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) cargo.add(pallet(-.62 + j * 1.24, .8 + i * 1.6, 2 + ((i + j) % 2))); cargo.position.y = .95; cargo.visible = false; g.add(cargo);
  if (reefer) g.add(box(1.8, 1.2, .5, M.grey, 0, 3.2, TL + .2));
  const cz = TL + 1.55;
  g.add(rbox(W, 2.5, 2.2, .28, cabM, 0, 2.05, cz));
  g.add(rbox(W - .1, .7, 1.4, .25, cabM, 0, 3.55, cz - .35));
  g.add(box(W - .3, .95, .06, M.glass, 0, 2.6, cz + 1.11));
  [-1, 1].forEach((s) => { g.add(box(.06, .75, 1.1, M.glass, s * (W / 2 + .01), 2.6, cz + .2)); g.add(box(.08, .5, .1, M.dark, s * (W / 2 + .2), 2.6, cz + .9));
    g.add(box(.42, .22, .06, M.light, s * .85, 1.25, cz + 1.12)); });
  g.add(box(W - .6, .7, .06, M.dark, 0, 1.6, cz + 1.12));
  g.add(box(W + .05, .35, .3, M.grey, 0, .85, cz + 1.05));
  [cz + .3, 1.6, .5].forEach((z) => [-1, 1].forEach((s) => { const w = wheel(); w.position.set(s * 1.05, .5, z); g.add(w); }));
  [-1, 1].forEach((s) => { const w = wheel(); w.position.set(s * 1.05, .5, 2.7); g.add(w); });
  g.add(box(W, .14, .1, M.redLight, 0, 1.15, -.02));
  g.userData = { trailer, solid, ghostM, edges, cargo, length: TL + 2.8 };
  return g;
}
function forklift() {
  const g = new THREE.Group(), body = std(C.yellow, { roughness: .45 });
  g.add(rbox(1.3, .9, 1.9, .18, body, 0, .75, 0)); g.add(rbox(1.3, .7, .55, .12, M.dark, 0, .95, -.85));
  [[-.55, .55], [.55, .55], [-.55, -.65], [.55, -.65]].forEach(([x, z]) => g.add(box(.08, 1.5, .08, M.dark, x, 1.95, z)));
  g.add(box(1.25, .08, 1.35, M.dark, 0, 2.7, -.05)); g.add(box(.7, .5, .5, M.dark, 0, 1.45, -.25));
  const op = person(M.vest, M.helmetY); op.scale.setScalar(.78); op.position.set(0, .75, -.3); g.add(op);
  const mast = new THREE.Group(); [-.38, .38].forEach((x) => mast.add(box(.1, 2.6, .12, M.grey, x, 1.4, 1.08)));
  const carriage = new THREE.Group(); carriage.add(box(.95, .5, .08, M.grey, 0, .55, 1.18)); [-.25, .25].forEach((x) => carriage.add(box(.12, .06, 1.1, M.grey, x, .32, 1.7)));
  const load = pallet(0, 1.7, 1); load.scale.setScalar(.8); load.position.y = .36; load.visible = false; carriage.add(load);
  mast.add(carriage); g.add(mast);
  [[-.6, .6], [.6, .6], [-.6, -.6], [.6, -.6]].forEach(([x, z]) => { const w = wheel(.3, .26); w.position.set(x, .3, z); g.add(w); });
  g.userData = { carriage, load };
  return g;
}
function pin() {
  const g = new THREE.Group(), m = std(C.blue, { roughness: .35 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(.55, 20, 16), m); head.position.y = 2.4; head.castShadow = true; g.add(head);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(.44, 1, 18), m); tip.rotation.x = Math.PI; tip.position.y = 1.75; g.add(tip);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 10), M.white); dot.position.set(0, 2.42, .42); g.add(dot); return g;
}
function bracket(w, h, d, color = 0x2f5bea) {
  const L = Math.min(w, h, d) * .28, pts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const p = [sx * w / 2, sy * h / 2, sz * d / 2];
    pts.push(...p, p[0] - sx * L, p[1], p[2], ...p, p[0], p[1] - sy * L, p[2], ...p, p[0], p[1], p[2] - sz * L); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color }));
}

/* ---------- scene ---------- */
export function createScene(container, { onSelect } = {}) {
  buildTextures(); buildMaterials();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe9ecf7); scene.fog = new THREE.Fog(0xe9ecf7, 150, 300);
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 600);
  const HOME = { pos: new THREE.Vector3(62, 54, 70), target: new THREE.Vector3(2, 0, 6) };
  camera.position.copy(HOME.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, dampingFactor: .08, maxPolarAngle: 1.22, minPolarAngle: .35, minDistance: 22, maxDistance: 190, screenSpacePanning: false });
  controls.target.copy(HOME.target);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xc4cae6, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(-38, 70, 42); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 220 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  scene.add(sun);

  /* ground, yard, roads */
  scene.add(flat(400, 400, C.ground, 0, 0, 0));
  scene.add(flat(78, 56, C.pad, -6, 4, .01));
  const RX = 40; scene.add(flat(14, 400, C.road, RX, 0, .015));
  for (let z = -190; z < 190; z += 7) scene.add(flat(.25, 3.2, 0xffffff, RX, z, .03));
  [RX - 6.6, RX + 6.6].forEach((x) => scene.add(flat(.18, 400, 0xffffff, x, 0, .03)));
  scene.add(flat(14, 9, C.road, 30, 24, .016));
  for (let x = -40; x < 26; x += 3.4) scene.add(flat(1.7, .18, C.yellow, x, 24, .03));
  scene.add(flat(70, 9, 0xe6e9f5, -6, 24, .014));
  const bay = (x, z, w, d) => { [[w, .14, x, z - d / 2], [w, .14, x, z + d / 2], [.14, d, x - w / 2, z], [.14, d, x + w / 2, z]].forEach(([a, b, px, pz]) => scene.add(flat(a, b, C.yellow, px, pz, .03))); };
  bay(-26, 12, 6, 4); bay(-26, 17, 6, 4); bay(-18, 14.5, 5, 9);
  [-8, 0, 8].forEach((x) => { scene.add(flat(.16, 12, C.yellow, x - 2.6, 11.5, .03)); scene.add(flat(.16, 12, C.yellow, x + 2.6, 11.5, .03)); });
  const arrow = new THREE.Shape(); arrow.moveTo(0, 1.6); arrow.lineTo(1, 0); arrow.lineTo(.35, 0); arrow.lineTo(.35, -1.6); arrow.lineTo(-.35, -1.6); arrow.lineTo(-.35, 0); arrow.lineTo(-1, 0); arrow.closePath();
  [[RX + 3.3, 30, 0], [RX - 3.3, -10, Math.PI]].forEach(([x, z, r]) => { const a = new THREE.Mesh(new THREE.ShapeGeometry(arrow), new THREE.MeshBasicMaterial({ color: 0xffffff })); a.rotation.set(-Math.PI / 2, 0, r); a.position.set(x, .04, z); scene.add(a); });

  /* warehouse */
  const A = building({ x0: -15, x1: 15, z0: -9, z1: 5, h: 7.2, rise: 2.6, wall: T.wallW });
  const B = building({ x0: -28, x1: -14, z0: -16, z1: -2, h: 9.6, rise: 2.8, wall: T.wallB });
  scene.add(A, B);
  const u = A.userData, badge = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), std(0xffffff, { map: T.badge, roughness: .5 }));
  badge.position.set(0, u.h + u.rise / 2 + .2, u.cz + u.half / 2); badge.rotation.x = -Math.PI / 2 + u.ang; scene.add(badge);
  const DOORS = [-8, 0, 8];
  DOORS.forEach((x, i) => {
    scene.add(box(4.8, .35, .5, M.blue, x, 5.55, 5.15)); [-1, 1].forEach((s) => scene.add(box(.35, 5.6, .5, M.blue, x + s * 2.4, 2.8, 5.15)));
    const d = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 5.2), std(0xffffff, { map: T.door })); d.position.set(x, 2.75, 5.06); scene.add(d);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .55), new THREE.MeshBasicMaterial({ map: T.label("D" + (i + 1)) })); plate.position.set(x, 6.05, 5.42); scene.add(plate);
    [-1.7, 1.7].forEach((dx) => scene.add(box(.4, .6, .35, M.dark, x + dx, 1.1, 5.4)));
    scene.add(box(.2, .2, .1, M.redLight, x + 2.1, 4.9, 5.42));
  });
  scene.add(box(4.2, 5, .3, std(0xffffff, { map: T.door }), -21, 2.5, -1.85));
  [[-11, 5.06], [11.8, 5.06]].forEach(([x, z]) => scene.add(box(1.6, .9, .06, M.glass, x, 4.6, z)));

  /* props */
  scene.add(rack(21, -6, 9.6), rack(21, -1.5, 9.6));
  [[-31, 6], [-28.5, 7.5], [-33, 9], [-23, 9], [-29, 3]].forEach(([x, z], i) => scene.add(pallet(x, z, 1 + (i % 3), i * .3)));
  [[24, 6], [26, 8], [22.5, 9.5], [27.5, 3.5]].forEach(([x, z], i) => scene.add(pallet(x, z, 1 + (i % 2), i)));
  [[29.5, -8], [30.8, -8], [29.5, -9.4]].forEach(([x, z]) => scene.add(box(1.2, 1.5, 1.2, M.blue, x, .75, z)));
  const cont = new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 2.4), [texMat(T.container, 1, 1), texMat(T.container, 1, 1), M.dark, M.dark, texMat(T.container, 2.4, 1), texMat(T.container, 2.4, 1)]);
  cont.position.set(-42, 1.3, -4); cont.rotation.y = .1; cont.castShadow = true; scene.add(cont);
  [[-34, -18], [-22, -24], [-6, -18], [6, -16], [16, -15], [28, -14], [-40, 14], [-44, 2], [30, 32], [-30, 36], [52, -20], [54, 10], [52, 40]].forEach(([x, z], i) => scene.add(tree(x, z, .9 + (i % 3) * .15)));
  [[33, 16], [33, -2], [-12, 30], [14, 30]].forEach(([x, z], i) => scene.add(lamp(x, z, i < 2 ? Math.PI : -Math.PI / 2)));
  /* gate */
  const gate = new THREE.Group(); gate.add(box(2.4, 2.6, 2.4, M.white, 0, 1.3, 0)); gate.add(box(2.9, .35, 2.9, M.blue, 0, 2.8, 0)); gate.add(box(1.6, .9, .05, M.glass, 0, 1.7, 1.22)); gate.position.set(32, 0, 30); scene.add(gate);
  const arm = new THREE.Group(); for (let i = 0; i < 6; i++) arm.add(box(1, .16, .16, i % 2 ? M.white : M.red, -.5 - i, 0, 0)); arm.position.set(30.6, 1.15, 28.6); scene.add(arm);
  scene.add(box(.3, 1.2, .3, M.red, 30.6, .6, 28.6));
  const pins = [[25, 4.5], [28.5, 6.5], [23.6, 11.2]].map(([x, z]) => { const p = pin(); p.position.set(x, 0, z); scene.add(p); return p; });

  /* workers */
  const walkers = [[-24, 13, -16, 13], [12, 12, 12, 19], [27, 0, 27, 10], [-6, 19, 6, 19]].map(([x0, z0, x1, z1], i) => {
    const p = person(); p.position.set(x0, 0, z0); scene.add(p); return { p, a: new THREE.Vector3(x0, 0, z0), b: new THREE.Vector3(x1, 0, z1), sp: .05 + i * .012, k: i * .3 }; });

  /* dynamic objects */
  const objects = new Map(); let selected = null, follow = false;
  const pickables = [];
  const selBracket = bracket(1, 1, 1); selBracket.visible = false; scene.add(selBracket);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.25, 48), new THREE.MeshBasicMaterial({ color: 0x2f5bea, transparent: true, opacity: .5, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .05; ring.visible = false; scene.add(ring);

  const LIFT_PATHS = [[[-24, 6], [-19, 2], [-12, 8.5]], [[-30, 12], [-22, 10], [-26, 4]], [[17, 3], [24, 2.2], [26.5, 9]]];
  function addTruck(v) {
    const colors = { general: C.purple ?? 0x6a4de0, customs: 0x23263a, carrier: C.blue, reefer: 0x2f5bea };
    const g = truck({ cab: v.type === "general" ? 0x6a4de0 : colors[v.type] || C.blue, brand: v.type === "reefer" ? "تبريد الشرق" : "رواحل", brandColor: v.type === "general" ? "#6a4de0" : "#2f5bea", reefer: v.type === "reefer" });
    g.traverse((o) => (o.userData.pick = v.ticket)); scene.add(g);
    objects.set(v.ticket, { kind: "truck", g, v, t: Math.random() * 100 }); pickables.push(g);
  }
  function addLift(l, i) {
    const g = forklift(); g.traverse((o) => (o.userData.pick = l.id)); scene.add(g);
    objects.set(l.id, { kind: "lift", g, v: l, path: LIFT_PATHS[i % 3], seg: 0, f: 0, wait: 0 }); pickables.push(g);
  }
  function setData({ trucks = [], lifts = [] }) {
    const ids = new Set([...trucks.map((t) => t.ticket), ...lifts.map((l) => l.id)]);
    for (const [id, o] of objects) if (!ids.has(id)) { scene.remove(o.g); objects.delete(id); }
    trucks.forEach((v) => (objects.has(v.ticket) ? (objects.get(v.ticket).v = v) : addTruck(v)));
    lifts.forEach((l, i) => (objects.has(l.id) ? (objects.get(l.id).v = l) : addLift(l, i)));
  }

  function placeTruck(o, dt) {
    const v = o.v, g = o.g; o.t += dt;
    if (v.slot && v.slot.startsWith("dock")) {
      const x = DOORS[(+v.slot.split("-")[1] || 1) - 1];
      if (v.status === "loading") { const cyc = (o.t % 26) / 26, e = cyc < .7 ? 1 - Math.pow(1 - cyc / .7, 2) : 1; g.position.set(x, 0, 20 - e * 14.4); }
      else g.position.set(x, 0, 5.6);
      g.rotation.y = 0;
    } else if (v.slot === "gate") { g.position.set(37, 0, 24); g.rotation.y = -Math.PI / 2; }
    else { const lane = (v.ticket.charCodeAt(v.ticket.length - 1) % 2), dir = lane ? 1 : -1, span = 340, sp = 8;
      const z = ((o.t * sp + v.ticket.length * 57) % span) - span / 2; g.position.set(RX + (lane ? -3.3 : 3.3), 0, dir * z - (dir > 0 ? 6 : -6)); g.rotation.y = dir > 0 ? 0 : Math.PI; }
  }
  function placeLift(o, dt) {
    const g = o.g, p = o.path; if (o.v.status === "charging") { g.position.set(29 + (o.v.id.slice(-1) * 1.6), 0, -4); g.rotation.y = Math.PI; return; }
    if (o.wait > 0) { o.wait -= dt; g.userData.carriage.position.y = THREE.MathUtils.lerp(g.userData.carriage.position.y, o.seg % 2 ? 1 : 0, .05); return; }
    const a = p[o.seg % p.length], b = p[(o.seg + 1) % p.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    o.f += (dt * 3.2) / d; if (o.f >= 1) { o.f = 0; o.seg++; o.wait = 1.6; g.userData.load.visible = !g.userData.load.visible; return; }
    g.position.set(a[0] + (b[0] - a[0]) * o.f, 0, a[1] + (b[1] - a[1]) * o.f);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, Math.atan2(b[0] - a[0], b[1] - a[1]), .12);
  }

  /* selection */
  function select(id) {
    if (selected && objects.get(selected)?.kind === "truck") { const u = objects.get(selected).g.userData; u.trailer.material = u.solid; u.edges.visible = false; u.cargo.visible = false; }
    selected = id; const o = objects.get(id);
    selBracket.visible = ring.visible = !!o; if (!o) return;
    if (o.kind === "truck") { const u = o.g.userData; u.trailer.material = u.ghostM; u.edges.visible = true; u.cargo.visible = true; }
    const bb = new THREE.Box3().setFromObject(o.g), s = bb.getSize(new THREE.Vector3());
    selBracket.geometry.dispose(); selBracket.geometry = bracket(s.x + .8, s.y + .6, s.z + .8).geometry; ring.scale.setScalar(Math.max(s.x, s.z) * .55);
  }
  const tween = { on: false };
  function flyTo(target, dist) {
    const dir = camera.position.clone().sub(controls.target).normalize();
    Object.assign(tween, { on: true, k: 0, t0: controls.target.clone(), t1: target.clone(), p0: camera.position.clone(), p1: target.clone().add(dir.multiplyScalar(dist)) });
  }
  function focus(id, { follow: f = true } = {}) { const o = objects.get(id); if (!o) return false; select(id); follow = f && (o.kind === "lift" || o.v.status === "moving" || o.v.status === "loading");
    flyTo(o.g.position.clone().setY(1.5), 48); return true; }
  function home() { follow = false; Object.assign(tween, { on: true, k: 0, t0: controls.target.clone(), t1: HOME.target.clone(), p0: camera.position.clone(), p1: HOME.pos.clone() }); }
  function zoom(f) { follow = false; const off = camera.position.clone().sub(controls.target).multiplyScalar(f), len = THREE.MathUtils.clamp(off.length(), controls.minDistance, controls.maxDistance);
    Object.assign(tween, { on: true, k: 0, t0: controls.target.clone(), t1: controls.target.clone(), p0: camera.position.clone(), p1: controls.target.clone().add(off.setLength(len)) }); }
  function rotate(dir) { const off = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), dir * Math.PI / 6);
    Object.assign(tween, { on: true, k: 0, t0: controls.target.clone(), t1: controls.target.clone(), p0: camera.position.clone(), p1: controls.target.clone().add(off) }); }
  controls.addEventListener("start", () => { follow = false; tween.on = false; });

  /* picking */
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(pickables, true).find((h) => h.object.userData.pick); if (hit) { select(hit.object.userData.pick); onSelect && onSelect(hit.object.userData.pick); }
  });
  renderer.domElement.addEventListener("pointermove", (e) => { const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera);
    renderer.domElement.style.cursor = ray.intersectObjects(pickables, true).some((h) => h.object.userData.pick) ? "pointer" : ""; });

  function resize() { const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(container); resize();

  const v3 = new THREE.Vector3();
  function screenPos(id, lift = 0) { const o = objects.get(id); if (!o) return null; const bb = new THREE.Box3().setFromObject(o.g); v3.set((bb.min.x + bb.max.x) / 2, bb.max.y + 1 + lift, (bb.min.z + bb.max.z) / 2); v3.project(camera);
    if (v3.z > 1) return null; return { x: (v3.x * .5 + .5) * container.clientWidth, y: (-v3.y * .5 + .5) * container.clientHeight }; }

  const clock = new THREE.Clock(); let frameCb = null, running = true;
  function loop() {
    if (!running) return; requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
    for (const o of objects.values()) o.kind === "truck" ? placeTruck(o, dt) : placeLift(o, dt);
    walkers.forEach((w) => { w.k += dt * w.sp; const f = (Math.sin(w.k) + 1) / 2; const prev = w.p.position.clone(); w.p.position.lerpVectors(w.a, w.b, f);
      const d = w.p.position.clone().sub(prev); if (d.lengthSq() > 1e-6) w.p.rotation.y = Math.atan2(d.x, d.z); w.p.userData.walk(t); });
    pins.forEach((p, i) => (p.position.y = Math.sin(t * 2 + i) * .18 + .2));
    arm.rotation.z = THREE.MathUtils.lerp(arm.rotation.z, [...objects.values()].some((o) => o.v.slot === "gate" && o.v.status !== "delayed") ? -1.3 : 0, .05);
    if (selected && objects.has(selected)) { const o = objects.get(selected), bb = new THREE.Box3().setFromObject(o.g);
      bb.getCenter(selBracket.position); ring.position.set(selBracket.position.x, .05, selBracket.position.z); ring.material.opacity = .35 + Math.sin(t * 4) * .15;
      if (follow && !tween.on) controls.target.lerp(o.g.position.clone().setY(1.5), .06); }
    if (tween.on) { tween.k = Math.min(1, tween.k + dt * 1.4); const e = 1 - Math.pow(1 - tween.k, 3);
      controls.target.lerpVectors(tween.t0, tween.t1, e); camera.position.lerpVectors(tween.p0, tween.p1, e); if (tween.k >= 1) tween.on = false; }
    controls.update(); renderer.render(scene, camera); frameCb && frameCb();
  }
  loop();
  return { setData, select, focus, home, zoom, rotate, screenPos, onFrame: (cb) => (frameCb = cb), get selected() { return selected; }, has: (id) => objects.has(id),
    stop: () => (running = false), renderer };
}
