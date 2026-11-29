/* ==========================================================================
   AltpFix Online — Bootstrapper UI Flagship
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  let toastTimer = null;

  function showToast(msg) {
    const el = document.getElementById("appToast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
  }

  function initMobileNav() {
    const btn = document.getElementById("mobileMenuBtn");
    const drawer = document.getElementById("mobileNavDrawer");
    if (!btn || !drawer) return;
    btn.addEventListener("click", () => {
      const open = drawer.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(open));
    });
    drawer.querySelectorAll("a, button").forEach((el) => {
      el.addEventListener("click", () => {
        drawer.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
      });
    });
  }

  function initTabs() {
    const btns = document.querySelectorAll(".tabs-bar .tab-btn");
    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        btns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll(".tab-panel").forEach((p) => {
          p.classList.toggle("active", p.id === target);
        });
      });
    });
  }

  function initFaq() {
    document.querySelectorAll("#faqList .faq-trigger").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".faq-item");
        if (!item) return;
        const willOpen = !item.classList.contains("open");
        item.classList.toggle("open", willOpen);
        btn.setAttribute("aria-expanded", String(willOpen));
        const ic = btn.querySelector(".faq-icon");
        if (ic) ic.textContent = willOpen ? "−" : "+";
      });
    });
  }

  function initPrivacyGuide() {
    const btns = document.querySelectorAll("#privacyGuideTabs .privacy-brand-btn");
    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.privacy;
        btns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll(".privacy-guide-panel").forEach((p) => {
          p.classList.toggle("active", p.id === target);
        });
      });
    });
  }

  App.showToast = showToast;

  document.addEventListener("DOMContentLoaded", () => {
    initMobileNav();
    initTabs();
    initFaq();
    initPrivacyGuide();

    if (App.Tracker) App.Tracker.init();
    if (App.Cotizador) App.Cotizador.init();
    if (App.Shop) App.Shop.init();
    if (App.ERPConsole) App.ERPConsole.init();
    if (App.ERP) App.ERP.pullAllFromCloud();
  });
})(window.AltpFix);
