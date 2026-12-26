// Fixed, offline enhancement. The book, links and print styles also work
// with scripting off. Only keep the visible line during a change of type size.
const large=document.querySelector('#large');
const main=document.querySelector('main');
const tools=document.querySelector('.tools');

function visibleLine(){
  const x=innerWidth/2,y=tools.getBoundingClientRect().bottom+28;
  const point=document.caretPositionFromPoint?.(x,y);
  const range=point?document.createRange():document.caretRangeFromPoint?.(x,y);
  if(point){
    range.setStart(point.offsetNode,point.offset);
    range.collapse(true);
  }
  if(range&&main.contains(range.startContainer)&&range.getBoundingClientRect().height)return range;
  const element=document.elementFromPoint(x,y);
  return main.contains(element)?element:null;
}

document.documentElement.classList.add('sizing');
function resizeText(){
  const line=scrollY>0?visibleLine():null;
  const top=line?.getBoundingClientRect().top;
  document.documentElement.classList.toggle('large',large.checked);
  if(line)scrollBy(0,line.getBoundingClientRect().top-top);
}
large.addEventListener('change',resizeText);
resizeText();
