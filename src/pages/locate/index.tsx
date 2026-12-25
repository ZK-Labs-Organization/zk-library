import React, { useMemo, useRef, useState } from 'react';
import { View, Text, Input, Button } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import { api, remoteLocation } from '../../services/api';
import type { CellPayload, LocateEntry } from '../../types/api';
import { scanCode } from '../../utils/scan';
import { canonicalCellCode, parseCellCode } from '../../utils/code';
import { describeCell, describeCellCode } from '../../utils/position';
import { cellQrRows } from '../../utils/cell-qr';
import StaffOnly from '../../components/StaffOnly';
import StaffNav from '../../components/StaffNav';
import { REMOTE_API } from '../../config';
import styles from './index.module.scss';

const LocatePage: React.FC = () => {
  const { barcode: moveBarcode, fromCell } = useRouter().params;
  const moving = Boolean(moveBarcode && fromCell);
  const [data, setData] = useState<CellPayload | null>(null);
  const [manual, setManual] = useState('');
  const [manualBook, setManualBook] = useState(moveBarcode || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [qrCodeFor, setQrCodeFor] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const [batchResult, setBatchResult] = useState<Awaited<ReturnType<typeof remoteLocation.locateMany>> | null>(null);
  const [staged, setStaged] = useState<(LocateEntry & { title: string; author: string })[]>([]);
  const [lastBatch, setLastBatch] = useState<{ id: number; cell: string } | null>(null);
  const requestKey = useRef('');
  const writing = useRef(false);

  const loadCell = async (code: string) => {
    if (busy || writing.current) return;
    if (!code.trim()) {
      setFeedback('请扫描或输入格位码');
      return;
    }
    if (staged.length) {
      setFeedback('请先提交或清空本批待上架图书，再切换目标格位');
      Taro.showToast({ title: '请先提交或清空本批待上架图书', icon: 'none' });
      return;
    }
    writing.current = true;
    setBusy(true);
    setData(null);
    setBatchResult(null);
    setQrCodeFor('');
    setFeedback('正在确认目标格位…');
    try {
      const d = await api.cell(code);
      setData(d);
      setManual('');
      setFeedback(`已选中 ${d.cell.display || d.cell.code}，${moving ? '请核对后点击「移到此格」' : '请扫描或输入册条码'}`);
      Taro.showToast({ title: '已切换目标格位', icon: 'success' });
    } catch (e) {
      setFeedback(`定位失败：${(e as Error).message}`);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const scanCell = async () => {
    const code = await scanCode('cell');
    if (code) loadCell(code);
  };

  const shelve = async (code: string) => {
    if (busy || writing.current) return;
    if (!code || parseCellCode(code)) {
      setFeedback(code ? '已扫到格位码，请改扫图书上的册条码' : '请先扫描或输入册条码');
      return;
    }
    if (!data) {
      setFeedback('请先扫格位码，选择目标格位');
      return;
    }
    if (moving && code !== moveBarcode) {
      setFeedback(`本次移架仅处理册码 ${moveBarcode}`);
      return;
    }
    if (batchMode && (staged.length >= 100 || staged.some((entry) => entry.barcode === code))) {
      setFeedback(staged.length >= 100 ? '本批已满 100 册' : '该册已在待提交清单');
      return;
    }
    const target = data.cell;
    writing.current = true;
    setBusy(true);
    setFeedback(`正在核对册条码 ${code}…`);
    try {
      const item = await api.item(code);
      const status = Number(item.status);
      if (status !== 1 && status !== 6) {
        throw new Error('该册状态不允许上架，请核对借阅或馆藏记录');
      }
      const previousCode = canonicalCellCode(item.cell_code);
      const targetCode = canonicalCellCode(target.code);
      if (moving && previousCode !== canonicalCellCode(fromCell) && previousCode !== targetCode) {
        throw new Error(`本册原格位已变更为 ${item.cell_code || '未定位'}，请返回定位变更重新查询`);
      }
      if (status === 1 && previousCode === targetCode) {
        if (!moving) setManualBook('');
        setFeedback(`${item.title || code} 已登记在本格 ${target.display || target.code}`);
        Taro.showToast({ title: '这册书已登记在本格', icon: 'none' });
        return;
      }
      let reason = '';
      if (previousCode && previousCode !== targetCode) {
        const previous = await api.cell(previousCode).catch(error => {
          if (!REMOTE_API) throw error;
          return null;
        });
        const crossRoom = previous && (previous.cell.branch !== target.branch || previous.cell.loc !== target.loc);
        const previousPosition = previous ? describeCell(previous.cell) : describeCellCode(previousCode);
        const options = {
          title: '确认移架',
          content: `原格位 ${previousPosition || previousCode}（${previousCode}）\n目标格位 ${describeCell(target)}（${target.code}）`,
          editable: Boolean(crossRoom && !REMOTE_API),
          placeholderText: crossRoom && !REMOTE_API ? '请输入跨书库移架原因' : undefined
        };
        const response = await Taro.showModal(options);
        const { confirm, content } = response as typeof response & { content?: string };
        if (!confirm) {
          setFeedback('已取消本次移架');
          return;
        }
        reason = (content || '').trim();
        if (crossRoom && !REMOTE_API && !reason) throw new Error('跨书库移架需填写原因');
      }
      if (batchMode) {
        requestKey.current = '';
        setStaged((entries) => [...entries, {
          barcode: code,
          from_cell: item.cell_code,
          reason,
          title: item.title || code,
          author: item.author || ''
        }]);
        setManualBook('');
        setFeedback(`${item.title || code} 已加入待提交清单，请提交整批完成上架`);
        return;
      }
      const operation = previousCode && previousCode !== targetCode ? '移架' : '上架';
      setFeedback(`正在${operation}并核实后台位置：${item.title || code}…`);
      await api.locate(target.code, code, item.cell_code, reason);
      const receipt = `${operation}成功：${item.title || code} · ${describeCell(target)}（${target.code}）`;
      setFeedback(receipt);
      Taro.showToast({ title: `${operation}成功`, icon: 'success' });
      if (!moving) setManualBook('');
      try {
        setData(await api.cell(target.code));
      } catch {
        setFeedback(`${receipt}。本格清单刷新失败，可重新扫描格位刷新。`);
      }
    } catch (e) {
      setFeedback(`${moving ? '移架' : '上架'}未确认：${(e as Error).message}`);
      Taro.showToast({ title: moving ? '移架未确认' : '上架未确认', icon: 'none' });
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const submitBatch = async () => {
    if (!data || !staged.length || writing.current) return;
    writing.current = true;
    setBusy(true);
    setFeedback(`正在提交 ${staged.length} 册…`);
    try {
      if (REMOTE_API) {
        const batch = await remoteLocation.locateMany(data.cell.code, staged.map(entry => entry.barcode));
        setBatchResult(batch);
        setStaged([]);
        setFeedback('后台已处理，正在核对目标格位的登记清单…');
        const latest = await api.cell(data.cell.code).catch(() => null);
        if (!latest) {
          setFeedback(`接口报告已处理 ${batch.done} 册，跳过 ${batch.skipped.length} 册。清单读取失败，请重新扫格位核实。`);
          return;
        }
        setData(latest);
        const skipped = new Set(batch.skipped.map(entry => entry.barcode));
        const confirmed = new Set(latest.expect.filter(item => Number(item.status) === 1).map(item => item.barcode));
        const pending = staged.filter(entry => !skipped.has(entry.barcode) && !confirmed.has(entry.barcode));
        setFeedback(pending.length
          ? `后台尚未确认 ${pending.length} 册到达目标格，待核对册码：${pending.map(entry => entry.barcode).join('、')}`
          : `批量核对完成：上架 ${batch.done} 册，跳过 ${batch.skipped.length} 册`);
        return;
      }
      if (!requestKey.current) requestKey.current = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const batch = await api.locateBatch(
        data.cell.code,
        requestKey.current,
        staged.map(({ barcode, from_cell, reason }) => ({ barcode, from_cell, reason }))
      );
      setStaged([]);
      requestKey.current = '';
      setLastBatch(batch.undone ? null : { id: batch.id, cell: data.cell.code });
      setFeedback(batch.undone ? '该批次已撤销' : `整批上架成功，共 ${batch.count} 册`);
      Taro.showToast({ title: batch.undone ? '该批次已撤销' : `已上架 ${batch.count} 册`, icon: 'none' });
      const latest = await api.cell(data.cell.code).catch(() => null);
      if (latest) setData(latest);
    } catch (error) {
      setFeedback(`批量上架失败：${(error as Error).message}`);
    } finally {
      setBusy(false);
      writing.current = false;
    }
  };

  const undoBatch = async () => {
    if (!lastBatch || writing.current || busy || staged.length) return;
    writing.current = true;
    setBusy(true);
    try {
      const { confirm } = await Taro.showModal({ title: '撤销本批上架', content: '将整批恢复到提交前的位置和状态，确认撤销？' });
      if (!confirm) return;
      await api.undoBatch(lastBatch.id);
      setLastBatch(null);
      Taro.showToast({ title: '整批已撤销', icon: 'success' });
      if (data?.cell.code === lastBatch.cell) {
        const latest = await api.cell(lastBatch.cell).catch(() => null);
        if (latest) setData(latest);
      }
    } catch (error) {
      Taro.showToast({ title: (error as Error).message, icon: 'none' });
    } finally {
      setBusy(false);
      writing.current = false;
    }
  };

  const scanBook = async () => {
    if (busy || writing.current) return;
    if (!data) {
      Taro.showToast({ title: '请先扫码或输入格位码', icon: 'none' });
      return;
    }
    const code = await scanCode('book');
    if (code) await shelve(code);
  };

  const feedbackTone = (text: string) => {
    if (/失败|未确认|不允许|已变更为|已满|已取消/.test(text)) return styles.feedbackError;
    if (/成功|已登记在本格|核对完成|已选中|已加入/.test(text)) return styles.feedbackSuccess;
    return styles.feedback;
  };

  const qrRows = useMemo(() => qrCodeFor ? cellQrRows(qrCodeFor) : [], [qrCodeFor]);

  return (
    <View className={styles.page}>
      <View className={data ? styles.hero : styles.heroEmpty}>
        <View className={styles.heroHead}>
          <Text className={styles.heroLabel}>{data ? '当前目标格位' : '尚未选择格位'}</Text>
          {data && <Text className={styles.heroPill}>本格 {data.expect_count} 册</Text>}
        </View>
        <Text className={styles.heroCode}>{data ? data.cell.display : '— — —'}</Text>
        {data && <Text className={styles.heroPos}>{[data.cell.branch_name, data.cell.room_name].filter(Boolean).join(' · ')}</Text>}
        <View className={data ? styles.heroHighlightWrap : styles.heroPosWrap}>
          <Text className={data ? styles.heroHighlight : styles.heroPos}>
            {data
              ? `第${data.cell.row}排 第${data.cell.shelf}架 第${data.cell.layer}层 ${data.cell.side}面 第${data.cell.cell_no}格`
              : '请先扫描书架上的格位码，再逐册扫描图书条码上架'}
          </Text>
        </View>
      </View>

      <View className={styles.card}>
        <View className={styles.cardHead}>
          <Text className={styles.listTitle}>{data ? '切换目标格位' : '选择目标格位'}</Text>
          {data && (
            <Button className={styles.pillBtn} onClick={() => setQrCodeFor(qrRows.length ? '' : data.cell.code)}>
              {qrRows.length ? '收起二维码' : '格位二维码'}
            </Button>
          )}
        </View>
        <Button className={styles.btnPrimary} disabled={busy} onClick={scanCell}>
          <Text className={styles.btnText}>扫格位码</Text>
        </Button>
        <View className={styles.manual}>
          <Input
            className={styles.input}
            value={manual}
            placeholder="或手动输入格位码"
            placeholderClass={styles.placeholder}
            onInput={(e) => setManual(e.detail.value)}
            onConfirm={(e) => loadCell(e.detail.value)}
          />
          <Button
            className={styles.btnSmall}
            disabled={busy}
            onClick={() => loadCell(manual)}
          >
            <Text className={styles.btnSmallText}>定位</Text>
          </Button>
        </View>
        {!data && feedback && <Text className={feedbackTone(feedback)}>{feedback}</Text>}
        {data && qrRows.length > 0 && (
          <View className={styles.qrBox}>
            <View className={styles.qrPanel} aria-label="格位二维码">
              {qrRows.map((bits, row) => (
                <View key={row} className={styles.qrRow}>
                  {bits.split('').map((bit, column) => (
                    <View key={column} className={bit === '1' ? styles.qrDark : styles.qrLight} />
                  ))}
                </View>
              ))}
            </View>
            <Text className={styles.qrCaption}>{data.cell.display}</Text>
          </View>
        )}
      </View>

      {data && (
        <View className={styles.card}>
          <View className={styles.cardHead}>
            <Text className={styles.listTitle}>{moving ? `移架 · 册码 ${moveBarcode}` : '登记馆藏册'}</Text>
            {!moving && <View className={styles.modeSwitch}>
              <View
                className={!batchMode ? styles.modeActive : styles.modeItem}
                onClick={() => {
                  if (!busy && !staged.length && !writing.current) setBatchMode(false);
                }}
              >
                <Text>单册即时</Text>
              </View>
              <View
                className={batchMode ? styles.modeActive : styles.modeItem}
                onClick={() => {
                  if (!busy && !staged.length && !writing.current) setBatchMode(true);
                }}
              >
                <Text>批量暂存</Text>
              </View>
            </View>}
          </View>
          {moving ? <Button className={styles.btnPrimary} disabled={busy} onClick={() => shelve(moveBarcode || '')}>
            <Text className={styles.btnText}>移到此格</Text>
          </Button> : <><Button className={styles.btnPrimary} disabled={busy} onClick={scanBook}>
            <Text className={styles.btnText}>扫书码上架</Text>
          </Button>
          <View className={styles.manual}>
            <Input
              className={styles.input}
              value={manualBook}
              placeholder="或手动输入册条码"
              placeholderClass={styles.placeholder}
              onInput={(e) => setManualBook(e.detail.value)}
              onConfirm={(e) => shelve(e.detail.value.trim())}
            />
            <Button className={styles.btnSmall} disabled={busy} onClick={() => shelve(manualBook.trim())}>
              <Text className={styles.btnSmallText}>{batchMode ? '加入清单' : '上架'}</Text>
            </Button>
          </View></>}
          {feedback && <Text className={feedbackTone(feedback)}>{feedback}</Text>}
          <Text className={styles.hint}>
            {moving ? '核对目标格位后，点击「移到此格」提交。' : batchMode ? '批量暂存模式：扫入清单后统一提交写入台账（单批最多 100 册）。' : '扫一册即提交一册，提交后会核实后台位置。'}
          </Text>
        </View>
      )}

      {batchResult && (
        <View className={styles.card}>
          <View className={styles.cardHead}>
            <Text className={styles.listTitle}>批量处理完成</Text>
            <Text className={styles.countPill}>已处理 {batchResult.done} · 跳过 {batchResult.skipped.length}</Text>
          </View>
          {batchResult.skipped.map((entry) => (
            <View className={styles.row} key={entry.barcode}>
              <View className={styles.rowMain}>
                <Text className={styles.rowTitle}>{entry.barcode}</Text>
                <Text className={styles.rowSub}>{entry.reason}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {batchMode && staged.length > 0 && (
        <View className={styles.card}>
          <View className={styles.cardHead}>
            <Text className={styles.listTitle}>待提交清单</Text>
            <Text className={styles.countPill}>{staged.length} 册</Text>
          </View>
          {staged.map((entry) => (
            <View key={entry.barcode} className={styles.row}>
              <View className={styles.rowMain}>
                <Text className={styles.rowTitle}>{entry.title}</Text>
                <Text className={styles.rowSub}>{entry.barcode} · {entry.author || '作者未登记'}</Text>
              </View>
              <Button
                className={styles.removeBtn}
                disabled={busy}
                onClick={() => {
                  if (writing.current) return;
                  requestKey.current = '';
                  setStaged((entries) => entries.filter((item) => item.barcode !== entry.barcode));
                }}
              >
                移除
              </Button>
            </View>
          ))}
          <View className={styles.batchActions}>
            <Button
              className={styles.btnOutline}
              disabled={busy}
              onClick={() => {
                if (writing.current) return;
                requestKey.current = '';
                setStaged([]);
              }}
            >
              清空清单
            </Button>
            <Button className={styles.btnBatchOk} disabled={busy} onClick={submitBatch}>
              提交整批 ({staged.length})
            </Button>
          </View>
        </View>
      )}

      {lastBatch && (
        <View className={styles.card}>
          <Button className={styles.btnOutlineFull} disabled={busy || staged.length > 0} onClick={undoBatch}>
            撤销最近一批上架
          </Button>
        </View>
      )}

      {data && (
        <View className={styles.card}>
          <View className={styles.cardHead}>
            <Text className={styles.listTitle}>本格已登记图书</Text>
            <Text className={styles.countPill}>{data.expect.length} 册</Text>
          </View>
          {data.expect.length === 0 ? (
            <Text className={styles.hint}>本格暂无登记图书</Text>
          ) : (
            data.expect.map((x) => (
              <View key={x.barcode} className={styles.row}>
                <View className={styles.rowMain}>
                  <Text className={styles.rowTitle}>{x.title}</Text>
                  <Text className={styles.rowSub}>
                    {x.barcode} · {x.call_no}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      )}

      <StaffNav current="locate" busy={busy} draft={staged.length ? '本批待上架清单尚未提交，离开会清空。' : undefined} />
    </View>
  );
};

export default function StaffLocatePage() {
  return <StaffOnly><LocatePage /></StaffOnly>;
}
