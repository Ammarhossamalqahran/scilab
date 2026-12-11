// Draws the share card for a finished spot test: the score, the subject and the site link.
// 1080x1350 keeps the numbers readable in a WhatsApp chat and in a status.
type CardInput = {
  score: number;
  total: number;
  subject: string;
  mode: string;
  lang: 'en' | 'ar';
  url: string;
  dark: boolean;
};

export async function renderResultCard(input: CardInput): Promise<Blob> {
  const W = 1080; const H = 1350; const pad = 84;
  const rtl = input.lang === 'ar';
  await Promise.all([
    document.fonts.load('700 200px "El Messiri"'),
    document.fonts.load('600 44px "IBM Plex Sans Arabic"'),
    document.fonts.load('400 38px "IBM Plex Sans Arabic"'),
  ]).catch(() => undefined);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const bg = input.dark ? '#0b100e' : '#f3f2ed';
  const ink = input.dark ? '#edf2ec' : '#1c2821';
  const soft = input.dark ? '#b7c1b9' : '#4b5a51';
  const accent = input.dark ? '#7bdec3' : '#1f6b4a';
  const line = input.dark ? '#243029' : '#d8d5cb';

  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, W, 14);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  const startX = rtl ? W - pad : pad;
  const endX = rtl ? pad : W - pad;

  // Header: the site name on one side, what the card is on the other.
  ctx.fillStyle = accent; ctx.font = '700 46px "El Messiri", system-ui, sans-serif';
  ctx.fillText(input.lang === 'ar' ? 'مجهرك' : 'Mijharak', startX, 128);
  ctx.fillStyle = soft; ctx.font = '600 34px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.textAlign = rtl ? 'left' : 'right';
  ctx.fillText(input.lang === 'ar' ? 'سبوت تيست' : 'Spot test', endX, 126);
  ctx.textAlign = rtl ? 'right' : 'left';

  ctx.strokeStyle = line; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(pad, 176); ctx.lineTo(W - pad, 176); ctx.stroke();

  // The score, large.
  ctx.fillStyle = soft; ctx.font = '600 40px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.fillText(input.lang === 'ar' ? 'نتيجتك' : 'Your score', startX, 288);

  // Score and total are drawn as one group, left to right, so "2/10" never flips in Arabic.
  ctx.direction = 'ltr'; ctx.textAlign = 'left';
  ctx.font = '700 240px "El Messiri", system-ui, sans-serif';
  const scoreText = String(input.score);
  const scoreWidth = ctx.measureText(scoreText).width;
  ctx.font = '600 84px "El Messiri", system-ui, sans-serif';
  const totalText = `/${input.total}`;
  const totalWidth = ctx.measureText(totalText).width;
  let groupX = rtl ? startX - scoreWidth - totalWidth - 16 : startX;
  const baseline = 540;
  ctx.fillStyle = ink; ctx.font = '700 240px "El Messiri", system-ui, sans-serif';
  ctx.fillText(scoreText, groupX, baseline);
  groupX += scoreWidth + 16;
  ctx.fillStyle = soft; ctx.font = '600 84px "El Messiri", system-ui, sans-serif';
  ctx.fillText(totalText, groupX, baseline - 8);

  // Subject and mode.
  ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = rtl ? 'right' : 'left';
  ctx.fillStyle = accent; ctx.font = '600 48px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.fillText(input.subject, startX, 664);
  ctx.fillStyle = soft; ctx.font = '400 38px "IBM Plex Sans Arabic", system-ui, sans-serif';
  const modeLine = input.lang === 'ar'
    ? `${input.mode} · ${input.total} شرائح`
    : `${input.mode} · ${input.total} slides`;
  ctx.fillText(modeLine, startX, 728);

  ctx.strokeStyle = line;
  ctx.beginPath(); ctx.moveTo(pad, 900); ctx.lineTo(W - pad, 900); ctx.stroke();

  // Invitation and link.
  ctx.fillStyle = ink; ctx.font = '600 52px "El Messiri", system-ui, sans-serif';
  ctx.fillText(input.lang === 'ar' ? 'جرّب السبوت تيست' : 'Try the spot test', startX, 1010);
  ctx.fillStyle = soft; ctx.font = '400 36px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.fillText(input.lang === 'ar' ? 'شرائح مجهرية حقيقية، ووقت لكل شريحة.' : 'Real microscope slides, timed one at a time.', startX, 1072);

  ctx.fillStyle = accent; ctx.font = '600 44px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.direction = 'ltr';
  ctx.fillText(input.url.replace(/^https?:\/\//, ''), W / 2, 1220);
  ctx.fillStyle = soft; ctx.font = '400 32px "IBM Plex Sans Arabic", system-ui, sans-serif';
  ctx.fillText(input.lang === 'ar' ? 'مجهرك · كلية العلوم' : 'Mijharak · Faculty of Science', W / 2, 1278);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('png'))), 'image/png'));
}
