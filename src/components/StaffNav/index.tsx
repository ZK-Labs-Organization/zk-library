import { useRef } from 'react';
import { Button, Image, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import homeIcon from '../../assets/tabbar/home.png';
import homeSelected from '../../assets/tabbar/home-selected.png';
import locateIcon from '../../assets/tabbar/locate.png';
import locateSelected from '../../assets/tabbar/locate-selected.png';
import patrolIcon from '../../assets/tabbar/patrol.png';
import patrolSelected from '../../assets/tabbar/patrol-selected.png';
import mineIcon from '../../assets/tabbar/mine.png';
import mineSelected from '../../assets/tabbar/mine-selected.png';
import styles from './index.module.scss';

const links = [
  { page: 'home', label: '首页', icon: homeIcon, selected: homeSelected },
  { page: 'locate', label: '上架', icon: locateIcon, selected: locateSelected },
  { page: 'patrol', label: '巡架', icon: patrolIcon, selected: patrolSelected },
  { page: 'mine', label: '我的', icon: mineIcon, selected: mineSelected }
] as const;

export default function StaffNav({ current, draft, busy }: {
  current: typeof links[number]['page']; draft?: string; busy?: boolean;
}) {
  const changing = useRef(false);
  const open = async (page: string) => {
    if (page === current || busy || changing.current) return;
    changing.current = true;
    try {
      if (draft && !(await Taro.showModal({ title: '离开当前作业？', content: draft })).confirm) return;
      await Taro.reLaunch({ url: '/pages/' + page + '/index' });
    } catch {
      Taro.showToast({ title: '页面切换失败，请重试', icon: 'none' });
    } finally {
      changing.current = false;
    }
  };

  return <View className={styles.space}>
    <View className={styles.bar}>
      {links.map(({ page, label, icon, selected }) => <Button key={page}
        className={page === current ? styles.active : styles.link}
        onClick={() => open(page)}>
        <Image className={styles.icon} src={page === current ? selected : icon} mode="aspectFit" />
        <Text>{label}</Text>
      </Button>)}
    </View>
  </View>;
}
