import type {Metadata} from 'next';
import {Suspense} from 'react';
import Link from '@guidejung/ui/link';
import {SearchBox} from './SearchBox';
import {meta} from '../../lib/meta';
export const metadata:Metadata={...meta(['병원 이름·동네로 찾기'],['다니는 병원 진료 시간이 궁금할 때, 이름·동네·과목으로 검색하면 요일별 시간과 지금 진료 여부를 바로 보여 드려요.']),robots:{index:false,follow:true},alternates:{canonical:'/search'}};
export default function Search(){return <div className="page"><nav className="crumbs"><Link href="/">홈</Link> › 병원 찾기</nav><h1>병원 찾기</h1><Suspense><SearchBox/></Suspense></div>;}
