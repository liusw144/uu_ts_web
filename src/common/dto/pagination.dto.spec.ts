import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { PaginationDto } from './pagination.dto.js';

async function validateDto(plain: Record<string, unknown>) {
  const dto = plainToInstance(PaginationDto, plain);
  return { dto, errors: await validate(dto) };
}

describe('PaginationDto', () => {
  it('不传参数时使用默认值 page=1、pageSize=10', async () => {
    const { dto, errors } = await validateDto({});
    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(1);
    expect(dto.pageSize).toBe(10);
  });

  it('合法参数通过校验', async () => {
    const { dto, errors } = await validateDto({ page: 2, pageSize: 100 });
    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject({ page: 2, pageSize: 100 });
  });

  it('page 小于 1、pageSize 超出 1~100 时返回校验错误', async () => {
    const { errors } = await validateDto({ page: 0, pageSize: 101 });
    expect(errors.map((e) => e.property).sort()).toEqual(['page', 'pageSize']);
  });
});
