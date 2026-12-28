import { loadPdfJs } from '@/components/app/PdfPreview';
/** Print the exact generated PDF, rendering each original page at print resolution. */
export async function printPdfBytes(bytes: Uint8Array, popup: Window) {
  const lib = await loadPdfJs();
  const task = lib.getDocument({ data: bytes.slice() });
  const pdf = await task.promise;
  popup.document.title = 'AIN Document — Print';
  popup.document.body.className = 'pdf-print-body';
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) popup.document.head.appendChild(link.cloneNode(true));
  for (const style of document.querySelectorAll('style')) popup.document.head.appendChild(style.cloneNode(true));
  const imgs: HTMLImageElement[] = [];
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (popup.closed) return;
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser cannot prepare printing.');
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      const img = popup.document.createElement('img');
      img.src = canvas.toDataURL('image/png'); img.className = 'pdf-print-page'; img.alt = `Page ${i}`;
      popup.document.body.appendChild(img); imgs.push(img);
    }
    await Promise.all(imgs.map(img => img.decode()));
    if (!popup.closed) { popup.focus(); popup.addEventListener('afterprint', () => popup.close(), { once: true }); popup.print(); }
  } finally { await task.destroy(); }
}
