import { readStored, writeStored } from './sessionStore';

// Exam accounts: the browser only keeps the session token the Worker issued. Every call sends it as a
// bearer token, and the Worker decides what that account is allowed to do.
const KEY = 'scilab-exam-session';
export type Role = 'student' | 'doctor';
export type Account = { email: string; role: Role };
export type QuizCard = { id: string; title: string; count: number; created: number; taken?: boolean; attempts?: number; best?: number | null; average?: number | null; round?: number; open?: boolean; seconds?: number; status?: 'draft' | 'published'; draftCount?: number };
export type Question = { n: number; prompt: string; options: string[]; image?: string | null };
export type EditQuestion = { id?: string; prompt: string; options: string[]; right: number; image?: string | null; approved?: boolean };
export type QuizFull = { quiz: { id: string; title: string; seconds: number; status: 'draft' | 'published'; open: boolean; round: number }; questions: EditQuestion[] };
export type ResultRow = { email: string; score: number; total: number; submitted: number; round: number; tabSwitches: number; fullscreenExits: number; late?: boolean };

export const getExamToken = (): string => readStored(KEY);
export const setExamToken = (token: string | null) => { writeStored(KEY, token); };

async function call<T>(path: string, body?: unknown, method: 'GET' | 'POST' = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const token = getExamToken();
  const res = await fetch(`/api/exam${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(data?.error ?? 'failed'), { code: data?.error ?? 'failed', data });
  return data;
}

export const examApi = {
  register: (email: string, password: string) => call<{ token: string; account: Account }>('/register', { email, password }),
  login: (email: string, password: string) => call<{ token: string; account: Account }>('/login', { email, password }),
  logout: () => call<{ ok: true }>('/logout', {}),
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
  start: (id: string, password: string) => call<{ attempt: string; title: string; seconds: number; questions: Question[] }>(`/quizzes/${id}/start`, { password }),
  submit: (attempt: string, answers: (string | null)[], events: { tab: number; fullscreen: number }) =>
    call<{ score: number; total: number }>(`/attempts/${attempt}/submit`, { answers, events }),
};
