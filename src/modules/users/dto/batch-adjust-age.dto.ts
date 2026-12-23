import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  Max,
  Min,
} from 'class-validator';

/**
 * 批量调整年龄的请求参数
 * 场景：只对指定 ID 列表中、当前年龄小于 maxAge 的用户做增减
 */
export class BatchAdjustAgeDto {
  @IsArray({ message: 'ids 必须是数组' })
  @ArrayNotEmpty({ message: 'ids 不能为空' })
  @IsInt({ each: true, message: 'ids 中的每一项都必须是整数' })
  @Type(() => Number)
  ids: number[];

  @IsInt({ message: 'delta 必须是整数' })
  @Type(() => Number)
  delta: number;

  @IsInt({ message: 'maxAge 必须是整数' })
  @Min(0, { message: 'maxAge 不能小于 0' })
  @Max(150, { message: 'maxAge 不能大于 150' })
  @Type(() => Number)
  maxAge: number;
}
