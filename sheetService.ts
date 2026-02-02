
import { RecordData } from '../types';

/**
 * 【重要】Google Sheets 連携設定
 * 先ほど取得した「ウェブアプリURL」をここに貼り付けてください
 */
const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwGd51f5zgzo58Y4USka7H1u-aZmLMIeZrUCB0K7t49pRVmw38DxmJonYHtaSh3vF_A/exec'; 
const STORAGE_KEY = 'telemetry_records_v1';

export const sheetService = {
  async saveRecord(data: RecordData): Promise<boolean> {
    const existing = this.getRecords();
    const updated = [...existing, data];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

    if (!GOOGLE_SCRIPT_URL || GOOGLE_SCRIPT_URL.includes('ここに')) {
      console.warn('URLが設定されていません。');
      return true;
    }

    try {
      await fetch(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(data),
      });
      return true;
    } catch (error) {
      console.error('Spreadsheet sync failed:', error);
      return false;
    }
  },

  getRecords(): RecordData[] {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
  }
};
