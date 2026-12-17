import { check, field } from './rules.mjs';
import { regions } from '../../src/data/regions.mjs';

const bytes = text => new TextEncoder().encode(text);
const hex = data => Array.from(new Uint8Array(data), n => n.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async text => hex(await crypto.subtle.digest('SHA-256', bytes(text)));

async function verifier(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations }, key, 256));
}

export async function authenticate(db, sql, body, signup, ip) {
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
  const salt = existing?.salt || random();
  const iterations = existing?.iterations || 100000;
  const hash = await verifier(password, salt, iterations);
  const writes = [];
  let id;
  if (signup) {
    check(!existing, 'That number is already in use. Sign in instead.', 409);
    check(regions.includes(body.state), 'Choose an Indian state or union territory.');
    id = crypto.randomUUID();
    writes.push(sql("INSERT INTO users(id,name,mobile,city,state,status) VALUES(?,?,?,?,?,'approved')",
      id, field(body.name,'your name'), mobile, field(body.city,'your city'), body.state),
      sql('INSERT INTO account_passwords VALUES(?,?,?,?,?)', id,salt,hash,iterations,new Date().toISOString()));
  } else {
    let difference = 0;
    const expected = existing?.verifier || '0'.repeat(64);
    for (let i = 0; i < hash.length; i++) difference |= hash.charCodeAt(i) ^ expected.charCodeAt(i);
    check(existing?.status === 'approved' && !difference, 'Check your mobile number and password.', 403);
    id = existing.id;
    writes.push(sql('UPDATE account_passwords SET last_sign_in=? WHERE user_id=?', new Date().toISOString(),id));
  }
  const token = random();
  writes.push(sql('DELETE FROM request_limits WHERE expires<=?',now),
    sql('DELETE FROM app_sessions WHERE expires<=?',now),
    sql('INSERT INTO app_sessions VALUES(?,?,?)',await digest(token),id,now + 30 * 86400000));
  await db.batch(writes);
  return { id, token };
}
