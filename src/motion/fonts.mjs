// Serve only these exact Fontsource files, both under the SIL OFL 1.1.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const font=(name,weight)=>new URL(import.meta.resolve('@fontsource/'+name+'/files/'+name+'-latin-'+weight+'-normal.woff2'));
const serif=font('fraunces',700),sans=font('barlow-condensed',700);
const files=new Map([
  ['/motion/editorial.woff2',serif],['/motion/poster.woff2',sans],
  ['/motion/editorial-license.txt',new URL('../LICENSE',serif)],['/motion/poster-license.txt',new URL('../LICENSE',sans)]
]);
export const fontUrls=[...files.keys()];
export const fontHash=createHash('sha256').update(await readFile(serif)).update(await readFile(sans)).digest('hex');
export async function readFont(path){
  if(!files.has(path))throw Error('Unknown typeface.');
  return readFile(files.get(path));
}
