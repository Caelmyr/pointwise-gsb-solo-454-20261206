import {clocks,tape,sleeveTape} from './tape.mjs';
import {accumulate,quantize,steps} from './modulation.mjs';

export function mount(name){tape(name);return {name,clock:0,level:0,step:1,switched:false,looked:false,events:[]};}
export function mountSealed(serial){sleeveTape(serial);return {serial,clock:0,level:0,step:1,switched:false,looked:false,events:[]};}
export function sourceOf(state){return state.serial?sleeveTape(state.serial):tape(state.name);}
export function change(state,step){
  if(!steps.includes(step))throw new RangeError('Use a step size of 1, 2 or 4.');
  if(state.step===step)return state;
  if(state.clock>=clocks)throw new RangeError('The tape has finished.');
  if(state.clock>0&&state.switched)throw new RangeError('The tape has already used its one live step change.');
  return {...state,step,switched:state.clock>0,events:[...state.events,{kind:'step',clock:state.clock,step}]};
}
export function look(state){
  const source=sourceOf(state);
  if(!source.sealed||state.looked||state.clock!==8)throw new RangeError('The sealed look-ahead gate is available once at clock 8.');
  return {...state,looked:true,events:[...state.events,{kind:'look',clock:8,observed:source.samples[8]}]};
}
export function send(state){
  if(state.clock>=clocks)throw new RangeError('The tape has finished.');
  const target=sourceOf(state).samples[state.clock],bit=quantize(state.level,target);
  const level=accumulate(state.level,bit,state.step);
  return {...state,clock:state.clock+1,level,events:[...state.events,{kind:'bit',clock:state.clock,bit,target}]};
}
export function visible(state){
  const {sealed,samples}=sourceOf(state);
  return samples.map((sample,clock)=>!sealed||clock<state.clock||clock===8&&state.looked?sample:null);
}
