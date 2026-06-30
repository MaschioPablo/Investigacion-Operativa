import { useState, useRef, useEffect } from 'react';
import { LineChart, Settings, Plus, Zap, Loader, RotateCcw } from 'lucide-react';
import Chart from 'chart.js/auto';
import zoomPlugin from 'chartjs-plugin-zoom';
import ExportButton from './components/ExportButton';
import { exportToPDF } from './utils/pdfExport';
import { API_BASE } from './config';

Chart.register(zoomPlugin);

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
  sensitivityReport?: {
    objectiveValue: number;
    variables: Array<{
      name: string;
      value: number;
      reducedCost: number;
      currentCoef: number;
      allowableIncrease: number | string;
      allowableDecrease: number | string;
    }>;
    constraints: Array<{
      name: string;
      operator: string;
      slackOrSurplus: number;
      dualPrice: number;
      currentRhs: number;
      allowableIncrease: number | string;
      allowableDecrease: number | string;
    }>;
  };
}

const calculateChartLimit = (constraints: Constraint[], variables: Variable[], solution: SolutionData) => {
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

  return Math.ceil((maxVal * 1.2) / 10) * 10;
};

const calculateFeasibleVertices = (constraints: Constraint[], variables: Variable[], limitVal: number) => {
  const id1 = variables[0]?.id || '1';
  const id2 = variables[1]?.id || '2';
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

  // Simulation states
  const [simulatedCoefX1, setSimulatedCoefX1] = useState<number>(0);
  const [simulatedCoefX2, setSimulatedCoefX2] = useState<number>(0);
  const [isSimulating, setIsSimulating] = useState(false);

  // Synchronize simulated coefficients when solution is loaded
  useEffect(() => {
    if (solution.isLoaded && variables.length >= 2) {
      setSimulatedCoefX1(Number(variables[0]?.coefficient) || 0);
      setSimulatedCoefX2(Number(variables[1]?.coefficient) || 0);
      setIsSimulating(false);
    }
  }, [solution.isLoaded]);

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
        
        const limit = calculateChartLimit(constraints, variables, solution);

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

        const uniquePoints = calculateFeasibleVertices(constraints, variables, limit);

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

        // Determine optimal solution values and objective coefficients
        let optX1 = Number(solution.variables[id1]) || 0;
        let optX2 = Number(solution.variables[id2]) || 0;
        let optZ = solution.objectiveValue;
        let coef1 = Number(variables[0]?.coefficient) || 0;
        let coef2 = Number(variables[1]?.coefficient) || 0;

        if (isSimulating) {
          coef1 = simulatedCoefX1;
          coef2 = simulatedCoefX2;
          // Local optimization over existing vertices
          if (uniquePoints.length > 0) {
            let bestVal = optimizeType === 'max' ? -Infinity : Infinity;
            let bestVertex = uniquePoints[0];
            uniquePoints.forEach(v => {
              const val = coef1 * v.x + coef2 * v.y;
              if (optimizeType === 'max') {
                if (val > bestVal) {
                  bestVal = val;
                  bestVertex = v;
                }
              } else {
                if (val < bestVal) {
                  bestVal = val;
                  bestVertex = v;
                }
              }
            });
            optX1 = bestVertex.x;
            optX2 = bestVertex.y;
            optZ = bestVal;
          }
        }

        // Add Objective Function (Z) line dataset
        const objLinePoints = getLinePoints(coef1, coef2, optZ, limit);
        if (objLinePoints.length > 0) {
          datasets.push({
            label: `Función Objetivo: ${coef1.toFixed(1)}${variables[0]?.name || 'x₁'} + ${coef2.toFixed(1)}${variables[1]?.name || 'x₂'} = ${optZ.toFixed(2)}`,
            data: objLinePoints,
            borderColor: 'rgba(59, 130, 246, 0.9)',
            borderWidth: 3,
            borderDash: [6, 4],
            fill: false,
            tension: 0,
            pointRadius: 0,
            showLine: true,
          });
        }

        // Add Optimal Solution Point dataset
        datasets.push({
          label: isSimulating ? 'Solución Óptima (Simulada)' : 'Solución Óptima',
          data: [{ x: optX1, y: optX2 }],
          borderColor: isSimulating ? 'rgb(239, 68, 68)' : 'rgb(255, 193, 7)',
          backgroundColor: isSimulating ? 'rgb(239, 68, 68)' : 'rgb(255, 193, 7)',
          pointRadius: 10,
          pointHoverRadius: 12,
          pointBorderWidth: 3,
          pointBorderColor: 'rgb(255, 255, 255)',
          showLine: false,
        });

        chartInstanceRef.current = new Chart(ctx, {
          type: 'scatter',
          data: {
            datasets,
          },
          options: {
            responsive: true,
            maintainAspectRatio: true,
            animation: {
              duration: isSimulating ? 0 : 500, // No delay during interactive sliders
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
                border: {
                  color: 'rgba(255, 255, 255, 0.8)',
                  width: 3
                },
                grid: {
                  color: (context: any) => {
                    if (context.tick && context.tick.value === 0) {
                      return 'rgba(255, 255, 255, 0.8)'; // Highlight axis
                    }
                    return 'rgba(107, 114, 128, 0.2)';
                  },
                  lineWidth: (context: any) => {
                    if (context.tick && context.tick.value === 0) {
                      return 3;
                    }
                    return 1;
                  }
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
                border: {
                  color: 'rgba(255, 255, 255, 0.8)',
                  width: 3
                },
                grid: {
                  color: (context: any) => {
                    if (context.tick && context.tick.value === 0) {
                      return 'rgba(255, 255, 255, 0.8)'; // Highlight axis
                    }
                    return 'rgba(107, 114, 128, 0.2)';
                  },
                  lineWidth: (context: any) => {
                    if (context.tick && context.tick.value === 0) {
                      return 3;
                    }
                    return 1;
                  }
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
  }, [solution, simulatedCoefX1, simulatedCoefX2, isSimulating]);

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
      const response = await fetch(`${API_BASE}/api/optimize`, {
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
            .filter(key => key !== 'Z' && key !== 'feasible' && key !== 'result' && key !== 'bounded' && key !== 'sensitivityReport')
            .reduce((acc, key) => {
              acc[key] = data.data[key];
              return acc;
            }, {} as Record<string, number>),
          explanation: data.explanation || 'Solución óptima calculada.',
          sensitivityReport: data.data.sensitivityReport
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
      const response = await fetch(`${API_BASE}/api/generate-model`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prompt: aiPrompt }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Error al generar modelo');
      }

      const data = await response.json();

      if (data.success && data.data) {
        // Cargar el modelo generado en el formulario manual
        setOptimizeType(data.data.optimizeType);
        setVariables(data.data.variables);
        setConstraints(data.data.constraints);
        setActiveTab('manual');
        setAiPrompt('');

        // Resolver inmediatamente y de forma automática
        const payload = {
          optimizeType: data.data.optimizeType,
          variables: data.data.variables.map((v: any) => ({
            id: v.id,
            name: v.name,
            coefficient: v.coefficient === '' ? 0 : Number(v.coefficient),
          })),
          constraints: data.data.constraints.map((c: any) => {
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

        const solveResponse = await fetch(`${API_BASE}/api/optimize`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        if (!solveResponse.ok) {
          const errorData = await solveResponse.json().catch(() => ({}));
          throw new Error(errorData.error || 'Error al resolver el problema automáticamente');
        }

        const solveData = await solveResponse.json();
        if (solveData.success && solveData.data) {
          setSolution({
            isLoaded: true,
            objectiveValue: solveData.data.result !== undefined ? solveData.data.result : (solveData.data.Z || 0),
            variables: Object.keys(solveData.data)
              .filter(key => key !== 'Z' && key !== 'feasible' && key !== 'result' && key !== 'bounded' && key !== 'sensitivityReport')
              .reduce((acc, key) => {
                acc[key] = solveData.data[key];
                return acc;
              }, {} as Record<string, number>),
            explanation: solveData.explanation || 'Solución óptima calculada.',
            sensitivityReport: solveData.data.sensitivityReport
          });
        }
      } else {
        throw new Error('No se pudo generar el modelo');
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Error al generar/resolver el modelo';
      setError(errorMsg);
      console.error('❌ Error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Reiniciar el modelo a valores vacíos/cero
  const handleResetModel = () => {
    setOptimizeType('max');
    const defaultVariables: Variable[] = [
      { id: '1', name: 'x₁', coefficient: '' },
      { id: '2', name: 'x₂', coefficient: '' },
    ];
    setVariables(defaultVariables);
    setConstraints([
      { id: '1', variables: { '1': '', '2': '' }, operator: '<=', rhs: '' },
      { id: '2', variables: { '1': '', '2': '' }, operator: '<=', rhs: '' },
    ]);
    setSolution({
      isLoaded: false,
      objectiveValue: 0,
      variables: {},
      explanation: '',
    });
    setAiPrompt('');
    setError(null);
    setIsSimulating(false);
    
    // Limpiar localStorage
    localStorage.removeItem('lp_optimizeType');
    localStorage.removeItem('lp_variables');
    localStorage.removeItem('lp_constraints');
    localStorage.removeItem('lp_solution');
  };

  // Calculate simulated values for the UI
  let currentSimulatedZ = solution.objectiveValue;
  let simulatedX1 = solution.variables[variables[0]?.id || '1'] || 0;
  let simulatedX2 = solution.variables[variables[1]?.id || '2'] || 0;

  if (isSimulating && variables.length >= 2) {
    const limit = calculateChartLimit(constraints, variables, solution);
    const vertices = calculateFeasibleVertices(constraints, variables, limit);
    if (vertices.length > 0) {
      let bestVal = optimizeType === 'max' ? -Infinity : Infinity;
      let bestVertex = vertices[0];
      vertices.forEach(v => {
        const val = simulatedCoefX1 * v.x + simulatedCoefX2 * v.y;
        if (optimizeType === 'max') {
          if (val > bestVal) {
            bestVal = val;
            bestVertex = v;
          }
        } else {
          if (val < bestVal) {
            bestVal = val;
            bestVertex = v;
          }
        }
      });
      simulatedX1 = bestVertex.x;
      simulatedX2 = bestVertex.y;
      currentSimulatedZ = bestVal;
    }
  }

  const handleExportPDF = async () => {
    if (!solution.isLoaded) return;
    
    // Build model definition table rows
    const modelRows: string[][] = [
      ['Función Objetivo', `${optimizeType === 'max' ? 'Maximizar' : 'Minimizar'} Z = ` + variables.map(v => `${v.coefficient || 0}${v.name}`).join(' + ')]
    ];
    constraints.forEach((c, idx) => {
      const expr = variables.map(v => {
        const coef = c.variables[v.id];
        return `${coef === '' ? 0 : coef}${v.name}`;
      }).join(' + ');
      modelRows.push([`Restricción ${idx + 1}`, `${expr} ${c.operator} ${c.rhs}`]);
    });

    // Build KPI cards
    const cards = [
      { label: 'Valor Óptimo Z', value: solution.objectiveValue.toFixed(2) },
      { label: 'Tipo', value: optimizeType.toUpperCase() }
    ];
    variables.forEach(v => {
      cards.push({
        label: `Variable ${v.name}`,
        value: (solution.variables[v.id] || 0).toFixed(2)
      });
    });

    // Build results table from sensitivity report if available
    let tableData: any = undefined;
    if (solution.sensitivityReport) {
      const rows: string[][] = [];
      solution.sensitivityReport.variables.forEach(v => {
        const originalVar = variables.find(item => item.id === v.name);
        const name = originalVar ? originalVar.name : v.name;
        rows.push([
          `Variable ${name}`,
          `Valor: ${v.value.toFixed(2)}`,
          `Costo Reducido: ${v.reducedCost.toFixed(2)}`,
          `Coef. Actual: ${v.currentCoef.toFixed(2)}`
        ]);
      });
      solution.sensitivityReport.constraints.forEach(c => {
        rows.push([
          `Restricción ${c.name}`,
          `Holgura: ${c.slackOrSurplus.toFixed(2)}`,
          `Precio Sombra: $${c.dualPrice.toFixed(2)}`,
          `RHS Actual: ${c.currentRhs.toFixed(2)}`
        ]);
      });
      tableData = {
        headers: ['Componente', 'Valor / Holgura', 'Precio Sombra / Costo Red.', 'Límite Actual'],
        rows
      };
    }

    await exportToPDF({
      title: 'Reporte de Optimización Lineal',
      moduleName: 'Programación Lineal',
      modelDefinition: {
        headers: ['Componente del Modelo', 'Definición Matemática'],
        rows: modelRows
      },
      chartCanvas: chartRef.current,
      results: {
        cards,
        table: tableData
      },
      aiAnalysis: solution.explanation
    });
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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT PANEL - INPUTS (5 columns) */}
        <div className="col-span-1 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs text-gray-400 font-semibold uppercase tracking-wider">
              {activeTab === 'ai' ? 'Asistente Inteligente' : 'Entrada Manual'}
            </span>
            <button
              onClick={handleResetModel}
              className="text-xs text-slate-400 hover:text-red-400 transition-all duration-300 flex items-center gap-1.5 font-medium bg-gray-800/40 hover:bg-red-500/10 px-3 py-1.5 rounded-lg border border-gray-700/50 hover:border-red-500/30 shadow-md backdrop-blur-sm group"
            >
              <RotateCcw size={13} className="group-hover:-rotate-45 transition-transform duration-300" />
              Reiniciar a 0
            </button>
          </div>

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
        <div className="col-span-1 lg:col-span-7 space-y-6">
          {solution.isLoaded && (
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-gray-800/30 p-4 rounded-xl border border-gray-700/50 gap-4 animate-in fade-in">
              <div>
                <h3 className="text-base font-semibold text-white">Análisis de Solución</h3>
                <p className="text-xs text-gray-400">Generá y descargá el reporte ejecutivo formal de optimización</p>
              </div>
              <ExportButton onExport={handleExportPDF} />
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  <p className="text-2xl sm:text-3xl lg:text-4xl font-bold text-emerald-400 font-mono break-all">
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
                <p className="text-2xl sm:text-3xl font-bold text-indigo-400 uppercase">{optimizeType}</p>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

          {/* Simulación Dinámica Card */}
          {solution.isLoaded && variables.length >= 2 && (
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-semibold text-white">Simulación Dinámica</h3>
                {isSimulating && (
                  <button
                    onClick={() => {
                      setSimulatedCoefX1(Number(variables[0]?.coefficient) || 0);
                      setSimulatedCoefX2(Number(variables[1]?.coefficient) || 0);
                      setIsSimulating(false);
                    }}
                    className="text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 px-2.5 py-1 rounded-md transition font-medium"
                  >
                    Restablecer
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* Variable X1 Slider */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400 font-medium">Coeficiente {variables[0]?.name || 'x₁'}</span>
                    <span className="text-emerald-400 font-mono font-semibold">{simulatedCoefX1.toFixed(0)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max={Math.max((Number(variables[0]?.coefficient) || 100) * 3, 100)}
                    step="1"
                    value={simulatedCoefX1}
                    onChange={(e) => {
                      setSimulatedCoefX1(Number(e.target.value));
                      setIsSimulating(true);
                    }}
                    className="w-full h-1.5 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                  />
                </div>

                {/* Variable X2 Slider */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400 font-medium">Coeficiente {variables[1]?.name || 'x₂'}</span>
                    <span className="text-emerald-400 font-mono font-semibold">{simulatedCoefX2.toFixed(0)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max={Math.max((Number(variables[1]?.coefficient) || 100) * 3, 100)}
                    step="1"
                    value={simulatedCoefX2}
                    onChange={(e) => {
                      setSimulatedCoefX2(Number(e.target.value));
                      setIsSimulating(true);
                    }}
                    className="w-full h-1.5 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                  />
                </div>
              </div>

              {/* KPI Simulado */}
              {isSimulating && (
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-center justify-between">
                  <div>
                    <span className="text-xs text-emerald-400 font-medium">Nuevo Valor de Z Simulado</span>
                    <p className="text-2xl font-bold text-white font-mono">{currentSimulatedZ.toFixed(2)}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-gray-400">Coordenadas óptimas simuladas</span>
                    <p className="text-sm text-gray-300 font-mono">({simulatedX1.toFixed(2)}, {simulatedX2.toFixed(2)})</p>
                  </div>
                </div>
              )}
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

          {/* Sensitivity Report Panel */}
          {solution.isLoaded && solution.sensitivityReport && (
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl space-y-6">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2 border-b border-gray-700/50 pb-3">
                <Settings size={16} className="text-indigo-400" />
                Reporte de Sensibilidad (Rangos y Precios Sombra)
              </h3>

              {/* Variables Sensitivity Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Análisis de Variables (Coeficientes)</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-gray-700/50 text-gray-400 font-medium">
                        <th className="py-2">Variable</th>
                        <th className="py-2 text-right">Valor Óptimo</th>
                        <th className="py-2 text-right">Coef. Actual</th>
                        <th className="py-2 text-right">Costo Reducido</th>
                        <th className="py-2 text-right">Incremento Perm.</th>
                        <th className="py-2 text-right">Decremento Perm.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/30 text-gray-300 font-mono">
                      {solution.sensitivityReport.variables.map((v) => (
                        <tr key={v.name} className="hover:bg-gray-900/10">
                          <td className="py-2.5 font-sans font-medium text-white">{variables.find(item => item.id === v.name)?.name || v.name}</td>
                          <td className="py-2.5 text-right">{v.value.toFixed(2)}</td>
                          <td className="py-2.5 text-right">{v.currentCoef.toFixed(2)}</td>
                          <td className="py-2.5 text-right text-indigo-400">{v.reducedCost.toFixed(2)}</td>
                          <td className="py-2.5 text-right text-emerald-400">
                            {typeof v.allowableIncrease === 'number' ? v.allowableIncrease.toFixed(2) : v.allowableIncrease}
                          </td>
                          <td className="py-2.5 text-right text-red-400">
                            {typeof v.allowableDecrease === 'number' ? v.allowableDecrease.toFixed(2) : v.allowableDecrease}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Constraints Sensitivity Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Análisis de Restricciones (RHS)</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-gray-700/50 text-gray-400 font-medium">
                        <th className="py-2">Restricción</th>
                        <th className="py-2 text-right">RHS Actual</th>
                        <th className="py-2 text-right">Holgura/Exceso</th>
                        <th className="py-2 text-right">Precio Sombra</th>
                        <th className="py-2 text-right">Incremento Perm.</th>
                        <th className="py-2 text-right">Decremento Perm.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/30 text-gray-300 font-mono">
                      {solution.sensitivityReport.constraints.map((c) => (
                        <tr key={c.name} className="hover:bg-gray-900/10">
                          <td className="py-2.5 font-sans font-medium text-white">{c.name}</td>
                          <td className="py-2.5 text-right">{c.currentRhs.toFixed(2)}</td>
                          <td className="py-2.5 text-right">{c.slackOrSurplus.toFixed(2)}</td>
                          <td className="py-2.5 text-right text-indigo-400">{c.dualPrice.toFixed(2)}</td>
                          <td className="py-2.5 text-right text-emerald-400">
                            {typeof c.allowableIncrease === 'number' ? c.allowableIncrease.toFixed(2) : c.allowableIncrease}
                          </td>
                          <td className="py-2.5 text-right text-red-400">
                            {typeof c.allowableDecrease === 'number' ? c.allowableDecrease.toFixed(2) : c.allowableDecrease}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Explanation Panel */}
          {solution.isLoaded && solution.explanation && (
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2 border-b border-gray-700/50 pb-3">
                <Zap size={16} className="text-emerald-400" />
                Análisis de Solución (IA)
              </h3>
              <div className="max-h-96 overflow-y-auto pr-2 custom-scrollbar">
                {renderMarkdownText(solution.explanation)}
              </div>
            </div>
          )}

          {/* Radar de Sensibilidad Card */}
          {solution.isLoaded && solution.sensitivityReport && (
            <div className="p-6 bg-gray-800/50 border border-gray-700/50 rounded-xl space-y-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2 border-b border-gray-700/50 pb-3">
                <Settings size={16} className="text-indigo-400" />
                Radar de Sensibilidad (Holguras y Precios Sombra)
              </h3>
              <div className="space-y-4">
                {solution.sensitivityReport.constraints.map((c) => {
                  const isAgotado = c.slackOrSurplus === 0;
                  const usagePercent = c.currentRhs > 0 ? Math.min(100, Math.max(0, ((c.currentRhs - c.slackOrSurplus) / c.currentRhs) * 100)) : 100;
                  
                  return (
                    <div key={c.name} className="p-4 bg-gray-900/30 rounded-lg border border-gray-700/30 space-y-2">
                      <div className="flex justify-between items-center flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white text-sm">{c.name}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                            isAgotado 
                              ? 'bg-red-500/10 text-red-400 border border-red-500/20' 
                              : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          }`}>
                            {isAgotado ? 'Agotado (Activo)' : 'Holgura (Inactivo)'}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-gray-400">
                          Uso: {usagePercent.toFixed(0)}%
                        </span>
                      </div>
                      
                      {/* Progress Bar */}
                      <div className="w-full bg-gray-800 rounded-full h-2">
                        <div
                          className={`h-2 rounded-full transition-all duration-500 ${
                            isAgotado ? 'bg-gradient-to-r from-red-500 to-amber-500' : 'bg-gradient-to-r from-emerald-500 to-teal-500'
                          }`}
                          style={{ width: `${usagePercent}%` }}
                        />
                      </div>

                      <div className="flex justify-between items-center text-xs text-gray-400 pt-1">
                        <span>
                          {isAgotado 
                            ? `Precio Sombra: $${c.dualPrice.toFixed(2)}` 
                            : `Sobran: ${c.slackOrSurplus.toFixed(2)} unidades`
                          }
                        </span>
                        <span>RHS: {c.currentRhs.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
