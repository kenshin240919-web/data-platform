'use client';
// 안드로이드 앱(TWA)에서만: 의견 보내기. Play 화면에 남긴 테스트 의견은 Play Console '테스트 의견'에 쌓인다.
import {useEffect,useState} from 'react';
import {twa} from '../../../../packages/ui/src/inapp';
const PLAY='https://play.google.com/store/apps/details?id=com.guidejung.near';
const MAIL=`mailto:kenshin240919@gmail.com?subject=${encodeURIComponent('[내근처 앱] 의견')}&body=${encodeURIComponent('불편한 점이나 있으면 좋겠는 기능을 적어 주세요.\n\n')}`;
export function AppFeedback(){
  const [on,setOn]=useState(false);
  useEffect(()=>{setOn(twa());},[]);
  if(!on)return null;
  return <section className="nr-feedback"><h2>💬 써 보니 어떠세요?</h2><p>불편한 점, 이상한 점, 있으면 좋겠는 기능을 한 줄만 알려 주세요. 다음 버전에 반영할게요.</p>
    <div><a href={PLAY}>Play 스토어에 의견 남기기</a><a className="sub" href={MAIL}>메일로 보내기</a></div></section>;
}
