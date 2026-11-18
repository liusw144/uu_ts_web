import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ResultHelper } from '../result.js';

/**
 * 全局异常过滤器：捕获所有未被处理的异常，统一包装成 Result 结构返回，
 * 同时用 pino 记录结构化错误日志（含堆栈、请求信息，并自动带上 traceId）。
 *
 * 通过 APP_FILTER 在 AppModule 注册，从而支持依赖注入 PinoLogger。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @InjectPinoLogger(AllExceptionsFilter.name)
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status: number;
    let message: string;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      // ValidationPipe 的错误响应是对象，message 可能是数组（多个字段错误）
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else {
        const obj = exceptionResponse as Record<string, unknown>;
        const rawMessage = obj.message ?? exception.message;
        // 统一归一化为字符串：数组用 "; " 拼接
        message = Array.isArray(rawMessage)
          ? rawMessage.join('; ')
          : String(rawMessage);
      }

      // 4xx 业务可预期错误用 warn；5xx 用 error
      const level = status >= 500 ? 'error' : 'warn';
      this.logger[level](
        {
          status,
          method: request.method,
          path: request.url,
          message,
          ...(status >= 500 && exception instanceof Error
            ? { err: exception }
            : {}),
        },
        '请求处理失败',
      );
    } else {
      // 非 HttpException（数据库连接失败、代码异常等）按 500 处理
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = '服务器内部错误';
      this.logger.error(
        {
          status,
          method: request.method,
          path: request.url,
          err: exception instanceof Error ? exception : String(exception),
        },
        '未捕获的系统异常',
      );
    }

    response.status(status).json(ResultHelper.fail(status, message));
  }
}
