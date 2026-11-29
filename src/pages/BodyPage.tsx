import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { usePreferences } from '../app/PreferencesContext';

// 3D skeleton with optional muscles (no skin). Models: BodyParts3D, simplified for the web (see public/models/LICENSE.txt).
// Everything runs in the browser, nothing is stored. Tap a part to see its name (English anatomical name from the dataset).
const nice = (n: string) => n.replace(/_/g, ' ');
type Quiz = { qs: { type: 'find' | 'name'; target: string; options: string[] }[]; i: number; score: number; state: 'ask' | 'right' | 'wrong' | 'done'; note: string };
const shuffle = <T,>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

export function BodyPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setLayer: (kind: 'organs' | 'vessels' | 'thoracic' | 'skin' | 'fat', on: boolean) => void; setMuscles: (on: boolean) => void; setBones: (on: boolean) => void; spin: (on: boolean) => void; reset: () => void; parts: () => string[]; mark: (name: string | null, color?: number) => void; front: () => string[]; home: () => void } | null>(null);
  const pickRef = useRef<((name: string) => void) | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [muscles, setMuscles] = useState(false);
  const [lite, setLite] = useState(false); // lighter model for slower phones (session only, nothing stored)
  const [bones, setBones] = useState(true);
  const [skin, setSkin] = useState(false);
  const [rich, setRich] = useState(false); // richer look, heavier on the phone: off by default, session only
  const [spin, setSpin] = useState(false); // slow turntable, session only
  const [fat, setFat] = useState(false);
  const [peel, setPeel] = useState(-1); // -1 = free choice with the tick boxes; 0..3 = peel step
  const [organs, setOrgans] = useState(false);
  const [vessels, setVessels] = useState(false);
  const [thoracic, setThoracic] = useState(false);
  const [lState, setLState] = useState<Record<string, 'idle' | 'loading' | 'error'>>({ organs: 'idle', vessels: 'idle', thoracic: 'idle', skin: 'idle', fat: 'idle' });
  const [picked, setPicked] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'nogl'>('loading');
  const [mState, setMState] = useState<'idle' | 'loading' | 'error'>('idle');

  useEffect(() => {
    const el = host.current; if (!el) return;
    setState('loading'); setMState('idle');
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { setState('nogl'); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 20);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.autoRotateSpeed = 1.2; controls.minDistance = 0.4; controls.maxDistance = 5; controls.target.set(0, 0.85, 0);
    const home = () => { camera.position.set(0, 0.95, 3.1); controls.target.set(0, 0.85, 0); controls.update(); };
    home();
    // Richer look on normal mode: studio reflections, filmic tone mapping, a soft contact shadow. The lighter model keeps the plain setup.
    if (rich && !lite) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
      const pm = new THREE.PMREMGenerator(renderer); const envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = envTex; pm.dispose();
      const c = document.createElement('canvas'); c.width = c.height = 128; const g2 = c.getContext('2d')!; const rg = g2.createRadialGradient(64, 64, 4, 64, 64, 64); rg.addColorStop(0, 'rgba(0,0,0,0.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g2.fillStyle = rg; g2.fillRect(0, 0, 128, 128);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; scene.add(shadow);
      const rim = new THREE.DirectionalLight(0x9db8ff, 1.2); rim.position.set(-2, 2.2, -3); scene.add(rim);
    }
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, lite ? 1.5 : 0.5));
    const key = new THREE.DirectionalLight(0xffffff, lite ? 2.2 : 1.6); key.position.set(1.5, 2.5, 3); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.8); fill.position.set(-2, 1, -2); scene.add(fill);
    const groups: Record<string, THREE.Object3D | null> = { bones: null, muscles: null, organs: null, vessels: null, thoracic: null, skin: null, fat: null };
    // Layers fade in and out: cur is the current opacity, target 0 or 1. Materials are only transparent while fading.
    const fades = new Map<THREE.Object3D, { cur: number; target: number }>();
    const fadeTo = (root: THREE.Object3D | null, on: boolean) => { if (!root) return; const f = fades.get(root) ?? { cur: root.visible ? 1 : 0, target: on ? 1 : 0 }; f.target = on ? 1 : 0; if (on) root.visible = true; fades.set(root, f); };
    const applyFade = (root: THREE.Object3D, o: number) => root.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mat of mats) { const t = o < 1; if (mat.transparent !== t) { mat.transparent = t; mat.needsUpdate = true; } mat.opacity = o; mat.depthWrite = !t || o > 0.5; } });
    // Nicer materials per layer (normal mode only): skin soft, muscle a little glossier, bone ivory, fat waxy. Colours come from the models; nothing is anatomical colour data.
    const matCache = new Map<string, THREE.MeshStandardMaterial>(); // one material per layer and colour, shared by its meshes
    const polish = (kind: string, root: THREE.Object3D) => root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const old = m.material as THREE.MeshStandardMaterial; if (!old.color) return;
      const key = `${kind}:${old.color.getHexString()}`; const hit = matCache.get(key); if (hit) { m.material = hit; return; }
      const base = { color: old.color.clone(), side: THREE.DoubleSide } as const;
      let mat: THREE.MeshStandardMaterial;
      if (kind === 'skin') mat = new THREE.MeshStandardMaterial({ ...base, color: new THREE.Color(0.86, 0.64, 0.52), roughness: 0.62, metalness: 0 });
      else if (kind === 'fat') mat = new THREE.MeshStandardMaterial({ ...base, roughness: 0.5, metalness: 0 });
      else if (kind === 'muscles') mat = new THREE.MeshStandardMaterial({ ...base, roughness: 0.42, metalness: 0 });
      else if (kind === 'bones') mat = new THREE.MeshStandardMaterial({ ...base, color: new THREE.Color(0.93, 0.89, 0.8), roughness: 0.6, metalness: 0 });
      else mat = new THREE.MeshStandardMaterial({ ...base, roughness: 0.45, metalness: 0 });
      matCache.set(key, mat); m.material = mat; old.dispose();
    });
    // Skin look (all modes): warm base tone with a soft red "blood under skin" tint on thin areas, a sheen at grazing angles, light skin-like roughness. One illustrative tone, not anatomical data.
    const skinLook = (root: THREE.Object3D) => root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const g = m.geometry as THREE.BufferGeometry; // geometry and normals are left as shipped: the flattened groin patch (#182) must not be re-smoothed
      g.computeBoundingBox(); const bb = g.boundingBox!; const pos = g.getAttribute('position'); const col = new Float32Array(pos.count * 3); const h = bb.max.y - bb.min.y; const w = bb.max.x - bb.min.x;
      const base = new THREE.Color(0.95, 0.56, 0.4), warm = new THREE.Color(0.95, 0.4, 0.32), tmp = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const y = (pos.getY(i) - bb.min.y) / h, ax = Math.abs(pos.getX(i) - (bb.min.x + bb.max.x) / 2) / (w / 2);
        let t = 0; if (y > 0.9) t = 0.5; // face and ears flush a little
        if (ax > 0.72 && y > 0.4 && y < 0.62) t = Math.max(t, 0.45); // hands
        if (y < 0.05) t = Math.max(t, 0.35); // feet
        if (y > 0.2 && y < 0.3) t = Math.max(t, 0.18); // knees
        tmp.copy(base).lerp(warm, t); col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const old = m.material as THREE.Material;
      const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, emissive: new THREE.Color(0.16, 0.05, 0.03), roughness: 0.5, metalness: 0, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(1, 0.72, 0.62), clearcoat: 0.12, clearcoatRoughness: 0.5, side: THREE.FrontSide });
      if (rich && !lite) { mat.emissive.set(0x000000); mat.color.setScalar(0.38); mat.sheen = 0; mat.envMapIntensity = 0.2; mat.clearcoat = 0; } // the richer look adds an environment map and tone mapping, which wash the skin out unless it is toned down
      m.material = mat; old.dispose();
    });
    const loader = new GLTFLoader();
    const load = (url: string, kind: 'bones' | 'muscles' | 'organs' | 'vessels' | 'thoracic' | 'skin' | 'fat', done: (ok: boolean) => void) => loader.load(url, (g) => { g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = kind === 'skin' || kind === 'fat' ? THREE.FrontSide : THREE.DoubleSide; }); if (kind === 'bones' || kind === 'muscles') g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) byName.set(nice(m.name), m); }); if (kind === 'skin') skinLook(g.scene); else if (rich && !lite) polish(kind, g.scene); groups[kind] = g.scene; scene.add(g.scene); if (g.scene.visible) { applyFade(g.scene, 0); fades.set(g.scene, { cur: 0, target: 1 }); } done(true); }, undefined, () => done(false));
    load(lite ? '/models/bones-lite.glb' : '/models/bones.glb', 'bones', (ok) => setState(ok ? 'ready' : 'error'));
    const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    // tap to pick (ignore drags)
    const ray = new THREE.Raycaster(); let down: { x: number; y: number } | null = null; const marked = new Map<THREE.Mesh, THREE.Material>(); const byName = new Map<string, THREE.Mesh>();
    const clear = () => { marked.forEach((mat, m) => { m.material = mat; }); marked.clear(); };
    const markMesh = (m: THREE.Mesh, color: number) => { if (!marked.has(m)) marked.set(m, m.material as THREE.Material); const c = (marked.get(m) as THREE.MeshStandardMaterial).clone(); c.emissive = new THREE.Color(color); c.emissiveIntensity = 0.7; m.material = c; };
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; } down = null;
      const r = dom.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const roots = [groups.skin, groups.fat, groups.thoracic, groups.vessels, groups.organs, groups.muscles, groups.bones].filter((x): x is THREE.Object3D => !!x && x.visible);
      const hit = ray.intersectObjects(roots, true)[0]; clear();
      if (!hit) { setPicked(''); return; }
      const m = hit.object as THREE.Mesh; const nm = nice(m.name || (m.parent?.name ?? ''));
      if (pickRef.current) { pickRef.current(nm); return; }
      markMesh(m, 0x2a6cff); setPicked(nm);
    };
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('pointerup', onUp);
    const clock = new THREE.Clock(); let raf = 0; const loop = () => { const dt = Math.min(clock.getDelta(), 0.1); fades.forEach((f, root) => { if (f.cur === f.target) return; const d = dt / 0.45; f.cur = f.target > f.cur ? Math.min(f.target, f.cur + d) : Math.max(f.target, f.cur - d); applyFade(root, f.cur); if (f.cur === 0) root.visible = false; }); controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); }; loop();
    api.current = {
      setBones: (on) => fadeTo(groups.bones, on),
      spin: (on) => { controls.autoRotate = on; },
      setMuscles: (on) => {
        if (on && !groups.muscles) { setMState('loading'); load(lite ? '/models/muscles-lite.glb' : '/models/muscles.glb', 'muscles', (ok) => setMState(ok ? 'idle' : 'error')); }
        fadeTo(groups.muscles, on);
      },
      setLayer: (kind, on) => {
        if (on && !groups[kind]) { setLState((x) => ({ ...x, [kind]: 'loading' })); load(`/models/${kind}.glb`, kind, (ok) => setLState((x) => ({ ...x, [kind]: ok ? 'idle' : 'error' }))); }
        fadeTo(groups[kind], on);
      },
      reset: () => { clear(); setPicked(''); home(); },
      parts: () => { const out: string[] = []; const b = new THREE.Box3(), v = new THREE.Vector3(); byName.forEach((m, n) => { if (!m.visible || !m.parent) return; let vis = true; m.traverseAncestors((a) => { if (!a.visible) vis = false; }); if (!vis) return; b.setFromObject(m); b.getSize(v); if (v.length() >= 0.07) out.push(n); }); return out; },
      home,
      front: () => { home(); camera.updateMatrixWorld(); const roots = [groups.muscles, groups.bones].filter((x): x is THREE.Object3D => !!x && x.visible); const cnt = new Map<string, number>(); const rc = new THREE.Raycaster(); for (let i = 0; i < 28; i++) for (let j = 0; j < 60; j++) { rc.setFromCamera(new THREE.Vector2(-0.6 + (1.2 * i) / 27, -0.95 + (1.9 * j) / 59), camera); const h = rc.intersectObjects(roots, true)[0]; if (h) { const n = nice((h.object as THREE.Mesh).name); cnt.set(n, (cnt.get(n) ?? 0) + 1); } } return [...cnt].filter(([, c]) => c >= 3).map(([n]) => n); },
      mark: (name, color = 0x22c55e) => { clear(); if (name) { const m = byName.get(name); if (m) markMesh(m, color); } },
    };
    return () => { cancelAnimationFrame(raf); ro.disconnect(); dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp); controls.dispose(); renderer.dispose(); scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); el.removeChild(dom); api.current = null; };
  }, [lite, rich]);
  useEffect(() => { api.current?.setMuscles(muscles); }, [muscles, state]);
  useEffect(() => { api.current?.setBones(bones); }, [bones, state]);
  useEffect(() => { api.current?.spin(spin); }, [spin, state]);
  useEffect(() => { api.current?.setLayer('organs', organs); }, [organs, state]);
  useEffect(() => { api.current?.setLayer('vessels', vessels); }, [vessels, state]);
  useEffect(() => { api.current?.setLayer('thoracic', thoracic); }, [thoracic, state]);
  useEffect(() => { api.current?.setLayer('skin', skin); }, [skin, state]);
  useEffect(() => { api.current?.setLayer('fat', fat); }, [fat, state]);
  const peelTo = (n: number) => { setPeel(n); setSkin(n === 0); setFat(n === 1); setMuscles(n === 2); setOrgans(n === 3); setThoracic(n === 3); setVessels(n === 3); setBones(n === 4); api.current?.mark(null); };

  const startQuiz = () => {
    const pool = api.current?.parts() ?? [];
    if (pool.length < 8) return;
    const front = shuffle((api.current?.front() ?? []).filter((n) => pool.includes(n)));
    const fT = front.slice(0, 5); const nT = front.slice(5, 10); if (front.length < 8) return;
    const qs = shuffle([...fT.map((t) => ({ type: 'find' as const, target: t, options: [t] })), ...nT.map((t) => ({ type: 'name' as const, target: t, options: shuffle([t, ...shuffle(pool.filter((x) => x !== t)).slice(0, 3)]) }))]);
    setPicked(''); setPeel(-1); setSkin(false); setFat(false); api.current?.reset(); setQuiz({ qs, i: 0, score: 0, state: 'ask', note: '' });
  };
  const stopQuiz = () => { pickRef.current = null; api.current?.mark(null); setQuiz(null); };
  const answer = (q: Quiz, name: string) => {
    const cur = q.qs[q.i]; const ok = name === cur.target;
    api.current?.mark(cur.target, ok ? 0x22c55e : 0xef4444);
    setQuiz({ ...q, score: q.score + (ok ? 1 : 0), state: ok ? 'right' : 'wrong', note: ok ? '' : name });
  };
  const next = (q: Quiz) => { api.current?.mark(null); if (q.i + 1 >= q.qs.length) { setQuiz({ ...q, state: 'done' }); return; } setQuiz({ ...q, i: q.i + 1, state: 'ask', note: '' }); };
  useEffect(() => {
    if (quiz && quiz.state === 'ask') { if (quiz.qs[quiz.i].type === 'name') api.current?.mark(quiz.qs[quiz.i].target, 0x2a6cff); else api.current?.home(); }
    pickRef.current = quiz && quiz.state === 'ask' && quiz.qs[quiz.i].type === 'find' ? (n) => answer(quiz, n) : quiz ? () => {} : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz]);

  return (
    <section className="page body3d">
      <div className="eyebrow">{ar ? 'جسم الإنسان' : 'HUMAN BODY'}</div>
      <h1>{ar ? 'الهيكل العظمي والعضلات 3D' : '3D skeleton and muscles'}</h1>
      <p className="lead">{ar ? 'اسحب عشان تلف الجسم، واقرص عشان تقرّب، واضغط على أي جزء تشوف اسمه.' : 'Drag to rotate, pinch to zoom, tap a part to see its name.'}</p>
      <div className="body3d-peel" role="group" aria-label={ar ? 'قشّر طبقة طبقة' : 'Peel layer by layer'}>
        <small>{ar ? 'قشّر طبقة طبقة (من برّه لجوّه):' : 'Peel layer by layer (outside to inside):'}</small>
        {[[0, 'الجلد', 'Skin'], [1, 'الدهون (توضيحي)', 'Fat (illustrative)'], [2, 'العضلات', 'Muscles'], [3, 'الأعضاء والأوعية', 'Organs and vessels'], [4, 'العظام', 'Bones']].map(([n, a, e]) => (
          <button key={n as number} type="button" className={`look-chip${peel === n ? ' is-active' : ''}`} disabled={!!quiz} aria-pressed={peel === n} onClick={() => peelTo(n as number)}>{ar ? a : e}</button>
        ))}
        <button type="button" className="look-chip" disabled={!!quiz || peel >= 4} onClick={() => peelTo(peel + 1)}>{ar ? 'الطبقة اللي بعدها' : 'Peel next'}</button>
        <small>{ar ? 'طبقة الدهون توضيحية تقريبية (قشرة تحت الجلد بسمك ثابت) مش بيانات تشريحية، لأن المصدر مفيهوش دهون. الجلد نموذج عام للجسم من غير تفاصيل وجه.' : 'The fat layer is illustrative, not anatomical data: the source has no fat, so it is a shell of constant thickness under the skin. The skin is a generic body surface without facial detail.'}</small>
      </div>
      <div className="body3d-bar">
        <label><input type="checkbox" checked={skin} disabled={!!quiz} onChange={(e) => { setPeel(-1); setSkin(e.target.checked); }} /> {ar ? 'الجلد' : 'Skin'}{lState.skin === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : ''}</label>
        <label><input type="checkbox" checked={fat} disabled={!!quiz} onChange={(e) => { setPeel(-1); setFat(e.target.checked); }} /> {ar ? 'دهون (توضيحي)' : 'Fat (illustrative)'}{lState.fat === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : ''}</label>
        <label><input type="checkbox" checked={bones} onChange={(e) => setBones(e.target.checked)} /> {ar ? 'العظام' : 'Bones'}</label>
        <label><input type="checkbox" checked={muscles} onChange={(e) => setMuscles(e.target.checked)} /> {ar ? 'العضلات' : 'Muscles'}{mState === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : ''}</label>
        <label><input type="checkbox" checked={organs} disabled={!!quiz} onChange={(e) => setOrgans(e.target.checked)} /> {ar ? 'الأعضاء الداخلية' : 'Internal organs'}{lState.organs === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : ''}</label>
        <label><input type="checkbox" checked={thoracic} disabled={!!quiz} onChange={(e) => setThoracic(e.target.checked)} /> {ar ? 'القلب (حجرات وصمامات وشرايين تاجية) والكبد (فصوص وأوعية) وفصوص الرئتين (شعب وشرايين وأوردة)' : 'Heart (chambers, valves, coronary vessels), liver (segments, vessels), lung lobes (airways, arteries, veins)'}{lState.thoracic === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : ''}</label>
        <label><input type="checkbox" checked={vessels} disabled={!!quiz} onChange={(e) => setVessels(e.target.checked)} /> {ar ? 'الأوعية الدموية الكبيرة' : 'Large blood vessels'}{lState.vessels === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : ''}</label>
        <label><input type="checkbox" checked={rich} disabled={lite || !!quiz} onChange={(e) => { setRich(e.target.checked); }} /> {ar ? 'شكل أغنى (أتقل على الموبايل)' : 'Richer look (heavier on phones)'}</label>
        <label><input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} /> {ar ? 'دوران بطيء' : 'Slow turntable'}</label>
        <label><input type="checkbox" checked={lite} onChange={(e) => { stopQuiz(); setLite(e.target.checked); }} /> {ar ? 'نموذج أخف (للموبايل البطيء)' : 'Lighter model (slower phones)'}</label>
        <button className="quiet-button" onClick={() => api.current?.reset()}>{ar ? 'رجّع الوضع' : 'Reset view'}</button>
      </div>
      <div className="body3d-stage" ref={host} aria-label={ar ? 'عرض ثلاثي الأبعاد للهيكل' : '3D skeleton view'}>
        {state === 'loading' && <p className="body3d-msg">{ar ? 'بنحمّل النموذج...' : 'Loading the model...'}</p>}
        {state === 'error' && <p className="body3d-msg">{ar ? 'النموذج ماتحمّلش. جرّب تاني.' : 'The model did not load. Try again.'}</p>}
        {state === 'nogl' && <p className="body3d-msg">{ar ? 'المتصفح ده مش بيدعم العرض 3D.' : 'This browser does not support 3D.'}</p>}
      </div>
      {!quiz && state === 'ready' && <button className="primary-button body3d-qstart" onClick={startQuiz}>{ar ? 'اختبر نفسك (10 أسئلة)' : 'Quiz yourself (10 questions)'}</button>}
      {quiz && (() => { const cur = quiz.qs[quiz.i]; return (
        <div className="body3d-quiz" aria-live="polite">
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
      <p className="body3d-pick" aria-live="polite">{picked ? <><b>{picked}</b> <small>{ar ? '(الاسم التشريحي بالإنجليزي)' : '(anatomical name)'}</small></> : (ar ? 'اضغط على جزء.' : 'Tap a part.')}</p>
      {(organs || vessels || thoracic) && <p className="body3d-pick">{ar ? 'الأعضاء والأوعية جوه الجسم: شيل العظام والعضلات عشان تشوفها. الأوعية الكبيرة بس مش الصغيرة، القلب والكبد والرئتين مقسمين لأجزاء تتدوس عليها وتتسمّى، من نموذج عام لبالغ. الرئتين هنا شعب هوائية وشرايين وأوردة لكل فص، من غير نسيج الرئة نفسه (مش موجود في المصدر).' : 'Organs and vessels sit inside the body: untick bones and muscles to see them. Only the large vessels, not the small ones; the heart, liver and lungs are split into named parts you can tap, from a generic adult model. The lungs show airways, arteries and veins for each lobe, without the lung tissue itself (the source has none).'}</p>}
      {(lState.organs === 'error' || lState.vessels === 'error' || lState.thoracic === 'error') && <p className="body3d-pick">{ar ? 'طبقة ماتحمّلتش.' : 'A layer did not load.'}</p>}
      {mState === 'error' && <p className="body3d-pick">{ar ? 'العضلات ماتحمّلتش.' : 'Muscles did not load.'}</p>}
      <p className="body3d-credit">
        {ar ? 'النماذج: ' : 'Models: '}<a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">BodyParts3D</a>, © The Database Center for Life Science, CC BY 4.0
        {ar ? '. اتبسّطت للويب في SciLab، والملفات المحوّلة بترخيص CC BY-SA 4.0. ' : '. Simplified for the web by SciLab; the converted files are shared under CC BY-SA 4.0. '}
        {ar ? 'للمذاكرة بس، شكل تقريبي مش بديل للأطلس التشريحي.' : 'Study aid only: an approximate model, not a replacement for an anatomy atlas.'}
      </p>
    </section>
  );
}
