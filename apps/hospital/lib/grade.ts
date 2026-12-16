// 건강보험심사평가원 병원평가 항목(병원평가정보서비스 getHospAsmInfo1의 asmGrd{코드}, data.go.kr 15094093 문서 2026-12-01 확인).
// 등급은 1~5(1이 가장 좋음). 16 천식은 '양호기관'만 공개.
export const GRADES: Record<string, { slug: string; name: string }> = {
  '01': { slug: 'stroke', name: '급성기뇌졸중' },
  '03': { slug: 'dialysis', name: '혈액투석' },
  '04': { slug: 'psych-aid', name: '의료급여 정신과' },
  '05': { slug: 'surgery-antibiotic', name: '수술 예방 항생제' },
  '06': { slug: 'cabg', name: '관상동맥우회술' },
  '07': { slug: 'upper-resp-antibiotic', name: '급성 상기도감염 항생제 처방' },
  '08': { slug: 'injection', name: '주사제 처방' },
  '09': { slug: 'drug-count', name: '약 품목 수' },
  '10': { slug: 'nursing', name: '요양병원' },
  '12': { slug: 'colon-cancer', name: '대장암' },
  '13': { slug: 'stomach-cancer', name: '위암' },
  '14': { slug: 'breast-cancer', name: '유방암' },
  '15': { slug: 'lung-cancer', name: '폐암' },
  '16': { slug: 'asthma', name: '천식' },
  '17': { slug: 'copd', name: '만성폐쇄성폐질환(COPD)' },
  '18': { slug: 'pneumonia', name: '폐렴' },
  '19': { slug: 'icu', name: '중환자실' },
  '20': { slug: 'nicu', name: '신생아중환자실' },
  '21': { slug: 'anesthesia', name: '마취' },
  '22': { slug: 'psych-inpatient', name: '정신건강 입원' },
  '23': { slug: 'lower-resp-antibiotic', name: '급성 하기도감염 항생제 처방' },
  '24': { slug: 'hypertension-diabetes', name: '고혈압·당뇨병' },
};

// 12/1: 질환별 1등급 병원 페이지(/grade/{slug})를 만드는 항목 — 처방·항생제 같은 진료 과정 평가(04·05·07·08·09·23)는 상세에만.
export const GRADE_PAGES = ['01', '12', '13', '14', '15', '06', '18', '17', '16', '24', '03', '19', '20', '21', '10', '22'];
/** 이름 + '1등급'(천식은 양호기관만 공개). */
export const gradeLabel = (code: string) => code === '16' ? '천식 양호기관' : `${GRADES[code].name} 1등급`;
/** 12/16: 제목·설명용 짧은 이름(검색하는 말) — 급성기뇌졸중→뇌졸중, 만성폐쇄성폐질환(COPD)→COPD, 나머지는 그대로. */
export const gradeShort = (code: string) => ({'01': '뇌졸중', '17': 'COPD'} as Record<string, string>)[code] ?? GRADES[code].name;
/** 질환이 아니라 병상·진료 단위 항목(요양병원·중환자실·신생아중환자실·마취) — '치료 병원' 대신 '병원'. */
export const gradeUnit = (code: string) => ['10', '19', '20', '21'].includes(code);
