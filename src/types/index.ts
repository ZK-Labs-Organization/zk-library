export type Side = 'A' | 'B';

/** 册状态：1 在架 2 借出 3 在编 4 遗失 5 剔除 6 待归架 */
export type ItemStatus = 1 | 2 | 3 | 4 | 5 | 6;

export interface Branch {
  code: string;
  name: string;
  hint: string;
}

export interface LocationDef {
  id: string;
  branchCode: string;
  code: string;
  name: string;
  floor: string;
  rows: number;
  shelves: number;
  layers: number;
  sides: 1 | 2;
  cells: number;
  clsFrom: string;
  clsTo: string;
}

export interface Cell {
  /** 16 位规范码，扫码比对值 */
  key: string;
  code: string;
  /** 带连字符的展示码 */
  display: string;
  /** 校验位 */
  cd: number;
  branchCode: string;
  locCode: string;
  row: number;
  shelf: number;
  layer: number;
  side: Side;
  cellNum: number;
  label: 0 | 1 | 2 | 3;
}

export interface Biblio {
  id: string;
  title: string;
  author: string;
  py: string;
  isbn: string;
  cls: string;
  callNo: string;
  pub: string;
  year: number;
  price: number;
}

export interface Item {
  id: string;
  barcode: string;
  biblioId: string;
  cellKey: string | null;
  status: ItemStatus;
  shelvedAt: string;
}

export interface LogEntry {
  time: string;
  module: string;
  action: string;
  target: string;
}

export interface StagedBook {
  barcode: string;
  title: string;
  kind: '新定位' | '移架';
}

export type PatrolResult = '正常' | '错放' | '账外';

export interface PatrolScan {
  barcode: string;
  title: string;
  result: PatrolResult;
  at: string;
  atCellKey?: string | null;
}

export interface Abnormal {
  type: '漏放' | '错放' | '账外';
  barcode: string;
  title: string;
  done: boolean;
  doneText?: string;
}

export interface PatrolState {
  cellKey: string | null;
  scanned: PatrolScan[];
  finished: boolean;
  arrived: number;
  abnormal: Abnormal[];
}

export interface SnapItem {
  barcode: string;
  cellKey: string | null;
  status: ItemStatus;
}

export interface ScanRec {
  barcode: string;
  cellKey: string;
}

export interface DiffWrong {
  barcode: string;
  expectCellKey: string | null;
  actualCellKey: string | null;
}

export interface DiffResult {
  ok: number;
  miss: { barcode: string; cellKey: string | null }[];
  wrong: DiffWrong[];
  extra: { barcode: string; cellKey: string | null }[];
  rate: number;
}

export interface InventoryTask {
  id: string;
  name: string;
  scopeId: string;
  scopeName: string;
  mode: string;
  owner: string;
  deadline: string;
  status: string;
  snapshot: SnapItem[] | null;
  scanned: ScanRec[];
  diff: DiffResult | null;
  settled: boolean;
}

export interface SearchHit {
  biblio: Biblio;
  items: Item[];
}
