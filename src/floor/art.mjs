// Small, original cutaway sets. Each drawing uses a 100 × 100 floor with
// two back walls. The figures are movable bookmarks, never worker controls.
const xy = (x,y,z=0) => [128+(x-y)*1.12, 74+(x+y)*.48-z].map(n=>Math.round(n*10)/10);
const path = (points,fill) => `<polygon points="${points.map(p=>xy(...p)).join(' ')}" fill="${fill}"/>`;
const line = (from,to,color,width=1) =>
  `<path d="M${xy(...from)} L${xy(...to)}" stroke="${color}" stroke-width="${width}"/>`;
const box = (x,y,z,w,d,h,top,front,side) =>
  path([[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]],top) +
  path([[x,y+d,z],[x+w,y+d,z],[x+w,y+d,z+h],[x,y+d,z+h]],front) +
  path([[x+w,y,z],[x+w,y+d,z],[x+w,y+d,z+h],[x+w,y,z+h]],side);
const plane = (x,y,z,w,d,fill) => path([[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z]],fill);
const onWall = (x,y,z,w,h,fill) => path([[x,y,z],[x+w,y,z],[x+w,y,z+h],[x,y,z+h]],fill);
const onSide = (x,y,z,w,h,fill) => path([[x,y,z],[x,y+w,z],[x,y+w,z+h],[x,y,z+h]],fill);
const repeat = (n,draw) => Array.from({length:n},(_,i)=>draw(i)).join('');
const place = (x,y,z,body,scale=1) => {
  const [u,v] = xy(x,y,z);
  return `<g transform="translate(${u} ${v}) scale(${scale})">${body}</g>`;
};
const accent = 'var(--fl-light)';
const shade = 'var(--fl-low)';
const ink = '#1c2230';
const brass = '#f8c276';
const cream = '#fff1ce';
const material = ['#56616a','#414655','#2a3040'];
const walnut = ['#d39269','#965c49','#6c433e'];

function windowView(number) {
  const night = number%2 === 0;
  const glass = night?'#3d5778':'#e78860';
  return onSide(2,39,20,52,36,'#1e2637') + onSide(2,41,22,48,32,glass)
    + onSide(2,41,22,48,18,night?'#6b84a0':'#ffc276')
    + place(2,50+number%4*7,45,`<circle r="5.2" fill="#fff3cd"/>`)
    + repeat(8,i=>{
      const y=41+i*6, h=5+(i*17+number*7)%14;
      return onSide(2,y,22,6,h,night?'#2a3850':'#985d5b') +
        onSide(2,y+1,22,3.5,h-2,night?'#253249':'#8c5551') +
        repeat(Math.floor((h-1)/5),j=>onSide(2,y+1,24+j*5,1.6,1.5,(i+j)%3===0?cream:glass));
    })
    + [57,73].map(y=>onSide(2,y,22,1.5,32,ink)).join('')
    + onSide(2,41,41,48,1.5,ink) + box(1,38,19,5,54,2,...walnut)
    + path([[5,39,19],[5,88,19],[40,96,0],[83,48,0]],'#ffefc31a');
}

function room(number) {
  return place(50,50,0,'<ellipse cy="18" rx="105" ry="35" fill="#0f1119" opacity=".55"/>')
    + box(0,0,-7,100,100,7,'#875e53','#402f34','#25232e')
    + repeat(9,i=>line([0,10+i*10,0],[100,10+i*10,0],'#5b414185',1.1))
    + repeat(10,i=>line([25+(i%3)*20,i*10,0],[25+(i%3)*20,i*10+10,0],'#674846',.8))
    + plane(18,22,.5,71,65,'#513f4588') + plane(17,21,1,71,65,shade)
    + plane(20,24,1,65,59,accent) + plane(21,25,1,63,57,shade)
    + box(-2,-2,0,4,102,62,'#9395a6','#3d4052','#515865')
    + box(1,-2,0,99,4,62,'#747f8d','#394052','#292d3d')
    + onWall(2,2,3,98,3,ink) + onSide(2,1,3,99,3,ink)
    + onWall(2,2,57,98,1.6,accent) + onSide(2,1,57,99,1.6,accent)
    + onWall(2,2,59,98,2,'#2f3047') + windowView(number)
    + box(2,6,38,10,27,2,...walnut) + box(2,8,40,8,6,10,...material)
    + box(2,18,40,8,11,6,cream,'#98555c',brass)
    + onSide(10,22,40,1,6,'#894b4b')
    + onSide(6,6,11,23,22,'#38364a') + repeat(4,i=>onSide(6,7+i*6,12,4,20,ink));
}

