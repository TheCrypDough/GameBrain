import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {playerScript} from '../portable-world.mjs';
import {openingDocument} from './first-document.mjs';

let cached;
export async function blankOpening(){
  if(cached)return cached;
  const dir=fileURLToPath(new URL('../',import.meta.url));
  const files=['production/plan.mjs',...['first-offline','first-controls','first-document','first-page','first-file',
    'first-look','first-player','first-picture','scene','rehearsal'].map(name=>'story-lab/'+name+'.mjs')];
  const body=await playerScript(dir,files,'story-lab/first-offline.mjs');
  const code=body.replace(/\r\n?/gu,'\n');
  const signature=createHash('sha256').update(code).digest('base64');
  const styles=await Promise.all(['first-paper','first-look'].map(name=>readFile(new URL('./'+name+'.css',import.meta.url),'utf8')));
  cached=Buffer.from(openingDocument({css:styles.join('\n').replace(/\r\n?/gu,'\n'),code,signature}));
  return cached;
}
