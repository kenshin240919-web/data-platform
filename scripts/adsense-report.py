"""애드센스 보고서(AdSense Management API v2, 읽기 전용).

Secrets: ADSENSE_CLIENT_ID · ADSENSE_CLIENT_SECRET · ADSENSE_REFRESH_TOKEN(사용자 OAuth — 애드센스 API는 서비스 계정을 받지 않음).
  --check      연결 시험: 계정·도메인 이름·행 수만 출력.
  --out DIR    지난 7일(어제까지)·그 전 7일 보고서를 DIR/주간-YYYY-MM-DD.md 로 쓴다.
  --days N     기간을 N일로(기본 7). 7이 아니면 DIR/{N}일-YYYY-MM-DD.md.
  --block      요일 묶음(월·화 / 수·목 / 금·토·일 중 어제가 끝인 묶음)을 지난주 같은 요일과 비교 → DIR/묶음-YYYY-MM-DD.md.
수익·클릭률 같은 숫자는 로그에 출력하지 않는다(공개 저장소의 Actions 로그는 누구나 봄). 보고서는 비공개 저장소
ads 에만 올린다(adsense-weekly.yml) — 애드센스 약관의 기밀 정보에 클릭률 등 실적 통계가 들어간다고 알려져 있어 보수적으로.
"""
import datetime as dt
import os
import pathlib
import sys

import requests

API = 'https://adsense.googleapis.com/v2'
KST = dt.timezone(dt.timedelta(hours=9))
# 11/19: 광고 요청·채워진 비율(AD_REQUESTS·AD_REQUESTS_COVERAGE) — '광고가 안 나온 것'과 '단가가 낮은 것'을 가르려고
METRICS = ['ESTIMATED_EARNINGS', 'PAGE_VIEWS', 'PAGE_VIEWS_RPM', 'IMPRESSIONS', 'CLICKS', 'IMPRESSIONS_CTR', 'AD_REQUESTS', 'AD_REQUESTS_COVERAGE']
# guidejung.com 쪽(워드프레스 등)은 읽기만 하고 '그 밖'으로 묶어 보여 준다.
OURS = ('trip', 'weather', 'traffic', 'charge', 'academy', 'school', 'pharmacy', 'hospital', 'oil', 'parking',
        'service', 'near', 'rest', 'pet', 'minwon', 'market', 'benefit', 'job', 'cvs', 'movie', 'stock')


def token():
    env = {k: os.environ.get(k, '').strip() for k in ('ADSENSE_CLIENT_ID', 'ADSENSE_CLIENT_SECRET', 'ADSENSE_REFRESH_TOKEN')}
    miss = [k for k, v in env.items() if not v]
    if miss:
        sys.exit('비어 있는 Secret: ' + ', '.join(miss))
    r = requests.post('https://oauth2.googleapis.com/token', data={
        'client_id': env['ADSENSE_CLIENT_ID'], 'client_secret': env['ADSENSE_CLIENT_SECRET'],
        'refresh_token': env['ADSENSE_REFRESH_TOKEN'], 'grant_type': 'refresh_token'}, timeout=30)
    if r.status_code != 200:
        # 오류 본문에는 토큰이 없다(error·error_description만).
        sys.exit(f'토큰 갱신 실패 {r.status_code}: {r.json().get("error")} — {r.json().get("error_description", "")}')
    return r.json()['access_token']


S = requests.Session()


def get(path, params=None):
    r = S.get(f'{API}/{path}', params=params, timeout=60)
    if r.status_code != 200:
        sys.exit(f'{path} 오류 {r.status_code}: {r.text[:300]}')
    return r.json()


CUR = {'code': None}


def soft(path):
    """실패해도 멈추지 않는 GET(정책 문제·알림은 없어도 보고서는 씀)."""
    try:
        r = S.get(f'{API}/{path}', timeout=60)
        return r.json() if r.status_code == 200 else {'_error': r.status_code}
    except requests.RequestException as e:
        return {'_error': str(e)[:80]}


