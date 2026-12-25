import { useState } from 'react';
import { Button, Input, Text, View } from '@tarojs/components';
import StaffOnly from '../../components/StaffOnly';
import { api } from '../../services/api';
import type { CellPayload } from '../../types/api';
import { scanCode } from '../../utils/scan';
import { describeCell } from '../../utils/position';
import styles from './index.module.scss';

function QuickCount() {
  const [code, setCode] = useState('');
  const [cell, setCell] = useState<CellPayload | null>(null);
  const [count, setCount] = useState('');
  const [difference, setDifference] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const load = async (value: string) => {
    if (busy) return;
    if (!value.trim()) { setFeedback('请扫描或输入格位码'); return; }
    setBusy(true);
    setCell(null);
    setCount('');
    setDifference(null);
    setFeedback('正在读取格位和账面册数…');
    try {
      setCell(await api.cell(value.trim()));
      setCode('');
      setFeedback('已读取账面数据，请输入实际点数');
    } catch (e) {
      setFeedback(`读取格位失败：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const compare = () => {
    if (!cell || !/^\d+$/.test(count) || !Number.isSafeInteger(Number(count))) {
      setFeedback('请填写有效的实点册数（0 或正整数）');
      return;
    }
    setDifference(Number(count) - cell.on_shelf);
    setFeedback(`核对完成：账面在架 ${cell.on_shelf} 册，实际清点 ${count} 册`);
  };

  return (
    <View className={styles.page}>
      <View className={styles.card}>
        <Text className={styles.title}>单格数量核对</Text>
        <Text className={styles.sub}>扫描或输入格位码，快速比对账面在架册数与实点册数。</Text>
        <Button
          className={styles.btnPrimary}
          disabled={busy}
          onClick={async () => {
            const value = await scanCode('cell');
            if (value) await load(value);
          }}
        >
          扫描格位码
        </Button>
        <View className={styles.controls}>
          <Input
            className={styles.input}
            value={code}
            placeholder="或手动输入格位码"
            placeholderClass={styles.placeholder}
            onInput={e => setCode(e.detail.value)}
            onConfirm={e => load(e.detail.value)}
          />
          <Button className={styles.btnInline} disabled={busy} onClick={() => load(code)}>查询</Button>
        </View>
        {!cell && feedback && <Text className={styles.sub}>{feedback}</Text>}
      </View>

      {cell && (
        <View className={styles.card}>
          <View className={styles.cellBox}>
            <Text className={styles.cellLabel}>当前格位</Text>
            <Text className={styles.cellCode}>{cell.cell.display || cell.cell.code}</Text>
            <View className={styles.cellHighlightWrap}>
              <Text className={styles.cellHighlight}>{describeCell(cell.cell)}</Text>
            </View>
            <View className={styles.expectRow}>
              <Text className={styles.expectLabel}>账面在架</Text>
              <Text className={styles.expectNum}>{cell.on_shelf} 册</Text>
            </View>
          </View>
          {feedback && <Text className={styles.sub}>{feedback}</Text>}

          <Text className={styles.fieldLabel}>实点册数</Text>
          <View className={styles.controls}>
            <Input
              className={styles.input}
              type="number"
              value={count}
              placeholder="输入实际清点册数"
              placeholderClass={styles.placeholder}
              onInput={e => {
                setCount(e.detail.value);
                setDifference(null);
              }}
              onConfirm={compare}
            />
            <Button className={styles.btnCheck} onClick={compare}>核对</Button>
          </View>

          {difference !== null && (
            <View className={difference === 0 ? styles.diffOk : difference > 0 ? styles.diffOver : styles.diffShort}>
              <Text className={styles.diffLabel}>核对差额</Text>
              <Text className={styles.diffVal}>
                {difference === 0 ? '账实相符 (0 册)' : `${difference > 0 ? '+' : ''}${difference} 册`}
              </Text>
            </View>
          )}
          <Text className={styles.hint}>数量核对结果仅在本页即时参考；如需逐册登记差异，请前往「巡架核验」。</Text>
        </View>
      )}
    </View>
  );
}

export default function QuickCountEntry() { return <StaffOnly><QuickCount /></StaffOnly>; }
