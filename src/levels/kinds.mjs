import * as quest from '../quest/track.mjs';
import {questForms,questShapes,questSetting} from '../quest/roles.mjs';
import * as voxel from '../voxel/track.mjs';
import {problem as islandCheck} from '../voxel/walk.mjs';
import {voxelForms,voxelShapes,voxelSetting} from '../voxel/roles.mjs';
import * as life from '../life/track.mjs';
import {lifeForms,lifeShapes,lifeSetting} from '../life/roles.mjs';
import * as shooter from '../range/track.mjs';
import {rangeForms,rangeShapes,rangeSetting} from '../range/roles.mjs';
import * as scroll from './track.mjs';
import * as stealth from '../patrol/track.mjs';
import {platformForms,platformShapes,platformSetting} from './roles.mjs';
import {patrolForms,patrolShapes,patrolSetting} from '../patrol/roles.mjs';

const kinds={
  quest:{...quest,player:'quest',contract:{forms:questForms,shapes:questShapes,setting:questSetting},
    tryIt:'Decline the offer, craft or recruit, choose a cause and return twice. Check the reward and the ending.'},
  voxel:{...voxel,problem:islandCheck,player:'voxel',contract:{forms:voxelForms,shapes:voxelShapes,setting:voxelSetting},
    tryIt:'Follow three lights to the gate. Cross a chunk boundary twice and check that edited blocks still support a landing.'},
  life:{...life,player:'life',contract:{forms:lifeForms,shapes:lifeShapes,setting:lifeSetting},
    tryIt:'Try a missed meeting, restore both schedules from a play save and check the next room reservation.'},
  shooter:{...shooter,player:'shooter',contract:{forms:rangeForms,shapes:rangeShapes,setting:rangeSetting},
    tryIt:'Move, aim and light all the beacons, then walk to the exit. Try a steady camera and adjust look speed.'},
  scroll:{...scroll,player:'levels',contract:{forms:platformForms,shapes:platformShapes,setting:platformSetting},
    tryIt:'Try the jumps, the last checkpoint and the gate.'},
  stealth:{...stealth,player:'stealth',contract:{forms:patrolForms,shapes:patrolShapes,setting:patrolSetting},
    tryIt:'Collect every key, break sight and try a decoy before heading to the exit.'}
};
export const genreOf=data=>data?.genre==='quest'||data?.genre==='voxel'||data?.genre==='life'||data?.genre==='stealth'||data?.genre==='shooter'?data.genre:'scroll';
export const levelKind=key=>Object.hasOwn(kinds,key)?kinds[key]:null;
