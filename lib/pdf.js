const fs = require('node:fs');
const path = require('node:path');
const PDFDocument = require('pdfkit');
const { formatMoney } = require('./storage');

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

module.exports = {
  generateSalePdf
};
