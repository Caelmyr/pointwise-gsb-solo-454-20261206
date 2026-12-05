import {change,look,mount,send} from './sender.mjs';

const version='delta-tape/1';
export function save(state){return JSON.stringify({version,name:state.name,events:state.events},null,2)+'\n';}
export function restore(raw){
  const stored=JSON.parse(raw);
  if(stored?.version!==version||!Array.isArray(stored.events)||stored.events.length>80)
    throw new RangeError('Open an original Delta Tape shift.');
  return stored.events.reduce((state,event)=>{
    const next=event?.kind==='step'?change(state,event.step):event?.kind==='look'?look(state):event?.kind==='bit'?send(state):null;
    if(!next||next.events.length!==state.events.length+1||JSON.stringify(event)!==JSON.stringify(next.events.at(-1)))
      throw new RangeError('A recorded value or action order differs from the original.');
    return next;
  },mount(stored.name));
}
