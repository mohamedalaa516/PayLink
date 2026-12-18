# Design Pattern Catalogue — Biller Integration (Adapter & Factory)

---

## Pattern 1: Adapter Pattern (`IBillerAdapter`)

### 1. Problem
PayLink integrates with utility providers that speak incompatible protocols, payload schemas, and error formats:
- **ElectroCo (Electricity):** Synchronous REST/JSON (later upgraded in v2 to renamed fields, integer piasters, and HMAC-SHA256 signing).
- **AquaCo (Water):** Slower (2–4s) SOAP-style XML over HTTP with custom tags (`<ClientTxRef>`, `<PaidValueEGP>`, `<TxOutcome>`, `<FaultCode>`).
- **TopUpNet (Mobile):** Asynchronous REST/JSON returning `202 Accepted` immediately and delivering final `"success"` or `"failed"` outcomes later via webhook callback.

Without an Adapter layer, `PaymentProcessorService` would accumulate protocol-specific `if/else` branching, XML string building, and HMAC signing inside core financial orchestration—violating the Single Responsibility Principle and breaking NFR-4 (Modifiability) whenever a biller changes its API.

### 2. Code Before (Tightly Coupled Protocol Branching)
```typescript
// BEFORE: PaymentProcessorService directly coupled to each biller's protocol
async sendToBiller(payment: PaymentEntity) {
  if (payment.billerCode === 'ELECTROCO') {
    const res = await fetch('http://electroco:4001/api/v1/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentId: payment.id,
        meterNumber: payment.accountNumber,
        amount: payment.billAmount,
      }),
    });
    const json = await res.json();
    return json.status === 'CONFIRMED' ? 'CONFIRMED' : 'REFUSED';
  } else if (payment.billerCode === 'AQUACO') {
    const xml = `<SubmitWaterPaymentRequest><ClientTxRef>${payment.id}</ClientTxRef></SubmitWaterPaymentRequest>`;
    const res = await fetch('http://aquaco:4002/soap', {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml' },
      body: xml,
    });
    const text = await res.text();
    return text.includes('<TxOutcome>ACCEPTED</TxOutcome>') ? 'CONFIRMED' : 'REFUSED';
  }
  // Every new biller or API v2 change forces edits to core payment processing!
}