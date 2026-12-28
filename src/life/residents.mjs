import {defaultFigure} from '../figure/recipe.mjs';

// The animated browser residents and the editable Godot kit share their
// proportions, clothing and materials. Their names belong to the rules.
export function residentFigure(i){
  return i?{...defaultFigure,body:'line',suit:'knit',fabric:'#26b8b1',trim:'#b9fbd8',pants:'#233968',
    look:{...defaultFigure.look,skin:'walnut',hair:'ink',cut:'braid',face:'heart',detail:'brass'}}:
    {...defaultFigure,suit:'rally',fabric:'#ec4d25',trim:'#ffd480',look:{...defaultFigure.look,hair:'copper'}};
}
