const http = require('node:http');

const PORT = Number(process.env.PORT || 4002);

const SEEDED_WATER_BILLS = {
  'WTR-1001': { subscriberName: 'Sara Ahmed', duePiasters: 20000 },
  'WTR-1002': { subscriberName: 'Karim Adel', duePiasters: 15000 },
  'WTR-1003': { subscriberName: 'Nadia Youssef', duePiasters: 35000 },
};

const DEFAULT_FAULT = {
  mode: 'NORMAL', // 'NORMAL' | 'REFUSE' | 'OUTAGE'
  delayMs: null, // if non-null, overrides random [minDelayMs, maxDelayMs]
  minDelayMs: Number(process.env.DEFAULT_MIN_DELAY_MS ?? 2000),
  maxDelayMs: Number(process.env.DEFAULT_MAX_DELAY_MS ?? 4000),
  applyDelayToQuery: false,
  faultCode: 'ERR_WATER_REFUSED',
  faultDetail: 'AquaCo refused the water bill payment',
};

let fault = { ...DEFAULT_FAULT };
const transactions = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function computeDelay() {
  if (fault.delayMs !== null && fault.delayMs !== undefined) {
    return Math.max(0, Number(fault.delayMs));
  }
  const min = Math.max(0, fault.minDelayMs);
  const max = Math.max(min, fault.maxDelayMs);
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractTag(xml, tagName) {
  const regex = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}[^>]*>([^<]*)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`);
  const match = xml.match(regex);
  return match ? match[1].trim() : null;
}

function soapWrap(innerXml) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${innerXml}</soap:Body></soap:Envelope>`;
}

function sendXml(res, statusCode, xmlBody) {
  if (res.writableEnded) return;
  res.writeHead(statusCode, {
    'Content-Type': 'text/xml; charset=utf-8',
    'Content-Length': Buffer.byteLength(xmlBody),
  });
  res.end(xmlBody);
}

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

