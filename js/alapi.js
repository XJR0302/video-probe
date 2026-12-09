/**
 * ALAPI 视频文案提取纯前端接口模块。
 * 实测 ALAPI 原生返回 Access-Control-Allow-Origin: *，支持浏览器直连。
 */

const URL_REGEX = /https?:\/\/[^\s<>"'（）()【】\[\]，。！？、]+/i;

export const PLATFORM_META = {
  weixin: { id: 'weixin', label: '视频号', badgeClass: 'badge-weixin' },
  xiaohongshu: { id: 'xiaohongshu', label: '小红书', badgeClass: 'badge-xhs' },
  bilibili: { id: 'bilibili', label: 'B站', badgeClass: 'badge-bili' },
  douyin: { id: 'douyin', label: '抖音', badgeClass: 'badge-douyin' },
  kuaishou: { id: 'kuaishou', label: '快手', badgeClass: 'badge-kuaishou' },
  direct: { id: 'direct', label: '视频直链', badgeClass: 'badge-direct' },
};

export function detectPlatform(url) {
  const lower = (url || '').toLowerCase();
  if (lower.includes('weixin.qq.com/sph') || lower.includes('channels.weixin.qq.com') || lower.includes('finder.video.qq.com')) {
    return PLATFORM_META.weixin;
  }
  if (
    lower.includes('xiaohongshu.com') ||
    lower.includes('xhslink.com') ||
    lower.includes('xhslink.cn') ||
    lower.includes('rednotecdn.com') ||
    lower.includes('xhscdn.com')
  ) {
    return PLATFORM_META.xiaohongshu;
  }
  if (lower.includes('bilibili.com') || lower.includes('b23.tv') || lower.includes('bilivideo.com')) {
    return PLATFORM_META.bilibili;
  }
  if (lower.includes('douyin.com') || lower.includes('iesdouyin.com') || lower.includes('365yg.com')) {
    return PLATFORM_META.douyin;
  }
  if (lower.includes('kuaishou.com')) {
    return PLATFORM_META.kuaishou;
  }
  return PLATFORM_META.direct;
}

/**
 * 从任意混合中文口令中提取并规范化首条链接。
 * - 自动剥离尾部标点
 * - 抖音搜索/弹窗链接自动转标准 /video/<modal_id>
 * - 保留小红书 xsec_token、视频号 sph 等关键参数
 */
export function parseShareInput(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const match = rawText.match(URL_REGEX);
  if (!match) return null;

  let cleaned = match[0].replace(/[.,;:!?，。；：！？]+$/, '');
  try {
    const parsed = new URL(cleaned);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('douyin.com')) {
      const modalId = parsed.searchParams.get('modal_id');
      if (modalId && /^\d+$/.test(modalId)) {
        cleaned = `https://www.douyin.com/video/${modalId}`;
      }
    }
  } catch {
    return null;
  }

  return {
    url: cleaned,
    platform: detectPlatform(cleaned),
  };
}

