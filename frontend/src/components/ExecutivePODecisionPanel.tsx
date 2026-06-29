import React, { useState } from 'react';
import type { PurchaseOrderDraft } from '../types/supplyChain';
import { CheckCircle, XCircle, FileText, Truck, ArrowRight, ShieldCheck } from 'lucide-react';

interface Props {
  poDraft: PurchaseOrderDraft;
  onApprove?: (po: PurchaseOrderDraft) => void;
  onClose?: () => void;
}

export default function ExecutivePODecisionPanel({ poDraft, onApprove, onClose }: Props) {
  const [status, setStatus] = useState<'DRAFT' | 'APPROVED' | 'REJECTED'>(poDraft.status);

  const handleApprove = () => {
    setStatus('APPROVED');
    if (onApprove) onApprove({ ...poDraft, status: 'APPROVED' });
  };

  const handleReject = () => {
    setStatus('REJECTED');
  };

  return (
    <div className="bg-gradient-to-br from-gray-900 via-gray-900 to-emerald-950/40 border border-emerald-500/30 rounded-2xl p-6 shadow-2xl space-y-6 my-6 text-white backdrop-blur-md">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xl font-bold text-white">Panel de Decisión Ejecutiva</h3>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                status === 'APPROVED' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' :
                status === 'REJECTED' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40' :
                'bg-amber-500/20 text-amber-400 border border-amber-500/40'
              }`}>
                {status === 'APPROVED' ? 'ORDEN APROBADA' : status === 'REJECTED' ? 'ORDEN RECHAZADA' : 'BORRADOR SUGERIDO (IA)'}
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Recomendación prescriptiva de reabastecimiento basada en Punto de Reorden y Algoritmo Dijkstra
            </p>
          </div>
        </div>
        <div className="text-right">
          <span className="text-xs text-gray-400 block">Número de Orden</span>
          <span className="font-mono text-lg font-bold text-emerald-400">{poDraft.poNumber}</span>
        </div>
      </div>

      {/* Spec Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-3.5">
          <span className="text-xs text-gray-400 block font-medium">SKU / Artículo</span>
          <span className="text-sm font-semibold text-white block mt-1">{poDraft.skuName}</span>
          <span className="text-xs font-mono text-emerald-400">{poDraft.sku}</span>
        </div>

        <div className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-3.5">
          <span className="text-xs text-gray-400 block font-medium">Cantidad Sugerida</span>
          <span className="text-lg font-bold text-emerald-400 block mt-1">{poDraft.quantityToOrder.toLocaleString()} <span className="text-xs text-gray-300 font-normal">unidades</span></span>
        </div>

        <div className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-3.5">
          <span className="text-xs text-gray-400 block font-medium">Origen Recomendado (Dijkstra)</span>
          <span className="text-sm font-semibold text-white block mt-1 flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-emerald-400 shrink-0" />
            {poDraft.suggestedSourceNodeName}
          </span>
          <span className="text-xs text-gray-400">Lead time: {poDraft.estimatedLeadTimeDays} días</span>
        </div>

        <div className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-3.5">
          <span className="text-xs text-gray-400 block font-medium">Inversión Estimada Total</span>
          <span className="text-lg font-bold text-white block mt-1">${poDraft.totalEstimatedCost.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          <span className="text-[11px] text-gray-400">Flete red: ${poDraft.totalEstimatedCost.shippingCost.toFixed(2)}</span>
        </div>
      </div>

      {/* Route Breakdown */}
      <div className="bg-gray-950/60 border border-gray-800 rounded-xl p-4">
        <span className="text-xs text-emerald-400 font-bold uppercase tracking-wider block mb-2 flex items-center gap-1.5">
          <Truck className="w-4 h-4" /> Ruta de Transporte Logístico Mínima Resuelta
        </span>
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-300 font-mono">
          {poDraft.optimalRouteNodes.map((node, idx) => (
            <React.Fragment key={idx}>
              <span className={`px-2.5 py-1 rounded-md ${idx === 0 ? 'bg-emerald-900/40 text-emerald-300 border border-emerald-700/50' : idx === poDraft.optimalRouteNodes.length - 1 ? 'bg-blue-900/40 text-blue-300 border border-blue-700/50' : 'bg-gray-800 text-gray-300'}`}>
                {node}
              </span>
              {idx < poDraft.optimalRouteNodes.length - 1 && (
                <ArrowRight className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Technical Justification by AI */}
      <div className="bg-emerald-950/20 border border-emerald-500/20 rounded-xl p-4 space-y-2">
        <h4 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
          <FileText className="w-4 h-4" /> Justificación Técnica Prescriptiva (Inteligencia de Operaciones)
        </h4>
        <div className="text-xs text-gray-300 leading-relaxed whitespace-pre-line font-sans">
          {poDraft.technicalJustification}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <span className="text-xs text-gray-400">
          * Al aprobar, esta orden se transmite automáticamente al módulo de despacho e integración ERP.
        </span>
        <div className="flex items-center gap-3">
          {status === 'DRAFT' && (
            <>
              <button
                onClick={handleReject}
                className="px-4 py-2 bg-gray-800 hover:bg-rose-950/50 text-gray-300 hover:text-rose-400 border border-gray-700 hover:border-rose-500/50 rounded-xl text-sm font-semibold transition-all flex items-center gap-2"
              >
                <XCircle className="w-4 h-4" /> Rechazar PO
              </button>
              <button
                onClick={handleApprove}
                className="px-5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold rounded-xl text-sm shadow-lg shadow-emerald-900/40 transition-all flex items-center gap-2"
              >
                <CheckCircle className="w-4 h-4" /> Aprobar y Emitir Orden
              </button>
            </>
          )}
          {status === 'APPROVED' && (
            <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm bg-emerald-950/60 border border-emerald-500/40 px-4 py-2 rounded-xl">
              <CheckCircle className="w-5 h-5" /> Orden Transmitida Exitosamente
            </div>
          )}
          {onClose && (
            <button onClick={onClose} className="px-3 py-2 text-gray-400 hover:text-white text-xs">Cerrar</button>
          )}
        </div>
      </div>
    </div>
  );
}
