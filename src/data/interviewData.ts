import practice from './interview-practice.json' with { type: 'json' };
import { interviewQuestions } from './questions.generated.ts';
import { VENUE_REPORTS } from './venues.ts';
import answers from '../../answer_bank.json' with { type: 'json' };

export const interviewDataPath = '/data/interviews.v1.json';

const keyPointsById: Record<string, { keyPoints: string[] }> = answers;

// Preserve the existing sessions/core feed. Only export public question fields,
// without the answer variants, candidate profiles, votes, or free-form notes.
export const interviewData = {
  version: practice.version,
  provider: practice.provider,
  updatedAt: practice.updatedAt,
  title: '公股銀行口試練習室',
  description:
    'questions 是公股銀行招考討論區 Jack／聯合哥的完整口試題庫，附本站整理的答題重點。reports 是考生回報，包含考題、流程及個別觀察。sessions 為回報改寫題，core 為通用練習題。內容僅供參考。',
  questions: interviewQuestions.map(({ id, question, category, tags, difficulty }) => ({
    id,
    question,
    category,
    tags,
    difficulty,
    keyPoints: keyPointsById[id]?.keyPoints ?? [],
  })),
  reports: VENUE_REPORTS.filter((r) => r.stage === 'interview').map(({ id, bank, date, sessions, extras }) => ({
    reportId: id,
    bank,
    date,
    rooms: sessions
      .filter((s) => s.questions?.length)
      .map(({ room, grade, questions }) => ({
        room,
        grade,
        items: questions ?? [],
      })),
    extras: extras ?? [],
  })),
  sessions: practice.sessions,
  core: practice.core,
};
