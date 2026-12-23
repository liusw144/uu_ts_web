import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateUserDto } from './create-user.dto.js';

async function validateDto(plain: Record<string, unknown>) {
  const dto = plainToInstance(CreateUserDto, plain);
  return validate(dto, { whitelist: true, forbidNonWhitelisted: true });
}

describe('CreateUserDto', () => {
  it('必填字段合法时通过校验（nickname、age 可选）', async () => {
    const errors = await validateDto({ username: 'alice', email: 'alice@example.com' });
    expect(errors).toHaveLength(0);
  });

  it('完整字段合法时通过校验', async () => {
    const errors = await validateDto({
      username: 'alice',
      email: 'alice@example.com',
      nickname: 'Alice',
      age: 25,
    });
    expect(errors).toHaveLength(0);
  });

  it('非法邮箱、空用户名、年龄越界均返回校验错误', async () => {
    const errors = await validateDto({ username: '', email: 'not-an-email', age: 200 });
    expect(errors.map((e) => e.property).sort()).toEqual(['age', 'email', 'username']);
  });

  it('包含未声明字段时被拒绝', async () => {
    const errors = await validateDto({
      username: 'alice',
      email: 'alice@example.com',
      extra: true,
    });
    expect(errors.map((e) => e.property)).toContain('extra');
  });
});
