// Cloudflare Worker for trip.guidejung.com: static pages from apps/trip/out, places from D1 (guidejung-trip).
// /place|festival|food|stay|course|shop/{id}: rendered from D1 (cached per data version), 404 page when the place is not there.
// /festival: 축제 달력 첫 화면, /calendar/2027-01[/gangwon]: 달별(시도별) 달력 — 둘 다 D1에서 그림(광고 없음).
// /api/search: the site search on D1. /api/status: data version and counts.
// /sitemap.xml (index) → /sitemap-pages.xml + /sitemap-places-{n}.xml (40,000 each), /rss.xml: from D1 as well.
import type {Place} from '../../../packages/ui/src/types';
import {todayKST,type Query} from '../../../packages/ui/src/search';
import {detailPath} from '../../../packages/ui/src/kinds';
import {meta,place,search,status,type D1} from './db';
import {calendarHtml,detailHtml,festivalHomeHtml} from './render';
import {festivalsBetween,festivalMonths} from './festivals';
import {MIN_INDEX,addDays,addMonths,isLong,isMonth,monthRange,sidoLabel,sidoSlug} from '../lib/festival';
import {HOME_DAYS} from '../lib/festival-views';
import {EXTRA_IDS,extraPlace} from '../lib/festival-extra';
import {rssXml} from '../../../packages/ui/src/rss';
import {blockBot} from '../../../packages/ui/src/bot';

type Ctx={waitUntil:(p:Promise<unknown>)=>void};
type Env={DB?:D1;ASSETS:{fetch:(r:Request|string)=>Promise<Response>}};
// Readable from the sister sites (weather·charge·traffic show nearby trip places): public data, no cookies.
const json=(body:unknown,status=200,maxAge=60)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':`public, max-age=${maxAge}`,'access-control-allow-origin':'*'}});
const QUERY_KEYS=['ended','q','region','condition','kind','when','date_from','date_to','page','limit','lat','lon','radius_km'];

// Stylesheet tags of the current static build, read once per isolate from the built home page.
let styles:Promise<string>|null=null;
function styleTags(env:Env,origin:string){
  return styles??=env.ASSETS.fetch(new Request(origin+'/')).then(r=>r.text()).then(h=>(h.match(/<link rel="stylesheet"[^>]*>/g)??[]).join('')).catch(e=>{styles=null;throw e;});
}

const cssKey=(css:string)=>(css.match(/[\w-]+(?=\.css)/g)??[]).join('-');

// Data version (changes on every load), read at most once a minute per isolate.
let ver:{until:number;v:string}|null=null;
async function dataVersion(db:D1){
  if(ver&&ver.until>Date.now())return ver.v;
  const v=(await meta<string>(db,'version').catch(()=>null))??'0';ver={until:Date.now()+60e3,v};return v;
}

