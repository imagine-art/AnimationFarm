// The Toy and Clay looks: one small 3D stage. three.js (MIT) draws it. The people, their movements and most
// objects are KayKit models by Kay Lousberg (CC0), packed by scripts/build-models.mjs.
// This file is loaded only when a 3D look is needed.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel } from './model-source.js';
import { cameraAt, depthAt, staging } from './camera.js';
import { heroOf } from './cast.js';
import { clayTime } from './materials.js';
import { clamp, easeOut } from './maths.js';
import { enter, headOf, play } from './movement.js';
import { show, sparkles, thing } from './objects.js';
import { place, skyOf } from './places.js';
import { inside } from './safe.js';
import { mouthAt } from './speaking.js';
import { signs } from './signs.js';
import { ageOf, frameOf, sideOf, spotsOf } from './spots.js';

const W = 1080;
const H = 1920;
const urls = import.meta.glob('./models/*.glb', { query: '?url', import: 'default', eager: true });
const url = (name) => urls[`./models/${name}.glb`];

let stage;
const loading = new Map();
// Loads a file once. After a failure the next press tries again.
const once = (name, make) => {
  if (!loading.has(name)) {
    const work = make();
    loading.set(name, work);
    work.catch(() => loading.delete(name));
  }
  return loading.get(name);
};
const read = (src) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(src);
const open = (name) => loadModel(name, url(name), read);

// Loads the world, and only the character that this script needs.
export async function load(kind, title) {
  const name = heroOf(kind, title);
  const [world, person] = await Promise.all([once('places', build), once(name, () => open(`hero-${name}`))]);
  stage = world;
  stage.heroes[name] ??= enter(stage, person, kind);
}

async function build() {
  const places = await open('places');
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  lightEnv(renderer, scene);
  const sky = new THREE.HemisphereLight('#ffffff', '#8a7a9a', 1.1);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
  sun.position.set(-3.2, 6, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 5, bottom: -2, near: 1, far: 16 });
  const lamp = new THREE.PointLight('#FFC27A', 0, 6);
  lamp.position.set(-1.4, 1.6, 0.8);
  scene.add(sky, sun, lamp);
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 60);
  const parts = new Map(
    places.scene.children[0].name === 'places'
      ? places.scene.children[0].children.map((c) => [c.name, c])
      : places.scene.children.map((c) => [c.name, c]),
  );
  const world = {
    canvas,
    renderer,
    scene,
    camera,
    sky,
    sun,
    lamp,
    parts,
    heroes: {},
    sets: new Map(),
    icons: new Map(),
    size: 0,
    lost: false,
  };
  // The browser can take the graphics away (a driver restart, too little memory, a backgrounded tab).
  // Without preventDefault it never gives them back; three.js reloads its own models, but the room light below
  // was baked once, so it must be baked again, and the frame cache must be dropped so the next frame is redrawn.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    world.lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lightEnv(renderer, scene);
    world.last = null;
    world.lost = false;
  });
  return world;
}

// Bakes the soft room light into the scene. Done again whenever the graphics come back.
function lightEnv(renderer, scene) {
  scene.environment?.dispose();
  const env = new THREE.PMREMGenerator(renderer);
  scene.environment = env.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  env.dispose();
}

// ---------- one frame ----------
const SPOT = { air: [0.82, 1.95, 0.35], ground: [0.8, 0, 0.7], top: [0, 2.3, 0.1] }; // [to the side, up, forwards]
const BIG = { s: 0.66, m: 0.86, l: 1.12 };
// For each distance of the camera: how far away, how high it looks, and how large the character and the pictures are.
const SHOT = {
  wide: { far: 1, look: 1.52, hero: 0.8, picture: 1, aside: 0.62 },
  middle: { far: 1, look: 1.52, hero: 1, picture: 1, aside: 0.62 },
  near: { far: 0.8, look: 1.48, hero: 1, picture: 1, aside: 0.25 },
  close: { far: 0.66, look: 1.62, hero: 1, picture: 0.72, aside: 0.12 },
};
const shotOf = (scene) => {
  const shot = SHOT[frameOf(scene)];
  // With a picture beside it, a surprised character leaves room.
  return shot === SHOT.close && scene.props.length ? { ...shot, far: 0.8, look: 1.48, aside: 0.55 } : shot;
};
const placeOf = (scene) => sideOf(scene.actors[0]?.at) * shotOf(scene).aside;

