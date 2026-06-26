import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AlertCircle, CheckCircle, Clock, Package, AlertTriangle, Bell, Mail, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

const ACTION_TYPES = {
  eta_overdue: { icon: AlertTriangle, bg: 'bg-red-50', color: 'text-red-600', label: 'ETA Overdue' },
  material_arrived: { icon: Package, bg: 'bg-emerald-50', color: 'text-emerald-600', label: 'Materials Arrived' },
  po_pending: { icon: Clock, bg: 'bg-amber-50', color: 'text-amber-600', label: 'PO Pending' },
  incomplete_order: { icon: AlertCircle, bg: 'bg-amber-50', color: 'text-amber-600', label: 'Incomplete Order' },
};

export default function PurchasingActionItems({ onActionClick }) {
  const queryClient = useQueryClient();
  const [dismissedIds, setDismissedIds] = useState(new Set());

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['materialOrders-actions'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 200),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materials-actions'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 1000),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-actions'],
    queryFn: () => base44.entities.Quote.list('-created_date', 200),
  });

  const { data: actionPins = [] } = useQuery({
    queryKey: ['actionPins-purchasing'],
    queryFn: () => base44.entities.ActionPin.filter({ is_active: true }),
  });

  const notifyScheduling = useMutation({
    mutationFn: async (materialOrderIds) => {
      return await base44.functions.invoke('notifySchedulingMaterialsArrived', { material_order_ids: materialOrderIds });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders-actions'] });
      toast.success(`Notified scheduling for ${data.data?.notifiedCount || 0} orders`);
    },
  });

  const actions = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const items = [];

    // ETA Overdue
    materialOrders.forEach(po => {
      if (po.status === 'Complete') return;
      const poMaterials = materials.filter(m => m.material_order_id === po.id);
      const overdueMaterials = poMaterials.filter(m => {
        if (m.source !== 'Online' || !m.eta) return false;
        const etaDate = new Date(m.eta);
        return !isNaN(etaDate) && etaDate < today;
      });

      if (overdueMaterials.length > 0) {
        const quote = quotes.find(q => q.quote_number === po.order_number);
        items.push({
          id: `eta-${po.id}`,
          type: 'eta_overdue',
          priority: 'high',
          title: `ETA Overdue - ${po.order_number}`,
          description: `${overdueMaterials.length} material${overdueMaterials.length > 1 ? 's' : ''} past ETA`,
          customer: po.customer_name,
          quote,
          materialOrder: po,
          timestamp: po.created_date,
        });
      }
    });

    // Materials Arrived (not yet notified)
    materialOrders.forEach(po => {
      if (po.materials_arrived_date && !po.materials_completion_notified) {
        const quote = quotes.find(q => q.quote_number === po.order_number);
        items.push({
          id: `arrived-${po.id}`,
          type: 'material_arrived',
          priority: 'medium',
          title: `Materials Arrived - ${po.order_number}`,
          description: `Arrived on ${format(new Date(po.materials_arrived_date), 'MMM d, yyyy')}`,
          customer: po.customer_name,
          quote,
          materialOrder: po,
          timestamp: po.materials_arrived_date,
          action: {
            label: 'Notify Scheduling',
            icon: Bell,
            materialOrderId: po.id,
          },
        });
      }
    });

    // Incomplete Orders
    materialOrders.forEach(po => {
      if (po.status === 'Incomplete') {
        const poMaterials = materials.filter(m => m.material_order_id === po.id);
        const missingInfo = poMaterials.filter(m => !m.material || !m.sku || !(m.unit_price > 0));

        if (missingInfo.length > 0) {
          const quote = quotes.find(q => q.quote_number === po.order_number);
          items.push({
            id: `incomplete-${po.id}`,
            type: 'incomplete_order',
            priority: 'medium',
            title: `Incomplete Order - ${po.order_number}`,
            description: `${missingInfo.length} item${missingInfo.length > 1 ? 's' : ''} missing info`,
            customer: po.customer_name,
            quote,
            materialOrder: po,
            timestamp: po.created_date,
          });
        }
      }
    });

    // Action Pins for purchasing
    actionPins
      .filter(pin => pin.target_roles?.includes('po_orderer') || pin.target_roles?.length === 0)
      .forEach(pin => {
        const quote = quotes.find(q => q.id === pin.quote_id);
        items.push({
          id: `pin-${pin.id}`,
          type: 'po_pending',
          priority: 'low',
          title: pin.message,
          description: `Pinned by ${pin.pinned_by_name}`,
          customer: pin.quote_customer_name,
          quote,
          actionPin: pin,
          timestamp: pin.created_date,
        });
      });

    return items
      .filter(item => !dismissedIds.has(item.id))
      .sort((a, b) => {
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
          return priorityOrder[a.priority] - priorityOrder[b.priority];
        }
        return new Date(b.timestamp) - new Date(a.timestamp);
      });
  }, [materialOrders, materials, quotes, actionPins, dismissedIds, notifyScheduling]);

  const dismissAction = (id) => {
    setDismissedIds(prev => new Set(prev).add(id));
  };

  const groupedActions = useMemo(() => {
    return {
      high: actions.filter(a => a.priority === 'high'),
      medium: actions.filter(a => a.priority === 'medium'),
      low: actions.filter(a => a.priority === 'low'),
    };
  }, [actions]);

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <AlertCircle className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Action Items</h3>
        {actions.length > 0 && (
          <Badge variant="secondary" className="ml-auto">
            {actions.length}
          </Badge>
        )}
      </div>

      {actions.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">No action items</p>
      ) : (
        <ScrollArea className="h-[400px] pr-3">
          <div className="space-y-3">
            {groupedActions.high.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-red-600 mb-2">High Priority</p>
                <div className="space-y-2">
                  {groupedActions.high.map(item => (
                    <ActionItemCard
                      key={item.id}
                      item={item}
                      onDismiss={() => dismissAction(item.id)}
                      onActionClick={onActionClick}
                      isActionLoading={notifyScheduling.isPending}
                      onNotifyScheduling={(orderId) => notifyScheduling.mutate([orderId])}
                    />
                  ))}
                </div>
              </div>
            )}

            {groupedActions.medium.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-amber-600 mb-2">Medium Priority</p>
                <div className="space-y-2">
                  {groupedActions.medium.map(item => (
                    <ActionItemCard
                      key={item.id}
                      item={item}
                      onDismiss={() => dismissAction(item.id)}
                      onActionClick={onActionClick}
                      isActionLoading={notifyScheduling.isPending}
                      onNotifyScheduling={(orderId) => notifyScheduling.mutate([orderId])}
                    />
                  ))}
                </div>
              </div>
            )}

            {groupedActions.low.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Low Priority</p>
                <div className="space-y-2">
                  {groupedActions.low.map(item => (
                    <ActionItemCard
                      key={item.id}
                      item={item}
                      onDismiss={() => dismissAction(item.id)}
                      onActionClick={onActionClick}
                      isActionLoading={notifyScheduling.isPending}
                      onNotifyScheduling={(orderId) => notifyScheduling.mutate([orderId])}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      )}
    </Card>
  );
}

