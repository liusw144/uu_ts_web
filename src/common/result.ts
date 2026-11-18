/**
 * 统一响应结构
 *
 * 所有接口（成功或失败）最终都会返回这个结构，方便前端用一套逻辑解析：
 *   code      —— 业务码：0 表示成功；非 0 表示失败，取值等于 HTTP 状态码
 *   message   —— 提示信息，成功一般为 "success" 或 "操作成功"，失败为错误原因
 *   data      —— 业务数据；失败时为 null
 *   timestamp —— 服务端响应时间（毫秒时间戳）
 */
export interface Result<T = unknown> {
  code: number;
  message: string;
  data: T;
  timestamp: number;
}

/** 统一响应的构造工具，拦截器和异常过滤器共用 */
export class ResultHelper {
  /** 构造成功响应，code 固定为 0 */
  static success<T>(data: T, message = 'success'): Result<T> {
    return { code: 0, message, data, timestamp: Date.now() };
  }

  /** 构造失败响应，code 取 HTTP 状态码 */
  static fail<T = null>(code: number, message: string, data: T = null as T): Result<T> {
    return { code, message, data, timestamp: Date.now() };
  }
}
