import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { BatchAdjustAgeDto } from './batch-adjust-age.dto.js';

async function validateDto(plain: Record<string, unknown>) {
  const dto = plainToInstance(BatchAdjustAgeDto, plain);
  return validate(dto);
}

describe('BatchAdjustAgeDto', () => {
  it('合法参数通过校验（delta 可正可负）', async () => {
    expect(await validateDto({ ids: [1, 2, 3], delta: 2, maxAge: 30 })).toHaveLength(0);
    expect(await validateDto({ ids: [1], delta: -2, maxAge: 0 })).toHaveLength(0);
  });

  it('ids 为空、非整数项、delta/maxAge 非法时返回校验错误', async () => {
    const emptyIds = await validateDto({ ids: [], delta: 1, maxAge: 30 });
    expect(emptyIds.map((e) => e.property)).toContain('ids');

    const badIds = await validateDto({ ids: [1, 1.5], delta: 1, maxAge: 30 });
    expect(badIds.map((e) => e.property)).toContain('ids');

    const badRange = await validateDto({ ids: [1], delta: 1.5, maxAge: 151 });
    expect(badRange.map((e) => e.property).sort()).toEqual(['delta', 'maxAge']);
  });
});
