import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { saveAs } from 'file-saver';
import {
  Document, Packer, Paragraph, TextRun, AlignmentType, ImageRun,
  TabStopType, LeaderType, Table, TableRow, TableCell,
  WidthType, BorderStyle, HeightRule,
} from 'docx';
import { BillComputed, Transaction } from '../types';
import { SVC_LOGO_URL } from '../components/BillingSlip';

/* ---------------- PDF ---------------- */
export async function exportPdf(pageEls: HTMLElement[], filename: string) {
  const pdf = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' });
  const maxW = pdf.internal.pageSize.getWidth() - 20;
  const maxH = pdf.internal.pageSize.getHeight() - 20;

  for (let i = 0; i < pageEls.length; i++) {
    const canvas = await html2canvas(pageEls[i], {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
    });
    let w = maxW;
    let h = (canvas.height * w) / canvas.width;
    if (h > maxH) {
      h = maxH;
      w = (canvas.width * h) / canvas.height;
    }
    if (i > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 10, 10, w, h);
  }
  pdf.save(`${filename}.pdf`);
}

/* ---------------- WORD ---------------- */
const FONT = 'Times New Roman';
const SIZE = 20;
const RIGHT_TAB = 5200;
const RED = '991B1B';

const fmtNum = (v: number) =>
  v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const run = (
  text: string,
  o: { bold?: boolean; color?: string; size?: number; underline?: boolean; italics?: boolean } = {},
) =>
  new TextRun({
    text, font: FONT, size: o.size ?? SIZE, bold: o.bold,
    color: o.color, italics: o.italics, underline: o.underline ? {} : undefined,
  });

const leaderLine = (label: string, amount: string, indent = 0) =>
  new Paragraph({
    indent: { left: indent },
    spacing: { after: 40 },
    tabStops: [{ type: TabStopType.RIGHT, position: RIGHT_TAB, leader: LeaderType.DOT }],
    children: [run(label), run(`\t${amount}`, { bold: true })],
  });

const plainLine = (label: string, amount: string, amountColor?: string, underline = false) =>
  new Paragraph({
    spacing: { before: 60, after: 40 },
    tabStops: [{ type: TabStopType.RIGHT, position: RIGHT_TAB }],
    children: [
      run(label, { bold: true, size: 24 }),
      run(`\t${amount}`, { bold: true, size: 24, color: amountColor, underline }),
    ],
  });

const textLine = (text: string, o: Parameters<typeof run>[1] = {}, center = false) =>
  new Paragraph({
    alignment: center ? AlignmentType.CENTER : undefined,
    spacing: { after: 40 },
    children: [run(text, o)],
  });

