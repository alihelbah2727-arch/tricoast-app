import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Timer, Package, Clock, CheckCircle, User, ChevronRight } from 'lucide-react';
import ErrorBoundary from '@/components/common/ErrorBoundary';
import TimerDisplay from '@/components/cronometro/TimerDisplay';

const STATUS_STYLES = {
  produzindo: { pill: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500 animate-pulse', label: 'Produzindo' },
  paralisada: { pill: 'bg-amber-100 text-amber-800',     dot: 'bg-amber-400',                 label: 'Paralisada' },
  concluida:  { pill: 'bg-blue-100 text-blue-800',       dot: 'bg-blue-500',                  label: 'Concluída'  },
  a_iniciar:  { pill: 'bg-slate-100 text-slate-500',     dot: 'bg-slate-300',                 label: 'À Iniciar'  },
};
const DEFAULT_STATUS_STYLE = { pill: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400', label: '—' };

function formatDuration(ms) {
  if (!ms || isNaN(ms)) return '0s';
  const totalSecs = Math.floor(ms / 1000);
  const m = Math.floor(totalSecs / 60);
  const s = totalSecs % 60;
  if (m === 0) return `${s}s`;
  return `${m}min ${s}s`;
}

function safeFormatDate(timestamp) {
  try {
    if (!timestamp) return null;
    const d = new Date(timestamp);
    if (isNaN(d.getTime())) return null;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} às ${hh}:${min}`;
  } catch { return null; }
}

function CronometroInner() {
  const queryClient = useQueryClient();
  const today = new Date().toLocaleDateString('en-CA');

  const [selectedBatch, setSelectedBatch] = useState(null);
  const [selectedOperator, setSelectedOperator] = useState(null);
  const [selectedOpIds, setSelectedOpIds] = useState([]);
  const [lastMeasurements, setLastMeasurements] = useState({});
  const [opFilter, setOpFilter] = useState('todas');
  const [timerRunning, setTimerRunning] = useState(false);

  const { data: currentUser, isLoading: loadingUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me(),
  });

  const selectedCompanyId = currentUser?.selected_company_id || null;

  const { data: batches = [], isLoading: loadingBatches } = useQuery({
    queryKey: ['batches_active', selectedCompanyId],
    queryFn: () => base44.entities.Batch.filter({ status: 'in_production', company_id: selectedCompanyId }),
    enabled: !!selectedCompanyId,
  });

  const { data: allProducts = [], isLoading: loadingProducts } = useQuery({
    queryKey: ['products', selectedCompanyId],
    queryFn: () => base44.entities.Product.filter({ company_id: selectedCompanyId }),
    enabled: !!selectedCompanyId,
  });

  const { data: allArticles = [], isLoading: loadingArticles } = useQuery({
    queryKey: ['articles_all'],
    queryFn: () => base44.entities.Article.list(),
    enabled: !!selectedCompanyId,
  });

  const { data: allOperations = [], isLoading: loadingOps } = useQuery({
    queryKey: ['operations_all'],
    queryFn: () => base44.entities.Operation.list(),
    enabled: !!selectedCompanyId,
  });

  const { data: allEmployees = [], isLoading: loadingEmps } = useQuery({
    queryKey: ['employees_all', selectedCompanyId],
    queryFn: () => base44.entities.Employee.filter({ company_id: selectedCompanyId }),
    enabled: !!selectedCompanyId,
  });

  const { data: allContractors = [], isLoading: loadingContractors } = useQuery({
    queryKey: ['contractors_all', selectedCompanyId],
    queryFn: () => base44.entities.Contractor.filter({ company_id: selectedCompanyId }),
    enabled: !!selectedCompanyId,
  });

  const { data: allWorkSessions = [], isLoading: loadingSessions } = useQuery({
    queryKey: ['work_sessions_working', today],
    queryFn: () => base44.entities.WorkSession.filter({ status: 'working', date: today }),
    enabled: !!selectedCompanyId,
    refetchInterval: timerRunning ? false : 15000,
  });

  const { data: productionLogs = [], isLoading: loadingLogs } = useQuery({
    queryKey: ['productionLogs_cronometro'],
    queryFn: () => base44.entities.ProductionLog.list('-date', 2000),
    enabled: !!selectedCompanyId,
  });

  const isLoadingData = loadingUser || !selectedCompanyId || loadingBatches || loadingOps || loadingEmps || loadingContractors || loadingSessions || loadingLogs || loadingArticles;

  const createLogMutation = useMutation({
    mutationFn: (data) => base44.entities.ProductionLog.create(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['productionLogs'] }),
  });

  // Filtra sessões da empresa
  const companyWorkerIds = new Set([
    ...allEmployees.map(e => e.id),
    ...allContractors.map(c => c.id),
  ]);
  const activeSessions = allWorkSessions.filter(s => companyWorkerIds.has(s.employee_id));

  const allWorkers = [
    ...allEmployees.map(e => ({ ...e, workerType: 'employee' })),
    ...allContractors.map(c => ({ ...c, workerType: 'contractor' })),
  ];

  const activeOperators = selectedBatch
    ? activeSessions
        .map(session => {
          const worker = allWorkers.find(w => w.id === session.employee_id);
          if (!worker) return null;
          const batchTasks = (session.active_tasks || []).filter(t => t.batch_id === selectedBatch.id);
          return { emp: worker, session, batchTasks };
        })
        .filter(Boolean)
    : [];

  const getLastLog = (batchId, opId, empId) =>
    productionLogs
      .filter(l => l.batch_id === batchId && l.operation_id === opId && l.employee_id === empId)
      .sort((a, b) => new Date(b.timestamp || b.created_date) - new Date(a.timestamp || a.created_date))[0] || null;

  const toggleOpSelection = (opId) =>
    setSelectedOpIds(prev =>
      prev.includes(opId) ? prev.filter(id => id !== opId) : [...prev, opId]
    );

  // Callback vindo do TimerDisplay quando o usuário confirma a quantidade
  const handleTimerStop = async (elapsed, quantities) => {
    const now = new Date();
    const durationPerOp = elapsed / Math.max(selectedOpIds.length, 1);
    const durationMinutesPerOp = durationPerOp / 1000 / 60;

    for (const opId of selectedOpIds) {
      const qty = parseInt(quantities[opId]) || 0;
      await createLogMutation.mutateAsync({
        batch_id: selectedBatch.id,
        operation_id: opId,
        employee_id: selectedOperator.emp.id,
        quantity: qty,
        duration_minutes: durationMinutesPerOp,
        date: today,
        timestamp: now.toISOString(),
        notes: `Cronômetro: ${formatDuration(durationPerOp)}${selectedOpIds.length > 1 ? ` (${selectedOpIds.length} ops)` : ''}`
      });
    }

    const newMeasurements = { ...lastMeasurements };
    selectedOpIds.forEach(opId => {
      newMeasurements[opId] = { durationMs: durationPerOp, quantity: parseInt(quantities[opId]) || 0, timestamp: now };
    });
    setLastMeasurements(newMeasurements);
  };

  const handleSelectBatch = (batch) => {
    setSelectedBatch(batch);
    setSelectedOperator(null);
    setSelectedOpIds([]);
    setLastMeasurements({});
    setOpFilter('todas');
  };

  const handleSelectOperator = (op) => {
    setSelectedOperator(op);
    setSelectedOpIds([]);
    setLastMeasurements({});
  };

  // IDs de operações do lote
  const batchProduct = selectedBatch ? allProducts.find(p => p.id === selectedBatch.product_id) : null;
  const batchArticle = selectedBatch?.vinculo_type === 'artigo'
    ? allArticles.find(a => a.id === selectedBatch.article_id)
    : null;
  const batchOperationIds = selectedBatch ? Array.from(new Set([
    ...(batchProduct?.operations_config || []).map(o => o.operation_id).filter(Boolean),
    ...(batchArticle?.operations || []).map(o => o.operation_id).filter(Boolean),
    ...[].concat.apply([], activeSessions.map(s =>
      (s.active_tasks || []).filter(t => t.batch_id === selectedBatch.id).map(t => t.operation_id)
    )),
    ...productionLogs.filter(l => l.batch_id === selectedBatch.id).map(l => l.operation_id),
  ])) : [];

  const batchOpsStatus = batchOperationIds.map(opId => {
    const op = allOperations.find(o => o.id === opId) || null;
    const totalLogged = productionLogs
      .filter(l => l.batch_id === selectedBatch?.id && l.operation_id === opId)
      .reduce((sum, l) => sum + (Number(l.quantity) || 0), 0);
    const target = selectedBatch?.quantity || 0;
    const isActivelyWorked = activeSessions.some(s =>
      (s.active_tasks || []).some(t => t.batch_id === selectedBatch?.id && t.operation_id === opId)
    );
    const hasAnyLog = productionLogs.some(l => l.batch_id === selectedBatch?.id && l.operation_id === opId);
    let status;
    if (target > 0 && totalLogged >= target) status = 'concluida';
    else if (isActivelyWorked) status = 'produzindo';
    else if (!hasAnyLog) status = 'a_iniciar';
    else status = 'paralisada';
    return { opId, op, totalLogged, target, status };
  });

  const filteredBatchOps = opFilter === 'todas' ? batchOpsStatus : batchOpsStatus.filter(o => o.status === opFilter);

  const operatorOps = selectedOperator
    ? (() => {
        const taskOps = (selectedOperator.batchTasks || [])
          .map(t => allOperations.find(o => o.id === t.operation_id))
          .filter(Boolean);
        if (taskOps.length > 0) return taskOps;
        return batchOperationIds.map(id => allOperations.find(o => o.id === id)).filter(Boolean);
      })()
    : [];

  if (isLoadingData) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
        <p className="text-slate-500 text-sm">Carregando cronômetro...</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
          <Timer className="w-8 h-8 text-emerald-600" />
          Cronômetro de Produção
        </h1>
        <p className="text-slate-500 mt-1">Selecione o lote, o operador e as operações a cronometrar.</p>
      </div>

      {/* 1. Seleção de lote */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">1. Selecione o Lote</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {batches.length === 0 && (
            <p className="text-slate-400 col-span-3 text-center py-8">Nenhum lote em produção.</p>
          )}
          {batches.map(batch => {
            const product = allProducts.find(p => p.id === batch.product_id);
            const isSelected = selectedBatch?.id === batch.id;
            return (
              <button
                key={batch.id}
                type="button"
                onClick={() => handleSelectBatch(batch)}
                className={`text-left p-4 rounded-xl border-2 transition-all ${
                  isSelected ? 'border-emerald-500 bg-emerald-50 shadow-md' : 'border-slate-200 bg-white hover:border-emerald-300 hover:shadow-sm'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Package className="w-4 h-4 text-emerald-600" />
                  <span className="font-bold text-slate-900">{batch.code}</span>
                  {isSelected && <Badge className="bg-emerald-600 text-white text-xs ml-auto">Selecionado</Badge>}
                </div>
                {product && <p className="text-sm text-slate-500">{product.name}</p>}
                <p className="text-xs text-slate-400 mt-1">{batch.quantity} unidades</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1.5 Status das Operações do Lote */}
      {selectedBatch && batchOpsStatus.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Operações do Lote</p>
          <div className="flex gap-2 mb-3 flex-wrap">
            {[
              { key: 'todas',     label: 'Todas',      count: batchOpsStatus.length,                                       color: 'bg-slate-100 text-slate-700'    },
              { key: 'produzindo',label: 'Produzindo', count: batchOpsStatus.filter(o => o.status==='produzindo').length,  color: 'bg-emerald-100 text-emerald-800' },
              { key: 'paralisada',label: 'Paralisadas',count: batchOpsStatus.filter(o => o.status==='paralisada').length,  color: 'bg-amber-100 text-amber-800'    },
              { key: 'concluida', label: 'Concluídas', count: batchOpsStatus.filter(o => o.status==='concluida').length,   color: 'bg-blue-100 text-blue-800'      },
              { key: 'a_iniciar', label: 'À Iniciar',  count: batchOpsStatus.filter(o => o.status==='a_iniciar').length,   color: 'bg-slate-100 text-slate-500'    },
            ].map(f => (
              <button
                key={f.key}
                type="button"
                onClick={() => setOpFilter(f.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border-2 transition-all ${
                  opFilter === f.key ? 'border-slate-400 shadow-sm scale-105' : 'border-transparent'
                } ${f.color}`}
              >
                {f.label} <span className="ml-1 opacity-70">({f.count})</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredBatchOps.length === 0 && (
              <p className="text-slate-400 text-sm py-4 col-span-2">Nenhuma operação nesta categoria.</p>
            )}
            {filteredBatchOps.map(({ opId, op, totalLogged, target, status }) => {
              const pct = target > 0 ? Math.min(100, Math.round((totalLogged / target) * 100)) : 0;
              const st = STATUS_STYLES[status] || DEFAULT_STATUS_STYLE;
              return (
                <div key={opId} className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-slate-900 text-sm truncate">{op?.name || opId}</p>
                      <p className="text-xs text-slate-400 capitalize">{op?.process_stage} · {op?.machine_type}</p>
                    </div>
                    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${st.pill}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                      {st.label}
                    </span>
                  </div>
                  {target > 0 && (
                    <div>
                      <div className="flex justify-between text-xs text-slate-500 mb-1">
                        <span>{totalLogged} / {target} un.</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            status === 'concluida' ? 'bg-blue-500' : status === 'produzindo' ? 'bg-emerald-500' : status === 'a_iniciar' ? 'bg-slate-300' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Seleção de operador */}
      {selectedBatch && (
        <div>
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">2. Selecione o Operador Ativo</p>
          {activeOperators.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
              Nenhum operador com ponto ativo trabalhando neste lote no momento.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeOperators.map(({ emp, session, batchTasks }) => {
                const isSelected = selectedOperator?.emp.id === emp.id;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => handleSelectOperator({ emp, session, batchTasks })}
                    className={`text-left p-4 rounded-xl border-2 transition-all ${
                      isSelected ? 'border-blue-500 bg-blue-50 shadow-md' : 'border-slate-200 bg-white hover:border-blue-300 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-sm flex-shrink-0">
                        {(emp.name || '??').substring(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{emp.name}</p>
                        <p className="text-xs text-slate-400">{emp.role}</p>
                      </div>
                      {isSelected && <Badge className="bg-blue-600 text-white text-xs">Selecionado</Badge>}
                    </div>
                    <div className="flex items-center gap-1 mt-2">
                      <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <p className="text-xs text-emerald-700 font-medium">
                        {(batchTasks || []).length > 0 ? `${batchTasks.length} operação(ões) ativa(s)` : 'Ponto ativo'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. Seleção de operações */}
      {selectedOperator && (
        <div>
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
            3. Selecione as Operações a Cronometrar
            {selectedOpIds.length > 1 && (
              <span className="ml-2 text-amber-600 normal-case font-normal">
                · Tempo será dividido entre {selectedOpIds.length} operações
              </span>
            )}
          </p>
          <Card>
            <CardContent className="p-0">
              <div className="divide-y divide-slate-100">
                {operatorOps.length === 0 && (
                  <p className="text-slate-400 text-sm p-6 text-center">Nenhuma operação encontrada para este operador.</p>
                )}
                {operatorOps.map(op => {
                  const isSelected = selectedOpIds.includes(op.id);
                  const lastLog = getLastLog(selectedBatch.id, op.id, selectedOperator.emp.id);
                  const lastM = lastMeasurements[op.id];
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => toggleOpSelection(op.id)}
                      className={`w-full text-left px-6 py-4 transition-colors flex items-center justify-between gap-4 ${
                        isSelected ? 'bg-blue-50 border-l-4 border-blue-500' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                          isSelected ? 'bg-blue-500 border-blue-500' : 'border-slate-300'
                        }`}>
                          {isSelected && <CheckCircle className="w-3.5 h-3.5 text-white" />}
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900">{op.name}</span>
                          <p className="text-xs text-slate-400 capitalize mt-0.5">{op.process_stage} · {op.machine_type}</p>
                          {lastM ? (
                            <p className="text-xs text-emerald-700 mt-1 font-medium">
                              Última: {lastM.quantity} un. em {formatDuration(lastM.durationMs)}
                            </p>
                          ) : lastLog ? (
                            <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                              <Clock className="w-3 h-3" />
                              <span>
                                {safeFormatDate(lastLog.timestamp || lastLog.created_date)
                                  ? `${safeFormatDate(lastLog.timestamp || lastLog.created_date)} · ` : ''}
                                {lastLog.quantity} un.
                              </span>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400 mt-1 italic">Nenhuma medição ainda</p>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 flex-shrink-0" />
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Cronômetro */}
      {selectedOperator && selectedBatch && selectedOpIds.length > 0 && (
        <TimerDisplay
          key={`${selectedOperator?.emp?.id}-${selectedOpIds.join(',')}`}
          selectedOpIds={selectedOpIds}
          allOperations={allOperations}
          selectedOperator={selectedOperator}
          selectedBatch={selectedBatch}
          onStop={handleTimerStop}
          onRunningChange={setTimerRunning}
        />
      )}


    </div>
  );
}

export default function Cronometro() {
  return (
    <ErrorBoundary>
      <CronometroInner />
    </ErrorBoundary>
  );
}