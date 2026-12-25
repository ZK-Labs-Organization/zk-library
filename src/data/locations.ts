import type { Branch, LocationDef } from '../types';

export const SCHOOL_CODE = 'SX';
export const SCHOOL_NAME = '星河大学';

export const BRANCHES: Branch[] = [
  { code: '01', name: '本部图书馆', hint: '进馆后左转乘电梯上{floor}楼' },
  { code: '02', name: '东校区分馆', hint: '进馆直行到底，右手楼梯上{floor}楼' }
];

export const LOCATIONS: LocationDef[] = [
  {
    id: 'L301',
    branchCode: '01',
    code: '301',
    name: '三楼文学书库',
    floor: '3',
    rows: 10,
    shelves: 4,
    layers: 5,
    sides: 2,
    cells: 4,
    clsFrom: 'I',
    clsTo: 'I'
  },
  {
    id: 'L302',
    branchCode: '01',
    code: '302',
    name: '四楼社科书库',
    floor: '4',
    rows: 8,
    shelves: 4,
    layers: 5,
    sides: 2,
    cells: 3,
    clsFrom: 'B',
    clsTo: 'K'
  },
  {
    id: 'L401',
    branchCode: '01',
    code: '401',
    name: '五楼科技书库',
    floor: '5',
    rows: 4,
    shelves: 3,
    layers: 5,
    sides: 2,
    cells: 3,
    clsFrom: 'N',
    clsTo: 'Z'
  },
  {
    id: 'L201',
    branchCode: '02',
    code: '201',
    name: '二楼综合书库',
    floor: '2',
    rows: 6,
    shelves: 3,
    layers: 5,
    sides: 2,
    cells: 3,
    clsFrom: 'A',
    clsTo: 'Z'
  }
];
