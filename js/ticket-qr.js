/* ==========================================================================
   AltpFix Online — Generador de Ticket Oficial + Garantía 90 Días + QR Real
   - Genera código QR escaneable (Matriz QR v2-v4 Byte Mode, puro JS sin CDN)
   - Genera deep-link directo (?order=ALTP-2026-XXXX) para seguimiento en 1 toque
   - Abre vista de impresión / Guardar como PDF lista para A4 o ticketera
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  // Compact QR Code (ISO/IEC 18004 Byte Mode, EC Level L, Versions 1..6)
  const QR = (function () {
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

    const gfMul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

    function rsPoly(ecLen) {
      let poly = [1];
      for (let i = 0; i < ecLen; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = EXP[i];
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsEncode(data, ecLen) {
      const gen = rsPoly(ecLen);
      const out = new Uint8Array(data.length + ecLen);
      out.set(data);
      for (let i = 0; i < data.length; i++) {
        const coef = out[i];
        if (coef !== 0) {
          for (let j = 1; j < gen.length; j++) {
            out[i + j] ^= gfMul(gen[j], coef);
          }
        }
      }
      return out.slice(data.length);
    }

    // Version specs (EC Level L, single block versions 1..5, 2-block v6)
    const SPECS = [
      null,
      { size: 21, dataBytes: 19, ecBytes: 7, blocks: 1, align: [] },
      { size: 25, dataBytes: 34, ecBytes: 10, blocks: 1, align: [6, 18] },
      { size: 29, dataBytes: 55, ecBytes: 15, blocks: 1, align: [6, 22] },
      { size: 33, dataBytes: 80, ecBytes: 20, blocks: 1, align: [6, 26] },
      { size: 37, dataBytes: 108, ecBytes: 26, blocks: 1, align: [6, 30] },
      { size: 41, dataBytes: 136, ecBytes: 18, blocks: 2, align: [6, 34] }
    ];

    function pickVersion(byteLen) {
      for (let v = 1; v < SPECS.length; v++) {
        if (byteLen + 2 <= SPECS[v].dataBytes) return v;
      }
      return 6;
    }

    function encodeData(text) {
      const bytes = Array.from(new TextEncoder().encode(text));
      const ver = pickVersion(bytes.length);
      const spec = SPECS[ver];
      const maxPayload = spec.dataBytes - 2;
      const clipped = bytes.slice(0, maxPayload);

      const bits = [];
      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
      };
      // Byte mode indicator (0100) + length (8 bits for v1..9)
      pushBits(0b0100, 4);
      pushBits(clipped.length, 8);
      clipped.forEach((b) => pushBits(b, 8));
      pushBits(0, Math.min(4, spec.dataBytes * 8 - bits.length));
      while (bits.length % 8 !== 0) bits.push(0);

      const data = [];
      for (let i = 0; i < bits.length; i += 8) {
        let b = 0;
        for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
        data.push(b);
      }
      const pads = [0xec, 0x11];
      let pi = 0;
      while (data.length < spec.dataBytes) {
        data.push(pads[pi % 2]);
        pi++;
      }

      // Split into blocks & compute EC
      const blkSize = Math.floor(spec.dataBytes / spec.blocks);
      const dBlocks = [];
      const eBlocks = [];
      for (let b = 0; b < spec.blocks; b++) {
        const slice = new Uint8Array(data.slice(b * blkSize, (b + 1) * blkSize));
        dBlocks.push(slice);
        eBlocks.push(rsEncode(slice, spec.ecBytes));
      }

      const codewords = [];
      for (let i = 0; i < blkSize; i++) {
        for (let b = 0; b < spec.blocks; b++) codewords.push(dBlocks[b][i]);
      }
      for (let i = 0; i < spec.ecBytes; i++) {
        for (let b = 0; b < spec.blocks; b++) codewords.push(eBlocks[b][i]);
      }
      return { ver, spec, codewords };
    }

    function buildMatrix(text) {
      const { ver, spec, codewords } = encodeData(text);
      const n = spec.size;
      const mat = Array.from({ length: n }, () => new Int8Array(n).fill(-1));
      const isFunc = Array.from({ length: n }, () => new Uint8Array(n));

      const set = (r, c, val, fn = true) => {
        if (r < 0 || c < 0 || r >= n || c >= n) return;
        mat[r][c] = val ? 1 : 0;
        if (fn) isFunc[r][c] = 1;
      };

      const finder = (r0, c0) => {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const r = r0 + dr, c = c0 + dc;
            if (r < 0 || c < 0 || r >= n || c >= n) continue;
            const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
            const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
            const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
            set(r, c, inOuter && (isBorder || isCenter), true);
          }
        }
      };

      finder(0, 0);
      finder(0, n - 7);
      finder(n - 7, 0);

      // Alignment pattern (v2+)
      if (spec.align.length === 2) {
        const ar = spec.align[1], ac = spec.align[1];
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            set(ar + dr, ac + dc, dist !== 1, true);
          }
        }
      }

      // Timing patterns
      for (let i = 8; i < n - 8; i++) {
        set(6, i, i % 2 === 0, true);
        set(i, 6, i % 2 === 0, true);
      }

      // Dark module & reserve format areas
      set(4 * ver + 9, 8, 1, true);
      for (let i = 0; i < 9; i++) {
        if (!isFunc[8][i]) set(8, i, 0, true);
        if (!isFunc[i][8]) set(i, 8, 0, true);
      }
      for (let i = n - 8; i < n; i++) {
        if (!isFunc[8][i]) set(8, i, 0, true);
        if (!isFunc[i][8]) set(i, 8, 0, true);
      }

      // Place data bits with mask 0: (r + c) % 2 === 0
      const bitStream = [];
      codewords.forEach((cw) => {
        for (let i = 7; i >= 0; i--) bitStream.push((cw >>> i) & 1);
      });
      let bi = 0;
      let up = true;
      for (let col = n - 1; col >= 1; col -= 2) {
        if (col === 6) col--;
        for (let step = 0; step < n; step++) {
          const r = up ? n - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = col - dx;
            if (isFunc[r][c]) continue;
            const rawBit = bi < bitStream.length ? bitStream[bi++] : 0;
            const masked = (r + c) % 2 === 0 ? rawBit ^ 1 : rawBit;
            mat[r][c] = masked;
          }
        }
        up = !up;
      }

      // Format info for EC Level L (01) + Mask 0 (000) -> 15-bit BCH + XOR 0x5412 = 0x77C4
      const fmt = 0x77c4;
      const fBit = (i) => (fmt >>> i) & 1;
      for (let i = 0; i <= 5; i++) mat[8][i] = fBit(14 - i);
      mat[8][7] = fBit(8);
      mat[8][8] = fBit(7);
      mat[7][8] = fBit(6);
      for (let i = 9; i <= 14; i++) mat[14 - i][8] = fBit(14 - i);
      for (let i = 0; i <= 7; i++) mat[n - 1 - i][8] = fBit(14 - i);
      for (let i = 8; i <= 14; i++) mat[8][n - 15 + i] = fBit(14 - i);

      return mat;
    }

    function toSvg(text, sizePx) {
      const mat = buildMatrix(text);
      const n = mat.length;
      const quiet = 3;
      const total = n + quiet * 2;
      let path = "";
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (mat[r][c] === 1) {
            path += `M${c + quiet},${r + quiet}h1v1h-1z`;
          }
        }
      }
      const px = sizePx || 140;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" aria-label="Código QR de seguimiento"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${path}" fill="#0d1016"/></svg>`;
    }

    return { toSvg };
  })();

  function getOrderTrackUrl(orderCode) {
    const clean = String(orderCode || "").replace(/^#/, "").trim();
    const loc = window.location;
    if (loc.protocol === "http:" || loc.protocol === "https:") {
      return `${loc.origin}${loc.pathname}?order=${encodeURIComponent(clean)}#seguimiento`;
    }
    return `https://altpfix.online/?order=${encodeURIComponent(clean)}`;
  }

  function openPrintableTicket(order) {
    if (!order) return;
    const { STAGE_LABELS, QUOTE_STATUS_LABELS, PAYMENT_STATUS_LABELS, formatCurrencyPEN, Security, ERP } = App;
    const esc = Security.escapeHtml;
    const normCode = ERP.normalizeCode(order.code);
    const trackUrl = getOrderTrackUrl(order.code);
    const qrSvg = QR.toSvg(trackUrl, 136);
    const stageTxt = order.rejected ? "Detenido / No aprobado" : (STAGE_LABELS[order.step || 0] || STAGE_LABELS[0]);
    const quoteTxt = QUOTE_STATUS_LABELS[order.quoteStatus] || QUOTE_STATUS_LABELS.pending;
    const payTxt = PAYMENT_STATUS_LABELS[order.paymentStatus] || PAYMENT_STATUS_LABELS.unpaid;
    const total = Number(order.cost || 0);
    const base = total > 0 ? total / 1.18 : 0;
    const igv = total - base;
    const warrantyTxt = order.warrantyEnd
      ? `Activa hasta ${order.warrantyEnd} (${order.warrantyDays || 90} días)`
      : `${order.warrantyDays || 90} días escritos (se activa al entregar)`;

    const win = window.open("", "_blank", "width=840,height=920");
    if (!win) {
      if (App.showToast) App.showToast("Permite ventanas emergentes para imprimir el ticket");
      return;
    }

    const html = `<!DOCTYPE html>
<html lang="es-PE">
<head>
<meta charset="UTF-8" />
<title>Ticket ${esc(normCode)} — AltpFix Online Puno</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0d1016; background: #f4f5f7; }
  .sheet { max-width: 740px; margin: 0 auto; background: #ffffff; border: 1px solid #d7dbe3; border-radius: 16px; padding: 32px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; padding-bottom: 20px; border-bottom: 1px solid #e5e7eb; }
  .brand { font-size: 22px; font-weight: 700; letter-spacing: -0.03em; }
  .sub { font-size: 12.5px; color: #525866; margin-top: 4px; line-height: 1.5; }
  .code-box { text-align: right; }
  .code { font-family: ui-monospace, monospace; font-size: 22px; font-weight: 700; color: #0066ff; }
  .pill { display: inline-block; margin-top: 6px; padding: 4px 10px; border-radius: 99px; font-size: 11.5px; font-weight: 600; background: #eff6ff; color: #0052cc; border: 1px solid #bfdbfe; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 22px 0; }
  .card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px; }
  .lbl { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; margin-bottom: 4px; }
  .val { font-size: 14px; font-weight: 600; }
  .val-sm { font-size: 13px; color: #4b5563; margin-top: 3px; }
  .totals { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 18px; border-radius: 12px; background: #0b0d12; color: #ffffff; margin: 18px 0; }
  .totals .mono { font-family: ui-monospace, monospace; font-size: 26px; font-weight: 700; }
  .qr-row { display: flex; align-items: center; gap: 20px; padding: 16px; border: 1px dashed #cbd5e1; border-radius: 12px; margin: 18px 0; }
  .clauses { font-size: 11.5px; color: #4b5563; line-height: 1.55; border-top: 1px solid #e5e7eb; padding-top: 14px; }
  .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 34px; text-align: center; font-size: 12px; color: #525866; }
  .sign-line { border-top: 1px solid #9ca3af; padding-top: 8px; }
  .actions { max-width: 740px; margin: 16px auto 0; display: flex; gap: 10px; justify-content: flex-end; }
  .btn { padding: 10px 18px; border-radius: 99px; border: 1px solid #0d1016; background: #0d1016; color: #fff; font-weight: 600; cursor: pointer; font-size: 13.5px; }
  .btn-out { background: #fff; color: #0d1016; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: none; border-radius: 0; padding: 12px; } .actions { display: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <div class="brand">AltpFix Online</div>
        <div class="sub">
          Laboratorio Técnico de Smartphones · Puno Centro, Región Puno<br/>
          Servicio Courier Asegurado: Juliaca, Ilave y Provincias<br/>
          WhatsApp Taller: +51 917 608 747 · Yape / Plin / Tarjeta / SUNAT
        </div>
      </div>
      <div class="code-box">
        <div class="lbl">Orden de Servicio y Garantía</div>
        <div class="code">${esc(normCode)}</div>
        <div class="pill">${esc(stageTxt)}</div>
      </div>
    </div>

    <div class="grid">
      <div class="card">
        <div class="lbl">Titular del equipo</div>
        <div class="val">${esc(order.client || "-")}</div>
        <div class="val-sm">DNI / CE: ${esc(order.dni || "-")} · Tel: ${esc(order.phone || "-")}</div>
        <div class="val-sm">${esc(order.city || "Puno")} · ${esc(order.address || "-")}</div>
      </div>
      <div class="card">
        <div class="lbl">Dispositivo y falla reportada</div>
        <div class="val">${esc(order.device || "-")}</div>
        <div class="val-sm">IMEI/Serie: ${esc(order.imei || "Por verificar")}</div>
        <div class="val-sm">Servicio: ${esc(order.service || "-")}</div>
      </div>
      <div class="card">
        <div class="lbl">Diagnóstico y técnico responsable</div>
        <div class="val">${esc(order.tech || "Técnico 1")}</div>
        <div class="val-sm">ETA: ${esc(order.eta || "Por confirmar")} · Actualizado: ${esc(order.updatedAt || "-")}</div>
        <div class="val-sm">Bitácora: ${esc(order.techNote || "Sin observaciones")}</div>
      </div>
      <div class="card">
        <div class="lbl">Certificado de garantía escrita</div>
        <div class="val">${esc(warrantyTxt)}</div>
        <div class="val-sm">Presupuesto: ${esc(quoteTxt)}</div>
        <div class="val-sm">Pago: ${esc(payTxt)}${order.paymentMethod ? " (" + esc(order.paymentMethod) + ")" : ""}</div>
      </div>
    </div>

    <div class="totals">
      <div>
        <div class="lbl" style="color:#9ca3af;">Resumen económico oficial (IGV 18% incluido)</div>
        <div style="font-size:13px;color:#d1d5db;">Base imponible: ${esc(formatCurrencyPEN(base))} · IGV (18%): ${esc(formatCurrencyPEN(igv))}</div>
      </div>
      <div class="mono">${esc(formatCurrencyPEN(total))}</div>
    </div>

    <div class="qr-row">
      <div>${qrSvg}</div>
      <div>
        <div class="val">Escanea este QR para ver tu seguimiento en vivo</div>
        <div class="val-sm">Revisa fotos de ingreso/control QA, aprueba tu presupuesto o paga por Yape/Plin ingresando tu código <strong>${esc(normCode)}</strong> y tu DNI (<strong>${esc(order.dni || "")}</strong>).</div>
        <div class="val-sm" style="font-family:ui-monospace,monospace;font-size:11.5px;margin-top:6px;">${esc(trackUrl)}</div>
      </div>
    </div>

    <div class="clauses">
      <strong>Condiciones de Servicio, Privacidad Zero-Access y Garantía 90 Días:</strong><br/>
      1. AltpFix Online no solicita ni almacena contraseñas de desbloqueo; recomendamos entregar el equipo con Modo Mantenimiento activo o respaldo previo.<br/>
      2. Ninguna intervención se ejecuta sin aprobación expresa del titular en el portal web o por WhatsApp.<br/>
      3. La garantía escrita de 90 días cubre defectos de fábrica del repuesto instalado y mano de obra técnica. No aplica ante nuevos golpes, pantallas fisuradas, humedad posterior o manipulación de terceros.
    </div>

    <div class="signs">
      <div class="sign-line">Firma del Cliente (${esc(order.client || "")})</div>
      <div class="sign-line">Sello / Firma Laboratorio AltpFix Puno</div>
    </div>
  </div>
  <div class="actions">
    <button class="btn btn-out" onclick="window.close()">Cerrar</button>
    <button class="btn" onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  App.TicketQR = { toSvg: QR.toSvg, getOrderTrackUrl, openPrintableTicket };
})(window.AltpFix);
