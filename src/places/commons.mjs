import { photoLimit } from '../splats/photo-worker.mjs';

export const formats={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
export const details={
  prop:'imageinfo',iiprop:'url|timestamp|size|mime|sha1|extmetadata',iiurlwidth:'330',
  iiextmetadatafilter:'Artist|Credit|LicenseUrl|LicenseShortName|Restrictions|AttributionRequired|UsageTerms|Attribution'
};
const safeUrl=(s,hosts,prefix)=>{
  const url=typeof s==='string'&&s.length<=2048&&URL.parse(s);
  if(!url||url.protocol!=='https:'||!hosts.includes(url.hostname)||url.port||url.username||url.password||
    !url.pathname.startsWith(prefix)||/%(?:2f|5c|00)/iu.test(url.pathname))return '';
  return url.origin+url.pathname;
};
const commonUrl=(s,thumbnail=false)=>{
  const base='/wikipedia/commons/';
  const url=safeUrl(s,thumbnail?['thumb.wikimedia.org','upload.wikimedia.org']:['upload.wikimedia.org'],base);
  if(!url)return '';
  const shape=thumbnail?/^thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+\/\d+px-[^/]+$/u:/^[0-9a-f]\/[0-9a-f]{2}\/[^/]+$/u;
  const path=new URL(url).pathname.slice(base.length);
  return shape.test(path)&&/\.(?:jpe?g|png|webp)$/iu.test(path)?url:'';
};
const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ','#039':"'",'#39':"'"};
export function plain(value,max=180){
  if(typeof value!=='string')return '';
  return value.slice(0,12288).replace(/<[^>]*>/gu,' ').replace(/&(amp|quot|apos|lt|gt|nbsp|#0?39);/gu,(_,k)=>entities[k])
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\s]+/gu,' ').trim().slice(0,max);
}

export function photoEntry(row){
  const i=row?.imageinfo?.[0];
  if(!i||!Number.isSafeInteger(row.pageid)||row.pageid<1||row.ns!==6||
    typeof row.title!=='string'||!row.title.startsWith('File:')||!Object.hasOwn(formats,i.mime))return null;
  const source=safeUrl(i.descriptionurl,['commons.wikimedia.org'],'/wiki/File:');
  const original=commonUrl(i.url),thumbnail=commonUrl(i.thumburl,true);
  if(!source||!original||![i.width,i.height,i.size].every(n=>Number.isSafeInteger(n)&&n>0))return null;
  const meta=(key,max)=>plain(i.extmetadata?.[key]?.value,max);
  const artist=meta('Artist',200),license=meta('LicenseShortName',100);
  const licenseUrl=safeUrl(i.extmetadata?.LicenseUrl?.value,['creativecommons.org','www.creativecommons.org'],'/');
  const restrictions=meta('Restrictions',300);
  const recognized=/^(?:CC0(?: 1.0)?|Public domain|CC BY(?:-SA)? [1234]\.[05])$/iu.test(license);
  const comfortable=i.width*i.height<=24_000_000&&i.size<=photoLimit&&Math.min(i.width,i.height)>=32&&
    Math.max(i.width/i.height,i.height/i.width)<=4;
  const importable=!!(recognized&&comfortable&&artist&&/^[a-f0-9]{40}$/u.test(i.sha1));
  const publicData={pageId:row.pageid,title:plain(row.title.slice(5),260),width:i.width,height:i.height,
    size:i.size,mime:i.mime,sha1:plain(i.sha1,40),timestamp:plain(i.timestamp,48),artist,credit:meta('Credit',260),
    attribution:meta('Attribution',260),license,licenseUrl,restrictions,terms:meta('UsageTerms',280),
    source,importable,preview:!!thumbnail,
    explanation:importable?'':comfortable?'Check credit and terms on Commons. Import manually if cleared.':
      'Outside photo limits. Check the source page for a suitable version.'};
  return {original,thumbnail,publicData};
}
