import Taro from '@tarojs/taro';
import { API_BASE, REMOTE_API } from '../config';
import { remoteServices } from './remote';
import { canonicalCellCode, parseCellCode } from '../utils/code';
import { describeCellCode } from '../utils/position';
import type { CatalogBook, CellPayload, Dashboard, FinishPayload, InventoryDetail, InventoryOptions, InventorySummary, LedgerPage, LocateEntry, UserInfo } from '../types/api';

const TOKEN_KEY = 'lib_sid';
let loginRedirect: Promise<unknown> | null = null;

function redirectToLogin(): void {
  if (loginRedirect) return;
  const pages = Taro.getCurrentPages();
  // 启动期间页面栈尚未建立，首次入口本身就是登录页。
  if (!pages.length) return;
  const route = pages[pages.length - 1].route || '';
  if (route === 'pages/login/index') return;
  loginRedirect = Taro.reLaunch({ url: '/pages/login/index' })
    .catch((error) => console.error('[Api] 返回登录页失败', error))
    .finally(() => { loginRedirect = null; });
}

export interface ApiResp<T> {
  ok: boolean;
  msg: string;
  data: T;
}

function getToken(): string {
  try {
    return (Taro.getStorageSync(TOKEN_KEY) as string) || '';
  } catch (e) {
    console.error('[Api] 读取会话失败', e);
    return '';
  }
}

export function hasSession(): boolean {
  return Boolean(getToken());
}

function saveLoginSession(header: Record<string, string>, cookies: string[]): void {
  const raw = Object.entries(header).find(([name]) => name.toLowerCase() === 'set-cookie')?.[1];
  const cookie = [raw, ...cookies].map((value) => /\blib_sid=([^;,\s]+)/.exec(value || ''))
    .find((match) => match !== null);
  if (!cookie) throw new Error('登录响应缺少会话信息，请重新登录');
  Taro.setStorageSync(TOKEN_KEY, cookie[1]);
}

export function clearToken(): void {
  try {
    Taro.removeStorageSync(TOKEN_KEY);
  } catch (e) {
    console.error('[Api] 清理会话失败', e);
  }
}

export async function request<T = unknown>(
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: Record<string, unknown>
): Promise<T> {
  const header: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) {
    if (REMOTE_API) header.Authorization = 'Bearer ' + token;
    else header.Cookie = `lib_sid=${token}`;
  }

  let res: Taro.request.SuccessCallbackResult<ApiResp<T>>;
  try {
    const send = () => Taro.request<ApiResp<T>>({
      url: API_BASE + path, method, data: body, header
    });
    const pause = () => new Promise<void>(resolve => setTimeout(resolve, 500));
    try {
      res = await send();
    } catch (error) {
      if (method !== 'GET') throw error;
      await pause();
      res = await send();
    }
    if (method === 'GET' && [502, 503, 504].includes(res.statusCode)) {
      await pause();
      res = await send();
    }
  } catch (e) {
    console.error('[Api] 请求失败', path, e);
    const message = (e as { errMsg?: string; message?: string } | null)?.errMsg ||
      (e as Error | null)?.message || String(e);
    if (/url not in domain|合法域名/i.test(message)) {
      throw new Error(`请求域名校验失败\n地址：${API_BASE + path.split('?')[0]}\n微信返回：${message}`);
    }
    if (/timeout|超时/i.test(message)) throw new Error('服务器请求超时，请检查网络后重试');
    throw new Error(`无法连接后端（${message}）`);
  }

  const payload = res.data;
  if (res.statusCode === 401 && path !== '/login') {
    clearToken();
    redirectToLogin();
    throw new Error('登录已过期，请重新登录');
  }
  if (res.statusCode < 200 || res.statusCode >= 300 || payload?.ok !== true) {
    throw new Error((payload && payload.msg) || `请求失败 HTTP ${res.statusCode}`);
  }
  if (path === '/login') {
    const session = payload.data as { token?: string };
    if (session.token) Taro.setStorageSync(TOKEN_KEY, session.token);
    else saveLoginSession(res.header, res.cookies || []);
    remoteApi.clearCache();
  }
  if (path === '/logout') remoteApi.clearCache();
  return payload.data;
}

