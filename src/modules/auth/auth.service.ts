import {
  Inject,
  Injectable,
  Logger,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthUsersService } from '../users/auth-users.service';
import { EmployerProfileService } from '../users/employer-profile.service';
import { JobSeekerProfileService } from '../users/job-seeker-profile.service';
import { AdminProfileService } from '../users/admin-profile.service';
import { jobSeekerProfileFields } from '../users/job-seeker-profile-fields';
import { NotificationsService } from '../notifications/notifications.service';
import { CreditLedgerService } from '../credits/credit-ledger.service';
import { UserRole, AuthProvider, users } from '../../db/schema';
import { SignupEmployerDto } from './dto/signup-employer.dto';
import { SignupJobSeekerDto } from './dto/signup-job-seeker.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { DRIZZLE } from '../../db/db.constants';
import type { DrizzleDb } from '../../db/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import Redis from 'ioredis';
import { REDIS } from '../../redis/redis.constants';
import { normalizeEmail } from '../../utils/normalize-email';

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_VERIFICATION_COOLDOWN_MS = 60 * 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDb,
    private readonly usersService: AuthUsersService,
    private readonly employerProfileService: EmployerProfileService,
    private readonly jobSeekerProfileService: JobSeekerProfileService,
    private readonly adminProfileService: AdminProfileService,
    private readonly jwtService: JwtService,
    private readonly notificationsService: NotificationsService,
    private readonly creditLedgerService: CreditLedgerService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly configService?: ConfigService,
  ) {}

  private admin2faKey(token: string): string {
    return `auth:admin-2fa:${crypto.createHash('sha256').update(token).digest('hex')}`;
  }

  private getAdmin2faConfig() {
    return {
      cooldownMs:
        (this.configService?.get<number>('auth.admin2fa.cooldownSeconds') ??
          60) * 1000,
      maxResends:
        this.configService?.get<number>('auth.admin2fa.maxResends') ?? 5,
      ttlMs:
        (this.configService?.get<number>('auth.admin2fa.ttlMinutes') ?? 10) *
        60 *
        1000,
    };
  }

  /** Throws for a suspended account. Shared by password and Google login, so both say the same. */
  assertAccountActive(user: { isActive: boolean; suspensionReason: string | null }): void {
    if (user.isActive === false) {
      const reason = user.suspensionReason ? `: ${user.suspensionReason}` : '';
      throw new ForbiddenException(
        `Your account has been suspended${reason}. Please contact support.`,
      );
    }
  }

  async validateUser(email: string, password: string): Promise<any> {
    const user = await this.usersService.findByEmailWithPassword(email);

    if (!user) {
      return null;
    }

    if (!user.password) {
      return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (isPasswordValid) {
      this.assertAccountActive(user);
      const { password, ...result } = user;
      return result;
    }

    return null;
  }

  async initiateAdminLogin(email: string, password: string) {
    const user = await this.validateUser(email, password);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.role !== UserRole.ADMIN) {
      throw new UnauthorizedException(
        'Access denied. Administrator privileges required.',
      );
    }

    if (user.isActive === false) {
      const reason = user.suspensionReason ? `: ${user.suspensionReason}` : '';
      throw new ForbiddenException(
        `Administrator account has been suspended${reason}. Please contact support.`,
      );
    }

    const config = this.getAdmin2faConfig();
    const otp = crypto.randomInt(100000, 999999).toString();
    const challengeToken = crypto.randomUUID();
    const now = Date.now();

    await this.redis.set(
      this.admin2faKey(challengeToken),
      JSON.stringify({
        userId: user.id,
        email: user.email,
        otp,
        lastSentAt: now,
        resendCount: 0,
      }),
      'PX',
      config.ttlMs,
    );

    // Send 2FA email to admin
    await this.notificationsService.sendAdmin2faEmail(user.email, otp);

    return {
      requires2FA: true,
      challengeToken,
      emailMasked: this.maskEmail(user.email),
    };
  }

  async verifyAdmin2fa(challengeToken: string, otp: string) {
    const result = (await this.redis.eval(
      `local value = redis.call('GET', KEYS[1])
       if not value then return {0} end
       local challenge = cjson.decode(value)
       if challenge.otp ~= ARGV[1] then return {1} end
       redis.call('DEL', KEYS[1])
       return {2, challenge.userId}`,
      1,
      this.admin2faKey(challengeToken),
      otp.trim(),
    )) as [number, string?];

    if (result[0] === 0) {
      throw new BadRequestException(
        '2FA verification session not found or expired. Please sign in again.',
      );
    }
    if (result[0] === 1) {
      throw new BadRequestException(
        'Invalid verification code. Please check your email and try again.',
      );
    }

    const user = await this.usersService.findById(result[1]!);
    if (!user || user.role !== UserRole.ADMIN) {
      throw new UnauthorizedException('Administrator account not found');
    }

    if (user.isActive === false) {
      const reason = user.suspensionReason ? `: ${user.suspensionReason}` : '';
      throw new ForbiddenException(
        `Administrator account has been suspended${reason}`,
      );
    }

    return this.login(user);
  }

  async resendAdmin2fa(challengeToken: string) {
    const config = this.getAdmin2faConfig();
    const newOtp = crypto.randomInt(100000, 999999).toString();
    const result = (await this.redis.eval(
      `local value = redis.call('GET', KEYS[1])
       if not value then return {0} end
       local challenge = cjson.decode(value)
       if challenge.resendCount >= tonumber(ARGV[3]) then
         redis.call('DEL', KEYS[1])
         return {1}
       end
       local wait = tonumber(ARGV[2]) - (tonumber(ARGV[1]) - challenge.lastSentAt)
       if wait > 0 then return {2, wait} end
       challenge.otp = ARGV[4]
       challenge.lastSentAt = tonumber(ARGV[1])
       challenge.resendCount = challenge.resendCount + 1
       redis.call('SET', KEYS[1], cjson.encode(challenge), 'PX', ARGV[5])
       return {3, challenge.email, challenge.resendCount}`,
      1,
      this.admin2faKey(challengeToken),
      Date.now(),
      config.cooldownMs,
      config.maxResends,
      newOtp,
      config.ttlMs,
    )) as [number, (string | number)?, number?];

    if (result[0] === 0) {
      throw new BadRequestException(
        '2FA verification session not found or expired. Please sign in again.',
      );
    }
    if (result[0] === 1) {
      throw new BadRequestException(
        `Maximum resend limit of ${config.maxResends} attempts reached. Please sign in again.`,
      );
    }
    if (result[0] === 2) {
      throw new BadRequestException(
        `Please wait ${Math.ceil(Number(result[1]) / 1000)}s before requesting a new code.`,
      );
    }

    await this.notificationsService.sendAdmin2faEmail(result[1] as string, newOtp);

    return {
      success: true,
      message: 'A fresh verification code has been sent to your email.',
      remainingResends: Math.max(0, config.maxResends - result[2]!),
    };
  }

  async setAdminInitialPassword(
    userId: string,
    dto: { newPassword: string; confirmNewPassword: string },
  ) {
    const { newPassword, confirmNewPassword } = dto;

    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException(
        'Password must be at least 8 characters long',
      );
    }

    if (newPassword !== confirmNewPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user || user.role !== UserRole.ADMIN) {
      throw new UnauthorizedException('Administrator account not found');
    }

    if (user.password) {
      const isSamePassword = await bcrypt.compare(newPassword, user.password);
      if (isSamePassword) {
        throw new BadRequestException(
          'New password cannot be the same as your temporary password',
        );
      }
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await this.usersService.updatePassword(user.id, hashedPassword);

    const updatedUser = await this.usersService.findById(user.id);
    return this.login(updatedUser);
  }

  private maskEmail(email: string): string {
    const [user, domain] = email.split('@');
    if (!domain) return email;
    if (user.length <= 2) return `${user[0]}*@${domain}`;
    return `${user[0]}${'*'.repeat(user.length - 2)}${user[user.length - 1]}@${domain}`;
  }

  private async findProfileForRole(userId: string, role: UserRole) {
    switch (role) {
      case UserRole.EMPLOYER:
        return this.employerProfileService.findByUserId(userId);
      case UserRole.JOB_SEEKER:
        return this.jobSeekerProfileService.findByUserId(userId);
      case UserRole.ADMIN:
        return this.adminProfileService.findByUserId(userId);
      default:
        return null;
    }
  }

  async login(user: any) {
    const profile = await this.findProfileForRole(user.id, user.role);
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      profileId: profile?.id,
    };
    const access_token = this.jwtService.sign(payload);

    const isSuperAdmin =
      user.role === UserRole.ADMIN &&
      (user.email === process.env.ADMIN_EMAIL ||
        user.email === 'admin@gainday.com' ||
        user.email === 'enweremproper@gmail.com' ||
        (profile as any)?.adminRole === 'SUPER_ADMIN');

    const adminRole =
      user.role === UserRole.ADMIN
        ? isSuperAdmin
          ? 'SUPER_ADMIN'
          : (profile as any)?.adminRole || 'MANAGER'
        : undefined;

    return {
      access_token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        profileId: profile?.id,
        fullName: profile?.fullName,
        companyName: (profile as any)?.companyName,
        adminRole,
        isSuperAdmin,
        mustChangePassword: user.mustChangePassword ?? false,
        isEmailVerified: Boolean(user.isEmailVerified),
        emailVerified: Boolean(user.isEmailVerified),
        ...jobSeekerProfileFields(profile),
      },
    };
  }

  async registerEmployer(dto: SignupEmployerDto) {
    const { password, fullName, companyName, agreedToTerms, redirectPath } = dto;
    const email = normalizeEmail(dto.email);

    const existingUser = await this.usersService.findByEmail(email);
    if (existingUser) {
      throw new ConflictException('Email already in use');
    }

    if (!agreedToTerms) {
      throw new BadRequestException('Must agree to terms to continue');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const emailVerificationToken = crypto.randomBytes(32).toString('hex');
    const emailVerificationExpires = new Date(
      Date.now() + EMAIL_VERIFICATION_TTL_MS,
    );

    let employerProfileId!: string;
    const user = await this.db.transaction(async (tx) => {
      const [newUser] = await tx
        .insert(users)
        .values({
          email,
          password: hashedPassword,
          role: UserRole.EMPLOYER,
          authProvider: AuthProvider.LOCAL,
          emailVerificationToken,
          emailVerificationExpires,
        })
        .returning();

      const employerProfile = await this.employerProfileService.create(
        {
          userId: newUser.id,
          fullName,
          companyName,
        },
        tx,
      );
      employerProfileId = employerProfile.id;

      return newUser;
    });

    await this.grantSignupBonusSafely(employerProfileId);

    await this.notificationsService.sendVerificationEmail(
      email,
      emailVerificationToken,
      UserRole.EMPLOYER,
      redirectPath,
    );

    return this.login(user);
  }

  async registerJobSeeker(dto: SignupJobSeekerDto) {
    const { password, fullName, agreedToTerms } = dto;
    const email = normalizeEmail(dto.email);

    const existingUser = await this.usersService.findByEmail(email);
    if (existingUser) {
      throw new ConflictException('Email already in use');
    }

    if (!agreedToTerms) {
      throw new BadRequestException('Must agree to terms to continue');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const emailVerificationToken = crypto.randomBytes(32).toString('hex');
    const emailVerificationExpires = new Date(
      Date.now() + EMAIL_VERIFICATION_TTL_MS,
    );

    const user = await this.db.transaction(async (tx) => {
      const [newUser] = await tx
        .insert(users)
        .values({
          email,
          password: hashedPassword,
          role: UserRole.JOB_SEEKER,
          authProvider: AuthProvider.LOCAL,
          emailVerificationToken,
          emailVerificationExpires,
        })
        .returning();

      await this.jobSeekerProfileService.create(
        {
          userId: newUser.id,
          fullName,
        },
        tx,
      );

      return newUser;
    });

    await this.notificationsService.sendVerificationEmail(
      email,
      emailVerificationToken,
      UserRole.JOB_SEEKER,
    );

    return this.login(user);
  }

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.usersService.findByEmail(email);

    if (!user) {
      return;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetExpires = new Date(Date.now() + 60 * 60 * 1000);

    await this.usersService.setPasswordResetToken(
      user.id,
      resetToken,
      resetExpires,
    );
    await this.notificationsService.sendPasswordResetEmail(
      email,
      resetToken,
      user.role,
    );
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const { password, confirmPassword, token } = dto;

    if (password !== confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const user = await this.usersService.findByValidPasswordResetToken(token);

    if (!user) {
      throw new BadRequestException('Invalid or expired token');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    await this.usersService.updatePassword(user.id, hashedPassword);
  }

  /** Authenticated in-session password change — distinct from resetPassword's emailed-token
   *  flow, since this requires proving the CURRENT password rather than owning the account's
   *  inbox. Google-only accounts (no local password set) get a clear error rather than a
   *  bcrypt.compare crash against a null hash. */
  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const { currentPassword, newPassword, confirmNewPassword } = dto;

    if (newPassword !== confirmNewPassword) {
      throw new BadRequestException('New passwords do not match');
    }

    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (!user.password) {
      throw new BadRequestException(
        'This account signs in with Google and has no password to change',
      );
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.password,
    );
    if (!isCurrentPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await this.usersService.updatePassword(user.id, hashedPassword);
  }

  async verifyEmail(token: string): Promise<boolean> {
    const result = await this.usersService.verifyEmailByToken(token);
    if (!result) {
      return false;
    }

    const name =
      result.role === UserRole.EMPLOYER
        ? (await this.employerProfileService.findByUserId(result.id))?.fullName
        : (await this.jobSeekerProfileService.findByUserId(result.id))?.fullName;

    await this.notificationsService.sendWelcomeEmail(
      result.email,
      name ?? '',
      result.role,
    );
    return true;
  }

  /**
   * Silently no-ops for unknown or already-verified emails (so the endpoint
   * can't be used to probe accounts) and inside the resend cooldown.
   * A still-valid token is reused so links from earlier emails keep working.
   */
  async resendVerificationEmail(email: string): Promise<void> {
    const user = await this.usersService.findVerificationStateByEmail(email);
    if (!user || user.isEmailVerified) {
      return;
    }

    const now = Date.now();
    const { emailVerificationToken, emailVerificationExpires } = user;
    const liveToken =
      emailVerificationToken &&
      emailVerificationExpires &&
      emailVerificationExpires.getTime() > now
        ? emailVerificationToken
        : null;

    if (liveToken && emailVerificationExpires) {
      // Issue time is derived from the expiry, which is refreshed on each send.
      const issuedAt =
        emailVerificationExpires.getTime() - EMAIL_VERIFICATION_TTL_MS;
      if (now - issuedAt < RESEND_VERIFICATION_COOLDOWN_MS) {
        return;
      }
    }

    const token = liveToken ?? crypto.randomBytes(32).toString('hex');
    await this.usersService.updateVerificationToken(
      user.id,
      token,
      new Date(now + EMAIL_VERIFICATION_TTL_MS),
    );
    await this.notificationsService.sendVerificationEmail(
      email,
      token,
      user.role,
    );
  }

  /**
   * Best-effort: granting the signup bonus must never block or fail the signup it's attached
   * to, so a failure here is logged, not thrown. See CreditLedgerService.grantSignupBonus for
   * why it also isn't nested inside the signup transaction itself.
   */
  private async grantSignupBonusSafely(
    employerProfileId: string,
  ): Promise<void> {
    try {
      await this.creditLedgerService.grantSignupBonus(employerProfileId);
    } catch (error) {
      this.logger.error(
        `Failed to grant signup bonus for employer ${employerProfileId}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
