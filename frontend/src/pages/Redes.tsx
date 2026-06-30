import { useEffect, useRef, useState } from 'react';
import { Network } from 'vis-network';
import { DataSet } from 'vis-data';
import { Play, RotateCcw, Plus, Trash2, HelpCircle, Network as NetIcon, ArrowRight } from 'lucide-react';
import ExportButton from '../components/ExportButton';
import { exportToPDF } from '../utils/pdfExport';
import { API_BASE } from '../config';

interface NodeItem {
  id: string;
  label: string;
}

interface EdgeItem {
  id: string;
  from: string;
  to: string;
  weight: string; // Keep as string for PERT "a,m,b" support
  directed: boolean;
}

export default function Redes() {
  const containerRef = useRef<HTMLDivElement>(null);
  const networkRef = useRef<Network | null>(null);
  const nodesDatasetRef = useRef<DataSet<any> | null>(null);
  const edgesDatasetRef = useRef<DataSet<any> | null>(null);

  // Graph state in React
  const [nodes, setNodes] = useState<NodeItem[]>(() => {
    const saved = localStorage.getItem('net_nodes');
    return saved ? JSON.parse(saved) : [];
  });

  const [edges, setEdges] = useState<EdgeItem[]>(() => {
    const saved = localStorage.getItem('net_edges');
    return saved ? JSON.parse(saved) : [];
  });

  // Form states
  const [nodeInput, setNodeInput] = useState('');
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeWeight, setEdgeWeight] = useState('1');
  const [edgeDirected, setEdgeDirected] = useState(false);

  // Algorithm states
  const [algorithm, setAlgorithm] = useState<'prim' | 'kruskal' | 'dijkstra' | 'ford-fulkerson' | 'cpm' | 'pert'>('dijkstra');
  const [dijkstraSource, setDijkstraSource] = useState('1');
  const [dijkstraTarget, setDijkstraTarget] = useState('5');
  const [flowSource, setFlowSource] = useState('1');
  const [flowSink, setFlowSink] = useState('5');

  // Solution/Result states
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultTitle, setResultTitle] = useState('Esperando resolución...');
  const [resultDetails, setResultDetails] = useState('');
  const [resultColor, setResultColor] = useState('#10b981');

  // Persist graph structure
  useEffect(() => {
    localStorage.setItem('net_nodes', JSON.stringify(nodes));
    localStorage.setItem('net_edges', JSON.stringify(edges));
  }, [nodes, edges]);

  // Sync state to vis-network
  useEffect(() => {
    if (nodesDatasetRef.current) {
      const currentIds = nodesDatasetRef.current.getIds();
      const nextIds = nodes.map(n => n.id);
      
      // Remove deleted nodes
      currentIds.forEach(id => {
        if (!nextIds.includes(String(id))) {
          nodesDatasetRef.current?.remove(id);
        }
      });
      
      // Add or update nodes
      nodes.forEach(n => {
        nodesDatasetRef.current?.update({ id: n.id, label: n.label });
      });
    }

    if (edgesDatasetRef.current) {
      const currentIds = edgesDatasetRef.current.getIds();
      const nextIds = edges.map(e => e.id);

      // Remove deleted edges
      currentIds.forEach(id => {
        if (!nextIds.includes(String(id))) {
          edgesDatasetRef.current?.remove(id);
        }
      });

      // Add or update edges
      edges.forEach(e => {
        edgesDatasetRef.current?.update({
          id: e.id,
          from: e.from,
          to: e.to,
          label: String(e.weight),
          arrows: e.directed ? 'to' : '',
        });
      });
    }
  }, [nodes, edges]);

  // Initialize vis-network
  useEffect(() => {
    if (containerRef.current) {
      nodesDatasetRef.current = new DataSet(nodes.map(n => ({ id: n.id, label: n.label })));
      edgesDatasetRef.current = new DataSet(edges.map(e => ({
        id: e.id,
        from: e.from,
        to: e.to,
        label: String(e.weight),
        arrows: e.directed ? 'to' : '',
      })));

      const data = {
        nodes: nodesDatasetRef.current,
        edges: edgesDatasetRef.current,
      };

      const options = {
        nodes: {
          shape: 'circle',
          size: 26,
          color: {
            background: '#1e293b',
            border: '#10b981',
            highlight: { background: '#10b981', border: '#ffffff' },
          },
          font: { color: '#ffffff', size: 14, face: 'Inter, sans-serif' },
          borderWidth: 2,
        },
        edges: {
          color: { color: '#64748b', highlight: '#f59e0b' },
          font: { color: '#38bdf8', align: 'top', size: 13, face: 'Inter, sans-serif' },
          smooth: false,
          width: 2,
        },
        physics: {
          enabled: true,
          solver: 'forceAtlas2Based',
          forceAtlas2Based: {
            gravitationalConstant: -50,
            centralGravity: 0.01,
            springLength: 100,
            springConstant: 0.08,
          },
        },
        interaction: {
          dragNodes: true,
          hover: true,
        },
      };

      networkRef.current = new Network(containerRef.current, data, options);

      // Clean default highlight on click canvas
      networkRef.current.on('click', () => {
        resetColors();
      });
    }

    return () => {
      if (networkRef.current) {
        networkRef.current.destroy();
        networkRef.current = null;
      }
    };
  }, []);

  const resetColors = () => {
    if (!nodesDatasetRef.current || !edgesDatasetRef.current) return;
    
    const nodesUpdate = nodes.map(n => ({
      id: n.id,
      color: { background: '#1e293b', border: '#10b981' },
    }));
    const edgesUpdate = edges.map(e => ({
      id: e.id,
      color: { color: '#64748b' },
      width: 2,
    }));

    nodesDatasetRef.current.update(nodesUpdate);
    edgesDatasetRef.current.update(edgesUpdate);
  };

  const highlightPath = (edgeIds: string[], nodeIds: string[], color: string) => {
    if (!nodesDatasetRef.current || !edgesDatasetRef.current) return;

    resetColors();

    const nodesUpdate = nodeIds.map(id => ({
      id,
      color: { background: color, border: '#ffffff' },
    }));

    const edgesUpdate = edgeIds.map(id => ({
      id,
      color: { color, highlight: color },
      width: 4,
    }));

    nodesDatasetRef.current.update(nodesUpdate);
    edgesDatasetRef.current.update(edgesUpdate);
  };

  // Handlers
  const handleAddNode = () => {
    const id = nodeInput.trim();
    if (!id) return;
    if (nodes.some(n => n.id === id)) {
      setError('Ya existe un nodo con ese nombre');
      return;
    }
    setNodes([...nodes, { id, label: id }]);
    setNodeInput('');
    setError(null);
  };

  const handleAddEdge = () => {
    if (!edgeFrom || !edgeTo) {
      setError('Debes seleccionar nodo de origen y destino');
      return;
    }
    if (edgeFrom === edgeTo) {
      setError('El origen y destino no pueden ser iguales');
      return;
    }
    const id = `e_${edgeFrom}_${edgeTo}_${Date.now()}`;
    const newEdge: EdgeItem = {
      id,
      from: edgeFrom,
      to: edgeTo,
      weight: edgeWeight,
      directed: edgeDirected,
    };
    setEdges([...edges, newEdge]);
    setEdgeFrom('');
    setEdgeTo('');
    setEdgeWeight('1');
    setError(null);
  };

  const handleRemoveNode = (id: string) => {
    setNodes(nodes.filter(n => n.id !== id));
    // Remove cascading edges
    setEdges(edges.filter(e => e.from !== id && e.to !== id));
    setError(null);
  };

  const handleRemoveEdge = (id: string) => {
    setEdges(edges.filter(e => e.id !== id));
    setError(null);
  };

  const handleClearGraph = () => {
    setNodes([]);
    setEdges([]);
    setResultTitle('Esperando resolución...');
    setResultDetails('');
    setError(null);
  };

  const handleSolve = async () => {
    if (nodes.length === 0) {
      setError('El grafo está vacío');
      return;
    }
    setIsLoading(true);
    setError(null);

    const extraParams: Record<string, string> = {};
    if (algorithm === 'dijkstra') {
      if (!dijkstraSource) {
        setError('Dijkstra requiere un nodo origen');
        setIsLoading(false);
        return;
      }
      extraParams.source = dijkstraSource;
      extraParams.target = dijkstraTarget;
    } else if (algorithm === 'ford-fulkerson') {
      if (!flowSource || !flowSink) {
        setError('Flujo Máximo requiere origen y sumidero');
        setIsLoading(false);
        return;
      }
      extraParams.source = flowSource;
      extraParams.sink = flowSink;
    }

    try {
      // Map edges to numbers for weight when sending to backend
      // except if it is PERT, we can just send it as weight strings to let the backend parse them
      const payloadEdges = edges.map(e => ({
        id: e.id,
        from: e.from,
        to: e.to,
        weight: e.weight,
        directed: e.directed,
      }));

      const response = await fetch(`${API_BASE}/api/network-solve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          algorithm,
          nodes,
          edges: payloadEdges,
          extraParams,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Error de red o servidor');
      }

      const json = await response.json();

      if (json.success && json.data) {
        setResultTitle(json.data.title);
        setResultDetails(json.data.details);
        setResultColor(json.data.color || '#10b981');
        
        if (json.data.pathEdges || json.data.pathNodes) {
          highlightPath(json.data.pathEdges || [], json.data.pathNodes || [], json.data.color || '#10b981');
        }
      } else {
        throw new Error(json.error || 'Error matemático');
      }
    } catch (err: any) {
      setError(err.message || 'Error al resolver la red');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportPDF = async () => {
    if (!resultDetails || resultTitle === 'Esperando resolución...') return;

    // Split resultDetails by IA separator
    const detailsParts = resultDetails.split('=== ANÁLISIS DE NEGOCIO (IA) ===');
    const mathDetails = detailsParts[0]?.trim() || '';
    const aiExplanation = detailsParts[1]?.trim() || 'Análisis no disponible.';

    // Model parameters (nodes + edges)
    const modelRows: string[][] = [];
    modelRows.push(['Nodos del Grafo', nodes.map(n => n.label).join(', ')]);
    edges.forEach((e, idx) => {
      modelRows.push([
        `Conexión ${idx + 1} (${e.from} a ${e.to})`,
        `Origen: ${e.from} | Destino: ${e.to} | Peso: ${e.weight} | Dirigido: ${e.directed ? 'Sí' : 'No'}`
      ]);
    });

    // KPI Cards
    const cards = [
      { label: 'Algoritmo Aplicado', value: algorithm.toUpperCase() },
      { label: 'Resolución de Red', value: resultTitle }
    ];

    // Math details table rows
    const detailsLines = mathDetails.split('\n').filter(line => line.trim().length > 0);
    const rows = detailsLines.map(line => {
      const parts = line.split(':');
      if (parts.length > 1) {
        return [parts[0].trim(), parts.slice(1).join(':').trim()];
      }
      return [line.trim(), ''];
    });

    const canvas = containerRef.current?.querySelector('canvas');

    await exportToPDF({
      title: 'Reporte de Redes y Grafos',
      moduleName: `Análisis de Redes y Grafos (${algorithm.toUpperCase()})`,
      modelDefinition: {
        headers: ['Parámetro del Grafo', 'Detalle Técnico'],
        rows: modelRows
      },
      chartCanvas: canvas,
      results: {
        cards,
        table: rows.length > 0 ? {
          headers: ['Etapa / Concepto', 'Detalle del Cálculo'],
          rows
        } : undefined
      },
      aiAnalysis: aiExplanation
    });
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="mb-4">
        <h2 className="text-3xl font-bold text-white mb-2">Modelos de Redes y Grafos</h2>
        <p className="text-gray-400">Análisis interactivo de flujos, rutas óptimas, árboles mínimos y planificación de proyectos (CPM/PERT)</p>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/50 rounded-xl text-red-300 text-sm animate-in fade-in">
          ⚠️ {error}
        </div>
      )}

      {/* Bento Grid */}
      <div className="grid grid-cols-12 gap-6">
        
        {/* LEFT COLUMN - CONTROLS (5 cols) */}
        <div className="col-span-12 lg:col-span-5 space-y-6">
          
          {/* Node and Edge management panel */}
          <div className="p-6 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-6">
            <div className="flex items-center justify-between pb-2 border-b border-gray-700/30">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <NetIcon className="text-emerald-400 w-5 h-5" />
                Construcción del Grafo
              </h3>
              <button
                onClick={handleClearGraph}
                className="text-xs text-slate-400 hover:text-red-400 transition-all duration-300 flex items-center gap-1.5 font-medium bg-gray-800/40 hover:bg-red-500/10 px-3 py-1.5 rounded-lg border border-gray-700/50 hover:border-red-500/30 shadow-md backdrop-blur-sm group"
              >
                <RotateCcw size={13} className="group-hover:-rotate-45 transition-transform duration-300" />
                Reiniciar a 0
              </button>
            </div>

            {/* Add Node */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide">Añadir Nodo</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={nodeInput}
                  onChange={(e) => setNodeInput(e.target.value)}
                  placeholder="Ej: A, B, 1, 2"
                  className="flex-1 h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
                <button
                  onClick={handleAddNode}
                  className="px-4 bg-emerald-500 hover:bg-emerald-600 text-white font-medium rounded-lg transition flex items-center gap-1 text-sm"
                >
                  <Plus size={16} />
                  Nodo
                </button>
              </div>
            </div>

            {/* Add Edge */}
            <div className="space-y-3 pt-2 border-t border-gray-700/40">
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide">Añadir Arista / Conexión</label>
              
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xxs text-gray-500 mb-1">Origen</label>
                  <select
                    value={edgeFrom}
                    onChange={(e) => setEdgeFrom(e.target.value)}
                    className="w-full h-10 px-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  >
                    <option value="">Seleccionar</option>
                    {nodes.map(n => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xxs text-gray-500 mb-1">Destino</label>
                  <select
                    value={edgeTo}
                    onChange={(e) => setEdgeTo(e.target.value)}
                    className="w-full h-10 px-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  >
                    <option value="">Seleccionar</option>
                    {nodes.map(n => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xxs text-gray-500 mb-1">
                    {algorithm === 'pert' ? 'Valores (a,m,b)' : 'Peso / Capacidad'}
                  </label>
                  <input
                    type="text"
                    value={edgeWeight}
                    onChange={(e) => setEdgeWeight(e.target.value)}
                    placeholder={algorithm === 'pert' ? 'Ej: 2,5,8' : 'Ej: 10'}
                    className="w-full h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                </div>
                <div className="h-10 flex items-center px-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={edgeDirected}
                      onChange={(e) => setEdgeDirected(e.target.checked)}
                      className="rounded border-gray-700 text-emerald-500 focus:ring-emerald-500 bg-gray-900"
                    />
                    <span className="text-gray-300 text-xs font-medium">¿Es Dirigido?</span>
                  </label>
                </div>
              </div>

              <button
                onClick={handleAddEdge}
                className="w-full h-10 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 font-semibold rounded-lg transition flex items-center justify-center gap-1 text-sm mt-2"
              >
                <Plus size={16} />
                Añadir Conexión
              </button>
            </div>

            {/* List of current nodes and edges */}
            <div className="pt-4 border-t border-gray-700/40 grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <span className="block text-xxs text-gray-400 uppercase font-semibold">Nodos ({nodes.length})</span>
                <div className="max-h-24 overflow-y-auto bg-gray-900/45 rounded-lg p-2 border border-gray-800 space-y-1">
                  {nodes.map(n => (
                    <div key={n.id} className="flex items-center justify-between text-xs text-gray-300 bg-gray-800/40 px-2 py-1 rounded">
                      <span>{n.label}</span>
                      <button onClick={() => handleRemoveNode(n.id)} className="text-red-400 hover:text-red-300">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <span className="block text-xxs text-gray-400 uppercase font-semibold">Aristas ({edges.length})</span>
                <div className="max-h-24 overflow-y-auto bg-gray-900/45 rounded-lg p-2 border border-gray-800 space-y-1">
                  {edges.map(e => (
                    <div key={e.id} className="flex items-center justify-between text-xs text-gray-300 bg-gray-800/40 px-2 py-1 rounded">
                      <span className="truncate max-w-[100px]">{e.from} {e.directed ? '→' : '—'} {e.to} ({e.weight})</span>
                      <button onClick={() => handleRemoveEdge(e.id)} className="text-red-400 hover:text-red-300">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Solver Settings */}
          <div className="p-6 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-4">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Play className="text-amber-500 w-5 h-5" />
              Algoritmo Solver
            </h3>

            <div className="space-y-2">
              <label className="block text-xs text-gray-400">Seleccionar Algoritmo</label>
              <select
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value as any)}
                className="w-full h-10 px-3 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              >
                <option value="dijkstra">Ruta Más Corta (Dijkstra)</option>
                <option value="prim">Árbol de Expansión Mínima (Prim)</option>
                <option value="kruskal">Árbol de Expansión Mínima (Kruskal)</option>
                <option value="ford-fulkerson">Flujo Máximo (Ford-Fulkerson)</option>
                <option value="cpm">Camino Crítico (CPM)</option>
                <option value="pert">Planificación Probabilística (PERT)</option>
              </select>
            </div>

            {/* Dijkstra params */}
            {algorithm === 'dijkstra' && (
              <div className="grid grid-cols-2 gap-3 animate-in slide-in-from-top-1 duration-200">
                <div>
                  <label className="block text-xxs text-gray-500 mb-1">Nodo de Origen</label>
                  <select
                    value={dijkstraSource}
                    onChange={(e) => setDijkstraSource(e.target.value)}
                    className="w-full h-10 px-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none"
                  >
                    <option value="">Seleccionar</option>
                    {nodes.map(n => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xxs text-gray-500 mb-1">Nodo Destino (Opcional)</label>
                  <select
                    value={dijkstraTarget}
                    onChange={(e) => setDijkstraTarget(e.target.value)}
                    className="w-full h-10 px-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none"
                  >
                    <option value="">Ninguno (Todos)</option>
                    {nodes.map(n => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Ford-Fulkerson params */}
            {algorithm === 'ford-fulkerson' && (
              <div className="grid grid-cols-2 gap-3 animate-in slide-in-from-top-1 duration-200">
                <div>
                  <label className="block text-xxs text-gray-500 mb-1">Nodo Fuente (Origen)</label>
                  <select
                    value={flowSource}
                    onChange={(e) => setFlowSource(e.target.value)}
                    className="w-full h-10 px-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none"
                  >
                    <option value="">Seleccionar</option>
                    {nodes.map(n => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xxs text-gray-500 mb-1">Nodo Sumidero (Destino)</label>
                  <select
                    value={flowSink}
                    onChange={(e) => setFlowSink(e.target.value)}
                    className="w-full h-10 px-2 bg-gray-900/50 border border-gray-700/50 rounded-lg text-white text-sm focus:outline-none"
                  >
                    <option value="">Seleccionar</option>
                    {nodes.map(n => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* PERT Hint */}
            {algorithm === 'pert' && (
              <p className="text-xxs text-emerald-400 bg-emerald-950/20 border border-emerald-900/30 p-2.5 rounded-lg animate-in fade-in">
                💡 **Consejo PERT**: Recordá ingresar el peso de las aristas en formato de tres estimaciones separadas por coma: `optimista,más probable,pesimista` (ej: `2,5,8`). El sistema calculará la duración esperada y las varianzas del proyecto.
              </p>
            )}

            {/* Action buttons */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={handleClearGraph}
                className="h-10 bg-gray-900/40 hover:bg-gray-800/40 border border-gray-700/50 text-gray-400 font-semibold rounded-lg transition flex items-center justify-center gap-1.5 text-xs"
              >
                <RotateCcw size={14} />
                Reiniciar Grafo
              </button>
              <button
                onClick={handleSolve}
                disabled={isLoading}
                className="h-10 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-lg transition flex items-center justify-center gap-1.5 text-xs shadow-lg shadow-emerald-500/20"
              >
                {isLoading ? 'Calculando...' : 'Resolver Grafo'}
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN - GRAPH CANVAS & RESULTS (7 cols) */}
        <div className="col-span-12 lg:col-span-7 space-y-6">
          
          {/* Canvas container */}
          <div className="p-6 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl relative flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-sm font-semibold text-white">Visualización de Grafo Interactivo</h3>
              <span className="text-xxs text-gray-500 bg-gray-900/40 px-2 py-1 rounded flex items-center gap-1">
                <HelpCircle size={12} className="text-gray-400" />
                Podés arrastrar los nodos
              </span>
            </div>
            
            <div 
              ref={containerRef} 
              className="w-full h-[380px] bg-slate-950/40 border border-slate-900/60 rounded-lg overflow-hidden relative" 
            />
          </div>

          {/* Results dashboard panel */}
          <div className="p-6 bg-gray-800/40 border border-gray-700/50 backdrop-blur-md rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-gray-700/30 pb-3">
              <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Resultados del Algoritmo</h3>
              {resultTitle !== 'Esperando resolución...' && (
                <ExportButton onExport={handleExportPDF} className="py-1.5 px-3 text-xs rounded-lg" />
              )}
            </div>
            
            <div className="p-4 bg-gray-900/40 border border-gray-800 rounded-lg space-y-2">
              <span className="text-xxs uppercase tracking-wider text-gray-500 font-semibold">Valor Resuelto</span>
              <p className="text-2xl font-bold font-mono transition-colors duration-300" style={{ color: resultColor }}>
                {resultTitle}
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="text-xxs uppercase tracking-wider text-gray-500 font-semibold">Detalles y Análisis de Negocio (IA)</span>
              <pre className="p-4 bg-gray-950/50 rounded-lg border border-gray-900 text-xs text-gray-300 font-mono whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
                {resultDetails || 'Hacé clic en "Resolver Grafo" para ver los resultados matemáticos y la consultoría del asistente de IA.'}
              </pre>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
