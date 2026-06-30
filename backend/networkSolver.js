/**
 * Solver de Algoritmos de Redes para Investigación Operativa
 */

// Algoritmo de Dijkstra (Ruta Más Corta)
export function solveDijkstra(nodes, edges, source, target) {
  const adj = {};
  nodes.forEach(n => { adj[n.id] = []; });
  edges.forEach(e => {
    const w = Number(e.weight) || 0;
    adj[e.from].push({ to: e.to, weight: w, id: e.id });
    if (!e.directed) {
      adj[e.to].push({ to: e.from, weight: w, id: e.id });
    }
  });

  const dist = {};
  const parent = {};
  const parentEdge = {};
  const visited = new Set();

  nodes.forEach(n => { dist[n.id] = Infinity; });
  dist[source] = 0;

  for (let i = 0; i < nodes.length; i++) {
    let u = null;
    let minDist = Infinity;
    nodes.forEach(n => {
      if (!visited.has(n.id) && dist[n.id] < minDist) {
        minDist = dist[n.id];
        u = n.id;
      }
    });

    if (u === null || minDist === Infinity) break;
    visited.add(u);

    if (target && u === target) break;

    adj[u].forEach(edge => {
      if (!visited.has(edge.to)) {
        const alt = dist[u] + edge.weight;
        if (alt < dist[edge.to]) {
          dist[edge.to] = alt;
          parent[edge.to] = u;
          parentEdge[edge.to] = edge.id;
        }
      }
    });
  }

  // Si hay destino específico, reconstruir el camino
  if (target) {
    if (dist[target] === Infinity) {
      return {
        success: false,
        error: `No existe un camino transitable desde el nodo ${source} hasta el nodo ${target}.`
      };
    }

    const pathNodes = [];
    const pathEdges = [];
    const pathSteps = [];
    let curr = target;
    while (curr !== source) {
      pathNodes.push(curr);
      const edgeId = parentEdge[curr];
      if (edgeId) pathEdges.push(edgeId);
      
      const prev = parent[curr];
      const edge = adj[prev]?.find(e => e.to === curr && e.id === edgeId);
      if (edge) {
        pathSteps.push({ from: prev, to: curr, weight: edge.weight });
      }
      
      curr = prev;
    }
    pathNodes.push(source);
    pathNodes.reverse();
    pathEdges.reverse();
    pathSteps.reverse();

    const stepsStr = pathSteps.map(s => `- ${s.from} a ${s.to} (costo: ${s.weight})`).join('\n');

    return {
      success: true,
      title: `Camino Mínimo (Dijkstra): Costo = ${dist[target]}`,
      details: `Ruta óptima encontrada de ${source} a ${target}:\n` +
        `Camino: ${pathNodes.join(' -> ')}\n` +
        `Pasos intermedios:\n${stepsStr}\n` +
        `Costo acumulado: ${dist[target]}`,
      pathNodes,
      pathEdges,
      pathSteps,
      color: '#10b981' // Green
    };
  }

  // Si no hay destino, mostrar distancias a todos los nodos
  const lines = [`Resultados de distancias mínimas desde el origen "${source}":`];
  const pathNodes = [source];
  const pathEdges = [];

  Object.keys(dist).forEach(nid => {
    const d = dist[nid] === Infinity ? 'Inalcanzable' : dist[nid];
    lines.push(`- Al nodo "${nid}": distancia = ${d}`);
    if (dist[nid] !== Infinity && parentEdge[nid]) {
      pathEdges.push(parentEdge[nid]);
      pathNodes.push(nid);
    }
  });

  return {
    success: true,
    title: `Camino Mínimo desde "${source}"`,
    details: lines.join('\n'),
    pathNodes,
    pathEdges,
    color: '#10b981'
  };
}

