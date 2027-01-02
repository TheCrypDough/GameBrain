import {formatHints,positivePitch} from './screen.mjs';

// Share a vocabulary between individual invitations, team matching and the
// first rehearsal. These phrases describe an outcome, not a new permission.
export const genreTeams=[
  {key:'squad',role:'real-time-strategy-specialist',title:'Direct a squad through a bottleneck',
    terms:['rts','real time strategy','realtime strategy','rts specialist','squad orders','unit formations','group orders'],
    order:'@map-designer squad @test-engineer',
    ask:'Which units should reach the target together, and who can be redirected?',
    check:'Order the same group twice. Block one slot and redirect a single unit. Does every unit have the right destination?'},
  {key:'tactics',role:'turn-based-tactics-specialist',title:'Design a turn-based encounter',
    terms:['turn based tactics','turn based strategy','tactical rpg','tactical combat','turn based combat','turn based game','tactics game','grid combat','tactics specialist','turnbased tactics'],
    order:'@level-designer tactics @playability-specialist',
    ask:'What should a player protect, and which two positions should make them hesitate?',
    check:'Compare the preview to a legal move, a blocked move and a wait. Did only valid actions spend points?'},
  {key:'puzzle',role:'puzzle-designer',title:'Design a puzzle with a fair hint',
    terms:['puzzle','puzzles','logic puzzle','escape room','sliding block','sliding puzzle','puzzle design','puzzle level','puzzle game','puzzler','puzzlers'],
    order:'@gameplay-designer puzzle @playability-specialist',
    ask:'What should a player discover without being told the winning move?',
    check:'Solve from reset, undo the last step and repeat it. Check that the first clue leaves a real choice.'},
  {key:'survival',role:'survival-game-specialist',title:'Balance a survival expedition',
    terms:['survival game','survival games','survival crafting','survival sandbox','survival horror','survival loop','survival specialist','survival mechanics','resource survival'],
    order:'@level-designer survival @playability-specialist',
    ask:'Which supply should run low first, and what can the player sacrifice to come home?',
    check:'Miss the optional supply. Spend the last unit, reload and try the recovery route. Is the next loss predictable?'},
  {key:'runmap',role:'roguelike-specialist',title:'Design a replayable roguelike run',
    terms:['roguelike','roguelikes','roguelites','rogue like','rogue lite','roguelite','procedural dungeon','run based game','permadeath','roguelite specialist'],
    order:'@map-designer runmap @test-engineer',
    ask:'What should surprise the player each run, and what should survive defeat?',
    check:'Replay one seed, resume after a pickup and start a different run. Verify access, rewards and reset.'},
  {key:'racing',role:'racing-game-specialist',title:'Tune a racing sector',
    terms:['racing game','racing sim','driving game','kart racer','kart racing','3d race','3d racer','drivable race','hovercraft racer','hovercraft race','hovercraft racing','hovercraft time trial','race a hovercraft','drive a hovercraft','off road racing','kart time trial','racing time trial','vehicle physics for racing','race track','racing games','driving games','racing specialist','vehicle handling'],
    order:'@level-designer racing @test-engineer',
    ask:'Which corner should be rewarding to master, and what should happen after a missed gate?',
    check:'Run the same corner twice. Miss a gate, reverse through it and reset. Inspect lap eligibility and elapsed time.'}
];

// Match whole phrases. The verb “turn” can describe a camera move and
// a game can appear in a film without needing a production crew of its own.
export const genreRoles=new Map(genreTeams.map(team=>[team.key,team.role]));
export const genres=genreTeams.map(team=>[new RegExp('\\b(?:'+team.terms.map(term=>
  term.replaceAll(' ','[ -]')).join('|')+')\\b','iu'),team]);

export function requestedGenres(brief,ids){
  const words=formatHints(positivePitch(brief));
  return ids.filter(id=>{
    const row=genres.find(([,team])=>team.role===id);
    return !row||row[0].test(words);
  });
}
