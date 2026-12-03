import type {Metadata} from 'next';
import {Suspense} from 'react';
import Link from '@guidejung/ui/link';
import {SearchBox} from '../_components/SearchBox';
export const metadata:Metadata={title:'찜질방·목욕탕 찾기',description:'찜질방·사우나·1인 목욕탕·안마원·피부관리실을 이름이나 동네로 찾아 위치와 전화번호를 확인하세요.',robots:{index:false,follow:true},alternates:{canonical:'/search'}};
export default function Search(){return <div className="page"><nav className="crumbs"><Link href="/">홈</Link> › 찾기</nav><h1>업소 찾기</h1><Suspense><SearchBox/></Suspense></div>;}
