# 面试复盘工作台

一个本地运行的面试复盘产品，用于上传录音、整理逐字稿、生成面试题目记录，并继续打磨每道题的回答。

## 运行

```bash
node server.js
```

打开 `http://127.0.0.1:4173`。

## 转写配置

如需从录音直接转文字，启动前设置 `OPENAI_API_KEY`。没有配置时，仍然可以手动粘贴原稿或修正后逐字稿。

```bash
OPENAI_API_KEY=你的密钥 node server.js
```

## GitHub 版本管理

当前目录已经可以作为 Git 仓库管理。创建 GitHub 仓库后，把远程地址绑定到本地仓库并推送：

```bash
git remote add origin git@github.com:你的用户名/interview-review-app.git
git push -u origin main
```
