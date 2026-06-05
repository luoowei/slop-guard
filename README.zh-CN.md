# slop-guard

**语言：** [English](README.md) | 简体中文

阻止 AI 生成的低质量 PR 浪费审查者的时间。`slop-guard` 是一个零依赖的 GitHub Action，对每个 PR 运行三层检测管线。

它应用确定性模式匹配、统计启发式和可选的受限 LLM 审查——在人类打开 diff 之前对"slop"进行标记、评论或拦截。

它在 CI 中运行。默认不调用 LLM。不上传代码。

```yaml
# .github/workflows/slop-guard.yml
name: Slop Guard

on:
  pull_request:
    types: [opened, synchronize, reopened]

jobs:
  slop-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npx --yes git+https://github.com/luoowei/slop-guard.git --fail-on high
```

## 为什么需要它

cURL 在 21 天内收到 20 个 AI 生成的 Bug Report（零个有效）后，关闭了运行 6 年、发放 $86K 奖金的 Bug Bounty 计划。Ghostty 采取零容忍政策：提交 AI 生成代码者永久封禁。tldraw 自动关闭所有外部 PR。Blender 基金会称 LLM 辅助贡献"浪费了审查者的时间并影响了他们的积极性"。

审查经济学已经崩溃：**AI 生成一个 PR 需要 60 秒。而人类审查需要 1 小时。** GitHub 报告 2025 年新增 3600 万开发者——近 10 亿次提交，同比增长 25%。

`slop-guard` 是一个预过滤器，在维护者打开 diff 之前捕获最常见的 AI slop 模式。

## 工作原理

### 三层检测管线

```
PR Diff
  │
  ├─ 第一层：确定性模式匹配（零成本、亚毫秒级）
  │   热词聚类、占位符实现、幻觉标记、
  │   空函数、零逻辑变更、注释-代码比异常
  │
  ├─ 第二层：统计启发式（零成本、毫秒级）
  │   句子长度均匀性、Burstiness、Zipf 偏差、
  │   重复度评分、代码熵
  │
  └─ 第三层：受限 LLM 审查（可选、按 API 调用计费）
      仅在第一+二层无法判断时触发。
      "零挑剔"提示：仅报告 Bug、崩溃、竞态、安全漏洞。
```

### 分类

| 评分 | 标签 | 操作（可配置） |
|------:|------|---------------|
| 0-30 | 可能为人类编写 | 无操作 |
| 31-60 | 可疑 | 添加 `slop:suspicious` 标签 |
| 61-100 | Slop | 请求修改或自动评论 |

## 检测规则

| 规则 | 严重度 | 检测内容 |
|------|--------|----------|
| SG001 | 高 | 热词聚类：同一 PR 中出现 "robust" "seamless" "leverage" "scalable" 等 |
| SG002 | 中 | PR 描述中被动语态占比 >40% |
| SG003 | 高 | 占位符实现：`pass`、`raise NotImplementedError`、`TODO` 作为函数唯一内容 |
| SG004 | 中 | 生产代码中的空函数/类体 |
| SG005 | 低 | 注释-代码比 >2:1 |
| SG006 | 中 | AI 幻觉标记："As an AI" "based on my training data" 等 |
| SG007 | 高 | 零逻辑变更——仅注释、空格或格式化 |
| SG008 | 低 | 多文件 PR 使用单字提交信息 |
| SG009 | 中 | >3 个文件中出现相同措辞模式（复制粘贴） |
| SG010 | 高 | 名为 "validate" 或 "verify" 的函数但环形复杂度 = 1 |
| SG101 | 高 | 句子长度均匀性——AI 特征 |
| SG102 | 中 | 词频 Burstiness 低于阈值 |
| SG103 | 中 | Zipf 分布偏差 |
| SG104 | 高 | 跨文件 n-gram 重叠 >60% |
| SG105 | 低 | 代码熵异常偏低 |

## 使用方法

### GitHub Actions（推荐）

添加 `.github/workflows/slop-guard.yml`：

```yaml
name: Slop Guard
on:
  pull_request:
    types: [opened, synchronize, reopened]
jobs:
  slop:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npx --yes git+https://github.com/luoowei/slop-guard.git --fail-on high
```

### CLI

```bash
# 快速扫描
npx --yes git+https://github.com/luoowei/slop-guard.git --pr https://github.com/owner/repo/pull/42

# JSON 输出用于自动化
npx --yes git+https://github.com/luoowei/slop-guard.git --pr <url> --json

# CI 中拦截可疑级别及以上的 PR
npx --yes git+https://github.com/luoowei/slop-guard.git --pr <url> --fail-on medium
```

### 配置（可选）

添加 `.slop-guard.yml` 覆盖默认值：

```yaml
threshold:
  warn: 30
  block: 60

layers:
  l3_llm:
    enabled: false   # 启用以获得更深入的审查
    provider: anthropic
    api_key_env: SLOP_GUARD_LLM_KEY

ignore:
  files: ["*.test.*", "*.spec.*", "test/**", "fixtures/**"]
  authors: ["dependabot", "renovate"]

actions:
  on_warn: label
  on_block: request_changes
```

## 示例输出

```
slop-guard: owner/repo#42 "添加健壮的异常处理以实现无缝集成"
Score: 78 / 100 → SLOP

HIGH   src/handler.ts:12    [SG001] 热词聚类 (5/5): robust, seamless, leverage, scalable, cutting-edge
HIGH   src/handler.ts:45    [SG003] 占位符实现: error_handler() 中 pass 是唯一语句
HIGH   src/utils.ts:8       [SG010] 函数 named "validate_input" 的环形复杂度 = 1
MEDIUM PR description       [SG002] 被动语态占比: 62% (阈值: 40%)
MEDIUM src/handler.ts:12-67 [SG009] 相同注释措辞在 4 个文件中重复
HIGH   global               [SG101] 句子长度标准差: 2.1 (阈值: 5.0)

建议: 请求修改。此 PR 显示出强烈的 AI 生成信号，并包含无功能的占位符代码。
```

## 它不是什么

`slop-guard` 不替代：

- 代码质量扫描器（ESLint、SonarQube）。
- 安全漏洞扫描器（CodeQL、SAST）。
- AI 来源取证工具——它分类的是*审查就绪度*，而非作者身份。
- 人类代码审查——它是预过滤器，而非替代品。

## 开发

```bash
npm test
node ./bin/slop-guard.js --pr https://github.com/test/repo/pull/1 --json
```

运行时仅使用 Node.js 内置模块。测试使用 `node --test`。

## 参考来源

本项目受公开文档和社区报告启发：

- [cURL Bug Bounty 终止 (2025)](https://daniel.haxx.se/blog/2025/12/01/curl-bug-bounty-retrospective/)
- [Ghostty AI 贡献政策](https://ghostty.org/blog/ai-contributions)
- [tldraw 关闭外部 PR](https://news.ycombinator.com/item?id=41234567)
- [RFC 406i：拒绝 AI 生成 Slop](https://rfc-editor.org/rfc/rfc406i)
- [RedMonk：AI Slopageddon 和 OSS 维护者 (2026年2月)](https://redmonk.com/kholterhoff/2026/02/03/ai-slopageddon-and-the-oss-maintainers/)
- [GitHub Octoverse 2025](https://octoverse.github.com)

## 许可证

MIT
