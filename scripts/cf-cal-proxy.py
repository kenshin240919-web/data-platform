"""GitHub Pages 사이트(cal 척척계산·life 생활정보가이드) Cloudflare 프록시 상태 보기·켜기·끄기 — 고른 사이트(SITE)의 CNAME 레코드 하나만 건드린다.

ACTION: status(읽기만) | on | off(되돌리기). 다른 레코드·영역 설정은 바꾸지 않는다.
"""
import json, os, sys, urllib.error, urllib.request
from datetime import datetime, timedelta, timezone

API = 'https://api.cloudflare.com/client/v4'
SITE = os.environ.get('SITE') or 'cal'
HOST, TARGET = f'{SITE}.guidejung.com', 'kenshin240919-web.github.io'
ACTION = os.environ.get('ACTION') or 'status'


def call(path, method='GET', body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': f'Bearer {os.environ["CLOUDFLARE_API_TOKEN"]}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return json.loads(e.read() or b'{}') | {'http': e.code}


def need(r, what):
    if not r.get('success'):
        sys.exit(f'{what} 실패: HTTP {r.get("http")} {r.get("errors")}')
    return r['result']


def main():
    assert ACTION in ('status', 'on', 'off') and SITE in ('cal', 'life')
    z = need(call('/zones?name=guidejung.com'), '영역')[0]['id']
    recs = need(call(f'/zones/{z}/dns_records?name={HOST}'), 'DNS 레코드')
    for r in recs:
        print('레코드', r['type'], r['name'], '→', r['content'], '프록시', r['proxied'], 'ttl', r['ttl'])
    if ACTION == 'status':
        for k in ('ssl', 'always_use_https', 'automatic_https_rewrites', 'security_level', 'browser_check', 'min_tls_version'):
            r = call(f'/zones/{z}/settings/{k}')
            print(k, r['result']['value'] if r.get('success') else f'읽기 불가 HTTP {r.get("http")}')
        for p in ('bot_management', 'rulesets'):
            r = call(f'/zones/{z}/{p}')
            if not r.get('success'):
                print(p, f'읽기 불가 HTTP {r.get("http")}')
            elif p == 'rulesets':
                print(p, [(x['kind'], x['phase'], x['name']) for x in r['result']])
            else:
                print(p, {k: v for k, v in r['result'].items() if isinstance(v, (bool, str))})
        for x in need(call(f'/zones/{z}/dns_records?per_page=100'), '목록'):
            if x['type'] in ('A', 'AAAA', 'CNAME') and not x['proxied']:
                print('프록시 꺼진 레코드:', x['type'], x['name'])
            elif x['type'] in ('A', 'AAAA', 'CNAME') and 'github.io' in x['content']:
                print('프록시 켜진 GitHub Pages:', x['name'])
        return
    # 예상과 다른 레코드면 멈춘다
    if len(recs) != 1 or recs[0]['type'] != 'CNAME' or recs[0]['content'] != TARGET:
        sys.exit(f'{SITE} 레코드가 예상과 다릅니다 — 아무것도 바꾸지 않음')
    r = need(call(f'/zones/{z}/dns_records/{recs[0]["id"]}', 'PATCH', {'proxied': ACTION == 'on'}), '변경')
    print(datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%d %H:%M KST'), HOST, '프록시 →', r['proxied'])


main()
