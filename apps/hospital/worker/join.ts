// 의료진 등록(12/1 사용자 '2+3'): 병원·의사가 직접 사진·전문분야를 올리면 운영자가 확인(/admin/join?t=ADMIN_TOKEN) 뒤 상세에 게시.
// KV guidejung-cache: hospital:join:{rid} 신청(연락처 포함, 비공개) · hospital:jphoto:{rid} 사진(JPEG) · hospital:join:list 신청 목록 ·
// hospital:docs:{hpid} 게시 중인 의료진(공개 칸만) · hospital:joinrl:{ip}:{날짜} 하루 신청 수.
import {esc} from '../lib/fmt';

export interface JoinEnv{DB:D1Database;CACHE:KVNamespace;ADMIN_TOKEN?:string}
export interface Doc{rid:string;name:string;title:string;dept:string;fields:string[];intro:string;photo:boolean;at:string}
interface Req{rid:string;hid:string;hname:string;doc:Doc;who:string;tel:string;email:string;status:'pending'|'approved'|'rejected'|'removed';at:string;ip:string;takedown?:{reason:string;contact:string;at:string}}

// 의료광고로 볼 수 있는 단정·비교 표현은 받지 않음(의료법 제56조).
const BANNED=/최고|최초|유일|완치|100\s*%|보장|부작용\s*없|1위|명의|특효|최상|최강|무통|기적|확실/;
const clip=(v:unknown,n:number)=>String(v??'').replace(/[<>]/g,'').replace(/\s+/g,' ').trim().slice(0,n);
const out=(d:unknown,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const today=()=>new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
const getJ=async<T>(env:JoinEnv,k:string)=>(await env.CACHE.get(k,'json').catch(()=>null)) as T|null;
const putJ=(env:JoinEnv,k:string,v:unknown)=>env.CACHE.put(k,JSON.stringify(v));

export async function docsOf(env:JoinEnv,hid:string){return (await getJ<Doc[]>(env,`hospital:docs:${hid}`))??[];}

export function docsHtml(hid:string,hname:string,docs:Doc[],home:string|null){
  const cards=docs.map(d=>`<div class="hp-doc">${d.photo?`<img src="/dphoto/${esc(d.rid)}.jpg" alt="${esc(d.name)} ${esc(d.title)}" loading="lazy" width="96" height="120">`:'<span class="hp-doc-ph" aria-hidden="true">👩‍⚕️</span>'}
<div><b>${esc(d.name)}</b> <span class="muted">${esc(d.title)}</span><p>${esc(d.dept)}</p>${d.fields.length?`<p class="hp-doc-f">${d.fields.map(f=>`<span>${esc(f)}</span>`).join('')}</p>`:''}${d.intro?`<p class="small">${esc(d.intro)}</p>`:''}
<button type="button" class="hp-doc-del" data-rid="${esc(d.rid)}">삭제 요청</button></div></div>`).join('');
  return `<section id="doctors"><h2>👩‍⚕️ 의료진</h2>${cards?`<div class="hp-docs">${cards}</div><p class="muted small">병원·의료진이 직접 등록한 정보예요(내근처 병원 확인 후 게시). 진료 가능 여부는 병원에 확인하세요.</p>`:''}
<p class="hp-doc-links">${home?`<a href="${esc(home)}" rel="noopener nofollow" target="_blank" data-ev="hp_doc_home">🏥 병원 홈페이지에서 의료진 보기 ↗</a>`:''}<a href="/join?h=${encodeURIComponent(hid)}" data-ev="hp_doc_join">➕ ${esc(hname)} 의료진이세요? 사진·전문분야 등록하기</a></p>
${cards?`<script>document.querySelectorAll('.hp-doc-del').forEach(b=>b.onclick=async()=>{const reason=prompt('삭제를 원하는 까닭을 적어 주세요(예: 본인 요청, 퇴직).');if(!reason)return;const contact=prompt('확인 연락처(전화 또는 이메일)를 적어 주세요.')||'';const r=await fetch('/api/join/takedown',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({rid:b.dataset.rid,reason,contact})});alert(r.ok?'삭제 요청을 받았어요. 확인 후 바로 내립니다.':'요청을 보내지 못했어요. 잠시 뒤 다시 해 주세요.');});</script>`:''}</section>`;
}

