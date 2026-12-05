#!/usr/bin/env node
// Offline cross-check only. This knows the full sealed tape names and every
// future sample, so it must never drive the transmitter bench: it replays the
// fixed work-order policy against complete sleeves and prints expected tickets.
import {clocks,names,tape} from '../src/tape.mjs';
import {accumulate,quantize} from '../src/modulation.mjs';
import {measure,verdict} from '../src/receiver.mjs';
import {initialStep,lookClock,needleToSwitchClock,stallCount,switchedStep} from '../src/workorder.mjs';

function offlineRun(samples){
  let level=0,step=initialStep,looked=false,switched=false,stalls=0;
  const track=[];
  for(let clock=0;clock<clocks;clock++){
    if(clock===lookClock){
      looked=true;stalls+=1;
      const switchClock=needleToSwitchClock[samples[clock]];
      if(clock===switchClock){step=switchedStep;switched=true;}
    }else if(!switched&&looked){
      const switchClock=needleToSwitchClock[samples[lookClock]];
      if(clock===switchClock){step=switchedStep;switched=true;}
    }
    const bit=quantize(level,samples[clock]);
    level=accumulate(level,bit,step);
    track.push({clock,bit,step,level});
  }
  return {track,metrics:measure(track,samples),stalls,finalLevel:level};
}
for(const name of names.filter(name=>tape(name).sealed)){
  const samples=tape(name).samples;
  const result=offlineRun(samples);
  const outcome=verdict(result.metrics);
  console.log(name);
  console.log('  stalls:',result.stalls,'| switch policy: needle',samples[8],'-> switch before clock',needleToSwitchClock[samples[8]]);
  console.log('  metrics:',JSON.stringify(result.metrics),'| final level:',result.finalLevel,'| verdict:',outcome.pending?'pending':outcome.pass?'PASS':'REJECT');
}
