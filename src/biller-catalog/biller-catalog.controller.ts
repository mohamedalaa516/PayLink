import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { BillerCatalogService } from './biller-catalog.service';
import type {
  BillerEntity,
  BillerServiceEntity,
  RuntimePolicyConfig,
} from './biller-catalog.types';
import {
  CreateBillerRequestDto,
  CreateBillerServiceRequestDto,
  UpdateBillerRequestDto,
  UpdateBillerServiceRequestDto,
  UpdateRuntimePolicyRequestDto,
} from './dto/biller-catalog.dto';

@ApiTags('biller-catalog')
@ApiBearerAuth('JWT')
@Controller('catalog/billers')
export class BillerCatalogController {
  constructor(private readonly catalogService: BillerCatalogService) {}

  @Get()
  @ApiOperation({
    summary: 'Browse billers and services in the catalog (FR-7)',
  })
  @ApiQuery({
    name: 'includeDisabled',
    required: false,
    description: 'Set to "false" to list only active billers',
    example: 'false',
  })
  @ApiOkResponse({ description: 'Biller catalog list returned' })
  listBillers(
    @Query('includeDisabled') includeDisabled?: string,
  ): BillerEntity[] {
    return this.catalogService.listBillers(includeDisabled !== 'false');
  }

  @Get(':code')
  @ApiOperation({ summary: 'Get a single biller by code (FR-7)' })
  @ApiParam({ name: 'code', example: 'ELECTROCO' })
  @ApiOkResponse({ description: 'Biller details returned' })
  getBiller(@Param('code') code: string): BillerEntity {
    return this.catalogService.getBillerByCode(code);
  }

  @Post()
  @ApiOperation({ summary: 'Add a new biller to the catalog (Admin, FR-6)' })
  @ApiBody({ type: CreateBillerRequestDto })
  @ApiCreatedResponse({ description: 'Biller created' })
  createBiller(@Body() dto: CreateBillerRequestDto): BillerEntity {
    return this.catalogService.createBiller(dto);
  }

  @Patch(':code')
  @ApiOperation({
    summary: 'Edit or enable/disable an existing biller (Admin, FR-6)',
  })
  @ApiParam({ name: 'code', example: 'ELECTROCO' })
  @ApiBody({ type: UpdateBillerRequestDto })
  @ApiOkResponse({ description: 'Biller updated' })
  updateBiller(
    @Param('code') code: string,
    @Body() dto: UpdateBillerRequestDto,
  ): BillerEntity {
    return this.catalogService.updateBiller(code, dto);
  }

  @Post(':code/services')
  @ApiOperation({
    summary: 'Add a service under a biller with min/max bounds (Admin, FR-6)',
  })
  @ApiParam({ name: 'code', example: 'ELECTROCO' })
  @ApiBody({ type: CreateBillerServiceRequestDto })
  @ApiCreatedResponse({ description: 'Biller service created' })
  addService(
    @Param('code') code: string,
    @Body() dto: CreateBillerServiceRequestDto,
  ): BillerServiceEntity {
    return this.catalogService.addService(code, dto);
  }

  @Patch(':code/services/:serviceCode')
  @ApiOperation({
    summary: 'Update or disable a biller service (Admin, FR-6)',
  })
  @ApiParam({ name: 'code', example: 'ELECTROCO' })
  @ApiParam({ name: 'serviceCode', example: 'ELECTRICITY_BILL' })
  @ApiBody({ type: UpdateBillerServiceRequestDto })
  @ApiOkResponse({ description: 'Biller service updated' })
  updateService(
    @Param('code') code: string,
    @Param('serviceCode') serviceCode: string,
    @Body() dto: UpdateBillerServiceRequestDto,
  ): BillerServiceEntity {
    return this.catalogService.updateService(code, serviceCode, dto);
  }

  @Patch(':code/policy')
  @ApiOperation({
    summary: 'Update fee/limit runtime policy without redeployment (Admin, FR-24)',
  })
  @ApiParam({ name: 'code', example: 'ELECTROCO' })
  @ApiBody({ type: UpdateRuntimePolicyRequestDto })
  @ApiOkResponse({ description: 'Runtime fee and limit policy updated' })
  updatePolicy(
    @Param('code') code: string,
    @Body() dto: UpdateRuntimePolicyRequestDto,
  ): RuntimePolicyConfig {
    return this.catalogService.updateRuntimePolicy(code, dto);
  }
}
