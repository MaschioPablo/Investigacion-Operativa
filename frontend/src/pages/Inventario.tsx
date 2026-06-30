import { useState, useRef, useEffect } from 'react';
import { Settings, Zap, Loader, Package, Truck, ShieldAlert, Activity, Award, FileText, Plus, Trash2 } from 'lucide-react';
import Chart from 'chart.js/auto';
import ExportButton from '../components/ExportButton';
import { exportToPDF } from '../utils/pdfExport';
import { API_BASE } from '../config';
import type { InventoryModelType, EOQParams, QuantityDiscountParams, EPQParams, BackorderParams, ProbabilisticParams, PeriodicReviewParams, ABCXYZItemInput, ABCXYZItemResult, PurchaseOrderDraft } from '../types/supplyChain';
import ExecutivePODecisionPanel from '../components/ExecutivePODecisionPanel';

function parseInlineFormatting(text: string): React.ReactNode[] | string {
  const parts = fontSplitBold(text);
  return parts;
}

function fontSplitBold(text: string) {
  const parts = text.split(/\*\*([\s\S]*?)\*\*/g);
  if (parts.length > 1) {
    return parts.map((part, i) => i % 2 === 1 ? <strong key={i} className="text-white font-semibold">{part}</strong> : part);
  }
  return text;
}

function renderMarkdownText(text: string) {
  if (!text) return null;
  const lines = text.split('\n');
  
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} className="h-2" />;
    
    if (trimmed.startsWith('#### ')) {
      return <h5 key={idx} className="text-sm font-semibold text-emerald-400 mt-3 mb-1.5">{trimmed.replace('#### ', '')}</h5>;
    }
    if (trimmed.startsWith('### ')) {
      return <h4 key={idx} className="text-md font-bold text-emerald-400 mt-4 mb-2">{trimmed.replace('### ', '')}</h4>;
    }
    if (trimmed.startsWith('## ')) {
      return <h3 key={idx} className="text-lg font-bold text-white mt-5 mb-2 border-b border-gray-700/50 pb-1">{trimmed.replace('## ', '')}</h3>;
    }
    if (trimmed.startsWith('# ')) {
      return <h2 key={idx} className="text-xl font-bold text-white mt-6 mb-3">{trimmed.replace('# ', '')}</h2>;
    }
    
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const content = trimmed.substring(2);
      return (
        <ul key={idx} className="list-disc list-inside ml-4 my-1 text-gray-300 text-sm">
          <li>{parseInlineFormatting(content)}</li>
        </ul>
      );
    }
    
    return (
      <p key={idx} className="text-gray-300 text-sm my-1.5 leading-relaxed">
        {parseInlineFormatting(trimmed)}
      </p>
    );
  });
}

function FormInput({
  label,
  value,
  onChange,
  type = "number",
  step = "any",
  className = "",
  placeholder = "",
  badge = ""
}: {
  label: string;
  value: number | string;
  onChange: (val: number | '') => void;
  type?: string;
  step?: string;
  className?: string;
  placeholder?: string;
  badge?: string;
}) {
  return (
    <div>
      <div className="flex justify-between items-center mb-1">
        <label className="text-xs text-gray-400 block">{label}</label>
        {badge && <span className="text-[10px] text-emerald-400 font-mono font-semibold">{badge}</span>}
      </div>
      <input
        type={type}
        step={step}
        placeholder={placeholder}
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const val = e.target.value;
          onChange(val === '' ? '' : Number(val));
        }}
        className={`w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none transition-all ${className}`}
      />
    </div>
  );
}

