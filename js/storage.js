/**
 * 纯本地存储模块（localStorage）。
 * 所有 Token 与历史记录均仅保存在当前用户设备浏览器中，绝不上传任何第三方服务器。
 */

const SETTINGS_KEY = 'zds_extract_settings_v1';
const HISTORY_KEY = 'zds_extract_history_v1';
const MAX_HISTORY_ITEMS = 50;

export const DEFAULT_API_BASE = 'https://v3.alapi.cn';
export const DEFAULT_TIMEOUT_SEC = 180;
export const DEFAULT_XHS_RESOLVER_URL = 'https://1550014268-2atne6tn2w.ap-shanghai.tencentscf.com';

const DEFAULT_SETTINGS = {
  token: '',
  apiBase: DEFAULT_API_BASE,
  timeoutSec: DEFAULT_TIMEOUT_SEC,
  xhsResolverUrl: DEFAULT_XHS_RESOLVER_URL,
};

function safeParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function getSettings() {
  const saved = safeParse(localStorage.getItem(SETTINGS_KEY), {});
  return {
    token: typeof saved.token === 'string' ? saved.token.trim() : '',
    apiBase:
      typeof saved.apiBase === 'string' && saved.apiBase.trim()
        ? saved.apiBase.trim().replace(/\/+$/, '')
        : DEFAULT_API_BASE,
    timeoutSec:
      Number.isFinite(Number(saved.timeoutSec)) && Number(saved.timeoutSec) >= 30
        ? Math.min(600, Math.round(Number(saved.timeoutSec)))
        : DEFAULT_TIMEOUT_SEC,
    xhsResolverUrl:
      typeof saved.xhsResolverUrl === 'string' && saved.xhsResolverUrl.trim()
        ? saved.xhsResolverUrl.trim().replace(/\/+$/, '')
        : DEFAULT_XHS_RESOLVER_URL,
  };
}

export function saveSettings(partial) {
  const current = getSettings();
  const next = {
    ...DEFAULT_SETTINGS,
    ...current,
    ...partial,
  };
  next.token = typeof next.token === 'string' ? next.token.trim() : '';
  next.apiBase =
    typeof next.apiBase === 'string' && next.apiBase.trim()
      ? next.apiBase.trim().replace(/\/+$/, '')
      : DEFAULT_API_BASE;
  next.timeoutSec =
    Number.isFinite(Number(next.timeoutSec)) && Number(next.timeoutSec) >= 30
      ? Math.min(600, Math.round(Number(next.timeoutSec)))
      : DEFAULT_TIMEOUT_SEC;
  next.xhsResolverUrl =
    typeof next.xhsResolverUrl === 'string' && next.xhsResolverUrl.trim()
      ? next.xhsResolverUrl.trim().replace(/\/+$/, '')
      : DEFAULT_XHS_RESOLVER_URL;

  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export function clearToken() {
  return saveSettings({ token: '' });
}

export function getHistory() {
  const list = safeParse(localStorage.getItem(HISTORY_KEY), []);
  return Array.isArray(list) ? list : [];
}

export function addHistoryItem(record) {
  const list = getHistory();
  const filtered = list.filter(
    (item) => !(record.taskId && item.taskId === record.taskId)
  );
  const next = [record, ...filtered].slice(0, MAX_HISTORY_ITEMS);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function deleteHistoryItem(id) {
  const list = getHistory();
  const next = list.filter((item) => item.id !== id);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
  return [];
}
