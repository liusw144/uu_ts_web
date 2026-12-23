# AGENTS.md — src/common

公共基础设施目录，跨模块复用，禁止放具体业务逻辑。

## 文件职责

- `result.ts`：统一响应结构 `Result<T>` 与 `ResultHelper.success/fail`。成功 `code=0`，失败 `code=HTTP 状态码`、`data=null`。
- `interceptors/response.interceptor.ts`：全局成功响应包装。Controller 返回纯数据即可；若返回对象已具备 `code/message/data` 则不再重复包装（幂等保护）。
- `filters/all-exceptions.filter.ts`：全局异常过滤器，通过 `AppModule` 的 `APP_FILTER` 注册以支持注入 `PinoLogger`。HttpException 提取状态码与 message（数组用 `; ` 拼接）；非 HttpException 按 500 处理并返回“服务器内部错误”。4xx 记 `warn`，5xx 记 `error`。
- `dto/pagination.dto.ts`：`PaginationDto`（`page` 默认 1 ≥1；`pageSize` 默认 10，1~100）与 `PaginatedData<T>`（`list/total/page/pageSize/totalPages`）。

## 约定

- 拦截器在 `src/app.setup.ts` 的 `configureApp` 中注册（`useGlobalInterceptors`），过滤器用 `APP_FILTER`；`main.ts` 与 e2e 共用 `configureApp`，保持装配一致。
- 修改统一响应结构或错误处理逻辑时，必须同步更新 `docs/requirements/api-standards.md` 与 `README.md`。
- 错误 message 必须归一化为 string，不能直接把数组/对象塞进响应。
- 公共 DTO 不依赖具体业务模块，新增公共能力优先放在本目录。
