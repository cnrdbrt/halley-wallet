import { Body, Controller, Get, HttpCode, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { AuthService } from './auth.service';
import { PasskeysService } from './passkeys.service';
import { TokensService } from './tokens.service';

type Dict = Record<string, string>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** HALLEY-SPEC §5.1. Bodies are never logged; tokens travel as `access` + an HttpOnly refresh cookie. */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
    private readonly passkeys: PasskeysService,
  ) {}

  @Post('signup/password')
  async signupPassword(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { user, recoveryCode } = await this.auth.signupPassword({ userHandle: str(body.userHandle), password: str(body.password) });
    return { access: await this.tokens.start(req, res, user.id), recoveryCode };
  }

  @Post('signup/telegram/start')
  signupTelegramStart() {
    return this.auth.newLinkCode('SIGNUP');
  }

  @Post('signup/telegram/verify')
  async signupTelegramVerify(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const out = await this.auth.signupTelegramVerify({ linkCode: str(body.linkCode), code: str(body.code) });
    return { access: await this.tokens.start(req, res, out.user.id), recoveryCode: out.recoveryCode, telegramUsername: out.telegramUsername };
  }

  /** PumaPay-style: poll until the bot confirms `/start <code>`. */
  @Get('telegram/status')
  telegramStatus(@Query('linkCode') linkCode: string) {
    return this.auth.telegramLinkStatus(str(linkCode));
  }

  @Post('signup/telegram/complete')
  async signupTelegramComplete(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const out = await this.auth.signupTelegramComplete({ linkCode: str(body.linkCode), confirmToken: str(body.confirmToken) });
    return { access: await this.tokens.start(req, res, out.user.id), recoveryCode: out.recoveryCode, telegramUsername: out.telegramUsername };
  }

  @HttpCode(200)
  @Post('login/password')
  async loginPassword(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { userId, result } = await this.auth.loginPassword({ userHandle: str(body.userHandle), password: str(body.password) }, req.ip ?? 'unknown');
    return userId ? { ...result, access: await this.tokens.start(req, res, userId) } : result;
  }

  @HttpCode(200)
  @Post('login/telegram/send')
  loginTelegramSend(@Body() body: Dict, @Req() req: Request) {
    return this.auth.loginTelegramSend({ telegramUsername: str(body.telegramUsername) }, req.ip ?? 'unknown');
  }

  @HttpCode(200)
  @Post('login/telegram/verify')
  async loginTelegramVerify(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { userId, result } = await this.auth.loginTelegramVerify({ challengeId: str(body.challengeId), code: str(body.code) });
    return userId ? { ...result, access: await this.tokens.start(req, res, userId) } : result;
  }

  @HttpCode(200)
  @Post('login/telegram/start')
  loginTelegramStart() {
    return this.auth.loginTelegramStart();
  }

  @HttpCode(200)
  @Post('login/telegram/complete')
  async loginTelegramComplete(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { userId, result } = await this.auth.loginTelegramComplete({
      linkCode: str(body.linkCode),
      confirmToken: str(body.confirmToken),
    });
    return userId ? { ...result, access: await this.tokens.start(req, res, userId) } : result;
  }

  @HttpCode(200)
  @Post('passkey/register/options')
  passkeyRegisterOptions(@Body() body: Dict) {
    return this.passkeys.registrationOptions({ userHandle: str(body.userHandle) });
  }

  @Post('passkey/register/verify')
  async passkeyRegisterVerify(
    @Body() body: { userHandle?: string; response?: RegistrationResponseJSON; deviceLabel?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const out = await this.passkeys.registrationVerify({
      userHandle: str(body.userHandle),
      response: body.response as RegistrationResponseJSON,
      deviceLabel: body.deviceLabel,
    });
    return { access: await this.tokens.start(req, res, out.user.id), recoveryCode: out.recoveryCode };
  }

  @HttpCode(200)
  @Post('passkey/login/options')
  passkeyLoginOptions(@Body() body: Dict) {
    return this.passkeys.authenticationOptions({ userHandle: str(body.userHandle) || undefined });
  }

  @HttpCode(200)
  @Post('passkey/login/verify')
  async passkeyLoginVerify(
    @Body() body: { response?: AuthenticationResponseJSON },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user } = await this.passkeys.authenticationVerify({ response: body.response as AuthenticationResponseJSON });
    const { userId, result } = await this.auth.afterPasskey(user);
    return userId ? { ...result, access: await this.tokens.start(req, res, userId) } : result;
  }

  @HttpCode(200)
  @Post('2fa/verify')
  async twofaVerify(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { userId } = await this.auth.twofaVerify({ challengeId: str(body.challengeId), code: str(body.code) });
    return { access: await this.tokens.start(req, res, userId) };
  }

  @HttpCode(204)
  @Post('2fa/resend')
  twofaResend(@Body() body: Dict) {
    return this.auth.twofaResend({ challengeId: str(body.challengeId) });
  }

  @HttpCode(200)
  @Post('recover')
  recover(@Body() body: Dict, @Req() req: Request) {
    return this.auth.recover({ recoveryCode: str(body.recoveryCode) }, req.ip ?? 'unknown');
  }

  @HttpCode(200)
  @Post('recover/password')
  async recoverPassword(@Body() body: Dict, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const out = await this.auth.recoverPassword({ resetToken: str(body.resetToken), password: str(body.password) });
    return { access: await this.tokens.start(req, res, out.userId), recoveryCode: out.recoveryCode, userHandle: out.userHandle };
  }

  @HttpCode(200)
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return { access: await this.tokens.rotate(req, res) };
  }

  @HttpCode(204)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.tokens.end(req, res);
  }

  /** 90-day bearer for MCP / agent runtimes. Revoked by signing out other devices. */
  @UseGuards(AuthGuard)
  @HttpCode(200)
  @Post('agent/token')
  agentToken(@CurrentUser() me: AuthedUser, @Req() req: Request) {
    return this.tokens.issueAgent(me.id, String(req.headers['user-agent'] ?? ''));
  }
}
