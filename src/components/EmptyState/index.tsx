import React from 'react';
import { View, Text } from '@tarojs/components';
import styles from './index.module.scss';

interface EmptyStateProps {
  title: string;
  hint?: string;
}

const EmptyState: React.FC<EmptyStateProps> = ({ title, hint }) => (
  <View className={styles.wrap}>
    <View className={styles.icon}>
      <View className={styles.line} />
      <View className={styles.line} />
      <View className={styles.lineShort} />
    </View>
    <Text className={styles.title}>{title}</Text>
    {hint ? <Text className={styles.hint}>{hint}</Text> : null}
  </View>
);

export default EmptyState;
