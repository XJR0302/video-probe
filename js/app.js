import {
  getSettings,
  saveSettings,
  clearToken,
  getHistory,
  addHistoryItem,
  deleteHistoryItem,
  clearHistory,
} from './storage.js';
import {
  parseShareInput,
  extractVideoCopy,
  queryExtractTask,
  normalizeRecord,
  detectPlatform,
  formatDuration,
  formatApiError,
  buildMarkdownExport,
} from './alapi.js';

const $ = (id) => document.getElementById(id);

const els = {
  brandHomeBtn: $('brandHomeBtn'),
  navHistoryBtn: $('navHistoryBtn'),
  navSettingsBtn: $('navSettingsBtn'),
  historyCountBadge: $('historyCountBadge'),
  tokenDot: $('tokenDot'),

  homeView: $('homeView'),
  resultView: $('resultView'),
  historyView: $('historyView'),

  platformStrip: $('platformStrip'),
  tokenAlertBanner: $('tokenAlertBanner'),
  bannerOpenSettingsBtn: $('bannerOpenSettingsBtn'),

  linkInput: $('linkInput'),
  pasteBtn: $('pasteBtn'),
  clearInputBtn: $('clearInputBtn'),
  detectedBar: $('detectedBar'),
  detectedBadge: $('detectedBadge'),
  detectedUrl: $('detectedUrl'),
  extractBtn: $('extractBtn'),
  extractBtnText: $('extractBtnText'),

  progressBox: $('progressBox'),
  progressStatus: $('progressStatus'),
  progressElapsed: $('progressElapsed'),
  progressMeta: $('progressMeta'),
  cancelExtractBtn: $('cancelExtractBtn'),

  errorBox: $('errorBox'),
  errorText: $('errorText'),
  errorRecoveryRow: $('errorRecoveryRow'),
  retryQueryBtn: $('retryQueryBtn'),

  recentList: $('recentList'),
  viewAllHistoryBtn: $('viewAllHistoryBtn'),

  backToHomeBtn: $('backToHomeBtn'),
  resultPlatformBadge: $('resultPlatformBadge'),
  resultTitle: $('resultTitle'),
  resultMeta: $('resultMeta'),
  copyFullTextBtn: $('copyFullTextBtn'),
  tabPlainBtn: $('tabPlainBtn'),
  tabTimelineBtn: $('tabTimelineBtn'),
  exportMdBtn: $('exportMdBtn'),
  plainContentPane: $('plainContentPane'),
  timelineContentPane: $('timelineContentPane'),

  historyBackBtn: $('historyBackBtn'),
  clearAllHistoryBtn: $('clearAllHistoryBtn'),
  historySearchInput: $('historySearchInput'),
  historyFullList: $('historyFullList'),

  settingsModal: $('settingsModal'),
  closeSettingsBtn: $('closeSettingsBtn'),
  tokenInput: $('tokenInput'),
  toggleTokenVisBtn: $('toggleTokenVisBtn'),
  xhsResolverInput: $('xhsResolverInput'),
  apiBaseInput: $('apiBaseInput'),
  timeoutInput: $('timeoutInput'),
  clearTokenBtn: $('clearTokenBtn'),
  saveSettingsBtn: $('saveSettingsBtn'),

  toast: $('toast'),
};

let currentRecord = null;
let activeAbortController = null;
let elapsedTimer = null;
let lastFailedTaskId = '';
let toastTimer = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2400);
}

