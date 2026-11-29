/* ==========================================================================
   AltpFix Online — Cotizador Interactivo + Solicitud Web (Puno · Juliaca · Ilave)
   - Tarifario 2026 cuadrado con Monografía y Excel (S/ 160, S/ 250, S/ 150, S/ 30)
   - Aplicación en vivo de cupón de descuento 10% para clientes recurrentes
   - Honeypot anti-spam + limpieza EXIF en <canvas> + sync instantáneo a Firebase
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  const { Config, SERVICE_CATALOG, TECHNICIANS, formatCurrencyPEN, Security, ERP } = App;

  let selectedBrand = "iphone";
  let selectedServiceId = SERVICE_CATALOG[0].id;
  let couponApplied = false;
  let cleanedPhotoDataUrl = "";
  let lastOrder = null;

  function getSelectedService() {
    return SERVICE_CATALOG.find((s) => s.id === selectedServiceId) || SERVICE_CATALOG[0];
  }

  function computeCurrentPrice() {
    const srv = getSelectedService();
    const raw = srv.basePrices[selectedBrand] || srv.refPrice || 160;
    return couponApplied ? Number((raw * 0.9).toFixed(2)) : raw;
  }

  function renderEstimator() {
    const listEl = document.getElementById("serviceList");
    if (!listEl) return;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    SERVICE_CATALOG.forEach((srv) => {
      const price = srv.basePrices[selectedBrand] || srv.refPrice;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "service-row-btn" + (srv.id === selectedServiceId ? " active" : "");
      btn.dataset.serviceId = srv.id;

      const left = document.createElement("div");
      const name = document.createElement("div");
      name.className = "service-row-name";
      name.textContent = srv.name;
      const line = document.createElement("div");
      line.className = "service-row-line";
      line.textContent = srv.line;
      left.appendChild(name);
      left.appendChild(line);

      const pSpan = document.createElement("span");
      pSpan.className = "service-row-price";
      pSpan.textContent = formatCurrencyPEN(price);

      btn.appendChild(left);
      btn.appendChild(pSpan);
      btn.addEventListener("click", () => {
        selectedServiceId = srv.id;
        renderEstimator();
      });
      listEl.appendChild(btn);
    });

    const srv = getSelectedService();
    const finalPrice = computeCurrentPrice();
    const setT = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setT("estPrice", formatCurrencyPEN(finalPrice));
    setT("estTag", couponApplied ? "Estimado c/IGV (10% cupón aplicado)" : "Estimado referencial c/IGV");
    setT("estTime", `Tiempo: ${srv.turnaround}`);
    setT("estWarranty", `Garantía: ${srv.warrantyDays} días`);
    setT("estSummary", srv.summary);
  }

  function populateSelects() {
    const sel = document.getElementById("reqService");
    if (sel) {
      while (sel.firstChild) sel.removeChild(sel.firstChild);
      SERVICE_CATALOG.forEach((srv) => {
        const opt = document.createElement("option");
        opt.value = srv.name;
        opt.textContent = `${srv.name} (${srv.line})`;
        sel.appendChild(opt);
      });
    }
  }

  function showError(msg) {
    const el = document.getElementById("reqError");
    if (!el) return;
    if (!msg) {
      el.classList.remove("show");
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.classList.add("show");
  }

  function init() {
    populateSelects();
    renderEstimator();

    // Brand selector chips
    const chips = document.querySelectorAll("#brandChips .chip-btn");
    chips.forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedBrand = btn.dataset.brand || "iphone";
        chips.forEach((c) => c.classList.toggle("active", c === btn));
        renderEstimator();
      });
    });

    // Coupon validator
    const couponBtn = document.getElementById("applyCouponBtn");
    if (couponBtn) {
      couponBtn.addEventListener("click", () => {
        const inp = document.getElementById("estCouponInput");
        const val = Security.sanitizeInput(inp ? inp.value : "").toUpperCase();
        if (!val) {
          couponApplied = false;
          renderEstimator();
          return;
        }
        if (val.startsWith("ALTP10") || ERP.validateCoupon(val)) {
          couponApplied = true;
          renderEstimator();
          if (App.showToast) App.showToast("Cupón 10% aplicado al estimado");
        } else {
          couponApplied = false;
          renderEstimator();
          if (App.showToast) App.showToast("Cupón no válido (usa tu código ALTP10-XXXX)");
        }
      });
    }

    // Apply estimator to form
    const applyBtn = document.getElementById("applyEstimateBtn");
    if (applyBtn) {
      applyBtn.addEventListener("click", () => {
        const srv = getSelectedService();
        const sel = document.getElementById("reqService");
        if (sel) sel.value = srv.name;
        const dev = document.getElementById("reqDevice");
        if (dev && !dev.value.trim()) {
          const map = { iphone: "iPhone ", samsung: "Samsung Galaxy ", xiaomi: "Xiaomi Redmi ", otros: "" };
          dev.value = map[selectedBrand] || "";
        }
        if (dev) dev.focus();
        if (App.showToast) App.showToast("Servicio cargado en la solicitud");
      });
    }

    // Photo EXIF stripping
    const photoInp = document.getElementById("reqPhoto");
    if (photoInp) {
      photoInp.addEventListener("change", async () => {
        const file = photoInp.files && photoInp.files[0];
        const box = document.getElementById("reqPhotoPreviewBox");
        const thumb = document.getElementById("reqPhotoThumb");
        const meta = document.getElementById("reqPhotoMeta");
        if (!file) {
          cleanedPhotoDataUrl = "";
          if (box) box.classList.remove("show");
          return;
        }
        try {
          showError("");
          const res = await Security.stripExifToDataUrl(file, 680);
          cleanedPhotoDataUrl = res.dataUrl;
          if (thumb) thumb.src = res.dataUrl;
          if (meta) meta.textContent = `${res.fileName} (${res.width}×${res.height}px · EXIF eliminado)`;
          if (box) box.classList.add("show");
        } catch (err) {
          cleanedPhotoDataUrl = "";
          photoInp.value = "";
          if (box) box.classList.remove("show");
          showError(err.message || "Imagen bloqueada por seguridad.");
        }
      });
    }

    // Submit web order
    const form = document.getElementById("orderRequestForm");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        showError("");

        // Honeypot anti-spam check (Sección 3.8.2 del Word)
        const trap = document.getElementById("reqWebsiteTrap");
        if (trap && trap.value.trim() !== "") return;

        const client = Security.sanitizeInput(document.getElementById("reqClient").value);
        const dni = Security.sanitizeInput(document.getElementById("reqDni").value);
        const phone = Security.sanitizeInput(document.getElementById("reqPhone").value);
        const email = Security.sanitizeInput(document.getElementById("reqEmail").value);
        const device = Security.sanitizeInput(document.getElementById("reqDevice").value);
        const imei = Security.sanitizeInput(document.getElementById("reqImei").value);
        const service = Security.sanitizeInput(document.getElementById("reqService").value);
        const city = Security.sanitizeInput(document.getElementById("reqCity").value);
        const address = Security.sanitizeInput(document.getElementById("reqAddress").value);
        const issue = Security.sanitizeInput(document.getElementById("reqIssue").value);

        if (!client || client.length < 3) return showError("Ingresa tu nombre completo.");
        if (!/^[A-Za-z0-9]{8,12}$/.test(dni)) return showError("Ingresa un DNI (8 dígitos) o CE válido.");
        if (!/^\d{9,15}$/.test(phone.replace(/\D/g, ""))) return showError("Ingresa un número de WhatsApp válido.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showError("Ingresa un correo electrónico válido.");
        if (!device || device.length < 3) return showError("Indica la marca y modelo de tu equipo.");
        if (!address || address.length < 4) return showError("Indica tu dirección en Puno o agencia courier (Juliaca/Ilave).");
        if (!issue || issue.length < 5) return showError("Describe la falla reportada.");

        const srv = SERVICE_CATALOG.find((s) => s.name === service) || getSelectedService();
        const baseCost = computeCurrentPrice();
        const courierExtra = city.includes("Delivery") || city.includes("Courier") ? 30.0 : 0.0;

        // Combo Gancho (Viaje Cero: viaja en la misma entrega del equipo reparado)
        const addHidro = Boolean(document.getElementById("upsellHidrogel")?.checked);
        const addFunda = Boolean(document.getElementById("upsellFunda")?.checked);
        const comboItems = [];
        let comboExtra = 0;
        if (addHidro) {
          comboExtra += 20.0;
          comboItems.push("Hidrogel HD instalada (S/ 20)");
          ERP.adjustStock("ACC-HID-001", -1);
        }
        if (addFunda) {
          comboExtra += 28.0;
          comboItems.push("Funda TPU/MagSafe (S/ 28)");
          ERP.adjustStock("ACC-FUN-001", -1);
        }

        const totalEst = Number((baseCost + courierExtra + comboExtra).toFixed(2));
        const assignedTech = srv.id.startsWith("micro") ? TECHNICIANS[1] : TECHNICIANS[0];
        const comboNote = comboItems.length ? ` · Combo Gancho: ${comboItems.join(" + ")}` : "";

        const order = ERP.addOrder({
          channel: city.includes("Courier") ? "Courier Web" : "Web",
          city,
          client,
          dni,
          phone,
          email,
          address,
          device,
          imei: imei || "Por verificar en tienda",
          service: comboItems.length ? `${service} + Combo Protección` : service,
          issue,
          tech: assignedTech,
          step: 0,
          cost: totalEst,
          quoteStatus: "sent",
          eta: srv.turnaround,
          paymentStatus: "unpaid",
          warrantyDays: srv.warrantyDays,
          intakePhoto: cleanedPhotoDataUrl || "",
          techNote: `Solicitud web (${city}): ${issue}${comboNote}`
        });

        lastOrder = order;

        const confBox = document.getElementById("reqConfirmation");
        const confCode = document.getElementById("confCode");
        const confSummary = document.getElementById("confSummary");
        const confWa = document.getElementById("confWhatsappBtn");

        if (confCode) confCode.textContent = `#${order.code}`;
        if (confSummary) {
          confSummary.textContent = `Estimado total c/IGV: ${formatCurrencyPEN(totalEst)} (${city}${comboItems.length ? " · incluye " + comboItems.join(" + ") : ""}). Consulta y aprueba con #${order.code} + tu DNI (${dni}).`;
        }
        if (confWa) {
          const msg = encodeURIComponent(
            `Hola AltpFix Puno, registré mi orden #${order.code}.\n` +
              `Cliente: ${client} (DNI ${dni})\n` +
              `Ciudad/Modalidad: ${city}\n` +
              `Equipo: ${device}\n` +
              `Servicio: ${service}${comboNote}\n` +
              `Falla: ${issue}\n` +
              `Estimado web c/IGV: ${formatCurrencyPEN(totalEst)}`
          );
          confWa.href = `https://wa.me/${Config.WHATSAPP_NUMBER}?text=${msg}`;
        }
        if (confBox) confBox.classList.add("show");

        form.reset();
        cleanedPhotoDataUrl = "";
        couponApplied = false;
        renderEstimator();
        const pBox = document.getElementById("reqPhotoPreviewBox");
        if (pBox) pBox.classList.remove("show");
        if (App.showToast) App.showToast(`Orden #${order.code} sincronizada con Firebase`);
      });
    }

    const trackBtn = document.getElementById("confTrackNowBtn");
    if (trackBtn) {
      trackBtn.addEventListener("click", () => {
        if (lastOrder && App.Tracker) {
          App.Tracker.prefillAndLookup(lastOrder.code, lastOrder.dni);
        }
      });
    }

    const printConfBtn = document.getElementById("confPrintTicketBtn");
    if (printConfBtn) {
      printConfBtn.addEventListener("click", () => {
        if (lastOrder && App.TicketQR) {
          App.TicketQR.openPrintableTicket(lastOrder);
        }
      });
    }
  }

  App.Cotizador = { init };
})(window.AltpFix);
