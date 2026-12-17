const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 4001);
const HMAC_SECRET = process.env.ELECTROCO_HMAC_SECRET || 'electroco-v2-secret';

const SEEDED_BILLS_PIASTERS = {
  '123456': { customerName: 'Sara Ahmed', amountPiasters: 35000, dueDate: '2026-12-31' },
  '654321': { customerName: 'Omar Hassan', amountPiasters: 50000, dueDate: '2026-12-31' },
  '111111': { customerName: 'Mona Khaled', amountPiasters: 12050, dueDate: '2026-12-31' },
};

const DEFAULT_FAULT = {
  mode: 'NORMAL', // 'NORMAL' | 'REFUSE' | 'OUTAGE'
  delayMs: Number(process.env.DEFAULT_DELAY_MS ?? 20),
  applyDelayToQuery: false,
  recordDuringDelay: true,
  errorCode: 'ELEC_REFUSED',
  errorMessage: 'Payment refused by ElectroCo',
};

let fault = { ...DEFAULT_FAULT };
const payments = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const piastersToEgp = (piasters) => Number((piasters / 100).toFixed(2));

function sendJson(res, statusCode, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function verifyHmac(payloadToSign, providedSignature) {
  if (!providedSignature || typeof providedSignature !== 'string') return false;
  const expectedHex = crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(payloadToSign, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(providedSignature.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function lookupBill(meterNumber) {
  if (!meterNumber || meterNumber === '000000' || meterNumber.toUpperCase().startsWith('INVALID')) {
    return null;
  }
  return (
    SEEDED_BILLS_PIASTERS[meterNumber] || {
      customerName: 'ElectroCo Customer',
      amountPiasters: 35000,
      dueDate: '2026-12-31',
    }
  );
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  try {
    // Health & fault control endpoints
    if (method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { status: 'ok', service: 'electroco' });
    }

    if (method === 'GET' && pathname === '/_fault') {
      return sendJson(res, 200, fault);
    }

    if (method === 'POST' && pathname === '/_fault') {
      const raw = await readRawBody(req);
      const patch = raw ? JSON.parse(raw) : {};
      fault = { ...fault, ...patch };
      return sendJson(res, 200, { updated: true, fault });
    }

    if (method === 'POST' && pathname === '/_fault/reset') {
      const raw = await readRawBody(req);
      const opts = raw ? JSON.parse(raw) : {};
      fault = { ...DEFAULT_FAULT };
      if (opts.clearData) payments.clear();
      return sendJson(res, 200, { reset: true, fault });
    }

    // ==================== API v1 (EGP pounds, unsigned) ====================
    if (method === 'GET' && pathname.startsWith('/api/v1/bills/')) {
      const meterNumber = decodeURIComponent(pathname.slice('/api/v1/bills/'.length));
      if (fault.mode === 'OUTAGE') {
        return sendJson(res, 503, { errorCode: 'SERVICE_UNAVAILABLE', message: 'ElectroCo outage' });
      }
      if (fault.delayMs > 0) await sleep(fault.delayMs);

      const bill = lookupBill(meterNumber);
      if (!bill) {
        return sendJson(res, 404, { errorCode: 'METER_NOT_FOUND', message: `Meter ${meterNumber} not found` });
      }
      return sendJson(res, 200, {
        meterNumber,
        customerName: bill.customerName,
        amount: piastersToEgp(bill.amountPiasters),
        currency: 'EGP',
        dueDate: bill.dueDate,
      });
    }

    if (method === 'POST' && pathname === '/api/v1/payments') {
      const raw = await readRawBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const { paymentId, meterNumber, amount } = body;

      if (!paymentId || !meterNumber || typeof amount !== 'number' || amount <= 0) {
        return sendJson(res, 400, {
          status: 'REFUSED',
          errorCode: 'INVALID_REQUEST',
          message: 'paymentId, meterNumber, and positive numeric amount are required',
        });
      }

      if (fault.mode === 'OUTAGE') {
        return sendJson(res, 503, { errorCode: 'SERVICE_UNAVAILABLE', message: 'ElectroCo outage' });
      }

      if (fault.delayMs > 0) await sleep(fault.delayMs);

      if (fault.mode === 'REFUSE') {
        const refused = {
          paymentId,
          status: 'REFUSED',
          errorCode: fault.errorCode,
          message: fault.errorMessage,
        };
        payments.set(paymentId, refused);
        return sendJson(res, 422, refused);
      }

      const bill = lookupBill(meterNumber);
      if (!bill) {
        const refused = {
          paymentId,
          status: 'REFUSED',
          errorCode: 'METER_NOT_FOUND',
          message: `Meter ${meterNumber} not found`,
        };
        payments.set(paymentId, refused);
        return sendJson(res, 422, refused);
      }

      const record = {
        paymentId,
        meterNumber,
        amount: piastersToEgp(Math.round(amount * 100)),
        amountPiasters: Math.round(amount * 100),
        status: 'CONFIRMED',
        billerReference: `ELEC-${paymentId}`,
      };

      if (fault.recordDuringDelay || !req.destroyed) {
        payments.set(paymentId, record);
      }

      return sendJson(res, 200, record);
    }

    if (method === 'GET' && pathname.startsWith('/api/v1/payments/')) {
      const paymentId = decodeURIComponent(pathname.slice('/api/v1/payments/'.length));
      if (fault.mode === 'OUTAGE') {
        return sendJson(res, 503, { errorCode: 'SERVICE_UNAVAILABLE', message: 'ElectroCo outage' });
      }
      if (fault.applyDelayToQuery && fault.delayMs > 0) await sleep(fault.delayMs);

      const record = payments.get(paymentId);
      if (!record) {
        return sendJson(res, 404, { paymentId, status: 'NOT_FOUND', message: 'Payment not found' });
      }
      return sendJson(res, 200, record);
    }

    // ==================== API v2 (Renamed fields, integer piasters, HMAC signed) ====================
    if (pathname.startsWith('/api/v2/')) {
      const raw = method === 'POST' ? await readRawBody(req) : '';
      const payloadToSign = method === 'POST' ? raw : pathname;
      const sig = req.headers['x-electroco-signature'];

      if (!verifyHmac(payloadToSign, sig)) {
        return sendJson(res, 401, {
          tx_state: 'REJECTED',
          error_code: 'INVALID_SIGNATURE',
          detail: 'Missing or invalid X-ElectroCo-Signature header',
        });
      }

      if (fault.mode === 'OUTAGE') {
        return sendJson(res, 503, { error_code: 'SERVICE_UNAVAILABLE', detail: 'ElectroCo v2 outage' });
      }

      if (method === 'GET' && pathname.startsWith('/api/v2/invoices/')) {
        const accountRef = decodeURIComponent(pathname.slice('/api/v2/invoices/'.length));
        if (fault.delayMs > 0) await sleep(fault.delayMs);

        const bill = lookupBill(accountRef);
        if (!bill) {
          return sendJson(res, 404, { error_code: 'ACCOUNT_NOT_FOUND', detail: `Account ${accountRef} not found` });
        }
        return sendJson(res, 200, {
          account_ref: accountRef,
          subscriber_name: bill.customerName,
          amount_piasters: bill.amountPiasters,
          currency: 'EGP',
          due_date: bill.dueDate,
        });
      }

      if (method === 'POST' && pathname === '/api/v2/transactions') {
        const body = raw ? JSON.parse(raw) : {};
        const { external_tx_id, account_ref, amount_piasters } = body;

        if (!external_tx_id || !account_ref || !Number.isInteger(amount_piasters) || amount_piasters <= 0) {
          return sendJson(res, 400, {
            tx_state: 'REJECTED',
            error_code: 'INVALID_AMOUNT_FORMAT',
            detail: 'external_tx_id, account_ref, and positive integer amount_piasters are required',
          });
        }

        if (fault.delayMs > 0) await sleep(fault.delayMs);

        if (fault.mode === 'REFUSE') {
          const refused = {
            paymentId: external_tx_id,
            status: 'REFUSED',
            errorCode: fault.errorCode,
            message: fault.errorMessage,
          };
          payments.set(external_tx_id, refused);
          return sendJson(res, 422, {
            external_tx_id,
            tx_state: 'REJECTED',
            error_code: fault.errorCode,
            detail: fault.errorMessage,
          });
        }

        const bill = lookupBill(account_ref);
        if (!bill) {
          return sendJson(res, 422, {
            external_tx_id,
            tx_state: 'REJECTED',
            error_code: 'ACCOUNT_NOT_FOUND',
            detail: `Account ${account_ref} not found`,
          });
        }

        const providerRef = `ELEC2-${external_tx_id}`;
        const record = {
          paymentId: external_tx_id,
          meterNumber: account_ref,
          amountPiasters: amount_piasters,
          status: 'CONFIRMED',
          billerReference: providerRef,
        };

        if (fault.recordDuringDelay || !req.destroyed) {
          payments.set(external_tx_id, record);
        }

        return sendJson(res, 200, {
          external_tx_id,
          account_ref,
          amount_piasters,
          tx_state: 'PAID',
          provider_ref: providerRef,
        });
      }

      if (method === 'GET' && pathname.startsWith('/api/v2/transactions/')) {
        const externalTxId = decodeURIComponent(pathname.slice('/api/v2/transactions/'.length));
        if (fault.applyDelayToQuery && fault.delayMs > 0) await sleep(fault.delayMs);

        const record = payments.get(externalTxId);
        if (!record) {
          return sendJson(res, 404, { external_tx_id: externalTxId, tx_state: 'NOT_FOUND' });
        }
        return sendJson(res, 200, {
          external_tx_id: externalTxId,
          tx_state: record.status === 'CONFIRMED' ? 'PAID' : 'REJECTED',
          provider_ref: record.billerReference,
          error_code: record.errorCode,
          detail: record.message,
        });
      }
    }

    return sendJson(res, 404, { errorCode: 'ROUTE_NOT_FOUND', message: `${method} ${pathname} not found` });
  } catch (err) {
    return sendJson(res, 400, { errorCode: 'BAD_REQUEST', message: err.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[ElectroCo Mock] listening on port ${PORT} (v1 + v2 ready)`);
});