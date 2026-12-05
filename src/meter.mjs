// Independent receiver-side instrument. It measures four signed residuals in
// their original order and accumulates from zero; every prefix magnitude must
// stay at or below 3. The instrument never touches the upstream deliverables,
// which remain on the bench for re-examination after a reject.
export const meterBeats=4;
export const prefixLimit=3;

export function parseReadings(text){
  const values=String(text).split(/[\s,;]+/).filter(part=>part.length).map(part=>{
    if(!/^[+-]?\d+$/.test(part))throw new RangeError('Enter an original signed integer residual.');
    return Number(part);
  });
  if(values.length>meterBeats)throw new RangeError(`The instrument takes exactly ${meterBeats} signed residuals.`);
  return values;
}
export function evaluate(values){
  if(!Array.isArray(values)||values.some(value=>!Number.isInteger(value)))
    throw new RangeError('The instrument needs original integer residuals.');
  if(values.length===0)return {prefixes:[],peak:null,total:0,complete:false,verdict:'pending'};
  if(values.length>meterBeats)throw new RangeError(`The instrument takes exactly ${meterBeats} signed residuals.`);
  let cumulative=0;
  const prefixes=values.map((residual,index)=>{
    cumulative+=residual;
    return {beat:index,residual,cumulative,within:Math.abs(cumulative)<=prefixLimit};
  });
  const peak=values.length?Math.max(...values.map(Math.abs)):null;
  const complete=values.length===meterBeats;
  return {
    prefixes,
    peak,
    total:cumulative,
    complete,
    // A beat that has not arrived yet holds the verdict open.
    verdict:!complete?'pending':prefixes.every(prefix=>prefix.within)?'pass':'reject',
  };
}
export function instrumentReport(values){
  const result=evaluate(values);
  if(!result.complete&&result.prefixes.length===0)
    return `Independent instrument · 0/${meterBeats} residual(s)\nAwaiting the first residual before a verdict.`;
  return [
    `Independent instrument · ${result.complete?meterBeats:result.prefixes.length}/${meterBeats} residual(s)`,
    ...result.prefixes.map(prefix=>`beat ${prefix.beat}: residual ${prefix.residual>=0?'+':''}${prefix.residual} · prefix sum ${prefix.cumulative>=0?'+':''}${prefix.cumulative} · |sum| ${Math.abs(prefix.cumulative)} ${prefix.within?'<= 3 ok':'> 3 REJECT'}`),
    ...(result.complete?[`final total ${result.total>=0?'+':''}${result.total} · single-beat peak ${result.peak} · verdict ${result.verdict.toUpperCase()}`]:['Awaiting the remaining residual before a verdict.']),
  ].join('\n');
}
