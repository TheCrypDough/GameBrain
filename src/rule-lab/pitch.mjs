import {positivePitch} from '../workspace/screen.mjs';
import {challenge,challenges,playable} from './starter.mjs';
import {defaults} from './checks.mjs';
import {editions} from './play.mjs';

export const tips={
  racing:'Pick the lane marked A. Miss the next gate and see how the clock reacts.',
  puzzle:'Press a switch twice. Notice which lights change together.',
  tactics:'Check where you end your turn. You can pass through a dangerous tile.',
  squad:'Try moving two units at once. Who will still be close enough to recall?',
  survival:'Buy the item, then try saving your supplies for the return trip.',
  runmap:'Reload after finding the key. What changes when you start a new run?'
};
const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const number='(?<![\\w.-])(0|[1-9]\\d{0,5}|'+words.join('|')+')[ -]';
function amount(source,unit,min,max){
  const match=new RegExp(number+'(?:'+unit+')\\b','iu').exec(source);
  if(!match)return null;
  const n=/^\d/u.test(match[1])?Number(match[1]):words.indexOf(match[1].toLowerCase());
  return n>=min&&n<=max?n:null;
}

export function challengeSetup(key,brief){
  const source=positivePitch(brief);
  const s=playable(key,defaults(key)).settings;
  let detail;
  switch(key){
    case 'racing':{
      s.gates=amount(source,'gates?|checkpoints?',2,10)??s.gates;
      detail=s.gates+' gates · Timed lap';
      break;
    }
    case 'puzzle':{
      const n=amount(source,'lamps?|lights?|switches?',2,12);
      if(n&&n!==s.initial.length){
        s.initial='0'.repeat(n);
        s.target='1'.repeat(n);
        s.wiring=Array.from({length:n},(_,i)=>'0'.repeat(i)+(i===n-1?'1':'11'+'0'.repeat(n-i-2))).join(' ');
      }
      detail=s.initial.length+' lights · Match the goal';
      break;
    }
    case 'tactics':{
      s.budget=amount(source,'(?:move|movement|action) points?',1,16)??s.budget;
      detail=s.budget+(s.budget===1?' move point':' move points')+' · One turn';
      break;
    }
    case 'squad':{
      s.units=amount(source,'units?|soldiers?',2,12)??s.units;
      s.recall=Math.min(s.units,s.recall);
      s.crossed=Math.min(s.crossed,s.recall-1);
      detail=s.units+' units · Recall one';
      break;
    }
    case 'survival':{
      s.stock=amount(source,'supplies|rations?|starting units?',0,99)??s.stock;
      detail=s.stock+' in stock · Three legs';
      break;
    }
    case 'runmap':{
      s.rooms=amount(source,'rooms?',4,12)??s.rooms;
      const seed=/\bseed\s+([1-9]\d{0,5})\b(?![.-]\d)/iu.exec(source);
      if(seed)s.seed=Number(seed[1]);
      detail=s.rooms+' rooms · Seed '+s.seed;
      break;
    }
  }
  return {...challenge(key,s),summary:editions[key][0]+' · '+detail,label:challenges[key]};
}
