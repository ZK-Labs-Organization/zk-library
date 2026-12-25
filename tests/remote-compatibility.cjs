'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

// Run the same service modules as the mini program without loading the WeChat UI.
require.extensions['.ts'] = function compileTypeScript(module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  });
  module._compile(compiled.outputText, filename);
};

const { loadRemoteInventory, visibleTasks, needsVerifiedRescan, remoteTaskSummary } =
  require('../src/services/remote-inventory.ts');
const { remoteServices } = require('../src/services/remote.ts');

async function request(path, method = 'GET', data) {
  const response = await fetch(process.argv[2] + '/api' + path, {
    method,
    headers: { Authorization: 'Bearer staff1', 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  return result.data;
}

async function main() {
  const [taskId, realCell] = process.argv.slice(3);
  const account = await request('/me');
  const inventory = await loadRemoteInventory(request);
  const task = visibleTasks(inventory, account).find(entry => entry.id === taskId);
  assert.ok(task, 'Backend-authorized task with an empty owner is visible');
  assert.equal(task.owner, '');
  assert.equal(needsVerifiedRescan(task, task.scanned[0]), true);
  assert.equal(remoteTaskSummary(task, inventory).done_cells, 0);

  const olderServerTask = { ...task, owner: 'staff1', access_checked: undefined, requires_verified_cell: undefined };
  assert.equal(visibleTasks({ ...inventory, tasks: [olderServerTask] }, account).length, 1);
  assert.equal(needsVerifiedRescan(olderServerTask, olderServerTask.scanned[0]), false);
  const otherOwner = { ...olderServerTask, owner: 'peer' };
  assert.equal(visibleTasks({ ...inventory, tasks: [otherOwner] }, account).length, 0);

  const scan = await request('/inventory/scan', 'POST', { id: taskId, cell: realCell, barcodes: ['one'] });
  assert.equal(scan.recorded, 1);
  const refreshed = await loadRemoteInventory(request);
  const rescanned = refreshed.tasks.find(entry => entry.id === taskId);
  assert.equal(needsVerifiedRescan(rescanned, rescanned.scanned[0]), false);
  assert.equal(remoteTaskSummary(rescanned, refreshed).done_cells, 1);
  const report = await request('/inventory/settle', 'POST', { id: taskId });
  assert.equal(report.wrong[0].barcode, 'one');

  const api = remoteServices(request);
  const ledger = await api.ledger('', '01', 0);
  const row = ledger.rows.find(entry => entry.barcode === 'two');
  assert.ok(row, 'The unlocated copy remains visible in its home branch');
  assert.equal(row.branch, '01');
  assert.equal(row.cell_code, null);
  assert.equal(row.position, null);
  assert.ok(!ledger.rows.some(entry => entry.barcode === 'other'));
  const dashboard = await api.dashboard('01');
  assert.equal(dashboard.stats.total, 4);
  console.log('Mini program compatibility checks passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
