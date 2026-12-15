import { createHash, createHmac } from 'node:crypto';

/**
 * ارتباط مینیمال با هر سرویس سازگار با S3 (آبجکت‌استورج هم‌روش).
 * برای جلوگیری از سنگین‌شدن پروژه، امضای AWS Signature V4 به صورت دستی
 * پیاده شده و فعلاً به PUT، DELETE و ListObjectsV2 نیاز داریم.
 */

const EMPTY_SHA256 = createHash('sha256').update('').digest('hex');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/** RFC3986 encoding موردنیاز AWS SigV4 */
function uriEncode(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeKey(key) {
  return key
    .split('/')
    .map((segment) => uriEncode(segment))
    .join('/');
}

function canonicalQueryString(query) {
  if (!query) return '';
  return Object.keys(query)
    .filter((key) => query[key] !== undefined && query[key] !== null)
    .sort()
    .map((key) => `${uriEncode(key)}=${uriEncode(String(query[key]))}`)
    .join('&');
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

/** آدرس عمومی یک کلید در باکت را می‌سازد. */
export function publicUrlForKey(key) {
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
 * درخواست امضاشده به آبجکت‌استورج.
 * @param {'GET' | 'PUT' | 'DELETE'} method
 * @param {string | null} key  null یعنی درخواست در سطح خود باکت (مثلاً ListObjectsV2)
 * @param {{ body?: Buffer, contentType?: string, query?: Record<string, string> }} [options]
 */
async function signedRequest(method, key, options = {}) {
  if (!isStorageConfigured()) {
    throw new Error(
      'تنظیمات آبجکت‌استورج کامل نیست. متغیرهای S3_ENDPOINT، S3_BUCKET، S3_ACCESS_KEY و S3_SECRET_KEY را تنظیم کنید.'
    );
  }

  const { body, contentType, query } = options;

  const endpoint = env('S3_ENDPOINT').replace(/\/+$/, '');
  const bucket = env('S3_BUCKET');
  const region = env('S3_REGION') || 'default';
  const accessKey = env('S3_ACCESS_KEY');
  const secretKey = env('S3_SECRET_KEY');
  const forcePathStyle = env('S3_FORCE_PATH_STYLE') !== 'false';

  const url = new URL(endpoint);
  const isBucketRequest = key === null || key === undefined;
  const qs = canonicalQueryString(query);

  let host;
  let canonicalUri;
  let requestUrl;

  if (forcePathStyle) {
    host = url.host;
    canonicalUri = isBucketRequest
      ? `/${uriEncode(bucket)}`
      : `/${uriEncode(bucket)}/${encodeKey(key)}`;
    requestUrl = `${endpoint}${canonicalUri}${qs ? `?${qs}` : ''}`;
  } else {
    host = `${bucket}.${url.host}`;
    canonicalUri = isBucketRequest ? '/' : `/${encodeKey(key)}`;
    requestUrl = `${url.protocol}//${host}${canonicalUri}${qs ? `?${qs}` : ''}`;
  }

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = body ? sha256(body) : EMPTY_SHA256;

  const headers = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) headers['content-type'] = contentType;

  const signedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders =
    signedHeaderKeys.map((name) => `${name}:${headers[name]}\n`).join('');
  const signedHeaders = signedHeaderKeys.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    qs,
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

  const fetchHeaders = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: authorization,
  };
  if (contentType) fetchHeaders['Content-Type'] = contentType;

  return fetch(requestUrl, {
    method,
    headers: fetchHeaders,
    body: body ?? undefined,
  });
}

/**
 * فایل را در باکت ذخیره می‌کند و آدرس عمومی آن را برمی‌گرداند.
 * @param {Buffer} body
 * @param {string} key
 * @param {string} contentType
 */
export async function putObject(body, key, contentType) {
  const response = await signedRequest('PUT', key, {
    body,
    contentType,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `آپلود به آبجکت‌استورج ناموفق بود (${response.status}${detail ? `: ${detail.slice(0, 180)}` : ''}).`
    );
  }

  return publicUrlForKey(key);
}

/**
 * فایل را از باکت حذف می‌کند. حذف در S3 بی‌اثر/تکراری مجاز است.
 * @param {string} key
 */
export async function deleteObject(key) {
  const response = await signedRequest('DELETE', key);

  if (!response.ok && response.status !== 404) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `حذف از آبجکت‌استورج ناموفق بود (${response.status}${detail ? `: ${detail.slice(0, 180)}` : ''}).`
    );
  }
}

function decodeXml(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function xmlTag(block, tag) {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
  return match ? decodeXml(match[1]) : '';
}

/**
 * فهرست اشیای یک پیشوند را با ListObjectsV2 می‌خواند (با صفحه‌بندی کامل).
 * @param {string} prefix
 * @returns {Promise<Array<{ key: string, size: number, lastModified: string }>>}
 */
export async function listObjects(prefix = '') {
  const objects = [];
  let continuationToken = null;
  let pages = 0;

  do {
    /** @type {Record<string, string>} */
    const query = { 'list-type': '2', prefix };
    if (continuationToken) query['continuation-token'] = continuationToken;

    const response = await signedRequest('GET', null, { query });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `دریافت فهرست باکت ناموفق بود (${response.status}${detail ? `: ${detail.slice(0, 180)}` : ''}).`
      );
    }

    const xml = await response.text();
    const contentsRegex = /<Contents>([\s\S]*?)<\/Contents>/g;
    let match;
    while ((match = contentsRegex.exec(xml)) !== null) {
      const block = match[1];
      const key = xmlTag(block, 'Key');
      if (!key) continue;
      const size = Number(xmlTag(block, 'Size')) || 0;
      const lastModified = xmlTag(block, 'LastModified');
      objects.push({ key, size, lastModified });
    }

    const isTruncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(xml);
    const nextToken = xmlTag(xml, 'NextContinuationToken');
    continuationToken = isTruncated && nextToken ? nextToken : null;
    pages += 1;
  } while (continuationToken && pages < 1000);

  return objects;
}
