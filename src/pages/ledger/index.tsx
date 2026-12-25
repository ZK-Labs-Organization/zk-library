import { useEffect, useState } from 'react';
import { Button, Input, Picker, Text, View } from '@tarojs/components';
import StaffOnly from '../../components/StaffOnly';
import StatusTag from '../../components/StatusTag';
import { api, remoteLocation } from '../../services/api';
import { REMOTE_API } from '../../config';
import type { LocationLogs } from '../../services/remote';
import type { ItemStatus } from '../../types';
import type { LedgerPage } from '../../types/api';
import styles from './index.module.scss';

function Ledger() {
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<LedgerPage | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [branch, setBranch] = useState('');
  const [status, setStatus] = useState('');
  const [applied, setApplied] = useState({ branch: '', status: '' });
  const [history, setHistory] = useState<{ barcode: string; rows?: LocationLogs['list']; error?: string } | null>(null);

  const showHistory = async (barcode: string) => {
    if (history?.barcode === barcode) { setHistory(null); return; }
    setHistory({ barcode });
    try {
      const result = await remoteLocation.locationLogs(barcode);
      setHistory(current => current?.barcode === barcode
        ? { barcode, rows: result.list.filter(row => row.barcode === barcode) } : current);
    } catch (e) {
      setHistory(current => current?.barcode === barcode ? { barcode, error: (e as Error).message } : current);
    }
  };

  const statuses = ['全部状态', '在架', '借出', '在编', '遗失', '剔除', '待归架'];
  const branches = [{ code: '', name: '全部授权分馆' }, ...(data?.branches || [])];

  const load = async (term: string, start: number, filters = applied) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setData(await api.ledger(term, filters.branch, start, filters.status));
      setQuery(term);
      setOffset(start);
      setApplied(filters);
      setHistory(null);
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };

  useEffect(() => { void load('', 0); }, []);

  return <View className={styles.page}>
    <View className={styles.filterCard}>
      <View className={styles.controls}>
        <Input
          className={styles.input}
          value={keyword}
          placeholder="书名、作者、册码或格位码"
          placeholderClass={styles.placeholder}
          onInput={e => setKeyword(e.detail.value)}
          onConfirm={e => load(e.detail.value.trim(), 0, { branch, status })}
        />
        <Button className={styles.queryBtn} disabled={busy} onClick={() => load(keyword.trim(), 0, { branch, status })}>
          查询
        </Button>
      </View>
      <View className={styles.pickers}>
        <Picker
          className={styles.pickerWrap}
          mode="selector"
          range={branches.map(b => b.name)}
          value={Math.max(0, branches.findIndex(b => b.code === branch))}
          onChange={e => {
            const nextBranch = branches[Number(e.detail.value)]?.code || '';
            setBranch(nextBranch);
            void load(keyword.trim(), 0, { branch: nextBranch, status });
          }}
        >
          <View className={styles.pickerPill}>
            <Text className={styles.pickerText}>{branches.find(b => b.code === branch)?.name || '全部授权分馆'}</Text>
            <Text className={styles.pickerArrow}>▾</Text>
          </View>
        </Picker>
        <Picker
          className={styles.pickerWrap}
          mode="selector"
          range={statuses}
          value={Number(status) || 0}
          onChange={e => {
            const nextStatus = Number(e.detail.value) ? String(e.detail.value) : '';
            setStatus(nextStatus);
            void load(keyword.trim(), 0, { branch, status: nextStatus });
          }}
        >
          <View className={styles.pickerPill}>
            <Text className={styles.pickerText}>{statuses[Number(status) || 0]}</Text>
            <Text className={styles.pickerArrow}>▾</Text>
          </View>
        </Picker>
      </View>
    </View>

    {error && <Text className={styles.error}>{error}</Text>}
    <Text className={styles.summaryBar}>{busy ? '正在加载台账…' : '共 ' + (data?.total ?? 0) + ' 册馆藏记录'}</Text>

    {data?.rows.map(row => <View key={row.barcode} className={styles.card}>
      <View className={styles.cardHeading}>
        <Text className={styles.title}>{row.title || row.barcode}</Text>
        <StatusTag status={row.status as ItemStatus} size="sm" />
      </View>
      <Text className={styles.monoMeta}>{row.author ? row.barcode + ' · ' + row.author : row.barcode}</Text>
      <View className={styles.positionWrap}>
        <Text className={row.position ? styles.positionHighlight : styles.positionEmpty}>{row.position || '暂无有效格位'}</Text>
      </View>
      <Text className={styles.meta}>最近盘点 · {row.last_inventory || '暂无可见记录'}</Text>
      {REMOTE_API && <Button className={styles.historyButton} onClick={() => showHistory(row.barcode)}>
        {history?.barcode === row.barcode ? '收起定位流水' : '查看定位流水'}
      </Button>}
      {history?.barcode === row.barcode && <View className={styles.history}>
        {!history.rows && <Text className={styles.meta}>{history.error || '正在读取定位流水…'}</Text>}
        {history.rows?.length === 0 && <Text className={styles.meta}>暂无定位流水</Text>}
        {history.rows?.map(log => <View className={styles.event} key={log.id}>
          <Text className={styles.eventType}>{log.change_type} · {log.operator}</Text>
          <Text className={styles.meta}>{log.from_display || log.from_cell || '无格位'} → {log.to_display || log.to_cell || '无格位'}</Text>
          <Text className={styles.meta}>{log.created_at}</Text>
        </View>)}
      </View>}
    </View>)}

    <View className={styles.pager}>
      <Button className={styles.pageBtn} disabled={busy || offset === 0} onClick={() => load(query, Math.max(0, offset - 50))}>
        上一页
      </Button>
      <Button className={styles.pageBtn} disabled={busy || !data || offset + 50 >= data.total} onClick={() => load(query, offset + 50)}>
        下一页
      </Button>
    </View>
  </View>;
}

export default function LedgerEntry() { return <StaffOnly><Ledger /></StaffOnly>; }
