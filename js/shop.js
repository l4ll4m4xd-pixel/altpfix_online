/* ==========================================================================
   AltpFix Online — Tienda de Accesorios & Carrito Inteligente (Ruta Altiplano)
   - Sincronizada 1-a-1 con Firebase /inventory (stock en vivo) y /sales (Caja)
   - Logística optimizada: Recojo Puno (S/ 0), Ruta Programada Puno 13:00/18:00
     (S/ 8, gratis >= S/ 90), Consolidado Juliaca/Ilave 16:30 (S/ 12, gratis >= S/ 140),
     y Viaje Cero junto a tu reparación (S/ 0).
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  const { Config, ACCESSORY_CATALOG, ACCESSORY_SHIPPING, formatCurrencyPEN, Security, ERP } = App;

  let activeCategory = "all";
  let cart = []; // [{ sku, qty }]

  function getStockForSku(sku) {
    const inv = ERP.getState().inventory || [];
    const found = inv.find((x) => x.sku === sku);
    return found ? Number(found.stock || 0) : 0;
  }

  function getProduct(sku) {
    return ACCESSORY_CATALOG.find((p) => p.sku === sku) || null;
  }

  function updateCartBadges() {
    const count = cart.reduce((acc, it) => acc + it.qty, 0);
    ["cartHeaderBadge", "cartFloatBadge"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = String(count);
        el.style.display = count > 0 ? "inline-flex" : "none";
      }
    });
  }

  function addToCart(sku) {
    const prod = getProduct(sku);
    if (!prod) return;
    const avail = getStockForSku(sku);
    const existing = cart.find((c) => c.sku === sku);
    const nextQty = (existing ? existing.qty : 0) + 1;
    if (avail > 0 && nextQty > avail) {
      if (App.showToast) App.showToast(`Stock máximo disponible: ${avail} uds.`);
      return;
    }
    if (existing) existing.qty = nextQty;
    else cart.push({ sku, qty: 1 });
    updateCartBadges();
    renderCart();
    if (App.showToast) App.showToast(`${prod.name} agregado al carrito`);
  }

  function changeQty(sku, delta) {
    const item = cart.find((c) => c.sku === sku);
    if (!item) return;
    const avail = getStockForSku(sku);
    const next = item.qty + delta;
    if (next <= 0) {
      cart = cart.filter((c) => c.sku !== sku);
    } else if (avail > 0 && next > avail) {
      if (App.showToast) App.showToast(`Solo quedan ${avail} unidades en stock`);
      return;
    } else {
      item.qty = next;
    }
    updateCartBadges();
    renderCart();
  }

  function computeShipping(subtotal, modeKey) {
    const tier = ACCESSORY_SHIPPING[modeKey] || ACCESSORY_SHIPPING.taller_puno;
    if (tier.cost === 0) return { cost: 0, tier, remainingForFree: 0, isFreeByThreshold: false };
    if (tier.freeThreshold > 0 && subtotal >= tier.freeThreshold) {
      return { cost: 0, tier, remainingForFree: 0, isFreeByThreshold: true };
    }
    return {
      cost: tier.cost,
      tier,
      remainingForFree: Math.max(0, tier.freeThreshold - subtotal),
      isFreeByThreshold: false
    };
  }

  function renderCatalog() {
    const grid = document.getElementById("shopGrid");
    if (!grid) return;
    while (grid.firstChild) grid.removeChild(grid.firstChild);

    const list = ACCESSORY_CATALOG.filter((p) => activeCategory === "all" || p.category === activeCategory);

    list.forEach((p) => {
      const stock = getStockForSku(p.sku);
      const out = stock <= 0;

      const card = document.createElement("article");
      card.className = "shop-card";

      const media = document.createElement("div");
      media.className = "shop-media";
      const img = document.createElement("img");
      img.src = p.img;
      img.alt = p.name;
      img.loading = "lazy";
      media.appendChild(img);

      const badge = document.createElement("span");
      badge.className = "shop-badge";
      badge.textContent = p.badge;
      media.appendChild(badge);
      card.appendChild(media);

      const body = document.createElement("div");
      body.className = "shop-body";

      const metaTop = document.createElement("div");
      metaTop.className = "shop-meta-top";
      const cat = document.createElement("span");
      cat.className = "bento-label";
      cat.textContent = p.categoryLabel;
      const stockEl = document.createElement("span");
      stockEl.className = "shop-stock-pill " + (out ? "out" : (stock <= 5 ? "low" : "ok"));
      stockEl.textContent = out ? "Agotado" : `${stock} en stock`;
      metaTop.appendChild(cat);
      metaTop.appendChild(stockEl);

      const h3 = document.createElement("h3");
      h3.className = "shop-title";
      h3.textContent = p.name;

      const desc = document.createElement("p");
      desc.className = "shop-desc";
      desc.textContent = p.desc;

      const foot = document.createElement("div");
      foot.className = "shop-foot";
      const priceWrap = document.createElement("div");
      const price = document.createElement("div");
      price.className = "shop-price mono";
      price.textContent = formatCurrencyPEN(p.price);
      const war = document.createElement("div");
      war.className = "shop-warranty";
      war.textContent = p.warranty;
      priceWrap.appendChild(price);
      priceWrap.appendChild(war);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-dark btn-sm";
      btn.disabled = out;
      btn.dataset.addSku = p.sku;
      btn.textContent = out ? "Sin stock" : "Agregar";
      btn.addEventListener("click", () => addToCart(p.sku));

      foot.appendChild(priceWrap);
      foot.appendChild(btn);

      body.appendChild(metaTop);
      body.appendChild(h3);
      body.appendChild(desc);
      body.appendChild(foot);
      card.appendChild(body);
      grid.appendChild(card);
    });
  }

  function renderCart() {
    const listEl = document.getElementById("cartItemsList");
    const emptyEl = document.getElementById("cartEmptyState");
    const checkoutWrap = document.getElementById("cartCheckoutWrap");
    if (!listEl) return;

    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    if (!cart.length) {
      if (emptyEl) emptyEl.style.display = "block";
      if (checkoutWrap) checkoutWrap.style.display = "none";
      return;
    }

    if (emptyEl) emptyEl.style.display = "none";
    if (checkoutWrap) checkoutWrap.style.display = "flex";

    let subtotal = 0;
    cart.forEach((it) => {
      const p = getProduct(it.sku);
      if (!p) return;
      const lineTotal = p.price * it.qty;
      subtotal += lineTotal;

      const row = document.createElement("div");
      row.className = "cart-item-row";

      const thumb = document.createElement("img");
      thumb.className = "cart-thumb";
      thumb.src = p.img;
      thumb.alt = p.name;

      const info = document.createElement("div");
      info.className = "cart-item-info";
      const name = document.createElement("div");
      name.className = "cart-item-name";
      name.textContent = p.name;
      const sub = document.createElement("div");
      sub.className = "tracker-meta-line mono";
      sub.textContent = `${formatCurrencyPEN(p.price)} c/u · Subtotal ${formatCurrencyPEN(lineTotal)}`;
      info.appendChild(name);
      info.appendChild(sub);

      const qtyCtrl = document.createElement("div");
      qtyCtrl.className = "cart-qty-ctrl";
      const bMin = document.createElement("button");
      bMin.type = "button";
      bMin.className = "btn btn-dark-outline btn-xs";
      bMin.textContent = "−";
      bMin.addEventListener("click", () => changeQty(it.sku, -1));

      const qSpan = document.createElement("span");
      qSpan.className = "mono";
      qSpan.textContent = String(it.qty);

      const bPlus = document.createElement("button");
      bPlus.type = "button";
      bPlus.className = "btn btn-dark-outline btn-xs";
      bPlus.textContent = "+";
      bPlus.addEventListener("click", () => changeQty(it.sku, 1));

      qtyCtrl.appendChild(bMin);
      qtyCtrl.appendChild(qSpan);
      qtyCtrl.appendChild(bPlus);

      row.appendChild(thumb);
      row.appendChild(info);
      row.appendChild(qtyCtrl);
      listEl.appendChild(row);
    });

    const shipSel = document.getElementById("cartShippingMode");
    const mode = shipSel ? shipSel.value : "taller_puno";
    const ship = computeShipping(subtotal, mode);
    const total = Number((subtotal + ship.cost).toFixed(2));

    const setT = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setT("cartSubtotalVal", formatCurrencyPEN(subtotal));
    setT("cartShippingVal", ship.cost === 0 ? "Gratis (S/ 0.00)" : formatCurrencyPEN(ship.cost));
    setT("cartTotalVal", formatCurrencyPEN(total));
    setT("cartShippingWindow", ship.tier.window);

    const nudge = document.getElementById("cartFreeNudge");
    if (nudge) {
      if (ship.isFreeByThreshold) {
        nudge.style.display = "block";
        nudge.className = "cart-nudge ok";
        nudge.textContent = "¡Desbloqueaste envío GRATIS en esta ruta optimizada!";
      } else if (ship.remainingForFree > 0) {
        nudge.style.display = "block";
        nudge.className = "cart-nudge";
        nudge.textContent = `Agrega ${formatCurrencyPEN(ship.remainingForFree)} más y tu envío sale GRATIS.`;
      } else {
        nudge.style.display = "none";
      }
    }
  }

  function openCart() {
    const modal = document.getElementById("cartModal");
    if (!modal) return;
    renderCart();
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeCart() {
    const modal = document.getElementById("cartModal");
    if (!modal) return;
    modal.classList.remove("open");
    document.body.style.overflow = "";
  }

  function init() {
    renderCatalog();
    updateCartBadges();

    // Category filter buttons
    const fBtns = document.querySelectorAll("#shopFilterTabs .shop-filter-btn");
    fBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.cat || "all";
        fBtns.forEach((b) => b.classList.toggle("active", b === btn));
        renderCatalog();
      });
    });

    ["openCartHeaderBtn", "openCartFloatBtn", "openCartMobileBtn"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", openCart);
    });
    const closeBtn = document.getElementById("closeCartBtn");
    if (closeBtn) closeBtn.addEventListener("click", closeCart);
    const modal = document.getElementById("cartModal");
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeCart();
      });
    }

    const shipSel = document.getElementById("cartShippingMode");
    if (shipSel) shipSel.addEventListener("change", renderCart);

    // Checkout form -> descontar /inventory + registrar /sales + WhatsApp
    const form = document.getElementById("cartCheckoutForm");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!cart.length) return;

        const client = Security.sanitizeInput(document.getElementById("cartClient").value);
        const phone = Security.sanitizeInput(document.getElementById("cartPhone").value);
        const model = Security.sanitizeInput(document.getElementById("cartDeviceModel").value);
        const address = Security.sanitizeInput(document.getElementById("cartAddress").value);
        const shipMode = document.getElementById("cartShippingMode").value;
        const payMethod = document.getElementById("cartPayMethod").value;

        if (!client || client.length < 2) {
          if (App.showToast) App.showToast("Ingresa tu nombre para el pedido");
          return;
        }
        if (!/^\d{9,15}$/.test(phone.replace(/\D/g, ""))) {
          if (App.showToast) App.showToast("Ingresa un número de WhatsApp válido");
          return;
        }

        let subtotal = 0;
        const lines = [];
        cart.forEach((it) => {
          const p = getProduct(it.sku);
          if (!p) return;
          subtotal += p.price * it.qty;
          lines.push(`${it.qty}x ${p.name} (${formatCurrencyPEN(p.price * it.qty)})`);
          // Descuento real del inventario en Firebase /inventory
          ERP.adjustStock(it.sku, -it.qty);
        });

        const ship = computeShipping(subtotal, shipMode);
        const total = Number((subtotal + ship.cost).toFixed(2));
        const concept = `Accesorios: ${lines.join(", ")}${model ? " · Para " + model : ""}${ship.cost > 0 ? " + Envío " + formatCurrencyPEN(ship.cost) : ""}`;

        // Registro automático en Caja Firebase /sales
        const sale = ERP.addSale({
          docType: "Boleta Electrónica",
          orderRef: "TIENDA-WEB",
          client,
          concept,
          totalIgv: total,
          method: payMethod,
          status: "Confirmado"
        });

        const confBox = document.getElementById("cartConfirmation");
        const confTxt = document.getElementById("cartConfText");
        const confWa = document.getElementById("cartConfWaBtn");

        if (confTxt) {
          confTxt.textContent = `Pedido ${sale.id} registrado en Caja (${formatCurrencyPEN(total)} vía ${payMethod}). Stock reservado y descontado en tiempo real.`;
        }
        if (confWa) {
          const msg = encodeURIComponent(
            `Hola AltpFix Puno, acabo de confirmar mi pedido de accesorios (${sale.id}):\n` +
              `• Cliente: ${client} (${phone})\n` +
              (model ? `• Modelo de equipo: ${model}\n` : "") +
              `• Productos: ${lines.join(" | ")}\n` +
              `• Entrega: ${ship.tier.label}${address ? " — " + address : ""}\n` +
              `• Medio de pago: ${payMethod}\n` +
              `• Total c/IGV: ${formatCurrencyPEN(total)}`
          );
          confWa.href = `https://wa.me/${Config.WHATSAPP_NUMBER}?text=${msg}`;
        }
        if (confBox) confBox.classList.add("show");

        cart = [];
        form.reset();
        updateCartBadges();
        renderCart();
        renderCatalog();
        if (App.showToast) App.showToast(`Pedido ${sale.id} sincronizado con Caja e Inventario`);
      });
    }

    ERP.onChange(() => {
      renderCatalog();
    });
  }

  App.Shop = { init, addToCart, openCart, closeCart };
})(window.AltpFix);
