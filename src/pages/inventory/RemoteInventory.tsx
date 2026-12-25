import { useEffect, useRef, useState } from 'react';
import { Button, Input, Text, View } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import { api, request } from '../../services/api';
import { inventoryPosition, inventoryScanResult, loadRemoteInventory, needsVerifiedRescan, remoteTaskSummary, visibleTasks } from '../../services/remote-inventory';
import type { RemoteInventory, RemoteTask } from '../../services/remote-inventory';
import type { CellInfo, UserInfo } from '../../types/api';
import { scanCode } from '../../utils/scan';
import { canonicalCellCode, parseCellCode } from '../../utils/code';
import { describeCell } from '../../utils/position';
import styles from './index.module.scss';

function InventoryPosition({ data, code, label }: { data: RemoteInventory; code: string; label: string }) {
  return <>
    <Text className={styles.meta}>{label} {inventoryPosition(data, code)}</Text>
    <Text className={styles.monoMeta}>格位码 {code}</Text>
  </>;
}

export default function RemoteInventoryPage() {
  const route = useRouter();
  const [selected, setSelected] = useState(route.params.taskId || '');
  const [data, setData] = useState<RemoteInventory | null>(null);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [cell, setCell] = useState<CellInfo | null>(null);
  const [cellInput, setCellInput] = useState('');
  const [barcode, setBarcode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const refresh = async () => {
    const [me, inventory] = await Promise.all([api.me(), loadRemoteInventory(request)]);
    setUser(me);
    setData(inventory);
    return inventory;
  };
  const run = async (label: string, work: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice(`正在${label}…`);
    try { await work(); }
    catch (e) { setNotice(''); setError(`${label}未完成：${(e as Error).message}`); }
    finally { lock.current = false; setBusy(false); }
  };
  const reload = () => run('同步盘点任务', async () => {
    await refresh();
    setNotice('盘点任务已同步');
  });
  useEffect(() => { void reload(); }, []);
  const tasks = data && user ? visibleTasks(data, user) : [];
  const task = tasks.find(t => t.id === selected);
  const open = (t: RemoteTask) => {
    if (lock.current) return;
    setSelected(t.id); setCell(null); setCellInput(''); setBarcode(''); setError('');
    setNotice(`已打开任务「${t.name}」`);
  };
  const active = !!task && !task.settled && !['待快照', '已结算', '已关闭'].includes(task.status);

  const selectCell = (value: string) => run('确认格位', async () => {
    if (!task || !data || !active) throw new Error('当前任务不能实扫，请刷新任务状态');
    if (!value.trim()) throw new Error('请扫描或输入格位码');
    setCell(null);
    const result = await api.cell(value.trim());
    const room = data.locations.find(l => l.id === task.scopeId);
    if (!room || result.cell.branch !== room.branch_code || result.cell.loc !== room.code) {
      throw new Error('该格位不在本任务书库范围内');
    }
    const range = task.scopeName.match(/第\s*(\d+)\s*[–—~～至-]\s*(\d+)\s*排/);
    if (range && (result.cell.row < Number(range[1]) || result.cell.row > Number(range[2]))) {
      throw new Error('该格位不在任务指定的排范围内');
    }
    setCell(result.cell);
    setCellInput('');
    setBarcode('');
    setNotice(`已选中 ${describeCell(result.cell)}，可以开始扫册条码`);
  });
  const scanBook = (value: string) => run('记录实扫', async () => {
    const code = value.trim();
    if (!task || !active) throw new Error('当前任务不能实扫，请刷新任务状态');
    if (!cell || !data) throw new Error('请先确认实扫格位');
    if (!code || parseCellCode(code)) throw new Error(code ? '已扫到格位码，请改扫图书册条码' : '请扫描或输入册条码');
    const prior = task.scanned.find(s => s.barcode === code);
    if (prior && !needsVerifiedRescan(task, prior)) throw new Error(`册码 ${code} 已记录在 ${inventoryPosition(data, prior.cell)}（${prior.cell}）`);
    await request('/inventory/scan', 'POST', { id: task.id, cell: cell.code, barcodes: [code] });
    const latest = await refresh().catch(() => {
      throw new Error('提交后无法读取实扫结果。请先刷新任务，核对本册是否已记录');
    });
    const updated = latest.tasks.find(t => t.id === task.id);
    const saved = updated?.scanned.find(s => s.barcode === code);
    if (!updated || !saved) throw new Error(`后台实扫记录中未找到册码 ${code}，请刷新核对`);
    if (needsVerifiedRescan(updated, saved)) throw new Error('后台尚未确认本册的实扫格位');
    if (canonicalCellCode(saved.cell) !== canonicalCellCode(cell.code)) {
      throw new Error(`本册后台已登记在 ${inventoryPosition(latest, saved.cell)}（${saved.cell}）`);
    }
    const result = inventoryScanResult(updated, saved);
    const tip = result.kind === 'wrong'
      ? `错位，应在 ${inventoryPosition(latest, result.expected)}（${result.expected}）`
      : { match: '与账面相符', extra: '账外，快照无本册', 'not-on-shelf': '快照显示此册不在架' }[result.kind];
    setBarcode('');
    setNotice(`已记录册码 ${code} · ${tip}`);
    Taro.showToast({ title: result.kind === 'match' ? '记录成功' : '已记录，请核对提示', icon: 'none' });
  });
  const snapshot = () => run('生成账面快照', async () => {
    if (!task || user?.role !== 0 || task.status !== '待快照') throw new Error('当前账号或任务状态不支持生成快照');
    await request('/inventory/snapshot', 'POST', { id: task.id });
    const latest = await refresh().catch(() => { throw new Error('请求已提交，请刷新确认账面快照是否生成'); });
    const updated = latest.tasks.find(t => t.id === task.id);
    if (!updated || updated.status === '待快照') throw new Error('后台尚未确认快照，请刷新核对');
    setNotice(`已生成账面快照，共 ${updated.snapshot.filter(s => s.status === 1).length} 册应在架`);
  });
  const settle = () => run('结算盘点任务', async () => {
    if (!task || !active) throw new Error('当前任务不能结算，请刷新任务状态');
    const pending = task.scanned.filter(s => needsVerifiedRescan(task, s)).length;
    if (pending) throw new Error(`还有 ${pending} 册旧记录待复扫，请确认实物格位后逐册重扫`);
    const answer = await Taro.showModal({
      title: '结算并提交结果',
      content: '将按已录入的实扫记录计算漏盘、错位和账外，结果同步到管理端。请确认已完成现场核对。'
    });
    if (!answer.confirm) { setNotice('已取消结算，可继续实扫'); return; }
    await request('/inventory/settle', 'POST', { id: task.id });
    const latest = await refresh().catch(() => { throw new Error('结算请求已提交，请刷新确认报告是否生成'); });
    const updated = latest.tasks.find(t => t.id === task.id);
    if (!updated?.diff || !(updated.settled || ['已结算', '已关闭'].includes(updated.status))) {
      throw new Error('后台尚未确认结算结果，请刷新核对');
    }
    setCell(null);
    setNotice(`结算已同步：相符 ${updated.diff.ok} 册，漏盘 ${updated.diff.miss.length} 册，错位 ${updated.diff.wrong.length} 册，账外 ${updated.diff.extra.length} 册`);
    Taro.showToast({ title: '盘点结果已结算', icon: 'success' });
  });

  return <View className={styles.page}>
    {!active && error && <Text className={styles.error}>{error}</Text>}
    {!active && notice && <Text className={styles.notice}>{notice}</Text>}
    {!data && (
      <View className={styles.card}>
        <Button className={styles.btnPrimary} disabled={busy} onClick={reload}>
          {busy ? '正在加载…' : '重新加载任务'}
        </Button>
      </View>
    )}
    {data && !task && <>
      <View className={styles.listHead}>
        <View>
          <Text className={styles.heading}>盘点任务</Text>
          <Text className={styles.subHeading}>选择任务查看范围与进度（由管理端创建）</Text>
        </View>
        <Button className={styles.btnPillGhost} disabled={busy} onClick={reload}>
          {busy ? '刷新中…' : '刷新'}
        </Button>
      </View>
      {tasks.map(t => {
        const summary = remoteTaskSummary(t, data);
        const pct = summary.total_cells ? Math.min(100, Math.round(summary.done_cells / summary.total_cells * 100)) : 0;
        return <View key={t.id} className={styles.card} onClick={() => open(t)}>
          <View className={styles.rowHead}>
            <Text className={styles.itemName}>{t.name}</Text>
            <Text className={styles.chip}>{t.status}</Text>
          </View>
          <Text className={styles.meta}>{t.scopeName}</Text>
          <View className={styles.taskBar}>
            <View className={styles.miniTrack}>
              <View className={styles.miniFill} style={{ width: `${pct}%` }} />
            </View>
            <Text className={styles.taskProgress}>已扫 {summary.done_cells}/{summary.total_cells} 册 ›</Text>
          </View>
        </View>;
      })}
      {!tasks.length && <View className={styles.card}>
        <Text className={styles.meta}>暂无可见任务。管理员任务负责人需与馆员姓名或账号一致。</Text>
      </View>}
    </>}
    {data && task && <>
      <View className={styles.summary}>
        {(() => {
          const s = remoteTaskSummary(task, data);
          const pct = s.total_cells ? Math.min(100, Math.round(s.done_cells / s.total_cells * 100)) : 0;
          return <>
            <View className={styles.summaryTop}>
              <Button className={styles.back} disabled={busy} onClick={() => { setSelected(''); setCell(null); setError(''); setNotice(''); }}>‹ 任务列表</Button>
              <Text className={styles.summaryPct}>{pct}%</Text>
            </View>
            <Text className={styles.summaryTitle}>{task.name}</Text>
            <Text className={styles.summaryMeta}>{task.scopeName}</Text>
            <Text className={styles.summaryMeta}>负责人 {task.owner || '未填写'} · {task.status} · 已扫 {s.done_cells}/{s.total_cells} 册</Text>
            <View className={styles.track}><View className={styles.fill} style={{ width: pct + '%' }} /></View>
          </>;
        })()}
      </View>

      <Button className={styles.btnOutline} disabled={busy} onClick={reload}>刷新任务状态</Button>

      {task.status === '待快照' && <View className={styles.card}>
        <Text className={styles.title}>等待账面快照</Text>
        <Text className={styles.meta}>请先在管理端生成账面快照后再开始现场实扫。</Text>
        {user?.role === 0 && <Button className={styles.btnPrimary} disabled={busy} onClick={snapshot}>生成账面快照</Button>}
      </View>}

      {active && <View className={styles.card}>
        <Text className={styles.title}>逐格扫码实扫</Text>
        <Text className={styles.meta}>先扫描当前格位，再逐册扫描。每次实扫即时写入管理端。</Text>
        <Button className={styles.btnPrimary} disabled={busy} onClick={async () => { const code = await scanCode('cell'); if (code) selectCell(code); }}>
          扫描格位码
        </Button>
        <View className={styles.controls}>
          <Input
            className={styles.input}
            value={cellInput}
            placeholder="或手动输入格位码"
            placeholderClass={styles.placeholder}
            onInput={e => setCellInput(e.detail.value)}
            onConfirm={e => selectCell(e.detail.value)}
          />
          <Button className={styles.btnInline} disabled={busy} onClick={() => selectCell(cellInput)}>确认格位</Button>
        </View>

        {cell && <View className={styles.remoteCellSection}>
          <View className={styles.cellHighlight}>
            <Text className={styles.cellCode}>当前格位 {cell.display || cell.code}</Text>
            <Text className={styles.cellStat}>{describeCell(cell)}</Text>
          </View>
          <Button className={styles.btnPrimary} disabled={busy} onClick={async () => { const code = await scanCode('book'); if (code) scanBook(code); }}>
            扫描册条码
          </Button>
          <View className={styles.controls}>
            <Input
              className={styles.input}
              value={barcode}
              placeholder="或输入册条码"
              placeholderClass={styles.placeholder}
              onInput={e => setBarcode(e.detail.value)}
              onConfirm={e => scanBook(e.detail.value)}
            />
            <Button className={styles.btnInline} disabled={busy} onClick={() => scanBook(barcode)}>记录本册</Button>
          </View>
        </View>}

        {error && <Text className={styles.error}>{error}</Text>}
        {notice && <Text className={styles.notice}>{notice}</Text>}
        <Button className={styles.btnOutline} disabled={busy} onClick={settle}>结算并提交管理端</Button>
      </View>}

      {task.diff && <View className={styles.card}>
        <Text className={styles.title}>结算结果</Text>
        <Text className={styles.meta}>相符 {task.diff.ok} 册</Text>
        <View className={styles.metrics}>
          <View className={styles.metric}>
            <Text className={`${styles.metricNumber} ${styles.num_missing}`}>{task.diff.miss.length}</Text>
            <Text className={styles.metricLabel}>漏盘</Text>
          </View>
          <View className={styles.metric}>
            <Text className={`${styles.metricNumber} ${styles.num_wrong}`}>{task.diff.wrong.length}</Text>
            <Text className={styles.metricLabel}>错位</Text>
          </View>
          <View className={styles.metric}>
            <Text className={`${styles.metricNumber} ${styles.num_extra}`}>{task.diff.extra.length}</Text>
            <Text className={styles.metricLabel}>账外</Text>
          </View>
        </View>
        {(['miss', 'wrong', 'extra'] as const).map((kind, i) => task.diff?.[kind].map(d =>
          <View className={styles.row} key={kind + d.barcode}>
            <View className={styles.rowHead}>
              <Text className={styles.itemName}>{d.title || d.barcode}</Text>
              <Text className={styles[kind === 'miss' ? 'diff_missing' : kind === 'wrong' ? 'diff_wrong' : 'diff_extra']}>
                {['漏盘', '错位', '账外'][i]}
              </Text>
            </View>
            <Text className={styles.monoMeta}>{d.barcode}</Text>
            {kind !== 'extra' && (d.expect || d.cell) && <InventoryPosition data={data} code={(d.expect || d.cell)!} label="账面位置" />}
            {(d.actual || (kind === 'extra' && d.cell)) && <InventoryPosition data={data} code={(d.actual || d.cell)!} label="实扫位置" />}
          </View>
        ))}
      </View>}

      {!!task.scanned.length && <View className={styles.card}>
        <View className={styles.cardHead}>
          <Text className={styles.title}>最近实扫</Text>
          <Text className={styles.chip}>{task.scanned.filter(s => !needsVerifiedRescan(task, s)).length} 册已确认</Text>
        </View>
        {task.scanned.some(s => needsVerifiedRescan(task, s)) && <View>
          <Text className={styles.notice}>以下旧记录需确认实物格位后重扫</Text>
          {task.scanned.filter(s => needsVerifiedRescan(task, s)).map(s =>
            <Text className={styles.monoMeta} key={s.barcode}>{s.barcode} · 待复扫</Text>
          )}
        </View>}
        {task.scanned.filter(s => !needsVerifiedRescan(task, s)).slice(-20).reverse().map(s => {
          const result = inventoryScanResult(task, s);
          return <View className={styles.scanRow} key={s.barcode}>
            <View className={styles.scanInfo}>
              <Text className={styles.scanTitle}>{s.barcode}</Text>
              <InventoryPosition data={data} code={s.cell} label="实扫位置" />
              {result.kind === 'wrong' && <InventoryPosition data={data} code={result.expected} label="账面位置" />}
            </View>
            <Text className={styles.meta}>{s.at}</Text>
          </View>;
        })}
      </View>}
    </>}
  </View>;
}
