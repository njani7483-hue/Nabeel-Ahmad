export const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
};

export const loadImage = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    img.onload = () => resolve(img);
    img.onerror = (error) => reject(error);
  });
};

export const resizeImage = async (base64Str: string, targetWidth: number, targetHeight?: number): Promise<string> => {
  const img = await loadImage(base64Str);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  
  if (!ctx) throw new Error("Could not get canvas context");

  const aspectRatio = img.width / img.height;
  canvas.width = targetWidth;
  canvas.height = targetHeight || targetWidth / aspectRatio;

  // High quality scaling
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL('image/jpeg', 0.95);
};

export const getResolutionDimensions = (res: string, aspectRatio: number) => {
  switch (res) {
    case '480p': return { width: 854, height: 854 / aspectRatio };
    case '540p': return { width: 960, height: 960 / aspectRatio };
    case '720p': return { width: 1280, height: 1280 / aspectRatio };
    case '1080p': return { width: 1920, height: 1920 / aspectRatio };
    case '4K': return { width: 3840, height: 3840 / aspectRatio };
    default: return { width: 1920, height: 1920 / aspectRatio };
  }
};
