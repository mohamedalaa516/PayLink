import http from 'k6/http';
import { check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:3000';
const MODE = __ENV.MODE || 'integration'; // 'integration' | 'payments'
const RATE_RPS = Number(__ENV.RATE_RPS || 100);
const DURATION = __ENV.DURATION || '60s';

const unexpected5xx = new Rate('unexpected_5xx');
const fastEndpointDuration = new Trend('fast_endpoint_duration', true);

export const options = {
  scenarios: {
    sustained_100_rps: {
      executor: 'constant-arrival-rate',
      rate: RATE_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 60,
      maxVUs: 250,
    },
  },
  thresholds: {
    unexpected_5xx: ['rate<0.01'],
    fast_endpoint_duration: ['p(95)<=500'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const iterationId = `${__VU}-${__ITER}-${Date.now()}`;

  if (MODE === 'payments') {
    const roll = Math.random();
    let payload;
    let isFast = true;

    if (roll < 0.5) {
      payload = {
        userId: __ENV.USER_ID || 'load-user-1',
        walletId: __ENV.WALLET_ID || 'load-wallet-1',
        idempotencyKey: `k6-elec-${iterationId}`,
        billerCode: 'ELECTROCO',
        billerCategory: 'electricity',
        accountNumber: '123456',
        billAmount: 50,
      };
    } else if (roll < 0.9) {
      payload = {
        userId: __ENV.USER_ID || 'load-user-1',
        walletId: __ENV.WALLET_ID || 'load-wallet-1',
        idempotencyKey: `k6-topup-${iterationId}`,
        billerCode: 'TOPUPNET',
        billerCategory: 'mobile',
        accountNumber: '01012345678',
        billAmount: 50,
      };
    } else {
      isFast = false;
      payload = {
        userId: __ENV.USER_ID || 'load-user-1',
        walletId: __ENV.WALLET_ID || 'load-wallet-1',
        idempotencyKey: `k6-aqua-${iterationId}`,
        billerCode: 'AQUACO',
        billerCategory: 'water',
        accountNumber: 'WTR-1001',
        billAmount: 50,
      };
    }

    const res = http.post(`${BASE_URL}/payments`, JSON.stringify(payload), {
      headers: { 'Content-Type': 'application/json' },
      tags: { biller: payload.billerCode },
    });

    unexpected5xx.add(res.status >= 500);
    if (isFast) {
      fastEndpointDuration.add(res.timings.duration);
    }

    check(res, {
      'payment endpoint did not return 5xx': (r) => r.status > 0 && r.status < 500,
    });
    return;
  }

  // Default MODE='integration': exercises live NestJS -> Adapter -> Factory -> Mock Billers
  // 60% ElectroCo v2 (HMAC-SHA256 signed inquiry) + 40% TopUpNet (account inquiry + fee preview)
  const isElectro = Math.random() < 0.6;
  const url = isElectro
    ? `${BASE_URL}/billers/electroco/inquiry?accountNumber=123456`
    : `${BASE_URL}/billers/topupnet/inquiry?accountNumber=01012345678&amount=103`;

  const res = http.get(url, {
    tags: { biller: isElectro ? 'ELECTROCO_V2' : 'TOPUPNET' },
  });

  unexpected5xx.add(res.status >= 500);
  fastEndpointDuration.add(res.timings.duration);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'valid EGP preview returned': (r) => r.body && r.body.includes('"currency":"EGP"'),
  });
}