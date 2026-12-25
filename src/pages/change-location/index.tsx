import { useRef, useState } from 'react';
import { Button, Input, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import StaffOnly from '../../components/StaffOnly';
import { api, remoteLocation } from '../../services/api';
import { REMOTE_API } from '../../config';
import { scanCode } from '../../utils/scan';
import { canonicalCellCode, parseCellCode } from '../../utils/code';
import { describeCell } from '../../utils/position';
import type { CellInfo } from '../../types/api';
import styles from './index.module.scss';

function ChangeLocation() {
  const [barcode, setBarcode] = useState('');
  const [cell, setCell] = useState<CellInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const confirming = useRef(false);
  const refreshOnReturn = useRef('');

  const lookup = async (input: string) => {
    if (confirming.current) return;
    const code = input.trim();
    if (!code || parseCellCode(code)) {
      setFeedback(code ? '扫到的是格位码，请改扫图书册条码' : '请扫描或输入册条码');
      return;
    }
    confirming.current = true;
    setBusy(true);
    setBarcode(code);
    setCell(null);
    setFeedback(`正在查询册码 ${code} 的后台位置…`);
    try {
      const item = await api.item(code);
      if (Number(item.status) !== 1 || !item.cell_code) throw new Error('该册没有可移架或下架的在架位置');
      const current = await api.cell(item.cell_code);
      setCell(current.cell);
      setFeedback(`已核实册码 ${code} 的当前格位`);
    } catch (e) {
      setFeedback(`查询失败：${(e as Error).message}`);
    } finally {
      confirming.current = false;
      setBusy(false);
    }
  };

  useDidShow(() => {
    const code = refreshOnReturn.current;
    if (!code) return;
    refreshOnReturn.current = '';
    void lookup(code);
  });

  const openMove = async () => {
    if (!cell || confirming.current) return;
    refreshOnReturn.current = barcode;
    try {
      await Taro.navigateTo({
        url: `/pages/locate/index?barcode=${encodeURIComponent(barcode)}&fromCell=${encodeURIComponent(cell.code)}`
      });
    } catch (error) {
      refreshOnReturn.current = '';
      setFeedback(`无法打开移架页面：${(error as Error).message}`);
    }
  };

  const hold = async () => {
    if (!cell || busy || confirming.current) return;
    confirming.current = true;
    setBusy(true);
    try {
      const answer = await Taro.showModal({
        title: REMOTE_API ? '确认下架' : '标记待归架',
        content: REMOTE_API ? `册码 ${barcode} 将移出原格位并转为待归架。`
          : `册码 ${barcode} 将标记待归架，保留原格位。`
      });
      if (!answer.confirm) { setFeedback('已取消下架'); return; }
      setFeedback(`正在提交下架并核对册码 ${barcode}…`);
      const item = await api.item(barcode);
      if (Number(item.status) !== 1 || canonicalCellCode(item.cell_code) !== canonicalCellCode(cell.code)) {
        setCell(null);
        throw new Error('该册状态或位置已变化，请重新查询');
      }
      if (REMOTE_API) {
        const result = await remoteLocation.removeFromShelf(barcode);
        if (result.done !== 1) throw new Error(result.skipped[0]?.reason || '该册未下架');
      } else {
        await api.action(cell.code, barcode, 'hold');
      }
      const latest = await api.item(barcode).catch((error: Error) => {
        throw new Error(`请求已提交，但无法核实下架结果，请先重新查询本册（${error.message}）`);
      });
      const expectedCell = REMOTE_API ? '' : canonicalCellCode(cell.code);
      if (Number(latest.status) !== 6 || canonicalCellCode(latest.cell_code) !== expectedCell) {
        throw new Error(`后台未确认待归架，当前格位 ${latest.cell_code || '未定位'}，馆藏状态 ${latest.status}`);
      }
      setCell(null);
      setFeedback(`册码 ${barcode} 已转为待归架`);
      Taro.showToast({ title: REMOTE_API ? '已下架' : '已标记待归架', icon: 'success' });
    } catch (e) {
      setFeedback(`下架未确认：${(e as Error).message}`);
    } finally {
      confirming.current = false;
      setBusy(false);
    }
  };

  return (
    <View className={styles.page}>
      <View className={styles.card}>
        <Text className={styles.title}>定位变更</Text>
        <Text className={styles.sub}>查询在架图书的当前格位，支持移架至新格位或下架转为待归架。</Text>
        <Button
          className={styles.btnPrimary}
          disabled={busy}
          onClick={async () => {
            const code = await scanCode('book');
            if (code) await lookup(code);
          }}
        >
          扫描册条码
        </Button>
        <View className={styles.controls}>
          <Input
            className={styles.input}
            disabled={busy}
            value={barcode}
            placeholder="或手动输入册条码"
            placeholderClass={styles.placeholder}
            onInput={e => { setBarcode(e.detail.value); setCell(null); setFeedback(''); }}
            onConfirm={e => lookup(e.detail.value)}
          />
          <Button className={styles.btnInline} disabled={busy} onClick={() => lookup(barcode)}>查询</Button>
        </View>
        {feedback && <Text className={styles.sub}>{feedback}</Text>}
      </View>

      {cell && (
        <View className={styles.card}>
          <View className={styles.cellBox}>
            <Text className={styles.cellLabel}>原所在格位 · 册码 {barcode}</Text>
            <Text className={styles.cellCode}>{cell.display || cell.code}</Text>
            <View className={styles.cellHighlightWrap}>
              <Text className={styles.cellHighlight}>{describeCell(cell)}</Text>
            </View>
          </View>
          <Button
            className={styles.btnMove}
            disabled={busy}
            onClick={openMove}
          >
            移架到目标格位
          </Button>
          <Button className={styles.btnWarnOutline} disabled={busy} onClick={hold}>
            {REMOTE_API ? '下架并移出格位' : '标记待归架'}
          </Button>
        </View>
      )}
    </View>
  );
}

export default function ChangeLocationEntry() { return <StaffOnly><ChangeLocation /></StaffOnly>; }