async function submit(req:Request,env:JoinEnv){
  const ip=req.headers.get('cf-connecting-ip')??'0';
  const rl=`hospital:joinrl:${ip}:${today()}`,cnt=Number(await env.CACHE.get(rl)??0);
  if(cnt>=5)return out({error:'오늘은 더 신청할 수 없어요. 내일 다시 해 주세요.'},429);
  const b=await req.json().catch(()=>null) as Record<string,unknown>|null;if(!b)return out({error:'잘못된 요청'},400);
  const hid=clip(b.hid,12);if(!/^[0-9A-Z]{5,12}$/.test(hid))return out({error:'병원을 찾을 수 없어요'},400);
  const row=await env.DB.prepare('SELECT body FROM hospitals WHERE id = ?').bind(hid).first<{body:string}>();if(!row)return out({error:'병원을 찾을 수 없어요'},400);
  const hname=(JSON.parse(row.body) as {name:string}).name;
  const doc:Doc={rid:crypto.randomUUID().replace(/-/g,'').slice(0,16),name:clip(b.name,20),title:clip(b.title,20),dept:clip(b.dept,20),
    fields:(Array.isArray(b.fields)?b.fields:[]).map(f=>clip(f,20)).filter(Boolean).slice(0,6),intro:clip(b.intro,100),photo:false,at:today()};
  const who=clip(b.who,20),tel=clip(b.tel,20),email=clip(b.email,60);
  if(!doc.name||!doc.dept||!who||!tel)return out({error:'이름·진료과·신청자·병원 전화는 꼭 적어 주세요.'},400);
  if(b.agree!==true)return out({error:'게시 동의에 체크해 주세요.'},400);
  const bad=[doc.title,doc.intro,...doc.fields].find(t=>BANNED.test(t));if(bad)return out({error:`‘${bad}’처럼 단정·비교하는 표현은 쓸 수 없어요(의료광고 기준).`},400);
  const photo=typeof b.photo==='string'?b.photo.replace(/^data:image\/jpeg;base64,/,''):'';
  if(photo){let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(photo),c=>c.charCodeAt(0));}catch{return out({error:'사진을 읽지 못했어요'},400);}
    if(bytes.length>400_000||bytes[0]!==0xff||bytes[1]!==0xd8)return out({error:'사진은 JPEG 400KB 이하여야 해요'},400);
    await env.CACHE.put(`hospital:jphoto:${doc.rid}`,bytes);doc.photo=true;}
  const r:Req={rid:doc.rid,hid,hname,doc,who,tel,email,status:'pending',at:new Date().toISOString(),ip};
  await putJ(env,`hospital:join:${doc.rid}`,r);
  const list=(await getJ<string[]>(env,'hospital:join:list'))??[];list.unshift(doc.rid);await putJ(env,'hospital:join:list',list.slice(0,2000));
  await env.CACHE.put(rl,String(cnt+1),{expirationTtl:172800});await note(env,`새 등록 신청 — ${hname}`);
  return out({ok:true});
}

async function takedown(req:Request,env:JoinEnv){
  const b=await req.json().catch(()=>null) as Record<string,unknown>|null;const rid=clip(b?.rid,16);
  const r=await getJ<Req>(env,`hospital:join:${rid}`);if(!r)return out({error:'없음'},404);
  r.takedown={reason:clip(b?.reason,200),contact:clip(b?.contact,60),at:new Date().toISOString()};await putJ(env,`hospital:join:${rid}`,r);
  const list=(await getJ<string[]>(env,'hospital:join:list'))??[];if(list[0]!==rid){await putJ(env,'hospital:join:list',[rid,...list.filter(x=>x!==rid)]);}
  await note(env,`삭제 요청 — ${r.hname}`);return out({ok:true});
}

// 메일 알림: 새 신청·삭제 요청을 hospital:join:unread에 쌓고, Actions hospital-join-alert.yml이 10분마다 가져가며 비움(병원 이름만, 연락처 없음).
async function note(env:JoinEnv,msg:string){const u=(await getJ<string[]>(env,'hospital:join:unread'))??[];u.push(msg);await putJ(env,'hospital:join:unread',u.slice(-50));}
async function unread(url:URL,env:JoinEnv){if(!env.ADMIN_TOKEN||url.searchParams.get('t')!==env.ADMIN_TOKEN)return new Response('not found',{status:404});
  const u=(await getJ<string[]>(env,'hospital:join:unread'))??[];if(u.length)await env.CACHE.delete('hospital:join:unread');return out({items:u});}
async function setDocs(env:JoinEnv,hid:string,f:(d:Doc[])=>Doc[]){await putJ(env,`hospital:docs:${hid}`,f(await docsOf(env,hid)));}

