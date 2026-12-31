"""guidejung.com 영역 봇 차단 규칙 — 상태 보기·켜기·끄기(되돌리기). 12/2 애드센스 무효 트래픽 제한 대응.

ACTION: status(읽기만) | on | off. 토큰에 'Zone WAF 편집'이 있어야 on/off 가능. 이름이 'gj-'로 시작하는 우리 규칙만 만들고 지운다(다른 규칙은 그대로).
무료 요금제: 사용자 지정 규칙 5개 중 gj 4개(D를 켜면 5개 = 한도), 속도 제한 1개. 자리가 모자라면 B·D(둘 다 사람 확인)를 한 줄로 합칠 수 있음. 근거 ASN은 reports/cf/bots-2026-12-02-17일.md.
"""
import json, os, sys, urllib.error, urllib.request

API = 'https://api.cloudflare.com/client/v4'
ACTION = os.environ.get('ACTION') or 'status'
PATH = 'http.request.uri.path'

# 규칙 A(차단): 11/15~12/2 기록에서 봇으로 확인 — 사람 방문 흔적 없음
A = {132203: '텐센트 클라우드(여행 봇)', 45090: '텐센트 클라우드', 45102: '알리바바 클라우드', 37963: '알리바바 클라우드',
     62874: 'Web2Objects', 55286: 'B2 Net', 18779: 'EGIHosting', 57043: 'Hostkey', 40676: 'Psychz', 48090: 'DMZHOST',
     208137: 'FPS12 Feo Prest', 212384: 'Simoresta', 45370: 'BROADBANDIDC(한국 IDC, 옛 크롬 111로 guidejung.com 긁기 — 12/3, 우리가 쓰는 서비스 없음 확인)',
     213541: 'WS Telecom(Windows 크롬 157·158로 사람 확인을 통과해 guidejung.com·auto 긁기 — 12/4)',
     207990: 'HostRoyale(사람 확인을 통과해 auto·guidejung.com 화면 파일까지 — 12/5, gj-B에서 옮김)', 203020: 'HostRoyale(12/5, gj-B에서 옮김)',
     209372: 'WS Telecom(213541과 같은 회사, Windows 크롬 158로 사람 확인을 통과해 guidejung.com·gov 긁기 — 12/6)',
    214483: 'FiberPower(미국, 요청마다 다른 IP로 학원·서류·동물병원 긁기, 사람 확인 뒤 HTML 200 — 12/8)',
    402604: 'Queensvale(사람 확인을 통과해 HTML 200 하루 약 41 — 12/8)'}
# 규칙 B(사람 확인): 서버 임대 업체. VPN 쓰는 사람이 섞일 수 있어 막지 않고 확인만.
# 한국 통신사·국내 IDC·카카오·네이버·구글(15169)·Cloudflare(13335, WARP·아이클라우드 비공개 릴레이)는 넣지 않는다.
B = [16509, 14618, 396982, 8075, 24940, 213230, 16276, 14061, 20473, 63949, 31898, 212238, 60068, 218785, 197170, 9009,
     30058, 46635, 396356, 29802, 50300, 59642, 197769, 398324, 9930, 3257, 51167, 12876, 60781, 28753, 30633, 7203, 36352, 8100, 53667,
     26496, 135377, 136907, 55990, 202425, 49505, 211252, 54290, 62240, 21859, 35916]
# 누구에게나 열어 둘 것
OPEN = (f'{PATH} in {{"/ads.txt" "/app-ads.txt" "/robots.txt" "/llms.txt" "/llms-full.txt" "/rss.xml" "/feed" "/feed/" "/399bbd96ca585339cc43eb479173e907.txt"}} '
        f'or starts_with({PATH}, "/sitemap") or starts_with({PATH}, "/wp-sitemap") or starts_with({PATH}, "/.well-known/")')
