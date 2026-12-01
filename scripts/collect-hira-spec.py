"""과목별 전문의 수 for hospital.guidejung.com (내근처 병원) from 건강보험심사평가원 OpenAPI.

1. 병원정보서비스 getHospBasisList (data.go.kr 15001698) — 전국 요양기관 목록(암호화 요양기호 ykiho, 이름, 전화, 좌표).
   30일마다 한 번 전부 받아 국립중앙의료원 hpid와 이름+전화(없으면 이름+좌표 300m)로 맞춤.
2. 의료기관별상세정보서비스 getDgsbjtInfo2.8 (data.go.kr 15001699) — 기관마다 진료과목별 전문의 수(dgsbjtPrSdrCnt).
   기관당 1회라 하루 MAX_CALLS까지만, 사이트맵 1단계 기관부터, 30일 지난 것은 다시.

결과 runtime/hospital/spec.json {"ykiho": {hpid: ykiho}, "ykiho_at": "YYYY-MM-DD", "spec": {hpid: {"at": "...", "s": {"소아청소년과": 2}}}}
— scripts/build-hospital-d1.mjs가 병원 본문에 spec으로 붙임. 활용신청이 안 돼 있거나 API가 막히면 경고만 남기고 끝(수집 작업은 계속).
Usage: DATA_GO_KR_KEY=... python scripts/collect-hira-spec.py
"""
import importlib.util, json, math, os, re, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location('academy', ROOT / 'scripts/collect-academy.py')
A = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(A)
KST, log, http_json = A.KST, A.log, A.http_json
FULL = ROOT / 'runtime/hospital/full.json'
OUT = ROOT / 'runtime/hospital/spec.json'
GRADE = ROOT / 'apps/hospital/data/grade.json'  # 평가 항목별 1등급 병원(정적 /grade 페이지용, 저장소에 커밋)
BASIS = 'https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList'
DTL = 'https://apis.data.go.kr/B551182/MadmDtlInfoService2.8'
BIG = {'병원', '종합병원', '상급종합병원'}  # 의료장비·특수진료는 병원급만(의원은 거의 없음)
DGSBJT = 'https://apis.data.go.kr/B551182/MadmDtlInfoService2.8/getDgsbjtInfo2.8'  # 2.7은 폐기(11/30 NO_OPENAPI_SERVICE_ERROR)
REFRESH_DAYS = 30
ASM = 'https://apis.data.go.kr/B551182/hospAsmInfoService1/getHospAsmInfo1'  # 병원평가정보서비스(data.go.kr 15094093)
MAX_CALLS = 8000      # 개발계정 하루 10,000회 안에서
MAX_MINUTES = 50
WORKERS = 8


def items_of(d):
    body = d.get('response', {}).get('body', {}) if isinstance(d, dict) else {}
    it = (body.get('items') or {})
    it = it.get('item', []) if isinstance(it, dict) else it or []
    return ([it] if isinstance(it, dict) else it), int(body.get('totalCount') or 0), 'items' in body


def norm(name):
    return re.sub(r'[\s()\[\]·.,-]', '', str(name or '')).lower()


def digits(t):
    return re.sub(r'\D', '', str(t or ''))


def basis(key):
    rows, page, total = [], 1, None
    while total is None or (page - 1) * 1000 < total:
        qs = urllib.parse.urlencode({'serviceKey': key, 'pageNo': page, 'numOfRows': 1000, '_type': 'json'})
        st, d = http_json(f'{BASIS}?{qs}', timeout=120)
        its, total, ok = items_of(d)
        if st != 200 or not ok:
            return None, f'{st} {str(d)[:200]}'
        rows += its
        page += 1
        if not total:
            break
    return rows, None


def match(hospitals, rows):
    by_tel, by_name, url_of = {}, {}, {}
    for r in rows:
        n = norm(r.get('yadmNm'))
        by_tel[(n, digits(r.get('telno')))] = r['ykiho']
        if str(r.get('hospUrl') or '').startswith('http'):
            url_of[r['ykiho']] = str(r['hospUrl']).strip()
        by_name.setdefault(n, []).append(r)
    out = {}
    for h in hospitals:
        n = norm(h['name'])
        y = by_tel.get((n, digits(h.get('tel')))) if h.get('tel') else None
        if not y and h.get('lat') is not None:
            best = None
            for r in by_name.get(n, []):
                try:
                    lat, lon = float(r['YPos']), float(r['XPos'])
                except (KeyError, TypeError, ValueError):
                    continue
                d = math.hypot(lat - h['lat'], (lon - h['lon']) * math.cos(math.radians(lat))) * 111
                if d < 0.3 and (best is None or d < best[0]):
                    best = (d, r['ykiho'])
            y = best and best[1]
        if y:
            out[h['id']] = y
    return out, {h: url_of[y] for h, y in out.items() if y in url_of}