// Algoritmo de Kruskal (Árbol de Expansión Mínima - MST)
export function solveKruskal(nodes, edges) {
  // Tratar todas las aristas como bidireccionales y ordenarlas por peso
  const sortedEdges = [...edges].map(e => ({
    ...e,
    weight: Number(e.weight) || 0
  })).sort((a, b) => a.weight - b.weight);

  const parent = {};
  nodes.forEach(n => { parent[n.id] = n.id; });

  function find(i) {
    if (parent[i] === i) return i;
    parent[i] = find(parent[i]);
    return parent[i];
  }

  function union(i, j) {
    const rootI = find(i);
    const rootJ = find(j);
    if (rootI !== rootJ) {
      parent[rootI] = rootJ;
      return true;
    }
    return false;
  }

  const mstEdges = [];
  const mstNodes = new Set();
  let totalWeight = 0;

  for (const e of sortedEdges) {
    if (find(e.from) !== find(e.to)) {
      union(e.from, e.to);
      mstEdges.push(e.id);
      mstNodes.add(e.from);
      mstNodes.add(e.to);
      totalWeight += e.weight;
    }
  }

  // Verificar si el grafo quedó completamente conectado
  const roots = new Set(nodes.map(n => find(n.id)));
  const isConnected = roots.size <= 1;

  let details = `Aristas seleccionadas para el MST (Kruskal):\n`;
  edges.forEach(e => {
    if (mstEdges.includes(e.id)) {
      details += `- Conexión ${e.from} - ${e.to} (Peso: ${e.weight})\n`;
    }
  });
  details += `\nCosto total del árbol de expansión mínima: ${totalWeight}`;
  if (!isConnected) {
    details += `\n\n⚠️ NOTA: El grafo original no está completamente conectado. Se formó un bosque de expansión mínima.`;
  }

  return {
    success: true,
    title: `MST (Kruskal): Costo Total = ${totalWeight}`,
    details,
    pathEdges: mstEdges,
    pathNodes: Array.from(mstNodes),
    color: '#a855f7' // Purple
  };
}

// Algoritmo de Prim (Árbol de Expansión Mínima - MST)
export function solvePrim(nodes, edges) {
  if (nodes.length === 0) return { success: false, error: 'El grafo está vacío.' };

  const adj = {};
  nodes.forEach(n => { adj[n.id] = []; });
  edges.forEach(e => {
    const w = Number(e.weight) || 0;
    adj[e.from].push({ to: e.to, weight: w, id: e.id });
    adj[e.to].push({ to: e.from, weight: w, id: e.id }); // MST asume no dirigido
  });

  const visited = new Set();
  const mstEdges = [];
  const mstNodes = [];
  let totalWeight = 0;

  // Empezar por el primer nodo
  const startNode = nodes[0].id;
  visited.add(startNode);
  mstNodes.push(startNode);

  const edgeCandidates = [];
  const addCandidates = (u) => {
    adj[u].forEach(edge => {
      if (!visited.has(edge.to)) {
        edgeCandidates.push({ from: u, ...edge });
      }
    });
  };

  addCandidates(startNode);

  while (visited.size < nodes.length) {
    // Buscar la arista candidata con el peso mínimo
    let minCandidateIdx = -1;
    let minCandidateWeight = Infinity;

    for (let i = 0; i < edgeCandidates.length; i++) {
      const c = edgeCandidates[i];
      if (!visited.has(c.to) && c.weight < minCandidateWeight) {
        minCandidateWeight = c.weight;
        minCandidateIdx = i;
      }
    }

    if (minCandidateIdx === -1) break; // Grafo no conexo

    const nextEdge = edgeCandidates[minCandidateIdx];
    visited.add(nextEdge.to);
    mstNodes.push(nextEdge.to);
    mstEdges.push(nextEdge.id);
    totalWeight += nextEdge.weight;

    addCandidates(nextEdge.to);
  }

  let details = `Aristas seleccionadas para el MST (Prim):\n`;
  edges.forEach(e => {
    if (mstEdges.includes(e.id)) {
      details += `- Conexión ${e.from} - ${e.to} (Peso: ${e.weight})\n`;
    }
  });
  details += `\nCosto total del árbol de expansión mínima: ${totalWeight}`;
  if (visited.size < nodes.length) {
    details += `\n\n⚠️ NOTA: El grafo no está completamente conexo. Quedaron nodos aislados.`;
  }

  return {
    success: true,
    title: `MST (Prim): Costo Total = ${totalWeight}`,
    details,
    pathEdges: mstEdges,
    pathNodes: mstNodes,
    color: '#38bdf8' // Sky Blue
  };
}

