import type { Cell } from '../types';
import { BRANCHES, LOCATIONS } from '../data/locations';
import type { CellInfo } from '../types/api';
import { parseCellCode } from './code';

export function describeCell(cell: CellInfo): string {
  return [
    cell.branch_name || (cell.branch && `分馆 ${cell.branch}`),
    cell.room_name || (cell.loc && `书库 ${cell.loc}`),
    `第${cell.row}排 第${cell.shelf}架 第${cell.layer}层 ${cell.side}面 第${cell.cell_no}格`
  ].filter(Boolean).join(' · ');
}

export function describeCellCode(code: string, branchName?: string, roomName?: string): string | null {
  const cell = parseCellCode(code);
  if (!cell) return null;
  return describeCell({
    ...cell, display: code, loc: cell.room,
    branch_name: branchName || `分馆 ${cell.branch}`,
    room_name: roomName || `书库 ${cell.room}`
  });
}

export function locNameOf(cell: Cell): string {
  const loc = LOCATIONS.find((l) => l.code === cell.locCode && l.branchCode === cell.branchCode);
  return loc ? loc.name : cell.locCode;
}

export function branchNameOf(cell: Cell): string {
  const branch = BRANCHES.find((b) => b.code === cell.branchCode);
  return branch ? branch.name : cell.branchCode;
}

/** 自然语言位置：分馆 · 书库 第X排 第Y架 第Z层 A面 第N格 */
export function natPos(cell: Cell | null | undefined): string {
  if (!cell) return '未定位';
  return `${branchNameOf(cell)} · ${locNameOf(cell)} 第${cell.row}排 第${cell.shelf}架 第${cell.layer}层 ${cell.side}面 第${cell.cellNum}格`;
}

/** 短位置：第1排 第1架 第2层 A面 第1格 */
export function shortPos(cell: Cell | null | undefined): string {
  if (!cell) return '未定位';
  return `第${cell.row}排 第${cell.shelf}架 第${cell.layer}层 ${cell.side}面 第${cell.cellNum}格`;
}

/** 路径提示：给读者的行走指引 */
export function pathHint(cell: Cell | null | undefined): string {
  if (!cell) return '';
  const loc = LOCATIONS.find((l) => l.code === cell.locCode && l.branchCode === cell.branchCode);
  const branch = BRANCHES.find((b) => b.code === cell.branchCode);
  const head = (branch ? branch.hint : '').replace('{floor}', loc ? loc.floor : '');
  return `${head}，进入书库后沿主通道走到第 ${cell.row} 排，第 ${cell.shelf} 架，自上而下第 ${cell.layer} 层，${cell.side} 面从左数第 ${cell.cellNum} 格`;
}
