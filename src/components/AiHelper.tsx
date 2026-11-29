import { useEffect, useState } from 'react';

// "What is this?" helper. Three fixed buttons only (no free text). The server answers from the slide's sourced note
// and has daily limits. Nothing is stored on the device.
type Reply = { ok: true; answer: string; fallback?: boolean; source: { title: string; url: string } } | { ok: true; noNote: true } | { ok: false; limit: 'visitor' | 'global' | 'error' } | { error: string };

export function AiHelper({ slideId, lang }: { slideId: string; lang: 'en' | 'ar' }) {
  const ar = lang === 'ar';
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  useEffect(() => { setReply(null); }, [slideId]);

  async function ask(action: 'what' | 'tell' | 'simple') {
    setBusy(true); setReply(null);
    try {
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slide: slideId, action, lang }) });
      setReply((await r.json()) as Reply);
    } catch { setReply({ ok: false, limit: 'error' }); }
    setBusy(false);
  }

  const labels: [('what' | 'tell' | 'simple'), string][] = [['what', ar ? 'ايه ده؟' : 'What is this?'], ['tell', ar ? 'ازاي أفرّقه؟' : 'How do I tell it apart?'], ['simple', ar ? 'اشرحه ببساطة' : 'Explain simply']];
  const msg = (() => {
    if (!reply) return '';
    if ('answer' in reply) return reply.answer;
    if ('noNote' in reply) return ar ? 'مفيش ملاحظة مصدرها مراجع للشريحة دي، فالمساعد مش هيخمّن.' : 'This slide has no sourced note, so the helper will not guess.';
    if ('limit' in reply) {
      if (reply.limit === 'visitor') return ar ? 'خلّصت عدد أسئلتك النهارده. جرّب بكرة أو اقرا الملاحظة.' : 'You used your questions for today. Try tomorrow or read the note.';
      if (reply.limit === 'global') return ar ? 'المساعد بيرتاح لحد بكرة (الحد المجاني اليومي خلص). اقرا الملاحظة.' : 'The helper is resting until tomorrow (the free daily limit is used up). Read the note.';
      return ar ? 'المساعد مش متاح دلوقتي. اقرا الملاحظة.' : 'The helper is not available right now. Read the note.';
    }
    return ar ? 'المساعد مش متاح دلوقتي.' : 'The helper is not available right now.';
  })();

  return (
    <div className="ai-helper">
      <div className="learn-nav">
        {labels.map(([a, text]) => <button key={a} className="button" disabled={busy} onClick={() => ask(a)}>{text}</button>)}
      </div>
      {busy && <p className="chal-hint">{ar ? 'بيفكّر…' : 'Thinking…'}</p>}
      {msg && <p className="clinical-note">{msg}{reply && 'answer' in reply && reply.fallback && <small>{ar ? 'ده الملخص المكتوب من الملاحظة (مش كلام الذكاء الاصطناعي).' : 'This is the written note text (not AI wording).'}</small>}{reply && 'answer' in reply && <small>{ar ? 'المصدر: ' : 'Source: '}<a href={reply.source.url} target="_blank" rel="noreferrer">{reply.source.title}</a></small>}</p>}
      <small className="ai-note">{ar ? 'مساعد ذكاء اصطناعي بحد يومي مجاني. للمذاكرة بس، ممكن يغلط، وراجع الملاحظة والمصدر. بيجاوب من الملاحظة المصدرها مراجع فقط.' : 'AI helper with a free daily limit. Study aid only, it can make mistakes, check the note and its source. It answers only from the sourced note.'}</small>
    </div>
  );
}
