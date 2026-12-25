import React, { useRef, useState } from 'react';
import { View, Text, Input, Button } from '@tarojs/components';
import { useLoad } from '@tarojs/taro';
import StatusTag from '../../components/StatusTag';
import EmptyState from '../../components/EmptyState';
import LocationHighlight from '../../components/LocationHighlight';
import { api } from '../../services/api';
import { scanCode } from '../../utils/scan';
import { parseCellCode } from '../../utils/code';
import { describeCellCode } from '../../utils/position';
import type { CatalogBook } from '../../types/api';
import type { ItemStatus } from '../../types';
import styles from './index.module.scss';

const SearchPage: React.FC = () => {
  const [keyword, setKeyword] = useState('');
  const [books, setBooks] = useState<CatalogBook[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  const sequence = useRef(0);

  const search = async (value: string) => {
    const query = value.trim();
    if (!query) return;
    const current = ++sequence.current;
    setState('loading');
    try {
      const result = await api.catalog(query);
      if (current !== sequence.current) return;
      setBooks(result);
      setState('done');
    } catch (e) {
      if (current !== sequence.current) return;
      setError((e as Error).message);
      setState('error');
    }
  };

  useLoad((query) => {
    if (query.kw) {
      let value = query.kw;
      try { value = decodeURIComponent(value); } catch { /* 已解码的输入保留原样 */ }
      setKeyword(value);
      search(value);
    }
  });

  return (
    <View className={styles.page}>
      <View className={styles.searchCard}>
        <View className={styles.searchRow}>
          <View className={styles.inputBox}>
            <Input
              className={styles.input}
              value={keyword}
              maxlength={100}
              placeholder="书名、作者、索书号、册条码"
              placeholderClass={styles.placeholder}
              confirmType="search"
              onInput={(e) => setKeyword(e.detail.value)}
              onConfirm={(e) => search(e.detail.value)}
            />
            {keyword && (
              <View
                className={styles.clearBtn}
                onClick={() => {
                  setKeyword('');
                  setBooks([]);
                  setState('idle');
                  setError('');
                }}
              >
                <Text className={styles.clearText}>×</Text>
              </View>
            )}
          </View>
          <Button className={styles.searchBtn} onClick={() => search(keyword)}>
            <Text className={styles.searchBtnText}>检索</Text>
          </Button>
        </View>
        <Button
          className={styles.scanLink}
          onClick={async () => {
            const code = await scanCode('book');
            if (!code) return;
            setKeyword(code);
            await search(code);
          }}
        >
          扫描册条码快速查询
        </Button>
      </View>

      {state === 'idle' && <EmptyState title="输入关键词查找馆藏" hint="支持按书名、作者、索书号或册条码检索，并查看各册书架格位。" />}
      {state === 'loading' && <EmptyState title="正在查询馆藏" hint="请稍候…" />}
      {state === 'error' && (
        <View className={styles.errorWrap}>
          <EmptyState title="检索失败" hint={error} />
          <Button className={styles.retryBtn} onClick={() => search(keyword)}>重新检索</Button>
        </View>
      )}
      {state === 'done' && books.length === 0 && <EmptyState title="未找到匹配馆藏" hint="请尝试更换书名关键词或输入完整册条码" />}
      {state === 'done' && books.length > 0 && <Text className={styles.modeText}>共检索到 {books.length} 种馆藏</Text>}
      {state === 'done' && books.map((book) => (
        <View key={book.id} className={styles.card}>
          <View className={styles.biblioHead}>
            <View className={styles.biblioMain}>
              <Text className={styles.title}>{book.title}</Text>
              <Text className={styles.meta}>{book.author || '作者未登记'}</Text>
              <Text className={styles.callNo}>{book.call_no}</Text>
            </View>
            <View className={book.available > 0 ? styles.availBox : styles.availBoxEmpty}>
              <Text className={styles.availLabel}>可借</Text>
              <Text className={book.available > 0 ? styles.availValue : styles.availNone}>
                {book.copies.length ? `${book.available}/${book.copies.length}` : book.available}
              </Text>
            </View>
          </View>
          {!book.copies.length && <Text className={styles.unavailNote}>当前账号未取得逐册位置，请联系馆员查询。</Text>}
          {book.copies.map((copy) => {
            const suffix = copy.position?.match(/[A-Z0-9-]{15,}$/i)?.[0];
            const legacyCode = suffix && parseCellCode(suffix) ? suffix : undefined;
            const code = copy.cell_code || legacyCode;
            const description = legacyCode
              ? copy.position?.slice(0, -legacyCode.length).replace(/[\s·（(]+$/, '')
              : copy.position;
            const position = description || (code && describeCellCode(code));
            const hasLocation = Boolean(position || code);
            return (
              <View key={copy.barcode} className={styles.itemRow}>
                <LocationHighlight
                  position={position || (code ? '格位位置未登记' : copy.status === 1 ? '尚未登记格位' : '当前不可在架取阅')}
                  code={code}
                  label={hasLocation ? '书架位置' : '位置状态'}
                  tone={hasLocation && copy.status === 1 ? 'shelf' : hasLocation ? 'wrong' : 'muted'}
                />
                <View className={styles.itemTop}>
                  <Text className={styles.barcode}>册条码 {copy.barcode}</Text>
                  <StatusTag status={copy.status as ItemStatus} size="sm" />
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
};

export default SearchPage;
