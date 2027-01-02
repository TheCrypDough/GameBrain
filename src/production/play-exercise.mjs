import {levelKind} from '../levels/kinds.mjs';
import {studies} from '../rule-lab/checks.mjs';

// A specialist chooses a setting and a type of test. The editor supplies
// the rule. The second exercise looks for a boundary or a failure case.
const boundaries={
  scroll:{
    route:'Stop just before a gap. Is the landing visible before you jump?',
    rise:'Jump from under the lowest ceiling. Can you still control the landing?',
    edge:'Try waiting a little longer before jumping. Can you tell when it is too late?',
    flags:'Pass a checkpoint and miss the next jump. Where do you come back?'
  },
  quest:{
    cost:'Start as a maker. Check the price before and after collecting one more resource.',
    favor:'Try the offer as an envoy with one less gift than usual. Does the cost change?',
    memory:'Leave and come back. Can you identify the outcome without reading the dialogue again?',
    gateXP:'Try leaving just before earning the last point you need. What explains the refusal?'
  },
  shooter:{
    fov:'Put a target at the top edge of the screen. Without zooming, compare how much you can see.',
    motion:'Follow a moving target until it changes direction. With motion off, compare a stationary shot.',
    recharge:'Try a second shot immediately. Can you tell when it will fire again?',
    reticle:'Aim at the brightest and darkest parts of the course. Is the mark still easy to find?'
  },
  stealth:{
    guards:'Stay hidden for one full patrol. Does each guard return to the same crossing?',
    range:'Wait around a corner. Does a wall still stop detection at close range?',
    noise:'Stay out of sight. Cross the same open path quietly, then run. When does a guard start searching?',
    exposure:'Leave sight just before detection, then reappear. Can you tell whether suspicion changed?'
  },
  life:{
    hour:'Miss the planned meeting by one hour. Can you see who changed plans?',
    priority:'Give two people competing requests. Change the order and check who waits.',
    outage:'Visit the room just before and just after the closure. Compare with no closure.',
    retry:'Miss a late appointment. Will the next attempt fit before the day ends?'
  },
  voxel:{
    biome:'Find the edge of the path at the water. Are the two surfaces distinct?',
    canopy:'Turn away from the trail and back. Can you see the next lamp through the trees?',
    horizon:'Walk across a chunk boundary. Does a distant landmark appear or disappear too late?'
  },
  puzzle:{target:'Press the same switch twice. Does the board return to its starting state?'},
  tactics:{
    budget:'Preview both exits before committing. Is Take this route available only when you can afford the steps?',
    warning:'Compare the destination on each route with the storm cell. Does the warning depend on where the turn ends?'
  },
  squad:{
    lanes:'Advance once. Which units are still waiting and which have already crossed?',
    delay:'As the first unit crosses, check that its recall option disappears. Watch the wait after your order.'
  },
  survival:{
    stock:'Skip the purchase. Count what is left on arrival. Would one unit less still cover the last leg?',
    price:'Buy the item. When can you first tell whether the remaining stock will cover the last leg?'
  },
  runmap:{
    rooms:'At the end, start the next run. What is still in the bag after the room count resets?',
    seed:'Find the key, then use Reload before opening the lock. Does the key return in the same room?'
  },
  racing:{gates:'Approach the last gate from the wrong direction. What tells you the lap is still open?'}
};

export function playExercise({genre,kind},change){
  const {field,check}=change;
  const fact=kind==='rules'?studies[genre].help:
    Object.values(levelKind(genre).contract.forms).flat().find(row=>row[0]===field)[3].split(' Pick ')[0];
  return {fact,first:check,boundary:boundaries[genre][field]};
}
