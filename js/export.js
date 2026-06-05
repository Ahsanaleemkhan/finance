/**
 * FINANCE MANAGER — EXPORT MODULE
 * CSV, JSON, XLSX (SheetJS), PDF (jsPDF), DOCX
 */

const Exporter = (() => {

  // ── CSV Export ────────────────────────────────────────────
  function exportCSV(filename, headers, rows) {
    const csv = Utils.toCSV(headers, rows);
    Utils.downloadFile(csv, `${filename}.csv`, 'text/csv;charset=utf-8;');
    Notifications.success('CSV Exported', `${filename}.csv downloaded`);
  }

  // ── JSON Export ───────────────────────────────────────────
  function exportJSON(filename, data) {
    const json = JSON.stringify(data, null, 2);
    Utils.downloadFile(json, `${filename}.json`, 'application/json');
    Notifications.success('JSON Exported', `${filename}.json downloaded`);
  }

  // ── Full Backup ───────────────────────────────────────────
  function exportBackup() {
    const data = Store.exportAll();
    data._exportedAt = new Date().toISOString();
    data._version = '1.0';
    exportJSON(`FinanceManager_Backup_${Utils.today()}`, data);
  }

  // ── XLSX Export (SheetJS) ─────────────────────────────────
  function exportXLSX(filename, sheetsData) {
    if (typeof XLSX === 'undefined') {
      Notifications.error('XLSX library not loaded', 'Please check your internet connection');
      return;
    }
    const wb = XLSX.utils.book_new();
    sheetsData.forEach(({ name, headers, rows }) => {
      const wsData = [headers, ...rows];
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      // Auto column width
      const colWidths = headers.map((h, i) => ({
        wch: Math.max(h.length, ...rows.map(r => String(r[i] || '').length), 10)
      }));
      ws['!cols'] = colWidths;
      XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    });
    XLSX.writeFile(wb, `${filename}.xlsx`);
    Notifications.success('Excel Exported', `${filename}.xlsx downloaded`);
  }

  // ── PDF Export (jsPDF + AutoTable) ───────────────────────
  function exportPDF(title, headers, rows, filename) {
    if (typeof jspdf === 'undefined' && typeof window.jspdf === 'undefined') {
      // Fallback: print
      window.print();
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    // Header
    doc.setFillColor(99, 102, 241);
    doc.rect(0, 0, 297, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('Finance Manager', 14, 10);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(title, 14, 16);
    doc.text(`Generated: ${Utils.formatDate(Utils.today())}`, 250, 16, { align: 'right' });

    // Table
    doc.autoTable({
      head: [headers],
      body: rows,
      startY: 28,
      theme: 'grid',
      headStyles: { fillColor: [99, 102, 241], textColor: 255, fontStyle: 'bold', fontSize: 9 },
      bodyStyles: { fontSize: 8, textColor: [30, 30, 30] },
      alternateRowStyles: { fillColor: [245, 247, 255] },
      margin: { left: 14, right: 14 },
      styles: { cellPadding: 3, overflow: 'linebreak' }
    });

    // Footer
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`Page ${i} of ${pageCount}`, 283, 200, { align: 'right' });
    }

    doc.save(`${filename}.pdf`);
    Notifications.success('PDF Exported', `${filename}.pdf downloaded`);
  }

  // ── DOCX Export (docx.js) ─────────────────────────────────
  function exportDOCX(title, sections) {
    if (typeof docx === 'undefined') {
      Notifications.warning('DOCX library not available', 'Using text export instead');
      const text = sections.map(s => `${s.heading}\n${s.content}`).join('\n\n');
      Utils.downloadFile(text, `${title}.txt`, 'text/plain');
      return;
    }
    const { Document, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, Packer } = docx;

    const children = [
      new Paragraph({ text: title, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER }),
      new Paragraph({ text: `Generated: ${Utils.formatDate(Utils.today())}`, alignment: AlignmentType.CENTER }),
      new Paragraph({ text: '' })
    ];

    sections.forEach(s => {
      children.push(new Paragraph({ text: s.heading, heading: HeadingLevel.HEADING_1 }));
      if (s.content) {
        children.push(new Paragraph({ text: s.content }));
      }
      if (s.headers && s.rows) {
        const table = new Table({
          rows: [
            new TableRow({
              children: s.headers.map(h => new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: h, bold: true })] })],
                width: { size: Math.floor(9000 / s.headers.length), type: WidthType.DXA }
              }))
            }),
            ...s.rows.map(row => new TableRow({
              children: row.map(cell => new TableCell({
                children: [new Paragraph({ text: String(cell || '') })],
                width: { size: Math.floor(9000 / row.length), type: WidthType.DXA }
              }))
            }))
          ],
          width: { size: 9000, type: WidthType.DXA }
        });
        children.push(table);
      }
      children.push(new Paragraph({ text: '' }));
    });

    const doc = new Document({ sections: [{ children }] });
    Packer.toBlob(doc).then(blob => {
      Utils.downloadFile(blob, `${title}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      Notifications.success('DOCX Exported', `${title}.docx downloaded`);
    });
  }

  // ── Import JSON ───────────────────────────────────────────
  function importJSON(file, onSuccess) {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const data = JSON.parse(e.target.result);
        onSuccess(data);
      } catch(err) {
        Notifications.error('Import Failed', 'Invalid JSON file');
      }
    };
    reader.readAsText(file);
  }

  // ── Import CSV ────────────────────────────────────────────
  function importCSV(file, onSuccess) {
    const reader = new FileReader();
    reader.onload = e => {
      const lines = e.target.result.split('\n').filter(l => l.trim());
      const headers = lines[0].split(',').map(h => h.replace(/"/g,'').trim());
      const rows = lines.slice(1).map(line => {
        const vals = line.split(',').map(v => v.replace(/"/g,'').trim());
        const obj = {};
        headers.forEach((h, i) => obj[h] = vals[i] || '');
        return obj;
      });
      onSuccess(rows);
    };
    reader.readAsText(file);
  }

  // ── Import XLSX ───────────────────────────────────────────
  function importXLSX(file, sheetIndex, onSuccess) {
    if (typeof XLSX === 'undefined') {
      Notifications.error('XLSX library not loaded');
      return;
    }
    const reader = new FileReader();
    reader.onload = e => {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      const sheetName = wb.SheetNames[sheetIndex || 0];
      const ws = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
      onSuccess(rows);
    };
    reader.readAsArrayBuffer(file);
  }

  // ── Per-module Export helpers ─────────────────────────────
  function exportProjects(format = 'csv') {
    const projects = Store.getAll('projects');
    const headers = ['Name','Client','Total Value','Received','Remaining','Start Date','Deadline','Status','Progress %','Notes'];
    const rows = projects.map(p => {
      const prog = Utils.percentage(p.amountReceived, p.totalValue).toFixed(1);
      return [p.name, p.clientName, p.totalValue, p.amountReceived, p.totalValue - p.amountReceived,
              Utils.formatDate(p.startDate), Utils.formatDate(p.deadline), p.status, prog, p.notes || ''];
    });
    if (format === 'xlsx') {
      exportXLSX('Projects_Export', [{ name: 'Projects', headers, rows }]);
    } else if (format === 'pdf') {
      exportPDF('Projects Report', headers, rows, 'Projects_Report');
    } else {
      exportCSV('Projects_Export', headers, rows);
    }
  }

  function exportPayments(format = 'csv') {
    const payments = Store.getAll('payments');
    const headers = ['Project','Amount','Date','Method','Reference','Notes'];
    const rows = payments.map(p => [p.projectName, p.amount, Utils.formatDate(p.date), p.method, p.reference || '', p.notes || '']);
    if (format === 'xlsx') {
      exportXLSX('Payments_Export', [{ name: 'Payments', headers, rows }]);
    } else if (format === 'pdf') {
      exportPDF('Payments Report', headers, rows, 'Payments_Report');
    } else {
      exportCSV('Payments_Export', headers, rows);
    }
  }

  function exportExpenses(format = 'csv') {
    const expenses = Store.getAll('expenses');
    const headers = ['Title','Amount','Date','Category','Description'];
    const rows = expenses.map(e => [e.title, e.amount, Utils.formatDate(e.date), e.category, e.description || '']);
    if (format === 'xlsx') {
      exportXLSX('Expenses_Export', [{ name: 'Expenses', headers, rows }]);
    } else if (format === 'pdf') {
      exportPDF('Expenses Report', headers, rows, 'Expenses_Report');
    } else {
      exportCSV('Expenses_Export', headers, rows);
    }
  }

  function exportTransactions(format = 'csv') {
    const txns = Store.getAll('transactions');
    const headers = ['Type','Description','Amount','Date','Category','Reference'];
    const rows = txns.map(t => [t.type, t.description, t.amount, Utils.formatDate(t.date), t.category || '', t.reference || '']);
    if (format === 'xlsx') {
      exportXLSX('Transactions_Export', [{ name: 'Transactions', headers, rows }]);
    } else if (format === 'pdf') {
      exportPDF('Transactions Report', headers, rows, 'Transactions_Report');
    } else {
      exportCSV('Transactions_Export', headers, rows);
    }
  }

  function exportLiabilities(format = 'csv') {
    const liabilities = Store.getAll('liabilities');
    const receivables = Store.getAll('receivables');
    const headersL = ['Person','Amount','Date','Reason','Due Date','Status'];
    const rowsL = liabilities.map(l => [l.personName, l.amount, Utils.formatDate(l.date), l.reason, Utils.formatDate(l.dueDate), l.status]);
    const rowsR = receivables.map(r => [r.personName, r.amount, Utils.formatDate(r.date), r.reason, Utils.formatDate(r.dueDate), r.status]);
    if (format === 'xlsx') {
      exportXLSX('Liabilities_Export', [
        { name: 'I Owe', headers: headersL, rows: rowsL },
        { name: 'Owed To Me', headers: headersL, rows: rowsR }
      ]);
    } else {
      exportCSV('IOwe_Export', headersL, rowsL);
    }
  }

  function exportSavedAdvice(format = 'csv') {
    const saved = Store.getAll('savedAdvice');
    const headers = ['Category', 'Label/Question', 'Saved Date', 'Advice Text'];
    const rows = saved.map(s => [s.category, s.question || s.label || 'Custom', Utils.formatDate(s.savedAt), s.text || '']);
    if (format === 'xlsx') {
      exportXLSX('Saved_Advice_Export', [{ name: 'Saved Advice', headers, rows }]);
    } else if (format === 'pdf') {
      exportPDF('Saved Advice Report', headers, rows, 'Saved_Advice_Report');
    } else {
      exportCSV('Saved_Advice_Export', headers, rows);
    }
  }

  return {
    exportCSV, exportJSON, exportBackup,
    exportXLSX, exportPDF, exportDOCX,
    importJSON, importCSV, importXLSX,
    exportProjects, exportPayments, exportExpenses,
    exportTransactions, exportLiabilities, exportSavedAdvice
  };
})();