function switchView(viewName) {
  els.homeView.classList.toggle('hidden', viewName !== 'home');
  els.resultView.classList.toggle('hidden', viewName !== 'result');
  els.historyView.classList.toggle('hidden', viewName !== 'history');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function syncSettingsUI() {
  const settings = getSettings();
  const hasToken = Boolean(settings.token);

  els.tokenDot.classList.toggle('dot-ok', hasToken);
  els.tokenDot.classList.toggle('dot-warn', !hasToken);
  els.tokenAlertBanner.classList.toggle('hidden', hasToken);

  els.tokenInput.value = settings.token;
  els.xhsResolverInput.value = settings.xhsResolverUrl;
  els.apiBaseInput.value = settings.apiBase;
  els.timeoutInput.value = String(settings.timeoutSec);
}

function openSettingsModal() {
  syncSettingsUI();
  els.settingsModal.classList.remove('hidden');
  setTimeout(() => els.tokenInput.focus(), 50);
}

function closeSettingsModal() {
  els.settingsModal.classList.add('hidden');
  els.tokenInput.type = 'password';
  els.toggleTokenVisBtn.textContent = '显示';
}

function formatTimeAgo(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function createHistoryCard(item, { allowDelete = false } = {}) {
  const card = document.createElement('div');
  card.className = 'history-item';

  const main = document.createElement('div');
  main.className = 'history-item-main';

  const title = document.createElement('div');
  title.className = 'history-item-title';
  title.textContent = item.title || '（无标题）';

  const meta = document.createElement('div');
  meta.className = 'history-item-meta';

  const badge = document.createElement('span');
  badge.className = `plat-badge ${item.badgeClass || ''}`;
  badge.textContent = item.platformLabel || '视频';

  const info = document.createElement('span');
  info.textContent = `${formatDuration(item.duration)} · ${(item.text || '').length} 字 · ${formatTimeAgo(item.createdAt)}`;

  meta.append(badge, info);
  main.append(title, meta);
  card.append(main);

  if (allowDelete) {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'chip-btn danger-chip';
    delBtn.textContent = '删除';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteHistoryItem(item.id);
      renderHistory();
      showToast('已删除该条本地记录');
    });
    card.append(delBtn);
  }

  card.addEventListener('click', () => {
    openResultView(item);
  });

  return card;
}

function renderHistory() {
  const list = getHistory();
  if (list.length > 0) {
    els.historyCountBadge.textContent = String(list.length);
    els.historyCountBadge.classList.remove('hidden');
  } else {
    els.historyCountBadge.classList.add('hidden');
  }

  // 首页最近 3 条
  els.recentList.innerHTML = '';
  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-hint';
    empty.textContent = '暂无记录。提取成功后的文案会自动保存在您的当前设备中。';
    els.recentList.append(empty);
  } else {
    list.slice(0, 3).forEach((item) => {
      els.recentList.append(createHistoryCard(item));
    });
  }

  // 全部历史列表（支持搜索）
  const kw = (els.historySearchInput.value || '').trim().toLowerCase();
  const filtered = kw
    ? list.filter(
        (it) =>
          (it.title || '').toLowerCase().includes(kw) ||
          (it.text || '').toLowerCase().includes(kw) ||
          (it.platformLabel || '').toLowerCase().includes(kw)
      )
    : list;

  els.historyFullList.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-hint';
    empty.textContent = kw ? '没有匹配的本地记录' : '本地暂无任何历史记录';
    els.historyFullList.append(empty);
  } else {
    filtered.forEach((item) => {
      els.historyFullList.append(createHistoryCard(item, { allowDelete: true }));
    });
  }
}

function updateInputDetection() {
  const raw = els.linkInput.value;
  const parsed = parseShareInput(raw);

  const pills = els.platformStrip.querySelectorAll('.plat-key');
  pills.forEach((p) => p.classList.remove('active'));

  if (!parsed) {
    els.detectedBar.classList.add('hidden');
    return;
  }

  const activePill = els.platformStrip.querySelector(`[data-platform="${parsed.platform.id}"]`);
  if (activePill) activePill.classList.add('active');

  els.detectedBadge.className = `plat-badge ${parsed.platform.badgeClass}`;
  els.detectedBadge.textContent = parsed.platform.label;
  els.detectedUrl.textContent = parsed.url;
  els.detectedBar.classList.remove('hidden');
}

function setRunningState(isRunning) {
  els.extractBtn.disabled = isRunning;
  els.extractBtnText.textContent = isRunning ? '正在解码中…' : '启动提取';
  els.progressBox.classList.toggle('hidden', !isRunning);

  if (isRunning) {
    els.errorBox.classList.add('hidden');
    const started = Date.now();
    els.progressElapsed.textContent = '0s';
    clearInterval(elapsedTimer);
    elapsedTimer = setInterval(() => {
      const sec = Math.floor((Date.now() - started) / 1000);
      els.progressElapsed.textContent = `${sec}s`;
    }, 500);
  } else {
    clearInterval(elapsedTimer);
  }
}

function showExtractError(message, taskId = '') {
  lastFailedTaskId = taskId;
  els.errorText.textContent = message;
  els.errorRecoveryRow.classList.toggle('hidden', !taskId);
  els.errorBox.classList.remove('hidden');
}

