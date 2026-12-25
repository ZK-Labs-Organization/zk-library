import type { Dashboard, UserInfo } from '../types/api';
import { canonicalCellCode, parseCellCode } from '../utils/code';
import { describeCellCode } from '../utils/position';

export type RemoteSnapshot = { barcode: string; cell: string; status: number; title: string };
export type RemoteScan = { barcode: string; cell: string; expect: string | null; at: string; verified_cell?: boolean };
type Difference = { barcode: string; title?: string; cell?: string; expect?: string; actual?: string };
export type RemoteTask = {
  id: string; name: string; scopeId: string; scopeName: string; owner: string; deadline: string;
  access_checked?: boolean; requires_verified_cell?: boolean;
  status: string; settled: boolean; snapshot: RemoteSnapshot[]; scanned: RemoteScan[];
  diff: { ok: number; miss: Difference[]; wrong: Difference[]; extra: Difference[]; rate: number } | null;
};
type RemoteLocation = { id: string; branch_code: string; code: string; name: string; status: number };
export type RemoteInventory = {
  tasks: RemoteTask[]; locations: RemoteLocation[]; branches: { code: string; name: string }[];
};
type Request = <T>(path: string, method?: 'GET' | 'POST', body?: Record<string, unknown>) => Promise<T>;

export function inventoryPosition(data: RemoteInventory, code: string): string {
  const cell = parseCellCode(code);
  const branch = data.branches.find(b => b.code === cell?.branch);
  const room = data.locations.find(r => r.branch_code === cell?.branch && r.code === cell?.room);
  return describeCellCode(code, branch?.name, room?.name) || '该格位暂无可解析的位置';
}

export function needsVerifiedRescan(task: RemoteTask, scan: RemoteScan): boolean {
  return scan.verified_cell === false || (task.requires_verified_cell === true &&
    !task.settled && task.status !== '已关闭' && task.status !== '已结算' && scan.verified_cell !== true);
}

export function inventoryScanResult(task: RemoteTask, scan: RemoteScan) {
  const expected = task.snapshot.find(item => item.barcode === scan.barcode);
  if (!expected) return { kind: 'extra' } as const;
  if (Number(expected.status) !== 1) return { kind: 'not-on-shelf' } as const;
  return canonicalCellCode(expected.cell) === canonicalCellCode(scan.cell)
    ? { kind: 'match' } as const : { kind: 'wrong', expected: expected.cell } as const;
}

export function visibleTasks(data: RemoteInventory, user: UserInfo): RemoteTask[] {
  return (data.tasks || []).filter(t => user.role === 0 || (user.role === 1 &&
    (t.access_checked === true || (!!t.owner && [user.name, user.username].includes(t.owner.trim())))));
}

export async function loadRemoteInventory(request: Request): Promise<RemoteInventory> {
  const [tasks, locations, branches] = await Promise.all([
    request<RemoteTask[]>('/inventory'), request<RemoteLocation[]>('/locations'),
    request<RemoteInventory['branches']>('/branches')
  ]);
  return { locations, branches, tasks: (tasks || []).map(t => ({
    ...t, snapshot: t.snapshot || [], scanned: t.scanned || []
  })) };
}

export function remoteTaskSummary(t: RemoteTask, data: RemoteInventory): Dashboard['tasks'][number] {
  const room = data.locations.find(l => l.id === t.scopeId);
  const expected = (t.snapshot || []).filter(s => s.status === 1);
  const scanned = new Set((t.scanned || []).filter(s => !needsVerifiedRescan(t, s)).map(s => s.barcode));
  const status = t.settled || t.status === '已结算' || t.status === '已关闭' ? 'reported'
    : t.status === '待快照' ? 'assigned' : 'active';
  return {
    id: t.id, name: t.name, status, room: t.scopeName,
    branch_name: data.branches.find(b => b.code === room?.branch_code)?.name || '',
    done_cells: expected.filter(s => scanned.has(s.barcode)).length, total_cells: expected.length, progress_unit: '册'
  };
}