def asm(key, st, hospitals, today):
    """병원평가 등급 — 전체 목록을 1,000줄씩(평가는 1년에 한두 번 바뀌어 7일마다). st['asm'] = {hpid: {'01': 1, ...}} (1~5등급만)."""
    if st.get('asm_at') and today - datetime.fromisoformat(st['asm_at']).date() < timedelta(days=7):
        return 0
    by_y = {y: h for h, y in st['ykiho'].items()}
    by_n = {}  # ykiho가 서비스마다 다를 때를 대비해 이름이 하나뿐인 곳은 이름으로도
    for h in hospitals:
        by_n.setdefault(norm(h['name']), []).append(h['id'])
    rows, page, total, calls = [], 1, None, 0
    while total is None or (page - 1) * 1000 < total:
        qs = urllib.parse.urlencode({'serviceKey': key, 'pageNo': page, 'numOfRows': 1000, '_type': 'json'})
        code, d = http_json(f'{ASM}?{qs}', timeout=120, tries=3)
        calls += 1
        its, total, ok = items_of(d)
        if code != 200 or not ok:
            log(f'⚠️ 심평원 병원평가정보서비스 호출 실패 — 활용신청(data.go.kr 15094093) 확인: {code} {str(d)[:200]}')
            return calls
        rows += its
        page += 1
        if not total:
            break
    out = {}
    for r in rows:
        g = {k[6:]: int(v) for k, v in r.items() if k.startswith('asmGrd') and re.fullmatch(r'[1-5]', str(v).strip())}
        same = by_n.get(norm(r.get('yadmNm')), [])
        h = by_y.get(r.get('ykiho')) or (same[0] if len(same) == 1 else None)
        if g and h:
            out[h] = g
    st['asm'], st['asm_at'] = out, today.isoformat()
    log(f'병원평가: 심평원 {len(rows):,}곳({calls}회) → 등급 있는 우리 병원 {len(out):,}곳 · 1등급 항목 있는 곳 {sum(1 for g in out.values() if 1 in g.values()):,}')
    return calls


def write_grade(st, hospitals):
    """{"at": 평가 받은 날, "items": {코드: [hpid...]}, "h": {hpid: [이름, 종류, 시군구 코드, 위도, 경도]}} — 1등급만, 큰 병원 먼저."""
    if not st.get('asm'):
        return
    rank = {'상급종합병원': 0, '종합병원': 1, '병원': 2, '요양병원': 3, '정신병원': 4}
    by = {h['id']: h for h in hospitals}
    items = {}
    for hid, g in st['asm'].items():
        if hid not in by:
            continue
        for code, v in g.items():
            if v == 1:
                items.setdefault(code, []).append(hid)
    for code in items:
        items[code].sort(key=lambda i: (rank.get(by[i].get('div'), 9), by[i]['name']))
    used = sorted({i for xs in items.values() for i in xs})
    out = {'at': st['asm_at'], 'items': dict(sorted(items.items())), 'h': {i: [by[i]['name'], by[i].get('div') or '', by[i].get('region') or '', *([round(by[i]['lat'], 5), round(by[i]['lon'], 5)] if by[i].get('lat') is not None else [])] for i in used}}
    GRADE.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    log(f'1등급 목록: 항목 {len(items)}개 · 병원 {len(used):,}곳 → {GRADE.relative_to(ROOT)} ({GRADE.stat().st_size // 1024:,}KB)')


