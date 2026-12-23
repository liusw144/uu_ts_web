import 'dotenv/config';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { createDatabaseOptions } from '../config/database.config.js';

/**
 * TypeORM CLI 专用数据源（migration:generate / migration:run / migration:revert）。
 * 先加载根目录 .env，再复用应用的数据库配置；CLI 场景强制关闭 synchronize。
 */
export default new DataSource({
  ...createDatabaseOptions(),
  synchronize: false,
  entities: [
    join(import.meta.dirname, '..', 'modules', '**', '*.entity.{ts,js}'),
  ],
});
