import { create } from 'zustand';
import dayjs from 'dayjs';
import type {
  Abnormal,
  Cell,
  DiffResult,
  InventoryTask,
  Item,
  LogEntry,
  PatrolScan,
  PatrolState,
  SnapItem,
  StagedBook
} from '../types';
import { BIBLIOS, CELLS, DEMO_CELL, SEED_ITEMS, SEED_TASKS } from '../data/mock';
import { LOCATIONS } from '../data/locations';

const nowText = (): string => dayjs().format('YYYY-MM-DD HH:mm:ss');
const timeText = (): string => dayjs().format('HH:mm');

export function itemsInCell(items: Item[], cellKey: string | null): Item[] {
  if (!cellKey) return [];
  return items.filter((i) => i.cellKey === cellKey);
}

export function itemByBarcode(items: Item[], barcode: string): Item | undefined {
  const code = String(barcode || '').trim().toUpperCase();
  if (!code) return undefined;
  return items.find((i) => i.barcode === code);
}

export function biblioTitle(id: string): string {
  const b = BIBLIOS.find((x) => x.id === id);
  return b ? b.title : '未知书目';
}

interface LibraryState {
  cells: Cell[];
  items: Item[];
  tasks: InventoryTask[];
  logs: LogEntry[];
  currentCellKey: string | null;
  staged: StagedBook[];
  patrol: PatrolState;
  activeTaskId: string | null;

  resetDemo: () => void;
  addLog: (module: string, action: string, target: string) => void;

  setCurrentCell: (cellKey: string) => void;
  stageBook: (barcode: string) => { ok: boolean; msg: string };
  unstage: (barcode: string) => void;
  submitStaged: () => number;

  startPatrol: (cellKey: string) => void;
  scanPatrol: (barcode: string) => { ok: boolean; msg: string };
  finishPatrol: () => { abnormal: number; arrived: number };
  handleAbnormal: (index: number, action: 'fix' | 'hold' | 'ignore' | 'state', newStatus?: Item['status']) => void;
  resetPatrol: () => void;

  openTask: (id: string) => void;
  snapshotTask: () => number;
  scanTask: () => number;
  settleTask: () => DiffResult | null;
  fixWrong: (barcode: string) => void;
  handleMiss: (barcode: string) => void;
}

const emptyPatrol: PatrolState = {
  cellKey: null,
  scanned: [],
  finished: false,
  arrived: 0,
  abnormal: []
};

