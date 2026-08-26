# 7702 AI Studio

一个面向多模型工作流的浏览器端 AI 创作工作台，提供对话、无限画布、图片生成和视频生成等能力。项目使用 React、TypeScript、Vite 和 Zustand 构建，支持通过设置面板接入兼容 OpenAI、Gemini、APIMart 或火山引擎协议的模型服务。

## 功能

- 对话工作区：支持流式文本回复和图片内容
- 无限画布：将文本、链接、图片和 AI 生成内容组织在同一空间
- 图片生成与编辑：按模型提供兼容的比例、分辨率、画质、风格和数量，支持取消、预览与下载
- 视频生成：校验文生视频、图生视频、多图和关键帧输入，支持任务恢复与停止本地追踪
- 多中转配置：可配置多个 API 服务、模型和协议
- 本地持久化：对话、画布、主题和服务配置保存在浏览器 `localStorage`
- 开发与生产代理：通过 `/proxy` 转发请求，减少浏览器跨域限制

## 快速开始

要求：Node.js 20.19+ 或 Node.js 22.12+。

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

默认服务仅监听本机，地址为 `http://127.0.0.1:3000`。复制 `.env.example` 为 `.env.local` 后，可以覆盖以下服务参数；Vite 开发服务器和生产服务器都会读取该文件：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址；容器或局域网部署可显式改为 `0.0.0.0` |
| `PORT` | `3000` | 监听端口 |
| `PROXY_ALLOWED_HOSTS` | 空 | 允许代理访问的精确主机或 `主机:端口`，多个值用逗号分隔 |
| `PROXY_MAX_BODY_MB` | `32` | 单个代理请求体上限（MB） |
| `PROXY_TIMEOUT_MS` | `600000` | 单个上游请求超时（毫秒） |

例如：`PROXY_ALLOWED_HOSTS=api.openai.com,localhost:11434`。当 `HOST` 不是本机回环地址时，强烈建议同时配置该白名单，并在外层网关增加访问控制。

## 配置模型服务

1. 打开应用设置。
2. 新增一个 API 中转配置。
3. 填写服务名称、Base URL、协议类型和 API Key。
4. 拉取或填写模型后，将该配置设为启用或首选。

API Key 仅由用户在浏览器中填写并保存在本地浏览器存储中。本仓库不包含任何真实密钥，也不需要在源码中填写密钥。

## 质量检查

```bash
npm test       # Node + Vitest：服务端、模型能力、请求映射和参数校验
npm run lint   # TypeScript、React 和 Node 代码检查
npm run build  # 类型检查与生产构建
npm run check  # 依次运行以上全部检查
npm audit      # 依赖安全审计
```

## 项目结构

```text
src/
  api/          API 适配器和画布接口
  components/   页面与业务组件
  config/       模型能力、分辨率预设和参数校验
  hooks/        对话、画布和视频生成 hooks
  store/        Zustand 状态管理
  types/        TypeScript 类型定义
server.mjs      生产环境静态文件服务器
proxy.mjs       开发和生产环境共享代理逻辑
test/           代理与生产服务器自动化测试
```

## 技术栈

- React 19
- TypeScript
- Vite
- Zustand
- Tailwind CSS

## License

项目当前未指定开源许可证。如需公开分发或允许他人修改、再发布，请根据你的使用场景补充合适的许可证。
