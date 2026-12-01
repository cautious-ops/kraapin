import crypto from 'crypto';
import {
  ADMIN_EMAIL,
  AdminNotificationRecord,
  PushSubscriptionRecord,
  getAdminPushSubscriptions,
  getStoredVapidKeys,
  getUserPushSubscriptions,
  removePushSubscriptionByEndpoint,
  saveVapidKeys,
} from './store';

function padBuffer(buf: Buffer, length: number): Buffer {
  if (buf.length === length) return buf;
  if (buf.length < length) {
    return Buffer.concat([Buffer.alloc(length - buf.length, 0), buf]);
  }
  return buf.subarray(buf.length - length);
}

export function generateVapidKeyPair(): { publicKey: string; privateKey: string } {
  const curve = crypto.createECDH('prime256v1');
  curve.generateKeys();
  const publicKey = padBuffer(curve.getPublicKey(), 65).toString('base64url');
  const privateKey = padBuffer(curve.getPrivateKey(), 32).toString('base64url');
  return { publicKey, privateKey };
}

export function getOrCreateVapidKeys(): { publicKey: string; privateKey: string } {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }

  const stored = getStoredVapidKeys();
  if (stored?.publicKey && stored?.privateKey) {
    return stored;
  }

  const generated = generateVapidKeyPair();
  return saveVapidKeys(generated);
}

function createVapidAuthHeader(
  endpoint: string,
  subject: string,
  publicKeyB64Url: string,
  privateKeyB64Url: string
): string {
  const origin = new URL(endpoint).origin;
  const pubBuf = Buffer.from(publicKeyB64Url, 'base64url');
  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
    throw new Error('Invalid VAPID public key');
  }
  const x = pubBuf.subarray(1, 33).toString('base64url');
  const y = pubBuf.subarray(33, 65).toString('base64url');

  const headerB64 = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({
      aud: origin,
      exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
      sub: subject,
    })
  ).toString('base64url');

  const signingInput = `${headerB64}.${payloadB64}`;
  const ecPrivateKey = crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: privateKeyB64Url,
      x,
      y,
    },
    format: 'jwk',
  });

  const sig = crypto
    .sign('sha256', Buffer.from(signingInput, 'utf8'), {
      key: ecPrivateKey,
      dsaEncoding: 'ieee-p1363',
    })
    .toString('base64url');

  return `vapid t=${signingInput}.${sig}, k=${publicKeyB64Url}`;
}

/**
 * Encrypts a Web Push payload according to RFC 8291 (aes128gcm content encoding).
 */
export function encryptWebPushPayload(
  userPublicKeyB64Url: string,
  userAuthB64Url: string,
  payloadText: string
): Buffer {
  const uaPublic = Buffer.from(userPublicKeyB64Url, 'base64url');
  if (uaPublic.length !== 65) {
    throw new Error('Subscription p256dh key must be 65 bytes.');
  }

  const authSecret = Buffer.from(userAuthB64Url, 'base64url');
  if (authSecret.length < 16) {
    throw new Error('Subscription auth secret must be at least 16 bytes.');
  }

  const localCurve = crypto.createECDH('prime256v1');
  const asPublic = padBuffer(localCurve.generateKeys(), 65);
  const sharedSecret = localCurve.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);

  const ikmInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, ikmInfo, 32));

  const cek = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)
  );

  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  const idLen = Buffer.from([asPublic.length]);

  const paddedPlaintext = Buffer.concat([Buffer.from(payloadText, 'utf8'), Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(paddedPlaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([salt, recordSize, idLen, asPublic, encrypted, authTag]);
}

export interface WebPushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  icon?: string;
  badge?: string;
}

export async function sendWebPushToSubscriptions(
  subscriptions: PushSubscriptionRecord[],
  payload: WebPushPayload
): Promise<{ sent: number; failed: number }> {
  if (!subscriptions.length) {
    return { sent: 0, failed: 0 };
  }

  const keys = getOrCreateVapidKeys();
  const subject = `mailto:${ADMIN_EMAIL || 'martin.mbuco@gmail.com'}`;
  const serialized = JSON.stringify({
    title: payload.title,
    body: payload.body,
    tag: payload.tag || 'kra-checker-alert',
    url: payload.url || '/',
    icon: payload.icon || '/kra-icon-192-v2.png',
    badge: payload.badge || '/kra-icon-192-v2.png',
  });

  let sent = 0;
  let failed = 0;

  await Promise.all(
    subscriptions.map(async (item) => {
      try {
        const encryptedBody = encryptWebPushPayload(
          item.subscription.keys.p256dh,
          item.subscription.keys.auth,
          serialized
        );
        const authHeader = createVapidAuthHeader(
          item.endpoint,
          subject,
          keys.publicKey,
          keys.privateKey
        );

        const response = await fetch(item.endpoint, {
          method: 'POST',
          headers: {
            TTL: '300',
            Urgency: 'high',
            'Content-Type': 'application/octet-stream',
            'Content-Encoding': 'aes128gcm',
            Authorization: authHeader,
          },
          body: new Uint8Array(encryptedBody),
          signal: AbortSignal.timeout(5000),
        });

        if (response.ok) {
          sent += 1;
        } else {
          failed += 1;
          if (response.status === 404 || response.status === 410) {
            removePushSubscriptionByEndpoint(item.endpoint);
          }
        }
      } catch {
        failed += 1;
      }
    })
  );

  return { sent, failed };
}

export async function notifyAdminsViaWebPush(notif: AdminNotificationRecord): Promise<void> {
  try {
    const subs = getAdminPushSubscriptions();
    if (!subs.length) return;
    await sendWebPushToSubscriptions(subs, {
      title: notif.title,
      body: notif.message,
      tag: notif.id,
      url: `/?notif_view=admin-activity&notif_id=${encodeURIComponent(notif.id)}`,
    });
  } catch {
    // Non-fatal push error
  }
}

export async function notifyUserViaWebPush(
  userSub: string,
  payload: WebPushPayload
): Promise<{ sent: number; failed: number }> {
  try {
    const subs = getUserPushSubscriptions(userSub);
    return await sendWebPushToSubscriptions(subs, payload);
  } catch {
    return { sent: 0, failed: 0 };
  }
}
