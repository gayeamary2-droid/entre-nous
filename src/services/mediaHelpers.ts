export async function compressImageFileToDataUrl(
  file: File,
  maxDim = 640,
  quality = 0.76,
  maxChars = 190000,
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Seules les images (JPG, PNG, WebP) sont acceptées.' };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, error: 'L’image dépasse 10 Mo.' };
  }

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let dim = maxDim;
          let q = quality;
          let result = '';
          for (let attempt = 0; attempt < 4; attempt++) {
            const scale = Math.min(1, dim / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Canvas indisponible'));
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            result = canvas.toDataURL('image/jpeg', q);
            if (result.length <= maxChars) break;
            dim = Math.round(dim * 0.75);
            q = Math.max(0.5, q - 0.1);
          }
          resolve(result);
        };
        img.onerror = () => reject(new Error('Image invalide'));
        img.src = String(reader.result);
      };
      reader.onerror = () => reject(new Error('Lecture impossible'));
      reader.readAsDataURL(file);
    });

    if (dataUrl.length > maxChars) {
      return {
        ok: false,
        error: 'Cette image reste trop lourde après compression. Choisissez une photo plus légère.',
      };
    }
    return { ok: true, dataUrl };
  } catch {
    return { ok: false, error: 'Impossible de préparer cette photo.' };
  }
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Conversion audio/vidéo impossible'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareVideoFileForMessage(
  file: File,
  maxBytes = 520 * 1024,
): Promise<{ ok: true; dataUrl: string; mimeType: string } | { ok: false; error: string }> {
  if (!file.type.startsWith('video/')) {
    return { ok: false, error: 'Veuillez sélectionner un fichier vidéo valide (MP4, WebM).' };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      error:
        'Cette vidéo dépasse 520 Ko pour l’envoi direct en prototype. Choisissez un extrait court (quelques secondes).',
    };
  }
  try {
    const dataUrl = await blobToDataUrl(file);
    if (dataUrl.length > 740000) {
      return {
        ok: false,
        error: 'La vidéo encodée dépasse la limite autorisée (740 Ko).',
      };
    }
    return { ok: true, dataUrl, mimeType: file.type || 'video/mp4' };
  } catch {
    return { ok: false, error: 'Impossible de lire cette vidéo.' };
  }
}

export function requestBrowserLocation(): Promise<
  { ok: true; lat: number; lng: number } | { ok: false; error: string }
> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        ok: false,
        error: 'La géolocalisation n’est pas disponible sur cet appareil.',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Arrondi léger à ~100m pour éviter une coordonnée GPS brute trop invasive tout en restant utile
        resolve({
          ok: true,
          lat: Number(pos.coords.latitude.toFixed(3)),
          lng: Number(pos.coords.longitude.toFixed(3)),
        });
      },
      () => {
        resolve({
          ok: false,
          error:
            'Autorisation de localisation refusée ou indisponible. Vérifiez les permissions de votre navigateur.',
        });
      },
      { enableHighAccuracy: false, timeout: 7000 },
    );
  });
}

export function isSafeMediaUrl(
  url: string | undefined | null,
  allowLocalAssets = false,
): boolean {
  if (!url || typeof url !== 'string') return false;
  if (
    /^data:(image\/(jpeg|jpg|png|webp|gif)|audio\/(webm|ogg|mp4|mpeg|wav)|video\/(mp4|webm|quicktime|ogg))(;[a-zA-Z0-9_=+-]+)*;base64,[A-Za-z0-9+/=]+$/.test(
      url,
    )
  ) {
    return true;
  }
  if (allowLocalAssets && /^\/src\/assets\/images\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(url)) {
    return true;
  }
  return false;
}

