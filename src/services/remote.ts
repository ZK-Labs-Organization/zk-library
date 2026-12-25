import type { CatalogBook, CellPayload, Dashboard, FinishPayload, LedgerPage, ScanPayload, UserInfo } from '../types/api';
import { loadRemoteInventory, needsVerifiedRescan, remoteTaskSummary, visibleTasks } from './remote-inventory';
import { parseCellCode } from '../utils/code';
import { describeCellCode } from '../utils/position';

type Request = <T>(path: string, method?: 'GET' | 'POST', body?: Record<string, unknown>) => Promise<T>;
type Branch = { code: string; name: string; status: number };
type Room = { branch_code: string; code: string; name: string; status: number };
type Cell = { code: string; display: string; branch_code: string; loc_code: string; row_no: number; shelf_no: number };
type Item = { barcode: string; biblio_id: string; cell_code: string | null; branch_code?: string | null; status: number; title?: string; author?: string; call_no?: string };
const itemBranch = (item: Item): string => item.branch_code === undefined
  ? item.cell_code?.slice(2, 4) || '' : item.branch_code || '';
type Book = { id: string; title: string; author: string; call_no: string; avail: number };
type LocationWriteResult = { done: number; skipped: { barcode: string; reason: string }[] };
export type LocationLogs = { total: number; list: {
  id: number; barcode: string; from_cell: string | null; to_cell: string | null;
  from_display?: string; to_display?: string; change_type: string; operator: string; created_at: string;
}[] };

