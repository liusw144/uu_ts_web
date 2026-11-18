import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    // 全局配置模块，读取 .env
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    // 日志模块：pino 结构化日志 + 自动访问日志
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const isPretty = configService.get<string>('LOG_PRETTY', 'true') === 'true';
        return {
          pinoHttp: {
            // 日志级别由环境变量控制
            level: configService.get<string>('LOG_LEVEL', 'info'),
            // 开发环境用 pino-pretty 彩色输出；生产环境输出 JSON（不配置 transport）
            transport: isPretty
              ? {
                  target: 'pino-pretty',
                  options: {
                    colorize: true,
                    translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
                    ignore: 'pid,hostname',
                    singleLine: false,
                  },
                }
              : undefined,
            // 为每个请求生成 traceId：优先用上游传来的 X-Request-Id，否则生成 UUID
            genReqId: (req) =>
              (req.headers['x-request-id'] as string) || randomUUID(),
            // 敏感信息脱敏：密码、token、cookie、授权头不写入日志
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'password',
                'email',
              ],
              censor: '[REDACTED]',
            },
            // 用 traceId 作为请求日志里的 reqId 字段名
            customAttributeKeys: { reqId: 'traceId' },
          },
        };
      },
    }),
    // TypeORM 连接本地 MySQL
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'mysql',
        host: configService.get<string>('DB_HOST', '127.0.0.1'),
        port: configService.get<number>('DB_PORT', 3306),
        username: configService.get<string>('DB_USER', 'root'),
        password: configService.get<string>('DB_PASSWORD', 'root'),
        database: configService.get<string>('DB_NAME', 'nestjs_crud'),
        autoLoadEntities: true,
        synchronize: configService.get<string>('DB_SYNCHRONIZE', 'true') === 'true',
        timezone: '+08:00',
      }),
    }),
    UsersModule,
  ],
  providers: [
    // 全局异常过滤器走 DI，才能注入 PinoLogger
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