const localApi = {
  ledger: (keyword: string, branch: string, offset: number, status = '') =>
    request<LedgerPage>('/ledger?kw=' + encodeURIComponent(keyword) + '&branch=' + encodeURIComponent(branch) +
      '&offset=' + offset + '&status=' + encodeURIComponent(status)),
  meta: () => request<{ library_name: string; school_name: string }>('/meta'),
  dashboard: (branch = '') => request<Dashboard>(`/dashboard?branch=${encodeURIComponent(branch)}`),
  login: (username: string, password: string) =>
    request<{ id: number; username: string; name: string; role: number; role_text: string; scope: string }>(
      '/login', 'POST', { username, password }),
  me: () => request<UserInfo>('/me'),
  catalog: (keyword: string) => request<CatalogBook[]>(`/catalog?kw=${encodeURIComponent(keyword)}`),
  stats: () => request<Record<string, number>>('/stats'),
  cell: (code: string) => request<CellPayload>(`/cell?code=${encodeURIComponent(code)}`),
  scan: (cell: string, barcode: string) => request('/patrol/scan', 'POST', { cell, barcode }),
  action: (cell: string, barcode: string, action: string) =>
    request('/patrol/action', 'POST', { cell, barcode, action }),
  finish: (cell: string, scanned: string[], expected: string[], key: string) =>
    request<FinishPayload>('/patrol/finish', 'POST', { cell, scanned, expected, request_key: key }),
  item: (barcode: string) =>
    request<{ cell_code: string | null; status: number; title?: string; author?: string }>(`/item?barcode=${encodeURIComponent(barcode)}`),
  locate: (cell: string, barcode: string, fromCell: string | null, reason: string) =>
    request<{ cell: string }>('/locate', 'POST', { cell, barcode, from_cell: fromCell, reason }),
  locateBatch: (cell: string, requestKey: string, entries: LocateEntry[]) =>
    request<{ id: number; count: number; undone: boolean }>('/locate/batch', 'POST',
      { cell, request_key: requestKey, entries }),
  undoBatch: (id: number) => request('/locate/undo', 'POST', { id }),
  inventoryTasks: () => request<InventorySummary[]>('/inventory/tasks'),
  inventoryOptions: () => request<InventoryOptions>('/inventory/options'),
  inventoryTask: (id: number, cell = '') =>
    request<InventoryDetail>(`/inventory/task?id=${id}&cell=${encodeURIComponent(cell)}`),
  createInventory: (name: string, locationId: string, assigneeId: number) =>
    request<{ id: number }>('/inventory/create', 'POST', { name, location_id: locationId, assignee_id: assigneeId }),
  inventoryAction: (action: 'accept' | 'finish-cell' | 'reopen-cell' | 'remove-scan' | 'settle' | 'report',
    taskId: number, cell?: string, barcode?: string) =>
    request(`/inventory/${action}`, 'POST', { task_id: taskId, cell, barcode }),
  inventoryScan: (taskId: number, cell: string, barcode: string) =>
    request<{ barcode: string; title: string; duplicate: boolean; result?: 'normal' | 'wrong' | 'extra' }>(
      '/inventory/scan', 'POST', { task_id: taskId, cell, barcode }),
  returnBook: (barcode: string) => request('/loans/return', 'POST', { barcode }),
  logout: () => request('/logout', 'POST')
};

const remoteApi = remoteServices(request);
export const remoteLocation = {
  locateMany: remoteApi.locateMany,
  removeFromShelf: remoteApi.removeFromShelf,
  locationLogs: remoteApi.locationLogs
};
const services = REMOTE_API ? { ...localApi, ...remoteApi } : localApi;
export const api = {
  ...services,
  cell: (input: string) => {
    const code = input.trim();
    if (/^\d{7}$/.test(code)) {
      return Promise.reject(new Error('这是册条码，请先扫描书架格位码'));
    }
    return services.cell(parseCellCode(code)?.code || code);
  },
  locate: async (target: string, barcode: string, fromCell: string | null, reason: string) => {
    const before = await services.item(barcode);
    if (![1, 6].includes(Number(before.status))) throw new Error(`册码 ${barcode} 当前状态不允许上架，请核查借阅或馆藏记录`);
    if (canonicalCellCode(before.cell_code) !== canonicalCellCode(fromCell)) {
      throw new Error(`原格位已变化，后台当前格位为 ${before.cell_code || '未定位'}，请重新查询本册再提交`);
    }
    await services.locate(target, barcode, before.cell_code, reason);
    const after = await services.item(barcode).catch((error: Error) => {
      throw new Error(`提交后无法核实册码 ${barcode} 的位置，请先查询本册，避免重复提交（${error.message}）`);
    });
    if (Number(after.status) !== 1 || canonicalCellCode(after.cell_code) !== canonicalCellCode(target)) {
      const actual = after.cell_code ? describeCellCode(after.cell_code) : null;
      const location = actual ? `${actual}（${after.cell_code}）` : after.cell_code || '未定位';
      throw new Error(`后台未确认上架到 ${target}，册码 ${barcode} 当前为 ${location}，馆藏状态 ${after.status}`);
    }
    return after;
  }
};
