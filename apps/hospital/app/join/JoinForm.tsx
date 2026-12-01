'use client';
import {useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {DEPTS} from '../../lib/fmt';

// 사진은 휴대폰 안에서 가로 480px JPEG로 줄여 보냄(서버 한도 400KB).
async function shrink(f:File):Promise<string>{
  const img=await createImageBitmap(f),w=Math.min(480,img.width),h=Math.round(img.height*w/img.width);
  const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d')!.drawImage(img,0,0,w,h);
  for(const q of [.85,.7,.55]){const d=c.toDataURL('image/jpeg',q);if(d.length*.75<380_000)return d;}
  throw new Error('사진이 너무 커요');
}

export function JoinForm(){
  const hid=useSearchParams().get('h')??'';
  const [photo,setPhoto]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
  if(!/^[0-9A-Z]{5,12}$/.test(hid))return <p>병원 상세 페이지의 ‘의료진 등록하기’에서 들어와 주세요. <a href="/search">병원 찾기 →</a></p>;
  if(done)return <p className="hp-answer">✅ 신청을 받았어요. 병원 대표 전화로 확인한 뒤 게시할게요. <a href={`/hospital/${hid}`}>병원 페이지로 →</a></p>;
  async function send(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setMsg('');
    const f=new FormData(e.currentTarget),g=(k:string)=>String(f.get(k)??'').trim();
    const r=await fetch('/api/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({hid,name:g('name'),title:g('title'),dept:g('dept'),
      fields:g('fields').split(/[,·\n]/).map(x=>x.trim()).filter(Boolean),intro:g('intro'),photo,who:g('who'),tel:g('tel'),email:g('email'),agree:f.get('agree')==='on'})}).catch(()=>null);
    setBusy(false);
    if(r?.ok){setDone(true);return;}
    setMsg((await r?.json().catch(()=>null))?.error??'보내지 못했어요. 잠시 뒤 다시 해 주세요.');
  }
  return <form className="hp-join" onSubmit={send}>
    <fieldset><legend>게시할 정보</legend>
      <label>이름 *<input name="name" required maxLength={20}/></label>
      <label>직책<input name="title" maxLength={20} placeholder="예: 원장, 교수"/></label>
      <label>진료과 *<input name="dept" required maxLength={20} list="hp-depts"/></label>
      <datalist id="hp-depts">{Object.values(DEPTS).map(d=><option key={d} value={d}/>)}</datalist>
      <label>전문분야(쉼표로, 6개까지)<input name="fields" maxLength={140} placeholder="예: 소아 알레르기, 성장 클리닉"/></label>
      <label>짧은 소개(100자)<textarea name="intro" maxLength={100} rows={2} placeholder="예: 대한소아청소년과학회 정회원"/></label>
      <label>사진(세로 사진 권장)<input type="file" accept="image/*" onChange={async e=>{const x=e.target.files?.[0];if(!x)return;try{setPhoto(await shrink(x));}catch(er){setMsg(String((er as Error).message));}}}/></label>
      {photo&&<img src={photo} alt="미리 보기" width={96} style={{borderRadius:8}}/>}
    </fieldset>
    <fieldset><legend>확인용(공개 안 함)</legend>
      <label>신청자 이름 *<input name="who" required maxLength={20}/></label>
      <label>병원 대표 전화 *<input name="tel" required maxLength={20} inputMode="tel"/></label>
      <label>이메일<input name="email" type="email" maxLength={60}/></label>
    </fieldset>
    <label className="hp-join-agree"><input type="checkbox" name="agree" required/> 게시하는 사진·정보에 대해 본인 동의 또는 병원의 게시 권한이 있고, 신청자 정보를 확인 목적으로 쓰는 데 동의합니다.</label>
    {msg&&<p className="hp-join-err">{msg}</p>}
    <button type="submit" disabled={busy}>{busy?'보내는 중…':'등록 신청'}</button>
  </form>;
}
