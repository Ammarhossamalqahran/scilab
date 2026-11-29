import { specimens, type Bilingual, type DepartmentId } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { clinicalNotes } from '../data/clinicalNotes';
import { plantNotes } from '../data/plantNotes';
import { animalNotes } from '../data/animalNotes';

// Builds a tab-separated text file that Anki imports (File > Import). Fields: front (photo), back (names, notes, credits), tags.
// Everything is built in the browser. The photo is linked by its web address, so Anki shows it while the phone or computer is online.
type Note = { recognize?: Bilingual; function?: Bilingual; clinical?: Bilingual; compare?: Bilingual; source?: { title: string; url: string } };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cell = (html: string) => html.replace(/[\t\r\n]+/g, ' ');

export function buildAnkiTsv(scope: DepartmentId | 'all', origin: string): { text: string; count: number } {
  const rows: string[] = ['#separator:tab', '#html:true', '#tags column:3'];
  let count = 0;
  for (const s of specimens) {
    if (scope !== 'all' && s.department !== scope) continue;
    const m = specimenMedia[s.id]; if (!m) continue;
    const note = (clinicalNotes[s.id] ?? plantNotes[s.id] ?? animalNotes[s.id]) as Note | undefined;
    const front = `<img src="${esc(origin + m.src)}">`;
    const parts: string[] = [`<b>${esc(s.title.en)}</b><br>${esc(s.title.ar)}`];
    if (s.subtitle) parts.push(`${esc(s.subtitle.en)}<br>${esc(s.subtitle.ar)}`);
    if (note) {
      const add = (label: string, v?: Bilingual) => { if (v) parts.push(`<b>${label}:</b> ${esc(v.en)}<br>${esc(v.ar)}`); };
      add('How to recognise', note.recognize); add('Function', note.function); add('Clinical', note.clinical); add('Compare', note.compare);
      if (note.source) parts.push(`<small>Note source: <a href="${esc(note.source.url)}">${esc(note.source.title)}</a>. General description of the group, not of this exact slide. The Arabic is a translation awaiting specialist review.</small>`);
    }
    parts.push(`<small>Photo: ${esc(m.author)}, ${esc(m.license)}, <a href="${esc(m.sourceUrl)}">source</a></small>`);
    rows.push([cell(front), cell(parts.join('<br><br>')), s.department].join('\t'));
    count++;
  }
  return { text: rows.join('\n') + '\n', count };
}

export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/tab-separated-values;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
