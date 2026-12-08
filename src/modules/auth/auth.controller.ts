import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { RequestWithContext } from '../../common/types/request-with-context.type';
import { AuthUserRecord } from './auth.repository';
import { AuthService } from './auth.service';
import { AuthResponseDto, AuthUserSummaryDto, SessionResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/reset-password.dto';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { RequestMetadata } from './interfaces/auth-context.interface';

interface RequestWithLocalAuthUser extends Omit<RequestWithContext, 'user'> {
  user: AuthUserRecord;
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ResponseMessage('Registration successful')
  @ApiOperation({ summary: 'Register a new user account' })
  @ApiResponse({ status: 201, type: AuthResponseDto })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: RequestWithContext,
  ): Promise<AuthResponseDto> {
    return this.authService.register(dto, this.extractMeta(req));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(LocalAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ResponseMessage('Login successful')
  @ApiOperation({ summary: 'Authenticate with email and password' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  async login(
    @Body() _dto: LoginDto,
    @Req() req: RequestWithLocalAuthUser,
  ): Promise<AuthResponseDto> {
    return this.authService.login(req.user, this.extractMeta(req));
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ResponseMessage('Tokens refreshed successfully')
  @ApiOperation({ summary: 'Rotate refresh token and issue new access/refresh pair' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: RequestWithContext,
  ): Promise<AuthResponseDto> {
    return this.authService.refreshTokens(dto.refreshToken, this.extractMeta(req));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('Logged out successfully')
  @ApiOperation({ summary: 'Revoke a single refresh token session' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RefreshTokenDto,
    @Req() req: RequestWithContext,
  ): Promise<{ loggedOut: true }> {
    return this.authService.logout(user.id, dto.refreshToken, this.extractMeta(req));
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('All sessions revoked successfully')
  @ApiOperation({ summary: 'Revoke all active refresh token sessions for current user' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ): Promise<{ loggedOutAll: true }> {
    return this.authService.logoutAll(user.id, this.extractMeta(req));
  }

  @Get('sessions')
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('Active sessions retrieved successfully')
  @ApiOperation({ summary: 'List active sessions for current user' })
  @ApiResponse({ status: 200, type: [SessionResponseDto] })
  async listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionResponseDto[]> {
    return this.authService.getActiveSessions(user.id);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('Session revoked successfully')
  @ApiOperation({ summary: 'Revoke a specific session owned by current user' })
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Req() req: RequestWithContext,
  ): Promise<{ revoked: true }> {
    return this.authService.revokeSession(user.id, sessionId, this.extractMeta(req));
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ResponseMessage('If the email exists, a password reset instruction has been queued')
  @ApiOperation({ summary: 'Request a password reset token' })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: RequestWithContext,
  ): Promise<{ accepted: true }> {
    return this.authService.forgotPassword(dto.email, this.extractMeta(req));
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ResponseMessage('Password reset successfully')
  @ApiOperation({ summary: 'Reset password using a valid reset token' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() req: RequestWithContext,
  ): Promise<{ reset: true }> {
    return this.authService.resetPassword(dto, this.extractMeta(req));
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('Password changed successfully')
  @ApiOperation({ summary: 'Change password for authenticated user' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: RequestWithContext,
  ): Promise<{ changed: true }> {
    return this.authService.changePassword(user.id, dto, this.extractMeta(req));
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Email verified successfully')
  @ApiOperation({ summary: 'Verify user email address with token' })
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Req() req: RequestWithContext,
  ): Promise<{ verified: true }> {
    return this.authService.verifyEmail(dto.token, this.extractMeta(req));
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ResponseMessage('If the account is eligible, a verification email has been queued')
  @ApiOperation({ summary: 'Resend email verification token' })
  async resendVerification(
    @Body() dto: ResendVerificationDto,
    @Req() req: RequestWithContext,
  ): Promise<{ sent: true }> {
    return this.authService.resendVerificationEmail(dto.email, this.extractMeta(req));
  }

  @Get('me')
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('Authenticated user profile retrieved successfully')
  @ApiOperation({ summary: 'Get authenticated user profile, roles, and permissions' })
  @ApiResponse({ status: 200, type: AuthUserSummaryDto })
  async me(@CurrentUser() user: AuthenticatedUser): Promise<AuthUserSummaryDto> {
    return this.authService.getCurrentProfile(user);
  }

  private extractMeta(req: {
    ip?: string;
    headers?: Record<string, string | string[] | undefined>;
    correlationId?: string;
  }): RequestMetadata {
    const userAgentHeader = req.headers?.['user-agent'];
    const userAgent = Array.isArray(userAgentHeader) ? userAgentHeader[0] : userAgentHeader;
    return {
      ipAddress: req.ip,
      userAgent,
      correlationId: req.correlationId,
    };
  }
}
