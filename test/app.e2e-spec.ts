import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Logger, PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { ResponseInterceptor } from './../src/common/interceptors/response.interceptor.js';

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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalInterceptors(new ResponseInterceptor());
    // 异常过滤器已通过 AppModule 的 APP_FILTER 注册
    await app.init();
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

  afterEach(async () => {
    await app.close();
  });
});
