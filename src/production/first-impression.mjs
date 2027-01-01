import {createHash} from 'node:crypto';

// Only a saved invitation and a per-draft matching code leave Studio.
// The code helps the owner find the right draft. It is not a signature.
export function readerCode({id,positioning}){
  return createHash('sha256').update(JSON.stringify(['first-impression-v1',id,positioning])).digest('hex').slice(0,32);
}

const digest=body=>"'sha256-"+createHash('sha256').update(body).digest('base64')+"'";
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function readAlone(){
  const byId=id=>document.getElementById(id);
  const words=byId('words'),reply=byId('reply'),answer=byId('answer'),why=byId('why'),status=byId('status');
  const code=document.body.dataset.code;
  function show(next){
    words.hidden=next;
    reply.hidden=!next;
    byId('step').textContent=next?'02 / 02':'01 / 02';
    (next?answer:byId('invitation')).focus();
  }
  byId('continue').onclick=()=>show(true);
  byId('back').onclick=()=>show(false);
  const clear=()=>{
    answer.value=why.value=status.textContent='';
    show(false);
  };
  byId('clear').onclick=clear;
  window.addEventListener('pagehide',clear);
  answer.oninput=why.oninput=()=>{status.textContent='';};
  byId('save').onclick=()=>{
    if(!answer.value.trim()){
      status.textContent='Write your impression first, or clear the page to leave without saving.';
      answer.focus();
      return;
    }
    const data={type:'gamebrain-reader-v1',code,answer:answer.value.trim(),why:why.value.trim()};
    const a=document.createElement('a');
    const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});
    a.href=URL.createObjectURL(blob);
    a.download='my-reply-'+code.slice(0,8)+'.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    status.textContent='Check Downloads for '+a.download+'. Share the file with the creator if you choose. Nothing was sent.';
  };
}

const css=`
*{box-sizing:border-box}
[hidden]{display:none!important}
:root{background:#f9f5ea;color:#212d29;font:17px/1.5 system-ui,sans-serif}
body{margin:0}
main{max-width:43rem;margin:auto;padding:clamp(16px,5vw,48px)}
header{display:flex;justify-content:space-between;gap:1em;padding-block:1rem;border-bottom:2px solid;font-size:.8rem;font-weight:670;letter-spacing:.055em;text-transform:uppercase}
h1{font:normal clamp(1.75rem,5vw,3rem)/1.12 Georgia,serif;letter-spacing:-.03em;text-wrap:balance}
#invitation{white-space:pre-wrap;overflow-wrap:anywhere;font:normal clamp(1.55rem,5vw,2.65rem)/1.3 Georgia,serif;margin:1.6em 0;letter-spacing:-.018em;outline:none}
p{max-width:56ch}
footer,#status,small{color:#46564d;font-size:.88rem}
footer{margin-top:2rem;border-top:1px solid #a7aaa0;padding-top:1rem}
label{display:block;margin-bottom:1.15rem;font-weight:620}
textarea{display:block;max-width:100%;width:100%;font:400 1rem/1.5 system-ui,sans-serif;background:#fffdf7;color:inherit;border:1px solid #59645a;border-radius:6px;padding:.65em;margin-block:.4em;resize:vertical}
button{color:#163d32;border:1px solid;background:transparent;border-radius:6px;min-height:46px;padding:.6rem .9rem;font:620 .94rem system-ui;cursor:pointer}
button.primary{background:#164c3f;border-color:#164c3f;color:white}
button:hover{box-shadow:0 0 0 2px #aebbb1}
.actions{display:flex;gap:.6rem;flex-wrap:wrap}
button:focus-visible,textarea:focus-visible{outline:3px solid #c75122;outline-offset:3px}
`.replaceAll('\r\n','\n');

export function readerFile(draft){
  const code=readerCode(draft);
  const js=('('+readAlone.toString()+')()').replaceAll('\r\n','\n');
  const policy=`default-src 'none'; base-uri 'none'; form-action 'none'; script-src ${digest(js)}; style-src ${digest(css)}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>First impression</title><style>${css}</style></head>
<body data-code="${code}"><main>
  <header>First impression <span id="step">01 / 02</span></header>
  <section id="words">
    <h1>Read this once.</h1>
    <p id="invitation" dir="auto" tabindex="-1">${escape(draft.positioning)}</p>
    <button id="continue" class="primary">I’ve read it →</button>
    <noscript><p>Open this file in a browser with JavaScript to save a reply.</p></noscript>
  </section>
  <section id="reply" hidden>
    <h1>What came to mind?</h1>
    <label>What would you expect to happen next?
      <textarea id="answer" dir="auto" rows="4" maxlength="480" autocomplete="off" required></textarea>
    </label>
    <label>Which words gave you that impression? <small>Optional</small>
      <textarea id="why" dir="auto" rows="2" maxlength="240" autocomplete="off"></textarea>
    </label>
    <p>Leave out names and private details. The reply file includes your answers and a code for this invitation.</p>
    <div class="actions"><button class="primary" id="save">Save my reply</button>
      <button id="back">Read again</button><button id="clear">Clear and restart</button></div>
    <p role="status" id="status"></p>
  </section>
  <footer>This page works offline. It sends nothing. Return a saved reply to the creator only if you want to.</footer>
</main><script>${js}</script></body></html>`;
}
