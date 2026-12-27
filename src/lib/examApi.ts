
// The exam room rides on the ordinary site session: the browser sends the session cookie, and the Worker
// decides, from the verified email on that account and the promotion table, what this person may do.
export type Role = 'student' | 'doctor';
export type Account = { email: string; role: Role };
export type QuizCard = { id: string; title: string; count: number; created: number; taken?: boolean; attempts?: number; best?: number | null; average?: number | null; awayLimit?: number; round?: number; open?: boolean; seconds?: number; status?: 'draft' | 'published'; draftCount?: number };
export type Question = { n: number; prompt: string; options: string[]; images?: string[] };
export type EditQuestion = { id?: string; prompt: string; options: string[]; right: number; images?: string[]; approved?: boolean };
export type QuizFull = { quiz: { id: string; title: string; seconds: number; status: 'draft' | 'published'; open: boolean; round: number }; questions: EditQuestion[] };
export type ResultRow = { email: string; score: number; total: number; submitted: number; round: number; tabSwitches: number; fullscreenExits: number; copyAttempts?: number; pasteAttempts?: number; printAttempts?: number; downloadAttempts?: number; devtoolsOpen?: boolean; pasteBlocked?: boolean; secondScreen?: boolean; sameNetwork?: boolean; awaySeconds?: number; closed?: string; late?: boolean };


async function call<T>(path: string, body?: unknown, method: 'GET' | 'POST' = body === undefined ? 'GET' : 'POST'): Promise<T> {
  // The exam user is the ordinary site account, so the session cookie is what authenticates these calls.
  const res = await fetch(`/api/exam${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(data?.error ?? 'failed'), { code: data?.error ?? 'failed', data });
  return data;
}

export const examApi = {
  me: () => call<{ account: Account }>('/me'),
  quizzes: () => call<{ role: Role; quizzes: QuizCard[] }>('/quizzes'),
  create: (title: string, password: string, seconds: number, questions: EditQuestion[] = []) =>
    call<{ quiz: QuizCard }>('/quizzes', { title, password, seconds, questions }),
  get: (id: string) => call<QuizFull>(`/quizzes/${id}`),
  saveQuestion: (id: string, question: EditQuestion, index?: number) => call<{ questions: EditQuestion[]; index: number }>(`/quizzes/${id}/question`, { question, index }),
  removeQuestion: (id: string, index: number) => call<{ questions: EditQuestion[] }>(`/quizzes/${id}/question/${index}/remove`, {}),
  approveQuestion: (id: string, index: number, approved: boolean) => call<{ questions: EditQuestion[] }>(`/quizzes/${id}/question/${index}/approve`, { approved }),
  publish: (id: string, publish: boolean) => call<{ status: string; approved: number }>(`/quizzes/${id}/publish`, { publish }),
  state: (id: string, patch: { open?: boolean; reopen?: boolean }) => call<{ round: number; open: boolean }>(`/quizzes/${id}/state`, patch),
  results: (id: string) => call<{ quiz: QuizCard; results: ResultRow[] }>(`/quizzes/${id}/results`),
  start: (id: string, password: string, gate?: { nonce: string; sig: string; pub: string } | null, client?: { tz: string; lang: string; webrtc: string[] }) =>
    call<{ attempt: string; title: string; seconds: number; questions: Question[] }>(`/quizzes/${id}/start`, { password, ...(gate ? { gate } : {}), ...(client ? { client } : {}) }),
  beat: (attempt: string, gate: { nonce: string; sig: string; pub: string } | null, events: Record<string, unknown>, answers?: (string | null)[]) =>
    call<{ ok: true; next: number; awayMs?: number; limit?: number; closed?: string | null }>(`/attempts/${attempt}/beat`, { gate, events, answers }),
  submit: (attempt: string, answers: (string | null)[], events: { tab: number; fullscreen: number }) =>
    call<{ score: number; total: number }>(`/attempts/${attempt}/submit`, { answers, events }),
};
