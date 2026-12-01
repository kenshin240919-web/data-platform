"""One-off: 심평원 의료장비·인증·평가 API 응답 칸 확인 (서울대학교병원 1곳). 결과는 공개 병원 정보만 출력.
Usage: DATA_GO_KR_KEY=... python scripts/hira-sample.py
"""
import json, os, urllib.parse, urllib.request

KEY = os.environ['DATA_GO_KR_KEY'].strip()
B = 'https://apis.data.go.kr/B551182'


def get(path, **q):
    url = f'{B}/{path}?' + urllib.parse.urlencode({'serviceKey': KEY, '_type': 'json', 'numOfRows': 50, **q})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60) as r:
            t = r.read().decode('utf-8', 'replace')
    except Exception as e:
        return f'ERR {e}'
    try:
        b = json.loads(t)['response']['body']
        it = (b.get('items') or {})
        it = it.get('item', []) if isinstance(it, dict) else it
        return {'total': b.get('totalCount'), 'items': it if isinstance(it, list) else [it]}
    except Exception:
        return t[:400]


basis = get('hospInfoServicev2/getHospBasisList', yadmNm='서울대학교병원')
y = basis['items'][0]['ykiho'] if isinstance(basis, dict) and basis['items'] else None
print('ykiho 찾음:', bool(y))
for op in ['getEqpInfo2.8', 'getMedOftInfo2.8', 'getSpclDiagInfo2.8', 'getDtlInfo2.8', 'getSpcSbjtSdrInfo2.8']:
    r = get(f'MadmDtlInfoService2.8/{op}', ykiho=y)
    print(f'\n== {op}:', json.dumps(r, ensure_ascii=False)[:1200])
for op in ['hospAsmInfoService1/getHospAsmInfo1']:
    r = get(op, ykiho=y)
    print(f'\n== {op}:', json.dumps(r, ensure_ascii=False)[:2500])
