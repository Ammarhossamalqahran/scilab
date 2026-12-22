import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { usePreferences } from '../app/PreferencesContext';
import { ErrorScreen } from '../components/ErrorScreen';

// 3D body: skeleton, muscles, organs and vessels from Z-Anatomy (CC BY-SA 4.0, see public/models/LICENSE.txt),
// three quality tiers with auto-detection and a manual switch. Everything runs in the browser, nothing is stored.
// Tap a part to see its name and a short description from Wikipedia (see bodyPartInfo.json).
type Tier = 'h' | 'm' | 'l';
type LayerKind = 'bones' | 'muscles' | 'organs' | 'vessels';
const LAYER_FILE: Record<LayerKind, string> = { bones: 'skeletal', muscles: 'muscular', organs: 'visceral', vessels: 'cardio' };
const clean = (n: string) => n.replace(/\.[A-Za-z0-9_]+$/, '').replace(/[_ ]([oe]\d*)?[rjli]$/, '').replace(/[_ ]\d+$/, '').replace(/_/g, ' ').trim();
const wikiUrl = (lang: string, title: string) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
type Info = { t: string; en: string; at?: string; ar?: string };
type Quiz = { qs: { type: 'find' | 'name'; target: string; options: string[] }[]; i: number; score: number; state: 'ask' | 'right' | 'wrong' | 'done'; note: string };
const shuffle = <T,>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

// Pick a starting quality tier from what the device tells us. Session only, nothing stored; the chips override it.
const detectTier = (): Tier => {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
    if (nav.connection?.saveData) return 'l';
    const et = nav.connection?.effectiveType ?? '';
    if (et === 'slow-2g' || et === '2g') return 'l';
    const mem = nav.deviceMemory ?? 4;
    const cores = nav.hardwareConcurrency ?? 4;
    const gl2 = !!document.createElement('canvas').getContext('webgl2');
    if (!gl2 || mem <= 3 || cores <= 4 || et === '3g') return 'l';
    if (mem >= 8 && cores >= 8) return 'h';
    return 'm';
  } catch { return 'm'; }
};

// WebGL can be missing outright (a locked-down or very old browser) or die after it started (a lost
// context). Both used to leave an empty stage with nothing but a console error, so the page checks
// before it builds the scene and keeps listening afterwards.
const webglAvailable = (): boolean => {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    const lost = gl.getExtension('WEBGL_lose_context');
    if (lost) lost.loseContext(); // free the probe context straight away
    return true;
  } catch { return false; }
};