// Algoritmo de Ford-Fulkerson / Edmonds-Karp (Flujo Máximo)
export function solveFordFulkerson(nodes, edges, source, sink) {
  // Edmonds-Karp usando BFS para encontrar caminos aumentantes
  const cap = {};
  const flow = {};
  const adj = {};

  nodes.forEach(n => { adj[n.id] = []; });

  edges.forEach(e => {
    const w = Number(e.weight) || 0;
    const from = e.from;
    const to = e.to;
    
    // Inicializar capacidades
    const keyForward = `${from}->${to}`;
    cap[keyForward] = (cap[keyForward] || 0) + w;
    flow[keyForward] = 0;
    if (!adj[from].includes(to)) adj[from].push(to);

    // Para Ford-Fulkerson necesitamos canal de retorno en el grafo residual
    const keyBackward = `${to}->${from}`;
    if (cap[keyBackward] === undefined) {
      cap[keyBackward] = 0;
      flow[keyBackward] = 0;
    }
    if (!adj[to].includes(from)) adj[to].push(from);
  });

  if (!adj[source] || !adj[sink]) {
    return { success: false, error: 'El nodo origen o destino de flujo es inválido.' };
  }

  let maxFlow = 0;

  function bfs(parent) {
    const visited = new Set();
    const queue = [source];
    visited.add(source);

    while (queue.length > 0) {
      const u = queue.shift();

      for (const v of adj[u]) {
        const capacityResidual = cap[`${u}->${v}`] - flow[`${u}->${v}`];
        if (!visited.has(v) && capacityResidual > 0) {
          parent[v] = u;
          visited.add(v);
          if (v === sink) return true;
          queue.push(v);
        }
      }
    }
    return false;
  }

  const parent = {};
  while (bfs(parent)) {
    // Encontrar el cuello de botella
    let pathFlow = Infinity;
    let s = sink;
    while (s !== source) {
      const prev = parent[s];
      const residual = cap[`${prev}->${s}`] - flow[`${prev}->${s}`];
      pathFlow = Math.min(pathFlow, residual);
      s = prev;
    }

    // Aumentar el flujo en el camino
    s = sink;
    while (s !== source) {
      const prev = parent[s];
      flow[`${prev}->${s}`] += pathFlow;
      flow[`${s}->${prev}`] -= pathFlow; // flujo de retorno residual
      s = prev;
    }

    maxFlow += pathFlow;
  }

  // Generar detalles y encontrar aristas activas (las que llevan flujo)
  const pathEdges = [];
  const pathNodes = new Set([source, sink]);
  const detailsLines = [`Flujo distribuido por aristas:`];

  edges.forEach(e => {
    const key = `${e.from}->${e.to}`;
    const f = flow[key] || 0;
    if (f > 0) {
      detailsLines.push(`- De "${e.from}" a "${e.to}": flujo = ${f} / ${e.weight}`);
      pathEdges.push(e.id);
      pathNodes.add(e.from);
      pathNodes.add(e.to);
    }
  });

  detailsLines.push(`\nFlujo máximo total recibido en el sumidero "${sink}": ${maxFlow}`);

  return {
    success: true,
    title: `Flujo Máximo: ${maxFlow}`,
    details: detailsLines.join('\n'),
    pathEdges,
    pathNodes: Array.from(pathNodes),
    color: '#f59e0b' // Gold
  };
}

