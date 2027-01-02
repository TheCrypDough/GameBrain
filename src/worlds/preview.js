(()=>{
  const story=document.getElementById('story');
  const movie=document.getElementById('picture');
  const game=document.getElementById('game');
  const ways=document.querySelectorAll('[data-way]');
  function show(mode){
    const play=mode==='play';
    for(const button of ways)button.setAttribute('aria-pressed',String(button.dataset.way===mode));
    movie.pause();
    story.hidden=play;
    story.dataset.mode=mode;
    game.hidden=!play;
    window.scrollTo(0,0);
    if(mode==='watch'){
      movie.focus({preventScroll:true});
      movie.play().catch(()=>{});
    }
    if(play)document.querySelector('#switches:not([hidden]) button:not(:disabled),#action:not(:disabled)')?.focus({preventScroll:true});
  }
  for(const button of ways)button.onclick=()=>show(button.dataset.way);
  document.getElementById('enter').onclick=()=>show('play');
  // Preserve the current switch positions when revisiting the page or clip.
  window.addEventListener('keydown',event=>{
    if(game.hidden&&/^[abc]$/i.test(event.key))event.stopPropagation();
  },true);
  const end=document.getElementById('epilogue');
  if(end){
    const yard=document.getElementById('yard');
    new MutationObserver(()=>{
      end.hidden=!yard.classList.contains('dawn');
      if(!end.hidden&&!game.hidden)end.scrollIntoView({block:'nearest'});
    }).observe(yard,{attributes:true,attributeFilter:['class']});
  }
})();
