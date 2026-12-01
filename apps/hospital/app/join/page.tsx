import type {Metadata} from 'next';
import {Suspense} from 'react';
import {JoinForm} from './JoinForm';

// 의료진 등록 신청(12/1). 병원·의료진이 직접 올린 사진·전문분야만 게시 — 운영자가 병원 전화로 확인한 뒤 승인(worker/join.ts).
export const metadata:Metadata={title:'의료진 사진·전문분야 등록',description:'병원·의료진이 내근처 병원 상세 페이지에 의료진 사진과 전문분야를 직접 등록합니다.',robots:{index:false},alternates:{canonical:'/join'}};
export default function Join(){
  return <div className="page prose">
    <h1>👩‍⚕️ 의료진 사진·전문분야 등록</h1>
    <p>병원 상세 페이지의 ‘의료진’ 칸에 사진과 전문분야를 올려 드려요. <b>무료</b>이고, 운영자가 <b>병원 대표 전화로 신청 여부를 확인한 뒤</b> 게시해요(보통 1~3일).</p>
    <ul className="small">
      <li>본인 사진이거나, 병원이 게시 권한을 가진 사진만 올려 주세요.</li>
      <li>‘최고·최초·유일·완치·명의’처럼 단정하거나 비교하는 표현은 쓸 수 없어요(의료법 제56조).</li>
      <li>내리고 싶으면 상세 페이지의 ‘삭제 요청’을 누르면 확인 후 바로 내려요.</li>
    </ul>
    <Suspense><JoinForm/></Suspense>
  </div>;
}
