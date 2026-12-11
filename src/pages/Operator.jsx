import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/lib/useCurrentUser';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Play, Pause, Square, Clock, AlertCircle, ChevronRight, Wrench, User, BarChart2, Building2, ClipboardList, Shuffle } from 'lucide-react';
import OperatorResultsModal from '@/components/operator/OperatorResultsModal';
import ErrorBoundary from '@/components/common/ErrorBoundary';
import OperatorSurveysModal from '@/components/operator/OperatorSurveysModal';
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import ProductionMilestoneAlert from '@/components/operator/ProductionMilestoneAlert';
import AlternarMaquinaDialog from '@/components/operator/AlternarMaquinaDialog';
import MachineSlotPanel from '@/components/operator/MachineSlotPanel';
import DailyGoalBanner from '@/components/operator/DailyGoalBanner';
import PauseReasonDialog from '@/components/operator/PauseReasonDialog';
import { collectAllPages } from '@/lib/kpiPaging';

// Reference lists and production logs are read whole — page by page with the
// cursor — so a larger collection is never silently cut short.
const readAll = (entity) => collectAllPages((cursor, pageSize) => entity.list({
  limit: pageSize,
  ...(cursor ? { cursor } : {}),
})).then((result) => result.items);

export default function Operator() {
  const queryClient = useQueryClient();
  const [currentTime, setCurrentTime] = useState(new Date());

  // Step 1: Identificação
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');

  // Step 2: Setup de trabalho
  const [selectedMachine, setSelectedMachine] = useState('');
  // Lista de entradas: [{ batchId, chosenOps }]
  const [batchEntries, setBatchEntries] = useState([{ batchId: '', chosenOps: [] }]);
  const [opSearches, setOpSearches] = useState(['']); // busca de operação por entrada

  // Production entry dialog
  const [isEntryDialogOpen, setIsEntryDialogOpen] = useState(false);
  const [productionEntries, setProductionEntries] = useState({});
  const [pendingAction, setPendingAction] = useState(null);
  const [pauseChoiceOpen, setPauseChoiceOpen] = useState(false); // pergunta: informar produção ao pausar?
  const [pauseReason, setPauseReason] = useState('');
  const [pauseNote, setPauseNote] = useState('');
  const [activeMilestone, setActiveMilestone] = useState(null); // 50 | 80 | 100
  const [shownMilestones, setShownMilestones] = useState(new Set()); // milestones já exibidos nesta sessão

  const [machineSearch, setMachineSearch] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [selectedWorkerType, setSelectedWorkerType] = useState(null);

  // Unidade operacional
  const [selectedUnitId, setSelectedUnitId] = useState(null); // null = usar unidade do colaborador
  const [showUnitDialog, setShowUnitDialog] = useState(false);
  const [pendingUnitId, setPendingUnitId] = useState(null);
  const [showSurveys, setShowSurveys] = useState(false);

  // Alternância de máquinas
  const [showAlternarDialog, setShowAlternarDialog] = useState(false);
  const [alternarEntries, setAlternarEntries] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [showDailyGoalBanner, setShowDailyGoalBanner] = useState(false);
  const [dailyGoalBannerShown, setDailyGoalBannerShown] = useState(false); // exibir só uma vez por sessão

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // --- QUERIES ---
  // Shared auth state — one app-wide user request instead of a per-page /me call.
  const { user: currentUser } = useCurrentUser();

  const { data: companies = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: () => readAll(base44.entities.Company),
    staleTime: 10 * 60 * 1000,
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => base44.entities.Employee.filter({ status: 'ativo' }),
    staleTime: 5 * 60 * 1000,
  });

  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors'],
    queryFn: () => base44.entities.Contractor.filter({ status: 'ativo' }),
    staleTime: 5 * 60 * 1000,
  });

  const { data: allBatches = [] } = useQuery({
    queryKey: ['batches'],
    queryFn: () => base44.entities.Batch.filter({ status: 'in_production' }),
    staleTime: 2 * 60 * 1000,
  });

  const { data: allOperations = [] } = useQuery({
    queryKey: ['operations'],
    queryFn: () => readAll(base44.entities.Operation),
    staleTime: 10 * 60 * 1000,
  });

  const { data: allProducts = [] } = useQuery({
    queryKey: ['products'],
    queryFn: () => readAll(base44.entities.Product),
    staleTime: 10 * 60 * 1000,
  });

  const { data: allArticles = [] } = useQuery({
    queryKey: ['articles'],
    queryFn: () => readAll(base44.entities.Article),
    staleTime: 10 * 60 * 1000,
  });

  const { data: machines = [] } = useQuery({
    queryKey: ['machines'],
    queryFn: () => base44.entities.Machine.filter({ status: 'active' }),
    staleTime: 10 * 60 * 1000,
  });

  const { data: shifts = [] } = useQuery({
    queryKey: ['shifts'],
    queryFn: () => readAll(base44.entities.Shift),
    staleTime: 10 * 60 * 1000,
  });

  const { data: machineTypes = [] } = useQuery({
    queryKey: ['machineTypes'],
    queryFn: () => readAll(base44.entities.MachineType),
    staleTime: 10 * 60 * 1000,
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ['workSessions', selectedEmployee],
    queryFn: () => base44.entities.WorkSession.filter({
      employee_id: selectedEmployee,
      date: new Date().toISOString().split('T')[0],
      status: { $ne: 'finished' }
    }),
    enabled: !!selectedEmployee,
    staleTime: 30 * 1000,
  });

  // Todas as sessões ativas hoje (para bloquear máquinas em uso)
  const { data: allActiveSessions = [] } = useQuery({
    queryKey: ['workSessions-active-today', selectedEmployee],
    queryFn: () => base44.entities.WorkSession.filter({
      date: new Date().toISOString().split('T')[0],
      status: { $ne: 'finished' },
      // The selected collaborator's own session is excluded by the read itself;
      // only other workers' sessions are needed to mark machines in use.
      ...(selectedEmployee ? { employee_id: { $ne: selectedEmployee } } : {})
    }),
    staleTime: 30 * 1000,
    refetchInterval: 30 * 1000,
  });

  const localToday = new Date().toLocaleDateString('en-CA');

  const { data: timeRecords = [] } = useQuery({
    queryKey: ['timeRecords', selectedEmployee, localToday],
    queryFn: () => base44.entities.TimeRecord.filter({
      employee_id: selectedEmployee,
      type: 'entrada',
      timestamp: { $gte: `${localToday}T00:00:00` }
    }),
    enabled: !!selectedEmployee && selectedWorkerType === 'employee',
    staleTime: 2 * 60 * 1000,
  });

  const { data: productionLogs = [] } = useQuery({
    queryKey: ['productionLogs'],
    queryFn: () => readAll(base44.entities.ProductionLog),
    staleTime: 2 * 60 * 1000,
  });

  // Unidade efetiva: se selecionou manualmente, usar essa; senão usar a do colaborador ou empresa do usuário
  const selectedWorker = employees.find(e => e.id === selectedEmployee);
  const defaultUnitId = selectedWorker?.company_id || currentUser?.selected_company_id;
  const effectiveUnitId = selectedUnitId || defaultUnitId;

  // Filtrar lotes pela unidade efetiva
  const batches = effectiveUnitId
    ? allBatches.filter(b => (b.productive_unit_id || b.company_id) === effectiveUnitId)
    : allBatches;

  // Filtrar máquinas pela unidade efetiva
  const filteredMachinesByUnit = effectiveUnitId
    ? machines.filter(m => !m.company_id || m.company_id === effectiveUnitId)
    : machines;

  const activeSession = sessions[0];

  // Máquinas em uso por outras sessões ativas hoje (excluindo a sessão do próprio colaborador)
  const machinesInUse = useMemo(() => {
    const map = {};
    allActiveSessions
      .forEach(s => {
        const worker = [...employees, ...contractors].find(w => w.id === s.employee_id);
        const workerName = worker?.name || 'outro colaborador';
        (s.active_tasks || []).forEach(task => {
          if (task.machine_id) map[task.machine_id] = workerName;
        });
      });
    return map;
  }, [allActiveSessions, selectedEmployee, employees, contractors]);
  const hasClockedIn = selectedWorkerType === 'contractor' ? true : timeRecords.length > 0;

  // --- HELPERS ---
  const getRemainingQty = (batchId, opId) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return 0;
    const produced = productionLogs
      .filter(l => l.batch_id === batchId && l.operation_id === opId)
      .reduce((acc, l) => acc + (l.quantity || 0), 0);
    return Math.max(0, batch.quantity - produced);
  };

  const MAX_OPS = 10;

  const getAvailableOps = (entryIdx) => {
    const entry = batchEntries[entryIdx];
    if (!entry?.batchId) return [];
    const batch = batches.find(b => b.id === entry.batchId);
    if (!batch) return [];

    let opIds = [];
    if (batch.vinculo_type === 'artigo' && batch.article_id) {
      const article = allArticles.find(a => a.id === batch.article_id);
      opIds = (article?.operations || []).filter(op => op.operation_id).map(op => op.operation_id);
    } else {
      const product = allProducts.find(p => p.id === batch.product_id);
      if (product?.operations_config?.length > 0) {
        opIds = product.operations_config.sort((a, b) => (a.order || 0) - (b.order || 0)).map(oc => oc.operation_id);
      } else {
        opIds = allOperations.map(o => o.id);
      }
    }

    const chosenIds = new Set(entry.chosenOps.map(o => o.id));
    return opIds
      .map(id => allOperations.find(o => o.id === id))
      .filter(op => op && !chosenIds.has(op.id) && getRemainingQty(entry.batchId, op.id) > 0);
  };

  const addBatchEntry = () => {
    setBatchEntries(prev => [...prev, { batchId: '', chosenOps: [] }]);
    setOpSearches(prev => [...prev, '']);
  };

  const removeBatchEntry = (idx) => {
    setBatchEntries(prev => prev.filter((_, i) => i !== idx));
    setOpSearches(prev => prev.filter((_, i) => i !== idx));
  };

  const updateBatchEntryBatch = (idx, batchId) => {
    setBatchEntries(prev => prev.map((e, i) => i === idx ? { batchId, chosenOps: [] } : e));
  };

  const moveToChosen = (entryIdx, op) => {
    setBatchEntries(prev => prev.map((e, i) => {
      if (i !== entryIdx || e.chosenOps.length >= MAX_OPS) return e;
      return { ...e, chosenOps: [...e.chosenOps, op] };
    }));
    setOpSearches(prev => prev.map((s, i) => i === entryIdx ? '' : s));
  };

  const moveToAvailable = (entryIdx, op) => {
    setBatchEntries(prev => prev.map((e, i) =>
      i === entryIdx ? { ...e, chosenOps: e.chosenOps.filter(o => o.id !== op.id) } : e
    ));
  };

  // --- MUTATIONS ---
  const createSessionMutation = useMutation({
    mutationFn: (data) => base44.entities.WorkSession.create(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workSessions'] })
  });

  const updateSessionMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.WorkSession.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workSessions'] })
  });

  const createLogMutation = useMutation({
    mutationFn: (data) => base44.entities.ProductionLog.create(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['productionLogs'] })
  });

  const updateBatchMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Batch.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['batches'] })
  });

  // --- HANDLERS ---
  const handleStartSession = () => {
    const validEntries = batchEntries.filter(e => e.batchId && e.chosenOps.length > 0);
    if (!selectedEmployee || !selectedMachine || validEntries.length === 0) return;
    const now = new Date();
    const isManualNum = selectedMachine.startsWith('manual_num_');
    const machineNumber = selectedMachine === 'manual' ? '0' : (isManualNum ? selectedMachine.replace('manual_num_', '') : null);
    const tasks = validEntries.flatMap(entry =>
      entry.chosenOps.map(op => ({
        batch_id: entry.batchId,
        operation_id: op.id,
        machine_id: (!isManualNum && selectedMachine !== 'manual') ? selectedMachine : null,
        is_manual: selectedMachine === 'manual' || isManualNum,
        machine_number: machineNumber,
        start_time: now.toISOString(),
        slot_index: 0
      }))
    );

    setShownMilestones(new Set());
    createSessionMutation.mutate({
      employee_id: selectedEmployee,
      date: now.toLocaleDateString('en-CA'),
      start_time: now.toISOString(),
      status: 'working',
      events: [{ type: 'start', timestamp: now.toISOString() }],
      total_pause_duration: 0,
      active_tasks: tasks
    });
  };

  const initiatePauseOrStop = (action) => {
  const initialEntries = {};
  (activeSession?.active_tasks || []).filter(t => !t.suspended_at).forEach((task, idx) => {
     initialEntries[idx] = 0;
  });
  setProductionEntries(initialEntries);
  setPendingAction(action);
  if (action === 'pause') {
     setPauseReason('');
     setPauseNote('');
     setPauseChoiceOpen(true);
  } else {
     // Encerrar: sempre pede produção
     setIsEntryDialogOpen(true);
  }
  };

  // Pausa direta sem informar produção (será computada depois)
  const handlePauseWithoutProduction = async () => {
     const now = new Date();
     const reasonObj = pauseReason ? { reason: pauseReason } : {};
     const noteObj = pauseNote ? { note: pauseNote } : {};
     setPauseChoiceOpen(false);
     await updateSessionMutation.mutateAsync({
       id: activeSession.id,
       data: {
         status: 'paused',
         events: [...(activeSession.events || []), { type: 'pause', timestamp: now.toISOString(), ...reasonObj, ...noteObj }]
       }
     });
   };

  const confirmProductionEntry = async () => {
    if (isSubmitting) return; // evita duplo disparo
    setIsSubmitting(true);
    const now = new Date();
    const THREE_MINUTES_MS = 3 * 60 * 1000;

    // Usa apenas tarefas do slot ativo (não suspensas)
    const activeTasks = (activeSession?.active_tasks || []).filter(t => !t.suspended_at);
    const isRevisaoFinal = (op) => op?.name?.toLowerCase().trim() === 'revisão final';

    // ── Trava: impede lançar quantidade acima do total em aberto do lote+operação ──
    for (let i = 0; i < activeTasks.length; i++) {
      const task = activeTasks[i];
      const quantity = parseInt(productionEntries[i] || 0);
      if (quantity > 0) {
        const remaining = getRemainingQty(task.batch_id, task.operation_id);
        if (quantity > remaining) {
          const op = allOperations.find(o => o.id === task.operation_id);
          const batch = batches.find(b => b.id === task.batch_id);
          alert(`Quantidade inválida!\n\n"${op?.name}" no lote ${batch?.code} tem apenas ${remaining} unidade(s) em aberto. Você tentou registrar ${quantity}.`);
          setIsSubmitting(false);
          return;
        }
        if (remaining === 0) {
          const op = allOperations.find(o => o.id === task.operation_id);
          const batch = batches.find(b => b.id === task.batch_id);
          alert(`Operação já concluída!\n\n"${op?.name}" no lote ${batch?.code} já atingiu 100% da quantidade. Não é possível registrar mais peças.`);
          setIsSubmitting(false);
          return;
        }
      }
    }

    // ── Calcular tempo trabalhado NESTE PERÍODO (desde o último start/resume) ──
    const sessionEvents = activeSession.events || [];
    let currentPeriodStartMs = null;
    for (const ev of sessionEvents) {
      if (ev.type === 'start' || ev.type === 'resume') {
        currentPeriodStartMs = new Date(ev.timestamp).getTime();
      } else if (ev.type === 'pause' || ev.type === 'stop') {
        currentPeriodStartMs = null;
      }
    }
    const periodMs = currentPeriodStartMs ? (now.getTime() - currentPeriodStartMs) : 0;
    const periodMinutes = periodMs / 1000 / 60;
    const periodMinutesPerTask = activeTasks.length > 0 ? periodMinutes / activeTasks.length : 0;

    // ── Validação de meta: alerta se lançamento > 200% da meta do período ──
    for (let i = 0; i < activeTasks.length; i++) {
      const task = activeTasks[i];
      const quantity = parseInt(productionEntries[i] || 0);
      if (quantity > 0) {
        const op = allOperations.find(o => o.id === task.operation_id);
        const hourlyTarget = op?.hourly_target;
        if (hourlyTarget && periodMinutesPerTask > 0) {
          const expectedQty = (hourlyTarget / 60) * periodMinutesPerTask;
          const limitQty = expectedQty * 2; // 200% da meta
          if (quantity > limitQty) {
            const batch = batches.find(b => b.id === task.batch_id);
            const expectedRounded = Math.round(expectedQty);
            const confirmou = window.confirm(
              `⚠️ Quantidade acima do esperado!\n\n"${op?.name}" no lote ${batch?.code}:\n• Meta para este período: ~${expectedRounded} un.\n• Você informou: ${quantity} un. (${Math.round((quantity / expectedQty) * 100)}% da meta)\n\nEsta quantidade está correta?`
            );
            if (!confirmou) {
              setIsSubmitting(false);
              return;
            }
          }
        }
      }
    }

    // ── Validação anti-duplicata: bloqueia se mesmo operador+operação+lote+quantidade nos últimos 3 min ──
    for (let i = 0; i < activeTasks.length; i++) {
      const task = activeTasks[i];
      const quantity = parseInt(productionEntries[i] || 0);
      if (quantity > 0) {
        const recentDuplicate = productionLogs.find(l =>
          l.employee_id === selectedEmployee &&
          l.operation_id === task.operation_id &&
          l.batch_id === task.batch_id &&
          l.quantity === quantity &&
          (now.getTime() - new Date(l.timestamp || l.created_date).getTime()) < THREE_MINUTES_MS
        );
        if (recentDuplicate) {
          const op = allOperations.find(o => o.id === task.operation_id);
          const batch = batches.find(b => b.id === task.batch_id);
          const minutosAtras = Math.round((now.getTime() - new Date(recentDuplicate.timestamp || recentDuplicate.created_date).getTime()) / 1000 / 60);
          const confirmou = window.confirm(
            `⚠️ Atenção!\n\nJá foi lançado ${quantity} unidade(s) de "${op?.name}" no lote ${batch?.code} há ${minutosAtras === 0 ? 'menos de 1 minuto' : `${minutosAtras} minuto(s)`}.\n\nEste novo lançamento realmente procede?`
          );
          if (!confirmou) {
            setIsSubmitting(false);
            return;
          }
        }
      }
    }

    for (let i = 0; i < activeTasks.length; i++) {
      const task = activeTasks[i];
      const op = allOperations.find(o => o.id === task.operation_id);
      const quantity = parseInt(productionEntries[i] || 0);
      if (quantity > 0 && isRevisaoFinal(op)) {
        const batch = batches.find(b => b.id === task.batch_id);
        const product = allProducts.find(p => p.id === batch?.product_id);
        const otherOpIds = (product?.operations_config || []).map(oc => oc.operation_id).filter(id => id !== task.operation_id);
        const hasOtherPending = otherOpIds.some(opId => getRemainingQty(task.batch_id, opId) > 0);
        if (hasOtherPending) {
          setIsSubmitting(false);
          alert('Não é possível registrar Revisão Final enquanto outras operações do lote não estiverem concluídas.');
          return;
        }
      }
    }

    // Calcular tempo total TRABALHADO (todos os segmentos, excluindo pausas)
    const events = activeSession.events || [];
    let totalWorkedMs = 0;
    let segmentStart = null;
    for (const ev of events) {
      if (ev.type === 'start' || ev.type === 'resume') {
        segmentStart = new Date(ev.timestamp).getTime();
      } else if ((ev.type === 'pause' || ev.type === 'stop') && segmentStart !== null) {
        totalWorkedMs += new Date(ev.timestamp).getTime() - segmentStart;
        segmentStart = null;
      }
    }
    if (activeSession.status === 'working' && segmentStart !== null) {
      totalWorkedMs += now.getTime() - segmentStart;
    }
    const durationMinutes = totalWorkedMs / 1000 / 60;
    const timePerTask = activeTasks.length > 0 ? durationMinutes / activeTasks.length : 0;

    // Criar logs apenas para as tarefas ATIVAS (não suspensas)
    for (let i = 0; i < activeTasks.length; i++) {
      const task = activeTasks[i];
      const quantity = parseInt(productionEntries[i] || 0);
      if (quantity > 0 || timePerTask > 0) {
        await createLogMutation.mutateAsync({
          batch_id: task.batch_id,
          operation_id: task.operation_id,
          employee_id: selectedEmployee,
          work_session_id: activeSession.id,
          machine_id: task.machine_id || null,
          quantity,
          duration_minutes: timePerTask,
          date: now.toLocaleDateString('en-CA'),
          timestamp: now.toISOString()
        });
      }
    }

    for (let i = 0; i < activeTasks.length; i++) {
      const task = activeTasks[i];
      const op = allOperations.find(o => o.id === task.operation_id);
      const quantity = parseInt(productionEntries[i] || 0);
      if (quantity > 0 && isRevisaoFinal(op)) {
        const batch = batches.find(b => b.id === task.batch_id);
        if (!batch) continue;
        const prevTotal = productionLogs
          .filter(l => l.batch_id === task.batch_id && l.operation_id === task.operation_id)
          .reduce((s, l) => s + (l.quantity || 0), 0);
        const newTotal = prevTotal + quantity;
        if (newTotal >= batch.quantity) {
          await updateBatchMutation.mutateAsync({
            id: task.batch_id,
            data: { current_stage: 'concluido', status: 'completed' }
          });
        }
      }
    }

    // ── Verificar milestones de progresso ──
    for (let i = 0; i < activeTasks.length; i++) {
      const task = activeTasks[i];
      const batch = batches.find(b => b.id === task.batch_id);
      if (!batch) continue;
      const prevProduced = productionLogs
        .filter(l => l.batch_id === task.batch_id && l.operation_id === task.operation_id)
        .reduce((s, l) => s + (l.quantity || 0), 0);
      const newProduced = prevProduced + parseInt(productionEntries[i] || 0);
      const pct = batch.quantity > 0 ? (newProduced / batch.quantity) * 100 : 0;
      const milestoneKey = `${task.batch_id}_${task.operation_id}`;
      const shown = shownMilestones;
      let hit = null;
      if (pct >= 100 && !shown.has(`${milestoneKey}_100`)) hit = 100;
      else if (pct >= 80 && !shown.has(`${milestoneKey}_80`)) hit = 80;
      else if (pct >= 50 && !shown.has(`${milestoneKey}_50`)) hit = 50;
      if (hit) {
        setActiveMilestone(hit);
        setShownMilestones(prev => new Set([...prev, `${milestoneKey}_${hit}`]));
        break;
      }
    }

    // ── Verificar meta diária (80%) ──
    if (!dailyGoalBannerShown) {
      // Total produzido hoje pelo operador (incluindo o que acabou de registrar)
      const todayStr = now.toISOString().split('T')[0];
      const todayLogsTotal = productionLogs
        .filter(l => l.employee_id === selectedEmployee && l.date === todayStr)
        .reduce((s, l) => s + (l.quantity || 0), 0);
      const justAdded = Object.values(productionEntries).reduce((s, v) => s + (parseInt(v) || 0), 0);
      const todayProducedTotal = todayLogsTotal + justAdded;

      // Meta diária = soma dos hourly_target das operações ativas × 8h (turno padrão)
      const DAILY_HOURS = 8;
      const dailyGoal = activeTasks.reduce((sum, task) => {
        const op = allOperations.find(o => o.id === task.operation_id);
        return sum + (op?.hourly_target ? op.hourly_target * DAILY_HOURS : 0);
      }, 0);

      if (dailyGoal > 0) {
        const pct = (todayProducedTotal / dailyGoal) * 100;
        if (pct >= 80 && pct < 100) {
          setShowDailyGoalBanner(true);
          setDailyGoalBannerShown(true);
        }
      }
    }

    const eventType = pendingAction === 'pause' ? 'pause' : 'stop';
    const newStatus = pendingAction === 'pause' ? 'paused' : 'finished';
    const pauseReasonObj = pendingAction === 'pause' && pauseReason ? { reason: pauseReason } : {};
    const pauseNoteObj = pendingAction === 'pause' && pauseNote ? { note: pauseNote } : {};

    await updateSessionMutation.mutateAsync({
      id: activeSession.id,
      data: {
        status: newStatus,
        end_time: pendingAction === 'stop' ? now.toISOString() : undefined,
        events: [...(activeSession.events || []), { type: eventType, timestamp: now.toISOString(), ...pauseReasonObj, ...pauseNoteObj }]
      }
    });

    setIsEntryDialogOpen(false);
    setPauseChoiceOpen(false);
    setPendingAction(null);
    setIsSubmitting(false);

    // Feedback de sucesso
    const totalQty = Object.values(productionEntries).reduce((sum, v) => sum + (parseInt(v) || 0), 0);
    if (totalQty > 0) {
      setSuccessMessage(`✓ Lançamento confirmado! ${totalQty} peça(s) registrada(s).`);
      setTimeout(() => setSuccessMessage(''), 4000);
    }
  };

  const handleResume = () => {
    if (!activeSession) return;
    const now = new Date();
    const lastPause = (activeSession.events || []).slice().reverse().find(e => e.type === 'pause');
    const pauseDuration = lastPause ? now.getTime() - new Date(lastPause.timestamp).getTime() : 0;
    updateSessionMutation.mutate({
      id: activeSession.id,
      data: {
        status: 'working',
        total_pause_duration: (activeSession.total_pause_duration || 0) + pauseDuration,
        events: [...(activeSession.events || []), { type: 'resume', timestamp: now.toISOString() }]
      }
    });
  };

  // ── HANDLER: Alternar Máquina ──
  const handleAlternarMaquina = async ({ skipProduction, productionEntries: entries, newTasks }) => {
    const now = new Date();

    // 1. Registrar produção do slot atual (se não pulou)
    if (!skipProduction) {
      const events = activeSession.events || [];
      let totalWorkedMs = 0;
      let segmentStart = null;
      for (const ev of events) {
        if (ev.type === 'start' || ev.type === 'resume') segmentStart = new Date(ev.timestamp).getTime();
        else if ((ev.type === 'pause' || ev.type === 'stop') && segmentStart !== null) {
          totalWorkedMs += new Date(ev.timestamp).getTime() - segmentStart;
          segmentStart = null;
        }
      }
      if (activeSession.status === 'working' && segmentStart !== null) {
        totalWorkedMs += now.getTime() - segmentStart;
      }
      // Subtrai tempo gasto em slots suspensos (aproximado: divide pelo nº de slots ativos)
      const activeSlotsNow = tasks.length > 0 ? 1 : 1;
      const durationMinutes = (totalWorkedMs / 1000 / 60) / activeSlotsNow;
      const timePerTask = tasks.length > 0 ? durationMinutes / tasks.length : 0;

      for (let i = 0; i < tasks.length; i++) {
        const task = tasks[i];
        const quantity = parseInt(entries[i] || 0);
        if (quantity > 0 || timePerTask > 0) {
          await createLogMutation.mutateAsync({
            batch_id: task.batch_id,
            operation_id: task.operation_id,
            employee_id: selectedEmployee,
            work_session_id: activeSession.id,
            quantity,
            duration_minutes: timePerTask,
            date: now.toISOString().split('T')[0],
            timestamp: now.toISOString()
          });
        }
      }
    }

    // 2. Suspender tarefas do slot atual e adicionar novo slot
    const nextSlotIndex = slotsCount; // 0-based, novo slot
    const updatedTasks = [
      ...allTasks.map(t => !t.suspended_at ? { ...t, suspended_at: now.toISOString() } : t),
      ...newTasks.map(t => ({ ...t, slot_index: nextSlotIndex }))
    ];

    await updateSessionMutation.mutateAsync({
      id: activeSession.id,
      data: {
        active_tasks: updatedTasks,
        events: [...(activeSession.events || []), { type: 'resume', timestamp: now.toISOString(), note: `slot_${nextSlotIndex}_start` }]
      }
    });

    setShowAlternarDialog(false);
    setAlternarEntries({});
  };

  // ── HANDLER: Reativar slot suspenso ──
  const handleReativarSlot = async (slotIdx) => {
    const now = new Date();
    // Suspende o slot ativo atual e reativa o slot escolhido
    const updatedTasks = allTasks.map(t => {
      const tSlot = t.slot_index ?? 0;
      if (!t.suspended_at) {
        // suspender ativo atual
        return { ...t, suspended_at: now.toISOString() };
      } else if (tSlot === slotIdx) {
        // reativar o slot escolhido
        const { suspended_at, ...rest } = t;
        return { ...rest, start_time: now.toISOString() };
      }
      return t;
    });

    await updateSessionMutation.mutateAsync({
      id: activeSession.id,
      data: {
        active_tasks: updatedTasks,
        events: [...(activeSession.events || []), { type: 'resume', timestamp: now.toISOString(), note: `slot_${slotIdx}_reactivate` }]
      }
    });
  };

  const getElapsedTime = () => {
    if (!activeSession) return "00:00:00";
    let end = currentTime.getTime();
    if (activeSession.status === 'paused') {
      const lastPause = (activeSession.events || []).slice().reverse().find(e => e.type === 'pause');
      if (lastPause) end = new Date(lastPause.timestamp).getTime();
    }
    const diff = end - new Date(activeSession.start_time).getTime() - (activeSession.total_pause_duration || 0);
    if (diff < 0) return "00:00:00";
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  };

  // Filtro por busca (colaboradores + terceiros)
  const allWorkers = [
    ...employees.map(e => ({ ...e, type: 'employee' })),
    ...contractors.map(c => ({ ...c, type: 'contractor' }))
  ];

  const filteredWorkers = allWorkers.filter(w =>
    w.name?.toLowerCase().includes(employeeSearch.toLowerCase()) ||
    w.accounting_code?.toLowerCase().includes(employeeSearch.toLowerCase())
  );

  const filteredMachines = machineSearch.trim()
    ? filteredMachinesByUnit.filter(m =>
        m.code?.toLowerCase().includes(machineSearch.toLowerCase()) ||
        m.model?.toLowerCase().includes(machineSearch.toLowerCase())
      )
    : [];

  const allTasks = activeSession?.active_tasks || [];
  // Tarefas do slot ativo (sem suspended_at) e tarefas suspensas
  const tasks = allTasks.filter(t => !t.suspended_at);
  const suspendedTasks = allTasks.filter(t => !!t.suspended_at);
  // Quantos slots distintos existem (por slot_index)
  const slotIndexes = [...new Set(allTasks.map(t => t.slot_index ?? 0))];
  const slotsCount = slotIndexes.length;

  // ── Meta diária para o banner ──
  const DAILY_HOURS = 8;
  const todayStr = new Date().toISOString().split('T')[0];
  const todayProducedTotal = productionLogs
    .filter(l => l.employee_id === selectedEmployee && l.date === todayStr)
    .reduce((s, l) => s + (l.quantity || 0), 0);
  const dailyGoalForBanner = tasks.reduce((sum, task) => {
    const op = allOperations.find(o => o.id === task.operation_id);
    return sum + (op?.hourly_target ? op.hourly_target * DAILY_HOURS : 0);
  }, 0);

  const selectedMachineInUse = selectedMachine && !selectedMachine.startsWith('manual') && !!machinesInUse[selectedMachine];
  const validEntries = batchEntries.filter(e => e.batchId && e.chosenOps.length > 0);
  const canStart = selectedEmployee && selectedMachine && selectedMachine !== 'digitar' && validEntries.length > 0 && !selectedMachineInUse;

  return (
    <ErrorBoundary>
    <div translate="no" className="max-w-5xl mx-auto space-y-4 pb-24 px-0 sm:px-0">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Área do Operador</h1>
        <p className="text-slate-500 mt-1">Identifique-se e configure seu trabalho.</p>
      </div>

      {/* Banner meta diária 80% */}
      {showDailyGoalBanner && (
        <DailyGoalBanner
          todayProduced={todayProducedTotal}
          dailyGoal={dailyGoalForBanner}
          onDismiss={() => setShowDailyGoalBanner(false)}
        />
      )}

      {/* Banner de sucesso */}
      {successMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white px-6 py-3 rounded-xl shadow-xl text-base font-semibold animate-bounce">
          {successMessage}
        </div>
      )}

      {/* CARD PRINCIPAL */}
      <Card className="border-none shadow-lg">
        <CardContent className="p-4 sm:p-6 space-y-6 sm:space-y-8">

          {/* ── IDENTIFICAÇÃO ── */}
          <div className="space-y-3">
            <Label className="text-base font-semibold flex items-center gap-2">
              <User className="w-4 h-4" /> Quem é você?
            </Label>
            <div className="flex flex-col gap-2 w-full">
              <Input
                placeholder="Buscar por nome ou código..."
                value={employeeSearch}
                onChange={e => setEmployeeSearch(e.target.value)}
                disabled={!!activeSession}
                className="w-full max-w-sm"
              />
              {selectedEmployee && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                    onClick={() => setShowResults(true)}
                  >
                    <BarChart2 className="w-4 h-4" />
                    Resultados
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className={`flex items-center gap-1.5 ${selectedUnitId ? 'border-blue-300 text-blue-700 hover:bg-blue-50' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                    onClick={() => { setPendingUnitId(null); setShowUnitDialog(true); }}
                  >
                    <Building2 className="w-4 h-4" />
                    <span className="truncate max-w-[120px]">{selectedUnitId
                      ? (companies.find(c => c.id === selectedUnitId)?.nome_fantasia || companies.find(c => c.id === selectedUnitId)?.razao_social || 'Unidade')
                      : 'Unidade'}</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-1.5 border-indigo-300 text-indigo-700 hover:bg-indigo-50"
                    onClick={() => setShowSurveys(true)}
                  >
                    <ClipboardList className="w-4 h-4" />
                    Pesquisas
                  </Button>
                </div>
              )}
            </div>
            {employeeSearch && !activeSession && (
              <div className="max-w-sm border border-slate-200 rounded-md bg-white shadow-sm max-h-44 overflow-y-auto">
                {filteredWorkers.map(worker => (
                  <button
                    key={worker.id}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 border-b border-slate-100 last:border-0 transition-colors ${selectedEmployee === worker.id ? 'bg-emerald-50 text-emerald-700 font-semibold' : ''}`}
                    onClick={() => {
                      setSelectedEmployee(worker.id);
                      setSelectedWorkerType(worker.type);
                      setEmployeeSearch(worker.name);
                    }}
                  >
                    <span className="font-medium">{worker.name}</span>
                    {worker.accounting_code && <span className="ml-2 text-xs text-slate-400">#{worker.accounting_code}</span>}
                    {worker.type === 'contractor' && <Badge className="ml-2 bg-purple-100 text-purple-700 text-[10px]">Terceiro</Badge>}
                  </button>
                ))}
                {filteredWorkers.length === 0 && (
                  <p className="px-4 py-3 text-sm text-slate-400">Nenhum colaborador/terceiro encontrado.</p>
                )}
              </div>
            )}
            {selectedEmployee && !activeSession && hasClockedIn && (
              <p className="text-sm text-emerald-600 font-medium flex items-center gap-2">
                ✓ {allWorkers.find(w => w.id === selectedEmployee)?.name}
                {selectedWorkerType === 'contractor' && <Badge className="bg-purple-100 text-purple-700 text-xs">Terceiro</Badge>}
              </p>
            )}
            {selectedEmployee && !activeSession && !hasClockedIn && selectedWorkerType === 'employee' && (
              <Alert className="max-w-sm bg-red-50 text-red-800 border-red-200">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  O colaborador selecionado não bateu ponto ainda. É necessário registrar o ponto de entrada antes de iniciar o trabalho.
                </AlertDescription>
              </Alert>
            )}
          </div>

          {selectedEmployee && (hasClockedIn || !!activeSession) && (
            <>
              {/* ── TIMER ── */}
              <div className="text-center space-y-2 py-4 border-y border-slate-100">
                <div className={`text-4xl sm:text-6xl font-mono font-bold tracking-wider ${
                  activeSession?.status === 'working' ? 'text-emerald-600' :
                  activeSession?.status === 'paused' ? 'text-amber-500' : 'text-slate-300'
                }`}>
                  {getElapsedTime()}
                </div>
                <div className="h-6 font-medium tracking-wide">
                  {activeSession?.status === 'working' && <span className="text-emerald-600 animate-pulse">EM PRODUÇÃO</span>}
                  {activeSession?.status === 'paused' && <span className="text-amber-500">PAUSADO</span>}
                  {!activeSession && <span className="text-slate-400">TURNO NÃO INICIADO</span>}
                </div>
              </div>

              {/* ── SESSÃO ATIVA: controles ── */}
              {activeSession && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:justify-center">
                    {activeSession.status === 'working' && (
                      <Button size="lg" variant="secondary" className="h-14 text-base bg-amber-100 text-amber-800 hover:bg-amber-200 border-amber-200" onClick={() => initiatePauseOrStop('pause')}>
                        <Pause className="w-5 h-5 mr-2 fill-current" /> Pausar
                      </Button>
                    )}
                    {activeSession.status === 'working' && slotsCount < 3 && (
                      <Button
                        size="lg"
                        variant="secondary"
                        className="h-14 text-base bg-blue-100 text-blue-800 hover:bg-blue-200 border-blue-200"
                        onClick={() => {
                          const init = {};
                          tasks.forEach((_, idx) => { init[idx] = 0; });
                          setAlternarEntries(init);
                          setShowAlternarDialog(true);
                        }}
                      >
                        <Shuffle className="w-5 h-5 mr-2" /> Alternar
                      </Button>
                    )}
                    {activeSession.status === 'paused' && (
                      <Button size="lg" className="col-span-2 h-14 text-lg bg-emerald-600 hover:bg-emerald-700" onClick={handleResume}>
                        <Play className="w-5 h-5 mr-2 fill-current" /> Retomar
                      </Button>
                    )}
                    <Button size="lg" variant="outline" className="col-span-2 h-14 text-base border-red-200 text-red-700 hover:bg-red-50" onClick={() => initiatePauseOrStop('stop')}>
                      <Square className="w-5 h-5 mr-2 fill-current" /> Encerrar Turno
                    </Button>
                  </div>

                  {/* Painel de slots alternados */}
                  <MachineSlotPanel
                    slots={allTasks}
                    machines={machines}
                    allOperations={allOperations}
                    batches={batches}
                    onActivate={handleReativarSlot}
                  />

                  {/* Tarefas ativas */}
                  <div>
                    <h3 className="font-semibold text-slate-700 mb-3">Operações em execução</h3>
                    <div className="space-y-2">
                      {tasks.map((task, idx) => {
                        const batch = batches.find(b => b.id === task.batch_id);
                        const op = allOperations.find(o => o.id === task.operation_id);
                        const machine = machines.find(m => m.id === task.machine_id);
                        const remaining = getRemainingQty(task.batch_id, task.operation_id);
                        const produced = batch ? batch.quantity - remaining : 0;
                        const pct = batch?.quantity > 0 ? Math.min(100, Math.round((produced / batch.quantity) * 100)) : 0;
                        const progressColor = pct >= 100 ? 'bg-emerald-500' : pct >= 80 ? 'bg-blue-500' : pct >= 50 ? 'bg-amber-500' : 'bg-slate-300';
                        return (
                          <div key={idx} className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2">
                            <div className="flex items-center justify-between">
                              <div>
                                <span className="font-bold text-slate-900">{op?.name}</span>
                                <span className="ml-2 text-sm text-slate-500">— Lote {batch?.code}</span>
                              </div>
                              <div className="flex items-center gap-2 text-sm">
                                <Badge variant="outline" className="border-slate-300">
                                  {task.is_manual ? (task.machine_number ? `Máq. ${task.machine_number}` : 'Manual') : (machine ? `${machine.code}` : 'Máquina')}
                                </Badge>
                                <Badge className="bg-orange-100 text-orange-700 border-orange-200">
                                  {remaining} em aberto
                                </Badge>
                              </div>
                            </div>
                            {batch?.quantity > 0 && (
                              <div className="space-y-1">
                                <div className="flex justify-between text-xs text-slate-500">
                                  <span>{produced} / {batch.quantity} un. produzidas</span>
                                  <span className={`font-semibold ${pct >= 100 ? 'text-emerald-600' : pct >= 80 ? 'text-blue-600' : pct >= 50 ? 'text-amber-600' : 'text-slate-400'}`}>{pct}%</span>
                                </div>
                                <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${progressColor}`}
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
                </div>
              )}

              {/* ── CONFIGURAÇÃO INICIAL (antes de iniciar) ── */}
              {!activeSession && (
                <div className="space-y-6">
                  {/* Máquina */}
                  <div className="space-y-3">
                    <Label className="text-base font-semibold flex items-center gap-2">
                      <Wrench className="w-4 h-4" /> Máquina ou Trabalho Manual
                    </Label>

                    <button
                      onClick={() => { setSelectedMachine('manual'); setMachineSearch(''); }}
                      className={`px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${selectedMachine === 'manual' ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 hover:border-slate-500'}`}
                    >
                      Trabalho Manual (Máq. 0)
                    </button>

                    <div className="max-w-sm">
                      <Input
                        placeholder="Digite o número ou nome da máquina..."
                        value={machineSearch}
                        onChange={e => {
                          setMachineSearch(e.target.value);
                          if (!e.target.value && selectedMachine !== 'manual') setSelectedMachine('');
                        }}
                      />
                      {machineSearch && filteredMachines.length > 0 && (
                      <div className="border border-slate-200 rounded-md bg-white shadow-sm max-h-44 overflow-y-auto mt-1">
                        {filteredMachines.map(m => {
                          const inUseBy = machinesInUse[m.id];
                          return (
                            <button
                              key={m.id}
                              onClick={() => { if (!inUseBy) { setSelectedMachine(m.id); setMachineSearch(`${m.code}${m.model ? ` · ${m.model}` : ''}`); } }}
                              disabled={!!inUseBy}
                              className={`w-full text-left px-4 py-3 border-b border-slate-100 last:border-0 transition-colors flex items-center justify-between ${inUseBy ? 'opacity-50 cursor-not-allowed bg-slate-50' : `hover:bg-slate-50 ${selectedMachine === m.id ? 'bg-emerald-50 text-emerald-700 font-semibold' : ''}`}`}
                            >
                              <div>
                                <span className="font-medium">{m.code}</span>
                                {m.model && <span className="ml-2 text-sm text-slate-400">{m.model}</span>}
                                {m.machine_type_id && (() => { const mt = machineTypes.find(t => t.id === m.machine_type_id); return mt ? <span className="ml-2 text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{mt.name}</span> : null; })()}
                              </div>
                              {inUseBy && <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">Em uso por {inUseBy}</span>}
                            </button>
                          );
                        })}
                      </div>
                      )}
                      {machineSearch && filteredMachines.length === 0 && (
                        <div className="border border-slate-200 rounded-md bg-white shadow-sm mt-1">
                          <button
                            onClick={() => setSelectedMachine(`manual_num_${machineSearch}`)}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors text-sm ${selectedMachine === `manual_num_${machineSearch}` ? 'bg-emerald-50 text-emerald-700 font-semibold' : ''}`}
                          >
                            Usar número <strong>"{machineSearch}"</strong>
                          </button>
                        </div>
                      )}
                    </div>

                    {selectedMachine && selectedMachine !== 'manual' && (
                      selectedMachineInUse ? (
                        <p className="text-sm text-red-600 font-medium flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4" />
                          Esta máquina já está em uso por <strong>{machinesInUse[selectedMachine]}</strong>.
                        </p>
                      ) : (
                        <p className="text-sm text-emerald-600 font-medium">
                          ✓ {
                            selectedMachine.startsWith('manual_num_')
                              ? `Máquina: ${selectedMachine.replace('manual_num_', '')}`
                              : `Máquina: ${machines.find(m => m.id === selectedMachine)?.code || ''}`
                          }
                        </p>
                      )
                    )}
                  </div>

                  {/* Lotes e Operações (multi-lote) */}
                  {selectedMachine && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <Label className="text-base font-semibold">Lotes e Operações</Label>
                        <Button
                          variant="outline"
                          size="sm"
                          className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                          onClick={addBatchEntry}
                        >
                          + Adicionar outro lote
                        </Button>
                      </div>

                      {batchEntries.map((entry, entryIdx) => {
                        const availOps = getAvailableOps(entryIdx);
                        const opSearch = opSearches[entryIdx] || '';
                        const filteredAvail = availOps.filter(op =>
                          !opSearch || op.name?.toLowerCase().includes(opSearch.toLowerCase())
                        );
                        return (
                          <div key={entryIdx} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold text-slate-600">
                                Lote {batchEntries.length > 1 ? `#${entryIdx + 1}` : ''}
                              </span>
                              {batchEntries.length > 1 && (
                                <button
                                  onClick={() => removeBatchEntry(entryIdx)}
                                  className="text-xs text-red-500 hover:text-red-700 font-medium"
                                >
                                  Remover
                                </button>
                              )}
                            </div>

                            <Select value={entry.batchId} onValueChange={(val) => updateBatchEntryBatch(entryIdx, val)}>
                              <SelectTrigger className="max-w-sm bg-white">
                                <SelectValue placeholder="Selecione o lote..." />
                              </SelectTrigger>
                              <SelectContent>
                                {batches.map(b => (
                                  <SelectItem key={b.id} value={b.id}>
                                    <span>{b.code}{b.product_type ? ` · ${b.product_type}` : ''} ({b.quantity} un.)</span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            {entry.batchId && (
                              <div className="space-y-2">
                                <Input
                                  placeholder="Buscar operação por nome..."
                                  value={opSearch}
                                  onChange={e => setOpSearches(prev => prev.map((s, i) => i === entryIdx ? e.target.value : s))}
                                  className="max-w-sm bg-white"
                                />
                                <div className="grid grid-cols-1 gap-3">
                                  {/* Disponíveis */}
                                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                                    <div className="bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                                      Disponíveis ({filteredAvail.length})
                                    </div>
                                    <div className="min-h-32 max-h-52 overflow-y-auto divide-y divide-slate-100">
                                      {filteredAvail.length === 0 && (
                                        <p className="text-center text-sm text-slate-400 py-6">
                                          {opSearch ? 'Nenhuma operação encontrada' : 'Nenhuma operação disponível'}
                                        </p>
                                      )}
                                      {filteredAvail.map(op => {
                                        const remaining = getRemainingQty(entry.batchId, op.id);
                                        const atLimit = entry.chosenOps.length >= MAX_OPS;
                                        return (
                                          <button
                                            key={op.id}
                                            onClick={() => { if (!atLimit) moveToChosen(entryIdx, op); }}
                                            disabled={atLimit}
                                            className={`w-full text-left px-3 py-2.5 transition-colors flex items-center justify-between group ${atLimit ? 'opacity-40 cursor-not-allowed' : 'hover:bg-emerald-50 active:bg-emerald-100'}`}
                                          >
                                            <div>
                                              <p className="text-sm font-medium text-slate-800">{op.name}</p>
                                              <p className="text-xs text-slate-400 capitalize">{op.process_stage} · {op.machine_type}</p>
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                              <Badge className="bg-orange-100 text-orange-700 border-orange-200 text-xs">{remaining} un.</Badge>
                                              <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-500" />
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  {/* Selecionadas */}
                                  <div className="border border-emerald-300 rounded-xl overflow-hidden bg-white">
                                    <div className="bg-emerald-50 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 flex items-center justify-between">
                                      <span>Vou executar ({entry.chosenOps.length}/{MAX_OPS})</span>
                                      {entry.chosenOps.length >= MAX_OPS && <span className="text-amber-600 font-semibold normal-case">Limite</span>}
                                    </div>
                                    <div className="min-h-32 max-h-52 overflow-y-auto divide-y divide-emerald-100">
                                      {entry.chosenOps.length === 0 && (
                                        <p className="text-center text-sm text-slate-400 py-6">Selecione ao lado →</p>
                                      )}
                                      {entry.chosenOps.map(op => {
                                        const remaining = getRemainingQty(entry.batchId, op.id);
                                        return (
                                          <div key={op.id} className="flex items-center justify-between px-3 py-2.5">
                                            <div className="flex-1 min-w-0">
                                              <p className="text-sm font-medium text-slate-800 truncate">{op.name}</p>
                                              <p className="text-xs text-slate-400 capitalize">{op.process_stage}</p>
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                                              <Badge className="bg-orange-100 text-orange-700 border-orange-200 text-xs">{remaining} un.</Badge>
                                              <button
                                                onClick={() => moveToAvailable(entryIdx, op)}
                                                className="h-7 w-7 flex items-center justify-center rounded-full bg-red-100 text-red-600 hover:bg-red-200 transition-colors text-base font-bold"
                                              >×</button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Botão iniciar */}
                  {selectedMachine && (
                    <div className="pt-2">
                      {!canStart && (
                        <p className="text-sm text-amber-600 mb-2">
                          {selectedMachineInUse ? `• Esta máquina está em uso por ${machinesInUse[selectedMachine]}` : ''}
                          {!selectedMachineInUse && validEntries.length === 0 ? '• Selecione ao menos um lote com operações' : ''}
                        </p>
                      )}
                      <Button
                        size="lg"
                        className="w-full h-14 text-lg bg-emerald-600 hover:bg-emerald-700 shadow-xl shadow-emerald-100"
                        disabled={!canStart || createSessionMutation.isPending}
                        onClick={handleStartSession}
                      >
                        <Play className="w-6 h-6 mr-2 fill-current" />
                        {createSessionMutation.isPending ? 'Iniciando...' : 'Iniciar Turno'}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {!selectedEmployee && (
            <div className="text-center py-10 text-slate-400">
              <Clock className="w-12 h-12 mx-auto mb-3 opacity-20" />
              <p>Digite seu nome ou código para começar.</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── ALERTA DE MILESTONE ── */}
      {activeMilestone && (
        <ProductionMilestoneAlert
          milestone={activeMilestone}
          onDismiss={() => setActiveMilestone(null)}
        />
      )}

      {/* ── DIALOG: Alternar Máquina ── */}
      <AlternarMaquinaDialog
        open={showAlternarDialog}
        onClose={() => setShowAlternarDialog(false)}
        currentTasks={tasks}
        currentProductionEntries={alternarEntries}
        onCurrentEntriesChange={setAlternarEntries}
        machines={machines}
        machineTypes={machineTypes}
        machinesInUse={machinesInUse}
        batches={allBatches}
        allOperations={allOperations}
        allProducts={allProducts}
        allArticles={allArticles}
        productionLogs={productionLogs}
        onConfirm={handleAlternarMaquina}
        slotsCount={slotsCount}
      />

      {/* ── MODAL: Pesquisas ── */}
      <OperatorSurveysModal
        open={showSurveys}
        onClose={() => setShowSurveys(false)}
        employee={selectedEmployee ? allWorkers.find(w => w.id === selectedEmployee) : null}
        allOperations={allOperations}
        companyId={effectiveUnitId}
      />

      {/* ── MODAL: Meus Resultados ── */}
      <OperatorResultsModal
        open={showResults}
        onClose={() => setShowResults(false)}
        employee={selectedEmployee ? { ...allWorkers.find(w => w.id === selectedEmployee), workerType: selectedWorkerType } : null}
        allOperations={allOperations}
      />

      {/* ── DIALOG: Unidade Operacional ── */}
      <Dialog open={showUnitDialog} onOpenChange={setShowUnitDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-blue-600" />
              Unidade Operacional
            </DialogTitle>
          </DialogHeader>
          {!pendingUnitId ? (
            <div className="py-2 space-y-2">
              <p className="text-sm text-slate-500 mb-3">Selecione a unidade produtiva onde você vai trabalhar:</p>
              {(() => {
                // Determinar o grupo da empresa do colaborador
                const workerCompany = companies.find(c => c.id === defaultUnitId);
                const workerMatrizId = workerCompany
                  ? (workerCompany.tipo === 'matriz' ? workerCompany.id : workerCompany.parent_company_id)
                  : null;
                let allowedCompanies = workerMatrizId
                  ? companies.filter(c =>
                      c.id === workerMatrizId ||
                      c.parent_company_id === workerMatrizId ||
                      c.id === defaultUnitId
                    )
                  : (defaultUnitId ? companies.filter(c => c.id === defaultUnitId) : []);
                // Fallback: se não achou nenhuma empresa no grupo, mostra todas
                if (allowedCompanies.length === 0) allowedCompanies = companies;
                return allowedCompanies;
              })().map(c => {
                const isDefault = c.id === defaultUnitId;
                const isActive = (selectedUnitId || defaultUnitId) === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      if (c.id === (selectedUnitId || defaultUnitId)) {
                        setShowUnitDialog(false);
                        return;
                      }
                      setPendingUnitId(c.id);
                    }}
                    className={`w-full text-left px-4 py-3 rounded-lg border transition-colors ${isActive ? 'border-blue-400 bg-blue-50 text-blue-800' : 'border-slate-200 hover:border-slate-400 hover:bg-slate-50'}`}
                  >
                    <p className="font-medium text-sm">{c.nome_fantasia || c.razao_social}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {c.tipo === 'matriz' ? 'Matriz' : 'Filial'}
                      {isDefault && <span className="ml-2 text-emerald-600 font-semibold">• Sua unidade</span>}
                      {isActive && !isDefault && <span className="ml-2 text-blue-600 font-semibold">• Selecionada</span>}
                    </p>
                  </button>
                );
              })}
              {selectedUnitId && (
                <button
                  onClick={() => { setSelectedUnitId(null); setBatchEntries([{ batchId: '', chosenOps: [] }]); setOpSearches(['']); setSelectedMachine(''); setMachineSearch(''); setShowUnitDialog(false); }}
                  className="w-full text-center text-xs text-slate-400 hover:text-red-500 mt-2 py-1 transition-colors"
                >
                  Voltar para minha unidade padrão
                </button>
              )}
            </div>
          ) : (
            <div className="py-4 space-y-4">
              <p className="text-sm text-slate-700">
                Tem certeza que deseja trocar para a unidade <strong>{companies.find(c => c.id === pendingUnitId)?.nome_fantasia || companies.find(c => c.id === pendingUnitId)?.razao_social}</strong>?
              </p>
              {activeSession ? (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  ⚠️ Você tem uma sessão ativa. Encerre o turno antes de trocar de unidade.
                </p>
              ) : (
                <p className="text-xs text-slate-500">Você visualizará os lotes em produção dessa unidade.</p>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setPendingUnitId(null)}>Cancelar</Button>
                <Button
                  className="bg-blue-600 hover:bg-blue-700"
                  disabled={!!activeSession}
                  onClick={() => {
                   setSelectedUnitId(pendingUnitId);
                   setBatchEntries([{ batchId: '', chosenOps: [] }]);
                   setOpSearches(['']);
                   setSelectedMachine('');
                   setMachineSearch('');
                   setPendingUnitId(null);
                   setShowUnitDialog(false);
                  }}
                >
                  Sim, trocar
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── DIALOG: Motivo da Pausa ── */}
      <PauseReasonDialog
        open={pauseChoiceOpen}
        onClose={() => setPauseChoiceOpen(false)}
        onPauseWithoutProduction={handlePauseWithoutProduction}
        onInformProduction={() => { setPauseChoiceOpen(false); setIsEntryDialogOpen(true); }}
        pauseReason={pauseReason}
        setPauseReason={setPauseReason}
        pauseNote={pauseNote}
        setPauseNote={setPauseNote}
        isPending={updateSessionMutation.isPending}
      />

      {/* ── DIALOG: Registrar Produção ── */}
      <Dialog open={isEntryDialogOpen} onOpenChange={setIsEntryDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Registrar Produção</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-5 overflow-y-auto flex-1">
            <Alert className="bg-blue-50 text-blue-800 border-blue-200">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                Informe quantas peças você produziu em cada operação desde o último registro.
              </AlertDescription>
            </Alert>
            {(activeSession?.active_tasks || []).filter(t => !t.suspended_at).map((task, idx) => {
              const batch = batches.find(b => b.id === task.batch_id);
              const op = allOperations.find(o => o.id === task.operation_id);
              const remaining = getRemainingQty(task.batch_id, task.operation_id);
              return (
                <div key={idx} className="space-y-2">
                  <Label className="font-semibold">{op?.name} <span className="font-normal text-slate-500">— Lote {batch?.code}</span></Label>
                  <div className="flex items-center gap-3">
                    <Input
                      type="number"
                      min="0"
                      max={remaining}
                      value={productionEntries[idx] ?? 0}
                      onChange={(e) => {
                        const val = Math.min(Number(e.target.value), remaining);
                        setProductionEntries(prev => ({ ...prev, [idx]: val }));
                      }}
                      className="w-28"
                    />
                    <span className="text-sm text-slate-500">de <strong>{remaining}</strong> unidades em aberto</span>
                  </div>
                </div>
              );
            })}
            {(activeSession?.active_tasks || []).filter(t => !t.suspended_at).length === 0 && (
              <p className="text-center text-slate-500 italic">Nenhuma tarefa ativa.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEntryDialogOpen(false)} disabled={isSubmitting}>Cancelar</Button>
            <Button onClick={confirmProductionEntry} disabled={isSubmitting}>
              {isSubmitting ? 'Registrando...' : `Confirmar e ${pendingAction === 'pause' ? 'Pausar' : 'Encerrar'}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </ErrorBoundary>
  );
}