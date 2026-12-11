import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FileSpreadsheet, FileText, Search, Calendar, UserSearch, Clock, Package } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import jsPDF from 'jspdf';
import SearchableSelect from './SearchableSelect';
import { collectAllPages } from '@/lib/kpiPaging';

const PERIOD_OPTIONS = [
  { value: 'hoje', label: 'Hoje' },
  { value: 'ontem', label: 'Ontem' },
  { value: '7dias', label: '7 dias' },
  { value: 'mes_atual', label: 'Este Mês' },
  { value: 'mes_anterior', label: 'Mês Anterior' },
  { value: 'personalizado', label: 'Personalizado' },
];

function toLocalDateStr(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getPeriodDates(period, customStart, customEnd) {
  const now = new Date();
  const today = toLocalDateStr(now);
  if (period === 'hoje') return { start: today, end: today };
  if (period === 'ontem') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const s = toLocalDateStr(y);
    return { start: s, end: s };
  }
  if (period === '7dias') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { start: toLocalDateStr(start), end: today };
  }
  if (period === 'mes_atual') {
    const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const lastDay = toLocalDateStr(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return { start, end: today < lastDay ? today : lastDay };
  }
  if (period === 'mes_anterior') {
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    const end = toLocalDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    return { start, end };
  }
  if (period === 'personalizado') return { start: customStart || today, end: customEnd || today };
  return { start: today, end: today };
}

function formatDateTime(ts) {
  if (!ts) return '—';
  try {
    return format(new Date(ts), 'dd/MM/yyyy HH:mm:ss');
  } catch {
    return String(ts);
  }
}

