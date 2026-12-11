// ============================================================
// Crear un archivo de Excel (.xlsx) dentro del teléfono, sin
// internet y sin programas extra.
//
// Un .xlsx es una carpeta comprimida (zip) con archivos de texto
// (XML) que describen cada hoja. Aquí se arma esa carpeta a mano:
// sin compresión, que Excel, Numbers y Google Sheets aceptan.
//
// Cada hoja: { nombre, filas: [[celda, celda, ...], ...] }
// La primera fila es el encabezado (en negrita y fija al bajar).
// Una celda puede ser:
//   - un número o un texto
//   - { v: valor, estilo }  con estilo: 'pesos', 'decimal', 'porcentaje',
//     'fecha' ('AAAA-MM-DD'), 'mes' ('AAAA-MM'), 'negrita', 'pesosNegrita', 'titulo'
//   - null o '' (celda vacía)
// ============================================================

const codificar = (texto) => new TextEncoder().encode(texto);

// ---------- Zip (sin compresión) ----------

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

/** Código de control que el zip guarda de cada archivo. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function unir(partes) {
  const total = partes.reduce((s, p) => s + p.length, 0);
  const resultado = new Uint8Array(total);
  let posicion = 0;
  for (const p of partes) { resultado.set(p, posicion); posicion += p.length; }
  return resultado;
}

/** Zip con los archivos dados: [{ nombre, contenido (texto) }]. */
export function crearZip(archivos, fecha = new Date()) {
  const hora = ((fecha.getHours() << 11) | (fecha.getMinutes() << 5) | (fecha.getSeconds() >> 1)) & 0xffff;
  const dia = (((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate()) & 0xffff;
  const locales = [];
  const centrales = [];
  let posicion = 0;
  for (const archivo of archivos) {
    const nombre = codificar(archivo.nombre);
    const datos = codificar(archivo.contenido);
    const crc = crc32(datos);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint16(8, 0, true);      // sin compresión
    local.setUint16(10, hora, true);
    local.setUint16(12, dia, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nombre.length, true);
    locales.push(new Uint8Array(local.buffer), nombre, datos);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, hora, true);
    central.setUint16(14, dia, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, datos.length, true);
    central.setUint32(24, datos.length, true);
    central.setUint16(28, nombre.length, true);
    central.setUint32(42, posicion, true);
    centrales.push(new Uint8Array(central.buffer), nombre);
    posicion += 30 + nombre.length + datos.length;
  }
  const tamanoCentral = centrales.reduce((s, p) => s + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, tamanoCentral, true);
  fin.setUint32(16, posicion, true);
  return unir([...locales, ...centrales, new Uint8Array(fin.buffer)]);
}

// ---------- Hojas de cálculo ----------

/** Texto seguro para XML (sin caracteres de control que Excel no acepta). */
function xml(texto) {
  return String(texto)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 0 → A, 25 → Z, 26 → AA */
export function columna(indice) {
  let n = indice + 1;
  let letras = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
}

/** 'AAAA-MM-DD' → número de día de Excel (días desde el 30-12-1899). */
export function fechaExcel(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d || 1) - Date.UTC(1899, 11, 30)) / 86400000);
}

// Número de estilo dentro de styles.xml (ver ESTILOS más abajo)
const ESTILO = { titulo: 1, pesos: 2, decimal: 3, fecha: 4, mes: 5, negrita: 6, pesosNegrita: 7, porcentaje: 8 };

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4">
<numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;\\-&quot;$&quot;#,##0"/>
<numFmt numFmtId="165" formatCode="#,##0.00"/>
<numFmt numFmtId="166" formatCode="dd\\-mm\\-yyyy"/>
<numFmt numFmtId="167" formatCode="mmm\\ yyyy"/>
</numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE7EBF0"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Una celda en XML (o '' si está vacía) y el ancho aproximado de su texto. */
function celdaXml(celda, ref, esEncabezado) {
  const objeto = celda !== null && typeof celda === 'object';
  let valor = objeto ? celda.v : celda;
  let estilo = objeto ? celda.estilo : (esEncabezado ? 'titulo' : null);
  if (valor === null || valor === undefined || valor === '') return { texto: '', ancho: 0 };
  let ancho = String(valor).length;
  if (estilo === 'fecha' || estilo === 'mes') {
    valor = fechaExcel(estilo === 'mes' ? `${valor}-01` : valor);
    ancho = 11;
  }
  if (estilo === 'pesos' || estilo === 'pesosNegrita') ancho = String(Math.round(Math.abs(valor))).length * 1.35 + 2;
  const s = estilo ? ` s="${ESTILO[estilo]}"` : '';
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    return { texto: `<c r="${ref}"${s}><v>${valor}</v></c>`, ancho };
  }
  return { texto: `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(valor)}</t></is></c>`, ancho };
}

function hojaXml(hoja) {
  const anchos = [];
  const filas = hoja.filas.map((fila, i) => {
    const celdas = fila.map((celda, j) => {
      const { texto, ancho } = celdaXml(celda, `${columna(j)}${i + 1}`, i === 0);
      anchos[j] = Math.max(anchos[j] || 0, ancho);
      return texto;
    }).join('');
    return `<row r="${i + 1}">${celdas}</row>`;
  }).join('');
  const columnas = anchos.map((a, j) => {
    const ancho = Math.min(45, Math.max(9, Math.ceil(a) + 2));
    return `<col min="${j + 1}" max="${j + 1}" width="${ancho}" customWidth="1"/>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
${columnas ? `<cols>${columnas}</cols>` : ''}
<sheetData>${filas}</sheetData>
</worksheet>`;
}

/** Nombre válido para una pestaña de Excel (máximo 31 letras, sin : \ / ? * [ ]). */
function nombreHoja(nombre) {
  return String(nombre).replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Hoja';
}

/** Archivo .xlsx (bytes) con las hojas dadas. */
export function crearXlsx(hojas, fecha = new Date()) {
  const lista = hojas.map((h, i) => ({ ...h, nombre: nombreHoja(h.nombre), archivo: `sheet${i + 1}.xml` }));
  const archivos = [
    { nombre: '[Content_Types].xml', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${lista.map((h) => `<Override PartName="/xl/worksheets/${h.archivo}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>` },
    { nombre: '_rels/.rels', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>` },
    { nombre: 'xl/workbook.xml', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${lista.map((h, i) => `<sheet name="${xml(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
</workbook>` },
    { nombre: 'xl/_rels/workbook.xml.rels', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${lista.map((h, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${h.archivo}"/>`).join('\n')}
<Relationship Id="rId${lista.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>` },
    { nombre: 'xl/styles.xml', contenido: ESTILOS },
    ...lista.map((h) => ({ nombre: `xl/worksheets/${h.archivo}`, contenido: hojaXml(h) })),
  ];
  return crearZip(archivos, fecha);
}
