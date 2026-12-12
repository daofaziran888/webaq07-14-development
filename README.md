# 试卷审校编辑台

编辑试卷题目，标注审校意见与修改痕迹，保存后可按版本对比审校过程。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 题目编辑 | `question` | 题目编辑 | 题目标题、题目正文、试卷编号 |
| 选项编排 | `option` | 选项编排 | 题目编号、选项编号、选项内容 |
| 答案设置 | `answer` | 答案设置 | 题目编号、正确答案、评分规则 |
| 审校意见 | `correction` | 审校意见 | 题目编号、意见类型、意见内容 |
| 知识点标注 | `knowledge` | 知识点标注 | 题目编号、知识点名称、认知层次 |
| 难度等级 | `difficulty` | 难度等级 | 题目编号、预估难度、区分度指标 |
| 试卷组合 | `paper` | 试卷组合 | 试卷编号、组卷方案、总分值 |
| 修改痕迹 | `trace` | 修改痕迹 | 题目编号、修改前文本、修改后文本 |
| 题目来源 | `origin` | 题目来源 | 题目编号、来源年份、原始出处 |
| 复核记录 | `review` | 复核记录 | 题目编号、复核结论、复核日期 |
| 题型分类 | `type` | 题型分类 | 分类名称、答题方式、计分规则 |
| 版面排布 | `layout` | 版面排布 | 试卷编号、题目顺序、页面对应 |
| 密封信息 | `seal` | 密封信息 | 试卷编号、密级标签、启用时间 |
| 印制登记 | `print` | 印制登记 | 试卷编号、印刷数量、领用单位 |
| 回收记录 | `recall` | 回收记录 | 试卷编号、回收数量、销毁日期 |
| 审校交接 | `handover` | 审校交接 | 试卷编号、交出审校员、接手审校员 |
| 统计报表 | `report` | 统计报表 | 试卷编号、审校通过率、平均难度 |
| 质量稽核 | `audit` | 质量稽核 | 试卷编号、稽核结论、稽核日期 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `exam-proof-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 印制校样、错字更正与构建交付

### 校样登记准印

在「印制校样 → 校样登记准印」登记试卷号、题号、正文和用途。校样预览保留段落、强调和列表，
按题准印或退回，内部备注只留在本地工作台。同一试卷同一题号登记多份并分别准印时，下载的考生
校样会按题号去重，只保留最近一次准印的一段正文，不会出现两个相同题号，也没有旧稿的装饰样式。

### 校对组错字更正（按次办理）

「校对组更正」按两所虚拟学校（南岭实验学校、云汀外国语学校）新建更正批次，把一批错字更正逐
条加入批次，每条更正都有独立的「确认 / 退回」入口，解决同号稿没有按次更正入口的问题。红笔校对
备注仅供旧批次内部核对，不会进入考生版。

同一试卷同一题号提交两段不同更正时，确认新稿会把旧稿置为「已取代」，任何印次最多只保留一段
获得确认的正文；待确认或已取代的同号稿不会被印务窗口当成可领件。

### 印务窗口与可用校样范围

「印务窗口」按试卷展示本次更正可用的校样范围：只有已确认、未被同号新稿取代、且尚未签发的更
正才计入，未确认的同号稿一律不出现。支持两种交付：

- **勘误印次（同印次换夹页）**：勾选本次更正签发勘误，原待投递单转入「待置换夹页复核」，印务
  员撤掉甲夹页、换好乙夹页并复核后才能投递原卷；乙稿勘误明确标注取代的甲稿。
- **完整新版整卷**：以最近准印考生校样为底、逐题用有效更正替换后签发整卷，原待投递单撤下并转
  给新版投递单（「已撤下转新版」），出库班按新版换发。

印务员凭回单领取时，同一印次的题号与正文快照不可变，重领对应不变；旧印次仍可打开核对，并标
注它现在能否作为投递依据。

### 出库投递拦截

「出库投递」从原回单的待投递记录实际办理。凭已被取代的甲稿投递单尝试出库会被暂停：换夹页复核
中的单子须复核通过，已撤下转新版的单子不能再凭甲稿出库。预览页面和领到的 HTML 都只含准印考生
正文，红笔装饰、内联样式、`span`、脚本等一律剥离。

### 构建交付

维护人员在 `frontend` 目录执行 `INTERNAL_DEBUG=1 npm run build`，然后执行 `npm run publish-proof -- EDITION-01` 生成一次印次交付。部署只使用 `proof-releases/EDITION-01/public`。同一印次的 `private` 保存构建调试资料和签发回执，应留在维护端。已签发印次目录不会被同名指令覆盖。维护人员可以执行 `npm run locate-proof -- proof-releases/EDITION-01 assets/<脚本名>.js <行号> <列号>`，按签发回执核对脚本和调试资料并定位源码。

### 持久化键

校样、更正、印次、投递单与领取记录分别落在浏览器 `localStorage`：
`exam-proof-desk:print-proof-v1`、`exam-proof-desk:errata-v1`、`exam-proof-desk:errata-batch-v1`、
`exam-proof-desk:editions-v1`、`exam-proof-desk:issued-proofs-v1`、
`exam-proof-desk:delivery-orders-v1`、`exam-proof-desk:print-claims-v1`。相关纯逻辑与全流程规则
由 `frontend/src/proof/__tests__/` 下的 Vitest 用例覆盖。
