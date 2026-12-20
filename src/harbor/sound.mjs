// Short tuned brass and glass cues. Start only in response to a user gesture.
export function sound(button){
  let audio,on=false;
  const notes={light:[392,587,784],recover:[330,392,494,659],pass:[659,587],flare:[294,440,880],
    home:[262,330,392,523,784],flooded:[294,247,185,147],move:[196,247]};
  function play(key){
    if(!on||audio.state!=='running'||document.hidden)return;
    const start=audio.currentTime+.03;
    (notes[key]||notes.move).forEach((hz,i)=>{
      const wave=audio.createOscillator(),gain=audio.createGain(),at=start+i*.1;
      wave.type=key==='light'||key==='recover'?'sine':'triangle';
      wave.frequency.setValueAtTime(hz*.994,at);
      wave.frequency.linearRampToValueAtTime(hz,at+.055);
      gain.gain.setValueAtTime(.0001,at);
      gain.gain.exponentialRampToValueAtTime(.064,at+.03);
      gain.gain.exponentialRampToValueAtTime(.0001,at+.62);
      wave.connect(gain).connect(audio.destination);
      wave.start(at);wave.stop(at+.65);
    });
  }
  button.onclick=async()=>{
    try{
      audio??=new AudioContext();
      if(!on)await audio.resume();
      else await audio.suspend();
      on=!on;
      button.setAttribute('aria-pressed',String(on));
      button.textContent=on?'Sound on':'Sound off';
      if(on)play('light');
    }catch{button.disabled=true;button.textContent='Sound unavailable'}
  };
  return play;
}
