import React, { useEffect, useState } from 'react';
import { Button, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { api } from '../../services/api';
import styles from './index.module.scss';

const StaffOnly: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [state, setState] = useState('正在核对馆员权限');
  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      const user = await api.me();
      const ok = user.role === 0 || user.role === 1;
      setAllowed(ok);
      if (!ok) setState('此功能仅供馆员使用');
    } catch (error) {
      setAllowed(false);
      setState((error as Error).message);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void check();
  }, []);

  if (allowed) return <>{children}</>;

  return (
    <View className={styles.wrap}>
      <View className={styles.card}>
        <View className={checking ? styles.badgeChecking : styles.badgeDenied}>
          <Text className={styles.badgeText}>{checking ? '···' : '!'}</Text>
        </View>
        <Text className={styles.title}>{checking ? '正在验证权限' : '暂不可访问'}</Text>
        <Text className={styles.desc}>{state}</Text>
        {!checking && (
          <View className={styles.actions}>
            <Button className={styles.btnPrimary} onClick={() => Taro.reLaunch({ url: '/pages/home/index' })}>
              返回首页
            </Button>
          </View>
        )}
      </View>
    </View>
  );
};

export default StaffOnly;
