import {clocks,tape} from './tape.mjs';
import {accumulate,quantize,steps} from './modulation.mjs';

export function mount(name){tape(name);return {name,clock:0,level:0,step:1,switched:false,looked:false,events:[]};}
export function change(state,step){
  if(!steps.includes(step))throw new RangeError('Use a step size of 1, 2 or 4.');
  if(state.step===step)return state;
  if(state.clock>=clocks)throw new RangeError('The tape has finished.');
  if(state.clock>0&&state.switched)throw new RangeError('The tape has already used its one live step change.');
  return {...state,step,switched:state.clock>0,events:[...state.events,{kind:'step',clock:state.clock,step}]};
}
export function look(state){
  const source=tape(state.name);
  if(!source.sealed||state.looked||state.clock!==8)throw new RangeError('The sealed look-ahead gate is available once at clock 8.');
  return {...state,looked:true,events:[...state.events,{kind:'look',clock:8,observed:source.samples[8]}]};
}
export function send(state){
  if(state.clock>=clocks)throw new RangeError('The tape has finished.');
  const target=tape(state.name).samples[state.clock],bit=quantize(state.level,target);
  const level=accumulate(state.level,bit,state.step);
  return {...state,clock:state.clock+1,level,events:[...state.events,{kind:'bit',clock:state.clock,bit,target}]};
}
export function visible(state){
  const {sealed,samples}=tape(state.name);
  return samples.map((sample,clock)=>!sealed||clock<state.clock||clock===8&&state.looked?sample:null);
}