export function BodyPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const host = useRef<HTMLDivElement>(null);
  const quizRef = useRef<HTMLDivElement>(null);
  const api = useRef<{
    setLayer: (kind: LayerKind, on: boolean) => void;
    spin: (on: boolean) => void;
    reset: () => void;
    parts: () => string[];
    mark: (name: string | null, color?: number) => void;
    front: () => string[];
    home: () => void;
    view: (dir: 'front' | 'back' | 'left' | 'right') => void;
    center: (name: string) => void;
  focus: (name: string) => void;
    isolate: (name: string) => void;
    hide: (name: string) => void;
    undo: () => boolean;
    names: () => string[];
  } | null>(null);
  const pickRef = useRef<((name: string) => void) | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [bones, setBones] = useState(true);
  const [muscles, setMuscles] = useState(false);
  const [organs, setOrgans] = useState(false);
  const [vessels, setVessels] = useState(false);
  const [tier, setTier] = useState<Tier>(detectTier);
  const [spin, setSpin] = useState(false); // slow turntable, session only
  const [peel, setPeel] = useState(-1); // -1 = free choice with the tick boxes; 0..2 = peel step
  const [lState, setLState] = useState<Record<LayerKind, 'idle' | 'loading' | 'error'>>({ bones: 'loading', muscles: 'idle', organs: 'idle', vessels: 'idle' });
  const [picked, setPicked] = useState('');
  const [info, setInfo] = useState<Info | null | 'loading' | 'none'>(null);
  const [undoCount, setUndoCount] = useState(0);
  const [query, setQuery] = useState('');
  const [nameList, setNameList] = useState<Record<LayerKind, string[]> | null>(null);
  const infoCache = useRef<Promise<Record<string, Info>> | null>(null);
  const pendingSelect = useRef<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'nogl'>('loading');
  // Real progress for the wait: the model's own byte count while it downloads, then a decoding stage.
  // The old screen was an empty dark box with a 10px "loading" line for about ten seconds.
  const [load, setLoad] = useState<{ loaded: number; total: number; stage: 'download' | 'decode' | 'first-paint' }>({ loaded: 0, total: 0, stage: 'download' });

  const loadInfo = () => {
    if (!infoCache.current) infoCache.current = fetch('/models/bodyPartInfo.json').then((r) => r.json()).catch(() => ({}));
    return infoCache.current;
  };
  const showInfo = (name: string) => {
    setPicked(name); setInfo('loading');
    loadInfo().then((all) => setInfo(all[name] ?? 'none'));
  };

  useEffect(() => {
    fetch('/models/bodyParts.json').then((r) => r.json()).then((j) => setNameList(j)).catch(() => {});
  }, []);

  useEffect(() => {
    const el = host.current; if (!el) return;
    setState('loading');
    if (!webglAvailable()) { setState('nogl'); return; }
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { setState('nogl'); return; }
    if (renderer.getContext().isContextLost()) { renderer.dispose(); setState('nogl'); return; }
    renderer.domElement.addEventListener('webglcontextcreationerror', () => setState('nogl'));
    renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setState('nogl'); });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 20);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.autoRotateSpeed = 1.2; controls.minDistance = 0.15; controls.maxDistance = 5; controls.target.set(0, 0.85, 0);
    const home = () => { camera.position.set(0, 0.95, 3.1); controls.target.set(0, 0.85, 0); controls.update(); };
    home();
    // Studio reflections and filmic tone mapping on the two higher tiers; the lite tier keeps the plain setup.
    if (tier !== 'l') {
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
      const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
      const rim = new THREE.DirectionalLight(0x9db8ff, 1.1); rim.position.set(-2, 2.2, -3); scene.add(rim);
    }
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, tier === 'l' ? 1.5 : 0.55));
    const key = new THREE.DirectionalLight(0xffffff, tier === 'l' ? 2.2 : 1.5); key.position.set(1.5, 2.5, 3); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.8); fill.position.set(-2, 1, -2); scene.add(fill);
    const groups: Record<LayerKind, THREE.Object3D | null> = { bones: null, muscles: null, organs: null, vessels: null };
    const fades = new Map<THREE.Object3D, { cur: number; target: number }>();
    const fadeTo = (root: THREE.Object3D | null, on: boolean) => { if (!root) return; const f = fades.get(root) ?? { cur: root.visible ? 1 : 0, target: on ? 1 : 0 }; f.target = on ? 1 : 0; if (on) root.visible = true; fades.set(root, f); };
    const applyFade = (root: THREE.Object3D, o: number) => root.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mat of mats) { const t = o < 1; if (mat.transparent !== t) { mat.transparent = t; mat.needsUpdate = true; } mat.opacity = o; mat.depthWrite = !t || o > 0.5; } });
    // The source glTF ships one flat grey material for every mesh (the app's colours live in Unity
    // materials that do not convert), so colour per layer here. These colours are illustrative,
    // not per-structure anatomy: bone ivory, muscle red, organ warm tone, vessel deep red.
    const matCache = new Map<string, THREE.MeshStandardMaterial>();
    const LAYER_COLOR: Record<LayerKind, [number, number, number]> = {
      bones: [0.93, 0.89, 0.8],
      muscles: [0.55, 0.13, 0.11],
      organs: [0.62, 0.3, 0.22],
      vessels: [0.5, 0.07, 0.07],
    };
    const polish = (kind: LayerKind, root: THREE.Object3D) => root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      let h = 0; const nm = m.name || ''; for (let i = 0; i < nm.length; i++) h = (h * 31 + nm.charCodeAt(i)) >>> 0;
      const bucket = h % 6;
      const ck = `${kind}:${bucket}`; const hit = matCache.get(ck); if (hit) { m.material = hit; return; }
      const c = LAYER_COLOR[kind]; const v = 0.88 + bucket * 0.05;
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(Math.min(1, c[0] * v), Math.min(1, c[1] * v), Math.min(1, c[2] * v)),
        roughness: kind === 'bones' ? 0.6 : 0.5, metalness: 0, side: THREE.DoubleSide,
      });
      matCache.set(ck, mat); m.material = mat;
    });
    const draco = new DRACOLoader().setDecoderPath('/draco/');
    const loader = new GLTFLoader().setDRACOLoader(draco);
    const byName = new Map<string, THREE.Mesh>();
    const load = (kind: LayerKind, done: (ok: boolean) => void) => loader.load(`/models/${LAYER_FILE[kind]}_${tier}.glb`, (g) => {
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { (m.material as THREE.Material).side = THREE.DoubleSide; byName.set(clean(m.name || ''), m); } });
      polish(kind, g.scene);
      groups[kind] = g.scene; scene.add(g.scene);
      if (g.scene.visible) { applyFade(g.scene, 0); fades.set(g.scene, { cur: 0, target: 1 }); }
      if (kind === 'bones') setLoad((p) => ({ ...p, stage: 'first-paint' }));
      done(true);
    }, (event) => {
      if (kind !== 'bones') return;
      const total = event.total || 0;
      const loaded = event.loaded || 0;
      setLoad({ loaded, total, stage: total > 0 && loaded >= total ? 'decode' : 'download' });
    }, () => done(false));
    setLState((x) => ({ ...x, bones: 'loading' }));
    load('bones', (ok) => setState(ok ? 'ready' : 'error'));
    const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    // tap to pick (ignore drags)
    const ray = new THREE.Raycaster(); let down: { x: number; y: number } | null = null;
    const marked = new Map<THREE.Mesh, THREE.Material>();
    const clear = () => { marked.forEach((mat, m) => { m.material = mat; m.renderOrder = 0; }); marked.clear(); };
    // Emissive alone is invisible on bone that already renders near white under the studio lights, which is why a
    // highlighted part could look unmarked while the quiz still graded it. Paint the part in the highlight colour
    // as well, so the mark reads the same on a bright rib and on a shadowed vertebra.
    const markMesh = (m: THREE.Mesh, color: number) => {
      if (!marked.has(m)) marked.set(m, m.material as THREE.Material);
      const c = (marked.get(m) as THREE.MeshStandardMaterial).clone();
      const tint = new THREE.Color(color);
      c.color = tint.clone().lerp(new THREE.Color(0xffffff), 0.25);
      c.emissive = tint; c.emissiveIntensity = 0.55;
      c.transparent = false; c.opacity = 1; c.depthWrite = false; c.depthTest = false; c.needsUpdate = true;
      // A rib tucked behind the sternum, or a part the model stores as a small inner piece, was tinted but
      // only a sliver of it survived occlusion, so the question still read as 'nothing is marked'. Draw the
      // marked part through whatever covers it.
      m.renderOrder = 999;
      m.material = c;
    };
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; } down = null;
      const r = dom.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const roots = [groups.vessels, groups.organs, groups.muscles, groups.bones].filter((x): x is THREE.Object3D => !!x && x.visible);
      const hits = ray.intersectObjects(roots, true).filter((h) => { let vis = true; h.object.traverseAncestors((a) => { if (!a.visible) vis = false; }); return vis && h.object.visible; });
      const hit = hits[0]; clear();
      if (!hit) { setPicked(''); setInfo(null); return; }
      const m = hit.object as THREE.Mesh; const nm = clean(m.name || (m.parent?.name ?? ''));
      if (pickRef.current) { pickRef.current(nm); return; }
      markMesh(m, 0x2a6cff); showInfo(nm);
    };
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('pointerup', onUp);
    const clock = new THREE.Clock(); let raf = 0;
    const loop = () => { const dt = Math.min(clock.getDelta(), 0.1); fades.forEach((f, root) => { if (f.cur === f.target) return; const d = dt / 0.45; f.cur = f.target > f.cur ? Math.min(f.target, f.cur + d) : Math.max(f.target, f.cur - d); applyFade(root, f.cur); if (f.cur === 0) root.visible = false; }); controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    loop();
    // hide/isolate history so Undo can restore what each action hid
    const history: THREE.Mesh[][] = [];
    const visibleMesh = (m: THREE.Mesh) => { let vis = m.visible; m.traverseAncestors((a) => { if (!a.visible) vis = false; }); return vis; };
    api.current = {
      setLayer: (kind, on) => {
        if (on && !groups[kind]) { setLState((x) => ({ ...x, [kind]: 'loading' })); load(kind, (ok) => { setLState((x) => ({ ...x, [kind]: ok ? 'idle' : 'error' })); if (ok && pendingSelect.current) { const n = pendingSelect.current; pendingSelect.current = null; api.current?.mark(n); api.current?.center(n); showInfo(n); } }); }
        fadeTo(groups[kind], on);
      },
      spin: (on) => { controls.autoRotate = on; },
      reset: () => { clear(); setPicked(''); setInfo(null); history.length = 0; setUndoCount(0); byName.forEach((m) => { m.visible = true; }); home(); },
      parts: () => { const out: string[] = []; const b = new THREE.Box3(), v = new THREE.Vector3(); byName.forEach((m, n) => { if (!visibleMesh(m)) return; b.setFromObject(m); b.getSize(v); if (v.length() >= 0.07) out.push(n); }); return out; },
      mark: (name, color = 0x22c55e) => {
        clear(); if (!name) return;
        // A quiz target is a cleaned mesh name, but the layer it came from may have been registered
        // under a different key, so fall back to a search over the loaded scene before giving up on the
        // highlight. Without this the question renders with nothing marked and still grades an answer.
        let found: THREE.Mesh | null = byName.get(name) ?? byName.get(clean(name)) ?? null;
        if (!found) { const wanted = clean(name); scene.traverse((o) => { const m = o as THREE.Mesh; if (!found && m.isMesh && clean(m.name || '') === wanted) found = m; }); }
        if (found) { const m: THREE.Mesh = found; m.traverseAncestors((a) => { a.visible = true; }); m.visible = true; markMesh(m, color); }
      },
      home,
      view: (dir) => { const d = 3.1; const pos: Record<string, [number, number, number]> = { front: [0, 0.95, d], back: [0, 0.95, -d], left: [-d, 0.95, 0], right: [d, 0.95, 0] }; camera.position.set(...pos[dir]); controls.target.set(0, 0.85, 0); controls.update(); },
      center: (name) => { const m = byName.get(name); if (!m) return; const b = new THREE.Box3().setFromObject(m); const c = b.getCenter(new THREE.Vector3()); const s = Math.max(b.getSize(new THREE.Vector3()).length(), 0.05); const dir = camera.position.clone().sub(controls.target).normalize(); controls.target.copy(c); camera.position.copy(c.clone().add(dir.multiplyScalar(Math.max(s * 2.4, 0.2)))); controls.update(); },
      // Quiz 'name' questions mark one part and ask what it is. A metatarsal is a few pixels at full-body
      // framing, so the question was unanswerable: zoom to the marked part, keeping enough around it to tell where it is.
      focus: (name) => { const m = byName.get(name); if (!m) return; const b = new THREE.Box3().setFromObject(m); const c = b.getCenter(new THREE.Vector3()); const s = Math.max(b.getSize(new THREE.Vector3()).length(), 0.05); const dir = camera.position.clone().sub(controls.target).normalize(); controls.target.copy(c); camera.position.copy(c.clone().add(dir.multiplyScalar(Math.min(Math.max(s * 5, 0.55), 1.9)))); controls.update(); },
      isolate: (name) => { const m = byName.get(name); if (!m) return; const hid: THREE.Mesh[] = []; byName.forEach((x) => { if (x !== m && x.visible && visibleMesh(x)) { x.visible = false; hid.push(x); } }); history.push(hid); setUndoCount(history.length); },
      hide: (name) => { const m = byName.get(name); if (!m || !m.visible) return; m.visible = false; history.push([m]); setUndoCount(history.length); },
      undo: () => { const hid = history.pop(); if (!hid) return false; hid.forEach((m) => { m.visible = true; }); setUndoCount(history.length); return true; },
      names: () => [...byName.keys()],
      // Sample the model's own projected box instead of a fixed slice of the viewport: on a wide desktop window
      // the old fixed grid spread its 28 columns over the whole screen, too few rays landed on the body, the
      // pool fell under the quiz's minimum and "اختبر نفسك" silently did nothing.
      front: () => { home(); camera.updateMatrixWorld(); const roots = [groups.muscles, groups.bones].filter((x): x is THREE.Object3D => !!x && x.visible); if (!roots.length) return [];
        const box = new THREE.Box3(); roots.forEach((r) => box.expandByObject(r));
        const v = new THREE.Vector3(); let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
        for (let k = 0; k < 8; k++) { v.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
        const cnt = new Map<string, number>(); const rc = new THREE.Raycaster(); const cols = 36, rows = 64;
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { rc.setFromCamera(new THREE.Vector2(x0 + (x1 - x0) * (i + 0.5) / cols, y0 + (y1 - y0) * (j + 0.5) / rows), camera); const h = rc.intersectObjects(roots, true)[0]; if (h) { const n = clean((h.object as THREE.Mesh).name); cnt.set(n, (cnt.get(n) ?? 0) + 1); } }
        return [...cnt].filter(([, c]) => c >= 3).map(([n]) => n); },
    };
    return () => { cancelAnimationFrame(raf); ro.disconnect(); dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp); controls.dispose(); draco.dispose(); renderer.dispose(); scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); el.removeChild(dom); api.current = null; };
  }, [tier]);
  useEffect(() => { api.current?.setLayer('bones', bones); }, [bones, state]);
  useEffect(() => { api.current?.setLayer('muscles', muscles); }, [muscles, state]);
  useEffect(() => { api.current?.setLayer('organs', organs); }, [organs, state]);
  useEffect(() => { api.current?.setLayer('vessels', vessels); }, [vessels, state]);
  useEffect(() => { api.current?.spin(spin); }, [spin, state]);
  const setAll = (b: boolean, m: boolean, o: boolean, v: boolean) => { setBones(b); setMuscles(m); setOrgans(o); setVessels(v); };
  const peelTo = (n: number) => { setPeel(n); if (n === 0) setAll(true, true, true, true); else if (n === 1) setAll(true, false, true, true); else setAll(true, false, false, false); api.current?.mark(null); };

  const startQuiz = () => {
    const pool = api.current?.parts() ?? [];
    if (pool.length < 8) return;
    const front = shuffle((api.current?.front() ?? []).filter((n) => pool.includes(n)));
    const fT = front.slice(0, 5); const nT = front.slice(5, 10); if (front.length < 8) return;
    const qs = shuffle([...fT.map((t) => ({ type: 'find' as const, target: t, options: [t] })), ...nT.map((t) => ({ type: 'name' as const, target: t, options: shuffle([t, ...shuffle(pool.filter((x) => x !== t)).slice(0, 3)]) }))]);
    setPicked(''); setInfo(null); setPeel(-1); api.current?.reset(); setQuiz({ qs, i: 0, score: 0, state: 'ask', note: '' });
  };
  const stopQuiz = () => { pickRef.current = null; api.current?.mark(null); setQuiz(null); };
  const answer = (q: Quiz, name: string) => {
    const cur = q.qs[q.i]; const ok = name === cur.target;
    api.current?.mark(cur.target, ok ? 0x22c55e : 0xef4444);
    setQuiz({ ...q, score: q.score + (ok ? 1 : 0), state: ok ? 'right' : 'wrong', note: ok ? '' : name });
  };
  const next = (q: Quiz) => { api.current?.mark(null); if (q.i + 1 >= q.qs.length) { setQuiz({ ...q, state: 'done' }); return; } setQuiz({ ...q, i: q.i + 1, state: 'ask', note: '' }); };
  useEffect(() => {
    if (quiz && quiz.state === 'ask') { const q = quiz.qs[quiz.i]; if (q.type === 'name') { api.current?.focus(q.target); api.current?.mark(q.target, 0x2a6cff); } else api.current?.home(); }
    pickRef.current = quiz && quiz.state === 'ask' && quiz.qs[quiz.i].type === 'find' ? (n) => answer(quiz, n) : quiz ? () => {} : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz]);

  // A question opens with the model in view, and answering brings the options and the feedback back into
  // view, so a phone never has to scroll mid-question to see what it is being asked about.
  useEffect(() => {
    if (!quiz) return;
    const el = quiz.state === 'ask' ? host.current : quizRef.current;
    el?.scrollIntoView({ block: quiz.state === 'ask' ? 'center' : 'nearest', behavior: 'smooth' });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz?.i, quiz?.state]);

  // search: find the layer a name belongs to, switch it on if needed, then highlight + center + info
  const selectName = (name: string) => {
    if (!nameList) return;
    const layer = (Object.keys(nameList) as LayerKind[]).find((k) => nameList[k].includes(name));
    if (!layer) return;
    setQuery('');
    if (quiz) stopQuiz();
    const loaded = api.current?.names().includes(name);
    if (!loaded) {
      pendingSelect.current = name;
      if (layer === 'muscles') setMuscles(true); else if (layer === 'organs') setOrgans(true); else if (layer === 'vessels') setVessels(true); else setBones(true);
      return;
    }
    api.current?.mark(name); api.current?.center(name); showInfo(name);
  };

  const tierLabel: Record<Tier, [string, string]> = { l: ['خفيف', 'Lite'], m: ['متوسط', 'Medium'], h: ['عالي', 'High'] };
  const lMsg = (k: LayerKind) => lState[k] === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : '';
  const q = query.trim().toLowerCase();
  const suggestions = q.length >= 2 && nameList ? [...new Set([...nameList.bones, ...nameList.muscles, ...nameList.organs, ...nameList.vessels])].filter((n) => n.toLowerCase().includes(q)).slice(0, 24) : [];

  // The same screen the rest of the app uses for failures, so a browser without WebGL gets a
  // readable explanation instead of an empty canvas.
  if (state === 'nogl') return <ErrorScreen kind="webgl" />;

  return (
    <section className="page body3d">
      <div className="eyebrow">{ar ? 'جسم الإنسان' : 'HUMAN BODY'}</div>
      <h1>{ar ? 'جسم الإنسان 3D' : '3D human body'}</h1>
      <p className="lead">{ar ? 'اسحب عشان تلف الجسم، واقرص عشان تقرّب، واضغط على أي جزء تشوف اسمه ووصفه.' : 'Drag to rotate, pinch to zoom, tap a part to see its name and a short description.'}</p>
      <div className="body3d-peel" role="group" aria-label={ar ? 'قشّر طبقة طبقة' : 'Peel layer by layer'}>
        <small>{ar ? 'قشّر طبقة طبقة (من برّه لجوّه):' : 'Peel layer by layer (outside to inside):'}</small>
        {[[0, 'كل الطبقات', 'All layers'], [1, 'من غير العضلات', 'Without muscles'], [2, 'العظام بس', 'Bones only']].map(([n, a, e]) => (
          <button key={n as number} type="button" className={`look-chip${peel === n ? ' is-active' : ''}`} disabled={!!quiz} aria-pressed={peel === n} onClick={() => peelTo(n as number)}>{ar ? a : e}</button>
        ))}
        <button type="button" className="look-chip" disabled={!!quiz || peel >= 2} onClick={() => peelTo(peel + 1)}>{ar ? 'الطبقة اللي بعدها' : 'Peel next'}</button>
      </div>
      <div className="body3d-bar">
        <label><input type="checkbox" checked={bones} onChange={(e) => setBones(e.target.checked)} /> {ar ? 'العظام' : 'Bones'}</label>
        <label><input type="checkbox" checked={muscles} onChange={(e) => setMuscles(e.target.checked)} /> {ar ? 'العضلات' : 'Muscles'}{lMsg('muscles')}</label>
        <label><input type="checkbox" checked={organs} disabled={!!quiz} onChange={(e) => setOrgans(e.target.checked)} /> {ar ? 'الأعضاء الداخلية' : 'Internal organs'}{lMsg('organs')}</label>
        <label><input type="checkbox" checked={vessels} disabled={!!quiz} onChange={(e) => setVessels(e.target.checked)} /> {ar ? 'القلب والأوعية الدموية' : 'Heart and blood vessels'}{lMsg('vessels')}</label>
        <label><input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} /> {ar ? 'دوران بطيء' : 'Slow turntable'}</label>
      </div>
      <div className="body3d-bar" role="group" aria-label={ar ? 'جودة النموذج' : 'Model quality'}>
        <small>{ar ? 'الجودة:' : 'Quality:'}</small>
        {(['l', 'm', 'h'] as Tier[]).map((t) => (
          <button key={t} type="button" className={`look-chip${tier === t ? ' is-active' : ''}`} disabled={!!quiz} aria-pressed={tier === t} onClick={() => { stopQuiz(); setTier(t); }}>{ar ? tierLabel[t][0] : tierLabel[t][1]}</button>
        ))}
        <small>{ar ? 'اختيرت تلقائيًا حسب جهازك. الأعلى تفاصيل أكتر وملف أكبر.' : 'Picked automatically from your device. Higher means more detail and a bigger download.'}</small>
      </div>
      <div className="body3d-bar">
        <input
          type="search"
          className="body3d-search"
          placeholder={ar ? 'دوّر على جزء بالاسم الإنجليزي...' : 'Search a part by its English name...'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && suggestions.length) selectName(suggestions[0]); }}
          aria-label={ar ? 'بحث عن جزء' : 'Search for a part'}
        />
        {query.trim().length >= 2 && (
          <div className="body3d-suggest" role="listbox">
            {suggestions.slice(0, 8).map((n) => <button key={n} type="button" className="quiet-button" onClick={() => selectName(n)}>{n}</button>)}
            {suggestions.length === 0 && <small>{ar ? 'مفيش نتائج.' : 'No matches.'}</small>}
          </div>
        )}
      </div>
      <div className="body3d-bar">
        <button className="quiet-button" disabled={!picked || !!quiz} onClick={() => api.current?.center(picked)}>{ar ? 'توسيط' : 'Center'}</button>
        <button className="quiet-button" disabled={!picked || !!quiz} onClick={() => api.current?.isolate(picked)}>{ar ? 'عزل' : 'Isolate'}</button>
        <button className="quiet-button" disabled={!picked || !!quiz} onClick={() => api.current?.hide(picked)}>{ar ? 'إخفاء' : 'Hide'}</button>
        <button className="quiet-button" disabled={!undoCount || !!quiz} onClick={() => api.current?.undo()}>{ar ? 'تراجع' : 'Undo'}</button>
        {([['front', 'أمام', 'Front'], ['back', 'خلف', 'Back'], ['right', 'يمين', 'Right'], ['left', 'شمال', 'Left']] as const).map(([d, a, e]) => (
          <button key={d} className="quiet-button" onClick={() => api.current?.view(d)}>{ar ? a : e}</button>
        ))}
        <button className="quiet-button" onClick={() => api.current?.reset()}>{ar ? 'رجّع الوضع' : 'Reset view'}</button>
      </div>
      <div className="body3d-stage" ref={host} aria-label={ar ? 'عرض ثلاثي الأبعاد لجسم الإنسان' : '3D human body view'}>
        {state === 'loading' && (
          <div className="body3d-loading" role="status" aria-live="polite">
            {(() => {
              const pct = load.total > 0 ? Math.min(100, Math.round((load.loaded / load.total) * 100)) : null;
              const label = load.stage === 'download'
                ? (ar ? `بننزّل النموذج${pct === null ? '' : ` ${pct}%`}` : `Downloading the model${pct === null ? '' : ` ${pct}%`}`)
                : load.stage === 'decode'
                  ? (ar ? 'بنفك ضغط النموذج ونجهزه...' : 'Unpacking and preparing the model...')
                  : (ar ? 'بنرسم أول لقطة...' : 'Drawing the first view...');
              return (
                <>
                  <span className="body3d-loading-label">{label}</span>
                  <span className={`body3d-loading-bar${pct === null || load.stage !== 'download' ? ' is-waiting' : ''}`}><i style={{ width: pct === null || load.stage !== 'download' ? '100%' : `${Math.max(4, pct)}%` }} /></span>
                  <small className="body3d-loading-note">
                    {load.total > 0 ? `${(load.loaded / 1048576).toFixed(1)} / ${(load.total / 1048576).toFixed(1)} ${ar ? 'ميجا' : 'MB'}` : (ar ? 'على حسب سرعة النت' : 'depends on your connection')}
                    {' · '}{ar ? 'العظام أول طبقة، والباقي بييجي بعدها' : 'bones load first, the other layers follow'}
                  </small>
                </>
              );
            })()}
          </div>
        )}
        {state === 'error' && <p className="body3d-msg">{ar ? 'النموذج ماتحمّلش. جرّب تاني.' : 'The model did not load. Try again.'}</p>}
      </div>
      {!quiz && state === 'ready' && <button className="primary-button body3d-qstart" onClick={startQuiz}>{ar ? 'اختبر نفسك (10 أسئلة)' : 'Quiz yourself (10 questions)'}</button>}
      {quiz && (() => { const cur = quiz.qs[quiz.i]; return (
        <div className="body3d-quiz" aria-live="polite" ref={quizRef}>
          {quiz.state === 'done' ? (
            <><p><b>{ar ? `النتيجة: ${quiz.score} من ${quiz.qs.length}` : `Score: ${quiz.score} of ${quiz.qs.length}`}</b></p>
              <button className="primary-button" onClick={startQuiz}>{ar ? 'جولة جديدة' : 'New round'}</button> <button className="quiet-button" onClick={stopQuiz}>{ar ? 'خروج' : 'Exit'}</button></>
          ) : (
            <>
              <p className="body3d-qno">{quiz.i + 1} / {quiz.qs.length} · {ar ? 'الدرجة' : 'Score'} {quiz.score}</p>
              {cur.type === 'find' ? <p>{ar ? 'اضغط على: ' : 'Tap on: '}<b>{cur.target}</b></p> : <p>{ar ? 'إيه اسم الجزء المنوّر؟' : 'What is the highlighted part called?'}</p>}
              {cur.type === 'name' && quiz.state === 'ask' && <div className="body3d-opts">{cur.options.map((o) => <button key={o} className="quiet-button" onClick={() => answer(quiz, o)}>{o}</button>)}</div>}
              {quiz.state === 'right' && <p className="body3d-ok">{ar ? 'صح!' : 'Correct!'}</p>}
              {quiz.state === 'wrong' && <p className="body3d-bad">{ar ? 'غلط. الصح: ' : 'Not quite. Correct answer: '}<b>{cur.target}</b>{cur.type === 'find' && quiz.note ? (ar ? ` (إنت ضغطت على ${quiz.note})` : ` (you tapped ${quiz.note})`) : ''}</p>}
              {quiz.state !== 'ask' && <button className="primary-button" onClick={() => next(quiz)}>{quiz.i + 1 >= quiz.qs.length ? (ar ? 'شوف النتيجة' : 'See score') : (ar ? 'التالي' : 'Next')}</button>}
              {' '}<button className="quiet-button" onClick={stopQuiz}>{ar ? 'خروج' : 'Exit'}</button>
            </>
          )}
        </div>); })()}
      {!quiz && picked && (
        <div className="body3d-pick" aria-live="polite">
          <p><b>{picked}</b>{info !== null && info !== 'loading' && info !== 'none' && ar && info.at ? <> · {info.at}</> : null}</p>
          {info === 'loading' && <small>{ar ? 'بنجيب الوصف...' : 'Fetching the description...'}</small>}
          {info === 'none' && <small>{ar ? '(الاسم التشريحي بالإنجليزي؛ مفيش وصف متاح للجزء ده)' : '(anatomical name; no description available for this part)'}</small>}
          {info !== null && info !== 'loading' && info !== 'none' && (
            <>
              <p>{ar && info.ar ? info.ar : info.en}{ar && !info.ar ? <small> {ar ? '(بالإنجليزي، الوصف العربي مش متاح للجزء ده)' : ''}</small> : null}</p>
              <small>
                {ar ? 'المصدر: ' : 'Source: '}<a href={wikiUrl('en', info.t)} target="_blank" rel="noreferrer">Wikipedia (EN)</a>
                {info.at ? <> · <a href={wikiUrl('ar', info.at)} target="_blank" rel="noreferrer">ويكيبيديا (عربي)</a></> : null}
                {ar && info.ar ? <>{' — '}{'النص العربي من ويكيبيديا ومحتاج مراجعة متخصص.'}</> : null}
              </small>
            </>
          )}
        </div>
      )}
      {!quiz && !picked && <p className="body3d-pick">{ar ? 'اضغط على جزء.' : 'Tap a part.'}</p>}
      {(organs || vessels) && <p className="body3d-pick">{ar ? 'الأعضاء والأوعية جوه الجسم: شيل العظام والعضلات عشان تشوفها. القلب متقسم لحجرات وصمامات وشرايين تاجية، والكبد والرئتين لأجزاء، كلها بتتدوس عليها وتتسمّى، من نموذج عام لبالغ.' : 'Organs and vessels sit inside the body: untick bones and muscles to see them. The heart is split into chambers, valves and coronary vessels, and the liver and lungs into parts, all tappable and named, from a generic adult model.'}</p>}
      {(lState.organs === 'error' || lState.vessels === 'error' || lState.muscles === 'error') && <p className="body3d-pick">{ar ? 'طبقة ماتحمّلتش.' : 'A layer did not load.'}</p>}
      <p className="body3d-credit">
        {ar ? 'النماذج: ' : 'Models: '}<a href="https://www.z-anatomy.com/" target="_blank" rel="noreferrer">Z-Anatomy</a>, CC BY-SA 4.0
        {ar ? ' (الكليتان من ' : ' (the two kidneys from '}<a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">BodyParts3D</a>, © The Database Center for Life Science, CC BY 4.0)
        {ar ? '. اتبسّطت للويب في مجهرك، والملفات المحوّلة بترخيص CC BY-SA 4.0. الأوصاف من ويكيبيديا (CC BY-SA 4.0)، والعربي محتاج مراجعة متخصص. للمذاكرة بس، شكل تقريبي مش بديل للأطلس التشريحي.' : '. Simplified for the web by Mijharak; the converted files are shared under CC BY-SA 4.0. Descriptions are Wikipedia lead extracts (CC BY-SA 4.0); the Arabic needs specialist review. Study aid only: an approximate model, not a replacement for an anatomy atlas.'}
      </p>
    </section>
  );
}
