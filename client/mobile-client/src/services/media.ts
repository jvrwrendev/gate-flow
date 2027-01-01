export async function imageUriToDataUrl(uri: string): Promise<string> {
  if (/^data:image\/(jpeg|jpg|png|webp|bmp);base64,/i.test(uri)) return uri;

  let base64 = '';
  let detectedMime = '';
  if (uri.startsWith('data:')) {
    const comma = uri.indexOf(',');
    base64 = comma >= 0 ? uri.slice(comma + 1) : '';
    const header = comma >= 0 ? uri.slice(5, comma) : '';
    detectedMime = header.split(';')[0].toLowerCase();
  } else {
    const response = await fetch(uri);
    if (!response.ok) throw new Error('Unable to read the selected photo.');
    const blob = await response.blob();
    detectedMime = (blob.type || '').toLowerCase();
    const result = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read the selected photo.'));
      reader.readAsDataURL(blob);
    });
    const comma = result.indexOf(',');
    base64 = comma >= 0 ? result.slice(comma + 1) : result;
    if (!detectedMime.startsWith('image/')) {
      const resultHeader = /^data:([^;,]+)/i.exec(result)?.[1];
      if (resultHeader) detectedMime = resultHeader.toLowerCase();
    }
  }

  if (!base64) throw new Error('Unable to read the selected photo.');

  let mime = detectedMime.startsWith('image/') ? detectedMime : '';
  if (!mime) {
    const cleanUri = uri.split('?')[0].toLowerCase();
    if (cleanUri.endsWith('.png')) mime = 'image/png';
    else if (cleanUri.endsWith('.webp')) mime = 'image/webp';
    else if (cleanUri.endsWith('.bmp')) mime = 'image/bmp';
    else mime = 'image/jpeg';
  }
  if (mime === 'image/jpg') mime = 'image/jpeg';

  return `data:${mime};base64,${base64.replace(/\s+/g, '')}`;
}

export async function imageForUpload(uri: string | undefined | null): Promise<string | undefined> {
  if (!uri) return undefined;
  if (/^https?:\/\//i.test(uri)) return undefined;
  return imageUriToDataUrl(uri);
}