function openResultView(record) {
  currentRecord = record;

  els.resultPlatformBadge.className = `plat-badge ${record.badgeClass || ''}`;
  els.resultPlatformBadge.textContent = record.platformLabel || '视频';
  els.resultTitle.textContent = record.title || '（无标题）';

  const metaParts = [
    `时长 ${formatDuration(record.duration)}`,
    `${(record.text || '').length} 字`,
  ];
  if (record.credits !== null && record.credits !== undefined) {
    metaParts.push(`消耗 ${record.credits} 次`);
  }
  if (record.taskId) {
    metaParts.push(`任务号 ${record.taskId}`);
  }
  els.resultMeta.textContent = metaParts.join(' · ');

  els.plainContentPane.textContent =
    record.text || '（未识别到口播语音内容，请确认是否为纯图文或无声视频）';

  els.timelineContentPane.innerHTML = '';
  const sentences = Array.isArray(record.sentences) ? record.sentences : [];
  if (sentences.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-hint';
    empty.textContent = '该条记录暂无分句时间轴数据。';
    els.timelineContentPane.append(empty);
  } else {
    sentences.forEach((seg) => {
      const row = document.createElement('div');
      row.className = 'timeline-row';

      const ts = document.createElement('span');
      ts.className = 'timeline-ts mono';
      ts.textContent = `${seg.begin_time || ''} - ${seg.end_time || ''}`;

      const txt = document.createElement('span');
      txt.textContent = (seg.text || '').trim();

      row.append(ts, txt);
      els.timelineContentPane.append(row);
    });
  }

  // 默认展示纯文本视图
  els.tabPlainBtn.classList.add('active');
  els.tabTimelineBtn.classList.remove('active');
  els.plainContentPane.classList.remove('hidden');
  els.timelineContentPane.classList.add('hidden');

  switchView('result');
}

async function handleExtract() {
  const settings = getSettings();
  if (!settings.token) {
    showToast('请先在设置中填写 ALAPI Token');
    openSettingsModal();
    return;
  }

  const rawInput = els.linkInput.value.trim();
  if (!rawInput) {
    showToast('请先粘贴视频链接或分享口令');
    els.linkInput.focus();
    return;
  }

  activeAbortController = new AbortController();
  lastFailedTaskId = '';
  setRunningState(true);
  els.progressStatus.textContent = '正在提交解析任务…';
  els.progressMeta.textContent = '';

  let latestTaskId = '';

  try {
    const record = await extractVideoCopy({
      token: settings.token,
      rawInput,
      apiBase: settings.apiBase,
      xhsResolverUrl: settings.xhsResolverUrl,
      timeoutSec: settings.timeoutSec,
      signal: activeAbortController.signal,
      onProgress: (info) => {
        if (info.taskId) latestTaskId = info.taskId;
        els.progressStatus.textContent = info.message;
        const metaBits = [];
        if (info.title) metaBits.push(info.title);
        if (info.duration) metaBits.push(formatDuration(info.duration));
        els.progressMeta.textContent = metaBits.join(' · ');
      },
    });

    addHistoryItem(record);
    renderHistory();
    setRunningState(false);
    openResultView(record);
    showToast('解码完成，已自动保存到本地历史');
  } catch (err) {
    setRunningState(false);
    const matchTid = (err.message || '').match(/task_[a-zA-Z0-9]+/);
    showExtractError(
      err.message || '提取失败，请稍后重试',
      err?.terminal ? '' : (matchTid ? matchTid[0] : latestTaskId)
    );
  } finally {
    activeAbortController = null;
  }
}

async function handleFreeQueryTask(taskId) {
  const settings = getSettings();
  if (!settings.token) {
    openSettingsModal();
    return;
  }
  setRunningState(true);
  els.progressStatus.textContent = '正在免费查询云端任务结果…';
  els.progressMeta.textContent = taskId;

  try {
    const res = await queryExtractTask({
      token: settings.token,
      taskId,
      apiBase: settings.apiBase,
    });
    if (!res?.success || res?.code !== 200 || !res?.data) {
      throw new Error(formatApiError('任务查询', res));
    }
    const st = res.data.status;
    if (st === 'failed' || st === 'error') {
      const detail = res.data.error || res.message || '云端处理失败';
      setRunningState(false);
      showExtractError(`云端转写失败：${detail}`, '');
      return;
    }
    if (st !== 'success') {
      throw new Error(`任务仍在处理中（当前状态：${st}），请过几秒再点一次。`);
    }
    const platform = detectPlatform(res.data.video_url || '');
    const record = normalizeRecord({
      platform,
      sourceUrl: res.data.video_url || '',
      taskId,
      credits: null,
      data: res.data,
    });
    addHistoryItem(record);
    renderHistory();
    setRunningState(false);
    openResultView(record);
    showToast('查询成功');
  } catch (err) {
    setRunningState(false);
    showExtractError(err.message, taskId);
  }
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
    showToast(successMsg);
  }
}

