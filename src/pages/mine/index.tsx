import React, { useEffect, useState } from 'react';
import { View, Text, Input, Button } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { api, clearToken } from '../../services/api';
import type { UserInfo } from '../../types/api';
import { scanCode } from '../../utils/scan';
import StaffOnly from '../../components/StaffOnly';
import StaffNav from '../../components/StaffNav';
import styles from './index.module.scss';

const MinePage: React.FC = () => {
  const [me, setMe] = useState<UserInfo | null>(null);
  const [manual, setManual] = useState('');

  const loadUser = () => {
    api.me().then((u) => setMe(u as UserInfo)).catch((e) => console.warn('[Mine] 读取用户失败', e));
  };
  useEffect(loadUser, []);
  useDidShow(loadUser);

  const doReturn = async (barcode: string) => {
    if (!barcode) return;
    try {
      await api.returnBook(barcode);
      Taro.showToast({ title: `已归还 ${barcode}`, icon: 'success' });
      setManual('');
    } catch (e) {
      Taro.showToast({ title: (e as Error).message, icon: 'none' });
    }
  };

  const scanReturn = async () => {
    const code = await scanCode('book');
    if (code) await doReturn(code);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch (e) {
      console.warn('[Mine] 退出接口失败', e);
    } finally {
      clearToken();
      Taro.reLaunch({ url: '/pages/login/index' });
    }
  };

  return (
    <View className={styles.page}>
      <View className={styles.profile}>
        <View className={styles.identity}>
          <Text className={styles.avatar}>{(me?.name || me?.username || '馆').slice(0, 1).toUpperCase()}</Text>
          <View className={styles.identityText}>
            <View className={styles.nameRow}>
              <Text className={styles.name}>{me ? me.name || me.username : '未登录'}</Text>
              {me && <Text className={styles.rolePill}>{me.role_text}</Text>}
            </View>
            <Text className={styles.role}>
              {me ? `账号 ${me.username}` : '请重新登录'}
            </Text>
          </View>
        </View>
      </View>

      {(me?.role === 0 || me?.role === 1) && (
        <View className={styles.card}>
          <View className={styles.cardHead}>
            <Text className={styles.cardTitle}>快速还书</Text>
            <Text className={styles.cardBadge}>归还入库</Text>
          </View>
          <Button className={styles.btnPrimary} onClick={scanReturn}>
            <Text className={styles.btnText}>扫书码归还</Text>
          </Button>
          <View className={styles.manual}>
            <Input
              className={styles.input}
              value={manual}
              placeholder="或手动输入册条码"
              placeholderClass={styles.placeholder}
              onInput={(e) => setManual(e.detail.value)}
              onConfirm={() => doReturn(manual.trim())}
            />
            <Button className={styles.btnSmall} onClick={() => doReturn(manual.trim())}>
              <Text className={styles.btnSmallText}>归还</Text>
            </Button>
          </View>
          <Text className={styles.hint}>归还后该册状态将恢复在架，并自动写入一条归还记录。</Text>
        </View>
      )}

      <View className={styles.card}>
        <Text className={styles.cardTitle}>当前账号信息</Text>
        <View className={styles.kvRow}>
          <Text className={styles.kvLabel}>角色身份</Text>
          <Text className={styles.kvValue}>{me ? me.role_text : '—'}</Text>
        </View>
        <View className={styles.kvRow}>
          <Text className={styles.kvLabel}>可操作范围</Text>
          <Text className={styles.kvValue}>{me ? me.scope || '—' : '—'}</Text>
        </View>
        <View className={styles.linkRow} onClick={() => Taro.navigateTo({ url: '/pages/inventory/index' })}>
          <Text className={styles.linkText}>盘点任务与报告</Text>
          <Text className={styles.linkArrow}>›</Text>
        </View>
      </View>

      <Button className={styles.btnLogout} onClick={logout}>
        <Text className={styles.btnLogoutText}>退出登录</Text>
      </Button>
      <StaffNav current="mine" />
    </View>
  );
};

export default function StaffMinePage() {
  return <StaffOnly><MinePage /></StaffOnly>;
}
