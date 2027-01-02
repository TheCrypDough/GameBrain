// Shared by the decision form and the private player. Only positions and
// viewing controls travel. Resolve file, trim and title on the named board.
const percent=value=>/^(?:100|[1-9]?\d)$/u.test(value);
const offset=value=>/^(?:0|[1-9]\d{0,8})$/u.test(value);
const number=value=>/^[1-9]\d{0,5}$/u.test(value);
export function validLens([mode,mix,x,y]){
  return ['pair','wipe','blend','difference'].includes(mode)&&percent(mix)&&
    ((x==='-'&&y==='-')||(mode!=='pair'&&percent(x)&&percent(y)));
}
export function readView(token){
  if(typeof token!=='string'||token.length>64)return;
  const [a,b,t,u,...lens]=token.split('/');
  if(!number(a)||!number(b)||a===b||!offset(t)||!offset(u)||lens.length!==4||!validLens(lens))return;
  return {a,b,t:+t,u:+u,lens};
}
export function viewLabel({a,b,t,u,lens}){
  const seconds=n=>(n/1000).toFixed(3)+'\u202fs';
  const mode=lens[0][0].toUpperCase()+lens[0].slice(1);
  return 'Shot '+a+' +'+seconds(t)+' → Shot '+b+' +'+seconds(u)+' · '+mode+(lens[2]!=='-'?' 2×':'');
}
