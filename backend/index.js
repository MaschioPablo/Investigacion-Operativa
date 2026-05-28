import express from 'express';
import cors from 'cors';
import solver from 'javascript-lp-solver';
import Groq from 'groq-sdk';

const app = express();
const port = 3000;

// Inicializar Groq con la clave proporcionada
const groq = new Groq({ apiKey: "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" });

app.use(cors());
app.use(express.json());

app.post('/api/optimize', (req, res) => {
    try {
        const { optimize, c1, c2, constraints } = req.body;

        // Estructura dinámica para javascript-lp-solver
        const model = {
            "optimize": "Z",
            "opType": optimize, // "max" o "min"
            "constraints": {},
            "variables": {
                "x1": { "Z": c1 },
                "x2": { "Z": c2 }
            }
        };

        // Construir restricciones dinámicamente
        constraints.forEach((c, index) => {
            const constraintName = `R${index}`;
            model.constraints[constraintName] = { [c.op]: c.b };
            model.variables.x1[constraintName] = c.a1;
            model.variables.x2[constraintName] = c.a2;
        });

        const results = solver.Solve(model);
        
        res.json({
            success: true,
            data: results
        });

    } catch (error) {
        console.error("Error al calcular la optimización:", error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Endpoint para procesar el lenguaje natural con Llama 3 (Groq)
app.post('/api/generate-model', async (req, res) => {
    try {
        const { prompt } = req.body;
        
        const systemMessage = `Eres un experto en investigación operativa. Tu trabajo es leer el texto del problema y extraer el modelo matemático de programación lineal (de 2 variables X1 y X2).
DEBES devolver ÚNICAMENTE un objeto JSON válido, sin texto adicional, sin código markdown, solo el JSON crudo con esta estructura exacta:
{
  "optimize": "max" o "min",
  "c1": numero (coeficiente de X1 en la función objetivo),
  "c2": numero (coeficiente de X2),
  "constraints": [
    { "a1": numero, "a2": numero, "op": "min"|"max"|"equal", "b": numero }
  ]
}
Recuerda: 
- "max" significa "menor o igual" (<=) para la restricción (ej: no sobrepasar un límite de horas).
- "min" significa "mayor o igual" (>=) para la restricción.
- "equal" significa igual (=).`;

        const chatCompletion = await groq.chat.completions.create({
            messages: [
                { role: "system", content: systemMessage },
                { role: "user", content: prompt }
            ],
            model: "llama-3.1-8b-instant", 
            temperature: 0,
            response_format: { type: "json_object" }
        });

        const jsonText = chatCompletion.choices[0]?.message?.content;
        const modelData = JSON.parse(jsonText);

        res.json({ success: true, data: modelData });
    } catch (error) {
        console.error("Error AI:", error);
        res.status(500).json({ success: false, error: "Error al generar modelo con IA" });
    }
});

// Endpoint para cálculos de Redes y Grafos
app.post('/api/network-solve', (req, res) => {
    try {
        const { algorithm, nodes, edges, extraParams } = req.body;
        
        let result = {};

        // Helper para Kruskal y Prim
        const getMSTEdges = (sortedEdges, isPrim = false) => {
            if (isPrim) {
                if (nodes.length === 0) return { edges: [], nodes: [], weight: 0 };
                const mstEdges = [];
                const inMst = new Set([nodes[0].id]);
                let weight = 0;
                
                while (inMst.size < nodes.length) {
                    let minW = Infinity;
                    let minE = null;
                    for (const e of edges) {
                        const fromIn = inMst.has(e.from);
                        const toIn = inMst.has(e.to);
                        if ((fromIn && !toIn) || (!fromIn && toIn && !e.directed)) {
                            if (e.weight < minW) { minW = e.weight; minE = e; }
                        }
                    }
                    if (!minE) break;
                    mstEdges.push(minE.id);
                    weight += minE.weight;
                    inMst.add(minE.from);
                    inMst.add(minE.to);
                }
                return { edges: mstEdges, nodes: Array.from(inMst), weight };
            } else {
                const parent = {};
                nodes.forEach(n => parent[n.id] = n.id);
                const find = (i) => parent[i] === i ? i : parent[i] = find(parent[i]);
                const union = (i, j) => parent[find(i)] = find(j);
                
                const mstEdges = [];
                const mstNodes = new Set();
                let weight = 0;
                
                sortedEdges.forEach(e => {
                    if (find(e.from) !== find(e.to)) {
                        union(e.from, e.to);
                        mstEdges.push(e.id);
                        mstNodes.add(e.from);
                        mstNodes.add(e.to);
                        weight += e.weight;
                    }
                });
                return { edges: mstEdges, nodes: Array.from(mstNodes), weight };
            }
        };

        if (algorithm === 'kruskal' || algorithm === 'prim') {
            const sortedEdges = [...edges].sort((a, b) => a.weight - b.weight);
            const mst = getMSTEdges(sortedEdges, algorithm === 'prim');
            result = {
                title: `Peso Total: ${mst.weight}`,
                details: mst.edges.length !== nodes.length - 1 ? 'Alerta: Grafo no conexo. Bosque generado.' : `Árbol de Expansión Mínima (${algorithm.toUpperCase()})`,
                pathEdges: mst.edges,
                pathNodes: mst.nodes,
                color: '#10b981'
            };
        } 
        else if (algorithm === 'dijkstra') {
            const { source, target } = extraParams;
            if (!source) throw new Error("Falta nodo de origen");
            
            const dist = {}; const prev = {}; const q = new Set();
            nodes.forEach(n => { dist[n.id] = Infinity; prev[n.id] = null; q.add(n.id); });
            dist[source] = 0;

            while (q.size > 0) {
                let u = ''; let minDist = Infinity;
                q.forEach(node => { if (dist[node] < minDist) { minDist = dist[node]; u = node; } });
                if (!u || dist[u] === Infinity || u === target) break;
                q.delete(u);

                const neighbors = edges.filter(e => e.from === u || (!e.directed && e.to === u));
                neighbors.forEach(e => {
                    const v = e.from === u ? e.to : e.from;
                    if (q.has(v)) {
                        const alt = dist[u] + e.weight;
                        if (alt < dist[v]) { dist[v] = alt; prev[v] = { node: u, edge: e.id }; }
                    }
                });
            }

            if (target) {
                if (dist[target] === Infinity) {
                    result = { title: 'Inalcanzable', details: `No hay ruta de ${source} a ${target}`, pathEdges: [], pathNodes: [] };
                } else {
                    const pathEdges = []; const pathNodes = [target];
                    let curr = target;
                    while (prev[curr]) {
                        pathEdges.push(prev[curr].edge);
                        curr = prev[curr].node;
                        pathNodes.push(curr);
                    }
                    result = { title: `Distancia: ${dist[target]}`, details: `Ruta: ${pathNodes.reverse().join(' -> ')}`, pathEdges, pathNodes, color: '#38bdf8' };
                }
            } else {
                let details = '';
                for (const [node, d] of Object.entries(dist)) details += `${source} -> ${node}: ${d === Infinity ? 'Inalcanzable' : d}\n`;
                result = { title: 'Dijkstra desde Origen', details, pathEdges: [], pathNodes: [source], color: '#38bdf8' };
            }
        }
        else if (algorithm === 'ford-fulkerson') {
            const { source, sink } = extraParams;
            if (!source || !sink) throw new Error("Falta fuente o sumidero");

            const adj = {};
            nodes.forEach(n => adj[n.id] = []);
            edges.forEach(e => {
                if (!e.directed) throw new Error('Se requiere grafo dirigido para Flujo Máximo');
                adj[e.from].push({ v: e.to, cap: e.weight, flow: 0, rev: adj[e.to].length, isOrig: true, id: e.id });
                adj[e.to].push({ v: e.from, cap: 0, flow: 0, rev: adj[e.from].length - 1, isOrig: false, id: e.id });
            });

            let maxFlow = 0;
            const parent = {};

            const bfs = () => {
                const visited = new Set([source]);
                const q = [source];
                parent[source] = null;
                while (q.length > 0) {
                    const u = q.shift();
                    if (u === sink) return true;
                    for (let i = 0; i < adj[u].length; i++) {
                        const edge = adj[u][i];
                        if (!visited.has(edge.v) && edge.cap - edge.flow > 0) {
                            visited.add(edge.v);
                            parent[edge.v] = { u, idx: i };
                            q.push(edge.v);
                        }
                    }
                }
                return false;
            };

            while (bfs()) {
                let pathFlow = Infinity;
                let s = sink;
                while (s !== source) {
                    const p = parent[s];
                    pathFlow = Math.min(pathFlow, adj[p.u][p.idx].cap - adj[p.u][p.idx].flow);
                    s = p.u;
                }
                s = sink;
                while (s !== source) {
                    const p = parent[s];
                    const edge = adj[p.u][p.idx];
                    edge.flow += pathFlow;
                    adj[s][edge.rev].flow -= pathFlow;
                    s = p.u;
                }
                maxFlow += pathFlow;
            }

            const flowEdges = [];
            let details = 'Flujos:\n';
            nodes.forEach(n => {
                adj[n.id].forEach(e => {
                    if (e.isOrig && e.flow > 0) {
                        flowEdges.push(e.id);
                        details += `${n.id} -> ${e.v}: ${e.flow} / ${e.cap}\n`;
                    }
                });
            });
            result = { title: `Flujo Máximo: ${maxFlow}`, details, pathEdges: flowEdges, pathNodes: [source, sink], color: '#a855f7' };
        }
        else if (algorithm === 'cpm' || algorithm === 'pert') {
            const inDegree = {}; const adj = {};
            nodes.forEach(n => { inDegree[n.id] = 0; adj[n.id] = []; });
            edges.forEach(e => {
                if (!e.directed) throw new Error('CPM/PERT requiere grafo dirigido (AOA)');
                adj[e.from].push({ to: e.to, w: e.weight, id: e.id });
                inDegree[e.to]++;
            });

            const topOrder = []; const q = [];
            nodes.forEach(n => { if (inDegree[n.id] === 0) q.push(n.id); });
            while (q.length > 0) {
                const u = q.shift();
                topOrder.push(u);
                adj[u].forEach(edge => { if (--inDegree[edge.to] === 0) q.push(edge.to); });
            }
            if (topOrder.length !== nodes.length) throw new Error('El grafo tiene ciclos');

            const ES = {}; topOrder.forEach(u => ES[u] = 0);
            topOrder.forEach(u => {
                adj[u].forEach(edge => { if (ES[u] + edge.w > ES[edge.to]) ES[edge.to] = ES[u] + edge.w; });
            });

            const projectTime = Math.max(...Object.values(ES));
            const LF = {}; topOrder.forEach(u => LF[u] = projectTime);
            for (let i = topOrder.length - 1; i >= 0; i--) {
                const u = topOrder[i];
                adj[u].forEach(edge => { if (LF[edge.to] - edge.w < LF[u]) LF[u] = LF[edge.to] - edge.w; });
            }

            const criticalEdges = []; const criticalNodes = new Set();
            let details = 'Nodos [ES, LF]:\n';
            nodes.forEach(n => details += `${n.id}: [${ES[n.id]}, ${LF[n.id]}]\n`);
            details += '\nAristas (Holgura):\n';
            edges.forEach(e => {
                const slack = LF[e.to] - ES[e.from] - e.weight;
                details += `${e.from}->${e.to}: H=${slack}\n`;
                if (slack === 0) { criticalEdges.push(e.id); criticalNodes.add(e.from); criticalNodes.add(e.to); }
            });

            result = { title: `Tiempo Total: ${projectTime}`, details, pathEdges: criticalEdges, pathNodes: Array.from(criticalNodes), color: '#ef4444' };
        }

        res.json({ success: true, data: result });
    } catch (error) {
        console.error("Error en algoritmo de red:", error);
        res.status(500).json({ success: false, error: error.message });
    }
});

app.listen(port, () => {
    console.log(`🚀 Backend genérico de optimización corriendo en http://localhost:${port}`);
});
