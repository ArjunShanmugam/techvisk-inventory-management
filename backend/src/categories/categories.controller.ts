import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { CategoriesService, CategoryRecord } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @Roles('employee', 'manager', 'admin')
  findAll(): Promise<CategoryRecord[]> {
    return this.categoriesService.findAll();
  }

  @Post()
  @Roles('manager', 'admin')
  create(@Body() dto: CreateCategoryDto): Promise<CategoryRecord> {
    return this.categoriesService.create(dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ deleted: true; id: number }> {
    return this.categoriesService.remove(id);
  }
}
