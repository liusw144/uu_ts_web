import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

/**
 * 分页查询参数
 * 通过 @Query() 接收，例如 GET /users?page=2&pageSize=5
 * 全局 ValidationPipe 开启了 transform 与 enableImplicitConversion，
 * 这里再用 @Type(() => Number) 显式把查询字符串的 "2" 转成数字 2。
 */
export class PaginationDto {
  @Type(() => Number)
  @IsInt({ message: 'page 必须是整数' })
  @Min(1, { message: 'page 最小为 1' })
  page = 1;

  @Type(() => Number)
  @IsInt({ message: 'pageSize 必须是整数' })
  @Min(1, { message: 'pageSize 最小为 1' })
  @Max(100, { message: 'pageSize 最大为 100' })
  pageSize = 10;
}

/** 分页响应的 data 部分 */
export interface PaginatedData<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