function palm(x,y,z=0,scale=1) {
  return place(x,y,z,`<ellipse rx="12" ry="5" fill="#171b2a52"/>
    <path d="M-7 -11h14L5 0Q0 3 -5 0Z" fill="#bc7253"/>
    <path d="M-7 -11h7V1Q-2 1 -5 0Z" fill="#eaab78"/>
    <ellipse cy="-11" rx="7" ry="2.7" fill="#7e493d"/>
    <path d="M0 -11Q1 -28 -9 -36Q2 -35 3 -22Q8 -31 13 -31Q14 -24 0 -11" fill="#65b28a"/>
    <path d="M0 -11Q-1 -27 -16 -29Q-18 -21 0 -11M0 -11Q-1 -32 5 -39Q12 -33 0 -11" fill="#a3d899"/>
    <path d="M0 -11Q-11 -24 -14 -17Q-10 -12 0 -11M0 -11Q7 -28 16 -21Q10 -12 0 -11" fill="#438b75"/>`,scale);
}

function desk(kind,number) {
  const screen=kind==='game'
    ? path([[38,16,24],[38,16,28],[46,16,37],[53,16,32],[59,16,38],[67,16,31],[67,16,24]],shade) +
      onWall(38,16,24,29,5,'#1c4655') + onWall(42,16,26,8,.9,cream) + onWall(54,16,26,3,.9,cream) +
      place(61,16,37,'<circle r="3.2" fill="#ffebbb"/>')
    : kind==='film'
      ? onWall(38,16,24,29,18,ink) + onWall(38,16,27,29,12,accent) +
        path([[49,16,37],[56,16,33],[49,16,29]],ink)
      : onWall(38,16,24,29,18,ink) +
        repeat(12,i=>onWall(40+i*2.15,16,27+(i%2),1,(i*7+number)%11+2,i%3?accent:brass));
  return onWall(28,2,18,64,32,ink)
    + repeat(12,i=>onWall(30+i*5,2,19,3,30,i%3?'#353746':'#414958'))
    + plane(26,9,1,66,28,'#0c131866') + box(28,7,0,15,24,17,...material)
    + box(84,7,0,5,24,17,...material)
    + box(25,5,17,67,28,3,...walnut)
    + box(25,32,17.5,67,1,1,accent,accent,shade)
    + box(47,10,20,10,8,4,...material)
    + box(36,13,22,33,3,22,...material)
    + onWall(37,16,23,31,20,ink) + onWall(38,16,24,29,18,accent) + screen
    + box(73,9,20,11,3,20,...material)
    + onWall(74,12,21,9,18,ink) + repeat(6,i=>onWall(75,12,23+i*2.6,(i%4)+4,1,i%3?accent:brass))
    + box(44,24,20,23,6,1,'#ede2c8','#504843',ink)
    + repeat(2,i=>line([45,25+i*2,21],[66,25+i*2,21],'#655553',.72))
    + box(72,25,20,3,4,1,ink,ink,ink)
    + place(82,24,20,`<path d="M1 -5Q7 -5 4 -1H1" fill="none" stroke="${cream}" stroke-width="1.8"/>
      <rect x="-3" y="-6" width="6" height="6" rx="1" fill="${cream}"/><ellipse cy="-5.7" rx="2.8" ry="1" fill="${ink}"/>`);
}

