# AltpFix Online 2026 — Plataforma Web + ERP Sincronizado con Firebase y Excel Macros

Plataforma web oficial de **AltpFix Online** para la **Región Puno** (local físico en Puno centro + servicio courier a Juliaca, Ilave y provincias), sincronizada en tiempo real con **Firebase Realtime Database** y el libro operativo **Excel ERP con Macros VBA** (`AltpFix_Sistema_Operativo_2026.xlsx` + `AltpFix_Firebase_Sync.bas`).

## Base de datos en tiempo real
- **Firebase RTDB:** `https://altpfix-default-rtdb.firebaseio.com`
- **Nodos sincronizados:** `/orders`, `/inventory`, `/sales`, `/purchases`, `/customers`

## Funcionalidades principales
1. **Portal de Seguimiento en Tiempo Real (7 etapas)** con doble verificación (`Código + DNI/Correo`), evidencia fotográfica sin metadatos EXIF, aprobación/rechazo de presupuesto online, pago digital (Yape / Plin / Tarjeta → Caja ERP `/sales`), garantía escrita de 90 días y calificación 1–5 estrellas con cupón automático de 10% (`ALTP10-XXXX`).
2. **Cotizador 2026 y Solicitud Web** cuadrado con el Plan Financiero y Excel ERP (`S/ 160` estándar, `S/ 250` microelectrónica, `S/ 150` mantenimiento B2B, `S/ 40` accesorios, `S/ 30` delivery/courier Puno–Juliaca–Ilave), validación de cupón 10% y honeypot anti-spam.
3. **Mi Cuenta / Historial** para consultar reparaciones por DNI/correo y crear cuenta segura con hash SHA-256.
4. **Consola Operativa ERP (4 pestañas)** protegida por SHA-256 (clave interna: `ALTP2026`) y cierre automático tras 15 minutos de inactividad:
   - Atenciones y Órdenes (con ingreso en mostrador y cobro directo a Caja)
   - Inventario de Repuestos y Accesorios (11 SKUs iniciales valorizados en S/ 5,200.00)
   - Ventas y Caja Diaria (IGV desagregado)
   - Compras a Proveedores (auto-suma stock al SKU) + CRM de clientes

## Despliegue rápido
Sube el contenido de `altpfix-web/` a **GitHub Pages**, **Netlify** o **Vercel** (es 100% estático: HTML + CSS + JS vanilla, sin pasos de compilación).
