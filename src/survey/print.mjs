const paper=document.querySelector('.sv-paper [data-print]');
if(paper&&typeof window.print==='function'){
  paper.onclick=()=>window.print();
  paper.hidden=false;
}
