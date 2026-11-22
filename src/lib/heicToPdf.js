import heic2any from 'heic2any';
import { jsPDF } from 'jspdf';

const HEIC_TYPES = ['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'];

export function isHeicFile(file) {
  const name = (file?.name || '').toLowerCase();
  const type = (file?.type || '').toLowerCase();
  return HEIC_TYPES.includes(type) || name.endsWith('.heic') || name.endsWith('.heif');
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function loadImageDimensions(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = reject;
    img.src = dataUrl;
  });
}

/**
 * Converts a HEIC/HEIF image File into a single-page PDF File (JPEG inside a PDF).
 */
export async function heicFileToPdf(file) {
  const jpegBlob = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
  const blob = Array.isArray(jpegBlob) ? jpegBlob[0] : jpegBlob;
  const dataUrl = await blobToDataUrl(blob);
  const { width, height } = await loadImageDimensions(dataUrl);
  const orientation = width > height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ orientation, unit: 'px', format: [width, height], compress: true });
  pdf.addImage(dataUrl, 'JPEG', 0, 0, width, height);
  const pdfBlob = pdf.output('blob');
  const baseName = file.name.replace(/\.(heic|heif)$/i, '');
  return new File([pdfBlob], `${baseName}.pdf`, { type: 'application/pdf' });
}