def restriction(acc):
    """12/1: 무효 트래픽 광고 게재 제한(11/30~) 상태 — 정책 문제(policyIssues)와 계정 알림(alerts)에서 제한·무효 트래픽 관련만.
    돌려줌: (제한 중인지 True/False/None(모름), 줄 목록)."""
    issues, alerts = soft(f'{acc}/policyIssues'), soft(f'{acc}/alerts')
    lines, hit = [], False
    for i in issues.get('policyIssues', []):
        act = i.get('action', '')
        hit |= act in ('AD_SERVING_RESTRICTED', 'AD_SERVING_DISABLED')
        lines.append(f'정책 문제: {act} · {", ".join(i.get("topics", [])) or i.get("entityType", "")} · 처음 {i.get("firstDetectedDate", {})}')
    for a in alerts.get('alerts', []):
        msg = a.get('message', '')
        if any(w in msg.lower() for w in ('invalid', '무효', 'limit', '제한', 'restrict')):
            hit = True
            lines.append(f'알림({a.get("severity", "")}): {msg[:160]}')
    known = '_error' not in issues or '_error' not in alerts
    if not known:
        lines.append(f'정책 문제·알림을 읽지 못함 ({issues.get("_error")}, {alerts.get("_error")})')
    return (hit if known else None), lines


def report(acc, start, end, dims, metrics=METRICS):
    p = [('dateRange', 'CUSTOM'),
         ('startDate.year', start.year), ('startDate.month', start.month), ('startDate.day', start.day),
         ('endDate.year', end.year), ('endDate.month', end.month), ('endDate.day', end.day)]
    p += [('dimensions', d) for d in dims] + [('metrics', m) for m in metrics]
    d = get(f'{acc}/reports:generate', p)
    heads = d.get('headers', [])
    for h in heads:
        if h.get('currencyCode'):
            CUR['code'] = h['currencyCode']
    names = [h['name'] for h in heads]

    def conv(n, v):
        if n in dims:
            return v or ''
        try:
            return float(v)
        except (TypeError, ValueError):
            return 0.0
    rows = [{n: conv(n, c.get('value')) for n, c in zip(names, r['cells'])} for r in d.get('rows', [])]
    tot = {n: conv(n, c.get('value')) for n, c in zip(names, (d.get('totals') or {}).get('cells', []))} if d.get('totals') else {}
    return rows, tot


def money(v):
    if CUR['code'] in (None, 'KRW', 'JPY'):
        return f'{round(v):,}원' if CUR['code'] in (None, 'KRW') else f'¥{round(v):,}'
    return f'{v:,.2f} {CUR["code"]}'


def pct(v):
    return f'{v * 100:.2f}%'


def delta(a, b):
    if not b:
        return '새로' if a else '—'
    d = (a - b) / b * 100
    return f'{"+" if d >= 0 else ""}{d:.0f}%'


def site(dom):
    sub = dom.split('.')[0] if dom.endswith('.guidejung.com') else ''
    return sub if sub in OURS else ''


def table(heads, rows):
    out = ['| ' + ' | '.join(heads) + ' |', '|' + '---|' * len(heads)]
    out += ['| ' + ' | '.join(str(c) for c in r) + ' |' for r in rows]
    return '\n'.join(out)


BASE = (dt.date(2026, 11, 9), dt.date(2026, 11, 29))  # 게재 제한(11/30) 전 3주 — 회복 비교 기준
BLOCK = [0, 0, 2, 2, 4, 4, 4]  # 요일(월=0)마다 그 묶음의 첫 요일: 월·화 / 수·목 / 금·토·일


