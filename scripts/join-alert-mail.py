"""의료진 등록 알림 메일(hospital-join-alert.yml): 표준 입력의 {"items":[...]}를 Gmail로 나에게 보냄.
Env: GMAIL_USER, GMAIL_APP_PASSWORD(Google 앱 비밀번호)."""
import json, os, smtplib, sys
from email.message import EmailMessage

items = json.load(sys.stdin)['items']
m = EmailMessage()
m['Subject'] = f'[내근처 병원] 의료진 등록 알림 {len(items)}건'
m['From'] = m['To'] = os.environ['GMAIL_USER']
m.set_content('\n'.join(items) + '\n\n승인 페이지에서 확인하세요(병원 대표 전화로 신청자 확인 후 승인).\n')
with smtplib.SMTP_SSL('smtp.gmail.com', 465) as s:
    s.login(os.environ['GMAIL_USER'], os.environ['GMAIL_APP_PASSWORD'].replace(' ', ''))
    s.send_message(m)
print(f'메일 보냄 {len(items)}건')