function prop(kind) {
  if(kind==='game')return box(8,54,0,17,23,14,...material) + box(8,54,14,15,23,23,...material)
    + onSide(23,55,16,21,20,ink) + onSide(23,57,19,17,14,accent)
    + path([[23,59,19],[23,65,30],[23,72,19]],shade)
    + box(7,53,33,19,25,6,accent,shade,shade)
    + onSide(26,55,34,21,3,brass) + box(23,54,12,6,23,4,ink,shade,ink)
    + place(26,69,16,'<rect x="-1" y="-5" width="2" height="5" fill="#a98d85"/><circle cy="-6" r="2.5" fill="#ff786b"/>')
    + place(26,60,17,'<circle r="2" fill="#fec95e"/>');
  if(kind==='content')return box(7,50,0,16,14,30,...material) +
    place(23,57,21,'<ellipse rx="6" ry="7" fill="#171c2c"/><ellipse rx="3" ry="3.5" fill="#efae6d"/>') +
    box(12,61,0,22,22,13,...material) + box(12,61,13,22,22,2,ink,shade,ink) +
    repeat(5,i=>line([15,64+i*4,15],[31,64+i*4,15],'#959599',1.3) +
      box(16+i%3*5,63+i*4,15,3,2,2,i%2?accent:cream,brass,ink));
  return plane(12,54,1,23,20,'#151c2940') +
    [[11,54],[37,62],[21,82]].map(([x,y])=>line([21,62,25],[x,y,1],'#171f31',3)).join('') +
    box(12,55,23,17,14,12,...material) + box(29,58,25,6,7,8,ink,'#242432','#0e1a2e') +
    box(34,56,23,5,11,12,...material) + onSide(39,57,24,9,9,ink) +
    place(39,61,29,`<ellipse rx="3" ry="3.7" fill="${accent}"/>`) +
    place(13,69,36,`<circle r="6" fill="${ink}"/><circle r="3" fill="#757986"/>`) +
    place(24,69,36,`<circle r="6" fill="${ink}"/><circle r="3" fill="#757986"/>`);
}

function figure(number) {
  const complexion = ['#edad77','#bc7559','#f2c9a5','#8f5442'][number%4];
  const hair = ['#282038','#502939','#272137','#623d30'][number%4];
  return `<g class="fl-person">
    <ellipse rx="15" ry="5" fill="#1a152c88"/>
    <path d="M-5 -10V-2L-8 0M5 -10V-2L2 0" stroke="#242939" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M-10 -2h5M1 0h5" stroke="${cream}" stroke-width="3" stroke-linecap="round"/>
    <rect x="-10" y="-20" width="19" height="13" rx="5" fill="${accent}"/>
    <path d="M-6 -9H7L5 -16H2L0 -12Z" fill="${shade}"/>
    <path d="M-9 -15L-13 -11M7 -15L10 -10" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
    <circle cx="-13" cy="-10" r="2.6" fill="${complexion}"/><circle cx="10" cy="-10" r="2.6" fill="${complexion}"/>
    <rect x="-12" y="-34" width="22" height="17" rx="7" fill="${hair}"/>
    <rect x="-12" y="-31" width="18" height="13" rx="6" fill="${complexion}"/>
    <path d="M-12 -26Q-16 -36 0 -36Q9 -36 10 -24L6 -24L3 -30L-5 -28L-6 -31Z" fill="${hair}"/>
    ${number%3===0?`<path d="M-15 -30Q-12 -43 8 -35L11 -29Z" fill="${accent}"/><path d="M-17 -30L1 -29" stroke="${cream}" stroke-width="2"/>`:''}
    <path d="M-12 -27C-13 -40 10 -40 10 -24" stroke="#241f32" stroke-width="3" fill="none"/>
    <rect x="5" y="-29" width="6" height="9" rx="3" fill="${ink}"/>
    <path d="M9 -26V-23" stroke="${brass}" stroke-width="2" stroke-linecap="round"/>
    <path d="M-9 -25V-23M-2 -25V-23" stroke="#312133" stroke-width="2" stroke-linecap="round"/>
  </g>`;
}

function practical() {
  return place(89,69,1,`<ellipse rx="8" ry="3" fill="${ink}"/>
    <path d="M0 -3V-40" stroke="#c28e64" stroke-width="2.5"/>
    <path d="M-12 -30L-7 -44H7L12 -30Z" fill="${brass}"/>
    <ellipse cy="-30" rx="12" ry="3.5" fill="${cream}"/>
    <path d="M-12 -30L-25 -3Q-5 4 12 -1L12 -30Z" fill="#ffecb31c"/>`);
}

export function cutaway({ media, number }) {
  return `<svg class="fl-set" viewBox="0 0 256 190" aria-hidden="true" focusable="false">
    ${room(number)}${desk(media,number)}${palm(15,24,0,.88)}${prop(media)}
    ${practical()}${palm(42,90,0,.64)}
    <g class="fl-marker">${figure(number)}</g>
  </svg>`;
}
