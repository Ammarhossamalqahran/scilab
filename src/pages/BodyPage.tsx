import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { usePreferences } from '../app/PreferencesContext';

// 3D skeleton with optional muscles (no skin). Models: BodyParts3D, simplified for the web (see public/models/LICENSE.txt).
// Everything runs in the browser, nothing is stored. Tap a part to see its name (English anatomical name from the dataset).
export function BodyPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setMuscles: (on: boolean) => void; setBones: (on: boolean) => void; reset: () => void } | null>(null);
  const [muscles, setMuscles] = useState(false);
  const [bones, setBones] = useState(true);
  const [picked, setPicked] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'nogl'>('loading');
  const [mState, setMState] = useState<'idle' | 'loading' | 'error'>('idle');

  useEffect(() => {
    const el = host.current; if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { setState('nogl'); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 20);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.minDistance = 0.4; controls.maxDistance = 5; controls.target.set(0, 0.85, 0);
    const home = () => { camera.position.set(0, 0.95, 3.1); controls.target.set(0, 0.85, 0); controls.update(); };
    home();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(1.5, 2.5, 3); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.8); fill.position.set(-2, 1, -2); scene.add(fill);
    const groups: Record<string, THREE.Object3D | null> = { bones: null, muscles: null };
    const loader = new GLTFLoader();
    const load = (url: string, kind: 'bones' | 'muscles', done: (ok: boolean) => void) => loader.load(url, (g) => { g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide; }); groups[kind] = g.scene; scene.add(g.scene); done(true); }, undefined, () => done(false));
    load('/models/bones.glb', 'bones', (ok) => setState(ok ? 'ready' : 'error'));
    const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    // tap to pick (ignore drags)
    const ray = new THREE.Raycaster(); let down: { x: number; y: number } | null = null; let hl: THREE.Mesh | null = null; let hlMat: THREE.Material | null = null;
    const clear = () => { if (hl && hlMat) hl.material = hlMat; hl = null; hlMat = null; };
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; } down = null;
      const r = dom.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const roots = [groups.muscles, groups.bones].filter((x): x is THREE.Object3D => !!x && x.visible);
      const hit = ray.intersectObjects(roots, true)[0]; clear();
      if (!hit) { setPicked(''); return; }
      const m = hit.object as THREE.Mesh; hl = m; hlMat = m.material as THREE.Material;
      const c = (hlMat as THREE.MeshStandardMaterial).clone(); c.emissive = new THREE.Color(0x2a6cff); c.emissiveIntensity = 0.7; m.material = c;
      setPicked(m.name || (m.parent?.name ?? ''));
    };
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('pointerup', onUp);
    let raf = 0; const loop = () => { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); }; loop();
    api.current = {
      setBones: (on) => { if (groups.bones) groups.bones.visible = on; },
      setMuscles: (on) => {
        if (on && !groups.muscles) { setMState('loading'); load('/models/muscles.glb', 'muscles', (ok) => setMState(ok ? 'idle' : 'error')); }
        if (groups.muscles) groups.muscles.visible = on;
      },
      reset: () => { clear(); setPicked(''); home(); },
    };
    return () => { cancelAnimationFrame(raf); ro.disconnect(); dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp); controls.dispose(); renderer.dispose(); scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); el.removeChild(dom); api.current = null; };
  }, []);
  useEffect(() => { api.current?.setMuscles(muscles); }, [muscles, state]);
  useEffect(() => { api.current?.setBones(bones); }, [bones, state]);

  return (
    <section className="page body3d">
      <div className="eyebrow">{ar ? 'جسم الإنسان' : 'HUMAN BODY'}</div>
      <h1>{ar ? 'الهيكل العظمي والعضلات 3D' : '3D skeleton and muscles'}</h1>
      <p className="lead">{ar ? 'اسحب عشان تلف الجسم، واقرص عشان تقرّب، واضغط على أي جزء تشوف اسمه. من غير جلد.' : 'Drag to rotate, pinch to zoom, tap a part to see its name. No skin.'}</p>
      <div className="body3d-bar">
        <label><input type="checkbox" checked={bones} onChange={(e) => setBones(e.target.checked)} /> {ar ? 'العظام' : 'Bones'}</label>
        <label><input type="checkbox" checked={muscles} onChange={(e) => setMuscles(e.target.checked)} /> {ar ? 'العضلات' : 'Muscles'}{mState === 'loading' ? (ar ? ' (بيحمّل...)' : ' (loading...)') : ''}</label>
        <button className="quiet-button" onClick={() => api.current?.reset()}>{ar ? 'رجّع الوضع' : 'Reset view'}</button>
      </div>
      <div className="body3d-stage" ref={host} aria-label={ar ? 'عرض ثلاثي الأبعاد للهيكل' : '3D skeleton view'}>
        {state === 'loading' && <p className="body3d-msg">{ar ? 'بنحمّل النموذج...' : 'Loading the model...'}</p>}
        {state === 'error' && <p className="body3d-msg">{ar ? 'النموذج ماتحمّلش. جرّب تاني.' : 'The model did not load. Try again.'}</p>}
        {state === 'nogl' && <p className="body3d-msg">{ar ? 'المتصفح ده مش بيدعم العرض 3D.' : 'This browser does not support 3D.'}</p>}
      </div>
      <p className="body3d-pick" aria-live="polite">{picked ? <><b>{picked}</b> <small>{ar ? '(الاسم التشريحي بالإنجليزي)' : '(anatomical name)'}</small></> : (ar ? 'اضغط على جزء.' : 'Tap a part.')}</p>
      {mState === 'error' && <p className="body3d-pick">{ar ? 'العضلات ماتحمّلتش.' : 'Muscles did not load.'}</p>}
      <p className="body3d-credit">
        {ar ? 'النماذج: ' : 'Models: '}<a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">BodyParts3D</a>, © The Database Center for Life Science, CC BY 4.0
        {ar ? '. اتبسّطت للويب في SciLab، والملفات المحوّلة بترخيص CC BY-SA 4.0. ' : '. Simplified for the web by SciLab; the converted files are shared under CC BY-SA 4.0. '}
        {ar ? 'للمذاكرة بس، شكل تقريبي مش بديل للأطلس التشريحي.' : 'Study aid only: an approximate model, not a replacement for an anatomy atlas.'}
      </p>
    </section>
  );
}
