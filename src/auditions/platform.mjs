// The passenger, operator and conductor have distinct silhouettes. The
// listener's position uses the same 12-metre scale as the dialogue rules.
const repeat=(count,draw)=>Array.from({length:count},(_,i)=>draw(i)).join('');
function actor(x,who){
  const first=who==='first';
  return `<g transform="translate(${x} 162)" data-person="${who}">
    <ellipse rx="28" ry="6" cy="69" fill="#120f20" opacity=".65"/>
    <circle class="aa-halo" cy="18" r="40" fill="none" stroke="#ffdc8d" stroke-width="2"/>
    <path d="M-9 39 L-10 66 H-16 M7 39 L9 66 H15" fill="none" stroke="#141323" stroke-width="8" stroke-linecap="round"/>
    <path fill="${first?'#d48341':'#308785'}" stroke="#201827" stroke-width="3"
      d="M-14 18 Q-15 9 0 8 Q15 10 15 18 L19 49 H-19 Z"/>
    <path d="M-11 18 L-19 37 M11 18 L19 32" stroke="${first?'#edac59':'#5aadaa'}" stroke-width="7" stroke-linecap="round"/>
    <rect x="-10" y="-9" width="20" height="21" rx="8" fill="${first?'#e4ac83':'#b9754d'}"/>
    <path fill="#25182c" d="M-11 7 Q-16 -14 -2 -14 Q12 -14 11 -4 L6 -6 L-6 -1 L-7 6Z"/>
    ${first?'<circle cx="-12" cy="-10" r="6" fill="#29192a"/><path d="M-11 10 L9 14 M2 13 L7 30" stroke="#96362e" stroke-width="5"/>':
      '<path d="M-12 -6 L-15 -14 Q-1 -21 14 -14 L12 -6 L-14 -4Z" fill="#153347" stroke="#12283b"/><circle cy="-12" r="2" fill="#fdcb6e"/><path d="M-10 10 L13 44" stroke="#e8ba69" stroke-width="3"/>'}
    <path d="M-19 34 L-19 48 M19 31 L19 41" stroke="#201525" stroke-width="3"/>
    <circle cx="3" cy="24" r="1.4" fill="#ffda87"/>
  </g>`;
}
export function platform(){
  return `<svg role="img" aria-label="Two actors on a tram platform at dusk. Your marker is between them."
    viewBox="0 0 720 288" data-set data-lamp="dark" data-tram="waiting" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id="aa-sky" x2="0" y2="1"><stop stop-color="#162442"/><stop offset=".75" stop-color="#d17759"/><stop offset="1" stop-color="#f6bc75"/></linearGradient>
      <linearGradient id="aa-glass" x2="0" y2="1"><stop stop-color="#f6ae56"/><stop offset="1" stop-color="#ffe3a6"/></linearGradient>
      <linearGradient id="aa-platform" x2="0" y2="1"><stop stop-color="#584249"/><stop offset="1" stop-color="#171827"/></linearGradient>
    </defs>
    <path fill="url(#aa-sky)" d="M0 0H720V194H0Z"/><circle cx="519" cy="99" r="33" fill="#ffda9b"/>
    ${repeat(29,i=>`<g transform="translate(${i*25} ${112-42*Math.abs(Math.sin(i*4.63))})"><rect width="32" height="120" fill="${i%2?'#373552':'#44405b'}"/>
      <path stroke="#ffcf885c" stroke-width="4" stroke-dasharray="4 5" d="M5 8H21 M5 18H23"/></g>`)}
    <path fill="#1c2133" d="M0 135 L65 103 L72 116 L145 119 L168 110 L246 136 L354 119 L401 89 L471 132 L550 116 L665 99 L720 117 V202 H0 Z"/>
    <path fill="none" stroke="#141729" stroke-width="2.5" d="M0 52 Q184 76 376 69 T720 57 M0 59 Q200 83 388 73 T720 64"/>
    <path fill="url(#aa-platform)" d="M0 188H720V288H0Z"/>
    ${repeat(15,i=>`<path d="M${i*48} 190l${(i-7)*5} 98" stroke="#201d3099"/>`)}
    <path stroke="#121423" stroke-width="6" d="M0 202H720 M0 210H720"/>
    <g class="aa-car">
      <path d="M300 104 L348 69 L403 104 M330 69H368" stroke="#141729" fill="none" stroke-width="5"/>
      <circle cx="261" cy="193" r="14" fill="#161520"/><circle cx="492" cy="193" r="14" fill="#161520"/>
      <rect x="204" y="99" width="342" height="96" rx="18" fill="#923f38" stroke="#231b2b" stroke-width="4"/>
      <path d="M208 111 Q216 87 241 89 H506 Q535 90 543 111Z" fill="#182735"/>
      <path d="M207 111H543V160H207Z" fill="#edce9f"/>
      ${repeat(8,i=>`<rect x="${214+i*41}" y="116" width="34" height="32" rx="3" fill="url(#aa-glass)" stroke="#412536" stroke-width="4"/>`)}
      ${repeat(2,i=>`<g transform="translate(${251+i*206} 114)"><rect width="42" height="78" fill="#732e2e"/>
        <rect x="4" y="3" width="34" height="46" fill="#ffc97f"/><path stroke="#592637" stroke-width="4" d="M21 0V72"/></g>`)}
      <rect x="352" y="93" width="48" height="17" rx="3" fill="#1b1420"/>
      <text x="376" y="106" text-anchor="middle" font-family="monospace" font-size="13" fill="#ffd68f">07</text>
      <circle cx="211" cy="174" r="5" fill="#ff7657"/><circle cx="539" cy="174" r="7" fill="#fff2b1"/>
    </g>
    <path fill="#19182a" d="M0 0H720V15L648 23H73L0 16Z"/>
    <path fill="#202037" d="M34 15H48V220H34Z M673 15H687V220H673Z M27 15L38 65L126 18H99L45 48L43 15Z M696 15L682 65L594 18H621L675 48L678 15Z"/>
    ${repeat(3,i=>`<g transform="translate(${110+i*256} 19)"><rect height="20" width="3" fill="#211c31"/>
      <path d="M-23 27Q0 3 23 27" fill="#202036"/><rect x="-15" y="27" width="30" height="4" rx="2" fill="#ffe5b0"/>
      <path d="M-9 31L-68 209H68L9 31Z" fill="#ffdc880e"/></g>`)}
    <rect x="87" y="109" width="8" height="116" fill="#101827"/>
    <rect x="76" y="83" width="30" height="49" rx="10" fill="#101827"/>
    <circle cx="91" cy="97" r="8" class="aa-red"/><circle cx="91" cy="118" r="8" class="aa-green"/>
    ${actor(160,'first')}${actor(560,'second')}
    <g data-listener transform="translate(360 245)">
      <ellipse rx="28" ry="6" fill="#0e1027"/>
      <path d="M-17 -8 L0 -33 L17 -8 L0 2Z" fill="#f5e1bb" stroke="#422537" stroke-width="2"/>
      <circle r="4" cy="-13" fill="#775139"/>
    </g>
    ${repeat(13,i=>`<path d="M${60+i*50} 263 v${i%2?6:10}" stroke="#ebcf99" stroke-width="3"/>`)}
    <path stroke="#cb804b" stroke-dasharray="26 7" stroke-width="4" d="M0 282 H720"/>
  </svg>`;
}
