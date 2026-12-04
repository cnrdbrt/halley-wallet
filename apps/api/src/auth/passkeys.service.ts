import { Inject, Injectable } from '@nestjs/common';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { randomUUID } from 'node:crypto';
import { userHandleSchema } from '@halley/shared';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { DemoSeedService } from '../demo/demo-seed.service';
import { AccountsService } from '../accounts/accounts.service';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { SecretsService } from './secrets.service';

const CHALLENGE_TTL = 5 * 60;

@Injectable()
export class PasskeysService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly secrets: SecretsService,
    private readonly accounts: AccountsService,
    private readonly demo: DemoSeedService,
  ) {}

  private rp() {
    return {
      rpName: this.config.webauthn.rpName,
      rpID: this.config.webauthn.rpID,
      origin: this.config.webauthn.origin,
    };
  }

  private challengeFromClientData(clientDataJSON: string): string {
    const data = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')) as { challenge: string };
    return data.challenge;
  }

  async registrationOptions(body: { userHandle: string }) {
    const handle = userHandleSchema.safeParse(body.userHandle);
    if (!handle.success) return fail('INVALID_HANDLE', handle.error.issues[0].message, 'userHandle');
    const userHandle = handle.data.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { userHandle } })) {
      return fail('HANDLE_TAKEN', 'That username is taken', 'userHandle');
    }
    const userId = randomUUID();
    const options = await generateRegistrationOptions({
      rpName: this.rp().rpName,
      rpID: this.rp().rpID,
      userName: userHandle,
      userDisplayName: userHandle,
      userID: new TextEncoder().encode(userId),
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
        authenticatorAttachment: 'platform',
      },
    });
    await this.redis.setJson(
      `webauthn:reg:${options.challenge}`,
      { userId, userHandle, challenge: options.challenge },
      CHALLENGE_TTL,
    );
    return options;
  }

  async registrationVerify(body: { userHandle: string; response: RegistrationResponseJSON; deviceLabel?: string }) {
    const handle = userHandleSchema.safeParse(body.userHandle);
    if (!handle.success) return fail('INVALID_HANDLE', handle.error.issues[0].message, 'userHandle');
    const userHandle = handle.data.toLowerCase();
    const challenge = this.challengeFromClientData(body.response.response.clientDataJSON);
    const pending = await this.redis.getJson<{ userId: string; userHandle: string; challenge: string }>(
      `webauthn:reg:${challenge}`,
    );
    if (!pending || pending.userHandle !== userHandle) {
      return fail('CHALLENGE_EXPIRED', 'Passkey setup expired — try again', 'code');
    }

    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: pending.challenge,
      expectedOrigin: this.rp().origin,
      expectedRPID: this.rp().rpID,
    });
    if (!verified || !registrationInfo) return fail('INVALID_CREDENTIALS', 'Passkey registration failed', undefined, 401);

    const recovery = await this.secrets.newRecoveryCode();
    const credentialId = registrationInfo.credential.id;
    const publicKey = Buffer.from(registrationInfo.credential.publicKey).toString('base64url');

    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          id: pending.userId,
          authMethod: 'PASSKEY',
          userHandle,
          passwordHash: null,
          telegramUsername: null,
          telegramChatId: null,
          recoveryCodeHash: recovery.recoveryCodeHash,
          recoveryLookup: recovery.recoveryLookup,
        },
      });
      await tx.passkeyCredential.create({
        data: {
          userId: u.id,
          credentialId,
          publicKey,
          counter: BigInt(registrationInfo.credential.counter),
          deviceLabel: body.deviceLabel ?? 'Passkey',
          transports: (body.response.response.transports ?? []) as string[],
        },
      });
      if (this.config.isMock && this.config.DEMO_SEED) await this.demo.seed(tx, u.id);
      else await this.accounts.createIn(tx, u.id, 'Main', 'MAIN');
      return u;
    }, { timeout: 20_000 });

    await this.redis.client.del(`webauthn:reg:${pending.challenge}`);
    return { user, recoveryCode: recovery.code };
  }

  async authenticationOptions(body: { userHandle?: string }) {
    const handle = body.userHandle?.trim().toLowerCase();
    const user = handle
      ? await this.prisma.user.findUnique({ where: { userHandle: handle }, include: { passkeys: true } })
      : null;
    const allowCredentials = user?.passkeys.map((p) => ({
      id: p.credentialId,
      transports: p.transports as AuthenticatorTransportFuture[],
    }));
    const options = await generateAuthenticationOptions({
      rpID: this.rp().rpID,
      userVerification: 'preferred',
      allowCredentials: allowCredentials?.length ? allowCredentials : undefined,
    });
    await this.redis.setJson(
      `webauthn:auth:${options.challenge}`,
      { challenge: options.challenge, userId: user?.id ?? null },
      CHALLENGE_TTL,
    );
    return options;
  }

  async authenticationVerify(body: { response: AuthenticationResponseJSON }) {
    const challenge = this.challengeFromClientData(body.response.response.clientDataJSON);
    const pending = await this.redis.getJson<{ challenge: string; userId: string | null }>(
      `webauthn:auth:${challenge}`,
    );
    if (!pending) return fail('CHALLENGE_EXPIRED', 'Passkey login expired — try again', 'code');

    const cred = await this.prisma.passkeyCredential.findUnique({ where: { credentialId: body.response.id } });
    if (!cred) return fail('INVALID_CREDENTIALS', 'Unknown passkey', undefined, 401);
    if (pending.userId && pending.userId !== cred.userId) {
      return fail('INVALID_CREDENTIALS', 'Passkey does not match that username', undefined, 401);
    }

    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: pending.challenge,
      expectedOrigin: this.rp().origin,
      expectedRPID: this.rp().rpID,
      credential: {
        id: cred.credentialId,
        publicKey: Buffer.from(cred.publicKey, 'base64url'),
        counter: Number(cred.counter),
        transports: cred.transports as AuthenticatorTransportFuture[],
      },
    });
    if (!verified || !authenticationInfo) return fail('INVALID_CREDENTIALS', 'Passkey verification failed', undefined, 401);

    await this.prisma.passkeyCredential.update({
      where: { id: cred.id },
      data: { counter: BigInt(authenticationInfo.newCounter), lastUsedAt: new Date() },
    });
    await this.redis.client.del(`webauthn:auth:${pending.challenge}`);

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: cred.userId } });
    return { user };
  }

  async list(userId: string) {
    const rows = await this.prisma.passkeyCredential.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
    return rows.map((p) => ({
      id: p.id,
      deviceLabel: p.deviceLabel,
      createdAt: p.createdAt.getTime(),
      lastUsedAt: p.lastUsedAt?.getTime() ?? null,
    }));
  }

  async remove(userId: string, id: string) {
    const n = await this.prisma.passkeyCredential.deleteMany({ where: { id, userId } });
    if (!n.count) return fail('NOT_FOUND', 'Passkey not found', undefined, 404);
  }
}
