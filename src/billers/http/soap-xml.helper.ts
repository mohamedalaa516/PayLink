export function wrapSoapEnvelope(innerXml: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">` +
    `<soap:Body>${innerXml}</soap:Body>` +
    `</soap:Envelope>`
  );
}

export function extractXmlTag(xml: string, tagName: string): string | null {
  const regex = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${tagName}[^>]*>([^<]*)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`,
  );
  const match = xml.match(regex);
  return match ? match[1].trim() : null;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}