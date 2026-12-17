import {
    Body,
    Controller,
    Get,
    Param,
    Patch,
    Post,
    Query,
    Req,
    UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminApiKeyGuard } from './admin-api-key.guard';
import { AdminService } from './admin.service';

type AdminRequest = Request & { adminId?: string };

@Controller('billers')
export class BillerCatalogController {
    constructor(private readonly adminService: AdminService) { }

    @Get()
    async list() {
        const billers = await this.adminService.listActiveCatalog();
        return billers.map((biller) => ({
            code: biller.code,
            name: biller.name,
            services: biller.services.filter((service) => service.active).map((service) => ({
                code: service.code,
                name: service.name,
                serviceType: service.serviceType,
                requiredInputs: service.requiredInputs,
                minAmount: service.minAmount,
                maxAmount: service.maxAmount,
            })),
        }));
    }
}

@Controller('admin')
@UseGuards(AdminApiKeyGuard)
export class AdminController {
    constructor(private readonly adminService: AdminService) { }

    @Get('billers')
    async listBillers() {
        const billers = await this.adminService.listAdminCatalog();
        return billers.map((biller) => ({
            ...billerResponse(biller),
            services: biller.services.map((service) => serviceResponse(service)),
        }));
    }

    @Post('billers')
    async createBiller(@Body() body: unknown, @Req() request: AdminRequest) {
        return billerResponse(
            await this.adminService.createBiller(objectBody(body), actorId(request)),
        );
    }

    @Patch('billers/:id')
    async updateBiller(
        @Param('id') id: string,
        @Body() body: unknown,
        @Req() request: AdminRequest,
    ) {
        return billerResponse(
            await this.adminService.updateBiller(id, objectBody(body), actorId(request)),
        );
    }

    @Post('billers/:id/disable')
    async disableBiller(
        @Param('id') id: string,
        @Body() body: unknown,
        @Req() request: AdminRequest,
    ) {
        return billerResponse(
            await this.adminService.disableBiller(id, objectBody(body).reason, actorId(request)),
        );
    }

    @Post('billers/:billerId/services')
    async createService(
        @Param('billerId') billerId: string,
        @Body() body: unknown,
        @Req() request: AdminRequest,
    ) {
        return serviceResponse(
            await this.adminService.createService(billerId, objectBody(body), actorId(request)),
        );
    }

    @Patch('services/:id')
    async updateService(
        @Param('id') id: string,
        @Body() body: unknown,
        @Req() request: AdminRequest,
    ) {
        return serviceResponse(
            await this.adminService.updateService(id, objectBody(body), actorId(request)),
        );
    }

    @Post('services/:id/disable')
    async disableService(
        @Param('id') id: string,
        @Body() body: unknown,
        @Req() request: AdminRequest,
    ) {
        return serviceResponse(
            await this.adminService.disableService(id, objectBody(body).reason, actorId(request)),
        );
    }

    @Get('config/:key')
    getConfiguration(@Param('key') key: string) {
        return this.adminService.getConfiguration(key);
    }

    @Patch('config/:key')
    updateConfiguration(
        @Param('key') key: string,
        @Body() body: unknown,
        @Req() request: AdminRequest,
    ) {
        const payload = objectBody(body);
        return this.adminService.updateConfiguration(
            key,
            payload.value,
            actorId(request),
            payload.reason,
        );
    }

    @Get('reports/daily')
    getDailyTotals(@Query('date') date: string) {
        return this.adminService.getDailyTotals(date);
    }
}

function objectBody(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return {};
    }
    return value as Record<string, unknown>;
}

function actorId(request: AdminRequest): string {
    return request.adminId ?? 'admin';
}

function billerResponse(biller: {
    id: string;
    code: string;
    name: string;
    active: boolean;
    createdAt: Date;
    updatedAt: Date;
}) {
    return {
        id: biller.id,
        code: biller.code,
        name: biller.name,
        active: biller.active,
        createdAt: biller.createdAt,
        updatedAt: biller.updatedAt,
    };
}

function serviceResponse(service: {
    id: string;
    biller: { id: string; code: string };
    code: string;
    name: string;
    serviceType: string;
    requiredInputs: string[];
    minAmount: string;
    maxAmount: string;
    active: boolean;
}) {
    return {
        id: service.id,
        billerId: service.biller.id,
        billerCode: service.biller.code,
        code: service.code,
        name: service.name,
        serviceType: service.serviceType,
        requiredInputs: service.requiredInputs,
        minAmount: service.minAmount,
        maxAmount: service.maxAmount,
        active: service.active,
    };
}