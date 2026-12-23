# 公共接口规范需求

## 1. 概述

定义所有 HTTP 接口共同遵循的响应格式、状态码、分页、参数校验与异常处理规则。前端可基于统一结构实现一套解析逻辑。

- 代码位置：`src/common/`、`src/main.ts`、`src/app.module.ts`
- 约定：新增模块必须复用全局拦截器与异常过滤器，不得在 Controller 中手工拼装响应。

## 2. 功能需求

### FR-API-01 统一响应结构（P0，已实现）

所有接口（成功与失败）返回：

```json
{
  "code": 0,
  "message": "success",
  "data": {},
  "timestamp": 1763510000000
}
```

| 字段 | 说明 |
| --- | --- |
| `code` | 业务码：`0` 成功；失败时为 HTTP 状态码 |
| `message` | 提示信息；成功默认 `success`；失败为错误原因 |
| `data` | 业务数据；失败时为 `null` |
| `timestamp` | 服务端毫秒时间戳 |

- 实现：`ResponseInterceptor` 包装成功响应（`ResultHelper.success`）；若返回值已包含 `code/message/data` 则不再重复包装。
- 验收标准：所有成功/失败响应均包含以上四个字段。

### FR-API-02 统一异常处理（P0，已实现）

- 实现：`AllExceptionsFilter`（`@Catch()`）通过 `AppModule` 的 `APP_FILTER` 注册以注入 `PinoLogger`。
- 规则：
  1. `HttpException`：取 `getStatus()` 作为 HTTP 状态码与 `code`；`message` 从响应体提取，数组用 `; ` 拼接，统一归一化为字符串。
  2. 非 `HttpException`（数据库错误、代码异常）：返回 HTTP `500`，message 为 `服务器内部错误`，不向客户端泄露内部细节。
  3. 日志：4xx 记 `warn`，5xx 记 `error`（附带堆栈与请求方法、路径）。

### HTTP 状态码约定（P0，已实现）

| 接口 | 成功状态码 |
| --- | --- |
| `POST /users` 创建 | 201 Created |
| `GET /users`、`GET /users/:id` | 200 OK |
| `PATCH /users/:id` | 200 OK |
| `DELETE /users/:id` | 200 OK（带统一响应体，204 无法携带响应体） |
| `PATCH /users/batch/*` | 200 OK |

| 失败场景 | 状态码 |
| --- | --- |
| 参数校验失败 / 路径参数非整数 | 400 |
| 资源不存在 | 404 |
| 唯一性冲突 | 409 |
| 未捕获异常 | 500 |

### FR-API-03 分页约定（P0，已实现）

- 公共 DTO：`PaginationDto`；公共响应结构：`PaginatedData<T>`。
- 参数：`page` 整数 ≥1，默认 1；`pageSize` 整数 1~100，默认 10；查询字符串自动转数字。
- 响应 `data`：

```json
{
  "list": [],
  "total": 23,
  "page": 1,
  "pageSize": 10,
  "totalPages": 3
}
```

- 验收标准：默认值、边界校验、切片与 `totalPages` 计算正确。

### FR-API-04 全局参数校验（P0，已实现）

- 全局 `ValidationPipe` 配置：
  - `whitelist: true`：剔除 DTO 未声明字段；
  - `forbidNonWhitelisted: true`：包含未声明字段直接返回 400；
  - `transform: true` + `enableImplicitConversion: true`：按 DTO 类型转换参数。
- 负整数路径参数通过 `ParseIntPipe` 校验。
- 校验失败返回 HTTP `400`，`message` 为规则中的中文提示文案（多条用 `; ` 拼接）。
- 装配统一由 `src/app.setup.ts` 的 `configureApp(app)` 完成，`main.ts` 与 e2e 测试共用，保证校验选项一致。
