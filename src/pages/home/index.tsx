import React, { useRef, useState } from 'react';
import { Button, Image, Input, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { api, clearToken } from '../../services/api';
import StaffNav from '../../components/StaffNav';
import { scanCode } from '../../utils/scan';
import { REMOTE_API } from '../../config';
import type { Dashboard, UserInfo } from '../../types/api';
import locateIcon from '../../assets/tabbar/locate-selected.png';
import patrolIcon from '../../assets/tabbar/patrol-selected.png';
import styles from './index.module.scss';

const metrics: { key: keyof Dashboard['stats']; label: string }[] = [
  { key: 'total', label: '馆藏册数' }, { key: 'on_shelf', label: '在架册数' },
  { key: 'located', label: '已定位册数' }, { key: 'unlocated', label: '待定位册数' },
  { key: 'shelves', label: '书架总量' }, { key: 'cells', label: '格数总量' }
];
const taskStatus = { assigned: '待接收', active: '盘点中', settled: '待上报', reported: '已上报' };
const primaryEntries = [
  { title: '扫码上架', desc: '扫格位后逐册登记', page: 'locate', icon: locateIcon, mark: '', tone: 'blue' },
  { title: '巡架核验', desc: '逐格核对在架图书', page: 'patrol', icon: patrolIcon, mark: '', tone: 'indigo' },
  { title: '盘点任务', desc: '执行盘点与查看报告', page: 'inventory', icon: '', mark: '盘', tone: 'amber' },
  { title: '查书位置', desc: '检索馆藏与格位', page: 'search', icon: '', mark: '查', tone: 'green' }
] as const;
const otherEntries = [
  { title: '定位变更', sub: '移架/下架', page: 'change-location' },
  { title: '快速盘点', sub: '单格清点', page: 'quick-count' },
  { title: '数据台账', sub: '明细流水', page: 'ledger' }
];

const HomePage: React.FC = () => {
  const [me, setMe] = useState<UserInfo | null>(null);
  const [library, setLibrary] = useState('');
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [keyword, setKeyword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showBranches, setShowBranches] = useState(false);
  const selected = useRef('');
  const sequence = useRef(0);
  const staff = me?.role === 0 || me?.role === 1;

  const loadDashboard = async (branch: string) => {
    const current = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const data = await api.dashboard(branch);
      if (current !== sequence.current) return;
      selected.current = data.branch;
      setDashboard(data);
      setLibrary(data.library_name);
    } catch (e) {
      if (current === sequence.current) {
        setDashboard(null);
        setError((e as Error).message);
      }
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  };

  const load = async () => {
    setError('');
    try {
      const user = await api.me();
      setMe(user);
      if (user.role === 0 || user.role === 1) {
        await loadDashboard(selected.current);
      } else {
        setDashboard(null);
        const meta = await api.meta();
        setLibrary(meta.library_name);
      }
    } catch (e) {
      setMe(null);
      setDashboard(null);
      setError((e as Error).message);
    }
  };
  useDidShow(load);

  const search = (value = keyword) =>
    Taro.navigateTo({ url: '/pages/search/index?kw=' + encodeURIComponent(value.trim()) });
  const open = (page: string) => Taro.navigateTo({ url: '/pages/' + page + '/index' });
  const choices = dashboard ? [
    ...(me?.role === 0 || dashboard.branches.length > 1 ? [{ code: '', name: me?.role === 0 ? '全馆' : '授权分馆合计' }] : []),
    ...dashboard.branches
  ] : [];
  const choiceIndex = Math.max(0, choices.findIndex(b => b.code === dashboard?.branch));
  const branchName = choices[choiceIndex]?.name || '未分配分馆';
  const today = new Date();
  const date = `${today.getMonth() + 1}月${today.getDate()}日`;

  return <View className={styles.page}>
    {error && (
      <View className={styles.error}>
        <Text className={styles.errorText}>{error}</Text>
        <Button className={styles.retryBtn} onClick={load}>重试</Button>
      </View>
    )}
    {staff ? <>
      <View className={styles.heroWrap}>
        <View className={styles.hero}>
          <View className={styles.headingRow}>
            <View className={styles.headingText}>
              <Text className={styles.library}>{library || '图书馆'}</Text>
              <Text className={styles.role}>{me?.role_text} · {branchName}</Text>
            </View>
            <Text className={styles.date}>{date}</Text>
          </View>
          {dashboard && (choices.length > 0 ? <>
            <View className={styles.selector} onClick={() => choices.length > 1 && setShowBranches(!showBranches)}>
              <Text className={styles.selectorLabel}>看板范围 · {branchName}</Text>
              <Text className={styles.selectorAction}>{choices.length > 1 ? (showBranches ? '收起 ▴' : '切换 ▾') : '所属分馆'}</Text>
            </View>
            {showBranches && <ScrollView scrollY className={styles.branchList}>
              {choices.map(b => <View key={b.code} className={styles.branchOption} onClick={() => {
                setShowBranches(false);
                if (b.code !== dashboard.branch) loadDashboard(b.code);
              }}>
                <Text className={b.code === dashboard.branch ? styles.branchActive : ''}>{b.name}</Text>
                {b.code === dashboard.branch && <Text className={styles.branchChecked}>当前</Text>}
              </View>)}
            </ScrollView>}
          </> : <Text className={styles.role}>账号尚未分配分馆，请联系管理员</Text>)}
          {dashboard && choices.length > 0 && <View className={styles.metrics}>
            {metrics.map(m => <View key={m.key} className={styles.metric}>
              <Text className={styles.value}>{dashboard.stats[m.key]}</Text>
              <Text className={styles.label}>{m.label}</Text>
            </View>)}
          </View>}
          {dashboard && !dashboard.all_library && choices.length > 0 &&
            <Text className={styles.note}>分馆仅统计已关联格位的册；未关联格位的册暂计入全馆。</Text>}
          {loading && <Text className={styles.loadingTip}>正在同步馆藏数据…</Text>}
        </View>
      </View>

      <View className={styles.content}>
        <Text className={styles.section}>核心作业</Text>
        <View className={styles.grid}>
          {primaryEntries.map(item => <View key={item.page} className={styles.entry} onClick={() => open(item.page)}>
            <View className={`${styles.entryIcon} ${styles['tone_' + item.tone]}`}>
              {item.icon ? <Image className={styles.icon} src={item.icon} mode="aspectFit" /> : <Text className={styles.mark}>{item.mark}</Text>}
            </View>
            <View className={styles.entryText}>
              <Text className={styles.entryTitle}>{item.title}</Text>
              <Text className={styles.entryDesc}>{item.desc}</Text>
            </View>
          </View>)}
        </View>

        <View className={styles.tools}>
          {otherEntries.map(item => <View key={item.page} className={styles.tool} onClick={() => open(item.page)}>
            <Text className={styles.toolTitle}>{item.title}</Text>
            <Text className={styles.toolSub}>{item.sub}</Text>
          </View>)}
        </View>

        {dashboard && <>
          <View className={styles.card}>
            <View className={styles.cardHeading}>
              <Text className={styles.cardTitle}>待办盘点</Text>
              <Text className={styles.more} onClick={() => open('inventory')}>查看全部 ›</Text>
            </View>
            {dashboard.tasks.length ? dashboard.tasks.map(t => {
              const pct = t.total_cells > 0 ? Math.min(100, Math.round(t.done_cells / t.total_cells * 100)) : 0;
              return <View key={t.id} className={styles.row}
                onClick={() => Taro.navigateTo({ url: '/pages/inventory/index?taskId=' + t.id })}>
                <View className={styles.taskInfo}>
                  <View className={styles.taskHeading}>
                    <Text className={styles.taskName}>{t.name}</Text>
                    <Text className={styles.badge}>{REMOTE_API && t.status === 'assigned' ? '待快照' : taskStatus[t.status]}</Text>
                  </View>
                  <Text className={styles.taskMeta}>{t.room || t.branch_name}</Text>
                  {t.total_cells > 0 && <View className={styles.taskProgress}>
                    <View className={styles.progress}><View className={styles.progressFill}
                      style={{ width: pct + '%' }} /></View>
                    <Text className={styles.progressText}>
                      {t.done_cells}/{t.total_cells} {t.progress_unit || '格'}
                    </Text>
                  </View>}
                </View>
              </View>;
            }) : <Text className={styles.empty}>{dashboard.task_error || '当前范围暂无待办盘点任务'}</Text>}
          </View>

          <View className={styles.card}>
            <View className={styles.cardHeading}>
              <Text className={styles.cardTitle}>最近操作 · {dashboard.log_scope}</Text>
              {dashboard.logs.length > 4 && <Text className={styles.more} onClick={() => setExpanded(!expanded)}>{expanded ? '收起' : '展开'}</Text>}
            </View>
            {(expanded ? dashboard.logs : dashboard.logs.slice(0, 4)).map(log => <View key={log.id} className={styles.logRow}>
              <View className={styles.logDot} />
              <Text className={styles.rowName}>{log.action} {log.target}</Text>
              <Text className={styles.time}>{log.created_at.slice(5, 16)}</Text>
            </View>)}
            {!dashboard.logs.length && <Text className={styles.empty}>{dashboard.log_error || '暂无操作记录'}</Text>}
          </View>
        </>}
      </View>
      <StaffNav current="home" />
    </> : me && <View className={styles.readerWrap}>
      <View className={styles.hero}>
        <Text className={styles.readerLibrary}>{library || '图书馆'}</Text>
        <Text className={styles.library}>馆藏检索</Text>
        <Text className={styles.readerSub}>输入关键词或扫描条码，快速定位图书所在书架与格位</Text>
        <View className={styles.search}>
          <Input className={styles.input} value={keyword} maxlength={100}
            placeholder="书名、作者、索书号或册条码"
            placeholderClass={styles.placeholder}
            confirmType="search"
            onInput={e => setKeyword(e.detail.value)} onConfirm={e => search(e.detail.value)} />
          <Button className={styles.searchButton} onClick={() => search()}>查书</Button>
        </View>
        <View className={styles.readerActions}>
          <Button className={styles.readerAction} onClick={async () => { const code = await scanCode('book'); if (code) search(code); }}>扫码查书</Button>
          <Button className={styles.readerAction} onClick={async () => {
            try { await api.logout(); } finally { clearToken(); await Taro.reLaunch({ url: '/pages/login/index' }); }
          }}>切换账号</Button>
        </View>
      </View>
    </View>}
  </View>;
};

export default HomePage;