// Algoritmo CPM (Critical Path Method)
export function solveCPM(nodes, edges) {
  // Validamos que sea un DAG (Grafo Acíclico Dirigido)
  // Determinamos el early event time (TE) y late event time (TL) para cada nodo (suceso/evento)
  // AoA (Activity on Arrow) es el estándar de Investigación Operativa
  // Nodos = Eventos / Hitos
  // Aristas = Actividades con duración = peso

  const adj = {};
  const inDegree = {};
  nodes.forEach(n => {
    adj[n.id] = [];
    inDegree[n.id] = 0;
  });

  edges.forEach(e => {
    const w = Number(e.weight) || 0;
    adj[e.from].push({ to: e.to, weight: w, id: e.id });
    inDegree[e.to]++;
  });

  // Ordenamiento Topológico (Kahn's Algorithm)
  const queue = [];
  nodes.forEach(n => {
    if (inDegree[n.id] === 0) queue.push(n.id);
  });

  const topoOrder = [];
  while (queue.length > 0) {
    const u = queue.shift();
    topoOrder.push(u);

    adj[u].forEach(edge => {
      inDegree[edge.to]--;
      if (inDegree[edge.to] === 0) {
        queue.push(edge.to);
      }
    });
  }

  if (topoOrder.length < nodes.length) {
    return {
      success: false,
      error: 'El grafo de actividades contiene ciclos. El método de camino crítico (CPM) requiere una red dirigida acíclica.'
    };
  }

  // Forward Pass: Tiempos Early (TE)
  const TE = {};
  nodes.forEach(n => { TE[n.id] = 0; });

  topoOrder.forEach(u => {
    adj[u].forEach(edge => {
      if (TE[u] + edge.weight > TE[edge.to]) {
        TE[edge.to] = TE[u] + edge.weight;
      }
    });
  });

  // Encontrar el tiempo de duración del proyecto (máximo TE)
  let projectDuration = 0;
  nodes.forEach(n => {
    if (TE[n.id] > projectDuration) projectDuration = TE[n.id];
  });

  // Backward Pass: Tiempos Late (TL)
  const TL = {};
  nodes.forEach(n => { TL[n.id] = projectDuration; });

  // Reversa del orden topológico para el backward pass
  const reverseTopo = [...topoOrder].reverse();
  reverseTopo.forEach(u => {
    adj[u].forEach(edge => {
      if (TL[edge.to] - edge.weight < TL[u]) {
        TL[u] = TL[edge.to] - edge.weight;
      }
    });
  });

  // Calcular holgura de eventos e identificar actividades críticas
  const eventSlack = {};
  const criticalEdges = [];
  const criticalNodes = new Set();

  nodes.forEach(n => {
    eventSlack[n.id] = TL[n.id] - TE[n.id];
    if (eventSlack[n.id] === 0) {
      criticalNodes.add(n.id);
    }
  });

  edges.forEach(e => {
    const w = Number(e.weight) || 0;
    // Una actividad es crítica si une eventos críticos y no hay holgura en su tramo
    if (eventSlack[e.from] === 0 && eventSlack[e.to] === 0 && (TE[e.from] + w === TE[e.to])) {
      criticalEdges.push(e.id);
      criticalNodes.add(e.from);
      criticalNodes.add(e.to);
    }
  });

  // --- ENCONTRAR TODAS LAS RUTAS CRÍTICAS ---
  const startEvents = nodes.filter(n => !edges.some(e => e.to === n.id)).map(n => n.id);
  if (startEvents.length === 0) {
    nodes.filter(n => TE[n.id] === 0).forEach(n => startEvents.push(n.id));
  }

  const criticalPaths = [];
  const currentPath = [];

  function findPaths(u) {
    currentPath.push(u);
    const outgoingCritical = edges.filter(e => e.from === u && criticalEdges.includes(e.id));
    if (outgoingCritical.length === 0) {
      if (TE[u] === projectDuration) {
        criticalPaths.push([...currentPath]);
      }
    } else {
      outgoingCritical.forEach(e => {
        findPaths(e.to);
      });
    }
    currentPath.pop();
  }

  startEvents.forEach(start => {
    if (eventSlack[start] === 0) {
      findPaths(start);
    }
  });

  // --- TABLA DE ACTIVIDADES Y CLASIFICACIÓN ---
  const criticalActivitiesList = [];
  const nonCriticalActivitiesList = [];
  const activityTableLines = [];

  edges.forEach(e => {
    const w = Number(e.weight) || 0;
    const es = TE[e.from];
    const ef = es + w;
    const lf = TL[e.to];
    const ls = lf - w;
    const slack = lf - ef;
    const isCritical = criticalEdges.includes(e.id);
    
    const activityInfo = `Actividad "${e.from} -> ${e.to}" (Duración: ${w}, Holgura: ${slack.toFixed(1)})`;
    if (isCritical) {
      criticalActivitiesList.push(activityInfo);
    } else {
      nonCriticalActivitiesList.push(activityInfo);
    }

    activityTableLines.push(
      `  ${(e.from + '->' + e.to).padEnd(10)} | ${w.toString().padEnd(8)} | ${es.toString().padEnd(4)} | ${ef.toString().padEnd(4)} | ${ls.toString().padEnd(4)} | ${lf.toString().padEnd(4)} | ${slack.toFixed(1).padEnd(7)} | ${isCritical ? 'SÍ' : 'NO'}`
    );
  });

  // Formatear detalles
  const lines = [
    `Duración total del proyecto: ${projectDuration} unidades de tiempo.\n`,
    `=== TODAS LAS RUTAS CRÍTICAS ===`,
    ...criticalPaths.map((path, idx) => `Ruta ${idx + 1}: ${path.join(' -> ')}`),
    `\n=== ACTIVIDADES CRÍTICAS ===`,
    ...(criticalActivitiesList.length > 0 ? criticalActivitiesList.map(a => `- ${a}`) : ['Ninguna']),
    `\n=== ACTIVIDADES NO CRÍTICAS ===`,
    ...(nonCriticalActivitiesList.length > 0 ? nonCriticalActivitiesList.map(a => `- ${a}`) : ['Ninguna']),
    `\n=== TABLA DE ACTIVIDADES ===`,
    `Actividad  | Duración | ES   | EF   | LS   | LF   | Holgura | Crítica`,
    `-----------|----------|------|------|------|------|---------|--------`,
    ...activityTableLines,
    `\n=== TIEMPOS DE SUCESOS (NODOS) ===`,
    `Nodo | T. Early (TE) | T. Late (TL) | Holgura`,
    `-----|---------------|--------------|---------`,
    ...nodes.map(n => `  ${n.id.padEnd(3)}| ${TE[n.id].toString().padEnd(14)}| ${TL[n.id].toString().padEnd(12)}| ${eventSlack[n.id]}`)
  ];

  return {
    success: true,
    title: `Camino Crítico (CPM): Duración = ${projectDuration}`,
    details: lines.join('\n'),
    pathEdges: criticalEdges,
    pathNodes: Array.from(criticalNodes),
    color: '#ef4444' // Red
  };
}

