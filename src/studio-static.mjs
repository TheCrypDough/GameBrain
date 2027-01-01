import {createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {brotliCompress,constants,gzip} from 'node:zlib';

// Vendor code can be large. Load it once when that editor is first opened.
export function staticScript(load){
  let prepared;
  return async(request,response)=>{
    prepared??=load().then(bytes=>staticText(bytes)).catch(error=>{
      prepared=undefined;
      throw error;
    });
    const send=await prepared;
    return send(request,response);
  };
}

const brotli=promisify(brotliCompress),gzipText=promisify(gzip);
const encode={
  br:data=>brotli(data,{params:{[constants.BROTLI_PARAM_QUALITY]:4,[constants.BROTLI_PARAM_MODE]:constants.BROTLI_MODE_TEXT}}),
  gzip:data=>gzipText(data,{level:5})
};

// RFC 9110 `12.5.3. Honor exclusions, including an explicit veto with a
// wildcard. Without a preference send the original source.
function choose(header,size){
  if(!header)return 'identity';
  const weights=new Map();
  for(const part of header.toLowerCase().split(',')){
    const match=/^\s*(gzip|br|identity|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?|\.\d{1,3})\s*)?$/u.exec(part);
    if(match)weights.set(match[1],Number(match[2]??1));
  }
  const quality=name=>weights.get(name)??weights.get('*')??0;
  const plain=weights.get('identity')??(weights.get('*')===0?0:1);
  const best=quality('br')>=quality('gzip')?'br':'gzip';
  if(!quality(best))return plain?'identity':null;
  if(plain&&(size<1024||weights.get('identity')>quality(best)))return 'identity';
  return best;
}

// Only construct these handlers for the fixed code and styles shipped with
// Studio. No URL-derived cache keys, rendered pages, project data or media.
// Concurrent requests share the same encode. Each source retains at most
// one compressed buffer per codec, regardless of query strings or clients.
export function staticText(source,css=false,{store=true}={}){
  const length=Buffer.byteLength(source);
  const prepared=new Map();
  let tag;
  return async(request,response)=>{
    const codec=choose(request.headers['accept-encoding'],length);
    response.setHeader('Vary','Accept-Encoding');
    if(!codec){
      response.writeHead(406);
      return response.end();
    }
    response.setHeader('Content-Type',(css?'text/css':'text/javascript')+'; charset=utf-8');
    if(store&&!request.url.includes('?')){
      // A weak validator covers the same source in each transfer encoding.
      tag??='"'+createHash('sha256').update(source).digest('base64url')+'"';
      response.setHeader('ETag','W/'+tag);
      response.setHeader('Cache-Control','private, no-cache, must-revalidate');
      const check=request.headers['if-none-match'];
      if(check&&(check.trim()==='*'||check.split(',').some(value=>value.trim().replace(/^W\//u,'')===tag))){
        response.writeHead(304);
        return response.end();
      }
    }
    if(codec==='identity'){
      response.setHeader('Content-Length',length);
      return response.end(source);
    }
    if(!prepared.has(codec))prepared.set(codec,encode[codec](source).catch(error=>{
      prepared.delete(codec);
      throw error;
    }));
    const body=await prepared.get(codec);
    response.setHeader('Content-Encoding',codec);
    response.setHeader('Content-Length',body.length);
    return response.end(body);
  };
}
