import { jsPDF } from 'jspdf';

export interface ExportReportData {
  title: string;
  moduleName: string;
  modelDefinition: {
    headers: string[];
    rows: string[][];
  };
  chartCanvas?: HTMLCanvasElement | null;
  chartImage?: string; // Base64 image
  results: {
    cards: Array<{ label: string; value: string }>;
    table?: {
      headers: string[];
      rows: string[][];
    };
  };
  aiAnalysis: string;
}

/**
 * Helper function to wrap text and render paragraphs with support for **bold** markup
 * and automatic page-breaking.
 */
function renderParagraph(
  doc: jsPDF,
  text: string,
  startX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number
): number {
  let y = startY;
  // Split by whitespace but keep spaces to render text accurately
  const words = text.split(/(\s+)/);
  let currentLineWords: Array<{ text: string; bold: boolean }> = [];
  let isBold = false;
  let currentLineLength = 0;

  const flushLine = () => {
    if (currentLineWords.length === 0) return;
    if (y > 270) {
      doc.addPage();
      y = 25; // Reset to top margin on new page
    }
    let currentX = startX;
    currentLineWords.forEach(w => {
      if (w.bold) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42); // slate-900
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85); // slate-700
      }
      doc.text(w.text, currentX, y);
      currentX += doc.getTextWidth(w.text);
    });
    y += lineHeight;
    currentLineWords = [];
    currentLineLength = 0;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;

    // Split word by ** to parse bold formatting toggles
    const parts = word.split('**');
    if (parts.length > 1) {
      for (let j = 0; j < parts.length; j++) {
        const part = parts[j];
        if (j > 0) {
          isBold = !isBold;
        }
        if (part) {
          doc.setFont('helvetica', isBold ? 'bold' : 'normal');
          const partWidth = doc.getTextWidth(part);
          if (currentLineLength + partWidth > maxWidth) {
            flushLine();
          }
          currentLineWords.push({ text: part, bold: isBold });
          currentLineLength += partWidth;
        }
      }
    } else {
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      const wordWidth = doc.getTextWidth(word);
      if (currentLineLength + wordWidth > maxWidth) {
        flushLine();
        if (word.trim() === '') continue; // Skip space at line start
      }
      currentLineWords.push({ text: word, bold: isBold });
      currentLineLength += wordWidth;
    }
  }
  flushLine();
  return y;
}

/**
 * Generates and downloads a professional corporate PDF report.
 */
