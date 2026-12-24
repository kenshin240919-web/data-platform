#!/usr/bin/env python3
"""auto.guidejung.com Worker의 코드(ads-guard.js)만 새 판으로 올린다 — 글 파일(정적 자산)은 지금 올라간 것을 그대로 쓴다(keep_assets).

auto는 다른 PC가 매일 새벽 올려서 이 PC·저장소에는 최신 글 파일이 없다. wrangler deploy로 올리면 새 글이 사라지므로 이 방법만 쓴다.
ACTION: status(읽기만) · upload(판만 만듦, 방문자에게 안 보임) · deploy(upload 뒤 100% 적용) · rollback(VERSION으로 되돌리기)
"""
import json
import os
import pathlib
import sys
import urllib.error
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
elif ACTION == 'rollback':
    activate(os.environ['VERSION'])
