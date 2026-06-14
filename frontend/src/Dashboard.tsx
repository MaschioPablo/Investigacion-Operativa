import { useState, useRef, useEffect } from 'react';
import { LineChart, Settings, Plus, Zap, Loader } from 'lucide-react';
import Chart from 'chart.js/auto';
import zoomPlugin from 'chartjs-plugin-zoom';

Chart.register(zoomPlugin);

interface Variable {
  id: string;
  name: string;
  coefficient: number | '';
}

interface Constraint {
  id: string;
  variables: Record<string, number | ''>;
  operator: '<=' | '>=' | '=';
  rhs: number | '';
}

interface SolutionData {
  isLoaded: boolean;
  objectiveValue: number;
  variables: Record<string, number>;
  explanation: string;
}

export default function ProgramacionLineal() {
  // Tabs state
  const [activeTab, setActiveTab] = useState<'ai' | 'manual'>('manual');

  // Manual mode state
  const [optimizeType, setOptimizeType] = useState<'max' | 'min'>(() => {
    return (localStorage.getItem('lp_optimizeType') as 'max' | 'min') || 'max';
  });
  const [variables, setVariables] = useState<Variable[]>(() => {
    const saved = localStorage.getItem('lp_variables');
    return saved ? JSON.parse(saved) : [
      { id: '1', name: 'x₁', coefficient: 3 },
      { id: '2', name: 'x₂', coefficient: 2 },
    ];
  });
  const [constraints, setConstraints] = useState<Constraint[]>(() => {
    const saved = localStorage.getItem('lp_constraints');
    return saved ? JSON.parse(saved) : [
      { id: '1', variables: { '1': 2, '2': 1 }, operator: '<=', rhs: 100 },
      { id: '2', variables: { '1': 1, '2': 2 }, operator: '<=', rhs: 80 },
    ];
  });

  // AI mode state
  const [aiPrompt, setAiPrompt] = useState('');

  // Solution state
  const [solution, setSolution] = useState<SolutionData>(() => {
    const saved = localStorage.getItem('lp_solution');
    return saved ? JSON.parse(saved) : {
      isLoaded: false,
      objectiveValue: 0,
      variables: {},
      explanation: '',
    };
  });

  // Persist state
  useEffect(() => {
    localStorage.setItem('lp_optimizeType', optimizeType);
  }, [optimizeType]);

  useEffect(() => {
    localStorage.setItem('lp_variables', JSON.stringify(variables));
  }, [variables]);

  useEffect(() => {
    localStorage.setItem('lp_constraints', JSON.stringify(constraints));
  }, [constraints]);

  useEffect(() => {
    localStorage.setItem('lp_solution', JSON.stringify(solution));
  }, [solution]);

  // Loading state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Chart reference
  const chartRef = useRef<HTMLCanvasElement>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  // Initialize chart
  useEffect(() => {
    if (solution.isLoaded && chartRef.current) {
      // Destroy previous chart if exists
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
      }

      const ctx = chartRef.current.getContext('2d');
      if (ctx) {
        const id1 = variables[0]?.id || '1';
        const id2 = variables[1]?.id || '2';
        
        let maxVal = 50; // Default limit

        // Estimate plot limit dynamically based on intercepts
        constraints.forEach(c => {
          const ca1 = Number(c.variables[id1]) || 0;
          const ca2 = Number(c.variables[id2]) || 0;
          const cb = Number(c.rhs) || 0;
          
          if (ca1 > 0 && cb > 0) {
            maxVal = Math.max(maxVal, cb / ca1);
          }
          if (ca2 > 0 && cb > 0) {
            maxVal = Math.max(maxVal, cb / ca2);
          }
        });

        // Also check optimal solution values
        if (solution.isLoaded && solution.variables) {
          const solVal1 = Number(solution.variables[id1]) || 0;
          const solVal2 = Number(solution.variables[id2]) || 0;
          maxVal = Math.max(maxVal, solVal1, solVal2);
        }

        const limit = Math.ceil((maxVal * 1.2) / 10) * 10; // Dynamic scale rounded up to 10

        // Helper to intersect line a1*x1 + a2*x2 = b with the boundaries of [0, limit]x[0, limit]
        const getLinePoints = (a1: number, a2: number, b: number, limitVal: number) => {
          if (a1 === 0 && a2 === 0) return [];
          const pts: { x: number, y: number }[] = [];
          const tol = 1e-5;

          // x = 0 boundary
          if (Math.abs(a2) > tol) {
            const y = b / a2;
            if (y >= -tol && y <= limitVal + tol) {
              pts.push({ x: 0, y: Math.max(0, Math.min(limitVal, y)) });
            }
          }
          // x = limit boundary
          if (Math.abs(a2) > tol) {
            const y = (b - a1 * limitVal) / a2;
            if (y >= -tol && y <= limitVal + tol) {
              pts.push({ x: limitVal, y: Math.max(0, Math.min(limitVal, y)) });
            }
          }
          // y = 0 boundary
          if (Math.abs(a1) > tol) {
            const x = b / a1;
            if (x >= -tol && x <= limitVal + tol) {
              pts.push({ x: Math.max(0, Math.min(limitVal, x)), y: 0 });
            }
          }
          // y = limit boundary
          if (Math.abs(a1) > tol) {
            const x = (b - a2 * limitVal) / a1;
            if (x >= -tol && x <= limitVal + tol) {
              pts.push({ x: Math.max(0, Math.min(limitVal, x)), y: limitVal });
            }
          }

          // Deduplicate
          const uniquePts: { x: number, y: number }[] = [];
          for (const p of pts) {
            if (!uniquePts.some(up => Math.hypot(up.x - p.x, up.y - p.y) < tol)) {
              uniquePts.push(p);
            }
          }

          // Sort points so they connect correctly as a line segment
          if (uniquePts.length > 1) {
            uniquePts.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
          }
          return uniquePts;
        };

        // Algorithm to calculate dynamic vertices of the feasible region
        const getFeasibleVertices = (limitVal: number) => {
          const lines = [
            { a1: 1, a2: 0, b: 0 }, // x1 = 0
            { a1: 0, a2: 1, b: 0 }, // x2 = 0
            { a1: 1, a2: 0, b: limitVal }, // x1 = limitVal
            { a1: 0, a2: 1, b: limitVal }  // x2 = limitVal
          ];

          constraints.forEach(c => {
            const ca1 = Number(c.variables[id1]) || 0;
            const ca2 = Number(c.variables[id2]) || 0;
            const cb = Number(c.rhs) || 0;
            if (ca1 !== 0 || ca2 !== 0) {
              lines.push({ a1: ca1, a2: ca2, b: cb });
            }
          });

          const pts: { x: number, y: number }[] = [];
          const tol = 1e-4;

          // Intersect all pairs of boundary lines
          for (let i = 0; i < lines.length; i++) {
            for (let j = i + 1; j < lines.length; j++) {
              const l1 = lines[i];
              const l2 = lines[j];
              
              const det = l1.a1 * l2.a2 - l2.a1 * l1.a2;
              if (Math.abs(det) < 1e-9) continue;
              
              const x = (l1.b * l2.a2 - l2.b * l1.a2) / det;
              const y = (l1.a1 * l2.b - l2.a1 * l1.b) / det;
              
              // Check if intersection point is within bounds
              if (x >= -tol && x <= limitVal + tol && y >= -tol && y <= limitVal + tol) {
                // Check if it satisfies all constraints
                let isFeasible = true;
                for (const c of constraints) {
                  const ca1 = Number(c.variables[id1]) || 0;
                  const ca2 = Number(c.variables[id2]) || 0;
                  const cb = Number(c.rhs) || 0;
                  const val = ca1 * x + ca2 * y;
                  
                  if (c.operator === '<=') {
                    if (val > cb + tol) isFeasible = false;
                  } else if (c.operator === '>=') {
                    if (val < cb - tol) isFeasible = false;
                  } else if (c.operator === '=') {
                    if (Math.abs(val - cb) > tol) isFeasible = false;
                  }
                }
                if (isFeasible) {
                  pts.push({
                    x: Math.max(0, Math.min(limitVal, x)),
                    y: Math.max(0, Math.min(limitVal, y))
                  });
                }
              }
            }
          }

          // Deduplicate
          const uniquePts: { x: number, y: number }[] = [];
          for (const p of pts) {
            if (!uniquePts.some(up => Math.hypot(up.x - p.x, up.y - p.y) < 1e-4)) {
              uniquePts.push(p);
            }
          }

          // Sort radially around centroid
          if (uniquePts.length >= 3) {
            const cx = uniquePts.reduce((sum, p) => sum + p.x, 0) / uniquePts.length;
            const cy = uniquePts.reduce((sum, p) => sum + p.y, 0) / uniquePts.length;
            uniquePts.sort((a, b) => {
              const angleA = Math.atan2(a.y - cy, a.x - cx);
              const angleB = Math.atan2(b.y - cy, b.x - cx);
              return angleA - angleB;
            });
          }

          return uniquePts;
        };

        const uniquePoints = getFeasibleVertices(limit);

        // Connect back to the first point to enclose the polygon in Scatter
        const polygonData = [...uniquePoints];
        if (uniquePoints.length >= 3) {
          polygonData.push(uniquePoints[0]);
        }

        const datasets: any[] = [];

        // Add Feasible Region dataset
        if (uniquePoints.length > 0) {
          datasets.push({
            label: 'Región Factible',
            data: polygonData,
            borderColor: 'rgba(16, 185, 129, 0.8)',
            backgroundColor: 'rgba(16, 185, 129, 0.15)',
            borderWidth: uniquePoints.length === 2 ? 4 : 2,
            fill: uniquePoints.length >= 3,
            tension: 0, // 0 tension so it's a straight-edged polygon
            pointRadius: uniquePoints.length === 1 ? 6 : 4,
            pointBackgroundColor: 'rgb(16, 185, 129)',
            showLine: uniquePoints.length >= 2,
          });
        }

        // Add constraints lines
        constraints.forEach((c, idx) => {
          const ca1 = Number(c.variables[id1]) || 0;
          const ca2 = Number(c.variables[id2]) || 0;
          const cb = Number(c.rhs) || 0;
          
          const lineData = getLinePoints(ca1, ca2, cb, limit);
          if (lineData.length > 0) {
            const colors = [
              'rgba(59, 130, 246, 0.6)', // Blue
              'rgba(168, 85, 247, 0.6)', // Purple
              'rgba(245, 158, 11, 0.6)', // Orange
              'rgba(236, 72, 153, 0.6)', // Pink
              'rgba(6, 182, 212, 0.6)',  // Cyan
            ];
            const color = colors[idx % colors.length];

            datasets.push({
              label: `Restricción ${idx + 1}: ${ca1}${variables[0]?.name || 'x₁'} + ${ca2}${variables[1]?.name || 'x₂'} ${c.operator} ${cb}`,
              data: lineData,
              borderColor: color,
              borderWidth: 2,
              borderDash: [5, 5],
              fill: false,
              tension: 0,
              pointRadius: 0,
              showLine: true,
            });
          }
        });

        // Add Optimal Solution Point dataset
        if (solution.isLoaded && solution.variables) {
          const solX1 = Number(solution.variables[id1]);
          const solX2 = Number(solution.variables[id2]);
          if (!isNaN(solX1) && !isNaN(solX2)) {
            datasets.push({
              label: 'Solución Óptima',
              data: [{ x: solX1, y: solX2 }],
              borderColor: 'rgb(255, 193, 7)',
              backgroundColor: 'rgb(255, 193, 7)',
              pointRadius: 10,
              pointHoverRadius: 12,
              pointBorderWidth: 3,
              pointBorderColor: 'rgb(255, 255, 255)',
              showLine: false,
            });
          }
        }

        chartInstanceRef.current = new Chart(ctx, {
          type: 'scatter',
          data: {
            datasets,
          },
          options: {
            responsive: true,
            maintainAspectRatio: true,
            animation: {
              duration: 500,
            },
            plugins: {
              legend: {
                display: true,
                labels: {
                  color: 'rgb(209, 213, 219)',
                  font: { family: "'Inter', sans-serif", size: 12 },
                  padding: 15,
                },
              },
              tooltip: {
                backgroundColor: 'rgba(0, 0, 0, 0.8)',
                titleColor: 'rgb(255, 255, 255)',
                bodyColor: 'rgb(209, 213, 219)',
                borderColor: 'rgba(16, 185, 129, 0.5)',
                borderWidth: 1,
                padding: 10,
                displayColors: true,
              },
              zoom: {
                pan: {
                  enabled: true,
                  mode: 'xy',
                },
                zoom: {
                  wheel: {
                    enabled: true,
                  },
                  pinch: {
                    enabled: true,
                  },
                  mode: 'xy',
                },
              },
            },
            scales: {
              x: {
                min: 0,
                max: limit,
                title: {
                  display: true,
                  text: `Variable ${variables[0]?.name || 'X₁'}`,
                  color: 'rgb(209, 213, 219)',
                  font: { size: 14, weight: 'bold' },
                },
                ticks: {
                  color: 'rgb(156, 163, 175)',
                  font: { size: 11 },
                },
                grid: {
                  color: 'rgba(107, 114, 128, 0.2)',
                },
              },
              y: {
                min: 0,
                max: limit,
                title: {
                  display: true,
                  text: `Variable ${variables[1]?.name || 'X₂'}`,
                  color: 'rgb(209, 213, 219)',
                  font: { size: 14, weight: 'bold' },
                },
                ticks: {
                  color: 'rgb(156, 163, 175)',
                  font: { size: 11 },
                },
                grid: {
                  color: 'rgba(107, 114, 128, 0.2)',
                },
              },
            },
          },
        });
      }
    }

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
      }
    };
  }, [solution]);

  // Handlers
  const handleAddVariable = () => {
    const newId = String(Math.max(...variables.map(v => parseInt(v.id)), 0) + 1);
    setVariables([...variables, { id: newId, name: `x${newId}`, coefficient: 0 }]);
  };

  const handleAddConstraint = () => {
    const newId = String(Math.max(...constraints.map(c => parseInt(c.id)), 0) + 1);
    const newVars = variables.reduce((acc, v) => ({ ...acc, [v.id]: '' }), {});
    setConstraints([...constraints, { id: newId, variables: newVars, operator: '<=', rhs: '' }]);
  };

  const handleRemoveVariable = (id: string) => {
    if (variables.length > 1) {
      setVariables(variables.filter(v => v.id !== id));
    }
  };

  const handleRemoveConstraint = (id: string) => {
    setConstraints(constraints.filter(c => c.id !== id));
  };

  const handleUpdateVariable = (id: string, field: string, value: any) => {
    setVariables(variables.map(v =>
      v.id === id ? { ...v, [field]: value } : v
    ));
  };

  const handleUpdateConstraint = (id: string, field: string, value: any) => {
    setConstraints(constraints.map(c =>
      c.id === id ? { ...c, [field]: value } : c
    ));
  };

  // Resolver problema
  const handleSolveProblem = async () => {
    setIsLoading(true);
    setError(null);

    try {
      // Construir payload para el backend
      const payload = {
        optimizeType,
        variables: variables.map(v => ({
          id: v.id,
          name: v.name,
          coefficient: v.coefficient === '' ? 0 : Number(v.coefficient),
        })),
        constraints: constraints.map(c => {
          const vars: Record<string, number> = {};
          Object.keys(c.variables).forEach(vid => {
            vars[vid] = c.variables[vid] === '' ? 0 : Number(c.variables[vid]);
          });
          return {
            id: c.id,
            variables: vars,
            operator: c.operator,
            rhs: c.rhs === '' ? 0 : Number(c.rhs),
          };
        }),
      };

      // Enviar petición al backend
      const response = await fetch('http://localhost:3000/api/optimize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Error al resolver el problema');
      }

      const data = await response.json();

      if (data.success && data.data) {
        setSolution({
          isLoaded: true,
          objectiveValue: data.data.result !== undefined ? data.data.result : (data.data.Z || 0),
          variables: Object.keys(data.data)
            .filter(key => key !== 'Z' && key !== 'feasible' && key !== 'result' && key !== 'bounded')
            .reduce((acc, key) => {
              acc[key] = data.data[key];
              return acc;
            }, {} as Record<string, number>),
          explanation: data.explanation || 'Solución óptima calculada.',
        });
      } else {
        throw new Error(data.error || 'Error desconocido');
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Error al resolver el problema';
      setError(errorMsg);
      console.error('❌ Error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Generar modelo desde IA
  const handleGenerateModelFromAI = async () => {
    if (!aiPrompt.trim()) {
      setError('Por favor describe tu problema');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('http://localhost:3000/api/generate-model', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prompt: aiPrompt }),
      });

      if (!response.ok) {
        throw new Error('Error al generar modelo');
      }

      const data = await response.json();

      if (data.success && data.data) {
        // Cargar el modelo generado en el formulario manual
        setOptimizeType(data.data.optimizeType);
        setVariables(data.data.variables);
        setConstraints(data.data.constraints);
        setActiveTab('manual');
        setAiPrompt('');
      } else {
        throw new Error('No se pudo generar el modelo');
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Error al generar modelo';
      setError(errorMsg);
      console.error('❌ Error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h2 className="text-3xl font-bold text-white mb-2">Programación Lineal</h2>
        <p className="text-gray-400">Modelo Genérico N-Dimensional</p>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 rounded-lg text-red-300 text-sm">
          ⚠️ {error}
        </div>
      )}

      {/* Main Grid Layout */}
      <div className="grid grid-cols-12 gap-6">
        {/* LEFT PANEL - INPUTS (5 columns) */}
        <div className="col-span-5">
          {/* Tabs */}
          <div className="mb-6 flex gap-2 p-1 bg-gray-800/30 backdrop-blur-md rounded-xl border border-gray-700/50">
            <button
              onClick={() => setActiveTab('ai')}
              className={`flex-1 py-2.5 px-4 rounded-lg font-medium transition-all duration-300 flex items-center justify-center gap-2 ${
                activeTab === 'ai'
                  ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              disabled={isLoading}
            >
              <Zap size={16} />
              Asistente IA
            </button>
            <button
              onClick={() => setActiveTab('manual')}
              className={`flex-1 py-2.5 px-4 rounded-lg font-medium transition-all duration-300 flex items-center justify-center gap-2 ${
                activeTab === 'manual'
                  ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              disabled={isLoading}
            >
              <Settings size={16} />
              Carga Manual
            </button>
          </div>

          {/* AI Mode */}
          {activeTab === 'ai' && (
            <div className="space-y-4 animate-in fade-in">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-2">
                  Describe tu problema de optimización
                </label>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ej: Maximizar 3x + 2y sujeto a 2x + y ≤ 100, x + 2y ≤ 80, x,y ≥ 0"
                  disabled={isLoading}
                  className="w-full h-32 px-4 py-3 bg-gray-900/50 border border-gray-700/50 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-transparent resize-none disabled:opacity-50"
                />
              </div>
              <button
                onClick={handleGenerateModelFromAI}
                disabled={isLoading}
                className="w-full py-3 px-4 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-semibold rounded-lg hover:shadow-lg hover:shadow-emerald-500/30 transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <>
                    <Loader size={16} className="animate-spin" />
                    Generando...
                  </>
                ) : (
                  <>
                    <Zap size={16} />
                    Generar Modelo con IA
                  </>
                )}
              </button>
            </div>
          )}

          {/* Manual Mode */}
          {activeTab === 'manual' && (
            <div className="space-y-4 animate-in fade-in">
              {/* Función Objetivo */}
              <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl">
                <h3 className="text-sm font-semibold text-white mb-4">Función Objetivo</h3>
                <div className="flex gap-2 mb-4 items-center">
                  <select
                    value={optimizeType}
                    onChange={(e) => setOptimizeType(e.target.value as 'max' | 'min')}
                    disabled={isLoading}
                    className="px-3 py-2 h-10 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
                  >
                    <option value="max">Maximizar</option>
                    <option value="min">Minimizar</option>
                  </select>
                  <span className="text-gray-400 text-sm">Z =</span>
                </div>

                <div className="space-y-2">
                  {variables.map((variable) => (
                    <div key={variable.id} className="flex gap-2 items-center">
                      <input
                        type="number"
                        value={variable.coefficient}
                        onChange={(e) => {
                          const val = e.target.value;
                          handleUpdateVariable(variable.id, 'coefficient', val === '' ? '' : parseFloat(val));
                        }}
                        onFocus={(e) => e.target.select()}
                        disabled={isLoading}
                        className="w-16 h-10 px-3 py-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
                        placeholder="0"
                      />
                      <span className="text-gray-400 text-sm">×</span>
                      <input
                        type="text"
                        value={variable.name}
                        onChange={(e) => handleUpdateVariable(variable.id, 'name', e.target.value)}
                        disabled={isLoading}
                        className="flex-1 h-10 px-3 py-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
                        placeholder="x₁"
                      />
                      {variables.length > 1 && (
                        <button
                          onClick={() => handleRemoveVariable(variable.id)}
                          disabled={isLoading}
                          className="px-2 py-2 text-red-400 hover:bg-red-500/10 rounded-lg transition text-sm font-bold disabled:opacity-50"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <button
                  onClick={handleAddVariable}
                  disabled={isLoading}
                  className="mt-4 w-full py-2 px-3 text-sm text-emerald-400 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/5 transition flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Plus size={16} />
                  Añadir Variable
                </button>
              </div>

              {/* Restricciones */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-white">Restricciones</h3>
                {constraints.map((constraint, index) => (
                  <div key={constraint.id} className="p-4 bg-gray-800/50 border border-gray-700/50 rounded-xl">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-medium text-gray-400 uppercase">Restricción {index + 1}</span>
                      {constraints.length > 1 && (
                        <button
                          onClick={() => handleRemoveConstraint(constraint.id)}
                          disabled={isLoading}
                          className="text-red-400 hover:bg-red-500/10 p-1 rounded transition text-sm disabled:opacity-50"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex gap-2 items-center flex-wrap">
                        {variables.map((variable) => (
                          <div key={variable.id} className="flex gap-1 items-center">
                            <input
                              type="number"
                              value={constraint.variables[variable.id] !== undefined ? constraint.variables[variable.id] : ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                const updatedVars = { 
                                  ...constraint.variables, 
                                  [variable.id]: val === '' ? '' : parseFloat(val) 
                                };
                                handleUpdateConstraint(constraint.id, 'variables', updatedVars);
                              }}
                              onFocus={(e) => e.target.select()}
                              disabled={isLoading}
                              className="w-14 h-9 px-2 py-1 bg-gray-900/50 border border-gray-700/50 rounded-md text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
                              placeholder="0"
                            />
                            <span className="text-gray-400 text-xs whitespace-nowrap">{variable.name}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-2 items-center">
                        <select
                          value={constraint.operator}
                          onChange={(e) => handleUpdateConstraint(constraint.id, 'operator', e.target.value as '<=' | '>=' | '=')}
                          disabled={isLoading}
                          className="px-2 h-9 py-1 bg-gray-900/50 border border-gray-700/50 rounded-md text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
                        >
                          <option value="<=">&lt;=</option>
                          <option value=">=">&gt;=</option>
                          <option value="=">=</option>
                        </select>
                        <input
                          type="number"
                          value={constraint.rhs}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleUpdateConstraint(constraint.id, 'rhs', val === '' ? '' : parseFloat(val));
                          }}
                          onFocus={(e) => e.target.select()}
                          disabled={isLoading}
                          className="flex-1 h-9 px-2 py-1 bg-gray-900/50 border border-gray-700/50 rounded-md text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
                          placeholder="0"
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  onClick={handleAddConstraint}
                  disabled={isLoading}
                  className="w-full py-2.5 px-3 text-sm text-emerald-400 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/5 transition flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Plus size={16} />
                  Añadir Restricción
                </button>
              </div>

              {/* Solve Button */}
              <button
                onClick={handleSolveProblem}
                disabled={isLoading}
                className="w-full py-3 px-4 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-semibold rounded-lg hover:shadow-lg hover:shadow-emerald-500/30 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader size={18} className="animate-spin" />
                    Resolviendo...
                  </>
                ) : (
                  'Resolver Problema'
                )}
              </button>
            </div>
          )}
        </div>

        {/* RIGHT PANEL - RESULTS (7 columns) */}
        <div className="col-span-7 space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-4">
            {/* Valor Óptimo */}
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl">
              <p className="text-gray-400 text-xs font-medium uppercase mb-3">Valor Óptimo (Z)</p>
              {isLoading ? (
                <div className="space-y-2">
                  <div className="h-10 bg-gray-700/30 rounded animate-pulse"></div>
                  <p className="text-xs text-gray-600">Calculando...</p>
                </div>
              ) : solution.isLoaded ? (
                <div className="space-y-1">
                  <p className="text-4xl font-bold text-emerald-400 font-mono">
                    {solution.objectiveValue.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500">Solución óptima encontrada</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="h-10 bg-gray-700/30 rounded"></div>
                  <p className="text-xs text-gray-600">Esperando solución...</p>
                </div>
              )}
            </div>

            {/* Tipo de Optimización */}
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl">
              <p className="text-gray-400 text-xs font-medium uppercase mb-3">Tipo de Optimización</p>
              <div className="space-y-1">
                <p className="text-3xl font-bold text-indigo-400 uppercase">{optimizeType}</p>
                <p className="text-xs text-gray-500">
                  Objetivo: {optimizeType === 'max' ? 'Maximizar' : 'Minimizar'}
                </p>
              </div>
            </div>
          </div>

          {/* Variables Results */}
          {solution.isLoaded && (
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl">
              <h3 className="text-sm font-semibold text-white mb-4">Valores Óptimos de Variables</h3>
              <div className="grid grid-cols-2 gap-3">
                {variables.map((variable) => (
                  <div key={variable.id} className="p-4 bg-gray-900/30 rounded-lg border border-gray-700/30">
                    <p className="text-gray-400 text-xs mb-1">{variable.name}</p>
                    <p className="text-2xl font-bold text-white font-mono">
                      {solution.variables[variable.id]?.toFixed(2) || '0.00'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Explanation Panel */}
          {solution.isLoaded && solution.explanation && (
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl">
              <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                <Zap size={16} className="text-emerald-400" />
                Análisis de Solución (IA)
              </h3>
              <p className="text-gray-300 text-sm leading-relaxed">{solution.explanation}</p>
            </div>
          )}

          {/* Chart Container */}
          <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl relative w-full overflow-hidden" style={{ minHeight: '400px' }}>
            {solution.isLoaded ? (
              <canvas
                ref={chartRef}
                style={{
                  width: '100% !important',
                  height: '100% !important',
                  maxHeight: '400px',
                  display: 'block',
                }}
              />
            ) : (
              <div className="h-96 flex items-center justify-center">
                <div className="text-center">
                  <div className="w-16 h-16 rounded-xl bg-gray-700/30 mx-auto mb-4 flex items-center justify-center">
                    <LineChart className="w-8 h-8 text-gray-600" />
                  </div>
                  <p className="text-gray-300 text-sm font-medium">Región Factible</p>
                  <p className="text-xs text-gray-500 mt-2">Resuelve un problema para ver el gráfico</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
