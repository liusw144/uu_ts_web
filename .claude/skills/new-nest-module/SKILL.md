---
name: new-nest-module
description: 在当前 uu_ts_web 项目中新增 NestJS 业务模块或接口时使用。按项目约定生成 module/controller/service/dto/entity、模块级 AGENTS.md、需求文档与测试，并遵守 ESM、统一响应、日志、TypeORM 1.x 等规范。
---

# 新增 NestJS 业务模块

在 `uu_ts_web` 中按既有约定新增一个业务模块（或为已有模块新增接口）。开始前先阅读根目录 `AGENTS.md`、`src/common/AGENTS.md`、参考模块 `src/modules/users/` 及对应 `docs/requirements/` 文档。

## 1. 开工前确认

1. 读 `AGENTS.md` 与 `src/common/AGENTS.md`，确认当前约定（ESM `.js` 后缀、统一响应、日志、校验、TypeORM 1.x 注意事项）。
2. 读 `docs/requirements/README.md` 与相关模块需求，确认需求编号和接口边界。
3. 查看 `src/modules/users/` 作为模板，复用 `src/common/` 中的 `Result`、`PaginationDto`、`PaginatedData`、拦截器与异常过滤器。
4. 明确：模块名（kebab-case 目录，单数用于实体）、路由前缀（复数）、字段、校验规则、错误码与需求编号 `FR-<MOD>-NN`。

## 2. 目录与文件

新模块统一放在 `src/modules/<module>/`：

```
src/modules/<module>/
├── AGENTS.md                  # 模块级开发约定（必须填写）
├── <module>.module.ts
├── <module>.controller.ts
├── <module>.service.ts
├── <module>.service.spec.ts   # 单元测试（必须）
├── dto/
│   ├── create-<entity>.dto.ts
│   ├── update-<entity>.dto.ts # PartialType(CreateDto)
│   └── create-<entity>.dto.spec.ts
└── entities/
    └── <entity>.entity.ts
```

- 所有相对导入必须带 `.js` 后缀（ESM），如 `./entities/<entity>.entity.js`。
- 在 `src/app.module.ts` 中导入并注册新模块：
  ```ts
  import { FooModule } from './modules/foo/foo.module.js';
  // imports: [..., FooModule]
  ```

## 3. 各层约定

### Entity

- `@Entity('<table_name>')`，主键 `@PrimaryGeneratedColumn()`，时间列 `@CreateDateColumn` / `@UpdateDateColumn`，列加 `comment`。
- 可空字段使用 `@Column({ nullable: true })` + 普通类型声明，禁止 `string | null` 联合类型。
- 不新增数据库表同步逻辑；若涉及表结构变更，按 `.claude/skills/typeorm-migration/SKILL.md` 生成迁移。

### DTO

- 使用 `class-validator` + `class-transformer`，错误文案用中文。
- 查询参数/数值型请求字段加 `@Type(() => Number)`。
- 更新 DTO 使用 `PartialType(CreateDto)`（来自 `@nestjs/mapped-types`）。
- 校验选项由全局 `ValidationPipe` 统一开启（`whitelist`、`forbidNonWhitelisted`、`transform`），不要在每个 Controller 重复注册。
- DTO 单元测试文件顶部写 `import 'reflect-metadata';`，使用 `plainToInstance` + `validate`。

### Controller

- `@Controller('<plural>')`；每个方法显式声明 `@HttpCode(...)`：POST 创建用 `201`，GET/PATCH/DELETE 用 `200`（DELETE 不用 204，便于携带统一响应体）。
- 路径参数用 `@Param('id', ParseIntPipe)`；静态路径（如 `batch/xxx`）声明在 `:id` 之前，避免被参数路由误匹配。
- 只做参数提取与转发，返回纯业务数据；不要手动拼装 `{ code, message, data }`（由 `ResponseInterceptor` 统一包装）。

### Service

- 构造注入 `@InjectRepository(Entity)` 与 `@InjectPinoLogger(<Service>.name) private readonly logger: PinoLogger`。
- 业务失败抛 Nest 内置异常（`NotFoundException`、`ConflictException` 等），不返回错误码对象。
- 日志格式：结构化字段在前、消息在后，成功 `info`，业务失败 `warn`，调试细节 `debug`。
- 列表查询复用 `PaginationDto` / `PaginatedData<T>`，默认按 `id ASC` 排序。
- 复杂条件更新使用 QueryBuilder + 参数绑定 + 事务（参考 `UsersService.batchAdjustAge`）；原生 SQL 仅作对照且需事务与参数绑定。
- TypeORM 1.x：分页用 `findAndCount`，排序用 `find({ order })`，禁止 `findByIds`；`findBy` 不接收排序参数。

## 4. 测试

- **单元测试**（必须）：与源码同目录 `*.spec.ts`，直接实例化 Service，mock Repository 与 PinoLogger（`vi.fn()`，不是 `jest.fn()`）；覆盖成功路径、业务异常（404/409 等）、分页与复杂更新分支。DTO 测试覆盖合法、非法与多余字段。
- **e2e 测试**：在 `test/app.e2e-spec.ts` 追加用例，复用 `configureApp(app)` 装配；写库用例必须在 `finally` 中删除创建的测试数据；断言统一响应结构、HTTP 状态码与错误 message。
- 运行验证：
  ```powershell
  npm run build
  npm run lint
  npm run test
  npm run test:e2e
  ```

## 5. 文档同步（必须）

1. 新建 `docs/requirements/<module>.md`，结构参考 `docs/requirements/users.md`：概述、数据模型、功能需求（`FR-<MOD>-NN` 编号、优先级、状态、请求/响应、验收标准）、错误码。
2. 更新 `docs/requirements/README.md` 的文档索引与需求总览表。
3. 新建 `src/modules/<module>/AGENTS.md`，写明文件职责、业务规则与模块约定。
4. 更新根 `README.md` 的目录结构与接口一览（如新增了接口）。

## 6. 禁止事项

- 不要省略相对导入的 `.js` 后缀，不要使用 `__dirname`（用 `import.meta.dirname`）。
- 不要用 `app.get(PinoLogger)`；业务日志通过 `@InjectPinoLogger` 注入。
- 不要绕过全局响应拦截器/异常过滤器自行返回响应。
- 不要在 Controller 写业务逻辑，不要把数据库实体直接当请求 DTO。
- 不要提交 `.env`、真实凭据或日志敏感信息。
