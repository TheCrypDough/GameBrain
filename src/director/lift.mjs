// Original practice artwork. Only these two exact examples get a drawing
// and a generated bell. Uploaded directions normally use plain cue cards.
export const liftDigests=new Set([
  '10737096e15de76bcebbf1dcb4831f615db9c383e94e944e49502981d87657c5',
  'a37a4a7bd7f7a4287b16896c53c5e3b6e78908ccc3662f04ce1e4e83b75ad3f2'
]);

const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const side=`<rect x="64" y="0" width="158" height="382" fill="url(#dl-wall)"/>
  ${repeat(8,i=>`<path d="M${78+i*18} 0v340" stroke="#081f24" stroke-width="6"/>`)}
  <path d="M66 333h155v15H66z" fill="#0b191b"/><path d="M66 332h155" stroke="#b38752" stroke-width="3"/>
  <path d="M213 14h17V342h-17zM202 0h4V342h-4z" fill="url(#dl-metal)"/>
  <circle cx="141" cy="150" r="132" fill="url(#dl-pool)"/>
  <rect x="121" y="125" width="40" height="74" rx="14" fill="#342117" stroke="#dfb868" stroke-width="3"/>
  <rect x="129" y="88" width="24" height="113" rx="12" fill="url(#dl-light)" stroke="#fffbc8" stroke-width="2"/>
  <path d="M127 96h28m-28 92h28" stroke="#754621" stroke-width="4"/>
  <rect x="136" y="200" width="10" height="17" fill="url(#dl-metal)"/>
  <path d="M51 456l159-110h62l-58 110z" fill="#d79351" opacity=".08"/>
  <ellipse cx="141" cy="443" rx="91" ry="94" fill="url(#dl-pool)" opacity=".53"/>`;
const leaf=`<rect x="256" y="84" width="143" height="268" fill="url(#dl-door)"/>
  <path d="M261 348V91h132v257z M274 338V104h107v234z M298 313V127h59v186z" fill="none" stroke="#ffa858" stroke-opacity=".48" stroke-width="2"/>
  <path d="M397 138l-92 81 92 85M397 165l-64 54 64 59" stroke="#ebad60" stroke-width="3" fill="none"/>
  <path d="M394 89v258" stroke="#2a160c" stroke-width="6"/>`;

