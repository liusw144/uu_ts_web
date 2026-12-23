import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { FindOptionsWhere, In, Not, Repository } from 'typeorm';
import { PaginatedData, PaginationDto } from '../../common/dto/pagination.dto.js';
import { BatchAdjustAgeDto } from './dto/batch-adjust-age.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { User } from './entities/user.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    // 注入带上下文的 pino logger；pino-http 已把 traceId 绑定进请求上下文，
    // 因此这里打的日志会自动带上同一个 traceId，可与访问日志关联
    @InjectPinoLogger(UsersService.name)
    private readonly logger: PinoLogger,
  ) {}

  /** 新增用户 */
  async create(createUserDto: CreateUserDto): Promise<User> {
    // 检查用户名或邮箱是否已存在
    const existing = await this.usersRepository.findOne({
      where: [
        { username: createUserDto.username },
        { email: createUserDto.email },
      ],
    });
    if (existing) {
      // warn：业务可预期的失败，不算系统错误
      this.logger.warn({ username: createUserDto.username }, '创建用户失败：用户名或邮箱已存在');
      throw new ConflictException('用户名或邮箱已存在');
    }
    const user = this.usersRepository.create(createUserDto);
    const saved = await this.usersRepository.save(user);
    // info：关键业务事件，结构化字段放第一个参数，消息放第二个
    this.logger.info({ userId: saved.id, username: saved.username }, '创建用户成功');
    return saved;
  }

  /** 分页查询用户列表 */
  async findAll(pagination: PaginationDto): Promise<PaginatedData<User>> {
    const { page, pageSize } = pagination;
    // findAndCount 一次查询同时返回当前页数据和总条数
    const [list, total] = await this.usersRepository.findAndCount({
      order: { id: 'ASC' },
      skip: (page - 1) * pageSize, // 跳过的条数
      take: pageSize, // 每页条数
    });
    // debug：调试细节，生产环境 LOG_LEVEL=info 时不会输出
    this.logger.debug({ page, pageSize, total }, '分页查询用户');

    return {
      list,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /** 按 ID 查询单个用户 */
  async findOne(id: number): Promise<User> {
    const user = await this.usersRepository.findOneBy({ id });
    if (!user) {
      this.logger.warn({ userId: id }, '查询用户失败：用户不存在');
      throw new NotFoundException(`ID 为 ${id} 的用户不存在`);
    }
    return user;
  }

  /** 更新用户 */
  async update(id: number, updateUserDto: UpdateUserDto): Promise<User> {
    const user = await this.findOne(id);

    // 唯一性预检查：只比较其他用户，避免与自己冲突；用户名和邮箱分别检查
    const conflictWhere: FindOptionsWhere<User>[] = [];
    if (updateUserDto.username !== undefined) {
      conflictWhere.push({ username: updateUserDto.username, id: Not(id) });
    }
    if (updateUserDto.email !== undefined) {
      conflictWhere.push({ email: updateUserDto.email, id: Not(id) });
    }
    if (conflictWhere.length > 0) {
      const conflict = await this.usersRepository.findOne({
        where: conflictWhere,
      });
      if (conflict) {
        this.logger.warn(
          { userId: id, username: updateUserDto.username, email: updateUserDto.email },
          '更新用户失败：用户名或邮箱已存在',
        );
        throw new ConflictException('用户名或邮箱已存在');
      }
    }

    this.usersRepository.merge(user, updateUserDto);
    const saved = await this.usersRepository.save(user);
    this.logger.info({ userId: saved.id, changedFields: Object.keys(updateUserDto) }, '更新用户成功');
    return saved;
  }

  /** 删除用户 */
  async remove(id: number): Promise<{ deleted: boolean; id: number }> {
    const user = await this.findOne(id);
    await this.usersRepository.remove(user);
    this.logger.info({ userId: id }, '删除用户成功');
    return { deleted: true, id };
  }

  /**
   * 复杂更新：按条件批量调整年龄
   *
   * 与简单的 save() 不同，这里用 QueryBuilder 直接生成一条带 WHERE 的 UPDATE：
   *   UPDATE users SET age = age + ?, updatedAt = NOW()
   *   WHERE id IN (?, ?, ...) AND age < ? AND age + ? >= 0
   *
   * 关键点：
   *   1. set() 里用 SQL 表达式 `age + :delta` 做自增，而不是先查出来再逐个 save（避免竞态）；
   *   2. whereInIds + andWhere 组合出复合条件，只有 age < maxAge 的记录才会被更新；
   *   3. 整个操作放在事务里，保证多条记录要么全成功要么全回滚。
   *
   * @returns 实际被更新的行数，以及更新后的用户列表
   */
  async batchAdjustAge(dto: BatchAdjustAgeDto) {
    const { ids, delta, maxAge } = dto;

    return this.usersRepository.manager.transaction(async (manager) => {
      // 用 QueryBuilder 构造条件更新，参数全部用占位符绑定，防止 SQL 注入
      const result = await manager
        .getRepository(User)
        .createQueryBuilder()
        .update(User)
        .set({
          age: () => `age + :delta`, // SQL 表达式：在数据库层面做加法
        })
        .whereInIds(ids)
        .andWhere('age < :maxAge') // 只更新年龄小于阈值的用户
        .andWhere('age + :delta >= 0') // 下限保护：调整后年龄不能为负
        .setParameters({ delta, maxAge })
        .execute();

      // 事务内重新查询更新后的结果，方便调用方核对
      const updated = await manager.getRepository(User).find({
        where: { id: In(ids) },
        order: { id: 'ASC' },
      });

      this.logger.info(
        { affected: result.affected ?? 0, requested: ids.length, delta, maxAge },
        '批量调整年龄完成',
      );

      return {
        message: '批量调整完成',
        // affected 是真正被 UPDATE 影响的行数（不满足 age < maxAge 或 age + delta >= 0 的不会被更新）
        affected: result.affected ?? 0,
        requestedIds: ids,
        users: updated,
      };
    });
  }

  /**
   * 复杂更新（原生 SQL 版本）：与上一个是等价写法，便于对比学习
   *
   * 直接写 SQL 字符串，用 ? 占位符传参（mysql2 会自动转义），同样只更新满足条件的记录，
   * 并在事务内执行与重新查询；不向调用方回显 SQL 语句与参数，避免泄露实现细节。
   * 生产环境优先推荐上面的 QueryBuilder：类型安全、字段名重构时不易写错。
   */
  async batchAdjustAgeRaw(dto: BatchAdjustAgeDto) {
    const { ids, delta, maxAge } = dto;

    // 根据 id 数量动态生成占位符 (?, ?, ?)，避免拼接用户数据造成注入
    const placeholders = ids.map(() => '?').join(', ');
    const sql =
      `UPDATE users SET age = age + ?, updatedAt = NOW() ` +
      `WHERE id IN (${placeholders}) AND age < ? AND age + ? >= 0`;
    const params = [delta, ...ids, maxAge, delta];

    return this.usersRepository.manager.transaction(async (manager) => {
      // query() 直接执行原生 SQL，返回驱动层结果（含 affectedRows 等）
      const rawResult = await manager.query(sql, params);
      // 事务内重新查询更新后的结果，方便调用方核对
      const updated = await manager.getRepository(User).find({
        where: { id: In(ids) },
        order: { id: 'ASC' },
      });

      this.logger.info(
        { affectedRows: rawResult?.affectedRows ?? 0, changedRows: rawResult?.changedRows ?? 0 },
        '原生 SQL 批量调整年龄完成',
      );

      return {
        message: '原生 SQL 批量调整完成',
        affectedRows: rawResult?.affectedRows ?? 0,
        changedRows: rawResult?.changedRows ?? 0,
        users: updated,
      };
    });
  }
}