function slipParagraphs(
  bill: BillComputed,
  payment: Transaction | null,
  logo: Uint8Array | null,
): Paragraph[] {
  const monthOnly = bill.monthLabel.split(' ')[0];
  const hasPrev = bill.previousBalance > 0;
  const isSettled = bill.paidAmount > 0;
  const out: Paragraph[] = [];

  const header: (TextRun | ImageRun)[] = [];
  if (logo) {
    header.push(new ImageRun({ type: 'jpg', data: logo, transformation: { width: 40, height: 40 } }));
    header.push(run('   '));
  }
  header.push(run('BILLING', { bold: true, underline: true, size: 32 }));
  out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 100 }, children: header }));

  out.push(new Paragraph({
    spacing: { after: 60 },
    tabStops: [{ type: TabStopType.RIGHT, position: RIGHT_TAB }],
    children: [
      run(bill.displayCode, { bold: true, color: RED, size: 26 }),
      run(`\t${bill.billingDate}`, { bold: true }),
    ],
  }));

  out.push(new Paragraph({
    spacing: { after: 40 },
    children: [run('TO: '), run(bill.tenantName.toUpperCase(), { bold: true, underline: true })],
  }));
  out.push(textLine(`(For The Month of ${monthOnly})`, {}, true));
  out.push(new Paragraph({ text: '' }));

  if (bill.department !== 'Extra' || bill.rent > 0) {
    out.push(leaderLine('HOUSE RENTAL', fmtNum(bill.rent)));
  }

  const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');

  if (bill.electric.rate > 0 || bill.unpaidElectricAmount > 0) {
    out.push(textLine('ELECTRIC BILL'));
    const electricDescParts: string[] = [];
    if (bill.electric.rate > 0) {
      electricDescParts.push(`${fmtInt(bill.electricUsed)} kWh x ${fmtInt(bill.electric.rate)}`);
    } else if (bill.electricCurrentAmount > 0) {
      electricDescParts.push(`Current ₱${fmtNum(bill.electricCurrentAmount)}`);
    }
    if (bill.unpaidElectricAmount > 0) {
      electricDescParts.push(`Unpaid ₱${fmtNum(bill.unpaidElectricAmount)}`);
    }
    out.push(leaderLine(electricDescParts.join(' + '), fmtNum(bill.electricAmount), 240));
  } else {
    out.push(leaderLine('ELECTRIC BILL', fmtNum(bill.electricAmount)));
  }

  if (bill.water.rate > 0 || bill.unpaidWaterAmount > 0) {
    out.push(textLine('WATER BILL'));
    const waterDescParts: string[] = [];
    if (bill.water.rate > 0) {
      waterDescParts.push(`${fmtInt(bill.waterUsed)} m3 x ${fmtInt(bill.water.rate)}`);
    } else if (bill.waterCurrentAmount > 0) {
      waterDescParts.push(`Current ₱${fmtNum(bill.waterCurrentAmount)}`);
    }
    if (bill.unpaidWaterAmount > 0) {
      waterDescParts.push(`Unpaid ₱${fmtNum(bill.unpaidWaterAmount)}`);
    }
    out.push(leaderLine(waterDescParts.join(' + '), fmtNum(bill.waterAmount), 240));
  } else {
    out.push(leaderLine('WATER BILL', fmtNum(bill.waterAmount)));
  }

  if (bill.parkingFee > 0) {
    const parkingLabel =
      bill.parkingVehicleType && bill.parkingVehicleType !== 'None'
        ? `PARKING FEE (${bill.parkingVehicleType})`
        : 'PARKING FEE';
    out.push(leaderLine(parkingLabel, fmtNum(bill.parkingFee)));
  }
  if (bill.otherFee > 0) out.push(leaderLine(bill.otherFeeLabel || 'OTHER FEE', fmtNum(bill.otherFee)));

  if (!hasPrev) {
    out.push(plainLine('TOTAL:', `₱ ${fmtNum(bill.totalDue)}`, RED, true));
  } else {
    out.push(plainLine('TOTAL:', `₱ ${fmtNum(bill.currentSubtotal)}`));
    out.push(leaderLine('PREVIOUS BAL', `+ ${fmtNum(bill.previousBalance)}`));
    out.push(textLine(`(${bill.previousBalanceLabel || 'Previous Month'})`, { size: 18 }));
    out.push(plainLine('TOTAL:', `₱ ${fmtNum(bill.totalDue)}`, RED, true));
  }

  const receivedBy = isSettled ? payment?.receivedBy || 'SVC Treasury' : '____________________';
  const paidDate = isSettled ? payment?.paidDateLabel || bill.billingDate : '____________________';
  const remaining = isSettled
    ? bill.remainingBalance === 0 ? '₱ 0.00 (PAID)' : `₱ ${fmtNum(bill.remainingBalance)}`
    : '____________________';

  out.push(new Paragraph({ text: '' }));
  out.push(textLine(`Received By: ${receivedBy}`));
  out.push(textLine(`Date of Paid: ${paidDate}`));
  out.push(textLine(`Remaining Balance: ${remaining}`));
  if (payment?.reference) out.push(textLine(`Ref: ${payment.reference}`, { size: 16, color: '666666' }));

  return out;
}

async function loadLogo(): Promise<Uint8Array | null> {
  try {
    const res = await fetch(SVC_LOGO_URL);
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const line = { style: BorderStyle.SINGLE, size: 6, color: '334155' };

export async function exportWord(
  bills: BillComputed[],
  getLatestPayment: (billId: string) => Transaction | null,
  filename: string,
) {
  const logo = await loadLogo();
  const slip = (b: BillComputed) => slipParagraphs(b, getLatestPayment(b.id), logo);

  const COL = 5553;
  const rows: TableRow[] = [];
  for (let i = 0; i < bills.length; i += 2) {
    const pair = [bills[i], bills[i + 1]];
    rows.push(new TableRow({
      cantSplit: true,
      children: pair.map((b) =>
        new TableCell({
          width: { size: COL, type: WidthType.DXA },
          margins: { top: 120, bottom: 120, left: 150, right: 150 },
          borders: { top: line, bottom: line, left: line, right: line },
          children: b ? slip(b) : [new Paragraph('')],
        })),
    }));
    rows.push(new TableRow({
      height: { value: 200, rule: HeightRule.EXACT },
      children: [0, 1].map(() => new TableCell({
        width: { size: COL, type: WidthType.DXA },
        borders: { top: none, bottom: none, left: none, right: none },
        children: [new Paragraph('')],
      })),
    }));
  }

  const table = new Table({
    width: { size: COL * 2, type: WidthType.DXA },
    columnWidths: [COL, COL],
    rows,
  });

  const doc = new Document({
    sections: [{
      properties: { page: { margin: { top: 567, bottom: 567, left: 567, right: 567 } } },
      children: [table],
    }],
  });

  saveAs(await Packer.toBlob(doc), `${filename}.docx`);
}