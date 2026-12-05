import {change,look,mount,send} from './sender.mjs';
import {beginShift} from './workorder.mjs';

const v1='delta-tape/1';
const v2='delta-tape/sealed/2';

export function save(state){
  // A sealed shift never records the tape name: only the opaque sleeve serial
  // and the exact original actions leave the bench.
  if(state.serial){
    return JSON.stringify({version:v2,serial:state.serial,events:state.events},null,2)+'\n';
  }
  return JSON.stringify({version:v1,name:state.name,events:state.events},null,2)+'\n';
}
function replay(events,base){
  return events.reduce((state,event)=>{
    let next;
    try{
      next=event?.kind==='step'?change(state,event.step):event?.kind==='look'?look(state):event?.kind==='bit'?send(state):null;
    }catch{
      throw new RangeError('A recorded value or action order differs from the original.');
    }
    if(!next||next.events.length!==state.events.length+1||JSON.stringify(event)!==JSON.stringify(next.events.at(-1)))
      throw new RangeError('A recorded value or action order differs from the original.');
    return next;
  },base);
}
// base is a freshly mounted state: mount(name) for the visible calibration, or
// beginShift(serial) for a sealed sleeve currently mounted on the bench. The
// mounted envelope is authoritative, which is what makes sleeve swaps safe:
// replaying clock-8+ data on the wrong sleeve fails on the recorded target.
export function restore(raw,base){
  const stored=JSON.parse(raw);
  if(!Array.isArray(stored.events)||stored.events.length>80)
    throw new RangeError('Open an original Delta Tape shift.');
  if(stored.version===v2){
    if(!base?.serial||base.serial!==stored.serial)
      throw new RangeError('Reopen this sealed shift with its original sleeve mounted on the bench.');
    const replayed=replay(stored.events,beginShift(base.serial));
    if(replayed.serial!==stored.serial)throw new RangeError('Reopen this sealed shift with its original sleeve mounted on the bench.');
    return replayed;
  }
  if(stored.version===v1){
    if(!base?.name||base.name!==stored.name)
      throw new RangeError('Reopen this calibration shift with the same original tape selected.');
    return replay(stored.events,mount(stored.name));
  }
  throw new RangeError('Open an original Delta Tape shift.');
}
