# uu_ts_web — NestJS CRUD 后端应用

基于 NestJS 12 + TypeORM + MySQL 8.4 的 RESTful API 项目。已移除 CLI 样板代码，按真实项目习惯实现了**统一响应格式、规范 HTTP 状态码、分页查询、统一异常处理**。

数据库名默认为 `nestjs_crud`，可通过环境变量修改。

## 技术栈

- NestJS 12（ESM 模块）+ TypeORM 1.x + mysql2
- class-validator / class-transformer 参数校验
- 全局响应拦截器 + 全局异常过滤器（统一响应）
- **nestjs-pino + pino**：结构化日志、自动访问日志、traceId 全链路、敏感信息脱敏
- 数据库：MySQL 8.4，连接地址与账号通过本地 `.env` 配置

## 运行

```bash
# 创建本地环境配置，并填写自己的数据库账号和密码
cp .env.example .env
# Windows PowerShell 可使用：Copy-Item .env.example .env

# 安装依赖（本机 npm 需加 --legacy-peer-deps 规避 peer 依赖解析问题）
npm install --legacy-peer-deps

# 开发模式（热重载） / 生产模式
npm run start:dev
npm run build && npm run start:prod

# 测试（单元测试不依赖数据库；e2e 需要本地 MySQL）
npm run test
npm run test:e2e
```

应用默认监听 `http://localhost:3000`。数据库配置集中在根目录 `.env` 文件中。
> 数据库与表由 TypeORM 在首次启动时自动创建（`synchronize=true`），生产环境请关闭并改用 migration。

### Git 提交范围

提交源码、测试、项目配置、`package-lock.json` 和不含真实凭据的 `.env.example`。`.gitignore` 已排除本地 `.env` 及其环境变体、依赖目录、编译产物、日志、覆盖率、私钥、IDE 配置与本地助手记录。

克隆后先复制 `.env.example` 为 `.env`，再填写本机配置；真实密码和密钥不应写入源码或示例文件。

### Windows 控制台中文乱码

pino 以 UTF-8 输出日志，而 Windows 的 CMD / PowerShell 默认代码页是 GBK(936)。终端按 GBK 解码 UTF-8 字节，中文日志就会变成乱码：

```
NestJS 应用已启动   →   NestJS 搴旂敤宸插惎鍔
```

项目已在所有启动/测试脚本前接入 `scripts/utf8.js`，执行 `npm run start:dev`、`npm run start:prod` 等命令时会**自动把当前控制台切到 UTF-8（代码页 65001）**，无需手动处理；非 Windows 平台会自动跳过。

如果是**直接运行** `node dist/main`（绕过 npm 脚本），需在同一个终端先手动执行一次：

```bat
chcp 65001
```

PowerShell 用户也可以用：

```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
```

> 或在 Windows 终端设置中开启「使用 Unicode UTF-8 提供全球语言支持」，一劳永逸。

## 日志系统

采用 `nestjs-pino`（pino 的 Nest 封装），通过 `LoggerService` 接口全局替换 Nest 内置 Logger。

**环境变量**（`.env`）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `LOG_LEVEL` | `info` | 日志级别：`fatal/error/warn/info/debug/trace`，低于该级别的日志不输出 |
| `LOG_PRETTY` | `true` | `true`=彩色可读格式（开发）；`false`=结构化 JSON（生产，便于 ELK/Loki 采集） |

**三类日志**：

1. **框架日志**：Nest 启动、路由注册等由 pino 接管，统一格式输出（`bufferLogs` 保证不丢失）。
2. **访问日志（自动）**：pino-http 自动记录每个请求的方法、URL、状态码、耗时，无需手写。
3. **业务日志（手动）**：在 Service 用注入的 `PinoLogger` 打点，结构化字段放第一个参数：
   ```ts
   this.logger.info({ userId: saved.id, username: saved.username }, '创建用户成功');
   this.logger.warn({ userId: id }, '查询用户失败：用户不存在');
   ```
   4xx 业务错误记 `warn`，5xx 系统异常记 `error`（带堆栈），由 `AllExceptionsFilter` 统一处理。

**traceId 全链路**：每个请求从请求头 `X-Request-Id` 读取 traceId，没有则自动生成 UUID。pino-http 把它绑定到请求上下文，因此同一个请求内**访问日志、业务日志、异常日志都带同一个 `req.id`**，在日志平台搜这个 id 即可还原整条链路：
```json
{"level":30,"req":{"id":"prod-trace-02","method":"GET","url":"/users/9999"},"context":"UsersService","userId":9999,"msg":"查询用户失败：用户不存在"}
```

**敏感信息脱敏**：`Authorization`、`Cookie`、`password`、`email` 等字段在日志中显示为 `[REDACTED]`。

生产环境建议：设 `LOG_PRETTY=false`、`LOG_LEVEL=info`，日志输出到 stdout，由 Filebeat/Fluent Bit 等采集到 ELK 或 Loki。

## 统一响应格式

所有接口（无论成功失败）都返回相同结构，由全局拦截器/过滤器自动包装：

```json
{
  "code": 0,
  "message": "success",
  "data": { "...": "业务数据" },
  "timestamp": 1763510000000
}
```

| 字段 | 说明 |
| --- | --- |
| `code` | 业务码，`0` = 成功；失败时等于 HTTP 状态码（400/404/409/500） |
| `message` | 提示信息，失败时为错误原因（多个校验错误用 `; ` 拼接） |
| `data` | 业务数据，失败时为 `null` |
| `timestamp` | 服务端毫秒时间戳 |

失败示例（资源不存在，HTTP 404）：
```json
{ "code": 404, "message": "ID 为 999 的用户不存在", "data": null, "timestamp": 1763510000000 }
```

