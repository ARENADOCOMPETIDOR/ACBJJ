/**
 * Image processing utilities for logo uploads and image compression
 */

export async function compressLogoImage(
  file: File,
  maxDimension = 400,
  quality = 0.85
): Promise<string> {
  return processAndResizeUploadedImage(file, maxDimension, maxDimension, quality);
}

export function processAndResizeUploadedImage(
  file: File,
  maxWidth = 480,
  maxHeight = 480,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Validate file type
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/svg+xml', 'image/webp', 'image/gif'];
    const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

    if (!validTypes.includes(file.type) && !isSvg && !file.type.startsWith('image/')) {
      reject(new Error('Formato de imagem inválido. Aceito apenas PNG, SVG, JPG, JPEG e WEBP.'));
      return;
    }

    // SVG: vector format
    if (isSvg) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          // If SVG is reasonable size (< 150KB), resolve directly
          if (reader.result.length < 150000) {
            resolve(reader.result);
          } else {
            // Render SVG to canvas to rasterize and reduce size
            const img = new Image();
            img.onload = () => {
              const canvas = document.createElement('canvas');
              const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
              canvas.width = Math.max(1, Math.round(img.width * ratio));
              canvas.height = Math.max(1, Math.round(img.height * ratio));
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/png'));
              } else {
                resolve(reader.result as string);
              }
            };
            img.onerror = () => resolve(reader.result as string);
            img.src = reader.result;
          }
        } else {
          reject(new Error('Erro ao processar arquivo SVG.'));
        }
      };
      reader.onerror = () => reject(new Error('Falha ao ler o arquivo SVG.'));
      reader.readAsDataURL(file);
      return;
    }

    // Raster images (PNG, JPG, JPEG, WEBP, GIF): Read and compress via Canvas
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        // Calculate aspect ratio scaling if dimensions exceed maxWidth or maxHeight
        if (width > maxWidth || height > maxHeight) {
          if (width / height > maxWidth / maxHeight) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          if (typeof e.target?.result === 'string') {
            resolve(e.target.result);
          } else {
            reject(new Error('Contexto de imagem indisponível.'));
          }
          return;
        }

        // Clear canvas to preserve PNG alpha/transparency
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // Draw image
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // Determine format: PNG or JPEG/WEBP
        const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
        
        let dataUrl = isPng 
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', quality);

        // If PNG string is still large (> 180KB), do a secondary scale down to 320px
        if (dataUrl.length > 200000 && (width > 320 || height > 320)) {
          const scale2 = Math.min(320 / width, 320 / height);
          const c2 = document.createElement('canvas');
          c2.width = Math.max(1, Math.round(width * scale2));
          c2.height = Math.max(1, Math.round(height * scale2));
          const ctx2 = c2.getContext('2d');
          if (ctx2) {
            ctx2.clearRect(0, 0, c2.width, c2.height);
            ctx2.imageSmoothingEnabled = true;
            ctx2.imageSmoothingQuality = 'high';
            ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
            dataUrl = isPng ? c2.toDataURL('image/png') : c2.toDataURL('image/jpeg', quality);
          }
        }

        resolve(dataUrl);
      };

      img.onerror = () => {
        if (typeof e.target?.result === 'string') {
          resolve(e.target.result);
        } else {
          reject(new Error('Falha ao carregar a imagem selecionada.'));
        }
      };

      img.src = e.target?.result as string;
    };

    reader.onerror = () => reject(new Error('Falha na leitura do arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

