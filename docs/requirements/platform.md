# 平台与非功能需求

## 1. 概述

约束项目的配置、日志、编码、安全、数据持久化与测试方式，保证开发体验与生产可运维性。

## 2. 需求清单

### NFR-CFG-01 环境配置集中管理（P0，已实现）

- 所有可变配置通过根目录 `.env` 注入，由 `@nestjs/config`（`isGlobal: true`）读取；模板为 `.env.example`。
- 环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | - | 运行环境 |
| `PORT` | `3000` | HTTP 监听端口 |
| `DB_HOST` | `127.0.0.1` | MySQL 地址 |
| `DB_PORT` | `3306` | MySQL 端口 |
| `DB_USER` | `root` | MySQL 用户 |
| `DB_PASSWORD` | `root` | MySQL 密码 |
| `DB_NAME` | `nestjs_crud` | 数据库名 |
| `DB_SYNCHRONIZE` | `true` | 是否自动建表（仅开发） |
| `LOG_LEVEL` | `info` | 日志级别 |
| `LOG_PRETTY` | `true` | 彩色可读日志 / JSON 结构化日志 |

- 要求：真实凭据不得写入源码或 `.env.example`；`.env`、`.env.*` 已被 `.gitignore` 排除。

### NFR-LOG-01 结构化日志与访问日志（P0，已实现）

- 技术：`nestjs-pino` + `pino` + `pino-http`。
- 框架日志：`app.useLogger(app.get(Logger))` 全局接管，`bufferLogs: true` 防止启动日志丢失。
- 访问日志：pino-http 自动记录每个请求的方法、URL、状态码、耗时。
- 业务日志：Service 通过 `@InjectPinoLogger(Context)` 注入 `PinoLogger`，结构化字段在前、消息在后。
- 级别约定：调试细节 `debug`，关键业务事件 `info`，业务可预期失败 `warn`，系统异常 `error`。
- 格式：`LOG_PRETTY=true` 输出彩色可读日志；`LOG_PRETTY=false` 输出 JSON，便于采集到 ELK/Loki。

### NFR-LOG-02 traceId 全链路关联（P1，已实现）

- 每个请求优先读取请求头 `X-Request-Id` 作为 traceId，否则自动生成 UUID。
- 同一请求内的访问日志、业务日志、异常日志共享同一个 `traceId` 字段（`customAttributeKeys.reqId = 'traceId'`）。
- 验收标准：通过 traceId 可在日志中还原一次请求的完整链路。

### NFR-LOG-03 敏感信息脱敏（P0，已实现）

- 日志中 `req.headers.authorization`、`req.headers.cookie`、`password`、`email` 输出为 `[REDACTED]`。

### NFR-OPS-01 Windows 控制台 UTF-8 编码（P1，已实现）

- Windows CMD/PowerShell 默认 GBK 会导致 pino 的中文日志乱码；所有 `start*` / `test*` npm 脚本前置 `node scripts/utf8.js`，在 Windows 上自动执行 `chcp 65001`，非 Windows 平台跳过。
- 直接运行 `node dist/main` 时需手动切换终端编码（见 README）。

### NFR-OPS-02 健康检查（P1，已实现）

- 使用 `@nestjs/terminus`（`TerminusModule` + `TypeOrmHealthIndicator`）在 `src/health/` 提供 `GET /health`。
- 探测 MySQL 连接（超时 1000ms）：正常返回 HTTP 200 且 `code=0`，`data.status=ok`、`data.details.database.status=up`；数据库不可用返回 503。
- 响应仍经过全局响应拦截器包装为统一响应结构。

### NFR-SEC-01 HTTP 安全响应头（P1，已实现）

- `main.ts` 在 `NestFactory.create` 后通过 `app.use(helmet())` 启用 `helmet` 默认安全响应头（CSP、HSTS、X-Frame-Options、X-Content-Type-Options 等）。

### NFR-PERF-01 响应压缩（P2，已实现）

- `main.ts` 通过 `app.use(compression())` 启用 gzip 响应压缩（响应头带 `Vary: Accept-Encoding`）。

### NFR-DB-01 生产环境使用 migration（P1，已实现）

- 开发环境允许 `DB_SYNCHRONIZE=true` 自动同步表结构；生产环境必须设为 `false`，并使用 migration 管理表结构。
- 已提供：`src/config/database.config.ts`（公共数据库配置，读取环境变量）、`src/database/data-source.ts`（TypeORM CLI 专用 DataSource，使用 `dotenv/config` 加载 `.env`，强制 `synchronize: false`，扫描 `src/modules/**/*.entity.ts` 与 `src/database/migrations/` 下的 migration）。
- npm 脚本（均先执行 `nest build`，CLI 指向编译后的 `dist/database/data-source.js`）：
  - `npm run migration:show`
  - `npm run migration:generate -- src/database/migrations/<Name>`
  - `npm run migration:run`
  - `npm run migration:revert`
- 已生成初始迁移文件 `src/database/migrations/1798024392414-InitSchema.ts`（创建 `users` 表及唯一索引），并已在临时空库上验证 `migration:run` / `migration:show` 执行成功。
- 后续实体变更流程：修改实体 → `npm run migration:generate -- src/database/migrations/<Name>` → 检查生成的 SQL → `npm run migration:run`。

### NFR-QA-01 自动化测试（P1，已实现）

- 测试框架：Vitest（`*.spec.ts` 单元测试，`*.e2e-spec.ts` e2e 测试）+ supertest；`npm run test` 运行单元测试，`npm run test:e2e` 运行 e2e 测试。
- 单元测试（不依赖数据库，mock Repository / PinoLogger）：
  - `src/modules/users/users.service.spec.ts`：create 成功与 409 冲突、findAll 分页、findOne 成功与 404、update 自身不冲突 / 他人占用 409 / 404、remove 成功与 404、batchAdjustAge 事务与下限条件、batchAdjustAgeRaw 事务且不回显 sql/params。
  - `src/modules/users/dto/create-user.dto.spec.ts`：必填与格式、范围校验、拒绝未声明字段。
  - `src/modules/users/dto/batch-adjust-age.dto.spec.ts`：ids 非空整数数组、delta 整数、maxAge 范围。
  - `src/common/dto/pagination.dto.spec.ts`：默认值 page=1/pageSize=10、边界校验。
- e2e 用例（`test/app.e2e-spec.ts`，与 `main.ts` 共用 `configureApp` 装配）：
  1. `GET /health` 返回统一格式且数据库状态为 up，HTTP 200；
  2. 应用安全响应头（helmet）与压缩协商（`Vary: Accept-Encoding`）已启用；
  3. `GET /users` 返回统一格式 + 分页结构，HTTP 200；
  4. `POST /users` 非法邮箱返回统一错误格式，HTTP 400；
  5. `POST /users` 包含未声明字段返回统一错误格式，HTTP 400；
  6. `GET /users/:id` 不存在用户返回统一错误格式，HTTP 404；
  7. `PATCH /users/:id` 用户名或邮箱与他人重复返回统一错误格式，HTTP 409（并校验更新自身不冲突）；
  8. `PATCH /users/batch/*` 调整后年龄为负的记录不被更新，且原生 SQL 版本正常更新、响应不回显 SQL/参数（覆盖 QueryBuilder 与原生 SQL 版本）；
  9. 完整 CRUD 流程：创建、重复创建 409、详情、更新、删除、删除后 404。
- 运行 e2e 需要本地 MySQL 可用；测试中通过 `PinoLogger.root.level = 'silent'` 静音日志。
