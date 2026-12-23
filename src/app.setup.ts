import { INestApplication, ValidationPipe } from '@nestjs/common';
import compression from 'compression';
import helmet from 'helmet';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

/**
 * 应用级中间件与全局管道/拦截器装配。
 * main.ts 与 e2e 测试共用，保证测试环境与实际运行行为一致。
 * 异常过滤器通过 AppModule 的 APP_FILTER 注册（需要 DI 注入 PinoLogger）。
 */
export function configureApp(app: INestApplication): void {
  // 安全响应头 + gzip 响应压缩
  app.use(helmet());
  app.use(compression());

  // 全局参数校验：自动校验 DTO、过滤多余字段、转换类型
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 成功响应由拦截器统一包装
  app.useGlobalInterceptors(new ResponseInterceptor());
}
