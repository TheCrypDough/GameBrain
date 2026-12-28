import * as shooter from '../range/track.mjs';
import {rangeForms,rangeShapes,rangeSetting} from '../range/roles.mjs';
import * as scroll from './track.mjs';
import * as stealth from '../patrol/track.mjs';
import {platformForms,platformShapes,platformSetting} from './roles.mjs';
import {patrolForms,patrolShapes,patrolSetting} from '../patrol/roles.mjs';

const kinds={
  shooter:{...shooter,player:'shooter',contract:{forms:rangeForms,shapes:rangeShapes,setting:rangeSetting},
    tryIt:'Move, aim and light all the beacons, then walk to the exit. Try a steady camera and adjust look speed.'},
  scroll:{...scroll,player:'levels',contract:{forms:platformForms,shapes:platformShapes,setting:platformSetting},
    tryIt:'Try the jumps, the last checkpoint and the gate.'},
  stealth:{...stealth,player:'stealth',contract:{forms:patrolForms,shapes:patrolShapes,setting:patrolSetting},
    tryIt:'Collect every key, break sight and try a decoy before heading to the exit.'}
};
export const genreOf=data=>data?.genre==='stealth'||data?.genre==='shooter'?data.genre:'scroll';
export const levelKind=key=>Object.hasOwn(kinds,key)?kinds[key]:null;
