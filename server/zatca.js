'use strict';
/* ZATCA Phase 2 (Fatoora) server side: private key, certificate request (CSR), mode switch, counter and hash chain.
   The private key never leaves this server. Mode is OFF until an administrator completes onboarding.
   Written from ZATCA's published Security Features and XML implementation standards (v1.2). It must be checked
   against ZATCA's official SDK validator and the sandbox before real use. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/* ---------- tiny DER encoder (enough for a PKCS#10 request) ---------- */
const len = n => n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]);
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(body.length), body]); };
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...p);
const oid = s => { const a = s.split('.').map(Number); const out = [a[0] * 40 + a[1]]; for (const x of a.slice(2)) { const t = []; let v = x; t.unshift(v & 127); v = Math.floor(v / 128); while (v > 0) { t.unshift((v & 127) | 128); v = Math.floor(v / 128); } out.push(...t); } return tlv(0x06, Buffer.from(out)); };
const utf8 = s => tlv(0x0c, Buffer.from(String(s), 'utf8'));
const printable = s => tlv(0x13, Buffer.from(String(s), 'ascii'));
const int0 = tlv(0x02, Buffer.from([0]));
const OID = { C: '2.5.4.6', O: '2.5.4.10', OU: '2.5.4.11', CN: '2.5.4.3', SN: '2.5.4.5', title: '2.5.4.12', businessCategory: '2.5.4.15', registeredAddress: '2.5.4.26', UID: '0.9.2342.19200300.100.1.1' };
const rdn = (k, v, printableStr) => set(seq(oid(OID[k]), printableStr ? printable(v) : utf8(v)));