async function admin(req:Request,url:URL,env:JoinEnv){
  const t=url.searchParams.get('t')??'';
  if(!env.ADMIN_TOKEN||t!==env.ADMIN_TOKEN)return new Response('not found',{status:404});
  if(req.method==='POST'){const f=await req.formData();const rid=clip(f.get('rid'),16),act=String(f.get('act'));
    const r=await getJ<Req>(env,`hospital:join:${rid}`);
    if(r){if(act==='approve'){r.status='approved';await setDocs(env,r.hid,d=>[...d.filter(x=>x.rid!==rid),r.doc]);}
      else{r.status=act==='remove'?'removed':'rejected';await setDocs(env,r.hid,d=>d.filter(x=>x.rid!==rid));await env.CACHE.delete(`hospital:jphoto:${rid}`);r.doc.photo=false;}
      await putJ(env,`hospital:join:${rid}`,r);}
    return Response.redirect(`${url.origin}/admin/join?t=${encodeURIComponent(t)}`,303);}
  const ids=((await getJ<string[]>(env,'hospital:join:list'))??[]).slice(0,100);
  const rows=(await Promise.all(ids.map(id=>getJ<Req>(env,`hospital:join:${id}`)))).filter((x):x is Req=>!!x);
  const btn=(rid:string,act:string,label:string)=>`<form method="post"><input type="hidden" name="rid" value="${esc(rid)}"><button name="act" value="${act}">${label}</button></form>`;
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>의료진 등록 관리</title>
<style>body{font-family:sans-serif;max-width:900px;margin:16px auto;padding:0 12px}.r{border:1px solid #ccc;border-radius:8px;padding:10px;margin:10px 0;display:flex;gap:12px}.r img{width:96px;height:120px;object-fit:cover}form{display:inline}button{margin:4px 4px 0 0;padding:6px 10px}.pending{border-color:#e67e22}.td{background:#fde2e2}</style>
<h1>의료진 등록 관리</h1><p>병원 전화로 신청자가 그 병원 사람인지 확인한 뒤 승인하세요. 삭제 요청이 오면 바로 ‘내리기’.</p>
${rows.map(r=>`<div class="r ${r.status}${r.takedown&&r.status==='approved'?' td':''}">${r.doc.photo?`<img src="/dphoto/${esc(r.rid)}.jpg?t=${encodeURIComponent(t)}">`:''}<div>
<b>[${({pending:'대기',approved:'게시 중',rejected:'거절',removed:'내림'} as Record<string,string>)[r.status]}]</b> <a href="/hospital/${esc(r.hid)}" target="_blank">${esc(r.hname)}</a> · ${esc(r.at.slice(0,16))}<br>
${esc(r.doc.name)} ${esc(r.doc.title)} · ${esc(r.doc.dept)} · ${esc(r.doc.fields.join(', '))}<br>${esc(r.doc.intro)}<br>
신청자 ${esc(r.who)} · <a href="tel:${esc(r.tel)}">${esc(r.tel)}</a> · ${esc(r.email)}
${r.takedown?`<p><b>삭제 요청</b>: ${esc(r.takedown.reason)} (${esc(r.takedown.contact)}, ${esc(r.takedown.at.slice(0,16))})</p>`:''}
<div>${r.status==='pending'?btn(r.rid,'approve','승인')+btn(r.rid,'reject','거절'):r.status==='approved'?btn(r.rid,'remove','내리기'):''}</div></div></div>`).join('')||'<p>신청이 없어요.</p>'}`;
  return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex'}});
}

async function photo(url:URL,env:JoinEnv,rid:string){
  const r=await getJ<Req>(env,`hospital:join:${rid}`);
  const isAdmin=!!env.ADMIN_TOKEN&&url.searchParams.get('t')===env.ADMIN_TOKEN;
  if(!r||(r.status!=='approved'&&!isAdmin))return new Response('not found',{status:404});
  const b=await env.CACHE.get(`hospital:jphoto:${rid}`,'arrayBuffer');if(!b)return new Response('not found',{status:404});
  return new Response(b,{headers:{'content-type':'image/jpeg','cache-control':isAdmin?'no-store':'public, max-age=3600'}});
}

/** 의료진 등록 관련 주소면 응답, 아니면 null. */
export async function joinRoute(req:Request,url:URL,env:JoinEnv):Promise<Response|null>{
  if(url.pathname==='/api/join'&&req.method==='POST')return submit(req,env);
  if(url.pathname==='/api/join/takedown'&&req.method==='POST')return takedown(req,env);
  if(url.pathname==='/admin/join')return admin(req,url,env);
  if(url.pathname==='/admin/join/unread'&&req.method==='POST')return unread(url,env);
  const m=url.pathname.match(/^\/dphoto\/([0-9a-f]{16})\.jpg$/);if(m)return photo(url,env,m[1]);
  return null;
}
