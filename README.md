# 张导 · 视频探针 (Video Probe)

丢一条视频链接，十秒直出完整口播文案（不用下载视频、不占空间，支持电脑智能体 + 手机桌面独立图标）。

![张导 · 视频探针 界面预览](./assets/preview.jpg)

## 简短介绍

- **全平台支持**：支持 **视频号**、**小红书**、**B站**、**抖音**、**快手** 分享链接或混合口令，自动出带标点正文与时间轴。
- **零下载省空间**：不保存视频文件到本地，电脑和手机都不占硬盘。
- **双端都能用**：既能在电脑 AI 智能体里甩链接直接提，也能部署成自己的永久手机桌面 App（支持离线保存本地历史、导出 Markdown）。
- **隐私与费用独立**：纯前端零后端，每人填自己的免费/低价接口 Token（约 1 分钱/条），只存在自己设备里，互不串账。

## 一键安装引导（复制下面这句发给你的 AI 智能体）

不管你用的是 Claude Code、Codex、Cursor 还是 Antigravity，不用折腾命令行，直接复制下面这句话发给它，它会一步步带你配置到能用：

```text
请运行 npx -y skills add zongyejohnson/video-probe -g -y 安装视频探针技能（若无 npx 则直接拉取该仓库），然后立即读取它的 SKILL.md，按里面的新手引导模式一步步带我配置到能用。
```

---

- 在线演示版（需在右上角设置填入你自己的 ALAPI Token）：https://zongyejohnson.github.io/video-probe/
- 手机端绕过小红书 250MB 原画母带限制：可将 [`serverless/tencent-scf-index.js`](./serverless/tencent-scf-index.js)（腾讯云 SCF 专用入口）或 [`serverless/xhs-sd-resolver.js`](./serverless/xhs-sd-resolver.js)（Cloudflare Worker / Vercel）部署到云函数并开启公网访问，然后在右上角「设置 → 高级选项 → 小红书标清解析地址」填入该接口地址即可（该接口仅读取分享页 HTML 提取标清直链，不接触 ALAPI Token）。
- 开源协议：[MIT](./LICENSE) © 张导 (zongyejohnson)
