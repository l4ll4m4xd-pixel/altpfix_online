/* ==========================================================================
   AltpFix Online — Configuración Central 2026 (Región Puno: Puno, Juliaca, Ilave)
   Sincronizado 100% con la Monografía, Plan Financiero y Excel ERP con Macros
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  const CONFIG = {
    WHATSAPP_NUMBER: "51917608747",
    DEFAULT_CLOUD_DB_URL: "https://altpfix-default-rtdb.firebaseio.com",
    STORAGE_PREFIX: "altpfix_erp_2026_",
    CLOUD_URL_KEY: "altpfix_firebase_rtdb_url",
    // SHA-256 de la clave interna del taller (ALTP2026)
    STAFF_PASS_SHA256: "1de5f07c3e5115e0ae2174cac8af9a381fcdab65657fd07c53ee0dc4b5513e57",
    INACTIVITY_TIMEOUT_MS: 15 * 60 * 1000,
    IGV_RATE: 0.18
  };

  // Exactamente los 7 estados de la Tabla 13 de la Monografía
  const STAGE_LABELS = [
    "1. Recibido",
    "2. En diagnóstico",
    "3. Presupuesto enviado",
    "4. En reparación",
    "5. Esperando repuesto",
    "6. Listo para recoger",
    "7. Entregado"
  ];

  const TECHNICIANS = [
    "Técnico 1 — Diagnóstico y Pantallas",
    "Técnico 2 — Microsoldadura y Placa"
  ];

  const CITIES = [
    "Puno (Taller Centro)",
    "Puno (Delivery Local)",
    "Juliaca (Courier)",
    "Ilave (Courier)",
    "Otra Provincia Puno (Courier)"
  ];

  const QUOTE_STATUS_LABELS = {
    pending: "Pendiente de diagnóstico",
    sent: "Presupuesto enviado — Esperando tu aprobación",
    approved: "Aprobado por el cliente",
    rejected: "Rechazado / Detenido"
  };

  const PAYMENT_STATUS_LABELS = {
    unpaid: "Pendiente de pago",
    deposit50: "Adelanto 50% confirmado",
    paid: "Pagado completo"
  };

  // Tarifario oficial 2026 cuadrado con el Plan Financiero y Excel ERP (PVP c/IGV)
  const SERVICE_CATALOG = [
    {
      id: "estandar_pantalla",
      line: "Reparación estándar",
      name: "Cambio de pantalla (OLED / AMOLED / LCD)",
      basePrices: { iphone: 220, samsung: 180, xiaomi: 150, otros: 140 },
      refPrice: 160,
      turnaround: "2 a 4 horas (mismo día)",
      warrantyDays: 90,
      summary: "Módulo certificado con sellado perimetral, prueba táctil/brillo y garantía escrita de 90 días."
    },
    {
      id: "estandar_bateria",
      line: "Reparación estándar",
      name: "Cambio de batería certificada",
      basePrices: { iphone: 150, samsung: 130, xiaomi: 110, otros: 100 },
      refPrice: 160,
      turnaround: "60 a 90 minutos",
      warrantyDays: 90,
      summary: "Celda nueva con ciclos en cero, lectura JCID en iPhone y calibración de consumo en banco DC."
    },
    {
      id: "estandar_carga",
      line: "Reparación estándar",
      name: "Puerto de carga / Flex USB-C o Lightning",
      basePrices: { iphone: 140, samsung: 115, xiaomi: 95, otros: 90 },
      refPrice: 160,
      turnaround: "90 minutos",
      warrantyDays: 90,
      summary: "Reemplazo de módulo o microsoldadura de pines y validación de carga rápida con amperímetro."
    },
    {
      id: "micro_placa",
      line: "Microelectrónica avanzada",
      name: "Microsoldadura y reparación de placa base / IC",
      basePrices: { iphone: 280, samsung: 250, xiaomi: 220, otros: 210 },
      refPrice: 250,
      turnaround: "24 a 48 horas",
      warrantyDays: 90,
      summary: "Diagnóstico con cámara térmica 3D, microscopio trinocular y estación Sugon para cortos, señal o encendido."
    },
    {
      id: "micro_humedad",
      line: "Microelectrónica avanzada",
      name: "Recuperación por humedad y baño ultrasónico",
      basePrices: { iphone: 250, samsung: 230, xiaomi: 200, otros: 190 },
      refPrice: 250,
      turnaround: "12 a 24 horas",
      warrantyDays: 90,
      summary: "Desulfatación ultrasónica isopropílica, reconstrucción de pistas y control de consumo."
    },
    {
      id: "b2b_preventivo",
      line: "Mantenimiento preventivo B2B",
      name: "Mantenimiento preventivo integral (equipos / empresas)",
      basePrices: { iphone: 150, samsung: 150, xiaomi: 150, otros: 150 },
      refPrice: 150,
      turnaround: "60 a 90 minutos",
      warrantyDays: 90,
      summary: "Limpieza interna ESD, revisión térmica, optimización de carga y reporte para flotas/hoteles en Puno."
    }
  ];

  // Stock inicial exacto del Plan Financiero 2026 (S/ 5,200.00 en existencias: 8 repuestos/insumos + 6 accesorios)
  const INITIAL_INVENTORY = [
    { sku: "REP-PAN-001", category: "Pantalla", name: "Pantalla OLED / AMOLED Alta Rotación (Samsung Serie A)", brand: "Samsung", stock: 6, minStock: 3, costUnit: 115.0, pvp: 160.0, supplier: "iTouchPeru EIRL (Lima)" },
    { sku: "REP-PAN-002", category: "Pantalla", name: "Pantalla LCD / AMOLED Redmi Note / Xiaomi", brand: "Xiaomi", stock: 5, minStock: 3, costUnit: 95.2, pvp: 160.0, supplier: "iTouchPeru EIRL (Lima)" },
    { sku: "REP-PAN-003", category: "Pantalla", name: "Pantalla Soft OLED JCID iPhone 11–13", brand: "Apple", stock: 3, minStock: 2, costUnit: 150.0, pvp: 250.0, supplier: "iTouchPeru EIRL (Lima)" },
    { sku: "REP-BAT-001", category: "Batería", name: "Batería Certificada Li-Po Multimarca", brand: "Multimarca", stock: 12, minStock: 5, costUnit: 50.0, pvp: 120.0, supplier: "iTouchPeru EIRL (Lima)" },
    { sku: "REP-BAT-002", category: "Batería", name: "Batería 100% sin Flex iPhone 11–14", brand: "Apple", stock: 8, minStock: 4, costUnit: 62.5, pvp: 150.0, supplier: "VentasFree (Av. Argentina)" },
    { sku: "REP-PUE-001", category: "Puerto / Flex", name: "Puertos de Carga USB-C / Lightning y Flexores", brand: "Multimarca", stock: 30, minStock: 10, costUnit: 18.0, pvp: 90.0, supplier: "iTouchPeru EIRL (Lima)" },
    { sku: "REP-CAM-001", category: "Módulo", name: "Cámaras, Parlantes y Sensores de Proximidad", brand: "Multimarca", stock: 12, minStock: 4, costUnit: 38.0, pvp: 110.0, supplier: "iTouchPeru EIRL (Lima)" },
    { sku: "INS-MIC-001", category: "Insumo Lab", name: "Lote Microsoldadura (Flux Amtech, Estaño, Alcohol, UV)", brand: "Universal", stock: 1, minStock: 1, costUnit: 450.0, pvp: 0.0, supplier: "VentasFree (Av. Argentina)" },
    { sku: "ACC-HID-001", category: "Accesorio", name: "Lámina Hidrogel HD / Mate (Corte Láser)", brand: "Universal", stock: 28, minStock: 10, costUnit: 7.5, pvp: 30.0, supplier: "Importador Lima / Juliaca" },
    { sku: "ACC-FUN-001", category: "Accesorio", name: "Funda Antigolpe TPU / MagSafe", brand: "Multimarca", stock: 16, minStock: 6, costUnit: 10.0, pvp: 35.0, supplier: "Importador Lima / Juliaca" },
    { sku: "ACC-CAR-001", category: "Accesorio", name: "Cargador Rápido PD 25W + Cable Trenzado USB-C", brand: "Universal", stock: 12, minStock: 5, costUnit: 19.5, pvp: 45.0, supplier: "Importador Lima / Tacna" },
    { sku: "ACC-CAM-001", category: "Accesorio", name: "Protector Zafiro Individual Lentes de Cámara", brand: "Multimarca", stock: 12, minStock: 5, costUnit: 7.0, pvp: 25.0, supplier: "Importador Lima / Juliaca" },
    { sku: "ACC-AUD-001", category: "Accesorio", name: "Audífonos Bluetooth TWS Pro (Estuche USB-C)", brand: "Universal", stock: 5, minStock: 2, costUnit: 28.0, pvp: 65.0, supplier: "Importador Lima / Tacna" },
    { sku: "ACC-PWB-001", category: "Accesorio", name: "Power Bank 10,000 mAh Aluminio PD 20W", brand: "Universal", stock: 5, minStock: 2, costUnit: 42.0, pvp: 85.0, supplier: "Importador Lima / Tacna" }
  ];

  // Catálogo oficial de Tienda de Accesorios (sincronizado 1-a-1 con /inventory)
  const ACCESSORY_CATALOG = [
    {
      sku: "ACC-HID-001",
      category: "proteccion",
      categoryLabel: "Protección",
      name: "Lámina Hidrogel HD / Mate",
      desc: "Corte láser a medida para cualquier modelo. Autorreparable ante micro-rayones; instalación gratis en taller Puno.",
      price: 30.0,
      badge: "Más vendido",
      warranty: "Instalación garantizada",
      img: "assets/images/13-acc-hidrogel.jpg"
    },
    {
      sku: "ACC-FUN-001",
      category: "proteccion",
      categoryLabel: "Protección",
      name: "Funda Antigolpe TPU / MagSafe",
      desc: "Acabado mate translúcido con esquinas reforzadas, bisel elevado para cámara y anillo magnético compatible.",
      price: 35.0,
      badge: "iPhone / Galaxy",
      warranty: "30 días por defecto",
      img: "assets/images/14-acc-funda.jpg"
    },
    {
      sku: "ACC-CAR-001",
      category: "energia",
      categoryLabel: "Energía",
      name: "Cargador Rápido PD 25W + Cable USB-C",
      desc: "Chip inteligente de protección contra picos de voltaje y cable trenzado de aluminio anodizado (1.2 m).",
      price: 45.0,
      badge: "Carga rápida",
      warranty: "30 días escrita",
      img: "assets/images/15-acc-cargador.jpg"
    },
    {
      sku: "ACC-CAM-001",
      category: "proteccion",
      categoryLabel: "Protección",
      name: "Protector Zafiro Lentes de Cámara",
      desc: "Aros individuales con borde metálico y cristal templado 9H antirreflejo sin afectar el flash nocturno.",
      price: 25.0,
      badge: "Cristal 9H",
      warranty: "Instalación garantizada",
      img: "assets/images/16-acc-lentes.jpg"
    },
    {
      sku: "ACC-AUD-001",
      category: "audio",
      categoryLabel: "Audio",
      name: "Audífonos Bluetooth TWS Pro",
      desc: "Bluetooth 5.3 de baja latencia, micrófono claro para llamadas y hasta 24 h de autonomía con estuche USB-C.",
      price: 65.0,
      badge: "Bluetooth 5.3",
      warranty: "30 días escrita",
      img: "assets/images/17-acc-audifonos.jpg"
    },
    {
      sku: "ACC-PWB-001",
      category: "energia",
      categoryLabel: "Energía",
      name: "Power Bank 10,000 mAh PD 20W",
      desc: "Cuerpo delgado de aluminio grafito con doble puerto USB-C, indicador LED y cable corto trenzado incluido.",
      price: 85.0,
      badge: "Viajes Puno–Juliaca",
      warranty: "60 días escrita",
      img: "assets/images/18-acc-powerbank.jpg"
    }
  ];

  // Logística Inteligente "Ruta Altiplano" (minimiza viajes agrupando entregas en ventanas fijas)
  const ACCESSORY_SHIPPING = {
    taller_puno: {
      label: "Recojo en Taller Puno Centro (Gratis + instalación)",
      cost: 0,
      freeThreshold: 0,
      window: "Lun–Sáb 09:00 a 19:30"
    },
    ruta_puno: {
      label: "Ruta Programada Puno (13:00 / 18:00 · S/ 8 · Gratis ≥ S/ 90)",
      cost: 8,
      freeThreshold: 90,
      window: "2 salidas agrupadas al día (optimiza viajes)"
    },
    consolidado_region: {
      label: "Envío Consolidado Juliaca / Ilave (S/ 12 · Gratis ≥ S/ 140)",
      cost: 12,
      freeThreshold: 140,
      window: "1 despacho consolidado diario 16:30 (Shalom / Olva)"
    },
    junto_reparacion: {
      label: "Viaja con mi reparación en curso (S/ 0 · Cero viajes extra)",
      cost: 0,
      freeThreshold: 0,
      window: "Se entrega dentro de la misma caja de tu smartphone"
    }
  };

  function formatCurrencyPEN(value) {
    return new Intl.NumberFormat("es-PE", {
      style: "currency",
      currency: "PEN",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(Number(value || 0));
  }

  function formatNowPE() {
    const now = new Date();
    const d = new Intl.DateTimeFormat("es-PE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(now);
    const t = new Intl.DateTimeFormat("es-PE", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(now);
    return `${d} ${t}`;
  }

  function computeWarrantyEnd(days) {
    const d = new Date();
    d.setDate(d.getDate() + Number(days || 90));
    return new Intl.DateTimeFormat("es-PE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(d);
  }

  App.Config = CONFIG;
  App.STAGE_LABELS = STAGE_LABELS;
  App.TECHNICIANS = TECHNICIANS;
  App.CITIES = CITIES;
  App.QUOTE_STATUS_LABELS = QUOTE_STATUS_LABELS;
  App.PAYMENT_STATUS_LABELS = PAYMENT_STATUS_LABELS;
  App.SERVICE_CATALOG = SERVICE_CATALOG;
  App.INITIAL_INVENTORY = INITIAL_INVENTORY;
  App.ACCESSORY_CATALOG = ACCESSORY_CATALOG;
  App.ACCESSORY_SHIPPING = ACCESSORY_SHIPPING;
  App.formatCurrencyPEN = formatCurrencyPEN;
  App.formatNowPE = formatNowPE;
  App.computeWarrantyEnd = computeWarrantyEnd;
})(window.AltpFix);
