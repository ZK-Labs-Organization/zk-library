import Taro from '@tarojs/taro';

let scanning = false;

export async function scanCode(kind: 'cell' | 'book'): Promise<string | null> {
  if (process.env.TARO_ENV === 'h5') {
    Taro.showToast({ title: '请手动输入编码', icon: 'none' });
    return null;
  }
  if (scanning) return null;
  scanning = true;
  try {
    const result = await Taro.scanCode({
      scanType: kind === 'cell' ? ['qrCode', 'datamatrix', 'barCode'] : ['barCode', 'qrCode']
    });
    const code = result.result?.trim();
    if (code) return code;
    Taro.showToast({ title: '没有识别到编码，可手动输入', icon: 'none' });
  } catch (error) {
    const message = (error as { errMsg?: string } | null)?.errMsg || String(error);
    if (/cancel/i.test(message)) return null;
    console.warn('[Scan] 调用失败', error);
    Taro.showToast({ title: '无法扫码，请检查相机或手动输入', icon: 'none' });
  } finally {
    scanning = false;
  }
  return null;
}
