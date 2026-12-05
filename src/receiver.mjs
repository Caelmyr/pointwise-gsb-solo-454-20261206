import {accumulate,steps} from './modulation.mjs';

export function receive(events){
  let step=1,level=0;
  const track=[];
  for(const event of events){
    if(event.clock!==track.length)throw new RangeError('A clock record is out of sequence.');
    if(event.kind==='step'){
      if(!steps.includes(event.step))throw new RangeError('A step record has an unknown size.');
      step=event.step;
    }else if(event.kind==='bit'){
      level=accumulate(level,event.bit,step);
      track.push({clock:event.clock,bit:event.bit,step,level});
    }
  }
  return track;
}
export const limits={quiet:14,ramp:5,bias:12,tail:4};
export function measure(track,source){
  const errors=track.map(({clock,level})=>level-source[clock]);
  const maximum=values=>values.length?Math.max(...values.map(Math.abs)):null;
  const three=errors.slice(2).map((error,index)=>error+errors[index]+errors[index+1]);
  return {quiet:errors.length>=8?errors.slice(0,8).reduce((sum,error)=>sum+Math.abs(error),0):null,
    ramp:errors.length>=17?maximum(errors.slice(9,17)):null,
    bias:maximum(three),tail:errors.length===20?maximum(errors.slice(17,20)):null};
}
export function verdict(summary){
  const entries=Object.keys(limits).map(name=>({name,value:summary[name],limit:limits[name]}));
  const pending=entries.some(entry=>entry.value===null);
  return {
    pending,
    pass:!pending&&entries.every(entry=>entry.value<=entry.limit),
    entries,
  };
}
