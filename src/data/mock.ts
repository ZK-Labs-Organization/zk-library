import type { Biblio, Cell, InventoryTask, Item } from '../types';
import { LOCATIONS } from './locations';
import { generateCells, makeCell } from '../utils/code';

/** 全部格位（4 个书库，共 3000+ 个，含 A/B 两面） */
export const CELLS: Cell[] = LOCATIONS.reduce<Cell[]>((acc, loc) => acc.concat(generateCells(loc)), []);

const loc301 = LOCATIONS.find((l) => l.code === '301') as (typeof LOCATIONS)[number];

/** 演示格位：三楼文学书库 1 排 1 架 2 层 A 面 1 格 */
export const DEMO_CELL = makeCell(loc301, 1, 1, 2, 'A', 1);

export const BIBLIOS: Biblio[] = [
  { id: 'T001', title: '红楼梦', author: '曹雪芹', py: 'hlm', isbn: '9787020002207', cls: 'I242.4', callNo: 'I242.4/C155', pub: '人民文学出版社', year: 1996, price: 59.7 },
  { id: 'T002', title: '平凡的世界', author: '路遥', py: 'pfsj', isbn: '9787530216781', cls: 'I247.57', callNo: 'I247.57/L880', pub: '北京十月文艺出版社', year: 2017, price: 108 },
  { id: 'T003', title: '京华烟云', author: '林语堂', py: 'jhyy', isbn: '9787544273107', cls: 'I246.57', callNo: 'I246.57/L568', pub: '南海出版公司', year: 2015, price: 49.8 },
  { id: 'T004', title: '活着', author: '余华', py: 'hz', isbn: '9787506365437', cls: 'I247.57', callNo: 'I247.57/Y760', pub: '作家出版社', year: 2012, price: 28 },
  { id: 'T005', title: '中国哲学简史', author: '冯友兰', py: 'zgzxjs', isbn: '9787301215692', cls: 'B261', callNo: 'B261/F500', pub: '北京大学出版社', year: 2013, price: 45 },
  { id: 'T006', title: '乡土中国', author: '费孝通', py: 'xtzg', isbn: '9787208061644', cls: 'C912.82', callNo: 'C912.82/F390', pub: '上海人民出版社', year: 2006, price: 22 },
  { id: 'T007', title: '万历十五年', author: '黄仁宇', py: 'wlswsn', isbn: '9787108009821', cls: 'K248.3', callNo: 'K248.3/H900', pub: '生活·读书·新知三联书店', year: 1997, price: 18 },
  { id: 'T008', title: '经济学原理', author: '曼昆', py: 'jjxyl', isbn: '9787301256909', cls: 'F0', callNo: 'F0/M555', pub: '北京大学出版社', year: 2015, price: 88 },
  { id: 'T009', title: '算法导论', author: '科尔曼', py: 'sfdl', isbn: '9787111407010', cls: 'TP301.6', callNo: 'TP301.6/K526', pub: '机械工业出版社', year: 2013, price: 128 },
  { id: 'T010', title: '围城', author: '钱钟书', py: 'wc', isbn: '9787020024759', cls: 'I246.5', callNo: 'I246.5/Q200', pub: '人民文学出版社', year: 1991, price: 19 },
  { id: 'T011', title: '边城', author: '沈从文', py: 'bc', isbn: '9787530215746', cls: 'I246.5', callNo: 'I246.5/S380', pub: '北京十月文艺出版社', year: 2017, price: 32 },
  { id: 'T012', title: '社会学概论', author: '郑杭生', py: 'shxgl', isbn: '9787300238615', cls: 'C91', callNo: 'C91/Z450', pub: '中国人民大学出版社', year: 2019, price: 56 }
];

const PLANS: [string, number][] = [
  ['T001', 3], ['T002', 6], ['T003', 4], ['T004', 6], ['T005', 4], ['T006', 5],
  ['T007', 4], ['T008', 5], ['T009', 4], ['T010', 5], ['T011', 3], ['T012', 4]
];

function buildItems(): Item[] {
  const items: Item[] = [];
  const cursor: Record<string, number> = { '301': 2, '302': 0, '401': 0 };
  let barcodeNo = 1;

  PLANS.forEach(([biblioId, count]) => {
    const biblio = BIBLIOS.find((b) => b.id === biblioId);
    if (!biblio) return;
    const first = biblio.cls.charAt(0);
    let locCode = '301';
    if ('BCK'.includes(first)) locCode = '302';
    if ('FNT'.includes(first)) locCode = '401';
    const list = CELLS.filter((c) => c.locCode === locCode && c.branchCode === '01');

    for (let k = 0; k < count; k += 1) {
      const cell = list[(cursor[locCode] + k * 17) % list.length];
      const idx = items.length;
      const barcode = `B2024${String(barcodeNo).padStart(4, '0')}`;
      barcodeNo += 1;
      let status: Item['status'] = 1;
      if (idx % 13 === 0) status = 2;
      if (idx % 19 === 0) status = 6;
      if (idx % 29 === 0) status = 4;
      if (idx % 31 === 0) status = 5;

      items.push({
        id: `IT${String(idx + 1).padStart(6, '0')}`,
        barcode,
        biblioId,
        cellKey: cell.key,
        status,
        shelvedAt: `2026-11-${String(2 + (idx % 25)).padStart(2, '0')}`
      });
    }
    cursor[locCode] += count * 17 + 1;
  });

  // 演示格：放 6 册（其中 B20240006 借出），供巡架演示"应在架 5 册"
  ['B20240001', 'B20240002', 'B20240003', 'B20240004', 'B20240005', 'B20240006'].forEach((bc) => {
    const target = items.find((i) => i.barcode === bc);
    if (target) target.cellKey = DEMO_CELL.key;
  });
  const lent = items.find((i) => i.barcode === 'B20240006');
  if (lent) lent.status = 2;

  return items;
}

export const SEED_ITEMS: Item[] = buildItems();

export const SEED_TASKS: InventoryTask[] = [
  {
    id: 'IV202612001',
    name: '2026 年第四季度三楼文学书库盘点',
    scopeId: 'L301',
    scopeName: '本部图书馆 · 三楼文学书库',
    mode: '扫码盘点',
    owner: '王老师',
    deadline: '2026-12-31',
    status: '待快照',
    snapshot: null,
    scanned: [],
    diff: null,
    settled: false
  },
  {
    id: 'IV202611002',
    name: '东校区分馆综合书库抽盘',
    scopeId: 'L201',
    scopeName: '东校区分馆 · 二楼综合书库',
    mode: '扫码盘点',
    owner: '李老师',
    deadline: '2026-12-20',
    status: '已关闭',
    snapshot: [],
    scanned: [],
    diff: null,
    settled: true
  }
];
