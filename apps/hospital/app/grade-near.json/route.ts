import {nearRows} from '../../lib/gradeData';
// 내 주변 1등급 병원(GradeNear) — 위치는 보내지 않고 브라우저가 이 파일 하나로 거리를 잼.
export const dynamic = 'force-static';
export function GET() {return Response.json(nearRows());}
