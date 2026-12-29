import { env } from 'cloudflare:workers';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin } from 'better-auth/plugins';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { tanstackStartCookies } from 'better-auth/tanstack-start';
import { db } from '~/db';
import * as schema from '~/db/schema';
import { sendAuthEmail } from '~/lib/auth-email';
import { markEmail, takePlace } from '~/server/emails';
import { verifyImportedPassword } from '~/lib/imported-password';

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL || undefined,
  secret: env.BETTER_AUTH_SECRET || undefined,
  advanced: {
    defaultCookieAttributes: {
      sameSite: 'none',
      secure: true,
      partitioned: true
    }
  },
  database: drizzleAdapter(db, { provider: 'sqlite', schema }),
  emailAndPassword: {
    enabled: true,
    password: { verify: verifyImportedPassword }
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 300,
      allowedAttempts: 3,
      disableSignUp: true,
      async sendVerificationOTP({ email, otp, type }) {
        // People sign in with a password. A code confirms an address or
        // resets a password, and nothing else.
        if (type !== 'email-verification' && type !== 'forget-password') return;
        const place = await takePlace(db, Date.now(), type);
        if (typeof place === 'string')
          throw new APIError('TOO_MANY_REQUESTS', {
            message: 'Today’s emails are used up. Try again tomorrow.'
          });
        try {
          await sendAuthEmail({ email, otp, type });
          await markEmail(db, place.id, 'sent');
        } catch (error) {
          console.warn(`[auth] ${type}: ${String(error)}`);
          await markEmail(db, place.id, 'failed');
          throw new APIError('SERVICE_UNAVAILABLE', {
            message: 'The email didn’t go out. Try again in a minute.'
          });
        }
      }
    }),
    admin(),
    // Must be the last plugin so it can attach Set-Cookie to responses.
    tanstackStartCookies()
  ]
});
