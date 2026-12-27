// SPDX-License-Identifier: GPL-3.0-only
import capacity from './surface-design-capacity.json' with {type:'json'};
export const surfaceCapacity=Object.freeze(Object.fromEntries(Object.entries(capacity).map(([key,value])=>
  [key,value&&typeof value==='object'?Object.freeze(value):value])));
export function chartCapacity(mode,faces,pieces){
  const limit=mode==='orthographic'?surfaceCapacity.orthographic:mode==='lowDistortion'?surfaceCapacity.weighted:surfaceCapacity.constrained;
  const exceeded=null; // D5 sizing is advisory. Never reject by count.
  return {faces,pieces,limit,exceeded};
}
