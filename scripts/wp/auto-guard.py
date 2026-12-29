#!/usr/bin/env python3
"""auto.guidejung.com Worker의 코드(ads-guard.js)만 새 판으로 올린다 — 글 파일(정적 자산)은 지금 올라간 것을 그대로 쓴다(keep_assets).

auto는 다른 PC가 매일 새벽 올려서 이 PC·저장소에는 최신 글 파일이 없다. wrangler deploy로 올리면 새 글이 사라지므로 이 방법만 쓴다.
ACTION: status(읽기만) · upload(판만 만듦, 방문자에게 안 보임) · deploy(upload 뒤 100% 적용) · activate·rollback(VERSION 판을 100% 적용 — 방금 올린 판만. 오래된 판은 그때의 글 파일로 돌아가 새 글이 사라짐)
status에 VERSION을 주면 지금 판과 비교. 끝에 늘 최근 20분 상태 코드를 보여 준다
"""
import datetime
import json
import os
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

A = f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CLOUDFLARE_ACCOUNT_ID']}/workers"
S = A + '/scripts/auto-guidejung'
AUTH = {'Authorization': 'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN']}
ACTION = os.environ.get('ACTION', 'status')


def call(url, method='GET', data=None, ctype='application/json'):
    req = urllib.request.Request(url, data=data, method=method, headers={**AUTH, 'Content-Type': ctype})
    try:
        r = json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        sys.exit(f'{method} {url.split("/workers")[-1]} HTTP {e.code} {e.read()[:600].decode("utf-8", "replace")}')
    return r['result']


def live():
    d = call(S + '/deployments')['deployments'][0]
    return d['created_on'], [(v['version_id'], v['percentage']) for v in d['versions']]


def activate(vid):
    call(S + '/deployments', 'POST', json.dumps({'strategy': 'percentage', 'versions': [{'version_id': vid, 'percentage': 100}]}).encode())
    print('적용', live())


def compare(a, b):
    """두 판의 정보에서 다른 곳만 — 글 파일(assets) 쪽이 달라졌는지 보려고"""
    def flat(x, k=''):
        if isinstance(x, dict):
            return {kk: vv for i, v in x.items() for kk, vv in flat(v, f'{k}.{i}').items()}
        return {k: x}
    x, y = (flat(call(f'{S}/versions/{v}').get('resources', {})) for v in (a, b))
    print('판 비교 칸', len(x), len(y))
    for k in sorted(set(x) | set(y)):
        print('  ', '같음' if x.get(k) == y.get(k) else '다름', k, str(x.get(k))[:160], '' if x.get(k) == y.get(k) else '→ ' + str(y.get(k))[:160])


def traffic(minutes=20):
    """실제 사이트를 열지 않고 확인: auto HTML 요청의 상태 코드를 분 단위로(Cloudflare 기록)"""
    now = datetime.datetime.now(datetime.timezone.utc)
    z = call('https://api.cloudflare.com/client/v4/zones?name=guidejung.com')[0]['id']
    q = """query($z:String!,$a:Time!,$b:Time!){viewer{zones(filter:{zoneTag:$z}){httpRequestsAdaptiveGroups(limit:2000,orderBy:[datetimeMinute_ASC],
      filter:{datetime_geq:$a,datetime_lt:$b,clientRequestHTTPHost:"auto.guidejung.com",requestSource:"eyeball"}){count dimensions{datetimeMinute edgeResponseStatus edgeResponseContentTypeName clientRequestPath}}}}}"""
    f = lambda t: t.strftime('%Y-%m-%dT%H:%M:%SZ')  # noqa: E731
    req = urllib.request.Request('https://api.cloudflare.com/client/v4/graphql', headers={**AUTH, 'Content-Type': 'application/json'}, data=json.dumps(
        {'query': q, 'variables': {'z': z, 'a': f(now - datetime.timedelta(minutes=minutes)), 'b': f(now)}}).encode())
    r = json.load(urllib.request.urlopen(req, timeout=60))
    if r.get('errors'):
        return print('기록 읽기 오류', r['errors'])
    m, miss = {}, {}
    for g in r['data']['viewer']['zones'][0]['httpRequestsAdaptiveGroups']:
        d = g['dimensions']
        k = f"{d['edgeResponseContentTypeName']} {d['edgeResponseStatus']}"
        t = m.setdefault(d['datetimeMinute'][11:16], {})
        t[k] = t.get(k, 0) + g['count']
        if d['edgeResponseStatus'] >= 404:
            miss[(d['datetimeMinute'][11:16], d['edgeResponseStatus'], urllib.parse.unquote(d['clientRequestPath'])[:80])] = g['count']
    for t in sorted(m):
        print('  UTC', t, m[t])
    for k, n in sorted(miss.items())[-40:]:
        print('  UTC', *k, n)


def upload(settings):
    keep = {k: settings[k] for k in ('compatibility_date', 'compatibility_flags', 'observability', 'usage_model') if settings.get(k)}
    # keep_assets: 앞 판의 글 파일을 그대로 씀. 바인딩·run_worker_first는 auto.wrangler.jsonc와 같은 값
    meta = {**keep, 'main_module': 'ads-guard.js', 'keep_assets': True, 'bindings': [{'type': 'assets', 'name': 'ASSETS'}],
            'assets': {'config': {'run_worker_first': ['/*', '!/wp-content/*', '!/wp-includes/*']}},
            'annotations': {'workers/message': 'ads-guard.js만 교체(글 파일 유지)'}}
    code = pathlib.Path(__file__).with_name('ads-guard.js').read_bytes()
    b = uuid.uuid4().hex
    body = (f'--{b}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n{json.dumps(meta)}\r\n'
            f'--{b}\r\nContent-Disposition: form-data; name="ads-guard.js"; filename="ads-guard.js"\r\nContent-Type: application/javascript+module\r\n\r\n').encode() + code + f'\r\n--{b}--\r\n'.encode()
    v = call(S + '/versions', 'POST', body, f'multipart/form-data; boundary={b}')
    print('새 판', v['id'], '미리보기', (v.get('metadata') or {}).get('has_preview'), json.dumps(v.get('resources', {}).get('bindings')))
    return v['id']


print('지금', live())
st = call(S + '/settings')
print('설정', json.dumps({k: v for k, v in st.items() if k in ('compatibility_date', 'compatibility_flags', 'bindings', 'observability', 'usage_model', 'placement')}, ensure_ascii=False))
print('workers.dev', json.dumps(call(S + '/subdomain')))
if ACTION in ('upload', 'deploy'):
    vid = upload(st)
    if ACTION == 'deploy':
        activate(vid)
elif ACTION in ('rollback', 'activate'):
    activate(os.environ['VERSION'])
elif os.environ.get('VERSION'):
    compare(live()[1][0][0], os.environ['VERSION'])
traffic()