export function formatDuration(seconds) {
  const num = Number(seconds);
  if (!Number.isFinite(num) || num <= 0) return '--:--';
  const total = Math.round(num);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatApiError(platformLabel, res) {
  const code = res?.code;
  const msg = res?.message || res?.msg || '未知错误';
  if (code === 10004) {
    return `接口未申请（code=10004）：请去 alapi.cn 控制台「短视频文案提取」页面点击申请试用/开通。`;
  }
  if (code === 10005 || code === 10006 || code === 402 || code === 403) {
    return `Token 无效或额度不足（code=${code}）：请在右上角「设置」核对 Token，或去 alapi.cn 充值。`;
  }
  if (platformLabel === '视频号') {
    return `${msg}（code=${code ?? '未知'}）。视频号如遇临时风控波动，可直接把视频转发给微信「腾讯元宝」免费提取文案。`;
  }
  return `${msg}${code !== undefined ? `（code=${code}）` : ''}`;
}

async function postJson(endpoint, payload, timeoutMs = 25000, externalSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await resp.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`HTTP ${resp.status}：服务端返回非 JSON 响应`);
    }
    if (!resp.ok && (!json || json.code === undefined)) {
      throw new Error(`HTTP ${resp.status}：${text.slice(0, 120)}`);
    }
    return json;
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (externalSignal?.aborted) throw new Error('已取消本次解析。');
      throw new Error('请求超时，请检查网络连接');
    }
    const rawMsg = String(err?.message || '');
    if (/failed to fetch|load failed|networkerror/i.test(rawMsg)) {
      throw new Error(
        '无法连接到 ALAPI 云端接口（可能是 ALAPI 服务器临时维护/重启，或当前网络受代理影响），请稍等一两分钟再试；如果是视频号急用，可先转发给微信里的「腾讯元宝」应急。'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

export async function submitExtractTask({ token, url, apiBase = 'https://v3.alapi.cn' }) {
  return postJson(`${apiBase}/api/videoasr/submit`, { token, url });
}

export async function queryExtractTask({ token, taskId, apiBase = 'https://v3.alapi.cn' }) {
  return postJson(`${apiBase}/api/videoasr/query`, { token, task_id: taskId });
}

/** 无水印聚合解析接口：一步拿到视频直链（无需轮询）。 */
export async function parseNoWatermark({ token, rawInput, apiBase = 'https://v3.alapi.cn', signal }) {
  const parsed = parseShareInput(rawInput);
  if (!parsed) {
    throw new Error('未能识别出有效的视频链接，请确认包含 http:// 或 https://。');
  }
  const res = await postJson(`${apiBase}/api/video/url`, { token, url: parsed.url }, 30000, signal);
  if (res?.code !== 200 || !res?.data) {
    const code = res?.code;
    const msg = res?.message || res?.msg || '未知错误';
    if (code === 10004) {
      throw new Error('接口未开通（code=10004）：请去 alapi.cn 控制台确认「短视频聚合解析」已开通。');
    }
    if (code === 10005 || code === 10006 || code === 402 || code === 403) {
      throw new Error(`Token 无效或额度不足（code=${code}）：请在右上角「设置」核对 Token，或去 alapi.cn 充值。`);
    }
    throw new Error(`${msg}${code !== undefined ? `（code=${code}）` : ''}`);
  }
  return normalizeVideoRecord({ platform: parsed.platform, sourceUrl: parsed.url, data: res.data });
}

export function normalizeVideoRecord({ platform, sourceUrl, data }) {
  const pics = Array.isArray(data.pics) ? data.pics.slice() : [];
  if (Array.isArray(data.livephoto)) {
    for (const lp of data.livephoto) {
      const u = typeof lp === 'string' ? lp : lp?.image || lp?.url;
      if (u) pics.push(u);
    }
  }
  const videoUrl = data.video_url || '';
  return {
    id: `video_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'video',
    platformId: platform.id,
    platformLabel: platform.label,
    badgeClass: platform.badgeClass,
    sourceUrl: sourceUrl || videoUrl,
    title: (data.title || '（无标题）').trim(),
    cover: data.cover_url || data.cover || '',
    videoUrl,
    pics,
    audio: data.audio || '',
    duration: Number(data.duration) || 0,
    createdAt: Date.now(),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function resolveXiaohongshuSd(url, resolverUrl) {
  if (!resolverUrl || !url) return null;
  const lower = url.toLowerCase();
  if (lower.endsWith('.mp4') || lower.includes('xhscdn.com/stream/')) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const endpoint = `${resolverUrl}?url=${encodeURIComponent(url)}`;
    const resp = await fetch(endpoint, { method: 'GET', signal: controller.signal });
    if (!resp.ok) return null;
    const json = await resp.json();
    if (json?.ok && json?.sdUrl) {
      return { sdUrl: json.sdUrl, title: (json.title || '').trim() };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 完整执行提取流程：解析链接 -> 提交任务 -> 轮询直至完成（带瞬时网络容错重试）。
 */
export async function extractVideoCopy({
  token,
  rawInput,
  apiBase = 'https://v3.alapi.cn',
  xhsResolverUrl = '',
  timeoutSec = 180,
  onProgress,
  signal,
}) {
  const parsed = parseShareInput(rawInput);
  if (!parsed) {
    throw new Error('未能识别出有效的视频链接，请确认包含 http:// 或 https://。');
  }

  let submitUrl = parsed.url;
  let resolvedTitle = '';
  if (parsed.platform.id === 'xiaohongshu' && xhsResolverUrl) {
    onProgress?.({
      stage: 'resolving',
      message: '正在读取小红书标清视频地址…',
      platform: parsed.platform,
      url: parsed.url,
    });
    const resolved = await resolveXiaohongshuSd(parsed.url, xhsResolverUrl);
    if (resolved?.sdUrl) {
      submitUrl = resolved.sdUrl;
      resolvedTitle = resolved.title || '';
    }
  }

  onProgress?.({
    stage: 'submitting',
    message: `正在向云端提交 ${parsed.platform.label} 解析任务…`,
    platform: parsed.platform,
    url: parsed.url,
  });

  const submitRes = await submitExtractTask({ token, url: submitUrl, apiBase });
  if (!submitRes?.success || submitRes?.code !== 200 || !submitRes?.data) {
    throw new Error(formatApiError(parsed.platform.label, submitRes));
  }

  const submitData = submitRes.data;
  if (resolvedTitle && !(submitData.title || '').trim()) {
    submitData.title = resolvedTitle;
  }
  const taskId = submitData.task_id;
  const credits = submitData.credits ?? null;

  if (submitData.status === 'success') {
    return normalizeRecord({
      platform: parsed.platform,
      sourceUrl: parsed.url,
      taskId,
      credits,
      data: submitData,
    });
  }

  if (!taskId) {
    throw new Error('云端未返回任务编号（task_id），请稍后重试。');
  }

  onProgress?.({
    stage: 'processing',
    message: '云端正在提取音频并转写文字…',
    platform: parsed.platform,
    url: parsed.url,
    taskId,
    title: submitData.title || '',
    duration: submitData.duration || 0,
  });

  const deadline = Date.now() + timeoutSec * 1000;
  let consecutiveErrors = 0;

  while (Date.now() < deadline) {
    if (signal?.aborted) {
      throw new Error('已取消本次提取。');
    }

    await sleep(2800);

    if (signal?.aborted) {
      throw new Error('已取消本次提取。');
    }

    let queryRes;
    try {
      queryRes = await queryExtractTask({ token, taskId, apiBase });
      consecutiveErrors = 0;
    } catch (err) {
      consecutiveErrors += 1;
      if (consecutiveErrors >= 5) {
        throw new Error(
          `网络连续异常（${err.message}）。可稍后凭任务号 ${taskId} 免费恢复查询。`
        );
      }
      onProgress?.({
        stage: 'retrying',
        message: `网络波动，正在自动重试查询（${consecutiveErrors}/5）…`,
        platform: parsed.platform,
        url: parsed.url,
        taskId,
        title: submitData.title || '',
        duration: submitData.duration || 0,
      });
      continue;
    }

    if (!queryRes?.success || queryRes?.code !== 200 || !queryRes?.data) {
      throw new Error(formatApiError(parsed.platform.label, queryRes));
    }

    const data = queryRes.data;
    if (resolvedTitle && !(data.title || '').trim()) {
      data.title = resolvedTitle;
    }
    if (data.status === 'success') {
      return normalizeRecord({
        platform: parsed.platform,
        sourceUrl: parsed.url,
        taskId,
        credits,
        data,
      });
    }

    if (data.status === 'failed' || data.status === 'error') {
      const detail = data.error || queryRes.message || '未知错误';
      const extra =
        detail.includes('250 MB') && !xhsResolverUrl
          ? '（该视频原始母带过大；可在电脑端用 zds-extract 自动转标清提取，或在右上角设置中填写小红书标清解析接口）'
          : '';
      const terminalErr = new Error(`云端转写失败：${detail}${extra}`);
      terminalErr.terminal = true;
      throw terminalErr;
    }

    onProgress?.({
      stage: 'processing',
      message: '云端正在提取音频并转写文字…',
      platform: parsed.platform,
      url: parsed.url,
      taskId,
      title: data.title || submitData.title || '',
      duration: data.duration || submitData.duration || 0,
    });
  }

  throw new Error(`等待超过 ${timeoutSec} 秒，任务仍在云端处理。可稍后凭任务号 ${taskId} 免费恢复查询。`);
}

export function normalizeRecord({ platform, sourceUrl, taskId, credits, data }) {
  const text = (data.text || '').trim();
  const sentences = Array.isArray(data.sentences) ? data.sentences : [];
  return {
    id: taskId || `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    taskId: taskId || '',
    platformId: platform.id,
    platformLabel: platform.label,
    badgeClass: platform.badgeClass,
    sourceUrl: sourceUrl || data.video_url || '',
    title: (data.title || '（无标题）').trim(),
    cover: data.cover || '',
    duration: Number(data.duration) || 0,
    credits,
    text,
    sentences,
    createdAt: Date.now(),
  };
}

export function buildMarkdownExport(record) {
  const lines = [
    `# ${record.title || '视频口播文案'}`,
    '',
    `- **平台**：${record.platformLabel}`,
    `- **时长**：${formatDuration(record.duration)}`,
    `- **字数**：${(record.text || '').length} 字`,
  ];
  if (record.sourceUrl) {
    lines.push(`- **原链接**：${record.sourceUrl}`);
  }
  if (record.taskId) {
    lines.push(`- **任务号**：\`${record.taskId}\``);
  }
  lines.push('', '## 口播文案', '', record.text || '（无语音内容）');

  if (Array.isArray(record.sentences) && record.sentences.length > 0) {
    lines.push('', '## 时间轴逐句稿', '');
    for (const seg of record.sentences) {
      lines.push(`- \`[${seg.begin_time || ''} - ${seg.end_time || ''}]\` ${(seg.text || '').trim()}`);
    }
  }
  return lines.join('\n') + '\n';
}
