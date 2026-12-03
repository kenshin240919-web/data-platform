// 모든 사이트·Worker 상세의 링크는 일반 <a>: RSC(.txt)를 빌드 뒤 지우므로(prune-rsc.mjs) 어차피 일반 이동이고,
// next/link는 화면에 보이는 링크마다 HEAD 미리 받기를 보내 속도 제한(gj-C)에 걸렸음(12/3). next/link를 다시 쓰지 말 것.
import type {AnchorHTMLAttributes} from 'react';
export default function Link({href,prefetch:_p,replace:_r,scroll:_s,...rest}:AnchorHTMLAttributes<HTMLAnchorElement>&{href:string;prefetch?:unknown;replace?:unknown;scroll?:unknown}){return <a href={href} {...rest}/>;}
