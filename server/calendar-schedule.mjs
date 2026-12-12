// Shared by the TABF importer and API. Details can arrive in PDF reading
// order, so derive summaries without assuming the earliest track comes first.
export const calendarTimeZone = 'Asia/Taipei';
export const calendarScheduleFields = {
  signup: ['signupStart', 'signupEnd'],
  written: ['writtenExam'],
  answerKey: ['answerKey'],
  writtenResult: ['writtenResult'],
  interview: ['interview'],
  interview2: ['interview2'],
  final: ['finalResult'],
  upload: [],
  stageResult: [],
  interviewResult: [],
  onlineTest: [],
};

export function applyScheduleDates(fields, details) {
  for (const [kind, [first, last]] of Object.entries(calendarScheduleFields)) {
    if (!first) continue;
    const items = details.filter((item) => item.kind === kind);
    if (!items.length) continue;
    fields[first] = items.map((item) => item.start).sort()[0];
    if (last) fields[last] = items.map((item) => item.end).sort().at(-1);
  }
}
