import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { Logger, PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

describe('UsersController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    // 关闭 pino 输出，避免测试日志刷屏（PinoLogger.root 是静态根 logger，可同步访问）
    PinoLogger.root.level = 'silent';

    app = moduleFixture.createNestApplication({ bufferLogs: true });
    app.useLogger(app.get(Logger));
    // 与 main.ts 使用同一套装配（helmet、compression、ValidationPipe、ResponseInterceptor）
    configureApp(app);
    await app.init();
  });

  it('/health (GET) 返回统一格式且数据库状态为 up，HTTP 200', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect((res) => {
        expect(res.body.code).toBe(0);
        expect(res.body.data.status).toBe('ok');
        expect(res.body.data.details.database.status).toBe('up');
      });
  });

  it('/users (GET) 返回统一格式 + 分页结构，HTTP 200', () => {
    return request(app.getHttpServer())
      .get('/users')
      .expect(200)
      .expect((res) => {
        expect(res.body.code).toBe(0);
        expect(res.body.message).toBe('success');
        expect(Array.isArray(res.body.data.list)).toBe(true);
        expect(typeof res.body.data.total).toBe('number');
        expect(typeof res.body.data.page).toBe('number');
        expect(typeof res.body.data.pageSize).toBe('number');
        expect(typeof res.body.data.totalPages).toBe('number');
      });
  });

  it('/users (POST) 非法邮箱返回统一错误格式，HTTP 400', () => {
    return request(app.getHttpServer())
      .post('/users')
      .send({ username: 'test', email: 'not-an-email' })
      .expect(400)
      .expect((res) => {
        expect(res.body.code).toBe(400);
        expect(res.body.data).toBeNull();
        expect(res.body.message).toBeTruthy();
      });
  });

  it('/users/:id (GET) 不存在的用户返回统一错误格式，HTTP 404', () => {
    return request(app.getHttpServer())
      .get('/users/999999')
      .expect(404)
      .expect((res) => {
        expect(res.body.code).toBe(404);
        expect(res.body.data).toBeNull();
      });
  });


  it('/users/:id (PATCH) 用户名或邮箱与其他用户重复返回统一错误格式，HTTP 409', async () => {
    const suffix = Date.now();
    const usernameA = `todo01_a_${suffix}`;
    const usernameB = `todo01_b_${suffix}`;
    const emailA = `${usernameA}@example.com`;
    const emailB = `${usernameB}@example.com`;

    const resA = await request(app.getHttpServer())
      .post('/users')
      .send({ username: usernameA, email: emailA })
      .expect(201);
    const resB = await request(app.getHttpServer())
      .post('/users')
      .send({ username: usernameB, email: emailB })
      .expect(201);

    try {
      await request(app.getHttpServer())
        .patch(`/users/${resB.body.data.id}`)
        .send({ username: usernameA })
        .expect(409)
        .expect((res) => {
          expect(res.body.code).toBe(409);
          expect(res.body.message).toBe('用户名或邮箱已存在');
          expect(res.body.data).toBeNull();
        });

      await request(app.getHttpServer())
        .patch(`/users/${resB.body.data.id}`)
        .send({ email: emailA })
        .expect(409)
        .expect((res) => {
          expect(res.body.code).toBe(409);
          expect(res.body.message).toBe('用户名或邮箱已存在');
        });

      // 更新自身且保持原值不应被判定为冲突
      await request(app.getHttpServer())
        .patch(`/users/${resA.body.data.id}`)
        .send({ username: usernameA, email: emailA, nickname: 'self' })
        .expect(200);
    } finally {
      await request(app.getHttpServer()).delete(`/users/${resA.body.data.id}`);
      await request(app.getHttpServer()).delete(`/users/${resB.body.data.id}`);
    }
  });


  it('/users/batch/* (PATCH) 调整后年龄为负的记录不会被更新', async () => {
    const suffix = Date.now();
    const usernameLow = `todo02_low_${suffix}`;
    const usernameNormal = `todo02_normal_${suffix}`;

    const resLow = await request(app.getHttpServer())
      .post('/users')
      .send({ username: usernameLow, email: `${usernameLow}@example.com`, age: 3 })
      .expect(201);
    const resNormal = await request(app.getHttpServer())
      .post('/users')
      .send({ username: usernameNormal, email: `${usernameNormal}@example.com`, age: 10 })
      .expect(201);
    const lowId = resLow.body.data.id;
    const normalId = resNormal.body.data.id;

    try {
      // QueryBuilder 版本：age=3 调整后为 -2 应被跳过，age=10 -> 5
      await request(app.getHttpServer())
        .patch('/users/batch/adjust-age')
        .send({ ids: [lowId, normalId], delta: -5, maxAge: 30 })
        .expect(200)
        .expect((res) => {
          expect(res.body.data.affected).toBe(1);
          expect(res.body.data.users.map((u: { age: number }) => u.age)).toEqual([3, 5]);
        });

      // 原生 SQL 版本：两条记录调整后都为负，均不更新
      await request(app.getHttpServer())
        .patch('/users/batch/adjust-age-raw')
        .send({ ids: [lowId, normalId], delta: -10, maxAge: 30 })
        .expect(200)
        .expect((res) => {
          expect(res.body.data.affectedRows).toBe(0);
          expect(res.body.data.users.map((u: { age: number }) => u.age)).toEqual([3, 5]);
          expect(res.body.data.sql).toBeUndefined();
          expect(res.body.data.params).toBeUndefined();
        });

      // 原生 SQL 版本正常更新，且响应不回显 SQL 语句与参数
      await request(app.getHttpServer())
        .patch('/users/batch/adjust-age-raw')
        .send({ ids: [lowId, normalId], delta: 1, maxAge: 30 })
        .expect(200)
        .expect((res) => {
          expect(res.body.data.affectedRows).toBe(2);
          expect(res.body.data.users.map((u: { age: number }) => u.age)).toEqual([4, 6]);
          expect(res.body.data.sql).toBeUndefined();
          expect(res.body.data.params).toBeUndefined();
        });
    } finally {
      await request(app.getHttpServer()).delete(`/users/${lowId}`);
      await request(app.getHttpServer()).delete(`/users/${normalId}`);
    }
  });

  it('应用安全响应头与压缩协商已启用', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect((res) => {
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
        expect(res.headers['content-security-policy']).toBeTruthy();
        expect(String(res.headers.vary ?? '')).toContain('Accept-Encoding');
      });
  });

  it('/users (POST) 包含未声明字段返回统一错误格式，HTTP 400', () => {
    return request(app.getHttpServer())
      .post('/users')
      .send({ username: 'test', email: 'test@example.com', extra: true })
      .expect(400)
      .expect((res) => {
        expect(res.body.code).toBe(400);
        expect(res.body.data).toBeNull();
      });
  });

  it('/users 完整 CRUD 流程：创建、冲突、详情、更新、删除均符合约定', async () => {
    const suffix = Date.now();
    const username = `crud_${suffix}`;
    const email = `${username}@example.com`;
    let createdId: number | undefined;

    try {
      const created = await request(app.getHttpServer())
        .post('/users')
        .send({ username, email, nickname: 'N1', age: 20 })
        .expect(201);
      expect(created.body.data).toMatchObject({ username, email, nickname: 'N1', age: 20 });
      createdId = created.body.data.id;

      // 重复用户名创建返回 409
      await request(app.getHttpServer())
        .post('/users')
        .send({ username, email: `${username}_2@example.com` })
        .expect(409)
        .expect((res) => {
          expect(res.body.code).toBe(409);
          expect(res.body.message).toBe('用户名或邮箱已存在');
        });

      // 详情
      const detail = await request(app.getHttpServer())
        .get(`/users/${createdId}`)
        .expect(200);
      expect(detail.body.data.username).toBe(username);

      // 更新
      const updated = await request(app.getHttpServer())
        .patch(`/users/${createdId}`)
        .send({ nickname: 'N2', age: 21 })
        .expect(200);
      expect(updated.body.data).toMatchObject({ nickname: 'N2', age: 21 });

      // 删除
      const removed = await request(app.getHttpServer())
        .delete(`/users/${createdId}`)
        .expect(200);
      expect(removed.body.data).toEqual({ deleted: true, id: createdId });
      createdId = undefined;

      // 删除后查询返回 404
      await request(app.getHttpServer())
        .get(`/users/${removed.body.data.id}`)
        .expect(404);
    } finally {
      if (createdId !== undefined) {
        await request(app.getHttpServer()).delete(`/users/${createdId}`);
      }
    }
  });

  afterEach(async () => {
    await app.close();
  });
});
