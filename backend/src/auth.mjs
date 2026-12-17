import { betterAuth } from 'better-auth';
import { bearer } from 'better-auth/plugins/bearer';
import { hashPassword, verifyPassword, constantTimeEqual } from 'better-auth/crypto';
import { check, field } from './rules.mjs';
import { regions } from '../../src/data/regions.mjs';

const bytes = text => new TextEncoder().encode(text);
const hex = data => Array.from(new Uint8Array(data), n => n.toString(16).padStart(2, '0')).join('');
export const digest = async text => hex(await crypto.subtle.digest('SHA-256', bytes(text)));

async function verifier(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations }, key, 256));
}

export function createAuth(db, secret) {
  check(secret?.length >= 32, 'Authentication is not configured.', 503);
  return betterAuth({
    baseURL: 'https://vihar-hub-api.vihar-hub.workers.dev',
    secret, database: db,
    user: { modelName: 'ba_user' },
    account: { modelName: 'ba_account' },
    session: { modelName: 'ba_session', expiresIn: 30 * 86400, disableSessionRefresh: true },
    plugins: [bearer({ requireSignature: true })],
    emailAndPassword: {
      enabled: true, disableSignUp: true, minPasswordLength: 6,
      password: { hash: hashPassword, async verify({ hash, password }) {
        if (!hash.startsWith('legacy:')) return verifyPassword({ hash, password });
        const [, rounds, salt, expected] = hash.split(':');
        return constantTimeEqual(await verifier(password, salt, Number(rounds)), expected);
      } },
    },
  });
}

export async function authenticate(auth, db, sql, body, signup, ip) {
  const { mobile, password } = body;
  check(typeof mobile === 'string' && /^\d{10}$/.test(mobile), 'Enter a 10-digit mobile number.');
  check(typeof password === 'string' && password.trim() && password.length >= 6 && password.length <= 128, 'Use 6–128 characters.');
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const limits = await Promise.all(['ip:' + ip, 'phone:' + mobile].map(async key => sql(
    'INSERT INTO request_limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
    await digest(key + ':' + minute), now + 120000)));
  const counts = await db.batch(limits);
  check(counts[0].results[0].hits <= 30 && counts[1].results[0].hits <= 8, 'Too many attempts. Wait one minute.', 429);
  const existing = await sql(`SELECT u.id,u.status,p.salt,p.verifier,p.iterations FROM users u
    JOIN account_passwords p ON p.user_id=u.id WHERE mobile=?`, mobile).first();
  const writes = [];
  let id;
  if (signup) {
    check(!existing, 'That number is already in use. Sign in instead.', 409);
    check(regions.includes(body.state), 'Choose an Indian state or union territory.');
    id = crypto.randomUUID();
    writes.push(sql("INSERT INTO users(id,name,mobile,city,state,status) VALUES(?,?,?,?,?,'approved')",
      id, field(body.name,'your name'), mobile, field(body.city,'your city'), body.state),
      sql('INSERT INTO account_passwords VALUES(?,?,?,?,?)', id,'scrypt',await hashPassword(password),0,new Date().toISOString()));
  }
  writes.push(sql('DELETE FROM request_limits WHERE expires<=?',now),
    sql('DELETE FROM ba_session WHERE expiresAt<=?',new Date(now).toISOString()));
  await db.batch(writes);
  let signed;
  try {
    signed = await auth.api.signInEmail({ body: { email: mobile + '@mobile.invalid', password }, returnHeaders: true });
  } catch (error) {
    check(error.status !== 'UNAUTHORIZED', 'Check your mobile number and password.', 403);
    throw error;
  }
  const token = signed.headers.get('set-auth-token');
  check(token && signed.response.user.id === (id || existing?.id), 'Could not start session.', 503);
  if (existing) {
    if (existing.iterations > 0) await sql("UPDATE account_passwords SET salt='scrypt',verifier=?,iterations=0 WHERE user_id=? AND verifier=?",await hashPassword(password),existing.id,existing.verifier).run();
    await sql('UPDATE account_passwords SET last_sign_in=? WHERE user_id=?',new Date().toISOString(),existing.id).run();
  }
  return { id: signed.response.user.id, token };
}