export function remoteServices(request: Request) {
  let cache: { until: number; data: Promise<[Branch[], Room[], Cell[], Item[]]> } | undefined;
  const scans = new Map<string, ScanPayload>();
  const invalidate = () => { cache = undefined; };
  const pages = async <T>(path: string): Promise<T[]> => {
    const result: T[] = [];
    const seen = new Set<string>();
    for (let offset = 0; ; ) {
      const rows = await request<T[]>(path + (path.includes('?') ? '&' : '?') + 'limit=500&offset=' + offset);
      if (!rows.length) break;
      const signature = JSON.stringify(rows);
      if (seen.has(signature)) throw new Error('后台分页未生效，请联系管理员');
      seen.add(signature);
      result.push(...rows);
      offset += rows.length;
    }
    return result;
  };
  const snapshot = () => {
    if (!cache || Date.now() > cache.until) {
      const data = Promise.all([
        request<Branch[]>('/branches'), request<Room[]>('/locations'), pages<Cell>('/cells'), pages<Item>('/items')
      ]);
      cache = { until: Date.now() + 15000, data };
      data.catch(() => { if (cache?.data === data) cache = undefined; });
    }
    return cache.data;
  };
  const meta = async () => {
    const data = await request<{ school_name: string; library_name?: string }>('/meta');
    return { ...data, library_name: data.library_name || data.school_name };
  };
  const position = (code: string | null, branches: Branch[], rooms: Room[]) => {
    if (!code) return null;
    const normalized = code.replace(/-/g, '');
    const branch = branches.find(b => b.code === normalized.slice(2, 4));
    const room = rooms.find(r => r.branch_code === normalized.slice(2, 4) && r.code === normalized.slice(4, 7));
    if (!branch || !room || !branch.status || !room.status) return null;
    return branch.name + ' · ' + room.name + ' · ' + code;
  };
  return {
    clearCache: () => { invalidate(); scans.clear(); },
    locateMany: async (cell: string, barcodes: string[]) => {
      const result = await request<LocationWriteResult>('/locate/batch', 'POST', { cell, barcodes });
      invalidate();
      return result;
    },
    removeFromShelf: async (barcode: string) => {
      const result = await request<LocationWriteResult>('/locate/off', 'POST', { barcodes: [barcode] });
      invalidate();
      return result;
    },
    locationLogs: (barcode: string) => request<LocationLogs>(
      '/location-logs?limit=20&offset=0&kw=' + encodeURIComponent(barcode)),
    ledger: async (keyword: string, branch: string, offset: number, status = ''): Promise<LedgerPage> => {
      const [[branches, rooms, , items], user] = await Promise.all([snapshot(), request<UserInfo>('/me')]);
      const scope = new Set((user.scope || '').split(/[,，、;；|]/).map(s => s.trim()));
      const allowed = new Set(branches.filter(b => b.status && (user.role === 0 || scope.has(b.code) || scope.has(b.name))).map(b => b.code));
      if (branch && !allowed.has(branch)) throw new Error('无权查看该分馆');
      const last = new Map<string, { at: string; label: string }>();
      try {
        const inventory = await loadRemoteInventory(request);
        visibleTasks(inventory, user).forEach(t => (t.scanned || []).forEach(s => {
          if (needsVerifiedRescan(t, s)) return;
          if (!last.has(s.barcode) || (s.at || '') > last.get(s.barcode)!.at) {
            last.set(s.barcode, { at: s.at || '', label: t.name + (s.at ? ' · ' + s.at : '') });
          }
        }));
      } catch { /* 盘点数据不可见时仍展示馆藏台账 */ }
      const query = keyword.trim().toLowerCase();
      const rows = items.filter(i => (user.role === 0 || allowed.has(itemBranch(i))) &&
        (!branch || itemBranch(i) === branch) &&
        (!status || String(i.status) === status) &&
        (!query || [i.barcode, i.title, i.author, i.call_no, i.cell_code].some(v => v?.toLowerCase().includes(query))))
        .map(i => ({ barcode: i.barcode, title: i.title || '', author: i.author || '', status: i.status,
          cell_code: i.cell_code, position: position(i.cell_code, branches, rooms), branch: itemBranch(i),
          last_inventory: last.get(i.barcode)?.label || null }));
      return { rows: rows.slice(offset, offset + 50), total: rows.length,
        branches: branches.filter(b => allowed.has(b.code)).map(({ code, name }) => ({ code, name })) };
    },
    meta,
    dashboard: async (branch = ''): Promise<Dashboard> => {
      const [user, info, data] = await Promise.all([request<UserInfo>('/me'), meta(), snapshot()]);
      const [branches, , cells, items] = data;
      const scope = new Set((user.scope || '').split(/[,，、;；|]/).map(s => s.trim()));
      const allowed = branches.filter(b => b.status && (user.role === 0 || scope.has(b.code) || scope.has(b.name)));
      if (branch && !allowed.some(b => b.code === branch)) throw new Error('无权查看该分馆');
      if (!branch && user.role !== 0 && allowed.length === 1) branch = allowed[0].code;
      const all = user.role === 0 && !branch;
      const codes = new Set(branch ? [branch] : allowed.map(b => b.code));
      const selectedCells = cells.filter(c => all || codes.has(c.branch_code));
      const cellCodes = new Set(selectedCells.map(c => c.code));
      const selectedItems = items.filter(i => all || codes.has(itemBranch(i)));
      const located = selectedItems.filter(i => i.cell_code && cellCodes.has(i.cell_code)).length;
      type Log = Dashboard['logs'][number] & { username: string };
      let logError = '';
      const logs: Log[] = await request<Log[]>('/logs?limit=200').catch(() => {
        logError = '操作记录读取失败，请刷新重试。';
        return [] as Log[];
      });
      let tasks: Dashboard['tasks'] = [];
      let taskError = '';
      try {
        const inventory = await loadRemoteInventory(request);
        const roomIds = new Set(inventory.locations.filter(l => codes.has(l.branch_code)).map(l => l.id));
        tasks = visibleTasks(inventory, user).filter(t => (all || roomIds.has(t.scopeId)) && !t.settled && t.status !== '已关闭' && t.status !== '已结算')
          .map(t => remoteTaskSummary(t, inventory));
      } catch { taskError = '无法读取管理端盘点任务，请检查账号权限或稍后重试。'; }
      return { library_name: info.library_name, branches: allowed.map(({ code, name }) => ({ code, name })),
        branch, all_library: all, stats: { total: selectedItems.length,
          on_shelf: selectedItems.filter(i => i.status === 1).length, located,
          unlocated: selectedItems.length - located,
          shelves: new Set(selectedCells.map(c => [c.branch_code, c.loc_code, c.row_no, c.shelf_no].join('/'))).size,
          cells: selectedCells.length }, tasks, task_error: taskError,
        logs: logs.filter(log => user.role === 0 || log.username === user.username).slice(0, 10), log_error: logError,
        log_scope: user.role === 0 ? '全馆' : '本人' };
    },
    catalog: async (keyword: string): Promise<CatalogBook[]> => {
      const books = await request<Book[]>('/books?kw=' + encodeURIComponent(keyword) + '&limit=50&offset=0');
      if (!books.length) return [];
      let items: Item[] = [];
      try { items = await pages<Item>('/items'); }
      catch {
        if (/^\d+$/.test(keyword)) {
          try { items = [await request<Item>('/item?barcode=' + encodeURIComponent(keyword))]; } catch { /* 无该册 */ }
        }
      }
      const [branches, rooms] = await Promise.all([request<Branch[]>('/branches'), request<Room[]>('/locations')]);
      return books.map(b => ({ id: b.id, title: b.title, author: b.author, call_no: b.call_no, available: b.avail,
        copies: items.filter(i => i.biblio_id === b.id).map(i => {
          const code = i.status === 1 ? i.cell_code : null;
          const cell = code ? parseCellCode(code) : null;
          const branch = branches.find(b => b.code === cell?.branch);
          const room = rooms.find(r => r.branch_code === cell?.branch && r.code === cell?.room);
          return {
            barcode: i.barcode, status: i.status, cell_code: code,
            position: cell ? describeCellCode(cell.code, branch?.name, room?.name) : null
          };
        }) }));
    },
    cell: async (code: string): Promise<CellPayload> => {
      const cell = await request<CellPayload>('/cell?code=' + encodeURIComponent(code));
      const [branches, rooms] = await Promise.all([request<Branch[]>('/branches'), request<Room[]>('/locations')]);
      cell.cell.branch_name = branches.find(b => b.code === cell.cell.branch)?.name;
      const room = rooms.find(r => r.branch_code === cell.cell.branch && r.code === cell.cell.loc);
      if (!room?.status || !branches.find(b => b.code === cell.cell.branch)?.status) {
        throw new Error('该分馆或书库已停用，不能定位或巡架');
      }
      cell.cell.room_name = room.name;
      return cell;
    },
    item: (barcode: string) => request<Item>('/item?barcode=' + encodeURIComponent(barcode)),
    locate: async (cell: string, barcode: string) => {
      const result = await request<{ cell: string }>('/locate', 'POST', { cell, barcode });
      invalidate();
      return result;
    },
    scan: async (cell: string, barcode: string) => {
      const result = await request<ScanPayload>('/patrol/scan', 'POST', { cell, barcode });
      scans.set(cell + ':' + barcode, result);
      return result;
    },
    action: async (cell: string, barcode: string, action: string) => {
      const result = await request('/patrol/action', 'POST', { cell, barcode, action });
      const previous = scans.get(cell + ':' + barcode);
      if (previous && action === 'fix') scans.set(cell + ':' + barcode, { ...previous, result: 'normal' });
      invalidate();
      return result;
    },
    finish: async (cell: string, barcodes: string[]): Promise<FinishPayload> => {
      type Result = { cell: string; expect_count: number; arrived: number; miss: FinishPayload['miss']; abnormal: FinishPayload['abnormal'] };
      const result = await request<Result>('/patrol/finish', 'POST', {
        cell, scanned: barcodes.map(barcode => ({ ...scans.get(cell + ':' + barcode), barcode }))
      });
      barcodes.forEach(barcode => scans.delete(cell + ':' + barcode));
      invalidate();
      return { ...result, id: 0, operator: '', finished_at: '' };
    }
  };
}
