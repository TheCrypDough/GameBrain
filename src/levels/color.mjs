import {StudioError} from '../studio-fields.mjs';
import {detailGain,transform} from '../look/grade.mjs';

// A level owns an explicit choice of immutable project version and strength.
// No written direction or user-supplied grades enter the player.
export function chooseColor(looks,p,value){
  if(value===null)return null;
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||
    typeof value.id!=='string'||!Number.isSafeInteger(value.mix)||value.mix<1||value.mix>100)
    throw new StudioError('Choose a look from this project and a strength between 1 and 100.');
  const {id}=looks.open(p,value.id);
  return {id,mix:value.mix};
}

export function levelColor(record,mix=75){
  if(!record)return null;
  const {id,version,look:{grade,palette}}=record;
  return {id,version,mix,grade,palette};
}

// A screen filter avoids reading every game frame back into JavaScript.
// Approximate the display RGB transfer by interpolating a 256-sample neutral
// ramp and adding the original chroma. Spatial film effects stay off.
export function colorRamp(color){
  const detail=detailGain(color.grade),point=transform(color);
  const channels=[[],[],[]],out=[0,0,0];
  for(let i=0;i<256;i++){
    point(i,i,i,out,0);
    for(let c=0;c<3;c++){
      // SVG tables are unsigned. Encode the signed correction in 0..1.
      const value=(out[c]/255+detail*(1-i/255))/(1+detail);
      channels[c].push(+value.toFixed(6));
    }
  }
  return {detail,channels};
}

function colorFilter(color,key,portable){
  const {detail,channels}=colorRamp(color);
  const k=color.mix/100;
  return `<svg width="0" height="0" class="lv-tone-map" aria-hidden="true" focusable="false">
    <defs><filter ${portable?'id="lv-tones"':'data-lv-map-key="'+key+'" data-gain="'+detail+'"'}
      x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer result="correction">
        ${channels.map((ch,i)=>'<feFunc'+'RGB'[i]+' type="table" tableValues="'+ch.join(' ')+'"/>').join('')}
      </feComponentTransfer>
      <feComposite in="SourceGraphic" in2="correction" operator="arithmetic" k1="0"
        k2="${1-k+k*detail}" k3="${k*(1+detail)}" k4="${-k*detail}"/>
    </filter></defs>
  </svg>`;
}

const switcher=`<label class="lv-tone-switch"><input type="checkbox" data-lv-tones checked> Show colors</label>`;

export function colorPanel({saved,projectColor,playerColor},portable,e,base){
  if(portable)return playerColor?`<div class="lv-tones lv-row">
    ${colorFilter(playerColor,'',true)}${switcher}</div>`:'';
  const chosen=saved?.color,rows=[];
  if(chosen)rows.push([chosen,'saved',chosen.id===projectColor?.id?'Saved · current':'Saved']);
  if(projectColor&&projectColor.id!==chosen?.id)rows.push([projectColor,'project','Project']);
  if(!rows.length)return '';
  const selected=chosen?'saved':'';
  return `<div class="lv-tones lv-row" data-lv-color-panel>
    ${rows.map(([color,key])=>colorFilter(color,key,false)).join('')}
    <label>Level colors
      <select data-lv-color>
        <option value="">Original art</option>
        ${rows.map(([record,key,label])=>`<option value="${key}" data-id="${e(record.id)}" data-mix="${record.mix}"${key===selected?' selected':''}>${label} · v${record.version}</option>`).join('')}
      </select>
    </label>
    ${rows.map(([color,key])=>`<svg width="103" height="22" data-lv-palette="${key}" aria-hidden="true" focusable="false">
      ${color.palette.map((hex,i)=>`<rect width="20" height="22" x="${21*i}" rx="2" fill="${e(hex)}"/>`).join('')}
    </svg>`).join('')}
    <label class="lv-tone-range">Strength <output data-lv-strength></output>
      <input type="range" min="1" max="100" value="${chosen?.mix??75}" data-lv-color-mix>
    </label>
    ${switcher}
    <a data-lv-color-link href="${base}/look" target="_blank" rel="noopener">Look Studio ↗</a>
    <span class="ac-hint" data-lv-color-tip></span>
  </div>`;
}
