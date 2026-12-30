import {scriptBlocks} from './format.mjs';
import {StudioError} from '../studio-fields.mjs';

const xml=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&apos;');

// Export only the visible typed paragraphs. Neither document carries
// chapter text, direction notes, project identifiers or model instructions.
function fdx(blocks){
  const lines=blocks.map(({type,text})=>`    <Paragraph Type="${type}"><Text>${xml(text)}</Text></Paragraph>`);
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<FinalDraft DocumentType="Script" Template="No" Version="3">
  <Content>
${lines.join('\n')}
  </Content>
</FinalDraft>
`;
}

function fountain(blocks){
  const lines=[];
  for(const {type,text} of blocks){
    // Keep ordinary writing out of Fountain notes and boneyards. Escape
    // the original slashes in the same pass, before adding syntax markers.
    const literal=text.replace(/\\|[*_]|\[{2,}|\]{2,}/gu,value=>[...value].map(ch=>'\\'+ch).join(''));
    const prefix={'Scene Heading':'.',Character:'@',Transition:'>',Action:'!'}[type];
    if(prefix&&lines.length)lines.push('');
    lines.push((prefix??'')+literal);
  }
  return lines.join('\n')+'\n';
}

export function scriptDownload(script,format){
  if(!['fdx','fountain'].includes(format))throw new StudioError('Choose a screenplay file.');
  const blocks=scriptBlocks(script.scenes);
  if(blocks.some(x=>!x.text))throw new StudioError('Complete any empty screenplay elements before exporting.');
  return {type:format==='fdx'?'application/xml':'text/plain',filename:'screenplay-v'+script.version+'.'+format,
    body:format==='fdx'?fdx(blocks):fountain(blocks)};
}
