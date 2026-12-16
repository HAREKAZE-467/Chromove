// SPDX-License-Identifier: GPL-3.0-only
import {getHeapStatistics} from 'node:v8';
import {freemem} from 'node:os';

// Working-set estimate includes JS topology, UV seams and output arrays.
// Leave room for a second copy during GLB encoding and worker transfer.
export function meshCapacity(stage,count,bytesPerItem){
  const {heap_size_limit,used_heap_size}=getHeapStatistics();
  const available=Math.min(heap_size_limit-used_heap_size,freemem())/2;
  const estimate=count*bytesPerItem;
  if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(estimate)||estimate>available)
    throw Error(stage+'预计新增 '+Math.ceil(estimate/1048576)+' MiB，当前可用计算预算 '+Math.floor(available/1048576)+' MiB，请拆分操作或释放内存');
}
