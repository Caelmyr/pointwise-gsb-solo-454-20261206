export const steps=[1,2,4];
export const quantize=(level,target)=>target>=level?1:0;
export function accumulate(level,bit,step){
  if(!steps.includes(step)||(bit!==0&&bit!==1))throw new RangeError('Use an original bit and available step size.');
  return Math.max(-24,Math.min(24,level+(bit===1?step:-step)));
}
