import { AREA_ORDER, EXAM_VENUES, MRT_LINE_META } from './examVenues.ts';
import { VENUE_REPORTS } from './venues.ts';

export const venuesDataPath = '/data/venues.v1.json';

// Structured exam venue locations (coordinates + nearest Taipei MRT station)
// plus per-sitting room notes and candidate-reported absence counts. Interview
// questions remain in /data/interviews.v1.json (joined by reportId).
export const venuesData = {
  version: 1,
  provider: '公股銀行新手村',
  description:
    '公股銀行常用考場位置、最近捷運站與各場次試場缺考／備註資訊。考場地址僅供行前規劃，正式試場請以准考證為準；缺考數與試場備註來自考生回報，可能不完整。面試考題請讀取 /data/interviews.v1.json 並以 reportId 對應。',
  areaOrder: AREA_ORDER,
  mrtLines: MRT_LINE_META,
  examVenues: EXAM_VENUES.map((v) => ({
    name: v.name,
    area: v.area,
    address: v.address,
    lat: v.lat,
    lng: v.lng,
    mrt: v.mrt,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.name} ${v.address}`)}`,
  })),
  reports: VENUE_REPORTS.map((r) => {
    const reportedAbsents = r.sessions.map((s) => s.absent).filter((n): n is number => typeof n === 'number');
    return {
      reportId: r.id,
      bank: r.bank,
      stage: r.stage,
      date: r.date,
      ...(r.note ? { note: r.note } : {}),
      roomCount: r.sessions.length,
      reportedAbsentRoomCount: reportedAbsents.length,
      reportedAbsentTotal: reportedAbsents.length
        ? reportedAbsents.reduce((sum, n) => sum + n, 0)
        : null,
      rooms: r.sessions.map((s) => ({
        room: s.room,
        ...(s.grade ? { grade: s.grade } : {}),
        ...(typeof s.absent === 'number' ? { absent: s.absent } : {}),
        ...(s.note ? { note: s.note } : {}),
        questionCount: s.questions?.length ?? 0,
      })),
    };
  }),
};
