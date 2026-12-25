import type { Cell, LocationDef, Side } from '../types';
import { SCHOOL_CODE } from '../data/locations';

/** 字符取值：A=10 … Z=35，数字取本身 */
function charVal(ch: string): number {
  const u = ch.toUpperCase();
  if (u >= 'A' && u <= 'Z') return u.charCodeAt(0) - 55;
  return parseInt(u, 10) || 0;
}

/** 校验位：前 15 位加权求和（偶数位 ×3、奇数位 ×7），取 (10 - 和 % 10) % 10 */
export function checkDigit(code15: string): number {
  let sum = 0;
  for (let i = 0; i < code15.length; i += 1) {
    const v = charVal(code15.charAt(i));
    sum += i % 2 === 0 ? v * 3 : v * 7;
  }
  return (10 - (sum % 10)) % 10;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 按规则拼一个格位：学校2 + 分馆2 + 书库3 + 排2 + 架2 + 层1 + 面1 + 格2 + 校验1 */
export function makeCell(
  loc: LocationDef,
  row: number,
  shelf: number,
  layer: number,
  side: Side,
  cellNum: number
): Cell {
  const raw =
    SCHOOL_CODE + loc.branchCode + loc.code + pad2(row) + pad2(shelf) + String(layer) + side + pad2(cellNum);
  const cd = checkDigit(raw);
  return {
    key: raw + cd,
    code: raw + cd,
    display: [
      SCHOOL_CODE,
      loc.branchCode,
      loc.code,
      pad2(row),
      pad2(shelf),
      String(layer),
      side,
      pad2(cellNum),
      String(cd)
    ].join('-'),
    cd,
    branchCode: loc.branchCode,
    locCode: loc.code,
    row,
    shelf,
    layer,
    side,
    cellNum,
    label: 0
  };
}

/** 按排 / 架 / 层 / 面 / 格展开一个书库的全部格位 */
export function generateCells(loc: LocationDef): Cell[] {
  const out: Cell[] = [];
  const sides: Side[] = loc.sides === 1 ? ['A'] : ['A', 'B'];
  for (let row = 1; row <= loc.rows; row += 1) {
    for (let shelf = 1; shelf <= loc.shelves; shelf += 1) {
      for (let layer = 1; layer <= loc.layers; layer += 1) {
        sides.forEach((side) => {
          for (let cellNum = 1; cellNum <= loc.cells; cellNum += 1) {
            out.push(makeCell(loc, row, shelf, layer, side, cellNum));
          }
        });
      }
    }
  }
  return out;
}

/** 去掉连字符等非字母数字，统一大写 */
export function normalizeCode(input: string): string {
  return String(input || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');
}

export function parseCellCode(input: string) {
  const code = normalizeCode(input);
  const parts = /^([A-Z0-9]{2})(\d{2})(\d{3})(\d{2})(\d{2})(\d)([AB])(\d{2})(\d)?$/.exec(code);
  if (!parts) return null;
  const [, , branch, room, row, shelf, layer, side, cell, digit] = parts;
  return {
    code: digit ? code : code + checkDigit(code),
    branch, room, row: Number(row), shelf: Number(shelf), layer: Number(layer),
    side, cell_no: Number(cell)
  };
}

export function canonicalCellCode(input?: string | null): string {
  return input ? parseCellCode(input)?.code || input.trim().toUpperCase() : '';
}

/** 支持展示码、15 位裸码、16 位规范码三种输入 */
export function findCellByCode(cells: Cell[], input: string): Cell | undefined {
  let code = normalizeCode(input);
  if (!code) return undefined;
  if (code.length === 15) {
    code += String(checkDigit(code));
  }
  return cells.find((c) => c.code === code);
}