export default function EmployeeAuditReport({ companyId }) {
  const now = new Date();
  const todayStr = toLocalDateStr(now);
  const [period, setPeriod] = useState('mes_atual');
  const [customStart, setCustomStart] = useState(todayStr);
  const [customEnd, setCustomEnd] = useState(todayStr);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [filterBatch, setFilterBatch] = useState('');

  const { start, end } = getPeriodDates(period, customStart, customEnd);

  const { data: employees = [] } = useQuery({
    queryKey: ['employees_audit_report', companyId],
    queryFn: () => companyId ? base44.entities.Employee.filter({ company_id: companyId }) : [],
    enabled: !!companyId,
  });

  const { data: operations = [] } = useQuery({
    queryKey: ['operations_audit_report'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getAllOperations', {});
      return res.data?.operations || [];
    },
  });

  // Each logged row is matched to its batch, so every batch is read — page by
  // page with the cursor.
  const { data: batches = [] } = useQuery({
    queryKey: ['batches_audit_report'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Batch.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const { data: productionLogs = [], isLoading } = useQuery({
    queryKey: ['productionLogs_audit', start, end, selectedEmployeeId],
    queryFn: async () => {
      const all = await base44.entities.ProductionLog.list('-timestamp', 5000);
      return all.filter(l => {
        if (!l.date) return false;
        if (l.date < start || l.date > end) return false;
        if (selectedEmployeeId && l.employee_id !== selectedEmployeeId) return false;
        return true;
      });
    },
    enabled: !!start && !!end,
  });

  // Filtrar lotes apenas dos logs relevantes (para o filtro de lote)
  const relevantBatchIds = useMemo(() => new Set(productionLogs.map(l => l.batch_id).filter(Boolean)), [productionLogs]);

  const rows = useMemo(() => {
    let filtered = [...productionLogs];

    if (filterBatch) {
      filtered = filtered.filter(l => l.batch_id === filterBatch);
    }

    return filtered.map(l => {
      const emp = employees.find(e => e.id === l.employee_id);
      const op = operations.find(o => o.id === l.operation_id);
      const batch = batches.find(b => b.id === l.batch_id);
      return {
        log: l,
        employee: emp,
        operation: op,
        batch,
        timestamp: l.timestamp || l.date,
      };
    }).sort((a, b) => {
      const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return tb - ta; // mais recente primeiro
    });
  }, [productionLogs, employees, operations, batches, filterBatch]);

  // Agrupar por dia para visão cronológica
  const groupedByDate = useMemo(() => {
    const groups = {};
    rows.forEach(r => {
      const day = r.log.date || toLocalDateStr(r.timestamp);
      if (!groups[day]) groups[day] = [];
      groups[day].push(r);
    });
    return Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]));
  }, [rows]);

  // Resumo
  const summary = useMemo(() => {
    const totalQty = rows.reduce((s, r) => s + (r.log.quantity || 0), 0);
    const totalDuration = rows.reduce((s, r) => s + (r.log.duration_minutes || 0), 0);
    const uniqueBatches = new Set(rows.map(r => r.log.batch_id).filter(Boolean));
    const uniqueOperations = new Set(rows.map(r => r.log.operation_id).filter(Boolean));
    return { totalQty, totalDuration, uniqueBatches: uniqueBatches.size, uniqueOperations: uniqueOperations.size, totalLogs: rows.length };
  }, [rows]);

  const selectedEmployee = employees.find(e => e.id === selectedEmployeeId);

  const exportCSV = () => {
    const headers = ['Data', 'Hora', 'Colaborador', 'Cargo', 'Lote', 'Operação', 'Etapa', 'Quantidade', 'Duração (min)', 'Observações'];
    const data = rows.map(r => ({
      'Data': r.log.date || '',
      'Hora': r.timestamp ? format(new Date(r.timestamp), 'HH:mm:ss') : '',
      'Colaborador': r.employee?.name || '—',
      'Cargo': r.employee?.role || '',
      'Lote': r.batch?.code || '—',
      'Operação': r.operation?.name || '—',
      'Etapa': r.operation?.process_stage || '',
      'Quantidade': r.log.quantity || 0,
      'Duração (min)': r.log.duration_minutes ? r.log.duration_minutes.toFixed(1) : '',
      'Observações': r.log.notes || '',
    }));
    if (data.length === 0) return;
    const csvContent = [
      headers.join(','),
      ...data.map(row => headers.map(h => `"${String(row[h] ?? '').replace(/"/g, '""')}"`).join(','))
    ].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `auditoria_colaborador_${selectedEmployee?.name || 'todos'}_${start}_${end}.csv`;
    link.click();
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let yPos = 10;

    doc.setFontSize(14);
    doc.text('Auditoria de Operações por Colaborador', pageWidth / 2, yPos, { align: 'center' });
    yPos += 7;

    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Colaborador: ${selectedEmployee?.name || 'Todos'}`, pageWidth / 2, yPos, { align: 'center' });
    yPos += 5;
    doc.text(`Período: ${format(new Date(start), 'dd/MM/yyyy')} a ${format(new Date(end), 'dd/MM/yyyy')}`, pageWidth / 2, yPos, { align: 'center' });
    yPos += 8;

    doc.setTextColor(0);
    doc.setFontSize(8);
    doc.text(`Registros: ${summary.totalLogs} | Total peças: ${summary.totalQty} | Lotes: ${summary.uniqueBatches} | Operações: ${summary.uniqueOperations}`, 10, yPos);
    yPos += 7;

    const colWidths = [20, 16, 28, 16, 20, 28, 16, 14, 16, 26];
    const headers = ['Data', 'Hora', 'Colaborador', 'Lote', 'Operação', 'Etapa', 'Qtde', 'Duração', 'Obs'];

    doc.setFillColor(240, 240, 240);
    doc.setFont(undefined, 'bold');
    let xPos = 10;
    headers.forEach((header, i) => {
      doc.rect(xPos, yPos - 4, colWidths[i], 6, 'F');
      doc.text(header, xPos + 0.5, yPos);
      xPos += colWidths[i];
    });
    yPos += 6;

    doc.setFont(undefined, 'normal');
    doc.setFontSize(7);

    groupedByDate.forEach(([day, dayRows]) => {
      if (yPos > pageHeight - 15) { doc.addPage(); yPos = 10; }
      doc.setFont(undefined, 'bold');
      doc.setTextColor(30, 80, 160);
      doc.text(format(new Date(day + 'T00:00:00'), 'dd/MM/yyyy - EEEE', { locale: ptBR }), 10, yPos);
      yPos += 5;
      doc.setFont(undefined, 'normal');
      doc.setTextColor(0);

      dayRows.forEach(r => {
        if (yPos > pageHeight - 10) { doc.addPage(); yPos = 10; }
        const rowData = [
          r.log.date ? format(new Date(r.log.date + 'T00:00:00'), 'dd/MM') : '',
          r.timestamp ? format(new Date(r.timestamp), 'HH:mm:ss') : '',
          (r.employee?.name || '—').substring(0, 20),
          (r.batch?.code || '—').substring(0, 12),
          (r.operation?.name || '—').substring(0, 18),
          (r.operation?.process_stage || '').substring(0, 10),
          String(r.log.quantity || 0),
          r.log.duration_minutes ? r.log.duration_minutes.toFixed(0) + 'min' : '',
          (r.log.notes || '').substring(0, 18),
        ];
        xPos = 10;
        rowData.forEach((cell, i) => {
          doc.text(String(cell), xPos + 0.5, yPos, { maxWidth: colWidths[i] - 1 });
          xPos += colWidths[i];
        });
        yPos += 4.5;
      });
      yPos += 2;
    });

    doc.setFontSize(7);
    doc.setTextColor(150);
    doc.text(`Gerado em ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 10, pageHeight - 5);

    doc.save(`auditoria_colaborador_${selectedEmployee?.name || 'todos'}_${start}_${end}.pdf`);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4">
        <div className="flex flex-row items-center justify-between flex-wrap gap-2">
          <CardTitle className="flex items-center gap-2">
            <UserSearch className="w-5 h-5 text-blue-600" />
            Auditoria de Operações por Colaborador
          </CardTitle>
          <div className="flex gap-2">
            <Button onClick={exportCSV} variant="outline" size="sm" disabled={rows.length === 0}>
              <FileSpreadsheet className="w-4 h-4 mr-2" /> CSV
            </Button>
            <Button onClick={exportPDF} variant="outline" size="sm" disabled={rows.length === 0}>
              <FileText className="w-4 h-4 mr-2" /> PDF
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 items-end">
          <div className="space-y-1.5 flex-1 min-w-[240px]">
            <Label className="text-xs">Colaborador</Label>
            <SearchableSelect
              options={employees.map(e => ({ value: e.id, label: `${e.name}${e.role ? ' — ' + e.role : ''}` }))}
              value={selectedEmployeeId}
              onChange={setSelectedEmployeeId}
              placeholder="Buscar colaborador..."
              allLabel="Todos os Colaboradores"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Período</Label>
            <div className="flex gap-1.5 flex-wrap">
              {PERIOD_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setPeriod(opt.value)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    period === opt.value
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {period === 'personalizado' && (
            <div className="flex gap-2 items-end">
              <div className="space-y-1.5">
                <Label className="text-xs">De</Label>
                <Input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className="h-8 text-xs w-[150px]" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Até</Label>
                <Input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className="h-8 text-xs w-[150px]" />
              </div>
            </div>
          )}

          <div className="space-y-1.5 flex-1 min-w-[160px]">
            <Label className="text-xs">Filtrar por Lote</Label>
            <SearchableSelect
              options={batches
                .filter(b => relevantBatchIds.has(b.id))
                .map(b => ({ value: b.id, label: b.code }))}
              value={filterBatch}
              onChange={setFilterBatch}
              placeholder="Buscar lote..."
              allLabel="Todos os Lotes"
            />
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Período: {start} até {end}
          {selectedEmployee && ` • Colaborador: ${selectedEmployee.name}`}
        </p>

        {/* Resumo */}
        {rows.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Registros', value: summary.totalLogs, icon: FileText },
              { label: 'Total Peças', value: summary.totalQty, icon: Package },
              { label: 'Lotes Trabalhados', value: summary.uniqueBatches, icon: Package },
              { label: 'Operações Diferentes', value: summary.uniqueOperations, icon: Clock },
              { label: 'Tempo Total', value: `${Math.floor(summary.totalDuration / 60)}h ${Math.round(summary.totalDuration % 60)}min`, icon: Clock },
            ].map(m => (
              <div key={m.label} className="bg-slate-50 rounded-lg px-3 py-2 text-center">
                <m.icon className="w-4 h-4 mx-auto text-slate-400 mb-1" />
                <p className="text-xs text-slate-500">{m.label}</p>
                <p className="text-base font-bold text-slate-800">{m.value}</p>
              </div>
            ))}
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div className="text-center py-12 text-slate-400">Carregando...</div>
        ) : rows.length === 0 ? (
          <div className="text-center py-12 text-slate-400">
            <UserSearch className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p>Nenhum registro de produção encontrado para os filtros selecionados.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50">
                  <TableHead className="w-[110px]">Data</TableHead>
                  <TableHead className="w-[90px]">Horário</TableHead>
                  {!selectedEmployeeId && <TableHead>Colaborador</TableHead>}
                  <TableHead>Lote</TableHead>
                  <TableHead>Operação</TableHead>
                  <TableHead>Etapa</TableHead>
                  <TableHead className="text-right">Qtde</TableHead>
                  <TableHead className="text-right">Duração</TableHead>
                  <TableHead>Observações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupedByDate.map(([day, dayRows]) => (
                  <React.Fragment key={day}>
                    {/* Separador de dia */}
                    <TableRow className="bg-blue-50/50 border-t-2 border-blue-100">
                      <TableCell
                        colSpan={selectedEmployeeId ? 8 : 9}
                        className="font-bold text-blue-800 text-sm py-2"
                      >
                        {format(new Date(day + 'T00:00:00'), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
                        <span className="ml-2 text-blue-400 font-normal">
                          ({dayRows.reduce((s, r) => s + (r.log.quantity || 0), 0)} peças • {dayRows.length} registros)
                        </span>
                      </TableCell>
                    </TableRow>
                    {dayRows.map((r, i) => (
                      <TableRow key={i} className="hover:bg-slate-50">
                        <TableCell className="text-xs text-slate-500">
                          {r.log.date ? format(new Date(r.log.date + 'T00:00:00'), 'dd/MM') : '—'}
                        </TableCell>
                        <TableCell className="text-xs font-mono font-medium text-slate-700">
                          {r.timestamp ? format(new Date(r.timestamp), 'HH:mm:ss') : '—'}
                        </TableCell>
                        {!selectedEmployeeId && (
                          <TableCell className="font-medium text-sm">
                            {r.employee?.name || '—'}
                            {r.employee?.role && (
                              <p className="text-xs text-slate-400">{r.employee.role}</p>
                            )}
                          </TableCell>
                        )}
                        <TableCell className="font-mono font-semibold text-sm text-slate-700">
                          {r.batch?.code || '—'}
                        </TableCell>
                        <TableCell className="text-sm">{r.operation?.name || '—'}</TableCell>
                        <TableCell>
                          {r.operation?.process_stage && (
                            <Badge variant="outline" className="text-xs capitalize">{r.operation.process_stage}</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-sm">{r.log.quantity || 0}</TableCell>
                        <TableCell className="text-right text-xs text-slate-500">
                          {r.log.duration_minutes ? `${r.log.duration_minutes.toFixed(0)} min` : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-slate-400 max-w-[200px] truncate" title={r.log.notes || ''}>
                          {r.log.notes || '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </React.Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}