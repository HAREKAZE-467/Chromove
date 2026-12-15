// SPDX-License-Identifier: GPL-3.0-only
// Test server only. Use the existing child channel so sampling does not start a shell.
process.on('message',message=>{
  if(message==='sample-rss')process.send(process.memoryUsage.rss());
});
