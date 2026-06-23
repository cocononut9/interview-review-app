# 面试复盘工作台

一个本地运行的面试复盘产品，用于上传录音、保存整篇逐字稿、生成面试题目记录，并继续打磨每道题的逐字稿和回答。

## 运行

先复制环境变量模板：

```bash
cp .env.example .env
```

然后打开 `.env`，填入你的 DeepSeek key：

```bash
DEEPSEEK_API_KEY=你的DeepSeek密钥
```

启动服务：

```bash
node server.js
```

打开 `http://127.0.0.1:4173`。

`.env` 已加入 `.gitignore`，不会被提交到 GitHub。

## 使用方式

推荐流程：

1. 用外部工具把录音转成文字。
2. 在“输入记录”页粘贴外部转写稿，保存为原稿。
3. 点击“生成题目记录”，应用会使用 `DEEPSEEK_API_KEY` 调用 DeepSeek 提取题目、评分、分析并整理回答稿。
4. 整篇原稿和整篇修正后逐字稿只用于保存查看；可编辑内容集中在每道题的逐字稿片段和回答稿中。

没有配置 `DEEPSEEK_API_KEY` 时，应用会回退到本地基础规则。

## 可选：录音转写

DeepSeek key 不能直接用于语音转文字。如需从录音直接转文字，可以额外配置 OpenAI 转写密钥：

```bash
OPENAI_API_KEY=你的OpenAI密钥
```

## GitHub 版本管理

当前目录已经可以作为 Git 仓库管理。创建 GitHub 仓库后，把远程地址绑定到本地仓库并推送：

```bash
git remote add origin git@github.com:你的用户名/interview-review-app.git
git push -u origin main
```
