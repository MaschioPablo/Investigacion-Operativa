import { Network } from 'vis-network';
import { DataSet } from 'vis-data';
import { API_BASE } from './config';

interface GraphNode {
    id: string;
    label: string;
}

interface GraphEdge {
    id: string;
    from: string;
    to: string;
    weight: number;
    directed: boolean;
}

export class NetworkApp {
    private nodesDataset: DataSet<any>;
    private edgesDataset: DataSet<any>;
    public network: Network | null = null;
    
    private edgesData: GraphEdge[] = [];
    private nodesData: GraphNode[] = [];

    constructor() {
        this.nodesDataset = new DataSet<any>([]);
        this.edgesDataset = new DataSet<any>([]);
        // Initialize network ONLY when container is visible
        this.initEventListeners();
    }

    private initNetwork() {
        const container = document.getElementById('network-canvas');
        if (!container) return;

        const data = {
            nodes: this.nodesDataset,
            edges: this.edgesDataset
        };
        
        const options = {
            nodes: {
                shape: 'circle',
                color: {
                    background: '#1a1c23',
                    border: '#f59e0b',
                    highlight: { background: '#f59e0b', border: '#ffffff' }
                },
                font: { color: '#ffffff' }
            },
            edges: {
                color: { color: '#9ca3af', highlight: '#f59e0b' },
                font: { color: '#38bdf8', align: 'top', strokeWidth: 0 },
                smooth: false
            },
            physics: {
                enabled: true,
                barnesHut: { gravitationalConstant: -2000, centralGravity: 0.3, springLength: 150 }
            }
        };

        this.network = new Network(container, data, options);
    }

    private initEventListeners() {
        const btnAddNode = document.getElementById('btn-add-node');
        const inputNodeId = document.getElementById('node-id') as HTMLInputElement;
        
        window.addEventListener('resize', () => {
            if (this.network) {
                this.network.redraw();
                this.network.fit();
            }
        });

        btnAddNode?.addEventListener('click', () => {
            const id = inputNodeId.value.trim();
            if (id) {
                this.addNode(id);
                inputNodeId.value = '';
            }
        });

        const btnAddEdge = document.getElementById('btn-add-edge');
        const inputFrom = document.getElementById('edge-from') as HTMLInputElement;
        const inputTo = document.getElementById('edge-to') as HTMLInputElement;
        const inputWeight = document.getElementById('edge-weight') as HTMLInputElement;
        const inputDirected = document.getElementById('edge-directed') as HTMLInputElement;

        btnAddEdge?.addEventListener('click', () => {
            const from = inputFrom.value.trim();
            const to = inputTo.value.trim();
            const weight = parseFloat(inputWeight.value) || 0;
            const directed = inputDirected.checked;
            
            if (from && to) {
                this.addEdge(from, to, weight, directed);
                inputFrom.value = '';
                inputTo.value = '';
                inputWeight.value = '1';
            }
        });

        const btnClear = document.getElementById('btn-clear-network');
        btnClear?.addEventListener('click', () => this.clearNetwork());

        const selectAlgo = document.getElementById('network-algorithm') as HTMLSelectElement;
        const dijkstraParams = document.getElementById('dijkstra-params');
        const flowParams = document.getElementById('flow-params');

        selectAlgo?.addEventListener('change', () => {
            if (dijkstraParams) dijkstraParams.classList.add('hidden');
            if (flowParams) flowParams.classList.add('hidden');
            
            if (selectAlgo.value === 'dijkstra') {
                if (dijkstraParams) dijkstraParams.classList.remove('hidden');
            } else if (selectAlgo.value === 'ford-fulkerson') {
                if (flowParams) flowParams.classList.remove('hidden');
            }
        });

        const btnSolve = document.getElementById('btn-solve-network');
        btnSolve?.addEventListener('click', () => this.solveNetwork());
    }

    private addNode(id: string) {
        if (!this.nodesDataset.get(id)) {
            this.nodesData.push({ id, label: id });
            this.nodesDataset.add({ id, label: id });
        }
    }

    private addEdge(from: string, to: string, weight: number, directed: boolean) {
        this.addNode(from);
        this.addNode(to);
        
        const id = `${from}-${to}-${weight}`;
        const edge = { id, from, to, weight, directed };
        this.edgesData.push(edge);
        
        this.edgesDataset.add({
            id,
            from,
            to,
            label: weight.toString(),
            arrows: directed ? 'to' : ''
        });
    }

