import { EntityConfig } from '@prisma/client';
import { num } from '../lib/money';
import { generateQr } from '../lib/qr';
import { fitText, measureText, SimplePdf } from '../lib/simple-pdf';
import { ReportColumn, ReportDataset } from './reports.service';

export interface ReportWorker {
  department: string;
  role: string;
  fullName: string;
  idNumber: string | null;
}

/** Identificador del trabajador: Departamento-Rol-Nombre-#últimos 5 del carnet. */
export const workerIdentifier = (worker: ReportWorker): string =>
  `${worker.department}-${worker.role}-${worker.fullName}-${(worker.idNumber ?? '').slice(-5) || '-----'}`;

const moneyFmt = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

const dateFmt = (value: unknown): string => {
  if (!value) return '';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const cellText = (column: ReportColumn, value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (column.type === 'currency') return moneyFmt.format(num(value));
  if (column.type === 'number') return numberFmt.format(Number(value));
  if (column.type === 'percent') return `${numberFmt.format(Number(value))} %`;
  if (column.type === 'date') return dateFmt(value);
  return String(value);
};

const xmlEscape = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const sheetName = (value: string): string =>
  value.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Reporte';

/**
 * Genera un libro de Excel en formato SpreadsheetML 2003 (.xls).
 * Es un formato XML nativo de Excel, sin dependencias externas. Se abre
 * directamente en Microsoft Excel, LibreOffice Calc y Google Sheets.
 */
export async function exportReportExcel(
  dataset: ReportDataset,
  entity: EntityConfig | null,
): Promise<Buffer> {
  const columns = dataset.columns;
  const columnCount = columns.length;
  const widths = columns.map((column) => {
    const weight = column.width ?? 1;
    return Math.round(Math.min(280, Math.max(62, weight * 68)));
  });

  const styles = `
    <Style ss:ID="sTitle"><Font ss:Bold="1" ss:Size="14" ss:Color="#1E3A8A"/><Alignment ss:Vertical="Center"/></Style>
    <Style ss:ID="sReport"><Font ss:Bold="1" ss:Size="12" ss:Color="#111827"/></Style>
    <Style ss:ID="sSubtitle"><Font ss:Size="9" ss:Color="#4B5563"/></Style>
    <Style ss:ID="sMeta"><Font ss:Italic="1" ss:Size="8" ss:Color="#6B7280"/></Style>
    <Style ss:ID="sHeader"><Font ss:Bold="1" ss:Size="9" ss:Color="#FFFFFF"/><Interior ss:Color="#1D4ED8" ss:Pattern="Solid"/><Alignment ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1E40AF"/></Borders></Style>
    <Style ss:ID="sText"><Font ss:Size="9"/><Alignment ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E7EB"/></Borders></Style>
    <Style ss:ID="sTextRight"><Font ss:Size="9"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E7EB"/></Borders></Style>
    <Style ss:ID="sTextCenter"><Font ss:Size="9"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E7EB"/></Borders></Style>
    <Style ss:ID="sCurrency"><NumberFormat ss:Format="#,##0.00"/><Font ss:Size="9"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E7EB"/></Borders></Style>
    <Style ss:ID="sNumber"><NumberFormat ss:Format="#,##0.00"/><Font ss:Size="9"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E7EB"/></Borders></Style>
    <Style ss:ID="sPercent"><NumberFormat ss:Format="0.00&quot; %&quot;"/><Font ss:Size="9"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E5E7EB"/></Borders></Style>
    <Style ss:ID="sSection"><Font ss:Bold="1" ss:Size="9" ss:Color="#1E3A8A"/><Interior ss:Color="#E8EEFC" ss:Pattern="Solid"/><Alignment ss:Vertical="Center"/></Style>
    <Style ss:ID="sTotalLabel"><Font ss:Bold="1" ss:Size="9"/><Interior ss:Color="#F3F4F6" ss:Pattern="Solid"/><Alignment ss:Vertical="Center"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D1D5DB"/></Borders></Style>
    <Style ss:ID="sTotalCurrency"><NumberFormat ss:Format="#,##0.00"/><Font ss:Bold="1" ss:Size="9"/><Interior ss:Color="#F3F4F6" ss:Pattern="Solid"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D1D5DB"/></Borders></Style>
    <Style ss:ID="sTotalNumber"><NumberFormat ss:Format="#,##0.00"/><Font ss:Bold="1" ss:Size="9"/><Interior ss:Color="#F3F4F6" ss:Pattern="Solid"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D1D5DB"/></Borders></Style>
    <Style ss:ID="sTotalText"><Font ss:Bold="1" ss:Size="9"/><Interior ss:Color="#F3F4F6" ss:Pattern="Solid"/><Alignment ss:Vertical="Center"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D1D5DB"/></Borders></Style>
  `;

  const cellStyle = (column: ReportColumn): string => {
    if (column.type === 'currency') return 'sCurrency';
    if (column.type === 'number' || column.type === 'percent') return 'sNumber';
    if (column.align === 'right') return 'sTextRight';
    if (column.align === 'center') return 'sTextCenter';
    return 'sText';
  };

  const totalStyle = (column: ReportColumn): string => {
    if (column.type === 'currency') return 'sTotalCurrency';
    if (column.type === 'number' || column.type === 'percent') return 'sTotalNumber';
    return 'sTotalText';
  };

  const rows: string[] = [];
  const merge = columnCount - 1;

  rows.push(
    `<Row ss:Height="22"><Cell ss:StyleID="sTitle" ss:MergeAcross="${merge}"><Data ss:Type="String">${xmlEscape(entity?.legalName ?? 'SiHGEM')}</Data></Cell></Row>`,
  );
  rows.push(
    `<Row ss:Height="18"><Cell ss:StyleID="sReport" ss:MergeAcross="${merge}"><Data ss:Type="String">${xmlEscape(dataset.title)}</Data></Cell></Row>`,
  );
  rows.push(
    `<Row><Cell ss:StyleID="sSubtitle" ss:MergeAcross="${merge}"><Data ss:Type="String">${xmlEscape(dataset.subtitle)}</Data></Cell></Row>`,
  );
  rows.push(
    `<Row><Cell ss:StyleID="sMeta" ss:MergeAcross="${merge}"><Data ss:Type="String">Generado el ${xmlEscape(
      new Date(dataset.generatedAt).toLocaleString('es-ES'),
    )} · Moneda: ${xmlEscape(entity?.currency ?? 'CUP')} · SiHGEM</Data></Cell></Row>`,
  );
  rows.push('<Row ss:Height="8"/>');

  const headerCells = columns
    .map(
      (column) =>
        `<Cell ss:StyleID="sHeader"><Data ss:Type="String">${xmlEscape(column.label)}</Data></Cell>`,
    )
    .join('');
  rows.push(`<Row ss:Height="26">${headerCells}</Row>`);

  for (const row of dataset.rows) {
    if (row._header) {
      rows.push(
        `<Row ss:Height="20"><Cell ss:StyleID="sSection" ss:MergeAcross="${merge}"><Data ss:Type="String">${xmlEscape(
          row.label ?? '',
        )}</Data></Cell></Row>`,
      );
      continue;
    }

    const cells = columns
      .map((column, index) => {
        let raw = row[column.key];
        if (row._total && index === 0 && (raw === undefined || raw === null || raw === '')) {
          raw = row.label ?? 'Totales';
        }
        if (raw === undefined || raw === null || raw === '') {
          return `<Cell ss:StyleID="${row._total ? totalStyle(column) : cellStyle(column)}"/>`;
        }
        const style = row._total ? totalStyle(column) : cellStyle(column);
        const isNumeric =
          column.type === 'currency' || column.type === 'number' || column.type === 'percent';
        if (isNumeric && Number.isFinite(Number(raw))) {
          return `<Cell ss:StyleID="${style}"><Data ss:Type="Number">${Number(raw)}</Data></Cell>`;
        }
        return `<Cell ss:StyleID="${style}"><Data ss:Type="String">${xmlEscape(
          cellText(column, raw),
        )}</Data></Cell>`;
      })
      .join('');
    rows.push(`<Row ss:Height="18">${cells}</Row>`);
  }

  const columnsXml = widths
    .map((width) => `<Column ss:AutoFitWidth="0" ss:Width="${width}"/>`)
    .join('');

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<?mso-application progid="Excel.Sheet"?>\n' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
    'xmlns:o="urn:schemas-microsoft-com:office:office" ' +
    'xmlns:x="urn:schemas-microsoft-com:office:excel" ' +
    'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" ' +
    'xmlns:html="http://www.w3.org/TR/REC-html40">' +
    `<Styles>${styles}</Styles>` +
    `<Worksheet ss:Name="${xmlEscape(sheetName(dataset.title))}">` +
    `<Table>${columnsXml}${rows.join('')}</Table>` +
    '<WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">' +
    '<PageSetup><Layout x:Orientation="Landscape"/><PageMargins x:Bottom="0.4" x:Left="0.3" x:Right="0.3" x:Top="0.4"/></PageSetup>' +
    '<Print><ValidPrinterInfo/><PaperSizeIndex>9</PaperSizeIndex><Scale>85</Scale></Print>' +
    '<Selected/><FreezePanes/><FrozenNoSplit/><SplitHorizontal>7</SplitHorizontal><TopRowBottomPane>7</TopRowBottomPane><ActivePane>2</ActivePane>' +
    '</WorksheetOptions>' +
    '</Worksheet></Workbook>';

  return Buffer.from(xml, 'utf8');
}

export function exportReportPdf(
  dataset: ReportDataset,
  entity: EntityConfig | null,
  worker?: ReportWorker,
): Promise<Buffer> {
  const pdf = new SimplePdf({ width: 842, height: 595, marginX: 30, marginTop: 30, marginBottom: 44 });
  const left = pdf.marginX;
  const right = pdf.width - pdf.marginX;
  const available = right - left;
  const identifier = worker ? workerIdentifier(worker) : '';
  const qr = identifier ? generateQr(identifier) : null;

  const weights = dataset.columns.map((column) => column.width ?? 1);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((weight) => (weight / weightSum) * available);
  const total = dataset.rows.length;

  const drawHeading = (_first: boolean) => {
    const top = 26;
    const logoSize = 30;
    const logoDrawn = pdf.imageJpeg(left, top, logoSize, logoSize, entity?.logoUrl);
    const textX = logoDrawn ? left + logoSize + 8 : left;
    pdf.text(textX, top + 11, entity?.name ?? 'SiHGEM', { size: 14, bold: true, color: '#1e3a8a' });
    pdf.text(textX, top + 23, entity?.legalName ?? '', { size: 8, color: '#374151' });
    pdf.text(
      textX,
      top + 33,
      [entity?.taxId, entity?.phone, entity?.email].filter(Boolean).join(' · '),
      { size: 7.2, color: '#6b7280' },
    );
    pdf.cursor = top + 42;
    pdf.text(left, pdf.cursor + 12, dataset.title, { size: 13, bold: true, color: '#111827' });
    pdf.text(left, pdf.cursor + 26, dataset.subtitle, { size: 8.5, color: '#4b5563' });
    pdf.text(
      left,
      pdf.cursor + 38,
      `Generado: ${new Date(dataset.generatedAt).toLocaleString('es-ES')} · Moneda: ${entity?.currency ?? 'CUP'}${worker ? ` · Usuario: ${worker.fullName}` : ''}`,
      { size: 7.5, italic: true, color: '#6b7280' },
    );
    pdf.cursor += 48;
  };

  const drawTableHeader = () => {
    const y = pdf.cursor;
    const height = 20;
    pdf.rect(left, y, available, height, '#1d4ed8');
    let x = left;
    dataset.columns.forEach((column, index) => {
      const align = column.align ?? 'left';
      const label = fitText(column.label, widths[index] - 6, 7.2, true);
      const baseline = y + 13;
      if (align === 'right') pdf.textRight(x + widths[index] - 3, baseline, label, { size: 7.2, bold: true, color: '#ffffff' });
      else if (align === 'center') pdf.textCenter(x + widths[index] / 2, baseline, label, { size: 7.2, bold: true, color: '#ffffff' });
      else pdf.text(x + 3, baseline, label, { size: 7.2, bold: true, color: '#ffffff' });
      x += widths[index];
    });
    pdf.cursor = y + height;
  };

  const ensureSpace = (height: number) => {
    if (pdf.cursor + height > pdf.bottom) {
      pdf.addPage();
      drawHeading(false);
      drawTableHeader();
    }
  };

  drawHeading(true);
  drawTableHeader();

  for (const row of dataset.rows) {
    if (row._header) {
      ensureSpace(20);
      const y = pdf.cursor;
      pdf.rect(left, y, available, 20, '#e8eefc');
      pdf.text(left + 5, y + 13, fitText(row.label ?? '', available - 10, 8, true), {
        size: 8,
        bold: true,
        color: '#1e3a8a',
      });
      pdf.cursor = y + 20;
      continue;
    }

    ensureSpace(16);
    const y = pdf.cursor;
    if (row._total) pdf.rect(left, y, available, 16, '#f3f4f6');
    let x = left;
    dataset.columns.forEach((column, index) => {
      let raw = row[column.key];
      if (row._total && index === 0 && (raw === undefined || raw === null || raw === '')) {
        raw = row.label ?? 'Totales';
      }
      const align = column.align ?? 'left';
      const weight = row._total ? true : false;
      const fontSize = 7.1;
      const text = fitText(cellText(column, raw), widths[index] - 6, fontSize, weight);
      const baseline = y + 11;
      if (align === 'right') pdf.textRight(x + widths[index] - 3, baseline, text, { size: fontSize, bold: weight, color: '#111827' });
      else if (align === 'center') pdf.textCenter(x + widths[index] / 2, baseline, text, { size: fontSize, bold: weight, color: '#111827' });
      else pdf.text(x + 3, baseline, text, { size: fontSize, bold: weight, color: '#111827' });
      x += widths[index];
    });
    pdf.line(left, y + 16, right, y + 16, '#e5e7eb', 0.5);
    pdf.cursor = y + 16;
  }

  pdf.stampFooters(identifier || `${entity?.name ?? 'SiHGEM'} · ${dataset.title}`, {
    qr: qr?.modules,
    qrSize: 34,
    watermark: `${dataset.title} · ${total} filas`,
  });
  return Promise.resolve(pdf.build());
}
