# AGENTS.md — src/modules/users

用户管理业务模块，提供用户 CRUD 与带条件的批量年龄调整接口。

## 文件职责

- `users.module.ts`：`TypeOrmModule.forFeature([User])`，注册 Controller 与 Service。
- `users.controller.ts`：路由 `/users`，只做参数提取、`ParseIntPipe`、`@HttpCode` 声明，返回纯业务数据。
- `users.service.ts`：业务规则、唯一性校验、分页查询、事务批量更新、结构化日志。
- `dto/`：`CreateUserDto`、`UpdateUserDto`（`PartialType(CreateUserDto)`）、`BatchAdjustAgeDto`。
- `entities/user.entity.ts`：表 `users`，字段 `id/username/email/nickname/age/createdAt/updatedAt`；`username`、`email` 唯一，`nickname` 可空，`age` 默认 0。

## 业务规则

- 创建：`username`、`email` 必填且唯一，重复返回 409 `用户名或邮箱已存在`；`email` 需符合邮箱格式；`age` 可选整数 0~150。
- 查询：分页列表按 `id ASC`；按 ID 查询不存在返回 404 `ID 为 {id} 的用户不存在`（`ParseIntPipe` 非整数返回 400）。
- 更新：先查存在性，不存在 404；再对传入的 `username`/`email` 做唯一性预检查（排除自身，冲突返回 409 `用户名或邮箱已存在`）；`merge` 后保存。
- 删除：不存在 404；成功返回 `{ deleted: true, id }`，HTTP 200。
- 批量调整年龄 `PATCH /users/batch/adjust-age`：仅在事务内，将 `ids` 中且 `age < maxAge` 且 `age + delta >= 0` 的用户 `age = age + delta`（调整后为负的记录跳过），返回 `{ message, affected, requestedIds, users }`。
- `PATCH /users/batch/adjust-age-raw`：等价的原生 SQL 版本（`?` 占位符，事务内执行，响应不回显 sql/params），仅作对比示例；新需求优先用 QueryBuilder 版本。

## 约定

- 路由顺序：静态路径（`batch/...`）与 `:id` 并在时注意声明顺序，避免被参数路由误匹配。
- 业务失败抛 Nest 内置异常，不返回错误码对象；Service 成功日志用 `this.logger.info({ ... }, '消息')`，业务失败用 `warn`。
- 修改接口入参/出参/错误码时，同步更新 `docs/requirements/users.md` 与 `README.md`。
- TypeORM 1.x：用 `find({ where: { id: In(ids) }, order })`，不要用已移除的 `findByIds`；实体字段避免 `T | null` 联合类型。