def countries(acc, start, end):
    """12/7: 나라별 — 12/5 21:52 KST부터 한국 밖 방문엔 광고 코드를 안 부름(gj_cc). 한국 밖 광고 요청이 0에 가까워졌는지 본다."""
    M = ['AD_REQUESTS', 'IMPRESSIONS', 'CLICKS']
    rows, _ = report(acc, start, end, ['DATE', 'COUNTRY_CODE'], M)
    dates = sorted({r['DATE'] for r in rows})
    kr, ex, by = {}, {}, {}
    for r in rows:
        tgt = kr if r['COUNTRY_CODE'] == 'KR' else ex
        a = tgt.setdefault(r['DATE'], dict.fromkeys(M, 0.0))
        for m in M:
            a[m] += r[m]
        if r['COUNTRY_CODE'] != 'KR':
            c = by.setdefault(r['COUNTRY_CODE'] or '(모름)', {'d': {}, **dict.fromkeys(M, 0.0)})
            c['d'][r['DATE']] = c['d'].get(r['DATE'], 0) + r['AD_REQUESTS']
            for m in M:
                c[m] += r[m]
    z = dict.fromkeys(M, 0.0)
    n0 = lambda v: f'{round(v):,}'  # noqa: E731
    L = ['## 나라별 (한국 / 한국 밖)', '',
         '12/5 21:52 KST부터 한국 밖 방문에는 광고 코드를 부르지 않음 → 12/6부터 한국 밖 광고 요청이 0에 가까우면 구글 기록에도 반영된 것.', '',
         table(['날짜', '한국 요청', '한국 노출', '한국 클릭', '한국 밖 요청', '한국 밖 노출', '한국 밖 클릭', '한국 밖 요청 비중'],
               [[d, n0(kr.get(d, z)['AD_REQUESTS']), n0(kr.get(d, z)['IMPRESSIONS']), n0(kr.get(d, z)['CLICKS']),
                 n0(ex.get(d, z)['AD_REQUESTS']), n0(ex.get(d, z)['IMPRESSIONS']), n0(ex.get(d, z)['CLICKS']),
                 pct(ex.get(d, z)['AD_REQUESTS'] / ((kr.get(d, z)['AD_REQUESTS'] + ex.get(d, z)['AD_REQUESTS']) or 1))]
                for d in dates]), '']
    top = sorted(by.items(), key=lambda kv: -kv[1]['AD_REQUESTS'])[:5]
    if top:
        L += ['### 한국 밖 상위 5개 나라 (날짜별 광고 요청)', '',
              table(['나라'] + [d[5:] for d in dates] + ['요청 합계', '노출', '클릭'],
                    [[cc] + [n0(c['d'].get(d, 0)) for d in dates] + [n0(c['AD_REQUESTS']), n0(c['IMPRESSIONS']), n0(c['CLICKS'])]
                     for cc, c in top]), '']
    # 12/10: 한국 밖 요청이 어느 사이트(도메인)에서 났는지 — gj_cc 새는 경로 찾기
    rows, _ = report(acc, start, end, ['DATE', 'DOMAIN_NAME', 'COUNTRY_CODE'], ['AD_REQUESTS'])
    dom = {}
    for r in rows:
        if r['COUNTRY_CODE'] != 'KR' and r['AD_REQUESTS']:
            k = (r['DOMAIN_NAME'] or '(모름)', r['COUNTRY_CODE'] or '(모름)')
            dom.setdefault(k, {})[r['DATE']] = dom.get(k, {}).get(r['DATE'], 0) + r['AD_REQUESTS']
    if dom:
        L += ['### 한국 밖 광고 요청 — 사이트 × 나라 (상위 15)', '',
              table(['사이트', '나라'] + [d[5:] for d in dates] + ['합계'],
                    [[k[0], k[1]] + [n0(v.get(d, 0)) for d in dates] + [n0(sum(v.values()))]
                     for k, v in sorted(dom.items(), key=lambda kv: -sum(kv[1].values()))[:15]]), '']
    return L