function lookupWaterBill(subscriberCode) {
  if (!subscriberCode || subscriberCode === 'WTR-9999' || subscriberCode.toUpperCase().startsWith('INVALID')) {
    return null;
  }
  return (
    SEEDED_WATER_BILLS[subscriberCode] || {
      subscriberName: 'AquaCo Subscriber',
      duePiasters: 25000,
    }
  );
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  try {
    if (method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { status: 'ok', service: 'aquaco' });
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
      if (opts.clearData) transactions.clear();
      return sendJson(res, 200, { reset: true, fault });
    }

    if (method === 'POST' && pathname === '/soap') {
      const xml = await readRawBody(req);

      if (fault.mode === 'OUTAGE') {
        return sendXml(
          res,
          503,
          soapWrap(
            `<soap:Fault><faultcode>ERR_SERVICE_UNAVAILABLE</faultcode><faultstring>AquaCo SOAP gateway unavailable</faultstring></soap:Fault>`,
          ),
        );
      }

      // 1) Bill Inquiry
      if (xml.includes('BillInquiryRequest')) {
        const delay = computeDelay();
        if (delay > 0) await sleep(delay);

        const subscriberCode = extractTag(xml, 'SubscriberCode');
        const bill = lookupWaterBill(subscriberCode);
        if (!bill) {
          return sendXml(
            res,
            404,
            soapWrap(
              `<BillInquiryResponse><TxOutcome>REJECTED</TxOutcome><FaultCode>ERR_SUBSCRIBER_NOT_FOUND</FaultCode><FaultDetail>Subscriber ${escapeXml(subscriberCode)} not found</FaultDetail></BillInquiryResponse>`,
            ),
          );
        }

        return sendXml(
          res,
          200,
          soapWrap(
            `<BillInquiryResponse><SubscriberCode>${escapeXml(subscriberCode)}</SubscriberCode><SubscriberName>${escapeXml(bill.subscriberName)}</SubscriberName><DueValueEGP>${(bill.duePiasters / 100).toFixed(2)}</DueValueEGP><Currency>EGP</Currency></BillInquiryResponse>`,
          ),
        );
      }

      // 2) Submit Water Payment
      if (xml.includes('SubmitWaterPaymentRequest')) {
        const delay = computeDelay();
        if (delay > 0) await sleep(delay);

        const clientTxRef = extractTag(xml, 'ClientTxRef');
        const subscriberCode = extractTag(xml, 'SubscriberCode');
        const paidValueStr = extractTag(xml, 'PaidValueEGP');
        const paidValue = Number(paidValueStr);

        if (!clientTxRef || !subscriberCode || !Number.isFinite(paidValue) || paidValue <= 0) {
          return sendXml(
            res,
            400,
            soapWrap(
              `<SubmitWaterPaymentResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>REJECTED</TxOutcome><FaultCode>ERR_INVALID_XML_PAYLOAD</FaultCode><FaultDetail>Missing or invalid ClientTxRef, SubscriberCode, or PaidValueEGP</FaultDetail></SubmitWaterPaymentResponse>`,
            ),
          );
        }

        if (fault.mode === 'REFUSE') {
          const refused = {
            clientTxRef,
            outcome: 'REJECTED',
            faultCode: fault.faultCode,
            faultDetail: fault.faultDetail,
          };
          transactions.set(clientTxRef, refused);
          return sendXml(
            res,
            200,
            soapWrap(
              `<SubmitWaterPaymentResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>REJECTED</TxOutcome><FaultCode>${escapeXml(fault.faultCode)}</FaultCode><FaultDetail>${escapeXml(fault.faultDetail)}</FaultDetail></SubmitWaterPaymentResponse>`,
            ),
          );
        }

        const bill = lookupWaterBill(subscriberCode);
        if (!bill) {
          const refused = {
            clientTxRef,
            outcome: 'REJECTED',
            faultCode: 'ERR_SUBSCRIBER_NOT_FOUND',
            faultDetail: `Subscriber ${subscriberCode} does not exist`,
          };
          transactions.set(clientTxRef, refused);
          return sendXml(
            res,
            200,
            soapWrap(
              `<SubmitWaterPaymentResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>REJECTED</TxOutcome><FaultCode>ERR_SUBSCRIBER_NOT_FOUND</FaultCode><FaultDetail>${escapeXml(refused.faultDetail)}</FaultDetail></SubmitWaterPaymentResponse>`,
            ),
          );
        }

        const paidPiasters = Math.round(paidValue * 100);
        if (paidPiasters > bill.duePiasters) {
          const detail = `Payment ${(paidPiasters / 100).toFixed(2)} EGP exceeds due water bill ${(bill.duePiasters / 100).toFixed(2)} EGP`;
          const refused = {
            clientTxRef,
            outcome: 'REJECTED',
            faultCode: 'ERR_AMOUNT_EXCEEDED',
            faultDetail: detail,
          };
          transactions.set(clientTxRef, refused);
          return sendXml(
            res,
            200,
            soapWrap(
              `<SubmitWaterPaymentResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>REJECTED</TxOutcome><FaultCode>ERR_AMOUNT_EXCEEDED</FaultCode><FaultDetail>${escapeXml(detail)}</FaultDetail></SubmitWaterPaymentResponse>`,
            ),
          );
        }

        const receiptNo = `AQUA-${clientTxRef}`;
        transactions.set(clientTxRef, {
          clientTxRef,
          subscriberCode,
          paidPiasters,
          outcome: 'ACCEPTED',
          receiptNo,
        });

        return sendXml(
          res,
          200,
          soapWrap(
            `<SubmitWaterPaymentResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>ACCEPTED</TxOutcome><WaterReceiptNo>${escapeXml(receiptNo)}</WaterReceiptNo></SubmitWaterPaymentResponse>`,
          ),
        );
      }

      // 3) Payment Status Query (for Unknown retry scheduler)
      if (xml.includes('PaymentStatusRequest')) {
        if (fault.applyDelayToQuery) {
          const delay = computeDelay();
          if (delay > 0) await sleep(delay);
        }

        const clientTxRef = extractTag(xml, 'ClientTxRef');
        const tx = transactions.get(clientTxRef);
        if (!tx) {
          return sendXml(
            res,
            200,
            soapWrap(
              `<PaymentStatusResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>NOT_FOUND</TxOutcome><FaultCode>ERR_TX_NOT_FOUND</FaultCode><FaultDetail>Transaction not found</FaultDetail></PaymentStatusResponse>`,
            ),
          );
        }

        if (tx.outcome === 'ACCEPTED') {
          return sendXml(
            res,
            200,
            soapWrap(
              `<PaymentStatusResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>ACCEPTED</TxOutcome><WaterReceiptNo>${escapeXml(tx.receiptNo)}</WaterReceiptNo></PaymentStatusResponse>`,
            ),
          );
        }

        return sendXml(
          res,
          200,
          soapWrap(
            `<PaymentStatusResponse><ClientTxRef>${escapeXml(clientTxRef)}</ClientTxRef><TxOutcome>REJECTED</TxOutcome><FaultCode>${escapeXml(tx.faultCode)}</FaultCode><FaultDetail>${escapeXml(tx.faultDetail)}</FaultDetail></PaymentStatusResponse>`,
          ),
        );
      }

      return sendXml(
        res,
        400,
        soapWrap(
          `<soap:Fault><faultcode>ERR_UNKNOWN_OPERATION</faultcode><faultstring>Unsupported SOAP operation</faultstring></soap:Fault>`,
        ),
      );
    }

    return sendJson(res, 404, { error: `${method} ${pathname} not found` });
  } catch (err) {
    return sendXml(
      res,
      400,
      soapWrap(
        `<soap:Fault><faultcode>ERR_BAD_REQUEST</faultcode><faultstring>${escapeXml(err.message)}</faultstring></soap:Fault>`,
      ),
    );
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[AquaCo Mock] SOAP XML server listening on port ${PORT}`);
});