export default function Inventario() {
  const [activeModel, setActiveModel] = useState<InventoryModelType>('EOQ');

  // Param states for each model
  const [eoqInputs, setEoqInputs] = useState<EOQParams>({ demand: 15000, setupCost: 80, holdingCost: 2.5, unitCost: 15, leadTimeDays: 5, operatingDays: 365 });
  
  const [discountInputs, setDiscountInputs] = useState<QuantityDiscountParams>({
    demand: 5000,
    setupCost: 49,
    holdingCostType: 'PERCENTAGE',
    holdingCost: 1,
    holdingCostRate: 0.20,
    unitCost: 5,
    leadTimeDays: 5,
    operatingDays: 365,
    tiers: [
      { id: '1', minQty: 1, maxQty: 999, discountPercent: 0, unitPrice: 5.00 },
      { id: '2', minQty: 1000, maxQty: 2499, discountPercent: 3, unitPrice: 4.85 },
      { id: '3', minQty: 2500, maxQty: Infinity, discountPercent: 5, unitPrice: 4.75 }
    ]
  });

  const [epqInputs, setEpqInputs] = useState<EPQParams>({ demand: 10000, setupCost: 200, holdingCost: 500, unitCost: 2000, leadTimeDays: 5, annualProductionRate: 25000, dailyProductionRate: 100, operatingDays: 250 });
  const [backorderInputs, setBackorderInputs] = useState<BackorderParams>({ demand: 2000, setupCost: 25, holdingCost: 10, unitCost: 50, leadTimeDays: 14, backorderCostPerUnitYear: 30, operatingDays: 365 });
  const [probabilisticInputs, setProbabilisticInputs] = useState<ProbabilisticParams>({ demand: 8008, setupCost: 12, holdingCost: 1.20, unitCost: 6, leadTimeDays: 7, stdDevDemandDaily: 4, stdDevLeadTimeDays: 1, serviceLevelPercent: 95, operatingDays: 365 });
  const [periodicInputs, setPeriodicInputs] = useState<PeriodicReviewParams>({ reviewPeriodDays: 14, leadTimeDays: 7, meanDemandReviewPlusLead: 250, stdDevReviewPlusLead: 45, onHandStock: 110, unitCost: 15, holdingCostRate: 0.20, serviceLevelPercent: 99 });
  const [abcItems] = useState<ABCXYZItemInput[]>([
    { sku: 'SKU-101', name: 'Signaturas de pliegos', annualDemand: 150000, unitCost: 0.45, dailyDemandStdDev: 50 },
    { sku: 'SKU-102', name: 'Material para pastas', annualDemand: 10000, unitCost: 0.75, dailyDemandStdDev: 12 },
    { sku: 'SKU-103', name: 'Pegamento industrial', annualDemand: 75, unitCost: 40.00, dailyDemandStdDev: 0.8 },
    { sku: 'SKU-104', name: 'Cajas de cartón', annualDemand: 500, unitCost: 3.00, dailyDemandStdDev: 2 },
    { sku: 'SKU-105', name: 'Parte interior pastas', annualDemand: 20000, unitCost: 0.05, dailyDemandStdDev: 15 },
    { sku: 'SKU-106', name: 'Cinta de refuerzo', annualDemand: 3000, unitCost: 0.15, dailyDemandStdDev: 3 },
    { sku: 'SKU-107', name: 'Cartulina especial', annualDemand: 18000, unitCost: 0.02, dailyDemandStdDev: 20 }
  ]);

  // Results state
  const [extendedResults, setExtendedResults] = useState<any>(null);
  const [abcResults, setAbcResults] = useState<{ classified: ABCXYZItemResult[]; totalAnnualValue: number } | null>(null);
  const [explanation, setExplanation] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Supply Orchestration & PO state
  const [poDraft, setPoDraft] = useState<PurchaseOrderDraft | null>(null);
  const [isOrchestrating, setIsOrchestrating] = useState(false);

  const chartRef = useRef<HTMLCanvasElement>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  // Handlers for Discount Tiers Table
  const handleAddDiscountTier = () => {
    const lastTier = discountInputs.tiers[discountInputs.tiers.length - 1];
    const newMin = lastTier ? (lastTier.maxQty === Infinity || lastTier.maxQty === '' ? Number(lastTier.minQty || 0) + 1000 : Number(lastTier.maxQty) + 1) : 1;
    setDiscountInputs(prev => ({
      ...prev,
      tiers: [
        ...prev.tiers,
        { id: Date.now().toString(), minQty: newMin, maxQty: Infinity, discountPercent: 0, unitPrice: 4.50 }
      ]
    }));
  };

  const handleRemoveDiscountTier = (index: number) => {
    setDiscountInputs(prev => ({
      ...prev,
      tiers: prev.tiers.filter((_, i) => i !== index)
    }));
  };

  const handleTierChange = (index: number, field: string, value: any) => {
    setDiscountInputs(prev => {
      const updated = [...prev.tiers];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, tiers: updated };
    });
  };

  // Graph rendering for EOQ/EPQ/BACKORDER
  useEffect(() => {
    if (!extendedResults || !chartRef.current) return;
    if (activeModel !== 'EOQ' && activeModel !== 'EPQ' && activeModel !== 'BACKORDER' && activeModel !== 'PROBABILISTIC') return;

    if (chartInstanceRef.current) chartInstanceRef.current.destroy();

    const ctx = chartRef.current.getContext('2d');
    if (!ctx) return;

    const qVal = extendedResults.eoq || extendedResults.epq || extendedResults.q_star || 100;
    const labels = [];
    const holdingCosts = [];
    const setupCosts = [];
    const totalCosts = [];

    const startQ = Math.max(10, Math.floor(qVal * 0.2));
    const endQ = Math.ceil(qVal * 2.2);
    const step = Math.max(1, Math.floor((endQ - startQ) / 25));

    let D = 1000;
    let S = 50;
    let H = 2;
    let C = 10;

    if (activeModel === 'EOQ') {
      D = Number(eoqInputs.demand || 1000);
      S = Number(eoqInputs.setupCost || 50);
      H = Number(eoqInputs.holdingCost || 2);
      C = Number(eoqInputs.unitCost || 10);
    } else if (activeModel === 'EPQ') {
      D = Number(epqInputs.demand || 10000);
      S = Number(epqInputs.setupCost || 200);
      H = Number(epqInputs.holdingCost || 500);
      C = Number(epqInputs.unitCost || 2000);
    } else if (activeModel === 'BACKORDER') {
      D = Number(backorderInputs.demand || 2000);
      S = Number(backorderInputs.setupCost || 25);
      H = Number(backorderInputs.holdingCost || 10);
      C = Number(backorderInputs.unitCost || 50);
    }

    for (let q = startQ; q <= endQ; q += step) {
      labels.push(q);
      let hold = (q / 2) * H;
      if (activeModel === 'EPQ' && extendedResults.productionFactor) {
        hold = (q / 2) * H * extendedResults.productionFactor;
      }
      const setp = (D / q) * S;
      holdingCosts.push(hold);
      setupCosts.push(setp);
      totalCosts.push(hold + setp + (D * C));
    }

    chartInstanceRef.current = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Costo Total ($)', data: totalCosts, borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', fill: true, tension: 0.4 },
          { label: 'Costo Mantenimiento ($)', data: holdingCosts, borderColor: '#3b82f6', borderDash: [5, 5], tension: 0.4 },
          { label: 'Costo Pedido/Arranque ($)', data: setupCosts, borderColor: '#f59e0b', borderDash: [5, 5], tension: 0.4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#9ca3af' } } },
        scales: {
          x: { title: { display: true, text: 'Tamaño del Lote (Q)', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(75, 85, 99, 0.2)' } },
          y: { title: { display: true, text: 'Costo Anual ($)', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(75, 85, 99, 0.2)' } }
        }
      }
    });

    return () => { if (chartInstanceRef.current) chartInstanceRef.current.destroy(); };
  }, [extendedResults, activeModel]);

  // Solver caller handler
  const handleSolveModel = async () => {
    setIsLoading(true);
    setError(null);
    try {
      let endpoint = '/api/inventory-extended-solve';
      let payload: any = { modelType: activeModel, params: {} };

      if (activeModel === 'EOQ') {
        endpoint = '/api/inventory-solve';
        payload = eoqInputs;
      } else if (activeModel === 'QUANTITY_DISCOUNT') {
        payload.params = discountInputs;
      } else if (activeModel === 'EPQ') {
        payload.params = epqInputs;
      } else if (activeModel === 'BACKORDER') {
        payload.params = backorderInputs;
      } else if (activeModel === 'PROBABILISTIC') {
        payload.params = probabilisticInputs;
      } else if (activeModel === 'PERIODIC_REVIEW') {
        payload.params = periodicInputs;
      } else if (activeModel === 'ABC_XYZ') {
        endpoint = '/api/inventory-abc-xyz';
        payload = { items: abcItems };
      }

      const response = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json();

      if (!data.success) throw new Error(data.error || 'Error al procesar el modelo');

      if (activeModel === 'ABC_XYZ') {
        setAbcResults(data.data);
      } else {
        setExtendedResults(data.data);
        setExplanation(data.explanation || '');
      }
    } catch (err: any) {
      setError(err.message || 'Error al conectar con el backend de inventarios');
    } finally {
      setIsLoading(false);
    }
  };

  // PDF Exporter handler
  const handleExportPDF = async () => {
    if (!extendedResults && !abcResults) return;
    const cards: Array<{ label: string; value: string }> = [];
    if (activeModel === 'EOQ' && extendedResults?.eoq) {
      cards.push({ label: 'Lote EOQ', value: `${Math.round(extendedResults.eoq)} u` });
      cards.push({ label: 'Inv. Promedio', value: `${Math.round(extendedResults.averageInventory || extendedResults.eoq / 2)} u` });
      cards.push({ label: 'Costo Total', value: `$${Math.round(extendedResults.totalCost).toLocaleString()}` });
    } else if (activeModel === 'QUANTITY_DISCOUNT' && extendedResults?.bestTier) {
      cards.push({ label: 'Lote Óptimo', value: `${Math.round(extendedResults.bestTier.actualQ)} u` });
      cards.push({ label: 'Rango Ganador', value: extendedResults.bestTier.rangeLabel });
      cards.push({ label: 'Costo Total', value: `$${Math.round(extendedResults.bestTier.totalCost).toLocaleString()}` });
    } else if (activeModel === 'EPQ' && extendedResults?.epq) {
      cards.push({ label: 'Lote EPQ', value: `${Math.round(extendedResults.epq)} u` });
      cards.push({ label: 'Inv. Máximo', value: `${Math.round(extendedResults.maxInventory)} u` });
      cards.push({ label: 'Costo Total', value: `$${Math.round(extendedResults.totalCost).toLocaleString()}` });
    } else if (activeModel === 'BACKORDER' && extendedResults?.q_star) {
      cards.push({ label: 'Lote Q*', value: `${Math.round(extendedResults.q_star)} u` });
      cards.push({ label: 'Faltante S*', value: `${Math.round(extendedResults.maxBackorder)} u` });
      cards.push({ label: 'Costo Total', value: `$${Math.round(extendedResults.totalCost).toLocaleString()}` });
    } else {
      cards.push({ label: 'Modelo', value: activeModel });
    }

    await exportToPDF({
      title: `Gestión de Inventarios - ${activeModel.replace('_', ' ')}`,
      moduleName: `Modelo ${activeModel}`,
      modelDefinition: {
        headers: ['Parámetro', 'Valor Ingresado'],
        rows: Object.entries(activeModel === 'EOQ' ? eoqInputs : activeModel === 'QUANTITY_DISCOUNT' ? { demand: discountInputs.demand, setupCost: discountInputs.setupCost } : activeModel === 'EPQ' ? epqInputs : backorderInputs).map(([k, v]) => [k, String(v)])
      },
      chartCanvas: chartRef.current,
      results: { cards },
      aiAnalysis: explanation || 'Cálculos procesados correctamente.'
    });
  };

  // Trigger Network Orchestration
  const handleTriggerOrchestration = async () => {
    setIsOrchestrating(true);
    try {
      const response = await fetch(`${API_BASE}/api/orchestrate-replenishment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetNodeId: 'NODE_SUCURSAL_OESTE',
          targetNodeName: 'Sucursal Destino Oeste',
          sku: 'SKU-PRO-500',
          skuName: 'Artículo Pro en Reorden',
          quantityToOrder: extendedResults?.eoq || extendedResults?.epq || extendedResults?.q_star || extendedResults?.orderQuantity || 450,
          modelApplied: activeModel,
          currentStock: 45,
          calculatedROP: extendedResults?.reorderPoint || extendedResults?.targetReplenishmentLevel || 120,
          unitCost: eoqInputs.unitCost || 15
        })
      });
      const data = await response.json();
      if (data.success) {
        setPoDraft(data.data);
      }
    } catch (err) {
      console.error('Error al orquestar red:', err);
    } finally {
      setIsOrchestrating(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 p-4 sm:p-6 lg:p-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-800 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-emerald-400">
              <Package className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Gestión de Inventarios & Supply Chain</h1>
              <p className="text-sm text-gray-400 mt-1">
                Modelado estocástico, determinístico y orquestación holística con algoritmos de red (Anderson 2011)
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ExportButton onExport={handleExportPDF} />
          <button
            onClick={handleTriggerOrchestration}
            disabled={isOrchestrating}
            className="px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold rounded-xl text-sm shadow-lg shadow-emerald-950 transition-all flex items-center gap-2 border border-emerald-400/30"
          >
            {isOrchestrating ? <Loader className="w-4 h-4 animate-spin" /> : <Truck className="w-4 h-4" />}
            Orquestar Red (ROP Trigger)
          </button>
        </div>
      </div>

      {/* Model Selection Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-gray-900/80 p-1.5 rounded-2xl border border-gray-800 overflow-x-auto">
        {[
          { id: 'EOQ', label: '📦 EOQ Clásico', desc: 'Recepción Instantánea' },
          { id: 'QUANTITY_DISCOUNT', label: '💰 Descuentos Cantidad', desc: 'Escalones de Precio' },
          { id: 'EPQ', label: '🏭 EPQ Producción', desc: 'Suministro Gradual' },
          { id: 'BACKORDER', label: '⚠️ Faltantes Planeados', desc: 'Pedidos Atrasados' },
          { id: 'PROBABILISTIC', label: '🛡️ Probabilístico (SS)', desc: 'Demanda Estocástica' },
          { id: 'PERIODIC_REVIEW', label: '📅 Revisión Periódica', desc: 'Reposición a Blanco M' },
          { id: 'ABC_XYZ', label: '📊 Matriz ABC / XYZ', desc: 'Clasificación 3x3' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => { setActiveModel(tab.id as InventoryModelType); setExtendedResults(null); setAbcResults(null); }}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all flex flex-col items-start gap-0.5 ${
              activeModel === tab.id
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-950'
                : 'text-gray-400 hover:text-white hover:bg-gray-800/60'
            }`}
          >
            <span>{tab.label}</span>
            <span className="text-[10px] opacity-75 font-normal">{tab.desc}</span>
          </button>
        ))}
      </div>

      <div id="inventory-content" className="space-y-8">
        {/* Executive PO Decision Panel if generated */}
        {poDraft && (
          <ExecutivePODecisionPanel
            poDraft={poDraft}
            onClose={() => setPoDraft(null)}
          />
        )}

        {/* Dynamic Context-Aware Input Panel */}
        <div className="bg-gray-900/60 border border-gray-800 rounded-2xl p-6 backdrop-blur-sm space-y-6">
          <div className="flex items-center justify-between border-b border-gray-800 pb-4">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-emerald-400" />
              Parámetros del Modelo: <span className="text-emerald-400">{activeModel.replace('_', ' ')}</span>
            </h2>
            <span className="text-xs text-gray-400 bg-gray-800 px-3 py-1 rounded-full border border-gray-700">
              Inputs Context-Aware
            </span>
          </div>

          {/* Render inputs depending on active model */}
          <div className="space-y-6">
            {activeModel === 'EOQ' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <FormInput label="Demanda Anual (D)" value={eoqInputs.demand} onChange={v => setEoqInputs({ ...eoqInputs, demand: v })} badge="Unidades/Año" />
                <FormInput label="Costo Pedido ($S / Co)" value={eoqInputs.setupCost} onChange={v => setEoqInputs({ ...eoqInputs, setupCost: v })} badge="$/Pedido" />
                <FormInput label="Costo Mantenimiento ($H)" value={eoqInputs.holdingCost} onChange={v => setEoqInputs({ ...eoqInputs, holdingCost: v })} badge="$/Unidad/Año" />
                <FormInput label="Costo Unitario ($C)" value={eoqInputs.unitCost} onChange={v => setEoqInputs({ ...eoqInputs, unitCost: v })} badge="$/Unidad" />
                <FormInput label="Lead Time (L)" value={eoqInputs.leadTimeDays} onChange={v => setEoqInputs({ ...eoqInputs, leadTimeDays: v })} badge="Días" />
                <FormInput label="Días Hábiles" value={eoqInputs.operatingDays || 365} onChange={v => setEoqInputs({ ...eoqInputs, operatingDays: v })} badge="Días/Año" />
              </div>
            )}

            {activeModel === 'QUANTITY_DISCOUNT' && (
              <div className="space-y-6">
                {/* General Header Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 bg-gray-800/40 p-4 rounded-xl border border-gray-700/50">
                  <FormInput label="Demanda Anual (D)" value={discountInputs.demand} onChange={v => setDiscountInputs({ ...discountInputs, demand: v })} badge="Unidades/Año" />
                  <FormInput label="Costo Pedido ($S / Co)" value={discountInputs.setupCost} onChange={v => setDiscountInputs({ ...discountInputs, setupCost: v })} badge="$/Pedido" />
                  <FormInput label="Lead Time (L)" value={discountInputs.leadTimeDays} onChange={v => setDiscountInputs({ ...discountInputs, leadTimeDays: v })} badge="Días" />
                  <FormInput label="Días Hábiles" value={discountInputs.operatingDays || 365} onChange={v => setDiscountInputs({ ...discountInputs, operatingDays: v })} badge="Días/Año" />
                </div>

                {/* 2. Holding Cost Mode Selection */}
                <div className="bg-gray-800/40 p-4 rounded-xl border border-gray-700/50 space-y-3">
                  <label className="text-xs font-semibold text-emerald-400 block uppercase tracking-wider">
                    2. Configuración del Costo de Mantenimiento (H)
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 text-sm text-gray-300">
                    <label className="flex items-center gap-2 cursor-pointer bg-gray-800 px-4 py-2.5 rounded-xl border border-gray-700 hover:border-emerald-500/50 transition-all">
                      <input
                        type="radio"
                        name="holdingCostType"
                        checked={discountInputs.holdingCostType === 'FIXED'}
                        onChange={() => setDiscountInputs({ ...discountInputs, holdingCostType: 'FIXED' })}
                        className="accent-emerald-500"
                      />
                      <span>Opción A: Valor Fijo ($H$)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer bg-gray-800 px-4 py-2.5 rounded-xl border border-gray-700 hover:border-emerald-500/50 transition-all">
                      <input
                        type="radio"
                        name="holdingCostType"
                        checked={discountInputs.holdingCostType === 'PERCENTAGE'}
                        onChange={() => setDiscountInputs({ ...discountInputs, holdingCostType: 'PERCENTAGE' })}
                        className="accent-emerald-500"
                      />
                      <span>Opción B: Tasa de Mantenimiento ($i$) % Anual</span>
                    </label>
                  </div>

                  <div className="pt-2 max-w-xs">
                    {discountInputs.holdingCostType === 'FIXED' ? (
                      <FormInput label="Costo Mantenimiento Fijo ($H)" value={discountInputs.holdingCost} onChange={v => setDiscountInputs({ ...discountInputs, holdingCost: v })} badge="$/Unidad/Año" />
                    ) : (
                      <FormInput label="Tasa Mantenimiento Anual (i)" value={discountInputs.holdingCostRate} onChange={v => setDiscountInputs({ ...discountInputs, holdingCostRate: v })} step="0.01" badge="ej: 0.20 (20%)" />
                    )}
                  </div>
                </div>

                {/* 3. Discount Tiers Matrix */}
                <div className="bg-gray-800/40 p-4 rounded-xl border border-gray-700/50 space-y-4">
                  <div className="flex justify-between items-center border-b border-gray-700/50 pb-3">
                    <div>
                      <h3 className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">3. Tabla de Rangos de Descuento</h3>
                      <p className="text-[11px] text-gray-400 mt-0.5">Define los escalones de precio según la cantidad pedida</p>
                    </div>
                    <button
                      onClick={handleAddDiscountTier}
                      className="px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/40 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar Rango
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-gray-300">
                      <thead className="bg-gray-800 text-gray-400 uppercase font-semibold">
                        <tr>
                          <th className="p-3">Desde (Cant. Mínima)</th>
                          <th className="p-3">Hasta (Cant. Máxima)</th>
                          <th className="p-3">Precio Unitario ($C)</th>
                          <th className="p-3 text-center">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-700/50">
                        {discountInputs.tiers.map((tier, idx) => (
                          <tr key={tier.id || idx} className="hover:bg-gray-800/50 transition-colors">
                            <td className="p-2">
                              <input
                                type="number"
                                value={tier.minQty}
                                onFocus={e => e.target.select()}
                                onChange={e => handleTierChange(idx, 'minQty', e.target.value === '' ? '' : Number(e.target.value))}
                                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-2.5 py-1.5 text-white font-mono outline-none focus:border-emerald-500"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={tier.maxQty === Infinity ? 'Infinity' : tier.maxQty}
                                onFocus={e => e.target.select()}
                                onChange={e => {
                                  const val = e.target.value;
                                  handleTierChange(idx, 'maxQty', val.toLowerCase() === 'infinity' || val === '' ? Infinity : Number(val));
                                }}
                                placeholder="Infinity o Número"
                                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-2.5 py-1.5 text-white font-mono outline-none focus:border-emerald-500"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                step="0.01"
                                value={tier.unitPrice}
                                onFocus={e => e.target.select()}
                                onChange={e => handleTierChange(idx, 'unitPrice', e.target.value === '' ? '' : Number(e.target.value))}
                                className="w-full bg-gray-800 border border-emerald-500/50 rounded-lg px-2.5 py-1.5 text-emerald-400 font-mono font-bold outline-none focus:border-emerald-400"
                              />
                            </td>
                            <td className="p-2 text-center">
                              {discountInputs.tiers.length > 1 && (
                                <button
                                  onClick={() => handleRemoveDiscountTier(idx)}
                                  className="p-1.5 text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors"
                                  title="Eliminar fila"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeModel === 'EPQ' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                <FormInput label="Demanda Anual (D)" value={epqInputs.demand} onChange={v => setEpqInputs({ ...epqInputs, demand: v })} badge="Unidades/Año" />
                <FormInput label="Producción Anual (P)" value={epqInputs.annualProductionRate} onChange={v => setEpqInputs({ ...epqInputs, annualProductionRate: v })} badge="Capacidad P" />
                <FormInput label="Producción Diaria (p)" value={epqInputs.dailyProductionRate || ''} onChange={v => setEpqInputs({ ...epqInputs, dailyProductionRate: v })} placeholder="Opcional" badge="Unidades/Día" />
                <FormInput label="Costo Preparación ($S)" value={epqInputs.setupCost} onChange={v => setEpqInputs({ ...epqInputs, setupCost: v })} badge="$/Corrida" />
                <FormInput label="Costo Almacenamiento ($H)" value={epqInputs.holdingCost} onChange={v => setEpqInputs({ ...epqInputs, holdingCost: v })} badge="$/Unidad/Año" />
                <FormInput label="Costo Unitario ($C)" value={epqInputs.unitCost} onChange={v => setEpqInputs({ ...epqInputs, unitCost: v })} badge="$/Unidad" />
                <FormInput label="Lead Time (L)" value={epqInputs.leadTimeDays} onChange={v => setEpqInputs({ ...epqInputs, leadTimeDays: v })} badge="Días" />
                <FormInput label="Días Hábiles" value={epqInputs.operatingDays || 250} onChange={v => setEpqInputs({ ...epqInputs, operatingDays: v })} badge="Días/Año" />
              </div>
            )}

            {activeModel === 'BACKORDER' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                <FormInput label="Demanda Anual (D)" value={backorderInputs.demand} onChange={v => setBackorderInputs({ ...backorderInputs, demand: v })} badge="Unidades/Año" />
                <FormInput label="Costo Pedido ($S / Co)" value={backorderInputs.setupCost} onChange={v => setBackorderInputs({ ...backorderInputs, setupCost: v })} badge="$/Pedido" />
                <FormInput label="Costo Almacenamiento ($H)" value={backorderInputs.holdingCost} onChange={v => setBackorderInputs({ ...backorderInputs, holdingCost: v })} badge="$/Unidad/Año" />
                <FormInput label="Costo Escasez/Faltante ($Cb)" value={backorderInputs.backorderCostPerUnitYear} onChange={v => setBackorderInputs({ ...backorderInputs, backorderCostPerUnitYear: v })} className="border-amber-500/50 text-amber-400 font-bold" badge="$/Unidad/Año" />
                <FormInput label="Costo Unitario ($C)" value={backorderInputs.unitCost} onChange={v => setBackorderInputs({ ...backorderInputs, unitCost: v })} badge="$/Unidad" />
                <FormInput label="Lead Time (L)" value={backorderInputs.leadTimeDays} onChange={v => setBackorderInputs({ ...backorderInputs, leadTimeDays: v })} badge="Días" />
                <FormInput label="Días Hábiles" value={backorderInputs.operatingDays || 365} onChange={v => setBackorderInputs({ ...backorderInputs, operatingDays: v })} badge="Días/Año" />
              </div>
            )}

            {activeModel === 'PROBABILISTIC' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                <FormInput label="Demanda Anual (D)" value={probabilisticInputs.demand} onChange={v => setProbabilisticInputs({ ...probabilisticInputs, demand: v })} badge="Unidades/Año" />
                <FormInput label="Costo Pedido ($S)" value={probabilisticInputs.setupCost} onChange={v => setProbabilisticInputs({ ...probabilisticInputs, setupCost: v })} badge="$/Pedido" />
                <FormInput label="Costo Almacenamiento ($H)" value={probabilisticInputs.holdingCost} onChange={v => setProbabilisticInputs({ ...probabilisticInputs, holdingCost: v })} badge="$/Unidad/Año" />
                <FormInput label="Desv. Est. Demanda (σD)" value={probabilisticInputs.stdDevDemandDaily} onChange={v => setProbabilisticInputs({ ...probabilisticInputs, stdDevDemandDaily: v })} badge="Diaria" />
                <FormInput label="Desv. Est. Lead Time (σL)" value={probabilisticInputs.stdDevLeadTimeDays} onChange={v => setProbabilisticInputs({ ...probabilisticInputs, stdDevLeadTimeDays: v })} badge="Días" />
                <FormInput label="Nivel Servicio (Z %)" value={probabilisticInputs.serviceLevelPercent} onChange={v => setProbabilisticInputs({ ...probabilisticInputs, serviceLevelPercent: v })} badge="ej: 95" />
                <FormInput label="Lead Time (L)" value={probabilisticInputs.leadTimeDays} onChange={v => setProbabilisticInputs({ ...probabilisticInputs, leadTimeDays: v })} badge="Días" />
              </div>
            )}

            {activeModel === 'PERIODIC_REVIEW' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                <FormInput label="Periodo Revisión (T)" value={periodicInputs.reviewPeriodDays} onChange={v => setPeriodicInputs({ ...periodicInputs, reviewPeriodDays: v })} badge="Días" />
                <FormInput label="Demanda Esperada (μ)" value={periodicInputs.meanDemandReviewPlusLead} onChange={v => setPeriodicInputs({ ...periodicInputs, meanDemandReviewPlusLead: v })} badge="en T+L" />
                <FormInput label="Desv. Est. (σ)" value={periodicInputs.stdDevReviewPlusLead} onChange={v => setPeriodicInputs({ ...periodicInputs, stdDevReviewPlusLead: v })} badge="en T+L" />
                <FormInput label="Inventario Actual (H)" value={periodicInputs.onHandStock} onChange={v => setPeriodicInputs({ ...periodicInputs, onHandStock: v })} badge="OnHand Stock" />
              </div>
            )}

            {activeModel === 'ABC_XYZ' && (
              <div className="col-span-full text-xs text-gray-400">
                Se evaluará el catálogo predefinido de {abcItems.length} SKUs clasificándolos automáticamente en la matriz 3x3 Pareto / Coeficiente de Variación.
              </div>
            )}
          </div>

          <div className="flex items-center justify-end pt-2 border-t border-gray-800">
            <button
              onClick={handleSolveModel}
              disabled={isLoading}
              className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold rounded-xl text-sm shadow-lg shadow-emerald-950 transition-all flex items-center gap-2"
            >
              {isLoading ? <Loader className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              Calcular Modelo & Generar Informe
            </button>
          </div>
        </div>

        {/* Results Sections */}
        {error && (
          <div className="p-4 bg-rose-950/40 border border-rose-500/50 text-rose-300 rounded-2xl text-sm flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
            {error}
          </div>
        )}

        {/* Display Extended Results */}
        {extendedResults && activeModel !== 'ABC_XYZ' && (
          <div className="space-y-8">
            {/* Quantity Discount Matrix Results Table */}
            {activeModel === 'QUANTITY_DISCOUNT' && extendedResults.evaluatedTiers && (
              <div className="bg-gray-900/60 border border-gray-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-gray-800 pb-3">
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Award className="w-5 h-5 text-emerald-400" /> Matriz Evaluativa de Descuentos por Cantidad
                  </h3>
                  {extendedResults.bestTier && (
                    <span className="text-xs bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 px-3 py-1 rounded-full font-bold">
                      🏆 Lote Óptimo Recomendado: {Math.round(extendedResults.bestTier.actualQ)} u (Costo Mínimo: ${Math.round(extendedResults.bestTier.totalCost).toLocaleString()})
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-gray-300">
                    <thead className="bg-gray-800 text-gray-400 uppercase font-semibold">
                      <tr>
                        <th className="p-3">Rango Cantidad</th>
                        <th className="p-3 text-right">Precio Unit. ($C)</th>
                        <th className="p-3 text-right">Costo Mantenimiento ($H)</th>
                        <th className="p-3 text-center">EOQ Calculado ($Q^*$)</th>
                        <th className="p-3 text-center">¿Es Factible?</th>
                        <th className="p-3 text-right">Costo Almacenamiento</th>
                        <th className="p-3 text-right">Costo Pedido</th>
                        <th className="p-3 text-right">Costo Total Anual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800">
                      {extendedResults.evaluatedTiers.map((tier: any, idx: number) => {
                        const isBest = extendedResults.bestTier && extendedResults.bestTier.minQty === tier.minQty && extendedResults.bestTier.unitPrice === tier.unitPrice;
                        return (
                          <tr key={idx} className={`transition-colors ${isBest ? 'bg-emerald-950/40 border-l-4 border-emerald-500 font-bold' : 'hover:bg-gray-800/40'}`}>
                            <td className="p-3 font-mono text-white">{tier.rangeLabel}</td>
                            <td className="p-3 text-right font-mono text-emerald-400">${tier.unitPrice.toFixed(2)}</td>
                            <td className="p-3 text-right font-mono text-gray-400">${tier.holdingCostApplied.toFixed(2)}</td>
                            <td className="p-3 text-center font-mono text-white">{Math.round(tier.rawEoq)} u</td>
                            <td className="p-3 text-center">
                              <span className={`px-2 py-0.5 rounded-full font-semibold ${tier.isFeasible ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'}`}>
                                {tier.feasibilityStatus}
                              </span>
                            </td>
                            <td className="p-3 text-right font-mono">${Math.round(tier.annualHoldingCost).toLocaleString()}</td>
                            <td className="p-3 text-right font-mono">${Math.round(tier.annualSetupCost).toLocaleString()}</td>
                            <td className={`p-3 text-right font-mono text-sm ${isBest ? 'text-emerald-400 font-bold' : 'text-white'}`}>
                              ${Math.round(tier.totalCost).toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Key Indicators Panel */}
              <div className="lg:col-span-1 space-y-4">
                <div className="bg-gray-900/60 border border-gray-800 rounded-2xl p-6 space-y-3">
                  <h3 className="text-md font-bold text-white flex items-center gap-2 border-b border-gray-800 pb-3">
                    <Activity className="w-5 h-5 text-emerald-400" /> Indicadores Clave Optimizados
                  </h3>

                  {/* EOQ Metrics */}
                  {extendedResults.eoq !== undefined && activeModel === 'EOQ' && (
                    <>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Lote Óptimo (EOQ)</span>
                        <span className="font-bold text-emerald-400 text-sm">{Math.round(extendedResults.eoq)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Inventario Promedio ($Q^*/2$)</span>
                        <span className="font-semibold text-white">{Math.round(extendedResults.averageInventory || extendedResults.eoq / 2)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Inventario Máximo ($Q^*$)</span>
                        <span className="font-semibold text-white">{Math.round(extendedResults.maxInventory || extendedResults.eoq)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Número Pedidos al Año</span>
                        <span className="font-semibold text-white">{Number(extendedResults.annualOrders).toFixed(1)} pedidos</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Tiempo entre Pedidos</span>
                        <span className="font-semibold text-white">{Number(extendedResults.timeBetweenOrdersDays).toFixed(1)} días</span>
                      </div>
                    </>
                  )}

                  {/* EPQ Metrics */}
                  {extendedResults.epq !== undefined && activeModel === 'EPQ' && (
                    <>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Lote Producción (EPQ)</span>
                        <span className="font-bold text-emerald-400 text-sm">{Math.round(extendedResults.epq)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Inventario Máximo (I_max)</span>
                        <span className="font-bold text-emerald-400">{Math.round(extendedResults.maxInventory)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Factor Ajuste $(1 - d/p)$</span>
                        <span className="font-mono text-teal-400 font-bold">{Number(extendedResults.productionFactor).toFixed(4)}</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Fase Producción ($t_p$)</span>
                        <span className="font-semibold text-white">{Number(extendedResults.productionPhaseDays).toFixed(1)} días</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Fase Agotamiento ($t_d$)</span>
                        <span className="font-semibold text-white">{Number(extendedResults.demandOnlyPhaseDays).toFixed(1)} días</span>
                      </div>
                    </>
                  )}

                  {/* Backorder Metrics */}
                  {extendedResults.q_star !== undefined && activeModel === 'BACKORDER' && (
                    <>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Lote Óptimo ($Q^*$)</span>
                        <span className="font-bold text-emerald-400 text-sm">{Math.round(extendedResults.q_star)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-amber-950/40 p-2.5 rounded-xl border border-amber-700/40 text-xs">
                        <span className="text-amber-300 font-medium">Faltante Máximo ($S^*$)</span>
                        <span className="font-bold text-amber-400">{Math.round(extendedResults.maxBackorder)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Inventario Máximo (I_max)</span>
                        <span className="font-bold text-emerald-400">{Math.round(extendedResults.maxInventory)} u</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Días Disponibilidad ($t_1$)</span>
                        <span className="font-semibold text-white">{Number(extendedResults.timeWithStockDays).toFixed(1)} días</span>
                      </div>
                      <div className="flex justify-between items-center bg-gray-800/40 p-2.5 rounded-xl border border-gray-700/40 text-xs">
                        <span className="text-gray-400">Días Escasez ($t_2$)</span>
                        <span className="font-semibold text-amber-400">{Number(extendedResults.timeInBackorderDays).toFixed(1)} días</span>
                      </div>
                    </>
                  )}

                  {extendedResults.safetyStock !== undefined && (
                    <div className="flex justify-between items-center bg-blue-950/40 p-2.5 rounded-xl border border-blue-700/40 text-xs">
                      <span className="text-blue-300 font-medium">Stock de Seguridad (SS)</span>
                      <span className="font-bold text-blue-400">{Math.round(extendedResults.safetyStock)} u</span>
                    </div>
                  )}

                  {extendedResults.reorderPoint !== undefined && (
                    <div className="flex justify-between items-center bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-700/40 text-xs">
                      <span className="text-emerald-300 font-medium">Punto de Reorden (ROP)</span>
                      <span className="font-bold text-emerald-400">{Math.round(extendedResults.reorderPoint)} u</span>
                    </div>
                  )}

                  {extendedResults.totalCost !== undefined && (
                    <div className="flex justify-between items-center bg-gray-800/80 p-3 rounded-xl border border-gray-600">
                      <span className="text-xs text-gray-300 font-semibold">Costo Total Anual</span>
                      <span className="text-lg font-bold text-white">${Math.round(extendedResults.totalCost).toLocaleString()}</span>
                    </div>
                  )}
                </div>

                {/* Chart container for EOQ / EPQ / BACKORDER */}
                <div className="bg-gray-900/60 border border-gray-800 rounded-2xl p-4 h-64">
                  <canvas ref={chartRef}></canvas>
                </div>
              </div>

              {/* AI Analytical Explanation */}
              <div className="lg:col-span-2 bg-gray-900/60 border border-gray-800 rounded-2xl p-6 space-y-4">
                <h3 className="text-md font-bold text-white flex items-center gap-2 border-b border-gray-800 pb-3">
                  <FileText className="w-5 h-5 text-emerald-400" /> Análisis Estratégico & Justificación (IA)
                </h3>
                <div className="prose prose-invert max-w-none text-sm text-gray-300">
                  {renderMarkdownText(explanation)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Display ABC/XYZ Classification Matrix */}
        {abcResults && activeModel === 'ABC_XYZ' && (
          <div className="bg-gray-900/60 border border-gray-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-gray-800 pb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Award className="w-5 h-5 text-emerald-400" /> Clasificación Matricial ABC / XYZ del Catálogo
              </h3>
              <span className="text-xs text-emerald-400 font-mono font-bold">
                Valor Total Anual: ${abcResults.totalAnnualValue.toLocaleString()}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-300">
                <thead className="bg-gray-800/80 text-gray-400 uppercase font-semibold">
                  <tr>
                    <th className="p-3">SKU</th>
                    <th className="p-3">Descripción</th>
                    <th className="p-3 text-right">Demanda Anual</th>
                    <th className="p-3 text-right">Costo Unit. ($)</th>
                    <th className="p-3 text-right">Valor Anual ($)</th>
                    <th className="p-3 text-center">Clase ABC</th>
                    <th className="p-3 text-center">Clase XYZ</th>
                    <th className="p-3">Política Recomendada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800">
                  {abcResults.classified.map((item) => (
                    <tr key={item.sku} className="hover:bg-gray-800/40 transition-colors">
                      <td className="p-3 font-mono text-emerald-400">{item.sku}</td>
                      <td className="p-3 font-medium text-white">{item.name}</td>
                      <td className="p-3 text-right font-mono">{item.annualDemand.toLocaleString()}</td>
                      <td className="p-3 text-right font-mono">${item.unitCost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-bold text-white">${item.annualValue.toLocaleString()}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${item.abcClass === 'A' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : item.abcClass === 'B' ? 'bg-blue-500/20 text-blue-400 border border-blue-500/40' : 'bg-gray-700 text-gray-300'}`}>
                          {item.abcClass}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${item.xyzClass === 'X' ? 'bg-teal-500/20 text-teal-400' : item.xyzClass === 'Y' ? 'bg-amber-500/20 text-amber-400' : 'bg-rose-500/20 text-rose-400'}`}>
                          {item.xyzClass}
                        </span>
                      </td>
                      <td className="p-3 text-gray-400 italic">{item.recommendedPolicy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

