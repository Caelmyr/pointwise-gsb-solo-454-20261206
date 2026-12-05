const lead=[0,1,0,-1,0,1,0,-1];
const originals={
  'Sealed sleeve A':{sealed:true,samples:[...lead,0,4,9,15,20,17,11,5,0,0,0,0]},
  'Sealed sleeve B':{sealed:true,samples:[...lead,2,4,7,15,21,15,11,4,1,0,0,0]},
  'Visible calibration':{sealed:false,samples:[...Array(12).fill(-24),...Array(8).fill(24)]},
};
export const names=Object.keys(originals);
export const clocks=20;
export function tape(name){
  if(!Object.hasOwn(originals,name))throw new RangeError('Choose a registered tape.');
  const {sealed,samples}=originals[name];return {sealed,samples:[...samples]};
}
