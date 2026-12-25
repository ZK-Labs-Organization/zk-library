import React from 'react';
import { View, Text } from '@tarojs/components';
import styles from './index.module.scss';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  content: string;
  cancelText?: string;
  confirmText?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  visible,
  title,
  content,
  cancelText,
  confirmText,
  danger,
  onConfirm,
  onClose
}) => {
  if (!visible) return null;
  return (
    <View className={styles.mask} onClick={onClose}>
      <View className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <Text className={styles.title}>{title}</Text>
        <Text className={styles.content}>{content}</Text>
        <View className={styles.actions}>
          <View className={styles.cancelBtn} onClick={onClose}>
            <Text className={styles.cancelText}>{cancelText || '取消'}</Text>
          </View>
          <View className={danger ? styles.dangerBtn : styles.okBtn} onClick={onConfirm}>
            <Text className={styles.okText}>{confirmText || '确认'}</Text>
          </View>
        </View>
      </View>
    </View>
  );
};

export default ConfirmDialog;
