import { create } from 'qrcode/lib/core/qrcode';

export function cellQrRows(code: string): string[] {
  const { modules } = create(code, { errorCorrectionLevel: 'M' });
  const rows: string[] = [];
  for (let row = 0; row < modules.size; row += 1) {
    let bits = '';
    for (let column = 0; column < modules.size; column += 1) {
      bits += modules.get(row, column) ? '1' : '0';
    }
    rows.push(bits);
  }
  return rows;
}
