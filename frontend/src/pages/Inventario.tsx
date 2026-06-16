import { useState, useRef, useEffect } from 'react';
import { Settings, Zap, Loader, Package, Calendar, Truck, TrendingDown, RotateCcw } from 'lucide-react';
import Chart from 'chart.js/auto';
import ExportButton from '../components/ExportButton';
import { exportToPDF } from '../utils/pdfExport';

interface InventoryInputs {
  demand: number | '';
  setupCost: number | '';
  holdingCost: number | '';
  unitCost: number | '';
  leadTime: number | '';
}

interface InventorySolution {
  isLoaded: boolean;
  eoq: number;
  annualOrders: number;
  timeBetweenOrdersYears: number;
  timeBetweenOrdersDays: number;
  annualHoldingCost: number;
  annualSetupCost: number;
  annualProductCost: number;
  totalCost: number;
  reorderPoint: number;
  inputs: {
    demand: number;
    setupCost: number;
    holdingCost: number;
    unitCost: number;
    leadTime: number;
  };
}

function parseInlineFormatting(text: string): React.ReactNode[] | string {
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
    
    // Headers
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
    
    // Bullet lists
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

export default function Inventario() {
  // Input parameters state
  const [inputs, setInputs] = useState<InventoryInputs>(() => {
    const saved = localStorage.getItem('inv_inputs');
    return saved ? JSON.parse(saved) : {
      demand: 15000,
      setupCost: 80,
      holdingCost: 2.5,
      unitCost: 15,
      leadTime: 5,
    };
  });

  // Solution state
  const [solution, setSolution] = useState<InventorySolution>(() => {
    const saved = localStorage.getItem('inv_solution');
    return saved ? JSON.parse(saved) : {
      isLoaded: false,
      eoq: 0,
      annualOrders: 0,
      timeBetweenOrdersYears: 0,
      timeBetweenOrdersDays: 0,
      annualHoldingCost: 0,
      annualSetupCost: 0,
      annualProductCost: 0,
      totalCost: 0,
      reorderPoint: 0,
      inputs: { demand: 0, setupCost: 0, holdingCost: 0, unitCost: 0, leadTime: 0 }
    };
  });

  const [explanation, setExplanation] = useState<string>(() => {
    return localStorage.getItem('inv_explanation') || '';
  });

  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // References for drawing curves
  const chartRef = useRef<HTMLCanvasElement>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  // Persist states
  useEffect(() => {
    localStorage.setItem('inv_inputs', JSON.stringify(inputs));
  }, [inputs]);

  useEffect(() => {
    localStorage.setItem('inv_solution', JSON.stringify(solution));
  }, [solution]);

  useEffect(() => {
    localStorage.setItem('inv_explanation', explanation);
  }, [explanation]);

  // Handle calculation / solver submit
  const handleSolve = async () => {
    const { demand, setupCost, holdingCost, unitCost, leadTime } = inputs;
    if (demand === '' || setupCost === '' || holdingCost === '') {
      setError('Por favor completa todos los campos requeridos (Demanda, Costo de Pedido y Costo de Almacenamiento).');
      return;
    }

    if (Number(demand) <= 0 || Number(setupCost) <= 0 || Number(holdingCost) <= 0) {
      setError('Los valores numéricos deben ser mayores que cero.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('http://localhost:3000/api/inventory-solve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          demand: Number(demand),
          setupCost: Number(setupCost),
          holdingCost: Number(holdingCost),
          unitCost: unitCost === '' ? 0 : Number(unitCost),
          leadTime: leadTime === '' ? 0 : Number(leadTime),
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Error al calcular el lote óptimo');
      }

      const res = await response.json();

      if (res.success && res.data) {
        setSolution({
          isLoaded: true,
          ...res.data
        });
        setExplanation(res.explanation || '');
      } else {
        throw new Error(res.error || 'Error en los resultados devueltos.');
      }
    } catch (err: any) {
      setError(err.message || 'Error al conectar con el servidor.');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  // Reset helper
  const handleReset = () => {
    setInputs({
      demand: '',
      setupCost: '',
      holdingCost: '',
      unitCost: '',
      leadTime: '',
    });
    setSolution({
      isLoaded: false,
      eoq: 0,
      annualOrders: 0,
      timeBetweenOrdersYears: 0,
      timeBetweenOrdersDays: 0,
      annualHoldingCost: 0,
      annualSetupCost: 0,
      annualProductCost: 0,
      totalCost: 0,
      reorderPoint: 0,
      inputs: { demand: 0, setupCost: 0, holdingCost: 0, unitCost: 0, leadTime: 0 }
    });
    setExplanation('');
    setError(null);

    localStorage.removeItem('inv_inputs');
    localStorage.removeItem('inv_solution');
    localStorage.removeItem('inv_explanation');
  };

  // Render cost curves when solution changes
  useEffect(() => {
    if (solution.isLoaded && chartRef.current) {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
      }

      const ctx = chartRef.current.getContext('2d');
      if (ctx) {
        const D = solution.inputs.demand;
        const S = solution.inputs.setupCost;
        const H = solution.inputs.holdingCost;
        const Q_opt = solution.eoq;

        // Generate points for Q (x-axis)
        // From 15% of EOQ up to 220% of EOQ
        const startQ = Math.max(10, Math.round(Q_opt * 0.15));
        const endQ = Math.round(Q_opt * 2.2);
        const step = Math.max(1, Math.round((endQ - startQ) / 40));

        const labels: number[] = [];
        const holdingCosts: number[] = [];
        const setupCosts: number[] = [];
        const totalCosts: number[] = [];

        for (let q = startQ; q <= endQ; q += step) {
          labels.push(q);
          const hCost = (q / 2) * H;
          const sCost = (D / q) * S;
          holdingCosts.push(hCost);
          setupCosts.push(sCost);
          totalCosts.push(hCost + sCost);
        }

        // Add optimal point explicitly if it falls in range
        const totalOpt = (Q_opt / 2) * H + (D / Q_opt) * S;

        chartInstanceRef.current = new Chart(ctx, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Costo de Mantener Stock ((Q/2)*H)',
                data: holdingCosts.map((val, idx) => ({ x: labels[idx], y: val })),
                borderColor: 'rgba(59, 130, 246, 0.75)', // Blue
                backgroundColor: 'rgba(59, 130, 246, 0.05)',
                borderWidth: 2,
                pointRadius: 0,
                tension: 0.1,
              },
              {
                label: 'Costo de Realizar Pedidos ((D/Q)*S)',
                data: setupCosts.map((val, idx) => ({ x: labels[idx], y: val })),
                borderColor: 'rgba(245, 158, 11, 0.75)', // Orange
                backgroundColor: 'rgba(245, 158, 11, 0.05)',
                borderWidth: 2,
                pointRadius: 0,
                tension: 0.1,
              },
              {
                label: 'Costo de Gestión Total Anual',
                data: totalCosts.map((val, idx) => ({ x: labels[idx], y: val })),
                borderColor: 'rgba(16, 185, 129, 0.95)', // Emerald green
                backgroundColor: 'rgba(16, 185, 129, 0.03)',
                borderWidth: 3,
                pointRadius: 0,
                tension: 0.1,
              },
              {
                label: 'Lote Óptimo EOQ',
                data: [{ x: Q_opt, y: totalOpt }],
                borderColor: 'rgb(255, 193, 7)', // Yellow gold
                backgroundColor: 'rgb(255, 193, 7)',
                pointRadius: 8,
                pointHoverRadius: 10,
                showLine: false,
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: {
                display: true,
                labels: { color: 'rgb(209, 213, 219)', font: { size: 11 } }
              },
              tooltip: {
                callbacks: {
                  label: (context) => {
                    const xVal = context.parsed?.x;
                    const yVal = context.parsed?.y;
                    const x = typeof xVal === 'number' ? xVal.toFixed(0) : '0';
                    const y = typeof yVal === 'number' ? yVal.toFixed(2) : '0.00';
                    return `${context.dataset.label}: Q=${x}, Costo=$${y}`;
                  }
                }
              }
            },
            scales: {
              x: {
                type: 'linear',
                title: {
                  display: true,
                  text: 'Cantidad de Lote de Compra (Q)',
                  color: 'rgb(209, 213, 219)',
                  font: { size: 12, weight: 'bold' }
                },
                ticks: { color: 'rgb(156, 163, 175)' },
                grid: { color: 'rgba(107, 114, 128, 0.15)' }
              },
              y: {
                title: {
                  display: true,
                  text: 'Costo Anual de Inventario ($)',
                  color: 'rgb(209, 213, 219)',
                  font: { size: 12, weight: 'bold' }
                },
                ticks: { color: 'rgb(156, 163, 175)' },
                grid: { color: 'rgba(107, 114, 128, 0.15)' }
              }
            }
          }
        });
      }
    }

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
      }
    };
  }, [solution]);

  // Export PDF Report handler
  const handleExportPDF = async () => {
    if (!solution.isLoaded) return;

    // Define table parameters row list
    const modelRows = [
      ['Demanda Anual (D)', `${solution.inputs.demand.toLocaleString()} unidades`],
      ['Costo de Realizar Pedidos (S)', `$${solution.inputs.setupCost.toFixed(2)}`],
      ['Costo de Almacenamiento Anual (H)', `$${solution.inputs.holdingCost.toFixed(2)} por unidad/año`],
      ['Costo Unitario de Compra (C)', `$${solution.inputs.unitCost.toFixed(2)}`],
      ['Tiempo de Espera de Proveedor (L)', `${solution.inputs.leadTime} días`]
    ];

    // Card summaries
    const cards = [
      { label: 'Lote Óptimo (Q*)', value: `${solution.eoq.toFixed(0)} u` },
      { label: 'Costo Total Anual', value: `$${solution.totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
      { label: 'Pedidos / Año (N)', value: `${solution.annualOrders.toFixed(1)}` },
      { label: 'Punto Reorden (R)', value: `${solution.reorderPoint.toFixed(0)} u` }
    ];

    // Detail rows
    const detailsRows = [
      ['Costo Anual de Compra (D * C)', `$${solution.annualProductCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
      ['Costo Anual de Ordenar (D/Q * S)', `$${solution.annualSetupCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
      ['Costo Anual de Mantener (Q/2 * H)', `$${solution.annualHoldingCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
      ['Costo Total Consolidado Anual', `$${solution.totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
      ['Tiempo de Ciclo entre Pedidos', `${solution.timeBetweenOrdersDays.toFixed(1)} días`]
    ];

    await exportToPDF({
      title: 'Reporte de Optimización de Inventario',
      moduleName: 'Teoría de Inventarios (EOQ Clásico)',
      modelDefinition: {
        headers: ['Parámetro de Inventario', 'Configuración Cargada'],
        rows: modelRows
      },
      chartCanvas: chartRef.current,
      results: {
        cards,
        table: {
          headers: ['Concepto Operativo / Costo', 'Valor Anual Estimado'],
          rows: detailsRows
        }
      },
      aiAnalysis: explanation
    });
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="mb-4">
        <h2 className="text-3xl font-bold text-white mb-2">Gestión y Teoría de Inventarios</h2>
        <p className="text-gray-400">Optimización de compras, lotes económicos de pedido (EOQ) y costos totales logísticos</p>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/50 rounded-xl text-red-300 text-sm animate-in fade-in">
          ⚠️ {error}
        </div>
      )}

      {/* Grid structure */}
      <div className="grid grid-cols-12 gap-6">
        
        {/* LEFT PANEL - INPUT FORM (5 cols) */}
        <div className="col-span-12 lg:col-span-5 space-y-6">
          <div className="p-6 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-gray-700/30">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Settings className="text-emerald-400 w-5 h-5" />
                Carga de Parámetros
              </h3>
              <button
                onClick={handleReset}
                className="text-xs text-slate-400 hover:text-red-400 transition-all duration-300 flex items-center gap-1.5 font-medium bg-gray-800/40 hover:bg-red-500/10 px-3 py-1.5 rounded-lg border border-gray-700/50 hover:border-red-500/30 shadow-md backdrop-blur-sm group"
              >
                <RotateCcw size={13} className="group-hover:-rotate-45 transition-transform duration-300" />
                Reiniciar a 0
              </button>
            </div>

            {/* Demand */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-gray-400 uppercase">
                Demanda Anual (D) <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                value={inputs.demand}
                onChange={(e) => setInputs({ ...inputs, demand: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                placeholder="Ej: 15000"
                disabled={isLoading}
                className="w-full h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
              />
              <span className="text-xxs text-gray-500">Unidades demandadas al año.</span>
            </div>

            {/* Setup Cost */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-gray-400 uppercase">
                Costo de Realizar Pedido (S) <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                value={inputs.setupCost}
                onChange={(e) => setInputs({ ...inputs, setupCost: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                placeholder="Ej: 80"
                disabled={isLoading}
                className="w-full h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
              />
              <span className="text-xxs text-gray-500">Costo fijo administrativo de mandar una orden al proveedor.</span>
            </div>

            {/* Holding Cost */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-gray-400 uppercase">
                Costo de Almacenamiento Anual (H) <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                value={inputs.holdingCost}
                onChange={(e) => setInputs({ ...inputs, holdingCost: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                placeholder="Ej: 2.5"
                disabled={isLoading}
                className="w-full h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
              />
              <span className="text-xxs text-gray-500">Costo anual de mantener una unidad guardada en almacén.</span>
            </div>

            {/* Unit Cost */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-gray-400 uppercase">Costo Unitario de Compra (C)</label>
              <input
                type="number"
                value={inputs.unitCost}
                onChange={(e) => setInputs({ ...inputs, unitCost: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                placeholder="Ej: 15"
                disabled={isLoading}
                className="w-full h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
              />
              <span className="text-xxs text-gray-500">Valor de compra de cada producto (Opcional).</span>
            </div>

            {/* Lead Time */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-gray-400 uppercase">Tiempo de Espera del Proveedor (L)</label>
              <input
                type="number"
                value={inputs.leadTime}
                onChange={(e) => setInputs({ ...inputs, leadTime: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                placeholder="Ej: 5"
                disabled={isLoading}
                className="w-full h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
              />
              <span className="text-xxs text-gray-500">Días que tarda el proveedor en entregar el pedido (Opcional).</span>
            </div>

            {/* Action solver button */}
            <button
              onClick={handleSolve}
              disabled={isLoading}
              className="w-full py-3 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white font-semibold rounded-lg shadow-lg hover:shadow-emerald-500/20 active:scale-95 transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader size={18} className="animate-spin" />
                  Calculando Lote Óptimo...
                </>
              ) : (
                <>
                  <Zap size={16} />
                  Resolver Modelo
                </>
              )}
            </button>
          </div>
        </div>

        {/* RIGHT PANEL - RESULTS (7 cols) */}
        <div className="col-span-12 lg:col-span-7 space-y-6">
          {solution.isLoaded && (
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-gray-800/30 p-4 rounded-xl border border-gray-700/50 gap-4 animate-in fade-in">
              <div>
                <h3 className="text-base font-semibold text-white">Análisis de Lote Óptimo</h3>
                <p className="text-xs text-gray-400">Generá e imprimí el informe de consultoría en PDF</p>
              </div>
              <ExportButton onExport={handleExportPDF} />
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* EOQ Lote Óptimo */}
            <div className="p-5 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-2">
              <span className="text-xxs uppercase tracking-wider text-gray-500 font-semibold flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-blue-400" />
                Lote Óptimo de Compra (Q*)
              </span>
              {solution.isLoaded ? (
                <div className="space-y-0.5">
                  <p className="text-2xl font-bold font-mono text-blue-400">
                    {solution.eoq.toFixed(0)} <span className="text-xs font-sans text-gray-400 font-normal">unidades</span>
                  </p>
                  <p className="text-xxs text-gray-500">Cantidad recomendada por pedido</p>
                </div>
              ) : (
                <p className="text-xs text-gray-600 py-3">Esperando cálculo...</p>
              )}
            </div>

            {/* Costo Anual Consolidado */}
            <div className="p-5 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-2">
              <span className="text-xxs uppercase tracking-wider text-gray-500 font-semibold flex items-center gap-1.5">
                <TrendingDown className="w-3.5 h-3.5 text-emerald-400" />
                Costo Anual de Gestión
              </span>
              {solution.isLoaded ? (
                <div className="space-y-0.5">
                  <p className="text-2xl font-bold font-mono text-emerald-400">
                    ${(solution.annualHoldingCost + solution.annualSetupCost).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  <p className="text-xxs text-gray-500">Costo total variable de gestión anual</p>
                </div>
              ) : (
                <p className="text-xs text-gray-600 py-3">Esperando cálculo...</p>
              )}
            </div>

            {/* Pedidos Anuales */}
            <div className="p-5 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-2">
              <span className="text-xxs uppercase tracking-wider text-gray-500 font-semibold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-orange-400" />
                Frecuencia de Compra (N)
              </span>
              {solution.isLoaded ? (
                <div className="space-y-0.5">
                  <p className="text-2xl font-bold font-mono text-orange-400">
                    {solution.annualOrders.toFixed(1)} <span className="text-xs font-sans text-gray-400 font-normal">pedidos/año</span>
                  </p>
                  <p className="text-xxs text-gray-500">Equivale a pedir cada {solution.timeBetweenOrdersDays.toFixed(0)} días</p>
                </div>
              ) : (
                <p className="text-xs text-gray-600 py-3">Esperando cálculo...</p>
              )}
            </div>

            {/* Punto de Reorden */}
            <div className="p-5 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-2">
              <span className="text-xxs uppercase tracking-wider text-gray-500 font-semibold flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-indigo-400" />
                Punto de Reorden (R)
              </span>
              {solution.isLoaded ? (
                <div className="space-y-0.5">
                  <p className="text-2xl font-bold font-mono text-indigo-400">
                    {solution.reorderPoint.toFixed(0)} <span className="text-xs font-sans text-gray-400 font-normal">unidades</span>
                  </p>
                  <p className="text-xxs text-gray-500">Pedir cuando el inventario baje a este nivel</p>
                </div>
              ) : (
                <p className="text-xs text-gray-600 py-3">Esperando cálculo...</p>
              )}
            </div>
          </div>

          {/* Chart Section */}
          <div className="p-6 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl relative flex flex-col min-h-[350px]">
            <h3 className="text-sm font-semibold text-white mb-4">Curvas de Costo y Trade-off de Inventarios</h3>
            {solution.isLoaded ? (
              <div className="flex-1 min-h-[280px]">
                <canvas ref={chartRef} className="w-full h-full" />
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center">
                <p className="text-xs text-gray-500">Resuelve el modelo para graficar las curvas de costo</p>
              </div>
            )}
          </div>

          {/* Strategic Analysis Panel */}
          {solution.isLoaded && explanation && (
            <div className="p-6 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2 border-b border-gray-700/30 pb-3">
                <Zap size={16} className="text-emerald-400" />
                Análisis Estratégico y Recomendaciones (IA)
              </h3>
              <div className="max-h-80 overflow-y-auto pr-2 custom-scrollbar">
                {renderMarkdownText(explanation)}
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
