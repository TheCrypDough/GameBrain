// This panoramic illustration belongs to the workspace heading. The three
// panels share one horizon, like adjacent pieces of a storyboard.
export function panorama(){
  return `<svg class="ws-land" viewBox="0 0 500 300" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="ws-night" x2="0" y2="1"><stop stop-color="#172a31"/><stop offset=".48" stop-color="#427979"/><stop offset=".78" stop-color="#eab779"/><stop offset="1" stop-color="#1b3e44"/></linearGradient>
      <linearGradient id="ws-day" x2="0" y2="1"><stop stop-color="#fff0ad"/><stop offset="1" stop-color="#f39c59"/></linearGradient>
      <linearGradient id="ws-far"><stop stop-color="#24494b"/><stop offset=".7" stop-color="#729b83"/><stop offset="1" stop-color="#386162"/></linearGradient>
      <linearGradient id="ws-lake" x2="0" y2="1"><stop stop-color="#7eac92"/><stop offset="1" stop-color="#1c4d51"/></linearGradient>
      <clipPath id="ws-cels">
        <rect x="3" y="42" width="129" height="218" rx="5"/>
        <rect x="141" y="12" width="179" height="273" rx="5"/>
        <rect x="329" y="35" width="168" height="225" rx="5"/>
      </clipPath>
      <path id="ws-pine" d="M0 0-4 21-2 20-8 36-4 34-11 53-2 50-2 59H2V50L11 53 4 34 8 36 2 20 4 21Z"/>
    </defs>
    <g clip-path="url(#ws-cels)">
      <path fill="url(#ws-night)" d="M0 0H500V300H0Z"/>
      <circle fill="url(#ws-day)" cx="248" cy="134" r="79"/>
      <path fill="#faf2c1" opacity=".8" d="M170 122H325L287 125Z M154 142H299L196 145Z M283 139H364L304 141Z"/>
      <g stroke="#fff7d9" fill="none" opacity=".38">
        <circle cx="248" cy="134" r="92"/>
        <circle cx="248" cy="134" r="95" stroke-dasharray="1 12"/>
        <ellipse cx="248" cy="134" rx="245" ry="36" transform="rotate(-19 248 134)"/>
      </g>
      <circle cx="375" cy="56" r="5" fill="#ffe3ae"/><circle cx="230" cy="34" r="2" fill="#cae0c9"/>
      <path fill="url(#ws-far)" d="M0 108 76 153 111 136 153 162 206 136 238 157 269 137 310 168 357 137 395 152 462 100 500 129V225H0Z"/>
      <path fill="#d6cc92" opacity=".7" d="M154 162 206 136 184 156 193 155 175 165Z M296 159 269 137 248 153 269 145 277 152 271 144Z M363 140 395 152 404 144 393 147Z"/>
      <path fill="#306463" d="M0 143 122 178 184 169 243 185 292 176 369 162 403 167 500 95V221H0Z"/>
      <path fill="#1d4348" d="M0 99 44 132 77 134 91 155 128 162 163 185 221 200H0ZM268 202 301 189 331 185 374 158 397 164 448 129 471 120 500 87V207Z"/>
      <path fill="url(#ws-lake)" d="M0 199H500V300H0Z"/>
      <path fill="#ffe8a2" d="M213 199H288L238 202 268 204 249 206H283L230 208 266 211H227L255 216H216L235 212 206 209 246 204Z M244 226H275L255 229Z M243 231H258L246 233Z"/>
      <g fill="#153338">
        <path d="M0 137 54 169 79 186 155 193 201 213 94 214 200 229 250 260 316 289H0ZM500 130 459 164 371 175 353 199 302 214 278 215 407 222 345 232 284 256 308 300H500Z"/>
        <path d="M354 185V140L362 138 365 115 368 125V96H375V90H381V133H388V116H393V156H400V141H404V185Z"/>
        <path d="M376 98V64" stroke="#18343e" stroke-width="2"/>
        <path d="M116 169V136H123V105H133V159H147V111H151V154H155V144H164V173Z"/>
      </g>
      <path fill="#ffcb71" d="M369 100H376V104H369Z M374 111H376V126H374Z M390 121H392V127H390Z M149 118H151V122H149Z"/>
      <g fill="#102528">
        <use href="#ws-pine" transform="translate(20 76) scale(3)"/><use href="#ws-pine" transform="translate(58 141) scale(1.5)"/>
        <use href="#ws-pine" transform="translate(78 161)"/><use href="#ws-pine" transform="translate(89 186) scale(.8)"/>
        <use href="#ws-pine" transform="translate(449 115) scale(2.6)"/><use href="#ws-pine" transform="translate(422 176) scale(1.7)"/>
        <use href="#ws-pine" transform="translate(406 206)"/>
        <path d="M0 200 102 235 173 231 242 252 279 285 349 248 436 219 500 167V300H0Z"/>
        <circle cx="201" cy="218" r="4"/>
        <path d="M194 239 197 224Q201 219 206 224L209 243 206 251 202 238 200 249 197 249 198 238Z"/>
      </g>
      <path d="M204 223 220 227 232 224 219 231 204 227Z" fill="#fa995c"/>
      <path d="M21 70H38M29 62V79M464 226H480M472 218V234" stroke="#ffe6ab"/>
    </g>
  </svg>`;
}
