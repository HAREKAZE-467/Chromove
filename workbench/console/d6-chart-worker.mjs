// SPDX-License-Identifier: GPL-3.0-only
import {parentPort,workerData} from 'node:worker_threads';
import {dispatch} from './public/d6-layout-worker.mjs';
try{parentPort.postMessage(dispatch(workerData))}catch(e){parentPort.postMessage({error:e.message})}
