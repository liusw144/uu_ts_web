import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { Result, ResultHelper } from '../result.js';

/**
 * 全局响应拦截器：把 Controller 返回的任意业务数据统一包装成 Result 结构。
 *
 * 之后 Controller 只需要关心返回纯业务数据（如 User、数组、分页对象），
 * 不必每个方法都手写 { code, message, data }，避免重复代码。
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, Result<T>> {
  intercept(context: ExecutionContext, next: CallHandler): Observable<Result<T>> {
    return next.handle().pipe(
      map((data) => {
        // 若业务已返回标准 Result 结构，不再重复包装（幂等保护）
        if (
          data &&
          typeof data === 'object' &&
          'code' in data &&
          'message' in data &&
          'data' in data
        ) {
          return data as Result<T>;
        }
        return ResultHelper.success(data);
      }),
    );
  }
}
