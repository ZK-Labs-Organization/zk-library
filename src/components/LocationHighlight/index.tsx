import React from 'react';
import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import classnames from 'classnames';
import styles from './index.module.scss';

interface LocationHighlightProps {
  position?: string | null;
  code?: string | null;
  label?: string;
  tone?: 'shelf' | 'wrong' | 'muted';
  compact?: boolean;
}

const LocationHighlight: React.FC<LocationHighlightProps> = ({
  position,
  code,
  label = '所在位置',
  tone = 'shelf',
  compact = false
}) => {
  const copyCode = () => {
    if (!code) return;
    Taro.setClipboardData({
      data: code,
      success: () => {
        Taro.showToast({ title: '格位码已复制', icon: 'success' });
      }
    });
  };

  if (tone === 'muted') {
    return (
      <View className={classnames(styles.box, styles.muted, compact && styles.compact)}>
        <Text className={styles.mutedText}>{position || '尚未登记格位'}</Text>
      </View>
    );
  }

  return (
    <View
      className={classnames(
        styles.box,
        tone === 'wrong' ? styles.wrong : styles.shelf,
        compact && styles.compact
      )}
    >
      <View className={styles.head}>
        <Text className={styles.label}>{label}</Text>
        {code && (
          <View className={styles.codePill} onClick={copyCode}>
            <Text className={styles.codeText}>{code}</Text>
            <Text className={styles.copyHint}>复制</Text>
          </View>
        )}
      </View>
      <View className={styles.posWrap}>
        <Text className={styles.posText}>{position || '格位位置未登记'}</Text>
      </View>
    </View>
  );
};

export default LocationHighlight;
