import { ConflictException, NotFoundException } from '@nestjs/common';
import type { PinoLogger } from 'nestjs-pino';
import type { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from './entities/user.entity.js';
import { UsersService } from './users.service.js';

function createMocks() {
  const queryBuilder = {
    update: vi.fn(),
    set: vi.fn(),
    whereInIds: vi.fn(),
    andWhere: vi.fn(),
    setParameters: vi.fn(),
    execute: vi.fn(),
  };
  queryBuilder.update.mockReturnValue(queryBuilder);
  queryBuilder.set.mockReturnValue(queryBuilder);
  queryBuilder.whereInIds.mockReturnValue(queryBuilder);
  queryBuilder.andWhere.mockReturnValue(queryBuilder);
  queryBuilder.setParameters.mockReturnValue(queryBuilder);

  const manager = {
    getRepository: vi.fn(),
    query: vi.fn(),
    transaction: vi.fn(),
  };

  const repository = {
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
    findOneBy: vi.fn(),
    findAndCount: vi.fn(),
    find: vi.fn(),
    merge: vi.fn(),
    remove: vi.fn(),
    createQueryBuilder: vi.fn(() => queryBuilder),
    manager,
  };

  manager.getRepository.mockReturnValue(repository);
  manager.transaction.mockImplementation(
    async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager),
  );

  const logger = { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() };

  const service = new UsersService(
    repository as unknown as Repository<User>,
    logger as unknown as PinoLogger,
  );

  return { service, repository, queryBuilder, manager, logger };
}

