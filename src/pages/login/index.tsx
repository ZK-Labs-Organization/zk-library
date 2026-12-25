import React, { useRef, useState } from 'react';
import { View, Text, Input, Button } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { api, hasSession } from '../../services/api';
import styles from './index.module.scss';

const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [library, setLibrary] = useState('');
  const navigating = useRef(false);

  const goHome = () => {
    const pages = Taro.getCurrentPages();
    const route = pages[pages.length - 1]?.route?.replace(/^\/+/, '');
    if (navigating.current || (route && route !== 'pages/login/index')) return;
    navigating.current = true;
    Taro.reLaunch({ url: '/pages/home/index' })
      .catch((error) => console.error('[Login] 跳转首页失败', error))
      .finally(() => { navigating.current = false; });
  };

  useDidShow(() => {
    api.meta().then(meta => setLibrary(meta.library_name)).catch(() => {});
    if (!hasSession()) return;
    api.me().then(() => {
      goHome();
    }).catch(() => {
      /* 未登录，停留在登录页 */
    });
  });

  const doLogin = async () => {
    if (loading) return;
    if (!username.trim() || !password) {
      Taro.showToast({ title: '请输入账号和密码', icon: 'none' });
      return;
    }
    setLoading(true);
    try {
      const u = await api.login(username.trim(), password);
      Taro.showToast({ title: `欢迎 ${u.name || u.username}`, icon: 'success' });
      goHome();
    } catch (e) {
      console.error('[Login] 登录失败', e);
      const message = (e as Error).message;
      if (message.startsWith('请求域名校验失败')) {
        void Taro.showModal({ title: '请求诊断', content: message, showCancel: false });
      } else {
        Taro.showToast({ title: message, icon: 'none' });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className={styles.page}>
      <View className={styles.hero}>
        <View className={styles.brandRow}>
          <View className={styles.emblem}>
            <View className={styles.emblemSpine} />
            <View className={styles.emblemPage} />
          </View>
          <View className={styles.brandText}>
            <Text className={styles.logo}>图书定位盘点</Text>
            <Text className={styles.subtitle}>高校馆藏定位与架位核验工作台</Text>
          </View>
        </View>
        {library && (
          <View className={styles.schoolBadge}>
            <Text className={styles.school}>{library}</Text>
          </View>
        )}
      </View>

      <View className={styles.card}>
        <Text className={styles.cardHeading}>账号登录</Text>
        <View className={styles.field}>
          <Text className={styles.label}>工号 / 学号</Text>
          <Input
            className={styles.input}
            value={username}
            placeholder="请输入学号或工号"
            placeholderClass={styles.placeholder}
            onInput={(e) => setUsername(e.detail.value)}
          />
        </View>
        <View className={styles.field}>
          <Text className={styles.label}>登录密码</Text>
          <Input
            className={styles.input}
            password
            value={password}
            placeholder="请输入密码"
            placeholderClass={styles.placeholder}
            onInput={(e) => setPassword(e.detail.value)}
            onConfirm={doLogin}
          />
        </View>
        <Button className={styles.btn} disabled={loading} onClick={doLogin}>
          <Text className={styles.btnText}>{loading ? '登录中…' : '立即登录'}</Text>
        </Button>
        <Text className={styles.tip}>账号由图书馆管理员统一创建与授权 · 诊断版 1218.1</Text>
      </View>
    </View>
  );
};

export default LoginPage;
