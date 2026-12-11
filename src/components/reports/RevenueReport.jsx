import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FileSpreadsheet, FileText, DollarSign, Package, TrendingUp, Calendar } from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { collectAllPages } from '@/lib/kpiPaging';

const PERIOD_OPTIONS = [
  { value: 'hoje', label: 'Hoje' },
  { value: 'ontem', label: 'Ontem' },
  { value: '7dias', label: '7 dias' },
  { value: 'mes_atual', label: 'Este Mês' },
  { value: 'mes_anterior', label: 'Mês Anterior' },
  { value: 'ano_atual', label: 'Este Ano' },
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
  if (period === 'ano_atual') {
    const start = `${now.getFullYear()}-01-01`;
    const end = today;
    return { start, end };
  }
  if (period === 'personalizado') return { start: customStart || today, end: customEnd || today };
  return { start: today, end: today };
}

function formatBRL(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
}

function formatDateBR(dateStr) {
  if (!dateStr) return '—';
  try {
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  } catch { return dateStr; }
}

export default function RevenueReport({ companyId }) {
  const now = new Date();
  const todayStr = toLocalDateStr(now);
  const [period, setPeriod] = useState('mes_atual');
  const [customStart, setCustomStart] = useState(todayStr);
  const [customEnd, setCustomEnd] = useState(todayStr);

  const { start, end } = getPeriodDates(period, customStart, customEnd);

  // The report looks every logged batch, client and product up by id, so each
  // collection is walked page by page instead of stopping at the first page.
  const { data: batches = [] } = useQuery({
    queryKey: ['batches'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Batch.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const { data: clients = [] } = useQuery({
    queryKey: ['clients'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Client.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Product.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const { data: articles = [] } = useQuery({
    queryKey: ['articles-all'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getAllArticles', {});
      return res.data?.articles || [];
    },
  });

  const { data: operations = [] } = useQuery({
    queryKey: ['operations-all'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getAllOperations', {});
      return res.data?.operations || [];
    },
  });

  const { data: productionLogs = [], isLoading } = useQuery({
    queryKey: ['productionLogs'],
    queryFn: () => base44.entities.ProductionLog.list('-date', 5000),
  });

  // IDs das operações de Revisão Final (peça acabada)
  const revisaoFinalOpIds = useMemo(() => {
    return new Set(
      operations
        .filter(op => op?.name?.toLowerCase().trim() === 'revisão final')
        .map(op => op.id)
    );
  }, [operations]);

  // Filtrar logs de peças acabadas no período
  const filteredLogs = useMemo(() => {
    return productionLogs.filter(log => {
      if (!revisaoFinalOpIds.has(log.operation_id)) return false;
      const logDate = log.date || (log.timestamp ? toLocalDateStr(new Date(log.timestamp)) : null);
      if (!logDate) return false;
      return logDate >= start && logDate <= end;
    });
  }, [productionLogs, revisaoFinalOpIds, start, end]);

  // Agrupar por lote
  const revenueByBatch = useMemo(() => {
    const map = new Map();
    for (const log of filteredLogs) {
      const batch = batches.find(b => b.id === log.batch_id);
      if (!batch) continue;
      const pricePerPiece = batch.price_per_piece || 0;
      const qty = Number(log.quantity) || 0;
      const existing = map.get(log.batch_id) || {
        batch_id: log.batch_id,
        batch_code: batch.code,
        batch_quantity: batch.quantity || 0,
        price_per_piece: pricePerPiece,
        client_id: batch.client_id,
        product_id: batch.product_id,
        article_id: batch.article_id,
        vinculo_type: batch.vinculo_type,
        finished_pieces: 0,
        revenue: 0,
        log_dates: [],
      };
      existing.finished_pieces += qty;
      existing.revenue += qty * pricePerPiece;
      existing.log_dates.push(log.date || toLocalDateStr(new Date(log.timestamp)));
      map.set(log.batch_id, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredLogs, batches]);

  const totals = useMemo(() => {
    const totalPieces = revenueByBatch.reduce((s, r) => s + r.finished_pieces, 0);
    const totalRevenue = revenueByBatch.reduce((s, r) => s + r.revenue, 0);
    return { totalPieces, totalRevenue };
  }, [revenueByBatch]);

  const getClientName = (clientId) => clients.find(c => c.id === clientId)?.company_name || '—';
  const getProductName = (item) => {
    if (item.vinculo_type === 'artigo') {
      return articles.find(a => a.id === item.article_id)?.name || '—';
    }
    return products.find(p => p.id === item.product_id)?.name || '—';
  };

  const exportToCSV = () => {
    const headers = ['Lote', 'Cliente', 'Produto/Artigo', 'Qtd. Lote', 'Peças Acabadas', 'Preço/Peça', 'Receita', 'Período'];
    const rows = revenueByBatch.map(r => [
      r.batch_code,
      getClientName(r.client_id),
      getProductName(r),
      r.batch_quantity,
      r.finished_pieces,
      r.price_per_piece.toFixed(2),
      r.revenue.toFixed(2),
      `${formatDateBR(start)} a ${formatDateBR(end)}`,
    ]);
    const csv = [headers.join(','), ...rows.map(row => row.map(c => `"${c}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `relatorio_receita_${start}_${end}.csv`;
    link.click();
  };

  const exportToPDF = async () => {
    const element = document.getElementById('revenue-report-content');
    if (!element) return;
    const canvas = await html2canvas(element, { scale: 2, logging: false, useCORS: true });
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('l', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    pdf.save(`relatorio_receita_${start}_${end}.pdf`);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-row items-center justify-between flex-wrap gap-3">
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-600" />
              Relatório de Receita (Faturamento)
            </CardTitle>
            <div className="flex gap-2">
              <Button onClick={exportToCSV} variant="outline" size="sm" disabled={revenueByBatch.length === 0}>
                <FileSpreadsheet className="w-4 h-4 mr-2" />
                CSV
              </Button>
              <Button onClick={exportToPDF} variant="outline" size="sm" disabled={revenueByBatch.length === 0}>
                <FileText className="w-4 h-4 mr-2" />
                PDF
              </Button>
            </div>
          </div>

          {/* Filtros de período */}
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label className="text-xs text-slate-500 mb-1 block">Período</Label>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
              >
                {PERIOD_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            {period === 'personalizado' && (
              <>
                <div>
                  <Label className="text-xs text-slate-500 mb-1 block">De</Label>
                  <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="w-40" />
                </div>
                <div>
                  <Label className="text-xs text-slate-500 mb-1 block">Até</Label>
                  <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="w-40" />
                </div>
              </>
            )}
            <div className="text-sm text-slate-500 flex items-center gap-1.5 ml-auto">
              <Calendar className="w-4 h-4" />
              {formatDateBR(start)} a {formatDateBR(end)}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <div id="revenue-report-content" className="p-4 space-y-4">
          {/* Cards de resumo */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
              <div className="flex items-center gap-2 text-emerald-700 mb-1">
                <DollarSign className="w-4 h-4" />
                <span className="text-xs font-semibold uppercase">Receita Total</span>
              </div>
              <p className="text-2xl font-bold text-emerald-900">{formatBRL(totals.totalRevenue)}</p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <div className="flex items-center gap-2 text-blue-700 mb-1">
                <Package className="w-4 h-4" />
                <span className="text-xs font-semibold uppercase">Peças Acabadas</span>
              </div>
              <p className="text-2xl font-bold text-blue-900">{totals.totalPieces.toLocaleString('pt-BR')}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="flex items-center gap-2 text-slate-700 mb-1">
                <TrendingUp className="w-4 h-4" />
                <span className="text-xs font-semibold uppercase">Lotes Faturados</span>
              </div>
              <p className="text-2xl font-bold text-slate-900">{revenueByBatch.length}</p>
            </div>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12">
              <div className="w-8 h-8 border-4 border-slate-200 border-t-emerald-600 rounded-full animate-spin" />
            </div>
          ) : revenueByBatch.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <Package className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p>Nenhuma peça acabada registrada no período selecionado.</p>
              <p className="text-xs mt-1">A receita é calculada com base nos registros da operação "Revisão Final".</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Lote</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Produto/Artigo</TableHead>
                    <TableHead className="text-right">Qtd. Lote</TableHead>
                    <TableHead className="text-right">Peças Acabadas</TableHead>
                    <TableHead className="text-right">Preço/Peça</TableHead>
                    <TableHead className="text-right">Receita</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {revenueByBatch.map((row) => (
                    <TableRow key={row.batch_id}>
                      <TableCell className="font-mono font-medium">{row.batch_code}</TableCell>
                      <TableCell>{getClientName(row.client_id)}</TableCell>
                      <TableCell className="text-sm">{getProductName(row)}</TableCell>
                      <TableCell className="text-right">{row.batch_quantity}</TableCell>
                      <TableCell className="text-right font-medium">{row.finished_pieces}</TableCell>
                      <TableCell className="text-right">{row.price_per_piece > 0 ? formatBRL(row.price_per_piece) : '—'}</TableCell>
                      <TableCell className="text-right font-bold text-emerald-700">{formatBRL(row.revenue)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-slate-50 border-t-2 border-slate-300">
                    <TableCell colSpan={4} className="font-bold text-right">TOTAL:</TableCell>
                    <TableCell className="text-right font-bold">{totals.totalPieces}</TableCell>
                    <TableCell></TableCell>
                    <TableCell className="text-right font-bold text-emerald-700 text-lg">
                      {formatBRL(totals.totalRevenue)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}