    private clearNetwork() {
        this.nodesDataset.clear();
        this.edgesDataset.clear();
        this.nodesData = [];
        this.edgesData = [];
        this.resetColors();
        this.showResult('Grafo limpiado', '');
    }

    private resetColors() {
        const nodes = this.nodesDataset.get().map((n: any) => ({...n, color: undefined}));
        const edges = this.edgesDataset.get().map((e: any) => ({...e, color: undefined, width: 1}));
        this.nodesDataset.update(nodes);
        this.edgesDataset.update(edges);
    }

    private highlightPath(edgeIds: string[], nodeIds: string[], color: string = '#10b981') {
        const edges = edgeIds.map(id => ({ id, color: { color, highlight: color }, width: 3 }));
        const nodes = nodeIds.map(id => ({ id, color: { background: color, border: '#ffffff' } }));
        this.edgesDataset.update(edges);
        this.nodesDataset.update(nodes);
    }

    private showResult(title: string, details: string) {
        const titleEl = document.getElementById('net-result-title');
        const valEl = document.getElementById('net-result-value');
        const detailsEl = document.getElementById('net-result-details');
        
        if (titleEl) {
            titleEl.innerText = 'RESULTADO';
            titleEl.style.color = 'var(--text-muted)';
        }
        if (valEl) {
            valEl.innerText = title;
            valEl.style.color = 'var(--data-neon)';
        }
        if (detailsEl) {
            detailsEl.innerText = details;
            detailsEl.style.color = '#9ca3af';
        }
    }

    private showError(title: string, message: string) {
        const titleEl = document.getElementById('net-result-title');
        const valEl = document.getElementById('net-result-value');
        const detailsEl = document.getElementById('net-result-details');
        
        if (titleEl) {
            titleEl.innerText = 'ERROR';
            titleEl.style.color = '#ef4444'; // Red
        }
        if (valEl) {
            valEl.innerText = title;
            valEl.style.color = '#ef4444'; // Red
        }
        if (detailsEl) {
            detailsEl.innerText = message;
            detailsEl.style.color = '#ef4444'; // Red
        }
    }

    private async solveNetwork() {
        this.resetColors();
        const algo = (document.getElementById('network-algorithm') as HTMLSelectElement).value;
        
        if (this.nodesData.length === 0) {
            this.showResult('Error', 'El grafo está vacío.');
            return;
        }

        const titleEl = document.getElementById('net-result-value');
        if (titleEl) titleEl.innerText = "Calculando...";

        const extraParams: Record<string, string> = {};
        if (algo === 'dijkstra') {
            const source = (document.getElementById('dijkstra-source') as HTMLInputElement).value.trim();
            const target = (document.getElementById('dijkstra-target') as HTMLInputElement).value.trim();
            if (!source) {
                this.showError('Falta Origen', 'El algoritmo de Dijkstra requiere que especifiques al menos un nodo de Origen.');
                return;
            }
            extraParams.source = source;
            extraParams.target = target;
        } else if (algo === 'ford-fulkerson') {
            const source = (document.getElementById('flow-source') as HTMLInputElement).value.trim();
            const sink = (document.getElementById('flow-sink') as HTMLInputElement).value.trim();
            if (!source || !sink) {
                this.showError('Faltan Datos', 'Flujo Máximo requiere especificar tanto la Fuente como el Sumidero.');
                return;
            }
            extraParams.source = source;
            extraParams.sink = sink;
        }

        try {
            const response = await fetch(`${API_BASE}/api/network-solve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    algorithm: algo,
                    nodes: this.nodesData,
                    edges: this.edgesData,
                    extraParams
                })
            });

            if (!response.ok) throw new Error('Error de red o de servidor');

            const json = await response.json();
            
            if (json.success) {
                const { title, details, pathEdges, pathNodes, color } = json.data;
                this.showResult(title, details);
                if (pathEdges.length > 0 || pathNodes.length > 0) {
                    this.highlightPath(pathEdges, pathNodes, color || '#10b981');
                }
            } else {
                this.showResult('Error en Algoritmo', json.error || 'Error matemático');
            }
        } catch (error: any) {
            console.error(error);
            this.showResult('Error Backend', error.message || 'Error de conexión');
        }
    }
    public render() {
        if (!this.network) {
            this.initNetwork();
        } else {
            this.network.setSize('100%', '100%');
            this.network.redraw();
            this.network.fit();
        }
    }
}
