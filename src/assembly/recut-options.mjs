// Every version uses the same placements, trims and duration. A choice
// refers to positions on one specific timeline, never to a media name.
export const purposes={
  reveal:'Build to a reveal',
  reaction:'Lead with a reaction',
  control:'Return to player control'
};

export function alternates(clips,focus,aim){
  const original=clips.map((_,i)=>i);
  const current={key:'keep',name:'Keep the original',order:original};
  const menu=[current];
  const end=clips.length-(aim==='control'?2:1);
  if(focus<0||focus>end)return menu;
  function add(key,at,name){
    if(at<0||at>end||at===focus)return;
    const order=original.toSpliced(focus,1).toSpliced(at,0,focus);
    const same=(a,b)=>a.version_id===b.version_id&&a.start_ms===b.start_ms&&a.end_ms===b.end_ms;
    if(!menu.some(m=>m.order.every((i,j)=>same(clips[i],clips[order[j]]))))menu.push({key,name,order});
  }
  add('open',0,'Open on shot '+(focus+1));
  add('payoff',end,aim==='control'?'Put shot '+(focus+1)+' just before control':'Close on shot '+(focus+1));
  add('earlier',focus-1,'Move shot '+(focus+1)+' one place earlier');
  add('later',focus+1,'Move shot '+(focus+1)+' one place later');
  return menu;
}

export const orderText=order=>order.map(i=>i+1).join(' → ');
