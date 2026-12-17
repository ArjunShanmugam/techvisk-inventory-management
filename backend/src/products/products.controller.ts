import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/roles.decorator';
import { setCacheHeaders } from '../common/cache-headers.util';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductRecord, ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @Roles('employee', 'manager', 'admin')
  async findAll(
    @Query() query: QueryProductsDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ items: ProductRecord[]; total: number }> {
    const start = process.hrtime.bigint();
    let cacheStatus: 'HIT' | 'MISS' | 'BYPASS' = 'BYPASS';
    const result = await this.productsService.findAll(query, (status) => {
      cacheStatus = status;
    });
    setCacheHeaders(res, cacheStatus, start);
    return result;
  }

  @Get(':id')
  @Roles('employee', 'manager', 'admin')
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProductRecord> {
    const start = process.hrtime.bigint();
    let cacheStatus: 'HIT' | 'MISS' | 'BYPASS' = 'BYPASS';
    const result = await this.productsService.findOne(id, (status) => {
      cacheStatus = status;
    });
    setCacheHeaders(res, cacheStatus, start);
    return result;
  }

  @Post()
  @Roles('manager', 'admin')
  create(@Body() dto: CreateProductDto): Promise<ProductRecord> {
    return this.productsService.create(dto);
  }

  @Patch(':id')
  @Roles('manager', 'admin')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductRecord> {
    return this.productsService.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ deleted: true; id: number }> {
    return this.productsService.remove(id);
  }
}