def main():
    key = os.environ.get('DATA_GO_KR_KEY', '').strip()
    if not key or not FULL.exists():
        log('전문의 수: 키나 runtime/hospital/full.json이 없어 건너뜀')
        return
    today = datetime.now(KST).date()
    hospitals = json.loads(FULL.read_text(encoding='utf-8'))['items']
    st = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else {'ykiho': {}, 'ykiho_at': None, 'spec': {}}
    if 'url' not in st or not st.get('ykiho_at') or today - datetime.fromisoformat(st['ykiho_at']).date() >= timedelta(days=REFRESH_DAYS):
        rows, err = basis(key)
        if rows is None:
            log(f'⚠️ 심평원 병원정보서비스(getHospBasisList) 호출 실패 — 활용신청(data.go.kr 15001698)이 필요할 수 있어요: {err}')
            if not st['ykiho']:
                return
        else:
            (st['ykiho'], st['url']), st['ykiho_at'] = match(hospitals, rows), today.isoformat()
            log(f'심평원 기관 {len(rows):,}곳 → 우리 병원 {len(st["ykiho"]):,}/{len(hospitals):,}곳 맞춤 · 홈페이지 {len(st["url"]):,}곳')
    old = (today - timedelta(days=REFRESH_DAYS)).isoformat()
    calls0_asm = asm(key, st, hospitals, today)
    write_grade(st, hospitals)
    todo = sorted((h for h in hospitals if h['id'] in st['ykiho'] and (st['spec'].get(h['id']) or {}).get('at', '') < old),
                  key=lambda h: (h.get('stage', 3), h['id'] in st['spec']))
    t0, calls, fails = time.time(), calls0_asm, 0

    def eqp(h):
        out = {}
        for op, nm, cnt in (('getMedOftInfo2.8', 'oftCdNm', 'oftCnt'), ('getSpclDiagInfo2.8', 'srchCdNm', None)):
            qs = urllib.parse.urlencode({'serviceKey': key, 'ykiho': st['ykiho'][h['id']], 'numOfRows': 100, '_type': 'json'})
            code, d = http_json(f'{DTL}/{op}?{qs}', timeout=30, tries=2)
            its, _, ok = items_of(d)
            if code != 200 or not ok:
                return h, None
            out[op] = {re.sub(r'\s+', ' ', str(it.get(nm) or '')).strip(): int(it.get(cnt) or 1) if cnt else 1 for it in its if it.get(nm)}
        return h, {'at': today.isoformat(), 'o': out['getMedOftInfo2.8'], 'sp': sorted(out['getSpclDiagInfo2.8'])}

    st.setdefault('eqp', {})
    etodo = [h for h in hospitals if h.get('div') in BIG and h['id'] in st['ykiho'] and (st['eqp'].get(h['id']) or {}).get('at', '') < old][:MAX_CALLS // 2 // 2]
    with ThreadPoolExecutor(WORKERS) as ex:
        for h, v in ex.map(eqp, etodo):
            calls += 2
            if v is None:
                fails += 2
            else:
                st['eqp'][h['id']] = v
    log(f'의료장비·특수진료: 병원급 {len(etodo):,}곳 호출(실패 {fails // 2:,}) · 받은 곳 누적 {len(st["eqp"]):,}')

    def one(h):
        qs = urllib.parse.urlencode({'serviceKey': key, 'ykiho': st['ykiho'][h['id']], 'numOfRows': 100, '_type': 'json'})
        return h, *http_json(f'{DGSBJT}?{qs}', timeout=30, tries=2)

    total = len(todo)
    todo = todo[:MAX_CALLS - calls]
    calls0, fails0 = calls, fails
    with ThreadPoolExecutor(WORKERS) as ex:  # 한 건 약 1.7초라 하나씩이면 하루 1,700곳뿐
        for i in range(0, len(todo), 200):
            if time.time() - t0 > MAX_MINUTES * 60:
                break
            for h, code, d in ex.map(one, todo[i:i + 200]):
                calls += 1
                its, _, ok = items_of(d)
                if code != 200 or not ok:
                    fails += 1
                    continue
                s = {}
                for it in its:
                    try:
                        c = int(it.get('dgsbjtPrSdrCnt') or 0)
                    except (TypeError, ValueError):
                        c = 0
                    name = str(it.get('dgsbjtCdNm') or '').strip()
                    if c > 0 and name:
                        s[name] = c
                st['spec'][h['id']] = {'at': today.isoformat(), 's': s}
            if calls - calls0 == fails - fails0:
                log(f'⚠️ 심평원 의료기관별상세정보서비스(getDgsbjtInfo2.8) 호출 실패 — 활용신청(data.go.kr 15001699)이 필요할 수 있어요: {code} {str(d)[:200]}')
                break
            OUT.write_text(json.dumps(st, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    OUT.write_text(json.dumps(st, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    have = sum(1 for v in st['spec'].values() if v['s'])
    log(f'전문의 수: 오늘 {calls:,}회 호출(실패 {fails:,}) · 받은 병원 {len(st["spec"]):,}곳(전문의 있는 곳 {have:,}) · 남은 {max(0, total - (calls - calls0)):,}곳')


if __name__ == '__main__':
    main()
