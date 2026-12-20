import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {timeline,formats} from './board.mjs';
import {fontHash} from './fonts.mjs';

export const hash=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
const scripts=await Promise.all(['./board.mjs','./picture.mjs','./art.mjs'].map(path=>readFile(new URL(path,import.meta.url),'utf8')));
export const renderer=hash([1,fontHash,...scripts.map(x=>x.replace(/\r\n/g,'\n'))]);
// Only inputs that can change the picture of this shot belong in its key.
// The store separately checks project, campaign, approval, pins and file bytes.
export function signatures(saved,format,runtime){
  const {plan:b,assets}=saved;
  const shared=[renderer,runtime,format,formats[format],b.type,b.brand,b.ink,b.accent,b.motif,b.mark,b.symbol,
    assets.logo?.sha256,assets.art?.sha256];
  return timeline(b).map(s=>{
    const specific=s.number===1?[b.hook]:s.number===2?[b.counter,b.unit,b.rise,b.settle]:[b.title,b.action];
    return hash([shared,s.number,s.start,s.end,specific]);
  });
}
export const motionModules=['board.mjs','art.mjs','picture.mjs'];
