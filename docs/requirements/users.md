# 用户模块需求（users）

## 1. 概述

提供用户的增删改查（CRUD）以及带条件的批量年龄调整能力，作为项目唯一业务模块与复杂 SQL 更新示例。

- 路由前缀：`/users`
- 代码位置：`src/modules/users/`
- 数据表：`users`

## 2. 数据模型

实体：`User`（`src/modules/users/entities/user.entity.ts`）

| 字段 | 类型 | 约束 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | integer | 主键，自增 | - | 用户 ID |
| `username` | varchar(50) | 非空，唯一 | - | 用户名 |
| `email` | varchar(100) | 非空，唯一 | - | 邮箱 |
| `nickname` | varchar(100) | 可空 | null | 昵称 |
| `age` | int | 非空 | 0 | 年龄 |
| `createdAt` | datetime | 自动创建 | - | 创建时间 |
| `updatedAt` | datetime | 自动更新 | - | 更新时间 |

- 数据库时区固定 `+08:00`。
- 开发环境由 TypeORM `synchronize=true` 自动建表，生产环境应改用 migration。

## 3. 功能需求

### FR-USER-01 创建用户（P0，已实现）

- 接口：`POST /users`，成功返回 HTTP `201`。
- 请求体：

| 字段 | 必填 | 校验规则 |
| --- | --- | --- |
| `username` | 是 | 字符串，非空 |
| `email` | 是 | 合法邮箱格式 |
| `nickname` | 否 | 字符串 |
| `age` | 否 | 整数，0~150 |

- 业务规则：
  1. `username` 或 `email` 已存在时返回 `409`，message 为 `用户名或邮箱已存在`。
  2. 成功返回创建后的完整用户对象，并记录 info 日志（含 `userId`、`username`）。
- 验收标准：
  - 合法请求返回 `201` 且 `data` 含 `id/username/email/nickname/age/createdAt/updatedAt`。
  - 重复用户名或邮箱返回 `409`，响应 `code=409`、`data=null`。
  - 非法邮箱、年龄越界、缺少必填字段、包含未声明字段返回 `400`。

### FR-USER-02 分页查询用户（P0，已实现）

- 接口：`GET /users?page=1&pageSize=10`，成功返回 HTTP `200`。
- 查询参数：

| 参数 | 类型 | 默认 | 范围 | 错误提示 |
| --- | --- | --- | --- | --- |
| `page` | 整数 | 1 | ≥1 | `page 必须是整数` / `page 最小为 1` |
| `pageSize` | 整数 | 10 | 1~100 | `pageSize 必须是整数` / `pageSize 最小为 1` / `pageSize 最大为 100` |

- 业务规则：
  1. 按 `id ASC` 排序。
  2. `data` 为分页结构：`{ list, total, page, pageSize, totalPages }`，`totalPages = ceil(total / pageSize)`。
  3. 记录 debug 日志（`page`、`pageSize`、`total`）。
- 验收标准：
  - 不传参数默认第 1 页、每页 10 条。
  - 分页切片与 `total/totalPages` 计算正确。
  - 参数越界返回 `400`。

### FR-USER-03 查询用户详情（P0，已实现）

- 接口：`GET /users/:id`，成功返回 HTTP `200`。
- 路径参数：`id` 必须为整数（`ParseIntPipe`），否则返回 `400`。
- 业务规则：用户不存在时抛 `NotFoundException`，返回 `404`，message 为 `ID 为 {id} 的用户不存在`（同时记录 warn 日志）。
- 验收标准：存在返回完整用户对象；不存在返回 `404` 且 `code=404`、`data=null`；非整数 id 返回 `400`。

### FR-USER-04 更新用户（P0，已实现）

- 接口：`PATCH /users/:id`，成功返回 HTTP `200`。
- 请求体：`UpdateUserDto = PartialType(CreateUserDto)`，字段全部可选，校验规则与创建一致。
- 业务规则：
  1. 先按 ID 查询，不存在返回 `404`。
  2. 唯一性预检查：若传入 `username` 或 `email`，且被其他用户占用，返回 `409`，message 为 `用户名或邮箱已存在`（记录 warn 日志）；更新自身并保持原值不视为冲突。
  3. `merge` 后保存，返回更新后的用户对象，并记录 info 日志（含 `userId`、`changedFields`）。
- 验收标准：只更新传入字段；不存在返回 `404`；非法字段值返回 `400`；用户名或邮箱与其他用户重复返回 `409`。

### FR-USER-05 删除用户（P0，已实现）

- 接口：`DELETE /users/:id`，成功返回 HTTP `200`（不用 204，以便返回统一响应体）。
- 业务规则：
  1. 用户不存在返回 `404`。
  2. 成功删除后返回 `{ deleted: true, id }`，并记录 info 日志。
- 验收标准：删除成功后再查询该 ID 返回 `404`。

### FR-USER-06 条件批量调整年龄（P1，已实现）

- 接口：`PATCH /users/batch/adjust-age`，成功返回 HTTP `200`。
- 请求体（`BatchAdjustAgeDto`）：

| 字段 | 类型 | 校验规则 |
| --- | --- | --- |
| `ids` | 整数数组 | 非空数组，每一项为整数 |
| `delta` | 整数 | 可正可负 |
| `maxAge` | 整数 | 0~150 |

- 业务规则：
  1. 在单个事务中执行：`UPDATE users SET age = age + delta WHERE id IN (ids) AND age < maxAge AND age + delta >= 0`，使用参数绑定防止 SQL 注入。
  2. 仅更新同时满足“在 `ids` 中”、“当前年龄 < `maxAge`”且“调整后年龄 ≥ 0”的记录；调整后会为负的记录保持不变。
  3. 事务内重新查询 `ids` 对应的最新用户列表（按 `id ASC`）返回。
  4. 记录 info 日志（`affected`、`requested`、`delta`、`maxAge`）。
- 响应 `data`：

```json
{
  "message": "批量调整完成",
  "affected": 1,
  "requestedIds": [1, 2, 3],
  "users": []
}
```

- 验收标准：例如 id=1(25)、id=2(35)、id=3(40) 请求 `delta=2, maxAge=30`，仅 id=1 变为 27，`affected=1`；年龄 3 的用户请求 `delta=-5` 时不被更新。

### FR-USER-07 原生 SQL 批量调整年龄（P2，已实现）

- 接口：`PATCH /users/batch/adjust-age-raw`。
- 请求体与业务条件同 FR-USER-06（`ids`、`delta`、`maxAge`），同样包含 `age + delta >= 0` 下限保护。
- 实现：动态生成 `?` 占位符拼接原生 SQL，params 绑定；在单个事务内执行更新并重新查询，记录 info 日志（`affectedRows`、`changedRows`）。
- 响应 `data`：`{ message: "原生 SQL 批量调整完成", affectedRows, changedRows, users }`；不再回显 SQL 语句与参数，避免泄露实现细节。
- 定位：仅作 QueryBuilder 与原生 SQL 的对比学习示例，新功能不推荐使用。

## 4. 接口错误码

| 场景 | HTTP 状态码 | message |
| --- | --- | --- |
| 参数校验失败 / 路径 id 非整数 | 400 | 校验错误信息（多个用 `; ` 拼接） |
| 用户不存在 | 404 | `ID 为 {id} 的用户不存在` |
| 用户名或邮箱重复 | 409 | `用户名或邮箱已存在` |
| 未捕获异常（如数据库错误） | 500 | `服务器内部错误` |
