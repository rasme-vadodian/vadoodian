// تعیین رمز جدید برای کاربر ادمین (بدون نیاز به رمز قبلی)
// استفاده:
//   node scripts/set-password.mjs rasmrepos@gmail.com "NewPassword123"
import 'dotenv/config';
import { Client } from 'pg';

const [, , email, password] = process.argv;

if (!email || !password) {
  console.error('استفاده: node scripts/set-password.mjs <email> "<رمز جدید>"');
  process.exit(1);
}
if (password.length < 6) {
  console.error('رمز باید حداقل ۶ کاراکتر باشد.');
  process.exit(1);
}

const client = new Client({
  host: process.env.SUPABASE_DB_HOST,
  port: Number(process.env.SUPABASE_DB_PORT ?? 5432),
  user: process.env.SUPABASE_DB_USER,
  password: process.env.SUPABASE_DB_PASSWORD,
  database: process.env.SUPABASE_DB_NAME ?? 'postgres',
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 20000,
});

const quote = (name) => '"' + String(name).replace(/"/g, '""') + '"';

try {
  await client.connect();

  // پیدا کردن اسکیمای افزونه pgcrypto (معمولاً extensions یا public)
  const {
    rows: [fn],
  } = await client.query(`
    select n.nspname as schema
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.proname = 'crypt'
    order by (n.nspname = 'extensions') desc
    limit 1
  `);

  if (!fn) {
    throw new Error('تابع crypt پیدا نشد. افزونه pgcrypto روی دیتابیس نصب نیست.');
  }

  const schema = quote(fn.schema);

  const result = await client.query(
    `update auth.users
        set encrypted_password = ${schema}.crypt($2, ${schema}.gen_salt('bf')),
            updated_at = now(),
            email_confirmed_at = coalesce(email_confirmed_at, now())
      where lower(email) = lower($1)
      returning id, email`,
    [email, password]
  );

  if (!result.rowCount) {
    console.error(`❌ کاربری با ایمیل ${email} در auth.users پیدا نشد.`);
    process.exitCode = 1;
  } else {
    console.log(`✅ رمز جدید برای ${result.rows[0].email} تنظیم شد.`);
    console.log('حالا در سایت با همین ایمیل و رمز جدید وارد شو.');
  }
} catch (error) {
  console.error('❌ خطا:', error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
