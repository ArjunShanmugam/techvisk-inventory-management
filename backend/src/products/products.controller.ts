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
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductRecord, ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @Roles('employee', 'manager', 'admin')
  findAll(
    @Query() query: QueryProductsDto,
  ): Promise<{ items: ProductRecord[]; total: number }> {
    return this.productsService.findAll(query);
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
