import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Put,
  Query,
  UseGuards,
  ForbiddenException,
  NotFoundException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JobsService } from './jobs.service';
import { JobDescriptionParserService } from './job-description-parser.service';
import { JobBoardService } from './job-board/job-board.service';
import { ListJobBoardDto } from './job-board/dto/list-job-board.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserRole } from '../../db/schema';
import { CreateJobDto } from './dto/create-job.dto';
import { SaveDraftJobDto } from './dto/save-draft-job.dto';
import { ParseJobDescriptionDto } from './dto/parse-job-description.dto';
import { FindEmployerJobsDto } from './dto/find-employer-jobs.dto';

@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly jobDescriptionParserService: JobDescriptionParserService,
    private readonly jobBoardService: JobBoardService,
  ) {}

  @Get()
  async getActiveJobs() {
    return this.jobsService.findAllActive();
  }

  // Declared before ':id' so 'board' is not read as a job id.
  @Get('board')
  @UseGuards(OptionalJwtAuthGuard)
  async getJobBoard(@CurrentUser() user: any, @Query() query: ListJobBoardDto) {
    return this.jobBoardService.listPage(
      user?.role === UserRole.JOB_SEEKER
        ? {
            profileId: user.profileId,
            title: user.title ?? null,
            brief: user.brief ?? null,
          }
        : null,
      query,
    );
  }

  @Get('board/options')
  async getJobBoardOptions() {
    return this.jobBoardService.filterOptions();
  }

  // Declared before ':id' so the static path is not read as a job id.
  @Get('role-options')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async getRoleOptions() {
    return this.jobsService.getRoleOptions();
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async getMyJobs(@CurrentUser() user: any, @Query() query: FindEmployerJobsDto) {
    return this.jobsService.findByEmployer(user.profileId, query);
  }

  @Get(':id')
  async getJobById(@Param('id') id: string) {
    return this.jobsService.findById(id);
  }

  @Get(':id/with-simulation')
  async getJobWithSimulation(@Param('id') id: string) {
    return this.jobsService.findByIdWithSimulation(id);
  }

  @Get(':id/task-review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async getTaskReviewStatus(@Param('id') id: string, @CurrentUser() user: any) {
    return this.jobsService.getTaskReviewStatus(id, user.profileId);
  }

  @Post('parse-description')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async parseDescription(@Body() dto: ParseJobDescriptionDto) {
    return this.jobDescriptionParserService.parse(dto.rawText);
  }

  @Post('draft')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async saveDraft(@CurrentUser() user: any, @Body() dto: SaveDraftJobDto) {
    return this.jobsService.saveDraft(user.profileId, dto);
  }

  @Patch('draft/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async updateDraft(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: SaveDraftJobDto,
  ) {
    return this.jobsService.saveDraft(user.profileId, dto, id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async createJob(@CurrentUser() user: any, @Body() dto: CreateJobDto) {
    return this.jobsService.saveDetails(user.profileId, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async updateJob(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: CreateJobDto,
  ) {
    return this.jobsService.saveDetails(user.profileId, dto, id);
  }

  @Patch(':id/close')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER)
  async closeJob(@Param('id') id: string, @CurrentUser() user: any) {
    return this.jobsService.closeJob(id, user.profileId);
  }

  @Put(':id/publish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER, UserRole.ADMIN)
  async publishJob(@Param('id') id: string, @CurrentUser() user: any) {
    const job = await this.jobsService.findById(id);
    if (!job) {
      throw new NotFoundException('Job not found');
    }
    if (user.role !== UserRole.ADMIN && job.employerId !== user.profileId) {
      throw new ForbiddenException('You may only publish your own jobs');
    }
    return this.jobsService.publishJob(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.EMPLOYER, UserRole.ADMIN)
  async deleteJob(@Param('id') id: string, @CurrentUser() user: any) {
    return this.jobsService.deleteJob(id, user.profileId, user.role);
  }
}
