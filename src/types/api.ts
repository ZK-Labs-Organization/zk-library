export interface CellInfo {
  code: string;
  display: string;
  row: number;
  shelf: number;
  layer: number;
  side: string;
  cell_no: number;
  branch: string;
  loc: string;
  branch_name?: string;
  room_name?: string;
}

export interface ExpectItem {
  barcode: string;
  status: number;
  title: string;
  author: string;
  call_no: string;
}

export interface CellPayload {
  cell: CellInfo;
  expect: ExpectItem[];
  expect_count: number;
  on_shelf: number;
}

export type ScanType = 'normal' | 'wrong' | 'extra';

export interface ScanPayload {
  result: ScanType;
  barcode: string;
  title: string;
  call_no?: string;
  status?: number;
  current_cell?: string | null;
  suggest_cell?: string | null;
}

export interface MissItem {
  barcode: string;
  title: string;
}

export interface FinishPayload {
  id: number;
  cell: string;
  operator: string;
  finished_at: string;
  expect_count: number;
  arrived: number;
  miss: MissItem[];
  abnormal: (MissItem & { type: '漏放' | '错放' | '账外' })[];
}

export interface CatalogBook {
  id: string;
  title: string;
  author: string;
  call_no: string;
  available: number;
  copies: { barcode: string; status: number; position: string | null; cell_code?: string | null }[];
}

export interface LedgerRow {
  barcode: string;
  title: string;
  author: string;
  status: number;
  cell_code: string | null;
  position: string | null;
  branch: string;
  last_inventory?: string | null;
}

export interface LedgerPage {
  rows: LedgerRow[];
  total: number;
  branches?: { code: string; name: string }[];
}

export interface UserInfo {
  id: number;
  username: string;
  name: string;
  role: number;
  role_text: string;
  scope: string;
}

export interface Dashboard {
  library_name: string;
  branches: { code: string; name: string }[];
  branch: string;
  all_library: boolean;
  stats: { total: number; on_shelf: number; located: number; unlocated: number; shelves: number; cells: number };
  tasks: { id: number | string; name: string; status: InventoryStatus; branch_name: string; room: string; done_cells: number; total_cells: number; progress_unit?: '册' | '格' }[];
  task_error?: string;
  logs: { id: number; action: string; target: string; created_at: string }[];
  log_error?: string;
  log_scope: string;
}

export interface LocateEntry {
  barcode: string;
  from_cell: string | null;
  reason: string;
}

export type InventoryStatus = 'assigned' | 'active' | 'settled' | 'reported';

export interface InventorySummary {
  id: number;
  name: string;
  room: string;
  assignee: string;
  status: InventoryStatus;
  total_cells: number;
  done_cells: number;
}

export interface InventoryReport {
  id: number;
  operator: string;
  settled_at: string;
  expected: number;
  scanned: number;
  matched: number;
  missing: number;
  wrong: number;
  extra: number;
  differences: {
    barcode: string; title: string; kind: 'missing' | 'wrong' | 'extra';
    expected_cell: string | null; actual_cell: string | null;
  }[];
}

export interface InventoryDetail {
  id: number;
  name: string;
  status: InventoryStatus;
  can_execute: boolean;
  reported_at: string | null;
  cells: { code: string; display: string; finished_at: string | null; expected: number; scanned: number }[];
  scans: { barcode: string; title: string }[];
  report: InventoryReport | null;
}

export interface InventoryOptions {
  rooms: { id: string; name: string }[];
  assignees: { id: number; name: string; username: string }[];
}
