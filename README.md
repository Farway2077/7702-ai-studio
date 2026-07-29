# 7702 AI Studio

一个面向多模型工作流的浏览器端 AI 创作工作台，提供对话、无限画布、图片生成和视频生成等能力。项目使用 React、TypeScript、Vite 和 Zustand 构建，支持通过设置面板接入兼容 OpenAI、Gemini、APIMart 或火山引擎协议的模型服务。

## 功能

- 对话工作区：支持流式文本回复和图片内容
- 无限画布：将文本、链接、图片和 AI 生成内容组织在同一空间
- 图片生成与编辑：支持文生图、图生图及异步任务轮询
- 视频生成：管理视频生成任务和结果
- 多中转配置：可配置多个 API 服务、模型和协议
- 本地持久化：对话、画布、主题和服务配置保存在浏览器 `localStorage`
- 开发与生产代理：通过 `/proxy` 转发请求，减少浏览器跨域限制

## 快速开始

要求：Node.js 20 或更高版本。

```bash
npm install
npm run dev
```

打开终端输出的本地地址即可使用。Windows 用户也可以运行 `start.bat`。

生产模式：

```bash
npm run build
npm run server
```

默认服务地址为 `http://localhost:3000`，可通过 `PORT` 环境变量修改端口。

## 配置模型服务

1. 打开应用设置。
2. 新增一个 API 中转配置。
3. 填写服务名称、Base URL、协议类型和 API Key。
4. 拉取或填写模型后，将该配置设为启用或首选。

API Key 仅由用户在浏览器中填写并保存在本地浏览器存储中。本仓库不包含任何真实密钥，也不需要在源码中填写密钥。

如需使用环境变量，可复制 `.env.example` 为 `.env.local`，并只在本地填写值。`.env*` 文件（`.env.example` 除外）已被 Git 忽略。

## 项目结构

```text
src/
  api/          API 适配器和画布接口
  components/   页面与业务组件
  hooks/        对话、画布和视频生成 hooks
  store/        Zustand 状态管理
  types/        TypeScript 类型定义
server.mjs      生产环境静态文件服务器
proxy.mjs       开发和生产环境共享代理逻辑
```

## 安全说明

- 不要提交 `.env`、`.env.local` 或任何包含凭据的文件。
- 不要把 API Key、访问令牌或个人数据写入源码、截图和示例配置。
- 生产环境部署代理时，应在反向代理或网关层限制可访问的上游地址；当前代理面向本地开发场景设计。

## 技术栈

- React 19
- TypeScript
- Vite
- Zustand
- Tailwind CSS

## License

项目当前未指定开源许可证。如需公开分发或允许他人修改、再发布，请根据你的使用场景补充合适的许可证。
