import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';

/**
 * 根据环境变量构造 TypeORM 连接配置。
 * 应用运行时由 AppModule 调用（自动加载实体）；CLI 迁移由 database/data-source.ts 复用。
 */
export function createDatabaseOptions(
  env: NodeJS.ProcessEnv = process.env,
): DataSourceOptions {
  return {
    type: 'mysql',
    host: env.DB_HOST ?? '127.0.0.1',
    port: Number(env.DB_PORT ?? 3306),
    username: env.DB_USER ?? 'root',
    password: env.DB_PASSWORD ?? 'root',
    database: env.DB_NAME ?? 'nestjs_crud',
    synchronize: (env.DB_SYNCHRONIZE ?? 'true') === 'true',
    timezone: '+08:00',
    migrations: [
      join(import.meta.dirname, '..', 'database', 'migrations', '*.[jt]s'),
    ],
  };
}
