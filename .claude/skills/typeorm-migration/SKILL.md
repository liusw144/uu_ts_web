---
name: typeorm-migration
description: 在当前 uu_ts_web 项目中修改实体/表结构并生成、验证 TypeORM 迁移时使用。覆盖 database.config.ts、data-source.ts、migration:generate/show/run/revert 脚本、临时库验证、ESM 类型导入与文档同步。
---

# TypeORM 迁移工作流

适用于修改 `src/modules/**/entities/*.entity.ts`、新增实体/表/索引，或需要生成、审查、验证 TypeORM migration 的场景。TypeORM 版本为 1.x，请按本文件与 `AGENTS.md` 的约定执行。

## 1. 关键配置

- 应用连接配置：`src/config/database.config.ts` 的 `createDatabaseOptions()`（读取 `.env` 中的 `DB_*` 变量）。
- CLI 专用数据源：`src/database/data-source.ts`
  - 通过 `import 'dotenv/config'` 加载根目录 `.env`；
  - 强制 `synchronize: false`；
  - 实体扫描 `src/modules/**/*.entity.{ts,js}`；
  - 迁移目录 `src/database/migrations/*.[jt]s`。
- 迁移文件目录：`src/database/migrations/`，现有初始迁移 `1798024392414-InitSchema.ts`。
- npm 脚本（均先 `nest build`，CLI 指向 `dist/database/data-source.js`）：
  ```powershell
  npm run migration:show
  npm run migration:generate -- src/database/migrations/<Name>
  npm run migration:run
  npm run migration:revert
  ```
- `dotenv/config` 不会覆盖已存在的进程环境变量，因此可用 `DB_NAME` 临时指向验证库。

## 2. 前置检查

1. 阅读 `AGENTS.md` 与实体/需求文档，确认只做了预期的 schema 变更。
2. 类型约定：实体可空字段使用 `nullable: true` + 普通类型声明，不要写 `string | null` 联合类型（TypeORM 反射为 Object 会导致 MySQL 报错）。
3. 不要直接启用 `DB_SYNCHRONIZE=true` 作为生产方案；生产环境必须 `DB_SYNCHRONIZE=false` 并使用 migration。

## 3. 生成迁移

开发库可能开启了 `DB_SYNCHRONIZE=true`，此时库结构已与实体一致，直接 `migration:generate` 会得到空差异。推荐在临时库上基于“上一个迁移状态”生成差异：

```powershell
# 1) 创建临时库（可用 mysql 客户端或以 mysql2 脚本连接本地 MySQL）
#    例如数据库名：uu_ts_web_migrate_scratch

# 2) 先把现有迁移跑到临时库，使其处于“上一个迁移”状态
$env:DB_NAME = 'uu_ts_web_migrate_scratch'
$env:DB_SYNCHRONIZE = 'false'
npm run migration:run

# 3) 对比临时库与当前实体，生成新迁移
npm run migration:generate -- src/database/migrations/AddXxxField
```

注意：

- 若需要从空库生成基线迁移，步骤 2 可跳过（当前仓库已有 `InitSchema`）。
- 迁移文件由 `src/database/data-source.ts` 中的 `entities`/`migrations` 路径驱动；生成后检查文件确实位于 `src/database/migrations/`。
- 生成后执行格式化：
  ```powershell
  npx prettier --write "src/database/migrations/*.ts"
  ```
- **ESM/Vitest 兼容（必须）**：CLI 生成的文件默认是 `import { MigrationInterface, QueryRunner } from "typeorm";`，但这两个是类型，Vitest 加载迁移时会报 `does not provide an export named 'MigrationInterface'`。请改为：
  ```ts
  import type { MigrationInterface, QueryRunner } from 'typeorm';
  ```
  并确认使用单引号风格（prettier 会处理）。

## 4. 审查迁移内容

- 核对 `up()` 与 `down()` 是否对称、可回滚。
- 确认索引、唯一约束、默认值、注释与实体定义一致。
- 数据迁移需考虑已有数据（新增非空列要提供默认值或先回填）。
- 不要在迁移中写死库名；不要提交临时调试 SQL。

## 5. 验证

在临时空库上完整验证：

```powershell
# 重新创建/清空临时库后：
$env:DB_NAME = 'uu_ts_web_migrate_scratch'
$env:DB_SYNCHRONIZE = 'false'
npm run migration:run
npm run migration:show
npm run migration:revert   # 可选：验证 down() 可回滚
npm run migration:run
```

- 查询临时库确认表/列/索引与实体一致（`SHOW TABLES`、`SHOW COLUMNS FROM <table>`、`SHOW INDEX FROM <table>`）。
- 验证完成后**删除临时库**，并清除当前终端的 `$env:DB_NAME` / `$env:DB_SYNCHRONIZE` 临时变量，避免影响后续命令。
- 别忘了迁移会被应用启动加载（`database.config.ts` 中包含迁移路径），请运行：
  ```powershell
  npm run build
  npm run lint
  npm run test
  npm run test:e2e
  ```

## 6. 文档与收尾

- 若表结构变化影响业务规则，更新 `docs/requirements/<module>.md` 的数据模型/功能需求。
- 若迁移流程或配置变化，同步更新 `docs/requirements/platform.md` 的 NFR-DB-01、`AGENTS.md` 与 `README.md` 的迁移说明。
- 提交前确认没有把临时库名、本地 `.env` 或凭据带入版本库。

## 禁止事项

- 禁止在生产环境依赖 `DB_SYNCHRONIZE=true`。
- 禁止手改已提交迁移文件来“修复”已应用的迁移，应新增迁移。
- 禁止保留 `import { MigrationInterface ... }` 的值导入；必须用 `import type`。
- 禁止在迁移中拼接未转义的用户输入。