// kind: 'toy' | 'clay'. shapes: { icon: lines }. width: how many points wide it is drawn. Fewer is faster.
export function draw3d(ctx, board, index, kind, t, shapes, width) {
  const s = stage;
  // While the graphics are gone the canvas holds a stale frame. Drawing it would freeze a saved video with no
  // sign of trouble, so stop instead. The preview loop catches this and tries again; the save reports it.
  if (s.lost || s.renderer.getContext().isContextLost()) {
    throw Object.assign(new Error('The graphics are not ready'), { code: 'RENDER_LOST' });
  }
  const sc = board.scenes[index];
  const local = Math.max(0, t - sc.start);
  // Clay holds each pose for a few frames, so the last picture can be used again.
  const previous = index ? placeOf(board.scenes[index - 1]) : null;
  const key = JSON.stringify([kind, board.title, index, t, width, sc, previous]);
  if (key === s.last) return ctx.drawImage(s.canvas, 0, 0, W, H);
  s.last = key;
  if (s.size !== width) {
    s.renderer.setSize(width, Math.round((width * H) / W), false);
    s.size = width;
  }
  clayTime.value = Math.floor(t * 6) % 7;
  s.sets.forEach((g) => (g.visible = false));
  s.icons.forEach((o) => o && (o.visible = false));
  s.dust?.forEach((m) => (m.visible = false));
  const set = place(s, sc.setting, index % 3, kind);
  set.visible = true;
  if (set.userData.moon) set.userData.moon.visible = !sc.props.some((p) => p.icon === 'moon');
  s.scene.background = skyOf(sc.setting);
  const night = sc.setting === 'night';
  s.sun.intensity = night ? 1.1 : 2.6;
  s.sun.color.set(night ? '#9FB4FF' : sc.setting === 'city' ? '#FFD9B0' : '#FFF1D6');
  s.sky.intensity = night ? 0.7 : 1.1;
  s.lamp.intensity = night || sc.setting === 'room' ? 7 : 0;

  const shot = shotOf(sc);
  const spots = spotsOf(sc);
  const to = placeOf(sc);
  const blocking = staging(previous ?? to, to, sc.dur);
  person(board, index, kind, t, shot, spots, blocking);

  const { x, y, z, far } = cameraAt(sc, index, local, shot, blocking);
  s.camera.position.set(x, y, z);
  s.camera.lookAt(0, shot.look, 0);
  const seen = Math.tan(THREE.MathUtils.degToRad(s.camera.fov / 2)) * s.camera.aspect;

  // the pictures
  sc.props.forEach((q, n) => {
    const age = ageOf(sc, n, local);
    const o = age > 0 && thing(s, q.icon, shapes[q.icon], kind, n);
    if (!o) return;
    const { side, level } = spots[n];
    const [aside, up, front] = SPOT[level];
    const size = (BIG[q.size] ?? BIG.m) * shot.picture;
    const y = level === 'ground' ? 0 : up - o.userData.height * 0.4 * shot.picture;
    // Deep objects stand further back, so that they never cover the face.
    const half = o.userData.half * size;
    const z = front - half;
    const x = inside(side * aside, half, (far - z) * seen);
    show(o, { x, y, z, size, motion: q.motion, side: side || 1, floor: level === 'ground', age, t, n });
    sparkles(s, x, y, z, age, index * 2 + n);
  });

  s.renderer.render(s.scene, s.camera);
  ctx.drawImage(s.canvas, 0, 0, W, H);
}

// The character walks over from where it stood in the scene before, and then takes its pose.
function person(board, index, kind, t, shot, spots, { from, to, travel }) {
  const sc = board.scenes[index];
  const local = Math.max(0, t - sc.start);
  const name = heroOf(kind, board.title);
  for (const [other, h] of Object.entries(stage.heroes)) h.holder.visible = other === name;
  const hero = stage.heroes[name];
  const { pose, emotion } = sc.actors[0] ?? {};
  const crossing = local < travel;
  const time = local - travel;
  const side = spots[0]?.side ?? 0;
  // The pose "walk" comes towards us for as long as the scene lasts, up to four seconds.
  const forwards = depthAt(pose, local, sc.dur);
  const walking = crossing || (pose === 'walk' && forwards < 0.35);
  const x = crossing ? from + (to - from) * easeOut(local / travel) : to;
  hero.holder.position.set(x, 0, forwards);
  hero.holder.rotation.y = crossing ? Math.sign(to - from) * 1.1 : -to * 0.35 + side * 0.3;
  hero.holder.scale.setScalar(shot.hero);
  play(hero, {
    pose: walking ? 'walk' : pose === 'walk' ? 'stand' : pose,
    emotion: crossing ? 'neutral' : emotion,
    time: crossing ? local : time,
    side,
    above: spots[0]?.level === 'top',
    mouth: mouthAt(sc, t),
  });
  signs(stage, kind, crossing ? 'neutral' : emotion, headOf(hero), -side || 1, time - 0.35);
}
