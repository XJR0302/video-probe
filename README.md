# 张导 · 视频探针（Video Probe）

一个**纯前端零后端、手机与电脑都能直接用**的亮色精密工业风视频口播文案提取工具（PWA）。  
不用下载视频、不占设备空间、无需自备服务器；所有 API Token（BYOK）与历史记录均仅保存在用户当前设备本地浏览器中。

[![License: MIT](https://img.shields.io/badge/License-MIT-ff4d00.svg)](./LICENSE)
[![Zero Backend](https://img.shields.io/badge/Architecture-Pure%20Frontend%20%C2%B7%20Zero%20Backend-18181b.svg)](#核心亮点)
[![PWA Ready](https://img.shields.io/badge/Mobile-PWA%20Ready-059669.svg)](#手机桌面版安装)
[![BYOK](https://img.shields.io/badge/Privacy-BYOK%20Local%20Storage-0284c7.svg)](#获取-alapi-token)

🔗 **在线体验 / 演示地址**：https://zongyejohnson.github.io/video-probe/

![张导 · 视频探针 界面预览](./assets/preview.jpg)

---

## 核心亮点

- **全主流平台支持**：支持 **视频号**（`weixin.qq.com/sph/...`）、**小红书**、**B站**、**抖音**（含搜索弹窗链接自动转标准链接）、**快手**及音视频直链。
- **纯前端零后端**：浏览器直接调用支持跨域的云端提取接口，**无需电脑开机、无需数据库、无需内网穿透**。
- **BYOK 隐私隔离**：代码里不含任何作者密钥。每位使用者在右上角「设置」填入自己的 ALAPI Token，随时可改可清，历史记录 100% 留在本机。
- **亮色精密工业硬件风（PWA）**：支持 iPhone / Android「添加到主屏幕」，自带 180×180 满铺探针图标，像原生 App 一样全屏打开。
- **结果页开箱即用**：自动跳转结果页，支持一键复制全文、纯文本 / 时间轴切换、本地历史搜索与一键导出 Markdown（`.md`）。

---

## 🤖 用 AI Agent 一键给自己装一套（推荐）

如果你正在使用 **Claude Code / Codex / Cursor / Antigravity** 等 AI 编程助手，**不用自己懂代码**，直接复制下面这段话发给你的 AI，它就会自动帮你拉取并装好属于你自己的版本：

```text
请帮我拉取开源项目 https://github.com/zongyejohnson/video-probe ，先在本机启动预览让我体验，或者帮我 Fork 到我自己的 GitHub 账号并开启 GitHub Pages 生成我自己的永久手机网址；最后一步步引导我去 alapi.cn 免费申请「短视频文案提取」接口并填入我自己的 Token。
```

---

## ⚡ 免代码 1 分钟部署你自己的永久手机版（Fork + GitHub Pages）

1. 点击本仓库右上角 **Fork**，复制一份到你自己的 GitHub 账号下。
2. 打开你自己仓库的 `Settings -> Pages`，在 `Build and deployment -> Branch` 选择 `main` 分支 `/ (root)` 点 **Save**。
3. 等待约 1 分钟，访问 `https://<你的用户名>.github.io/video-probe/`，即可永久使用。

### 手机桌面版安装

- **iPhone（Safari）**：打开你的网址 → 点底部「分享」→ **「添加到主屏幕」**，即可生成桌面独立 App 图标。
- **Android（Chrome / Edge）**：打开网址 → 右上角菜单 → **「添加到主屏幕 / 安装应用」**。

---

## 获取 ALAPI Token

1. 访问 [alapi.cn](https://www.alapi.cn) 注册并登录。
2. 在控制台搜索 **「短视频文案提取」** 并点击申请（新用户送免费体验次数，后续约 0.01 元/次）。
3. 在「Token 管理」复制你的 Token，打开本网页右上角 **「设置」** 粘入保存即可开始提取。

---

## 💻 本地开发运行与腾讯云部署

### 本地预览

```bash
git clone https://github.com/zongyejohnson/video-probe.git
cd video-probe
python3 -m http.server 8088
```

浏览器访问 `http://localhost:8088`。

### 腾讯云 EdgeOne Pages 部署

```bash
npm install -g edgeone
edgeone login
edgeone makers deploy . -n video-probe -e production --skip-ai-gateway-sync
```

> 提示：如需国内微信内长期秒开且无临时链接限制，建议在 EdgeOne 控制台绑定已完成 ICP 备案的自定义域名。

---

## 路线图

- [ ] 在「设置」中支持可选大模型 Key，一键扩展为 AI 摘要、金句提炼与爆款仿写智能体
- [ ] 支持一次粘贴多条链接批量排队提取

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源 © 2026 张导 ([zongyejohnson](https://github.com/zongyejohnson))。
