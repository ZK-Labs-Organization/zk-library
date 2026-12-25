import React, { useEffect, useRef, useState } from 'react';
import { Button, Input, Picker, Text, View } from '@tarojs/components';
import Taro, { useDidShow, useRouter } from '@tarojs/taro';
import { api } from '../../services/api';
import type { InventoryDetail, InventoryOptions, InventoryStatus, InventorySummary } from '../../types/api';
import { scanCode } from '../../utils/scan';
import { canonicalCellCode, parseCellCode } from '../../utils/code';
import { describeCellCode } from '../../utils/position';
import { REMOTE_API } from '../../config';
import StaffOnly from '../../components/StaffOnly';
import RemoteInventoryPage from './RemoteInventory';
import styles from './index.module.scss';

const statusNames: Record<InventoryStatus, string> = {
  assigned: '待接收', active: '盘点中', settled: '待上报', reported: '已上报'
};
const diffNames = { missing: '漏盘', wrong: '错位', extra: '账外' };

const InventoryPage: React.FC = () => {
  const [tasks, setTasks] = useState<InventorySummary[]>([]);
  const [options, setOptions] = useState<InventoryOptions | null>(null);
  const [detail, setDetail] = useState<InventoryDetail | null>(null);
  const [selectedCell, setSelectedCell] = useState('');
  const [cellInput, setCellInput] = useState('');
  const [bookInput, setBookInput] = useState('');
  const [taskName, setTaskName] = useState('');
  const [roomIndex, setRoomIndex] = useState(0);
  const [assigneeIndex, setAssigneeIndex] = useState(0);
  const [creating, setCreating] = useState(false);
  const [showFinished, setShowFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const initialTask = useRef(Number(useRouter().params.taskId) || 0);

  const run = async (work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const refreshList = async () => {
    setTasks(await api.inventoryTasks());
  };

  const openTask = async (id: number, code = '') => {
    const task = await api.inventoryTask(id, code);
    setDetail(task);
    setSelectedCell(code);
  };

  const loadPage = () => {
    run(async () => {
      const me = await api.me();
      if (initialTask.current) {
        const taskId = initialTask.current;
        initialTask.current = 0;
        await openTask(taskId);
      }
      await refreshList();
      if (me.role === 0) setOptions(await api.inventoryOptions());
    });
  };
  useEffect(loadPage, []);
  useDidShow(loadPage);

  const createTask = () => run(async () => {
    const room = options?.rooms[roomIndex];
    const assignee = options?.assignees[assigneeIndex];
    if (!room || !assignee || !taskName.trim()) throw new Error('请填写任务名称并选择书库和馆员');
    const task = await api.createInventory(taskName.trim(), room.id, assignee.id);
    setNotice('盘点任务已下发');
    setTaskName('');
    setCreating(false);
    await openTask(task.id);
  });

  const cell = detail?.cells.find((item) => item.code === selectedCell);
  const complete = detail?.cells.filter((item) => item.finished_at).length || 0;
  const active = detail?.can_execute && detail.status === 'active';
  const report = detail?.report;
  const total = detail?.cells.length || 0;
  const pct = total ? Math.min(100, Math.round(complete / total * 100)) : 0;
  const step = detail?.status === 'assigned' ? 0 : detail?.status === 'active' ? 1 : detail?.status === 'settled' ? 2 : 3;
  const visibleCells = detail?.cells.filter((item) => showFinished || !item.finished_at) || [];

  const selectCell = (value?: string) => run(async () => {
    if (!detail || !active) throw new Error('当前任务不能实扫');
    const raw = value ?? await scanCode('cell');
    if (raw === null) return;
    if (!raw.trim()) throw new Error('请扫描或输入格位码');
    const normalized = canonicalCellCode(raw);
    const match = detail.cells.find((item) => canonicalCellCode(item.code) === normalized);
    if (!match) throw new Error('该格位码不在本次任务中，请核对标签');
    await openTask(detail.id, match.code);
    setCellInput('');
    setBookInput('');
    setNotice(`已选中 ${describeCellCode(match.code) || match.display}${match.finished_at ? '，该格已完成' : '，可以开始扫码'}`);
  });

  const addBook = (value?: string) => run(async () => {
    if (!detail || !active) throw new Error('当前任务不能实扫');
    if (!cell) throw new Error('请先确认实扫格位');
    if (cell.finished_at) throw new Error('本格已完成，请先重开本格盘点');
    const raw = value ?? await scanCode('book');
    if (raw === null) return;
    const barcode = raw.trim();
    if (!barcode || parseCellCode(barcode)) throw new Error(barcode ? '已扫到格位码，请改扫册条码' : '请扫描或输入册条码');
    const scanned = await api.inventoryScan(detail.id, cell.code, barcode);
    setBookInput('');
    const tip = scanned.duplicate ? '本格已登记' : scanned.result === 'normal' ? '命中账面'
      : scanned.result === 'wrong' ? '位置与账面不同' : '本次盘点账面无该册';
    setNotice(tip + ' · ' + scanned.barcode + ' · ' + scanned.title);
    await openTask(detail.id, cell.code).catch(() => {
      throw new Error('实扫接口已返回，请刷新任务核对刚才的记录');
    });
  });

  const taskAction = (action: 'accept' | 'finish-cell' | 'reopen-cell' | 'remove-scan' | 'settle' | 'report',
    barcode?: string) => run(async () => {
    if (!detail?.can_execute) throw new Error('当前账号没有本任务的操作权限');
    if (action === 'finish-cell' || action === 'settle' || action === 'report') {
      const titles = { 'finish-cell': '确认本格盘点完成', settle: '确认结算差异', report: '确认提交盘点报告' };
      const message = action === 'finish-cell' ? '本格已实扫 ' + (cell?.scanned || 0) + ' 册，检查后确认。' :
        action === 'settle' ? '结算会按任务快照对比实扫记录并锁定结果。' : '上报后管理员可按任务查看报告。';
      const answer = await Taro.showModal({ title: titles[action], content: message });
      if (!answer.confirm) { setNotice('操作已取消'); return; }
    }
    await api.inventoryAction(action, detail.id, cell?.code, barcode);
    const status = {
      accept: '已接收任务', 'finish-cell': '本格已确认完成', 'reopen-cell': '本格已重开，可继续实扫',
      'remove-scan': '已撤回该条实扫', settle: '已结算，可查看差异并上报', report: '盘点报告已上报'
    }[action];
    setNotice(status);
    await openTask(detail.id, selectedCell).catch(() => {
      throw new Error('操作已提交，任务状态刷新失败，请重新打开任务核对');
    });
  });

  return (
    <View className={active ? `${styles.page} ${styles.withFooter}` : styles.page}>
      {error && <Text className={styles.error}>{error}</Text>}
      {notice && <Text className={styles.notice}>{notice}</Text>}
      {busy && !notice && <Text className={styles.notice}>正在处理，请稍候…</Text>}

      {!detail && <>
        <View className={styles.listHead}>
          <View>
            <Text className={styles.heading}>盘点任务</Text>
            <Text className={styles.subHeading}>共 {tasks.length} 项任务</Text>
          </View>
          {options && (
            <Button className={styles.btnPill} disabled={busy} onClick={() => setCreating(!creating)}>
              {creating ? '收起表单' : '+ 下发任务'}
            </Button>
          )}
        </View>

        {options && creating && (
          <View className={styles.card}>
            <Text className={styles.title}>下发书库盘点</Text>
            <Input
              className={styles.input}
              value={taskName}
              maxlength={80}
              placeholder="请输入任务名称"
              placeholderClass={styles.placeholder}
              onInput={(e) => setTaskName(e.detail.value)}
            />
            <Picker
              mode="selector"
              range={options.rooms.map((room) => room.name)}
              value={roomIndex}
              onChange={(e) => setRoomIndex(Number(e.detail.value))}
            >
              <View className={styles.picker}>
                <Text className={styles.pickerLabel}>盘点书库</Text>
                <Text className={styles.pickerVal}>{options.rooms[roomIndex]?.name || '暂无可用书库'} ▾</Text>
              </View>
            </Picker>
            <Picker
              mode="selector"
              range={options.assignees.map((person) => person.name || person.username)}
              value={assigneeIndex}
              onChange={(e) => setAssigneeIndex(Number(e.detail.value))}
            >
              <View className={styles.picker}>
                <Text className={styles.pickerLabel}>负责馆员</Text>
                <Text className={styles.pickerVal}>
                  {options.assignees[assigneeIndex]?.name || options.assignees[assigneeIndex]?.username || '暂无'} ▾
                </Text>
              </View>
            </Picker>
            <Button
              className={styles.btnPrimary}
              disabled={busy || !options.rooms.length || !options.assignees.length}
              onClick={createTask}
            >
              确认下发任务
            </Button>
          </View>
        )}

        <View className={styles.card}>
          <View className={styles.cardHead}>
            <Text className={styles.title}>任务列表</Text>
            <Button className={styles.btnPillGhost} disabled={busy} onClick={() => run(refreshList)}>
              {busy ? '刷新中…' : '刷新'}
            </Button>
          </View>
          {busy && !tasks.length && <Text className={styles.meta}>正在加载任务…</Text>}
          {!busy && !tasks.length && <Text className={styles.meta}>暂无盘点任务</Text>}
          {tasks.map((task) => {
            const taskPct = task.total_cells ? Math.min(100, Math.round(task.done_cells / task.total_cells * 100)) : 0;
            return (
              <View key={task.id} className={styles.row} onClick={() => run(() => openTask(task.id))}>
                <View className={styles.rowHead}>
                  <Text className={styles.itemName}>{task.name}</Text>
                  <Text className={styles.chip}>{statusNames[task.status]}</Text>
                </View>
                <Text className={styles.meta}>{task.room} · {task.assignee}</Text>
                <View className={styles.taskBar}>
                  <View className={styles.miniTrack}>
                    <View className={styles.miniFill} style={{ width: `${taskPct}%` }} />
                  </View>
                  <Text className={styles.taskProgress}>{task.done_cells}/{task.total_cells} 格 ›</Text>
                </View>
              </View>
            );
          })}
        </View>
      </>}

      {detail && <>
        <View className={styles.summary}>
          <View className={styles.summaryTop}>
            <Button className={styles.back} disabled={busy} onClick={() => run(async () => {
              setDetail(null); setSelectedCell(''); await refreshList();
            })}>‹ 任务列表</Button>
            <Text className={styles.summaryPct}>{pct}%</Text>
          </View>
          <Text className={styles.summaryTitle}>{detail.name}</Text>
          <Text className={styles.summaryMeta}>{statusNames[detail.status]} · {complete}/{total} 格完成</Text>
          <View className={styles.track}><View className={styles.fill} style={{ width: pct + '%' }} /></View>
          <View className={styles.steps}>
            {['接收', '逐格盘点', '结算', '上报'].map((label, i) =>
              <Text key={label} className={i <= step ? styles.stepCurrent : styles.stepPending}>{label}</Text>)}
          </View>
          {detail.can_execute && detail.status === 'assigned' &&
            <Button className={styles.btnHeroAction} disabled={busy} onClick={() => taskAction('accept')}>接收盘点任务</Button>}
        </View>

        {active && <>
          <View className={styles.card}>
            <View className={styles.cardHead}>
              <Text className={styles.title}>{cell ? '当前格位' : '选择盘点格位'}</Text>
              {cell && (
                <Button className={styles.btnPill} disabled={busy} onClick={() => selectCell()}>
                  扫描换格
                </Button>
              )}
            </View>
            {cell && (
              <View className={styles.cellHighlight}>
                <Text className={styles.cellCode}>{cell.display}</Text>
                <Text className={styles.meta}>{describeCellCode(cell.code)}</Text>
                <Text className={styles.cellStat}>
                  账面 {cell.expected} 册 · 实扫 {cell.scanned} 册 · {cell.finished_at ? '已确认' : '待确认'}
                </Text>
              </View>
            )}
            <View className={styles.controls}>
              <Input
                className={styles.input}
                value={cellInput}
                placeholder="输入格位码定位"
                placeholderClass={styles.placeholder}
                onInput={(e) => setCellInput(e.detail.value)}
                onConfirm={(e) => selectCell(e.detail.value)}
              />
              <Button className={styles.btnInline} disabled={busy} onClick={() => selectCell(cellInput)}>选择</Button>
            </View>
            {cell && <>
              {cell.finished_at ? (
                <Button className={styles.btnOutline} disabled={busy} onClick={() => taskAction('reopen-cell')}>重开本格盘点</Button>
              ) : (
                <View className={styles.controls}>
                  <Input
                    className={styles.input}
                    value={bookInput}
                    placeholder="手动输入册条码"
                    placeholderClass={styles.placeholder}
                    onInput={(e) => setBookInput(e.detail.value)}
                    onConfirm={(e) => addBook(e.detail.value)}
                  />
                  <Button className={styles.btnInline} disabled={busy} onClick={() => addBook(bookInput)}>登记</Button>
                </View>
              )}
              {detail.scans.map((scan) => (
                <View key={scan.barcode} className={styles.scanRow}>
                  <View className={styles.scanInfo}>
                    <Text className={styles.scanTitle}>{scan.title}</Text>
                    <Text className={styles.scanCode}>{scan.barcode}</Text>
                  </View>
                  {!cell.finished_at && (
                    <Button className={styles.btnDangerPill} disabled={busy} onClick={() => taskAction('remove-scan', scan.barcode)}>
                      撤回
                    </Button>
                  )}
                </View>
              ))}
            </>}
          </View>

          <View className={styles.card}>
            <View className={styles.rowHead}>
              <Text className={styles.title}>格位进度</Text>
              <Button className={styles.btnPillGhost} onClick={() => setShowFinished(!showFinished)}>
                {showFinished ? '只看待完成' : '查看全部'}
              </Button>
            </View>
            {!visibleCells.length && <Text className={styles.meta}>本任务所有格位已完成</Text>}
            <View className={styles.cellGrid}>
              {visibleCells.map((item) => (
                <View
                  key={item.code}
                  className={styles.cellTile + (item.code === selectedCell ? ' ' + styles.cellSelected : '')}
                  onClick={() => selectCell(item.code)}
                >
                  <Text className={styles.tileLabel}>{item.display.split('-').slice(3, 8).join(' / ')}</Text>
                  <Text className={item.finished_at ? styles.tileDone : styles.meta}>
                    {item.finished_at ? '已完成' : item.scanned + '/' + item.expected + ' 册'}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View className={styles.footer}>
            {cell && !cell.finished_at ? <>
              <Button className={styles.secondary} disabled={busy} onClick={() => taskAction('finish-cell')}>确认本格完成</Button>
              <Button className={styles.footerPrimary} disabled={busy} onClick={() => addBook()}>扫册条码</Button>
            </> : complete === total ? (
              <Button className={styles.footerPrimary} disabled={busy} onClick={() => taskAction('settle')}>结算差异</Button>
            ) : (
              <Button className={styles.footerPrimary} disabled={busy} onClick={() => selectCell()}>
                {cell ? '扫下一个格位' : '扫格位码'}
              </Button>
            )}
          </View>
        </>}

        {report && (
          <View className={styles.card}>
            <Text className={styles.title}>盘点报告 #{report.id}</Text>
            <Text className={styles.meta}>{report.operator} · {report.settled_at}</Text>
            <Text className={styles.meta}>账面 {report.expected} · 实扫 {report.scanned} · 原位 {report.matched}</Text>
            <View className={styles.metrics}>
              {[
                { label: '漏盘', count: report.missing, tone: 'missing' },
                { label: '错位', count: report.wrong, tone: 'wrong' },
                { label: '账外', count: report.extra, tone: 'extra' }
              ].map((m) => (
                <View key={m.label} className={styles.metric}>
                  <Text className={`${styles.metricNumber} ${styles['num_' + m.tone]}`}>{m.count}</Text>
                  <Text className={styles.metricLabel}>{m.label}</Text>
                </View>
              ))}
            </View>
            {!report.differences.length && <Text className={styles.meta}>实扫与盘点账面完全一致</Text>}
            {report.differences.map((difference) => (
              <View key={difference.barcode} className={styles.row}>
                <View className={styles.rowHead}>
                  <Text className={styles.itemName}>{difference.title}</Text>
                  <Text className={styles['diff_' + difference.kind]}>{diffNames[difference.kind]}</Text>
                </View>
                <Text className={styles.monoMeta}>册码 {difference.barcode}</Text>
                {difference.expected_cell && <Text className={styles.meta}>账面位置 {describeCellCode(difference.expected_cell)}（{difference.expected_cell}）</Text>}
                {difference.actual_cell && <Text className={styles.meta}>实扫位置 {describeCellCode(difference.actual_cell)}（{difference.actual_cell}）</Text>}
              </View>
            ))}
            {detail.reported_at && <Text className={styles.meta}>已上报 · {detail.reported_at}</Text>}
            {detail.can_execute && detail.status === 'settled' && (
              <Button className={styles.btnPrimary} disabled={busy} onClick={() => taskAction('report')}>上报盘点报告</Button>
            )}
          </View>
        )}
      </>}
    </View>
  );
};

export default function InventoryEntry() {
  return <StaffOnly>{REMOTE_API ? <RemoteInventoryPage /> : <InventoryPage />}</StaffOnly>;
}
