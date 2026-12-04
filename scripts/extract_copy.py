#!/usr/bin/env python3
"""
零依赖短视频口播文案提取脚本（基于 ALAPI videoasr 接口）。
支持微信视频号、小红书、B站、抖音、快手分享链接及音视频直链，本机零下载、直接云端出文案。
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SUBMIT_URL = "https://v3.alapi.cn/api/videoasr/submit"
QUERY_URL = "https://v3.alapi.cn/api/videoasr/query"
DEFAULT_ENV_PATH = Path.home() / ".config" / "zds-extract" / ".env"
LEGACY_ENV_PATH = Path.home() / ".config" / "video-copy" / ".env"

URL_PATTERN = re.compile(r"https?://[^\s<>\"'（）()【】\[\]，。！？、]+")


def load_token() -> str:
    """优先从环境变量 ALAPI_TOKEN 读取，其次从 ~/.config/zds-extract/.env（兼容旧路径）读取。"""
    token = os.environ.get("ALAPI_TOKEN", "").strip()
    if token:
        return token

    for env_path in (DEFAULT_ENV_PATH, LEGACY_ENV_PATH):
        if env_path.exists():
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                if key.strip() == "ALAPI_TOKEN":
                    cleaned = val.strip().strip('"').strip("'")
                    if cleaned:
                        return cleaned

    raise RuntimeError(
        f"未找到 ALAPI_TOKEN。请先设置环境变量 ALAPI_TOKEN，或写入 {DEFAULT_ENV_PATH}（格式：ALAPI_TOKEN=你的token）。"
    )


def detect_platform(url: str) -> str:
    """根据域名与路径识别平台名称。"""
    lower = url.lower()
    if "xiaohongshu.com" in lower or "xhslink.com" in lower or "xhslink.cn" in lower or "xhscdn.com" in lower:
        return "小红书"
    if "bilibili.com" in lower or "b23.tv" in lower:
        return "B站"
    if "douyin.com" in lower or "iesdouyin.com" in lower:
        return "抖音"
    if "weixin.qq.com/sph" in lower or "channels.weixin.qq.com" in lower:
        return "微信视频号"
    if "kuaishou.com" in lower:
        return "快手"
    return "视频链接"


def normalize_url(url: str) -> str:
    """清洗并规范化平台链接，保持小红书/B站/视频号参数完整。"""
    cleaned = url.rstrip(".,;:!?，。；：！？")
    parsed = urllib.parse.urlparse(cleaned)
    host = parsed.netloc.lower()

    # 抖音搜索页/弹窗链接自动转为标准视频链接
    if "douyin.com" in host:
        qs = urllib.parse.parse_qs(parsed.query)
        modal_ids = qs.get("modal_id")
        if modal_ids and modal_ids[0].isdigit():
            return f"https://www.douyin.com/video/{modal_ids[0]}"

    return cleaned


def extract_urls(inputs: List[str]) -> List[Tuple[str, str]]:
    """从任意混合口令文本中提取并去重规范化链接。"""
    seen = set()
    results: List[Tuple[str, str]] = []
    for item in inputs:
        matches = URL_PATTERN.findall(item)
        for raw in matches:
            norm = normalize_url(raw)
            if norm not in seen:
                seen.add(norm)
                results.append((detect_platform(norm), norm))
    return results


XHS_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
)


def _unescape_xhs_url(raw: str) -> str:
    return raw.replace("\\u002F", "/").replace("\\/", "/").strip()


def resolve_xiaohongshu_sd(url: str) -> Tuple[str, str]:
    """抓取小红书分享页源码，提取无签名标清 MP4 直链与标题，失败则静默回退原链接。"""
    lower = url.lower()
    if lower.endswith(".mp4") or "xhscdn.com/stream/" in lower:
        return url, ""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": XHS_UA}, method="GET")
        with urllib.request.urlopen(req, timeout=12) as resp:
            html = resp.read().decode("utf-8", errors="replace")
    except Exception:
        return url, ""

    title = ""
    title_match = re.search(r"<title[^>]*>(.*?)</title>", html, re.S | re.I)
    if title_match:
        title = re.sub(r"\s*-\s*小红书\s*$", "", title_match.group(1)).strip()

    state_match = re.search(r"window\.__INITIAL_STATE__\s*=\s*(\{.*?\})\s*</script>", html, re.S)
    sd_raw = ""
    if state_match:
        raw_json = re.sub(r":\s*undefined\b", ": null", state_match.group(1))
        try:
            state = json.loads(raw_json)
            note_data = (state.get("noteData") or {}).get("data", {}).get("noteData") or {}
            if not note_data and isinstance((state.get("note") or {}).get("noteDetailMap"), dict):
                first_note = next(iter(state["note"]["noteDetailMap"].values()), {})
                note_data = first_note.get("note") or {}
            if isinstance(note_data.get("title"), str) and note_data["title"].strip():
                title = note_data["title"].strip()
            stream = ((note_data.get("video") or {}).get("media") or {}).get("stream") or {}
            for codec in ("h264", "h265"):
                arr = stream.get(codec)
                if isinstance(arr, list) and arr and isinstance(arr[0], dict):
                    candidate = arr[0].get("masterUrl") or ""
                    if candidate:
                        sd_raw = candidate
                        break
        except Exception:
            pass

    if not sd_raw:
        m = re.search(r"https?:\\?/\\?/sns-video-[a-z0-9-]+\.xhscdn\.com/stream/[^\"'\\\s<>]+", html)
        if m:
            sd_raw = m.group(0)

    if not sd_raw:
        return url, title

    cleaned = _unescape_xhs_url(sd_raw)
    parsed = urllib.parse.urlparse(cleaned)
    if "/stream/" not in parsed.path:
        return url, title
    return f"https://sns-video-bd.xhscdn.com{parsed.path}", title


def post_json(endpoint: str, payload: Dict[str, Any], timeout: int = 30) -> Dict[str, Any]:
    """发送 JSON POST 请求并解析返回。"""
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "User-Agent": "zds-extract/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return json.loads(body)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        try:
            err_json = json.loads(body)
            return err_json
        except Exception:
            raise RuntimeError(f"HTTP {e.code}: {body[:300]}") from e
    except urllib.error.URLError as e:
        raise RuntimeError(f"网络请求失败: {e.reason}") from e


def format_duration(seconds: Any) -> str:
    """将秒数格式化为 MM:SS 或 HH:MM:SS。"""
    try:
        total = int(round(float(seconds)))
    except (TypeError, ValueError):
        return str(seconds or "未知")
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def explain_api_error(platform: str, res: Dict[str, Any]) -> str:
    """把 ALAPI 错误码翻译成可执行的中文提示。"""
    code = res.get("code")
    msg = res.get("message") or res.get("msg") or "未知错误"
    hints = []
    if code == 10004:
        hints.append("请登录 https://www.alapi.cn 在「短视频文案提取」页面点击申请接口。")
    elif code in (10005, 10006, 402, 403):
        hints.append("请检查 ALAPI 账户剩余次数或 Token 是否有效。")
    if platform == "微信视频号":
        hints.append("微信视频号如遇临时风控波动，可直接把视频转发给微信「腾讯元宝」免费提取文案作为兜底。")
    hint_text = " ".join(hints)
    return f"code={code}, message={msg}" + (f"（建议：{hint_text}）" if hint_text else "")


def render_markdown(items: List[Dict[str, Any]], include_timestamps: bool = False) -> str:
    """将提取结果渲染为干净的 Markdown 文本。"""
    blocks: List[str] = []
    for idx, item in enumerate(items, 1):
        platform = item.get("platform") or "视频"
        if item.get("error"):
            blocks.append(
                f"### {idx}. [{platform}] 提取失败\n"
                f"- 链接：{item.get('url', '-')}\n"
                f"- 原因：{item['error']}"
            )
            continue

        data = item.get("data") or {}
        title = data.get("title") or "（无标题）"
        duration = format_duration(data.get("duration"))
        credits = item.get("credits")
        text = (data.get("text") or "").strip()

        meta_parts = [f"时长：{duration}"]
        if credits is not None:
            meta_parts.append(f"消耗额度：{credits} 次")
        if item.get("task_id"):
            meta_parts.append(f"任务号：`{item['task_id']}`")

        lines = [
            f"### {idx}. [{platform}] {title}",
            f"- {' ｜ '.join(meta_parts)}",
            "",
            text if text else "（未识别到口播语音内容，请确认是否为纯图文或无声视频）",
        ]

        if include_timestamps and isinstance(data.get("sentences"), list) and data["sentences"]:
            lines.extend(["", "<details><summary>时间轴逐句稿</summary>", ""])
            for seg in data["sentences"]:
                b = seg.get("begin_time", "")
                e = seg.get("end_time", "")
                t = (seg.get("text") or "").strip()
                lines.append(f"- `[{b} - {e}]` {t}")
            lines.extend(["", "</details>"])

        blocks.append("\n".join(lines))

    return "\n\n---\n\n".join(blocks)


def submit_and_poll(
    token: str,
    targets: List[Tuple[str, str]],
    poll_interval: float = 3.0,
    timeout: int = 180,
) -> List[Dict[str, Any]]:
    """提交链接并轮询直到完成。"""
    results: List[Dict[str, Any]] = []
    pending: Dict[int, Dict[str, Any]] = {}

    for idx, (platform, url) in enumerate(targets):
        submit_url = url
        resolved_title = ""
        if platform == "小红书":
            submit_url, resolved_title = resolve_xiaohongshu_sd(url)

        res = post_json(SUBMIT_URL, {"token": token, "url": submit_url})
        if not res.get("success") or res.get("code") != 200 or not isinstance(res.get("data"), dict):
            results.append(
                {
                    "platform": platform,
                    "url": url,
                    "error": explain_api_error(platform, res),
                    "raw": res,
                }
            )
            continue

        data = res["data"]
        if resolved_title and not (data.get("title") or "").strip():
            data["title"] = resolved_title
        tid = data.get("task_id")
        credits = data.get("credits")
        entry = {
            "platform": platform,
            "url": url,
            "task_id": tid,
            "credits": credits,
            "resolved_title": resolved_title,
            "data": data,
            "error": None,
        }
        results.append(entry)
        if data.get("status") != "success" and tid:
            pending[idx] = entry

    deadline = time.time() + timeout
    while pending and time.time() < deadline:
        time.sleep(poll_interval)
        finished_indices: List[int] = []
        for idx, entry in pending.items():
            res = post_json(QUERY_URL, {"token": token, "task_id": entry["task_id"]})
            if not res.get("success") or res.get("code") != 200 or not isinstance(res.get("data"), dict):
                entry["error"] = explain_api_error(entry["platform"], res)
                entry["raw"] = res
                finished_indices.append(idx)
                continue

            data = res["data"]
            if entry.get("resolved_title") and not (data.get("title") or "").strip():
                data["title"] = entry["resolved_title"]
            entry["data"] = data
            st = data.get("status")
            if st == "success":
                finished_indices.append(idx)
            elif st in ("failed", "error"):
                err_detail = data.get("error") or res.get("message") or "未知错误"
                entry["error"] = f"云端处理失败（status={st}，{err_detail}）"
                finished_indices.append(idx)

        for idx in finished_indices:
            pending.pop(idx, None)

    for entry in pending.values():
        entry["error"] = f"轮询超时（超过 {timeout} 秒），可稍后用 `--query {entry['task_id']}` 免费重试查询。"

    return results


def query_existing(token: str, task_ids: List[str]) -> List[Dict[str, Any]]:
    """免费查询已有 task_id。"""
    results: List[Dict[str, Any]] = []
    for tid in task_ids:
        res = post_json(QUERY_URL, {"token": token, "task_id": tid})
        if not res.get("success") or res.get("code") != 200 or not isinstance(res.get("data"), dict):
            results.append(
                {
                    "platform": "任务查询",
                    "url": tid,
                    "task_id": tid,
                    "error": explain_api_error("任务查询", res),
                    "raw": res,
                }
            )
            continue

        data = res["data"]
        video_url = data.get("video_url") or ""
        platform = detect_platform(video_url) if video_url else "视频"
        if "bilivideo.com" in video_url.lower():
            platform = "B站"
        elif "rednotecdn.com" in video_url.lower() or "xiaohongshu.com" in video_url.lower() or "xhscdn.com" in video_url.lower():
            platform = "小红书"
        elif "douyin" in video_url.lower() or "365yg.com" in video_url.lower():
            platform = "抖音"
        elif "finder.video.qq.com" in video_url.lower():
            platform = "微信视频号"

        st = data.get("status")
        q_err = None
        if st in ("failed", "error"):
            q_err = f"云端处理失败（{data.get('error') or st}）"
        elif st != "success":
            q_err = f"当前状态：{st}"

        results.append(
            {
                "platform": platform,
                "url": video_url,
                "task_id": tid,
                "credits": None,
                "data": data,
                "error": q_err,
            }
        )
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="一键从视频链接/分享口令提取完整口播文案（ALAPI 云端直出）")
    parser.add_argument("inputs", nargs="*", help="视频链接或完整分享口令（可一次传多条）")
    parser.add_argument("--query", nargs="+", metavar="TASK_ID", help="免费查询已提交的 task_id")
    parser.add_argument("--dry-run", action="store_true", help="仅解析并清洗链接，不请求接口、不扣费")
    parser.add_argument("--timestamps", action="store_true", help="附加时间轴逐句稿")
    parser.add_argument("--json", action="store_true", help="输出原始 JSON")
    parser.add_argument("--save", metavar="PATH", help="将结果额外保存为指定文件")
    parser.add_argument("--timeout", type=int, default=180, help="轮询超时秒数（默认 180）")
    args = parser.parse_args()

    if not args.inputs and not args.query:
        parser.print_help()
        return 1

    if args.dry_run:
        targets = extract_urls(args.inputs)
        if not targets:
            print("未从输入中识别到有效链接。", file=sys.stderr)
            return 1
        for platform, url in targets:
            print(f"[{platform}] {url}")
        return 0

    try:
        token = load_token()
    except RuntimeError as e:
        print(str(e), file=sys.stderr)
        return 1

    if args.query:
        items = query_existing(token, args.query)
    else:
        targets = extract_urls(args.inputs)
        if not targets:
            print("未从输入中识别到有效链接（请确认包含 http:// 或 https://）。", file=sys.stderr)
            return 1
        items = submit_and_poll(token, targets, timeout=args.timeout)

    if args.json:
        output = json.dumps(items, ensure_ascii=False, indent=2)
    else:
        output = render_markdown(items, include_timestamps=args.timestamps)

    print(output)

    if args.save:
        save_path = Path(args.save).expanduser()
        save_path.parent.mkdir(parents=True, exist_ok=True)
        save_path.write_text(output + "\n", encoding="utf-8")
        print(f"\n已保存到：{save_path}", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
