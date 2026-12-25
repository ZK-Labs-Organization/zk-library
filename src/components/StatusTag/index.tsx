import React from 'react';
import { View, Text } from '@tarojs/components';
import classnames from 'classnames';
import type { ItemStatus } from '../../types';
import styles from './index.module.scss';

const STATUS_TEXT: Record<number, string> = {
  1: '在架',
  2: '借出',
  3: '在编',
  4: '遗失',
  5: '剔除',
  6: '待归架'
};

interface StatusTagProps {
  status: ItemStatus;
  size?: 'sm' | 'md';
}

const StatusTag: React.FC<StatusTagProps> = ({ status, size }) => (
  <View className={classnames(styles.tag, styles[`s${status}`], size === 'sm' && styles.small)}>
    <Text className={styles.text}>{STATUS_TEXT[status] || '未知'}</Text>
  </View>
);

export default StatusTag;
