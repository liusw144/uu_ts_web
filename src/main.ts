import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  // bufferLogs: 缓冲启动期日志，等 pino 接管后再统一输出，避免丢失框架启动日志
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  // 官方推荐：用 nestjs-pino 导出的 Logger（非 request-scoped）全局替换内置 Logger
  app.useLogger(app.get(Logger));

  // 中间件、全局校验管道与响应拦截器
  configureApp(app);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  // 用应用自己的 logger 打启动日志，而不是 console.log（保持日志格式统一）
  const logger = app.get(Logger);
  logger.log('NestJS 应用已启动', 'Bootstrap');
  logger.log(`用户 CRUD 接口: http://localhost:${port}/users`, 'Bootstrap');
}
await bootstrap();
