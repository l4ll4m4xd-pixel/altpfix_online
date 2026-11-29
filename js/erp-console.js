/* ==========================================================================
   AltpFix Online — Consola Operativa ERP del Taller (4 Pestañas + Firebase)
   Sincronizada 1-a-1 con AltpFix_Sistema_Operativo_2026.xlsx (Macros VBA):
   1. Atenciones y Órdenes (/orders)
   2. Inventario de Repuestos y Accesorios (/inventory)
   3. Ventas y Caja Diaria (/sales)
   4. Compras Proveedores (/purchases), CRM (/customers) y Respaldo Excel
   Incluye bloqueo automático por inactividad (15 min — Sección 3.8.2 Word)
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  const {
    Config,
    STAGE_LABELS,
    TECHNICIANS,
    CITIES,
    QUOTE_STATUS_LABELS,
    PAYMENT_STATUS_LABELS,
    formatCurrencyPEN,
    computeWarrantyEnd,
    Security,
    ERP
  } = App;

  const loginLimiter = Security.createRateLimiter(5, 60 * 1000);
  let isUnlocked = false;
  let activeTab = "erp-orders";
  let inactivityTimer = null;
  let orderSearchQuery = "";
  let orderFilterMode = "all";
  const MONTHLY_GOAL_IGV = 20590; // Meta mensual Año 1 Plan Financiero (S/ 247,080 / 12)

  function resetInactivityTimer() {
    if (!isUnlocked) return;
    if (inactivityTimer) clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => {
      isUnlocked = false;
      const loginView = document.getElementById("erpLoginView");
      const dashView = document.getElementById("erpDashboardView");
      if (loginView) loginView.style.display = "block";
      if (dashView) dashView.style.display = "none";
      if (App.showToast) App.showToast("Sesión cerrada por inactividad (seguridad 3.8.2)");
    }, Config.INACTIVITY_TIMEOUT_MS);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function buildWhatsAppUrl(o) {
    const digits = String(o.phone || "").replace(/\D/g, "");
    const phone = digits.length === 9 ? "51" + digits : (digits || Config.WHATSAPP_NUMBER);
    const st = STAGE_LABELS[o.step] || STAGE_LABELS[0];
    const link = App.TicketQR ? App.TicketQR.getOrderTrackUrl(o.code) : "";
    const msg =
      `Hola ${o.client || "cliente"}, actualización de tu orden #${o.code} (${o.device}) en AltpFix Puno:\n` +
      `• Estado: ${o.rejected ? "Detenido (" + (o.rejectReason || "No viable") + ")" : st}\n` +
      `• Presupuesto: ${formatCurrencyPEN(o.cost || 0)} (${QUOTE_STATUS_LABELS[o.quoteStatus] || ""})\n` +
      `• Entrega estimada: ${o.eta || "Por confirmar"}\n` +
      (o.techNote ? `• Nota: ${o.techNote}\n` : "") +
      `Sigue tu orden con tu DNI aquí: ${link}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  }

  function fieldWrap(labelText, el) {
    const div = document.createElement("div");
    div.className = "field-dark";
    const lbl = document.createElement("label");
    lbl.textContent = labelText;
    div.appendChild(lbl);
    div.appendChild(el);
    return div;
  }

  function renderKpis(st) {
    const activeOrders = st.orders.filter((o) => !o.rejected && Number(o.step || 0) < 6).length;
    const totalSales = st.sales.reduce((acc, s) => acc + Number(s.totalIgv || 0), 0);
    const lowStock = st.inventory.filter((i) => Number(i.stock || 0) <= Number(i.minStock || 0)).length;
    const stockVal = st.inventory.reduce((acc, i) => acc + Number(i.stock || 0) * Number(i.costUnit || 0), 0);

    const setT = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setT("erpKpiOrders", String(activeOrders));
    setT("erpKpiSales", formatCurrencyPEN(totalSales));
    setT("erpKpiStockVal", formatCurrencyPEN(stockVal));
    setT("erpKpiAlerts", String(lowStock));
  }

  function renderOrdersTab(orders, inventory) {
    const container = document.getElementById("erpOrdersList");
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);

    const q = orderSearchQuery.trim().toLowerCase();
    const filtered = orders.filter((o) => {
      if (orderFilterMode === "active" && (o.rejected || Number(o.step || 0) >= 6)) return false;
      if (orderFilterMode === "approval" && (o.rejected || o.quoteStatus !== "sent")) return false;
      if (orderFilterMode === "done" && Number(o.step || 0) < 5) return false;
      if (!q) return true;
      const hay = `${o.code || ""} ${o.client || ""} ${o.dni || ""} ${o.device || ""} ${o.city || ""} ${o.service || ""}`.toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "erp-card";
      empty.textContent = orders.length
        ? "Ninguna orden coincide con tu búsqueda o filtro actual."
        : "Aún no hay órdenes registradas. Crea una con '+ Nueva atención en tienda' o espera una solicitud web.";
      container.appendChild(empty);
      return;
    }

    filtered.forEach((o) => {
      const card = document.createElement("article");
      card.className = "erp-card";

      const top = document.createElement("div");
      top.className = "erp-card-top";
      const left = document.createElement("div");

      const badge = document.createElement("span");
      badge.className = "tracker-code-badge";
      badge.textContent = ERP.normalizeCode(o.code);
      const h4 = document.createElement("h4");
      h4.className = "erp-card-title";
      h4.textContent = `${o.client || "Cliente"} · ${o.device || "Equipo"}`;
      const meta = document.createElement("div");
      meta.className = "tracker-meta-line";
      meta.textContent = `DNI: ${o.dni || "-"} · Tel: ${o.phone || "-"} · ${o.city || "Puno"} · ${o.service || "-"}`;
      left.appendChild(badge);
      left.appendChild(h4);
      left.appendChild(meta);

      const pill = document.createElement("span");
      pill.className = "status-pill " + (o.rejected ? "danger" : (Number(o.step) === 6 ? "ok" : (o.quoteStatus === "approved" ? "ok" : "warn")));
      pill.textContent = o.rejected ? "No viable" : STAGE_LABELS[o.step || 0];
      top.appendChild(left);
      top.appendChild(pill);
      card.appendChild(top);

      // Controls
      const grid = document.createElement("div");
      grid.className = "erp-controls-grid";

      const stageSel = document.createElement("select");
      stageSel.className = "select-dark";
      STAGE_LABELS.forEach((lbl, idx) => {
        const opt = document.createElement("option");
        opt.value = String(idx);
        opt.textContent = lbl;
        if (idx === Number(o.step || 0)) opt.selected = true;
        stageSel.appendChild(opt);
      });
      grid.appendChild(fieldWrap("Etapa (0–6)", stageSel));

      const costInp = document.createElement("input");
      costInp.type = "number";
      costInp.step = "0.01";
      costInp.min = "0";
      costInp.className = "input-dark mono";
      costInp.value = Number(o.cost || 0).toFixed(2);
      grid.appendChild(fieldWrap("Presupuesto c/IGV (S/)", costInp));

      const qSel = document.createElement("select");
      qSel.className = "select-dark";
      Object.keys(QUOTE_STATUS_LABELS).forEach((k) => {
        const opt = document.createElement("option");
        opt.value = k;
        opt.textContent = QUOTE_STATUS_LABELS[k];
        if ((o.quoteStatus || "pending") === k) opt.selected = true;
        qSel.appendChild(opt);
      });
      grid.appendChild(fieldWrap("Presupuesto", qSel));

      const pSel = document.createElement("select");
      pSel.className = "select-dark";
      Object.keys(PAYMENT_STATUS_LABELS).forEach((k) => {
        const opt = document.createElement("option");
        opt.value = k;
        opt.textContent = PAYMENT_STATUS_LABELS[k];
        if ((o.paymentStatus || "unpaid") === k) opt.selected = true;
        pSel.appendChild(opt);
      });
      grid.appendChild(fieldWrap("Pago", pSel));

      const etaInp = document.createElement("input");
      etaInp.type = "text";
      etaInp.className = "input-dark";
      etaInp.value = o.eta || "";
      grid.appendChild(fieldWrap("ETA Entrega", etaInp));

      const techSel = document.createElement("select");
      techSel.className = "select-dark";
      TECHNICIANS.forEach((t) => {
        const opt = document.createElement("option");
        opt.value = t;
        opt.textContent = t;
        if (o.tech === t) opt.selected = true;
        techSel.appendChild(opt);
      });
      grid.appendChild(fieldWrap("Técnico", techSel));

      const noteInp = document.createElement("input");
      noteInp.type = "text";
      noteInp.className = "input-dark";
      noteInp.value = o.techNote || "";
      const noteWrap = fieldWrap("Nota técnica", noteInp);
      noteWrap.style.gridColumn = "span 2";
      grid.appendChild(noteWrap);
      card.appendChild(grid);

      // Photo uploads
      const photoRow = document.createElement("div");
      photoRow.className = "erp-photo-row";
      const makePhotoBtn = (lblText, field) => {
        const wrap = document.createElement("div");
        wrap.style.display = "inline-flex";
        wrap.style.alignItems = "center";
        wrap.style.gap = "8px";
        if (o[field]) {
          const img = document.createElement("img");
          img.src = o[field];
          img.alt = lblText;
          img.className = "erp-photo-mini";
          wrap.appendChild(img);
        }
        const lbl = document.createElement("label");
        lbl.className = "btn btn-dark-outline btn-sm";
        lbl.style.margin = "0";
        lbl.textContent = o[field] ? `Cambiar ${lblText}` : `Subir ${lblText}`;
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/jpeg,image/png,image/webp";
        inp.hidden = true;
        inp.addEventListener("change", async () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          try {
            const clean = await Security.stripExifToDataUrl(f, 680);
            o[field] = clean.dataUrl;
            ERP.updateOrder(o);
            if (App.showToast) App.showToast(`${lblText} actualizada en Firebase`);
          } catch (err) {
            if (App.showToast) App.showToast(err.message || "Error procesando foto");
          }
        });
        lbl.appendChild(inp);
        wrap.appendChild(lbl);
        photoRow.appendChild(wrap);
      };
      makePhotoBtn("foto ingreso", "intakePhoto");
      makePhotoBtn("foto entrega", "deliveryPhoto");
      card.appendChild(photoRow);

      // Action buttons
      const actions = document.createElement("div");
      actions.className = "erp-actions-row";

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn btn-primary btn-sm";
      saveBtn.textContent = "Guardar en nube";
      saveBtn.addEventListener("click", () => {
        const ns = Math.max(0, Math.min(6, parseInt(stageSel.value, 10) || 0));
        o.step = ns;
        o.cost = Math.max(0, Number(costInp.value || 0));
        o.quoteStatus = qSel.value;
        o.paymentStatus = pSel.value;
        o.eta = Security.sanitizeInput(etaInp.value) || "Por confirmar";
        o.tech = techSel.value;
        o.techNote = Security.sanitizeInput(noteInp.value);
        if (ns === 6 && !o.warrantyEnd) o.warrantyEnd = computeWarrantyEnd(o.warrantyDays || 90);
        if (o.quoteStatus === "approved") { o.rejected = false; o.rejectReason = ""; }
        ERP.updateOrder(o);
        if (App.showToast) App.showToast(`Orden #${o.code} sincronizada`);
      });

      const advBtn = document.createElement("button");
      advBtn.type = "button";
      advBtn.className = "btn btn-ok btn-sm";
      advBtn.textContent = "Avanzar +1";
      advBtn.disabled = o.rejected || Number(o.step || 0) >= 6;
      advBtn.addEventListener("click", () => {
        const ns = Math.min(6, Number(o.step || 0) + 1);
        o.step = ns;
        if (ns === 6 && !o.warrantyEnd) o.warrantyEnd = computeWarrantyEnd(o.warrantyDays || 90);
        o.techNote = Security.sanitizeInput(noteInp.value) || `Avance a ${STAGE_LABELS[ns]}`;
        ERP.updateOrder(o);
        if (App.showToast) App.showToast(`#${o.code} → ${STAGE_LABELS[ns]}`);
      });

      const billBtn = document.createElement("button");
      billBtn.type = "button";
      billBtn.className = "btn btn-dark-outline btn-sm";
      billBtn.textContent = "Registrar cobro en Caja";
      billBtn.addEventListener("click", () => {
        o.paymentStatus = "paid";
        o.paymentMethod = o.paymentMethod || "Yape";
        ERP.updateOrder(o);
        ERP.addSale({
          docType: "Boleta Electrónica",
          orderRef: o.code,
          client: o.client,
          concept: `${o.service} (${o.device})`,
          totalIgv: Number(o.cost || 0),
          method: o.paymentMethod,
          status: "Confirmado"
        });
        if (App.showToast) App.showToast(`Cobro de #${o.code} enviado a Ventas / Caja`);
      });

      const waA = document.createElement("a");
      waA.className = "btn btn-dark-outline btn-sm";
      waA.href = buildWhatsAppUrl(o);
      waA.target = "_blank";
      waA.rel = "noopener noreferrer";
      waA.textContent = "WhatsApp cliente";

      const ticketBtn = document.createElement("button");
      ticketBtn.type = "button";
      ticketBtn.className = "btn btn-dark-outline btn-sm";
      ticketBtn.textContent = "Ticket + QR";
      ticketBtn.addEventListener("click", () => {
        if (App.TicketQR) App.TicketQR.openPrintableTicket(o);
      });

      const rejBtn = document.createElement("button");
      rejBtn.type = "button";
      rejBtn.className = "btn btn-danger-outline btn-sm";
      rejBtn.textContent = o.rejected ? "Reactivar" : "No viable";
      rejBtn.addEventListener("click", () => {
        if (o.rejected) {
          o.rejected = false;
          o.rejectReason = "";
        } else {
          const r = window.prompt("Motivo técnico:", o.rejectReason || "Daño irreparable en placa");
          if (r === null) return;
          o.rejected = true;
          o.rejectReason = Security.sanitizeInput(r) || "Evaluación no viable";
        }
        ERP.updateOrder(o);
      });

      // Consumo directo de repuesto desde inventario (-1 stock automático)
      if (Array.isArray(inventory) && inventory.length) {
        const partRow = document.createElement("div");
        partRow.className = "erp-part-consume-row";
        const partSel = document.createElement("select");
        partSel.className = "select-dark";
        const defOpt = document.createElement("option");
        defOpt.value = "";
        defOpt.textContent = "Descontar repuesto usado del inventario…";
        partSel.appendChild(defOpt);
        inventory.forEach((it) => {
          const opt = document.createElement("option");
          opt.value = it.sku;
          opt.textContent = `${it.sku} · ${it.name} (stock: ${it.stock})`;
          partSel.appendChild(opt);
        });
        const useBtn = document.createElement("button");
        useBtn.type = "button";
        useBtn.className = "btn btn-dark-outline btn-sm";
        useBtn.textContent = "Consumir −1";
        useBtn.addEventListener("click", () => {
          const sku = partSel.value;
          if (!sku) return;
          const item = inventory.find((x) => x.sku === sku);
          if (!item || Number(item.stock || 0) <= 0) {
            if (App.showToast) App.showToast("Sin stock disponible para ese SKU");
            return;
          }
          ERP.adjustStock(sku, -1);
          const tag = `[Repuesto usado: ${sku}]`;
          o.techNote = o.techNote ? `${o.techNote} ${tag}` : tag;
          ERP.updateOrder(o);
          if (App.showToast) App.showToast(`Stock de ${sku} descontado (−1) y anotado en #${o.code}`);
        });
        partRow.appendChild(partSel);
        partRow.appendChild(useBtn);
        card.appendChild(partRow);
      }

      actions.appendChild(saveBtn);
      actions.appendChild(advBtn);
      actions.appendChild(billBtn);
      actions.appendChild(ticketBtn);
      actions.appendChild(waA);
      actions.appendChild(rejBtn);
      card.appendChild(actions);
      container.appendChild(card);
    });
  }

  function renderInventoryTab(items) {
    const tbody = document.getElementById("erpInvTableBody");
    if (!tbody) return;
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    items.forEach((it) => {
      const tr = document.createElement("tr");
      const low = Number(it.stock || 0) <= Number(it.minStock || 0);

      const cells = [
        { txt: it.sku, cls: "mono" },
        { txt: it.name, cls: "" },
        { txt: it.category, cls: "" },
        { txt: `${it.stock} / mín ${it.minStock}`, cls: "mono" },
        { txt: low ? "REPONER" : "OK", cls: low ? "badge-err" : "badge-ok" },
        { txt: formatCurrencyPEN(it.costUnit), cls: "mono" },
        { txt: it.pvp > 0 ? formatCurrencyPEN(it.pvp) : "Insumo", cls: "mono" }
      ];
      cells.forEach((c) => {
        const td = document.createElement("td");
        if (c.cls.startsWith("badge-")) {
          const span = document.createElement("span");
          span.className = "status-pill " + (low ? "danger" : "ok");
          span.textContent = c.txt;
          td.appendChild(span);
        } else {
          td.className = c.cls;
          td.textContent = c.txt;
        }
        tr.appendChild(td);
      });

      const tdAct = document.createElement("td");
      tdAct.style.display = "flex";
      tdAct.style.gap = "6px";
      const minus = document.createElement("button");
      minus.type = "button";
      minus.className = "btn btn-dark-outline btn-sm";
      minus.textContent = "−1";
      minus.addEventListener("click", () => ERP.adjustStock(it.sku, -1));
      const plus = document.createElement("button");
      plus.type = "button";
      plus.className = "btn btn-dark-outline btn-sm";
      plus.textContent = "+1";
      plus.addEventListener("click", () => ERP.adjustStock(it.sku, 1));
      tdAct.appendChild(minus);
      tdAct.appendChild(plus);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  function renderSalesTab(sales) {
    // 1. Mini-dashboard analítico: Meta mensual Plan Financiero + Mix de pagos
    const totalSales = sales.reduce((acc, s) => acc + Number(s.totalIgv || 0), 0);
    const pct = Math.min(100, Math.round((totalSales / MONTHLY_GOAL_IGV) * 1000) / 10);
    const fillEl = document.getElementById("erpMonthlyGoalFill");
    const metaEl = document.getElementById("erpMonthlyGoalMeta");
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (metaEl) {
      metaEl.textContent = `${formatCurrencyPEN(totalSales)} / ${formatCurrencyPEN(MONTHLY_GOAL_IGV)} (${pct}% meta mensual Año 1)`;
    }

    const mixEl = document.getElementById("erpPaymentMixBars");
    if (mixEl) {
      while (mixEl.firstChild) mixEl.removeChild(mixEl.firstChild);
      const buckets = { Yape: 0, Plin: 0, Tarjeta: 0, Efectivo: 0, Transferencia: 0 };
      sales.forEach((s) => {
        const m = buckets.hasOwnProperty(s.method) ? s.method : "Otros";
        buckets[m] = (buckets[m] || 0) + Number(s.totalIgv || 0);
      });
      Object.entries(buckets).forEach(([label, val]) => {
        if (val <= 0 && totalSales > 0) return;
        const share = totalSales > 0 ? Math.round((val / totalSales) * 100) : 0;
        const row = document.createElement("div");
        row.className = "erp-mix-row";
        const top = document.createElement("div");
        top.className = "erp-mix-top";
        const lSpan = document.createElement("span");
        lSpan.textContent = label;
        const vSpan = document.createElement("span");
        vSpan.className = "mono";
        vSpan.textContent = `${formatCurrencyPEN(val)} (${share}%)`;
        top.appendChild(lSpan);
        top.appendChild(vSpan);
        const bar = document.createElement("div");
        bar.className = "erp-mix-track";
        const inner = document.createElement("div");
        inner.className = "erp-mix-fill";
        inner.style.width = `${share}%`;
        bar.appendChild(inner);
        row.appendChild(top);
        row.appendChild(bar);
        mixEl.appendChild(row);
      });
    }

    // 2. Tabla de caja
    const tbody = document.getElementById("erpSalesTableBody");
    if (!tbody) return;
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    if (!sales.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 7;
      td.textContent = "Aún no hay ventas en caja. Registra un cobro rápido o cobra desde una orden.";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    sales.forEach((s) => {
      const tr = document.createElement("tr");
      [s.id, s.date, s.client, s.concept, s.method, formatCurrencyPEN(s.baseNet), formatCurrencyPEN(s.totalIgv)].forEach(
        (v, idx) => {
          const td = document.createElement("td");
          if (idx === 0 || idx >= 5) td.className = "mono";
          td.textContent = String(v || "");
          tr.appendChild(td);
        }
      );
      tbody.appendChild(tr);
    });
  }

  function renderPurchasesAndCrmTab(purchases, customers) {
    const pBody = document.getElementById("erpPurchasesTableBody");
    if (pBody) {
      while (pBody.firstChild) pBody.removeChild(pBody.firstChild);
      if (!purchases.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 6;
        td.textContent = "Sin compras registradas aún.";
        tr.appendChild(td);
        pBody.appendChild(tr);
      } else {
        purchases.forEach((p) => {
          const tr = document.createElement("tr");
          [p.id, p.date, p.supplier, `${p.sku || "-"} · ${p.detail}`, String(p.qty), formatCurrencyPEN(p.totalIgv)].forEach(
            (v, idx) => {
              const td = document.createElement("td");
              if (idx === 0 || idx >= 4) td.className = "mono";
              td.textContent = v;
              tr.appendChild(td);
            }
          );
          pBody.appendChild(tr);
        });
      }
    }

    const cBody = document.getElementById("erpCrmTableBody");
    if (cBody) {
      while (cBody.firstChild) cBody.removeChild(cBody.firstChild);
      if (!customers.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = "El CRM se alimenta automáticamente con cada orden o cuenta registrada.";
        tr.appendChild(td);
        cBody.appendChild(tr);
      } else {
        customers.forEach((c) => {
          const tr = document.createElement("tr");
          [c.dni, c.client, c.city || "Puno", c.rating || "—", c.couponCode || "—"].forEach((v, idx) => {
            const td = document.createElement("td");
            if (idx === 0 || idx === 4) td.className = "mono";
            td.textContent = v;
            tr.appendChild(td);
          });
          cBody.appendChild(tr);
        });
      }
    }
  }

  function renderAll() {
    if (!isUnlocked) return;
    const st = ERP.getState();
    renderKpis(st);
    renderOrdersTab(st.orders, st.inventory);
    renderInventoryTab(st.inventory);
    renderSalesTab(st.sales);
    renderPurchasesAndCrmTab(st.purchases, st.customers);
  }

  function openModal() {
    const modal = document.getElementById("erpModal");
    if (!modal) return;
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
    if (isUnlocked) {
      resetInactivityTimer();
      renderAll();
      ERP.pullAllFromCloud();
    } else {
      const inp = document.getElementById("erpPassInput");
      if (inp) inp.focus();
    }
  }

  function closeModal() {
    const modal = document.getElementById("erpModal");
    if (!modal) return;
    modal.classList.remove("open");
    document.body.style.overflow = "";
  }

  function init() {
    // Populate walk-in selects
    const wkTech = document.getElementById("wkTech");
    if (wkTech) {
      while (wkTech.firstChild) wkTech.removeChild(wkTech.firstChild);
      TECHNICIANS.forEach((t) => {
        const opt = document.createElement("option");
        opt.value = t;
        opt.textContent = t;
        wkTech.appendChild(opt);
      });
    }
    const wkCity = document.getElementById("wkCity");
    if (wkCity) {
      while (wkCity.firstChild) wkCity.removeChild(wkCity.firstChild);
      CITIES.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        wkCity.appendChild(opt);
      });
    }

    ["openErpBtn", "openErpMobileBtn", "openErpFooterBtn"].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener("click", openModal);
    });
    const closeBtn = document.getElementById("closeErpBtn");
    if (closeBtn) closeBtn.addEventListener("click", closeModal);

    const modal = document.getElementById("erpModal");
    if (modal) {
      modal.addEventListener("click", (e) => {
        resetInactivityTimer();
        if (e.target === modal) closeModal();
      });
      modal.addEventListener("keydown", resetInactivityTimer);
    }

    // Tabs inside ERP console
    const tabBtns = document.querySelectorAll("#erpTabsBar .erp-tab-btn");
    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.dataset.erpTab;
        tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll(".erp-tab-panel").forEach((p) => p.classList.toggle("active", p.id === activeTab));
      });
    });

    // SHA-256 Login
    const loginForm = document.getElementById("erpLoginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = document.getElementById("erpLoginError");
        const passEl = document.getElementById("erpPassInput");
        const rate = loginLimiter.attempt();
        if (!rate.allowed) {
          if (err) { err.textContent = "Límite de intentos alcanzado. Espera 1 minuto."; err.classList.add("show"); }
          return;
        }
        const hash = await Security.sha256Hex(passEl ? passEl.value.trim() : "");
        if (hash !== Config.STAFF_PASS_SHA256) {
          if (err) { err.textContent = "Clave de consola incorrecta."; err.classList.add("show"); }
          return;
        }
        if (err) err.classList.remove("show");
        if (passEl) passEl.value = "";
        isUnlocked = true;
        resetInactivityTimer();
        document.getElementById("erpLoginView").style.display = "none";
        document.getElementById("erpDashboardView").style.display = "block";
        renderAll();
        await ERP.pullAllFromCloud();
        renderAll();
      });
    }

    // Walk-in registration form
    const wkPanel = document.getElementById("erpWalkinPanel");
    const wkToggle = document.getElementById("toggleWalkinBtn");
    if (wkToggle && wkPanel) wkToggle.addEventListener("click", () => wkPanel.classList.toggle("open"));
    const wkForm = document.getElementById("erpWalkinForm");
    if (wkForm) {
      wkForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const client = Security.sanitizeInput(document.getElementById("wkClient").value);
        const dni = Security.sanitizeInput(document.getElementById("wkDni").value);
        const phone = Security.sanitizeInput(document.getElementById("wkPhone").value);
        const email = Security.sanitizeInput(document.getElementById("wkEmail").value);
        const city = document.getElementById("wkCity").value;
        const device = Security.sanitizeInput(document.getElementById("wkDevice").value);
        const service = Security.sanitizeInput(document.getElementById("wkService").value);
        const tech = document.getElementById("wkTech").value;
        const cost = Math.max(0, Number(document.getElementById("wkCost").value || 160));
        const eta = Security.sanitizeInput(document.getElementById("wkEta").value) || "Hoy 18:00";

        if (!client || !dni || !device || !service) {
          if (App.showToast) App.showToast("Completa cliente, DNI, equipo y servicio");
          return;
        }
        let photo = "";
        const ph = document.getElementById("wkPhoto");
        if (ph && ph.files && ph.files[0]) {
          try { photo = (await Security.stripExifToDataUrl(ph.files[0], 680)).dataUrl; } catch (err) {}
        }
        const o = ERP.addOrder({
          channel: "Tienda Puno",
          city,
          client,
          dni,
          phone,
          email,
          address: city,
          device,
          imei: "Registrado en mostrador",
          service,
          tech,
          step: 0,
          cost,
          quoteStatus: cost > 0 ? "sent" : "pending",
          eta,
          intakePhoto: photo,
          techNote: "Equipo ingresado en mostrador Puno."
        });
        wkForm.reset();
        if (wkPanel) wkPanel.classList.remove("open");
        if (App.showToast) App.showToast(`Orden #${o.code} publicada en Firebase`);
      });
    }

    // Quick add inventory SKU
    const invForm = document.getElementById("erpInvForm");
    if (invForm) {
      invForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const sku = Security.sanitizeInput(document.getElementById("invSku").value).toUpperCase();
        const name = Security.sanitizeInput(document.getElementById("invName").value);
        const category = Security.sanitizeInput(document.getElementById("invCat").value);
        const stock = Number(document.getElementById("invStock").value || 0);
        const minStock = Number(document.getElementById("invMin").value || 2);
        const costUnit = Number(document.getElementById("invCost").value || 0);
        const pvp = Number(document.getElementById("invPvp").value || 0);
        if (!sku || !name) return;
        ERP.upsertInventoryItem({ sku, name, category, brand: "Multimarca", stock, minStock, costUnit, pvp, supplier: "Lima / Puno" });
        invForm.reset();
        if (App.showToast) App.showToast(`SKU ${sku} guardado en Firebase /inventory`);
      });
    }

    // Quick sale form
    const saleForm = document.getElementById("erpSaleForm");
    if (saleForm) {
      saleForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const client = Security.sanitizeInput(document.getElementById("saleClient").value) || "Cliente Mostrador";
        const concept = Security.sanitizeInput(document.getElementById("saleConcept").value);
        const totalIgv = Number(document.getElementById("saleTotal").value || 0);
        const method = document.getElementById("saleMethod").value;
        if (!concept || totalIgv <= 0) return;
        ERP.addSale({ client, concept, totalIgv, method, docType: "Boleta Electrónica", orderRef: "MOSTRADOR" });
        saleForm.reset();
        if (App.showToast) App.showToast("Venta registrada en Caja y Firebase /sales");
      });
    }

    // Quick purchase form
    const purForm = document.getElementById("erpPurchaseForm");
    if (purForm) {
      purForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const supplier = Security.sanitizeInput(document.getElementById("purSupplier").value) || "iTouchPeru EIRL";
        const sku = Security.sanitizeInput(document.getElementById("purSku").value).toUpperCase();
        const detail = Security.sanitizeInput(document.getElementById("purDetail").value);
        const qty = Number(document.getElementById("purQty").value || 1);
        const unitCostNet = Number(document.getElementById("purCost").value || 0);
        if (!detail || unitCostNet <= 0) return;
        ERP.addPurchase({ supplier, sku, detail, qty, unitCostNet });
        purForm.reset();
        if (App.showToast) App.showToast("Compra registrada (stock actualizado si el SKU existe)");
      });
    }

    // Toolbar sync & export buttons
    const pullBtn = document.getElementById("erpPullBtn");
    if (pullBtn) {
      pullBtn.addEventListener("click", async () => {
        const ok = await ERP.pullAllFromCloud();
        if (App.showToast) App.showToast(ok ? "ERP sincronizado con Firebase RTDB" : "Modo offline (respaldo local)");
      });
    }
    const seedInvBtn = document.getElementById("erpPushInvSeedBtn");
    if (seedInvBtn) {
      seedInvBtn.addEventListener("click", () => {
        ERP.pushAllInventorySeed();
        if (App.showToast) App.showToast("Inventario inicial subido a Firebase /inventory");
      });
    }
    const expJsonBtn = document.getElementById("erpExportJsonBtn");
    if (expJsonBtn) {
      expJsonBtn.addEventListener("click", () => {
        downloadFile("altpfix_erp_backup.json", ERP.exportAllJson(), "application/json");
        if (App.showToast) App.showToast("Respaldo ERP JSON descargado");
      });
    }
    const expCsvBtn = document.getElementById("erpExportCsvBtn");
    if (expCsvBtn) {
      expCsvBtn.addEventListener("click", () => {
        downloadFile("altpfix_ordenes_puno.csv", ERP.buildOrdersCsv(), "text/csv;charset=utf-8");
        if (App.showToast) App.showToast("Órdenes exportadas en CSV");
      });
    }

    const searchInp = document.getElementById("erpOrderSearch");
    if (searchInp) {
      searchInp.addEventListener("input", () => {
        orderSearchQuery = searchInp.value || "";
        renderAll();
      });
    }
    const filterSel = document.getElementById("erpOrderFilter");
    if (filterSel) {
      filterSel.addEventListener("change", () => {
        orderFilterMode = filterSel.value || "all";
        renderAll();
      });
    }

    ERP.onChange(renderAll);
  }

  App.ERPConsole = { init, openModal, closeModal };
})(window.AltpFix);
