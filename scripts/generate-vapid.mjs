// تولید کلیدهای VAPID برای اعلان_push
// اجرا: node scripts/generate-vapid.mjs
import * as webpushNs from 'web-push';

const webpush = webpushNs.default ?? webpushNs;
const keys = webpush.generateVAPIDKeys();

console.log('VAPID_PUBLIC_KEY=' + keys.publicKey);
console.log('VAPID_PRIVATE_KEY=' + keys.privateKey);
console.log('');
console.log('این دو مقدار را در متغیرهای محیطی سرور (و فایل .env محلی) قرار دهید.');
