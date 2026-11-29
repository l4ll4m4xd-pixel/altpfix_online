/* ==========================================================================
   AltpFix Online — Módulo de Ciberseguridad 5 Niveles (Monografía 3.8.2 + OWASP)
   - Sanitización anti-XSS / SQLi
   - Hashing SHA-256 (WebCrypto + fallback puro JS)
   - Rate Limiting por ventana deslizante
   - File Upload Whitelisting + limpieza real de metadatos EXIF en <canvas>
   ========================================================================== */

window.AltpFix = window.AltpFix || {};

(function (App) {
  "use strict";

  function sanitizeInput(str) {
    if (!str) return "";
    return String(str)
      .replace(/[<>'"`;(){}]/g, "")
      .replace(/(--|\/\*|\*\/|\b(SELECT|INSERT|UPDATE|DELETE|DROP|UNION|SCRIPT|ALERT|ONERROR|ONLOAD)\b)/gi, "")
      .trim();
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sha256Fallback(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = "";
    const words = [];
    const asciiBitLength = ascii.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};

    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    ascii += "\x80";
    while ((ascii.length % 64) - 56) ascii += "\x00";
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = hash[0];
        const e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash.pop();
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  async function sha256Hex(text) {
    const input = String(text || "");
    if (window.crypto && window.crypto.subtle && typeof TextEncoder !== "undefined") {
      try {
        const bytes = new TextEncoder().encode(input);
        const digest = await window.crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      } catch (err) {}
    }
    return sha256Fallback(unescape(encodeURIComponent(input)));
  }

  function createRateLimiter(maxRequests, windowMs) {
    let timestamps = [];
    return {
      attempt() {
        const now = Date.now();
        timestamps = timestamps.filter((t) => now - t < windowMs);
        if (timestamps.length >= maxRequests) {
          return { allowed: false, count: timestamps.length, max: maxRequests };
        }
        timestamps.push(now);
        return { allowed: true, count: timestamps.length, max: maxRequests };
      }
    };
  }

  function stripExifToDataUrl(file, maxDimOverride) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error("No se seleccionó ningún archivo."));
        return;
      }
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      const allowedExts = /\.(jpg|jpeg|png|webp)$/i;
      if (!allowedTypes.includes(file.type) || !allowedExts.test(file.name)) {
        reject(new Error("Archivo bloqueado por seguridad: solo se permiten imágenes .jpg, .png o .webp."));
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        reject(new Error("La imagen excede el límite de seguridad de 5 MB."));
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = maxDimOverride || 680;
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(objectUrl);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.74);
          resolve({ fileName: sanitizeInput(file.name), width, height, dataUrl });
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Error al limpiar metadatos EXIF de la imagen."));
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("El archivo no es una imagen válida."));
      };
      img.src = objectUrl;
    });
  }

  App.Security = {
    sanitizeInput,
    escapeHtml,
    sha256Hex,
    createRateLimiter,
    stripExifToDataUrl
  };
})(window.AltpFix);