function bindEvents() {
  els.brandHomeBtn.addEventListener('click', () => switchView('home'));
  els.backToHomeBtn.addEventListener('click', () => switchView('home'));
  els.historyBackBtn.addEventListener('click', () => switchView('home'));

  els.navHistoryBtn.addEventListener('click', () => {
    renderHistory();
    switchView('history');
  });
  els.viewAllHistoryBtn.addEventListener('click', () => {
    renderHistory();
    switchView('history');
  });

  els.navSettingsBtn.addEventListener('click', openSettingsModal);
  els.bannerOpenSettingsBtn.addEventListener('click', openSettingsModal);
  els.closeSettingsBtn.addEventListener('click', closeSettingsModal);
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target === els.settingsModal) closeSettingsModal();
  });

  els.toggleTokenVisBtn.addEventListener('click', () => {
    const isHidden = els.tokenInput.type === 'password';
    els.tokenInput.type = isHidden ? 'text' : 'password';
    els.toggleTokenVisBtn.textContent = isHidden ? '隐藏' : '显示';
  });

  els.saveSettingsBtn.addEventListener('click', () => {
    const token = els.tokenInput.value.trim();
    const xhsResolverUrl = els.xhsResolverInput.value.trim();
    const apiBase = els.apiBaseInput.value.trim();
    const timeoutSec = Number(els.timeoutInput.value);
    saveSettings({ token, xhsResolverUrl, apiBase, timeoutSec });
    syncSettingsUI();
    closeSettingsModal();
    showToast(token ? '设置已保存到本机浏览器' : '已保存（当前 Token 为空）');
  });

  els.clearTokenBtn.addEventListener('click', () => {
    clearToken();
    syncSettingsUI();
    showToast('已清除本机保存的 Token');
  });

  els.linkInput.addEventListener('input', updateInputDetection);

  els.pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        showToast('剪贴板是空的');
        return;
      }
      els.linkInput.value = text;
      updateInputDetection();
      showToast('已粘贴');
    } catch {
      showToast('浏览器未授权限，请长按输入框直接粘贴');
      els.linkInput.focus();
    }
  });

  els.clearInputBtn.addEventListener('click', () => {
    els.linkInput.value = '';
    els.errorBox.classList.add('hidden');
    updateInputDetection();
    els.linkInput.focus();
  });

  els.extractBtn.addEventListener('click', handleExtract);

  els.cancelExtractBtn.addEventListener('click', () => {
    activeAbortController?.abort();
  });

  els.retryQueryBtn.addEventListener('click', () => {
    if (lastFailedTaskId) handleFreeQueryTask(lastFailedTaskId);
  });

  els.copyFullTextBtn.addEventListener('click', () => {
    if (!currentRecord) return;
    copyText(currentRecord.text || '', '完整口播文案已复制');
  });

  els.tabPlainBtn.addEventListener('click', () => {
    els.tabPlainBtn.classList.add('active');
    els.tabTimelineBtn.classList.remove('active');
    els.plainContentPane.classList.remove('hidden');
    els.timelineContentPane.classList.add('hidden');
  });

  els.tabTimelineBtn.addEventListener('click', () => {
    els.tabTimelineBtn.classList.add('active');
    els.tabPlainBtn.classList.remove('active');
    els.timelineContentPane.classList.remove('hidden');
    els.plainContentPane.classList.add('hidden');
  });

  els.exportMdBtn.addEventListener('click', () => {
    if (!currentRecord) return;
    const md = buildMarkdownExport(currentRecord);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = (currentRecord.title || '视频文案').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    a.href = url;
    a.download = `${safeTitle}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出 Markdown 文件');
  });

  els.historySearchInput.addEventListener('input', renderHistory);

  els.clearAllHistoryBtn.addEventListener('click', () => {
    if (!confirm('确定清空当前设备上的全部本地历史记录吗？')) return;
    clearHistory();
    renderHistory();
    showToast('本地历史已清空');
  });
}

function init() {
  syncSettingsUI();
  renderHistory();
  updateInputDetection();
  bindEvents();

  // 支持通过 ?task_id=... 免费恢复查询任务
  const params = new URLSearchParams(window.location.search);
  const tid = params.get('task_id');
  if (tid) {
    handleFreeQueryTask(tid);
  }
}

init();