async function detail(req:Request,env:Env,ctx:Ctx|undefined,kind:string,id:string):Promise<Response|null>{
  if(!env.DB)return null;
  // The stylesheet tags carry the build's hashed file names: a new deploy (new page code) also gets a new cache key.
  const [version,css]=await Promise.all([dataVersion(env.DB),styleTags(env,new URL(req.url).origin)]);
  const build=cssKey(css);
  const cache=(globalThis as any).caches?.default as Cache|undefined;
  const today=todayKST();  // in the key: 'D-3'·'진행 중' change with the date
  // encode: the version ends in '#s3', and a raw '#' would cut the rest of the key off (every page under one key).
  const key=new Request(`https://cache.trip.internal/${encodeURIComponent(version)}/${build}/${kind==='festival'?today+'/':''}${kind}/${encodeURIComponent(id)}`);
  const hit=cache?await cache.match(key):undefined;if(hit)return hit;
  const p=await place(env.DB,id).catch(()=>null)??(kind==='festival'?extraPlace(id):null);
  if(!p)return null;  // not in D1 yet → static page or 404
  if(p.kind!==kind)return null;
  // 여행코스: link each stop that is in the data to its page.
  const stops=(p.course_steps??[]).map(s=>s.id).filter((x):x is string=>!!x);
  if(stops.length){
    const rows=(await env.DB.prepare(`SELECT id,kind FROM places WHERE id IN (${stops.map(()=>'?').join(',')})`).bind(...stops).all<{id:string;kind:string}>().catch(()=>({results:[]}))).results;
    const by=new Map(rows.map(r=>[r.id,detailPath(r)]));
    p.course_steps=p.course_steps!.map(s=>({...s,path:s.id?by.get(s.id):undefined}));
  }
  // Nearby by kind (가볼만한곳·맛집·숙소·다가오는 축제), 8 each within 20km + how many there are; empty groups are not shown.
  const near=(k:string,extra:Query={})=>search(env.DB!,{lat:p.latitude,lon:p.longitude,radius_km:20,limit:9,kind:k,...extra},today).then(r=>{const self=r.items.some(i=>i.id===p.id);return {kind:k,items:r.items as Place[],total:r.total-(self?1:0)};});
  const soon=new Date(Date.now()+(9*3600+90*86400)*1000).toISOString().slice(0,10);
  const [groups,st]=await Promise.all([
    Promise.all([near('place'),near('food'),near('stay'),near('festival',{date_from:today,date_to:soon}),near('shop'),near('course')]).then(g=>g.map(x=>({...x,items:x.items.filter(i=>i.id!==p.id).slice(0,8)}))),
    status(env.DB).catch(()=>null)]);
  const res=new Response(detailHtml({place:p,nearby:groups,status:st,styles:css,today}),{headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=600'}});
  // 1 hour at the edge; a new data version (meta.version) or deploy changes the cache key.
  if(cache)ctx?.waitUntil(cache.put(key,new Response(res.clone().body,{headers:{...Object.fromEntries(res.headers),'cache-control':'public, max-age=3600'}})));
  return res;
}

/** 이 달보다 앞선 달력은 만들지 않는다(달력을 시작한 달). */
const FIRST_MONTH='2026-12';
/** /festival, /calendar/YYYY-MM, /calendar/YYYY-MM/{sido}. null: 그런 달력이 없음(404). */
async function calendar(req:Request,env:Env,ctx:Ctx|undefined,month:string|null,sido:string|null):Promise<Response|null>{
  const db=env.DB!,today=todayKST();
  if(month&&(!isMonth(month)||month<FIRST_MONTH||month>addMonths(today.slice(0,7),14)))return null;
  if(sido&&!sidoLabel(sido))return null;
  const [version,css]=await Promise.all([dataVersion(db),styleTags(env,new URL(req.url).origin)]);
  const cache=(globalThis as any).caches?.default as Cache|undefined;
  const key=new Request(`https://cache.trip.internal/${encodeURIComponent(version)}/${cssKey(css)}/${today}/calendar/${month??'home'}/${sido??''}`);
  const hit=cache?await cache.match(key):undefined;if(hit)return hit;
  const [counts,st]=await Promise.all([festivalMonths(db),status(db).catch(()=>null)]);
  let html:string;
  if(!month){
    const items=await festivalsBetween(db,today,addDays(today,HOME_DAYS),today),now=today.slice(0,7);
    html=festivalHomeHtml({status:st,styles:css,today,items,months:[0,1,2,3].map(i=>addMonths(now,i)).filter(m=>(counts[m]??0)>=MIN_INDEX)});
  }else{
    if(!counts[month])return null;
    const all=await festivalsBetween(db,...monthRange(month),today),n:Record<string,number>={};
    for(const p of all){const s=sidoSlug(p.region_name);if(s&&!isLong(p))n[s]=(n[s]??0)+1;}
    if(sido&&!((n[sido]??0)>=MIN_INDEX))return null;  // 5곳보다 적으면 지역 페이지를 만들지 않는다
    html=calendarHtml({status:st,styles:css,today,month,sido,items:sido?all.filter(p=>sidoSlug(p.region_name)===sido):all,months:Object.keys(counts).filter(m=>m>=FIRST_MONTH),
      regions:Object.entries(n).filter(([,c])=>c>=MIN_INDEX).map(([slug,c])=>({slug,n:c})).sort((a,b)=>b.n-a.n||(a.slug<b.slug?-1:1))});
  }
  const res=new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=600'}});
  if(cache)ctx?.waitUntil(cache.put(key,new Response(res.clone().body,{headers:{...Object.fromEntries(res.headers),'cache-control':'public, max-age=3600'}})));
  return res;
}
/** 사이트맵에 넣을 달력 주소: 이번 달부터, 5곳 이상인 달과 시도. */
async function calendarPaths(db:D1,today=todayKST()){
  const now=today.slice(0,7),counts=await festivalMonths(db),out:string[]=[];
  const all=await festivalsBetween(db,now+'-01',monthRange(addMonths(now,14))[1],today);
  for(const m of Object.keys(counts).filter(m=>m>=now&&counts[m]>=MIN_INDEX).sort()){
    out.push(`/calendar/${m}`);const [a,b]=monthRange(m),n:Record<string,number>={};
    for(const p of all)if(!isLong(p)&&p.start_date!<=b&&p.end_date!>=a){const s=sidoSlug(p.region_name);if(s)n[s]=(n[s]??0)+1;}
    out.push(...Object.keys(n).filter(s=>n[s]>=MIN_INDEX).sort().map(s=>`/calendar/${m}/${s}`));
  }
  return [...out,...EXTRA_IDS.map(id=>`/festival/${id}`)];
}

const ORIGIN='https://trip.guidejung.com';
const PER_SITEMAP=40000;
// Same list pages the static build marks index (packages/ui/src/index.tsx INDEXED_LISTS).
const LISTS=['region','place','festival','free','kids','pet','indoor'];
const xml=(body:string,maxAge=3600)=>new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`,{headers:{'content-type':'application/xml; charset=utf-8','cache-control':`public, max-age=${maxAge}`}});
const urlset=(rows:{loc:string;lastmod?:string|null}[])=>xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.map(r=>`<url><loc>${r.loc}</loc>${r.lastmod?`<lastmod>${new Date(r.lastmod).toISOString()}</lastmod>`:''}</url>`).join('')}</urlset>`);
async function seoOn(db:D1){const st=await status(db).catch(()=>null);return st&&st.seo_enabled&&st.mode==='live'&&st.available?st:null;}

async function sitemap(db:D1,path:string):Promise<Response|null>{
  const st=await seoOn(db);
  if(!st)return path==='/sitemap.xml'||path==='/sitemap-pages.xml'||/^\/sitemap-places-\d+\.xml$/.test(path)?urlset([]):null;
  if(path==='/sitemap.xml'){
    const n=(await db.prepare('SELECT COUNT(*) AS n FROM places WHERE indexable=1').first<{n:number}>())?.n??0;
    const files=['/sitemap-pages.xml',...Array.from({length:Math.ceil(n/PER_SITEMAP)},(_,i)=>`/sitemap-places-${i+1}.xml`)];
    return xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${files.map(f=>`<sitemap><loc>${ORIGIN}${f}</loc>${st.updated_at?`<lastmod>${new Date(st.updated_at).toISOString()}</lastmod>`:''}</sitemap>`).join('')}</sitemapindex>`);
  }
  if(path==='/sitemap-pages.xml'){
    const regions=(await db.prepare('SELECT id FROM regions ORDER BY name').all<{id:string}>()).results;
    // 맛집·숙소 list pages only once there are any.
    const extra=(await db.prepare("SELECT DISTINCT kind FROM places WHERE kind IN ('food','stay','course','shop')").all<{kind:string}>()).results.map(r=>r.kind);
    return urlset([{loc:ORIGIN+'/',lastmod:st.updated_at},...[...LISTS,...extra].map(k=>({loc:`${ORIGIN}/${k}`,lastmod:st.updated_at})),...(await calendarPaths(db)).map(p=>({loc:ORIGIN+p,lastmod:st.updated_at})),...regions.map(r=>({loc:`${ORIGIN}/region/${r.id}`,lastmod:st.updated_at}))]);
  }
  const m=path.match(/^\/sitemap-places-(\d+)\.xml$/);if(!m)return null;
  const rows=(await db.prepare('SELECT id,kind,updated FROM places WHERE indexable=1 ORDER BY id LIMIT ? OFFSET ?').bind(PER_SITEMAP,(Number(m[1])-1)*PER_SITEMAP).all<{id:string;kind:string;updated:string|null}>()).results;
  return urlset(rows.map(r=>({loc:ORIGIN+detailPath(r),lastmod:r.updated})));
}

/** 같은 칸(약 2km — 브라우저는 칸 중심 좌표만 보냄)·같은 조건의 요청은 데이터센터 캐시에서 바로 돌려준다(응답의 max-age만큼). */
async function edge(req:Request,ctx:{waitUntil:(p:Promise<unknown>)=>void}|undefined,make:()=>Promise<Response>):Promise<Response>{
  const c=(globalThis as any).caches?.default as Cache|undefined;if(!c||req.method!=='GET')return make();
  const hit=await c.match(req).catch(()=>undefined);if(hit)return hit;
  const res=await make();const cc=res.headers.get('cache-control')??'';
  if(res.status===200&&/max-age=[1-9]/.test(cc)&&!/no-store|private/.test(cc)){const p=c.put(req,res.clone()).catch(()=>undefined);if(ctx)ctx.waitUntil(p);else await p;}
  return res;
}

export default {
  async fetch(req:Request,env:Env,ctx?:Ctx):Promise<Response>{
    const bot=blockBot(req);if(bot)return bot;
    const url=new URL(req.url);
    // Detail ids have no dots; other files under /place/ (Next.js list-page data such as __next._tree.txt) are static.
    const m=url.pathname.match(/^\/(place|festival|food|stay|course|shop)\/([^/.]+)(?:\.html)?$/);
    if(m&&req.method==='GET'){
      try{const r=await detail(req,env,ctx,m[1],decodeURIComponent(m[2]));if(r)return r;}
      catch(e){console.error('detail',e);}
      // Not in D1 (or D1 failed): the static 404 page. Detail pages are no longer built statically.
      return env.ASSETS.fetch(new Request(new URL('/404',req.url))).then(r=>new Response(r.body,{status:404,headers:r.headers}));
    }
    // 축제 달력. 거르는 조건이 붙은 옛 /festival?q=… 주소는 예전 목록 화면이 그대로 받는다.
    const c=url.pathname.match(/^\/calendar(?:\/([^/]+))?(?:\/([^/]+))?\/?$/);
    if(env.DB&&req.method==='GET'&&(c||(url.pathname==='/festival'&&!QUERY_KEYS.some(k=>url.searchParams.has(k))))){
      if(c&&!c[1])return Response.redirect(new URL('/festival',req.url).href,301);
      try{const r=await calendar(req,env,ctx,c?.[1]??null,c?.[2]??null);if(r)return r;}
      catch(e){console.error('calendar',e);if(c)return new Response('잠시 후 다시 열어 주세요.',{status:503,headers:{'content-type':'text/plain; charset=utf-8','retry-after':'60'}});}
      if(c)return env.ASSETS.fetch(new Request(new URL('/404',req.url))).then(r=>new Response(r.body,{status:404,headers:r.headers}));
    }
    // Approximate visitor position from Cloudflare's IP geolocation (Korea only), for the first screen before any prompt.
    if(url.pathname==='/api/where'){const cf=(req as any).cf??{};const lat=Number(cf.latitude),lon=Number(cf.longitude);
      return new Response(JSON.stringify(Number.isFinite(lat)&&Number.isFinite(lon)&&cf.country==='KR'?{lat,lon}:{}),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store'}});}
    if(url.pathname==='/api/search'){
      if(!env.DB)return json({error:'database not bound'},503,0);
      const q:Query={};for(const k of QUERY_KEYS){const v=url.searchParams.get(k);if(v!==null&&v!=='')(q as Record<string,string>)[k]=v;}
      return edge(req,ctx,async()=>{try{return json(await search(env.DB!,q),200,q.when?60:300);}catch(e){console.error('search',e);return json({error:'search failed'},500,0);}});
    }
    if(url.pathname==='/api/status'){
      if(!env.DB)return json({db:false},200,0);
      const [st,version,n]=await Promise.all([status(env.DB).catch(()=>null),meta<string>(env.DB,'version').catch(()=>null),
        env.DB.prepare('SELECT kind, COUNT(*) AS n FROM places GROUP BY kind').all<{kind:string;n:number}>().then(r=>r.results).catch(()=>[])]);
      return json({db:true,version,counts:Object.fromEntries(n.map(r=>[r.kind,r.n])),status:st},200,0);
    }
    if(env.DB&&/^\/sitemap(-pages|-places-\d+)?\.xml$/.test(url.pathname)){
      try{const r=await sitemap(env.DB,url.pathname);if(r)return r;}catch(e){console.error('sitemap',e);}
      return env.ASSETS.fetch(req);
    }
    if(env.DB&&url.pathname==='/rss.xml'){
      // Newest 500 source changes (the static feed had every page; tens of thousands is too long for a feed).
      try{
        if(!await seoOn(env.DB))return new Response(rssXml([],ORIGIN),{headers:{'content-type':'application/rss+xml; charset=utf-8'}});
        const rows=(await env.DB.prepare('SELECT body FROM places WHERE indexable=1 ORDER BY changed DESC LIMIT 500').all<{body:string}>()).results;
        return new Response(rssXml(rows.map(r=>JSON.parse(r.body) as Place),ORIGIN),{headers:{'content-type':'application/rss+xml; charset=utf-8','cache-control':'public, max-age=3600'}});
      }catch(e){console.error('rss',e);return env.ASSETS.fetch(req);}
    }
    if(url.pathname.startsWith('/api/'))return json({error:'not found'},404,3600);
    return env.ASSETS.fetch(req);
  },
};
