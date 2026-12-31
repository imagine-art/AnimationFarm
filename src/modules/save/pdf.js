// One picture on each page of a PDF. JPEG files go into a PDF as they are, so no library is needed.

// PDF writes a title as UTF-16 in hexadecimal, so that every alphabet works.
const hex = (text) =>
  `<FEFF${[...Array(text.length).keys()].map((i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;

// pictures: JPEG blobs, all of the same width and height
export async function pdfOf({ pictures, width, height, title }) {
  const parts = [];
  const starts = [];
  let at = 0;
  const add = (part) => {
    const bytes = typeof part === 'string' ? new TextEncoder().encode(part) : part;
    parts.push(bytes);
    at += bytes.length;
  };
  const object = (body, data) => {
    starts.push(at);
    add(`${starts.length} 0 obj\n${body}\n`);
    if (data) {
      add('stream\n');
      add(data);
      add('\nendstream\n');
    }
    add('endobj\n');
  };
  const pageOf = (i) => 4 + i * 3; // each page is three objects: the page, what it draws and the picture
  add('%PDF-1.4\n');
  object('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>');
  object(
    `<< /Type /Pages /Count ${pictures.length} /Kids [${pictures.map((_, i) => `${pageOf(i)} 0 R`).join(' ')}] >>`,
  );
  object(`<< /Title ${hex(title)} /Producer (AnimationFarm) >>`);
  const draws = new TextEncoder().encode(`q ${width} 0 0 ${height} 0 0 cm /P Do Q`);
  for (const [i, picture] of pictures.entries()) {
    const [content, image] = [pageOf(i) + 1, pageOf(i) + 2];
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents ${content} 0 R ` +
        `/Resources << /XObject << /P ${image} 0 R >> >> >>`,
    );
    object(`<< /Length ${draws.length} >>`, draws);
    const data = new Uint8Array(await picture.arrayBuffer());
    object(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB ` +
        `/BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>`,
      data,
    );
  }
  const table = at;
  const count = starts.length + 1;
  const rows = starts.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('');
  add(`xref\n0 ${count}\n0000000000 65535 f \n${rows}`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
