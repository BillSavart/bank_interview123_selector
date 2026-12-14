import { interviewQuestions } from '../data/questions.generated';
import type { CandidateProfile, InterviewQuestion } from '../data/types';
import { scoreQuestion } from './scoringCore';

export {
  categorySummary,
  defaultProfile,
  focusLabel,
  isProfileEmpty,
  scoreQuestion,
  tagLabels,
} from './scoringCore';

// Top questions for a profile, used to drive a full mock-interview session.
export const rankedForProfile = (profile: CandidateProfile, limit: number): InterviewQuestion[] => {
  const scoringProfile: CandidateProfile = {
    ...profile,
    isFreshGraduate: profile.isFreshGraduate === 'yes' ? 'yes' : 'no',
    hasBankExperience: profile.hasBankExperience === 'yes' ? 'yes' : 'no',
    hasSalesExperience: profile.hasSalesExperience === 'yes' ? 'yes' : 'no',
  };
  return interviewQuestions
    .map((question) => scoreQuestion(question, scoringProfile))
    .sort((a, b) => b.score - a.score || a.question.id - b.question.id)
    .slice(0, limit)
    .map((item) => item.question);
};
