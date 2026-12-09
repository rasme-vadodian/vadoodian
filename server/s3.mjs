import { createHash, createHmac } from 'node:crypto';

/**
 * آپلود مینیمال به هر سرویس سازگار با S3 (آبجکت‌استورج هم‌روش).
 * برای جلوگیری از سنگین‌شدن پروژه، امضای AWS Signature V4 به صورت دستی
 * پیاده شده و فقط به PUT نیاز داریم.
 */

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

function encodeKey(key) {
  return key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function env(name) {
  const value = process.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

export function isStorageConfigured() {
  return Boolean(
    env('S3_ENDPOINT') &&
      env('S3_BUCKET') &&
      env('S3_ACCESS_KEY') &&
      env('S3_SECRET_KEY')
  );
}

function publicUrlFor(key) {
  const base = env('S3_PUBLIC_BASE_URL').replace(/\/+$/, '');
  const bucket = env('S3_BUCKET');
  if (base) {
    // اگر دامنهٔ عمومی مخصوص باکت تنظیم شده باشد، کلید مستقیماً به آن می‌چسبد.
    return `${base}/${encodeKey(key)}`;
  }
  const endpoint = env('S3_ENDPOINT').replace(/\/+$/, '');
  return `${endpoint}/${encodeURIComponent(bucket)}/${encodeKey(key)}`;
}

/**
 * فایل را در باکت ذخیره می‌کند و آدرس عمومی آن را برمی‌گرداند.
 * @param {Buffer} body
 * @param {string} key
 * @param {string} contentType
 */
export async function putObject(body, key, contentType) {
  if (!isStorageConfigured()) {
    throw new Error(
      'تنظیمات آبجکت‌استورج کامل نیست. متغیرهای S3_ENDPOINT، S3_BUCKET، S3_ACCESS_KEY و S3_SECRET_KEY را تنظیم کنید.'
    );
  }

  const endpoint = env('S3_ENDPOINT').replace(/\/+$/, '');
  const bucket = env('S3_BUCKET');
  const region = env('S3_REGION') || 'default';
  const accessKey = env('S3_ACCESS_KEY');
  const secretKey = env('S3_SECRET_KEY');
  const forcePathStyle = env('S3_FORCE_PATH_STYLE') !== 'false';

  const url = new URL(endpoint);
  const encodedKey = encodeKey(key);

  const host = forcePathStyle
    ? url.host
    : `${bucket}.${url.host}`;
  const canonicalUri = forcePathStyle
    ? `/${encodeURIComponent(bucket)}/${encodedKey}`
    : `/${encodedKey}`;
  const requestUrl = forcePathStyle
    ? `${endpoint}/${encodeURIComponent(bucket)}/${encodedKey}`
    : `${url.protocol}//${host}/${encodedKey}`;

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256(body);

  const headers = {
    host,
    'content-type': contentType,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };

  const signedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders =
    signedHeaderKeys.map((name) => `${name}:${headers[name]}\n`).join('');
  const signedHeaders = signedHeaderKeys.join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256(canonicalRequest),
  ].join('\n');

  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), region), 's3'),
    'aws4_request'
  );
  const signature = createHmac('sha256', signingKey)
    .update(stringToSign)
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(requestUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
    body,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `آپلود به آبجکت‌استورج ناموفق بود (${response.status}${detail ? `: ${detail.slice(0, 180)}` : ''}).`
    );
  }

  return publicUrlFor(key);
}