function ActionItemCard({ item, onDismiss, onActionClick, isActionLoading, onNotifyScheduling }) {
  const config = ACTION_TYPES[item.type] || ACTION_TYPES['po_pending'];
  const Icon = config.icon;

  return (
    <div className={`p-3 rounded-lg border ${config.bg} space-y-2`}>
      <div className="flex items-start gap-2">
        <div className={`p-1.5 rounded ${config.bg} mt-0.5`}>
          <Icon className={`w-3.5 h-3.5 ${config.color}`} />
        </div>
        <div className="flex-1 min-w-0">
          <p className={`text-xs font-semibold ${config.color}`}>{config.label}</p>
          <p className="text-sm font-medium truncate">{item.title}</p>
          <p className="text-xs text-muted-foreground">
            {item.customer} · {item.quote?.quote_number}
          </p>
          <p className="text-xs text-muted-foreground mt-1">{item.description}</p>
        </div>
        <button onClick={() => onDismiss(item.id)} className="text-muted-foreground hover:text-foreground">
          <CheckCircle className="w-3.5 h-3.5" />
        </button>
      </div>

      {item.action && (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1"
            onClick={() => onNotifyScheduling?.(item.action.materialOrderId)}
            disabled={isActionLoading}
          >
            <item.action.icon className="w-3 h-3" />
            {item.action.label}
          </Button>
          {item.quote && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs gap-1"
              onClick={() => onActionClick?.(item.quote.id)}
            >
              <ExternalLink className="w-3 h-3" />
              View Quote
            </Button>
          )}
        </div>
      )}

      {!item.action && item.quote && (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-xs gap-1 w-full"
          onClick={() => onActionClick?.(item.quote.id)}
        >
          <ExternalLink className="w-3 h-3" />
          View Quote
        </Button>
      )}
    </div>
  );
}