## HTTP 状态码约定

| 接口 | 成功状态码 |
| --- | --- |
| POST `/users` 创建 | 201 Created |
| GET `/users` / GET `/users/:id` 查询 | 200 OK |
| PATCH `/users/:id` 更新 | 200 OK |
| DELETE `/users/:id` 删除 | 200 OK（带统一响应体，204 无法携带响应体） |
| PATCH `/users/batch/*` 批量更新 | 200 OK |

| 失败场景 | 状态码 |
| --- | --- |
| 参数校验失败 / 路径参数非整数 | 400 |
| 用户名或邮箱重复 | 409 |
| 资源不存在 | 404 |
| 未捕获的未知异常 | 500 |

## 分页查询

`GET /users?page=1&pageSize=10`

| 参数 | 类型 | 默认 | 范围 |
| --- | --- | --- | --- |
| `page` | number | 1 | ≥1 |
| `pageSize` | number | 10 | 1~100 |

响应的 `data` 部分为分页结构：

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [ { "id": 1, "username": "alice", "...": "..." } ],
    "total": 23,
    "page": 1,
    "pageSize": 10,
    "totalPages": 3
  },
  "timestamp": 1763510000000
}
```

## 用户接口一览

| 方法 | 路径 | 说明 | 请求体示例 |
| --- | --- | --- | --- |
| POST | `/users` | 创建用户 | `{"username":"alice","email":"alice@example.com","nickname":"Alice","age":25}` |
| GET | `/users?page=1&pageSize=10` | 分页列表 | - |
| GET | `/users/:id` | 用户详情 | - |
| PATCH | `/users/:id` | 更新单个用户 | `{"nickname":"新昵称","age":28}` |
| DELETE | `/users/:id` | 删除用户 | - |
| PATCH | `/users/batch/adjust-age` | 条件批量调整年龄（QueryBuilder + 事务） | `{"ids":[1,2,3],"delta":2,"maxAge":30}` |
| PATCH | `/users/batch/adjust-age-raw` | 同上，原生 SQL 版本 | `{"ids":[1,2,3],"delta":2,"maxAge":30}` |

- `username`、`email` 必填且唯一；`email` 需符合邮箱格式；`age` 可选整数 0~150。

## 复杂更新接口说明

`batch` 两个接口演示"带 SQL 的条件批量更新"。字段 `ids`（非空整数数组）、`delta`（增量，可正可负）、`maxAge`（阈值 0~150）。只有 `age < maxAge` 的记录才会被更新。示例：id=1(25)、id=2(35)、id=3(40) 请求 `delta=2, maxAge=30`，只有 id=1 变为 27。

- `UsersService.batchAdjustAge`：QueryBuilder + 事务，参数绑定防注入（**推荐**）。
- `UsersService.batchAdjustAgeRaw`：原生 SQL + `?` 占位符，便于对比学习。

## 健康检查、安全头与压缩

- `GET /health`：使用 `@nestjs/terminus` 探测 MySQL 连接，正常返回 HTTP 200（`data.status=ok`），数据库不可用返回 503。
- `main.ts` 已启用 `helmet()` 安全响应头与 `compression()` gzip 压缩。

## 数据库迁移

开发环境默认 `DB_SYNCHRONIZE=true` 自动同步表结构；生产环境请设为 `false` 并使用 migration（`src/database/data-source.ts` 供 TypeORM CLI 使用）：

```powershell
npm run migration:show
npm run migration:generate -- src/database/migrations/InitSchema
npm run migration:run
npm run migration:revert
```

## 目录结构

```
src/
├── main.ts                             # 入口：pino Logger + configureApp + 监听端口
├── app.setup.ts                        # 应用装配：helmet + compression + ValidationPipe + ResponseInterceptor
├── app.module.ts                       # 根模块：Config + TypeORM + LoggerModule + Users + Health + APP_FILTER
├── common/                             # 公共基础设施
│   ├── AGENTS.md                       # 公共目录开发约定
│   ├── result.ts                       # Result 结构 + ResultHelper
│   ├── dto/pagination.dto.ts           # 分页参数与分页数据结构
│   ├── interceptors/response.interceptor.ts  # 成功响应统一包装
│   └── filters/all-exceptions.filter.ts      # 异常统一包装 + 错误日志
├── modules/
│   └── users/                          # 用户业务模块
│       ├── AGENTS.md                   # 模块开发约定
│       ├── users.module.ts
│       ├── users.controller.ts         # 路由 + HTTP 状态码
│       ├── users.service.ts            # 业务逻辑（含分页、事务、结构化日志）
│       ├── dto/
│       │   ├── create-user.dto.ts
│       │   ├── update-user.dto.ts
│       │   └── batch-adjust-age.dto.ts
│       └── entities/user.entity.ts
├── config/
│   └── database.config.ts              # TypeORM 连接配置（应用与 CLI 共用）
├── database/
│   ├── data-source.ts                  # TypeORM CLI 专用 DataSource
│   └── migrations/                     # 迁移文件（含初始迁移 InitSchema）
└── health/                             # 健康检查模块（GET /health，@nestjs/terminus）
docs/requirements/                      # 需求文档（总览、用户模块、接口规范、非功能需求）
```

## 文档

- 开发约定与 AI 协作指引：[AGENTS.md](./AGENTS.md)
- 需求文档总览：[docs/requirements/README.md](./docs/requirements/README.md)
- 用户模块需求：[docs/requirements/users.md](./docs/requirements/users.md)
- 公共接口规范：[docs/requirements/api-standards.md](./docs/requirements/api-standards.md)
- 平台与非功能需求：[docs/requirements/platform.md](./docs/requirements/platform.md)
