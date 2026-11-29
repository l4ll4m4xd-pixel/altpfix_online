/* ==========================================================================
   AltpFix Online — Portal de Seguimiento + Pagos + Calificación + Mi Cuenta
   - Doble verificación (Código + DNI o Correo) + Rate Limiting
   - 7 estados de la monografía + Aprobación/Rechazo de presupuesto en vivo
   - Pago rápido Yape / Plin / Tarjeta (Adelanto 50% o Total) -> Caja /sales
   - Calificación 1-5 estrellas + Cupón automático 10% al llegar a Entregado
   - Modal "Mi Cuenta / Historial" (Módulos 1 y 7 de Tabla 13)
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  const {
    Config,
    STAGE_LABELS,
    QUOTE_STATUS_LABELS,
    PAYMENT_STATUS_LABELS,
    formatCurrencyPEN,
    Security,
    ERP
  } = App;

  const lookupLimiter = Security.createRateLimiter(12, 60 * 1000);
  let activeLookup = null; // { code, key }
  let selectedStars = 5;

  function showFeedback(msg, type) {
    const el = document.getElementById("trackerFeedback");
    if (!el) return;
    if (!msg) {
      el.className = "tracker-feedback";
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.className = `tracker-feedback show ${type || "error"}`;
  }

  function renderEvidence(frameEl, dataUrl, emptyText, altText) {
    if (!frameEl) return;
    while (frameEl.firstChild) frameEl.removeChild(frameEl.firstChild);
    if (dataUrl && (dataUrl.startsWith("data:image/") || dataUrl.startsWith("https://") || dataUrl.startsWith("http://"))) {
      const img = document.createElement("img");
      img.src = dataUrl;
      img.alt = altText;
      frameEl.appendChild(img);
    } else {
      const span = document.createElement("span");
      span.textContent = emptyText;
      frameEl.appendChild(span);
    }
  }

  function renderOrder(o) {
    const emptyEl = document.getElementById("trackerEmpty");
    const resEl = document.getElementById("trackerResult");
    if (!resEl) return;

    if (emptyEl) emptyEl.style.display = "none";
    resEl.classList.add("show");

    const setT = (id, v) => {
      const n = document.getElementById(id);
      if (n) n.textContent = v;
    };

    const normCode = ERP.normalizeCode(o.code);
    const step = Math.max(0, Math.min(6, Number(o.step || 0)));
    const costNum = Number(o.cost || 0);

    setT("trCode", normCode);
    setT("trDevice", `${o.device || "Smartphone"} — ${o.service || "Reparación técnica"}`);
    setT("trClientMeta", `${o.client || "Cliente"} · ${o.city || "Puno"} · ${o.tech || "Técnico 1"}`);

    // Status pill
    const pill = document.getElementById("trStatusPill");
    if (pill) {
      pill.className = "status-pill";
      if (o.rejected) {
        pill.classList.add("danger");
        pill.textContent = "Detenido / No aprobado";
      } else if (step === 6) {
        pill.classList.add("ok");
        pill.textContent = "7. Entregado";
      } else if (o.quoteStatus === "sent" && costNum > 0) {
        pill.classList.add("warn");
        pill.textContent = "Esperando tu aprobación";
      } else {
        pill.classList.add("active");
        pill.textContent = STAGE_LABELS[step] || STAGE_LABELS[0];
      }
    }

    // 7-stage progress rail
    const fill = document.getElementById("trProgressFill");
    if (fill) {
      const pct = o.rejected ? 0 : Math.round(((step + 1) / STAGE_LABELS.length) * 100);
      fill.style.width = `${pct}%`;
    }

    const stepsGrid = document.getElementById("trStageSteps");
    if (stepsGrid) {
      while (stepsGrid.firstChild) stepsGrid.removeChild(stepsGrid.firstChild);
      STAGE_LABELS.forEach((lbl, idx) => {
        const div = document.createElement("div");
        div.className = "stage-step";
        if (!o.rejected) {
          if (idx < step) div.classList.add("done");
          else if (idx === step) div.classList.add("current");
        }
        const nSpan = document.createElement("span");
        nSpan.className = "stage-step-num";
        nSpan.textContent = String(idx + 1).padStart(2, "0");
        const lSpan = document.createElement("span");
        lSpan.textContent = lbl.replace(/^\d+\.\s*/, "");
        div.appendChild(nSpan);
        div.appendChild(lSpan);
        stepsGrid.appendChild(div);
      });
    }

    // Budget decision card
    setT("trQuoteAmount", costNum > 0 ? `${formatCurrencyPEN(costNum)} (c/IGV)` : "En evaluación técnica");
    const qStatus = o.quoteStatus || "pending";
    const qLabel = QUOTE_STATUS_LABELS[qStatus] || QUOTE_STATUS_LABELS.pending;
    if (o.rejected && o.rejectReason) {
      setT("trQuoteSub", `${qLabel} · Motivo: ${o.rejectReason}`);
    } else if (o.quoteDecidedAt) {
      setT("trQuoteSub", `${qLabel} (${o.quoteDecidedAt}) · Incluye boleta/factura SUNAT y garantía de ${o.warrantyDays || 90} días.`);
    } else {
      setT("trQuoteSub", `${qLabel} · Incluye IGV, boleta/factura SUNAT y garantía escrita de ${o.warrantyDays || 90} días.`);
    }

    const qActions = document.getElementById("trQuoteActions");
    if (qActions) {
      const canDecide = !o.rejected && costNum > 0 && (qStatus === "sent" || qStatus === "pending");
      qActions.style.display = canDecide ? "flex" : "none";
    }

    // Payment Box (Yape / Plin / Tarjeta — Módulo 8 del Word)
    const payCard = document.getElementById("trPaymentCard");
    if (payCard) {
      const showPay = !o.rejected && costNum > 0 && o.quoteStatus === "approved" && o.paymentStatus !== "paid";
      payCard.style.display = showPay ? "flex" : "none";
    }

    // Telemetry tiles
    setT("trEta", o.eta || "Por confirmar");
    setT("trChannel", `Canal: ${o.channel || "Web"} · ${o.city || "Puno"}`);
    const payLbl = PAYMENT_STATUS_LABELS[o.paymentStatus] || PAYMENT_STATUS_LABELS.unpaid;
    setT("trPaymentStatus", o.paymentMethod ? `${payLbl} (${o.paymentMethod})` : payLbl);
    setT("trTech", o.tech || "Técnico 1");
    setT("trUpdated", o.updatedAt ? `Actualizado: ${o.updatedAt}` : "Sincronizado");

    if (step === 6 && o.warrantyEnd) {
      setT("trWarrantyStatus", `Activa hasta ${o.warrantyEnd}`);
      setT("trWarrantySub", `${o.warrantyDays || 90} días de cobertura escrita`);
    } else if (o.rejected) {
      setT("trWarrantyStatus", "No aplica");
      setT("trWarrantySub", "Equipo sin intervención ejecutada");
    } else {
      setT("trWarrantyStatus", `${o.warrantyDays || 90} días escritos`);
      setT("trWarrantySub", "Se activa al confirmar la entrega");
    }

    // Photos
    renderEvidence(
      document.getElementById("trIntakeFrame"),
      o.intakePhoto,
      "Aún sin foto de recepción registrada.",
      `Foto de ingreso ${normCode}`
    );
    renderEvidence(
      document.getElementById("trDeliveryFrame"),
      o.deliveryPhoto,
      "Se publicará al finalizar el control de calidad QA.",
      `Foto de entrega ${normCode}`
    );

    // Post-venta: Calificación + Cupón 10% (Paso 8 de 3.8.1 del Word)
    const ratingCard = document.getElementById("trRatingCard");
    if (ratingCard) {
      ratingCard.style.display = !o.rejected && step === 6 ? "flex" : "none";
      const ratingRes = document.getElementById("trCouponResult");
      const ratingForm = document.getElementById("trRatingControls");
      if (o.couponCode) {
        if (ratingForm) ratingForm.style.display = "none";
        if (ratingRes) {
          ratingRes.style.display = "block";
          ratingRes.textContent = `¡Gracias por tu calificación (${o.rating}/5)! Tu cupón de 10% para la próxima reparación es: ${o.couponCode}`;
        }
      } else {
        if (ratingForm) ratingForm.style.display = "flex";
        if (ratingRes) ratingRes.style.display = "none";
      }
    }

    // Footer note & WhatsApp
    setT("trTechNoteLine", o.techNote ? `Bitácora del taller: ${o.techNote}` : "Sin observaciones adicionales del taller.");
    const wa = document.getElementById("trWhatsappLink");
    if (wa) {
      const msg = encodeURIComponent(
        `Hola AltpFix Puno, consulto por mi orden ${normCode} (${o.device}). Estado actual: ${STAGE_LABELS[step]}.`
      );
      wa.href = `https://wa.me/${Config.WHATSAPP_NUMBER}?text=${msg}`;
    }
  }

  async function lookupOrder(rawCode, rawKey, skipPull) {
    const code = Security.sanitizeInput(rawCode);
    const key = Security.sanitizeInput(rawKey);
    if (!code || !key) {
      showFeedback("Ingresa tu código de orden y tu DNI o correo registrado.", "error");
      return false;
    }
    const rate = lookupLimiter.attempt();
    if (!rate.allowed) {
      showFeedback("Demasiadas consultas seguidas. Espera unos segundos e intenta nuevamente.", "error");
      return false;
    }

    showFeedback("", "");
    if (!skipPull) await ERP.pullAllFromCloud();

    const res = ERP.findOrderStrict(code, key);
    if (!res.ok) {
      showFeedback(
        res.reason === "not_found"
          ? "No encontramos una orden con ese código. Verifica los dígitos."
          : "El DNI o correo no coincide con el titular de esa orden.",
        "error"
      );
      return false;
    }
    activeLookup = { code, key };
    renderOrder(res.order);
    return true;
  }

  function prefillAndLookup(code, key) {
    const cEl = document.getElementById("trackCodeInput");
    const kEl = document.getElementById("trackKeyInput");
    if (cEl) cEl.value = code || "";
    if (kEl) kEl.value = key || "";
    const sec = document.getElementById("seguimiento");
    if (sec) sec.scrollIntoView({ behavior: "smooth" });
    if (code && key) lookupOrder(code, key, true);
  }

  // Modal Mi Cuenta / Historial (Módulos 1 y 7 del Word)
  function initAccountModal() {
    const modal = document.getElementById("accountModal");
    if (!modal) return;
    const openBtns = ["openAccountBtn", "openAccountMobileBtn"];
    const closeBtn = document.getElementById("closeAccountBtn");

    const open = () => {
      modal.classList.add("open");
      document.body.style.overflow = "hidden";
    };
    const close = () => {
      modal.classList.remove("open");
      document.body.style.overflow = "";
    };
    openBtns.forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener("click", open);
    });
    if (closeBtn) closeBtn.addEventListener("click", close);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) close();
    });

    // Consulta de historial por DNI o Correo
    const histForm = document.getElementById("accountHistoryForm");
    if (histForm) {
      histForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const q = Security.sanitizeInput(document.getElementById("accLookupInput").value);
        const listEl = document.getElementById("accountHistoryList");
        if (!q || !listEl) return;
        await ERP.pullAllFromCloud();
        const { customer, orders } = ERP.getCustomerHistory(q);
        while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

        if (customer && customer.couponCode) {
          const banner = document.createElement("div");
          banner.className = "account-coupon-banner";
          banner.textContent = `Cupón activo (10% dcto.): ${customer.couponCode}`;
          listEl.appendChild(banner);
        }

        if (!orders.length) {
          const p = document.createElement("p");
          p.className = "tracker-meta-line";
          p.textContent = "No encontramos reparaciones previas con ese DNI o correo.";
          listEl.appendChild(p);
          return;
        }

        orders.forEach((o) => {
          const row = document.createElement("div");
          row.className = "account-order-row";
          const left = document.createElement("div");
          const code = document.createElement("strong");
          code.className = "mono";
          code.textContent = ERP.normalizeCode(o.code);
          const desc = document.createElement("div");
          desc.className = "tracker-meta-line";
          desc.textContent = `${o.device} · ${o.service} · ${STAGE_LABELS[o.step] || STAGE_LABELS[0]}`;
          left.appendChild(code);
          left.appendChild(desc);

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-dark-outline btn-sm";
          btn.textContent = "Abrir seguimiento";
          btn.addEventListener("click", () => {
            close();
            prefillAndLookup(o.code, o.dni || o.email);
          });
          row.appendChild(left);
          row.appendChild(btn);
          listEl.appendChild(row);
        });
      });
    }

    // Registro de cuenta cliente con SHA-256 (Módulo 1 del Word)
    const regForm = document.getElementById("accountRegisterForm");
    if (regForm) {
      regForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const client = Security.sanitizeInput(document.getElementById("accRegName").value);
        const dni = Security.sanitizeInput(document.getElementById("accRegDni").value);
        const email = Security.sanitizeInput(document.getElementById("accRegEmail").value);
        const phone = Security.sanitizeInput(document.getElementById("accRegPhone").value);
        const pass = document.getElementById("accRegPass").value;
        if (!client || !dni || !email || pass.length < 6) {
          if (App.showToast) App.showToast("Completa todos los campos (clave mín. 6 caracteres)");
          return;
        }
        const hash = await Security.sha256Hex(pass);
        ERP.registerOrUpdateAccount(dni, client, email, phone, "Puno", hash);
        regForm.reset();
        if (App.showToast) App.showToast("Cuenta AltpFix creada y protegida con SHA-256");
      });
    }
  }

  function init() {
    const form = document.getElementById("trackerForm");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        await lookupOrder(
          document.getElementById("trackCodeInput").value,
          document.getElementById("trackKeyInput").value,
          false
        );
      });
    }

    const approveBtn = document.getElementById("trApproveQuoteBtn");
    if (approveBtn) {
      approveBtn.addEventListener("click", () => {
        if (!activeLookup) return;
        const res = ERP.decideOrderQuote(activeLookup.code, activeLookup.key, "approved");
        if (res.ok) {
          showFeedback("Presupuesto aprobado. El laboratorio recibió tu confirmación y continuará con el servicio.", "ok");
          renderOrder(res.order);
          if (App.showToast) App.showToast("Presupuesto aprobado y sincronizado");
        }
      });
    }

    const rejectBtn = document.getElementById("trRejectQuoteBtn");
    if (rejectBtn) {
      rejectBtn.addEventListener("click", () => {
        if (!activeLookup) return;
        const res = ERP.decideOrderQuote(activeLookup.code, activeLookup.key, "rejected");
        if (res.ok) {
          showFeedback("Presupuesto rechazado. Detuvimos el equipo; coordina el recojo en nuestro local de Puno.", "ok");
          renderOrder(res.order);
          if (App.showToast) App.showToast("Rechazo registrado en Firebase");
        }
      });
    }

    // Payment buttons (Yape / Plin / Tarjeta)
    const payHalfBtn = document.getElementById("trPayHalfBtn");
    const payFullBtn = document.getElementById("trPayFullBtn");
    const handlePay = (mode) => {
      if (!activeLookup) return;
      const methodSel = document.getElementById("trPayMethod");
      const method = methodSel ? methodSel.value : "Yape";
      const res = ERP.registerClientPayment(activeLookup.code, activeLookup.key, method, mode);
      if (res.ok) {
        showFeedback(`Pago registrado vía ${method} por ${formatCurrencyPEN(res.amount)} y enviado a Caja AltpFix.`, "ok");
        renderOrder(res.order);
        if (App.showToast) App.showToast("Pago confirmado y sincronizado con Caja");
      }
    };
    if (payHalfBtn) payHalfBtn.addEventListener("click", () => handlePay("deposit50"));
    if (payFullBtn) payFullBtn.addEventListener("click", () => handlePay("paid"));

    // Star rating buttons
    const starBtns = document.querySelectorAll("#trStarGroup .star-btn");
    starBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedStars = Number(btn.dataset.star || 5);
        starBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.star) <= selectedStars));
      });
    });

    const sendRatingBtn = document.getElementById("trSendRatingBtn");
    if (sendRatingBtn) {
      sendRatingBtn.addEventListener("click", () => {
        if (!activeLookup) return;
        const res = ERP.submitOrderRating(activeLookup.code, activeLookup.key, selectedStars);
        if (res.ok) {
          renderOrder(res.order);
          if (App.showToast) App.showToast(`Cupón 10% generado: ${res.couponCode}`);
        }
      });
    }

    const refreshBtn = document.getElementById("trRefreshBtn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        if (!activeLookup) return;
        const ok = await lookupOrder(activeLookup.code, activeLookup.key, false);
        if (ok && App.showToast) App.showToast("Estado actualizado desde Firebase");
      });
    }

    const printBtn = document.getElementById("trPrintTicketBtn");
    if (printBtn) {
      printBtn.addEventListener("click", () => {
        if (!activeLookup || !App.TicketQR) return;
        const res = ERP.findOrderStrict(activeLookup.code, activeLookup.key);
        if (res.ok) App.TicketQR.openPrintableTicket(res.order);
      });
    }

    // Deep-link desde QR o WhatsApp: ?order=ALTP-2026-XXXX
    try {
      const params = new URLSearchParams(window.location.search);
      const urlOrder = Security.sanitizeInput(params.get("order") || "");
      if (urlOrder) {
        const cEl = document.getElementById("trackCodeInput");
        const kEl = document.getElementById("trackKeyInput");
        if (cEl) cEl.value = urlOrder;
        showFeedback(`Código ${urlOrder} cargado desde enlace/QR. Ingresa tu DNI o correo para desbloquear tu orden.`, "ok");
        const sec = document.getElementById("seguimiento");
        if (sec) setTimeout(() => sec.scrollIntoView({ behavior: "smooth" }), 250);
        if (kEl) setTimeout(() => kEl.focus(), 450);
      }
    } catch (e) {}

    ERP.onChange(() => {
      if (!activeLookup) return;
      const res = ERP.findOrderStrict(activeLookup.code, activeLookup.key);
      if (res.ok) renderOrder(res.order);
    });

    initAccountModal();
  }

  App.Tracker = { init, lookupOrder, prefillAndLookup };
})(window.AltpFix);
