import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

async function bootstrap() {
  // bufferLogs: 缓冲启动期日志，等 pino 接管后再统一输出，避免丢失框架启动日志
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  // 官方推荐：用 nestjs-pino 导出的 Logger（非 request-scoped）全局替换内置 Logger
  app.useLogger(app.get(Logger));

  // 全局参数校验：自动校验 DTO、过滤多余字段、转换类型
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 成功响应由拦截器统一包装；异常过滤器通过 APP_FILTER 在 AppModule 中注册（需 DI）
  app.useGlobalInterceptors(new ResponseInterceptor());

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  // 用应用自己的 logger 打启动日志，而不是 console.log（保持日志格式统一）
  const logger = app.get(Logger);
  logger.log('NestJS 应用已启动', 'Bootstrap');
  logger.log(`用户 CRUD 接口: http://localhost:${port}/users`, 'Bootstrap');
}
await bootstrap();
