import React, { useRef, useState } from 'react';
import { Button, View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { api } from '../../services/api';
import type { CellPayload, ScanPayload, FinishPayload } from '../../types/api';
import { scanCode } from '../../utils/scan';
import { canonicalCellCode, parseCellCode } from '../../utils/code';
import { describeCell, describeCellCode } from '../../utils/position';
import StaffOnly from '../../components/StaffOnly';
import StaffNav from '../../components/StaffNav';
import LocationHighlight from '../../components/LocationHighlight';
import styles from './index.module.scss';

type PatrolScan = ScanPayload & { expectedCode?: string; expectedPosition?: string | null };

const PatrolPage: React.FC = () => {
  const [data, setData] = useState<CellPayload | null>(null);
  const [scans, setScans] = useState<PatrolScan[]>([]);
  const [result, setResult] = useState<FinishPayload | null>(null);
  const [cellManual, setCellManual] = useState('');
  const [bookManual, setBookManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const pending = useRef(false);
  const finishKey = useRef('');

  const loadCell = async (code: string) => {
    if (busy || pending.current) return;
    if (!code.trim()) { setFeedback('请扫描或输入格位码'); return; }
    setBusy(true);
    setFeedback('正在加载格位和账面清单…');
    try {
      const d = (await api.cell(code)) as CellPayload;
      setData(d);
      setScans([]);
      setResult(null);
      finishKey.current = '';
      setFeedback(`已选中 ${describeCell(d.cell)}，本格账面 ${d.expect_count} 册`);
      Taro.showToast({ title: `本格 ${d.expect_count} 册`, icon: 'none' });
    } catch (e) {
      setFeedback(`无法加载格位：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const scanCell = async () => {
    const code = await scanCode('cell');
    if (code) loadCell(code);
  };

  const submitManual = () => {
    loadCell(cellManual.trim());
    setCellManual('');
  };

  const doScan = async (barcode: string) => {
    barcode = barcode.trim();
    if (pending.current || result) return;
    if (!barcode || parseCellCode(barcode)) {
      setFeedback(barcode ? '已扫到格位码，请改扫册条码' : '请扫描或输入册条码');
      return;
    }
    if (!data) {
      Taro.showToast({ title: '请先扫格位码', icon: 'none' });
      return;
    }
    if (scans.some((s) => s.barcode === barcode)) {
      setFeedback(`册码 ${barcode} 已核验，请扫描下一册`);
      return;
    }
    pending.current = true;
    setFeedback(`正在核验册码 ${barcode}…`);
    try {
      const r = (await api.scan(data.cell.code, barcode)) as ScanPayload;
      const expectedCode = r.result === 'wrong' ? [r.suggest_cell, r.current_cell].find(code =>
        code && canonicalCellCode(code) !== canonicalCellCode(data.cell.code)
      ) || undefined : undefined;
      const scan: PatrolScan = { ...r, expectedCode, expectedPosition: expectedCode ? describeCellCode(expectedCode) : null };
      finishKey.current = '';
      setScans((prev) => [...prev, scan]);
      setBookManual('');
      setFeedback(r.result === 'normal' ? `核验正常 · ${r.title || barcode}` : r.result === 'wrong'
        ? `错放 · ${r.title || barcode}${expectedCode ? `，应归格位 ${expectedCode}` : '，未取得应归格位'}`
        : `账外册 · ${barcode}`);
      void Taro.vibrateShort({}).catch(() => {});
      Taro.showToast({
        title: r.result === 'normal' ? '核验正常' : r.result === 'wrong' ? '错放，请查看应归位置' : '账外册',
        icon: 'none'
      });
      if (expectedCode) {
        void api.cell(expectedCode).then(({ cell }) => {
          setScans(prev => prev.map(entry => entry === scan ? { ...entry, expectedPosition: describeCell(cell) } : entry));
        }).catch(() => {});
      }
    } catch (e) {
      setFeedback(`核验册码 ${barcode} 失败：${(e as Error).message}`);
    } finally {
      pending.current = false;
    }
  };

  const scanBook = async () => {
    if (pending.current || result) return;
    const code = await scanCode('book');
    if (code) doScan(code);
  };

  const handle = async (barcode: string, action: 'fix' | 'hold') => {
    if (!data || result || pending.current) return;
    pending.current = true;
    try {
      const { confirm } = await Taro.showModal({
        title: action === 'fix' ? '确认将实物移入本格' : '确认标记待归架',
        content: `册条码 ${barcode}`
      });
      if (!confirm) { setFeedback('已取消异常处理'); return; }
      setFeedback(`正在提交册码 ${barcode} 的处理结果…`);
      await api.action(data.cell.code, barcode, action);
      const saved = await api.item(barcode).catch(() => {
        throw new Error('请求已提交，但无法回读本册状态，请先查询册码核实');
      });
      if (action === 'fix'
        ? Number(saved.status) !== 1 || canonicalCellCode(saved.cell_code) !== canonicalCellCode(data.cell.code)
        : Number(saved.status) !== 6) {
        throw new Error(`后台未确认变更，当前格位 ${saved.cell_code || '未定位'}，馆藏状态 ${saved.status}`);
      }
      finishKey.current = '';
      setFeedback(`册码 ${barcode} ${action === 'fix' ? '已登记到本格' : '已转为待归架'}`);
      Taro.showToast({ title: action === 'fix' ? '已移入本格' : '已标记待归架', icon: 'success' });
      setScans((prev) => prev.map((s) => s.barcode !== barcode ? s :
        action === 'fix' ? { ...s, result: 'normal', suggest_cell: null, expectedCode: undefined, expectedPosition: null, status: 1 } : { ...s, status: 6 }));
      const latest = await api.cell(data.cell.code).catch(() => null);
      if (latest) setData(latest);
    } catch (e) {
      setFeedback(`异常处理未确认：${(e as Error).message}`);
    } finally {
      pending.current = false;
    }
  };

  const finish = async () => {
    if (!data || result || pending.current) return;
    const scanned = scans.map((s) => s.barcode);
    pending.current = true;
    setFeedback('正在结算核验差异…');
    try {
      if (!finishKey.current) finishKey.current = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const expected = data.expect.filter((item) => item.status === 1).map((item) => item.barcode);
      const r = await api.finish(data.cell.code, scanned, expected, finishKey.current);
      setResult(r);
      setFeedback(`结算完成，异常 ${r.abnormal.length} 项`);
      Taro.showToast({ title: `核验完成，异常 ${r.abnormal.length} 项`, icon: 'none' });
    } catch (e) {
      setFeedback(`结算失败：${(e as Error).message}`);
      if ((e as Error).message.includes('应在架清单已变化')) {
        const latest = await api.cell(data.cell.code).catch(() => null);
        if (latest) setData(latest);
      }
    } finally {
      pending.current = false;
    }
  };

  const expected = data?.expect.filter((item) => item.status === 1) || [];
  const loanedCount = data?.expect.filter((x) => x.status === 2).length || 0;
  const scannedCodes = new Set(scans.map((scan) => scan.barcode));
  const normalCount = expected.filter((item) => scannedCodes.has(item.barcode)).length;

  const reset = async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      if (!result && scans.length) {
        const { confirm } = await Taro.showModal({ title: '放弃本格未结算记录?', content: '已核对的册条码将从本页清除。' });
        if (!confirm) return;
      }
      setData(null);
      setScans([]);
      setResult(null);
      setCellManual('');
      setBookManual('');
      setFeedback('');
      finishKey.current = '';
    } finally {
      pending.current = false;
    }
  };

  return (
    <View className={data && !result ? `${styles.page} ${styles.withFooter}` : styles.page}>
      {(!data || result) && (
        <View className={styles.topBanner} onClick={() => Taro.navigateTo({ url: '/pages/inventory/index' })}>
          <View>
            <Text className={styles.bannerTitle}>需要执行指派盘点？</Text>
            <Text className={styles.bannerSub}>前往盘点任务查看待办与差异报告</Text>
          </View>
          <Text className={styles.bannerArrow}>任务列表 ›</Text>
        </View>
      )}

      {!data ? (
        <View className={styles.card}>
          <Text className={styles.title}>格位巡检</Text>
          <Text className={styles.hint}>先扫书架上贴的格位码，系统调出这一格应有的书，再逐册扫书码核对。</Text>
          <View className={styles.flowRow}>
            <Text className={styles.flowStep}>01 扫格位码</Text>
            <Text className={styles.flowStep}>02 逐册扫书</Text>
            <Text className={styles.flowStep}>03 结算差异</Text>
          </View>
          <Button className={styles.btnPrimary} disabled={busy} onClick={scanCell}>
            <Text className={styles.btnText}>扫格位码</Text>
          </Button>
          <View className={styles.manual}>
            <Input
              className={styles.input}
              value={cellManual}
              placeholder="或手动输入格位码"
              placeholderClass={styles.placeholder}
              onInput={(e) => setCellManual(e.detail.value)}
              onConfirm={submitManual}
            />
            <Button className={styles.btnSmall} onClick={submitManual}>
              <Text className={styles.btnSmallText}>确定</Text>
            </Button>
          </View>
          {feedback && <Text className={styles.hint}>{feedback}</Text>}
        </View>
      ) : (
        <View>
          <View className={styles.hero}>
            <Text className={styles.heroLabel}>正在巡检</Text>
            <Text className={styles.heroCode}>{data.cell.display}</Text>
            <Text className={styles.heroPos}>{[data.cell.branch_name, data.cell.room_name].filter(Boolean).join(' · ')}</Text>
            <Text className={styles.heroPos}>
              第{data.cell.row}排 第{data.cell.shelf}架 第{data.cell.layer}层 {data.cell.side}面 第{data.cell.cell_no}格
            </Text>
            <View className={styles.kpiStrip}>
              <View className={styles.kpiItem}>
                <Text className={styles.kpiVal}>{data.expect_count}</Text>
                <Text className={styles.kpiLab}>应有</Text>
              </View>
              <View className={styles.kpiItem}>
                <Text className={styles.kpiVal}>{loanedCount}</Text>
                <Text className={styles.kpiLab}>借出</Text>
              </View>
              <View className={styles.kpiItem}>
                <Text className={styles.kpiVal}>{expected.length}</Text>
                <Text className={styles.kpiLab}>应在架</Text>
              </View>
              <View className={styles.kpiItem}>
                <Text className={styles.kpiVal}>{normalCount}</Text>
                <Text className={styles.kpiLab}>已核验</Text>
              </View>
            </View>
          </View>

          {!result && (
            <View className={styles.card}>
              <Button className={styles.btnPrimary} onClick={scanBook}>
                <Text className={styles.btnText}>扫书码核对</Text>
              </Button>
              <View className={styles.manual}>
                <Input
                  className={styles.input}
                  value={bookManual}
                  placeholder="或手动输入册条码"
                  placeholderClass={styles.placeholder}
                  onInput={(e) => setBookManual(e.detail.value)}
                  onConfirm={(e) => doScan(e.detail.value)}
                />
                <Button
                  className={styles.btnSmall}
                  onClick={() => doScan(bookManual)}
                >
                  <Text className={styles.btnSmallText}>核对</Text>
                </Button>
              </View>
              {feedback && <Text className={styles.hint}>{feedback}</Text>}
            </View>
          )}

          {scans.length > 0 && (
            <View className={styles.card}>
              <View className={styles.cardHead}>
                <Text className={styles.listTitle}>扫描记录</Text>
                <Text className={styles.countPill}>{scans.length} 册</Text>
              </View>
              {scans.map((s) => (
                <View key={s.barcode} className={styles.scanItem}>
                  <View className={styles.row}>
                    <View className={styles.rowMain}>
                      <Text className={styles.rowTitle}>{s.title}</Text>
                      <Text className={styles.rowSub}>{s.barcode}</Text>
                    </View>
                    <Text className={s.result === 'normal' ? styles.okPill : s.result === 'wrong' ? styles.warnPill : styles.dangerPill}>
                      {s.result === 'normal' ? '正常' : s.result === 'wrong' ? (s.status === 6 ? '待归架' : '错放') : '账外'}
                    </Text>
                  </View>
                  {s.result === 'wrong' && (
                    <LocationHighlight
                      position={s.expectedPosition || (s.expectedCode ? '详见格位码' : '未取得登记位置')}
                      code={s.expectedCode}
                      label="应归位置"
                      tone="wrong"
                      compact
                    />
                  )}
                  {!result && s.result === 'wrong' && s.status !== 6 && (
                    <View className={styles.actions}>
                      <Button className={styles.btnTiny} onClick={() => handle(s.barcode, 'fix')}>
                        就地归架
                      </Button>
                      <Button className={styles.btnTinyGhost} onClick={() => handle(s.barcode, 'hold')}>
                        标记待归架
                      </Button>
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}

          <View className={styles.card}>
            <View className={styles.cardHead}>
              <Text className={styles.listTitle}>本格应有清单</Text>
              <Text className={styles.countPill}>{data.expect.length} 册</Text>
            </View>
            {data.expect.length === 0 ? (
              <Text className={styles.hint}>本格暂无登记在册的图书</Text>
            ) : (
              data.expect.map((x) => {
                const done = x.status === 1 && scannedCodes.has(x.barcode);
                return (
                  <View key={x.barcode} className={styles.row}>
                    <View className={styles.rowMain}>
                      <Text className={styles.rowTitle}>{x.title}</Text>
                      <Text className={styles.rowSub}>
                        {x.barcode} · {x.call_no}
                      </Text>
                    </View>
                    {done ? <Text className={styles.okPill}>已核验</Text> : null}
                  </View>
                );
              })
            )}
          </View>

          {!result && (
            <View className={styles.footer}>
              <Button className={styles.retreat} onClick={reset}>重选格位</Button>
              <Button className={styles.footerPrimary} onClick={finish}>结束核验并结算</Button>
            </View>
          )}

          {result && (
            <View className={styles.card}>
              <View className={styles.cardHead}>
                <Text className={styles.listTitle}>核验结果</Text>
                <Text className={result.abnormal.length ? styles.dangerPill : styles.okPill}>
                  {result.abnormal.length ? `异常 ${result.abnormal.length} 项` : '全部对平'}
                </Text>
              </View>
              {result.id > 0 && <Text className={styles.rowSub}>记录 #{result.id} · {result.operator} · {result.finished_at}</Text>}
              <View className={styles.resultStrip}>
                <View className={styles.resultBox}>
                  <Text className={styles.resultNum}>{result.expect_count}</Text>
                  <Text className={styles.resultLab}>应在架</Text>
                </View>
                <View className={styles.resultBox}>
                  <Text className={styles.resultNum}>{result.arrived}</Text>
                  <Text className={styles.resultLab}>实到</Text>
                </View>
                <View className={styles.resultBox}>
                  <Text className={styles.resultNum}>{result.abnormal.length}</Text>
                  <Text className={styles.resultLab}>异常</Text>
                </View>
              </View>
              {result.abnormal.map((m) => {
                const scan = m.type === '错放' ? scans.find(s => s.barcode === m.barcode) : undefined;
                return (
                  <View key={`${m.type}-${m.barcode}`} className={styles.scanItem}>
                    <View className={styles.row}>
                      <View className={styles.rowMain}>
                        <Text className={styles.rowTitle}>{m.title}</Text>
                        <Text className={styles.rowSub}>{m.barcode}</Text>
                      </View>
                      <Text className={styles.dangerPill}>{m.type}</Text>
                    </View>
                    {(scan?.expectedPosition || scan?.expectedCode) && (
                      <LocationHighlight
                        position={scan?.expectedPosition || '详见格位码'}
                        code={scan?.expectedCode}
                        label="应归位置"
                        tone="wrong"
                        compact
                      />
                    )}
                  </View>
                );
              })}
              <Button className={styles.btnNext} onClick={reset}>继续巡下一格</Button>
            </View>
          )}
        </View>
      )}
      {(!data || result) && <StaffNav current="patrol" />}
    </View>
  );
};

export default function PatrolEntry() {
  return <StaffOnly><PatrolPage /></StaffOnly>;
}
