const http = require('node:http');

const PORT = Number(process.env.PORT || 4003);
const DEFAULT_CALLBACK_URL =
  process.env.DEFAULT_CALLBACK_URL || 'http://app:3000/billers/topupnet/callback';

const DEFAULT_FAULT = {
  mode: 'NORMAL', // 'NORMAL' | 'REFUSE_SYNC' | 'OUTAGE'
  delayMs: Number(process.env.DEFAULT_DELAY_MS ?? 15),
  callbackDelayMs: Number(process.env.DEFAULT_CALLBACK_DELAY_MS ?? 1500),
  callbackOutcome: 'success', // 'success' | 'failed'
  callbackReason: 'Subscriber line cannot accept top-up',
  duplicateCallbacks: 1, // set to 2 to simulate Hard Case #6 automatically
  suppressCallback: false,
  errorCode: 'TOPUP_REJECTED',
  errorMessage: 'TopUpNet rejected the request',
};

let fault = { ...DEFAULT_FAULT };
const topups = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

function isValidPhone(phoneNumber) {
  if (!phoneNumber || phoneNumber === '00000000000' || phoneNumber.toUpperCase().startsWith('INVALID')) {
    return false;
  }
  return /^\d{10,15}$/.test(phoneNumber);
}

async function deliverCallback(targetUrl, payload, count) {
  for (let i = 1; i <= count; i++) {
    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      console.log(
        `[TopUpNet Mock] callback #${i}/${count} for ${payload.paymentId} -> ${targetUrl} (HTTP ${response.status})`,
      );
    } catch (err) {
      console.error(
        `[TopUpNet Mock] callback #${i}/${count} failed for ${payload.paymentId} -> ${targetUrl}: ${err.message}`,
      );
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  try {
    if (method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { status: 'ok', service: 'topupnet' });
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
      if (opts.clearData) topups.clear();
      return sendJson(res, 200, { reset: true, fault });
    }

    if (method === 'POST' && pathname === '/_fault/trigger-callback') {
      const raw = await readRawBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const existing = topups.get(body.paymentId);
      const targetUrl = body.callbackUrl || existing?.callbackUrl || DEFAULT_CALLBACK_URL;
      const status = body.status || 'success';
      const payload = {
        paymentId: body.paymentId,
        transactionId: body.transactionId || existing?.transactionId || `TOP-${body.paymentId}`,
        status,
        reason: status === 'failed' ? body.reason || fault.callbackReason : undefined,
        timestamp: new Date().toISOString(),
      };
      if (existing) {
        existing.status = status;
        existing.reason = payload.reason;
      }
      await deliverCallback(targetUrl, payload, Number(body.count || 1));
      return sendJson(res, 200, { triggered: true, targetUrl, payload });
    }

    // Account inquiry / line validation
    if (method === 'GET' && pathname.startsWith('/api/v1/accounts/')) {
      const phoneNumber = decodeURIComponent(pathname.slice('/api/v1/accounts/'.length));
      if (fault.mode === 'OUTAGE') {
        return sendJson(res, 503, { errorCode: 'SERVICE_UNAVAILABLE', message: 'TopUpNet outage' });
      }
      if (fault.delayMs > 0) await sleep(fault.delayMs);

      if (!isValidPhone(phoneNumber)) {
        return sendJson(res, 404, {
          errorCode: 'PHONE_NOT_FOUND',
          message: `Mobile number ${phoneNumber} is invalid or not found`,
        });
      }

      return sendJson(res, 200, {
        phoneNumber,
        operator: 'TopUpNet',
        status: 'ACTIVE',
        minAmount: 5,
        maxAmount: 10000,
        currency: 'EGP',
      });
    }

    // Submit async top-up
    if (method === 'POST' && pathname === '/api/v1/topups') {
      const raw = await readRawBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const { paymentId, phoneNumber, amount, callbackUrl } = body;

      if (!paymentId || !phoneNumber || typeof amount !== 'number' || amount <= 0) {
        return sendJson(res, 400, {
          status: 'failed',
          errorCode: 'INVALID_REQUEST',
          message: 'paymentId, phoneNumber, and positive numeric amount are required',
        });
      }

      if (fault.mode === 'OUTAGE') {
        return sendJson(res, 503, { errorCode: 'SERVICE_UNAVAILABLE', message: 'TopUpNet outage' });
      }

      if (fault.delayMs > 0) await sleep(fault.delayMs);

      if (fault.mode === 'REFUSE_SYNC' || !isValidPhone(phoneNumber)) {
        const errorCode = !isValidPhone(phoneNumber) ? 'PHONE_NOT_FOUND' : fault.errorCode;
        const message = !isValidPhone(phoneNumber)
          ? `Mobile number ${phoneNumber} is invalid`
          : fault.errorMessage;
        const refused = { paymentId, status: 'failed', errorCode, reason: message };
        topups.set(paymentId, refused);
        return sendJson(res, 422, refused);
      }

      const transactionId = `TOP-${paymentId}`;
      const resolvedCallbackUrl = callbackUrl || DEFAULT_CALLBACK_URL;

      const record = {
        paymentId,
        transactionId,
        phoneNumber,
        amount: Number((Math.round(amount * 100) / 100).toFixed(2)),
        callbackUrl: resolvedCallbackUrl,
        status: 'accepted',
      };
      topups.set(paymentId, record);

      // Snapshot fault config at request time before scheduling async callback
      const { callbackDelayMs, callbackOutcome, callbackReason, duplicateCallbacks, suppressCallback } = fault;

      if (!suppressCallback) {
        setTimeout(() => {
          record.status = callbackOutcome;
          record.reason = callbackOutcome === 'failed' ? callbackReason : undefined;

          const callbackPayload = {
            paymentId,
            transactionId,
            status: callbackOutcome,
            reason: record.reason,
            timestamp: new Date().toISOString(),
          };
          void deliverCallback(resolvedCallbackUrl, callbackPayload, Math.max(1, Number(duplicateCallbacks || 1)));
        }, Math.max(0, Number(callbackDelayMs)));
      }

      return sendJson(res, 202, {
        status: 'accepted',
        transactionId,
        paymentId,
      });
    }

    // Status query endpoint (for Unknown retry scheduler)
    if (method === 'GET' && pathname.startsWith('/api/v1/topups/')) {
      const paymentId = decodeURIComponent(pathname.slice('/api/v1/topups/'.length));
      if (fault.mode === 'OUTAGE') {
        return sendJson(res, 503, { errorCode: 'SERVICE_UNAVAILABLE', message: 'TopUpNet outage' });
      }
      const record = topups.get(paymentId);
      if (!record) {
        return sendJson(res, 404, { paymentId, status: 'NOT_FOUND' });
      }
      return sendJson(res, 200, {
        paymentId: record.paymentId,
        transactionId: record.transactionId,
        status: record.status,
        reason: record.reason,
      });
    }

    return sendJson(res, 404, { errorCode: 'ROUTE_NOT_FOUND', message: `${method} ${pathname} not found` });
  } catch (err) {
    return sendJson(res, 400, { errorCode: 'BAD_REQUEST', message: err.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[TopUpNet Mock] async REST server listening on port ${PORT}`);
});