def build(acc, out_dir, n=7, block=False):
    end = dt.datetime.now(KST).date() - dt.timedelta(days=1)
    if block:  # 묶음 길이가 2·2·3일로 달라 바로 앞 묶음 대신 지난주 같은 요일과 비교
        start = end - dt.timedelta(days=end.weekday() - BLOCK[end.weekday()])
        pstart, pend = start - dt.timedelta(days=7), end - dt.timedelta(days=7)
        n = (end - start).days + 1
        days_ko = '·'.join('월화수목금토일'[(start + dt.timedelta(days=i)).weekday()] for i in range(n))
        name, before = '묶음', '지난주 같은 요일'
    else:
        start = end - dt.timedelta(days=n - 1)
        pend, pstart = start - dt.timedelta(days=1), start - dt.timedelta(days=n)
        name, before = ('주간', '지난주') if n == 7 else (f'{n}일', f'앞 {n}일')
        days_ko = ''
    this, tot = report(acc, start, end, ['DOMAIN_NAME'])
    prev, ptot = report(acc, pstart, pend, ['DOMAIN_NAME'])
    pmap = {r['DOMAIN_NAME']: r for r in prev}
    E = 'ESTIMATED_EARNINGS'
    total = tot.get(E) or sum(r[E] for r in this)
    L = [f'# 애드센스 {name} 보고서 {end.isoformat()}' + (f' ({days_ko})' if days_ko else ''), '',
         f'기간 {start}~{end}(한국 날짜, 어제까지 {n}일) · 비교 {pstart}~{pend} · 통화 {CUR["code"] or "?"} · 추정 수익(확정 전).',
         '비공개 저장소 전용 — 공개 저장소·채팅 밖으로 옮기지 말 것.', '']
    pv = tot.get('PAGE_VIEWS') or sum(r['PAGE_VIEWS'] for r in this)
    # 12/1: 무효 트래픽 게재 제한(11/30~) — 맨 위에 제한 상태, 제한 전 3주 하루 평균과 비교(지난주 대비만 보면 매번 '급감')
    on, why = restriction(acc)
    L += ['## 광고 게재 제한', '',
          f'- 상태: **{"제한 중" if on else "제한 없음(해제됨)" if on is False else "확인 못 함"}** (애드센스 알림·정책 문제 기준, 2026-11-30 시작)'] + [f'- {x}' for x in why]
    _, btot = report(acc, BASE[0], BASE[1], ['DOMAIN_NAME'])
    bdays = (BASE[1] - BASE[0]).days + 1
    bd = lambda k: (btot.get(k, 0) or 0) / bdays  # noqa: E731 — 제한 전 하루 평균
    L += [f'- 제한 전({BASE[0]}~{BASE[1]}) 하루 평균 대비: 수익 {money(total / n)} vs {money(bd(E))} ({delta(total / n, bd(E))}) · '
          f'페이지 조회 {round(pv / n):,} vs {round(bd("PAGE_VIEWS")):,} · 채워진 비율 {pct(tot.get("AD_REQUESTS_COVERAGE", 0))} vs '
          f'{pct(btot.get("AD_REQUESTS_COVERAGE", 0))} · 쪽당 노출 {tot.get("IMPRESSIONS", 0) / pv if pv else 0:.1f} vs '
          f'{btot.get("IMPRESSIONS", 0) / btot["PAGE_VIEWS"] if btot.get("PAGE_VIEWS") else 0:.1f}',
          '- 해제되면 채워진 비율·쪽당 노출이 먼저 제한 전 수준으로 돌아옴. 제한 전 기간에는 11/16~23 여행 봇 조회가 섞여 있어 조회 수는 부풀어 있음.', '']
    bot = os.environ.get('BOT_MD', '')
    if bot and pathlib.Path(bot).exists():
        L += [pathlib.Path(bot).read_text(encoding='utf-8'), '']
    L += ['## 한 줄 요약', '',
          f'- 수익 {money(total)} ({delta(total, ptot.get(E, 0))}) · 페이지 조회 {round(pv):,} ({delta(pv, ptot.get("PAGE_VIEWS", 0))}) · '
          f'페이지 RPM {money(tot.get("PAGE_VIEWS_RPM", 0))} · 클릭 {round(tot.get("CLICKS", 0)):,} · 노출 클릭률 {pct(tot.get("IMPRESSIONS_CTR", 0))}', '']
    rows = []
    ours_e = 0.0
    for r in sorted(this, key=lambda r: -r[E]):
        s = site(r['DOMAIN_NAME'])
        if s:
            ours_e += r[E]
        p = pmap.get(r['DOMAIN_NAME'], {})
        rows.append([r['DOMAIN_NAME'] + ('' if s else ' (내근처 아님)'), money(r[E]), pct(r[E] / total) if total else '—',
                     delta(r[E], p.get(E, 0)), f'{round(r["PAGE_VIEWS"]):,}', money(r['PAGE_VIEWS_RPM']),
                     f'{round(r["CLICKS"]):,}', pct(r['IMPRESSIONS_CTR']), f'{round(r["AD_REQUESTS"]):,}',
                     pct(r['AD_REQUESTS_COVERAGE']), f'{round(r["IMPRESSIONS"]):,}',
                     f'{r["IMPRESSIONS"] / r["PAGE_VIEWS"]:.1f}' if r['PAGE_VIEWS'] else '—'])
    L += [f'## 사이트별 (내근처 합계 {money(ours_e)} · 전체의 {pct(ours_e / total) if total else "—"})', '',
          table(['도메인', '수익', '비중', f'{before} 대비', '페이지 조회', '페이지 RPM', '클릭', '노출 클릭률',
                 '광고 요청', '채워진 비율', '노출', '쪽당 노출'], rows),
          '광고 요청은 많은데 채워진 비율·쪽당 노출이 낮으면 "광고가 안 나온 것", 노출은 되는데 RPM이 낮으면 "단가가 낮은 것".', '']
    # 조회는 많은데 RPM이 낮은 곳 = 광고 배치·콘텐츠 개선 후보, RPM이 높은 곳 = 트래픽을 키울 곳.
    ours = [r for r in this if site(r['DOMAIN_NAME']) and r['PAGE_VIEWS'] >= 30]
    if ours:
        hi = sorted(ours, key=lambda r: -r['PAGE_VIEWS_RPM'])[:3]
        lo = sorted(ours, key=lambda r: r['PAGE_VIEWS_RPM'])[:3]
        L += ['## 읽을 거리(조회 30회 이상 내근처 사이트)', '',
              '- RPM 높은 곳(트래픽을 키우면 수익이 잘 느는 곳): ' + ', '.join(f'{site(r["DOMAIN_NAME"])} {money(r["PAGE_VIEWS_RPM"])}' for r in hi),
              '- RPM 낮은 곳(광고 배치·체류 개선 후보): ' + ', '.join(f'{site(r["DOMAIN_NAME"])} {money(r["PAGE_VIEWS_RPM"])}' for r in lo), '']
    for dim, title in (('PLATFORM_TYPE_NAME', '기기별'), ('AD_UNIT_NAME', '광고 단위별(이름 없음 = 자동광고)')):
        rs, _ = report(acc, start, end, [dim])
        L += [f'## {title}', '', table(['구분', '수익', '비중', '페이지 RPM', '노출', '노출 클릭률'], [
            [r[dim] or '(이름 없음)', money(r[E]), pct(r[E] / total) if total else '—', money(r['PAGE_VIEWS_RPM']),
             f'{round(r["IMPRESSIONS"]):,}', pct(r['IMPRESSIONS_CTR'])] for r in sorted(rs, key=lambda r: -r[E])]), '']
    # 12/7: 날마다 채워진 비율·쪽당 노출이 오르는지(게재 제한 회복) 보려고 광고 요청·채움·노출 칸 추가
    days, _ = report(acc, start, end, ['DATE'], [E, 'PAGE_VIEWS', 'AD_REQUESTS', 'AD_REQUESTS_COVERAGE', 'IMPRESSIONS'])
    L += ['## 날짜별', '', table(['날짜', '수익', '페이지 조회', '광고 요청', '채워진 비율', '노출', '쪽당 노출'],
                                 [[r['DATE'], money(r[E]), f'{round(r["PAGE_VIEWS"]):,}', f'{round(r["AD_REQUESTS"]):,}',
                                   pct(r['AD_REQUESTS_COVERAGE']), f'{round(r["IMPRESSIONS"]):,}',
                                   f'{r["IMPRESSIONS"] / r["PAGE_VIEWS"]:.1f}' if r['PAGE_VIEWS'] else '—']
                                  for r in sorted(days, key=lambda r: r['DATE'])]), '']
    L += countries(acc, start, end)
    p = pathlib.Path(out_dir) / f'{name}-{end.isoformat()}.md'
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text('\n'.join(L), encoding='utf-8')
    print(f'보고서 저장: {p.name} (도메인 {len(this)}개)')