export const useLibraryStore = create<LibraryState>()((set, get) => ({
  cells: CELLS,
  items: SEED_ITEMS.map((i) => ({ ...i })),
  tasks: SEED_TASKS.map((t) => ({ ...t })),
  logs: [
    { time: nowText(), module: '系统', action: '登录', target: '张馆员' },
    { time: nowText(), module: '巡架', action: '完成核验', target: '三楼文学书库 1排1架2层A面1格' }
  ],
  currentCellKey: null,
  staged: [],
  patrol: { ...emptyPatrol, scanned: [], abnormal: [] },
  activeTaskId: null,

  resetDemo: () => {
    set({
      items: SEED_ITEMS.map((i) => ({ ...i })),
      tasks: SEED_TASKS.map((t) => ({ ...t, scanned: [], diff: null, snapshot: null })),
      logs: [{ time: nowText(), module: '系统', action: '重置演示数据', target: '全部' }],
      currentCellKey: null,
      staged: [],
      patrol: { ...emptyPatrol, scanned: [], abnormal: [] },
      activeTaskId: null
    });
    console.info('[Store] 演示数据已重置');
  },

  addLog: (module, action, target) => {
    const entry: LogEntry = { time: nowText(), module, action, target };
    set({ logs: [entry, ...get().logs].slice(0, 60) });
  },

  setCurrentCell: (cellKey) => {
    set({ currentCellKey: cellKey });
    const cell = get().cells.find((c) => c.key === cellKey);
    console.info('[Locate] 选定格位', cellKey, cell ? cell.display : '');
  },

  stageBook: (barcode) => {
    const { currentCellKey, items, staged } = get();
    const cell = items && currentCellKey ? get().cells.find((c) => c.key === currentCellKey) : undefined;
    if (!cell) return { ok: false, msg: '请先扫描格位码' };
    const code = String(barcode || '').trim().toUpperCase();
    if (!code) return { ok: false, msg: '请输入册条码' };
    if (staged.some((s) => s.barcode === code)) return { ok: false, msg: '该册已在待提交列表' };

    const item = itemByBarcode(items, code);
    if (!item) return { ok: false, msg: `未找到该册（${code}）` };
    if (item.cellKey === currentCellKey) return { ok: false, msg: '该册已在本格，无需重复定位' };

    const book: StagedBook = {
      barcode: code,
      title: biblioTitle(item.biblioId),
      kind: item.cellKey ? '移架' : '新定位'
    };
    set({ staged: [...staged, book] });
    return { ok: true, msg: `${book.kind}：${book.title}` };
  },

  unstage: (barcode) => {
    set({ staged: get().staged.filter((s) => s.barcode !== barcode) });
  },

  submitStaged: () => {
    const { staged, currentCellKey, items, logs } = get();
    if (!staged.length || !currentCellKey) return 0;
    const next = items.map((it) => {
      if (!staged.some((s) => s.barcode === it.barcode)) return it;
      return {
        ...it,
        cellKey: currentCellKey,
        status: (it.status === 6 ? 1 : it.status) as Item['status'],
        shelvedAt: dayjs().format('YYYY-MM-DD')
      };
    });
    const cell = get().cells.find((c) => c.key === currentCellKey);
    const entry: LogEntry = {
      time: nowText(),
      module: '上架',
      action: '整批定位',
      target: `${staged.length} 册 → ${cell ? cell.display : currentCellKey}`
    };
    set({ items: next, staged: [], logs: [entry, ...logs].slice(0, 60) });
    console.info('[Locate] 提交成功', staged.length);
    return staged.length;
  },

  startPatrol: (cellKey) => {
    set({ patrol: { cellKey, scanned: [], finished: false, arrived: 0, abnormal: [] } });
    const cell = get().cells.find((c) => c.key === cellKey);
    console.info('[Patrol] 开始巡检', cellKey, cell ? cell.display : '');
  },

  scanPatrol: (barcode) => {
    const { patrol, items } = get();
    if (!patrol.cellKey) return { ok: false, msg: '请先扫描格位码' };
    if (patrol.finished) return { ok: false, msg: '本轮已结算，请重新开始' };
    const code = String(barcode || '').trim().toUpperCase();
    if (!code) return { ok: false, msg: '请输入册条码' };
    if (patrol.scanned.some((s) => s.barcode === code)) return { ok: false, msg: '该条码已扫过' };

    const item = itemByBarcode(items, code);
    let result: PatrolScan['result'] = '账外';
    let title = '条码查无此册';
    if (item) {
      if (item.cellKey === patrol.cellKey) {
        result = '正常';
      } else {
        result = '错放';
      }
      title = biblioTitle(item.biblioId);
    }
    const scan: PatrolScan = {
      barcode: code,
      title,
      result,
      at: timeText(),
      atCellKey: item ? item.cellKey : null
    };
    set({ patrol: { ...patrol, scanned: [...patrol.scanned, scan] } });
    return { ok: result === '正常', msg: `${result}：${title}` };
  },

  finishPatrol: () => {
    const { patrol, items, logs } = get();
    if (!patrol.cellKey) return { abnormal: 0, arrived: 0 };
    const expected = itemsInCell(items, patrol.cellKey).filter((i) => i.status === 1);
    const abnormal: Abnormal[] = [];

    expected.forEach((it) => {
      const hit = patrol.scanned.some((s) => s.barcode === it.barcode && s.result === '正常');
      if (!hit) {
        abnormal.push({ type: '漏放', barcode: it.barcode, title: biblioTitle(it.biblioId), done: false });
      }
    });
    patrol.scanned.forEach((s) => {
      if (s.result === '错放') abnormal.push({ type: '错放', barcode: s.barcode, title: s.title, done: false });
      if (s.result === '账外') abnormal.push({ type: '账外', barcode: s.barcode, title: s.title, done: false });
    });

    const arrived = patrol.scanned.filter((s) => s.result === '正常').length;
    const cell = get().cells.find((c) => c.key === patrol.cellKey);
    const entry: LogEntry = {
      time: nowText(),
      module: '巡架',
      action: '结束核验',
      target: `${cell ? cell.display : patrol.cellKey} 异常 ${abnormal.length} 条`
    };
    set({
      patrol: { ...patrol, finished: true, abnormal, arrived },
      logs: [entry, ...logs].slice(0, 60)
    });
    return { abnormal: abnormal.length, arrived };
  },

  handleAbnormal: (index, action, newStatus) => {
    const { patrol, items } = get();
    const target = patrol.abnormal[index];
    if (!target) return;
    let doneText = '已处理';
    let nextItems = items;

    if (action === 'fix' && patrol.cellKey) {
      nextItems = items.map((it) =>
        it.barcode === target.barcode
          ? { ...it, cellKey: patrol.cellKey, status: (it.status === 6 ? 1 : it.status) as Item['status'] }
          : it
      );
      doneText = '已就地归架';
    } else if (action === 'hold') {
      nextItems = items.map((it) =>
        it.barcode === target.barcode ? { ...it, status: 6 as Item['status'] } : it
      );
      doneText = '已标记待归架';
    } else if (action === 'state' && newStatus) {
      nextItems = items.map((it) => (it.barcode === target.barcode ? { ...it, status: newStatus } : it));
      doneText = '已改状态';
    } else if (action === 'ignore') {
      doneText = '已忽略';
    }

    const abnormal = patrol.abnormal.map((a, i) => (i === index ? { ...a, done: true, doneText } : a));
    set({ items: nextItems, patrol: { ...patrol, abnormal } });
    get().addLog('巡架', doneText, target.barcode);
  },

  resetPatrol: () => {
    set({ patrol: { ...emptyPatrol, scanned: [], abnormal: [] } });
  },

  openTask: (id) => {
    set({ activeTaskId: id });
  },

  snapshotTask: () => {
    const { tasks, activeTaskId, items, logs } = get();
    const task = tasks.find((t) => t.id === activeTaskId);
    if (!task) return 0;
    const loc = LOCATIONS.find((l) => l.id === task.scopeId);
    if (!loc) return 0;
    const cellKeys = get()
      .cells.filter((c) => c.locCode === loc.code && c.branchCode === loc.branchCode)
      .map((c) => c.key);
    const snapshot: SnapItem[] = items
      .filter((i) => i.cellKey && cellKeys.includes(i.cellKey))
      .map((i) => ({ barcode: i.barcode, cellKey: i.cellKey, status: i.status }));

    const next = tasks.map((t) =>
      t.id === task.id ? { ...t, snapshot, status: '执行中', scanned: [], diff: null, settled: false } : t
    );
    const entry: LogEntry = {
      time: nowText(),
      module: '盘点',
      action: '生成账面快照',
      target: `${task.id} ${snapshot.length} 册`
    };
    set({ tasks: next, logs: [entry, ...logs].slice(0, 60) });
    return snapshot.length;
  },

  scanTask: () => {
    const { tasks, activeTaskId, cells, logs } = get();
    const task = tasks.find((t) => t.id === activeTaskId);
    if (!task || !task.snapshot) return 0;
    const pool = task.snapshot.filter((s) => s.status === 1);
    const pick = pool.slice(0, Math.min(30, pool.length));
    const scanned = [...task.scanned];

    pick.forEach((s, i) => {
      if (i >= pick.length - 3) return; // 留 3 册不扫，形成漏盘
      if (!s.cellKey) return;
      if (scanned.some((x) => x.barcode === s.barcode)) return;
      if (i === 2) {
        const other = cells.find((c) => c.key !== s.cellKey);
        scanned.push({ barcode: s.barcode, cellKey: other ? other.key : s.cellKey });
      } else {
        scanned.push({ barcode: s.barcode, cellKey: s.cellKey });
      }
    });

    if (cells.length && !scanned.some((x) => x.barcode === 'B99990001')) {
      scanned.push({ barcode: 'B99990001', cellKey: cells[0].key });
    }

    const next = tasks.map((t) => (t.id === task.id ? { ...t, scanned, status: '待结算' } : t));
    const entry: LogEntry = {
      time: nowText(),
      module: '盘点',
      action: '扫码盘点',
      target: `${task.id} 已扫 ${scanned.length} 册`
    };
    set({ tasks: next, logs: [entry, ...logs].slice(0, 60) });
    return scanned.length;
  },

  settleTask: () => {
    const { tasks, activeTaskId, logs } = get();
    const task = tasks.find((t) => t.id === activeTaskId);
    if (!task || !task.snapshot) return null;

    const snapMap = new Map<string, SnapItem>();
    task.snapshot.forEach((s) => snapMap.set(s.barcode, s));
    const scanMap = new Map<string, string | null>();
    task.scanned.forEach((s) => scanMap.set(s.barcode, s.cellKey));

    let ok = 0;
    const miss: DiffResult['miss'] = [];
    const wrong: DiffResult['wrong'] = [];
    const extra: DiffResult['extra'] = [];

    task.scanned.forEach((s) => {
      const snap = snapMap.get(s.barcode);
      if (!snap) {
        extra.push({ barcode: s.barcode, cellKey: s.cellKey });
        return;
      }
      if (snap.status !== 1) return;
      if (snap.cellKey !== s.cellKey) {
        wrong.push({ barcode: s.barcode, expectCellKey: snap.cellKey, actualCellKey: s.cellKey });
      } else {
        ok += 1;
      }
    });

    task.snapshot.forEach((s) => {
      if (s.status !== 1) return;
      if (!scanMap.has(s.barcode)) miss.push({ barcode: s.barcode, cellKey: s.cellKey });
    });

    const base = task.snapshot.filter((s) => s.status === 1).length || 1;
    const diff: DiffResult = {
      ok,
      miss,
      wrong,
      extra,
      rate: Math.round(((miss.length + wrong.length + extra.length) / base) * 1000) / 10
    };
    const next = tasks.map((t) =>
      t.id === task.id ? { ...t, diff, settled: true, status: '已结算' } : t
    );
    const entry: LogEntry = {
      time: nowText(),
      module: '盘点',
      action: '结算差异',
      target: `${task.id} 漏盘${miss.length} 错位${wrong.length} 账外${extra.length}`
    };
    set({ tasks: next, logs: [entry, ...logs].slice(0, 60) });
    return diff;
  },

  fixWrong: (barcode) => {
    const { tasks, activeTaskId, items } = get();
    const task = tasks.find((t) => t.id === activeTaskId);
    if (!task || !task.diff) return;
    const rec = task.scanned.find((s) => s.barcode === barcode);
    if (!rec) return;

    const nextItems = items.map((it) => (it.barcode === barcode ? { ...it, cellKey: rec.cellKey } : it));
    const nextTasks = tasks.map((t) =>
      t.id === task.id && t.diff
        ? { ...t, diff: { ...t.diff, wrong: t.diff.wrong.filter((w) => w.barcode !== barcode) } }
        : t
    );
    set({ items: nextItems, tasks: nextTasks });
    get().addLog('盘点', '确认改位置', barcode);
  },

  handleMiss: (barcode) => {
    const { tasks, activeTaskId, items } = get();
    const task = tasks.find((t) => t.id === activeTaskId);
    if (!task || !task.diff) return;
    const nextItems = items.map((it) =>
      it.barcode === barcode ? { ...it, status: 6 as Item['status'] } : it
    );
    const nextTasks = tasks.map((t) =>
      t.id === task.id && t.diff
        ? { ...t, diff: { ...t.diff, miss: t.diff.miss.filter((m) => m.barcode !== barcode) } }
        : t
    );
    set({ items: nextItems, tasks: nextTasks });
    get().addLog('盘点', '漏盘转待处理', barcode);
  }
}));

export { DEMO_CELL };
