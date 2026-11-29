/* ==========================================================================
   AltpFix Online — Motor ERP + Firebase RTDB Unificado
   Sincroniza 1-a-1 con AltpFix_Sistema_Operativo_2026.xlsx (Macros VBA):
   - /orders     -> Atenciones_Ordenes
   - /inventory  -> Inventario_Repuestos
   - /sales      -> Ventas_Caja
   - /purchases  -> Compras_Proveedores
   - /customers  -> Clientes_CRM (Historial VRIO + Cupones + Cuentas)
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  const { Config, STAGE_LABELS, INITIAL_INVENTORY, formatNowPE } = App;

  let state = {
    orders: [],
    inventory: [],
    sales: [],
    purchases: [],
    customers: []
  };
  let lastSyncLabel = "";
  const listeners = [];

  function storageKey(col) {
    return Config.STORAGE_PREFIX + col;
  }

  function normalizeCode(code) {
    let s = String(code || "").trim().toUpperCase().replace(/\s+/g, "");
    if (s && !s.startsWith("#")) s = "#" + s;
    return s;
  }

  function safeKey(raw) {
    return String(raw || "").replace(/[^A-Za-z0-9_-]/g, "");
  }

  function getCloudBaseUrl() {
    let stored = "";
    try {
      stored = String(localStorage.getItem(Config.CLOUD_URL_KEY) || "").trim();
    } catch (err) {}
    return (stored || Config.DEFAULT_CLOUD_DB_URL).replace(/\/+$/, "");
  }

  function setCloudBaseUrl(url) {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    try {
      if (clean) localStorage.setItem(Config.CLOUD_URL_KEY, clean);
      else localStorage.removeItem(Config.CLOUD_URL_KEY);
    } catch (err) {}
    return clean;
  }

  function loadLocal(col, fallback) {
    try {
      const raw = localStorage.getItem(storageKey(col));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (err) {}
    return fallback;
  }

  function persistAllLocal() {
    Object.keys(state).forEach((col) => {
      try {
        localStorage.setItem(storageKey(col), JSON.stringify(state[col]));
      } catch (err) {}
    });
  }

  function notify() {
    persistAllLocal();
    listeners.forEach((fn) => {
      try {
        fn(state);
      } catch (err) {}
    });
  }

  function updateCloudBadge(text, isOnline) {
    const badge = document.getElementById("erpCloudBadge");
    if (!badge) return;
    badge.textContent = text;
    badge.classList.toggle("online", Boolean(isOnline));
  }

  async function fetchTimeout(url, options, ms) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms || 7000) : null;
    try {
      const opts = Object.assign({}, options || {});
      if (ctrl) opts.signal = ctrl.signal;
      return await fetch(url, opts);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function pushRecord(collection, keyRaw, obj) {
    const base = getCloudBaseUrl();
    const key = safeKey(keyRaw);
    if (!base || !key) return false;
    try {
      const res = await fetchTimeout(
        `${base}/${collection}/${encodeURIComponent(key)}.json`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(obj)
        },
        7000
      );
      if (!res.ok) throw new Error("HTTP " + res.status);
      lastSyncLabel = formatNowPE();
      updateCloudBadge(`Firebase Online · Sync ${lastSyncLabel}`, true);
      return true;
    } catch (err) {
      updateCloudBadge("Modo Local (sin conexión Firebase)", false);
      return false;
    }
  }

  async function pullCollection(collection, idField, mergeBy) {
    const base = getCloudBaseUrl();
    if (!base) return false;
    try {
      const res = await fetchTimeout(`${base}/${collection}.json?t=${Date.now()}`, {}, 7000);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (data && typeof data === "object") {
        const map = new Map();
        state[collection].forEach((item) => {
          const k = mergeBy(item);
          if (k) map.set(k, item);
        });
        Object.keys(data).forEach((k) => {
          const item = data[k];
          if (item && typeof item === "object") {
            const mk = mergeBy(item) || k;
            map.set(mk, item);
          }
        });
        const arr = Array.from(map.values());
        arr.sort((a, b) => String(b[idField] || "").localeCompare(String(a[idField] || "")));
        state[collection] = arr;
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  async function pullAllFromCloud() {
    const base = getCloudBaseUrl();
    if (!base) {
      updateCloudBadge("Sin URL Firebase configurada", false);
      return false;
    }
    const results = await Promise.all([
      pullCollection("orders", "code", (x) => safeKey(x.code)),
      pullCollection("inventory", "sku", (x) => safeKey(x.sku)),
      pullCollection("sales", "id", (x) => safeKey(x.id)),
      pullCollection("purchases", "id", (x) => safeKey(x.id)),
      pullCollection("customers", "dni", (x) => safeKey(x.dni))
    ]);
    const ok = results.some(Boolean);
    if (ok) {
      lastSyncLabel = formatNowPE();
      updateCloudBadge(`Firebase Online (${state.orders.length} órd.) · ${lastSyncLabel}`, true);
      notify();
    } else {
      updateCloudBadge("Respaldo local activo (offline)", false);
    }
    return ok;
  }

  function nextId(prefix, arr, field) {
    let maxN = 0;
    arr.forEach((item) => {
      const m = String(item[field] || "").match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxN) maxN = n;
      }
    });
    return prefix + String(maxN + 1).padStart(4, "0");
  }

  function upsertCustomerFromOrder(order) {
    const dni = String(order.dni || "").trim().toUpperCase();
    if (!dni) return null;
    let cust = state.customers.find((c) => String(c.dni || "").toUpperCase() === dni);
    if (!cust) {
      cust = {
        dni,
        client: order.client || "Cliente",
        phone: order.phone || "",
        email: order.email || "",
        city: order.city || "Puno",
        passwordHash: "",
        rating: "",
        couponCode: "",
        updatedAt: formatNowPE()
      };
      state.customers.unshift(cust);
    } else {
      cust.client = order.client || cust.client;
      cust.phone = order.phone || cust.phone;
      cust.email = order.email || cust.email;
      cust.city = order.city || cust.city;
      cust.updatedAt = formatNowPE();
    }
    pushRecord("customers", dni, cust);
    return cust;
  }

  function addOrder(orderData) {
    const now = formatNowPE();
    const order = Object.assign(
      {
        code: nextId("ALTP-2026-", state.orders, "code"),
        createdAt: now,
        channel: "Web",
        city: "Puno (Taller Centro)",
        rejected: false,
        rejectReason: "",
        quoteStatus: Number(orderData && orderData.cost ? orderData.cost : 0) > 0 ? "sent" : "pending",
        quoteDecidedAt: "",
        paymentStatus: "unpaid",
        paymentMethod: "",
        eta: "Por confirmar tras diagnóstico",
        warrantyDays: 90,
        warrantyEnd: "",
        intakePhoto: "",
        deliveryPhoto: "",
        rating: 0,
        couponCode: "",
        techNote: "",
        updatedAt: now
      },
      orderData
    );
    state.orders.unshift(order);
    upsertCustomerFromOrder(order);
    notify();
    pushRecord("orders", order.code, order);
    return order;
  }

  function updateOrder(order) {
    order.updatedAt = formatNowPE();
    upsertCustomerFromOrder(order);
    notify();
    pushRecord("orders", order.code, order);
  }

  function findOrderStrict(rawCode, rawKey) {
    const targetCode = normalizeCode(rawCode);
    const keyUpper = String(rawKey || "").trim().toUpperCase();
    if (!targetCode || !keyUpper) return { ok: false, reason: "missing" };

    const order = state.orders.find((o) => normalizeCode(o.code) === targetCode);
    if (!order) return { ok: false, reason: "not_found" };

    const dni = String(order.dni || "").trim().toUpperCase();
    const email = String(order.email || "").trim().toUpperCase();
    if (keyUpper !== dni && keyUpper !== email) {
      return { ok: false, reason: "key_mismatch" };
    }
    return { ok: true, order };
  }

  function decideOrderQuote(rawCode, rawKey, decision) {
    const found = findOrderStrict(rawCode, rawKey);
    if (!found.ok) return found;
    const o = found.order;
    const now = formatNowPE();
    o.quoteStatus = decision;
    o.quoteDecidedAt = now;
    if (decision === "approved") {
      o.rejected = false;
      o.rejectReason = "";
      if (Number(o.step || 0) < 3) o.step = 3;
      o.techNote = `Cliente aprobó el presupuesto (${now}). En cola de reparación.`;
    } else {
      o.rejected = true;
      o.rejectReason = "Presupuesto rechazado por el cliente";
      o.techNote = `Cliente rechazó el presupuesto (${now}). Equipo listo para devolución.`;
    }
    updateOrder(o);
    return { ok: true, order: o };
  }

  function registerClientPayment(rawCode, rawKey, method, mode) {
    const found = findOrderStrict(rawCode, rawKey);
    if (!found.ok) return found;
    const o = found.order;
    const total = Number(o.cost || 0);
    const amount = mode === "deposit50" ? Number((total * 0.5).toFixed(2)) : total;
    o.paymentStatus = mode === "deposit50" ? "deposit50" : "paid";
    o.paymentMethod = method;
    o.techNote = `Pago registrado (${method} · S/ ${amount.toFixed(2)}) vía portal.`;
    updateOrder(o);

    addSale({
      docType: "Boleta Electrónica",
      orderRef: o.code,
      client: o.client,
      concept: `${o.service} (${o.device})${mode === "deposit50" ? " — Adelanto 50%" : ""}`,
      totalIgv: amount,
      method,
      status: "Confirmado"
    });
    return { ok: true, order: o, amount };
  }

  function submitOrderRating(rawCode, rawKey, stars) {
    const found = findOrderStrict(rawCode, rawKey);
    if (!found.ok) return found;
    const o = found.order;
    const clamped = Math.max(1, Math.min(5, Number(stars || 5)));
    o.rating = clamped;
    if (!o.couponCode) {
      o.couponCode = "ALTP10-" + safeKey(o.code).slice(-4);
    }
    updateOrder(o);

    const cust = state.customers.find((c) => String(c.dni || "").toUpperCase() === String(o.dni || "").toUpperCase());
    if (cust) {
      cust.rating = `${clamped}/5`;
      cust.couponCode = o.couponCode;
      cust.updatedAt = formatNowPE();
      pushRecord("customers", cust.dni, cust);
    }
    notify();
    return { ok: true, order: o, couponCode: o.couponCode };
  }

  // Inventory CRUD
  function upsertInventoryItem(item) {
    const sku = String(item.sku || "").trim().toUpperCase();
    if (!sku) return null;
    const idx = state.inventory.findIndex((i) => i.sku === sku);
    const record = Object.assign({ updatedAt: formatNowPE() }, item, { sku });
    if (idx >= 0) state.inventory[idx] = record;
    else state.inventory.unshift(record);
    notify();
    pushRecord("inventory", sku, record);
    return record;
  }

  function adjustStock(sku, delta) {
    const item = state.inventory.find((i) => i.sku === sku);
    if (!item) return null;
    item.stock = Math.max(0, Number(item.stock || 0) + Number(delta || 0));
    item.updatedAt = formatNowPE();
    notify();
    pushRecord("inventory", item.sku, item);
    return item;
  }

  // Sales CRUD
  function addSale(saleData) {
    const totalIgv = Number(saleData.totalIgv || 0);
    const baseNet = Number((totalIgv / (1 + Config.IGV_RATE)).toFixed(2));
    const igv = Number((totalIgv - baseNet).toFixed(2));
    const sale = Object.assign(
      {
        id: nextId("VTA-2026-", state.sales, "id"),
        date: formatNowPE(),
        docType: "Boleta Electrónica",
        orderRef: "-",
        client: "Cliente Mostrador",
        concept: "Venta de servicio / accesorio",
        totalIgv,
        baseNet,
        igv,
        method: "Yape",
        status: "Confirmado"
      },
      saleData,
      { totalIgv, baseNet, igv }
    );
    state.sales.unshift(sale);
    notify();
    pushRecord("sales", sale.id, sale);
    return sale;
  }

  // Purchases CRUD (automatically increments stock if SKU exists!)
  function addPurchase(purchaseData) {
    const qty = Math.max(1, Number(purchaseData.qty || 1));
    const unitCostNet = Number(purchaseData.unitCostNet || 0);
    const subtotalNet = Number((qty * unitCostNet).toFixed(2));
    const totalIgv = Number((subtotalNet * (1 + Config.IGV_RATE)).toFixed(2));
    const igv = Number((totalIgv - subtotalNet).toFixed(2));
    const purchase = Object.assign(
      {
        id: nextId("CMP-2026-", state.purchases, "id"),
        date: formatNowPE(),
        invoice: "F001-0001",
        supplier: "iTouchPeru EIRL (Lima)",
        sku: "",
        detail: "Reposición de repuestos",
        qty,
        unitCostNet,
        subtotalNet,
        totalIgv,
        igv
      },
      purchaseData,
      { qty, unitCostNet, subtotalNet, totalIgv, igv }
    );
    state.purchases.unshift(purchase);
    if (purchase.sku) {
      adjustStock(purchase.sku, qty);
    }
    notify();
    pushRecord("purchases", purchase.id, purchase);
    return purchase;
  }

  // Customer Account / History (Modules 1 & 7 of Monograph)
  function registerOrUpdateAccount(dniRaw, client, email, phone, city, passwordHash) {
    const dni = String(dniRaw || "").trim().toUpperCase();
    if (!dni) return null;
    let cust = state.customers.find((c) => String(c.dni || "").toUpperCase() === dni);
    if (!cust) {
      cust = {
        dni,
        client,
        email,
        phone,
        city: city || "Puno",
        passwordHash,
        rating: "",
        couponCode: "",
        updatedAt: formatNowPE()
      };
      state.customers.unshift(cust);
    } else {
      cust.client = client || cust.client;
      cust.email = email || cust.email;
      cust.phone = phone || cust.phone;
      cust.city = city || cust.city;
      if (passwordHash) cust.passwordHash = passwordHash;
      cust.updatedAt = formatNowPE();
    }
    notify();
    pushRecord("customers", dni, cust);
    return cust;
  }

  function getCustomerHistory(dniOrEmail) {
    const q = String(dniOrEmail || "").trim().toUpperCase();
    if (!q) return { customer: null, orders: [] };
    const cust = state.customers.find(
      (c) => String(c.dni || "").toUpperCase() === q || String(c.email || "").toUpperCase() === q
    );
    const orders = state.orders.filter(
      (o) => String(o.dni || "").toUpperCase() === q || String(o.email || "").toUpperCase() === q
    );
    return { customer: cust || null, orders };
  }

  function validateCoupon(codeRaw) {
    const clean = String(codeRaw || "").trim().toUpperCase();
    if (!clean) return false;
    return (
      state.orders.some((o) => String(o.couponCode || "").toUpperCase() === clean) ||
      state.customers.some((c) => String(c.couponCode || "").toUpperCase() === clean)
    );
  }

  function exportAllJson() {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        firebaseUrl: getCloudBaseUrl(),
        orders: state.orders,
        inventory: state.inventory,
        sales: state.sales,
        purchases: state.purchases,
        customers: state.customers
      },
      null,
      2
    );
  }

  function buildOrdersCsv() {
    const headers = [
      "Codigo", "Fecha", "Canal", "Cliente", "DNI", "Telefono", "Correo", "Ciudad",
      "Equipo", "IMEI", "Servicio", "Tecnico", "Etapa", "Presupuesto_PEN",
      "Estado_Presupuesto", "Estado_Pago", "ETA", "Garantia_Vence", "Nota_Tecnico"
    ];
    const esc = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const rows = state.orders.map((o) =>
      [
        o.code, o.createdAt, o.channel, o.client, o.dni, o.phone, o.email, o.city,
        o.device, o.imei, o.service, o.tech, STAGE_LABELS[o.step] || STAGE_LABELS[0],
        Number(o.cost || 0).toFixed(2), o.quoteStatus, o.paymentStatus, o.eta,
        o.warrantyEnd, o.techNote
      ]
        .map(esc)
        .join(",")
    );
    return "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
  }

  function pushAllInventorySeed() {
    state.inventory.forEach((item) => pushRecord("inventory", item.sku, item));
  }

  // Bootstrap from localStorage (seed inventory from exact S/ 5,200 plan if empty)
  state.orders = loadLocal("orders", []);
  state.inventory = loadLocal("inventory", INITIAL_INVENTORY.map((x) => Object.assign({ updatedAt: formatNowPE() }, x)));
  state.sales = loadLocal("sales", []);
  state.purchases = loadLocal("purchases", []);
  state.customers = loadLocal("customers", []);
  persistAllLocal();

  App.ERP = {
    getState: () => state,
    normalizeCode,
    getCloudBaseUrl,
    setCloudBaseUrl,
    pullAllFromCloud,
    pushAllInventorySeed,
    addOrder,
    updateOrder,
    findOrderStrict,
    decideOrderQuote,
    registerClientPayment,
    submitOrderRating,
    upsertInventoryItem,
    adjustStock,
    addSale,
    addPurchase,
    registerOrUpdateAccount,
    getCustomerHistory,
    validateCoupon,
    exportAllJson,
    buildOrdersCsv,
    onChange(cb) {
      if (typeof cb === "function") listeners.push(cb);
    }
  };
})(window.AltpFix);