describe('UsersService', () => {
  let mocks: ReturnType<typeof createMocks>;

  beforeEach(() => {
    mocks = createMocks();
  });

  describe('create', () => {
    it('用户名和邮箱不存在时创建成功并记录日志', async () => {
      const { service, repository, logger } = mocks;
      const dto = { username: 'alice', email: 'alice@example.com', age: 25 };
      repository.findOne.mockResolvedValue(null);
      repository.create.mockReturnValue({ ...dto });
      repository.save.mockResolvedValue({ id: 1, ...dto });

      const result = await service.create(dto);

      expect(result).toEqual({ id: 1, ...dto });
      expect(logger.info).toHaveBeenCalledWith(
        { userId: 1, username: 'alice' },
        '创建用户成功',
      );
    });

    it('用户名或邮箱已存在时抛出 ConflictException', async () => {
      const { service, repository, logger } = mocks;
      repository.findOne.mockResolvedValue({ id: 9, username: 'alice' });

      await expect(
        service.create({ username: 'alice', email: 'alice@example.com' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.save).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('按分页参数查询并返回分页结构', async () => {
      const { service, repository } = mocks;
      const users = [{ id: 1 }, { id: 2 }];
      repository.findAndCount.mockResolvedValue([users, 23]);

      const result = await service.findAll({ page: 2, pageSize: 10 });

      expect(repository.findAndCount).toHaveBeenCalledWith({
        order: { id: 'ASC' },
        skip: 10,
        take: 10,
      });
      expect(result).toEqual({
        list: users,
        total: 23,
        page: 2,
        pageSize: 10,
        totalPages: 3,
      });
    });
  });

  describe('findOne', () => {
    it('用户存在时返回用户', async () => {
      const { service, repository } = mocks;
      repository.findOneBy.mockResolvedValue({ id: 1, username: 'alice' });

      await expect(service.findOne(1)).resolves.toEqual({ id: 1, username: 'alice' });
      expect(repository.findOneBy).toHaveBeenCalledWith({ id: 1 });
    });

    it('用户不存在时抛出 NotFoundException 并记录 warn 日志', async () => {
      const { service, repository, logger } = mocks;
      repository.findOneBy.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toBeInstanceOf(NotFoundException);
      expect(logger.warn).toHaveBeenCalledWith(
        { userId: 999 },
        '查询用户失败：用户不存在',
      );
    });
  });

  describe('update', () => {
    it('更新自己且保持原用户名/邮箱时不应判定为冲突', async () => {
      const { service, repository } = mocks;
      const user = { id: 1, username: 'alice', email: 'alice@example.com', nickname: 'old' };
      repository.findOneBy.mockResolvedValue(user);
      repository.findOne.mockResolvedValue(null);
      repository.merge.mockImplementation((target: User, dto: object) =>
        Object.assign(target, dto),
      );
      repository.save.mockImplementation(async (u: User) => u);

      const result = await service.update(1, {
        username: 'alice',
        email: 'alice@example.com',
        nickname: 'new',
      });

      expect(result.nickname).toBe('new');
      expect(repository.findOne).toHaveBeenCalledWith({
        where: [
          { username: 'alice', id: expect.any(Object) },
          { email: 'alice@example.com', id: expect.any(Object) },
        ],
      });
      expect(repository.save).toHaveBeenCalled();
    });

    it('用户名或邮箱被其他用户占用时抛出 ConflictException', async () => {
      const { service, repository, logger } = mocks;
      repository.findOneBy.mockResolvedValue({ id: 1, username: 'alice', email: 'a@example.com' });
      repository.findOne.mockResolvedValue({ id: 2, username: 'bob' });

      await expect(service.update(1, { username: 'bob' })).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repository.save).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalled();
    });

    it('用户不存在时抛出 NotFoundException', async () => {
      const { service, repository } = mocks;
      repository.findOneBy.mockResolvedValue(null);

      await expect(service.update(999, { nickname: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('删除成功返回 deleted 与 id', async () => {
      const { service, repository } = mocks;
      const user = { id: 1, username: 'alice' };
      repository.findOneBy.mockResolvedValue(user);
      repository.remove.mockResolvedValue(user);

      await expect(service.remove(1)).resolves.toEqual({ deleted: true, id: 1 });
      expect(repository.remove).toHaveBeenCalledWith(user);
    });

    it('用户不存在时抛出 NotFoundException', async () => {
      const { service, repository } = mocks;
      repository.findOneBy.mockResolvedValue(null);

      await expect(service.remove(999)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('batchAdjustAge', () => {
    it('在事务内执行带年龄下限保护的批量更新', async () => {
      const { service, repository, queryBuilder, manager } = mocks;
      queryBuilder.execute.mockResolvedValue({ affected: 1 });
      repository.find.mockResolvedValue([{ id: 1, age: 27 }]);

      const result = await service.batchAdjustAge({ ids: [1, 2], delta: 2, maxAge: 30 });

      expect(manager.transaction).toHaveBeenCalledTimes(1);
      expect(queryBuilder.andWhere).toHaveBeenCalledWith('age < :maxAge');
      expect(queryBuilder.andWhere).toHaveBeenCalledWith('age + :delta >= 0');
      expect(queryBuilder.setParameters).toHaveBeenCalledWith({ delta: 2, maxAge: 30 });
      expect(repository.find).toHaveBeenCalledWith({
        where: { id: expect.any(Object) },
        order: { id: 'ASC' },
      });
      expect(result).toEqual({
        message: '批量调整完成',
        affected: 1,
        requestedIds: [1, 2],
        users: [{ id: 1, age: 27 }],
      });
    });
  });

  describe('batchAdjustAgeRaw', () => {
    it('在事务内执行原生 SQL 且响应不回报 sql 与 params', async () => {
      const { service, repository, manager } = mocks;
      manager.query.mockResolvedValue({ affectedRows: 2, changedRows: 2 });
      repository.find.mockResolvedValue([
        { id: 1, age: 4 },
        { id: 2, age: 6 },
      ]);

      const result = await service.batchAdjustAgeRaw({ ids: [1, 2], delta: 1, maxAge: 30 });

      expect(manager.transaction).toHaveBeenCalledTimes(1);
      expect(manager.query).toHaveBeenCalledWith(
        expect.stringContaining('age + ? >= 0'),
        [1, 1, 2, 30, 1],
      );
      expect(result).toEqual({
        message: '原生 SQL 批量调整完成',
        affectedRows: 2,
        changedRows: 2,
        users: [
          { id: 1, age: 4 },
          { id: 2, age: 6 },
        ],
      });
      expect(result).not.toHaveProperty('sql');
      expect(result).not.toHaveProperty('params');
    });
  });
});
