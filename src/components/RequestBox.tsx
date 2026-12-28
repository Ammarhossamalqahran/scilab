import { secondsToWait, markSent } from '../lib/formGuard';
import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens } from '../data/scientificData';
import { diagrams } from '../data/diagramData';

const STOP = new Set(['section', 'slide', 'specimen', 'schema', 'drawing', 'cross', 'longitudinal', 'of', 'the', 'in', 'a', 'where', 'is', 'are', 'there', 'do', 'you', 'have', 'find', 'فين', 'فيين', 'موجود', 'موجوده', 'هي', 'هو', 'هل', 'ازاي', 'عايز', 'عاوز', 'اطلب', 'ابي', 'قطاع', 'شريحه', 'شريحة', 'عينة', 'رسمة', 'في', 'عرضي', 'طولي', 'من']);

function norm(v: string) {
  return v.toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/(.)\1+/g, '$1');
}
function split(v: string) {
  return norm(v).split(/[^a-z؀-ۿ0-9]+/).map((t) => t.replace(/^ال/, ''));
}

type Hit = { key: string; to: string; label: string };

function findMatches(query: string, kind: string): Hit[] {
  const q = split(query).filter((t) => t.length > 1 && !STOP.has(t));
  if (!q.length) return [];
  const ok = (words: string[]) => q.every((t) => words.some((w) => w === t || (t.length > 3 && w.length > 3 && (w.startsWith(t) || t.startsWith(w)))));
  const hits: Hit[] = [];
  if (kind === 'specimen') {
    for (const s of specimens) {
      if (ok(split(`${s.title.en} ${s.title.ar} ${s.id.replace(/-/g, ' ')}`))) hits.push({ key: s.id, to: `/microscope?slide=${s.id}`, label: `${s.title.ar} / ${s.title.en}` });
    }
  } else {
    for (const d of diagrams) {
      if (ok(split(`${d.title.en} ${d.title.ar} ${d.id.replace(/-/g, ' ')}`))) hits.push({ key: d.id, to: `/schemas/${d.id}`, label: `${d.title.ar} / ${d.title.en}` });
    }
  }
  return hits.slice(0, 5);
}

// Web3Forms public access key. Replace with the real key (it is safe to publish).

export function RequestBox() {
  const { locale } = usePreferences();
  const isArabic = locale === 'ar';
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [kind, setKind] = useState('specimen');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error' | 'found' | 'wait'>('idle');
  const navigate = useNavigate();
  const [hits, setHits] = useState<Hit[]>([]);
  const ready = true;
  const [trap, setTrap] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || name.trim().length < 2 || !ready) return;
    const found = findMatches(text, kind);
    if (found.length) {
      setHits(found);
      setState('found');
      navigate(found[0].to);
      return;
    }
    if (trap) { setState('sent'); setText(''); return; }
    if (state === 'sending') return;
    if (secondsToWait() > 0) { setState('wait'); return; }
    setState('sending');
    try {
      // His own endpoint: the message is stored on his server and he reads it in the owner page.
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), message: `${kind}: ${text.trim()}`, website: trap }),
      });
      const ok = res.ok;
      setState(ok ? 'sent' : 'error');
      if (ok) { setText(''); markSent(); }
    } catch {
      setState('error');
    }
  }

  return (
    <section className="contact-section" aria-labelledby="request-title">
      <div className="eyebrow eyebrow-muted">{isArabic ? 'اطلب' : 'REQUEST'}</div>
      <h2 id="request-title">{isArabic ? 'عايز رسمة أو عينة مش موجودة؟' : 'Missing a drawing or specimen?'}</h2>
      <p>{isArabic ? 'اكتب اسمها هنا. بنراجع الطلب ونضيفها لو كانت علمية وصورتها بترخيص حر.' : 'Write its name here. We review each request and add it if it is academic and a freely licensed image exists.'}</p>
      <form onSubmit={submit} className="request-form" style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={isArabic ? 'النوع' : 'Type'}>
          <option value="specimen">{isArabic ? 'عينة' : 'Specimen'}</option>
          <option value="schema">{isArabic ? 'رسمة schema' : 'Schema drawing'}</option>
        </select>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder={isArabic ? 'اسمك' : 'Your name'} />
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} placeholder={isArabic ? 'إيميلك (اختياري، لو عايز رد)' : 'Your email (optional, if you want a reply)'} dir="ltr" />
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={3} required placeholder={isArabic ? 'مثال: قطاع في الكبد' : 'e.g. Liver section'} />
        <input type="text" name="website" value={trap} onChange={(e) => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hp-field" />
        <button type="submit" disabled={state === 'sending' || !ready}>{isArabic ? 'ابعت الطلب' : 'Send request'}</button>
        {!ready && <small>{isArabic ? 'الخانة لسه متفعلتش.' : 'The request box is not active yet.'}</small>}
        {state === 'found' && (
          <div role="status">
            <small>{isArabic ? 'موجود عندنا بالفعل، اضغط على الاسم عشان تفتحه:' : 'We already have this. Click a name to open it:'}</small>
            <ul>{hits.map((h) => <li key={h.key}><Link to={h.to}>{h.label}</Link></li>)}</ul>
          </div>
        )}
        {state === 'sent' && <small>{isArabic ? 'شكراً لمساهمتك في تطوير الموقع! وصل طلبك وهنراجعه ونضيفه لو مناسب.' : 'Thank you for helping improve the website! Your request was received and we will review it.'}</small>}
        {state === 'wait' && <small role="status">{isArabic ? 'استنى نص دقيقة بين كل رسالة والتانية.' : 'Please wait 30 seconds between messages.'}</small>}
        {state === 'error' && <small>{isArabic ? 'حصل خطأ، جرّب تاني.' : 'Something went wrong, try again.'}</small>}
      </form>
    </section>
  );
}
