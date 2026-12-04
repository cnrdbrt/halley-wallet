// Creates an operator account:  corepack pnpm admin:create you@company.com OWNER
// The password is typed at a hidden prompt (never an argument, so it stays out of shell history),
// and the TOTP secret is printed once — add it to an authenticator app before closing the window.
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { AdminRole } from '@prisma/client';
import { ADMIN_ROLES, AdminAuthService } from '../admin/admin-auth.service';
import { AdminModule } from '../admin/admin.module';

function hiddenPrompt(label: string): Promise<string> {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    stdout.write(label);
    if (!stdin.isTTY) {
      // Piped input (CI, scripts): read one line as-is.
      let buf = '';
      stdin.setEncoding('utf8');
      stdin.on('data', (c: string) => (buf += c));
      stdin.on('end', () => resolve(buf.split(/\r?\n/)[0]));
      return;
    }
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch: string) => {
      if (ch === '\r' || ch === '\n' || ch === '') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (ch === '') {
        process.exit(130);
      } else if (ch === '' || ch === '\b') {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const [email, roleArg = 'OWNER'] = process.argv.slice(2);
  const role = roleArg.toUpperCase() as AdminRole;
  if (!email || !ADMIN_ROLES.includes(role)) {
    console.error(`Usage: admin:create <email> [${ADMIN_ROLES.join('|')}]`);
    process.exit(1);
  }
  process.env.RUN_WORKERS = 'false';
  const app = await NestFactory.createApplicationContext(AdminModule, { logger: ['error'] });
  try {
    const password = await hiddenPrompt('Password (12+ characters, hidden): ');
    const again = process.stdin.isTTY ? await hiddenPrompt('Repeat password: ') : password;
    if (password !== again) throw new Error('Passwords do not match');
    const out = await app.get(AdminAuthService).createAdmin({ email, role, password });
    console.log(`\nCreated ${out.role} ${out.email}`);
    console.log('Add this to an authenticator app NOW — it is not shown again:');
    console.log(`  secret: ${out.totpSecret}`);
    console.log(`  url:    ${out.otpauthUrl}`);
  } catch (e) {
    const err = e as { response?: { error?: { message?: string } }; message?: string };
    console.error(`\nCould not create admin: ${err.response?.error?.message ?? err.message}`);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main();