export function liftPicture(){
  return `<svg viewBox="0 0 800 450" class="dr-lift" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="dl-wall" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0c262e"/><stop offset=".45" stop-color="#336462"/><stop offset="1" stop-color="#10272d"/></linearGradient>
      <linearGradient id="dl-door" x1=".19" y1="0" x2=".73" y2="1"><stop stop-color="#301f1b"/><stop offset=".25" stop-color="#c18750"/><stop offset=".38" stop-color="#794328"/><stop offset=".62" stop-color="#45251b"/><stop offset=".8" stop-color="#965d36"/><stop offset="1" stop-color="#201a19"/></linearGradient>
      <linearGradient id="dl-metal"><stop stop-color="#62351e"/><stop offset=".31" stop-color="#ffcf7f"/><stop offset=".5" stop-color="#ce9656"/><stop offset=".72" stop-color="#9b6337"/><stop offset="1" stop-color="#391e1e"/></linearGradient>
      <linearGradient id="dl-night" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#081b36"/><stop offset=".59" stop-color="#85b6bc"/><stop offset=".88" stop-color="#ffd188"/><stop offset="1" stop-color="#db7663"/></linearGradient>
      <linearGradient id="dl-floor" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3a4040"/><stop offset="1" stop-color="#081419"/></linearGradient>
      <radialGradient id="dl-pool"><stop stop-color="#ffdb7f" stop-opacity=".91"/><stop offset=".44" stop-color="#ff9c3d" stop-opacity=".26"/><stop offset="1" stop-color="#d7743f" stop-opacity="0"/></radialGradient>
      <radialGradient id="dl-light"><stop stop-color="#fff"/><stop offset=".85" stop-color="#ffe69a"/><stop offset="1" stop-color="#dc8741"/></radialGradient>
      <radialGradient id="dl-chime" cx=".3" cy=".19" r=".89"><stop stop-color="#fffacb"/><stop offset=".21" stop-color="#efc47b"/><stop offset=".62" stop-color="#ae683e"/><stop offset=".85" stop-color="#68381f"/><stop offset="1" stop-color="#eeb671"/></radialGradient>
      <clipPath id="dl-casing"><rect x="256" y="86" width="288" height="261"/></clipPath>
    </defs>
    <g data-drawing="wide">
      <rect width="800" height="450" fill="#091b21"/>
      <path d="M0 338h800v112H0z" fill="url(#dl-floor)"/>
      ${repeat(11,i=>`<path d="M${150+i*50} 342L${-200+i*120} 450" stroke="#06191d" stroke-width="3"/>`)}
      <path d="M0 370h800M0 415h800" stroke="#081f22" stroke-width="3"/>
      <g>${side}</g><g transform="translate(800 0) scale(-1 1)">${side}</g>
      <path d="M230 345V31h340v314" stroke="url(#dl-metal)" stroke-width="9" fill="none"/>
      <rect x="240" y="44" width="320" height="302" fill="#170f13" stroke="#b67642" stroke-width="4"/>
      <rect x="252" y="80" width="296" height="268" fill="url(#dl-night)" stroke="#cf905a" stroke-width="3"/>
      <circle cx="425" cy="169" r="37" fill="#ffeac4"/>
      <g clip-path="url(#dl-casing)">
        ${repeat(20,i=>`<rect x="${256+i*15}" y="${270-i*19%65}" width="17" height="154" fill="#426673"/>`)}
        ${repeat(13,i=>`<g transform="translate(${244+i*24} ${263+i*43%57})"><rect width="29" height="126" fill="#0a2938"/>
          ${repeat(12,j=>`<rect x="${4+j%3*7}" y="${5+8*Math.floor(j/3)}" width="3" height="4" fill="${(j+i*11)%4?'#ffcd6f':'#173d48'}"/>`)}</g>`)}
        <g data-door="left">${leaf}</g>
        <g data-door="right"><g transform="translate(800 0) scale(-1 1)">${leaf}</g></g>
      </g>
      <path d="M248 349h304" stroke="#f4c17d" stroke-width="4"/>
      <path data-spill d="M400 351h1l0 98h-1z" fill="#ffdd90" opacity=".32"/>
      <path d="M349 74q50-89 102 0z" stroke="#cc884c" stroke-width="3" fill="#1d2020"/>
      ${repeat(9,i=>`<path d="M400 34v8" transform="rotate(${i*18-72} 400 75)" stroke="#ffe199" stroke-width="3"/>`)}
      <path d="M400 72l-3 -1 3 -30 3 30z" fill="#ff9443" data-pointer/>
      <circle cx="400" cy="70" r="5" fill="#ffd497"/>
      <rect x="178" y="221" width="23" height="47" rx="9" fill="url(#dl-metal)"/>
      <circle cx="189" cy="238" r="7" fill="#ffda88"/>
    </g>
    <g data-drawing="close" visibility="hidden">
      <rect width="800" height="450" fill="url(#dl-wall)"/>
      ${repeat(10,i=>`<rect x="${i*91}" y="0" width="56" height="450" fill="#031516" opacity=".55"/>`)}
      <rect x="253" y="-44" width="294" height="565" rx="100" fill="#111b1d" stroke="url(#dl-metal)" stroke-width="13"/>
      <circle cx="400" cy="202" r="302" fill="url(#dl-pool)" data-glow/>
      <circle cx="400" cy="202" r="121" fill="#33241b" stroke="url(#dl-metal)" stroke-width="8"/>
      <circle cx="400" cy="202" r="99" fill="url(#dl-chime)" stroke="#ffca6a" stroke-width="6"/>
      <path d="M398 144q-11-15 4-17 12 0 4 17Q371 152 371 184T351 225H449Q430 210 430 184T398 144 M390 232q10 26 20 0z" fill="#412719"/>
      <path d="M250 460q-36-43 10-91l81-94q31-18 54 6 12 17 1 37l-41 45 35-1q74 12 93 98z" fill="#1a1018" stroke="#b87952" stroke-width="3" data-hand/>
    </g>
  </svg>`;
}
