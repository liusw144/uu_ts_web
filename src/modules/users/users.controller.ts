import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { BatchAdjustAgeDto } from './dto/batch-adjust-age.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** POST /users —— 创建用户，成功返回 201 Created */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  /** GET /users?page=1&pageSize=10 —— 分页用户列表，成功返回 200 */
  @Get()
  @HttpCode(HttpStatus.OK)
  findAll(@Query() pagination: PaginationDto) {
    return this.usersService.findAll(pagination);
  }

  /** GET /users/:id —— 用户详情，成功返回 200，不存在返回 404 */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.findOne(id);
  }

  /** PATCH /users/:id —— 更新用户，成功返回 200，不存在返回 404 */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.update(id, updateUserDto);
  }

  /**
   * DELETE /users/:id —— 删除用户，成功返回 200
   * 这里用 200 而非 204，是为了让响应体能携带统一格式（204 不允许有响应体）。
   * data 部分返回被删除的 id 与删除状态。
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.remove(id);
  }

  /**
   * PATCH /users/batch/adjust-age —— 复杂更新：按条件批量调整年龄（QueryBuilder + 事务）
   * 请求体示例：{"ids":[1,2,3],"delta":2,"maxAge":30}
   * 含义：把 id 为 1/2/3 且当前年龄 < 30 的用户，年龄各加 2
   */
  @Patch('batch/adjust-age')
  batchAdjustAge(@Body() dto: BatchAdjustAgeDto) {
    return this.usersService.batchAdjustAge(dto);
  }

  /** PATCH /users/batch/adjust-age-raw —— 等价的原生 SQL 版本（便于对比学习） */
  @Patch('batch/adjust-age-raw')
  batchAdjustAgeRaw(@Body() dto: BatchAdjustAgeDto) {
    return this.usersService.batchAdjustAgeRaw(dto);
  }
}
