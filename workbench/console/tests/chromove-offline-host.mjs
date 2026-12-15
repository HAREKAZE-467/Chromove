// SPDX-License-Identifier: GPL-3.0-only
// Only the isolated manual-acceptance server loads this module. Inbound
// browser connections are allowed. No changes to the system network.
import {Socket} from 'node:net';
import dgram from 'node:dgram';

function denied(){
  // A caller swallowing the exception must still fail the test at shutdown.
  process.exitCode=1;
  console.error('FAIL manual-acceptance server attempted an outbound connection');
  throw Error('Offline acceptance: outbound networking disabled');
}
const connect=Socket.prototype.connect;
Socket.prototype.connect=function(...args){
  const addr=Array.isArray(args[0])?args[0][0]:args[0];
  if(addr?.path)return connect.apply(this,args); // local IPC
  return denied();
};
dgram.Socket.prototype.send=denied;
dgram.Socket.prototype.connect=denied;
globalThis.fetch=denied;
