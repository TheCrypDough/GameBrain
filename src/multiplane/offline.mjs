import {playScene} from './play.mjs';

const root=document.querySelector('[data-play-scene]');
try{
  const game=JSON.parse(root.dataset.playScene),pictures=[];
  root.removeAttribute('data-play-scene');
  for(const image of game.pictures){
    const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
    pictures.push(await createImageBitmap(new Blob([bytes],{type:'image/png'})));
  }
  for(const clip of Object.values(game.drawings)){
    if(Object.hasOwn(clip,'picture'))clip.image=pictures[clip.picture];
    else clip.pictures=pictures;
  }
  delete game.pictures;
  playScene(root).ready(game);
  root.querySelector('[data-scene=start]').disabled=false;
}catch{
  root.querySelector('[data-scene=message]').textContent='Could not open this scene. Use a fresh export in a modern browser.';
}