export async function exportToPDF(data: ExportReportData): Promise<void> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageHeight = 297;
  const pageWidth = 210;
  const margin = 20;
  const contentWidth = pageWidth - 2 * margin; // 170mm

  let y = 30;

  // --- 1. COVER PAGE / HEADER BLOCK ---
  // Accent Top Bar
  doc.setFillColor(16, 185, 129); // Emerald (#10b981)
  doc.rect(margin, y, 6, 22, 'F');

  // Title Text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(30, 41, 59); // Slate-800
  doc.text('REPORTE EJECUTIVO DE OPTIMIZACIÓN', margin + 10, y + 6);
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(16, 185, 129); // Emerald
  doc.text(data.moduleName.toUpperCase(), margin + 10, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139); // Slate-500
  const dateStr = new Date().toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  doc.text(`Generado el: ${dateStr}`, margin + 10, y + 19);

  y += 32;

  // --- 2. SECTION 1: DEFINICIÓN DEL MODELO ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(30, 41, 59);
  doc.text('1. Definición del Modelo (Datos de Entrada)', margin, y);
  
  // Underline section title
  doc.setDrawColor(226, 232, 240); // Slate-200
  doc.setLineWidth(0.5);
  doc.line(margin, y + 2, pageWidth - margin, y + 2);
  y += 8;

  // Table
  const tableHeaders = data.modelDefinition.headers;
  const tableRows = data.modelDefinition.rows;
  const colWidth = contentWidth / tableHeaders.length;

  // Draw Headers
  doc.setFillColor(30, 41, 59); // Slate-800
  doc.rect(margin, y, contentWidth, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  tableHeaders.forEach((header, idx) => {
    doc.text(header, margin + 2 + idx * colWidth, y + 5.5);
  });
  y += 8;

  // Draw Rows
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  tableRows.forEach((row, rowIndex) => {
    if (rowIndex % 2 === 0) {
      doc.setFillColor(248, 250, 252); // Slate-50
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setDrawColor(241, 245, 249); // Slate-100
    doc.line(margin, y + 7, pageWidth - margin, y + 7);

    doc.setTextColor(51, 65, 85); // Slate-700
    row.forEach((cell, cellIndex) => {
      // Truncate or print cell text safely
      const cellText = String(cell);
      doc.text(cellText, margin + 2 + cellIndex * colWidth, y + 5);
    });
    y += 7;
  });

  y += 12;

  // --- 3. SECTION 2: VISUALIZACIÓN GRÁFICA ---
  // Get image from canvas or string
  let imgData = data.chartImage || '';
  if (!imgData && data.chartCanvas) {
    try {
      imgData = data.chartCanvas.toDataURL('image/png');
    } catch (e) {
      console.error('Error extracting image from chart canvas:', e);
    }
  }

  if (imgData) {
    // Check space remaining, if less than 75mm (header + graph size), add page break
    if (y > 200) {
      doc.addPage();
      y = 25;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(30, 41, 59);
    doc.text('2. Representación Visual de Operaciones', margin, y);
    doc.line(margin, y + 2, pageWidth - margin, y + 2);
    y += 8;

    try {
      // Clean and safe image rendering preserving aspect ratio
      const imgWidth = 130; // centered width
      const imgX = margin + (contentWidth - imgWidth) / 2; // centered
      const imgProps = doc.getImageProperties(imgData);
      const imgHeight = (imgWidth * imgProps.height) / imgProps.width;

      // Draw light background border for graph image
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(imgX - 2, y - 2, imgWidth + 4, imgHeight + 4, 'FD');

      doc.addImage(imgData, 'PNG', imgX, y, imgWidth, imgHeight);
      y += imgHeight + 12;
    } catch (err) {
      console.error('Failed to draw chart image on PDF:', err);
      y += 10;
    }
  }

  // --- 4. SECTION 3: SOLUCIÓN ÓPTIMA ---
  if (y > 220) {
    doc.addPage();
    y = 25;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(30, 41, 59);
  doc.text('3. Resultados de Solución Óptima', margin, y);
  doc.line(margin, y + 2, pageWidth - margin, y + 2);
  y += 8;

  // Draw KPI cards
  const cards = data.results.cards;
  const cardWidth = (contentWidth - (cards.length - 1) * 4) / cards.length;
  
  cards.forEach((card, idx) => {
    const cardX = margin + idx * (cardWidth + 4);
    
    // Draw card background
    doc.setFillColor(240, 253, 250); // Soft teal (#f0fdfa)
    doc.setDrawColor(153, 246, 228); // Teal-200
    doc.setLineWidth(0.4);
    doc.rect(cardX, y, cardWidth, 16, 'FD');

    // Label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105); // Slate-600
    doc.text(card.label.toUpperCase(), cardX + 3, y + 5);

    // Value
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(13, 148, 136); // Teal-600
    doc.text(card.value, cardX + 3, y + 11);
  });
  
  y += 22;

  // Draw results table if provided
  if (data.results.table) {
    const rTable = data.results.table;
    const rColWidth = contentWidth / rTable.headers.length;

    doc.setFillColor(241, 245, 249); // Slate-100
    doc.rect(margin, y, contentWidth, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    rTable.headers.forEach((header, idx) => {
      doc.text(header, margin + 2 + idx * rColWidth, y + 4.5);
    });
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    rTable.rows.forEach((row) => {
      doc.setFillColor(255, 255, 255);
      doc.rect(margin, y, contentWidth, 5.5, 'F');
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + 5.5, pageWidth - margin, y + 5.5);

      doc.setTextColor(71, 85, 105);
      row.forEach((cell, cellIdx) => {
        doc.text(String(cell), margin + 2 + cellIdx * rColWidth, y + 4);
      });
      y += 5.5;
    });
    y += 10;
  }

  // --- 5. SECTION 4: ANÁLISIS ESTRATÉGICO IA ---
  if (y > 230) {
    doc.addPage();
    y = 25;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(30, 41, 59);
  doc.text('4. Análisis Integral de Consultoría (IA)', margin, y);
  doc.line(margin, y + 2, pageWidth - margin, y + 2);
  y += 8;

  // Parse Markdown lines
  const mdLines = data.aiAnalysis.split('\n');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);

  for (let i = 0; i < mdLines.length; i++) {
    const rawLine = mdLines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) {
      y += 4;
      continue;
    }

    // Handle Headers
    if (trimmed.startsWith('# ') || trimmed.startsWith('## ') || trimmed.startsWith('### ') || trimmed.startsWith('#### ')) {
      // Clean header tag
      const headerText = trimmed.replace(/^#+\s+/, '');
      if (y > 250) {
        doc.addPage();
        y = 25;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(13, 148, 136); // Teal color for section subtitles
      doc.text(headerText, margin, y);
      y += 7;
      
      // Reset defaults
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      continue;
    }

    // Handle Bullet list item
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const itemText = trimmed.substring(2).trim();
      
      // Check space, print bullet wrapped
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      
      // We will render list item utilizing renderParagraph but with indentation
      y = renderParagraph(doc, itemText, margin + 6, y, contentWidth - 8, 5);
      
      // Add a bullet dot at the beginning of the list item
      // Wait, renderParagraph might have wrapped to a new page, so we need to know the page it started on
      // For simplicity, we draw the circle bullet at y - height.
      // Let's draw bullet. Since renderParagraph advances y, let's find the starting y of the list item
      // We can estimate the number of lines or simply place bullet at (current y - lines * height)
      // Since it's easier, let's just place a nice bullet dot
      // The start y was the y before renderParagraph. Let's record it!
      const startYOfBullet = y - (doc.setFont('helvetica', 'normal').getTextWidth(itemText) > (contentWidth - 8) ? 10 : 5);
      doc.setFillColor(13, 148, 136);
      doc.circle(margin + 2.5, startYOfBullet - 1.2, 0.8, 'F');
      y += 1.5;
      continue;
    }

    // Handle normal paragraph
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    y = renderParagraph(doc, rawLine, margin, y, contentWidth, 5.5);
    y += 2; // small paragraph gap
  }

  // --- 6. PAGE DECORATION & NUMBERS (Second Pass) ---
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    doc.setPage(pageNum);

    // --- Header ---
    // Emerald Top Border
    doc.setFillColor(16, 185, 129);
    doc.rect(0, 0, pageWidth, 4, 'F');

    // Title & Info
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184); // Gray-400
    doc.text('INTELIGENCIA OPERATIVA', margin, 12);

    doc.setFont('helvetica', 'bold');
    doc.text(data.title.toUpperCase(), pageWidth - margin - doc.getTextWidth(data.title.toUpperCase()), 12);

    // Header Separator line
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.4);
    doc.line(margin, 15, pageWidth - margin, 15);

    // --- Footer ---
    doc.line(margin, pageHeight - 15, pageWidth - margin, pageHeight - 15);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Reporte de Inteligencia Operativa | Confidencial y Privado', margin, pageHeight - 10);
    
    const pageNumStr = `Página ${pageNum} de ${totalPages}`;
    doc.text(pageNumStr, pageWidth - margin - doc.getTextWidth(pageNumStr), pageHeight - 10);
  }

  // Save the PDF
  const filename = `${data.title.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}.pdf`;
  doc.save(filename);
}