def main():
    S.headers['Authorization'] = f'Bearer {token()}'
    accs = get('accounts').get('accounts', [])
    print(f'계정 {len(accs)}개')
    if not accs:
        sys.exit('애드센스 계정이 보이지 않음(로그인한 구글 계정 확인)')
    acc = accs[0]['name']
    if '--check' in sys.argv:
        end = dt.datetime.now(KST).date() - dt.timedelta(days=1)
        start = end - dt.timedelta(days=6)
        rows, _ = report(acc, start, end, ['DOMAIN_NAME'])  # 11/19: 보고서와 같은 지표 묶음으로 시험(숫자는 출력 안 함)
        doms = sorted({r['DOMAIN_NAME'] for r in rows if r.get('DOMAIN_NAME')})
        print(f'계정 상태 {accs[0].get("state", "?")} · 기간 {start}~{end} · 도메인 {len(doms)}개')
        for d in doms:
            print('  ', d)
        units, _ = report(acc, start, end, ['AD_UNIT_NAME'], ['IMPRESSIONS'])
        print(f'광고 단위 행 {len(units)}개 — 연결 정상(숫자는 출력하지 않음)')
        on, lines = restriction(acc)
        print(f'게재 제한 확인: {"제한 중" if on else "제한 없음" if on is False else "모름"}')
        for x in lines:
            print('  ', x)
        return
    if '--range' in sys.argv:  # 12/16: 정한 기간의 사이트×날짜(클릭이 어느 날 어느 사이트에 몰렸나) — 비공개 저장소에만
        a, z = (dt.date.fromisoformat(x) for x in sys.argv[sys.argv.index('--range') + 1].split('~'))
        rows, _ = report(acc, a, z, ['DATE', 'DOMAIN_NAME'], ['CLICKS', 'IMPRESSIONS', 'PAGE_VIEWS', 'ESTIMATED_EARNINGS', 'IMPRESSIONS_CTR'])
        rows = [r for r in rows if r['CLICKS'] or r['PAGE_VIEWS'] >= 20]
        L = [f'# 애드센스 사이트×날짜 {a}~{z}', '', '비공개 저장소 전용.', '',
             table(['날짜', '도메인', '클릭', '노출', '페이지 조회', '노출 클릭률', '수익'],
                   [[r['DATE'], r['DOMAIN_NAME'], f"{round(r['CLICKS']):,}", f"{round(r['IMPRESSIONS']):,}", f"{round(r['PAGE_VIEWS']):,}", pct(r['IMPRESSIONS_CTR']), money(r['ESTIMATED_EARNINGS'])]
                    for r in sorted(rows, key=lambda r: (r['DATE'], -r['CLICKS']))])]
        p = pathlib.Path(sys.argv[sys.argv.index('--out') + 1]) / f'사이트날짜-{a}~{z}.md'
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text('\n'.join(L), encoding='utf-8')
        print(f'보고서 저장: {p.name} (행 {len(rows)}개)')
        return
    if '--out' not in sys.argv:
        sys.exit('--out DIR 필요(비공개 저장소 폴더)')
    n = int(sys.argv[sys.argv.index('--days') + 1]) if '--days' in sys.argv else 7
    build(acc, sys.argv[sys.argv.index('--out') + 1], n, '--block' in sys.argv)


main()
