const fs = require('node:fs');
const path = require('node:path');
const PDFDocument = require('pdfkit');
const { formatMoney, roundCurrency, roundQty } = require('./storage');

function formatDateEs(isoDate) {
  const d = new Date(isoDate);
  return d.toLocaleString('es-ES', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function paymentLabel(method) {
  const map = {
    efectivo: 'Efectivo',
    tarjeta: 'Tarjeta',
    transferencia: 'Transferencia',
    bizum: 'Bizum / Transferencia',
    otro: 'Otro'
  };
  return map[method] || method || 'Efectivo';
}

function estimateThermalHeight(sale, config) {
  let height = 135;
  if (config.subtitle) height += 14;
  if (config.taxId) height += 12;
  if (config.address) height += 14;
  if (config.phone) height += 12;

  for (const item of sale.items) {
    const nameLines = Math.max(1, Math.ceil((item.producto || '').length / 26));
    height += 16 + (nameLines - 1) * 11;
    if (item.descripcion) {
      height += 10;
    }
  }

  height += 95;
  if (sale.efectivoRecibido !== null && sale.efectivoRecibido !== undefined) {
    height += 26;
  }
  if (sale.notas) {
    height += 24 + Math.ceil(sale.notas.length / 32) * 11;
  }
  if (config.ticketFooter) {
    height += 32;
  }
  return Math.max(280, height);
}

function drawThermalTicket(doc, sale, config) {
  const pageWidth = 226.77;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // Cabecera comercio
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#111827');
  doc.text(config.businessName || 'La Guajira', margin, y, { width: contentWidth, align: 'center' });
  y = doc.y + 2;

  doc.font('Helvetica').fontSize(8).fillColor('#374151');
  if (config.subtitle) {
    doc.text(config.subtitle, margin, y, { width: contentWidth, align: 'center' });
    y = doc.y + 1;
  }
  if (config.taxId) {
    doc.text(`NIF/CIF: ${config.taxId}`, margin, y, { width: contentWidth, align: 'center' });
    y = doc.y + 1;
  }
  if (config.address) {
    doc.text(config.address, margin, y, { width: contentWidth, align: 'center' });
    y = doc.y + 1;
  }
  if (config.phone) {
    doc.text(`Tel: ${config.phone}`, margin, y, { width: contentWidth, align: 'center' });
    y = doc.y + 1;
  }

  y += 6;
  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 7;

  // Metadatos del ticket
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111827');
  doc.text(`TICKET N.º: ${sale.numeroTicket}`, margin, y, { width: contentWidth });
  y = doc.y + 2;

  doc.font('Helvetica').fontSize(8).fillColor('#374151');
  doc.text(`Fecha: ${formatDateEs(sale.fecha)}`, margin, y, { width: contentWidth });
  y = doc.y + 1;
  doc.text(`Pago: ${paymentLabel(sale.metodoPago)}`, margin, y, { width: contentWidth });
  y = doc.y + 6;

  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 6;

  // Encabezado columnas
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#111827');
  doc.text('CANT', margin, y, { width: 26 });
  doc.text('ARTÍCULO', margin + 28, y, { width: contentWidth - 78 });
  doc.text('IMPORTE', margin + contentWidth - 50, y, { width: 50, align: 'right' });
  y = doc.y + 4;

  drawSolidLine(doc, margin, y, pageWidth - margin, '#D1D5DB', 0.5);
  y += 5;

  // Líneas de artículos
  for (const item of sale.items) {
    const startY = y;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#111827');
    doc.text(`${item.cantidad}`, margin, startY, { width: 24 });

    doc.font('Helvetica').fontSize(8).fillColor('#111827');
    doc.text(item.producto, margin + 28, startY, { width: contentWidth - 80 });
    const afterNameY = doc.y;

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#111827');
    doc.text(formatMoney(item.subtotal, config), margin + contentWidth - 52, startY, {
      width: 52,
      align: 'right'
    });

    y = Math.max(afterNameY, doc.y);

    doc.font('Helvetica').fontSize(7).fillColor('#6B7280');
    doc.text(`${item.cantidad} x ${formatMoney(item.precio, config)}`, margin + 28, y, {
      width: contentWidth - 80
    });
    y = doc.y + 4;
  }

  y += 2;
  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 8;

  // Total
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827');
  doc.text('TOTAL', margin, y, { width: 80 });
  doc.text(formatMoney(sale.total, config), margin + 80, y, {
    width: contentWidth - 80,
    align: 'right'
  });
  y = doc.y + 5;

  if (sale.metodoPago === 'efectivo' && sale.efectivoRecibido !== null && sale.efectivoRecibido !== undefined) {
    doc.font('Helvetica').fontSize(8).fillColor('#374151');
    doc.text('Entregado:', margin, y, { width: 90 });
    doc.text(formatMoney(sale.efectivoRecibido, config), margin + 90, y, {
      width: contentWidth - 90,
      align: 'right'
    });
    y = doc.y + 2;

    doc.text('Cambio:', margin, y, { width: 90 });
    doc.text(formatMoney(sale.cambio || 0, config), margin + 90, y, {
      width: contentWidth - 90,
      align: 'right'
    });
    y = doc.y + 5;
  }

  if (sale.notas) {
    y += 2;
    drawDashedLine(doc, margin, y, pageWidth - margin);
    y += 6;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#374151');
    doc.text('Notas:', margin, y);
    y = doc.y + 1;
    doc.font('Helvetica').fontSize(7.5).fillColor('#4B5563');
    doc.text(sale.notas, margin, y, { width: contentWidth });
    y = doc.y + 4;
  }

  if (config.ticketFooter) {
    y += 6;
    drawDashedLine(doc, margin, y, pageWidth - margin);
    y += 8;
    doc.font('Helvetica').fontSize(8).fillColor('#374151');
    doc.text(config.ticketFooter, margin, y, { width: contentWidth, align: 'center' });
  }
}

function drawA4Ticket(doc, sale, config) {
  const margin = 48;
  const pageWidth = doc.page.width;
  const contentWidth = pageWidth - margin * 2;
  let y = 48;

  // Cabecera
  doc.rect(margin, y, contentWidth, 74).fill('#F8FAFC');
  doc.font('Helvetica-Bold').fontSize(20).fillColor('#0F172A');
  doc.text(config.businessName || 'La Guajira', margin + 16, y + 14, { width: contentWidth * 0.58 });

  let leftY = doc.y + 2;
  doc.font('Helvetica').fontSize(9.5).fillColor('#475569');
  if (config.subtitle) {
    doc.text(config.subtitle, margin + 16, leftY, { width: contentWidth * 0.58 });
    leftY = doc.y + 2;
  }
  const details = [
    config.taxId ? `NIF/CIF: ${config.taxId}` : '',
    config.address || '',
    config.phone ? `Tel: ${config.phone}` : ''
  ].filter(Boolean).join('  •  ');
  if (details) {
    doc.fontSize(8.5).text(details, margin + 16, leftY, { width: contentWidth * 0.62 });
  }

  // Caja derecha con número de ticket
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A');
  doc.text('TICKET DE VENTA', margin + contentWidth - 190, y + 14, { width: 174, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#0F766E');
  doc.text(`N.º ${sale.numeroTicket}`, margin + contentWidth - 190, y + 30, { width: 174, align: 'right' });
  doc.font('Helvetica').fontSize(8.5).fillColor('#475569');
  doc.text(formatDateEs(sale.fecha), margin + contentWidth - 190, y + 48, { width: 174, align: 'right' });

  y += 92;

  // Datos pago
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1E293B');
  doc.text(`Método de pago: `, margin, y, { continued: true });
  doc.font('Helvetica').text(paymentLabel(sale.metodoPago));
  y = doc.y + 14;

  // Tabla encabezado
  const colCant = margin;
  const colDesc = margin + 52;
  const colPrice = margin + contentWidth - 150;
  const colTotal = margin + contentWidth - 75;

  doc.rect(margin, y, contentWidth, 24).fill('#0F172A');
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF');
  doc.text('CANT.', colCant + 8, y + 7, { width: 40 });
  doc.text('PRODUCTO / DESCRIPCIÓN', colDesc, y + 7, { width: colPrice - colDesc - 8 });
  doc.text('PRECIO', colPrice, y + 7, { width: 70, align: 'right' });
  doc.text('IMPORTE', colTotal, y + 7, { width: 67, align: 'right' });
  y += 28;

  // Filas
  sale.items.forEach((item, index) => {
    const rowStart = y;
    const descWidth = colPrice - colDesc - 12;

    doc.font('Helvetica-Bold').fontSize(9.5);
    const nameH = doc.heightOfString(item.producto, { width: descWidth });
    let descH = 0;
    if (item.descripcion) {
      doc.font('Helvetica').fontSize(8);
      descH = doc.heightOfString(item.descripcion, { width: descWidth }) + 2;
    }
    const rowHeight = Math.max(24, nameH + descH + 10);

    if (rowStart + rowHeight > doc.page.height - 130) {
      doc.addPage();
      y = 48;
    }

    if (index % 2 === 1) {
      doc.rect(margin, y - 2, contentWidth, rowHeight).fill('#F8FAFC');
    }

    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A');
    doc.text(String(item.cantidad), colCant + 8, y + 4, { width: 40 });
    doc.text(item.producto, colDesc, y + 4, { width: descWidth });
    if (item.descripcion) {
      doc.font('Helvetica').fontSize(8).fillColor('#64748B');
      doc.text(item.descripcion, colDesc, y + 4 + nameH + 2, { width: descWidth });
    }

    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text(formatMoney(item.precio, config), colPrice, y + 4, { width: 70, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A');
    doc.text(formatMoney(item.subtotal, config), colTotal, y + 4, { width: 67, align: 'right' });

    y += rowHeight;
    drawSolidLine(doc, margin, y - 2, margin + contentWidth, '#E2E8F0', 0.5);
  });

  y += 16;

  // Resumen totales
  const summaryWidth = 220;
  const summaryX = margin + contentWidth - summaryWidth;
  doc.rect(summaryX, y, summaryWidth, sale.metodoPago === 'efectivo' && sale.efectivoRecibido != null ? 74 : 40)
    .fill('#F1F5F9');

  doc.font('Helvetica-Bold').fontSize(12).fillColor('#0F172A');
  doc.text('TOTAL:', summaryX + 14, y + 12, { width: 80 });
  doc.fontSize(13).fillColor('#0F766E');
  doc.text(formatMoney(sale.total, config), summaryX + 90, y + 11, { width: summaryWidth - 104, align: 'right' });

  if (sale.metodoPago === 'efectivo' && sale.efectivoRecibido != null) {
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text('Entregado:', summaryX + 14, y + 36, { width: 90 });
    doc.text(formatMoney(sale.efectivoRecibido, config), summaryX + 90, y + 36, { width: summaryWidth - 104, align: 'right' });
    doc.text('Cambio:', summaryX + 14, y + 52, { width: 90 });
    doc.text(formatMoney(sale.cambio || 0, config), summaryX + 90, y + 52, { width: summaryWidth - 104, align: 'right' });
    y += 86;
  } else {
    y += 54;
  }

  if (sale.notas) {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1E293B');
    doc.text('Observaciones:', margin, y);
    y = doc.y + 3;
    doc.font('Helvetica').fontSize(9).fillColor('#475569');
    doc.text(sale.notas, margin, y, { width: contentWidth });
    y = doc.y + 14;
  }

  if (config.ticketFooter) {
    doc.font('Helvetica').fontSize(10).fillColor('#475569');
    doc.text(config.ticketFooter, margin, doc.page.height - 64, {
      width: contentWidth,
      align: 'center'
    });
  }
}

function drawDashedLine(doc, x1, y, x2) {
  doc.save()
    .strokeColor('#9CA3AF')
    .lineWidth(0.75)
    .dash(3, { space: 2 })
    .moveTo(x1, y)
    .lineTo(x2, y)
    .stroke()
    .restore();
}

function drawSolidLine(doc, x1, y, x2, color = '#E5E7EB', width = 0.75) {
  doc.save()
    .strokeColor(color)
    .lineWidth(width)
    .moveTo(x1, y)
    .lineTo(x2, y)
    .stroke()
    .restore();
}

function generateSalePdf(sale, config, outputPath) {
  return new Promise((resolve, reject) => {
    const isA4 = config.ticketFormat === 'a4';
    const docOptions = isA4
      ? { size: 'A4', margin: 48 }
      : { size: [226.77, estimateThermalHeight(sale, config)], margin: 12 };

    const doc = new PDFDocument({
      ...docOptions,
      info: {
        Title: `Ticket ${sale.numeroTicket} - ${config.businessName || 'La Guajira'}`,
        Author: config.businessName || 'La Guajira TPV'
      }
    });

    const stream = fs.createWriteStream(outputPath);
    stream.on('finish', () => resolve(outputPath));
    stream.on('error', reject);
    doc.on('error', reject);

    doc.pipe(stream);

    if (isA4) {
      drawA4Ticket(doc, sale, config);
    } else {
      drawThermalTicket(doc, sale, config);
    }

    doc.end();
  });
}

function formatDenomination(denom) {
  return String(denom).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatDurationHuman(seconds) {
  const totalSec = Math.max(0, Math.floor(Number(seconds || 0)));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function closeStatusLabel(estado) {
  const map = {
    pending: 'Pendiente de aprobación',
    approved: 'Cierre aprobado',
    rejected: 'Cierre rechazado',
    cancelled: 'Cancelada'
  };
  return map[estado] || estado || '';
}

function buildArticleSummaryForPdf(cuadre, products = []) {
  const prodById = new Map();
  const prodByName = new Map();
  for (const p of Array.isArray(products) ? products : []) {
    if (p?.id) prodById.set(String(p.id), p);
    if (p?.producto) prodByName.set(String(p.producto).trim().toLowerCase(), p);
  }

  if (Array.isArray(cuadre?.resumenArticulos) && cuadre.resumenArticulos.length > 0) {
    return cuadre.resumenArticulos.map((item) => {
      const lower = String(item.producto || '').trim().toLowerCase();
      const prod = (item.id && prodById.get(String(item.id))) || prodByName.get(lower) || null;
      const precio = roundCurrency(item.precio ?? prod?.precio ?? 0);
      const precioCosto = roundCurrency(
        Number(item.precioCosto || 0) > 0
          ? item.precioCosto
          : prod?.precioCosto ?? item.precioCosto ?? 0
      );
      const ventasUnidades = roundQty(item.ventasUnidades || 0);
      return {
        ...item,
        precio,
        precioCosto,
        inicioUnidades: roundQty(item.inicioUnidades || 0),
        ventasUnidades,
        quedan: roundQty(item.quedan || 0),
        utilidad: roundCurrency((precio - precioCosto) * ventasUnidades),
        total: roundCurrency(item.total || 0)
      };
    });
  }

  const soldByName = new Map();
  for (const s of Array.isArray(cuadre?.productosVendidos) ? cuadre.productosVendidos : []) {
    const name = String(s.producto || 'Artículo').trim();
    soldByName.set(name.toLowerCase(), {
      id: s.id || null,
      producto: name,
      precio: roundCurrency(s.precio || 0),
      ventasUnidades: roundQty(s.cantidad || 0),
      total: roundCurrency(s.total || 0)
    });
  }

  const deliveredSource =
    Array.isArray(cuadre?.articulosEntregados) && cuadre.articulosEntregados.length > 0
      ? cuadre.articulosEntregados
      : (Array.isArray(products) ? products : [])
          .filter((p) => Number(p.stock || 0) > 0)
          .map((p) => ({
            id: p.id,
            producto: p.producto,
            precio: roundCurrency(p.precio || 0),
            precioCosto: roundCurrency(p.precioCosto || 0),
            cantidadRecibida: null,
            cantidadEntregada: roundQty(p.stock || 0)
          }));

  const rowsByKey = new Map();
  for (const item of deliveredSource) {
    const name = String(item.producto || 'Artículo').trim();
    const lower = name.toLowerCase();
    const prod = (item.id && prodById.get(String(item.id))) || prodByName.get(lower) || null;
    const sold = soldByName.get(lower) || null;
    const ventasUnidades = sold ? sold.ventasUnidades : 0;
    const total = sold ? sold.total : 0;
    const quedan = roundQty(item.cantidadEntregada ?? prod?.stock ?? 0);
    const inicioUnidades =
      item.cantidadRecibida !== null && item.cantidadRecibida !== undefined
        ? roundQty(item.cantidadRecibida)
        : roundQty(quedan + ventasUnidades);
    const precio = roundCurrency(
      item.precio || prod?.precio || (ventasUnidades > 0 ? total / ventasUnidades : 0)
    );
    const precioCosto = roundCurrency(
      Number(item.precioCosto || 0) > 0
        ? item.precioCosto
        : prod?.precioCosto ?? item.precioCosto ?? 0
    );
    rowsByKey.set(lower, {
      id: item.id || prod?.id || null,
      producto: name,
      precio,
      precioCosto,
      inicioUnidades,
      ventasUnidades,
      quedan,
      utilidad: roundCurrency((precio - precioCosto) * ventasUnidades),
      total
    });
  }

  for (const [lower, sold] of soldByName.entries()) {
    if (rowsByKey.has(lower)) continue;
    const prod = (sold.id && prodById.get(String(sold.id))) || prodByName.get(lower) || null;
    const quedan = roundQty(prod?.stock ?? 0);
    const precio = roundCurrency(
      prod?.precio || sold.precio || (sold.ventasUnidades > 0 ? sold.total / sold.ventasUnidades : 0)
    );
    const precioCosto = roundCurrency(prod?.precioCosto ?? 0);
    rowsByKey.set(lower, {
      id: sold.id || prod?.id || null,
      producto: sold.producto,
      precio,
      precioCosto,
      inicioUnidades: roundQty(quedan + sold.ventasUnidades),
      ventasUnidades: sold.ventasUnidades,
      quedan,
      utilidad: roundCurrency((precio - precioCosto) * sold.ventasUnidades),
      total: sold.total
    });
  }

  return Array.from(rowsByKey.values()).sort(
    (a, b) =>
      b.total - a.total ||
      b.ventasUnidades - a.ventasUnidades ||
      a.producto.localeCompare(b.producto, 'es')
  );
}

function drawShiftClosePdf(doc, closeReq, config, products = []) {
  const margin = 36;
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 44;
  let y = 36;

  const cuadre = closeReq?.cuadreCaja || {};
  const breakdown = closeReq?.desgloseBilletes || cuadre.desgloseBilletes || null;
  const bills = Array.isArray(breakdown?.billetes) ? breakdown.billetes : [];
  const methods = cuadre.porMetodoPago || {
    efectivo: { count: 0, total: 0 },
    tarjeta: { count: 0, total: 0 },
    transferencia: { count: 0, total: 0 },
    otro: { count: 0, total: 0 }
  };
  const articleRows = buildArticleSummaryForPdf(cuadre, products);
  const diff = Number(closeReq?.diferencia ?? cuadre.diferencia ?? 0);
  const exactMatch = diff === 0;
  const sym = config?.currencySymbol || 'CUP';

  const ensureSpace = (neededHeight) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = 36;
      return true;
    }
    return false;
  };

  const drawSectionTitle = (title, rightText = '') => {
    ensureSpace(32);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A');
    doc.text(title, margin, y, { width: contentWidth * 0.68 });
    if (rightText) {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F766E');
      doc.text(rightText, margin + contentWidth * 0.68, y + 1, {
        width: contentWidth * 0.32,
        align: 'right'
      });
    }
    y += 14;
    drawSolidLine(doc, margin, y, margin + contentWidth, '#CBD5E1', 0.75);
    y += 7;
  };

  // Cabecera superior
  doc.roundedRect(margin, y, contentWidth, 68, 6).fill('#0F172A');
  doc.font('Helvetica-Bold').fontSize(17).fillColor('#FFFFFF');
  doc.text(config?.businessName || 'La Guajira', margin + 14, y + 12, { width: contentWidth * 0.56 });

  let leftY = doc.y + 1;
  doc.font('Helvetica').fontSize(8.5).fillColor('#CBD5E1');
  if (config?.subtitle) {
    doc.text(config.subtitle, margin + 14, leftY, { width: contentWidth * 0.56 });
    leftY = doc.y + 1;
  }
  const bizDetails = [
    config?.taxId ? `NIF/CIF: ${config.taxId}` : '',
    config?.address || '',
    config?.phone ? `Tel: ${config.phone}` : ''
  ].filter(Boolean).join('  •  ');
  if (bizDetails) {
    doc.fontSize(7.5).text(bizDetails, margin + 14, leftY, { width: contentWidth * 0.58 });
  }

  doc.font('Helvetica-Bold').fontSize(12).fillColor('#A7F3D0');
  doc.text('CIERRE DE CAJA', margin + contentWidth - 200, y + 12, { width: 186, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
  doc.text(closeStatusLabel(closeReq.estado), margin + contentWidth - 200, y + 29, {
    width: 186,
    align: 'right'
  });
  doc.font('Helvetica').fontSize(8).fillColor('#CBD5E1');
  doc.text(
    `Emitido: ${formatDateEs(closeReq.revisadoEn || closeReq.creadoEn || new Date().toISOString())}`,
    margin + contentWidth - 200,
    y + 44,
    { width: 186, align: 'right' }
  );

  y += 80;

  // 1. Información del turno
  drawSectionTitle('1. INFORMACIÓN DEL TURNO');
  const infoBoxH = closeReq.revisadoPor ? 50 : 36;
  doc.roundedRect(margin, y, contentWidth, infoBoxH, 4).fill('#F8FAFC');
  const colW4 = contentWidth / 4;

  const drawInfoCell = (colIdx, rowOffset, label, value) => {
    const cx = margin + colIdx * colW4 + 8;
    const cy = y + 6 + rowOffset;
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(label, cx, cy, { width: colW4 - 12 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(value, cx, cy + 10, {
      width: colW4 - 12
    });
  };

  drawInfoCell(0, 0, 'Cajera / Usuario', `${cuadre.cajera || closeReq.nombreCompleto} (@${cuadre.usuario || closeReq.usuario})`);
  drawInfoCell(1, 0, 'Inicio de turno', cuadre.fechaInicio ? formatDateEs(cuadre.fechaInicio) : '—');
  drawInfoCell(2, 0, 'Solicitud de cierre', formatDateEs(cuadre.fechaSolicitud || closeReq.creadoEn));
  drawInfoCell(3, 0, 'Duración del turno', formatDurationHuman(cuadre.duracionSegundos));

  if (closeReq.revisadoPor) {
    doc.font('Helvetica').fontSize(7.5).fillColor('#475569');
    doc.text(
      `Revisado por: ${closeReq.revisadoPor}${closeReq.revisadoEn ? ` · ${formatDateEs(closeReq.revisadoEn)}` : ''}`,
      margin + 8,
      y + 34,
      { width: contentWidth - 16 }
    );
  }
  y += infoBoxH + 14;

  // 2. Resumen del cuadre de caja
  drawSectionTitle('2. RESUMEN DEL CUADRE DE CAJA');
  const kpiGap = 8;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 44;
  const kpis = [
    {
      label: 'Fondo inicial',
      value: formatMoney(cuadre.fondoInicial || 0, config),
      bg: '#F8FAFC',
      valColor: '#0F172A'
    },
    {
      label: `Total ventas (${cuadre.ventasCount ?? 0} tickets)`,
      value: formatMoney(closeReq.totalEsperado ?? cuadre.totalEsperado ?? 0, config),
      bg: '#F5F3FF',
      valColor: '#6D28D9'
    },
    {
      label: `Dinero contado (${breakdown?.totalBilletes || 0} billetes)`,
      value: formatMoney(closeReq.dineroContado ?? 0, config),
      bg: '#F8FAFC',
      valColor: '#0F172A'
    },
    {
      label: 'Estado del cuadre',
      value: exactMatch ? 'Cuadre exacto' : `Dif: ${diff > 0 ? `+${diff}` : diff} ${sym}`,
      bg: exactMatch ? '#ECFDF5' : '#FFF1F2',
      valColor: exactMatch ? '#047857' : '#BE123C'
    }
  ];

  kpis.forEach((k, idx) => {
    const kx = margin + idx * (kpiW + kpiGap);
    doc.roundedRect(kx, y, kpiW, kpiH, 4).fill(k.bg);
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(k.label, kx + 8, y + 8, { width: kpiW - 16 });
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor(k.valColor).text(k.value, kx + 8, y + 22, {
      width: kpiW - 16
    });
  });
  y += kpiH + 14;

  // 3. Ventas por método de pago
  drawSectionTitle('3. VENTAS POR MÉTODO DE PAGO');
  const payList = [
    { key: 'efectivo', label: 'Efectivo' },
    { key: 'tarjeta', label: 'Tarjeta' },
    { key: 'transferencia', label: 'Transferencia' },
    { key: 'otro', label: 'Otro' }
  ];
  const payH = 40;
  payList.forEach((m, idx) => {
    const info = methods[m.key] || { count: 0, total: 0 };
    const px = margin + idx * (kpiW + kpiGap);
    doc.roundedRect(px, y, kpiW, payH, 4).fill('#F8FAFC');
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(m.label, px + 8, y + 6, { width: kpiW - 16 });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text(
      formatMoney(info.total || 0, config),
      px + 8,
      y + 17,
      { width: kpiW - 16 }
    );
    doc.font('Helvetica').fontSize(7).fillColor('#94A3B8').text(
      `${info.count || 0} ${info.count === 1 ? 'venta' : 'ventas'}`,
      px + 8,
      y + 29,
      { width: kpiW - 16 }
    );
  });
  y += payH + 10;
  if (Number(cuadre.reconteosCount || 0) > 0) {
    doc.font('Helvetica').fontSize(8).fillColor('#475569').text(
      `Reconteos de inventario realizados en el turno: ${cuadre.reconteosCount}` +
        (Number(cuadre.totalVentasReconteo || 0) > 0
          ? `  ·  Ventas por diferencia de reconteo: ${formatMoney(cuadre.totalVentasReconteo, config)}`
          : ''),
      margin,
      y,
      { width: contentWidth }
    );
    y = doc.y + 8;
  } else {
    y += 4;
  }

  // 4. Desglose de billetes en caja
  drawSectionTitle(
    '4. DESGLOSE DE BILLETES EN CAJA',
    `${breakdown?.totalBilletes || 0} billetes · ${formatMoney(breakdown?.total ?? closeReq.dineroContado ?? 0, config)}`
  );

  if (bills.length === 0) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text(`Sin billetes registrados (0.00 ${sym}).`, margin, y);
    y = doc.y + 12;
  } else {
    const drawBillHeader = () => {
      doc.rect(margin, y, contentWidth, 18).fill('#0F172A');
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF');
      doc.text('DENOMINACIÓN', margin + 8, y + 5, { width: 200 });
      doc.text('CANTIDAD', margin + 210, y + 5, { width: 120, align: 'right' });
      doc.text('SUBTOTAL', margin + 340, y + 5, { width: contentWidth - 348, align: 'right' });
      y += 20;
    };
    drawBillHeader();

    bills.forEach((b, idx) => {
      if (ensureSpace(20)) {
        drawBillHeader();
      }
      if (idx % 2 === 1) {
        doc.rect(margin, y - 2, contentWidth, 17).fill('#F8FAFC');
      }
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A');
      doc.text(`${formatDenomination(b.denominacion)} ${sym}`, margin + 8, y + 2, { width: 200 });
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
      doc.text(`× ${b.cantidad}`, margin + 210, y + 2, { width: 120, align: 'right' });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#6D28D9');
      doc.text(formatMoney(b.subtotal, config), margin + 340, y + 2, {
        width: contentWidth - 348,
        align: 'right'
      });
      y += 17;
      drawSolidLine(doc, margin, y - 2, margin + contentWidth, '#E2E8F0', 0.4);
    });

    ensureSpace(24);
    doc.rect(margin, y - 1, contentWidth, 20).fill('#ECFDF5');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A');
    doc.text('Total en caja', margin + 8, y + 4, { width: 200 });
    doc.text(`${breakdown?.totalBilletes || 0} billetes`, margin + 210, y + 4, {
      width: 120,
      align: 'right'
    });
    doc.fillColor('#047857').text(
      formatMoney(breakdown?.total ?? closeReq.dineroContado ?? 0, config),
      margin + 340,
      y + 4,
      { width: contentWidth - 348, align: 'right' }
    );
    y += 28;
  }

  // 5. Resumen de artículos
  const totalsArt = articleRows.reduce(
    (acc, item) => ({
      inicio: roundQty(acc.inicio + Number(item.inicioUnidades || 0)),
      ventas: roundQty(acc.ventas + Number(item.ventasUnidades || 0)),
      quedan: roundQty(acc.quedan + Number(item.quedan || 0)),
      utilidad: roundCurrency(acc.utilidad + Number(item.utilidad || 0)),
      total: roundCurrency(acc.total + Number(item.total || 0))
    }),
    { inicio: 0, ventas: 0, quedan: 0, utilidad: 0, total: 0 }
  );

  drawSectionTitle(
    `5. RESUMEN DE ARTÍCULOS (${articleRows.length})`,
    `Utilidad total: ${formatMoney(totalsArt.utilidad, config)}`
  );

  if (articleRows.length === 0) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text('No hay artículos registrados en este turno.', margin, y);
    y = doc.y + 12;
  } else {
    const col = {
      art: { x: margin + 6, w: 132 },
      precio: { x: margin + 140, w: 72 },
      inicio: { x: margin + 214, w: 50 },
      ventas: { x: margin + 266, w: 50 },
      quedan: { x: margin + 318, w: 45 },
      util: { x: margin + 365, w: 76 },
      total: { x: margin + 443, w: contentWidth - 449 }
    };

    const drawArticlesHeader = () => {
      doc.rect(margin, y, contentWidth, 20).fill('#0F172A');
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#FFFFFF');
      doc.text('ARTÍCULO', col.art.x, y + 6, { width: col.art.w });
      doc.text('PRECIO', col.precio.x, y + 6, { width: col.precio.w, align: 'right' });
      doc.text('INICIO (UD.)', col.inicio.x, y + 6, { width: col.inicio.w, align: 'right' });
      doc.text('VENTAS (UD.)', col.ventas.x, y + 6, { width: col.ventas.w, align: 'right' });
      doc.text('QUEDAN', col.quedan.x, y + 6, { width: col.quedan.w, align: 'right' });
      doc.text('UTILIDAD', col.util.x, y + 6, { width: col.util.w, align: 'right' });
      doc.text('TOTAL', col.total.x, y + 6, { width: col.total.w, align: 'right' });
      y += 22;
    };

    ensureSpace(46);
    drawArticlesHeader();

    articleRows.forEach((item, idx) => {
      doc.font('Helvetica-Bold').fontSize(8);
      const nameH = doc.heightOfString(item.producto || 'Artículo', { width: col.art.w });
      const rowH = Math.max(22, nameH + 10);

      if (ensureSpace(rowH + 6)) {
        drawArticlesHeader();
      }

      if (idx % 2 === 1) {
        doc.rect(margin, y - 2, contentWidth, rowH).fill('#F8FAFC');
      }

      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A');
      doc.text(item.producto || 'Artículo', col.art.x, y + 3, { width: col.art.w });

      doc.font('Helvetica').fontSize(7.8).fillColor('#334155');
      doc.text(formatMoney(item.precio || 0, config), col.precio.x, y + 1, {
        width: col.precio.w,
        align: 'right'
      });
      doc.font('Helvetica').fontSize(6.5).fillColor('#64748B');
      doc.text(`C: ${formatMoney(item.precioCosto || 0, config)}`, col.precio.x, y + 10, {
        width: col.precio.w,
        align: 'right'
      });

      doc.font('Helvetica').fontSize(8).fillColor('#334155');
      doc.text(String(item.inicioUnidades), col.inicio.x, y + 4, {
        width: col.inicio.w,
        align: 'right'
      });

      doc.font('Helvetica-Bold').fontSize(8).fillColor('#6D28D9');
      doc.text(String(item.ventasUnidades), col.ventas.x, y + 4, {
        width: col.ventas.w,
        align: 'right'
      });

      doc.font('Helvetica-Bold').fontSize(8).fillColor(Number(item.quedan) > 0 ? '#047857' : '#64748B');
      doc.text(String(item.quedan), col.quedan.x, y + 4, {
        width: col.quedan.w,
        align: 'right'
      });

      doc.font('Helvetica-Bold').fontSize(8).fillColor(
        Number(item.utilidad) > 0 ? '#047857' : Number(item.utilidad) < 0 ? '#BE123C' : '#64748B'
      );
      doc.text(formatMoney(item.utilidad || 0, config), col.util.x, y + 4, {
        width: col.util.w,
        align: 'right'
      });

      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A');
      doc.text(formatMoney(item.total || 0, config), col.total.x, y + 4, {
        width: col.total.w,
        align: 'right'
      });

      y += rowH;
      drawSolidLine(doc, margin, y - 2, margin + contentWidth, '#E2E8F0', 0.4);
    });

    ensureSpace(26);
    doc.rect(margin, y - 1, contentWidth, 22).fill('#F1F5F9');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A');
    doc.text('TOTALES', col.art.x, y + 6, { width: col.art.w + col.precio.w });
    doc.text(String(totalsArt.inicio), col.inicio.x, y + 6, { width: col.inicio.w, align: 'right' });
    doc.fillColor('#6D28D9').text(String(totalsArt.ventas), col.ventas.x, y + 6, {
      width: col.ventas.w,
      align: 'right'
    });
    doc.fillColor('#047857').text(String(totalsArt.quedan), col.quedan.x, y + 6, {
      width: col.quedan.w,
      align: 'right'
    });
    doc.fillColor('#047857').text(formatMoney(totalsArt.utilidad, config), col.util.x, y + 6, {
      width: col.util.w,
      align: 'right'
    });
    doc.fillColor('#0F172A').text(formatMoney(totalsArt.total, config), col.total.x, y + 6, {
      width: col.total.w,
      align: 'right'
    });
    y += 30;
  }

  // Observaciones
  if (closeReq.notasCajero || closeReq.notasAdmin) {
    ensureSpace(44);
    doc.roundedRect(margin, y, contentWidth, 38, 4).fill('#F8FAFC');
    let noteY = y + 6;
    if (closeReq.notasCajero) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A').text('Observación cajera: ', margin + 8, noteY, {
        continued: true
      });
      doc.font('Helvetica').fillColor('#334155').text(closeReq.notasCajero, { width: contentWidth - 16 });
      noteY = doc.y + 3;
    }
    if (closeReq.notasAdmin) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A').text('Observación Administrador: ', margin + 8, noteY, {
        continued: true
      });
      doc.font('Helvetica').fillColor('#334155').text(closeReq.notasAdmin, { width: contentWidth - 16 });
    }
    y = Math.max(y + 44, doc.y + 12);
  }

  // Firmas
  ensureSpace(64);
  y += 18;
  const sigW = 180;
  const leftSigX = margin + 35;
  const rightSigX = margin + contentWidth - sigW - 35;
  drawSolidLine(doc, leftSigX, y, leftSigX + sigW, '#64748B', 0.75);
  drawSolidLine(doc, rightSigX, y, rightSigX + sigW, '#64748B', 0.75);
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155');
  doc.text(`Cajera: ${cuadre.cajera || closeReq.nombreCompleto}`, leftSigX, y + 5, {
    width: sigW,
    align: 'center'
  });
  doc.text(`Administrador: ${closeReq.revisadoPor || '____________________'}`, rightSigX, y + 5, {
    width: sigW,
    align: 'center'
  });
}

function generateShiftClosePdfBuffer(closeRequest, config = {}, products = []) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 36,
      info: {
        Title: `Cierre de Caja - ${closeRequest?.nombreCompleto || 'Turno'} - ${config?.businessName || 'La Guajira'}`,
        Author: config?.businessName || 'La Guajira TPV'
      }
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawShiftClosePdf(doc, closeRequest, config, products);
    doc.end();
  });
}

module.exports = {
  generateSalePdf,
  generateShiftClosePdfBuffer
};
