// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import {DATA} from '../store.mjs';
import {configureAgent} from '../agent-connections.mjs';

const [action,agent,file]=process.argv.slice(2);
try{
  if(!['set','clear'].includes(action))throw Error('usage');
  configureAgent(path.join(DATA,'automation'),agent,action==='clear'?null:file);
  console.log('本机路径已更新，请重新检测');
}catch(e){
  console.error(e.taskCode??'用法  set <codex|antigravity|dsh> <程序绝对路径或 DSH 的 npm 包目录>  或  clear <名称>');
  process.exitCode=1;
}