// Algoritmo PERT (Program Evaluation and Review Technique)
export function solvePERT(nodes, edges) {
  // En PERT, la duración de cada actividad se modela con 3 estimaciones: a, m, b
  // Si el usuario ingresa un peso de arista con el formato "a,m,b" (ej. "2,5,8"), lo calculamos.
  // Si ingresa un solo número, asumimos que es una duración fija (a=m=b, varianza=0).
  const parsedEdges = edges.map(e => {
    const str = String(e.weight).trim();
    let a, m, b;
    if (str.includes(',') || str.includes(';') || str.includes('-')) {
      const parts = str.split(/[,;\-]+/).map(Number);
      if (parts.length >= 3) {
        a = parts[0];
        m = parts[1];
        b = parts[2];
      } else {
        a = m = b = Number(str) || 0;
      }
    } else {
      a = m = b = Number(str) || 0;
    }

    const te = (a + 4 * m + b) / 6;
    const variance = Math.pow((b - a) / 6, 2);

    return {
      ...e,
      weight: te, // Duración esperada
      variance,
      a, m, b
    };
  });

  // Corremos el CPM sobre las duraciones esperadas (te)
  const cpmResult = solveCPM(nodes, parsedEdges);
  if (!cpmResult.success) return cpmResult;

  // Calculamos la varianza total del proyecto sumando las varianzas de las actividades críticas
  let totalVariance = 0;
  parsedEdges.forEach(e => {
    if (cpmResult.pathEdges.includes(e.id)) {
      totalVariance += e.variance;
    }
  });

  const stdDeviation = Math.sqrt(totalVariance);

  const lines = [
    cpmResult.details,
    `\n=== ANÁLISIS PERT ===`,
    `Varianza acumulada del Camino Crítico (σ²): ${totalVariance.toFixed(4)}`,
    `Desviación estándar del proyecto (σ): ${stdDeviation.toFixed(4)}`,
    `\nFórmulas aplicadas por actividad:`,
    `- Duración Esperada (Te) = (a + 4m + b) / 6`,
    `- Varianza (σ²) = ((b - a) / 6)²`
  ];

  return {
    success: true,
    title: `Proyecto PERT: Duración Esperada = ${cpmResult.title.split('= ')[1]}`,
    details: lines.join('\n'),
    pathEdges: cpmResult.pathEdges,
    pathNodes: cpmResult.pathNodes,
    color: '#ec4899' // Pink
  };
}