# Cloudflare '확인된 로봇'에 없는 다음(카카오 7625·38099)과 네이버(23576)는 통신사 번호로 뺀다(UA 사칭 불가)
KR = [7625, 38099, 23576]
# 한국 밖에서만 막는 위장 UA(그대로 일치) — 12/8 아이폰 Safari 26.6.3: 24시간 한국 밖 4,981요청·1,652 IP·490개 통신사, 한국 안 0건, 화면 파일 0(HTML·favicon만), gj-D 확인을 자동으로 풂
BAD_UA = ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.3 Mobile/15E148 Safari/604.1',
          # 12/24 리눅스 파이어폭스 151: 96시간 한국 밖 712요청·5 IP(모두 PCCW AS3491 싱가포르, benefit만, 15분에 601쪽), 한국 안 0건, 화면 파일 0, gj-D 확인을 풂
          'Mozilla/5.0 (X11; Linux x86_64; rv:151.0) Gecko/20100101 Firefox/151.0',
          # 12/24 리눅스 크롬 152(사용자 승인): 72시간 한국 밖 790요청·213 IP, 한국 안 0건 — 12/23 04:15 아마존 AS14618 IP 1개가 gj-B 확인을 풀고 guidejung.com 31쪽(590요청), 나머지는 원래 403
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36']
# 한국 밖 + trip·near에서만 막는 위장 UA(12/29 사용자 요청, 9차) — 가정 회선 수백 곳을 돌며 gj-D 확인을 자동으로 풂. 다른 사이트·국내·확인된 로봇(gj-S)은 그대로
FAKE_HOSTS = ['trip.guidejung.com', 'near.guidejung.com']
FAKE_UA = [f'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36' for v in range(145, 155)]
# 한국 밖 + 아래 7곳에서만 막는 맥 크롬 159(12/31 사용자 요청, 10차) — 9차로 막은 봇이 이름만 바꾼 것으로 추정, 가정 회선에 흩어져 gj-D 확인을 풂.
# 진짜 최신 맥 크롬과 이름이 같으므로 이 7곳의 해외 맥 크롬 159 방문자도 막힌다. 휴식(rest)은 해외 실제 방문이 있어 뺌. 진짜 크롬이 160으로 넘어가면 지워도 됨
MAC_HOSTS = [f'{h}.guidejung.com' for h in ('trip', 'hospital', 'service', 'job', 'parking', 'pharmacy', 'school')]
MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'
# 나라와 상관없이 막는 자동 브라우저(12/13 사용자 승인) — 12/10~12 국내 SKB에서 Windows·Mac HeadlessChrome/158, Pixel 7 Chrome/142로 여행·auto·병원 시험.
# 네이버(23576)의 HeadlessChrome/156은 앞의 gj-S에서 먼저 통과한다.
AUTO = ('http.user_agent contains "HeadlessChrome" or http.user_agent eq "Mozilla/5.0 (Linux; Android 13; Pixel 7) '
        'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36"')
# Bing 공식 bingbot IP(https://www.bing.com/toolbox/bingbot.json, 12/6 받음 29개) — Cloudflare가 확인된 로봇으로 못 알아본 진짜 bingbot이 gj-B에 걸려서(12/5 2건)
BINGBOT = ('157.55.39.0/24 207.46.13.0/24 40.77.167.0/24 13.66.139.0/24 13.66.144.0/24 52.167.144.0/24 13.67.10.16/28 13.69.66.240/28 '
           '13.71.172.224/28 139.217.52.0/28 52.130.224.112/28 191.233.204.224/28 20.36.108.32/28 20.43.120.16/28 40.79.131.208/28 '
           '40.79.186.176/28 52.231.148.0/28 20.79.107.240/28 51.105.67.0/28 20.125.163.80/28 40.77.188.0/22 65.55.210.0/24 199.30.24.0/23 '
           '40.77.202.0/24 40.77.139.0/25 20.74.197.0/28 20.15.133.160/27 40.77.177.0/24 40.77.178.0/23')
# 확인된 로봇 목록에 없는 AI 검색·우리 수집기 이름(B·C에서만 뺌, A 대역의 사칭은 그대로 차단)
NAMES = ['perplexity', 'chatgpt-user', 'oai-searchbot', 'gptbot', 'claude', 'azureai-searchbot', 'guidejung']

# 병원 반복 방문 사람 확인(12/16 사용자 승인): 병원 Worker가 한 IP의 10분 20쪽 넘는 방문을 ?gj_chk=1로 보내면 gj-B가 사람 확인
# (apps/hospital/worker/index.ts pageBurst — 무료 요금제 속도 제한은 1개·10초·사이트 조건 불가라 Worker에서 셈). 확인된 로봇·네이버·카카오는 gj-S가 먼저 통과.
CHK = 'http.host eq "hospital.guidejung.com" and http.request.uri.query contains "gj_chk=1"'

# 규칙 D(한국 밖 HTML 사람 확인): 12/3 사용자 승인으로 켬. 구글(15169)은 애드센스 심사 직원(mokka.corp.google.com)·플레이 점검이 와서 뺀다.
ENABLE_D = True


def quoted(xs):
    return '{' + ' '.join(f'"{x}"' for x in xs) + '}'


def asns(xs):
    return 'ip.src.asnum in {' + ' '.join(str(x) for x in xs) + '}'