const ENVS = {
  sandbox: { base: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal', template: 'TSTZATCA-Code-Signing' },
  simulation: { base: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation', template: 'PREZATCA-Code-Signing' },
  production: { base: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/core', template: 'ZATCA-Code-Signing' }
};
const PIH0 = 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

module.exports = function zatca(api) {
  const { DATA, log } = api;
  const cfgFile = path.join(DATA, 'zatca.json');
  const keyFile = path.join(DATA, 'zatca-key.pem');
  const chainFile = path.join(DATA, 'zatca-chain.json');
  const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
  const write = (f, o, mode) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o, null, 2), mode ? { mode } : undefined); fs.renameSync(t, f); };

  /* mode: 'off' (basic QR invoices, nothing sent) | 'on' (invoices are signed and sent). Starts off. */
  let CFG = read(cfgFile, { mode: 'off', env: 'sandbox', csr: null, compliance: null, production: null, unit: '', device: 'ServicePro-1' });
  const save = () => write(cfgFile, CFG, 0o600);
  /* chain: last counter and last invoice hash; reservations are made and finished in one locked step */
  let CHAIN = read(chainFile, { icv: 0, pih: PIH0, docs: {} });
  const saveChain = () => write(chainFile, CHAIN);

  function ensureKey() {
    if (fs.existsSync(keyFile)) return crypto.createPrivateKey(fs.readFileSync(keyFile));
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
    fs.writeFileSync(keyFile, privateKey.export({ type: 'sec1', format: 'pem' }), { mode: 0o600 });
    log('ZATCA: a new private key was created (kept only on this server)');
    return privateKey;
  }

  /* certificate request in the layout ZATCA's onboarding expects */
  function makeCsr(p) {
    const need = (v, n) => { if (!String(v || '').trim()) throw new Error(n + ' is required'); return String(v).trim(); };
    const vat = need(p.vat, 'VAT number');
    if (!/^3\d{13}3$/.test(vat)) throw new Error('The VAT number must be 15 digits, starting and ending with 3');
    const org = need(p.org, 'Company name'), unit = need(p.unit, 'Branch or unit name'), cn = need(p.cn || org, 'Common name');
    const addr = need(p.address, 'Address (city and district)'), biz = need(p.business, 'Business category');
    const type = String(p.invoiceTypes || '1100'); if (!/^[01]{4}$/.test(type)) throw new Error('Invoice types must be four digits of 0 or 1, for example 1100');
    const env = ENVS[CFG.env] || ENVS.sandbox;
    const key = ensureKey(), pub = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' });
    const serial = '1-ServicePro|2-1.0|3-' + (CFG.device || 'ServicePro-1');
    const subject = seq(rdn('C', 'SA', true), rdn('OU', unit), rdn('O', org), rdn('CN', cn));
    const san = seq(tlv(0xa4, seq(rdn('SN', serial), rdn('UID', vat), rdn('title', type), rdn('registeredAddress', addr), rdn('businessCategory', biz))));
    const exts = seq(
      seq(oid('1.3.6.1.4.1.311.20.2'), tlv(0x04, printable(env.template))),
      seq(oid('2.5.29.17'), tlv(0x04, san)));
    const attrs = tlv(0xa0, seq(oid('1.2.840.113549.1.9.14'), set(exts)));
    const info = seq(int0, subject, pub, attrs);
    const sigAlg = seq(oid('1.2.840.10045.4.3.2'));   /* ecdsa-with-SHA256 */
    const sig = crypto.sign('sha256', info, { key, dsaEncoding: 'der' });
    const der = seq(info, sigAlg, tlv(0x03, Buffer.concat([Buffer.from([0]), sig])));
    const pem = '-----BEGIN CERTIFICATE REQUEST-----\n' + der.toString('base64').replace(/(.{64})/g, '$1\n').replace(/\n$/, '') + '\n-----END CERTIFICATE REQUEST-----\n';
    return { pem, der };
  }


  /* ---------- certificate helpers ---------- */
  const derRead = (b, o) => { let t = b[o], l = b[o + 1], h = 2; if (l & 128) { const n = l & 127; l = 0; for (let i = 0; i < n; i++) l = l * 256 + b[o + 2 + i]; h = 2 + n; } return { tag: t, start: o + h, end: o + h + l, next: o + h + l }; };
  function certInfo(base64Body) {
    const pem = '-----BEGIN CERTIFICATE-----\n' + base64Body.replace(/(.{64})/g, '$1\n').replace(/\n$/, '') + '\n-----END CERTIFICATE-----\n';
    const x = new crypto.X509Certificate(pem), der = x.raw;
    const top = derRead(der, 0), tbs = derRead(der, top.start), alg = derRead(der, tbs.next), sig = derRead(der, alg.next);
    const sigBytes = der.subarray(sig.start + 1, sig.end);   /* skip the unused-bits byte */
    const issuer = x.issuer.split('\n').reverse().join(', ');
    return { pem, b64: base64Body, publicKeyDer: x.publicKey.export({ type: 'spki', format: 'der' }), signature: sigBytes, issuer, serial: BigInt('0x' + x.serialNumber).toString(), x509: x };
  }
  const sha256 = d => crypto.createHash('sha256').update(d).digest();
  const NS_UBL = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
  const tlvQr = fields => Buffer.concat(fields.map((v, i) => { const b = Buffer.isBuffer(v) ? v : Buffer.from(String(v), 'utf8'); return Buffer.concat([Buffer.from([i + 1, b.length]), b]); }));
  const pick = (xml, re) => { const m = re.exec(xml); return m ? m[1] : ''; };

  /* The invoice hash is taken over the invoice WITHOUT the signature block, the QR reference and the signature element.
     The application writes its XML already in canonical form (no spaces between elements, attributes in order). */
  function signInvoice(xmlPlain, cert, opts) {
    const hashBytes = sha256(Buffer.from(xmlPlain, 'utf8')), hashB64 = hashBytes.toString('base64');
    const key = ensureKey();
    const signature = crypto.sign('sha256', hashBytes, { key, dsaEncoding: 'der' }).toString('base64');
    const when = (opts.signingTime || new Date()).toISOString().replace(/\.\d+Z$/, 'Z');
    const certDigest = Buffer.from(sha256(Buffer.from(cert.b64, 'utf8')).toString('hex')).toString('base64');
    const props = '<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties"><xades:SignedSignatureProperties><xades:SigningTime>' + when + '</xades:SigningTime><xades:SigningCertificate><xades:Cert><xades:CertDigest><ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod><ds:DigestValue xmlns:ds="http://www.w3.org/2000/09/xmldsig#">' + certDigest + '</ds:DigestValue></xades:CertDigest><xades:IssuerSerial><ds:X509IssuerName xmlns:ds="http://www.w3.org/2000/09/xmldsig#">' + cert.issuer.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</ds:X509IssuerName><ds:X509SerialNumber xmlns:ds="http://www.w3.org/2000/09/xmldsig#">' + cert.serial + '</ds:X509SerialNumber></xades:IssuerSerial></xades:Cert></xades:SigningCertificate></xades:SignedSignatureProperties></xades:SignedProperties>';
    const propsDigest = Buffer.from(sha256(Buffer.from(props, 'utf8')).toString('hex')).toString('base64');
    const dsAlg = 'http://www.w3.org/2001/04/xmlenc#sha256';
    const xp = e => '<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"><ds:XPath>' + e + '</ds:XPath></ds:Transform>';
    const sigXml = '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI><ext:ExtensionContent><sig:UBLDocumentSignatures xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2" xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2" xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2"><sac:SignatureInformation><cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID><sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID><ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Id="signature"><ds:SignedInfo><ds:CanonicalizationMethod Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:CanonicalizationMethod><ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"></ds:SignatureMethod><ds:Reference Id="invoiceSignedData" URI=""><ds:Transforms>' + xp('not(//ancestor-or-self::ext:UBLExtensions)') + xp('not(//ancestor-or-self::cac:Signature)') + xp("not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID='QR'])") + '<ds:Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="' + dsAlg + '"></ds:DigestMethod><ds:DigestValue>' + hashB64 + '</ds:DigestValue></ds:Reference><ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties"><ds:DigestMethod Algorithm="' + dsAlg + '"></ds:DigestMethod><ds:DigestValue>' + propsDigest + '</ds:DigestValue></ds:Reference></ds:SignedInfo><ds:SignatureValue>' + signature + '</ds:SignatureValue><ds:KeyInfo><ds:X509Data><ds:X509Certificate>' + cert.b64 + '</ds:X509Certificate></ds:X509Data></ds:KeyInfo><ds:Object><xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="signature">' + props + '</xades:QualifyingProperties></ds:Object></ds:Signature></sac:SignatureInformation></sig:UBLDocumentSignatures></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>';
    const sigEl = '<cac:Signature><cbc:ID>urn:oasis:names:specification:ubl:signature:Invoice</cbc:ID><cbc:SignatureMethod>urn:oasis:names:specification:ubl:dsig:enveloped:xades</cbc:SignatureMethod></cac:Signature>';
    /* QR: tags 1-5 from the invoice, 6 hash, 7 signature, 8 public key, 9 certificate stamp (simplified invoices only) */
    const seller = pick(xmlPlain, /<cac:AccountingSupplierParty>.*?<cbc:RegistrationName>(.*?)<\/cbc:RegistrationName>/), vat = pick(xmlPlain, /<cac:AccountingSupplierParty>.*?<cbc:CompanyID>(.*?)<\/cbc:CompanyID>/);
    const stamp = pick(xmlPlain, /<cbc:IssueDate>(.*?)<\/cbc:IssueDate>/) + 'T' + pick(xmlPlain, /<cbc:IssueTime>(.*?)<\/cbc:IssueTime>/);
    const total = pick(xmlPlain, /<cbc:TaxInclusiveAmount[^>]*>(.*?)<\/cbc:TaxInclusiveAmount>/), tax = pick(xmlPlain, /<cac:TaxTotal><cbc:TaxAmount[^>]*>(.*?)<\/cbc:TaxAmount><\/cac:TaxTotal>/);
    const simplified = /<cbc:InvoiceTypeCode name="02/.test(xmlPlain);
    const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const qv = Object.assign({ layout: CFG.qrLayout || 'spec' }, opts.qr || {});
    const sigDer = Buffer.from(signature, 'base64');
    /* DER signature -> the two 32-byte halves R and S */
    const rs = (() => { let o = 2, rl = sigDer[o + 1], r = sigDer.subarray(o + 2, o + 2 + rl); o += 2 + rl; const sl = sigDer[o + 1], sv = sigDer.subarray(o + 2, o + 2 + sl); const fix = b => { while (b.length > 32 && b[0] === 0) b = b.subarray(1); return Buffer.concat([Buffer.alloc(Math.max(0, 32 - b.length)), b]); }; return [fix(r), fix(sv)]; })();
    const tail = qv.layout === 'sdk' ? [cert.publicKeyDer, rs[0], rs[1]] : [sigDer, cert.publicKeyDer].concat(simplified ? [cert.signature] : []);
    const qrFields = [un(seller), vat, stamp + 'Z', total, tax, hashB64].concat(tail)
    const qr = tlvQr(qrFields).toString('base64');
    let out = xmlPlain.replace('<cbc:ProfileID>', sigXml + '<cbc:ProfileID>');
    out = out.replace('<cac:AccountingSupplierParty>', '<cac:AdditionalDocumentReference><cbc:ID>QR</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">' + qr + '</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>' + sigEl + '<cac:AccountingSupplierParty>');
    out = out.replace('<Invoice xmlns=', '<Invoice xmlns=');
    return { xml: out, hash: hashB64, signature, qr, simplified };
  }

  /* ---------- talking to ZATCA ---------- */
  const basic = (tok, secret) => 'Basic ' + Buffer.from(tok + ':' + secret).toString('base64');
  async function call(pathPart, body, headers) {
    const env = ENVS[CFG.env] || ENVS.sandbox;
    const res = await fetch((process.env.ZATCA_BASE || env.base) + pathPart, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json', 'Accept-Version': 'V2', 'Accept-Language': 'en' }, headers || {}), body: JSON.stringify(body), signal: AbortSignal.timeout(45000) });
    let j = null; const t = await res.text(); try { j = JSON.parse(t); } catch (e) { j = { raw: t.slice(0, 500) }; }
    return { status: res.status, body: j };
  }
  const credOf = c => ({ cert: certInfo(Buffer.from(c.token, 'base64').toString('utf8').trim()), auth: basic(c.token, c.secret) });
  const checkMsgs = r => { const v = r.body && r.body.validationResults || {}; return { errors: (v.errorMessages || []).map(m => m.code + ': ' + m.message), warnings: (v.warningMessages || []).map(m => m.code + ': ' + m.message), status: v.status || r.body.reportingStatus || r.body.clearanceStatus || '' }; };

  /* documents are kept in an append-only file; the latest line for a document wins */
  const docsFile = path.join(DATA, 'zatca-docs.jsonl'), DOCS = new Map();
  try { for (const l of fs.readFileSync(docsFile, 'utf8').split('\n')) { if (!l) continue; try { const d = JSON.parse(l); DOCS.set(d.doc, d); } catch (e) {} } } catch (e) {}
  const putDoc = d => { DOCS.set(d.doc, d); fs.appendFileSync(docsFile, JSON.stringify(d) + '\n'); };
  let lock = Promise.resolve();   /* one invoice at a time: the counter and the hash chain must never fork */

  async function issueOne(docId, tpl, kind, opts) {
    const done = DOCS.get(docId); if (done && done.status !== 'rejected' && done.status !== 'failed') return done;
    const cred = (CFG.production && CFG.production.token) ? credOf(CFG.production) : null;
    if (!cred) throw new Error('This company is not onboarded with ZATCA yet');
    const icv = CHAIN.icv + 1, uuid = crypto.randomUUID();
    const plain = String(tpl).replace('{{UUID}}', uuid).replace('{{ICV}}', String(icv)).replace('{{PIH}}', CHAIN.pih);
    if (/\{\{[A-Z]+\}\}/.test(plain)) throw new Error('The invoice template is incomplete');
    const s = signInvoice(plain, cred.cert, {});
    const rec = { doc: docId, kind, icv, uuid, hash: s.hash, at: Date.now(), status: 'signed', xml: s.xml, qr: s.qr, simplified: s.simplified, tries: 0 };
    /* the counter moves forward once the invoice is signed, whatever ZATCA answers, so numbers are never reused */
    CHAIN.icv = icv; CHAIN.pih = s.hash; saveChain(); putDoc(rec);
    return submit(rec);
  }
  async function submit(rec) {
    const cred = credOf(CFG.production); rec.tries++;
    const clearance = !rec.simplified;
    try {
      const r = await call(clearance ? '/invoices/clearance/single' : '/invoices/reporting/single', { invoiceHash: rec.hash, uuid: rec.uuid, invoice: Buffer.from(rec.xml, 'utf8').toString('base64') }, { Authorization: cred.auth, 'Clearance-Status': clearance ? '1' : '0' });
      const m = checkMsgs(r); rec.messages = m; rec.http = r.status;
      if (r.status === 200 || r.status === 202) {
        rec.status = clearance ? 'cleared' : 'reported';
        if (clearance && r.body.clearedInvoice) rec.clearedXml = Buffer.from(r.body.clearedInvoice, 'base64').toString('utf8');
      } else if (r.status >= 500 || r.status === 429) rec.status = 'retry';
      else rec.status = 'rejected';
    } catch (e) { rec.status = 'retry'; rec.messages = { errors: [String(e.message || e)], warnings: [] }; }
    rec.updated = Date.now(); putDoc(rec); return rec;
  }
  /* retry reporting that failed because ZATCA or the network was unavailable (simplified invoices are due within 24 hours) */
  setInterval(() => { if (CFG.mode !== 'on') return; for (const d of DOCS.values()) if (d.status === 'retry' && d.tries < 200) lock = lock.then(() => submit(d)).catch(() => {}); }, 5 * 60000).unref();

  return {
    status: () => ({
      mode: CFG.mode, env: CFG.env, hasKey: fs.existsSync(keyFile), csrMade: !!CFG.csr,
      onboarded: !!(CFG.production && CFG.production.token), complianceDone: !!(CFG.compliance && CFG.compliance.token),
      icv: CHAIN.icv, unit: CFG.unit, vat: CFG.csr && CFG.csr.vat || '', createdAt: CFG.csr && CFG.csr.at || 0
    }),
    setEnv: env => {
      if (!ENVS[env]) throw new Error('Unknown environment');
      if (CFG.mode === 'on') throw new Error('Turn ZATCA mode off first');
      if (CFG.env !== env) { CFG.env = env; CFG.csr = null; CFG.compliance = null; CFG.production = null; save(); }
    },
    csr: p => {
      if (CFG.production && CFG.production.token) throw new Error('This company is already onboarded. Create a new request only if ZATCA asked you to renew.');
      const r = makeCsr(p); CFG.csr = { vat: String(p.vat).trim(), org: String(p.org).trim(), at: Date.now(), pem: r.pem }; save(); return r.pem;
    },
    /* the switch the administrator turns on ONLY after the real onboarding is finished */
    setMode: mode => {
      if (mode !== 'on' && mode !== 'off') throw new Error('Mode must be on or off');
      if (mode === 'on' && !(CFG.production && CFG.production.token) && CFG.env === 'production') throw new Error('Finish onboarding before turning ZATCA mode on');
      CFG.mode = mode; save(); log('ZATCA mode ' + mode);
    },
    /* ---- onboarding with the one-time code from the Fatoora portal ---- */
    onboardCompliance: async otp => {
      if (!CFG.csr) throw new Error('Create the certificate request first');
      if (!/^\d{6}$/.test(String(otp || '').trim())) throw new Error('The one-time code is 6 digits');
      const r = await call('/compliance', { csr: Buffer.from(CFG.csr.pem, 'utf8').toString('base64') }, { OTP: String(otp).trim() });
      if (r.status !== 200 || !r.body.binarySecurityToken) throw new Error('ZATCA refused the request (' + r.status + '): ' + JSON.stringify(r.body).slice(0, 300));
      CFG.compliance = { requestId: r.body.requestID, token: r.body.binarySecurityToken, secret: r.body.secret, at: Date.now() }; save();
      return { requestId: r.body.requestID };
    },
    /* sample documents built by the application are signed with the compliance certificate and checked by ZATCA */
    complianceCheck: async (tpl, kind) => {
      if (!CFG.compliance) throw new Error('Do the compliance step first');
      const c = credOf(CFG.compliance), uuid = crypto.randomUUID();
      const st = CHAIN.test || (CHAIN.test = { icv: 0, pih: PIH0 }), icv = st.icv + 1;
      const plain = String(tpl).replace('{{UUID}}', uuid).replace('{{ICV}}', String(icv)).replace('{{PIH}}', st.pih);
      const s = signInvoice(plain, c.cert, {});
      const r = await call('/compliance/invoices', { invoiceHash: s.hash, uuid, invoice: Buffer.from(s.xml, 'utf8').toString('base64') }, { Authorization: c.auth });
      const m = checkMsgs(r); if (r.status === 200) { st.icv = icv; st.pih = s.hash; saveChain(); }
      CFG.checks = CFG.checks || {}; CFG.checks[kind] = { ok: r.status === 200 && !m.errors.length, at: Date.now(), status: m.status, errors: m.errors, warnings: m.warnings }; save();
      return CFG.checks[kind];
    },
    onboardProduction: async () => {
      if (!CFG.compliance) throw new Error('Do the compliance step first');
      const c = credOf(CFG.compliance);
      const r = await call('/production/csids', { compliance_request_id: CFG.compliance.requestId }, { Authorization: c.auth });
      if (r.status !== 200 || !r.body.binarySecurityToken) throw new Error('ZATCA refused (' + r.status + '): ' + JSON.stringify(r.body).slice(0, 300));
      CFG.production = { requestId: r.body.requestID, token: r.body.binarySecurityToken, secret: r.body.secret, at: Date.now() }; save(); return { ok: true };
    },
    /* sign and send one invoice. The template carries {{UUID}} {{ICV}} {{PIH}}; the server fills them in one locked step. */
    issue: (docId, tpl, kind) => { const run = lock.then(() => issueOne(docId, tpl, kind)); lock = run.catch(() => {}); return run; },
    docStatus: id => { const d = DOCS.get(id); return d ? { doc: d.doc, icv: d.icv, uuid: d.uuid, status: d.status, messages: d.messages, qr: d.qr, at: d.at } : null; },
    docXml: id => { const d = DOCS.get(id); return d ? (d.clearedXml || d.xml) : null; },
    list: () => [...DOCS.values()].map(d => ({ doc: d.doc, icv: d.icv, status: d.status, at: d.at, errors: d.messages && d.messages.errors || [] })).sort((a, b) => b.icv - a.icv).slice(0, 300),
    checks: () => CFG.checks || {},
    signInvoice, certInfo,
    chain: () => CHAIN, saveChain, PIH0, ENVS, cfg: () => CFG, save, key: ensureKey
  };
};
module.exports.PIH0 = PIH0;