RULES = [
    {'ref': 'gj_skip', 'description': 'gj-S 확인된 로봇·다음·네이버·bingbot IP·공개 파일 통과', 'action': 'skip',
     'action_parameters': {'ruleset': 'current', 'phases': ['http_ratelimit']}, 'expression': f'cf.client.bot or {asns(KR)} or ip.src in {{{BINGBOT}}} or {OPEN}'},
    {'ref': 'gj_a', 'description': 'gj-A 봇 대역·위장 UA 차단', 'action': 'block',
     'expression': f'{asns(A)} or (ip.src.country ne "KR" and ip.src.asnum ne 15169 and (http.user_agent in {quoted(BAD_UA)} '
                   f'or (http.host in {quoted(FAKE_HOSTS)} and http.user_agent in {quoted(FAKE_UA)}) '
                   f'or (http.host in {quoted(MAC_HOSTS)} and http.user_agent eq "{MAC_UA}"))) or {AUTO}'},
    {'ref': 'gj_skip2', 'description': 'gj-S2 AI 검색·우리 수집기 이름 통과', 'action': 'skip',
     'action_parameters': {'ruleset': 'current', 'phases': ['http_ratelimit']},
     'expression': ' or '.join(f'lower(http.user_agent) contains "{n}"' for n in NAMES)},
    {'ref': 'gj_b', 'description': 'gj-B 서버 임대 업체·병원 반복 방문 사람 확인', 'action': 'managed_challenge',
     'expression': f'({asns(B)} and not starts_with({PATH}, "/api/") and not starts_with({PATH}, "/admin/")) or ({CHK})'},
] + ([{'ref': 'gj_d', 'description': 'gj-D 한국 밖 HTML 사람 확인', 'action': 'managed_challenge',
        'expression': f'ip.src.country ne "KR" and ip.src.asnum ne 15169 and not {PATH} contains "." and not starts_with({PATH}, "/api/") '
                      f'and not starts_with({PATH}, "/admin/") and not starts_with({PATH}, "/_next/") and not starts_with({PATH}, "/cdn-cgi/")'}] if ENABLE_D else [])
RATE = {'ref': 'gj_c', 'description': 'gj-C 10초에 100쪽 넘게 여는 IP 제한', 'action': 'block',
        'expression': f'(not cf.client.bot and not {PATH} contains "." and not starts_with({PATH}, "/_next/") and not starts_with({PATH}, "/api/"))',
        'ratelimit': {'characteristics': ['cf.colo.id', 'ip.src'], 'period': 10, 'requests_per_period': 100, 'mitigation_timeout': 10}}
# 응답 규칙 gj-cc(12/5): HTML 응답에 방문자 나라 쿠키 gj_cc를 넣음 → 광고 로더가 KR·XX(모름)가 아니면 광고를 부르지 않음
# (packages/ui/src/adsense-script.tsx·cal·life·move/ads-guard.js). 사람 확인을 통과한 해외 봇은 규칙으로 못 막아 광고 쪽에서 끊음.
# 확인된 로봇·구글(15169)에는 쿠키를 넣지 않음(= 전과 같음). 사용자 지정 규칙 5개 한도와 무관한 별도 단계.
COOKIE = {'ref': 'gj_cc', 'description': 'gj-cc 방문자 나라 쿠키(한국 밖 광고 끄기)', 'action': 'rewrite',
          'expression': f'not cf.client.bot and ip.src.asnum ne 15169 and (not {PATH} contains "." or ends_with({PATH}, ".html"))',
          'action_parameters': {'headers': {'set-cookie': {'operation': 'add',
              'expression': 'concat("gj_cc=", ip.src.country, "; Path=/; Secure; SameSite=Lax")'}}}}
PHASES = {'http_request_firewall_custom': RULES, 'http_ratelimit': [RATE], 'http_response_headers_transform': [COOKIE]}


def call(path, method='GET', body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Authorization': f'Bearer {os.environ["CLOUDFLARE_API_TOKEN"]}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return json.loads(e.read() or b'{}') | {'http': e.code}


def main():
    assert ACTION in ('status', 'on', 'off')
    for r in RULES + [RATE, COOKIE]:
        assert len(r['expression']) <= 4096 and r['description'].startswith('gj-')
    z = call('/zones?name=guidejung.com')['result'][0]['id']
    fail = False
    for phase, ours in PHASES.items():
        url = f'/zones/{z}/rulesets/phases/{phase}/entrypoint'
        cur = call(url)
        if cur.get('http') == 404:
            old = []
        elif cur.get('success'):
            old = cur['result'].get('rules', [])
        else:
            print(f'{phase}: 읽기 실패 HTTP {cur.get("http")} {cur.get("errors")} — 토큰에 Zone WAF 권한이 필요')
            fail = True
            continue
        print(f'{phase}: 지금 규칙 {len(old)}개', [(x.get('description'), x['action'], x.get('enabled')) for x in old])
        if ACTION == 'status':
            continue
        keep = [{k: v for k, v in x.items() if k not in ('version', 'last_updated')} for x in old if not (x.get('description') or '').startswith('gj-')]
        new = (ours if ACTION == 'on' else []) + keep
        r = call(url, 'PUT', {'rules': new})
        if not r.get('success'):
            print(f'{phase}: 저장 실패 {r.get("errors")}')
            fail = True
            continue
        print(f'{phase}: 저장 {r["result"].get("last_updated")}', [(x.get('description'), x['action']) for x in r['result'].get('rules', [])])
    if fail:
        sys.exit(1)


if __name__ == '__main__':
    main()
